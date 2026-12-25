# Task 4: Real Syllabus YAML

The syllabus content is data and lives ready-made in this plan's `assets/content/` folder. Every curated LeetCode slug was checked against the live catalog (all exist, none are premium-only). Every coding `lc_tags` value is a real LeetCode tag slug. All URLs resolved when the plan was written (2026-12-24).

**Files:**
- Create: `server/content/tracks.yaml`, `server/content/phases.yaml`, `server/content/topics/{coding,probability,stats_linalg_ml,brainteasers,mental_math}.yaml` (copied from `docs/superpowers/plans/2026-12-24-lit-backend/assets/content/`)
- Modify: `server/app/content.py` (add `get_content()`)
- Test: `server/tests/test_real_content.py`

**Interfaces:**
- Produces: `get_content() -> Content` (lru-cached `load_content()` of `server/content`). Later tasks and routes use it via `app.deps.get_content` (Task 7).
- Content facts later tasks rely on:
  - coding topic ids start with `cp-`, first is `cp-arrays-hashing` (no prereqs)
  - first probability topic is `prob-counting` (no prereqs)
  - mental math has one topic `mm-drills` whose resources are all `repeat: true`
  - brainteasers ends with `bt-weekly` (single repeat resource)

- [ ] **Step 1: Write the failing test**

`server/tests/test_real_content.py`:
```python
from app.content import TRACK_IDS, get_content


def test_real_content_loads_and_is_complete():
    c = get_content()
    assert set(c.tracks) == set(TRACK_IDS)
    for phase, mix in c.phase_mix.items():
        for track, pct in mix.items():
            if pct > 0:
                assert c.topics_for(track), f"{phase} uses {track} but it has no topics"
    for t in c.topics.values():
        if t.track == "coding":
            assert t.problems, f"{t.id} has no curated problems"
        else:
            assert t.resources, f"{t.id} has no resources"
    assert c.topics_for("coding")[0].id == "cp-arrays-hashing"
    assert c.topics_for("probability")[0].id == "prob-counting"
    assert all(r.repeat for r in c.topics["mm-drills"].resources)


def test_orders_are_unique_per_track():
    c = get_content()
    for track in TRACK_IDS:
        orders = [t.order for t in c.topics_for(track)]
        assert len(orders) == len(set(orders)), track
```

- [ ] **Step 2: Run to verify failure**

Run: `pytest -q tests/test_real_content.py`
Expected: FAIL with `ImportError: cannot import name 'get_content'`.

- [ ] **Step 3: Copy the content and add `get_content`**

Run (from repo root):
```bash
mkdir -p server/content
cp -R docs/superpowers/plans/2026-12-24-lit-backend/assets/content/. server/content/
```

Append to `server/app/content.py`:
```python
@lru_cache
def get_content() -> Content:
    return load_content(CONTENT_DIR)
```
and add `from functools import cached_property, lru_cache` (replacing the existing `cached_property` import).

- [ ] **Step 4: Run tests**

Run: `pytest -q && ruff check .`
Expected: all pass. If validation fails, the `ContentError` message lists each problem; fix the YAML, not the validator.

- [ ] **Step 5: Commit**

```bash
git add server/content server/app/content.py server/tests/test_real_content.py
git commit -m "feat(content): add coding and quant syllabus

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
