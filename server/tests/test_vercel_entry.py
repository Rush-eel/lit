import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_api_index_exposes_app_with_health_route():
    spec = importlib.util.spec_from_file_location("vercel_api_index", ROOT / "api" / "index.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    paths = module.app.openapi()["paths"]
    assert "/api/health" in paths


def test_vercel_config():
    cfg = json.loads((ROOT / "vercel.json").read_text())
    assert cfg["framework"] == "vite" and cfg["outputDirectory"] == "dist"
    fn = cfg["functions"]["api/index.py"]
    assert fn["maxDuration"] == 60
    assert "server/{app,content}" in fn["includeFiles"]
    assert cfg["rewrites"] == [
        {"source": "/api/(.*)", "destination": "/api/index"},
        {"source": "/(.*)", "destination": "/index.html"},
    ]
    assert cfg["crons"] == [{"path": "/api/sync", "schedule": "0 6 * * *"}]
