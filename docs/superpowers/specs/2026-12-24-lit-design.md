# lit — Design Spec

**Date:** 2026-12-24
**Status:** Approved in brainstorming; ready for implementation planning

## 1. Purpose

lit is a personal, single-user web app that acts as a study planner, tracker, and task manager for breaking into quantitative finance. It connects to the owner's LeetCode account, tracks progress, recommends problems and resources, generates detailed weekly plans, and shows everything on an in-app calendar.

**Goals, in order:**
1. **Phase 1 (now → contest date, ~2–3 months):** raise competitive-programming skill for an upcoming contest that uses LeetCode-style problems.
2. **Phase 2 (after contest, 1–2 years):** prepare for **quant researcher** roles (fallback: quant developer) — probability, statistics / linear algebra / ML, brainteasers, mental math, while keeping coding sharp.

**Non-goals (v1):** multiple users or accounts, AI or LLM features, paid API keys, Google Calendar sync, a built-in practice problem bank, gamification. The design must not block adding gamification, AI planning, or an `.ics` feed later.

## 2. Decisions

| Topic | Decision |
|---|---|
| Users | Single user. No accounts. One password gate. |
| Hosting | Hosted web app on Vercel, usable from laptop and phone. |
| LeetCode connection | Public GraphQL endpoint (`https://leetcode.com/graphql`) by username. No login cookie. |
| Coding platform | LeetCode only (the contest uses LeetCode-style problems). |
| Quant tracks | Curated syllabus in repo YAML. User checks items off. |
| Calendar | In-app only. |
| AI / paid keys | None. Planner is deterministic, rule-based Python. |
| Stack | React + Vite + TypeScript + Tailwind frontend; FastAPI (Python 3.12) backend; SQLModel + Alembic; Neon Postgres in prod, SQLite locally; one Vercel project with Vercel Cron. Mirrors the owner's existing `trakit` project layout. |

## 3. Architecture

```
lit/
  src/                  React + Vite + TS + Tailwind UI
  server/
    app/
      leetcode/         LeetCode GraphQL client — the ONLY code that talks to LeetCode
      sync.py           pulls LeetCode data into the DB; idempotent
      planner/          pure functions: (settings, progress, catalog, content, today) -> WeeklyPlan
      content.py        loads + validates server/content/*.yaml
      routes/           thin FastAPI endpoints
      models.py         SQLModel tables
      auth.py           password login, signed session cookie
      db.py             engine/session, pool pre-ping
    content/            tracks, topics, resources, curated problem lists, phase mixes (YAML)
    tests/
  api/index.py          Vercel serverless entry for FastAPI
  vercel.json           rewrites + daily cron
  .github/workflows/ci.yml
```

**Unit boundaries:**
- `leetcode/` — input: username or query parameters. Output: typed Pydantic results. Knows nothing about the DB.
- `sync` — input: a DB session and a LeetCode client. Writes catalog, solves, topic stats, activity, and sync runs. Auto-completes `lc_problem` tasks. Idempotent.
- `content` — loads the YAML into typed objects. Validates it at startup and in CI.
- `planner` — **pure**: no DB, no network, no clock (receives `today`). Input: a snapshot dataclass. Output: a `WeeklyPlan` (focus topics with reasons, plus tasks with dates). Routes handle persistence.
- `routes` — glue only: load snapshot, call planner/sync, persist, return JSON.

**Data flow:** the cron job or the "Sync now" button calls `/api/sync`, which runs `sync` and updates the DB. When the Week view opens, `/api/plans/{week}` returns the stored plan or generates one, and the user works through its tasks.

## 4. Configuration and secrets

Environment variables only. None are paid.

- `APP_PASSWORD` — login password
- `SESSION_SECRET` — signs the session cookie
- `DATABASE_URL` — Neon Postgres URL. If empty, a local SQLite file is used.
- `CRON_SECRET` — Vercel sends it as `Authorization: Bearer <CRON_SECRET>` on cron calls

## 5. Data model

### 5.1 Content (YAML in `server/content/`, read-only)

- **Track:** `coding`, `probability`, `stats_linalg_ml`, `brainteasers`, `mental_math`. Each has a display name and color.
- **Topic:** `id`, `track`, `name`, `order`, `prereqs: [topic_id]`, `est_hours`.
  - Coding topics also have `lc_tags: [tag_slug]`, `importance` (1–5, contest weight) and `target_solved` (int).
- **Resource:** `id`, `topic`, `type` (`book` | `video` | `site` | `lc_list` | `practice`), `title`, `ref` (e.g. "Green Book §2.3, problems 1–6"), `url` (optional), `est_minutes`.
- **Curated problem lists:** per coding topic, an ordered list of LeetCode slugs, tried before the general catalog.
- **Phase mixes:** the track percentage split for each phase (see §7.1).

**Initial syllabus outline** (the implementation plan fills in the specific resources):
- **coding:** arrays & hashing, two pointers, sliding window, stack, binary search, linked list, trees, heap / priority queue, backtracking, graphs (BFS/DFS), advanced graphs (Dijkstra, topological sort, union-find), 1-D DP, 2-D DP, greedy, intervals, math & number theory, bit manipulation, tries, prefix sums, monotonic stack.
- **probability:** counting & combinatorics, conditional probability & Bayes, random variables & expectation, linearity of expectation & indicators, common distributions, conditional expectation, Markov chains, martingales & stopping times (intro). Resources: Blitzstein & Hwang *Introduction to Probability* / Harvard Stat 110 (free), *A Practical Guide to Quantitative Finance Interviews* (Green Book), *Fifty Challenging Problems in Probability* (Mosteller), Brainstellar.
- **stats_linalg_ml:** linear algebra fundamentals (3Blue1Brown *Essence of Linear Algebra*, MIT 18.06), estimation & MLE, hypothesis testing, linear regression, bias-variance, PCA, intro ML (ISLR — *An Introduction to Statistical Learning*, free).
- **brainteasers:** logic puzzles, expected-value games, Green Book ch. 2, Brainstellar puzzle sets.
- **mental_math:** arithmetic speed drills (Zetamac arithmetic game), estimation and Fermi problems.

### 5.2 Database tables

| Table | Columns (key ones) |
|---|---|
| `settings` (single row) | `leetcode_username`, `contest_date`, `phase2_start_date` (defaults to day after contest), `weekly_hours`, `study_days` (ISO weekday list), `timezone` |
| `problem` | `slug` PK, `frontend_id`, `title`, `difficulty`, `tags` (JSON list of tag slugs), `paid_only`, `ac_rate`, `updated_at` |
| `solve` | `slug` PK → problem, `first_solved_at`, `last_solved_at`, `source` (`sync` \| `manual`) |
| `topic_stat` | `date`, `tag_slug`, `solved` — UNIQUE(`date`, `tag_slug`) |
| `activity_day` | `date` PK, `submissions` |
| `topic_progress` | `topic_id` PK, `status` (`not_started` \| `in_progress` \| `done`), `confidence` (1–5, nullable), `updated_at` |
| `resource_done` | `resource_id` PK, `done_at` |
| `plan` | `id`, `week_start` (Monday, UNIQUE), `phase`, `hours_budget`, `focus` (JSON: `[{track, topic_id, reason}]`), `generated_at` |
| `task` | `id`, `plan_id` (nullable — null means a custom task), `date`, `title`, `kind` (`lc_problem` \| `reading` \| `practice` \| `custom`), `ref` (problem slug or resource id, nullable), `track` (nullable), `est_minutes`, `status` (`todo` \| `done` \| `skipped`), `completed_at`, `sort_order` |
| `sync_run` | `id`, `started_at`, `finished_at`, `status` (`ok` \| `error`), `error` (text), `stats` (JSON) |

**Behaviours:**
- The task manager and the calendar are both views over `task`.
- When `sync` sees an accepted submission for the `ref` of an `lc_problem` task that is still `todo`, it sets the task to `done`.
- Marking a `reading` / `practice` task done also inserts into `resource_done`. Un-marking removes that row.
- **Backfill:** `topic_stat` gives true per-tag solved counts from the first sync. Per-problem history beyond the latest ~20 accepted submissions comes from a one-time bulk "mark solved" import (paste slugs or LeetCode URLs, one per line).

## 6. LeetCode sync

**Queries** (public, no auth):
- `matchedUser(username)`: `submitStatsGlobal.acSubmissionNum`, `tagProblemCounts{advanced,intermediate,fundamental}{tagSlug,problemsSolved}`, `userCalendar{streak,totalActiveDays,submissionCalendar}`.
- `recentAcSubmissionList(username, limit: 20)`: `titleSlug`, `timestamp`.
- Catalog: the problem-list query (`problemsetQuestionList` or its current equivalent — verify during implementation), paginated. Fields: `frontendQuestionId`, `title`, `titleSlug`, `difficulty`, `paidOnly`, `acRate`, `topicTags{slug}`.

**Sync steps:**
1. Insert a `sync_run`.
2. Fetch the profile, recent accepted submissions and calendar.
3. Upsert `solve` (keep the earliest `first_solved_at`, update `last_solved_at`), upsert today's `topic_stat` rows, and upsert `activity_day`.
4. Auto-complete matching `lc_problem` tasks.
5. Refresh the catalog if it is older than 7 days or empty.
6. Finish the `sync_run` with `status` and `stats`.

**Rules:**
- Running sync twice in a row produces no further changes.
- A request sends `Referer: https://leetcode.com` and a generic User-Agent. Timeout: 15 s.
- A problem seen in a solve but missing from the catalog causes a single-problem fetch, or a minimal stub row.

**Triggers:**
- Vercel Cron, daily (Hobby plan limit: once per day).
- The "Sync now" button.
- Saving settings with a new username. The username is validated first, and the save is rejected if LeetCode says the user does not exist.

## 7. Planner

Pure function: `generate_plan(snapshot, week_start) -> WeeklyPlan`. Default generation day: Monday (the `week_start`), or on demand.

### 7.1 Phase and budget

Evaluated in order; the first match wins:

1. `phase2` if `phase2_start_date` is set and `week_start >= phase2_start_date`.
2. `contest_final` if `contest_date` is set and `week_start >= contest_date - 14 days`. This also covers any gap between the contest and a later phase-2 start.
3. Otherwise `phase1`, including when no contest date is set.

| Phase | coding | probability | stats_linalg_ml | brainteasers | mental_math |
|---|---|---|---|---|---|
| phase1 | 75% | 15% | 0 | 10% | 0 |
| contest_final | 90% | 10% | 0 | 0 | 0 |
| phase2 | 25% | 35% | 25% | 10% | 5% |

The splits live in YAML. Weekly minutes = `weekly_hours × 60`. Each track's budget = weekly minutes × its share.

### 7.2 Focus topics

**Coding** (2 focus topics). The score for each coding topic whose prereqs are satisfied:

```
weakness  = 1 - min(solved_in_topic / target_solved, 1)
staleness = min(days_since_last_solve_in_topic / 14, 1)     # 1 if never
score     = importance * weakness + 1.0 * staleness
```

- `solved_in_topic` is the maximum of the latest `topic_stat.solved` values over the topic's `lc_tags`.
- A prereq is *satisfied* when its solved count reaches ≥ 40% of its target, or the user has marked it `done` in `topic_progress`.
- The two highest scores win. Ties break by topic `order`.

**Quant tracks** (1 focus topic each, for active tracks):
1. The `in_progress` topic with the lowest `order`.
2. Otherwise, the first topic whose prereqs are `done` and which is not itself `done`.
3. Otherwise, the track is skipped this week and its budget is redistributed proportionally to the other active tracks.

**Reasons.** Every focus topic stores a human-readable reason, e.g. "Graphs: 4/25 target solved · contest weight 5/5 · untouched 12 days".

### 7.3 Tasks

**Coding problems** for each focus topic. The topic gets half the coding budget, after review and contest-practice minutes are set aside.
- Candidates come from the topic's curated list first, then from catalog problems with any of the topic's `lc_tags`.
- Excluded: solved problems, `paid_only` problems, and problems already planned this week.
- Difficulty mix by `solved_in_topic`:

| `solved_in_topic` | Easy | Medium | Hard |
|---|---|---|---|
| < 5 | 70% | 30% | 0 |
| 5–14 | 20% | 70% | 10% |
| ≥ 15 | 0 | 65% | 35% |

- Catalog candidates are ordered by `ac_rate` descending within a difficulty, so easier problems come first.
- Estimates: Easy 20 min, Medium 40 min, Hard 60 min.

**Review:** 1–2 `lc_problem` tasks re-solving problems whose `last_solved_at` is more than 21 days ago, in the weakest topics. Taken from the coding budget.

**Contest practice:** one 90-minute `practice` task per week in `phase1` and `contest_final`, titled "Timed set: 3 problems in 90 min (LeetCode virtual contest)". Taken from the coding budget.

**Quant tracks:** the next unfinished resources of the focus topic, in YAML order, until the track budget is used.
- A resource larger than the remaining budget is still added if nothing else has been added for that track yet.
- If the focus topic runs out of resources, the planner continues with the next eligible topic.

### 7.4 Scheduling

- Tasks go onto `study_days` within the week.
- Each day's capacity = weekly minutes ÷ number of study days.
- Placement uses a greedy round-robin that alternates tracks, so a day mixes subjects. A task goes on the earliest day with enough remaining capacity. If no day has room, it goes on the emptiest day.
- Contest practice goes on the last study day of the week.

### 7.5 Regeneration and carry-over

- **Regenerate:** keeps every `done` task and every custom task, deletes the plan's `todo` / `skipped` tasks dated today or later, and replans the remaining budget (budget minus minutes already done this week).
- **New week:** up to 3 unfinished `todo` tasks from the previous week (most recent first) are moved onto the new plan's first study day and count against the budget. Other unfinished tasks are marked `skipped`.
- **"What should I do next?"** returns the top 3 candidate problems from the current coding focus topics, using the same scoring and filters, each with a reason. Read-only.

### 7.6 Shortfalls

When a topic has no candidates at the target difficulty, the planner tries adjacent difficulties, then the next-ranked topic. A week that cannot be filled is planned short. The planner never raises an error for lack of content.

## 8. API (all JSON, all behind auth unless noted)

- `POST /api/login` (public): `{password}` sets an httpOnly, Secure, SameSite=Lax signed cookie valid for 30 days.
- `POST /api/logout`
- `GET /api/session` returns `{authenticated}`. Public.
- `GET /api/settings`; `PUT /api/settings`. The PUT validates the username against LeetCode.
- `POST /api/sync`. Auth via session cookie OR `Authorization: Bearer $CRON_SECRET`.
- `GET /api/sync/status` returns the latest `sync_run`.
- `GET /api/today` returns today's tasks, streak, phase, days until the contest and the last sync.
- `GET /api/plans/{week_start}` returns the plan, generating it if it is missing and the week is current or future.
- `POST /api/plans/{week_start}/regenerate`
- `GET /api/tasks?from=&to=`; `POST /api/tasks` (custom); `PATCH /api/tasks/{id}` (status, date, title, sort_order); `DELETE /api/tasks/{id}`
- `GET /api/next` returns the "What should I do next?" picks.
- `GET /api/progress` returns difficulty counts, per-topic solved vs. target, the `topic_stat` time series, `activity_day`, syllabus completion per track, and weekly minutes done vs. budget.
- `GET /api/roadmap` returns the content tree joined with `topic_progress` and `resource_done`, plus a lock state.
- `PUT /api/topics/{id}/progress`; `PUT /api/resources/{id}/done`; `DELETE /api/resources/{id}/done`
- `POST /api/solves/import` takes `{lines: [slug-or-url]}` and returns `{imported, unknown}`.
- `POST /api/catalog/refresh`

The cron route is `/api/sync`, configured in `vercel.json`.

## 9. UI

- **Layout:** left sidebar on desktop, bottom tab bar on mobile. Today is designed phone-first.
- **Style:** minimal productivity look (Linear / Things-like). Dark mode follows the system setting. One accent color per track.

**Pages:**
- **Login:** a password field.
- **Today:**
  - today's tasks with checkboxes and track colors
  - streak, phase banner with contest countdown
  - "What should I do next?"
  - last sync time and "Sync now"
  - quick "+ Add task"
  - a sync-failure banner when the latest sync failed
- **Week:**
  - focus topics with reasons
  - seven day columns of tasks, drag-and-drop between days (updates `task.date`)
  - planned vs. done minutes per track
  - Regenerate; previous/next week
- **Calendar:**
  - month grid with per-day colored dots (planned / done per track) over LeetCode activity shading
  - clicking a day opens a panel to view, add, edit and check off that day's tasks
- **Progress:**
  - solved by difficulty
  - per-topic solved vs. target bars
  - solved-over-time line from `topic_stat`
  - yearly activity heatmap
  - syllabus completion per quant track
  - weekly minutes vs. budget
- **Roadmap:**
  - expandable tree of tracks, topics and resources
  - check resources off, set topic status and confidence
  - locked topics show their missing prerequisites
- **Settings:** LeetCode username (validated), contest date, phase-2 start date, weekly hours, study days, timezone, bulk solve import, catalog refresh.

Gamification (XP, badges) can later be added as extra cards on Today and Progress without layout changes.

## 10. Error handling

- **Sync errors** are caught and recorded in `sync_run.error`. The app keeps serving the last data, and Today shows a non-blocking banner.
- **LeetCode response drift:** responses are parsed with Pydantic. A mismatch raises `LeetCodeSchemaError` with the failing field, which is recorded as a sync error. No partial writes: each sync step runs in a transaction.
- **Invalid username:** `PUT /api/settings` returns 422 with "LeetCode user not found".
- **Content validation** at startup and in CI:
  - every prereq and topic reference exists
  - no prereq cycles
  - every resource has `est_minutes > 0`
  - coding topics have `lc_tags` and `target_solved`
  - phase mixes sum to 100
- **DB:** `pool_pre_ping=True` and one retry on connection error, to cover Neon cold starts.
- **Auth:** a wrong password returns 401 after a fixed 500 ms delay.
- **Planner:** never raises for lack of content (§7.6). It raises only on invalid input, such as no study days, which settings validation prevents.

## 11. Testing

- **Planner (pytest, highest priority):**
  - phase boundaries
  - budgets respected (±1 task)
  - no solved, paid-only or duplicate problems
  - prereq gating
  - difficulty mix by solved count
  - quant resource ordering and topic rollover
  - redistribution when a track is skipped
  - scheduling capacity and track alternation
  - regeneration keeps done and custom tasks
  - carry-over limit of 3
  - shortfall behaviour
- **Sync:** recorded LeetCode JSON fixtures, no network.
  - upserts
  - idempotency
  - task auto-complete
  - catalog refresh rule
  - error recording on bad responses
- **Content:** a validation test over the real YAML.
- **API:** FastAPI TestClient against in-memory SQLite.
  - auth required on every protected route
  - cron bearer accepted on `/api/sync` only
  - settings validation
  - task CRUD
  - import
- **Frontend:** TypeScript strict mode, ESLint, Vitest for client-side logic (date helpers, grouping), and a manual browser check of every page before release.
- **CI:** GitHub Actions on push runs pytest, `tsc --noEmit`, ESLint and Vitest.

## 12. Open items

- The LeetCode username `rusk18` returned "user does not exist" from the public API. The correct username must be confirmed before the first real sync. Settings validation enforces this.
- Contest date and weekly hours are entered in Settings on first run.
