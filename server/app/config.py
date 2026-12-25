import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv() -> None:
    env_file = SERVER_DIR / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        os.environ.setdefault(key.strip(), value)


def _normalize_db_url(url: str) -> str:
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


@dataclass(frozen=True)
class Config:
    app_password: str
    session_secret: str
    database_url: str
    cron_secret: str
    secure_cookies: bool


@lru_cache
def get_config() -> Config:
    _load_dotenv()
    db_url = os.environ.get("DATABASE_URL", "").strip() or f"sqlite:///{SERVER_DIR / 'dev.db'}"
    secure_cookies = os.environ.get("VERCEL", "") == "1"
    session_secret = os.environ.get("SESSION_SECRET", "").strip()
    if not session_secret:
        if secure_cookies:
            # Fail closed: never sign sessions with the in-repo fallback key in production.
            raise RuntimeError("SESSION_SECRET must be set in production")
        session_secret = "dev-insecure-secret"
    return Config(
        app_password=os.environ.get("APP_PASSWORD", ""),
        session_secret=session_secret,
        database_url=_normalize_db_url(db_url),
        cron_secret=os.environ.get("CRON_SECRET", ""),
        secure_cookies=secure_cookies,
    )
