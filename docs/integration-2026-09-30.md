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
