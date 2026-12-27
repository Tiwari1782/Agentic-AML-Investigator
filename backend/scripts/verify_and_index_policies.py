"""Inspect all official PDFs in external/ and index changed policy docs into PostgreSQL.

Usage (from backend/):
  python -m scripts.verify_and_index_policies --inspect-only
  python -m scripts.verify_and_index_policies --index
  python -m scripts.verify_and_index_policies --sample-searches
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.core.database import build_async_engine
from app.services.rag_indexer import discover_policy_sources, index_all_policies
from app.services.rag_parser import inspect_pdf
from app.services.rag_search import search_policies_by_scope


def do_inspect() -> None:
    print("=== OFFICIAL PDF INSPECTION ===")
    for spec in discover_policy_sources():
        if spec["doc_type"] != "PDF":
            continue
        p: Path = spec["abs_path"]
        if not p.exists():
            print(f"MISSING  {spec['source_id']} ({spec['jurisdiction']} / {spec['authority']})")
            continue
        info = inspect_pdf(p)
        status = "READABLE" if info["readable"] else "UNREADABLE_OR_SCANNED"
        print(
            f"{status:<22} {info['name']:<36} [{spec['jurisdiction']:<4}] "
            f"pages={info['page_count']:<4} title={info['pdf_title'] or spec['title']}"
        )


async def do_index(force: bool) -> None:
    eng = build_async_engine(get_settings().database_url)
    sm = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    try:
        async with sm() as db:
            res = await index_all_policies(db, force=force)
            print(json.dumps(res, indent=2))
    finally:
        await eng.dispose()


async def do_samples() -> None:
    eng = build_async_engine(get_settings().database_url)
    sm = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    try:
        async with sm() as db:
            for label, q, scope in [
                ("US structuring threshold", "cash transaction structuring below $10,000 red flags", "us"),
                ("US mule & layering", "money mule pass-through account laundering indicators", "us"),
                ("India KYC & STR rules", "Reserve Bank KYC suspicious transaction report STR obligation PMLA", "in"),
                ("India FIU trends", "FIU-IND STR trend analysis reporting entities", "in"),
            ]:
                out = await search_policies_by_scope(db, q, jurisdiction_scope=scope, mode="hybrid_rerank", top_k=3)
                print(f"\n=== SAMPLE: {label} (scope={scope}, confidence={out['confidence']}, reranked={out['reranked']}, {out['duration_ms']}ms) ===")
                for r in out["results"]:
                    print(f"  - {r['citation']} | vec={r['vector_score']} fts={r['fts_score']} rrf={r['rrf_score']} rr={r['rerank_score']}")
    finally:
        await eng.dispose()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--inspect-only", action="store_true")
    ap.add_argument("--index", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--sample-searches", action="store_true")
    args = ap.parse_args()

    if args.inspect_only or (not args.index and not args.sample_searches):
        do_inspect()
    if args.index:
        asyncio.run(do_index(force=args.force))
    if args.sample_searches:
        asyncio.run(do_samples())


if __name__ == "__main__":
    main()
