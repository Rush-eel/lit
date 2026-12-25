# lit

A personal study planner for breaking into quant: it syncs your LeetCode progress, builds weekly plans across coding, probability, stats/linear algebra/ML, brainteasers and mental math, and tracks everything as tasks on a calendar. No AI and no paid APIs. The planner is deterministic and rule-based.

- Design: `docs/superpowers/specs/2026-12-24-lit-design.md`
- Syllabus (edit freely): `server/content/`

## Backend development

```bash
cd server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env          # set APP_PASSWORD and SESSION_SECRET
alembic upgrade head          # creates server/dev.db (SQLite)
uvicorn app.main:app --reload --port 8000
```

Then open http://localhost:8000/docs for the interactive API.

Tests: `pytest -q` · Lint: `ruff check .`

### Environment variables

| Name | Purpose |
|---|---|
| `APP_PASSWORD` | Login password (required; empty disables login) |
| `SESSION_SECRET` | Signs the session cookie (`python -c "import secrets; print(secrets.token_hex(32))"`) |
| `DATABASE_URL` | Neon Postgres URL in production; empty → local SQLite |
| `CRON_SECRET` | Vercel Cron bearer token for `GET /api/sync` |

### Editing the syllabus

Topics and resources live in `server/content/topics/*.yaml`, and track splits per phase in `server/content/phases.yaml`. The server validates content on startup and in CI (`tests/test_real_content.py`): prereqs must exist, there must be no cycles, minutes must be > 0 and each phase mix must sum to 100.

The frontend and deployment are built in Plan 2.
