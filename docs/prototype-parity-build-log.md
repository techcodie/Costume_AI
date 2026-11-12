# Prototype parity — build log

The build plan is `Complete-the-App-Build-Prompts.md` (14 prompts), kept as `.parity-plan.txt`
in the worktree root and excluded from git. This log is the record of what each prompt did.
If a session restarts, read this first and continue from the first prompt not marked **done**.

Branch `web/prototype-parity`, cut from `origin/main` at `b2730ea`.

## Decisions (asked first, answered by Ritik on 2026-11-12)

| | Decision | Answer |
|---|---|---|
| D1 | Content Studio | Default: a script library and reader. No AI script writing |
| D2 | AI panels in the design | Default: the non-AI part works, plus a disabled "AI — not connected yet" control |
| D3 | Look | Default: the "Prototype" theme becomes the default; today's look stays in Settings |
| D4 | People fields | Default: optional character fields and actor contact fields, inside the org only, never printed |
| D5 | Tailor logins | Default: none |
| D6 | Scene Studio extras (Prompt 12) | Default: **skipped** |

### Two further answers that change the process

- **CI is waived for this branch.** GitHub Actions is disabled on the repository, and Ritik
  chose to merge without it. CLAUDE.md's rule is that a PR merges on green CI; that rule is
  knowingly set aside here by its owner. The substitute is Prompt 14's full local gate, run
  in CI's own order, with every runner line pasted below.
- **Nothing is pushed until Ritik says "push".** At the end the branch stays local and
  committed.

---

## Prompt 1 — Setup, the waiting work, baseline and the parity map — **done**

### Where things stood

- `origin/main` at `b2730ea` (2026-11-12). The plan was written against `4dc2e5b`.
- **The waiting work is already on `main`.** The plan's step 3 merges `web/sizes-and-budget`
  and leaves `web/moodboards-studio` alone. Both have since been squash-merged into `main`:
  `web/sizes-and-budget` as #44 (`b2730ea`) and the moodboard studio as #45 (`dcda585`). So
  there was nothing to merge, and no merge commit exists. Every item the plan marks as
  depending on `web/sizes-and-budget` (Families, actors, the analytics API, the Budget
  Calculator, vouchers) is available.
- The moodboard feature's files are still treated as not ours to change, as the plan says.
- `design/uploads/preview17.html`: md5 `0ca9e553ca07727f153c546037948b90`, 13,164 lines —
  the version the plan's line numbers refer to.
- `origin/web/theme-funky` holds `c0eb5c6` (Prompt 13's mechanism).
- **Next free migration number: 0093.** The highest on any `origin/*` ref is `0092`
  (checked with `git ls-tree` across every remote branch).
- 43 `page.tsx` routes on `main` (the plan says 39; #44 and #45 added the rest).

### Baseline, before any change

Run in this session on `b2730ea`, against a local Postgres and MinIO (compose project `parity`).

```
pnpm typecheck                 Tasks:    9 successful, 9 total
pnpm --filter @costume/db test  Test Files  8 passed (8)
                                     Tests  750 passed (750)
pnpm --filter @costume/api test Test Files  70 passed (70)
                                     Tests  1365 passed (1365)
playwright: navigation reachability no-model-claims class-prefixes-are-registered
            breakpoints-are-the-chosen-four sizes-tabs budget-plan tailor-network
                                  85 passed (2.5m)
```

Nothing was red before this build changed anything.

### The demo app, every nav route

`pnpm dev --demo` seeded the demo org (`38 tables hold rows for the demo org`). Signed in
through the dev shim, every nav route and every sub-route below answered 200, and the dev
server logged no errors:

`/breakdown/print /budget /budget/actuals /cast /characters /content /costume /dashboard
/design-requests /embroidery /history /houses /measurements /measurements/families
/measurements/analytics /measurements/specs /merchandise /moodboards /projects /scene
/scene/character /scene/flow /settings /summary /vendors /students /students/library
/students/moodboards /students/glossary`

### Parity map

The checklist Prompt 14 audits. States: **matches** · **thinner** (what is missing) ·
**missing**. "Main" means `b2730ea`. Rows the plan's Appendix A listed as waiting on a branch
are updated for what has since landed. Each building prompt re-reads its own design lines
before starting and records anything this map missed under its own section.

| Design screen | Lines | State on main | Prompt |
|---|---|---|---|
| Sidebar: brand, + New Project, 3 groups with counts, pipeline box, profile | 5223–5278 | **thinner** — different groups and labels; no + New Project; no counts; no profile block | 2 |
| Workspaces bar (6) | 5283–5291 | **missing** — only the Designer/Students switch in the rail | 2 |
| Topbar: breadcrumb, title, Search, Upload, Run AI Analysis, Share | 5296–5312 | **thinner** — breadcrumb, title, action, Help; no Search or Share in the header | 2 |
| Context bar: house, type, genre, director, crew | 5315–5339 | **missing** — and no `projects.director` | 2 |
| Modals (14), drawer (10 variants), toast | 10489–10492, 11026–11179 | **thinner** — per feature; toasts exist | 3–11 |
| Scene Studio — AI scene generator box | 5350–5390 | refused by design (parser, not a model); read-only until a script exists | — |
| Scene Studio — strip, merge, add, hover script | 5393–5413, 10863–10995 | **matches** (the contact sheet is richer) | — |
| Scene Studio — style recommendations per scene | 5409, 12642–12688 | refused (would be AI looks) | — |
| Scene Studio — hero video, Scene Intelligence | 5416–5453 | refused (no video) | — |
| Scene Studio — 8 tabs | 5456–5817 | separate routes; tab strip skipped (D6) | 12 — skipped |
| Scene Studio — right column | 5822–5856 | **missing**; skipped (D6) | 12 — skipped |
| Dashboard | 5863–5875 | **thinner** — richer page, without the design's four tiles | 11 |
| Designer Home — frame and rail | 5880–5917 | **missing** | 5 |
| Overview · AI Research · Clients | 5922 · 5990 · 6035 | **missing** | 5 |
| Closet · Brands · E-Commerce · Articles & Glossary | 6107 · 6140 · 6214 · 6263 | **missing** | 5 |
| Billing (5 tabs) · Vendors · Courier · Inventory · Patterns | 6319 · 6498 · 6237 · 6655 · 6694 | **missing** | 6 |
| Pinterest Moodboard · Made to Measure · Measurements Library | 6785 · 6844 · 6889 | **missing** | 7 |
| 3D Design & Styling · Tech Pack Creator | 6974 · 7114 | **missing** | 7 |
| Budget Calc and voucher modal | 7206–7724 | **matches** — landed with #44 (`/budget`, `/budget/actuals`, `/budget/voucher/[id]`) | (1, done upstream) |
| Students (hero, rail, 10 tabs) | 7730–8391 | **thinner** — start, library, study boards, glossary; no assignments data, community, chat, laws, prints, styles, closet | 9 |
| Graphic Designers | 8397–8519 | **missing** | 10 |
| Movie Merch and customizer | 8524–8662 | **thinner** — collections, products, designs, bundles; layout differs | 11 |
| Marketplace | 8667–8766 | **missing** — a disabled nav item | 10 |
| Projects | 8771–8814 | **thinner** — list, create, switch; no cards, status, director, cover, progress | 11 |
| Production Houses | 8819–8928 | **thinner** — directory; no cards, city, founded year, stats | 11 |
| Content Types | 8933–8990 | **thinner** — no tiles with counts, no "Currently selected" panel | 11 |
| Content Studio and e-book viewer | 8995–9087, 10495–10519 | **missing** — `ScriptBook` exists to build on | 11 |
| Moodboards | 9092–9112 | **matches** on `/moodboards` (landed with #45); Designer Home overview missing | 7 (overview only) |
| Sizes & Measurements | 9117–9327 | **matches** — Characters, Families, Analytics tabs landed with #44 | (1, done upstream) |
| Characters — library | 9333–9356 | **thinner** — roster table, no cards | 8 |
| Characters — profile with 6 tabs | 9359–9733 | **thinner** — one long page, no hero, no tabs | 8 |
| Budgeting (project-wide) | 9736 | **thinner** — `/budget` is one production; no overview across productions | 11 |
| Tailor Network — library | 9740–9756 | **thinner** — directory table only | 3 |
| Tailor Network — profile, hero, 9 tabs | 9759–10482 | **missing** | 3, 4 |
| Reports | 10483 | **missing** as a library — `/summary`, `/breakdown/print`, `/history` exist | 11 |
| Customize studio | 10522–10672 | **matches** — landed with #45; not ours to change | — |

### Left open

- Nothing.
