"""Vercel serverless entrypoint: exposes the FastAPI app from server/."""
import sys
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent.parent / "server"
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from app.main import app

__all__ = ["app"]
