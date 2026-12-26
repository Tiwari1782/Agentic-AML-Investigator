"""Hybrid RAG search: pgvector cosine + Postgres FTS -> RRF -> local ONNX reranker.

Safety & jurisdiction invariants:
- Strictly filters `policy_documents.approved = true` (unapproved uploads NEVER leak).
- US default searches `['US-DEMO', 'US', 'INTL']` (never India).
- India searches `['IN', 'INTL']` (never US / US-DEMO).
- `all` runs separate US and India searches and returns labelled parts (never mixed).
- Returns confidence (`high` | `partial` | `not_found`) so answers never guess.
"""

import time
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.rag_embeddings import embed_query, rerank_candidates, vector_literal

JURISDICTION_GROUPS: dict[str, list[str]] = {
    "us": ["US-DEMO", "US", "INTL"],
    "us-demo": ["US-DEMO", "US", "INTL"],
    "in": ["IN", "INTL"],
    "india": ["IN", "INTL"],
    "intl": ["INTL"],
}

RRF_K = 60
MIN_VECTOR_SIM_PARTIAL = 0.42
MIN_VECTOR_SIM_HIGH = 0.56


def _allowed_jurisdictions(scope: str) -> list[str]:
    key = (scope or "us").strip().lower()
    return JURISDICTION_GROUPS.get(key, JURISDICTION_GROUPS["us"])


async def _vector_search(
    db: AsyncSession,
    vec_lit: str,
    allowed: list[str],
    limit: int = 15,
) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            text(
                """
                SELECT c.id, c.document_id, c.source_id, d.title, c.authority,
                       c.jurisdiction, c.section, c.page, c.chunk_index,
                       c.content_masked, d.synthetic, d.effective_date, d.doc_type,
                       1 - (c.embedding <=> CAST(:vec AS vector)) AS vector_score
                FROM policy_chunks c
                JOIN policy_documents d ON d.id = c.document_id
                WHERE d.approved = true
                  AND d.index_status = 'INDEXED'
                  AND c.jurisdiction = ANY(:allowed)
                  AND c.embedding IS NOT NULL
                ORDER BY c.embedding <=> CAST(:vec AS vector) ASC
                LIMIT :lim
                """
            ),
            {"vec": vec_lit, "allowed": allowed, "lim": limit},
        )
    ).mappings().all()
    return [dict(r) for r in rows]


async def _fts_search(
    db: AsyncSession,
    query: str,
    allowed: list[str],
    limit: int = 15,
) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            text(
                """
                SELECT c.id, c.document_id, c.source_id, d.title, c.authority,
                       c.jurisdiction, c.section, c.page, c.chunk_index,
                       c.content_masked, d.synthetic, d.effective_date, d.doc_type,
                       ts_rank_cd(c.tsv, plainto_tsquery('english', :q)) AS fts_score
                FROM policy_chunks c
                JOIN policy_documents d ON d.id = c.document_id
                WHERE d.approved = true
                  AND d.index_status = 'INDEXED'
                  AND c.jurisdiction = ANY(:allowed)
                  AND c.tsv @@ plainto_tsquery('english', :q)
                ORDER BY fts_score DESC
                LIMIT :lim
                """
            ),
            {"q": query, "allowed": allowed, "lim": limit},
        )
    ).mappings().all()
    return [dict(r) for r in rows]


def _rrf_fuse(vec_hits: list[dict[str, Any]], fts_hits: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_id: dict[int, dict[str, Any]] = {}
    rrf: dict[int, float] = {}

    for rank, row in enumerate(vec_hits, start=1):
        cid = int(row["id"])
        by_id[cid] = {**row, "vector_score": round(float(row.get("vector_score") or 0.0), 4)}
        rrf[cid] = rrf.get(cid, 0.0) + 1.0 / (RRF_K + rank)

    for rank, row in enumerate(fts_hits, start=1):
        cid = int(row["id"])
        if cid not in by_id:
            by_id[cid] = {**row, "vector_score": 0.0}
        by_id[cid]["fts_score"] = round(float(row.get("fts_score") or 0.0), 4)
        rrf[cid] = rrf.get(cid, 0.0) + 1.0 / (RRF_K + rank)

    fused = []
    for cid, score in sorted(rrf.items(), key=lambda kv: kv[1], reverse=True):
        item = dict(by_id[cid])
        item["rrf_score"] = round(score, 5)
        item.setdefault("fts_score", 0.0)
        fused.append(item)
    return fused


async def _attach_neighbors(db: AsyncSession, hits: list[dict[str, Any]]) -> None:
    """Pull brief neighboring chunk context for long PDF continuity."""
    for h in hits:
        nbrs = (
            await db.execute(
                text(
                    """
                    SELECT chunk_index, content_masked
                    FROM policy_chunks
                    WHERE document_id = :doc_id
                      AND chunk_index IN (:prev_idx, :next_idx)
                    ORDER BY chunk_index ASC
                    """
                ),
                {
                    "doc_id": h["document_id"],
                    "prev_idx": int(h["chunk_index"]) - 1,
                    "next_idx": int(h["chunk_index"]) + 1,
                },
            )
        ).all()
        prev_txt = next((n.content_masked[-220:] for n in nbrs if n.chunk_index == int(h["chunk_index"]) - 1), "")
        next_txt = next((n.content_masked[:220] for n in nbrs if n.chunk_index == int(h["chunk_index"]) + 1), "")
        h["prev_excerpt"] = prev_txt
        h["next_excerpt"] = next_txt


async def search_policies_single(
    db: AsyncSession,
    query: str,
    jurisdiction_scope: str = "us",
    mode: str = "hybrid_rerank",
    top_k: int = 5,
    include_neighbors: bool = True,
) -> dict[str, Any]:
    """Run one jurisdiction-scoped search (`vector` | `hybrid` | `hybrid_rerank`)."""
    t0 = time.perf_counter()
    allowed = _allowed_jurisdictions(jurisdiction_scope)
    safe_k = max(1, min(int(top_k), 12))
    stages: list[dict[str, Any]] = []

    t_emb = time.perf_counter()
    vec_lit = vector_literal(embed_query(query))
    stages.append({"stage": "query_check", "duration_ms": int((time.perf_counter() - t_emb) * 1000), "allowed": allowed})

    t_srch = time.perf_counter()
    vec_hits = await _vector_search(db, vec_lit, allowed, limit=15)
    fts_hits = await _fts_search(db, query, allowed, limit=15) if mode != "vector" else []
    stages.append({
        "stage": "search",
        "duration_ms": int((time.perf_counter() - t_srch) * 1000),
        "vector_hits": len(vec_hits),
        "fts_hits": len(fts_hits),
    })

    t_fus = time.perf_counter()
    candidates = vec_hits if mode == "vector" else _rrf_fuse(vec_hits, fts_hits)
    stages.append({"stage": "fusion", "duration_ms": int((time.perf_counter() - t_fus) * 1000), "candidates": len(candidates)})

    reranked_used = False
    t_rr = time.perf_counter()
    if mode == "hybrid_rerank" and candidates:
        rr_scores = rerank_candidates(query, [c["content_masked"] for c in candidates[:12]])
        if rr_scores is not None:
            reranked_used = True
            top_slice = candidates[:12]
            for c, s in zip(top_slice, rr_scores):
                c["rerank_score"] = round(s, 4)
            candidates = sorted(top_slice, key=lambda x: x.get("rerank_score", -999.0), reverse=True)
    stages.append({"stage": "rerank", "duration_ms": int((time.perf_counter() - t_rr) * 1000), "used": reranked_used})

    top_hits = candidates[:safe_k]
    if include_neighbors and top_hits:
        await _attach_neighbors(db, top_hits)

    # Weak-evidence guard: report not_found or partial instead of guessing.
    best_vec = max((float(h.get("vector_score") or 0.0) for h in top_hits), default=0.0)
    has_fts = any(float(h.get("fts_score") or 0.0) > 0.0 for h in top_hits)
    if not top_hits or (best_vec < MIN_VECTOR_SIM_PARTIAL and not has_fts):
        confidence = "not_found"
    elif best_vec >= MIN_VECTOR_SIM_HIGH or (best_vec >= MIN_VECTOR_SIM_PARTIAL and has_fts):
        confidence = "high"
    else:
        confidence = "partial"

    clean_results = [
        {
            "chunk_id": int(h["id"]),
            "source_id": h["source_id"],
            "title": h["title"],
            "authority": h["authority"],
            "jurisdiction": h["jurisdiction"],
            "doc_type": h["doc_type"],
            "synthetic": bool(h["synthetic"]),
            "effective_date": h.get("effective_date"),
            "section": h["section"],
            "page": int(h["page"]),
            "content": h["content_masked"],
            "prev_excerpt": h.get("prev_excerpt", ""),
            "next_excerpt": h.get("next_excerpt", ""),
            "vector_score": float(h.get("vector_score") or 0.0),
            "fts_score": float(h.get("fts_score") or 0.0),
            "rrf_score": float(h.get("rrf_score") or 0.0),
            "rerank_score": h.get("rerank_score"),
            "citation": f"[{h['title']} · {h['section']} · p.{h['page']} · {h['jurisdiction']}]",
        }
        for h in top_hits
    ]

    return {
        "query": query,
        "jurisdiction_scope": jurisdiction_scope,
        "allowed_jurisdictions": allowed,
        "mode": mode,
        "confidence": confidence,
        "reranked": reranked_used,
        "duration_ms": int((time.perf_counter() - t0) * 1000),
        "stages": stages,
        "results": clean_results,
    }


async def search_policies_by_scope(
    db: AsyncSession,
    query: str,
    jurisdiction_scope: str = "us",
    mode: str = "hybrid_rerank",
    top_k: int = 5,
) -> dict[str, Any]:
    """Handle `us`, `in`, or `all` (separate US & India sections — never mixed)."""
    scope = (jurisdiction_scope or "us").strip().lower()
    if scope == "all":
        us_part = await search_policies_single(db, query, "us", mode=mode, top_k=top_k)
        in_part = await search_policies_single(db, query, "in", mode=mode, top_k=top_k)
        return {
            "query": query,
            "jurisdiction_scope": "all",
            "mode": mode,
            "separate_sections": True,
            "us": us_part,
            "in": in_part,
            "results": [],
        }
    return await search_policies_single(db, query, scope, mode=mode, top_k=top_k)
