"""RAG evaluation runner comparing vector-only, hybrid, and hybrid+rerank.

Measures truthfully:
- doc_recall@5: expected source_id found in top-5
- section_recall@5 (recall@5): expected source_id AND expected section/passage keywords found in top-5
- page_hit@5: expected 1-indexed PDF viewer page matched in top-5 (when specified)
- mrr: mean reciprocal rank of first STRICT (source + section keyword) match
- refusal_rate: unanswerable questions returned `confidence == "not_found"`
- jurisdiction_leaks: cross-jurisdiction chunks returned (MUST be 0)
- Optional persistence into PostgreSQL `rag_eval_runs` and `rag_eval_results`
"""

import json
import time
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.rag import RagEvalResult, RagEvalRun
from app.services.rag_embeddings import DEFAULT_RERANKER_MODEL, get_embedding_model_name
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


def _chunk_matches_section(result: dict[str, Any], expected_keywords: list[str]) -> bool:
    if not expected_keywords:
        return True
    hay = f"{result.get('section', '')} {result.get('content', '')}".lower()
    return any(str(kw).lower() in hay for kw in expected_keywords)


async def run_rag_eval(
    db: AsyncSession,
    mode: str = "hybrid_rerank",
    split: str = "dev",
    top_k: int = 5,
    dataset_path: Path | None = None,
    persist: bool = False,
    version: str = "rag-v2",
) -> dict[str, Any]:
    questions = load_rag_eval_questions(split=split, path=dataset_path)
    t0 = time.perf_counter()

    doc_hits_at_5 = 0
    sec_hits_at_5 = 0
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
    db_rows: list[dict[str, Any]] = []

    for q in questions:
        qt0 = time.perf_counter()
        out = await search_policies_single(
            db,
            q["query"],
            jurisdiction_scope=q["scope"],
            mode=mode,
            top_k=top_k,
            include_neighbors=False,
        )
        qlat = int((time.perf_counter() - qt0) * 1000)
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
            db_rows.append(
                {
                    "question_id": q["id"],
                    "jurisdiction": q["scope"].upper(),
                    "answerable": False,
                    "hit_at_5": False,
                    "reciprocal_rank": Decimal("0.0000"),
                    "citation_ok": None,
                    "refused_correctly": refused,
                    "latency_ms": qlat,
                    "retrieved_json": [
                        {"source_id": r["source_id"], "section": r["section"], "page": r["page"]}
                        for r in results[:3]
                    ],
                }
            )
            continue

        answerable_total += 1
        expected_sources = set(q.get("expected_sources") or [])
        expected_pages = set(q.get("expected_pages") or [])
        expected_keywords = list(q.get("expected_keywords") or [])

        doc_hit = any(r["source_id"] in expected_sources for r in results)
        if doc_hit:
            doc_hits_at_5 += 1

        # Strict section-level match: right document AND expected section/passage keyword
        sec_rank = None
        for idx, r in enumerate(results, start=1):
            if r["source_id"] in expected_sources and _chunk_matches_section(r, expected_keywords):
                sec_rank = idx
                break

        sec_hit = sec_rank is not None
        rr = round(1.0 / sec_rank, 4) if sec_rank is not None else 0.0
        if sec_hit:
            sec_hits_at_5 += 1
            mrr_sum += 1.0 / sec_rank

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
            if any(
                r["source_id"] == sid and _chunk_matches_section(r, expected_keywords)
                for r in results
            ):
                ds["hits"] += 1

        ss = scope_stats.setdefault(q["scope"], {"hits": 0, "total": 0})
        ss["total"] += 1
        if sec_hit:
            ss["hits"] += 1

        if not sec_hit or (page_hit is False):
            failures.append(
                {
                    "id": q["id"],
                    "kind": q["kind"],
                    "scope": q["scope"],
                    "query": q["query"],
                    "expected_sources": sorted(expected_sources),
                    "expected_keywords": expected_keywords,
                    "expected_pages": sorted(expected_pages),
                    "got": [
                        {
                            "source_id": r["source_id"],
                            "section": r["section"],
                            "page": r["page"],
                            "vec": r["vector_score"],
                            "fts": r["fts_score"],
                        }
                        for r in results[:5]
                    ],
                    "hit_doc": doc_hit,
                    "hit_section": sec_hit,
                    "hit_page": page_hit,
                }
            )

        db_rows.append(
            {
                "question_id": q["id"],
                "jurisdiction": q["scope"].upper(),
                "answerable": True,
                "hit_at_5": sec_hit,
                "reciprocal_rank": Decimal(f"{rr:.4f}"),
                "citation_ok": sec_hit and (page_hit is not False),
                "refused_correctly": None,
                "latency_ms": qlat,
                "retrieved_json": [
                    {
                        "source_id": r["source_id"],
                        "section": r["section"],
                        "page": r["page"],
                        "citation": r["citation"],
                    }
                    for r in results[:5]
                ],
            }
        )

    duration_ms = int((time.perf_counter() - t0) * 1000)
    doc_recall_at_5 = round(doc_hits_at_5 / answerable_total, 4) if answerable_total else 0.0
    sec_recall_at_5 = round(sec_hits_at_5 / answerable_total, 4) if answerable_total else 0.0
    mrr = round(mrr_sum / answerable_total, 4) if answerable_total else 0.0
    page_hit_rate = round(page_hits / page_total, 4) if page_total else 0.0
    refusal_rate = round(refusals / unanswerable_total, 4) if unanswerable_total else 0.0
    avg_lat = int(duration_ms / len(questions)) if questions else 0

    run_id_str = None
    if persist:
        run_id = uuid.uuid4()
        run_id_str = str(run_id)
        db.add(
            RagEvalRun(
                id=run_id,
                version=f"{version}-{split}",
                mode=mode,
                embedding_model=get_embedding_model_name(),
                reranker_model=DEFAULT_RERANKER_MODEL if mode == "hybrid_rerank" else None,
                question_count=len(questions),
                recall_at_5=Decimal(f"{sec_recall_at_5:.4f}"),
                mrr=Decimal(f"{mrr:.4f}"),
                citation_accuracy=Decimal(f"{page_hit_rate:.4f}"),
                refusal_rate=Decimal(f"{refusal_rate:.4f}"),
                avg_latency_ms=avg_lat,
            )
        )
        await db.flush()
        for row in db_rows:
            db.add(RagEvalResult(eval_run_id=run_id, **row))
        await db.commit()

    return {
        "eval_run_id": run_id_str,
        "version": f"{version}-{split}",
        "mode": mode,
        "split": split,
        "checks_section": True,
        "question_count": len(questions),
        "answerable_count": answerable_total,
        "unanswerable_count": unanswerable_total,
        "doc_hits_at_5": doc_hits_at_5,
        "doc_recall_at_5": doc_recall_at_5,
        "hits_at_5": sec_hits_at_5,
        "recall_at_5": sec_recall_at_5,
        "mrr": mrr,
        "page_hits": page_hits,
        "page_total": page_total,
        "page_hit_rate": page_hit_rate,
        "refusals": refusals,
        "refusal_rate": refusal_rate,
        "jurisdiction_leaks": jurisdiction_leaks,
        "avg_latency_ms": avg_lat,
        "duration_ms": duration_ms,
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
