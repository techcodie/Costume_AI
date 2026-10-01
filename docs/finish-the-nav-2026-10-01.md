# Finishing the nav — `web/finish-the-nav`, 2026-10-01

Branched off `integration/all` at `4cb5433`, not `origin/main`. That tree is 104
commits ahead and carries nine migrations from five merged branches; branching
off `main` would re-create conflicts somebody already resolved.

**Services for this run** — started under names nothing else uses, because
`docker-compose.yml` hardcodes `container_name` and twenty worktrees want the
same three names:

| container | image | host port |
|---|---|---|
| `costume-pg-finish` | `postgres:16-alpine` | **56432** |
| `costume-minio-finish` | `quay.io/minio/minio:RELEASE.2024-10-13T13-34-11Z` | **19100** |

```
postgres healthy after 3s
minio ready after 1s
```

5432, 5433, 55432 and 19000 were left alone. No container this run did not
start was touched or removed.

**Node, pinned before any gate:**

```
node: v22.23.3   (.nvmrc says 22)
pnpm: 9.15.9
```

`nvm use 22` is not sufficient on this machine — Homebrew's `/opt/homebrew/bin`
precedes nvm on `PATH`, so it prints `Now using node v22.23.3` while `node -v`
still answers `v25.6.1`. The version directory is prepended directly instead.

**Migration numbers.** `0074` and `0075` confirmed unclaimed across all twenty
worktrees *and* the primary checkout before either file was written:

```
0073_moodboards.sql      <- highest anywhere
0                        <- files matching 0074/0075, anywhere
```

---

## Phase 0 · Scope, and two decisions

### What is actually still dark

Read from `GROUPS` in `Sidebar.tsx` rather than assumed. Exactly four items
carry no `href`, which is what the disabled treatment keys on:

| key | name | group |
|---|---|---|
| `content-studio` | Content Studio | WORKSPACE |
| `houses` | Production Houses | PRODUCTION |
| `content` | Content Types | PRODUCTION |
| `settings` | Settings | INSPIRATION |

14 of 18 built. Matches the brief.

---

### DECISION A — Production Houses is a route. Content Types is not.

They look like a pair in the sidebar and they are not the same kind of thing.
The deciding evidence is what each field is **used for today**.

**`production_house` is live, and it already leaves the building.** Four
consumers, found by grep rather than assumed:

```
apps/api/src/routes/projects.ts:354   select id, title, production_house, created_at
apps/api/src/routes/projects.ts:170   productionHouse: updated.production_house
apps/web/app/projects/page.tsx:85     {project.productionHouse ?? (
apps/web/lib/production-house.ts:23   export async function productionHouseOf(...)
```

and `productionHouseOf` is called from **two print surfaces** — the costume
sheet and the measurement-specification print page. So the same house typed two
ways is not a cosmetic problem: it is two different names for one organisation
appearing on documents handed to a tailor.

→ **Production Houses gets its own route, a real table in `0074`, and the nav
item enabled in the commit that makes the route real.**

**`format` and `genre` are written by nothing and read by nothing.** This is the
decisive measurement, and it is a zero:

```
=== format / genre usage in apps/api/src/routes/projects.ts and apps/web/app/projects/page.tsx ===
(no output)
```

The only write anywhere is the dev seed, hardcoded:

```
scripts/seed.mts:61   insert into projects (id, org_id, title, production_house, format)
scripts/seed.mts:62   values (..., 'Dev Atelier', 'Feature Film')
```

`genre[]` is written **nowhere at all**.

So a `/content` route would be a page listing five fixed words, with no
production attached to any of them, governing two columns that no endpoint
returns and no screen displays. That is `apps/web/README.md` rule 6 — *do not
build UI for data that does not exist* — and rule 3, a placeholder that looks
like data. It is also the `/budget` mistake: that item was disabled on
2026-09-06 for being a second name for `/costume`, and re-enabled only on
2026-09-30 once migration `0071` gave it invoiced actuals that `/costume`
structurally cannot show. A route earns its nav item by having something only
it can say.

→ **Content Types is built as a vocabulary table plus a section of `/projects`,
and `content` stays dark.** The vocabulary is real; the *route* is not. A
production picking its content type on the Productions page is where the
vocabulary acquires a consumer — and the same commit makes `/projects` display
the value, so nothing is written that nothing reads.

**Why a table rather than a CHECK on `projects.format`.** `0020_element_tags`
argues this explicitly: *"A row is the right unit of change for a list whose
membership is somebody else's decision."* Thirteen element categories shipped
with one enabled for exactly this reason. Content type membership is somebody
else's decision too — a house that distinguishes `ad film` from `music video`
is not wrong — and a CHECK would make the sixth type a migration. The table
also carries the `enabled` flag, which is how this repo already says "visible
and unselectable".

---

### DECISION B — Settings is real, but most of it is not. Build the honest part.

Settings is the only sidebar item with **no design section at all**; the
prototype's link fires `notify('Settings opened')`. So this is a design
decision, not an implementation of a mockup. Every candidate was checked
against the code before any JSX was written.

| candidate | is it real? | verdict |
|---|---|---|
| **rate card** — project-scoped, versioned, `seed` vs user | **REAL.** `spend.ts:426-427` returns `rateCardSource` and `rateCardVersion` on the wire | **read-only fact**, carrying the existing EXAMPLE RATES label when the source is `seed` |
| **org identity** | **REAL.** `/v1/orgs/current` returns `{id, name}` (`measurement-specs.ts:583`) | **read-only fact, plus the page's one working control** — see below |
| **LLM provider in force** | **REAL server-side, exposed nowhere.** `defaultProviderName()` resolves it from `LLM_PROVIDER`, defaulting to `fake` outside production | **needs a new endpoint field.** Built, because the provider is the single most consequential fact about what this product is claiming |
| **dev-login shim** | **REAL and already global.** `DevBanner` announces it on every page | **not duplicated.** Settings states that the banner is the authority and does not re-render the claim |
| **preferred measurement unit** (cm/in) | **NOT GLOBAL.** `preferred_unit` is a column on a character's measurements, and `characters.ts:33` says in terms: *"`preferred_unit` is a DISPLAY preference"* | **REFUSED.** A global cm/in toggle would write nowhere. Settings says where the preference actually lives instead |
| **per-script spend ceiling** | **DOES NOT EXIST.** No ceiling, cap or limit column anywhere in `schema.ts`; the only `ceiling` hit is a comment about parser recall at line 1908 | **REFUSED.** A control for a value with no column is a promise of configurability that does not exist |

**Two of six refused, and that is the outcome, not a shortfall.** A settings
page of switches that do not work is the exact failure `apps/web/README.md`
rule 6 forbids.

**The one working control is renaming the organisation, and it was chosen
because it has a consequence.** `/v1/orgs/current` has a fallback:

```ts
return rows[0] ?? { id: membership.orgId, name: 'Production House' };
```

and the costume sheet renders `projectHouse ?? orgName` into its header. So an
org nobody has named prints the literal words **"Production House"** at the top
of a document a tailor reads. That is a real defect reachable only from a
settings surface, which is what makes the control worth building rather than
decorative.

---

## What was built, phase by phase

| phase | SHA | what it does |
|---|---|---|
| 0 | `4bccf48` | scope, and the two decisions with the evidence for each |
| 1 | `a78ab66` | migration `0074` — `production_houses` entity table, `content_types` vocabulary, both linked from `projects`; 5 CHECKs audited, 22 constraint tests |
| 2 | `918d59c` | `apps/api/src/routes/production-houses.ts` — list, create, rename, retire; suspected duplicates reported and never applied |
| 3a | `5871b05` | `/houses` + the `houses` nav item, enabled in the same commit |
| 3b | `29fb09c` | Content Types as a **section** of `/projects`; `content` stays dark |
| 4 | `08fb8b9` | `/settings` + the `settings` nav item; two candidate controls refused |
| 5 | `8689b19` | migration `0075` — `costumes.scene_key`, the fourth sighting |
| 6a | `e1ae06d` | `no-skips` extended to the Playwright suite |
| 6b | `9ee8f91` | `docker-compose.yml` container names per-checkout |

---

## Phase 7 · Verification

Every line below is the runner's own, from a command run after `9ee8f91`,
against this run's own Postgres (56432) and MinIO (19100), on `node v22.23.3`.

```
node: v22.23.3

typecheck    Tasks:    9 successful, 9 total      Cached: 0 cached, 9 total
build        Tasks:    5 successful, 5 total      Cached: 0 cached, 5 total

@costume/db        Test Files   8 passed (8)      Tests  517 passed (517)
@costume/api       Test Files  49 passed (49)     Tests  808 passed (808)
@costume/parser    Test Files  21 passed (21)     Tests  236 passed (236)
@costume/llm       Test Files   4 passed (4)      Tests  178 passed (178)
```

Playwright, targeted at every spec this branch touched:

```
31 passed (1.0m)
  production-houses.spec.ts  reachability.spec.ts  settings.spec.ts

3 passed (47.1s)
  no-model-claims.spec.ts  no-page-scrolls-sideways.spec.ts
```

The two gates:

```
  packages/screenplay-parser: 21 files, 236 tests, 0 skipped
  packages/llm: 4 files, 178 tests, 0 skipped
  packages/db: 8 files, 517 tests, 0 skipped
  apps/api: 49 files, 808 tests, 0 skipped
  apps/web: 76 spec files, 791 tests collected, 0 skipped

  every test file produced a result, and nothing skipped
```

```
  every one of 5 turbo tasks has an implementer
```

Migrations are idempotent — `applied 76 migration(s)` then `applied 0
migration(s)` — and 0074/0075 were verified against `information_schema` and
`pg_constraint` rather than read off the migration files.

**`build` matters more than its one line suggests.** `globals.css` is not
typechecked and nothing compiles it until a build; this branch appended three
blocks to it. A splice error once rode through nine green typecheck runs on this
tree, so the forced build is the only evidence those blocks are valid.

---

## Did the phase-0 decisions survive?

**Decision A survived unchanged, and the evidence got stronger.** Nothing
during implementation argued for a `/content` route. The opposite: building the
section made the point sharper, because the only honest consumer of the
vocabulary turned out to be a picker on the page where a production is already
edited. There is a test asserting `/content` returns 404.

**Decision B survived, and one refusal nearly slipped.** The temptation while
writing the page was to render the measurement unit as a `<select>` showing
`cm` with nothing wired to it — it would have looked complete and recorded
nothing. The test `nothing on the page is a disabled control` exists because of
that temptation, and it is the general form of both refusals.

---

## Nav state after this branch

| item | before | after |
|---|---|---|
| `houses` | dark | **built** — `/houses` |
| `settings` | dark | **built** — `/settings` |
| `content` | dark | **dark, by decision** — a vocabulary, built as a section of `/projects` |
| `content-studio` | dark | **dark, permanently** |

**Content Studio was left dark deliberately and no code for it was written.**
The prototype's ✨ Content Studio generates marketing copy with a model, which
is the single claim this product exists to refuse — *the parser is the product,
the LLM is a garnish*. It is also now the anchor for
`reachability.spec.ts`'s dark-item assertion, which used to point at
`nav-settings`: because nothing will ever enable Content Studio, that assertion
will never need repointing again.

16 of 18 nav items are built.

---

## Defects noticed and NOT fixed

1. **`apps/web/tests/fixtures.ts:244` seeds `fingerprint = 'wfp-${i}'`** — a
   value no parse can produce, the same shape `0075` caught in
   `characters.test.ts`. **Latent**: it writes `scenes.fingerprint`, which has
   no CHECK, and `seedWarnedScript` is called only from `scene-studio.spec.ts`,
   whose scenes are never linked to a costume or a specification. It becomes a
   `23514` the moment anything links them. Scene Studio is Ritik's.

2. **`characters.test.ts` still seeds `slug_fingerprint = 'sfp-<orgId>'`.**
   Only `fingerprint` was corrected, because only that one is read into a
   derived key. The slug fingerprint is equally unrealistic and equally
   unconstrained; left alone rather than widening a change in a test file that
   is not mine.

3. **`suspectedAliases` cannot see an abbreviation.** It matches on a proper
   token subset, so `Dharma` / `Dharma Productions` is suspected and
   `Dharma Prod` / `Dharma Productions` is not. Asserted in
   `production-houses.test.ts` so the gap is recorded rather than assumed
   covered. Not widened: that function also feeds `/summary` and `/budget`, so
   changing it changes what those surfaces suspect about locations.

4. **`projects.format` and `projects.genre` are now superseded but not
   dropped.** `format` is documented as unread; `genre[]` has no replacement
   because nothing in this product asks the question yet. Dropping a column is
   Ritik's call.

5. **`costumes.scene_id` is kept and unread**, matching 0070's decision on the
   same question. Whether to drop it once nothing depends on it is his call.

6. **Two checkouts that both want port 5432 still collide.** `9ee8f91` fixed
   the NAME collision only; the port is a separate problem whose answer is to
   set `POSTGRES_PORT`, and changing a default would have moved Ritik's
   `POSTGRES_PORT=5433` out from under him.

---

## What needs Ritik's review

**14 files under `packages/**` or `apps/api/**`**, from
`git diff --name-only 4cb5433..HEAD`:

```
packages/db/migrations/0074_production_houses_and_content_types.sql
packages/db/migrations/0075_costume_scene_key.sql
packages/db/src/schema.ts
packages/db/test/constraints.test.ts
packages/db/test/rls.test.ts
apps/api/src/app.ts
apps/api/src/routes/characters.ts
apps/api/src/routes/costumes.ts
apps/api/src/routes/production-houses.ts
apps/api/src/routes/projects.ts
apps/api/src/routes/settings.ts
apps/api/test/characters.test.ts
apps/api/test/costume-scene-survives-reparse.test.ts
apps/api/test/production-houses.test.ts
```

Ranked by how much of it is a decision rather than a mechanism:

1. **`0075` and the `costumes.ts` rewrite.** The highest-value item here and
   the one closest to a real data-loss bug. It follows `0070` exactly; what
   needs his eye is whether `scene_id` should now be dropped on both tables.
2. **`0074`'s backfill.** It merges case and whitespace and refuses to merge
   anything else. The rule for which spelling survives a case fold — the
   earliest-created project's, by `(created_at, id)` — is a judgement, stated
   in the migration header.
3. **`projects.ts` PATCH became a partial update.** `title` alone behaves
   exactly as before; the endpoint now also takes `contentType` and
   `productionHouseId`. No test pinned the old "title required" contract, which
   is itself worth knowing.
4. **`rls.test.ts` gained a third read-only exemption.** `content_types`, in
   the shape that file demands — asserted to be SELECT-only rather than
   allow-listed, so adding a write policy to it fails there.
5. **`settings.ts` exposes the LLM provider on the wire** for the first time.
   It resolves through `defaultProviderName()`, the same function the analyse
   path calls.
6. **`characters.test.ts`'s fixture fingerprint** — a one-line fix in his test
   file, made because `0075`'s CHECK turned it from invisible to a 500.

**Shared web surfaces** (`apps/web/components/`), for information rather than
approval, since they are additive: `ProductionHouses.tsx`,
`ProductionIdentity.tsx` and `SettingsPanel.tsx` are new; `Sidebar.tsx` had two
items enabled and one annotated. `globals.css` gained three appended blocks and
no existing rule was edited.

Nothing is pushed.
