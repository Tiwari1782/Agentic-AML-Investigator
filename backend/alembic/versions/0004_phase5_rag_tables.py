"""Phase 5: Policy Knowledge Center RAG tables (pgvector + FTS + separate RAG evals).

Revision ID: 0004_phase5_rag_tables
Revises: 0003_phase3_append_only_ai
Create Date: 2026-12-26
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004_phase5_rag_tables"
down_revision = "0003_phase3_append_only_ai"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "policy_documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("source_id", sa.String(80), nullable=False, unique=True),
        sa.Column("title", sa.String(240), nullable=False),
        sa.Column("authority", sa.String(80), nullable=False),
        sa.Column("jurisdiction", sa.String(16), nullable=False),
        sa.Column("doc_type", sa.String(10), nullable=False),
        sa.Column("version", sa.String(40), nullable=False, server_default="1.0"),
        sa.Column("effective_date", sa.String(32), nullable=True),
        sa.Column("synthetic", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("approved", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("sha256", sa.String(64), nullable=True),
        sa.Column("file_path", sa.String(300), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("chunk_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("index_status", sa.String(16), nullable=False, server_default="PENDING"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "jurisdiction IN ('US-DEMO', 'US', 'IN', 'INTL')",
            name="ck_policy_doc_jurisdiction",
        ),
        sa.CheckConstraint("doc_type IN ('MD', 'PDF')", name="ck_policy_doc_type"),
        sa.CheckConstraint(
            "index_status IN ('PENDING', 'INDEXED', 'FAILED', 'MISSING')",
            name="ck_policy_doc_index_status",
        ),
    )
    op.create_index("ix_policy_documents_jurisdiction", "policy_documents", ["jurisdiction"])

    op.create_table(
        "policy_chunks",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "document_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("policy_documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_id", sa.String(80), nullable=False),
        sa.Column("authority", sa.String(80), nullable=False),
        sa.Column("jurisdiction", sa.String(16), nullable=False),
        sa.Column("section", sa.String(200), nullable=False),
        sa.Column("page", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("chunk_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("content_masked", sa.Text(), nullable=False),
        sa.Column("tsv", postgresql.TSVECTOR(), nullable=True),
        sa.Column("embedding_model", sa.String(120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "jurisdiction IN ('US-DEMO', 'US', 'IN', 'INTL')",
            name="ck_policy_chunk_jurisdiction",
        ),
    )
    op.create_index("idx_policy_chunks_doc", "policy_chunks", ["document_id"])
    op.create_index("idx_policy_chunks_jurisdiction", "policy_chunks", ["jurisdiction"])
    op.execute("CREATE INDEX idx_policy_chunks_tsv ON policy_chunks USING GIN (tsv);")
    # 384-dim pgvector column for free local embeddings (e.g. BAAI/bge-small-en-v1.5).
    op.execute("ALTER TABLE policy_chunks ADD COLUMN embedding vector(384);")
    op.execute(
        "CREATE INDEX idx_policy_chunks_embedding ON policy_chunks "
        "USING hnsw (embedding vector_cosine_ops);"
    )

    op.create_table(
        "rag_eval_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("version", sa.String(64), nullable=False),
        sa.Column("mode", sa.String(24), nullable=False),
        sa.Column("embedding_model", sa.String(120), nullable=False),
        sa.Column("reranker_model", sa.String(120), nullable=True),
        sa.Column("question_count", sa.Integer(), nullable=False),
        sa.Column("recall_at_5", sa.Numeric(5, 4), nullable=True),
        sa.Column("mrr", sa.Numeric(5, 4), nullable=True),
        sa.Column("citation_accuracy", sa.Numeric(5, 4), nullable=True),
        sa.Column("refusal_rate", sa.Numeric(5, 4), nullable=True),
        sa.Column("avg_latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_rag_eval_runs_version", "rag_eval_runs", ["version"])

    op.create_table(
        "rag_eval_results",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "eval_run_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("rag_eval_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("question_id", sa.String(64), nullable=False),
        sa.Column("jurisdiction", sa.String(16), nullable=False),
        sa.Column("answerable", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("hit_at_5", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("reciprocal_rank", sa.Numeric(5, 4), nullable=False, server_default="0.0000"),
        sa.Column("citation_ok", sa.Boolean(), nullable=True),
        sa.Column("refused_correctly", sa.Boolean(), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("retrieved_json", postgresql.JSONB(), nullable=True),
    )
    op.create_index("idx_rag_eval_results_run", "rag_eval_results", ["eval_run_id"])

    op.create_table(
        "rag_query_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("actor", sa.String(64), nullable=False),
        sa.Column("query_masked", sa.Text(), nullable=False),
        sa.Column("jurisdiction_filter", sa.String(24), nullable=False),
        sa.Column("mode", sa.String(24), nullable=False),
        sa.Column("refused", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("stages_json", postgresql.JSONB(), nullable=True),
        sa.Column("citations_json", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("rag_query_logs")
    op.drop_index("idx_rag_eval_results_run", table_name="rag_eval_results")
    op.drop_table("rag_eval_results")
    op.drop_index("ix_rag_eval_runs_version", table_name="rag_eval_runs")
    op.drop_table("rag_eval_runs")
    op.execute("DROP INDEX IF EXISTS idx_policy_chunks_embedding;")
    op.execute("DROP INDEX IF EXISTS idx_policy_chunks_tsv;")
    op.drop_index("idx_policy_chunks_jurisdiction", table_name="policy_chunks")
    op.drop_index("idx_policy_chunks_doc", table_name="policy_chunks")
    op.drop_table("policy_chunks")
    op.drop_index("ix_policy_documents_jurisdiction", table_name="policy_documents")
    op.drop_table("policy_documents")
