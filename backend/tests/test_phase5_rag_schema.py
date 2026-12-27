"""Phase 5 Part 1 tests: RAG schema constraints, policy source layout & path guard."""

import asyncio
from pathlib import Path

import pytest

from app.mcp.files_server import _safe_resolve, list_policy_files
from app.mcp.guards import MCPAccessDenied, session_role_context
from app.models.rag import PolicyDocument


def test_internal_policies_present_and_old_files_removed():
    policy_dir = Path(__file__).resolve().parents[1] / "data" / "policies"
    assert not (policy_dir / "aml_rings_mules_travel.md").exists()
    assert not (policy_dir / "aml_structuring_and_velocity.md").exists()
    internal = sorted(p.name for p in (policy_dir / "internal").glob("*.md"))
    assert internal == [
        "impossible_travel.md",
        "investigation_procedure.md",
        "laundering_rings.md",
        "mule_accounts.md",
        "rapid_transfers.md",
        "structuring.md",
    ]


def test_files_server_allows_internal_and_blocks_external_or_traversal():
    with session_role_context("ADMIN"):
        listed = list_policy_files.fn() if hasattr(list_policy_files, "fn") else asyncio.run(
            __import__("app.mcp.registry", fromlist=["execute_mcp_tool"]).execute_mcp_tool(
                "list_policy_files", {}, authenticated_role="ADMIN"
            )
        )[1]
    assert "internal/structuring.md" in listed
    assert _safe_resolve("internal/structuring.md").exists()

    with pytest.raises(MCPAccessDenied):
        _safe_resolve("external/fiu_ind_brochure.pdf")
    with pytest.raises(MCPAccessDenied):
        _safe_resolve("internal/../.env")
    with pytest.raises(MCPAccessDenied):
        _safe_resolve("internal/../../secret.md")


def test_policy_document_defaults_unapproved_for_uploads():
    col = PolicyDocument.__table__.c.approved
    assert col.server_default is not None
    assert str(col.server_default.arg).lower() == "false"
