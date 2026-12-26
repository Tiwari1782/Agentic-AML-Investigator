"""Phase 5 Part 2 tests (CI-safe — uses small in-memory/temp fixtures, NO external PDFs)."""

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest

from app.mcp.registry import discover_all_tools, execute_mcp_tool
from app.services.rag_parser import (
    _detect_repeated_headers_footers,
    mask_policy_text,
    parse_markdown_chunks,
)
from app.services.rag_search import _allowed_jurisdictions, _rrf_fuse


def test_markdown_section_parser_keeps_heading_hierarchy_and_masks_pii():
    with TemporaryDirectory() as tmp:
        p = Path(tmp) / "fixture.md"
        p.write_text(
            "# Structuring Policy\n\n"
            "## Thresholds\n"
            "Review cash deposits near $10,000 for account FL1000000017 or user alice@example.com.\n\n"
            "### Exceptions\n"
            "Exempt documented payroll deposits.\n",
            encoding="utf-8",
        )
        pages, chunks = parse_markdown_chunks(p, "Fixture")
        assert pages == 1
        assert len(chunks) >= 2
        assert "Structuring Policy > Thresholds" in chunks[0]["section"]
        assert "FL1000000017" not in chunks[0]["content_masked"]
        assert "alice@example.com" not in chunks[0]["content_masked"]
        assert "[account-redacted]" in chunks[0]["content_masked"]
        assert "[email-redacted]" in chunks[0]["content_masked"]
        assert any("Exceptions" in c["section"] for c in chunks)


def test_repeated_header_footer_detector_strips_noise():
    pages = [
        [
            "CONFIDENTIAL DRAFT",
            "Header subline",
            f"Unique section {i} body text here.",
            "More body copy on page",
            "Footer subline",
            "Page Footer Corp",
        ]
        for i in range(6)
    ]
    repeated = _detect_repeated_headers_footers(pages)
    assert "CONFIDENTIAL DRAFT" in repeated
    assert "Page Footer Corp" in repeated
    assert "Unique section 0 body text here." not in repeated


def test_jurisdiction_isolation_mapping():
    us_allowed = _allowed_jurisdictions("us")
    in_allowed = _allowed_jurisdictions("in")
    assert "US-DEMO" in us_allowed and "US" in us_allowed and "INTL" in us_allowed
    assert "IN" not in us_allowed, "US default must NEVER include India rules"
    assert "IN" in in_allowed and "INTL" in in_allowed
    assert "US" not in in_allowed and "US-DEMO" not in in_allowed, "India must NEVER include US rules"


def test_rrf_fusion_boosts_chunks_found_by_both_retrievers():
    vec_hits = [
        {"id": 1, "vector_score": 0.80, "title": "DocA"},
        {"id": 2, "vector_score": 0.78, "title": "DocB"},
    ]
    fts_hits = [
        {"id": 2, "fts_score": 0.90, "title": "DocB"},
        {"id": 3, "fts_score": 0.50, "title": "DocC"},
    ]
    fused = _rrf_fuse(vec_hits, fts_hits)
    assert fused[0]["id"] == 2, "Chunk ranked in both vector & FTS must fuse to #1"
    assert fused[0]["rrf_score"] > fused[1]["rrf_score"]


def test_search_policies_mcp_tool_discovered_without_caller_role():
    tools = asyncio.run(discover_all_tools())
    match = next((t for t in tools if t["name"] == "search_policies"), None)
    assert match is not None, "search_policies must be registered in files_server"
    assert match["server"] == "mcp_files"
    props = (match.get("input_schema") or {}).get("properties") or {}
    assert "caller_role" not in props
    assert "jurisdiction_scope" in props

    with pytest.raises(Exception):
        asyncio.run(execute_mcp_tool("search_policies", {"query": "structuring"}, authenticated_role="CUSTOMER"))


def test_mask_policy_text_redacts_uuids():
    uid = "11111111-2222-3333-4444-555555555555"
    out = mask_policy_text(f"Ref {uid}")
    assert uid not in out
    assert "[id-redacted]" in out


def test_dedupe_chunks_removes_duplicate_index_and_content():
    from app.services.rag_indexer import dedupe_chunks

    sample = [
        {"chunk_index": 0, "page": 1, "content_masked": "Same text"},
        {"chunk_index": 0, "page": 1, "content_masked": "Same text"},
        {"chunk_index": 1, "page": 1, "content_masked": "Same text"},
        {"chunk_index": 2, "page": 1, "content_masked": "Different text"},
    ]
    deduped = dedupe_chunks(sample)
    assert len(deduped) == 2
    assert [c["chunk_index"] for c in deduped] == [0, 2]
