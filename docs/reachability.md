# Reachability audit — what a user can actually touch

**August 2026.** Every capability in the data layer or the API, and whether a
person can reach it from a screen.

**Strict definition, applied throughout.** An endpoint is not reachable. A CLI
is not reachable. A component nothing renders is not reachable. A column
written and never read is not reachable. If it takes knowing a URL, it says so.

We have built data-first for weeks. This is the count of how much of that a
person can touch.

---

## Reachable

| capability | where it lives | how a user gets there |
|---|---|---|
| Upload and parse a script | `POST /v1/projects/:id/uploads` + `/scripts` | `/scene` — the file input, the only entry point to everything else |
| The breakdown (scenes, cast, pages, eighths) | `GET /v1/scripts/:id/scenes` | `/scene` — contact sheet and detail panel |
| Merge adjacent scenes | `POST /operations` kind `merge` | `/scene` — merge mode, checkboxes, confirm |
| Add a scene | `POST /operations` kind `add` | `/scene` — add form on the detail panel |
| Where an added scene's number comes from | `GET /operations/preview` | `/scene` — shown live in the add form |
| Approve a scene | `POST /operations` kind `approve` | `/scene` — per-card Approve |
| Revert any edit | `POST /operations` kind `undo` | `/history` — Revert per entry |
| Tag a span (any of the thirteen categories) | `POST /operations` kind `tag` | `/scene` — select text in the panel, TagBar |
| Tag propagation offer | `GET /tags/propagate` | `/scene` — offer appears after a tag; Accept |
| Switch drafts | `GET /v1/projects/:id/scripts` | `/scene` — DraftPicker |
| Re-parse with the current parser | `PATCH /reparse` | `/scene` — StaleBanner, only when the breakdown is stale |
| Parse warnings, grouped by code | `scripts.warnings` | `/scene` — WarningStrip |
| Parse profile and confidence | `scripts.parse_profile` | `/scene` — ProfileStrip |
| Analysis cost BEFORE spending | `GET /analyse/estimate` | `/scene` — the analyse gate, last on the page |
| Run mood + costume briefs | `POST /analyse` | `/scene` — the gate; lands on `/costume` |
| Re-analyse ONE scene | `POST /analyse?scope=scene` | `/scene` — per-card control |
| Declined mood, as its own state | `scene_analyses.mood_declined` | `/scene` — detail panel says the model declined |
| Costume spans and tiers | `GET /budget` | `/costume` |
| Split / join a costume | `POST /operations` kind `costume_split`/`costume_join` | `/costume` — per-costume controls |
| The worklist | `budget` response | `/costume` — BudgetPanel |
| Refused looks and their reasons | `costume_looks.status` | `/costume` — `look_invalid` renders "we refused the outfit that came back", with the count of refused draws |
| Look cost BEFORE spending | `GET /looks` | `/costume` — quote, then the button |
| Enter the production's rates | `PUT /rate-card` | `/costume` — "Enter this production's rates" |
| CANNOT ESTIMATE with no rate card | `budget` | `/costume` |
| Production summary — every count | `GET /summary` | `/summary` |
| Suspected location aliases | `summary.locations.suspectedAliases` | `/summary` — listed, never merged |
| Shoot time TOTALS and by premises | `summary.shootTime` | `/summary` |
| Stale / mixed / fake metadata banners | `summary.analysis` | `/summary` — stale parser, mixed prompt versions, fake provider |
| Revision history, replayed | `GET /history` | `/history` |
| Parse and re-parse events with versions either side | `script_parse_events` | `/history` |
| Drafts as a separate history | `GET /v1/projects/:id/scripts` | `/history` — second column |

---

## NOT REACHABLE — ranked by how much they would change what a user can do

### 1. Cumulative spend. There is no receipt anywhere.

`packages/llm/src/spend.ts` appends every charge to **`.local/spend-ledger.jsonl`
— a file on the developer's machine.** It is not in the database, not behind an
endpoint, and not on any screen.

So a user sees an estimate before each run and **never sees what has been spent
in total.** The ceiling protects them; the receipt does not exist for them.
`usage_events` and `jobs_audit` are declared in the schema, **never written and
never read** — the table that should hold this is empty.

This ranks first because money is the thing this project has been most careful
about everywhere else, and the one number a production will ask for — *what has
this cost me* — cannot be answered from the product at all.

### 2. Shoot time PER SCENE — computed, returned, and not renderable

`shootTimeFor` produces a per-scene array: days, eighths source, the Music flag
and the reason it is unreliable. It is in the API response. **It is not in the
client type**, so nothing can render it, and `/summary` shows only totals and a
per-premises table.

The feature is called *shoot time per scene* and the per-scene part is the part
a 1st AD schedules from. Built this session; unreachable on arrival.

### 3. A re-parse preview — NOT BUILT

A re-parse deletes every scene row and replaces the breakdown. There is no
"what will this affect" before pressing it. This was raised once already and
deferred; it is the most destructive action in the product and the only one
with no preview.

The pieces exist — `matchScenes` computes exactly the diff a preview would show
— so this is a route and a panel, not a design.

### 4. More than one production

`GET /v1/projects` exists and **no UI calls it.** The session pins one project
id, so a user cannot create, switch or even see a second production. Projects
is marked SOON in the nav, so it is a known gap rather than a surprise — but it
means the product today is single-production, which is not what the sidebar
implies.

### 5. Character alias review — written every parse, never read

`character_aliases` is populated by `persist.ts` on every parse, one row per
literal cue the parser saw. **Nothing reads it.** The comment there says the
rows exist so "a human needs to audit a merge later" — there is no surface on
which to do that.

Alias resolution is one of the two jobs the LLM is allowed to do, and its
evidence is invisible.

### 6. The blind mood labeller — CLI only

`scripts/label-moods.mts` is the instrument that validates whether a declined
mood was correct. It runs from a terminal on the developer's machine.

Defensible as a dev tool. Worth naming because it means **nobody but a developer
can assess mood quality**, and mood is model output shown to users.

### 7. `pnpm moods` — CLI only

Lists scenes by assigned vs declined mood. Same shape as above, lower stakes:
`/scene` already shows both states per scene.

### 8. `GET /v1/scripts/:id/operations` — no caller, but not a gap

The raw log endpoint is called from nowhere in the web app. The **capability**
is fully reachable at `/history`, which reads the same rows server-side. Listed
for completeness: an unused endpoint, not a missing feature.

### Not gaps, recorded so they are not re-audited

- **12 of 13 element categories are disabled.** By design — the vocabulary is a
  statement of what the product will cover, and a category is enabled in the
  commit that builds it.
- **`idempotency_keys`** is internal machinery with no user-facing meaning.

---

## The shape of it

Everything a user does routes through **`/scene`**. Nothing can be reached
without uploading a script first — there is no way to see a project, a past
draft, or a spend history except by going through the one page that parses.

The unreachable list is not scattered: **five of the eight are read-backs of
things the system already records** — spend, per-scene time, aliases, the diff a
re-parse would make. We have been consistently better at recording than at
showing, which is the predictable outcome of building data-first and is exactly
what this audit was for.
