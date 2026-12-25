# lit Backend Implementation Plan (Plan 1 of 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete, tested FastAPI backend for lit: content syllabus, database, LeetCode sync, rule-based weekly planner, and every JSON API route in the spec.

**Architecture:** FastAPI app in `server/app`, SQLModel tables on SQLite (local/tests) or Neon Postgres (prod), Alembic migrations. `leetcode/` is the only module that talks to LeetCode. `planner/` is pure (no DB, network, or clock). `services/` builds planner input from the DB and persists output. `routes/` are thin.

**Tech Stack:** Python 3.12+, FastAPI, SQLModel/SQLAlchemy 2, Alembic, httpx, itsdangerous, PyYAML, psycopg 3, pytest, ruff.

**Spec:** `docs/superpowers/specs/2026-12-24-lit-design.md`

**Plan 2 (separate, later):** React frontend, `api/index.py` + `vercel.json` deploy, frontend CI.

## Global Constraints

- Python code must run on Python 3.12 (Vercel runtime) and 3.14 (local). No 3.13+-only syntax.
- No AI/LLM calls and no paid API keys anywhere.
- Env vars: `APP_PASSWORD`, `SESSION_SECRET`, `DATABASE_URL` (empty → SQLite `server/dev.db`), `CRON_SECRET`.
- All datetimes stored as **naive UTC** (`app.timeutil.utcnow()`). Dates are plain `datetime.date`.
- "Today" for the user = `today_in(settings.timezone)`.
- Weeks start on Monday (`week_start_of(d)`).
- `planner/` modules must not import `sqlmodel`, `sqlalchemy`, `httpx`, or call `date.today()`/`datetime.now()`.
- Every route except `POST /api/login`, `POST /api/logout`, `GET /api/session`, `GET /api/health` requires the session cookie. `POST /api/sync` also accepts `Authorization: Bearer <CRON_SECRET>`.
- LeetCode requests send `Referer: https://leetcode.com`, `User-Agent: lit-planner/0.1`, timeout 15 s.
- LeetCode catalog page size max is 100 (server-enforced); ~4,150 problems.
- Track ids: `coding`, `probability`, `stats_linalg_ml`, `brainteasers`, `mental_math`.
- Phases: `phase1`, `contest_final`, `phase2`.
- Run all commands from `server/` with the venv active unless stated: `cd server && source .venv/bin/activate`.
- Commit after every task; messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Spec refinements made while planning

1. `task.created_at` column added; sync auto-completes an `lc_problem` task when an accepted submission for its `ref` has timestamp ≥ `created_at`. This makes review tasks (re-solves) complete correctly.
2. Resources may set `repeat: true` (recurring drills, e.g. Zetamac). Repeat resources are scheduled every week, never marked permanently done, and are ignored when deciding whether a topic is complete.
3. A topic counts as **done** if `topic_progress.status == "done"` OR all of its non-repeat resources are in `resource_done`. Prereqs may point to topics in other tracks.
4. When a plan is generated with fewer remaining study days than the full week (mid-week first run or regeneration), track budgets are scaled down to the remaining day capacity so days are not overloaded.
5. Custom tasks (no plan) do not count against the planner's budget; carried-over and done planned tasks do.
6. `/api/sync` accepts **GET** as well as POST, because Vercel Cron sends GET requests.
7. `SyncRun.stats["solved"]` stores LeetCode's per-difficulty totals so the Progress page shows true counts, not just the last 20 solves.
8. `GET /api/today` computes its own streak: consecutive days with LeetCode submissions or a completed task.
9. One-off resources longer than 75 minutes are split into sessions of an hour or less. Their task refs are `<resource id>#<part>/<parts>`, and the resource counts as done once every session is. A week's first session of a track may exceed the track's budget; later ones may not.
10. Planning a future week never moves this week's tasks. Carry-over runs when the new week begins.

## File Map

```
requirements.txt                    runtime deps (root, so Vercel finds it)
.gitignore
.github/workflows/ci.yml            backend CI job
server/
  pyproject.toml                    pytest + ruff config
  requirements-dev.txt
  .env.example
  alembic.ini
  migrations/env.py, script.py.mako, versions/<initial>.py
  app/
    __init__.py
    main.py                         create_app(); includes routers
    config.py                       Config + get_config()
    db.py                           get_engine(), get_session()
    timeutil.py                     utcnow(), today_in(), local_date(), week_start_of()
    store.py                        get_settings()
    models.py                       all SQLModel tables
    content.py                      YAML loader/validator → Content
    auth.py                         login cookie, require_auth, require_auth_or_cron
    deps.py                         get_content(), get_leetcode(), get_now()
    leetcode/
      __init__.py                   re-exports
      schemas.py                    Pydantic response models
      client.py                     LeetCodeClient
    sync.py                         run_sync(), refresh_catalog(), import_solves()
    planner/
      __init__.py                   generate_plan, next_picks, types
      types.py                      dataclasses
      phase.py                      phase_for(), track_budgets()
      focus.py                      coding scoring, quant focus, topic_done()
      coding.py                     pick_problems(), review + contest tasks
      quant.py                      quant resource tasks
      schedule.py                   schedule()
      generate.py                   generate_plan(), next_picks()
    services/
      snapshot.py                   build_snapshot()
      plans.py                      get_or_create_plan(), regenerate_plan()
      progress.py                   progress + roadmap payloads
    routes/
      auth.py settings.py sync.py plans.py tasks.py today.py progress.py roadmap.py solves.py
  content/
    tracks.yaml  phases.yaml
    topics/coding.yaml probability.yaml stats_linalg_ml.yaml brainteasers.yaml mental_math.yaml
  tests/
    conftest.py  factories.py
    test_health.py test_models.py test_migrations.py test_content.py test_real_content.py
    test_leetcode_client.py test_sync.py test_auth.py test_settings_routes.py
    test_planner_phase.py test_planner_focus.py test_planner_coding.py test_planner_quant.py
    test_planner_schedule.py test_planner_generate.py
    test_plan_service.py test_plan_routes.py test_task_routes.py test_progress_routes.py
    fixtures/leetcode/*.json
```

## Tasks

| # | File | Task |
|---|---|---|
| 1 | `01-scaffold-and-models.md` | Scaffold server, config, DB, health route |
| 2 | `01-scaffold-and-models.md` | Models + Alembic initial migration |
| 3 | `02-content.md` | Content loader + validation |
| 4 | `02b-syllabus.md` | Real syllabus YAML |
| 5 | `03-leetcode-and-sync.md` | LeetCode client |
| 6 | `03-leetcode-and-sync.md` | Sync, catalog refresh, solve import |
| 7 | `04-auth-settings.md` | Auth (login cookie + cron bearer) |
| 8 | `04-auth-settings.md` | Settings + sync routes |
| 9 | `05-planner.md` | Planner types, phase, budgets |
| 10 | `05-planner.md` | Focus selection |
| 11 | `06-planner-tasks.md` | Coding + quant task generation |
| 12 | `06-planner-tasks.md` | Scheduling + generate_plan + next_picks |
| 13 | `07-plan-service.md` | Snapshot + plan service + plan routes |
| 14 | `08-routes-ci.md` | Task CRUD + today routes |
| 15 | `08-routes-ci.md` | Progress, roadmap, topic/resource progress, solve import routes |
| 16 | `08-routes-ci.md` | Backend CI + README |
