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

*(§1–§10 appended as each phase lands.)*
