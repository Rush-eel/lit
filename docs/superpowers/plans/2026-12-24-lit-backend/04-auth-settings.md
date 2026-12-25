# Tasks 7–8: Auth, Settings and Sync Routes

### Task 7: Auth (login cookie + cron bearer) and shared dependencies

**Files:**
- Create: `server/app/auth.py`, `server/app/deps.py`, `server/app/routes/__init__.py` (empty), `server/app/routes/auth.py`
- Create: `server/tests/fakes.py`
- Modify: `server/app/main.py` (include auth router), `server/tests/conftest.py` (add `auth_client`, `fake_lc`)
- Test: `server/tests/test_auth.py`

**Interfaces:**
- Produces:
  - `app.auth`: `COOKIE_NAME = "lit_session"`, `FAILED_LOGIN_DELAY: float = 0.5`, `check_password(pw) -> bool`, `issue_cookie(response)`, `clear_cookie(response)`, `is_authenticated(request) -> bool`, `require_auth(request)` (dependency; 401), `require_auth_or_cron(request)` (dependency; 401)
  - `app.deps`: `get_content_dep() -> Content`, `get_leetcode() -> LeetCodeClient`, `get_now() -> datetime` (all FastAPI dependencies; tests override them)
  - Routes: `POST /api/login {password}` → `{"authenticated": true}` + cookie; 401 `{"detail": "Wrong password"}`. `POST /api/logout` → `{"authenticated": false}`. `GET /api/session` → `{"authenticated": bool}`.
  - Test helpers: `tests.fakes.FakeLeetCode` (configurable fake client), fixtures `fake_lc` (installed as `get_leetcode` override), `auth_client` (logged-in `TestClient`), `NOW` constant `datetime(2026, 12, 23, 15, 0)` (a Wednesday) installed as `get_now` override.

- [ ] **Step 1: Write fakes and fixtures**

`server/tests/fakes.py`:
```python
from datetime import date, datetime

from app.leetcode import CatalogProblem, LeetCodeUserNotFound, Profile, RecentAc

NOW = datetime(2026, 12, 23, 15, 0)  # Wednesday


def cp(slug, diff="Easy", tags=("array",), paid=False, ac=50.0):
    return CatalogProblem(slug=slug, frontend_id="0", title=slug.replace("-", " ").title(),
                          difficulty=diff, paid_only=paid, ac_rate=ac, tags=list(tags))


class FakeLeetCode:
    def __init__(self):
        self.catalog = [cp("two-sum", tags=("array", "hash-table")),
                        cp("climbing-stairs", tags=("dynamic-programming",)),
                        cp("house-robber", "Medium", ("dynamic-programming",))]
        self.recent = [RecentAc(slug="two-sum", timestamp=datetime(2026, 12, 22, 10, 0))]
        self.tag_solved = {"array": 4, "hash-table": 2}
        self.profile_calls: list[str] = []

    def get_profile(self, username):
        self.profile_calls.append(username)
        if username == "nobody":
            raise LeetCodeUserNotFound("LeetCode user not found: nobody")
        return Profile(username=username, solved={"All": 1, "Easy": 1, "Medium": 0, "Hard": 0},
                       tag_solved=self.tag_solved, streak=2, total_active_days=5,
                       calendar={date(2026, 12, 22): 3}, recent=self.recent)

    def get_catalog(self):
        return list(self.catalog)

    def get_question(self, slug):
        return next((p for p in self.catalog if p.slug == slug), None)
```

Append to `server/tests/conftest.py`:
```python
@pytest.fixture(autouse=True)
def no_login_delay(monkeypatch):
    monkeypatch.setattr("app.auth.FAILED_LOGIN_DELAY", 0)


@pytest.fixture
def fake_lc(app_instance):
    from app.deps import get_leetcode, get_now
    from tests.fakes import NOW, FakeLeetCode

    fake = FakeLeetCode()
    app_instance.dependency_overrides[get_leetcode] = lambda: fake
    app_instance.dependency_overrides[get_now] = lambda: NOW
    return fake


@pytest.fixture
def auth_client(client, fake_lc):
    resp = client.post("/api/login", json={"password": "test-pass"})
    assert resp.status_code == 200
    return client
```

- [ ] **Step 2: Write the failing tests**

`server/tests/test_auth.py`:
```python
from fastapi import Depends
from fastapi.testclient import TestClient

from app.auth import COOKIE_NAME, require_auth, require_auth_or_cron
from app.config import get_config


def add_probe_routes(app):
    @app.get("/api/_probe", dependencies=[Depends(require_auth)])
    def probe():
        return {"ok": True}

    @app.get("/api/_cron_probe", dependencies=[Depends(require_auth_or_cron)])
    def cron_probe():
        return {"ok": True}


def test_login_flow(app_instance):
    add_probe_routes(app_instance)
    c = TestClient(app_instance)
    assert c.get("/api/session").json() == {"authenticated": False}
    assert c.get("/api/_probe").status_code == 401
    bad = c.post("/api/login", json={"password": "nope"})
    assert bad.status_code == 401 and bad.json()["detail"] == "Wrong password"
    ok = c.post("/api/login", json={"password": "test-pass"})
    assert ok.status_code == 200 and COOKIE_NAME in ok.cookies
    set_cookie = ok.headers["set-cookie"].lower()
    assert "httponly" in set_cookie and "samesite=lax" in set_cookie
    assert c.get("/api/session").json() == {"authenticated": True}
    assert c.get("/api/_probe").json() == {"ok": True}
    c.post("/api/logout")
    assert c.get("/api/_probe").status_code == 401


def test_tampered_cookie_rejected(app_instance):
    add_probe_routes(app_instance)
    c = TestClient(app_instance)
    c.cookies.set(COOKIE_NAME, "garbage.token.value")
    assert c.get("/api/_probe").status_code == 401


def test_cron_bearer_only_on_cron_routes(app_instance):
    add_probe_routes(app_instance)
    c = TestClient(app_instance)
    auth = {"Authorization": "Bearer cron-secret"}
    assert c.get("/api/_cron_probe", headers=auth).json() == {"ok": True}
    assert c.get("/api/_cron_probe", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert c.get("/api/_probe", headers=auth).status_code == 401


def test_empty_password_config_rejects_everything(app_instance, monkeypatch):
    monkeypatch.setenv("APP_PASSWORD", "")
    get_config.cache_clear()
    c = TestClient(app_instance)
    assert c.post("/api/login", json={"password": ""}).status_code == 401


def test_empty_cron_secret_rejects_bearer(app_instance, monkeypatch):
    add_probe_routes(app_instance)
    monkeypatch.setenv("CRON_SECRET", "")
    get_config.cache_clear()
    c = TestClient(app_instance)
    assert c.get("/api/_cron_probe", headers={"Authorization": "Bearer "}).status_code == 401
```

- [ ] **Step 3: Run to verify failure**

Run: `pytest -q tests/test_auth.py`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.auth'`.

- [ ] **Step 4: Implement**

`server/app/auth.py`:
```python
import hmac

from fastapi import HTTPException, Request, Response
from itsdangerous import BadSignature, URLSafeTimedSerializer

from .config import get_config

COOKIE_NAME = "lit_session"
MAX_AGE = 30 * 24 * 3600
FAILED_LOGIN_DELAY = 0.5


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(get_config().session_secret, salt="lit-session")


def check_password(password: str) -> bool:
    expected = get_config().app_password
    return bool(expected) and hmac.compare_digest(password.encode(), expected.encode())


def issue_cookie(response: Response) -> None:
    response.set_cookie(
        COOKIE_NAME, _serializer().dumps({"v": 1}), max_age=MAX_AGE, httponly=True,
        secure=get_config().secure_cookies, samesite="lax", path="/",
    )


def clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/")


def is_authenticated(request: Request) -> bool:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return False
    try:
        _serializer().loads(token, max_age=MAX_AGE)
    except BadSignature:  # includes SignatureExpired
        return False
    return True


def require_auth(request: Request) -> None:
    if not is_authenticated(request):
        raise HTTPException(status_code=401, detail="Not logged in")


def require_auth_or_cron(request: Request) -> None:
    if is_authenticated(request):
        return
    secret = get_config().cron_secret
    header = request.headers.get("authorization", "")
    if secret and hmac.compare_digest(header.encode(), f"Bearer {secret}".encode()):
        return
    raise HTTPException(status_code=401, detail="Not logged in")
```

`server/app/deps.py`:
```python
from datetime import datetime

from .content import Content, get_content
from .leetcode import LeetCodeClient
from .timeutil import utcnow


def get_content_dep() -> Content:
    return get_content()


def get_leetcode() -> LeetCodeClient:
    return LeetCodeClient()


def get_now() -> datetime:
    return utcnow()
```

`server/app/routes/auth.py`:
```python
import time

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

from .. import auth

router = APIRouter(prefix="/api")


class LoginBody(BaseModel):
    password: str


@router.post("/login")
def login(body: LoginBody, response: Response) -> dict:
    if not auth.check_password(body.password):
        time.sleep(auth.FAILED_LOGIN_DELAY)
        raise HTTPException(status_code=401, detail="Wrong password")
    auth.issue_cookie(response)
    return {"authenticated": True}


@router.post("/logout")
def logout(response: Response) -> dict:
    auth.clear_cookie(response)
    return {"authenticated": False}


@router.get("/session")
def session_status(request: Request) -> dict:
    return {"authenticated": auth.is_authenticated(request)}
```

Replace `server/app/main.py`:
```python
from fastapi import FastAPI

from .routes import auth as auth_routes


def create_app() -> FastAPI:
    app = FastAPI(title="lit")

    @app.get("/api/health")
    def health() -> dict:
        return {"ok": True}

    app.include_router(auth_routes.router)
    return app


app = create_app()
```

- [ ] **Step 5: Run tests**

Run: `pytest -q && ruff check .`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add server/app server/tests
git commit -m "feat(server): add password login, session cookie, and cron auth

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Settings + sync routes

**Files:**
- Create: `server/app/routes/settings.py`, `server/app/routes/sync.py`
- Modify: `server/app/main.py` (include both routers)
- Test: `server/tests/test_settings_routes.py`

**Interfaces:**
- Consumes: `get_settings` (Task 6), `run_sync`, `refresh_catalog` (Task 6), `require_auth`, `require_auth_or_cron`, `get_leetcode`, `get_now` (Task 7).
- Produces routes:
  - `GET /api/settings` → `{leetcode_username, contest_date, phase2_start_date, weekly_hours, study_days, timezone}`
  - `PUT /api/settings` (same body) → same shape. Validates: `weekly_hours` in (0, 80], `study_days` non-empty unique ints 1–7 (stored sorted), `timezone` a valid IANA name, username exists on LeetCode (422 `"LeetCode user not found"`, 502 `"Could not reach LeetCode"`). If `contest_date` set and `phase2_start_date` empty → `contest_date + 1 day`. A changed non-empty username triggers `run_sync`.
  - `GET|POST /api/sync` (session cookie or cron bearer) → the `SyncRun` JSON (`id, started_at, finished_at, status, error, stats`). GET exists because Vercel Cron sends GET.
  - `GET /api/sync/status` → latest `SyncRun` JSON or `null`.
  - `POST /api/catalog/refresh` → `{"problems": int}`.

- [ ] **Step 1: Write the failing tests**

`server/tests/test_settings_routes.py`:
```python
from sqlmodel import select

from app.models import Problem, Solve


def test_settings_require_auth(client):
    assert client.get("/api/settings").status_code == 401


def test_get_default_settings(auth_client):
    body = auth_client.get("/api/settings").json()
    assert body == {"leetcode_username": None, "contest_date": None, "phase2_start_date": None,
                    "weekly_hours": 6.0, "study_days": [1, 2, 3, 4, 5, 6, 7], "timezone": "UTC"}


VALID = {"leetcode_username": "realuser", "contest_date": "2027-03-01",
         "phase2_start_date": None, "weekly_hours": 8, "study_days": [6, 1, 3],
         "timezone": "America/New_York"}


def test_put_settings_validates_and_syncs(auth_client, fake_lc, session):
    resp = auth_client.put("/api/settings", json=VALID)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["study_days"] == [1, 3, 6]
    assert body["phase2_start_date"] == "2027-03-02"
    assert fake_lc.profile_calls == ["realuser", "realuser"]  # validate + sync
    assert session.exec(select(Solve)).first().slug == "two-sum"
    status = auth_client.get("/api/sync/status").json()
    assert status["status"] == "ok"


def test_unchanged_username_does_not_resync(auth_client, fake_lc):
    auth_client.put("/api/settings", json=VALID)
    fake_lc.profile_calls.clear()
    auth_client.put("/api/settings", json={**VALID, "weekly_hours": 10})
    assert fake_lc.profile_calls == []


def test_unknown_username_rejected(auth_client):
    resp = auth_client.put("/api/settings", json={**VALID, "leetcode_username": "nobody"})
    assert resp.status_code == 422 and resp.json()["detail"] == "LeetCode user not found"


def test_bad_values_rejected(auth_client):
    assert auth_client.put("/api/settings", json={**VALID, "study_days": []}).status_code == 422
    assert auth_client.put("/api/settings", json={**VALID, "study_days": [0]}).status_code == 422
    assert auth_client.put("/api/settings", json={**VALID, "weekly_hours": 0}).status_code == 422
    assert auth_client.put("/api/settings", json={**VALID, "timezone": "Mars/Base"}).status_code == 422


def test_sync_routes(auth_client, client):
    auth_client.put("/api/settings", json=VALID)
    run = auth_client.post("/api/sync").json()
    assert run["status"] == "ok" and run["stats"]["solves_added"] == 0
    assert auth_client.get("/api/sync/status").json()["id"] == run["id"]


def test_cron_get_sync_with_bearer(app_instance, fake_lc):
    from fastapi.testclient import TestClient

    c = TestClient(app_instance)
    assert c.get("/api/sync").status_code == 401
    resp = c.get("/api/sync", headers={"Authorization": "Bearer cron-secret"})
    assert resp.status_code == 200
    assert resp.json()["status"] == "error"  # no username configured yet


def test_catalog_refresh(auth_client, session):
    assert auth_client.post("/api/catalog/refresh").json() == {"problems": 3}
    assert session.get(Problem, "house-robber").difficulty == "Medium"


def test_sync_status_empty(auth_client):
    assert auth_client.get("/api/sync/status").json() is None
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_settings_routes.py`
Expected: FAIL (404s, since the routes don't exist yet).

- [ ] **Step 3: Implement routes**

`server/app/routes/settings.py`:
```python
from datetime import date, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlmodel import Session

from ..auth import require_auth
from ..db import get_session
from ..deps import get_leetcode, get_now
from ..leetcode import LeetCodeError, LeetCodeUserNotFound
from ..models import AppSettings
from ..store import get_settings
from ..sync import run_sync

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


class SettingsBody(BaseModel):
    leetcode_username: str | None = None
    contest_date: date | None = None
    phase2_start_date: date | None = None
    weekly_hours: float = Field(gt=0, le=80)
    study_days: list[int] = Field(min_length=1)
    timezone: str = "UTC"

    @field_validator("leetcode_username")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        return (v or "").strip() or None

    @field_validator("study_days")
    @classmethod
    def _days(cls, v: list[int]) -> list[int]:
        if any(d < 1 or d > 7 for d in v):
            raise ValueError("study days must be ISO weekdays 1-7")
        return sorted(set(v))

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"unknown timezone '{v}'") from exc
        return v


def settings_dict(s: AppSettings) -> dict:
    return {
        "leetcode_username": s.leetcode_username,
        "contest_date": s.contest_date,
        "phase2_start_date": s.phase2_start_date,
        "weekly_hours": s.weekly_hours,
        "study_days": list(s.study_days),
        "timezone": s.timezone,
    }


@router.get("/settings")
def read_settings(session: Session = Depends(get_session)) -> dict:
    return settings_dict(get_settings(session))


@router.put("/settings")
def update_settings(body: SettingsBody, session: Session = Depends(get_session),
                    client=Depends(get_leetcode), now=Depends(get_now)) -> dict:
    s = get_settings(session)
    username_changed = body.leetcode_username and body.leetcode_username != s.leetcode_username
    if username_changed:
        try:
            client.get_profile(body.leetcode_username)
        except LeetCodeUserNotFound as exc:
            raise HTTPException(status_code=422, detail="LeetCode user not found") from exc
        except LeetCodeError as exc:
            raise HTTPException(status_code=502, detail="Could not reach LeetCode") from exc

    s.leetcode_username = body.leetcode_username
    s.contest_date = body.contest_date
    s.phase2_start_date = body.phase2_start_date or (
        body.contest_date + timedelta(days=1) if body.contest_date else None)
    s.weekly_hours = body.weekly_hours
    s.study_days = body.study_days
    s.timezone = body.timezone
    session.add(s)
    session.commit()
    session.refresh(s)
    if username_changed:
        run_sync(session, client, now)
    return settings_dict(s)
```

`server/app/routes/sync.py`:
```python
from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from ..auth import require_auth, require_auth_or_cron
from ..db import get_session
from ..deps import get_leetcode, get_now
from ..models import SyncRun
from ..sync import refresh_catalog, run_sync

router = APIRouter(prefix="/api")


@router.api_route("/sync", methods=["GET", "POST"], dependencies=[Depends(require_auth_or_cron)])
def sync_now(session: Session = Depends(get_session), client=Depends(get_leetcode),
             now=Depends(get_now)) -> SyncRun:
    return run_sync(session, client, now)


@router.get("/sync/status", dependencies=[Depends(require_auth)])
def sync_status(session: Session = Depends(get_session)) -> SyncRun | None:
    return session.exec(select(SyncRun).order_by(SyncRun.id.desc())).first()


@router.post("/catalog/refresh", dependencies=[Depends(require_auth)])
def catalog_refresh(session: Session = Depends(get_session), client=Depends(get_leetcode),
                    now=Depends(get_now)) -> dict:
    count = refresh_catalog(session, client, now)
    session.commit()
    return {"problems": count}
```

In `server/app/main.py`, import and include the new routers:
```python
from .routes import auth as auth_routes
from .routes import settings as settings_routes
from .routes import sync as sync_routes
...
    app.include_router(auth_routes.router)
    app.include_router(settings_routes.router)
    app.include_router(sync_routes.router)
```

- [ ] **Step 4: Run tests**

Run: `pytest -q && ruff check .`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add server/app server/tests
git commit -m "feat(server): add settings and sync routes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
