import re

from app.main import create_app

# Snapshot of the 29 admin routes ported from legacy Node server/routes/adminRoutes.js
# (archived at git tag `node-mysql-version`).
LEGACY_ADMIN_ROUTES: set[tuple[str, str]] = {
    ("GET", "/api/admin/account/{param}"),
    ("GET", "/api/admin/audit-chain-verify"),
    ("GET", "/api/admin/audit-trail"),
    ("GET", "/api/admin/backup"),
    ("GET", "/api/admin/backup/info"),
    ("GET", "/api/admin/chart"),
    ("GET", "/api/admin/dashboard"),
    ("GET", "/api/admin/dbms-concepts"),
    ("GET", "/api/admin/explain-fraud"),
    ("GET", "/api/admin/fraud-alerts"),
    ("GET", "/api/admin/fraud-summary"),
    ("GET", "/api/admin/laundering-rings"),
    ("GET", "/api/admin/pending-loans"),
    ("GET", "/api/admin/phase3-stats"),
    ("GET", "/api/admin/spatial-logs"),
    ("GET", "/api/admin/system-monitor"),
    ("GET", "/api/admin/system-status"),
    ("GET", "/api/admin/ticker"),
    ("GET", "/api/admin/user/{param}"),
    ("GET", "/api/admin/users"),
    ("GET", "/api/admin/window-analytics"),
    ("DELETE", "/api/admin/user/{param}"),
    ("PATCH", "/api/admin/freeze/{param}"),
    ("PATCH", "/api/admin/user/{param}/reset-password"),
    ("POST", "/api/admin/isolation-test"),
    ("POST", "/api/admin/loan/{param}/{param}"),
    ("POST", "/api/admin/point-in-time"),
    ("POST", "/api/admin/supply"),
    ("POST", "/api/admin/system-lockdown"),
}


def _extract_fastapi_admin_routes() -> set[tuple[str, str]]:
    app = create_app()
    routes = set()
    for path, methods_map in app.openapi().get("paths", {}).items():
        if path.startswith("/api/admin"):
            norm = re.sub(r"\{[A-Za-z_][A-Za-z0-9_]*\}", "{param}", path)
            for method in methods_map:
                if method.upper() in {"GET", "POST", "PUT", "PATCH", "DELETE"}:
                    routes.add((method.upper(), norm))
    return routes


def test_every_node_admin_route_exists_in_fastapi():
    py_routes = _extract_fastapi_admin_routes()
    missing = LEGACY_ADMIN_ROUTES - py_routes
    assert len(LEGACY_ADMIN_ROUTES) == 29
    assert not missing, f"Missing FastAPI admin routes: {sorted(missing)}"
