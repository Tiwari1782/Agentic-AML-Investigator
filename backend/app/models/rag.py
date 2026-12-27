"""SQLAlchemy ORM models for Phase 5 Policy Knowledge Center (RAG + Guardrails)."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class PolicyDocument(Base):
    __tablename__ = "policy_documents"
    __table_args__ = (
        CheckConstraint(
            "jurisdiction IN ('US-DEMO', 'US', 'IN', 'INTL')",
            name="ck_policy_doc_jurisdiction",
        ),
        CheckConstraint(
            "doc_type IN ('MD', 'PDF')",
            name="ck_policy_doc_type",
        ),
        CheckConstraint(
            "index_status IN ('PENDING', 'INDEXED', 'FAILED', 'MISSING')",
            name="ck_policy_doc_index_status",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_id: Mapped[str] = mapped_column(String(80), nullable=False, unique=True, index=True)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    authority: Mapped[str] = mapped_column(String(80), nullable=False)
    jurisdiction: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    doc_type: Mapped[str] = mapped_column(String(10), nullable=False)
    version: Mapped[str] = mapped_column(String(40), nullable=False, server_default="1.0")
    effective_date: Mapped[str | None] = mapped_column(String(32), nullable=True)
    synthetic: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    # Condition #4: uploaded docs are NOT used by the agent until an admin approves them.
    approved: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    file_path: Mapped[str] = mapped_column(String(300), nullable=False)
    file_bytes: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    file_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(80), nullable=True)
    uploaded_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    chunk_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    index_status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="PENDING")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class PolicyChunk(Base):
    __tablename__ = "policy_chunks"
    __table_args__ = (
        CheckConstraint(
            "jurisdiction IN ('US-DEMO', 'US', 'IN', 'INTL')",
            name="ck_policy_chunk_jurisdiction",
        ),
        Index("idx_policy_chunks_doc", "document_id"),
        Index("idx_policy_chunks_jurisdiction", "jurisdiction"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("policy_documents.id", ondelete="CASCADE"), nullable=False
    )
    source_id: Mapped[str] = mapped_column(String(80), nullable=False)
    authority: Mapped[str] = mapped_column(String(80), nullable=False)
    jurisdiction: Mapped[str] = mapped_column(String(16), nullable=False)
    section: Mapped[str] = mapped_column(String(200), nullable=False)
    page: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    content_masked: Mapped[str] = mapped_column(Text, nullable=False)
    tsv: Mapped[str | None] = mapped_column(TSVECTOR, nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class RagEvalRun(Base):
    """Strictly separate from agent eval_runs (condition #6)."""

    __tablename__ = "rag_eval_runs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    version: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    mode: Mapped[str] = mapped_column(String(24), nullable=False)  # vector | hybrid | hybrid_rerank
    embedding_model: Mapped[str] = mapped_column(String(120), nullable=False)
    reranker_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    question_count: Mapped[int] = mapped_column(Integer, nullable=False)
    recall_at_5: Mapped[Decimal | None] = mapped_column(Numeric(5, 4), nullable=True)
    mrr: Mapped[Decimal | None] = mapped_column(Numeric(5, 4), nullable=True)
    citation_accuracy: Mapped[Decimal | None] = mapped_column(Numeric(5, 4), nullable=True)
    refusal_rate: Mapped[Decimal | None] = mapped_column(Numeric(5, 4), nullable=True)
    avg_latency_ms: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class RagEvalResult(Base):
    __tablename__ = "rag_eval_results"
    __table_args__ = (Index("idx_rag_eval_results_run", "eval_run_id"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    eval_run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("rag_eval_runs.id", ondelete="CASCADE"), nullable=False
    )
    question_id: Mapped[str] = mapped_column(String(64), nullable=False)
    jurisdiction: Mapped[str] = mapped_column(String(16), nullable=False)
    answerable: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    hit_at_5: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    reciprocal_rank: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False, server_default="0.0000")
    citation_ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    refused_correctly: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    retrieved_json: Mapped[list | None] = mapped_column(JSONB, nullable=True)


class RagQueryLog(Base):
    __tablename__ = "rag_query_logs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    actor: Mapped[str] = mapped_column(String(64), nullable=False)
    query_masked: Mapped[str] = mapped_column(Text, nullable=False)
    jurisdiction_filter: Mapped[str] = mapped_column(String(24), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), nullable=False)
    refused: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    stages_json: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    citations_json: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
