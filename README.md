# lit

A personal study planner for breaking into quant: it syncs your LeetCode progress, builds weekly plans across coding, probability, stats/linear algebra/ML, brainteasers and mental math, and tracks everything as tasks on a calendar. No AI and no paid APIs. The planner is deterministic and rule-based.

- Design: `docs/superpowers/specs/2026-12-24-lit-design.md`
- Syllabus (edit freely): `server/content/`

## Run it

With the backend running (below), start the web app and open http://localhost:5173:

```bash
npm install
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. `LIT_PASSWORD=... node scripts/screenshots.mjs` photographs every page into `docs/screenshots` (needs Google Chrome).

On first run, open Settings, enter your LeetCode username, weekly hours and contest date, and save. That syncs LeetCode and unlocks the first weekly plan.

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

The SAT section is temporary and separate: its plan is `server/content/sat.yaml`, with code in `src/sat`, `server/app/services/sat.py` and `server/app/routes/sat.py`.

## Deploy to Vercel

1. Import the repo in Vercel. `vercel.json` already sets the build, the Python API and a daily sync.
2. Create a free Neon Postgres database, then set the four environment variables above in the Vercel project.
3. Create the tables, now and after any new migration: `cd server && DATABASE_URL="postgres://..." alembic upgrade head`.
