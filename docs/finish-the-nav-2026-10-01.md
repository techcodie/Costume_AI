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
