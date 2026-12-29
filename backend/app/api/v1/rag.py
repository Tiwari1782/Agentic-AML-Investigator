"""Admin-only Policy Knowledge Center API (storage, upload, approve, delete, serve file, search)."""

import hashlib
import re
import tempfile
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import require_admin
from app.models.core import User
from app.models.rag import PolicyDocument, RagEvalResult, RagEvalRun
from app.services.rag_guardrails import validate_rag_query
from app.services.rag_indexer import index_one_document
from app.services.rag_search import search_policies_by_scope

router = APIRouter(prefix="/api/admin/rag", tags=["admin-rag"])

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB hard limit
ALLOWED_EXTENSIONS = {".pdf", ".md"}
ALLOWED_JURISDICTIONS = {"US-DEMO", "US", "IN", "INTL"}


class RagSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=500)
    jurisdiction_scope: str = Field(default="us")
    mode: str = Field(default="hybrid_rerank")
    top_k: int = Field(default=5, ge=1, le=12)


def _slugify(value: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", (value or "").lower()).strip("_")
    return (s or "uploaded_doc")[:55]


@router.get("/documents")
async def list_policy_documents(
    _admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    rows = (
        await db.execute(
            select(
                PolicyDocument.id,
                PolicyDocument.source_id,
                PolicyDocument.title,
                PolicyDocument.authority,
                PolicyDocument.jurisdiction,
                PolicyDocument.doc_type,
                PolicyDocument.version,
                PolicyDocument.effective_date,
                PolicyDocument.synthetic,
                PolicyDocument.approved,
                PolicyDocument.file_path,
                PolicyDocument.file_size_bytes,
                PolicyDocument.content_type,
                PolicyDocument.page_count,
                PolicyDocument.chunk_count,
                PolicyDocument.index_status,
                PolicyDocument.uploaded_by,
                PolicyDocument.created_at,
            ).order_by(PolicyDocument.jurisdiction.asc(), PolicyDocument.title.asc())
        )
    ).all()
    total_storage = int(
        await db.scalar(select(func.coalesce(func.sum(PolicyDocument.file_size_bytes), 0))) or 0
    )
    docs = [
        {
            "id": str(r.id),
            "source_id": r.source_id,
            "title": r.title,
            "authority": r.authority,
            "jurisdiction": r.jurisdiction,
            "doc_type": r.doc_type,
            "version": r.version,
            "effective_date": r.effective_date,
            "synthetic": bool(r.synthetic),
            "approved": bool(r.approved),
            "has_file": bool(r.file_size_bytes and r.file_size_bytes > 0),
            "file_size_bytes": int(r.file_size_bytes or 0),
            "content_type": r.content_type,
            "page_count": int(r.page_count or 0),
            "chunk_count": int(r.chunk_count or 0),
            "index_status": r.index_status,
            "uploaded_by": r.uploaded_by,
            "file_url": f"/api/admin/rag/documents/{r.source_id}/file",
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
    return {"documents": docs, "total_storage_bytes": total_storage, "count": len(docs)}


@router.get("/documents/{source_id}/file")
async def serve_policy_file(
    source_id: str,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Serve the stored original PDF or Markdown bytes ONLY to logged-in admins."""
    doc = await db.scalar(select(PolicyDocument).where(PolicyDocument.source_id == source_id))
    if doc is None:
        raise HTTPException(status_code=404, detail="Policy document not found")
    if not doc.file_bytes:
        raise HTTPException(status_code=404, detail="Original file bytes are not stored for this document")
    media_type = doc.content_type or (
        "application/pdf" if doc.doc_type == "PDF" else "text/markdown; charset=utf-8"
    )
    ext = ".pdf" if doc.doc_type == "PDF" else ".md"
    safe_name = f"{_slugify(doc.source_id)}{ext}"
    return Response(
        content=bytes(doc.file_bytes),
        media_type=media_type,
        headers={
            "Content-Disposition": f'inline; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "SAMEORIGIN",
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/documents/upload")
async def upload_policy_document(
    file: UploadFile = File(...),
    title: str = Form(...),
    jurisdiction: str = Form(...),
    authority: str = Form("Admin Upload"),
    effective_date: str | None = Form(None),
    admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Admin-only PDF/Markdown upload (10 MB max, duplicate SHA-256 block, approved=false default)."""
    orig_name = Path(file.filename or "").name
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Only .pdf and .md policy files are allowed.")

    jur = (jurisdiction or "").strip().upper()
    if jur not in ALLOWED_JURISDICTIONS:
        raise HTTPException(status_code=400, detail=f"Invalid jurisdiction. Allowed: {sorted(ALLOWED_JURISDICTIONS)}")

    clean_title = (title or "").strip()[:240]
    if not clean_title:
        raise HTTPException(status_code=400, detail="Document title is required.")

    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds the 10 MB upload limit.")

    if ext == ".pdf" and not raw.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Invalid PDF file header.")

    digest = hashlib.sha256(raw).hexdigest()
    dup = await db.scalar(select(PolicyDocument).where(PolicyDocument.sha256 == digest))
    if dup is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Duplicate file already exists as '{dup.title}' ({dup.source_id}).",
        )

    source_id = f"upload_{_slugify(clean_title)}_{uuid.uuid4().hex[:6]}"
    doc_type = "PDF" if ext == ".pdf" else "MD"
    content_type = "application/pdf" if doc_type == "PDF" else "text/markdown; charset=utf-8"

    doc = PolicyDocument(
        id=uuid.uuid4(),
        source_id=source_id,
        title=clean_title,
        authority=(authority or "Admin Upload").strip()[:80],
        jurisdiction=jur,
        doc_type=doc_type,
        version="upload-1.0",
        effective_date=(effective_date or "").strip()[:32] or None,
        synthetic=False,
        # Security rule: uploaded docs remain unused by the agent until admin explicitly approves.
        approved=False,
        sha256=digest,
        file_path=f"db://{source_id}{ext}",
        file_bytes=raw,
        file_size_bytes=len(raw),
        content_type=content_type,
        uploaded_by=str(admin.get("email") or admin.get("id") or "admin"),
        index_status="PENDING",
    )
    db.add(doc)
    await db.commit()

    # Parse, embed, and index via a temporary file cleaned up immediately after.
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            tmp.write(raw)
            tmp_path = Path(tmp.name)
        idx_res = await index_one_document(
            db,
            {
                "source_id": source_id,
                "title": clean_title,
                "authority": doc.authority,
                "jurisdiction": jur,
                "doc_type": doc_type,
                "version": "upload-1.0",
                "effective_date": doc.effective_date,
                "synthetic": False,
                "approved": False,
                "file_path": doc.file_path,
                "abs_path": tmp_path,
            },
            force=True,
        )
    finally:
        if tmp_path and tmp_path.exists():
            tmp_path.unlink(missing_ok=True)

    return {
        "source_id": source_id,
        "title": clean_title,
        "jurisdiction": jur,
        "approved": False,
        "file_size_bytes": len(raw),
        "index_result": idx_res,
        "file_url": f"/api/admin/rag/documents/{source_id}/file",
    }


@router.post("/documents/{source_id}/approve")
async def approve_policy_document(
    source_id: str,
    approved: bool = True,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    doc = await db.scalar(select(PolicyDocument).where(PolicyDocument.source_id == source_id))
    if doc is None:
        raise HTTPException(status_code=404, detail="Policy document not found")
    doc.approved = bool(approved)
    await db.commit()
    return {"source_id": source_id, "approved": doc.approved}


@router.delete("/documents/{source_id}")
async def delete_policy_document(
    source_id: str,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    doc = await db.scalar(select(PolicyDocument).where(PolicyDocument.source_id == source_id))
    if doc is None:
        raise HTTPException(status_code=404, detail="Policy document not found")
    await db.delete(doc)
    await db.commit()
    return {"deleted": True, "source_id": source_id}


@router.post("/search")
async def admin_rag_search(
    body: RagSearchRequest,
    _admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    check = validate_rag_query(body.query)
    if not check["ok"]:
        raise HTTPException(status_code=400, detail=check["reason"])
    return await search_policies_by_scope(
        db=db,
        query=check["cleaned"],
        jurisdiction_scope=body.jurisdiction_scope,
        mode=body.mode,
        top_k=body.top_k,
    )


@router.get("/evals")
async def get_rag_evals(
    run_id: str | None = None,
    _admin: dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return real stored RAG evaluation runs, per-scope/per-doc stats, and failures from PostgreSQL."""
    runs = (
        await db.execute(select(RagEvalRun).order_by(RagEvalRun.created_at.desc()).limit(25))
    ).scalars().all()
    if not runs:
        return {"runs": [], "selected_run": None, "results": [], "per_scope": [], "failed_questions": []}

    target = runs[0]
    if run_id:
        try:
            uid = uuid.UUID(run_id)
            matched = next((r for r in runs if r.id == uid), None)
            if matched is not None:
                target = matched
        except ValueError:
            pass

    rows = (
        await db.execute(
            select(RagEvalResult)
            .where(RagEvalResult.eval_run_id == target.id)
            .order_by(RagEvalResult.question_id.asc())
        )
    ).scalars().all()

    by_scope: dict[str, dict[str, int]] = {}
    failed: list[dict[str, Any]] = []
    answerable_hits = 0
    answerable_total = 0
    unanswerable_ok = 0
    unanswerable_total = 0

    for row in rows:
        if row.answerable:
            answerable_total += 1
            if row.hit_at_5:
                answerable_hits += 1
            sc = by_scope.setdefault(row.jurisdiction, {"hits": 0, "total": 0})
            sc["total"] += 1
            if row.hit_at_5:
                sc["hits"] += 1
            if not row.hit_at_5 or row.citation_ok is False:
                failed.append(
                    {
                        "question_id": row.question_id,
                        "jurisdiction": row.jurisdiction,
                        "answerable": True,
                        "hit_section": bool(row.hit_at_5),
                        "page_ok": row.citation_ok,
                        "retrieved": (row.retrieved_json or [])[:3],
                    }
                )
        else:
            unanswerable_total += 1
            if row.refused_correctly:
                unanswerable_ok += 1
            else:
                failed.append(
                    {
                        "question_id": row.question_id,
                        "jurisdiction": row.jurisdiction,
                        "answerable": False,
                        "hit_section": False,
                        "page_ok": False,
                        "retrieved": (row.retrieved_json or [])[:3],
                    }
                )

    def _fmt_run(r: RagEvalRun) -> dict[str, Any]:
        return {
            "id": str(r.id),
            "version": r.version,
            "mode": r.mode,
            "embedding_model": r.embedding_model,
            "reranker_model": r.reranker_model,
            "question_count": r.question_count,
            "recall_at_5": float(r.recall_at_5) if r.recall_at_5 is not None else None,
            "mrr": float(r.mrr) if r.mrr is not None else None,
            "citation_accuracy": float(r.citation_accuracy) if r.citation_accuracy is not None else None,
            "refusal_rate": float(r.refusal_rate) if r.refusal_rate is not None else None,
            "avg_latency_ms": r.avg_latency_ms,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }

    return {
        "runs": [_fmt_run(r) for r in runs],
        "selected_run": _fmt_run(target),
        "answerable_hits": answerable_hits,
        "answerable_total": answerable_total,
        "unanswerable_ok": unanswerable_ok,
        "unanswerable_total": unanswerable_total,
        "per_scope": [
            {"scope": k, "hits": v["hits"], "total": v["total"], "recall": round(v["hits"] / v["total"], 4)}
            for k, v in sorted(by_scope.items())
        ],
        "failed_questions": failed,
    }
