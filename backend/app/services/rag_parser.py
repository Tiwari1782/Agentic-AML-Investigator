"""Section-aware PDF & Markdown parser for Phase 5 RAG (keeps headings, pages, tables).

- Strips repeated headers/footers appearing on >=40% of pages in long PDFs.
- Preserves hierarchical chapter/section path from PDF bookmarks/TOC and headings.
- Extracts detected tables as readable Markdown blocks alongside page text.
- Masks PII before chunks are stored or embedded.
"""

import hashlib
import re
from collections import Counter
from pathlib import Path
from typing import Any

from app.services.investigator_agent import mask_uuids

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_ACCT_RE = re.compile(r"\bFL\d{6,}\b", re.IGNORECASE)
_HEADING_NUM_RE = re.compile(
    r"^(?:\d+(?:\.\d+){0,2}|Chapter\s+\d+|Section\s+\d+|Appendix\s+[A-Z]|Box\s+\d+(?:\.\d+)?)[\s.:\-–—]+([A-Z][^\n]{2,78})$"
)
_FOOTNOTE_NOISE_RE = re.compile(
    r"(?:\bsee\b|\bsupra\b|\bibid\b|\binserted\s+vide\b|\bnotification\s+no\.|\bu\.s\.c\.|\bcfr\b|\bpage\s+\d+|©|\|)",
    re.IGNORECASE,
)


def _is_real_heading(norm: str) -> bool:
    if len(norm) > 90 or len(norm) < 5:
        return False
    if norm.endswith(".") or norm.endswith(";") or norm.endswith(","):
        return False
    if _FOOTNOTE_NOISE_RE.search(norm):
        return False
    # Reject bare table-of-contents lines with dot leaders
    if "...." in norm or " . . " in norm:
        return False
    return bool(_HEADING_NUM_RE.match(norm))

MAX_CHUNK_CHARS = 1200
CHUNK_OVERLAP_CHARS = 150


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(65536), b""):
            h.update(block)
    return h.hexdigest()


def mask_policy_text(text: str) -> str:
    out = mask_uuids(text)
    out = _EMAIL_RE.sub("[email-redacted]", out)
    out = _ACCT_RE.sub("[account-redacted]", out)
    return out


def _normalize_line(line: str) -> str:
    return re.sub(r"\s+", " ", line).strip()


def _detect_repeated_headers_footers(pages_lines: list[list[str]]) -> set[str]:
    if len(pages_lines) < 5:
        return set()
    edge_counts: Counter[str] = Counter()
    for lines in pages_lines:
        clean = [_normalize_line(x) for x in lines if _normalize_line(x)]
        if not clean:
            continue
        edges = set(clean[:2] + clean[-2:])
        for item in edges:
            if len(item) >= 4 and len(item) <= 120:
                edge_counts[item] += 1
    threshold = max(3, int(len(pages_lines) * 0.40))
    return {txt for txt, cnt in edge_counts.items() if cnt >= threshold}


def _split_long_text(text: str, max_chars: int = MAX_CHUNK_CHARS, overlap: int = CHUNK_OVERLAP_CHARS) -> list[str]:
    clean = text.strip()
    if not clean:
        return []
    if len(clean) <= max_chars:
        return [clean]
    chunks: list[str] = []
    start = 0
    while start < len(clean):
        end = min(len(clean), start + max_chars)
        if end < len(clean):
            split_at = clean.rfind("\n\n", start + max_chars // 2, end)
            if split_at == -1:
                split_at = clean.rfind(". ", start + max_chars // 2, end)
            if split_at != -1:
                end = split_at + 1
        piece = clean[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(clean):
            break
        start = max(start + 1, end - overlap)
    return chunks


def inspect_pdf(path: Path) -> dict[str, Any]:
    """Return metadata, page count, title sample, and readability check for a PDF."""
    import pymupdf

    doc = pymupdf.open(str(path))
    try:
        page_count = len(doc)
        sample_pages = min(5, page_count)
        extracted_chars = 0
        first_snippet = ""
        for i in range(sample_pages):
            txt = (doc[i].get_text("text") or "").strip()
            extracted_chars += len(txt)
            if not first_snippet and txt:
                first_snippet = _normalize_line(txt)[:180]
        title = (doc.metadata or {}).get("title") or ""
        return {
            "name": path.name,
            "pdf_title": title.strip()[:140],
            "page_count": page_count,
            "sample_chars": extracted_chars,
            "readable": extracted_chars >= 100,
            "snippet": first_snippet,
        }
    finally:
        doc.close()


def parse_pdf_chunks(
    path: Path,
    doc_title: str,
    start_page: int = 1,
    start_chunk_idx: int = 0,
    enable_tables: bool = True,
) -> tuple[int, list[dict[str, Any]]]:
    """Parse PDF keeping chapter/section path, page numbers, and tables.

    When resuming an interrupted index, set `start_page` > 1 so expensive
    `find_tables()` extraction only runs on remaining pages while still
    computing repeated headers/footers and TOC section paths across all pages.
    """
    import pymupdf

    doc = pymupdf.open(str(path))
    try:
        page_count = len(doc)
        toc = doc.get_toc() or []  # [(level, title, page_1idx), ...]
        toc_by_page: dict[int, list[tuple[int, str]]] = {}
        for lvl, t, pno in toc:
            if t and isinstance(pno, int) and pno >= 1:
                toc_by_page.setdefault(pno, []).append((int(lvl), _normalize_line(t)[:120]))

        raw_pages_lines = [(doc[i].get_text("text") or "").splitlines() for i in range(page_count)]
        repeated = _detect_repeated_headers_footers(raw_pages_lines)

        section_stack: list[str] = [doc_title[:80]]
        chunks: list[dict[str, Any]] = []
        chunk_idx = start_chunk_idx

        for i in range(page_count):
            page_num = i + 1
            if page_num in toc_by_page:
                for lvl, heading in toc_by_page[page_num]:
                    depth = max(1, min(lvl, 3))
                    section_stack = section_stack[:depth]
                    section_stack.append(heading)

            filtered_lines: list[str] = []
            for raw_line in raw_pages_lines[i]:
                norm = _normalize_line(raw_line)
                if not norm or norm in repeated:
                    continue
                if re.fullmatch(r"\d{1,4}", norm):  # bare page numbers
                    continue
                if _is_real_heading(norm):
                    section_stack = [doc_title[:60], norm[:110]]
                filtered_lines.append(norm)

            if page_num < start_page:
                continue

            page_text = "\n".join(filtered_lines).strip()
            section_path = " > ".join(section_stack[-3:])[:200]

            # Extract tables safely on pages that contain them.
            table_md_blocks: list[str] = []
            if enable_tables:
                try:
                    tables = doc[i].find_tables()
                    for tbl in (tables.tables or [])[:2]:
                        rows = tbl.extract() or []
                        if len(rows) >= 2:
                            lines = [
                                " | ".join(_normalize_line(str(cell or "")) for cell in row)
                                for row in rows[:20]
                            ]
                            table_md_blocks.append("[TABLE]\n" + "\n".join(lines))
                except Exception:
                    pass

            combined = page_text
            if table_md_blocks:
                combined = (combined + "\n\n" + "\n\n".join(table_md_blocks)).strip()

            for piece in _split_long_text(combined):
                masked = mask_policy_text(piece)
                if len(masked) < 40:
                    continue
                chunks.append(
                    {
                        "section": section_path,
                        "page": page_num,
                        "chunk_index": chunk_idx,
                        "content_masked": masked,
                    }
                )
                chunk_idx += 1

        return page_count, chunks
    finally:
        doc.close()


def parse_markdown_chunks(path: Path, doc_title: str) -> tuple[int, list[dict[str, Any]]]:
    """Parse Markdown policies by heading keeping hierarchical section path."""
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    stack: list[str] = [doc_title[:80]]
    buffers: list[tuple[str, list[str]]] = []
    cur_lines: list[str] = []

    for line in lines:
        m = re.match(r"^(#{1,4})\s+(.+)$", line.strip())
        if m:
            if cur_lines:
                buffers.append((" > ".join(stack[-3:])[:200], cur_lines))
                cur_lines = []
            level = len(m.group(1))
            heading = _normalize_line(m.group(2))[:110]
            if level == 1:
                stack = [heading]
            else:
                stack = stack[: level - 1]
                stack.append(heading)
        else:
            cur_lines.append(line)

    if cur_lines:
        buffers.append((" > ".join(stack[-3:])[:200], cur_lines))

    chunks: list[dict[str, Any]] = []
    chunk_idx = 0
    for section_path, blines in buffers:
        body = "\n".join(blines).strip()
        for piece in _split_long_text(body):
            masked = mask_policy_text(piece)
            if len(masked) < 25:
                continue
            chunks.append(
                {
                    "section": section_path,
                    "page": 1,
                    "chunk_index": chunk_idx,
                    "content_masked": masked,
                }
            )
            chunk_idx += 1

    return 1, chunks
