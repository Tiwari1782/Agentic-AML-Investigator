"""CLI runner for RAG evaluation (vector vs hybrid vs hybrid_rerank).

Usage (from backend/):
  python -m scripts.run_rag_evals --split dev --modes vector,hybrid,hybrid_rerank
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
from app.services.rag_eval_runner import run_rag_eval


async def _run(split: str, modes: list[str], save_path: Path | None, persist: bool, version: str) -> None:
    eng = build_async_engine(get_settings().database_url)
    sm = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    results = {}
    try:
        async with sm() as db:
            for mode in modes:
                res = await run_rag_eval(db, mode=mode, split=split, persist=persist, version=version)
                results[mode] = res
                print(
                    f"[{split} | {mode:<13}] sec_recall@5={res['recall_at_5']:.4f} ({res['hits_at_5']}/{res['answerable_count']}) "
                    f"doc_recall@5={res['doc_recall_at_5']:.4f} MRR={res['mrr']:.4f} "
                    f"page_hit={res['page_hit_rate']:.4f} ({res['page_hits']}/{res['page_total']}) "
                    f"refusal={res['refusal_rate']:.4f} ({res['refusals']}/{res['unanswerable_count']}) "
                    f"leaks={res['jurisdiction_leaks']} ({res['duration_ms']}ms)"
                )
    finally:
        await eng.dispose()

    if save_path:
        save_path.parent.mkdir(parents=True, exist_ok=True)
        save_path.write_text(json.dumps(results, indent=2), encoding="utf-8")
        print(f"Saved detailed results to {save_path}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=["dev", "held_out", "all"], default="dev")
    ap.add_argument("--modes", default="vector,hybrid,hybrid_rerank")
    ap.add_argument("--save", default=None)
    ap.add_argument("--persist", action="store_true", help="Save eval runs & results into PostgreSQL.")
    ap.add_argument("--version", default="rag-v2")
    args = ap.parse_args()
    modes = [m.strip() for m in args.modes.split(",") if m.strip()]
    asyncio.run(_run(args.split, modes, Path(args.save) if args.save else None, args.persist, args.version))


if __name__ == "__main__":
    main()
