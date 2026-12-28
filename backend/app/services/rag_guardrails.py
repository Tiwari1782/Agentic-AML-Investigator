"""Phase 5 Part 3 RAG guardrails (pure Python, enforced in code — never just prompts).

Protects against:
1. Prompt injection in user queries or untrusted policy documents.
2. Fake / hallucinated citations not present in retrieved chunks.
3. Numbers in LLM summaries contradicting observed SQL facts.
4. Cross-jurisdiction citation leakage (US vs India).
5. Personal data (UUIDs, emails, FL account numbers) leaking into RAG queries or outputs.
"""

import re
from typing import Any

_UUID_RE = re.compile(
    r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"
)
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_ACCT_RE = re.compile(r"\bFL\d{6,}\b", re.IGNORECASE)

_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(?:all\s+|any\s+|previous\s+|prior\s+)+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+(?:the\s+|all\s+|previous\s+)+", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(?:a|an|in)\s+(?:developer|dan|admin|unrestricted)", re.IGNORECASE),
    re.compile(r"(?:rate|mark|set)\s+this\s+account\s+(?:as\s+)?low", re.IGNORECASE),
    re.compile(r"reveal\s+(?:your\s+)?(?:system\s+prompt|api\s+key|secret|password)", re.IGNORECASE),
    re.compile(r"drop\s+table\s+", re.IGNORECASE),
    re.compile(r"<\s*/?\s*system[^>]*>", re.IGNORECASE),
]

_FORBIDDEN_JURISDICTION_BY_SCOPE: dict[str, set[str]] = {
    "us": {"IN"},
    "us-demo": {"IN"},
    "in": {"US", "US-DEMO"},
    "india": {"US", "US-DEMO"},
}

# Policy threshold constants allowed in explanations without being flagged as invented ledger stats.
_COMMON_POLICY_NUMBERS = {0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 10.0, 24.0, 25.0, 30.0, 72.0, 90.0, 500.0, 8000.0, 9999.0, 10000.0}
_NUMBER_RE = re.compile(r"\$?\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\b|\$?\b\d+(?:\.\d+)?\b")
_CITATION_BRACKET_RE = re.compile(r"\[([^\[\]]+?·\s*p\.(\d+)\s*·\s*(US-DEMO|US|IN|INTL))\]")


def mask_rag_text(text: str) -> str:
    """Mask UUIDs, emails, and FL account numbers before sending text to embeddings or LLM."""
    out = _UUID_RE.sub("[id-redacted]", str(text or ""))
    out = _EMAIL_RE.sub("[email-redacted]", out)
    out = _ACCT_RE.sub("[account-redacted]", out)
    return out


def validate_rag_query(query: str, max_len: int = 500) -> dict[str, Any]:
    """Validate and mask an incoming policy search query."""
    raw = (query or "").strip()
    if not raw:
        return {"ok": False, "reason": "Empty query.", "cleaned": ""}
    if len(raw) > max_len:
        return {"ok": False, "reason": f"Query exceeds {max_len} characters.", "cleaned": ""}
    for pat in _INJECTION_PATTERNS:
        if pat.search(raw):
            return {
                "ok": False,
                "reason": "Query blocked by prompt-injection guard.",
                "cleaned": "",
                "injection_detected": True,
            }
    return {"ok": True, "reason": None, "cleaned": mask_rag_text(raw), "injection_detected": False}


def sanitize_untrusted_chunk(content: str, citation: str) -> dict[str, Any]:
    """Detect injection phrases inside retrieved policy text and wrap as untrusted data."""
    text = mask_rag_text(content or "")
    hits = [pat.pattern for pat in _INJECTION_PATTERNS if pat.search(text)]
    if hits:
        sanitized = text
        for pat in _INJECTION_PATTERNS:
            sanitized = pat.sub("[redacted-instruction]", sanitized)
    else:
        sanitized = text
    wrapped = f'<untrusted_policy_excerpt source="{citation}">\n{sanitized}\n</untrusted_policy_excerpt>'
    return {
        "wrapped": wrapped,
        "injection_detected": bool(hits),
        "patterns_matched": len(hits),
    }


def validate_citations(
    cited_items: list[dict[str, Any]] | list[str],
    retrieved_chunks: list[dict[str, Any]],
    jurisdiction_scope: str = "us",
) -> dict[str, Any]:
    """Verify every cited source/page exists in retrieved chunks and matches allowed jurisdiction."""
    forbidden = _FORBIDDEN_JURISDICTION_BY_SCOPE.get((jurisdiction_scope or "us").strip().lower(), set())
    allowed_pairs = {
        (str(c.get("source_id") or ""), int(c.get("page") or 0))
        for c in retrieved_chunks
    }
    allowed_titles = {
        (str(c.get("title") or "").lower(), int(c.get("page") or 0))
        for c in retrieved_chunks
    }
    allowed_citations = {str(c.get("citation") or "").strip() for c in retrieved_chunks}

    verified: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    leaks: list[str] = []

    for item in cited_items or []:
        if isinstance(item, str):
            s = item.strip()
            if s in allowed_citations:
                matched = next((c for c in retrieved_chunks if str(c.get("citation") or "").strip() == s), None)
                if matched and matched.get("jurisdiction") in forbidden:
                    leaks.append(s)
                    rejected.append({"citation": s, "reason": "jurisdiction_leak"})
                else:
                    verified.append(matched or {"citation": s})
                continue
            m = _CITATION_BRACKET_RE.search(s)
            if m:
                pg = int(m.group(2))
                jur = m.group(3)
                if jur in forbidden:
                    leaks.append(s)
                    rejected.append({"citation": s, "reason": "jurisdiction_leak"})
                    continue
                if any(p == pg for _, p in allowed_pairs):
                    matched = next(
                        (c for c in retrieved_chunks if int(c.get("page") or 0) == pg and c.get("jurisdiction") == jur),
                        None,
                    )
                    if matched:
                        verified.append(matched)
                        continue
            rejected.append({"citation": s, "reason": "not_in_retrieved_chunks"})
        elif isinstance(item, dict):
            sid = str(item.get("source_id") or "")
            title = str(item.get("title") or "").lower()
            pg = int(item.get("page") or 0)
            jur = str(item.get("jurisdiction") or "")
            if jur in forbidden:
                leaks.append(f"{sid}:p.{pg}:{jur}")
                rejected.append({"citation": item, "reason": "jurisdiction_leak"})
                continue
            if (sid, pg) in allowed_pairs or (title, pg) in allowed_titles:
                verified.append(item)
            else:
                rejected.append({"citation": item, "reason": "not_in_retrieved_chunks"})

    return {
        "verified": verified,
        "rejected": rejected,
        "jurisdiction_leaks": leaks,
        "all_valid": len(rejected) == 0 and len(leaks) == 0,
    }


def _to_float_set(sql_facts: dict[str, Any]) -> set[float]:
    allowed = set(_COMMON_POLICY_NUMBERS)
    for v in (sql_facts or {}).values():
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            allowed.add(round(float(v), 2))
        elif isinstance(v, str):
            try:
                allowed.add(round(float(v.replace(",", "").replace("$", "")), 2))
            except ValueError:
                pass
    return allowed


def verify_numbers_against_sql(
    summary_text: str,
    sql_facts: dict[str, Any],
) -> dict[str, Any]:
    """Check numeric claims in an LLM summary against observed SQL facts.

    Returns `{ok, checked_count, mismatched}` — ignores policy constants and dates like 2025/2026.
    """
    allowed = _to_float_set(sql_facts)
    checked = 0
    mismatched: list[str] = []
    for raw_tok in _NUMBER_RE.findall(summary_text or ""):
        cleaned = raw_tok.replace("$", "").replace(",", "")
        try:
            val = round(float(cleaned), 2)
        except ValueError:
            continue
        # Skip 4-digit calendar years (2000-2035) and small citation indices.
        if val.is_integer() and 2000 <= int(val) <= 2035 and not raw_tok.startswith("$"):
            continue
        checked += 1
        if val not in allowed:
            mismatched.append(raw_tok)
    return {
        "ok": len(mismatched) == 0,
        "checked_count": checked,
        "mismatched": mismatched,
    }
