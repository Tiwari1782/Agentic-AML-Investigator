"""Change-aware RAG indexer for internal (US-DEMO) & external official PDFs (US/IN/INTL)."""

import hashlib
import json
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.rag import PolicyChunk, PolicyDocument
from app.services.rag_embeddings import embed_texts, get_embedding_model_name, vector_literal
from app.services.rag_parser import parse_markdown_chunks, parse_pdf_chunks, sha256_file

POLICY_ROOT = (Path(__file__).resolve().parents[2] / "data" / "policies").resolve()
INTERNAL_DIR = POLICY_ROOT / "internal"
EXTERNAL_DIR = POLICY_ROOT / "external"
SOURCES_JSON = POLICY_ROOT / "sources.json"

EMBED_BATCH_SIZE = 32


def discover_policy_sources() -> list[dict[str, Any]]:
    """Build catalog of internal synthetic MD docs (US-DEMO) and external PDFs (sources.json)."""
    catalog: list[dict[str, Any]] = []

    if INTERNAL_DIR.exists():
        for md in sorted(INTERNAL_DIR.glob("*.md")):
            title = md.stem.replace("_", " ").title()
            catalog.append(
                {
                    "source_id": f"internal_{md.stem}",
                    "title": f"Internal Policy: {title}",
                    "authority": "LedgerSentinel Internal (Synthetic)",
                    "jurisdiction": "US-DEMO",
                    "doc_type": "MD",
                    "version": "1.0-demo",
                    "effective_date": "2026-01-01",
                    "synthetic": True,
                    "approved": True,
                    "file_path": f"internal/{md.name}",
                    "abs_path": md,
                }
            )

    if SOURCES_JSON.exists():
        for s in json.loads(SOURCES_JSON.read_text(encoding="utf-8")):
            pdf = EXTERNAL_DIR / f"{s['id']}.pdf"
            catalog.append(
                {
                    "source_id": s["id"],
                    "title": s["title"],
                    "authority": s["authority"],
                    "jurisdiction": s["jurisdiction"],
                    "doc_type": "PDF",
                    "version": "official",
                    "effective_date": None,
                    "synthetic": False,
                    "approved": True,
                    "file_path": f"external/{s['id']}.pdf",
                    "abs_path": pdf,
                }
            )

    return catalog


def dedupe_chunks(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop duplicate chunks by (chunk_index, page, content hash) before embedding."""
    seen_idx: set[int] = set()
    seen_content: set[tuple[int, str]] = set()
    out: list[dict[str, Any]] = []
    for c in chunks:
        idx = int(c["chunk_index"])
        key = (int(c["page"]), hashlib.sha256(c["content_masked"].encode("utf-8")).hexdigest())
        if idx in seen_idx or key in seen_content:
            continue
        seen_idx.add(idx)
        seen_content.add(key)
        out.append(c)
    return out


async def index_one_document(
    db: AsyncSession,
    spec: dict[str, Any],
    force: bool = False,
    max_pages: int | None = None,
) -> dict[str, Any]:
    """Index a single policy doc with SHA-256 skip, resume for PENDING, and zero duplicates."""
    abs_path: Path = spec["abs_path"]
    existing = await db.scalar(
        select(PolicyDocument).where(PolicyDocument.source_id == spec["source_id"])
    )

    if not abs_path.exists():
        if existing is None:
            existing = PolicyDocument(
                id=uuid.uuid4(),
                source_id=spec["source_id"],
                title=spec["title"],
                authority=spec["authority"],
                jurisdiction=spec["jurisdiction"],
                doc_type=spec["doc_type"],
                version=spec["version"],
                effective_date=spec.get("effective_date"),
                synthetic=bool(spec.get("synthetic")),
                approved=bool(spec.get("approved", False)),
                file_path=spec["file_path"],
                index_status="MISSING",
            )
            db.add(existing)
        else:
            existing.index_status = "MISSING"
        await db.commit()
        return {"source_id": spec["source_id"], "status": "MISSING", "chunks": 0}

    digest = sha256_file(abs_path)
    if (
        not force
        and existing is not None
        and existing.sha256 == digest
        and existing.index_status == "INDEXED"
        and existing.chunk_count > 0
    ):
        return {
            "source_id": spec["source_id"],
            "status": "SKIPPED_UNCHANGED",
            "chunks": existing.chunk_count,
        }

    # Check if we are resuming an interrupted PENDING index with the same SHA-256 digest.
    resuming_same_digest = (
        not force
        and existing is not None
        and existing.sha256 == digest
        and existing.index_status == "PENDING"
    )
    already_done_indices: set[int] = set()
    already_done_content: set[tuple[int, str]] = set()
    resume_start_page = 1
    resume_start_idx = 0

    if resuming_same_digest:
        rows = (
            await db.execute(
                text(
                    "SELECT page, chunk_index, content_masked "
                    "FROM policy_chunks WHERE document_id = :doc_id"
                ),
                {"doc_id": existing.id},
            )
        ).all()
        if rows:
            for r in rows:
                pg = int(r[0])
                idx = int(r[1])
                already_done_indices.add(idx)
                already_done_content.add(
                    (pg, hashlib.sha256(str(r[2]).encode("utf-8")).hexdigest())
                )
            resume_start_page = max(int(r[0]) for r in rows)
            resume_start_idx = max(already_done_indices) + 1

    # Release any open read transaction before CPU-heavy PDF parsing so Neon never times out idle-in-tx.
    await db.commit()

    if spec["doc_type"] == "PDF":
        page_count, chunks = parse_pdf_chunks(
            abs_path,
            spec["title"],
            start_page=resume_start_page,
            start_chunk_idx=resume_start_idx,
        )
    else:
        page_count, chunks = parse_markdown_chunks(abs_path, spec["title"])

    if max_pages is not None:
        chunks = [c for c in chunks if c["page"] <= max_pages]
    chunks = dedupe_chunks(chunks)

    if existing is None:
        doc = PolicyDocument(
            id=uuid.uuid4(),
            source_id=spec["source_id"],
            title=spec["title"],
            authority=spec["authority"],
            jurisdiction=spec["jurisdiction"],
            doc_type=spec["doc_type"],
            version=spec["version"],
            effective_date=spec.get("effective_date"),
            synthetic=bool(spec.get("synthetic")),
            approved=bool(spec.get("approved", False)),
            sha256=digest,
            file_path=spec["file_path"],
            page_count=page_count,
            chunk_count=len(chunks),
            index_status="PENDING",
        )
        db.add(doc)
        await db.flush()
    else:
        doc = existing
        doc.title = spec["title"]
        doc.authority = spec["authority"]
        doc.jurisdiction = spec["jurisdiction"]
        doc.sha256 = digest
        doc.page_count = page_count
        doc.index_status = "PENDING"
        if not resuming_same_digest:
            await db.execute(delete(PolicyChunk).where(PolicyChunk.document_id == doc.id))
            await db.flush()

    pending_chunks: list[dict[str, Any]] = []
    next_idx = resume_start_idx if resuming_same_digest else 0
    for c in chunks:
        ckey = (
            int(c["page"]),
            hashlib.sha256(c["content_masked"].encode("utf-8")).hexdigest(),
        )
        if resuming_same_digest and (ckey in already_done_content):
            continue
        if resuming_same_digest:
            c = {**c, "chunk_index": next_idx}
            next_idx += 1
        elif int(c["chunk_index"]) in already_done_indices:
            continue
        pending_chunks.append(c)
    model_name = get_embedding_model_name()
    for start in range(0, len(pending_chunks), EMBED_BATCH_SIZE):
        batch = pending_chunks[start : start + EMBED_BATCH_SIZE]
        vecs = embed_texts([c["content_masked"] for c in batch])
        values_sql = []
        params: dict[str, Any] = {
            "doc_id": doc.id,
            "source_id": doc.source_id,
            "authority": doc.authority,
            "jurisdiction": doc.jurisdiction,
            "emb_model": model_name,
        }
        for i, (c, vec) in enumerate(zip(batch, vecs)):
            values_sql.append(
                f"(:doc_id, :source_id, :authority, :jurisdiction, "
                f":sec_{i}, :pg_{i}, :idx_{i}, :txt_{i}, "
                f"to_tsvector('english', :txt_{i}), :emb_model, CAST(:vec_{i} AS vector))"
            )
            params[f"sec_{i}"] = c["section"]
            params[f"pg_{i}"] = c["page"]
            params[f"idx_{i}"] = c["chunk_index"]
            params[f"txt_{i}"] = c["content_masked"]
            params[f"vec_{i}"] = vector_literal(vec)
        await db.execute(
            text(
                "INSERT INTO policy_chunks ("
                "document_id, source_id, authority, jurisdiction, "
                "section, page, chunk_index, content_masked, "
                "tsv, embedding_model, embedding"
                ") VALUES " + ", ".join(values_sql)
            ),
            params,
        )
        await db.commit()

    actual_count = int(
        await db.scalar(
            text("SELECT COUNT(*) FROM policy_chunks WHERE document_id = :doc_id"),
            {"doc_id": doc.id},
        )
        or 0
    )
    doc.index_status = "INDEXED" if actual_count > 0 else "FAILED"
    doc.chunk_count = actual_count
    await db.commit()
    return {
        "source_id": doc.source_id,
        "jurisdiction": doc.jurisdiction,
        "status": doc.index_status,
        "pages": page_count,
        "chunks": actual_count,
        "resumed_skipped": len(already_done_indices),
        "newly_indexed": len(pending_chunks),
    }


async def index_all_policies(
    db: AsyncSession,
    force: bool = False,
    source_ids: set[str] | None = None,
) -> list[dict[str, Any]]:
    results = []
    for spec in discover_policy_sources():
        if source_ids and spec["source_id"] not in source_ids:
            continue
        results.append(await index_one_document(db, spec, force=force))
    return results
