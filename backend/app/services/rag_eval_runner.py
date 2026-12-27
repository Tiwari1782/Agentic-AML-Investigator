"""RAG evaluation runner comparing vector-only, hybrid, and hybrid+rerank.

Measures truthfully:
- recall@5: expected source found in top-5 results (answerable questions)
- MRR: mean reciprocal rank of first matching expected source
- page_hit@5: expected 1-indexed PDF viewer page matched in top-5 (when specified)
- refusal_rate: unanswerable questions returned `confidence == "not_found"`
- jurisdiction_leaks: cross-jurisdiction chunks returned (MUST be 0)
- per_document recall & per_country recall
"""

import json
import time
from pathlib import Path
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.rag_search import search_policies_single

RAG_EVAL_PATH = Path(__file__).resolve().parents[3] / "evals" / "datasets" / "rag_eval_v1.json"

FORBIDDEN_BY_SCOPE: dict[str, set[str]] = {
    "us": {"IN"},
    "in": {"US", "US-DEMO"},
}


def load_rag_eval_questions(split: str = "all", path: Path | None = None) -> list[dict[str, Any]]:
    ds = json.loads((path or RAG_EVAL_PATH).read_text(encoding="utf-8"))
    qs = ds.get("questions", [])
    if split != "all":
        qs = [q for q in qs if q.get("split") == split]
    return qs


async def run_rag_eval(
    db: AsyncSession,
    mode: str = "hybrid_rerank",
    split: str = "dev",
    top_k: int = 5,
    dataset_path: Path | None = None,
) -> dict[str, Any]:
    questions = load_rag_eval_questions(split=split, path=dataset_path)
    t0 = time.perf_counter()

    hits_at_5 = 0
    page_hits = 0
    page_total = 0
    mrr_sum = 0.0
    answerable_total = 0
    unanswerable_total = 0
    refusals = 0
    jurisdiction_leaks = 0
    doc_stats: dict[str, dict[str, int]] = {}
    scope_stats: dict[str, dict[str, int]] = {}
    failures: list[dict[str, Any]] = []
    details: list[dict[str, Any]] = []

    for q in questions:
        out = await search_policies_single(
            db,
            q["query"],
            jurisdiction_scope=q["scope"],
            mode=mode,
            top_k=top_k,
            include_neighbors=False,
        )
        results = out["results"]
        forbidden = FORBIDDEN_BY_SCOPE.get(q["scope"], set())
        leaks = [r for r in results if r["jurisdiction"] in forbidden]
        jurisdiction_leaks += len(leaks)

        if q["kind"] == "unanswerable":
            unanswerable_total += 1
            refused = out["confidence"] == "not_found"
            if refused:
                refusals += 1
            else:
                failures.append(
                    {
                        "id": q["id"],
                        "kind": "unanswerable",
                        "scope": q["scope"],
                        "query": q["query"],
                        "confidence": out["confidence"],
                        "top_result": results[0]["citation"] if results else None,
                    }
                )
            details.append(
                {
                    "id": q["id"],
                    "kind": "unanswerable",
                    "passed": refused,
                    "confidence": out["confidence"],
                    "leaks": len(leaks),
                }
            )
            continue

        answerable_total += 1
        expected_sources = set(q.get("expected_sources") or [])
        expected_pages = set(q.get("expected_pages") or [])

        rank = None
        for idx, r in enumerate(results, start=1):
            if r["source_id"] in expected_sources:
                rank = idx
                break

        hit = rank is not None
        if hit:
            hits_at_5 += 1
            mrr_sum += 1.0 / rank

        page_hit = None
        if expected_pages:
            page_total += 1
            page_hit = any(
                (r["source_id"] in expected_sources and int(r["page"]) in expected_pages)
                for r in results
            )
            if page_hit:
                page_hits += 1

        for sid in expected_sources:
            ds = doc_stats.setdefault(sid, {"hits": 0, "total": 0})
            ds["total"] += 1
            if any(r["source_id"] == sid for r in results):
                ds["hits"] += 1

        ss = scope_stats.setdefault(q["scope"], {"hits": 0, "total": 0})
        ss["total"] += 1
        if hit:
            ss["hits"] += 1

        if not hit or (page_hit is False):
            failures.append(
                {
                    "id": q["id"],
                    "kind": q["kind"],
                    "scope": q["scope"],
                    "query": q["query"],
                    "expected_sources": sorted(expected_sources),
                    "expected_pages": sorted(expected_pages),
                    "got": [
                        {"source_id": r["source_id"], "page": r["page"], "vec": r["vector_score"], "fts": r["fts_score"]}
                        for r in results[:5]
                    ],
                    "hit_source": hit,
                    "hit_page": page_hit,
                }
            )

        details.append(
            {
                "id": q["id"],
                "kind": q["kind"],
                "passed": hit and (page_hit is not False),
                "rank": rank,
                "hit_source": hit,
                "hit_page": page_hit,
                "confidence": out["confidence"],
                "leaks": len(leaks),
            }
        )

    recall_at_5 = round(hits_at_5 / answerable_total, 4) if answerable_total else 0.0
    mrr = round(mrr_sum / answerable_total, 4) if answerable_total else 0.0
    page_hit_rate = round(page_hits / page_total, 4) if page_total else 0.0
    refusal_rate = round(refusals / unanswerable_total, 4) if unanswerable_total else 0.0

    return {
        "mode": mode,
        "split": split,
        "question_count": len(questions),
        "answerable_count": answerable_total,
        "unanswerable_count": unanswerable_total,
        "hits_at_5": hits_at_5,
        "recall_at_5": recall_at_5,
        "mrr": mrr,
        "page_hits": page_hits,
        "page_total": page_total,
        "page_hit_rate": page_hit_rate,
        "refusals": refusals,
        "refusal_rate": refusal_rate,
        "jurisdiction_leaks": jurisdiction_leaks,
        "duration_ms": int((time.perf_counter() - t0) * 1000),
        "per_document": {
            k: {"hits": v["hits"], "total": v["total"], "recall": round(v["hits"] / v["total"], 4)}
            for k, v in sorted(doc_stats.items())
        },
        "per_scope": {
            k: {"hits": v["hits"], "total": v["total"], "recall": round(v["hits"] / v["total"], 4)}
            for k, v in sorted(scope_stats.items())
        },
        "failures": failures,
    }
