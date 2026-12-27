"""Store original bytes of the 13 existing policy documents in PostgreSQL and report DB size before/after.

Usage (from backend/):
  python -m scripts.store_policy_files
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.core.database import build_async_engine
from app.services.rag_indexer import discover_policy_sources
from app.services.rag_parser import sha256_file


async def _measure(db: AsyncSession) -> tuple[str, int, str]:
    tbl_sz = await db.scalar(text("SELECT pg_size_pretty(pg_total_relation_size('policy_documents'))"))
    tbl_bytes = int(await db.scalar(text("SELECT pg_total_relation_size('policy_documents')")) or 0)
    db_sz = await db.scalar(text("SELECT pg_size_pretty(pg_database_size(current_database()))"))
    return str(tbl_sz), tbl_bytes, str(db_sz)


async def main() -> None:
    eng = build_async_engine(get_settings().database_url)
    sm = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    try:
        async with sm() as db:
            b_tbl, b_bytes, b_db = await _measure(db)
            print(f"BEFORE: policy_documents={b_tbl} ({b_bytes} bytes), full_db={b_db}")

            stored = 0
            total_file_bytes = 0
            for spec in discover_policy_sources():
                p: Path = spec["abs_path"]
                if not p.exists():
                    print(f"  MISSING  {spec['source_id']} ({p})")
                    continue
                data = p.read_bytes()
                sz = len(data)
                digest = sha256_file(p)
                ctype = "application/pdf" if spec["doc_type"] == "PDF" else "text/markdown; charset=utf-8"
                res = await db.execute(
                    text(
                        """
                        UPDATE policy_documents
                        SET file_bytes = :b,
                            file_size_bytes = :sz,
                            content_type = :ct,
                            sha256 = COALESCE(sha256, :sha),
                            uploaded_by = COALESCE(uploaded_by, 'seed-backfill')
                        WHERE source_id = :sid
                        """
                    ),
                    {"b": data, "sz": sz, "ct": ctype, "sha": digest, "sid": spec["source_id"]},
                )
                await db.commit()
                if res.rowcount:
                    stored += 1
                    total_file_bytes += sz
                    print(f"  STORED   {spec['source_id']:<36} {sz:>10,} bytes  ({ctype})")

            a_tbl, a_bytes, a_db = await _measure(db)
            print(f"STORED {stored} files ({total_file_bytes:,} raw bytes)")
            print(f"AFTER:  policy_documents={a_tbl} ({a_bytes} bytes), full_db={a_db}")
    finally:
        await eng.dispose()


if __name__ == "__main__":
    asyncio.run(main())
