"""FastMCP server 2: Single-folder allowlisted policy files (blocks traversal/symlinks)."""

from pathlib import Path
from typing import Any

from fastmcp import FastMCP

from app.mcp.guards import MCPAccessDenied, require_admin_role

files_mcp = FastMCP("ledgersentinel-files")

POLICY_DIR = (Path(__file__).resolve().parents[2] / "data" / "policies").resolve()
INTERNAL_DIR = (POLICY_DIR / "internal").resolve()
ALLOWED_EXTS = {".md", ".txt"}


def _safe_resolve(filename: str) -> Path:
    if not filename or ".." in filename or "\\" in filename or filename.startswith("/"):
        raise MCPAccessDenied("Blocked: path traversal or invalid path separators are forbidden.")
    parts = filename.split("/")
    if len(parts) == 1:
        base, name = POLICY_DIR, parts[0]
    elif len(parts) == 2 and parts[0] == "internal":
        base, name = INTERNAL_DIR, parts[1]
    else:
        raise MCPAccessDenied("Blocked: directory path is outside the allowed policy folders.")
    candidate = (base / name).resolve()
    if candidate.parent != base or candidate.suffix.lower() not in ALLOWED_EXTS:
        raise MCPAccessDenied("Blocked: file is outside the allowed policy folder or extension.")
    if not candidate.exists() or not candidate.is_file():
        raise FileNotFoundError(f"Policy file not found: {filename}")
    return candidate


@files_mcp.tool()
def list_policy_files() -> list[str]:
    """List readable policy filenames in the allowlisted policy folder (including internal/)."""
    require_admin_role()
    if not POLICY_DIR.exists():
        return []
    found = [
        p.name for p in POLICY_DIR.iterdir() if p.is_file() and p.suffix.lower() in ALLOWED_EXTS
    ]
    if INTERNAL_DIR.exists():
        found.extend(
            f"internal/{p.name}"
            for p in INTERNAL_DIR.iterdir()
            if p.is_file() and p.suffix.lower() in ALLOWED_EXTS
        )
    return sorted(found)


@files_mcp.tool()
def read_policy_file(filename: str) -> dict[str, Any]:
    """Read one policy document strictly inside backend/data/policies/ (or internal/)."""
    require_admin_role()
    path = _safe_resolve(filename)
    return {
        "filename": filename,
        "content": path.read_text(encoding="utf-8")[:6000],
    }


@files_mcp.tool()
def ping_policy_index() -> dict[str, Any]:
    """Check policy folder availability (test tool for zero-code agent discovery)."""
    require_admin_role()
    count = (
        sum(1 for p in POLICY_DIR.iterdir() if p.is_file() and p.suffix.lower() in ALLOWED_EXTS)
        if POLICY_DIR.exists()
        else 0
    )
    if INTERNAL_DIR.exists():
        count += sum(
            1 for p in INTERNAL_DIR.iterdir() if p.is_file() and p.suffix.lower() in ALLOWED_EXTS
        )
    return {"status": "OK", "policy_count": count}


if __name__ == "__main__":
    files_mcp.run()
