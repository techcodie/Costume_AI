# Integration, 2026-10-07 — three weeks of parallel branches, tested together

Overnight autonomous run on `integration/october`, branched from `integration/all`
at `222fe13`. **Nothing here is pushed.** Everything under `packages/**` or
`apps/api/**` that this run touches is a PROPOSAL for Ritik.

Worktree `/Users/anshbaheti/costume-ai-integrate2`. Node **v22.23.3** by absolute
path (Homebrew's v25 wins PATH). Own stack `COMPOSE_PROJECT_NAME=int2` on
Postgres **5460**, Redis 6396, MinIO 9030/9031 — all four confirmed free first,
against **26** containers from ten other stacks already up and a load average of
**11.94** at start.

---

## 0 · Inventory

### What `origin/main` says

`git fetch origin` then: `origin/main` is `0a42692 2026-09-17` (a techcodie
merge). **Ritik's last commit on main: `f2b4558 2026-09-16`** — three weeks ago.
`integration/all` is **127 ahead, 0 behind** `origin/main`.

### The branches, verified by content rather than commit count

Every branch below has merge-base **`222fe13` = the tip of `integration/all`**
with the base, and merge-base **`8e1cb5f` = the tip of `web/prototype-scope`**
with each other. So:

- **`web/prototype-scope` is NOT fully in `integration/all`.** 21 commits of it
  (`303ef8b` … `8e1cb5f`, the `web/ui-completion` → `web/prototype-scope` line)
  are absent, and so are their documents: `docs/ui-completion-plan.md` and
  `docs/prototype-scope-2026-10-05.md` do not exist on the base, while the
  components those branches built (`EmbroideryStudio.tsx`, `DashboardPage.tsx`,
  `/embroidery`, `/dashboard`) do. Part of the work reached the base by some
  other route; the chain itself did not. **The first merge carries the 21 in
  once**; the later merges find them present.
- **`web/embroidery`'s components are present** on the base (`EmbroideryStudio`,
  the route).

| branch | distinct commits past `8e1cb5f` | migration | files |
|---|---|---|---|
| `fix/costume-config-concurrency` | 10 (the brief said 6) | `0076_costume_embroidery_placements.sql` — a **data reshape** of `costumes.config` plus a column comment; adds no column, so owes no `schema.ts` mirror | 21 |
| `dev/demo-seed` | 11 | `0077_orgs_source.sql` — `orgs.source` + CHECK; `schema.ts` mirrored | 19 |
| `llm/escalation-and-pricing` | 6 | none | 11, all under `packages/llm` + one doc |
| `web/theme-funky` | **not a ref in this repository** (`git branch -a` finds no `theme`) | — | — |

Highest migration on disk across every worktree: **0077**. `0076` and `0077`
each exist exactly once; no two branches minted the same number. **0078** is this
run's if a phase needs one.

### The conflict map, from the distinct changes

Computed as the intersection of each pair's changed-file sets past `8e1cb5f`:

| pair | overlapping files |
|---|---|
| concurrency ∩ demo-seed | `apps/web/app/characters/[id]/costumes/[costumeId]/sheet/page.tsx` · `apps/web/app/globals.css` |
| concurrency ∩ llm | none |
| demo-seed ∩ llm | none |

**Smaller than predicted.** The brief expected `schema.ts`, `constraints.test.ts`,
`costumes.ts`, `EmbroideryStudio.tsx`, `lib/api.ts` and the route-scanning
specs to conflict. They cannot: only the demo-seed branch touches `schema.ts`
and `constraints.test.ts`; only the concurrency branch touches `costumes.ts`,
`EmbroideryStudio.tsx` and `lib/api.ts`; neither touches a route-scanning spec.
What *will* need care is the shared 21-commit chain arriving on top of a base
that already holds some of its content by other means — git resolves identical
content cleanly, and the per-merge forced typecheck + build is the check.

### Baseline on `integration/all` (`222fe13`), every line from this run

| suite | runner line | duration |
|---|---|---|
| `pnpm typecheck --force` | `Tasks:    9 successful, 9 total` · `Cached:    0 cached, 9 total` | 50 s |
| `pnpm build` | `Tasks:    5 successful, 5 total` · `>>> FULL TURBO` | <1 s (cached by the typecheck) |
| `@costume/screenplay-parser` | `Tests  236 passed (236)` | 12 s |
| `@costume/llm` | `Test Files  4 passed (4)` · `Tests  178 passed (178)` | 2 s |
| `@costume/db` | `Test Files  8 passed (8)` · `Tests  517 passed (517)` | 12 s |
| `@costume/api` | `Test Files  54 passed (54)` · `Tests  865 passed (865)` | 116 s |
| `@costume/web` (own ports 3200/3201) | `824 passed (36.6m)` · exit 0 · no skipped line | 2198 s |

Web is **824**, not the 845–848 the branches report: the 21 `prototype-scope`
commits carry specs the base does not have yet. Load averaged **11.9–13.4**
throughout, with 26 containers from ten other stacks up; that is the brief's
load finding, measured.

The web run used **my own ports** (`E2E_WEB_PORT=3200 E2E_API_PORT=3201`,
which `tests/ports.ts` honours) because 3100/3101 were held by
`/Users/anshbaheti/costume-ai-concurrency` — another worktree, left alone. 3000
and 3001 were held by `/Users/anshbaheti/costume-ai-seed`: my own previous
session's dev servers, still alive, and exactly the leak §5b is for. Stopped,
by owning-worktree match.

---

## 1–3 · The merges

All three merged **without a single conflict**, which the content-based conflict
map in §0 predicted and the brief's expectations did not. After each: forced
typecheck and forced build, because `globals.css` is not typechecked.

| phase | branch | merge SHA | conflicts | typecheck | build |
|---|---|---|---|---|---|
| 1 | `fix/costume-config-concurrency` (0076) | **`f9a5f05`** | none — carried the 21-commit `prototype-scope` chain in, incl. `docs/ui-completion-plan.md`, `docs/prototype-scope-2026-10-05.md`, `docs/embroidery-2026-10-05.md` | `9 successful, 0 cached` (40.9 s) | `5 successful, 0 cached` (43.6 s) |
| 2 | `dev/demo-seed` (0077) | **`0255f75`** | none | `9 successful, 0 cached` (36.2 s) | `5 successful, 0 cached` (44.9 s) |
| 3 | `llm/escalation-and-pricing` | **`e9f8017`** | none | `9 successful, 0 cached` (37.9 s) | `5 successful, 0 cached` (35.5 s) · llm `Tests  216 passed (216)` |

**Keep-both, verified by content rather than by git's silence.** The two files
both branches touched were checked after merge 2: `globals.css` holds
`.emb__places` / `.emb__place-drop` (concurrency) *and* `.demo-banner` /
`.print-sheet__sample` plus the `demo` registry entry (seed); the costume sheet
page holds `design.placements.map(… key={place.id})` *and*
`<SamplePrintNote demo={demoOrg} />`. The two branches' `globals.css`
additions anchored on the same context line at two different positions (the
rule is duplicated in the base at 5561 and 7083), so they never collided.

Nothing in `reachability.spec.ts` needed repointing: no merged branch touched a
route-scanning spec, and `content-studio` was already the disabled key it
asserts.

## 4 · Migrations on a fresh database

Throwaway database `int2_fresh` on the int2 Postgres, created empty, migrated
with the package's own `migrate()` (not psql), read back, migrated again,
dropped. Every line below is from that one run.

| check | result |
|---|---|
| run 1 from empty | `run1 applied=78 first=0000_initial.sql last=0077_orgs_source.sql ms=2331` |
| run 2 on the same database | `run2 applied=0 []` |
| `costume_meta.migrations` | `ledger_count=78` · `highest=0077_orgs_source.sql` · `contiguous_0000_to_max=true` · `applied_in_sorted_name_order=true` |
| files on disk | `files_on_disk=78` — equals the ledger, so nothing shipped went unapplied and nothing applied was unshipped |
| 0077 | `orgs.source: type=text nullable=NO default='user'::text` · `orgs_source_valid CHECK ((source = ANY (ARRAY['user','seed','demo'])))` |
| 0076 | `costumes.config` carries the column comment naming the embroidery design (a data reshape; no column, so no `schema.ts` mirror owed) |
| RLS | `tables=48` · `rls_enabled=48` · `rls_forced=48` · `tables_without_policy=0` · `orgs policies: orgs_org_isolation(ALL)` |
| cleanup | `throwaway dropped: 0 remaining` |

**One thing this run did not prove, said plainly.** My ad-hoc `INSERT … source =
'bogus'` was rejected by `orgs.org_id` NOT NULL — a neighbouring constraint —
so it says nothing about `orgs_source_valid` firing. The refusal proof for 0077
lives where it should: `packages/db/test/constraints.test.ts:1353`
`expectCheckViolation('orgs_source_valid', …)`, and `0077` is in that file's
AUDITED set (line 4271). That test ran green in this run's db suite below.

**Merged-tree suites, from the background run that finished during this phase**
(wall-clock not captured for either — vitest's own `Duration` line was not in
the captured output; labelled as such):

| suite | runner line | vs. `integration/all` baseline |
|---|---|---|
| `@costume/db` | `Test Files  8 passed (8)` · `Tests  521 passed (521)` | 517 → 521 (0077's four constraint tests) |
| `@costume/api` | `Test Files  55 passed (55)` · `Tests  880 passed (880)` | 865 → 880, 54 → 55 files (the concurrency branch's route tests) |

## 5 · `pnpm dev`, `pnpm stop`, and what `no-skips` records

Three commits: **`c4771e1`** (5a), **`486cf19`** (5b), **`4d27d8e`** (5c).
Every line below is from this run's logs (`/tmp/int2-5a-*.log`,
`/tmp/int2-5b-dev.log`, the 5b transcript); nothing is from memory.

### 5a · the gate is the connection, not the container

`dev.mts` derived the container name as `costume-<svc>-${COMPOSE_PROJECT_NAME
?? 'costume'}`. Compose's default is the **directory name**, not `costume`. The
brief predicted a hang; the machine did something worse.

**Red, with the pre-change `dev.mts`, `COMPOSE_PROJECT_NAME` unset, fresh ports
5470/6397/9040/9041, API 3301, web 3300.** Compose started
`costume-postgres-costume-ai-integrate2`; the script inspected
`costume-postgres-costume` — and that container EXISTS on this machine:

```
costume-postgres-costume
status=running health=healthy working_dir=/Users/anshbaheti/costume-ai-seed project=costume
```

Another checkout's database. The old gate read its health, passed, and went on
to migrate 5470 — the right port, by coincidence, because the migration never
consulted the name. The log shows `▸ applying migrations · 0 migration(s)` and
on to `building workspace packages` with no error anywhere. A green for the
wrong reason, which is the fourth sighting of the container-name proxy and the
one the brief could not have predicted: it depends on what else is on the
machine.

**Green, with the new `dev.mts`, same environment.** The probe is `select 1` on
`localhost:5470` and `GET /minio/health/live` on `localhost:9040` — the
questions the next two steps ask anyway. `▸ applying migrations · 78
migration(s)` (a fresh volume), `READY — both servers answered`, then from
outside the script: `api /health 200` · `web /scene 200`. READY in **17 s**
(03:44:53 → 03:45:10).

On timeout the failure now prints the last probe error and `docker compose ps
--all`, so compose names the containers by its own project resolution. No name
is spelled in `dev.mts` any more. `portHolder()` still filters `docker ps` by
`name=costume-` to decide "ours" — a different proxy for a different question
(is this port a costume stack's, not is the database answering); left alone and
listed for Ritik-review in §10.

### 5b · `pnpm stop`

`scripts/stop.mts`, guarded by the **owning worktree**: servers are every
listening process whose `lsof -d cwd` is inside the checkout plus the
node/pnpm chain above it; containers are every container compose labelled
`com.docker.compose.project.working_dir` = the checkout, taken down by the
project name compose recorded. Volumes kept unless `--volumes`. Re-enumerates
afterwards and fails naming any survivor.

**Proof.** The red 5a run above was killed at 100 s by `alarm` after its servers
had been spawned — exactly the dead-parent leak — and the next `pnpm dev`
refused to start: `✖ A port this needs is already in use · port 3301 — wanted
for the API, held by node (pid 99615) · port 3300 — held by node (pid 99636)`.
`pnpm stop` then:

```
  servers     pid 99615 on 3301  …/node
  servers     pid 99636 on 3300  next-server (v15.5.23)
              and the chain above: 99585, 99576, 99401, 99395, 99604, 99583
  containers  costume-postgres-costume-ai-integrate2  Up 6 minutes (healthy) · project costume-ai-integrate2
  containers  costume-redis-costume-ai-integrate2 …   costume-minio-costume-ai-integrate2 …
  containers  costume-postgres-int2 … costume-redis-int2 … costume-minio-int2 …
              volumes kept — data survives; `pnpm stop --volumes` drops them
  STOPPED  — re-checked: nothing from this checkout is listening or running
pnpm stop exit=0   (03:51:02 → 03:51:06)
```

Note it found **both** stacks started from this checkout — `int2` and the
directory-named one — and nothing from any other checkout (the
`costume-ai-seed` stack on the same machine, including that
`costume-postgres-costume`, was untouched). A second run printed `servers none
listening from this checkout · containers none started from this checkout` and
exited 0. The proof stack's volumes were then dropped by hand (`down
--volumes`, my own stack) and `int2` brought back up with its volumes intact.

### 5c · `no-skips` carries the load average and the first failure text

Every suite line now ends `(load 1m/5m/15m → 1m/5m/15m)` — at start and at
finish — and each failed file is followed by its first failed test's name and
the first four lines of vitest's own `failureMessages[0]` (or the file-level
`message` when the file threw at import). The parser test the brief names was
**not** touched: `title-page-mechanism.test.ts` is Ritik's and passed on every
run here; what changed is that the next time it goes red the message survives.
Output from the merged-tree run is in §9.

## 6 · The e2e harness and a ledger from another branch

Commit **`874ad09`**. `prepare-db.mts` now
asks the API's own `migrationDrift()` whether the e2e database records any
migration this tree does not ship, and if so calls `resetSchema` **before** the
API boots. A tree merely ahead of the database (names missing) is not reset;
a brand-new database (ledger table absent, `42P01`) is the empty case
`migrate()` already handles. What it cannot see is two branches minting the
same number with different content — that is the merge's job, said in the
file.

**Proof, on the int2 e2e database, in this order** (transcript
`/tmp/…/bebpni66d.output`; `POSTGRES_PORT=5460`):

| step | what was done | what happened |
|---|---|---|
| before | — | ledger `76 rows, max 0075_costume_scene_key.sql` (left by the §0 baseline run on `integration/all`) |
| inject | `insert … '0078_from_another_branch.sql'` + `create table alien_marker` | `alien rows=1` · `alien_marker exists=true` |
| run 1 | `npx tsx tests/prepare-db.mts` | `e2e database records 1 migration this tree does not ship (0078_from_another_branch.sql) — resetting the schema before the API boots` · `e2e database migrated: 78 files` · after: `rows=78 max=0077_orgs_source.sql alien=0` · `alien_marker exists=false` |
| run 2 | marker table `survivor` created, run again | `e2e database already current` · `survivor still exists (no reset happened)=true` |
| run 3 | `drop database costume_web_e2e`, run again | `e2e database migrated: 78 files` · `fresh: rows=78 max=0077_orgs_source.sql` — the `42P01` arm, not a crash |
| run 4 | `npx playwright test tests/reachability.spec.ts` on 3200/3201 — `webServer` runs `prepare-db`, the API boots on it, `globalSetup` resets | `31 passed (56.1s)` · exit 0 · load `7.46 6.90 8.75` at start |

Run 1 is the brief's scenario — the database "migrated to another branch's set"
— reproduced by the only thing the ledger can observe, a name this tree does
not have, and recovered without a human.

## 7 · The delete path and its audit — PROPOSAL (`packages/db`, `apps/api`)

Two commits, both Ritik's to accept, split or revert: **`b056c6c`** (0078 +
`schema.ts` + `constraints.test.ts`) and **`ccbd75c`** (`DELETE /v1/scripts/:id`,
`Storage.delete`, tests). Nothing in `apps/web` calls the route; there is no UI.

### What the 48-table walk found, from a live 0077 database

| fact | measured |
|---|---|
| FK edges | **117**: 89 CASCADE · 11 SET NULL · 14 RESTRICT · 3 NO ACTION |
| into `orgs` | 44, **all CASCADE** — an org delete reaches everything org-scoped |
| into `projects` | 13, all CASCADE |
| into `scripts` | 12: 11 CASCADE + **`moodboards.script_id` RESTRICT** (deliberate — 0073: "this migration does not delete work over a script record disappearing") |
| grandchildren of `scripts` | `scene_characters → scenes` CASCADE · `moodboard_images → moodboards` CASCADE · `costumes.scene_id` and `measurement_specifications.scene_id` **SET NULL** · `wardrobe_spend` self-references (`supersedes`, `superseded_by`) RESTRICT |
| tables without `org_id` | `content_types`, `element_categories`, `users` (plus `orgs` itself) |
| storage keys | `scripts.storage_key` and `moodboard_images.storage_key` share **one scheme** `orgs/<org>/projects/<project>/<sha256>` (so the same bytes are one object); `costume_images.storage_key` is per script, `orgs/<org>/scripts/<script>/garments/<digest>.png` |
| `Storage` interface | presign/get/head/put — **no list, no delete** before this |
| DELETE routes before this | 16, all leaf rows (a costume, a vendor, a board image, spec parts); none at script, project or org scope |
| triggers in `public` | none |

**Scope decision: one script.** It is the unit a person uploads, parses, and
regrets; eleven tables cascade from it and two SET NULL; its objects are
enumerable from rows (one upload key, N garment-image keys) without a storage
`list`, which the interface does not have. A project or org delete needs the
same two things this builds — object removal and an audit row — plus a prefix
listing for objects no row names any more; proposed as a follow-up, not built.

### The finding that changed the migration: append-only was never enforced

0009 (`breakdown_operations`) and 0023 (`script_parse_events`) say *"APPEND-ONLY.
Nothing here is ever UPDATE-d or DELETE-d; that is enforced by the grant
below"* and grant `SELECT, INSERT`. But 0001 had already run `ALTER DEFAULT
PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO
costume_app`, and a GRANT never removes anything. On the int2 e2e database at
0077, as `costume_app` with an org context:

```
has_table_privilege('costume_app','breakdown_operations','DELETE') = true   (all seven tables asked: true)
pg_default_acl for public: {costume_app=arwd/costume}
UPDATE script_parse_events SET scene_count_after = 99 … → UPDATED script_parse_events, scene_count_after now 99
DELETE FROM breakdown_operations …                  → DELETED breakdown_operations seq 1
```

Only `users` had been taken back, by 0004's `REVOKE` — which is the shape that
works. 0078 therefore **revokes** UPDATE and DELETE from `costume_app` on the
new `deletion_audit` *and* on the two history tables. No code path writes
either (grepped `apps/api/src`, `scripts`, `packages/db`); the full api suite
below is the proof nothing relied on the hole. The constraints test now
connects as `costume_app` and watches `42501` come back for all three — the
test that would have caught this in 0009.

### RI cascade vs. grants — proved, not assumed

Same database, same role. Seeded a script with a `breakdown_operations` row, a
`script_parse_events` row and a costume moodboard, then as `costume_app`:

```
DELETE FROM scripts WHERE id = …
ERROR:  update or delete on table "scripts" violates foreign key constraint "moodboards_script_id_scripts_id_fk" on table "moodboards"
-- delete the board, then:
DELETE 1   DELETE 1
after: scripts=0 events=0 ops=0 boards=0 project still there=1
-- as owner: DELETE FROM orgs …
after org delete: projects=0 memberships=0 users row (not org-scoped) still there=1
```

The cascade removed the child rows as the table owner. With 0078's REVOKE in
place the api test repeats this through the route: a script carrying rows in
both revoked tables is deleted and every count reads zero.

### 0078 · `deletion_audit`

`id, org_id (FK orgs CASCADE), kind CHECK in ('script'), target_id (no FK — the
row is gone), project_id (no FK — a later project delete must not erase the
record), target_label, rows_removed jsonb CHECK object, objects_deleted /
objects_kept CHECK ≥ 0, reason (nullable; CHECK decides `IS NULL` first),
created_by NOT NULL FK users RESTRICT, request_ip inet, created_at`. RLS with
the textually identical policy; `REVOKE UPDATE, DELETE`. Five CHECKs: four
over NOT NULL columns pinned in `LOAD_BEARING`, one NULL-first; all five in
`AUDITED`; each proved by an INSERT refused with **23514 naming it**, plus a
23502 for a row with no author. `schema.ts` mirrored (`inet` import added);
`schema-matches-database` green.

### `DELETE /v1/scripts/:id`

Order: 400 non-uuid → 404 not this org's (RLS; before the role check, so a
viewer learns nothing an owner would not) → 403 unless `owner`/`admin` → **409
naming the moodboards** that still point at the script → count rows per table
→ delete objects **before** rows (a storage error rolls everything back;
stranded bytes with no pointer are the leak nobody finds) → keep the upload
object if a `moodboard_images` row names the same key (`(project, sha256)` is
unique on `scripts`, so no other script can) → `delete from scripts` → one
`deletion_audit` row in the same transaction. Response carries `rowsRemoved`,
`unlinked` (the SET NULL survivors), `objectsDeleted`, `objectsKept`.
`Storage.delete()` is a signed `DELETE`, 404 treated as done.

### Proof, every line from this run

| suite | runner line |
|---|---|
| `@costume/db` after 0078 | `Test Files  8 passed (8)` · `Tests  537 passed (537)` (521 + 16) |
| `apps/api/test/script-delete.test.ts` | `Tests  7 passed (7)` — the three refusals, the full cascade with before/after counts over 12 tables incl. a `wardrobe_spend` supersession chain, both objects gone by `head()`, the audit row, the kept-object case |
| `@costume/api`, whole suite | `Test Files  56 passed (56)` · `Tests  887 passed (887)` · `Duration  247.04s` |

First attempt at the dedupe test failed on `scripts_project_sha256_key` — two
scripts in one project cannot share a sha — which is how the reference check
narrowed to `moodboard_images` and the test moved to a board image. Recorded
because it is the kind of thing that reads as design when it was a correction.

## 8 · Reachability sweep on the merged tree

Inventories regenerated from the merged tree (`scratchpad/int2/*.merged.txt`):
**115** API endpoints (110 one-line registrations + 5 multi-line), **79** Next
proxies under `apps/web/app/api`, **24** page routes.

| check | result |
|---|---|
| API endpoints with no caller under `apps/web` (per-segment matcher, specs excluded) | matcher reported 2: `GET`/`POST /v1/scripts/:id/looks` — **false negatives**: `app/api/scripts/[id]/looks/route.ts:23,39` forwards to exactly that path, followed by a template `${…}` the matcher does not treat as a delimiter. Verified by reading the file. **Real count: 0**, with one method-blind exception — `DELETE /v1/scripts/:id` shares its path with the GET and has no UI by design (§7) |
| proxies forwarding to a path no API route has | 13 flagged, **all false positives** of the same kind (`${encodeURIComponent(` truncating the literal); each resolved to an existing `measurement-specifications` or `scripts` route on reading. `/api/dev-login` has no `/v1` literal and is the dev shim, not a proxy |
| nav entries without a page | 0 — every `href` in `lib/nav.ts` has a `page.tsx` |
| pages without a nav entry | 7, **all linked**: `/measurements` (crumb from `/measurements/specs/page.tsx:79`), `/breakdown/print/character` (`breakdown/print/page.tsx:238`), the three print/sheet routes (3, 2 files each), `/characters/[id]` (5 files), `/measurements/specs/[id]` (4 files) |
| disabled nav keys | `content-studio`, `merch`, `marketplace` — asserted dark by `reachability.spec.ts:76`; unchanged by any merge |

**Ranked list: nothing to build.** No dead end survived verification, so no
trivial link was added. The two sweeps' false positives are a limit of
text-matching template literals and are recorded so the next sweep does not
re-discover them.

## 9 · The full gate

Run on `ccbd75c` (the last code commit before the no-skips follow-ups), own
stack and ports, with 32 containers from eleven stacks up and the Docker VM at
130 % CPU — five idle MinIOs from other checkouts at ~26 % each. Load averages
are the machine's, recorded beside each result.

| step | runner line | time |
|---|---|---|
| `pnpm typecheck --force` | `Tasks:    9 successful, 9 total` · `Cached:    0 cached, 9 total` | within the 7 min to the test step |
| `pnpm build --force` | `Tasks:    5 successful, 5 total` · `Cached:    0 cached, 5 total` | " |
| `pnpm test` (turbo runs the four vitest suites AND Playwright concurrently) | **red**: `@costume/web:test: Error: Timed out waiting 60000ms from config.webServer.` · `Tasks:    4 successful, 9 total` · `Failed: @costume/web#test` | 08:29 → 08:46; load 13–14.5 |
| `pnpm test:no-skips` (in the gate) | parser `21 files, 236 tests, 0 skipped` · llm `8 files, 216 tests` · db `8 files, 537 tests` · **api: `56 test file(s) produced NO result`** · web `86 spec files, 868 tests collected, 0 skipped` | 20 s |
| `pnpm test:no-empty-tasks` | `every one of 5 turbo tasks has an implementer` | 1 s |
| `pnpm corpus` | `overall   1.000  min 0.98  57 files  ok` · `CORPUS GREEN` | 2 s |
| `pnpm corpus:lint` | `CORPUS LINT CLEAN` | 1 s |
| `pnpm corpus:mutate` | `GUARDED: 19 of 23, 4 allowlisted gap(s), 0 unexpected` | 6 s |

Two reds, both captured before anything was re-run, both run again alone:

**The web timeout is concurrency, not the suite.** Under turbo the web
`webServer` (prepare-db → API boot) had 60 s while four vitest suites, 32
containers and a second checkout's Playwright were competing; it did not make
it. `apps/web/test-results` was empty (no test had started), so
`/tmp/int2-red-1` holds nothing. Run **alone** on 3200/3201 straight after:

```
867 passed (30.9m)      1 failed
  ✘ 65 tests/body-custom-points-ui.spec.ts:574:3 › custom body points — still there after the tab is closed
       › a moved, renamed, re-measured point keeps every edit across a reload (1.5m)
    Error: expect(locator).toContainText(expected) failed
    Locator: getByTestId('custom-point-save')   Expected substring: "Points stored"
    Received string: "Points not yet stored."   Timeout: 15000ms     (spec line 581, the first STORED wait after addPoint)
```

Captured to `/tmp/int2-red-2/test-results/…every-edit-across-a-reload/`
(`error-context.md`, `trace.zip`, `video.webm`, screenshot). **This is
techcodie's body-simulation surface — reported, not touched, not re-run.**
Last commit on the spec: `5688fc9 techcodie 2026-10-04`. Reading: the first
save after adding a point did not land within 15 s during a test that took
1.5 min at load 9–17; the §0 baseline on `integration/all` passed this spec at
load 12–13, and nothing merged here touches it. Unattributed between a slow
machine and a real intermittent; the trace is what decides it.

**The api zero-result is a MinIO 403 that only appears under `no-skips`.**
`global-setup.ts` → `ensureBucket(TEST_STORAGE)` → `could not create bucket
costume-test: http 403`, tried `http://localhost:9030`. Twice (in the gate,
and in a second `no-skips` run alone — which took **952 s** because the api
suite's vitest sat in `globalSetup` retrying). Yet the same `ensureBucket`
succeeds from `npx tsx`, from `pnpm exec tsx`, and the full api suite passed
`887 passed (887)` at 08:05 against the same MinIO with the same env. Host and
container clocks agree to 5 s. **Not explained.** 5c's follow-up (`d06935a`)
is what made the cause visible at all — before it the line read "56 files
produced NO result" and nothing else. A 15-second `ensureBucket` probe ran
beside the web suite for 25 minutes to see whether the 403 is load-shaped:
`probe done: 99 attempts, 0 failures`, at load 9–17. So it is not load, and
not the credentials or the endpoint (both unchanged across every run). Three
`no-skips` runs today: the 5c proof at 03:53 **passed** api (`880 tests`); the
gate and the re-run **failed** it. Two of three under one spawn path, zero of
101 under any other. `ensureBucket` discards MinIO's XML error code and keeps
only `http 403` — `SignatureDoesNotMatch`, `AccessDenied` and
`RequestTimeTooSkewed` all arrive as the same line — so the thing that would
decide this was thrown away before it was seen. Listed for Ritik in §10; not
changed here (apps/api), and not re-run until the message says more.

**The slim worktree job.** `git worktree add /Users/anshbaheti/costume-ai-slim
--detach integration/october` (at `e787ad3`), then:

| step | result |
|---|---|
| `pnpm install --frozen-lockfile --no-optional` | `Done in 28s using pnpm v9.15.9` · exit 0 · two `WARN Failed to create bin … screenplay-parser` (the CLI bin points at an unbuilt `dist/cli.js` — a fresh clone has no dist; harmless, and pre-existing) |
| canvas absent | `canvas dirs in .pnpm: 0` · `ls: node_modules/canvas: No such file or directory` |
| `pnpm corpus` | `overall   1.000  min 0.98  57 files  ok` · `CORPUS GREEN` · exit 0 in 2 s — the parser's corpus run needs no optional dependency |

The worktree was removed afterwards (`git worktree list` shows none).

## 10 · Handover

### State of the branch

`integration/october`, **not pushed**, no CI run. Every commit is on top of
`integration/all` at `222fe13` and carries three branches plus this run's own
work. `web/theme-funky` is **deliberately unmerged** — and is not a ref in this
repository at all (`git branch -a` finds no `theme`); if it exists elsewhere it
was never fetched here.

```
git log --oneline 222fe13..integration/october
```

| what | commits |
|---|---|
| merges | `f9a5f05` concurrency (0076) · `0255f75` demo-seed (0077) · `e9f8017` llm/escalation-and-pricing |
| dev tooling | `c4771e1` dev.mts connection gate · `486cf19` `pnpm stop` · `4d27d8e` + `d06935a` + `e787ad3` no-skips load / first failure / runner stderr / elapsed |
| e2e harness | `874ad09` prepare-db alien-ledger reset |
| **PROPOSALS** (Ritik's areas) | `b056c6c` 0078 deletion_audit + REVOKEs · `ccbd75c` `DELETE /v1/scripts/:id` + `Storage.delete` |
| record | `cdd3069`, `a49eb4c`, `4515121`, `f6988fa`, and this commit |

To start it on your machine: `COMPOSE_PROJECT_NAME=<anything> pnpm dev` now
works with the variable unset too. To stop everything this checkout started
and nothing else: `pnpm stop` (data kept; `--volumes` drops it).

### For Ritik — ranked, highest consequence first

1. **Append-only was never enforced (0009, 0023).** `ALTER DEFAULT PRIVILEGES`
   in 0001 gives `costume_app` all four privileges on every new table; a later
   `GRANT SELECT, INSERT` removes nothing. Proved live: as `costume_app`,
   `UPDATE script_parse_events` and `DELETE FROM breakdown_operations` both
   succeed on a 0077 database. 0078 fixes it with `REVOKE` (the 0004 shape) —
   **accept, split out, or revert; it is one migration either way.** Worth a
   sweep of every other table whose header claims a property its grant does
   not deliver: `has_table_privilege('costume_app', t, 'DELETE')` was `true` for
   all seven asked (incl. `rate_cards`, `costume_looks`, `production_houses`,
   `wardrobe_spend`, `jobs_audit`).
2. **0078 + `DELETE /v1/scripts/:id` (§7).** Scope is one script; moodboards
   RESTRICT honoured as a 409; objects before rows; audit row in the same
   transaction; `Storage.delete()` added to an interface you own. The route has
   no UI and nothing calls it. Project- and org-level deletes need a storage
   `list` for objects no row names — not built, not proposed beyond this note.
3. **`portHolder()` in `dev.mts` still filters `docker ps` by `name=costume-`**
   to decide a port is "ours". A different proxy from the one 5a removed (it
   answers "is this a costume stack's port", not "is the database answering")
   and it will say "ours" for another checkout's stack on the same port, after
   which compose fails on the bind. Left alone; the compose
   `working_dir` label (what `pnpm stop` uses) is the honest test.
4. **`no-skips` red under load, parser `title-page-mechanism.test.ts`** (from
   the §0 baseline; passed every run here). Not touched. If it recurs the
   message now survives (5c).
5. **Legacy `scene_id` columns** on `costumes` and `measurement_specifications`
   (0070 / 0075 open question, carried forward). The delete path reports them
   as `unlinked` because the cascade SET NULLs them — one more consumer that
   has to know they are a legacy pointer beside a derived key.
6. **Wire field `sceneId` naming** — carried forward unchanged from the
   concurrency branch's notes; nothing here resolves it.
7. **Haiku 4.5 retirement "not sooner than October 15, 2026" vs
   `DEFAULT_MODEL`** — carried forward from `docs/llm-layer-2026-10-05.md`; the
   escalation branch re-prices Sonnet 5 and gates on staleness, it does not
   move the default. Nine days from this run.
8. **`packages/db/migrations/meta/_journal.json` stops at 0006.** Drizzle's
   journal has not been maintained since; `migrate.ts` reads the directory, so
   nothing breaks, but the file is a stale artefact that reads as the truth.
9. **`ensureBucket` keeps `http 403` and drops MinIO's error code** (§9). Two
   of three `no-skips` runs lost the whole api suite to it; 101 other attempts
   never saw it. Returning the XML `<Code>` in the thrown message is a one-line
   change in `apps/api/src/storage.ts` that turns an unexplained failure into
   an attributed one. Not made here.
10. **`pnpm test` runs the Playwright suite concurrently with four vitest suites**
   (turbo), and the `webServer` 60 s budget does not survive that on this
   machine at load 12–14 — §9. The suite itself is green when run alone. Either
   a `dependsOn` between the web test task and the others, or a documented
   "run web alone", is a decision for whoever owns `turbo.json`.

### For the second developer (the pages)

- `DemoBanner` / `SamplePrintNote` and `.demo-banner` registry entry survived
  the merge beside `.emb__places`; keep-both verified by content (§1–3).
- The reachability sweep found **no dead ends** (§8); its two matcher false
  negatives are recorded so they are not re-found.
- `prepare-db.mts` now resets an alien ledger before the API boots (§6), so
  switching branches under the e2e database no longer needs a manual drop.

### Open questions, carried forward verbatim from the branches' own notes

- legacy `scene_id` columns from 0070 / 0075 (above, item 5)
- wire field `sceneId` naming (item 6)
- Haiku 4.5 retirement date vs `DEFAULT_MODEL` (item 7)

### What this run did not do, said plainly

- No push; no CI; `gh` is not authenticated here and was not needed.
- No UI for the delete route; no project/org delete; no storage `list`.
- Did not touch `test/corpus/expected/`, `packages/llm/test/eval/`, `design/`,
  the body-simulation surface, or any test's assertion to make it pass.
- `web/theme-funky`: not merged, not found.
- Did not explain the `no-skips` MinIO 403 (§9) or the one body-simulation red
  (§9); both are captured and attributed as far as the evidence goes.

