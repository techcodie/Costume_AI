# Integration, 2026-09-30

Ten-plus local branches, none pushed, none ever tested alongside another. This
is the inventory taken before any merge, and the record of what the merge did.

Base: `origin/main` at `0a42692`. Branch: `integration/all`.
Every figure here came from a command run on the date in its section heading.

Written in two passes. §1–§4 and §8 are the merge itself. §5 was rewritten after
the 31 red Playwright tests were triaged one at a time — §5.3 is that record,
and it is where the two features this merge silently deleted are written down.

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

Two runs, and the difference between them is the whole of §5.1 and §5.3. The
first is the merged tree as the merges left it; the second is after the triage.

**Run 1 — before triage. Carried forward from the first pass of this document.**

```
@costume/db    Test Files  8 passed (8)        Tests  488 passed (488)
@costume/api   Test Files 47 passed (47)       Tests  788 passed (788)
@costume/web   31 failed, 738 passed (37.6m)   [full Playwright, one run]
typecheck      Tasks: 9 successful, 9 total    Cached: 0 cached, 9 total
```

**Run 2 — after triage. Every line below was pasted from a runner in the
session that wrote this section.**

```
@costume/db       Test Files  8 passed (8)        Tests  488 passed (488)
@costume/api      Test Files 47 passed (47)       Tests  788 passed (788)
@costume/parser   Test Files 21 passed (21)       Tests  236 passed (236)
@costume/web      769 passed (21.5m)              [full Playwright, one run]
typecheck         Tasks: 9 successful, 9 total    Cached: 5 cached, 9 total
```

**769 is the same 769**: 31 failed + 738 passed. Nothing was deleted, skipped or
marked flaky to get there, and that is asserted rather than assumed — over the
runner log, `grep -cE "✘|✕|×"` is **0**, `grep -c "✓"` is **769**, and a grep
for `skipped|flaky|did not run|interrupted` returns nothing.

### 5.1 · The 31 Playwright failures, attributed and resolved

| n | spec | what was actually wrong | category | fixed in |
|---|---|---|---|---|
| 14 | `costume-sheet-composition`, `costume-sheet-hub`, `costume-sheet-shows-the-stitching`, `responsive-surfaces` | two branches' `CostumeDesignPreview`, and **two features the merge deleted** | design bridge + feature | `a6e2327` |
| 8 | `wardrobe-spend` | `openACostume` waits for `budget-table`, which renders only once the budget resolves `ok` — 5 tests had no rate card, 3 cascaded off them | precondition missing | `7f085ff` |
| 5 | `moodboards` | a board's name lives in an uncontrolled `<input>` — 4 filtered on it as text; 1 clicked a remove button that had no test hook | spec wrong (4), missing hook (1) | `dc8caff` |
| 3 | `measurement-specs`, `production-sheet` | the fixture seeded `fingerprint = 'fp-<orgId>'`, which no parser can emit | spec wrong (fixture) | `59e765e` |
| 1 | `scene-studio` | a nav assertion claimed a built page was unbuilt | spec wrong | `ba6d36c` |

**Not one was fixed by weakening an assertion.** Where a test asserted a shape
the surviving code no longer has, the test was re-aimed at the surviving shape
and kept asserting the same thing. Where it asserted behaviour that was
genuinely gone, the behaviour came back. §5.3 says which is which, per failure.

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

### 5.3 · The triage, failure by failure

The question asked of each was the same one: **is the SPEC wrong, or is the
FEATURE wrong?** Answering it before touching either is the only reason the two
lost features below were found at all — the cheap fix for every one of the 14
was to soften an assertion, and softening them would have shipped the loss.

**Three bugs, and a lost feature, found because a test was believed**

**(a) `moodboards` — a name in an input is not text.** `dc8caff`. Five tests
found zero boards. The captured `error-context.md` was opened before any theory
was formed, and the page snapshot showed the board present, correctly named,
inside a `textbox` — so creation worked and the *locator* was wrong.
`filter({ hasText })` reads text content, and a value typed into an uncontrolled
`<input>` is not text content; the assertion could never have matched, on any
data. **The article had no machine-readable name at all**, which is the real
defect: a surface that makes identity-matching impossible is the bug, not the
test that wanted it. `data-board-name={board.name}` was added to the `<article>`
and the six filters became a `boardNamed()` locator.

The sixth was the image-removal test. The remove button existed, carried an
`aria-label`, and its click already fired
`DELETE /api/moodboards/:id/images/:imageId`. It had no `data-testid`. The
behaviour was present; only the hook was missing.

**(b) `wardrobe-spend` — a helper that assumed a precondition it never made.**
`7f085ff`. `openACostume` waits for `budget-table`, which `BudgetPanel` renders
only when the budget resolves `ok`, which needs a rate card. Four costume tests
had none. `uploadAndOpenCostume` also opened a costume record with no looks
seeded, so three more failed downstream as "target page closed" / `ERR_ABORTED`
— cascades, not distinct defects. The helper was split into `uploadScript` and
`uploadAndOpenCostume(page, orgId)`, and the seeding it needs was made an
assertion rather than a hope:

```ts
expect(seeded.count, 'no looks were seeded — nothing after this is a test')
  .toBeGreaterThan(0);
```

That line is the point of the fix. A helper that silently seeds nothing produces
a test that asserts over an empty collection, which this repo has already been
bitten by twice (`[].every()`, count-before-collection). **One test was
deliberately NOT given a rate card** — "an example rate card is labelled as one"
must run without one, or it verifies nothing — so it was repointed at
`uploadScript`.

**(c) `measurement-specs` / `production-sheet` — an impossible fingerprint.**
`59e765e`. Both fixtures seeded `fingerprint = 'fp-${org.orgId}'` and the
`scene-current` cell rendered `×`. A fingerprint is `sha256(...).slice(0, 32)`;
`fp-<uuid>` is not one, so the join could never resolve. Fixed by making the
fixture produce what a parser produces, **not** by loosening the join or the
CHECK:

```ts
function sceneFingerprint(seed: string): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, 32);
}
```

**A third of the same shape remains and is NOT a live defect.**
`apps/web/tests/fixtures.ts:244` seeds `fingerprint = 'wfp-${i}'`. It writes to
`scenes.fingerprint`, which has no CHECK; `0070`'s key-vocabulary constraint is
on `measurement_specifications.scene_key`. `seedWarnedScript` is called only
from `scene-studio.spec.ts`, whose scenes are never linked to a specification,
so nothing refuses it today. It becomes the same `23514` the moment anything
does. It is also on Ritik's surface — **reported, not changed**.

**(d) The 14 sheet failures: a bridge, and two features the merge deleted.**
`a6e2327`. §3.1 took `audit/product-audit`'s `CostumeDesignPreview` because
`CostumeEditor` is a second consumer that teacher-demo's signature cannot serve.
That decision stands and is still right. What it cost had not been measured.

*Adapted, because the test asserted a shape rather than a behaviour:*

| the assertion | why it was shape, not behaviour |
|---|---|
| `sheet-design-preview` → `sheet-composition` | a test id, not a claim |
| `getAttribute('src')` → `evaluate(el => el.toDataURL())` | the surviving frame draws into a `<canvas>` where the other used an `<img>`. The claim — *these pixels are this colour in this box* — is unchanged |
| `data-status` `'ready'` → `'drawn'` | two state machines, one vocabulary each |
| poll `canvas.width > 0` before reading pixels | a canvas is async-rendered content, and a one-shot read of it is the defect this repo has a standing rule about |

*Restored, because the behaviour was genuinely gone:*

1. **`data-placement`, `data-rotation`, `data-garment-known`.** The surviving
   canvas computed all three and published none. Four assertions read `""`. An
   attribute the component already knows and does not expose is an
   observability gap, and adding it is smaller than deleting four assertions.

2. **The sheet's "Production status" block — `sheet-workflow` and its six
   `sheet-step-*` rows — was deleted by the merge.** The resolution took
   `audit`'s sheet page wholesale; teacher-demo's was 581 lines, audit's 471,
   and the difference included a whole section. The tell that settles it is in
   the stylesheet: `print-sheet__workflow` appears in **5 rules in the merged
   `globals.css` and 5 in teacher-demo's** — surviving CSS for a section
   nothing renders. Restored with the plumbing it needs (the `SpecFacts` shape,
   the per-specification detail read that carries the reference picture, the
   `steps` computation and the table).

3. **The honest wording for a garment that is not in the library.** The frame
   falls back to the T-shirt both for a design with no garment saved and for one
   naming a garment the library has not got. The surviving caption read
   *"the T-shirt it was composed against"* in both cases — **a provenance claim
   that is false in both**, and exactly the failure mode this repo's rules about
   labels are written against. `garmentLabel` had the same shape: `?? key`
   printed an unknown garment as though it were a garment name, and its `string`
   signature could not be given the `null` a pre-library design has.

   One assertion here was *also* pointed at the wrong element — it asked a
   `<canvas>` to contain text. A canvas has no text; the sentence lives in the
   sibling `<figcaption>`. That half is shape. The sentence itself was gone, and
   that half is feature.

```
tests/costume-sheet-composition.spec.ts tests/costume-sheet-hub.spec.ts
tests/costume-sheet-shows-the-stitching.spec.ts: 21 passed (58.3s)
```

**What this says about the merge, and it is the finding worth carrying.** Both
lost features compiled. Both left their CSS behind. Neither showed up in any
diff anybody would read, because the resolution was "take one side of a file"
and the loss is a *subtraction inside a file that was taken whole*. The only
thing that found them was a test that had been written against the deleted
behaviour and was believed when it went red. Had the 14 been resolved the cheap
way — re-aim the ids, soften the four attribute assertions, delete the five
workflow ones as "asserting a shape that no longer exists" — the suite would be
green, the document would say so, and a production-status hub and an honesty
disclaimer would be gone from the product with nothing anywhere recording it.

---

## 6 · Defects found

| # | what | where | status |
|---|---|---|---|
| 1 | test fixture seeds a fingerprint no parser can emit; 500 on spec create | `apps/api/test/measurement-specs.test.ts` | **fixed** `dc40db3` |
| 2 | `globals.css` corrupted by my own merge splice; Next build failed | `apps/web/app/globals.css` | **fixed** `8bb8073` |
| 3 | nav assertion claimed a built page was unbuilt | `apps/web/tests/scene-studio.spec.ts` | **fixed** `ba6d36c` |
| 4 | duplicate `sideForPlacement` + import from a clean auto-merge | `apps/web/lib/garment-assets.ts` | **fixed** in `069b34d` |
| 5 | `CostumeDesignPreview` test surfaces incompatible between two branches | `apps/web` | **fixed** `a6e2327`, §5.3(d) |
| 6 | `sceneId` on the wire now carries a key, not an id | `apps/api` | **open — contract question**, §7 |
| 7 | `wardrobe-spend` and `moodboards` e2e specs had never passed anywhere | `apps/web/tests` | **fixed** `7f085ff`, `dc8caff` |
| 8 | `what-is-built.md` §1 said "Seven" above a list of eight | `docs` | **fixed** `cae7f70` |
| 9 | **the merge deleted the sheet's production-status hub** — `sheet-workflow` and its six steps — leaving five CSS rules for a section nothing rendered | `apps/web/app/characters/[id]/costumes/[costumeId]/sheet/page.tsx` | **fixed** `a6e2327`, §5.3(d) |
| 10 | **a caption said a design was "composed against" a garment it was not**, for every design with no garment saved and every one naming a garment the library has not got; `garmentLabel`'s `?? key` printed an unknown garment as though it were a garment name | `apps/web/components/CostumeDesignPreview.tsx` and the sheet page | **fixed** `a6e2327`, §5.3(d) |
| 11 | a moodboard `<article>` carried no machine-readable name — the name is an `<input>` value, which no text matcher can reach | `apps/web/components/MoodboardsWorkspace.tsx` | **fixed** `dc8caff` |
| 12 | `uploadAndOpenCostume` opened a costume record with nothing seeded, so every assertion after it ran over an empty collection | `apps/web/tests/wardrobe-spend.spec.ts` | **fixed** `7f085ff` |
| 13 | a third fixture seeds an impossible fingerprint. **Latent**: it writes `scenes.fingerprint`, which has no CHECK, and its scenes are never linked to a specification | `apps/web/tests/fixtures.ts:244` | **open — reported**, §5.3(c). Ritik's surface |

---

## 7 · What needs Ritik's review before any of this reaches `main`

His last commit on `main` is 2026-09-16. **24 files under `packages/**` or
`apps/api/**` changed**, across five branches, none of them reviewed by him.
The triage in §5.3 did not add to that count: `git diff --name-only
a725360..HEAD | grep -c "^packages/\|^apps/api/"` is **0**.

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

**A shared surface changed, and this file says that gets said out loud rather
than noted after the fact.** `apps/web/components/CostumeDesignPreview.tsx` is
rendered by two consumers — the costume sheet and `CostumeEditor` — and
`a6e2327` changed both what it publishes and what it says:

- *additive*: `data-status`, `data-placement`, `data-rotation`,
  `data-garment-known` on the canvas, and `${testId}-note` on the unavailable
  note. Nothing that existed was renamed away from a consumer.
- *behavioural, and visible in `CostumeEditor` too*: the caption now states
  when no garment was saved, or when the stored garment is not in the library,
  instead of claiming the T-shirt is what the design was composed against. That
  is a wording change on somebody else's screen as well as mine. It is
  **correcting a false claim**, so it is not a change I would hold for
  agreement — but it is one he should see, and reverting it is one commit.

**The question that remains for him:**

1. **`sceneId` on the wire now carries a `p:` key** (§5.2). The field is named
   for a row id and returns a derived key; a client reading it as a uuid gets a
   `p:`-prefixed string. Rename it, or document it? Renaming a response field is
   a contract change and is his call, not mine.

**A question that was here and has been withdrawn, with the reasoning, so it is
not raised again.** The first pass of this document asked why `0070`'s CHECK
pins `p:` to exactly 32 hex where `0064`'s equivalent is width-agnostic
(`[0-9a-z]+`), and called them inconsistent. **They are not.** The two constrain
different things: `0064` constrains a `change_key`, which embeds a key of
varying width *inside a larger string*, so a width-agnostic class is the only
one that can match; `0070` constrains a `scene_key`, which stores exactly one
key whose three forms have known widths, so pinning them is the stricter and
more correct reading of the same vocabulary. Each is right for its own column.
No change is wanted and there is nothing to ask.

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

**The triage commits on `integration/all`,** newest first — each is one spec
family, and `a6e2327` is the one that carries restored behaviour rather than
only test changes:

```
a6e2327  fix(web): restore the sheet's workflow hub and the garment-fallback wording the merge dropped
59e765e  fix(web): the scene-link fixtures seeded a fingerprint no parser can emit
7f085ff  fix(web): wardrobe-spend — two preconditions the spec never had
dc8caff  fix(web): moodboards — a name in an input is not text, and a button with no hook
```

Nothing is pushed, so **CI has not run on any of it** and the bar in
`CLAUDE.md` — a task is not complete until CI is green on the pushed commit —
is not met and cannot be met from here. Everything above is local green.
