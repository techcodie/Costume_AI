# Integration, 2026-09-30

Ten-plus local branches, none pushed, none ever tested alongside another. This
is the inventory taken before any merge, and the record of what the merge did.

Base: `origin/main` at `0a42692`. Branch: `integration/all`.
Every figure here came from a command run on the date in its section heading.

---

## 1 · Inventory (taken before any merge)

`git rev-list --count origin/main..<branch>` and
`git ls-tree --name-only <branch> packages/db/migrations/`:

| branch | commits | top migration | plan |
|---|---|---|---|
| `integration/teacher-demo` | 39 | 0069 | **merge 1st** — owns 0065–0069 |
| `audit/product-audit` | 47 | 0069 | **merge 2nd** — see §1.2 |
| `fix/spec-scene-identity` | 1 | 0070 | merge 3rd |
| `feat/wardrobe-spend` | 8 | 0071 | merge 4th |
| `web/tailor-network` | 6 | 0072 | merge 5th |
| `web/moodboards` | 5 | 0073 | merge 6th |
| `web/dashboard` | 3 | none | merge 7th |
| `chore/repo-truth` | 3 | none | merge 8th |
| `docs/body-simulation` | 1 | none | merge 9th |

### 1.1 · Skipped, and why

| branch | commits ahead | reason |
|---|---|---|
| `web/budgeting` | 0 | correctly abandoned — the analysis on it concluded `/budget` would duplicate `/costume` and refused to build it |
| `backup/pre-trailer-strip` | 0 | nothing to merge |
| `integration/measurement-and-main` | 0 | nothing to merge |
| `main` | 0 | is `origin/main` |
| `web/body-back-photo`, `web/body-front-back`, `web/body-production` | 0 | nothing to merge |
| `chore/nav-count-is-asserted` | 0 | **and already contained in `integration/teacher-demo`** |
| `chore/remove-demo-videos` | 0 | **already contained in `integration/teacher-demo`** |
| `web/measurement-workflow-polish` | 1 | **already contained in `integration/teacher-demo`** (merge #34) |
| `web/photo-follows-measurements` | 1 | **already contained in `integration/teacher-demo`** (merge #35) |
| `docs/wardrobe-spend` | 1 | **ancestor of `feat/wardrobe-spend`** — merging that one brings it |

Containment verified with `git merge-base --is-ancestor`, not assumed from names.

`web/houses-and-types` — named in the brief as possibly appearing — **does not
exist**. `chore/nav-count-is-asserted` does exist but is already contained.

### 1.2 · `audit/product-audit` — not in the brief, and it must not be dropped

47 commits, migrations only through 0069, **diverged** from
`integration/teacher-demo` rather than contained in it:

```
git merge-base --is-ancestor integration/teacher-demo audit/product-audit  ->  NO
git log --oneline integration/teacher-demo..audit/product-audit | wc -l    ->  10
```

Ten commits exist only there — the costume file's design frame, an embroidery
save refusal, a garment-catalogue test holding the API to all three CHECKs.
It merged `integration/teacher-demo` three times and then teacher-demo moved on
(last commits 2026-09-27 23:36 against 2026-09-28 02:55).

**Decision: merge it.** A branch omitted from a merge is invisible afterwards;
a duplicated one is obvious. It ships no migration above 0069, so it introduces
no ordering question.

---

## 2 · Predicted conflict map

`git diff --name-only origin/main...<branch>` across the nine, counted:

| file | branches | why they collide |
|---|---|---|
| `packages/db/test/constraints.test.ts` | 6 | four add CHECKs and AUDITED entries |
| `packages/db/src/schema.ts` | 6 | five add tables |
| `apps/web/tests/reachability.spec.ts` | 6 | several add routes; moodboards also changes which nav key it asserts is dark |
| `apps/web/components/Sidebar.tsx` | 6 | dashboard, tailors, moodboards each enable one item |
| `apps/web/app/globals.css` | 6 | four append a block at the end |
| `apps/api/src/app.ts` | 5 | three register a new route module |
| `apps/web/tests/no-page-scrolls-sideways.spec.ts` | 4 | literal route list |
| `apps/web/tests/no-model-claims.spec.ts` | 4 | literal route list |
| `apps/web/lib/api.ts` | 3 | added DTO types |
| `apps/api/src/routes/measurement-specs.ts` | 3 | body-simulation work |
| `apps/web/components/CostumeDetail.tsx` | 2 | tailors mounts `VendorAssignment`, wardrobe-spend mounts `SpendLedger` — **both, they are different features** |
| `docs/what-is-built.md` | 1 | `chore/repo-truth` only |

Migrations 0065–0069 appear on two branches (teacher-demo and audit) because
audit merged teacher-demo; identical content, so no conflict expected.

### 2.1 · Resolution rules applied

- **Sidebar.tsx** — every `href` from every branch. Its prose count
  (`"Sixteen items visible, nine of them real"`) has its NUMBERS DELETED rather
  than recomputed: it was already wrong on `origin/main` (18 and 10) and three
  branches each corrected it to a figure true only for themselves. The file
  already exports `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS`, which is the fact
  asserted directly. Every other sentence of that comment is kept.
- **globals.css** — all appended blocks, all branches, none dropped.
- **The three route-scanning specs** — the union of every route.
- **reachability's "still disabled" assertion** — repointed at a key that is
  still genuinely dark, read from `GROUPS` rather than assumed.
- **schema.ts / constraints.test.ts** — the union of every table, every CHECK,
  every AUDITED entry.
- **CostumeDetail.tsx** — both mounts.
- **Anything else** — both sides, flagged.

---

## 3 · What merged, and how each conflict was resolved

Nine branches, one merge commit each, in migration order. Every merge was
followed by a forced typecheck before the next.

| # | SHA | branch | conflicts |
|---|---|---|---|
| 1 | `662a079` | `integration/teacher-demo` (0065–0069) | none |
| 2 | `069b34d` | `audit/product-audit` | 3 |
| 3 | `9c2e4d6` | `fix/spec-scene-identity` (0070) | none |
| 4 | `a15eb30` | `feat/wardrobe-spend` (0071) | 2 |
| 5 | `126bad4` | `web/tailor-network` (0072) | 8 |
| 6 | `c83b3e2` | `web/moodboards` (0073) | 5 |
| 7 | `a54c51c` | `web/dashboard` | 5 |
| 8 | `6b91655` | `chore/repo-truth` | none |
| 9 | `c0b0d8c` | `docs/body-simulation` | none |

90 commits ahead of `origin/main`.

### 3.1 · The resolutions that were not mechanical

**`CostumeDesignPreview.tsx` (add/add, merge 2).** Both branches add a
component of that name. Took `audit`'s: it is a strict superset (251 lines
against 166) and accepts the artwork URL when a caller has one while fetching
the costume itself when none is supplied. That second path exists because
`audit` adds a SECOND CONSUMER, `CostumeEditor`, which teacher-demo's signature
cannot serve and which auto-merged carrying that usage. **This resolution has a
consequence — see §5.1.**

**`Sidebar.tsx` prose count (merge 7).** Deleted rather than recomputed. It
read "sixteen items visible, nine of them real"; the truth on `origin/main` was
eighteen and ten, and three branches each corrected it to a figure true only
for themselves. The file exports `NAV_ITEM_COUNT` and `BUILT_ITEM_KEYS`; the
comment now points at those. Every other sentence kept.

**`app.ts` (merges 4, 5).** Three branches register a route module and one had
changed `registerCostumes` to take `storage`. Kept all three registrations and
the newer signature — either side alone left a feature unregistered and
unreachable with nothing failing.

**Every `href`, every appended CSS block, every route-list entry: union.** All
fourteen nav hrefs survive.

### 3.2 · Two resolutions that were wrong and had to be redone

Both were "take both sides of the conflict in sequence", which is correct where
the sides are whole additions and wrong where git aligns the boundary
mid-construct.

- **`schema.ts` and `constraints.test.ts` (merge 5)** — produced a table whose
  body ended mid-object followed by another table's doc comment. The typecheck
  caught the first; reading the file caught a `describe` block cut off at
  `note: null,`. Both rebuilt from HEAD plus the other branch's additions placed
  at declaration boundaries.
- **`globals.css` (merges 5, 6, 7)** — the same cut, inside a rule. **Nothing
  caught it for three merges**: CSS is not typechecked, the db and api suites
  never touch it, and the only thing that compiles it is the Next build, which
  does not run until the Playwright webServer starts. Rebuilt in `8bb8073` from
  the last version whose comment delimiters balanced, re-appending each block
  whole.

---

## 4 · The migration sequence, proved on a fresh database

74 files, `0000_initial.sql` … `0073_moodboards.sql`.

```
CONTIGUOUS 0000..0073, no gaps, no duplicates
first run:  74 applied, last 0073_moodboards.sql
second run: 0 applied  -> IDEMPOTENT
ledger rows: 74, matches filenames in order: true
public tables: 46
  wardrobe_spend: exists=true rlsPolicies=1
  vendors: exists=true rlsPolicies=1
  costume_vendor_assignments: exists=true rlsPolicies=1
  moodboards: exists=true rlsPolicies=1
  moodboard_images: exists=true rlsPolicies=1
```

No two branches minted the same number — the assignments held. Nothing to
renumber.

---

## 5 · Suite results on the merged tree

```
@costume/db    Test Files  8 passed (8)        Tests  488 passed (488)
@costume/api   Test Files 47 passed (47)       Tests  788 passed (788)
@costume/web   31 failed, 738 passed (37.6m)   [full Playwright, one run]
typecheck      Tasks: 9 successful, 9 total    Cached: 0 cached, 9 total
```

`@costume/api` was **red on the first run** — 1 of 788 — and is green after the
fix in §5.2. The Playwright figure is from the run before the two fixes that
followed it; see §5.1 for what remains.

### 5.1 · The 31 Playwright failures, attributed

| n | spec | cause | attribution |
|---|---|---|---|
| 14 | `costume-sheet-composition`, `costume-sheet-hub`, `responsive-surfaces` | `getByTestId('sheet-composition')` not found | **INTEGRATION.** §3.1's resolution. See below — **needs a decision** |
| 8 | `wardrobe-spend` | `budget-table` not found | **NOT integration.** First-ever execution of that spec |
| 5 | `moodboards` | a board filtered by name finds 0 | **NOT integration.** First-ever execution |
| 3 | `measurement-specs`, `production-sheet` | `scene-current` reads `×` | **INTEGRATION**, 0070's contract change. Not fixed |
| 1 | `scene-studio` | `nav-moodboard` asserted unbuilt | **INTEGRATION.** Fixed in `ba6d36c` |

**The 14, and why they are not mine to settle.** `integration/teacher-demo` and
`audit/product-audit` both reshaped `CostumeDesignPreview`, incompatibly.
teacher-demo's hardcodes `data-testid="sheet-composition"` (plus `-image`,
`-note`); audit's takes a `testId` prop defaulting to
`costume-design-preview`, emits `costume-design-caption` and
`costume-design-unavailable`, and the sheet page passes `sheet-design-preview`.
The merged tree has audit's, so `sheet-composition` exists nowhere and
teacher-demo's 14 assertions find nothing.

Taking audit's component was forced: `CostumeEditor` is a second consumer that
teacher-demo's signature cannot serve. Making it emit teacher-demo's test
surface as well is not a merge resolution — it is choosing which of two
contributors' designs is canonical, and both are techcodie's. **Recorded, not
fixed.** The smallest bridge, if wanted, is for the sheet page to pass
`testId="sheet-composition"` and for the component to derive `${testId}-image`
on its `<img>`; that satisfies 23 of the 24 uses.

**The 8 and the 5 are not regressions.** `feat/wardrobe-spend`'s e2e was blocked
at boot by the drift guard and `web/moodboards`' was never run, so this
integration run is the first time either spec has executed anywhere. They are
unverified specs meeting reality, not work this merge broke. `wardrobe-spend`'s
failure is the missing-rate-card precondition — `openACostume` waits for
`budget-table`, which `BudgetPanel` renders only when the budget resolves `ok`
— which `web/tailor-network` hit and fixed on its own branch; that fix was
never carried across.

### 5.2 · The API defect, fixed — `dc40db3`

Posting a measurement specification with a `sceneId` returned 500. `0070` moved
the column onto the derived `p:<fingerprint>` key with a CHECK pinning `p:` plus
exactly 32 hex; `integration/teacher-demo`'s fixture seeds
`fingerprint = 'fp-<orgId>'`, which no parser could emit. The insert failed with
`23514`.

Neither branch could have seen it: `0070` never ran the API suite, and the
fixture predates the CHECK. **Fixed by making the fixture realistic, not by
loosening the constraint** — the column is right. The assertion was re-pinned to
the exact new value rather than relaxed.

**A separate concern, recorded and not fixed:** the wire field is still named
`sceneId` and now carries a scene KEY. A client reading it as a uuid gets a
`p:`-prefixed string. Renaming a response field is a contract change.

---

## 6 · Defects found

| # | what | where | status |
|---|---|---|---|
| 1 | test fixture seeds a fingerprint no parser can emit; 500 on spec create | `apps/api/test/measurement-specs.test.ts` | **fixed** `dc40db3` |
| 2 | `globals.css` corrupted by my own merge splice; Next build failed | `apps/web/app/globals.css` | **fixed** `8bb8073` |
| 3 | nav assertion claimed a built page was unbuilt | `apps/web/tests/scene-studio.spec.ts` | **fixed** `ba6d36c` |
| 4 | duplicate `sideForPlacement` + import from a clean auto-merge | `apps/web/lib/garment-assets.ts` | **fixed** in `069b34d` |
| 5 | `CostumeDesignPreview` test surfaces incompatible between two branches | `apps/web` | **open — needs a decision**, §5.1 |
| 6 | `sceneId` on the wire now carries a key, not an id | `apps/api` | **open — contract question** |
| 7 | `wardrobe-spend` and `moodboards` e2e specs have never passed anywhere | `apps/web/tests` | **open**, §5.1 |
| 8 | `what-is-built.md` §1 said "Seven" above a list of eight | `docs` | **fixed** `cae7f70` |

---

## 7 · What needs Ritik's review before any of this reaches `main`

His last commit on `main` is 2026-09-16. **24 files under `packages/**` or
`apps/api/**` changed**, across five branches, none of them reviewed by him:

**`packages/db` — nine migrations and the schema**
`0065`–`0069` (teacher-demo, body simulation), `0070` (the derived scene key),
`0071` (wardrobe spend), `0072` (vendors), `0073` (moodboards), plus
`packages/db/src/schema.ts` and `packages/db/test/constraints.test.ts` — both of
which I **rebuilt by hand** during merges 5 and 6 and which therefore deserve a
read, not just a review.

**`apps/api` — four new route modules**
`routes/moodboards.ts`, `routes/spend.ts`, `routes/vendors.ts`, plus changes to
`routes/costumes.ts`, `routes/measurement-specs.ts`, `src/storage.ts` and
`src/app.ts`, and five test files.

Two questions for him specifically:

1. **`sceneId` on the wire now carries a `p:` key** (§5.2). Rename, or document?
2. **`0070`'s CHECK pins `p:` to exactly 32 hex**, where `0064`'s equivalent is
   width-agnostic. Both are defensible; they are now inconsistent with each
   other in the same schema, and the strict one is what refused a test fixture.

---

## 8 · Branch status

**Merged (9):** `integration/teacher-demo`, `audit/product-audit`,
`fix/spec-scene-identity`, `feat/wardrobe-spend`, `web/tailor-network`,
`web/moodboards`, `web/dashboard`, `chore/repo-truth`, `docs/body-simulation`.

**Already contained in a merged branch (5), no action:**
`chore/nav-count-is-asserted`, `chore/remove-demo-videos`,
`web/measurement-workflow-polish`, `web/photo-follows-measurements`,
`docs/wardrobe-spend`.

**Skipped, zero commits ahead (7):** `web/budgeting` (correctly abandoned),
`backup/pre-trailer-strip`, `integration/measurement-and-main`, `main`,
`web/body-back-photo`, `web/body-front-back`, `web/body-production`.

**Does not exist:** `web/houses-and-types`.

Nothing is pushed.
