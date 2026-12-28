"""Add original policy file storage columns to policy_documents (for clickable proof & admin upload).

Revision ID: 0005_policy_file_storage
Revises: 0004_phase5_rag_tables
Create Date: 2026-12-27
"""

import sqlalchemy as sa
from alembic import op

revision = "0005_policy_file_storage"
down_revision = "0004_phase5_rag_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("policy_documents", sa.Column("file_bytes", sa.LargeBinary(), nullable=True))
    op.add_column("policy_documents", sa.Column("file_size_bytes", sa.BigInteger(), nullable=True))
    op.add_column("policy_documents", sa.Column("content_type", sa.String(length=80), nullable=True))
    op.add_column("policy_documents", sa.Column("uploaded_by", sa.String(length=120), nullable=True))


def downgrade() -> None:
    op.drop_column("policy_documents", "uploaded_by")
    op.drop_column("policy_documents", "content_type")
    op.drop_column("policy_documents", "file_size_bytes")
    op.drop_column("policy_documents", "file_bytes")
