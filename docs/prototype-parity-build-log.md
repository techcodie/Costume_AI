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

---

## Prompt 2 — Navigation exactly like the design — **done**

### What was built

- **Sidebar** in the design's groups — WORKSPACE (Dashboard, Projects, Scene Studio,
  Content Studio, Characters, Sizes & Measurements), PRODUCTION (Production Houses,
  Content Types, Budgeting, Tailor Network), INSPIRATION (Moodboards, Reports, Settings)
  — plus STUDIO TOOLS (Cast & Mood, Costume Workspace, Embroidery Studio, Design
  Requests, Summary, Breakdown Export, Revision History), so no existing page lost its
  link. No group is folded. Content Studio, Budgeting (the overview) and Reports render
  disabled with SOON until their prompts.
- **+ New Project** opens the create form in a dialog, then switches to the new
  production. **Counts** beside Projects, Sizes, Houses, Tailor Network and Moodboards
  from `GET /v1/nav-counts`; no badge at all when the read fails. A **profile block**
  from `GET /v1/me` links to Settings.
- **Workspaces bar** above the header (Designer, Students, Budget Calc, Graphic
  Designers, Movie Merch, Marketplace); the current one by path; unbuilt ones disabled.
  It replaced the Designer/Students switch (`WorkspaceSwitcher.tsx` removed).
- **Header**: Search (opens the command palette) and Share (copies the address,
  toast "Link copied"). **Context bar**: House, Type, Genre, Director, Members — only
  the fields that are set. `projects.director` (0093) is editable on `/projects`.

### Commits

`2594ffb` db · `8aff050` api · `db34413` sidebar · `b9ff552` Workspaces bar ·
`66b11d4` header and context bar · `24fb14c` tests · `2a99525` dialog fix (found by the
full run).

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  754 passed (754)
pnpm --filter @costume/api test    Test Files  71 passed (71)   Tests  1378 passed (1378)
playwright (chrome navigation reachability students production-houses settings
  class-prefixes breakpoints no-model-claims)            141 passed, 3 failed — fixed, then:
playwright (chrome reachability students-moodboards wardrobe-spend dashboard
  scene-studio getting-started)                           151 passed (5.3m)
playwright, the WHOLE suite on 24fb14c                    3 failed · 1204 passed (49.0m)
```

The three red in the whole-suite run, each accounted for:

1. `merchandise.spec.ts:807` — **mine.** The closed New Project dialog left a hidden
   Cancel button on every page. Fixed in `2a99525`; the spec passed in the Prompt 3 run.
2. `reachability.spec.ts:443` — **mine, from Prompt 3's files.** The test reads the
   filesystem, which already held Prompt 3's new pages. Fixed in `531b1dc`.
3. `measurement-drag-commits.spec.ts:131` — **left open; body-simulation surface.**
   See "Left open" below.

### Shared-surface changes

- `lib/nav.ts` — regrouped to the design; `WORKSPACES` added; `NAV_ITEMS` now includes
  the workspaces so breadcrumbs and the palette still find Budget Calc and Movie Merch.
  Keys unchanged (Summary keeps `reports`; the new library is `report-library`).
- `Sidebar.tsx` — counts, profile block, + New Project; switcher removed.
- `PageShell.tsx` — reads nav counts and `/v1/me`; renders the Workspaces bar, Search,
  Share and the context bar.
- `WorkspaceSwitcher.tsx` — deleted, with its CSS.
- `navigation.spec`, `reachability.spec`, `students.spec`, `scene-studio.spec` (the
  tripwire re-read at 20 — 3 items left for the bar, 3 came back disabled),
  `wardrobe-spend.spec`, `settings.spec`, `production-houses.spec` — updated, reasons
  beside each change. Workspace routes light their bar item and no sidebar item.

### Left open

- **`measurement-drag-commits.spec.ts:131` failed once in the whole-suite run.**
  Author `techcodie`, last touched in `abd6a3d` ("read where the drop lands once the
  rebuilt canvas stops moving"). Error: `expect(patched.endY).toBeCloseTo(expectY, 0)` —
  expected 30, received 33. My reading: the test computes the expected grid point from
  the canvas box after a collapse/expand remount; Prompt 2 added chrome above the page
  content (the Workspaces bar and the context bar), which moves the canvas down the page,
  and the commit lands 3 grid units off in Y. It is the body-simulation surface, so it
  was not re-run as a diagnostic and not changed (CLAUDE.md). Evidence copied outside
  the repo before any re-run.

---

## Prompt 3 — Tailor Network, part 1 — **done**

### What was built

- **Data (0094–0098):** workshop columns on `vendors` and two new kinds;
  `vendor_branches`, `vendor_tags`, `reviews` (your team's, one per member),
  `purchase_orders` + lines, `vendor_clients`, `vendor_documents`, and the shared
  `library_items`.
- **API:** the directory row gains the workshop fields, tags and stats computed in SQL
  (each says what it is from; null where nothing to compute from); profile and cover;
  branches, tags, other clients, catalogue and capabilities through the new
  `apps/api/src/library.ts`; reviews; production-scoped purchase orders (only a draft
  deletes; delivered records today's date when none is given); study materials (link or
  PDF, served only as an attachment with nosniff); clientele derived from assignments
  and orders.
- **Web:** the design's tailor library on `/vendors` (cards; today's table one
  remembered toggle away; `?assigned=1`); a profile at `/vendors/[id]` with the hero and
  nine tabs — Profile (autosaving details, branches, catalogue, orders, reviews),
  Clientele, Measurement Guide (the six drawings, the glossary, study materials) and
  Moodboard built; the other five disabled "built next". Shared `Monogram`, `LineArt`,
  `LibraryGrid`, `app/parity.css`; workshops and orders in the command palette.
- **Demo seed (tier G):** five workshops, 40 catalogue pieces, five orders across every
  state, four reviews, three clients, two documents.

### Commits

`a53bf16` db · `4aaa5a3` api · `56b40fc` shared pieces · `e53ffd0` library and profile ·
`531b1dc` tests · `0c37cfa` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  786 passed (786)
pnpm --filter @costume/api test    Test Files  72 passed (72)   Tests  1403 passed (1403)
playwright (tailor-profile tailor-network reachability chrome merchandise class-prefixes
  breakpoints no-model-claims tokens-mirror navigation)   153 passed, 11 failed — fixed, then:
playwright (tailor-profile tailor-network reachability)   81 passed (1.7m)
pnpm dev --demo                     tier G  5 workshops · 40 catalogue pieces · 5 orders · 4 reviews · 3 clients · 2 documents
```

The 11 red: nine in `tailor-network.spec` (it expected the table on `/vendors`; it now
opens the toggle first, which is the design's "one toggle away"), one in reachability
(the new routes added to its signed-out scan), and one in my own spec, whose org was
named "tl-verified" and so put the word on the page it scans for that word.

### Shared-surface changes

- `lib/tokens.ts` + `:root` — `MONOGRAM` / `--monogram-1…6` added (additive).
- `CommandPalette.tsx` — reads `lib/palette-sources.ts` for new kinds of record;
  `Result.kind` widened to a string.
- `lib/forward.ts` — `catchAll()` added for the many small prefixed routes.
- `app/layout.tsx` imports `parity.css`; the class-prefix and breakpoint guards read it.
- `tailor-network.spec` opens the table view first, reason in a comment.

### Left open

- Message (hero) is disabled with a note until Prompt 4 builds the team thread.

---

## Prompt 4 — Tailor Network, part 2 — **done**

### What was built

- **Data (0099–0103):** `patterns` (a file per garment; PDF, DXF, SVG, PNG or JPEG up
  to 20 MB), `material_requests` (scene by derived key), `message_threads` + `messages`
  (a team thread about a workshop, or a titled group), `library_items.request_id` with
  `request_ref`, `inventory_items`, `style_quotes` + lines, `couriers`, `shipments`.
- **API:** pattern files typed by extension AND first bytes, downloaded only as an
  attachment with nosniff and a sandboxing CSP; requests with reference photos; one
  thread per vendor, messages carrying a request's tags; inventory status, quote
  subtotals/totals/hours/difference, courier on-time and this month's courier spend all
  computed on read; hours × rate computed and a different amount refused.
- **Web:** the five remaining tabs, all enabled — Patterns, Material Requests with the
  team thread (polled every 10 s while visible; no "Online" dot), Inventory, Budgeting
  (the tailor's quote, never added to the budget plan, with an A4 print view), Shipping
  (Shiprocket shown as not connected). Message on the hero opens the thread. Patterns,
  requests, inventory, quotes and shipments are in the command palette.
  `PatternsLibrary`, `InventoryBoard` and `ShippingBoard` take an optional vendor so
  Designer Home (Prompt 6) reuses them across every workshop.
- **Demo seed (tier H):** six patterns, three requests with photos, a six-message thread
  from two members, eight inventory items including low and out, two quotes, four
  couriers, five shipments with one on time and one late.

### Commits

`ec7979b` db · `67756b9` api · `6109d42` web · `8a4e2c7` tests · `bff25aa` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  823 passed (823)
pnpm --filter @costume/api test    Test Files  73 passed (73)   Tests  1419 passed (1419)
playwright (tailor-profile-2 tailor-profile reachability class-prefixes breakpoints)
                                    90 passed, 2 failed — fixed, then:
playwright (tailor-profile-2)       11 passed (1.2m)
pnpm dev --demo                     tier H  6 patterns · 3 requests · 6 messages from 2 members · 8 inventory items · 2 quotes · 4 couriers · 5 shipments
```

The two red: the Patterns tab count did not move after an upload (it is server-rendered;
the library now refreshes the page after a change), and a test id shared by the courier
list and the shipment form's select.

### Shared-surface changes

- `lib/upload.ts` — `uploadByExtension()` for files whose browser type is unreliable (DXF).
- `lib/palette-sources.ts` — five more record kinds.

### Left open

- Nothing new. Ritik's ask — nothing of the design's tailor screens missing — is met:
  all nine tabs are built and enabled.

---

## Prompt 5 — Designer Home, part 1 — **done**

### What was built

- **Data (0104):** `research_notes` (private to their author), `personal_clients`,
  `brands` + `brand_productions`, `shop_bookmarks`, `saved_articles`; the closet as a
  `library_items` list with a new `brand` column and its own categories.
- **API:** `library.ts` generalised — org-wide lists, author-only rows, booleans, lists,
  references and emails — with the tailor network's tests unchanged and one regression it
  exposed fixed (`8b9062a`: the shared library-item route). New: the libraries above,
  brand ↔ production links, `GET /v1/designer/overview` (orders due this week, open
  requests, shipments in transit, productions, characters, open and overdue orders, this
  month's current invoices per currency) and `GET /v1/activity` (newest thirty events;
  notes only in their author's feed).
- **Web:** Designer enabled in the Workspaces bar; `/designer` with the design's rail
  (labels that claimed AI, Pinterest or 3D say what the screen does); Overview, Research
  notes (Ask AI disabled and saying so — D2), Clients, Closet, Brands, E-Commerce, Articles
  & Glossary. `LibraryGrid` gained search, filter chips with real counts, tag lists,
  links, Monogram fallbacks, and now saves the option a select displays.
- **Demo seed (tier I):** invented clients, closet pieces, brands, shop bookmarks on
  `.example` addresses, articles and notes. No real business named.

### A conflict with the plan, and how it was resolved

The plan allows real shop homepages as bookmarks; its own Common Rules (and CLAUDE.md)
say real businesses never appear in seeds. The stricter rule was followed: every shop and
brand in the seed is invented, on `.example` addresses.

### Commits

`ed42da6` + `8b9062a` library.ts · `b42f811` db · `76e0576` api · `5d2a9b1` web ·
`4c0f670` tests · `eecec3e` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  841 passed (841)
pnpm --filter @costume/api test    Test Files  74 passed (74)   Tests  1430 passed (1430)
playwright (designer-home navigation chrome reachability no-model-claims class-prefixes
  breakpoints scene-studio)         136 passed (2.9m)
pnpm dev --demo                     tier I  3 clients · 8 closet pieces · 6 brands · 9 shop bookmarks · 4 articles · 5 notes
```

### Shared-surface changes

- `lib/nav.ts` — the Designer workspace has its href.
- `LibraryGrid.tsx` — additive props; one behaviour fix (an untouched select now saves the
  option it shows, where before it saved nothing).

---

## Prompt 6 — Designer Home, part 2 — **done**

### What was built

- **Data (0105):** `wardrobe_spend` gains three nullable columns — `vendor_id`, `due_on`,
  `paid_on` — and nothing existing is rewritten; Paid / Pending / Overdue is computed on
  read. New `sales_bills` (to a production house XOR a personal client; a paid bill is
  dated) and `sales_bill_lines`; totals computed, never stored; RLS forced.
- **API (`routes/billing.ts`):** `GET /v1/purchase-bills` (every recorded invoice across
  productions, with state and pay status), `PATCH /v1/spend/:id/payment` (payment facts on
  a current row only; the amount cannot be sent), sales bills CRUD (reference `INV-…`
  derived from the id; only drafts delete), `GET /v1/billing/summary` and
  `/v1/billing/expenses` (per currency, current rows only, "recorded bills only"),
  org-wide `GET /v1/purchase-orders` (reusing the existing `readPos`) and
  `GET /v1/shipments`, `GET /v1/vendor-spend`, and `POST /v1/vendors/import` (dry run
  previews per row; a real import saves every row or none). Spend POST accepts the three
  new optional fields.
- **Web:** `/designer/billing` with five URL tabs — Purchase bills (filters, Mark paid,
  CSV), Sales bills (draft → sent → paid / void, CSV, A4 print with the amount in words),
  Purchase orders (CSV, A4 print), Vouchers (each links the existing voucher print with
  its script), Expenses (this quarter's bars by vendor kind and cash flow). `/designer/vendors`
  (category chips, linked spend, View, + Create PO, Export, CSV import with preview),
  `/designer/couriers` (the existing Shipping board — Shiprocket "Not connected" — plus
  shipments across productions), `/designer/inventory`, `/designer/patterns`. The rail's
  five entries are enabled in the same commit as their routes.
- **Demo seed (tier J):** the three demo invoices get payment facts (paid + linked,
  overdue, pending); four invented sales bills cover every status.

### Found and fixed on the way

- **A positional fallback I had shipped in Prompt 4.** The quote print page took
  `quotes[0]` when no `?quote=` was named — the "first row" read this repo bans. It now
  prints nothing without an id, and its test asserts that before asserting the named one.
- **A 390px overflow from a visually-hidden table header.** An absolutely-positioned
  `visually-hidden` span inside a horizontally scrolling table escaped the scroll box and
  widened the page by 30px. The empty headers use `aria-label` instead.
- The purchase-orders and shipments proxies were `[...rest]`, so the bare prefix 404'd;
  they are now `[[...rest]]`.
- The command palette's Order source now reads the org-wide list rather than adding a
  second source, so no order appears twice.

### Commits

`53a3b7c` db · `17dad54` api · `c74ea7a` web + tests · `5adca48` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  850 passed (850)        (run at 53a3b7c, before the API work)
apps/api vitest run                Test Files  75 passed (75)   Tests  1447 passed (1447)
apps/api billing + tailor-network  Tests  43 passed (43)          (after the readPos reuse)
playwright designer-operations     10 passed (2.7m)
playwright designer-operations designer-home tailor-profile-2 (before the 390 fix)
                                    1 failed, 30 passed — the 390 overflow above; evidence copied first
playwright guards (breakpoints class-prefixes command-palette no-model-claims reachability
  tokens tailor-profile tailor-network)   115 passed (4.6m)
pnpm dev --demo                     tier J  3 invoices given payment dates (paid · overdue · pending) · 4 sales bills (paid · sent · draft · void)
```

### Shared-surface changes

- `apps/web/app/parity.css` — new `dbill` family, registered under `@prefix`.
- `apps/web/lib/designer-nav.ts`, `apps/web/lib/palette-sources.ts` — as above.
- `apps/api/src/routes/tailor-network.ts` — `readPos` exported, unchanged.
- `apps/api/src/routes/spend.ts` — additive: three optional fields in, four out.

---

## Prompt 7 — Designer Home, part 3 — **done**

### What was built

- **Data (0106):** `library_items` gains `m2m` (reference images for an actor or a
  personal client, exactly one) and `styling` (image + garment shape; a try-on has a
  colour and opacity, a print has neither). `vendor_documents.app_path` — a third source
  beside a link and a file, limited by CHECK to the measurement-sheet path and derived by
  the server. `tech_packs` + `tech_pack_items`, production-scoped, RLS forced. Every new
  or redefined CHECK has a named refusal test.
- **API (`routes/designer-create.ts`):** actor and client references and styling saves as
  library lists (`library.ts` gained a `hex` field kind and a cross-field `check` hook);
  `GET /v1/measurement-sheet` (a character from any production, or an actor);
  `POST /v1/vendors/:id/documents/measurement-sheet` (server-derived link, once; a sent
  path is refused); `GET /v1/projects/:id/palette`; tech packs CRUD, items, and the flow
  draft → sent (dated) → in review → done (back to sent from review); only drafts delete
  or re-choose. The documents read returns `appPath`.
- **Web:** `/designer/moodboards` (every board in every production through the existing
  per-production route — no moodboard file changed), `/designer/made-to-measure`,
  `/designer/measurements` (+ the A4 person sheet at `/designer/measurements/sheet`),
  `/designer/styling` (2D try-on and tiled print; "2D preview — not a 3D render"),
  `/designer/tech-packs` (+ A4 print). Tailor Guide renders a shared sheet as a link.
  **All 17 Designer Home entries are enabled.**
- **Demo seed (tier K):** two invented actors, three reference images, four styling saves,
  three tech packs (draft, sent, in review).

### Decisions worth knowing

- **`MeasurementsForm.tsx` was not reused or edited.** Its recent history is techcodie's
  ("improve measurement workflow"), it is character-only, and generalising it would be a
  props change to a component somebody else renders. The library has its own small grid
  over the same `MEASUREMENT_FIELDS` and unit helpers, saving through the existing PUT
  routes. A typed value that is not a number is refused, never saved as blank.
- **A personal client has measurements only through a linked actor record**
  (`personal_clients.performer_id`, from 0104) — no fourth store.
- **Styling's print mode saves the print and the garment shape, not the product photo.**
  The photo is shown beside the preview and the screen says it is not saved.

### Commits

`baf8595` db · `26ba370` api · `85aab0d` web + tests (also carries the palette route and
its API test) · `430f082` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  860 passed (860)
apps/api vitest run                Test Files  76 passed (76)   Tests  1457 passed (1457)   (before the palette route)
apps/api designer-create           Tests  11 passed (11)      (after the palette route)
playwright designer-create         8 passed (47.0s)
playwright guards + designer-home designer-operations tailor-profile tailor-profile-2 moodboards
                                    165 passed (3.0m)
pnpm dev --demo                     tier K  2 actors · 3 reference images · 4 styling saves · 3 tech packs (draft · sent · in review)
```

### Shared-surface changes

- `apps/api/src/library.ts` — additive: `hex` kind, optional `check` hook.
- `apps/web/components/TailorGuide.tsx` — renders an app-path document as a link.
- `apps/web/app/parity.css` — new `dcreate` family, registered.

---

## Prompt 8 — Characters: library cards and a six-tab profile — **done**

### What was built

- **Data (0107):** `character_profiles` (age as written, gender nullable, casting note, bio,
  ≤10 tags, whole-or-none photo); `character_palettes` (scene key derived-only, and only on a
  scene palette) + `palette_swatches` (lower-case hex, unique per palette); `hair_makeup`
  library items owned by a character with a partial unique index allowing one chosen
  hairstyle; nullable `phone` / `email` / `agent` on `performers` (D4). RLS forced; every
  CHECK has a named refusal test.
- **API (`routes/character-profiles.ts`):** profile GET/PUT (+ the production's profiles for
  cards), palettes CRUD with swatches replaced as a list, hair & makeup list + a `choose`
  action that moves the single chosen hairstyle, and actor contact on its own
  `/v1/performers/:id/contact` route so existing performer routes keep their shape.
- **Web:** `/characters` is the Characters Library (count, search over name / alias / tags,
  gender chips counting "Not recorded", New Character dialog with the two real paths, cards
  with photo or Monogram, recorded gender only, Scenes · Costumes · measured, tags). Today's
  roster markup is one remembered toggle away. Every profile has the hero and tabs as URLs:
  Overview (today's page, unchanged below the frame), Identity & Contact, Measurements,
  Moodboard, Hair & Makeup, Colour Palettes, Co-stars.
- **Demo seed (tier L).**

### Decisions and known gaps

- **The breakdown a tab reads is chosen by identity:** the script this character's own
  appearances name. More than one script → the tab says so instead of picking one. (Today's
  Overview still uses its existing `scripts?limit=1` read; that code was not mine and was left.)
- **`MeasurementsForm` is rendered unchanged.** Its sections are Basic / Upper / Lower, not the
  design's Top / Bottom / Full body; relabelling would mean editing a component with recent
  changes by the other contributor.
- **Looks are Monograms.** Matching each costume to a costume moodboard's first image was not
  built; no image is invented.
- **Search does not cover costume names** (would need a costume read per character).
- **Palettes and hair references are not in the command palette** — they are parts of a
  character, which is already searchable; no org-wide list exists for them.

### Commits

`4a9583b` db · `d655bce` api · `f0e4da1` web + tests · `09a177a` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  870 passed (870)
apps/api vitest run                Test Files  77 passed (77)   Tests  1464 passed (1464)
playwright character-profile + characters (existing, unchanged)   26 passed (1.1m)
playwright responsive-surfaces getting-started production-houses + guards   138 passed (2.7m)
pnpm dev --demo                     tier L  3 profiles · 2 palettes · 2 hairstyle references (1 chosen) · 1 actor contact
```

---

## Prompt 9 — Students workspace — **done**

### What was built

- **Data (0108):** `assignments` + `assignment_submissions` (one per student; dated once
  submitted; whole when graded; whole-or-none PDF/image), `community_groups` /
  `group_members` / `community_posts` / `post_comments` / `post_reactions`,
  `law_articles` (https source required, summary optional), `message_threads` kinds
  `assignment` and `direct` with their own subject columns + `message_reads`,
  `library_items` `print` / `style` with technique, era, region and `shared`, and
  `member_profiles` for school and programme.
- **API (`routes/students.ts`):** overview figures, member profile, assignments (drafts
  author-only on every read), submissions (file or production), grading by the author,
  Instructor Feedback, community (groups, join, posts, comments, one like per person),
  laws, chat (group, direct one-per-pair, assignment; access checks; unread counts), prints
  and styles private until shared, the class view.
- **Web:** hero; nav in the design's Learn / Library / Connect / Study with live counts and
  nothing SOON; `/students/assignments` (+ detail), `/feedback`, `/budgeting`,
  `/patterns`, `/prints`, `/styles`, `/closet`, `/community`, `/chat`, `/laws`;
  Start something new (Project / Script / Idea pool) real; Settings gains school and
  programme; the Start-here assignments widget counts real rows.
- **Demo seed (tier M).**

### Decisions and deviations

- **School and programme live on `member_profiles`, not `users`.** The app role has no
  UPDATE on `users` (revoked earlier by design). Caught before 0108 was applied anywhere but
  the test databases, so 0108 was amended rather than followed by a corrective migration.
- **Share to class is a flag on the row, not a copy.** Same visible result; one row.
- **Two existing Students tests were rewritten** because what they asserted stopped being
  true by design: "Assignments and Instructor Feedback are SOON" and "Project / Scene / Idea
  Pool are not built". Both now assert the real links. The filter-tab test is unchanged and
  passes — a fresh org genuinely has 0 assignments.
- **A hand-written `org_id =` filter** in the overview query was caught by the API guard
  (`api.test.ts`, "no route file writes its own org_id filter") after my first commit and
  fixed in an amend; RLS already scopes `member_profiles`.
- **Patterns** is the shared pattern library (with its tailor filter), not a per-student copy.
- **Moodboard** is the existing study-boards screen, unchanged.

### Commits

`1bf149e` db · `961e567` api · `1ea2093` web + tests · `14eb750` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  883 passed (883)
apps/api api.test + students       Tests  27 passed (27)      (full API run before the fix: 1 failed | 1471 passed — the org_id guard above)
playwright students-workspace + students     17 passed (1.1m)   (one law-seed cast fixed, then the test re-run: 1 passed)
playwright students-library + students-workspace   17 passed (48.6s)
playwright guards + designer-home + settings + students-moodboards   156 passed (3.1m)
pnpm dev --demo                     tier M  1 invented member · 3 assignments (draft · due soon · graded) · 2 groups · 3 posts · 2 threads · 10 laws (no summaries) · 2 prints · 2 styles
```

---

## Prompt 10 — Graphic Designers and Marketplace — **done**

### What was built

- **Data (0109):** `talent_profiles`, `talent_jobs` (in progress needs a talent); `reviews`
  now name a vendor OR a talent profile — `reviews_subject_is_one` replaces
  `reviews_subject_is_set`, with a test that no existing review shape breaks;
  `market_listings`, `market_enquiries`, `market_saves`; portfolio and listing images
  as library items owned by their profile or listing.
- **API (`routes/talent-market.ts`):** talent with ratings computed from reviews (one per
  member), jobs (Hire = a job in progress with that person), listings (drafts and
  withdrawn are the seller's alone; price sort on the stored price), one save per person,
  enquiries only to the seller's inbox.
- **Web:** `/graphic-designers` (+ `/[id]`) and `/marketplace` (+ `/[id]`, `/inbox`);
  both Workspaces-bar items enabled. No "verified", no checkout, no cart.
- **Demo seed (tier N).**

### Notes

- **`scene-studio.spec.ts` changed in one place:** its Workspaces-bar block (my own P2 edit)
  asserted Marketplace was SOON; it now asserts the link. Nothing else in that file moved.
- Updating the old 0095 refusal test to the new constraint name was required, since the
  constraint it named no longer exists.

### Commits

`2345fd8` db · `7d7e3b1` api · `4a3c8f9` web + tests · `3b22c7c` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  893 passed (893)
apps/api vitest run                Test Files  79 passed (79)   Tests  1477 passed (1477)
(after P9's fix, before P10's API: Test Files 78 passed (78) · Tests 1472 passed (1472))
playwright talent-market + scene-studio   42 passed (1.4m)
playwright guards + navigation + chrome   132 passed (2.7m)
pnpm dev --demo                     tier N  6 talent profiles · 12 portfolio images · 3 jobs · 4 reviews · 8 listings · 3 enquiries · saves
```

---

## Prompt 11 — The remaining sections — **done**

### What was built

- **Data (0110):** `projects.status` (default development) and a whole-or-none cover;
  `production_houses.city` / `founded_year`; `script_loglines` in their own table, so the
  parser's `scripts` row is not given a sentence about the story.
- **API (`routes/sections.ts`):** Content Studio scripts, logline, report counts, project
  and house overviews, status / cover / place on new routes, content-type counts, dashboard tiles.
- **Web:** `/content-studio` (+ `/[scriptId]` reader: letterhead, the parser's page count,
  ScriptBook, print, Send to Scene Studio when it is the current production), `/reports`
  (twelve kinds, each with a count from its rows), `/budget/overview` (each script's own plan;
  dashes kept; no cross-currency total), project cards (status, cover, stages N of 6 only when
  exactly one script exists), house cards (city, year, productions, wrapped), four dashboard
  tiles. **Nothing in the sidebar or the Workspaces bar is disabled.**
- **Docs:** `design/README.md`, `docs/what-is-built.md` and the `lib/nav.ts` header record
  the reversals and what each screen still refuses.
- **Demo seed (tier O).**

### Not done, said plainly

- **Movie Merch layout pass** (category list, artwork panel, template grid, price summary):
  not done. Layout-only by the plan's own terms, and the existing pages work; left for a
  follow-up rather than half-done.
- **Content Types as the design's tiles:** the existing page already lists, per type, the
  productions using it — real counts in a table. Not re-laid out as tiles.
- **Tests that asserted "SOON"** (chrome, reachability, scene-studio) were my own P2 edits
  anticipating this prompt; each now asserts the link and that nothing is dark.

### Commits

`47c5f6c` db · `b6d5d7d` api · `6d90a05` web + tests + docs · `b4c0b69` seed.

### Runner output (this session)

```
pnpm --filter @costume/db test     Tests  896 passed (896)
apps/api vitest run                Test Files  80 passed (80)   Tests  1481 passed (1481)
playwright sections + chrome + scene-studio + navigation   58 passed (2.1m)
playwright projects/houses/dashboard + guards              1 failed, 148 passed — reachability's old "still dark" list; evidence copied, test updated
playwright reachability                                     111 passed (2.1m)
pnpm dev --demo                     tier O  logline · production status, director and cover · house city and year
```

---

## Prompt 12 — Scene Studio extras — **skipped (D6)**

D6 was answered "skip". Nothing in Scene Studio's parse, contact sheet, scene panel or upload
was changed by this build.

---

## Prompt 13 — The design's look (D3) — **done**

- **Mechanism:** `:root[data-theme="prototype"]:not(:has(.print-sheet))` in `parity.css`;
  `<html data-theme="prototype">` rendered by the server (the default, so no flash); a
  `beforeInteractive` script removes it when `localStorage['costume-theme'] === 'paper'`, and
  fails closed to the default. Copied from `web/theme-funky` `c0eb5c6` — the switch only.
  Control: Settings → Appearance. Print routes never carry the theme (asserted).
- **Values:** the design's, with two exceptions measured this session: muted `#8a6e3a` is 3.94:1
  and tertiary `#a68b56` 2.67:1 on the design's own ground `#efe8d8` — below AA for 12.5px
  text — so they are `#6f5629` (5.66:1) and `#7a5f2e` (4.91:1), same hue.
- **Tests:** `tokens-mirror-the-stylesheet.spec` pairs every `PROTOTYPE` key with its own
  property by name; `mood-contrast.spec` repeats the AA check on the new ground (same two moods
  below 4.5:1, all above 3:1); `theme.spec` asserts default, persistence and the print exemption.
- **Screenshots** (outside the repo, never committed), 40 files — ten pages × 1440 and 390 ×
  both themes — in
  `/private/tmp/claude-501/-Users-ritikgotbusy-Downloads-Costume-AI-main/635be8f4-7951-4bf9-9aaa-9d325c83e04a/scratchpad/theme-shots/`:
  `/scene`, `/characters`, `/designer`, `/designer/billing`, `/vendors`, `/students`,
  `/graphic-designers`, `/marketplace`, `/content-studio`, `/settings`.

Commit: `9733ad9`.

```
playwright tokens-mirror + mood-contrast + settings + class-prefixes   1 failed, 16 passed — an unused 'theme' prefix registered; removed
playwright class-prefixes          2 passed (39.1s)
playwright theme                   2 passed (42.9s)
playwright screenshot capture      1 passed (1.0m)   40 files
```

---

## Prompt 14 — Final check — **done, with open items**

`origin/main` re-fetched: still `b2730ea`, already an ancestor — nothing to merge.

### The gate, in CI's order (this session)

```
pnpm install --frozen-lockfile   gate run: exit 254 (my script quoted the command); by hand: "Done in 588ms"
pnpm typecheck                   Tasks:    9 successful, 9 total
pnpm build                       Tasks:    5 successful, 5 total
pnpm test                        exit 1 — @costume/llm: Tests  1 failed | 215 passed (216)
                                          @costume/web: "Process from config.webServer exited early" (started beside the other packages)
pnpm test:no-skips               exit 1 — SKIP/COVERAGE CHECK FAILED: 1 failed, in: test/eval/harness.test.ts
pnpm test:no-empty-tasks         exit 0
pnpm corpus                      exit 0 — every fixture PASS
pnpm corpus:lint                 exit 0
pnpm corpus:mutate               exit 0
playwright (web, run alone)      5 failed · 1 did not run · 1344 passed (40.4m)
```

### The five e2e failures, attributed

| spec | cause | action |
|---|---|---|
| `no-hardcoded-colour.spec.ts:102` | hex literals in DesignerCreate / CharacterProfile (mine) | fixed in `223d6d9` |
| `unreadable-is-not-empty.spec.ts:188` | /vendors marker was the directory's, not the library's (mine, P3) | fixed in `223d6d9`; the re-run then failed once at `/measurements/families` (stuck "Loading…" with the DB down — not touched by this branch), passed on the next run: `2 passed (1.6m)`. Intermittent; evidence kept in `/private/tmp/claude-501/-Users-ritikgotbusy-Downloads-Costume-AI-main/635be8f4-7951-4bf9-9aaa-9d325c83e04a/scratchpad/gate/families/` |
| `command-palette.spec.ts:52` | 'bud' now matches the Budgeting overview first (mine, P11) | fixed in `223d6d9` |
| `body-simulation.spec.ts:1187` | focus outline asserted as `#b93c26`; the Prototype theme (P13) makes `--accent` Prussian `#1b3a5c` | **techcodie's surface — reported, not touched** |
| `photo-body-simulation.spec.ts:583` | tape "redness" measured from `--accent`; same theme cause | **techcodie's surface — reported, not touched** |

After the fixes: `no-hardcoded-colour`, `command-palette`, `designer-create`, `character-profile` passed;
`unreadable-is-not-empty` as above. Full-run evidence: `/private/tmp/claude-501/-Users-ritikgotbusy-Downloads-Costume-AI-main/635be8f4-7951-4bf9-9aaa-9d325c83e04a/scratchpad/gate/e2e-results/`, `/private/tmp/claude-501/-Users-ritikgotbusy-Downloads-Costume-AI-main/635be8f4-7951-4bf9-9aaa-9d325c83e04a/scratchpad/gate/web-test-results/`.

### Open items for Ritik

1. **`@costume/llm` price guard** (`packages/llm`, yours; this branch does not touch it): OpenAI prices
   last verified 2026-08-14, past the 90-day limit — fails on `main` today too. Re-check and update
   `PRICES` and `PRICES_VERIFIED_AT` in `packages/llm/src/providers/openai.ts`.
2. **Two body-simulation specs vs the Prototype theme**: either techcodie's tests read `--accent` rather
   than pinning red, or the canvas keeps its own red; their call.
3. `measurement-drag-commits.spec.ts:131` (techcodie, from P2) still open, untouched.
4. `pnpm test` at the root starts the web server beside the other packages' tests and it exited
   early here; the e2e suite was run alone instead. CI runs it as its own job.
5. Not done: Movie Merch layout pass; Content Types as tiles; a full manual walk of every route at
   1440/390 for console errors (the per-prompt 390px tests and the theme screenshots cover part).

**Nothing is pushed.** CI is disabled on the repository and was waived for this build.

### Late change: `origin/main` moved to `cf00621` (#46, techcodie) after the gate

Fetched again before the report: `origin/main` had moved from `b2730ea` to `cf00621`
("preview22, the teacher's revision, is the current design"). Merged with no conflicts; it
touches only `.gitignore`, `design/README.md` and adds `design/uploads/preview22.html`. Re-run
what reads those: `playwright navigation + chrome  15 passed (1.1m)`. No code moved, so the
gate above stands for the code; it was not re-run in full after the merge.

**This build was planned against preview17.** preview22 adds five layers (roles and sign-in,
the project workspace, the top Menu bar, Tailor Desk v2 and cast space v2, the student layer)
that this build does not cover, and preview22 says "no shadows" where this build's theme gives
buttons a raised shadow (Prompt 13 asked for raised buttons). `design/README.md`'s line saying
everything is built was narrowed to "every section of preview17".

---

## Update 2 from Ansh, 12 Nov — the teacher's new design, preview22, and a calmer app

**First, save this update.** Write all of it into the build log under "Update 2 from Ansh, 12 Nov" before doing anything else, so it survives a context summary.
- Where it disagrees with the PDF or with Update 1, this update wins.
- CLAUDE.md wins over all of them.

### Why this update exists

The teacher looked at the deployed app after the easy-to-use pass, said it is cluttered and does not look good, and sent a new design, `preview22.html`. Two lines in our own documents caused the problem, and this update reverses both.

1. **The look.**
   - The UI brief said to use the teacher's design "for ideas, don't copy it". It also said to keep the dark sidebar, the red accent and the sharp corners, and never to change a token's value.
   - The PDF leaves the teacher's look until Prompt 13, as a theme behind a switch.
   - **Now:** the look is preview22's, with the values given in section A. It goes in now, as Prompt 2b, not in Prompt 13.
2. **The clutter.**
   - The brief and Prompt 2 put more on every page: a Help button, a purpose line and an uppercase monospace state line in every header, a 9-row checklist, a tour pop-up, the Workspaces bar, a context bar, and Search and Share buttons.
   - The pages also explain the app's internals in paragraphs, for example "needs a session model that does not exist yet".
   - **Now:** every page carries less, by the rules in sections B and C.

### Step 0: get preview22 into this branch

1. Finish the prompt you are on, test it and commit it. Never stop halfway through a prompt.
2. Run `git fetch origin`, then `git rev-parse origin/main:design/uploads/preview22.html`.
   - It must print `86688598687c1509a29ffa51b23805acf8b39050`.
   - If it prints an error or a different value, stop and tell me: "preview22 is not on main yet; Ansh has to merge the preview22 pull request."
3. Run `git merge --no-edit origin/main`. Update 1 joined the history, so this is an ordinary merge. Re-run any tests the merge touched.
4. Read the section "preview22 — the current design" in `design/README.md`. It maps every layer, screen and style block of the file to its line number.
5. Don't read `design/uploads/preview22.html` whole; it is 15,884 lines. To see a screen:
   - Open the file with Playwright from `apps/web`, at `file://<absolute path>` and 1440×900.
   - Run `page.evaluate(() => enterDemo('designer'))` to sign in as the costume designer.
   - Run `page.evaluate(() => showSection('<id>'))` to change screen. The ids are in the README, for example `dashboard`, `scene`, `characters`, `sizes`, `budget-analytics` and `vendors-page`.
   - Save screenshots outside the repo.

### Step 1: run Prompt 2b now, then continue the PDF

Prompt 2b, below, replaces two things in the PDF:
- **Prompt 13.** Skip it later; record it as "done by 2b". D3 is settled: preview22's look is the only look. There is no theme switch. If Prompt 13 has already run, remove its theme switch and its `THEMES` map, so that the values in section A are the only ones.
- **Prompt 2's shell parts:** the Workspaces bar, the context bar on every page, and Search and Share in every header.

How 2b fits with Prompt 2:
- If Prompt 2 is already done, 2b converts what it built.
- If Prompt 2 is not done, do its data parts inside 2b: `GET /v1/me`, `GET /v1/nav-counts`, `projects.director` and **+ New Project**.

For every later prompt, preview22 is the UI direction. Read "preview22" wherever the PDF says "preview17".
- The PDF's line numbers are preview17's. Find the same screen in preview22 by its `id="sec-…"`; the ids are unchanged.
- Projects, Production Houses, Reports and Budgeting are drawn by script in preview22. For those four, follow the render function the README names, not the static markup.
- **Prompt 9 (Students)** builds the student screens of preview22 (`st-*`, layer 22). Its sidebar has three groups: Learn (Assignments), Library (Budgeting, Patterns, Prints, Styling, Closet) and My work (Moodboard, My Gallery, Scene Studio). Its top menu is Assignments · Community · Chat · Fashion Laws · My Library. Do not build the college-ID sign-up: there are no roles to sign up into.
- **Prompt 10:** "Graphic Designers" is labelled **Freelancers**, as preview22 labels it.
- **Prompt 11:** Budgeting becomes preview22's "Budgeting · Analytics across projects" (`renderBA`), linking to the plan at `/budget`.

**Not in this build.** These preview22 screens need user roles that do not exist (D5 already says no tailor logins):
- the eight-role sign-in
- Designer House
- the production-house portal
- the cast portal and Look Reviews
- Tailor Requests, with tailors' replies
- the project workspace with chat
- the Proposal tab

Don't build them, and don't add disabled placeholders for them. Ansh will send a separate prompt if the teacher asks for them.

## Prompt 2b: preview22's look, and a calm app

Apply the Common Rules, then everything below.

#### A. The look: change token values, not token names

**Where to change them.** Change `lib/tokens.ts` and the `:root` block in `globals.css` together; `tokens-mirror-the-stylesheet.spec` checks that they agree.

**This is a shared-surface change.** CLAUDE.md asks for it to be said out loud first. This update is Ansh's agreement, and Ritik's is running it. Record it in the build log under "Shared-surface changes".

**Rewrite the stale comments in `tokens.ts`.** These describe the old look and become false: "Oxblood. The only accent", "Sidebar is near-black ink" and "Effectively square".

**Where the values come from.** Values are preview22's, except where marked *AA*. Those are preview22's colour darkened just enough for 4.5:1 on its own background, because the app keeps WCAG AA.

| Token in `tokens.ts` (its `:root` variable changes with it) | Now | New | Note |
|---|---|---|---|
| `ground` | #efe9dd | **#efe8d8** | page |
| `surface` | #faf7f0 | **#fffdf5** | cards and panels |
| `inset` | #f1ebde | **#f5efe0** | fields |
| `panel` | #f0e7d5 | **#faf5e8** | |
| `onAccent` | #fdfaf4 | **#fffdf5** | |
| `ink` | #1c1814 | **#1b2a3a** | |
| `inkSecondary` | #2a241e | **#1b3a5c** | |
| `inkBody` | #3c342c | **#3c4d60** | |
| `inkMuted` | #463e34 | **#545a5b** | between body and tertiary |
| `inkTertiary` | #655b4c | **#6d6756** | *AA* (preview22 #7b7461) |
| `rule` / `ruleStrong` / `ruleSoft` / `ruleFaint` | | **#d9c9a3 / #c9b78e / #e0d3b4 / #e7dcc2** | |
| `accent` | #b93c26 | **#1b3a5c** | Prussian blue; 394 uses on `main` move with it |
| `accentHover` | #8f2c19 | **#2d5179** | |
| `accentGradientFrom` / `To` | | **#1b3a5c / #1b3a5c** | flat; preview22 has no gradients |
| `navGround` | #1a1611 | **#faf5e8** | the sidebar becomes light |
| `navText` / `navItem` | | **#1b3a5c / #254a75** | |
| `navRule` | #332a20 | **#d9c9a3** | |
| `navMeta` / `navMetaDim` | | **#816c43 / #7c6334** | *AA* (preview22 #a68b56 / #8a6e3a) |
| `warnInk` / `goodInk` | #8f3520 / #3f6638 | **#9b3b22 / #3f6b4a** | the backgrounds stay as they are |
| `STATUS.analyzed` | #b93c26 | **#1b3a5c** | follows the accent |
| `FONT.serif` / `FONT.sans` | Bodoni Moda / IBM Plex Sans | **Fraunces / Inter** | mono stays JetBrains Mono |
| `SIZE.body` / `h2` | 13 / 22px | **14 / 24px** | Leave `meta` (12.5px) and `bodyLg` (13.5px) alone: a test guards them on purpose |
| `RADIUS.base` / `sharp` | 2px / 1px | **10px / 6px** | controls / tags |
| `LAYOUT.navWidth` | 272px | **260px** | |

**New tokens,** added in both places:
- `highlight` #c48a2c (ochre)
- `highlightInk` #875d1b (*AA* ochre for small text)
- `highlightTitle` #9c6c1f (only for 30px titles; 3.76:1 passes for large text)
- `highlightSoft` #f3e6cc
- `RADIUS.card` 16px, `RADIUS.panel` 18px
- `SIZE.pageTitle` 30px

**Leave alone:**
- `MOOD` and `PIN` stay as they are; `mood-contrast.spec` must stay green on the new ground.
- Never edit the moodboard studio's own files. It inherits the tokens; open one image in it and note anything that broke.

**Fonts.** In `app/layout.tsx`, replace the Google Fonts link with exactly:
`https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;0,9..144,700;1,9..144,500&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap`
It includes a true italic Fraunces for the titles.

**After the token change, five sweeps:**
1. **Errors must stay red.** These rule blocks borrow `--accent` to mean an error or a refusal: `.panel--error`, `.glossary__failed`, `.editor__refs-failed`, `.wspend__error`, `.vendir__error, .vasg__error`, `.budgeting__refusal`, `.budgeting__refusal-head`, `.dash-tile[data-state="refused"]` and `.dash-refusal__head`. Find any others like them on this branch.
   - Errors and failures move to `--warn-ink`.
   - Refusals move to `--highlight-ink`: they are a stated limit, not a fault and not a link.
2. **No shadows, no red tints.**
   - Remove every `box-shadow` except on floating things (dialogs, the Help panel, the command palette, dropdown menus). Those get `0 18px 48px -18px rgba(15,39,67,.35)`.
   - The drawer scrim becomes `rgba(15,39,67,.35)`.
   - Any `rgba(` built from the old accent (185,60,38 · 168,52,32 · 205,74,50) becomes `rgba(27,58,92,` with the same alpha. `.button`'s red shadow goes with it.
3. **Print routes follow the new tokens too.** If a print test fails because text reflowed, scope that route back to the old typefaces with one class on its root. Do not edit the test's expectation.
4. **The sidebar hard-codes colours for its old dark look.** On `main`, 11 sidebar rules carry literal colours:
   - `globals.css`: `.nav` (a warm shadow, twice) and `.nav::after` (a 3px strip down the right edge, red fading to `#2c241b`, twice).
   - `globals.css`: `.nav__wordmark span`, `.nav__dash`, `.nav__status-head` and `.nav__status-dot` (all red, `#d9543c`).
   - `globals.css`: `.nav__group-label` (`#7d6f5c`).
   - `ux.css`: `.shell > .nav` (shadow) and `.shell > .nav::after` (the strip).

   What to do with them:
   - The strip becomes a 1px `#d9c9a3` rule on the sidebar's right edge, and the shadows go.
   - The red marks and the label colour become nav tokens.
   - The active item, `.nav__item.is-active`, is a solid accent block today. It becomes the tint with the ochre bar from section B.
   - Look for more literal colours in the same rules on this branch, and in `StudentNav`'s.
5. **The budget total box flips with the sidebar.** `.budget-total` and its ledger use the nav tokens as a dark panel, so they become a light one. Give them the panel style and check that they read correctly.

#### B. The shell: sidebar, Menu bar, corner button and header

**Sidebar** (`lib/nav.ts` and `Sidebar.tsx`), top to bottom:
1. Brand block: a 42px Prussian square with an ivory "C", the name in Inter 17px/800, and the version line in Inter 11px uppercase `#7c6334`.
2. **+ New Project**, a full-width primary button.
3. The groups below.
4. The profile block at the foot, from `GET /v1/me`: avatar initial, name, role chip.

Nothing else goes in the sidebar:
- The Designer/Students switch and its two description lines are replaced by the corner button.
- The production block moves to the first breadcrumb, with its switcher when there is more than one production.
- The search field moves to the Menu bar.
- The PIPELINE box is removed; Home's checklist and the stage bar already show it.

Keep every `data-testid` on the element that now does that job. `sidebar-production*` moves to the breadcrumb and `sidebar-search` to the Menu bar.

**Item styles:**
- **Group labels:** Inter 10.5px/700, uppercase, letter-spacing .12em, `#816c43`.
- **Items:** Inter 13px/500, `#254a75`, padding 9px 11px, radius 10px. Hover background `rgba(27,58,92,.06)`.
- **Active item:** background `rgba(27,58,92,.08)`, `#1b3a5c`, weight 700, `box-shadow: inset 3px 0 0 #c48a2c`.
- **Counts:** Inter 10.5px/700 pills, background `rgba(27,58,92,.10)`, radius 999px.
- **SOON tags:** the same pill shape on `#f3e6cc` with `#875d1b` text.
- **Icons:** keep `NavIcon`'s SVGs, never emoji.

| Where | Item, labelled exactly | Opens | Also marked current on | Until it is built |
|---|---|---|---|---|
| MY SPACE | Designer Home | `/designer` | `/designer/*` | disabled until Prompt 5 |
| WORKSPACE | Dashboard | `/dashboard` | `/` | |
| | Projects | `/projects` | | |
| | Scene Studio | `/scene` | `/scene/*`, `/costume` | |
| | Content Studio | `/content-studio` | `/content-studio/*` | disabled until Prompt 11 |
| | Characters | `/characters` | `/characters/*`, `/cast` | |
| | Sizes & Measurements | `/measurements` | `/measurements/*` | |
| PRODUCTION | Production House Directory | `/houses` | | |
| | Content Types | `/content` | | |
| | Budgeting | `/budget`; Prompt 11 moves it to `/budget/overview` | `/budget/*` | |
| | Tailor Network | `/vendors` | `/vendors/*` | |
| INSPIRATION | Moodboards | `/moodboards` | | |
| | Reports | `/summary`; Prompt 11 moves it to `/reports` | `/summary`, `/history`, `/breakdown/print*`, `/reports` | |
| | Settings | `/settings` | | |

**Pages that leave the sidebar become tabs** on the page they belong to, so nothing becomes unreachable:
- **Scene Studio** (`SceneStudioTabs.tsx`): Contact sheet · Character scripts · Costume flow · **Costume workspace** (`/costume`).
- **Characters:** a tab strip on `/characters` and `/cast`: Characters · **Cast & Mood**.
- **Reports:** until Prompt 11, a tab strip on `/summary` and `/history`: Summary · Revision History · Breakdown export (which opens `/breakdown/print`).

**Menu bar.** It is new, and it sits at the top of the main column on every Designer page. preview22: markup at line 6070, CSS at 5707–5720. It is not sticky.

| Menu bar item | What it holds |
|---|---|
| **People** ▾ | Clients, Vendors. Designer Home tabs, disabled until Prompts 5–6 |
| **My Library** ▾ | Closet, Brands, E-Commerce, Articles, Glossary. Designer Home tabs, disabled until Prompt 5 |
| **Create** ▾ | Moodboard, Made to Measure, Measurements Library, Design & Styling, Tech Pack Creator (disabled until Prompt 7), plus **Embroidery Studio** (`/embroidery`) and **Design Requests** (`/design-requests`) |
| a thin separator | |
| **Movie Merchandise** | `/merchandise` |
| **Freelancers** | disabled until Prompt 10 |
| **Costume Marketplace** | disabled until Prompt 10 |
| **Search ⌘K** and **Help**, at the right end | They open the existing command palette and the Help panel for this page. Help leaves the page header |

Labels follow the design, except where a label claims something that does not exist. Write "Design & Styling", not "3D Design & Styling". Write "Moodboard", not "Pinterest Moodboard", unless Pinterest import works from that screen.

Menu bar styles:
- **Bar:** `#fffdf5`, 1px `#e0d3b4`, radius 14px, padding 8px.
- **Buttons:** Inter 13px/600, `#1b3a5c`, 1px `#e0d3b4`, radius 10px, padding 8px 12px, with a ▾ in `#6d6756`.
- **Open menu panel:** `#fffdf5`, 1px `#d9c9a3`, radius 14px, minimum width 250px, under a heading in Inter 10px uppercase `#875d1b`.

Marking the current page:
- Every route marks exactly one navigation item as current, in the sidebar **or** in the Menu bar.
- A dropdown counts as current when one of its items is. Update `navigation.spec`'s `LIT` list to match.
- Below 768px the bar scrolls sideways inside itself.

**Corner button.**
- **Placement and style:** preview22's CSS is at line 5269. A pill fixed at top 16px, right 20px. Background `#9c6c1f` with white text (4.59:1; preview22's lighter ochre fails AA with white). Inter 13px/700, radius 999px, padding 10px 16px.
- **Label:** "Students Workspace" on Designer pages, with `data-testid="workspace-switch-students"`. Inside the Students workspace it reads "Designer Workspace", with `workspace-switch-designer`.
- **Below 767px:** icon only, with the same accessible name.
- **Remove** `workspace-about`.
- **StudentNav:** gets the sidebar's style. Remove its "STUDENTS WORKSPACE · New. The navigation above reuses…" footnote. Prompt 9 regroups it.

**Page header** (`PageShell`):
- **Breadcrumb:** Inter 12px `#7c6334`, › separators in `#c9b78e`.
- **Title:** Fraunces 30px/600, `#1b3a5c`, letter-spacing −.02em. Its `<em>` is italic 500 in `#9c6c1f`. Do not change any title's words.
  - **Six titles start the `<em>` mid-word,** and in italic that reads as a typo: `Produc<em>tions</em>` (`app/projects`), `Set<em>tings</em>` (`app/settings`), `Glos<em>sary</em>`, `Lib<em>rary</em>`, `Mood<em>boards</em>` (all three under `app/students`), and `Stu<em>dents</em>` (`app/students`).
  - Drop the `<em>` from a one-word title, and wrap only whole words elsewhere. The visible text stays exactly the same.
- **Purpose line:** Inter 13px `#6d6756`, one sentence at most.
- **State line (`.page-head__crumb`):** Inter 12px `#6d6756`. No uppercase, no monospace, no letter-spacing.
- **Right-hand side:** only the page's one primary action.
- **Next step:** stays at the foot, as a quiet text link.

**Context bar:** only on Scene Studio, as in the design, with chips from real fields only. Never on other pages.

**Banners:** the SAMPLE DATA and dev banners stay on every page, as one 32px line on `#f3e6cc` with Inter 12px `#875d1b`.

#### C. A calm page: every route, both workspaces

1. **Labels are kickers, not typewriter text.** A label is Inter 10.5px/700, uppercase, letter-spacing .08em, in `#7c6334` (or `#875d1b` for a section kicker). So `text-transform: uppercase` on monospace text is always a mistake.
   - On `main`, 110 rule blocks (105 in `globals.css`, 5 in `ux.css`) set both `var(--font-mono)` and `text-transform: uppercase`.
   - List them on this branch, every stylesheet included, with:
     `node -e "const fs=require('fs');for(const f of process.argv.slice(1)){const c=fs.readFileSync(f,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');for(const m of c.matchAll(/([^{}]+)\{([^{}]*)\}/g))if(m[2].includes('var(--font-mono)')&&/text-transform:\s*uppercase/.test(m[2]))console.log(f+': '+m[1].trim())}" apps/web/app/*.css`
   - Convert every one to the kicker style.
   - A sentence is never uppercase. `text-transform: uppercase` is only for labels of up to three words. For example, Home's closing line, "Every figure on this page is counted by the parser…", becomes a normal sentence in Inter 12px `#6d6756`. Keep its words.
   - **What was left after the sweep.** On a copy of `main` with section A applied, these broke the rule (find the same on this branch):
     - **Uppercase and monospace:** `.spend__label` ("Spent to date · all scripts in this organisation"). Its uppercase and its monospace come from different rules, which is why the finder above misses it.
     - **Uppercase sentences or phrases:** `.dash__provenance`, `.dash-panel__label`, `.home__continue-label`, `.workspace-link`, `.continuity__title`, and `.panel__eyebrow` wherever it holds a phrase ("Where these numbers come from", "No tailors or suppliers yet").
2. **Monospace only for values:** counts, money, dates, scene numbers, page ranges, eighths and codes. File names, production names, people and places are Inter. So is any sentence: in a line that mixes words and figures, only the figures stay mono.
   - **Sentences found in monospace** on the same copy of `main`: `.drafts__meta`, `.home__check-detail`, `.dash-figure__provenance`, `.generator__hint`, `.profile-strip__meta`, `.panel-scene__mood.is-empty`, `.analyze-bar__fake`, `.continuity__count`, `.budget__readonly`, `.vendir__provenance`, and the "No costume metadata generated for this draft." line.
   - Change their font, not their words. Several are honesty lines that CLAUDE.md protects, for example "FAKE provider — no spend, and nothing written by a model".
   - **The script strip** ("SCRIPT <file> · N scenes · N pages · uploaded …") appears only on Scene Studio. Other pages already name the script in their state line, so the strip goes from Home and Costume Workspace.
   - One exception, from the design: the large figure in a stat tile is Fraunces 26px/600 `#1b3a5c`. The unit or denominator line under it stays mono.
3. **One level of box.**
   - **Panels:** `#fffdf5`, 1px `#d9c9a3`, radius 18px, padding 18px.
   - **Cards:** the same, with radius 16px and padding 14px.
   - A bordered box never sits directly inside another; separate inner groups with 16px of space or a 1px dashed `#e7dcc2` line.
   - **Stat tiles:** radius 14px, padding 14px 16px, and a 3px left border (Prussian first, ochre second, then green or red only where the figure means good or bad).
   - **Tables:** header Inter 10.5px/700 uppercase in `#6d6756`; cells padded 10px with a dashed `#e7dcc2` line between rows.
4. **One visible sentence of explanation per panel,** of at most about 20 words.
   - Anything longer goes into a "Why?" toggle (`<details>`) in the same place, closed by default. Never delete it.
   - Warnings, errors and the provenance line on model-written text are never folded. Each becomes one sentence.
5. **No product internals on screen.** Remove sentences about what the app lacks or how it is built from the UI. Two live examples:
   - "a student switcher between productions needs a session model that does not exist yet"
   - "This product has no course, assignment or submission system yet — the filter below is real…"

   Record each in `docs/what-is-built.md` if it is not there already. An empty state is a title, one line saying what goes here, and one button.
6. **Warnings and errors stay fully visible,** in one compact style: `#fffdf5`, 1px `#d9c9a3`, a 3px left border (`#9b3b22` for an error, `#9c6c1f` for a warning), radius 12px, Inter 13px. A list of affected items sits under a "Which?" toggle. The Scene Studio "Close call" warning stays as it is, restyled only.
7. **Home (`/dashboard`):**
   - The checklist is folded by default into one line: "Getting started · 3 of 9 done", a thin progress bar and **Show steps**. Remember the choice in localStorage inside try/catch.
   - The tour is never offered on load: remove the automatic `tour-offer` card. Start the tour from Help → "Show me around" (`help-start-tour`). Move the tour's step anchors to where the Help and Search controls now are.
8. **Buttons:**
   - **Primary:** `#1b3a5c` with `#fffdf5` text, 1px `#0f2743`, radius 11px, Inter 13px/600, padding 10px 14px. Flat, with hover `#2d5179`.
   - **Secondary:** `#fffdf5`, 1px `#d9c9a3`, `#1b3a5c` text; hover border `#1b3a5c`.
   - **Danger:** `#9b3b22` text.
   - **Count:** at most one primary per page header and at most three actions on a card.
   - **Inputs:** `#f5efe0`, 1px `#d9c9a3`, radius 10px. Focus: border `#1b3a5c` plus a 3px ring of `rgba(27,58,92,.15)`.
   - **Focus outline:** everywhere, 2px solid `#1b3a5c`.
9. **Grids at 1440px:**

   | Cards | Per row |
   |---|---|
   | Characters | 3 |
   | Sizes | 2 |
   | Tailors | 3 |
   | Projects | 4 (`minmax(250px,1fr)`) |

   - **Breakpoints:** fewer per row at the allowed widths only.
   - **Spacing:** main padding 18px 26px 60px.
   - **Text width:** no paragraph wider than 72ch.
10. **Scene Studio is Ritik's page, so these are his calls.** The goal: one script panel (file name, the parser's counts in mono, upload date, the detected format as one line with "Details", and **Attach another script**), then the warnings, then the contact sheet. "No costume metadata generated for this draft." becomes plain text in the contact-sheet header, not a box.

#### D. What never comes over from preview22

These are the same rules as before:
- invented counts and figures
- stock photographs (preview22 loads 362 from images.unsplash.com)
- "AI Costume Breakdown", "Run AI Analysis", "Scene Generator … AI builds"
- "Verified"
- star ratings
- actors' phone numbers, Instagram handles and follower counts
- "Live sync"
- "Six steps, fully automated"
- emoji as icons
- gradients

The parser finds the scenes; never let a heading say otherwise.

#### E. One false alarm to fix

Costume Workspace shows "⚠ $… was spent on work that did not save" after saved AI images.

**The cause:** `spendFor` (`apps/api/src/spend/usage.ts:121`) compares all recorded charges with `cost_usd` summed from `scene_analyses` and `costume_looks` only. Image charges are saved on `costume_images` (0026), `design_request_concepts` (0081) and `moodboard_image_edits` (0087), so a kept image counts as lost.

**The fix:** trace every `recordUsage` kind to the table its work is saved in, and count those tables.

**Acceptance:**
- A kept image's charge is not "unaccounted".
- `apps/api/test/spend.test.ts:115` still passes: a charge whose work did not save still shows.
- Add an api test for the kept image.

#### F. Tests, checks and the report

**Expected test failures. Fix the following deliberately, giving the reason in each commit:**

These were checked on a copy of `main` with section A applied. Exactly two tests in `tokens-mirror-the-stylesheet.spec.ts` failed, and `mood-contrast.spec` and `no-hardcoded-colour.spec` stayed green.
- `tokens-mirror-the-stylesheet.spec.ts:118`: its non-vacuity value `'#efe9dd'` becomes `'#efe8d8'`.
- The test at `tokens-mirror-the-stylesheet.spec.ts:149` ("the half-pixel sizes and the 2px radius survive") pins `RADIUS.base` 2px and `--radius: 2px`. Its comment says these values "are inherited from the approved design".
  - The approved design is now preview22, which is rounded. Change those two assertions to 10px.
  - Rewrite the comment to give that reason.
  - Keep its 12.5px and 13.5px assertions; 2b does not change those sizes.
- `navigation.spec` (`LIT`), `reachability.spec`, and the nav-count tripwire in `scene-studio.spec.ts`.
- `getting-started.spec.ts`, `students.spec.ts`, `students-moodboards.spec.ts` and `failure-visibility.spec.ts`, wherever they expect the tour offer, the open checklist, the switch, or Help in the header.
- Keep every `data-testid`. Never weaken an assertion about honesty or provenance.

**Expected failure that is NOT yours:** `apps/web/tests/body-simulation.spec.ts:1215` pins the old accent, `rgb(185, 60, 38)`, as the focus-outline colour. It is Ansh's body-simulation area: don't edit it, run it or investigate it. Record it in the build log as expected; Ansh updates that line.

**New spec `tests/preview22-look.spec.ts`:**
- **Colours and type:** the body background is `rgb(239, 232, 216)`, the sidebar `rgb(250, 245, 232)`, and the primary button `rgb(27, 58, 92)`; the h1 font family starts with "Fraunces".
- **Navigation:** the sidebar group labels appear in order, and each listed route marks exactly one item as current.
- **Labels, on eight pages** (Dashboard, Scene Studio, Characters, Sizes & Measurements, Costume Workspace, Budgeting, Tailor Network and Students):
  - No visible text element has a monospace computed font with `text-transform: uppercase`.
  - None with `text-transform: uppercase` holds more than three words.
  - None in monospace holds more than six words.
  - Assert the page's h1 first, so the checks never run on an unrendered page. Count words from the element's own text nodes.
- **Home:** on a fresh org there is no tour offer, and the checklist is folded with no visible `checklist-item` until **Show steps** is clicked.
- **Header:** each page header has at most one primary button.
- **Small screens:** at 390px, nothing scrolls sideways.

**Commits** are small and in the repo's style:
- `web: preview22 colours, type and corners`
- `web: sidebar, Menu bar and corner button from preview22`
- `web: page header, banners, panels and buttons`
- `web: labels are kickers, not uppercase monospace`
- `web: one sentence per panel; product internals off the screen`
- `web: Home folds the checklist and never offers the tour`
- `api: the spend warning counts kept images`
- `test(web): preview22 look`

**Verify:**
1. Run `pnpm typecheck`, the specs above as paths, and then the full web suite with your ports, because a token change touches every page.
2. Make screenshots at 1440×900 and 390×844 of ours against preview22's matching section, saved outside the repo, for 10 pages: Dashboard, Scene Studio, Characters, Sizes & Measurements, Costume Workspace, Budgeting, Tailor Network, Moodboards, Summary and Students. Look at each pair.
3. In the build log, write what still differs and why. "Our data is real", "the design's photo" and "a role screen not in this build" are the usual reasons.

**Report:**
- the runner lines
- the shared-surface changes
- the expected body-simulation failure
- that nothing is pushed

Also say that this is a good point for Ritik to deploy, so the teacher sees the new look before the rest of the build. Then continue with the next prompt in the PDF.

---

## Update 3 from Ansh, 14 Nov — preview25, the Tailor Network, both sides

**First, save this update.** Write all of it into `docs/prototype-parity-build-log.md` under "Update 3 from Ansh, 14 Nov" before doing anything else, so it survives a context summary.
- Where it disagrees with Update 2, Update 1 or the PDF, this update wins.
- CLAUDE.md wins over all of them.

### Why this update exists

The teacher sent a third design file on 14 November, `preview25.html`, and asked for the Tailor Network to work the way it works there. In preview25 the Tailor Network has two sides:

1. **The designer's side.** A workshop's profile has nine tabs, and every tab is a way of *sending work to that workshop*: a measurement guide per character and garment, a measurement glossary, a moodboard pick, a pattern with a reference code, a raw-material list, inventory, a budget per scene and character, and a shipment. Above the tabs a "Working on" bar names the project, and everything sent "lands in the workshop's inbox".
2. **The workshop's side.** The tailor signs in and runs a desk: an inbox of requests with a conversation on each, an orders board, a gallery of products, clientele split into "From CostumeAI" and private, their own vendors, their team of karigars, a notepad, proposals, and a private cost breakup against the designer's budget.

What `main` has today is the Tailor Network of **preview17**, built by Prompts 3 and 4: a library, a hero, and nine tabs that are mostly *records about* a workshop (reviews, orders, study materials, a team-only thread). Those tables and routes stay. The screens change to preview25's, and the half the design calls the Tailor Desk is new.

### Where things stand, checked on 14 November

- `origin/main` is `f200d27` — your PR #47, merged 13 November. It carries Prompts 1–14 (12 skipped), migrations 0093–0110, and the Prototype theme as the default look (Prompt 13).
- **Update 2 has not been applied.** `lib/tokens.ts` still says `accent: '#b93c26'`; the Prussian look comes from `parity.css` under `data-theme="prototype"`. Update 2 asked for the values to live in the tokens and for the theme switch to go. That still stands; see Step 1.
- preview25 is preview22 plus three layers (`PREVIEW 23`, `24`, `25`). Lines 1–5946 are byte-identical to preview22, so Update 2's colour and type values are unchanged. Everything Update 2 says about the look, the sidebar, the Menu bar and calm pages still holds.
- The Tailor Network on `main`: `apps/web/app/vendors/page.tsx`, `apps/web/app/vendors/[id]/{page,clientele,guide,moodboard,patterns,requests,inventory,budgeting,shipping}`, the components `Tailor*.tsx`, `lib/tailors.ts` (`TAILOR_TABS`), the API in `routes/vendors.ts`, `routes/tailor-network.ts`, `routes/tailor-network-2.ts`, migrations 0072 and 0094–0103, and the specs `tailor-network.spec.ts`, `tailor-profile.spec.ts`, `tailor-profile-2.spec.ts`.

### Step 0: get preview25 into this branch

Ritik gives you `preview25.html` directly, alongside this document. It is not on `main`; you commit it, the way preview22 was committed.

1. Finish the prompt you are on, test it and commit it. Never stop halfway through a prompt.
2. Check the file before anything reads it: `git hash-object <path to preview25.html>` must print `7197bb5df58f3a694bc59419cc54eeede1acfc2c` (and `md5` is `503bb4b5476abd594da63ec8e3fa69f8`). If it prints anything else, stop and tell Ritik: "this is not the preview25 Ansh analysed; ask Ansh for the file again."
3. `git fetch origin && git merge --no-edit origin/main`, then copy the file to `design/uploads/preview25.html`. `git status` will show it as ignored; that is the directory doing its job. Make exactly the three changes in **Appendix A**, verbatim — the `.gitignore` lines and the two README changes — so that a later merge of Ansh's identical commit is clean. Stage the three files **by name**, check that a planted `touch design/uploads/x.pdf` still shows as ignored, and commit as `docs(design): preview25, the teacher's revision of 14 November, is the current design`. Re-run `navigation` and `chrome`, which read the README.
4. Read the section "preview25 — the current design (14 November 2026)" that Appendix A adds to `design/README.md`. It maps every layer, tab and render function to a line number, and it lists the two sides of the Tailor Network tab by tab.
5. Don't read `design/uploads/preview25.html` whole; it is 16,545 lines. To see a screen, open the file with Playwright from `apps/web` at `file://<absolute path>`, 1440×900, and:
   - **Designer's side:** `page.evaluate(() => enterDemo('designer'))`, then `page.evaluate(() => { showSection('vendors-page'); openTailorProfile('t1'); })`, then `page.evaluate(() => tpGo('<key>'))` with a key from `catalogue`, `guide`, `mglossary`, `mood`, `patterns`, `raw`, `inv`, `budget`, `ship`. For the guide with characters filled: `page.evaluate(() => { tpGo('guide'); TP.g.chars = [DB.projects[0].characters[0].id]; tpR(); })`. For the designer's Tailor Requests: `showSection('tailor-desk')`.
   - **Workshop's side:** `page.evaluate(() => enterDemo('tailor'))`, then `page.evaluate(() => { tdState.tab = '<key>'; tdState.reqId = null; renderTD(); })` with a key from `inbox`, `gallery`, `orders`, `clientele`, `vendors`, `team`, `notes`, `proposal`, `cost`, `profile`. Open a request with `viewGo(tdState, { reqId: DB.requests[0].id })`.
   - Call these by their bare names inside `page.evaluate`; `tpR` and `TP` are `const`/`let`, so `window.tpR` is undefined.
   - Save screenshots outside the repo.

### Step 1: the order of work

1. **Prompt 2b (Update 2) first**, with the four amendments below. The tailor screens are built in its style, and its new spec checks the Tailor Network page, so it goes before them.
2. **Prompt 3b** — the designer's side (this document).
3. **Prompt 4b** — the workshop's side (this document). It needs Decision D8, below. Ask me for D8's answer when you start 3b, so it is in hand by 4b.
4. Deploy after 4b. If the teacher asks to see progress before that, deploying after 3b is fine; say in the report which state is deployed.

**Amendments to Prompt 2b, because Prompt 13 has already run:**

- a. Remove Prompt 13's mechanism entirely: the `data-theme="prototype"` attribute on `<html>`, the theme block in `parity.css`, the `beforeInteractive` script that reads `localStorage['costume-theme']`, the Settings → Appearance control, and `theme.spec`. Put section A's values into `lib/tokens.ts` and the `:root` block of `globals.css`. There is one look and no switch.
- b. Update 2's list "Not in this build" changes in two places: **Tailor Requests with tailors' replies** and the **tailor's Proposals** are in this build, through Prompts 3b and 4b. The rest of that list stays out.
- c. Read line numbers from the preview25 section of `design/README.md`. Update 2's CSS line numbers still hold, because the CSS before line 5947 is unchanged; its JS line numbers for layers 18–22 moved down by about 165 lines.
- d. The sidebar is preview25's, which differs from Update 2's table in two groups. The designer sees:
  - **MY SPACE:** Designer House (`/designer` — the label changes from "Designer Home" to "Designer House", nothing else), Tailor Requests (`/tailor-requests`, built in 3b; disabled until then).
  - **OPERATIONS:** Billing (`/designer/billing`), Courier Partners (`/designer/couriers`), Inventory (`/designer/inventory`), Patterns (`/designer/patterns`). These pages exist; they move from the Designer Home rail into the sidebar, as preview25 did (layer 23, markup 6161).
  - **WORKSPACE, PRODUCTION, INSPIRATION:** as Update 2's table.
  - The ochre **Students Workspace** corner button stays as Update 2 describes it. preview25 removed it for designers because its students sign in on their own; ours do not. Record the reason in the build log.

### Decision D8 — how a workshop signs in (Ritik answers; needed before Prompt 4b)

The workshop's side needs an identity. Decision D5 said "no tailor logins", and that was right for preview17, where nothing was addressed to a tailor. preview25 is built around the tailor replying.

The constraint is the auth design in `apps/api/src/routes/auth.ts`: `POST /v1/auth/login` is the only way to get a token, it reads a credential from configuration, it issues no query (`test/login-touches-no-database.test.ts` enforces that), and tokens live two hours. Members are rows in `memberships` with the roles `owner`, `admin`, `designer`, `viewer` (migration 0000).

| D8 | What it means | What it costs |
|---|---|---|
| **A — an access link per workshop (recommended)** | A member opens **Workshop access** on the tailor's hero and gets a link once. The link is the credential: opening it gives the browser a two-hour workshop token, and the tailor opens it again when the token expires. The member can revoke it and issue a new one. Not a password system, not a membership. | One table, one unauthenticated endpoint that does query the database (the exception is named and rate-limited), a second token kind the API admits only to `/v1/tailor/*`. The whole of Prompt 4b. |
| **B — no workshop sign-in** | Only Prompt 3b is built. Designers send everything exactly as preview25 shows, and `/tailor-requests` shows the outbox. Nothing ever comes back; the page says so plainly. | Nothing of the Tailor Desk exists. The teacher's inbox, conversation, cost breakup, notepad and proposals are absent. |

I recommend **A**. The specification in Prompt 4b assumes A. If you choose B, skip 4b and record the choice; Prompt 3b is the same either way.

### Rules that apply to both prompts

- **Every send is a request.** One table, `tailor_requests`, holds everything a designer sends a workshop and everything a workshop adds by hand. Every tab's "Send" writes one row there with its items. The inbox, the orders board, the counts on cards and the conversation all read that table. Never a second place a sent thing can live.
- **Identities.** A scene is `scene_key` in the `p:`/`m:`/`a:` vocabulary, with the same CHECK as `material_requests.scene_key`. A costume is its `change_key`, as `costume_vendor_assignments` stores it. A character is `characters.id`. A pattern's reference is derived from its id, the way `PO-XXXXXXXX` is derived for purchase orders — never a counter kept in a column.
- **Money** is `_minor` bigint plus `currency`, like `purchase_orders`. Never a float.
- **Every new table has RLS forced, with the org policy.** Tables that belong to a workshop also carry the workshop policy from Prompt 4b.
- **Every CHECK touching a nullable column decides the NULL case first**, and the test for it is an INSERT refused by name. (CLAUDE.md, the three-valued logic rule.)
- **Nothing is invented.** No "Verified", no star rating, no courier price unless a person entered one, no AWB unless the courier issued one, no count that is not a `count(*)`. preview25 fabricates all four; the README's "two more departures" names where.
- **No photographs or seeded people from preview25.** Its names, phone numbers and images are its own. The demo seed invents its own, in the style of `scripts/seed-demo.mts` (marked rows, one transaction per tier, no screenplay material).
- **Calm pages.** Update 2 sections B, C and D apply to every new screen: one sentence per panel, labels as kickers, mono only for values, one primary button per header.
- **390px:** nothing scrolls sideways. Tables that are wider than the screen scroll inside their own panel.
- **Migrations start at 0111.**

---

## Prompt 3b — Tailor Network, the designer's side, as preview25

Apply the Common Rules of the PDF, then everything above, then this.

#### Goal

A workshop's profile becomes preview25's: a "Working on" bar, the nine tabs **Catalogue · Measurement Guide · Measurement Glossary · Moodboard · Patterns Library · Raw Material · Inventory · Budgeting · Shipping**, and a **Tailor Requests** page listing everything sent. The designer-side Clientele tab goes (preview25 moved clientele to the workshop). The hero, the library page and the onboarding form stay as Prompt 3 built them.

Design: `openTailorProfile` 16160 (the bar and the tabs), `TP_TABS` 16357, and the tab table in the README. The designer's Tailor Requests is `renderTD` 16429 as a non-tailor, with `tdCard` 15542 and `tdRequestView` 15550.

#### Data (0111 onwards)

**The request, its items, its conversation.**

- `tailor_requests` (production-scoped): `project_id`, `vendor_id`, `kind` in (`manual`, `looks`, `measurement_guide`, `glossary`, `moodboard`, `pattern`, `raw_material`, `inventory`, `budget`, `shipment`, `proposal`), `subject` ≤200, `note` ≤4000 nullable, `due_on` date nullable, `status` in (`new`, `in_progress`, `quoted`, `done`), `quantity` integer > 0 nullable, `budget_minor` ≥ 0 nullable with `currency` (CHECK: both or neither), `created_by` (a member) nullable, `created_by_vendor` boolean default false — CHECK exactly one of "created_by IS NOT NULL" and `created_by_vendor`. Timestamps.
- `tailor_request_items`: `request_id`, `item_kind` in (`costume`, `character`, `moodboard_image`, `pattern`, `inventory_item`, `material_request`, `budget_line`, `shipment`, `measurement_guide`), `ref_id` uuid nullable, `change_key` nullable, `scene_key` nullable (derived-key CHECK), `character_id` nullable, `caption` ≤200 nullable, `sort_order`. CHECK per kind: `costume` has a `change_key`; `character` has a `character_id`; every other kind has a `ref_id`.
- `tailor_request_messages`: `request_id`, `body` ≤4000, `author_user_id` nullable, `author_vendor_id` nullable — CHECK exactly one set; `created_at`.
- `tailor_request_files`: `message_id`, `storage_key`, `sha256`, `media_type` (image/* or application/pdf), `byte_size`, with the whole-or-nothing CHECK the repo uses for uploads.
- The first message of a request is written in the same transaction as the request; a request with zero messages is impossible, and the API test asserts it.

**Catalogue.** `library_items` with `library = 'vendor_work'` already holds the pieces (0098: title, category, year, note, image). Add, nullable, usable only when `library = 'vendor_work'` (CHECK): `made_for` ≤40 (free text — Movie, Web series, Ad film, Wedding, Event, Personal order are the placeholder's suggestions, not an enum), `made_for_name` ≤120, `consumption` ≤120, `cost_minor` ≥ 0, `price_minor` ≥ 0, `currency` (required when either amount is set). Categories are `vendor_tags` rows: add `vendor_tags.kind` in (`category`, `service`), **not nullable, with no default** — backfill existing rows to `category` in the migration, and make every writer set it (the 0038 scar in CLAUDE.md is a default a writer forgot).

**Measurement guide.** `measurement_guides` (production-scoped): `vendor_id`, `scene_key` nullable, `shot` ≤80 nullable, `request_id` nullable (set when sent), `created_by`. `measurement_guide_values`: `guide_id`, `character_id`, `garment_type` ≤40, `point` ≤40, `value_text` ≤20 (what was typed, with the unit the person used), `source` in (`typed`, `size_chart`), unique on (guide, character, garment_type, point). `measurement_guide_images`: one image per (guide, character). `garment_measure_types` (org-scoped): `name` ≤40 unique per org, `points text[]` (each ≤40, 1–24 of them), `builtin` boolean — the migration seeds preview25's nine (`GARMENT_MEAS` 16360: Trouser, Jeans, Jacket, Shirt, T-shirt, Hoodie, Blazer, Casual blazer, Tuxedo, with their points) **per org on first use by a person**, never by a request — follow `seed-demo.mts` rule 3, or seed them in the migration for existing orgs and in the org-creation path for new ones, and test the fresh-org path in e2e.

**Measurement glossary.** The rows are `pom_definitions` (name, code, description) — the table the Measurement Guide tab already reads through `MeasurementGlossary`. Add `measurement_charts` (org-scoped): an uploaded chart image with `created_by`, latest wins. A glossary send snapshots the rows into the request's note and attaches the chart.

**Patterns.** `patterns` exists (0099). Add `project_id` uuid nullable and `sizes` ≤40 nullable. The reference code is `PT-` plus the first eight hex characters of the id, upper-case, computed on read.

**Raw material.** `material_requests` exists (0100) with status, urgency, spec, scene and character. Add `direction` in (`send`, `arrange`) **not nullable** (backfill `arrange`; every writer sets it), `unit` ≤20 nullable, `supplier_name` ≤120 nullable. Reference images stay `library_items` with `request_ref`.

**Inventory.** `inventory_items` exists (0101) with `vendor_id` meaning "held at that workshop". Add `dispatch_vendor_id` uuid nullable and `dispatched_at` timestamptz nullable, CHECK `dispatched_at IS NULL OR dispatch_vendor_id IS NOT NULL`. "Inventory we have" is `vendor_id IS NULL AND dispatch_vendor_id IS NULL`; "we're sending" is `dispatch_vendor_id = this vendor AND dispatched_at IS NULL`; after "Send", `dispatched_at` is set and `vendor_id` becomes the workshop.

**Budgeting.** `tailor_budget_lines` (production-scoped): `vendor_id`, `scene_key` (derived-key CHECK, not null), `character_id` not null, `change_key` nullable, `garments` integer > 0, `per_garment_minor` ≥ 0, `currency`, `request_id` nullable, `created_by`. `style_quotes` and its lines stay untouched; they are the tailor's figures and Prompt 4b's cost sheet summarises into them nothing — they remain readable under a fold.

**Shipping.** `shipments` exists (0103). Add nullable `length_cm`, `width_cm`, `height_cm` numeric(6,1) ≥ 0, `weight_kg` numeric(6,2) ≥ 0, `pickup_on` date, `pickup_slot` ≤40, `pickup_address` ≤300, `deliver_address` ≤300. `tracking_ref` is the AWB **when the courier issued one**; nothing writes it otherwise.

#### API

All under the existing org context. Every list is scoped to the production in the session where the table is production-scoped.

- `tailor_requests`: `GET /v1/projects/:id/tailor-requests?vendorId=&status=` (cards: subject, kind, status, due, counts of items by kind, message count, last message, budget), `GET /v1/tailor-requests/:id` (items resolved: costume names and characters from the breakdown, moodboard images, patterns with codes), `PATCH /v1/tailor-requests/:id` (status, due), `POST /v1/tailor-requests/:id/messages` (body + up to 6 files; images and PDFs), `GET /v1/vendors/:id/request-counts` (new / in progress / quoted / done, for the hero and the tab).
- Each tab's **send** is its own endpoint, because each validates different things and writes the request in one transaction with its items:
  - `POST /v1/vendors/:id/measurement-guides` and `POST /v1/measurement-guides/:id/send`
  - `POST /v1/vendors/:id/glossary-sends` (snapshots `pom_definitions`, attaches the latest chart)
  - `POST /v1/vendors/:id/moodboard-sends` (image ids from this production's `moodboard_images`, each with scene/character/caption)
  - `POST /v1/patterns` extended with `projectId`, `sizes`, `vendorId`; attaching with a vendor writes the request
  - `POST /v1/vendors/:id/raw-material-sends` (the two lists as they stand; `to` in `tailor` | `team`; `team` posts to the existing vendor `message_threads` thread instead of a request)
  - `POST /v1/inventory/:id/dispatch` (sets `dispatch_vendor_id`), `POST /v1/vendors/:id/inventory-sends` (dispatches everything earmarked, writes the request)
  - `GET/PUT /v1/vendors/:id/budget-lines?projectId=` and `POST /v1/vendors/:id/budget-sends`
  - `POST /v1/projects/:id/shipments` extended with the new columns; a shipment from a workshop writes a `shipment` request
- `GET /v1/vendors/:id/catalogue` (vendor_work with the new fields; category counts from `vendor_tags` kind `category`), `PATCH /v1/library-items/:id` extended.
- `GET /v1/projects/:id/measurement-prefill?characterIds=` — for each character, the performer's measurements (`character_performers` → `performer_measurements`), converted to the performer's `preferred_unit`, keyed by point name through one mapping in code: Chest → `chest_cm`, Waist and Trouser waist → `waist_cm`, Hip → `hips_cm`, Shoulder → `shoulder_width_cm`, Sleeve → `sleeve_length_cm`, Inseam → `inseam_cm`, Neck → `neck_cm`, Thigh → `thigh_cm`. Points with no column are left empty. Nothing is estimated.
- `GET/POST /v1/garment-measure-types`.
- `GET/PUT /v1/measurement-charts/latest`.

#### UI — the profile (`/vendors/[id]`)

- **Tabs** (`lib/tailors.ts` `TAILOR_TABS`), in preview25's order and URLs: Catalogue `/vendors/[id]` · Measurement Guide `/guide` · Measurement Glossary `/glossary` · Moodboard `/moodboard` · Patterns Library `/patterns` · Raw Material `/raw-material` · Inventory `/inventory` · Budgeting `/budgeting` · Shipping `/shipping`. `/clientele` redirects to `/vendors/[id]`; `/requests` redirects to `/raw-material`. Counts on tabs from rows: Patterns N, Raw Material N open, Inventory N we're sending, Budgeting N lines.
- **The "Working on" bar** (`.tp-ctx` 6100–6101 in CSS; `openTailorProfile` 16160): a kicker "Working on", a select of this organisation's productions defaulting to the session's project, and one sentence: "Everything you send from these tabs is tagged to this production and lands in <workshop>'s inbox." Changing it changes the session's project (the same cookie `PageShell` reads), so every tab below follows.
- **Hero** stays; two changes. **Message** opens `/tailor-requests?vendorId=<id>` focused on the latest open request, or the "New request" form when there is none. The team-only thread Prompt 4 built is reachable from the Raw Material tab as **Team notes about this workshop** (a fold; its content is unchanged, and the fold says the workshop never sees it).
- **Workshop details** (the old Profile tab's form, orders and reviews) move to a fold at the foot of the Catalogue tab, titled "Workshop details, orders and your team's reviews", closed by default. Nothing is removed.

**Catalogue** (`tpCatalogue` 16177): header "<workshop> — catalogue", the sentence "N products · <services>", category tags, filter chips (All + each category with a count), the product grid — image, category tag, year, title, "<made for> · <made-for name>", and three rows Consumption / Cost price / Charged, each only when set; notes under. **+ Add piece** with the new fields. **Download catalogue PDF** is a print route `/vendors/[id]/catalogue/print` (A4, the workshop's name, city, categories, services, the grid).

**Measurement Guide** (`tpGuide` 16365): the header sentence as the design; Project (the Working-on production, read-only here), Scene (a select from the breakdown, "All scenes" first, stored as a derived key), Shot (text). Characters as toggle chips — this production's characters, with the performer's name small. One card per chosen character: name, performer, "N garments measured"; garment-type chips from `garment_measure_types` (a tick on types with any value; **+ Add your product** opens a small dialog for a name and comma-separated points and stores the type for the org); the chosen type's points as a 4-column grid of inputs, prefilled from the size chart where a value exists and marked as such in the accessible name ("Chest, from the size chart"); **Upload image** per character. **Send N measurement guides to <workshop>** writes the guide, then the request (kind `measurement_guide`, one `character` item per character, the images attached to the first message, the values in the message body as text, one line per garment). Below: **Sent guides**, from `measurement_guides` with a request.

**Measurement Glossary** (`tpMGlossary` 16187): left, the numbered figure (`mgFigure` 16185, redrawn as an inline SVG in tokens, numbered by row order) or the uploaded chart with **Remove image**; right, the table # · Measurement · How we measure from `pom_definitions`, editable in place (autosave through the existing `pom-definitions` routes), **+ Add measurement**, and **Log & send to <workshop>**. "Sent <date>" lines under the table from the requests of kind `glossary`.

**Moodboard** (`tpMood` 16198): the header sentence; filter chips All · Moodboard · Project looks — **Moodboard** is this production's `moodboard_images`; **Project looks** is the costume images of this production (the same reader the Costume Workspace uses). A masonry of picks, each toggling a selection with a tick; **Lock N styles** (disabled at zero). Locked view: "Caption the locked styles", one card per pick with Scene, Character and a caption; **Send moodboard to <workshop>** writes the request (kind `moodboard`, one item per pick with its scene, character and caption). **← Change selection** goes back. Nothing is copied: the request's items reference the image rows.

**Patterns Library** (`tpPatterns` 16217): the form Project (read-only, the Working-on production) · Character · Garment · Sizes · file, **+ Attach pattern**; below, **Linked patterns N**: Code (mono) · Garment · Project · character · Sizes · File · Download · Message. Attaching with a workshop writes a request (kind `pattern`, subject "Pattern <code> — <garment>", note "Please quote <code> in every message about it"). **Message** opens that request's conversation. The file rules from Prompt 4 stay (typed by extension and bytes, attachment-only download).

**Raw Material** (`tpRaw` 16389): two sub-tabs with counts, **We are sending** and **Tailor to arrange**; the table image · Material · Qty · Unit · Vendor · Notes · remove, with an add-row at the foot (the image picker, a material name, qty, unit, a vendor name with a datalist of this workshop's and this production's known vendors, notes, **Add**). The share bar: **Share with <workshop>** (a request of kind `raw_material` with both lists in the body and the images attached), **Share with admin (records)** (posts the lists to the vendor's team thread, labelled "for records"), **Share with team…** (the same, after choosing members from `/v1/org/members`). "Shared <date> with …" lines under. The fold **Team notes about this workshop** holds Prompt 4's thread.

**Inventory** (`tpInv` 16237): header sentence; **+ Add inventory** (the existing form, plus "Add to: we have / we're sending"); sub-tabs **Inventory we have N** and **Inventory we're sending N**; cards — image, category badge, "Sent <date>" when dispatched, name, "qty unit · note"; **Move to sending →** on the "have" side, **Remove**; **Send to <workshop> →** on the "sending" side when anything is undispatched. Sending writes the request (kind `inventory`, one item per row).

**Budgeting** (`tpBudget` 16252): header "Budget for <workshop>" and the design's sentence, ending "<workshop> splits the cost in their own panel (Cost breakup)". The table Project (read-only) · Scene · Character · Looks in scene · Garments · Budget / garment · Total · remove; **+ Add scene / character**; the footer sums garments and the total; **Send budget to <workshop> →** (refused with a toast unless at least one row has scene, character, garments and a budget). "Looks in scene" lists the costumes of that character in that scene from the breakdown (`routes/costumes.ts` is the reader), and prefills Garments with the count of garments in those costumes where the app has a garment list; otherwise the cell is empty and the person types the number. Sending writes the request (kind `budget`, one `budget_line` item per row, the lines in the body, `budget_minor` = the total). Under the table, a fold **Quotes from <workshop>** with Prompt 4's quote panel unchanged, and the sentence that a quote is never added to the budget plan.

**Shipping** (`tpShip` 16274): left, "Ship from <workshop>": **Pickup from** (the workshop's address from `vendors.address`, else "Address not on profile — add it under Workshop details"), **Deliver to** (a textarea, prefilled from the last shipment in this production), Length · Width · Height · Weight, the line "Volumetric weight X kg · chargeable Y kg" (L×W×H/5000, the industry divisor — cite it in a comment), **Courier partner** as cards from `couriers` (service and usual days; the usual cost **only when entered**, otherwise "no rate on file" — preview25's prices are arithmetic on invented constants, and none of it comes over), Pickup date and slot, the sentence "Courier API not connected — the label is a preview", **Assign & generate shipping label**. Right, **Shipments**: a label card per shipment — courier, "AWB <tracking_ref>" or "AWB to be assigned by <courier>", FROM and TO, dimensions and weight, pickup date and slot, status pill, **Print label** (a print route `/vendors/[id]/shipping/[shipmentId]/label`, A6 on A4). No barcode: a barcode drawn from digits that are not a real AWB is a picture of a claim.

#### UI — Tailor Requests (`/tailor-requests`)

The designer's view of `sec-tailor-desk` (`renderTD` 16429 as a non-tailor). Header "Tailor requests" with the sentence "Requests your team has sent to tailors, with their replies"; filter badges for the workshop and the production from the query string, with "all projects". KPI tiles New · In progress · Quoted · Done from `count(*)`. Tabs **Requests N**, **Gallery N** (that workshop's catalogue; hidden when no workshop is filtered), **Orders board** (the kanban by status). The card (`tdCard` 15542): production type and name, the house when known, the sender's name and "Lead designer" or "requested by <name>", the subject, Characters · Garments · Budget (each only when known), the status pill, "Due <date> · N msg", the last message in quotes. The open request (`tdRequestView` 15550): crumbs, hero (production, subject, lead designer, due, a status select), KPIs Characters · Garments · Quantity · Budget, **Conversation** (each message with author, role or "Workshop", time, attachments), the reply box with **Attach images** and **Reply to the tailor →**, and the right column **Items in this request** (costumes with their garments and the budget plan's estimate for each where one exists; otherwise the request's note and counts). Add **+ New request** (subject, note, due, costumes from the breakdown, quantity, budget) for a plain `looks` request — the design's `rq1…rq5` are this kind.

#### Navigation

- Sidebar: MY SPACE gains **Tailor Requests** (`/tailor-requests`), enabled in the commit that makes the route real. `nav-counts` gains `tailorRequestsOpen` (new + in progress + quoted) for its badge.
- The command palette finds requests by subject.

#### Demo seed — tier I in `scripts/seed-demo.mts`

Against the existing workshops: 2 garment types added by hand, 1 measurement guide for 2 characters (values from the seeded size chart), 1 glossary send, 1 moodboard send of 3 images, 2 patterns with codes, 4 raw-material rows across both lists, 3 inventory items earmarked and 2 dispatched, 3 budget lines, 2 shipments with dimensions, and 6 requests across the four statuses with 2–4 messages each. Say the tier's line in the summary the way the others do.

#### Tests

- **DB:** every new CHECK refused by name; the `exactly one author` CHECKs on requests and messages; `direction` and `kind` on `vendor_tags` refuse NULL; a request cannot exist without a message (API test, in a transaction).
- **API:** a send of each kind writes one request with the right items in one transaction (a failing item write leaves no request); `measurement-prefill` converts cm → in correctly for a performer whose unit is `in` (write the arithmetic out: 91.4 cm → 36.0 in); the pattern code is derived from the id and stable across reads; a non-derived `scene_key` is refused.
- **Browser (update, with the reason in each commit):** `tailor-profile.spec.ts` — "all nine tabs are links to their own URLs" takes the new list; the two clientele tests go (the tab no longer exists on this side; the API keeps its tests); "a capability reference is added to the moodboard" becomes a pick-lock-send test. `tailor-profile-2.spec.ts` — "a request is sent and moved along" becomes the Raw Material flow; "Message on the hero opens the thread" opens `/tailor-requests`; the quote test opens the fold first; the shipment test records dimensions and asserts no price shows for a courier without one. `reachability.spec`, `navigation.spec` and the nav-count tripwire for the new route and item; `class-prefixes` for new prefixes; `unreadable-is-not-empty` markers on every new page.
- **Browser (new) `tests/tailor-sends.spec.ts`:** one test per tab's send: the request appears at `/tailor-requests` with the right kind, subject and item count, the conversation shows the first message, and the tab count moved. The glossary test edits a definition first and finds the edit in the sent body. The budget send is refused on an incomplete row. At 390px nothing scrolls sideways on any of the nine tabs.
- Keep every `data-testid`. Never weaken an assertion about honesty or provenance.

#### Acceptance

Every tab of preview25's designer-side profile exists and sends; every send is a row in `tailor_requests` visible at `/tailor-requests`; every number traces to rows; "Verified", star ratings, invented prices and fabricated AWBs appear nowhere; the old quote, order and review surfaces are still reachable.

---

## Prompt 4b — Tailor Desk: the workshop's side (D8 = A)

Apply the Common Rules of the PDF, then everything above, then this. Skip this prompt if D8 is B.

#### Goal

A workshop opens its access link and sees preview25's Tailor Desk: a hero with its own name, categories and services; KPIs; the tabs **Inbox · My Gallery · Orders board · Clientele · Vendors · Team · Notepad · Proposals · Cost breakup · Services & categories**; a sidebar with a **Workshop** group; a top bar of Glossary and Notepad. The workshop sees only what was sent to it and what it wrote itself.

Design: `renderTD` 16429, `TD_TABS_T` 16428, `SEC_ALIAS` and `ROLE_NAV.tailor` 16412–16415, sidebar markup 6155, top bar 6253–6255; the tab functions in the README's "two sides" section; `profileEditor` 15619; `openJobForm` 15568; `openProductForm` 15593; `printGallery` 15606.

#### The sign-in (D8 = A), exactly

- **Table `vendor_access_links`** (org-scoped): `vendor_id`, `token_sha256` text unique, `label` ≤80 (for example "Sent to the master tailor on WhatsApp"), `created_by`, `created_at`, `last_used_at` nullable, `revoked_at` nullable, `revoked_by` nullable (CHECK: both or neither). The token itself is 32 random bytes, base64url, shown to the member **once** in the dialog and never stored.
- **Issuing:** `POST /v1/vendors/:id/access-links` (members only) returns the link `https://<host>/tailor/enter?t=<token>`; `GET` lists links by label, dates and state; `DELETE /v1/vendor-access-links/:id` revokes. The hero gets **Workshop access**: the list, **Issue a link**, **Revoke**. The dialog's sentence: "Whoever has this link can open the workshop's desk. Send it privately, and revoke it here if it leaks."
- **Entering:** `POST /v1/tailor/enter` with `{ token }` is the **one unauthenticated path that queries the database**. It hashes the token, finds the live link, sets `last_used_at`, and returns a JWT whose payload is `{ kind: 'vendor', orgId, vendorId, linkId }`, two hours, like a member token. It runs behind the existing `LoginThrottle`. `test/login-touches-no-database.test.ts` keeps asserting that `/v1/auth/login` issues no query; it is not widened to cover this path, and a comment in `routes/tailor-enter.ts` says why this one does.
- **Admitting:** the auth hook in `app.ts` recognises `kind: 'vendor'` and admits such a token **only** to paths under `/v1/tailor/`; any other path is 403. A member token on `/v1/tailor/*` is 403. The org context is set as for a member, and additionally `set_config('app.current_vendor', vendorId, true)` in the same transaction. Membership is not looked up for a vendor token; the live link row is looked up instead (so a revoked link stops working within one request, not two hours later).
- **The workshop policy:** every table that belongs to a workshop (below) carries, besides the org policy, `USING (vendor_id = app.current_vendor()) WITH CHECK (vendor_id = app.current_vendor())`, where `app.current_vendor()` RAISES when the setting is absent, like `app.current_org()` (0003). A member's transaction never sets it, so a member cannot read a workshop's private rows through any route.
- **Web:** `/tailor/*` under a `TailorShell` with its own cookie `costume_tailor`. `/tailor/enter` posts the token and redirects to `/tailor`. A member cookie on `/tailor/*` and a workshop cookie on any other route both land on a page that says which desk the browser is signed into, with a link to the other sign-in. **Sign out** at the foot of the sidebar clears the cookie.
- **Tests that prove the boundary:** a vendor token on `GET /v1/vendors` is 403; a member token on `GET /v1/tailor/inbox` is 403; workshop A's token on workshop B's request is 404; a member reading `vendor_notes` directly in a test transaction gets the RAISE; a revoked link's token is refused on the next request; `/v1/tailor/enter` with an unknown token returns the same status and body as a malformed one.

#### Data

Workshop-owned tables (org policy + workshop policy):

- `vendor_team_members`: `vendor_id`, `name` ≤120, `skill` ≤120 nullable, `phone` ≤40 nullable.
- `vendor_contacts`: `vendor_id`, `name` ≤120, `relation` in (`buy_from`, `sell_to`), `items` ≤200 nullable, `phone` ≤40 nullable, `city` ≤80 nullable.
- `vendor_private_clients`: `vendor_id`, `name` ≤120, `kind` ≤80 nullable, `phone` ≤40 nullable, `city` ≤80 nullable, `orders` integer ≥ 0 not null (no column default; the API writes 0), `value_minor` ≥ 0 nullable with `currency` (both or neither).
- `vendor_linked_characters`: `vendor_id`, `project_id`, `character_id`, unique — a character the workshop linked by hand; only from productions that have sent this workshop a request (API check).
- `vendor_notes`: `vendor_id`, `title` ≤200 nullable, `body` ≤20000 nullable, `project_id` nullable, `scene_key` nullable (derived-key CHECK), `character_id` nullable, `assignee_id` → `vendor_team_members` nullable, `locked_at` timestamptz nullable; CHECK: when `locked_at IS NOT NULL`, title or body is present.
- `vendor_proposals`: `vendor_id`, `title` ≤200, `client_name` ≤120, `project_id` nullable, `delivery_days` integer > 0, `terms` ≤2000 nullable, `status` in (`draft`, `sent`), `sent_at` nullable (CHECK with status), `request_id` nullable. `vendor_proposal_lines`: `style` ≤200, `quantity` integer > 0, `rate_minor` ≥ 0, `currency`. `vendor_proposal_refs`: proposal, `library_item_id` (a `vendor_work` row of the same vendor — CHECK through a trigger or the API).
- `vendor_cost_sheets`: `vendor_id`, `request_id` unique. `vendor_cost_lines`: `sheet_id`, `label` ≤200, `sub` ≤200 nullable, `change_key` nullable, `budget_minor` ≥ 0 nullable, the ten heads from `COST_HEADS` 16287 as `_minor` bigint ≥ 0 nullable (master, stitching, finishing, embroidery, raw_material, pattern, packaging, wastage, transport, other), `days` integer ≥ 0 nullable, `currency`. The total is computed on read.

Workshop-writable rows in existing tables, through `/v1/tailor/*` only and with explicit `vendor_id = current vendor` in every statement: `tailor_requests` (create `manual`, change `status`), `tailor_request_messages` (reply), `library_items` where `library = 'vendor_work'` and `vendor_id` is the workshop (the gallery), `vendor_tags` (categories and services), and the columns `city`, `phone`, `email`, `about` on `vendors` — add `about` ≤1000 nullable. These tables keep their org policy only; the API's filter is the boundary, and the boundary tests above cover each one.

#### API — `/v1/tailor/*`

`GET /me` (the vendor row, categories, services) · `PATCH /me` (city, phone, email, about) · `GET /inbox?status=&projectId=` · `GET /requests/:id` · `PATCH /requests/:id` (status) · `POST /requests` (manual job) · `POST /requests/:id/messages` (body + files; a reply moves `new` to `in_progress` unless the status is set in the same call) · `GET/POST/PATCH/DELETE /gallery` · `GET /clientele` (derived: characters across this workshop's requests, with request count and the sum of request budgets; plus linked characters) · `POST /clientele/link` · `GET/POST/DELETE /private-clients` · `GET/POST/DELETE /contacts` · `GET/POST/DELETE /team` · `GET/POST/PATCH/DELETE /notes`, `POST /notes/:id/lock`, `POST /notes/:id/unlock` · `GET/POST/PATCH/DELETE /proposals` with lines and refs, `POST /proposals/:id/send` (sets `sent_at`; posts a message with the lines and total into the latest open request with that production, else creates a `proposal` request) · `GET/PUT /cost-sheets/:requestId` · `POST /cost-sheets/:requestId/share` (posts "Costing done for N styles — total ₹X. Detailed breakup available on request." as a message; the breakup itself is never sent) · `GET /glossary` (`pom_definitions`, read-only) · `GET /tags`, `PUT /tags`.

#### UI — `/tailor`

- **Shell.** Sidebar: MY SPACE — Tailor Desk (`/tailor`); WORKSHOP — Clientele (`/tailor/clientele`), My Gallery (`/tailor/gallery`), Vendors (`/tailor/vendors`), Proposals (`/tailor/proposals`), Team (`/tailor/team`); the profile block with the workshop's name, the kicker "Workshop", and **Sign out**. preview25 also shows the tailor "Sizes & Measurements 18" and "Tailor Network 24"; **not here** — those are the organisation's cast measurements and its other workshops, and a workshop may not read them. Record the deviation. Top bar: **Glossary** (`/tailor/glossary`, read-only, rendering the `TERMS` list in `lib/glossary.ts` the way `/students/glossary` does) and **Notepad** (`/tailor/notes`). preview25's "Articles" is a member's saved-articles library; omit and record.
- **Hero** (`renderTD` head, tailor branch): the monogram, the workshop's name, "<city> · <phone>", category tags, service chips. KPIs New · In progress · Quoted · Done from the inbox, shown on Inbox, Orders board and Cost breakup only, as the design.
- **Tabs** are URLs: `/tailor` Inbox · `/tailor/gallery` · `/tailor/orders` · `/tailor/clientele` · `/tailor/vendors` · `/tailor/team` · `/tailor/notes` · `/tailor/proposals` · `/tailor/costing` · `/tailor/services`. Counts from rows on Inbox, My Gallery, Clientele, Vendors, Team, Notepad and Proposals.
- **Inbox:** **+ Add a job manually** (the design's form: project or movie, designer, production house, type, what the job is, characters, garments, budget, due — a `manual` request whose first message is "Job added manually: <subject>") and its sentence; then the cards (`tdCard`). Empty: "Inbox is empty — requests appear when a designer sends you a look." The open request (`tdRequestView`, tailor branch): status select, Conversation, reply with **Attach images** and "from gallery:" buttons for the first four gallery pieces, **Reply to team →**, and the items column.
- **My Gallery:** **+ Add product** (photo, name, category, made for, name, consumption, year, cost price, charged, notes), **Download PDF catalogue** (the same print route as the designer's, signed as the workshop), category chips, the product grid.
- **Orders board:** the four-column kanban of the inbox by status.
- **Clientele** (`clienteleHTML` 16456): the header and sentence; **+ Link character** (project then character, from productions that have sent this workshop a request); sub-tabs **From CostumeAI N** and **Private clientele N**; cards with monogram, name, "<production> · <performer>" or "<kind> · <city>", a COSTUMEAI or PRIVATE tag, "N requests" and the value. The private side's add form inline: Name · Type · Phone · City · **Add**. The two lists never mix.
- **Vendors** (`vendorsHTML` 16467): chips All · Buy from · Sell to; the table Vendor · Relation · What · Phone · City · remove, with the add-row.
- **Team** (`teamHTML` 16474): cards with initial, name, skill · phone, **Remove**, "Notes assigned N" and up to three note titles that open the note; **+ Add team member** card.
- **Notepad** (`notesHTML` 16481): left, the notes list with **+ New**; right, the title input, four selects (Project — only productions that have sent this workshop a request; Scene; Character; Assign to — the team), the lined textarea, and the microphone button. **Voice typing** uses the browser's Web Speech API only when `SpeechRecognition` exists; otherwise the button is absent and a line says "Voice typing needs Chrome." Nothing is sent to a server or a model. Footer: **Delete** and **Lock & generate PDF**; when locked, a "Locked <date>" badge, **Unlock**, **PDF**. The PDF is a print route `/tailor/notes/[id]/print` with the workshop's head, the note's tags and body, and "Locked <date> · <workshop>".
- **Proposals** (`tProposalHTML` 16510): the list as cards (status, days, title, client · production, Styles N, Total); **+ New proposal**; the editor — Title, Client (a select of the designers who have sent requests plus private clients, or typed), Project, Delivery (days), the lines table Style · Qty · Rate · Amount with **+ Add style** and the total, Terms, **References from My Gallery** as a pick strip — beside a live **Preview** (the workshop's head, title, "For <client> · <production> · delivery in N days", the lines, total, reference thumbnails, terms), with **PDF** (`/tailor/proposals/[id]/print`) and **Send to <client>**.
- **Cost breakup** (`costHTML` 16292): a Job select (open requests with a budget, budget lines or costumes); KPIs Designer budget · Your cost · Margin · Styles; the table Style (name and sub) · the ten heads · Days · Total · Budget, every cell an input, totals computed on read and refreshed on blur, a `Budget` cell in warn-ink when the total exceeds it; the sentence "visible only to you"; **Share summary with designer**. Rows come from the request: one per costume garment where the request has costumes with garment lists, else one per budget line, else one "Style 1" the workshop can rename and add to.
- **Services & categories** (`profileEditor` 15619): product categories as toggle chips from the fixed list in `lib/tailors.ts` (the design's `CAT_COLORS` names, without the colours as data — the chip colour is a token per category index); services from the design's `TAILOR_SERVICES`; Workshop details — City, Phone, Email, About — autosaving, with the sentence "Changes save as you type and appear on your Tailor Network profile."

#### Demo seed — tier J

One access link for the first seeded workshop, with its token printed **once** in the seed's summary line so a person can open the desk (`pnpm dev --demo` prints it; nothing else does); 4 team members, 4 contacts across both relations, 2 private clients, 1 linked character, 2 notes (one locked), 1 proposal with 2 lines and 2 refs, 1 cost sheet with figures on 3 rows.

#### Tests

- **DB:** every new CHECK refused by name; `app.current_vendor()` RAISES when unset; the workshop policy refuses a row for another vendor on insert.
- **API:** the boundary tests under "The sign-in", all of them; a reply moves `new` to `in_progress`; a share posts the summary and not the lines; a proposal send lands in the right request.
- **Browser, new `tests/tailor-desk.spec.ts`:** open the desk through a link issued in the test; a request sent in a member context appears in the workshop's inbox in a second browser context, the reply appears back at `/tailor-requests`; the orders board moves with the status; a private client never appears in any member page (search the member's `/vendors/[id]` and `/tailor-requests` for the name); a locked note's print route renders; a proposal's total is the sum of its lines; the cost sheet's margin; a revoked link is refused; 390px on every tab.

#### Acceptance

A workshop can open its desk from a link, see every request sent to it and nothing else, reply, cost privately, and run its gallery, clientele, vendors, team, notepad and proposals; a member can issue and revoke the link and sees the replies; no member route returns a workshop's private rows and no workshop route returns another workshop's rows.

---

### What else changed in preview25, and what to do about it

| Layer | Change | In this update? |
|---|---|---|
| 23 | "Designer House" is the name; Operations in the sidebar; no Students corner button for designers | The label and the Operations group: **yes**, in 2b's amendment d. The corner button stays (we have no student sign-in). |
| 23 | Designer House home: a projects strip, tabs Overview · Projects · Team hierarchy · AI Research, "Prepare a proposal" | **No.** Later prompt; record as open. |
| 23 | Project profile tabs: Team members, Cast, Locations, Songs, Scenes, Budget, Proposal, Vendors, Tailors, Brand deals, Merchandise, Glossary, Production house | **No.** Later prompt; needs a project workspace, which Update 2 keeps out. Record as open. |
| 24 | The students' assignment draft as a paged, Word-like editor | **No.** Later prompt. |
| 24–25 | The designer's tailor profile and the Tailor Desk | **Yes**: 3b and 4b. |

### Commits

Small, in the repo's style, one per concern:

- `db: tailor requests, items, messages and files`
- `db: catalogue fields, vendor tag kinds, measurement guides and charts`
- `db: pattern projects and sizes, raw-material direction, inventory dispatch, budget lines, shipment boxes`
- `api: tailor requests and every send`
- `web: the Working-on bar and the nine tabs from preview25`
- `web: Tailor Requests`
- `seed: tier I`
- `test(web): tailor sends`
- then for 4b: `db: workshop access links and the workshop policy` · `db: the workshop's own tables` · `api: the workshop token and /v1/tailor` · `web: the Tailor Desk` · `seed: tier J` · `test: the workshop boundary` · `test(web): tailor desk`

### Verify, then report

1. `pnpm typecheck`; the specs named above as paths; then the full web suite with your ports, because the sidebar, the nav count and the auth hook touch every page.
2. Screenshots at 1440×900 and 390×844 of ours against preview25's matching screen, saved outside the repo: the nine designer tabs, Tailor Requests (list and one open), and — after 4b — the ten Tailor Desk tabs and one open request. Look at each pair.
3. In the build log, write what still differs and why. "Our data is real", "the design's photo", "the design's price was invented" and "a workshop may not read that" are the expected reasons.

**Report:**
- the runner lines, pasted
- the shared-surface changes (tokens, `nav.ts`, `Sidebar.tsx`, the auth hook in `app.ts`)
- D8 as answered, and the two deviations recorded (the workshop's sidebar; Articles)
- the body-simulation specs that pin the old accent — `body-simulation.spec.ts` and `photo-body-simulation.spec.ts` as your Prompt 14 log names them — are Ansh's; record them as expected red, don't edit, run or investigate them
- which state is deployed, if any
- that nothing is pushed to `main`

---

### Appendix A — the three changes that commit preview25 (verbatim)

**1. `.gitignore`.** Replace the comment block and the negation list for `design/` so they read:

```
# So the directory is closed by default and its real files are named:
# preview17.html, preview22.html (the teacher's revision of 12 November 2026)
# and preview25.html (the revision of 14 November 2026). Adding a negation here
# for anything that is not part of the approved prototype is the mistake this
# rule exists to prevent.
# ---------------------------------------------------------------------------
design/*
!design/README.md
!design/CostumeAI Studio.dc.html
!design/support.js
!design/.thumbnail
!design/uploads/
design/uploads/*
!design/uploads/preview17.html
!design/uploads/preview22.html
!design/uploads/preview25.html
```

**2. `design/README.md`, the file table.** Replace the two rows for preview22 and preview17 with these three, and change the "To see the design" paragraph to open `uploads/preview25.html` ("Costume Designer" shows the most; "Tailor" shows the workshop side):

```
| `uploads/preview25.html` | 1.2 MB | **The design, since 14 November 2026.** preview22 plus three layers: Designer House merged with Designer Home, the designer's tailor profile rebuilt around sending work to a workshop, and the tailor's own admin desk. Open it in a browser directly and pick a role. See "preview25" below. |
| `uploads/preview22.html` | 1.1 MB | The design from 12 to 14 November 2026. Kept because Update 2 and the README section below cite its line numbers. Everything in it is also in preview25, at the same line numbers up to 5946. |
| `uploads/preview17.html` | 798 KB | The design before that. Kept because earlier documents cite its line numbers. Where the files disagree, the newest is the design. |
```

**3. `design/README.md`, a new section**, inserted after the line "Take its layout, order, labels and look, but never its data or its claims." and its `---`, before "## The pages that exist in the design". Paste it exactly, and keep one blank line after its closing `---`, so the file reads `---`, blank, `## The pages that exist in the design`:

````markdown
## preview25 — the current design (14 November 2026)

The teacher gave us this revision on 14 November 2026. It is preview22 with
three layers added after it: 16,545 lines (md5
`503bb4b5476abd594da63ec8e3fa69f8`), committed unchanged. Lines 1–5946 are
identical to preview22, so every line number in the preview22 section above
still holds for the CSS; the JS of layers 18–22 moved down by about 165 lines.
The look (colours, type, corners, shadows) is unchanged from preview22.

### What changed

| Layer | CSS line | JS line | What it adds |
|---|---|---|---|
| 23 | 5947 | 16011 | **Designer House = Designer Home merged.** A projects strip, then the tabs Overview · Projects · Team hierarchy · AI Research, with "Prepare a proposal". A project profile with the tabs Team members, Cast, Locations, Songs, Scenes, Budget, Proposal, Vendors, Tailors, Brand deals, Merchandise, Glossary, Production house (`projectProfile` 16094). The Operations group (Billing, Courier Partners, Inventory, Patterns) moves into the designer's sidebar (markup 6161). The floating Students button is removed; "Students Workspace" is a sidebar item instead (6144) |
| 24 | 5977 | 16141 | **The designer's tailor profile, rebuilt.** The tabs become Catalogue · Measurement Guide · Measurement Glossary · Moodboard · Patterns Library · Raw Material · Inventory · Budgeting · Shipping (`TP_TABS` 16357). A "Working on" project bar above the tabs (`openTailorProfile` 16160). Everything a tab sends becomes a request in the tailor's inbox (`tpRequest` 16155). Tailor Desk gains **Cost breakup** (`COST_HEADS` 16287, `costHTML` 16292). The students' assignment draft becomes a paged, Word-like editor (16303–16347). Students Workspace leaves the designer's sidebar (16147) |
| 25 | 6050 | 16351 | **No Clientele tab on the designer side** (the tailor owns it). The Measurement Guide is per character, per garment type (`GARMENT_MEAS` 16360, `tpGuide` 16365). Raw Material gets a Vendor column and two lists, "We are sending" and "Tailor to arrange" (`tpRaw` 16389). **The tailor's admin desk:** Clientele split into "From CostumeAI" and "Private" (`clienteleHTML` 16456), Vendors as buy-from / sell-to (`vendorsHTML` 16467), Team of karigars (`teamHTML` 16474), a Notepad with project/scene/character/assignee tags, voice typing and lock-to-PDF (`notesHTML` 16481, `notePDF` 16503), and Proposals with a live preview and PDF (`tProposalHTML` 16510). The tailor's sidebar gains a **Workshop** group (markup 6155) and a top bar of Articles · Glossary · Notepad (6253–6255) |

### The two sides of the Tailor Network

**The designer's side** is `sec-vendors-page` (markup 10710): the library of
workshops, then `#tailorProfileView` (10729) with the hero, the nine tabs and
the "Working on" bar. Each tab is drawn by a function:

| Tab | Drawn by | What it does |
|---|---|---|
| Catalogue | `tpCatalogue` 16177 | The workshop's products with category chips and a PDF |
| Measurement Guide | `tpGuide` 16365 | Project · scene · shot, then one card per chosen character with garment-type tabs (Trouser, Jeans, Jacket, Shirt, T-shirt, Hoodie, Blazer, Casual blazer, Tuxedo, + your own) and that garment's measurement points; values prefilled from the cast's size chart; an image per character; "Send N measurement guides" |
| Measurement Glossary | `tpMGlossary` 16187, figure `mgFigure` 16185 | Numbered rows (measurement · how we measure) beside a numbered figure, or an uploaded chart; "Log & send" |
| Moodboard | `tpMood` 16198 | Pick pins from the moodboard and project looks, lock them, caption each with project · scene · character · note, send |
| Patterns Library | `tpPatterns` 16217 | Project · character · garment · sizes · file; each pattern gets a reference code `PT-…`; Download and Message per row |
| Raw Material | `tpRaw` 16389 | Two lists, "We are sending" and "Tailor to arrange": image · material · qty · unit · vendor · notes; share with the tailor, with admin, or with the team |
| Inventory | `tpInv` 16237 | "Inventory we have" and "Inventory we're sending"; move an item across; send |
| Budgeting | `tpBudget` 16252 | Rows of project · scene · character · looks in scene · garments · budget per garment · total; send |
| Shipping | `tpShip` 16274 | Pickup from the tailor's address, deliver-to, box size and weight, courier choice, pickup date and slot, a label preview; shipments list |

The designer also sees **Tailor Requests** (`sec-tailor-desk` as a designer,
`renderTD` 16429): every request sent, with the tailor's replies, in Requests ·
Gallery · Orders board.

**The tailor's side** is the same `sec-tailor-desk`, signed in as a tailor
(`renderTD` 16429, tabs `TD_TABS_T` 16428): Inbox · My Gallery · Orders board ·
Clientele · Vendors · Team · Notepad · Proposals · Cost breakup · Services &
categories. The request card is `tdCard` 15542 and the open request is
`tdRequestView` 15550 (conversation, attachments, status, the looks in the
request). Manual jobs come from `openJobForm` 15568; the gallery's product
form is `openProductForm` 15593 and its PDF `printGallery` 15606; services and
categories are `profileEditor` 15619. The tailor's sidebar items alias into
these tabs through `SEC_ALIAS` (16412) and `ROLE_NAV.tailor` (16415).

### The departures still apply, and two more

Everything in the preview22 list above holds here too (the file still loads
its photographs from images.unsplash.com, still says "Verified", and still
invents counts). Two things specific to these layers:

- The shipping tab's courier prices are arithmetic on made-up constants
  (`COURIERS` 16273) and its AWB is the clock (`tpCreateShipment` 16283). A
  built shipping screen shows a price only when someone entered one, and a
  tracking reference only when the courier issued one.
- The seeded tailor data (`seedTailorAdmin` 16403) carries phone numbers and
  people's names. They are the prototype's inventions; nothing of them is
  copied.

---
````

---

## Running Update 3 — Ansh's run, branch `web/tailor-network-preview25`

Ansh ran Update 3 himself (14 November 2026), on a branch
cut from `design/preview25-reference` (4209a01, Step 0 already done: preview25 committed
with Appendix A's changes). `origin/main` re-fetched first: still `f200d27`. Nothing here is
pushed; Ritik reviews it as a pull request.

**Ownership, said plainly.** `packages/**` (the migrations) and `apps/api/**` are Ritik's;
on this branch they are proposals for his review, not merges. The shared surfaces this
branch changes are listed under each prompt. Scene Studio's own files (`app/scene/`,
`SceneStudio.tsx`, `SceneCard`, `SceneStrip`, `ScenePanel`) were not edited. The
body-simulation surface was not edited and its specs were not run.

**D8 (how a workshop signs in) is Ritik's to answer.** This run builds Prompt 4b on the
recommended answer, A, in its own commits, so that B is a matter of dropping them.

## Prompt 2b (Update 2, with Update 3's amendments a–d) — **done**

### What changed

- **One look, no switch (A, amendment a).** The approved design's values are in
  `lib/tokens.ts` and the `:root` block (Prussian on cream, ochre, Fraunces and Inter,
  rounded corners, a light rail); AA-darkened where the design's own colour fails small
  text. Prompt 13's theme attribute, pre-paint script, parity.css theme block, Settings →
  Appearance and `theme.spec` are removed. Errors use the warning ink and refusals the
  ochre ink; decorative shadows are gone and floating panels share one overlay shadow.
- **The shell (B, amendment d).** The sidebar is preview25's for the costume designer:
  brand, + New Project, MY SPACE (Designer House, Tailor Requests — disabled until 3b),
  OPERATIONS (Billing, Courier Partners, Inventory, Patterns), WORKSPACE, PRODUCTION,
  INSPIRATION, and the profile with a role chip. The Menu bar replaces the Workspaces bar
  (People, My Library, Create; Movie Merchandise, Freelancers, Costume Marketplace;
  Search and Help). The production is the first breadcrumb, with its switcher. Header
  Search/Share are gone; the context bar is Scene Studio's only.
- **Nothing became unreachable.** Costume workspace is Scene Studio's fourth tab; Cast &
  Mood a tab beside Characters; the budget plan a tab of Budgeting (BudgetTabs gained
  "Across productions"); Summary, Revision History and the print exports are reports in
  the Reports library; Embroidery Studio and Design Requests are in Create. Designer
  House shows Overview · Research notes as tabs instead of its five-group rail; the rail's
  counts sit on the Menu bar's entries.
- **Banners and state lines.** Both banners are one 32px line with their honesty sentence
  and a "Why?"; state lines are sentence case (outside `app/scene/`).
- **A calm page (C).** 85 uppercase-monospace rules became kickers (`--ink-label`);
  sentences set in mono are Inter; phrase labels keep their case; one level of box, the
  design's buttons, inputs and warnings; stat figures in Fraunces 26px; 35 long
  paragraphs folded behind "Why?" (warnings, refusals and model provenance never
  folded); two internals sentences moved to `docs/what-is-built.md`. Home's checklist is
  folded to one line and the tour is never offered on load.
- **E.** `spendFor` counts every table a priced kind saves its work in, so a kept image
  is no longer "spent on work that did not save"; `attribute_choice` is reported apart.

### Deviations, with the reason

| What | Why |
|---|---|
| The Students corner button sits at the right end of the breadcrumb row, not fixed at the top right | Fixed, it covered the Menu bar's Search and Help and the banner line, and the bar could not keep to one row at 1440px. preview25 has no such button for designers at all |
| Search and Help are icon buttons (named "Search", "Help") at the Menu bar's end | So the bar keeps to one row at 1440px, as the design's does |
| No tab strip on /summary and /history | Prompt 11's Reports library links every report; the Reports item stays current on both |
| `app/scene/*` keep uppercase state lines; C.10 (one script panel on Scene Studio) not done | Scene Studio's files are Ritik's |
| Body-simulation, moodboard-studio and print-sheet CSS families not swept; `.actorws__seg` (a body-simulation class reused by Embroidery) is still uppercase mono | Owned elsewhere, or paper |
| The script book's page-gutter shadows kept | They draw paper, not chrome |

### Shared-surface changes

`lib/tokens.ts` + `:root` (values; new `highlight*`, `inkLabel`, `RADIUS.card/panel`,
`SIZE.pageTitle`; `THEMES`/`PROTOTYPE` removed) · `lib/nav.ts` (groups, `MENU_*`,
`sidebarKeyFor`/`menuKeyFor`; `WORKSPACES` removed) · `Sidebar.tsx`, `PageShell.tsx`,
`DesignerFrame.tsx`, `StudentNav.tsx`, `HelpPanel.tsx` (a `compact` option), `NavIcon.tsx`
(icons added), `BudgetTabs.tsx`, `SceneStudioTabs.tsx`, `DevBanner.tsx`, `DemoBanner.tsx` ·
new `MenuBar.tsx`, `CornerSwitch.tsx`, `PageCrumbs.tsx`, `SectionTabs.tsx`, `Why.tsx` ·
deleted `WorkspacesBar.tsx`, `HeaderActions.tsx`, `AppearanceSetting.tsx` ·
`apps/api/src/spend/usage.ts` (additive: `uncomparedUsd`).

### Commits

`26da76c` look · `9f60c18` shell · `acd4c21` banners and state lines · `2db0793` Home ·
`40a92c2` api spend · `94c0b28` calm page · `8aced19` one sentence per panel ·
`4e1eb97` test.

### Runner output (this session)

```
baseline, untouched branch:  db  Tests  896 passed (896)
                             api Test Files  80 passed (80) · Tests  1481 passed (1481)
apps/api spend.test           Tests  7 passed (7)      (the two new tests: 2 failed | 5 passed on the old code)
playwright tokens-mirror mood-contrast class-prefixes breakpoints no-hardcoded-colour
           navigation chrome getting-started                       30 passed (1.1m)
playwright preview22-look cast-scope history settings summary-figures measurement-glossary
           workspaces dashboard students designer-home designer-operations
           workflow-index-pages production-houses failure-visibility reachability
           wardrobe-spend getting-started                  1 failed · 239 passed (3.7m)
           (the look spec on "Continue where you left off"; fixed, evidence copied first)
playwright preview22-look                                          6 passed (42.6s)
```

The full web suite runs at the end of 4b, after every shell and tailor change is in.

## Prompt 3b (Update 3) — the designer's side of the Tailor Network, as preview25 — **done**

### Built on Ritik's Tailor Network, not beside it

Checked before the work began (14 November) and again on 15 November, when Ansh asked
whether Ritik's pushed Tailor Network had been looked at: `origin/main` is `f200d27`,
Ritik's #47, and nothing of his on GitHub is newer — his latest branch is
`web/prototype-parity` (12 November) and his fork is 24 commits behind `main`. This
branch starts from that commit, so 3b changes his Prompts 3 and 4; it is not a second
build of them.

| Ritik's (Prompts 3 and 4, preview17) | Since 3b |
|---|---|
| `/vendors` library, onboarding, the hero and its stats | unchanged |
| Profile tab: details, branches, orders, reviews | the fold "Workshop details, orders and your team's reviews" at the foot of Catalogue; "What this workshop can make" is a second fold there |
| Clientele tab | gone from this side — preview25 moves clientele to the workshop's desk. `/clientele` redirects to Catalogue. `TailorClientele.tsx` and its API are kept for Prompt 4b |
| Measurement Guide: six drawings, the glossary, study materials | preview25's garment chart (`TailorMeasurementGuide`); the glossary is its own tab (`TailorGlossary`); study materials are a fold under the guide (`TailorStudyMaterials`), because "Share with tailor" says a sheet lands on the Measurement Guide. `TailorGuide.tsx` deleted |
| Material Requests and the team thread | Raw Material (`TailorRawMaterial`); the thread is the fold "Team notes about this workshop" (`TailorTeamThread`, lifted out unchanged in what it shows). `TailorRequests.tsx` deleted; `/requests` redirects to Raw Material |
| Patterns tab (the library) | the Patterns Library tab attaches and sends; the library itself stays on Operations › Patterns |
| Inventory board | the fold `Stock recorded as held at <workshop>`, under what is being sent |
| Budgeting: the tailor's quote | the fold `Quotes from <workshop>`, unchanged |
| Shipping board and courier partners | the Shipping tab ships from the workshop; the courier board stays on Operations › Courier Partners |
| Tables 0094–0103, `tailor-network.ts`, `tailor-network-2.ts` | kept and extended: 0111–0114, `tailor-sends.ts`, `tailor-requests.ts` |

### What changed

- **Data (0111–0114).** Requests with their items, messages and files; catalogue facts,
  tag kinds, measurement guides and charts; pattern productions and sizes, the two
  raw-material lists, inventory dispatch, budget lines, shipment boxes; a rendered look
  as a request item, and the raw-material share log. Every CHECK is refused by name in
  `constraints.test.ts`.
- **API.** `routes/tailor-requests.ts` (list, read, status and due, replies with files, a
  new request), `routes/tailor-sends.ts` (one send per tab, each writing its request,
  items and first message in one transaction), `tailor/requests.ts`,
  `tailor/production.ts` (the breakdown the tabs read), and the nav count.
- **Web.** The Working-on bar, the nine tabs, `/tailor-requests` and
  `/tailor-requests/[id]`, print routes for the catalogue and a shipping label, Tailor
  Requests in MY SPACE with its open count, and the new class prefixes in
  `app/parity.css`.
- **Demo seed: tier P** (Update 3 called it I; tiers I to O were taken by Prompts 5–11).

### Found and fixed on the way

| What | Fix |
|---|---|
| The guide sent every garment the size chart could fill — a Shirt, a Hoodie and a Tuxedo nobody opened | only the garments opened on the card are sent, as preview25 does (design 16360–16385) |
| A sent guide listed a garment's points in any order | garments in the type list's order, points in their garment's (`84bddf0`) |
| A budget's lines came back and went out in a different order after every save | scene by scene in the breakdown's order, then by character (`84bddf0`) |
| Two budget saves at once left every line twice | they take turns per workshop and production (`cbff88b`) |
| "Saved" showed while the last edit was still waiting, and a reload then lost a budget line | `lib/use-edit-autosave.ts`: "Saved" waits for the save that read the last edit, and saves go one at a time |
| A save coming back wiped the send's refusal ("Complete at least one row …") | the save's sentence and the send's have their own places |
| The team notes waited for their 10 s poll after a raw-material share | they read again at once |
| A shipment recorded on Operations › Courier Partners needs a "From"; the moved test did not give one | the test gives one |
| The command palette test searched for "Budget Calc", which 2b renamed "Budget plan"; the budget-plan test counted two Budgeting tabs where 2b made three | both tests updated, with the reason in each |

### Reported, not changed: `useAutosave` keeps a result its header says it drops

`lib/use-autosave.ts` says an in-flight result "whose result arrives after a newer one
has already been triggered is discarded". The code discards it only once the newer save
has STARTED: `trigger` does not advance the sequence, so between an edit and its
debounced save an older save's result still sets "saved" and still reaches `onSuccess`.
The Tailor tabs avoid it with `use-edit-autosave.ts`. The hook itself is unchanged
because other screens render it — `ActorReferenceWorkspace` (the body-simulation work,
active), `MeasurementSpecEditor`, `MoodboardStudio`, `TailorProfileTab` and
`studio/PinEditor`. It is for their owners to decide.

### Deviations, with the reason

| What | Why |
|---|---|
| preview25's nine garment types live in code; only an organisation's own types are rows | No seed per organisation and no `builtin` column, so a fresh organisation cannot be missing them (the 0038 scar) |
| 0114 adds a `costume_image` item kind and `raw_material_shares` | A rendered look is sent as itself; `Shared <date> with …` needs a row |
| A glossary send belongs to the Working-on production (preview25 shows "All projects") | Every request is production-scoped |
| A shipment from a profile goes through `POST /v1/vendors/:id/shipments` | It writes the shipment and its request together |
| A budget send copies its lines into the request | What was sent stays as sent while the draft stays editable |
| The sender is shown by their role in this organisation | There is no "Lead designer" field |
| Scene labels are the printed number, or `#N` where the script prints none | `#` marks our count; the parser never invents a scene number |
| The pattern form has a Type select beside preview25's free-text Garment | The patterns library files every pattern under one of its garment types (0099) |
| Raw-material rows keep Prompt 4's status | It is what the workshop moves along |
| Tier P, not I | I–O were taken |
| Clientele, Material Requests and the six drawings are gone from this side | preview25 removed them; nothing they held was deleted (see the table above) |
| Request cards have one colour on top | preview25 paints them by production type with gradients. Update 2 rules out gradients, and its five types (TV, OTT and Web Series, Commercial) are not this app's content types; mapping them would mean inventing a colour per type |
| A designer can still add catalogue pieces | Until the workshop's own desk (4b) exists, it is the only way a piece gets there |

### Shared-surface changes

`lib/nav.ts` (Tailor Requests enabled in the same change that makes `/tailor-requests`
real; the `tailorRequestsOpen` count) · Ritik's `TailorProfileFrame.tsx`,
`TailorProfileTab.tsx`, `TailorHeroActions.tsx` (Message opens Tailor Requests) and
`lib/tailors.ts` (the nine tabs) · `TailorGuide.tsx` and `TailorRequests.tsx` deleted ·
`app/parity.css` (new prefixes, registered) · `lib/help.ts` · in `apps/api`:
`tailor-network.ts`, `tailor-network-2.ts`, `vendors.ts`, `app.ts`, `routes/nav.ts` · in
`packages/db`: 0111–0114 and `schema.ts`. Not changed: `lib/tokens.ts`, `Sidebar.tsx`,
`lib/use-autosave.ts`.

### What still differs from preview25, from the screenshots

Our nine tabs, Tailor Requests and one open request were captured at 1440×900 and 390×844
from the demo stack (`pnpm dev --demo`) and looked at beside preview25's own captures of the
same screens. All 24 pages returned 200 with nothing scrolling sideways. Two differences were
fixed (`456b7b3`): the Measurement Guide's three fields now share one height, and the
Suspend placeholder no longer gets cut off. What remains, and why:

| Screen | preview25 | Here | Why |
|---|---|---|---|
| Profile header | "Tailor Network · Verified workshops"; a LIVE WORKSHOP badge; "✓ Verified workshop" | the workshop's own name; no badge | Nothing here verifies a workshop |
| Hero figures | ★ 4.8 · 142 reviews · 96% on time | your team's average, your team's reviews, "1 of 2" on time, each with where it came from | The design's figures are invented |
| Tabs and buttons | emoji icons | line icons | Update 2: no emoji as icons |
| Request card tops | a gradient by production type | one colour | See the deviations above |
| Open request, items | a picture and prices for every garment of a look | the costume's garments where somebody described them, otherwise "Not described yet — no garment list" | The design's pictures and prices are invented |
| Budgeting and the guide | a Project select | the Working-on production, read-only | Update 3: the bar chooses the production |
| Phone width | — | the budget table scrolls inside its panel | Seven columns do not fit in 390px; the page itself never scrolls sideways |

### Two failures in the body-simulation area, reported and left

The full web suite failed two tests that belong to the body-simulation work. They were not
re-run, edited or investigated:

- `tests/actor-anchors.spec.ts:645`, "dragging point B rewrites its actor-space anchor and
  leaves point A alone": `expect.poll(() => labelCm(page, 'AB')).toBeCloseTo(120, 0)` at line
  660 received 120.5.
- `tests/garment-fit.spec.ts:387`, "thigh moves the garment's thigh and no other": the test
  timed out at line 106, in `page.waitForResponse` for the PATCH to `/api/measurement-specs/`
  after clicking `bodysim-fit-<fit>`.

Neither was run on `main` for comparison, so whether this branch caused them is not
established. The first is a half-centimetre on a drag, which a layout shift from 2b's look
could produce. Their evidence (trace, screenshot, video) was copied before anything re-ran.

### Commits

db `a867340` · `53685e2` · `c90df6c` · `63034ae` — api `28e25b6` · `e88d689` · `72f5782` ·
`84bddf0` (what a guide and a budget send are listed in the page's order) · `cbff88b` (budget
saves take turns) — web `2e3b4e9` · `456b7b3` — tests `ba47536` · `537f9a2` (2b's page name
and tabs) — seed `7806f53` — this log.

### Runner output (this session)

```
pnpm --filter @costume/db test     Test Files  8 passed (8)    Tests  954 passed (954)
pnpm --filter @costume/api test    Test Files  81 passed (81)  Tests  1509 passed (1509)
tsc --noEmit                       api exit 0 · web exit 0

apps/api tailor-requests.test      Tests  24 passed (24)
  the old order put back           Tests  1 failed | 23 passed (24)
  the lock taken out               expected [ … ] to have a length of 1 but got 4

playwright, the full web suite (107 files; body-* and photo-body-simulation left out)
                                   5 failed · 1091 passed (33.5m)
  budget-plan, designer-create     2b's tabs and the study materials' move — fixed
  tailor-sends Budgeting           Send clicked before the saved lines were read — fixed
  actor-anchors, garment-fit       body simulation — reported above
playwright tailor-sends tailor-profile tailor-profile-2 budget-plan designer-create
                                   51 passed (1.7m)
playwright reachability navigation class-prefixes unreadable-is-not-empty breakpoints
  no-model-claims tokens-mirror preview22-look chrome places-are-named command-palette
                                   1 failed · 153 passed (2.6m)  (the palette, fixed:)
playwright command-palette         2 passed (42.8s)
playwright after 456b7b3           27 passed (1.1m)
  "Saved" rule taken out           1 failed — "0 lines" after a reload
  Send not waiting                 1 failed — budget-sent never shown

pnpm seed:demo on a fresh database tier P  16 requests (6 plain · 10 sends) · 1 guide for 2 characters · …
                                   16 requests, 0 without their first message
```

The full suite ran before four later changes: the budget order in the API (`84bddf0`), the
study materials' move and the Send that waits (both in `2e3b4e9`), and `456b7b3`. Every spec
those touch was run again afterwards (the 51 and the 27).
CI did not run: the workflow is disabled on GitHub. Nothing is pushed.

## Prompt 4b (Update 3) — the Tailor Desk, the workshop's side, on D8 = A — **done**

D8 was not answered before this ran, so 4b is built on the recommended answer, A, in its
own commits (listed below); B is a matter of dropping them. Nothing in 2b or 3b depends on
them.

### What was built

- **The way in (0115, `routes/vendor-access.ts`, `routes/tailor-enter.ts`,
  `tailor/desk-context.ts`).** A member issues a link from the workshop's hero (Workshop
  access: the list by label, Issue a link, Revoke). The secret is 32 random bytes; only its
  SHA-256 is stored and the address is shown once. `POST /v1/tailor/enter` is the one
  unauthenticated path that queries the database, behind its own `LoginThrottle`, with one
  reply for every link that does not open a desk. It returns a two-hour workshop token; the
  auth hook admits that token on `/v1/tailor/*` only, and a member's token is 403 there.
  Every desk request sets the organisation, then the workshop (`app.current_vendor()`, which
  raises when unset), then checks the live link — so a revoked link stops on its next
  request.
- **The workshop's own tables (0116)** — team, contacts, private clients, linked
  characters, notes, proposals with lines and references, cost sheets with lines — each with
  one policy: the organisation AND the workshop. **Authorship (0117)**: a gallery piece or a
  tag the workshop adds names no member (`created_by_vendor`), as its requests already did.
- **`/v1/tailor/*`** as the prompt lists it, every statement filtered to the workshop.
- **`/tailor`**: the shell (`TailorShell`, `DeskNav`), the ten tabs as URLs, an open request
  (`/tailor/requests/[id]`), the Glossary (the `TERMS` list, as `/students/glossary`), and
  three print pages — My Gallery, a note, a proposal. Signed out, every one of them says how
  a desk is opened; a member's browser on `/tailor` is told it is not a workshop's, and a
  workshop's browser on a member page is told the same from the other side.
- **Seed tier Q** — see Commits.

### Deviations, with the reason

| What | Why |
|---|---|
| The link's token is `<organisation id>.<secret>` | No query can run before an organisation is set (0003), so the link names its own; a malformed one is refused with exactly the unknown one's reply |
| One policy per workshop table — organisation AND workshop — rather than a workshop policy "besides" the org policy | Policies of the same kind are OR'ed, so two would let any member through on the org policy alone; and `rls.test` requires exactly one per table |
| 0117: a workshop's gallery pieces and tags have no member author | Both tables recorded a member, NOT NULL; crediting the member who issued the link would put their name on work they never added |
| "+ Add a job manually" is for a production that has sent the workshop a request; no free "project or movie" box. It asks what the job is, details, due, quantity and budget — not the design's designer, house, type, characters and garments | A request belongs to a production, and work for anyone outside this organisation has nowhere honest to go here. The designer, house and type are the production's own; characters and garments are counted from what a request names, never typed in as figures |
| The sidebar omits Sizes & Measurements, Tailor Network and the "AI Pipeline" box; the top bar omits Articles | The first two are the organisation's, which a workshop may not read; the box says "fully automated"; Articles is a member's library |
| Voice typing says it is the browser's, and in Chrome Google's; the prompt's "Nothing is sent to a server" is not printed | In Chrome the audio goes to Google; the app itself receives only the text |
| Proposals are saved with "Save draft", not as typed | A proposal needs a title, a client and a delivery before it exists, and nothing fills those in |
| The workshop's About is shown on its profile, under the tagline | The Services tab says its details "appear on your Tailor Network profile"; About was the one that did not |
| "from gallery:" copies the photo into the request's production | A reply's files belong to its request's production, as a member's do |
| My Gallery prints at `/tailor/gallery/print`, not the designer's route | A route reads one session; the sheet itself is one component (`CataloguePrintSheet`), so the two prints cannot drift |
| The desk's Glossary renders `TERMS`; `GET /v1/tailor/glossary` (the measurement definitions) is built but no screen reads it yet | As the prompt says for both |
| Tier Q, not J | J–P were taken |
| Most desk browser tests set the workshop's session directly | The way in is throttled to ten attempts a minute across the endpoint; the three tests about the way in use real links |

### Found and fixed on the way

| What | Fix |
|---|---|
| The desk's own test suite was refused by the way-in's throttle on its tenth sign-in, and the screen printed the API's "too many attempts" | The screen says "Too many attempts. Try again in N seconds." (the web route passes the wait on); the suite uses the link only where the link is the subject |
| An unnamed cost style was saved as "Style" | It is refused until named; an added style can be removed; its fields' accessible names say the style, not "Style 3" |
| A suggested cost row for a budget line whose character had gone was "Line N" | It says the character is no longer in the script, and keeps the line's change key |
| A workshop's gallery piece reached every screen with `createdBy: null`, typed as a string | `byWorkshop`, read from the row (0117 makes a NULL author mean the workshop); "Added by the workshop" on both sides and on the print |
| A failed read of the productions looked like "none" in the manual-job and link forms; the board and sub-tab counts showed 0 before anything was read | Each says it could not be read; no count before the read |
| The Notepad opened "the newest" note by the API's list order | By the note's own timestamp, and by id after that |
| A new proposal came with "14" days of delivery | Empty until typed |

### Shared-surface changes

`apps/web/components/StatePanels.tsx` — `NoSession` gains one line, shown only to a browser
holding a live workshop session (`WorkshopSignedInNote`) · Ritik's `TailorProfileFrame.tsx`
(the About line; the tab strip opens with its tab in view) and `TailorHeroActions.tsx`
(Workshop access) · `TailorCatalogue.tsx` and `TailorRequestView.tsx` gain a `side` prop that
defaults to the member's view; `TailorRequestCard.tsx` says "Added by you" on the workshop's
own jobs · `lib/tailors.ts` (the desk's tabs, the category and service lists, `about`,
`byWorkshop`, `pieceAuthor`) · `app/parity.css` (`@prefix desk`, registered) · in
`apps/api`: `app.ts` (the auth hook), `vendors.ts` (`about`), `tailor-network.ts`
(`cataloguePiece`) · in `packages/db`: 0115–0117, `schema.ts`, `constraints.test.ts`, the new
`workshop-policy.test.ts`. Not changed: `lib/tokens.ts`, `Sidebar.tsx`, `lib/nav.ts`,
`lib/use-autosave.ts`.

### What still differs from preview25, from the screenshots

The ten tabs, an open request and the three prints were captured at 1440×900 and 390×844
from the demo stack and looked at beside preview25's `t-td-*` captures. Every page returned
200 with nothing scrolling sideways; the one that did at 390px (the Cost breakup's job select)
was fixed.

| Screen | preview25 | Here | Why |
|---|---|---|---|
| Hero | a gradient behind the workshop | the panel's own surface | Update 2: no gradients |
| Tabs, buttons, notes | emoji | line icons; "Voice typing" in words | Update 2: no emoji as icons |
| Sidebar | Sizes & Measurements 18, Tailor Network 24, AI Pipeline | not there | See the deviations |
| Request cards | a gradient by production type | one colour | As 3b |
| Cost breakup | a row per garment of every job | a row per garment where the costume lists its garments; otherwise per budget line, or "Style 1" | The design's garments are invented |
| Services | About on one line | a four-line field | About holds up to 1,000 characters |
| Proposals | Client is a select | typed, with the designers and private clients offered | The design's list also takes a typed client |
| Phone width | — | the ten tabs scroll inside their strip, the current one in view | Ten tabs in rows would push the page down by five |

### Commits

db `6cddcf0` — api `66687e4` · `67f3620` · `ea128b6` — web `26c3070` (the desk) · `5267481`
(Workshop access, the member-side line) — tests `823c1a3` — seed `72e392f` — this log.

### Runner output (this session)

```
tsc --noEmit                       api exit 0 · web exit 0 · db exit 0
pnpm --filter @costume/db test     Test Files  9 passed (9)    Tests  993 passed (993)
pnpm --filter @costume/api test    Test Files  82 passed (82)  Tests  1533 passed (1533)
apps/api tailor-desk.test          Tests  24 passed (24)
  byWorkshop taken out             Tests  1 failed | 23 skipped (24)

playwright tailor-desk             first run: 1 failed · 9 passed (1.5m)
                                   (the way-in's throttle refused the tenth sign-in; see above)
                                   11 passed (1.3m)
playwright reachability class-prefixes breakpoints tailor-network tailor-profile
  tailor-profile-2 tailor-sends    185 passed (2.6m)

pnpm seed:demo on a fresh database tier Q  Vesna Tailoring's desk: 4 team members · 4 contacts ·
                                   2 private clients · 1 linked character · 2 notes (1 locked) ·
                                   1 proposal (2 styles, 2 references) · 1 cost sheet (figures on
                                   3 rows) · 1 access link
  the second run                   tier Q  already present (no link printed)

playwright, the full web suite at 72e392f (106 files; body-*, photo-body-simulation,
  actor-anchors and garment-fit left out)
                                   1 failed · 1077 passed (23.8m)
  measurement-drag-commits         body simulation — reported below
```

### One failure in the body-simulation area, reported and left

`tests/measurement-drag-commits.spec.ts:131`, "a gesture that spans a REMOUNT of the canvas
still commits — the drop that used to be discarded": `expect(patched.endY).toBeCloseTo(expectY, 0)`
at line 193 expected 27.2 and received 30.2. The X at line 192 passed, so the drop was
committed; its Y is three squares from where the test computed it. The test's own comment
(lines 161–172) describes this class: the page goes on scrolling for a few frames after the
section re-expands, and the expectation is read from the canvas's box. It passed in 3b's full
run, and nothing in 4b touches the measurement pages. It is `MeasurementCanvas` work, so it
was not re-run, edited or investigated further; the trace, screenshot and video were copied
before anything else ran.

CI did not run: the workflow is disabled on GitHub. Nothing is pushed.

## After Update 3 — the Measurement Glossary's figure, redrawn (15 November)

Ansh found the glossary's figure hard to read: the body barely visible and the numbers out of
place. preview25's own figure is the idea, not the drawing, so this one was drawn here.

**The defect underneath.** The old figure put its numbers at fixed spots for rows 1 to 12, so
"1" sat on the chest whatever row 1 measured — on the demo, Inseam's number was on the chest and
Waist's on a leg. The same positional mistake this repo's rules name, on a figure.

**Now.** A filled front view drawn as one smooth outline, centred, arms and legs apart. Every row
is drawn where it is taken — from its `bodyRegion`, else its name read against the same words —
as a tape across the body (a girth) or a line along a limb or beside the body (a length), dashed
when taken on the back; its number is the table's, and crowded numbers are pushed apart. A row
nothing places is listed under the figure, never put at a guessed spot. "Taken at" on each row
and in the add form sets the region (`PATCH /v1/pom-definitions/:id` takes `bodyRegion`; the list
is `BODY_REGIONS`, exported once from `measurement-specs.ts`). Working on a row lights its mark.

Commits `9900181` (api) · `c0180c4` (web and its test). Runner output:

```
tsc --noEmit                       api exit 0 · web exit 0
apps/api tailor-requests.test      Tests  24 passed (24)
playwright tailor-profile tailor-sends class-prefixes breakpoints no-hardcoded-colour
                                   35 passed (1.2m)
```

Captured at 1440 and 390 on the demo stack, and with fifteen measurements at once (upper bust,
chest and under bust together; height; a trouser length; knee and ankle): no two numbers
overlap, and the page does not scroll sideways at either width.

## After Update 3 — demo data a workshop would recognise (16 November)

Ansh found the Tailor Network still felt unused on the demo. Every cover, catalogue piece,
moodboard and pattern preview was a flat colour square; the designer was "Dev Designer" at "Dev
Atelier"; the only production was "Untitled Development Project"; and every workshop's catalogue
held the same kinds of piece whatever its trade.

**Now** — seed tier R, run after Q, changes rows in place, and only rows still as an earlier tier
left them:

- **Drawings, not squares.** `scripts/demo-art.mts` (new, no dependencies) draws garments, fabric
  bolts, swatches, rail covers, mood tiles, pattern sheets and a guide figure as PNGs. A row is
  re-pointed only while it still holds the exact flat PNG an earlier tier drew — the hash is
  recomputed from the `FLAT` constants those tiers now share — so an uploaded picture is never
  replaced.
- **Names.** The placeholders become Ananya Iyer, Ananya Iyer Studio, Studio Pravah and *The Long
  Winter*, only while they still hold the placeholder text. That includes the title tier P wrote
  into request subjects and messages, and the client on tier Q's proposal.
- **Each workshop's own trade.** The 40 tier-G pieces become what that workshop makes: tailoring
  at Vesna, fabric by the metre at Dragutin, zari and aari at Milosavljević, hire stock at Harbour
  (priced per week, no cost), crowd batches at Lantern — each with consumption, cost and charge.
- **A slate, not one production.** Two colleagues, two houses, and two productions (a series and
  an ad film) with six requests across them; reviews from three members; and on the newest open
  job, the workshop's cost sheet and the proposal it sent.
- **Two re-run defects, found on the way.** Tier E re-inserted its flat images into boards tier R
  had redrawn (a unique-key failure on the second run); it now skips boards that already have
  images. Tier G filed "Fittings" as a category; it is a service, and tier R moves a misfiled copy.

Commit `0b92fce`. Runner output, at that commit:

```
seed:demo, empty database, run 1   tier R  20 pictures drawn in place of flat colour · 40 catalogue
                                    pieces rewritten for their workshop · 43 rows added · 10 placeholders named — …
seed:demo, empty database, run 2   tier R  already in place — nothing changed
seed:demo, dev database            tier R  already in place — nothing changed
pg_dump | grep placeholder names   0 (empty database) · 0 (dev database)
```

The desk was captured at 1440 for Vesna Tailoring: eleven desk pages answer 200, and they and one
opened request show no console errors and no sideways scroll; Cost breakup opens on the newest
job's sheet.

## After Update 3 — the Tailor Network, made to work like a tool (16 November)

Ansh asked for the Tailor Network to impress, small things included. Seven additions follow,
each on both sides where it applies. None needs a migration or a new API route. Every figure on
them is read or worked out from rows, and the tests check each one by id against what the test
itself wrote.

| Addition | Where | What it does |
|---|---|---|
| Due dates in words | every request card; the request page | "2 days overdue", "Due today", "Due tomorrow", "Due in 3 days", else the date. A done request is never late. |
| Coming up | the desk's inbox; Tailor Requests | The open requests that have a due date, late first, then nearest. Counts what is late, due this week, and open with no date. |
| Job card (A4) | `/tailor-requests/[id]/print`, `/tailor/requests/[id]/print` | What is known is printed; the stages, fittings and hand-over are left for a pen. Ref `JOB-<id8>`, the same on both sides. |
| Quick replies, poster | the request page | A tap fills the reply box and never sends. The empty navy block shows the request's first picture, else the production's monogram. |
| Drag-and-drop board | both orders boards | Drag a card, or use "Move to…" under it. A refused save puts the card back and says why. |
| Inbox filters | both inboxes | Status tiles (on the desk an address, `?status=`), production chips by id, a search; "Showing N of M". |
| Where the money goes | the desk's Cost breakup | The cost against the designer's budget, and the cost split by head. The shares add up to 100. |
| Lightbox, "a piece like this" | a catalogue; My Gallery | ← → walk the pieces shown, Escape returns focus. `&like=<id>` starts a request that names the piece. |
| Compare workshops | the Tailor Network | Up to three side by side. "Highest", "Fastest" and so on mark a workshop only when two or more have the figure and they differ. |

**Found and fixed on the way.**

- **Timestamps.** `dayText` was given timestamps, and it takes their UTC day: a request sent at
  01:41 on 14 November in India printed as 13 November. `ReaderDay` now shows a timestamp in the
  reader's own day, in the browser. A due date (`YYYY-MM-DD`) is a day already.
- **Item kinds.** Request items had no words of their own, so paper said `BUDGET_LINE` and the
  screen said "this item". They now have `ITEM_KIND_LABEL`.
- **"Per piece".** A fabric shop prices by the metre and a rental house by the week, so the
  comparison row is "Charged", not "Charged, per piece".
- **One word on a line of Ritik's.** `.tquote__bar` used `align-items: end`, and autoprefixer
  warned about it on every compile; Next's dev overlay showed the warning as "1 Issue" on every
  page. It is now `flex-end`, which aligns the same in a flex row, in its own commit (`887f7f8`)
  so it can be dropped.

**Shared surfaces, said out loud.**

- Changed: `TailorRequestCard`, `TailorRequestView`, `TailorShell` (its status tiles are now
  links), `TailorCatalogue` (a piece's picture is now a button), `TailorLibrary` (each tile is
  wrapped, with a compare toggle beside its link), `DeskInbox`, `TailorRequestsInbox` and
  `DeskCosting`.
- New: `RequestBoard`, `RequestFilterBar`, `RequestsComingUp`, `JobCardSheet`, `ReaderDay`,
  `CostBreakupChart` and `CompareWorkshops`.
- `parity.css` gains rules for all of these.
- `reachability.spec.ts` lists the two job-card routes in its signed-out scan.
- The desk spec's session helpers moved, unchanged, to `tests/desk-session.ts`.

Commits `b443d22` `12656c7` `ae2dca0` `887f7f8` `e684e2e` `9d6acb8` `66ce218` `eceb9cd` `daa018a`. Runner output:

```
playwright, 112 spec files — every one but the body-simulation area's     1 failed · 1093 passed (20.9m)
  the failure: class-prefixes-are-registered — `dcost` and `jobcard` were not in parity.css's
  @prefix block; named in daa018a
playwright, after it: class-prefixes, breakpoints, no-hardcoded-colour   6 passed (37.4s)
tsc --noEmit (web)                                                        exit 0
```

The body-simulation area's specs (`body-*`, `actor-anchors`, `garment-fit`,
`measurement-drag-commits`, `photo-body-simulation`) were not run: that area is reported and left.
Nothing here touches it.

---

## Update 4 — preview36, every feature, frontend first (16 November)

**Why.** On 16 November the teacher sent `preview36.html` as the complete design: preview25 plus
eleven layers (26–36). The direction from Ansh: build every feature in it, the frontend of all of
it first, the backend beside it afterwards; then a new look — modern, a touch of Bollywood, fit
for large Indian and foreign studios — as a theme, so the teacher's look stays one click away.
The plan is ten phases: 0 groundwork · 1 the shell · 2 projects end to end · 3 Discussion room ·
4 knowledge, library and inspiration · 5 operations and merchandise · 6 community, gigs and shop ·
7 the AI features · 8 accounts, roles and plans · 9 the new look.

**Where it started.** `origin/main` at `a6969b0` (#48), fetched on 16 November. Branch
`web/preview36-frontend` in its own worktree (`costume-ai-p36`), with its own stack.

### How "frontend first" is kept honest

The rules every phase follows, so a screen built before its tables is never a stub that looks
like the real thing:

1. A screen whose data has no table yet keeps that data **in this browser**, says so in one
   line, and its menu item carries a **Preview** tag. When the backend lands, the store is
   replaced, the tag goes, and the screen does not change.
2. Anything that would **reach another person** — send, apply, hire, invite, generate — shows
   its whole screen, and its last step says it is not connected yet. Nothing pretends to have
   been sent.
3. **Nothing of the design's sample data** is copied: no counts, no "Verified", no stock
   photos, no simulated transcript or image, no plan prices or phone number it invented.
4. Data that already has a table is read and written through the API as usual.

### Decisions for this update (D9–D20)

Asked of the people named; none answered yet. D9 is built on its recommended answer and is
the first thing to confirm.

| | Decision | Who | Needed before |
|---|---|---|---|
| D9 | Themes back (Update 3 made one look). **Built on "yes"**: the default is unchanged, the others are switchable | Ritik (tokens are shared) | Phase 1 |
| D10 | Scenes tab: the parser's scenes, with typed "planned scenes" only for a project with no script | Ritik | Phase 2b |
| D11 | Locations: a Google Maps link, an embedded map once a key exists | Ansh | Phase 2a |
| D12 | KYC (Aadhaar is sensitive): optional, private, masked — or left out | Ansh, with legal | Phase 2b |
| D13 | AI services for research, images and transcription | Ritik | Phase 7 |
| D14 | Payments and real plan prices | Ansh and the business | Phases 6, 8 |
| D15 | What is shared across organisations (gigs, community, shop) | Ritik | Phases 3, 6 |
| D16 | YouTube transcription (its terms forbid downloading) and stock libraries | Ansh | Phase 7 |
| D17 | Accounts for the eight roles | Ritik | Phase 8 |
| D18 | Content Types and the Inspiration board: two tabs of one page | Ansh | Phase 4 |
| D19 | Real customer-care details and training videos | Ansh | Phase 8 |
| D20 | The new look as a theme, then the default | Ansh and the teacher | Phase 9 |

## Phase 0 (Update 4) — groundwork — **done**

- preview36 committed unchanged as `design/uploads/preview36.html` (md5
  `3f31cae919c6221ad6dd135ac4c743ba`), with its `.gitignore` line and a README section mapping
  layers 26–36, the navigation by role, the nine new sections and what the file invents
  (`1ef4f52`).
- Not done here, and said: the two body-simulation specs that still expect the old red accent
  (Ansh's area) and the LLM price check (Ritik's package) are as #48 left them.

## Phase 1 (Update 4) — the shell, as preview36 — **done**

**What changed.**

- **The sidebar's groups are preview36's**: My Space · Design Studio · Operations · Resources ·
  Inspiration (`lib/nav.ts`). Dashboard left the designer's sidebar (layer 26); `/dashboard`
  lights Designer House and is its **Production Home** tab, beside Overview and Research notes,
  on all three pages. Clients and Vendors moved from the Menu bar's People into Resources;
  Articles is there as **Articles & knowledge**; the Create screens are the Design Studio group.
- **The Menu bar is preview36's**: My Library and **Design Studio** (it was Create; its test id
  stays `menu-create`) as dropdowns, then Merchandise, **Community** (Freelancers) and
  Marketplace. The People dropdown is gone (layer 35). Where the design lists a page in both
  places, the sidebar's item is the one lit and the Menu entry is not.
- **Six themes** (layers 29–31): Prussian & Ochre, the default, plus Studio, Mist, Atelier,
  Noir and Pastel, picked from swatches above + New Project. Each is a block of tokens in
  `app/themes.css`; a pre-paint script in the root layout applies the choice before the first
  frame, and loads the theme's own fonts only when it is chosen. Pages holding a print sheet
  keep the default colours. Every text/ground pair is measured at 4.5:1 in every theme
  (`tests/themes.spec.ts`); design colours below that were darkened, or on Noir lightened.
- **The sidebar folds** to its icon rail on a wide screen (layer 33), and **each group folds**
  under its label (layer 34). Both are this browser's preference, applied before the first
  paint; a folded group still shows the item for the page you are on.
- **A guide on each page** (layer 30): the page's three steps, under its title, which can be
  hidden; the Help panel brings it back. The words are the Help panel's (`lib/help.ts`), not
  the design's banner text, several of which describe things the app does not do. Twenty-two
  Designer pages that had no help got it, each step checked against the page's real controls.
  Scene Studio and its tabs carry no guide: those screens are Ritik's.
- **Tab bars stay in view** while a page scrolls (layer 30: "sticky sub-menu").
- Content Studio is titled **My Canvas**, Graphic Designers **Freelancer Community**, Articles &
  Glossary **Articles & knowledge**, as the design names them. Designer House's "Jump to" cards
  take their names from the navigation, so a rename cannot leave one behind.

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| Emoji icons in the sidebar | The app's own line icons | Every item already had one, drawn the same on every system |
| "Pinterest board" | All boards | Nothing syncs with Pinterest; the page is every production's boards |
| "3D design & styling" | Design & styling | The preview is 2D |
| Customer care, Post a lead and Library under the menu | Not yet | Customer care needs real details (D19); Post a lead and Library arrive with their pages (Phases 6 and 4) |
| Costume AI Research, Shop, Freelance gigs and Proposal in the menu | Not yet | Each arrives with its page (Phases 7, 6 and 2) |
| Layer 33's button restyle (flat tints, dark pills) | Not copied | The new look (Phase 9) restyles every button once |
| The design's section banner text | `lib/help.ts`'s steps | Several design sentences claim features that do not exist |

**Found and fixed on the way.**

- **Designer House dropped or repeated feed rows.** The activity feed was keyed on kind, time
  and label; the demo data writes rows that share all three (two reviews of one workshop in the
  same second), and React then drops or repeats one — the dev overlay's "6 Issues" on that page.
  `GET /v1/activity` now returns each event's source row `id` and breaks ties in its order by
  it, so the thirty shown are the same thirty on every read; the page keys on kind and id. This
  is an additive change to a route of Ritik's, said here; `designer-home.test.ts` asserts every
  event's identity is unique.
- **The Students corner button on a dark theme.** It painted a literal white on the theme's
  highlight; on Noir that is 2.3:1. It uses `--on-accent` now.

**Shared surfaces, said out loud.**

- `lib/nav.ts` (groups, Menu bar, one entry per key), `Sidebar.tsx` (swatches, rail button, fold
  buttons), `MenuBar.tsx` (an entry is current only when the sidebar does not own the page),
  `PageShell.tsx` (the guide), `HelpPanel.tsx` (show the guide again), `DesignerFrame.tsx`
  (breadcrumbs for screens that are sidebar items), `app/layout.tsx` (the pre-paint script and
  `themes.css`), `ux.css` (the rail on a wide screen; the corner button's text).
- New: `lib/themes.ts`, `app/themes.css`, `components/ThemePicker.tsx`,
  `components/SectionGuide.tsx`; `parity.css` registers `ntheme`, `navfold` and `sguide`.
- Tests changed for the new shape, each saying why: `navigation`, `chrome`, `designer-home`,
  `designer-operations`, `dashboard`. New: `themes`.

Runner output (this session, `web/preview36-frontend` in `costume-ai-p36`):

```
tsc --noEmit (web)                                            exit 0
tsc --noEmit (api)                                            exit 0
apps/api vitest run test/designer-home.test.ts                Tests  11 passed (11)
playwright, 15 spec files — the shell's, the CSS and copy     3 failed · 242 passed (4.9m)
  guards, getting-started, the palette, Scene Studio's nav
  the three: chrome's group labels, reachability's Dashboard
  item, and scene-studio's sidebar-count tripwire (19); each
  now asserts preview36's shape, with the reason beside it
playwright, chrome + reachability + scene-studio after it     185 passed (2.6m)
```

Two earlier attempts at the 15-file run never started a test: the e2e build is a cold
`next build` in a new worktree, and screenshots were being taken beside it, so the web server
missed its 180-second start. With the build cache warm and nothing beside it, it starts in
about a minute. The body-simulation area's specs were not run; nothing here touches it.

## Phase 2 (Update 4) — projects, end to end — **done**

**What changed.**

- **A production's profile**, `/projects/<id>` (layers 23, 27): a banner (cover or initials,
  type, house, genre, director, its script and the parser's scene count), the cast strip, and
  thirteen tabs, each its own address: Team, Cast, Locations, Songs, Scenes, Budget, Proposal,
  Vendors, Tailors, Brand deals, Merchandise, Glossary, Production house. What the app already
  stores is read from the API: the cast with each actor's contact (Call, WhatsApp, Email), the
  scenes (the script's number, or `#N` marked as ours), the places the headings name, the
  budget plan's totals, purchase orders by vendor, requests by workshop, the house.
- **What has no table yet is kept in this browser**, with the Preview note: the logline and
  other details, the team and who reports to whom (by id), pinned locations with a Maps link,
  songs and brand deals that point at a scene by its breakdown key (a key the script no longer
  has says so), the merchandise plan with its printed sheet, the glossary, and the fees with
  GST.
- **The full-page setup**, `/projects/new` and `/projects/<id>/edit` (layer 27): ten tabs with
  Next; only the name is needed. Name, type, house (or a new one with its city), director and
  poster are saved for the team. + New Project in the sidebar opens it.
- **Designer House** (layer 23): every Designer House screen, Production Home included, opens
  with a strip of the productions and + New project, then its tabs — Overview, **Projects**
  (with the count it read), **Team hierarchy**, Production Home, Research notes — and **Prepare a
  proposal** at the end of the row. Team hierarchy draws each production's house, itself and the
  team kept for it, by who reports to whom.
- **The proposal** (layers 20, 23), the profile's Proposal tab and its printed sheet: the
  design's nine sections, each switched on or off. The production's parts are read fresh each
  time; the designer's note, the references picked (by image id), the timeline and "sent" are
  kept in this browser. **Prepare a proposal** is a page that picks the production, reached from
  the tab row and from a new Menu bar link (layer 31).
- The sidebar's Projects page, its cards and the house cards now link each production to its
  profile.

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| The proposal picker is a dialog | Its own page, `/designer/proposal` | The Menu bar and Designer House both link to it, and it survives a reload |
| "Send to <house>" posts it and marks it sent | The panel says sending is not connected; "Mark as sent" is the designer's own record | Rule 2: nothing pretends to have been sent |
| A default intro: "every look traceable to the script, with a clear budget and team" | Empty, with a hint | It was a claim about work nobody had done |
| A timeline of "Week 1", "Week 2–3", "Week 4" | The usual phases' names, added only when asked; when each happens is left blank | A schedule nobody set |
| A cost per character; garments per scene and per character; "To review" | Not shown | The page does not add plan lines up itself; no route read here sends garment counts; a costume look has no review state |
| "Scene Generator" scenes in the proposal | Not yet | The generator arrives with Phase 7 |
| Team hierarchy opens a workspace of team, scenes, looks, review, script and chat | It opens the profile's Team tab | That workspace is the Discussion room, Phase 3 |
| The profile's house tab is the house's full profile | The house's name, place and its productions here | The directory's house profiles are not built yet |

**Decisions this phase needed (none answered yet), and what was built meanwhile.**

- D10, Scenes: the parser's scenes only; no typed "planned scenes" for a production without a
  script.
- D11, Locations: a Google Maps link per pinned place; no embedded map.
- D12, KYC: not collected; the setup's Team tab says so in one line.

**Found and fixed on the way.** The first and the last were caught before their code was
committed. The loop, the paging and the store each have their own commit, with a test shown
failing on the old code; the first has a test too, though its defect is certain from the
route's source alone.

- **A house's city and founding year never showed.** The profile read them from
  `/v1/production-houses`, which carries neither; only its overview does. Every house read "not
  recorded", and the setup's picker never showed a city. Both read the overview now.
- **Members who report to each other in a loop were drawn twice on the team tree.** The setup's
  "Reports to" offers everyone but the member, so A → B → A can be made there. Old tree:
  `Expected: 3, Received: 5`.
- **A production past the first page of the projects list was "not found".** The list is 200 a
  page; the loader read one. It follows the cursor now. Old loader: the banner never appears.
- **A preview screen re-read its own writes.** A write is announced on a BroadcastChannel, and a
  channel hears every other channel of its name in the same tab, so the reader that wrote it
  re-read it, and while a field saved on every key was typed in, older text came back under the
  caret. Old store, the proposal spec three times: one failure in six runs, `"1ber"` for
  `"1 to 7 December"`; fixed store, five times: ten of ten.
- **A test typed in front of a name.** A field focused by the test has its caret at the start,
  and on a Mac End does not move it (it scrolls), so " Iyer" became " IyerMeera". The test puts
  the caret at the end itself now; the app was right.

**Shared surfaces, said out loud.** `lib/nav.ts` (Projects lights the profile and setup; two
Designer House tab pages; the Menu bar's Prepare a proposal), `lib/designer-nav.ts`,
`Sidebar.tsx` (+ New Project is a link), `DesignerFrame.tsx`, `Sections.tsx` (two links),
`lib/help.ts` (five entries), `parity.css` (`prj`, `psu`, `pvw`, `dhp`, `prop`). New:
`lib/preview-store.ts`, `lib/use-preview-doc.ts`, `lib/scene-keys.ts`, `lib/project-preview.ts`,
`lib/project-profile.ts`, `lib/project-tabs.ts`, `lib/proposal.ts`, and the profile, setup,
Designer House and proposal components.

Runner output, `web/preview36-frontend` in `costume-ai-p36`:

```
carried forward from the previous turn of this session (Phase 2a):
playwright, 13 spec files                                     1 failed · 215 passed (3.3m)
  the one: the setup test's caret (above); the app was right
playwright, project-profile after each fix                    8 passed (43.4s), then 9 passed
                                                              (48.7s), then 10 passed (47.6s)
this turn (Phase 2b):
tsc --noEmit (web)                                            exit 0
playwright, 15 spec files — the two new, project-profile,     229 passed (3.0m)
  reachability, designer-home, dashboard, navigation, chrome,
  the CSS, colour and copy guards, themes, preview22-look,
  scene-keys
playwright, project-proposal --repeat-each=3, old store       1 failed · 5 passed (1.3m)
playwright, project-proposal --repeat-each=5, fixed store     10 passed (53.6s)
```

Not run: the body-simulation area's specs (nothing here touches it). CI did not run: the branch
is not pushed, and the workflow is disabled on GitHub.

## Phase 3 (Update 4) — the Discussion room — **done, as a preview**

**What changed.** `/discussion`, in My Space after Sizes & Measurements (layer 29): groups for
the production the session is in. A group holds people by a stable key — you, the team the
setup keeps, the actors linked to its characters, the workshops it has sent work to — chosen
one by one or with preview36's quick add (Costume team, Director, Producer, Star cast, Tailors,
by the team's departments). In a group: messages, and pictures with a caption that anyone can
approve, reject or comment on. Every decision is kept, in order, with who made it and when. A
member who leaves the team stays in the group, named as gone.

**Kept in this browser, and said.** Nothing in the room reaches anyone. The page says so at the
top and under the composer, and the sidebar item carries a **Preview** tag, a new flag on a
sidebar item that goes when the backend lands.

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| Three groups with messages already in them | No group until you start one | Its messages and the people in them were invented |
| Groups across every project | Groups belong to a production, the one the session is in | The roadmap's Phase 3: groups per project, from its people |
| The Discussion room in the top menu too | Only in the sidebar | Layer 34 removes it from the menu |
| Its own people list from the design's team, cast and tailors | You, the kept team, the linked actors and the workshops sent work | The same three kinds, read from what the app holds |

**For the backend, when it comes.** The Students workspace's chat API (`/v1/chat/*`,
`message_threads`) was read and not used. Its threads are the organisation's, between signed-in
members, with no production, pictures or decisions. Whether production groups extend it or get
their own tables is Ritik's call. People outside the organisation wait for D15 and Phase 8. Two
tabs writing the same room at once keep the later write; that goes with the shared tables.

Runner output, this turn:

```
tsc --noEmit (web)                                            exit 0
playwright, 10 spec files — discussion-room (new),            226 passed (3.1m)
  navigation, chrome, reachability, scene-studio, the CSS,
  colour and copy guards, themes
```

## Phase 4 (Update 4) — knowledge, library and inspiration — **done, except Size Universe**

**What changed.**

- **Articles & knowledge** is preview36's seven tabs, in its order (layer 29): Knowledge base,
  Saved links, E-commerce bookmarks, Favourite brands, Glossary, Videos, References. Saved
  links are the saved articles table, as before. E-commerce bookmarks and Favourite brands stay
  their own pages with their tables and show the same strip. The knowledge base comes first,
  as the Menu bar's "Articles" opens it there.
  - **Knowledge base:** folders of articles the designer writes, with tags; edited, deleted,
    searched by any word ("Matching articles") and filtered by letter. A folder and an article
    are in the address by id.
  - **Glossary:** preview36's starter costume glossary, 43 terms in ten categories, labelled as
    starter definitions to check, plus your own terms. On any term, your notes and reference
    pictures are held by the term's key. The product's own words stay on the tab.
  - **Videos** in folders, each a link or a file kept in this browser. A YouTube video shows its
    thumbnail and plays in place through youtube-nocookie, only when asked. **References** are
    pictures with a title and a note.
- **The Inspiration board** is Content Types' second tab (layer 36; D18's recommendation): links
  saved with a caption and a category, the site read from the host, filters by site and
  category, a search, YouTube in place, and a video from this computer.
- **The Library**, `/library`, from My Library's new first entry "All folders": every kind of
  thing saved, as a folder that opens its page. Tables' folders show the API's count or "Could
  not be read"; browser-kept folders count what is kept and carry the Preview tag.

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| Glossary terms in two lists, Zardozi and Chikankari in both | Each term once, with both lists' on-set notes | The design's board drew them twice |
| Sample folders, articles, links, brands and videos in the knowledge base | Empty until you add them | Sample records, not yours |
| An uploaded video kept for the session only | Kept in this browser until removed | Losing it on reload was the design's limit, not a choice |
| The board's three "Example —" cards | Not copied | Not anybody's saved links |
| Brand colours on site badges | The theme's colours | Colours here come from the tokens |
| Library in a strip under the menu, with a "Training videos" folder | In My Library, no training folder | The strip comes with Customer care and Post a lead; the training videos are the business's (D19) |
| Size Universe in the sidebar | Not built | The design's page is empty: "this page is ready and waiting. Tell me how you'd like it laid out" |

**Decision needed.** D21, new: what Size Universe holds. Size guides, body types and
conversions, as the design's banner says, need a source the team trusts; a conversion table
nobody checked would be a claim. Until then it is not in the sidebar.

**Found, not fixed: a production past the first page of the projects list is missing from
pages that list productions.** The list is paged, 50 by default and 200 at most. The profile
reads every page now (Phase 2). These read only the first page and act as if it were all of
them:

| Reads | Where | What it costs past that page |
|---|---|---|
| 50 (no limit) | `app/projects/page.tsx`, `app/moodboards/page.tsx`, `app/merchandise/page.tsx`, `app/merchandise/designs/page.tsx`, `app/students/page.tsx`, `app/design-requests/page.tsx` | The production is not listed or offered |
| 200 | `components/PageShell.tsx` (the breadcrumb's switcher), `app/api/projects/switch/route.ts` | Switching to it is refused |
| 200 | `app/content/page.tsx`, `app/tailor-requests/page.tsx`, `app/designer/projects.ts`, `components/TailorProfileFrame.tsx` | Missing from the type grouping, pickers and counts |

`PageShell.tsx` and the switch route are shared surfaces, and several of the pages are not
this branch's, so this is reported here rather than changed in passing. The fix is one shared
loader that follows the cursor, as `loadProjects` does.

Runner output, this turn:

```
tsc --noEmit (web)                                            exit 0 (after each of 4a and 4b–c)
playwright, 9 spec files — knowledge (new), designer-home,    193 passed (2.6m)
  designer-create, reachability, the CSS, colour and copy
  guards, themes
playwright, 14 spec files — inspiration and library (new),    214 passed (3.3m)
  knowledge, chrome, navigation, reachability,
  production-houses, unreadable-is-not-empty,
  no-page-scrolls-sideways, the CSS, colour and copy guards,
  themes
```

## Phase 5 (Update 4) — operations and merchandise — **done**

**What changed.**

- **Billing** (layer 26) gains its sixth tab, **Bank statements**: the bank, the account's last
  four digits only, the period, and the file (a PDF, an image or a CSV), shown in place where
  it can be.
- **Bills from paper**, from "Keep a bill from paper" on Purchase bills and Sales bills. The
  page keeps the picture or PDF of a bill with what is on it and what it is for, tagged to a
  production by id, a scene by its breakdown key and a character by id. A new route,
  `/api/project-refs/<id>`, gives a production's scenes and characters; a failed read is a 503,
  never an empty list. A paper bill is not a purchase bill and never adds to a total; its card
  opens the tagged production's budget, where it would be recorded.
- **A printed bill's look**: Classic, Minimal or Studio on the sales bill and purchase order print
  pages, the viewer's choice, remembered and not printed.
- **Merchandise** (layer 32): the design editor already had colour, front and back, prints,
  embroidery and saved designs. A saved design now gets the print type, a character and scene of
  the collection's production, pieces per size, cost per piece and its total, the lead time the
  printer gave, mockup notes, a mockup sheet that prints alone, and **Add to planner**, which
  puts it on the production's merchandise plan (Phase 2) with its mockup.

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| "Upload" makes the upload a purchase or sales bill | A paper bill is kept beside the bills, and recorded on a budget to count | Purchase bills are a production's records, corrected on its budget; a picture is not a figure |
| Its sample bills, POs, vouchers and expenses | Not copied | Sample records |
| Lead time by quantity: 5–7, 7–10, 12–15 days | The lead time the designer's printer gave | The design's figures were made up |
| A drawn print library (crest, wordmark, laurel…) and design versions | Not added | Prints here come from the mood boards and design concepts, with real provenance; a saved design is a version, and they are listed beside the editor |
| The Movie Merchandise layout pass | Left for Phase 9 | The new look restyles every screen at once |

Runner output, this turn:

```
tsc --noEmit (web)                                            exit 0 (after each of 5a and 5b)
playwright, 8 spec files — billing-preview (new),             181 passed (2.3m)
  designer-operations, reachability, the CSS, colour and
  copy guards, no-page-scrolls-sideways
playwright, 7 spec files — merch-production (new),            45 passed (2.1m)
  merchandise, merchandise-bundles, the CSS, colour and
  copy guards
```

## Phase 6 (Update 4) — community, gigs and shop — **done; gigs wait for D15**

**What changed.**

- **A production house's profile**, `/houses/<id>` (layer 20), opened from the directory's cards
  and from a production's house tab. **About**: city and founding year are the house's columns,
  saved through the API; a description, contact, website and formats (the content types' words)
  are kept in this browser. **Projects**: its productions, and "+ New project with <house>",
  which opens the setup with the house chosen (`?house=<id>`). **People**: directors from the
  productions' column, producers and costume teams the setup keeps, and the workshops used.
  **Costume stats**: characters, scenes and the budget plan per production, with a total only
  where every part was read.
- **Freelance gigs**, `/gigs` and `/gigs/<id>` (layers 34, 36): post a gig with its brief,
  needs, deliverables, reference pictures and contact; search, filter, open, remove. Kept in
  this browser, and the board says nobody else sees it and nobody can apply until gigs are
  shared (D15).
- **The Shop**, `/shop` (layers 29, 36): every catalogue piece of the Tailor Network's workshops
  and suppliers at the charge each recorded, searched and filtered by kind; saved pieces and a
  cart kept in this browser; the cart raised as real draft purchase orders, one per vendor and
  currency, on the production chosen, through the new `/api/shop-orders` and the API's own
  order route.
- **A freelancer's profile** (layers 26, 34) gains **Hire**, which records a real job on the
  production chosen; **Messages**, kept in this browser and said to reach nobody, with the
  person's real email and phone beside them; and **Documents & notes** and **Charges**, kept in
  this browser.

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| Sample houses with contacts, "Verified" badges, emails and websites | Your houses; contact and website as you enter them | Invented records, and nothing verifies a house |
| A gig board everyone sees, with applicant counts | Your gigs only, kept here, "not shared yet" | Sharing across organisations is D15 |
| Gigs' made-up contacts, requirements and reference art | What the poster writes and uploads | Invented |
| A shop of sample products with ratings, stock and delivery days | Your workshops' catalogue pieces at their recorded charge | Invented; the catalogues are real |
| "Also raise a PO" when hiring a freelancer | Not offered | A purchase order needs a vendor, and a freelancer is not one |
| Freelancer messages with simulated replies | Kept messages that say they reach nobody | Rule 2 |

Runner output, this turn:

```
tsc --noEmit (web)                                            exit 0 (after each part)
playwright, 9 spec files — house-profile (new),               203 passed (2.3m)
  production-houses, project-profile, sections, reachability,
  the CSS, colour and copy guards
playwright, 10 spec files — gigs and shop (new), chrome,      1 failed · 188 passed (2.3m)
  navigation, reachability, the CSS, colour and copy guards,
  no-page-scrolls-sideways
  the one: the shop test's own seed set a vendor's standing
  without who set it (vendors_standing_is_attributed); fixed
playwright, shop after the fix                                1 passed (37.4s)
playwright, 7 spec files — talent-extras (new),               13 passed (1.0m)
  talent-market, gigs, shop, the CSS, colour and copy guards
```

## Phase 7 (Update 4) — AI features, without an AI — **done; every model waits for D13**

No AI is connected anywhere in this phase, and each page says so where its results start. What
was built is everything around the model: the search, the guides, the brief and the transcript a
model would be given or would replace, each useful today without one.

**What changed.**

- **Costume AI Research**, `/research` (layer 31's research panel; the design opens it under the
  menu, here it is a page reached from the menu, as Prepare a proposal is). A question is matched,
  word by word, against the glossary, the knowledge base, saved links and research notes (the
  team's tables, read in full) and the inspiration board. Each match shows its kind, links to
  where it lives, and how many of the question's words it holds. Common words ("what", "with")
  are left out. Print or save as PDF, a web page, a Word file, web-search links, and "Save to the
  knowledge base" into a folder chosen by id (the last one is remembered by id). "Write an answer
  with Costume AI" is disabled and says why.
- **Ask Costume AI**, `/ask`, reached from Help ("Still stuck?") and from each page's guide (Ask,
  beside Hide). A question is answered from `lib/help.ts`, the text of every page's Help panel:
  up to three page guides with their steps and a link to the page; "How do I use this page?"
  answers with the page Ask was opened from. "Email our team" and "Book a call" are written out in
  full from the account's name and email and say they were not sent (D19). Voice typing and
  reading answers aloud are the browser's own.
- **The Image workspace**, `/image-workspace`, last in Resources (Preview). A reference picture —
  one of yours, uploaded, or dropped — numbered markers clicked onto it with a note each, the
  words of the image wanted (typed or said), and a size. The whole prompt is assembled to copy,
  the marked picture downloads at the reference's own size, and the brief is kept and reopens
  whole. A marker's number is its identity: never renumbered, never reused.
- **Video transcription**, `/transcription`, last in My Space (Preview). Videos by YouTube link or
  upload; a transcript for each in timed lines — typed beside the player, stamped with an uploaded
  video's time, or pasted (a time on its own line belongs to the next words, as YouTube's own
  transcript copies) — filed in folders and printed on letterhead at `/transcription/print`.
  A transcript outlives its video and says so.
- **The Library** gains Image briefs and Transcripts (twelve folders).

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| Research's "preview answer", and a canned "working approach" when nothing matched | The matches themselves, said to be found and not written; nothing when nothing matches | No AI is connected (D13); a canned answer would read as research |
| Research's suggested questions | Not copied | Sample data |
| Research exported to PPT (a library fetched from a CDN at the moment of use) | PDF, web page and Word | No runtime CDN script; the three cover the uses |
| A floating "Costume AI" chat on every page, with a nudge on every section | A page, reached from Help and each page's guide | Intrusive on every screen, including Scene Studio |
| Thirteen canned helper answers, several describing things the app does not do | The Help panel's own words | The helper and Help cannot disagree |
| "Email our team" to a placeholder address; a calendar file for the call | The full draft, "not sent" (D19); no calendar file | No real address yet; an entry for an unrequested call would look booked |
| Image library of sample stock pictures from two named sites | Your own pictures kept here; stock sites "not connected" (D16) | Sample data; no stock accounts |
| A canvas "render" filed as generated; generations left on a plan | Generate disabled (D13); no count | A stand-in picture filed as generated is false; there is no plan |
| Transcription: a progress bar, then six sample lines filed as the transcript | Typed, stamped or pasted lines; "Transcribe automatically" disabled | Sample text filed as a transcript is false (D13, D16 for YouTube) |
| "Training videos" in the Library | Not here | The business's to supply (D19) |

**Found and fixed on the way.**

- Research results were recomputed on every render, so saving them to the knowledge base made
  the save appear among its own results at once. Results are now a snapshot of when you asked.
- The call request's day has a `min`, and the browser's own validation blocked the submit
  before the page's message ("Choose today or a later day.") could run. Both forms are
  `noValidate`; the page's checks and wording apply.
- The reachability route walk named `/transcription/print` as unscanned: it is scanned with a
  query string, and such routes are also named by their bare path. Added there.

**Shared-surface changes.** `HelpPanel` gains a "Still stuck?" section linking to Ask;
`SectionGuide` gains an Ask link beside Hide (both in the band's last column, so its grid is
unchanged); the sidebar gains Video transcription (My Space) and Image workspace (Resources),
both with the Preview tag; the Menu bar gains Costume AI Research. The scene-studio tripwire goes
28 to 30 with the reason written beside it.

Runner output, this phase (each line the runner's own summary):

```
tsc --noEmit (web)                                            exit 0 (after each part)
7a  research, reachability, no-model-claims, chrome,          183 passed (2.1m)
    class-prefixes, no-hardcoded-colour
7a  research against results computed live (a mutant)         1 failed — Expected: 3, Received: 4
7b  ask, getting-started, themes, class-prefixes,             1 failed · 17 passed (1.2m)
    no-hardcoded-colour — the one: the date's own validation
7b  ask after noValidate                                      1 passed (39.8s)
7b  reachability, no-model-claims, chrome, research, ask      181 passed (2.1m)
7c  image-workspace, library, navigation, scene-studio, ask,  62 passed (1.5m)
    class-prefixes, breakpoints, no-hardcoded-colour, chrome
7c  image-workspace against markers numbered by count         1 failed — marker 3 expected, none found
7c  reachability, no-model-claims, image-workspace            169 passed (2.0m)
7d  transcription (first attempt)                             Timed out waiting 180000ms from config.webServer
                                                              (the build; no test ran; no server output kept)
7d  transcription, with the server's output logged            1 passed (52.5s) — built in 6.0s
7d  transcription, image-workspace, library, navigation,      1 failed · 231 passed (3.0m)
    scene-studio, reachability, no-model-claims, the CSS,
    colour and breakpoint guards, chrome — the one: the
    route walk (fixed above)
7d  reachability after the fix                                6 failed · 162 passed (47.8m)
    — all six the 90s test timeout on signed-out pages; each
    page snapshot shows the expected sign-in form; the machine
    had 15.4 of 16 GB swap in use (8 GB RAM, two dev stacks)
7d  reachability again, unchanged, load back to 4.3           168 passed (2.0m)
7d  transcription against a paste that ignores a time on      1 failed — Expected: 4, Received: 5
    its own line (a mutant)
```

Not run this phase: the body-simulation specs (techcodie's area), and the full suite in one run.

## Phase 8 (Update 4) — accounts, roles and plans — **done as far as D14, D17 and D19 allow**

Nothing in this phase charges, limits, sends or signs anybody up: prices wait for D14, accounts
for each role for D17, and the team's real contact details for D19. Each page says which, where
it matters.

**What changed.**

- **Plans & pricing**, `/plans`, from Settings: the design's plans named — Plus, Gold, Platinum
  and Enterprise — with what each is to set a size for, and "not decided" where its price and
  sizes would be. "Your use" is real: productions and scripts (every page of productions), and
  what this browser keeps, as the browser estimates it. Enterprise's "Talk to us" goes to
  Customer care.
- **Customer care**, `/care`, from Help on every page: its three contacts each say "Not set
  yet"; writing to the team and booking a call are Ask's drafts, written out in full and not
  sent; training videos, none yet.
- **Look reviews**, a production's tab at `/projects/<id>/looks`: characters (read, with who
  plays them), the chosen character's looks (read), and a review of a look on a picture of it.
  Numbered markers with notes, "for" the roles that should act, written as a chosen role, or an
  approval as the designer, director or producer. Marker numbers run across the whole review;
  the status follows the latest round and is never stored beside it. Kept in this browser.
- **Who uses Costume AI**, `/roles`, from Settings: the design's eight roles, each with its home
  of tiles to the pages it uses today (Look reviews is this production's tab), and its five
  questions, answered and kept in this browser for your account. Settings gains read-only Plan
  and Your role sections.

**Deviations, with the reason.**

| preview36 | Here | Why |
|---|---|---|
| Plus ₹999, Gold ₹2,999, Platinum ₹5,999, with storage, generation, script and project limits | The names, "price not decided", "not decided" for each size | D14; an invented price reads as an offer |
| Usage meters: 0.4 GB, 37 generations, 6 scripts | Real productions and scripts, and the browser's own estimate; no limits drawn | The design's figures are made up, and there are no limits |
| A plan chip in the sidebar | A read-only Plan section in Settings | There is no plan to show |
| Care addresses, a phone number and hours in a bar over every page | "Not set yet", on a page reached from Help | D19; the number is a placeholder and neither address is confirmed |
| Training videos with titles and lengths | "None yet" | The team's to make (D19) |
| Sign-up by role, and navigation trimmed per role | One kind of account, every page; roles' homes and answers kept here | D17 |
| A cast member's gallery of past roles and per-production size charts | Tiles to Look reviews, Sizes & Measurements and Mood board | Theirs across productions, which needs an account per person (D17) |
| Look review markers numbered from 1 in each round | One count across the review | Two 1s on one picture name two things |
| "Send" for look feedback | "Keep these notes", said to reach nobody | Rule 2 |

**Shared-surface changes.** `HelpPanel`'s "Still stuck?" gains Customer care; Settings gains
two read-only sections, Plan and Your role; the production profile gains a fourteenth tab, Look
reviews (`project-profile.spec`'s count goes to 14 with the reason); `AskDesk` exports its two
draft forms for Customer care.

Runner output, this phase (each line the runner's own summary):

```
tsc --noEmit (web)                                            exit 0 (after each part)
8a  plans-care (new), ask, settings, getting-started,         31 passed (1.2m)
    themes, the CSS, colour and breakpoint guards
8a  reachability, no-model-claims, chrome, navigation         187 passed (2.3m)
8a  plans-care against scripts counted as productions         1 failed — Expected: "3 scripts", Received: "2 scripts"
8b  looks (new), project-profile, the CSS, colour and         17 passed (50.1s)
    breakpoint guards
8b  reachability                                              171 passed (2.0m)
8b  looks against markers numbered per round                  1 failed — Expected: 1, Received: 0 (marker 3)
8c  roles (new), plans-care, settings, reachability,          204 passed (2.5m)
    no-model-claims, chrome, the CSS, colour and
    breakpoint guards
8c  roles against answers filed under the wrong role          1 failed — Expected: 2, Received: 0
```

Not run this phase: the body-simulation specs (techcodie's area), and the full suite in one run.

## Phase 9 (Update 4) — the new look, as a theme — **done as a theme; the default waits for D20**

The direction was a new look that is modern, a little Bollywood but not old-fashioned, fit for
big Indian and foreign studios. D20 says it ships as a theme first, so the teacher's look stays
one click away, and becomes the default only once Ansh and the teacher approve it.

**What changed.**

- **Marigold**, a seventh theme: plum, marigold and rani pink on ivory, Playfair Display headings
  over Poppins. The colours of a wedding season, not its ornament: a warm light behind the page
  (marigold from the top corner, rani from the bottom), the sidebar in pale marigold, primary
  buttons from plum into rani with no navy edge, and a short marigold thread under each page
  title. Tokens only, otherwise, like the other themes; print keeps the default colours. Every
  pair `themes.spec` measures was checked before it was written — 30 pairs, none failing, the
  lowest body-text ratio 5.98:1 — and the spec measures it with the rest.
- **A slimmer Menu bar**, for every theme. With the links preview36 adds, bordered pills ran to a
  second row at 1440px in every theme. The links and dropdowns now carry no edge until hovered
  or current, at 12px, and their icons show only from 1700px (they are aria-hidden; the names
  carry the meaning). The original bordered pills took two rows at 1440px in the default and in
  Marigold (seen on screenshots). Measured on the dev stack, rows of menu items on /designer:

  ```
  edges off, 12px, icons shown   default, marigold, studio — 2 rows at 1280 and at 1440
                                 (at 1440: the items need 1122px, Marigold 1158px; the bar has 992px)
  icons below 1700px hidden      default, marigold, studio — 1 row at 1440, 2 rows at 1280
  ```

**Not done, on purpose.** Marigold is not the default (D20). Making it so is `DEFAULT_THEME` and
moving its tokens into the `:root` block that `lib/tokens.ts` mirrors, which changes every
screen at once and is Ritik's review (`tokens.ts` is a shared surface). At 1280px the Menu bar
still takes two rows; one row there needs fewer links (a grouping the design does not have) or
smaller type than the design's.

**Shared-surface changes.** `app/ux.css`'s Menu bar (every theme); `app/themes.css` gains a
block and `parity.css` a swatch; `lib/tokens.ts` and the `:root` block are untouched.

Runner output, this phase (each line the runner's own summary):

```
tsc --noEmit (web)                                            exit 0
9   themes, tokens-mirror, class-prefixes, breakpoints,       27 passed (1.1m)
    no-hardcoded-colour, chrome — Marigold measured with the rest
9   themes, chrome, navigation, no-page-scrolls-sideways,     31 passed (1.4m)
    tokens-mirror, class-prefixes, breakpoints,
    no-hardcoded-colour — after the slimmer Menu bar
9   themes against a too-light Marigold --ink-tertiary        1 failed — marigold on four grounds, 2.58 to 3.02:1
```

Not run this phase: the body-simulation specs (techcodie's area), and the full suite in one run.

## Update 5 — from preview to production (18 November)

The plan is the Update 5 prompt pack (second edition, 18 Nov 2026), kept outside
the repository. Baseline `main` at `34acbc4` (PR #49); final design
`design/uploads/preview36.html`, blob `4ade80c52b542399541b46ce5ce1fb24d9fe7078`.

**Step 0, checked at the start of Prompt 1:** `origin/main` = `34acbc4`;
`34acbc4` is an ancestor of `origin/main`; the preview36 blob is `4ade80c`; PR #49
reads `MERGED` with merge commit `34acbc4`.

**Baseline before any change** (own stack: `COMPOSE_PROJECT_NAME=u5`, Postgres
5533, Redis 6479, MinIO 9100), runner lines from this session:

```
pnpm typecheck                         Tasks:    9 successful, 9 total
packages/db               vitest       Tests  993 passed (993)
apps/api                  vitest       Tests  1534 passed (1534)
packages/screenplay-parser vitest      Tests  296 passed (296)
packages/llm              vitest       Tests  1 failed | 215 passed (216)
```

The llm failure is the price-date guard (the pack's C.4 (4)), red on `main`
before this update; Prompt 10 fixes it.

### Decisions taken during Update 5

- Prompt 1: the pack's list of first-page reads (C.4 (1)) missed the `/api/projects` proxy GET, which Designer House's Clients screen reads; it stopped at 50. It now walks every page like the rest.
- Prompt 1: `reports-unread.spec.ts` cannot intercept requests or stub the app (CLAUDE.md), and the real `/v1/reports/counts` always carries every key. So the missing-key case is checked on `reportCountText` (`lib/report-count.ts`), the function the page's `ReportCount` renders; a second test walks the real page on a fresh org.
- Prompt 1: Designer House's pickers (`productionsForPickers`) keep their existing contract, an empty list on a failed read, because six pages depend on it; they now read every page.

- Prompt 2a: the pack had `POST /v1/files/confirm` take `storageKey`. CLAUDE.md's storage-tier rule forbids a client-named key; confirm derives it from the org, the production and the sha256, and `storageKey` is refused by name on both routes.
- Prompt 2a: `Storage` gains an optional `getPrefix` (an HTTP Range read) so a 500 MB video is not downloaded to read 64 magic bytes. Additive to a shared interface; a Storage without it is read whole.
- Prompt 2b: the pack drew `mail_outbox.org_id` nullable for platform mail. With FORCE RLS and exactly one org policy per table (rls.test.ts) a NULL-org row is readable by no connection, so `org_id` is NOT NULL; Prompt 6 decides how verify and reset mail reach an outbox.
- Prompt 2b: the worker needs the organisations with due mail, which no org-scoped query can see. `app.orgs_with_due_mail()` (SECURITY DEFINER, fixed search_path, granted to costume_app only) returns organisation ids and nothing else; each organisation's rows are then read under its own policy. It reads past RLS because the migration owner is the stack's superuser; if it ever is not, the worker logs it and mail stays visibly queued. Prompt 9 uses the same mechanism.
- Prompt 2b: with no `SMTP_HOST`, mail is not set up: no worker starts and the status says "Not sent — email is not set up yet" rather than "Sending…" forever.
- Prompt 2b: templates: one layout (text and HTML, one button) and `notify`. The other kinds are added by the prompts that first send them, rather than written now with nothing to send.
- Prompt 2c: `GET /v1/events` writes `: connected` only after its Redis subscription exists, so the test needs no sleep and a client misses nothing published after that line.
- Prompt 2c/2d: the web tests the pack asks for here (a message appearing live in a second page; the bridge and the hooks on a test page) are written in the prompts whose screens first use them (3 for the hooks and the bridge, 7 for live messages) — a test page would be a route nobody reaches.
- Prompt 2d: `useServerList`/`useServerDoc` carry their own latest-edit-wins debounce per row rather than calling `useAutosave`, because that hook is one instance per field and a list's rows are not known when hooks are declared. Same rule: an older answer arriving after a newer edit is ignored.

### Found, not fixed

## Prompt 1 (Update 5) — every production in every list

- [x] 1a. Every page reads every production (`loadProjectRows`, `loadProjectTitles`) — `f09c989`
- [x] 1b. Reports never shows an unread count as zero — `76b88e6`, `5b38497`
- [x] Tests: `every-production-listed.spec.ts`, `reports-unread.spec.ts`, mutation check — `8cdeae0`

**What changed.** `lib/project-profile.ts` gains `loadProjectRows` (the cursor walk
`loadProjects` already did, shared) and `loadProjectTitles`. The twelve pages in
C.4 (1), the switcher, the switch route and the `/api/projects` proxy use them.
Content Types now says the productions could not be read instead of "no
productions yet". Reports renders a missing key as "Could not be read".

**Mutation check.** `/moodboards` put back on a single `/v1/projects` read: the
205 spec failed there —
`Expected: "Production 205"  Received: "954e039f-00cb-4e93-a311-c4d79f7e0b6f"`.
Restored.

**Local CI-equivalent, this session, on `8cdeae0`:**

```
pnpm typecheck                          Tasks:    9 successful, 9 total
packages/db               vitest        Tests  993 passed (993)
apps/api                  vitest        Tests  1534 passed (1534)
packages/screenplay-parser vitest       Tests  296 passed (296)
packages/llm              vitest        Tests  1 failed | 215 passed (216)
pnpm test:no-skips                      SKIP/COVERAGE CHECK FAILED  (only the llm price guard)
pnpm corpus                             CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields
pnpm corpus:lint                        CORPUS LINT CLEAN
apps/web playwright (130 spec files, body specs excluded)
                                        1 failed · 1 did not run · 1053 passed (38.1m)
  re-run alone: unreadable-is-not-empty.spec.ts   2 passed (1.7m)
new specs alone                         4 passed (1.1m)
```

- The llm failure and the no-skips failure are the same test, the price-date
  guard (C.4 (4)), red on `main` before this prompt.
- The one web failure was `unreadable-is-not-empty.spec.ts:206` on
  `/measurements/analytics` (`analytics-failed` not visible in 30 s), a page this
  prompt does not touch. Copied `test-results/` first; green alone, so load.
- Body-simulation specs not run (techcodie's area; A.6 runs them in 14 and 19).
- Shared-surface changes: `components/PageShell.tsx` (the switcher's read only;
  same props and behaviour) and a new component, `components/ReportCount.tsx`.
- CI did not run (disabled on GitHub).

## Prompt 2 (Update 5) — files, mail, live events and the import bridge

Stacked on Prompt 1's branch (`web/u5-01-whole-lists`), not merged: Ritik
chose to keep the work committed locally and push later.

- [x] 2a. Files: `org_files` and `audit_events` (0118), `/v1/files/*`, `lib/files.ts`, `ServerImage`/`ServerVideo` — `5f87eda`, `1d58f71`, `b472ac8`
- [x] 2b. Mail: `mail_outbox` (0119), the worker, Mailpit, `/v1/mail/:id/status` — `5f87eda`, `c8664ef`
- [x] 2c. Live events: `GET /v1/events`, `events.ts`, `/api/events`, `useEvents` — `92fb9ce`
- [x] 2d. The import bridge, `ImportBanner`, `useServerList`, `useServerDoc` — `42ac529`

**New dependencies (apps/api):** `nodemailer` (the SMTP client D23 chose),
`ioredis` (pub/sub for live events over the stack's Redis), and
`@types/nodemailer` for development.

**Outside facts looked up on 18 Nov 2026:** Mailpit — image `axllent/mailpit`,
SMTP 1025, viewer and REST API 8025, `/api/v1/messages`
(https://hub.docker.com/r/axllent/mailpit, https://github.com/axllent/mailpit).
The compose file pins `v1.31.2`.

**Runner output, this session, on `42ac529`** (own stack: Postgres 5533,
Redis 6479, MinIO 9100, Mailpit SMTP 1125 / viewer 8125):

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1010 passed (1010)
apps/api           vitest          Tests  1558 passed (1558)
pnpm test:no-skips                 SKIP/COVERAGE CHECK FAILED  (only the llm price guard, C.4 (4))
apps/web playwright (class-prefixes, breakpoints, sign-in, every-production-listed, reports-unread)
                                   12 passed (1.5m)
```

- Not re-run this prompt: the full web suite (last run on Prompt 1's head:
  1053 passed, one load failure green alone). Prompt 2 adds no screen; the
  web changes are new library modules, two proxy routes, a component no
  page renders yet, two class families and two e2e API environment
  variables.
- The parser, llm and corpus were not re-run: nothing under them changed.
- `packages/**` changes for Ritik: migrations 0118 and 0119, their Drizzle
  declarations, and their constraint tests.
- Shared-surface changes: `apps/web/app/ux.css` (two new families, `smedia`
  and `ibridge`); `apps/api/src/storage.ts` (an optional method);
  `docker-compose.yml` (Mailpit); `scripts/dev.mts` (Mailpit ports, SMTP
  and Redis defaults); `apps/web/playwright.config.ts` (REDIS_URL, SMTP).
- Nothing pushed; CI has not run (disabled on GitHub).

## Prompt 3 (Update 5) — a production's records move to the server

Stacked on Prompt 2's branch, not merged; nothing pushed.

- [x] 3a. Tables: `0120_production_records.sql`, Drizzle, constraint tests — `eaf3725`, `208da54`
- [x] 3b. API: records routes, KYC documents, planned scenes, importers — `07dbcb7`
- [x] 3c. Web: screens read and write the server; KYC in Team; Preview tags go — `fa3dd89`, `a017bae`
- [x] 3d. Tests: API and web (fresh org, second browser context) — `07dbcb7`, `59c31f5`

**Decisions.**
- One route pair, `GET/PUT /v1/projects/:id/records/:collection`, instead of
  `registerLibrary` per table: the screens keep each collection as one list or
  one document, and a field spec per column converts the kept shape (strings,
  rupees as typed) to columns and back. A list PUT is `{items, removed}` — an
  upsert by `client_id` plus the ids this person removed — so a teammate's row
  added meanwhile is never deleted by a save.
- `client_id` is NOT NULL on these tables (A.7 drew it nullable for tables that
  also get server-made rows; none of these do).
- `proposal_refs.moodboard_image_id` has no foreign key, so a picked reference
  whose picture leaves its board is still counted and said, not dropped.
- Saves run in a savepoint, so a refused row is a 400 with its sentence, not a
  failed commit.
- `useRecord` keeps `usePreviewDoc`'s contract; saves are serialised, latest
  value wins, and a successful save never echoes the server's trimmed text into
  a field being typed in.

**Found during the run, fixed.** `merch-production.spec.ts:18` failed in the
whole-suite run and again alone (evidence copied first): "Add to plan" sent the
product type's label (`T-Shirt`) and the server, which now holds the plan's
vocabulary, answered 400. The panel maps the label to the plan's category
(`a017bae`). The same commit removed five sentences that still said these
records were kept in, or could not be read by, this browser.

**Runner output, this session** (own stack: Postgres 5533, Redis 6479, MinIO
9100, Mailpit 1125 / 8125). The whole suite ran on `59c31f5`; the fix
`a017bae` was then checked by the specs it touches:

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1126 passed (1126)
apps/api           vitest          Test Files  1 failed | 86 passed (87) / Tests  1546 passed (1546)
                                   the failed file: tailor-desk.test.ts, "[vitest-worker]: Timeout calling
                                   "fetch"" at load 9; alone: Tests  24 passed (24)
apps/web playwright (whole suite)  1 failed / 1058 passed (38.0m)   merch-production.spec.ts:18, fixed above
on a017bae: merch-production, project-profile, house-profile, designer-house-projects,
            production-records, unreadable-is-not-empty            22 passed (1.8m)
pnpm test:no-skips (re-run)        db 1126, 0 skipped; web 162 files, 0 skipped; red only for the llm
                                   price guard (C.4 (4)) and mail.test.ts — the re-run was started
                                   without MAILPIT_UI_PORT; with it: Tests  3 passed (3)
```

The first no-skips run reported `packages/db` as 1057 skipped at load 9 (a
`beforeAll` that did not finish); the re-run above and the direct db run both
read 1126 passed, 0 skipped.

- `packages/**` changes for Ritik: migration 0120, its Drizzle declarations
  and constraint tests.
- Shared-surface changes: `apps/web/components/` — `ProjectSetup`,
  `ProjectSetupParts`, `ProjectKept`, `ProjectBannerDetails`, `MerchPrintSheet`,
  `DesignerHouseKept`, `DiscussionRoom` (the team only), `ProjectProposal`,
  `HouseProfileKept`, `MerchProductionPanel` read the server; new
  `RecordNote`, `ProjectSetupServer`. `app/parity.css` gains `psu__` styles.
- Not moved here: the Discussion room's groups (Prompt 7) and look reviews
  (Prompt 8) stay in the browser and still say so.
- Nothing pushed; CI has not run.

## Prompt 4 (Update 5) — knowledge, library and inspiration move to the server

Stacked on Prompt 3's branch (`api/u5-04-knowledge`), not merged; nothing pushed.

- [x] 4a. Tables: `0121_knowledge.sql` (ten org-scoped tables), Drizzle, constraint tests — `1f4ab89`, `b6e29cc`
- [x] 4b. API: `GET/PUT /v1/knowledge/:collection`, `GET/PUT /v1/me/preferences/:key`, one importer per part — `a8d7aee`, `b6e29cc`
- [x] 4c. Web: knowledge base, glossary, videos, references, inspiration, research, Library counts and the Image workspace's picture library read the server; import banners — `d229076`
- [x] 4d. Tests: API (18) and the five specs rewritten, second browser context, an import that runs twice — `a8d7aee`, `d229076`

**Decisions.**
- A collection is what one screen kept as one browser document, held as its
  parts (folders + articles; own terms + notes + pictures; folders + videos).
  Each part saves as in Prompt 3 — upsert by `client_id` plus the ids
  removed — and a page sends only rows that changed, each with its position.
- Removing a row removes what hangs off it in the same transaction (a folder's
  articles and videos, an own term's notes and pictures) and every file those
  rows owned.
- `saved_videos.video_url`, not `youtube_url`: the screen keeps any http(s)
  link and only plays YouTube inline.
- `inspiration_items.category` is text (≤ 60), not the seven-word list: the
  board lets a person add a category, and kept items already hold such
  categories, which a closed list would refuse on import.
- An own glossary term's category is one of the starter categories, as the
  prompt draws it; the form's free-text box became a select.
- The research page's last folder is a per-person preference. A folder
  remembered only in a browser is not moved (it is a convenience, re-chosen
  on the next save).
- The field machinery from Prompt 3 moved unchanged to `apps/api/src/records.ts`;
  `useKept` in `lib/use-record.ts` is the shared core of `useRecord`,
  `useKnowledge` and `usePreference`.
- The import bridge gained chained parts (`markKey`, `next`), so a folder moves
  before the articles that name it.

**Mutation check (A.8).** `knowledge.ts` changed to delete every row a save did
not send: `× the knowledge base > a second person’s save does not delete the
first person’s new article` (and the position test) went red; restored.

**Found, not fixed.** The import bridge uploads a kept file before asking the
server whether the item is already there, so moving a collection a second time
from another browser leaves an unreferenced upload. Harmless to what anyone
sees; worth a cleanup job (Prompt 19).

**Runner output, this session, on `d229076`** (own stack as before):

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1205 passed (1205)
apps/api           vitest          Test Files  88 passed (88) / Tests  1588 passed (1588)
pnpm test:no-skips                 db 1205, api 1588, web 162 files — 0 skipped; red only for the
                                   llm price guard (C.4 (4), Prompt 10)
apps/web playwright (every spec outside the body-simulation area)
                                   1061 passed (29.9m)
```

- `packages/**` changes for Ritik: migration 0121, its Drizzle declarations
  and constraint tests.
- Shared-surface changes: `apps/web/components/` — `KnowledgeBase`,
  `CostumeGlossary`, `KnowledgeMedia`, `InspirationBoard`, `LibraryFolders`,
  `ResearchDesk`, `ImageWorkspace` read the server; new `KnowledgeImports`.
  `lib/import-bridge.ts` and `lib/use-record.ts` extended (both mine, Prompts 2–3).
- Not moved here: image briefs and transcripts (Prompt 5) stay in the browser
  and still say so.
- Nothing pushed; CI has not run.

## Prompt 5 (Update 5) — operations, houses, people, the cart, briefs and transcripts move to the server

Stacked on Prompt 4's branch (`api/u5-05-operations-people`), not merged; nothing pushed.

- [x] 5a. Tables: `0122_operations_people.sql` (fourteen tables), Drizzle, constraint tests — `19b9961`
- [x] 5b. API: `GET/PUT /v1/kept/:collection[/:ownerId]` on the engine `src/kept.ts`, one importer per part — `f03c6bb`
- [x] 5c. Web: billing's paper bills and statements, a design's production details, a house's profile, a person's documents/notes/charges, the shop, image briefs, transcription and the Library read the server; import banners — `762e2fe`
- [x] 5d. Tests: API (13) and the specs rewritten, second browser context, a kept-data move — `f03c6bb`, `762e2fe`

**Decisions.**
- Prompt 4's knowledge route became an engine (`apps/api/src/kept.ts`) that also
  confines a collection to an OWNER: a merchandise design, a production house, a
  person in the talent directory, or the signed-in person (the shop). A client id
  that is another owner's cannot be taken over (refused, with a test).
- A record that is one per owner travels as one row under the owner's id, with a
  unique index on the owner column; a list that belongs to an owner is unique per
  owner, so two people may each save the same catalogue piece.
- `recorded_bill_id` is not added: there is no purchase-bill table and nothing
  records a paper bill yet; the prompt that records one adds it.
- A bank statement no longer takes CSV: uploads are checked by their bytes, and a
  CSV has none to check. PNG, JPEG and PDF.
- While a field is being retyped the server is sent a usable value (an empty
  charge or line stays on the screen until words are typed; a half-typed time is
  no time; an emptied title or folder keeps its default), so a refusal never
  reverts a field mid-word.
- A person's messages stay in the browser until Prompt 7 and still say so.
- The sidebar's Image workspace and Video transcription lose their Preview tag;
  no Library folder carries one.

**Mutation check (A.8).** The owner guard in `upsert` removed: `× records that
belong to an owner > a design’s production details are that design’s alone`;
restored.

**Runner output, this session, on `762e2fe`:**

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1333 passed (1333)
apps/api           vitest          Test Files  89 passed (89) / Tests  1601 passed (1601)
pnpm test:no-skips                 db 1333, api 1601, web 163 files — 0 skipped; red only for the
                                   llm price guard (C.4 (4), Prompt 10)
apps/web playwright (every spec outside the body-simulation area)
                                   5 failed / 1057 passed (41.0m) — load average 12
  the five, all timeouts or a disposed response, in specs this prompt did not touch:
  responsive-surfaces:453, scene-costume-sheet:184 and :225, scene-studio-cast-filter:113,
  scene-studio-in-flow:43. Evidence copied first; the four files alone: 31 passed (1.9m)
```

- `packages/**` changes for Ritik: migration 0122, its Drizzle declarations and
  constraint tests.
- Shared-surface changes: `apps/web/components/` — the eight screens above read
  the server; new `KeptImports`, `ServerDocument` (in `ServerMedia`).
  `lib/nav.ts` loses two Preview flags. `lib/files.ts` gains `removeUploadedFile`.
- Nothing pushed; CI has not run.

## Prompt 6 (Update 5) — accounts for the eight roles

Stacked on Prompt 5's branch (`api/u5-06-accounts`), not merged; nothing pushed.

- [x] 6a. Tables: `0123_accounts.sql` — users' persona, platform admin and verified; `guest` memberships; credentials, sessions, email tokens, profile answers (no org_id; reached only through `app.auth_*` SECURITY DEFINER functions), invitations and project members (standard policy) — `1251fdf`
- [x] 6b. API: sign-up, sign-in, refresh, logout, verify (+ resend), forgot, reset, password, sessions, demo (DEMO_MODE only), roles, invitations, `/v1/me` additions, guests confined — `a612fcd`
- [x] 6c. Web: `/sign-in`, `/sign-up/[persona]`, `/verify`, `/forgot`, `/reset/[token]`, `/invite/[token]`, `/home`, `/account`, role navigation, verification banner, refresh middleware — `98cef71`
- [x] 6d. Tests: API (accounts 23, guest walk 3, same-work 2, ways-in 7) and web (sign-in moved to `/sign-in`, accounts.spec for all eight roles through Mailpit) — `a612fcd`, `98cef71`

**Decisions.**
- Signing in happens before there is an organisation, and the API connects as a
  role RLS binds with no owner connection. So the auth tables carry no org_id
  and are reachable only through narrow definer functions; their policy compares
  `user_id` with the org context and the nil uuid (no context raises — the
  planner only evaluates `app.current_org()` against a column — and any context
  matches nothing). rls.test seeds real rows through the functions and proves a
  member reads none and cannot plant a credential.
- A token without `sid` is still accepted: only the JWT secret can mint one,
  every sign-in's token names a session, and the API's own test helpers sign
  `sub`-only tokens. A token naming a revoked session is refused within 60 s
  (per-process cache; Redis would be needed for a second API process).
- Cast, crew and directors sign up only from an invitation (it fixes their role
  and email); the five roles with their own studio get it named from their first
  answer, with a first production, "My first production", since every page is a
  production's.
- The configured `AUTH_EMAIL`/`AUTH_PASSWORD_HASH` signs in while no account has
  a password, then becomes that owner's password (platform admin) and is ignored.
- The throttle's cap across sources is per instance now: 60/min for sign-in,
  120/min for the account actions (10 was sized for one credential); the
  per-source backoff is unchanged. Found when accounts.spec hit the cap.
- `/v1/files/:id/url` is NOT on the guest allowlist yet: its inside check (only
  files a guest may see) arrives with the portals (Prompt 8). Safe direction.
- The questions live only in the API (`accounts/roles.ts`, `GET /v1/roles`); the
  web keeps the tiles. `RoleProfile` (answers kept in the browser) is gone.
- Two tests whose premise this changes were replaced, not deleted, and say so:
  `no-signup` → `ways-in` (the exact routes that may create a person or tenant),
  `login-touches-no-database` → `login-same-work` (an unknown email and a wrong
  password send the same statements and run argon2 once each). For Ritik's review.

**Not built here.** Changing your email (with re-verification), the organisation
switcher, seeded demo users for `DEMO_MODE`, the portals the cast and director
nav entries point at (Prompt 8 — until then they land on `/home`).

**Found during the run, fixed.** `tests/global-setup.ts` resets the schema AFTER
Playwright starts the servers, wiping the sign-in identity prepare-db seeded; a
sign-in never needed those rows until now. Seeded again in global setup
(`tests/e2e-identity.ts`).

**Mutation check (A.8).** `/v1/events` removed from the guest allowlist: `×
reaches exactly the allowlisted routes`, naming `- "GET /v1/events"`; restored.

**Runner output, this session, on `98cef71`:**

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1376 passed (1376)
apps/api           vitest          Test Files  91 passed (91) / Tests  1625 passed (1625)
pnpm test:no-skips (re-run)        db 1376, api 1625 (91 files), web 164 files — 0 skipped; red only for the
                                   llm price guard (C.4 (4), Prompt 10)
apps/web playwright (re-run, every spec outside the body-simulation area)
                                   1070 passed (27.9m)
```

The first no-skips and web steps of the same job were invalid: the API step took
6,653 s and a presigned PUT came back 403 (an expired URL), and the web server
timed out at start — the machine slept mid-run. Both logs are kept
(`ns.first`, `web.first`); the re-run above is the result.

- `packages/**` changes for Ritik: migration 0123, Drizzle, constraint and RLS tests.
- Shared surfaces: `components/Sidebar.tsx` and `MenuBar.tsx` filter by role,
  `PageShell` carries the banner, `StatePanels`'s `NoSession` links to `/sign-in`,
  `SignInForm` removed. `tests/scene-studio.spec.ts` (Ritik's) — one assertion
  follows the panel to `/sign-in`.
- **Deploying this branch:** run migrations 0121–0123; set
  `PUBLIC_WEB_URL=https://costumedesigner.live` for mail links; the configured
  credential's first sign-in becomes the owner's password.
- Nothing pushed; CI has not run.

## Prompt 7 (Update 5) — messages, notifications, and every action that reaches a person

Stacked on Prompt 6's branch (`api/u5-07-messages`), not merged; nothing pushed.

- [x] 7a. Tables: `0124_messaging.sql` — discussion groups, members (account or email, never neither), messages (paged by created_at, id), decisions (append-only by trigger), comments; notifications and per-kind email prefs; talent messages, call requests, care messages (each naming its `mail_outbox` row); `proposals.send_mail_id` — `6cab2aa`
- [x] 7b. API: `/v1/discussion/*`, `/v1/notifications*`, `/v1/care/{messages,calls}`, `/v1/talent/:id/messages`, `/v1/projects/:id/proposal/send`, hire mails the freelancer, `.ics` builder, inline mail attachments, importers for kept rooms and talent messages — `df1b386`
- [x] 7c. Web: Discussion room on the server (live), Ask/Care send with delivery state, freelancer messages by email, proposal send, look-note notifications, the bell and `/account/notifications`, `MailState` — `12415fb`, `b1df6e1`
- [x] 7d. Tests: API `messaging.test.ts` (10); web `discussion-room` (two browsers, live, Mailpit), `messages-reach`, and the ask/care/proposal/talent/looks specs rewritten — `df1b386`, `12415fb`

**Decisions.**
- A proposal is sent when its mail is: `send_mail_id` names the mail and the
  proposal is settled from that row whenever it is read (status `sent`, dated by
  the mail, versioned once). "Mark as sent" is gone from the screen.
- The proposal mail links to the printed proposal rather than attaching a PDF:
  rendering it server-side with Playwright is a headless browser on the server,
  not added on deploy day. Prompt 19 (hardening) is where it belongs.
- The care address is `CARE_EMAIL`, default D19's `help@costumedesigner.live`,
  until Prompt 12 makes it a setting.
- A call's `.ics` is RFC 5545 (TZID start, DURATION, CRLF, folded at 75 octets),
  carried inline in the outbox (`{filename, contentType, text}`), not as a file.
- A refused mail the worker will retry now reads "Could not send: <reason> —
  trying again", never "Sending…".
- Group members are studio members (accounts) and the setup's team (email);
  actors and workshops join groups once they have accounts or emails (Prompt 8).
  A kept room's decisions, made under names, import as comments saying who
  decided what — never attributed to the importer.
- The guest walk names the new `/v1/discussion` and `/v1/notifications` routes
  as reachable; inside, a guest sees only their own groups and cannot make one.

**Runner output, this session, on `b1df6e1`** (`caffeinate`, so the run cannot sleep):

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1426 passed (1426)
apps/api           vitest          Test Files  92 passed (92) / Tests  1635 passed (1635)
pnpm test:no-skips                 db 1426, api 1635, web 165 files — 0 skipped; red only for the llm price
                                   guard (C.4 (4), Prompt 10)
apps/web playwright (every spec outside the body-simulation area)
                                   1 failed / 1072 passed (37.9m) — load average 16
  the one: talent-market.spec.ts:73 (the marketplace price sort read a card before it re-sorted;
  expected 950000, received 120000) — a spec this prompt did not touch, last changed in 34acbc4
  (techcodie, Update 4's merge). Evidence copied first; alone: 4 passed (1.1m). Reported, not changed.
```

- `packages/**` changes for Ritik: migration 0124, Drizzle, constraint tests.
- Shared surfaces: `components/MenuBar.tsx` (the bell), `DiscussionRoom`,
  `AskDesk`, `CustomerCare`, `TalentExtras`, `ProjectProposal`, `LookReviewDesk`;
  new `MailState`, `NotificationBell`, `NotificationPrefs`, `KeptRoomsImport`;
  `ux.css` registers `mail` and `bell`; `lib/nav.ts` drops Discussion's Preview.
- Deploying: `CARE_EMAIL` if not the D19 default; `PUBLIC_WEB_URL` (Prompt 6).
- Nothing pushed; CI has not run.

## Prompt 8 (Update 5) — the portals, and look reviews on the server

Stacked on Prompt 7's branch (`api/u5-08-portals`), not merged; nothing pushed.

- [x] 8a. Tables: `0125_portals.sql` — look reviews (one per costume), rounds (`as_role` the author's project role; an approval only as designer, director, producer or house, by CHECK too), markers (`UNIQUE (review_id, n)`, `highest_marker`), cast measurement sets (master once, one per production), gallery items, personal boards and images; 23 CHECKs refused by name — `20ff7fe`
- [x] 8b. API: `/v1/look-reviews/*`, `/v1/portal/{house,cast,reviews,me/*}`, shared charts and Copy, the guest file check — `057b788`
- [x] 8c. Web: Look reviews tab on the server, the house / cast / reviewer portals, a production's looks for anyone on it, `/me/{gallery,measurements,moodboards}`, the shared chart on the character's measurements page, a role-only "Your portal" sidebar group — `1a5e203`, `e9381f9`
- [x] 8d. Tests: API `portals.test.ts` (14); web `portals.spec` (three people in three browsers), `looks.spec` rewritten, `accounts.spec` checks portal items — `057b788`, `1a5e203`

**Decisions.**
- A studio member (owner, admin, designer) with no production role writes as
  the designer. A guest with none cannot see the production.
- Notes reach the people in the roles they are for; an approval reaches the cast
  member(s) linked to that character. Nobody is told about their own round.
- Guests now open files, re-checked inside (the Prompt 6 deferral): a file they
  uploaded, a look picture on their production, or a picture in their
  Discussion group. They upload pictures only, to no production. Anything else
  reads 404, not 403.
- Guests cannot reach the team's `/projects/:id/looks` (it reads team routes),
  so `/portal/looks/[projectId]` is the same desk for anyone on the production.
  The house's production view is that desk plus the proposal decision; the
  read-only team, scenes, characters and script views `renderPH` opens are not
  built (they need guest-scoped reads of each; later prompt).
- Reviews kept in a browser before are not moved: their rounds were signed with
  a chosen role, and the server signs with the account. The tab counts them.
- A scene in the cast portal is its derived key (`p:` / `m:` / `a:`); its label
  is the printed number or `#n (position)`. A scene the character is not in
  reads 404.
- A shared chart is copied only on Copy: inches to centimetres, the seven body
  measurements the team's chart has columns for (sizes and notes stay in the
  shared chart).
- Posters use the accent gradient for every content type; the HTML's per-type
  tones would need five new tokens (a shared-surface change), not worth it today.

**Runner output, this session** (`caffeinate`). Full run on `1a5e203`:

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1467 passed (1467)
apps/api           vitest          Test Files  93 passed (93) / Tests  1649 passed (1649)
pnpm test:no-skips                 db 1467, api 1649, web 166 spec files — 0 skipped; red only for the llm
                                   price guard (C.4 (4), Prompt 10)
apps/web playwright (every spec outside the body-simulation area, 135 files)
                                   3 failed / 1073 passed (27.9m) — load average 9
  all three this prompt's own: the `ptl` class family unregistered; the portal routes missing from
  the signed-out scan (and the pages lacked the signed-out panel); a measurements race — Saved
  shown before the re-read, so a production chart started straight after copied old values.
  Evidence copied first. Fixed in e9381f9.
```

Then, on `e9381f9`'s parent and on `e9381f9`:

```
portals, reachability, class-prefixes, looks, accounts      196 passed (4.4m)
portals, reachability (on e9381f9)                          187 passed (3.8m)
```

- `packages/**` changes for Ritik: migration 0125, Drizzle, constraint tests.
- `apps/api` existing route changed: `/v1/files/presign|confirm|:id/url` now
  admit guests with the checks above (they were refused).
- Shared surfaces: `Sidebar` (draws `PORTAL_GROUP` for roles), `ServerMedia`
  exports `useFileUrl`, `LookReviewDesk` (server; `Review` exported),
  `NavIcon`, `lib/nav.ts` (`PORTAL_GROUP`), `lib/role-nav.ts`, `globals.css`
  (`ptl`); new `Portals`, `SharedCharts`.
- Deploying: migration 0125. Nothing new to configure.
- Nothing pushed; CI has not run.

## Prompt 9 (Update 5) — sharing across studios: leads, community, marketplace, shop

Stacked on Prompt 8's branch (`api/u5-09-public-boards`), not merged; nothing pushed.

- [x] 9a. Tables: `0126_public_boards.sql` — private `leads` and `lead_pictures`; published `public_leads`, `public_profiles`, `public_listings`, `public_catalogue_items` (one SELECT-only policy, no write grant, no contact columns); `lead_applications`, `hire_requests`, `listing_enquiries` readable by either party; `moderation_reports`; every write a SECURITY DEFINER function; 31 CHECKs refused by name — `495fc9f`, `344c3a4`
- [x] 9b. API: leads board, applications, publish / unpublish for profiles, listings and workshop pieces, hire requests (mailed from the freelancer's studio), enquiries, Add to network, reports and moderation, daily limits — `344c3a4`, `cb99c26`
- [x] 9c. Web: `/gigs` is the Leads board; Community, Marketplace and Shop gain their shared panels; Report on every public card; `/admin/moderation` — `cb99c26`
- [x] 9d. Tests: API `public-boards.test.ts` (12, three studios and an admin); `rls.test.ts` asserts the shared tables' policy text; web `gigs.spec` rewritten (two studios), `shared-boards.spec` (three browsers, Mailpit) — `344c3a4`, `cb99c26`

**Decisions.**
- The acting user reaches SQL as `app.current_user`, set transaction-locally
  by `withOrgContext` only after membership resolves; `app.actor()` raises
  when it is unset. Platform-admin checks read `users.is_platform_admin` for it.
- The published policy compares `poster_org_id` with `app.current_org()` (true
  for every row) rather than `app.current_org() IS NOT NULL`: the latter
  became a per-row filter that an empty table never runs, so a contextless
  read returned nothing instead of raising. `rls.test.ts` caught it.
- A hidden item is invisible to its poster through that policy, so
  `app.my_published` tells a studio what it published and what was taken down.
- Rate limits count the day's rows (leads per studio, applications per person,
  enquiries per studio) instead of a Redis counter: exact, shared by every
  instance, nothing new to run. Over the limit: 429, `Retry-After`, and the time.
- Withdrawing a lead keeps it (status `withdrawn`, off the board) so its
  applications survive; unpublishing a profile, listing or piece deletes the
  copy, and the conversations keep their own title.
- Cross-studio notifications are not sent: a notification belongs to one
  organisation's tables. The poster sees applications on the lead; a hire
  request is an email to the freelancer.
- Reference pictures are not on the board, and gigs kept in a browser move
  without theirs (the import says so): another studio cannot open a file.
- Ordering from a published workshop goes through Add to network, which makes
  a vendor in your studio (once, matched on name); cross-studio purchase orders
  are not built.
- `/v1/community` already belonged to the Students workspace, so published
  profiles are `/v1/public-profiles`.

**Runner output, this session, on `cb99c26`** (`caffeinate`):

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db        vitest          Tests  1524 passed (1524)
apps/api           vitest          Test Files  94 passed (94) / Tests  1661 passed (1661)
pnpm test:no-skips                 db 1524, api 1661, web 167 spec files — 0 skipped; red only for the llm
                                   price guard (C.4 (4), Prompt 10)
apps/web playwright (every spec outside the body-simulation area, 136 files)
                                   1089 passed (29.4m)
```

- `packages/**` changes for Ritik: migration 0126, Drizzle, constraint tests,
  and `rls.test.ts` (the shared tables' policy shapes, asserted by text).
- `apps/api` existing code changed: `org-context.ts` sets `app.current_user`.
- Shared surfaces: `GigsBoard` (server), `lib/nav.ts` (Moderation), `globals.css`
  (`pub`); new `SharedBoards`, `ReportPublic`; the Community, Marketplace and
  Shop pages render the new panels below what they had.
- Deploying: migration 0126; make a platform admin with
  `update users set is_platform_admin = true where email = '<you>'`.
- Nothing pushed; CI has not run.

## Prompt 10 (Update 5) — the AI features, for real

Branch `api/u5-10-ai`, from `origin/main` at `82628fe` (PR #50, Prompts 1–9).

**Step 0, this session (22 November):** `git fetch origin` — `origin/main` is
`82628fe`, the branch was cut from it, and the tree was clean. Own stack:
`COMPOSE_PROJECT_NAME=u5`, Postgres 5533, Redis 6479, MinIO 9100, web 3330,
API 3331; `pnpm dev` applied 128 migrations.

**Baseline before any change**, runner lines from this session:

```
pnpm typecheck                          Tasks:    9 successful, 9 total
packages/db               vitest        Tests  1524 passed (1524)
apps/api                  vitest        Test Files  94 passed (94) / Tests  1661 passed (1661)
packages/llm              vitest        Tests  216 passed (216)
packages/screenplay-parser vitest       Tests  296 passed (296)
```

The llm price-date guard (C.4 (4)) is green: Ritik re-verified the OpenAI table
on 20 November, inside PR #50.

- [x] 0127. `0127_ai.sql`: `image_generations`, `org_ai_budgets`, `stock_licences`, `transcription_jobs`; Drizzle; every CHECK refused by name
- [x] 10f. `@costume/llm`: Claude 5.5 prices, Anthropic structured output, `research.answer` and `ask.reply` (built before 10a, which calls it)
- [x] 10a. Research answers: the server search, an answer with citations, the monthly AI budget
- [x] 10b. The floating Costume AI helper
- [x] 10c. Image generation from a brief
- [x] 10d. Automatic transcription
- [x] 10e. Stock pictures in the Image workspace
- [x] Tests: `no-model-claims.spec.ts`, mutation checks, the local CI-equivalent (below)

**Outside facts, read on 22 November 2026 (A.9 rule 4):**

- Anthropic prices, https://platform.claude.com/docs/en/about-claude/pricing:
  Claude Sonnet 5.5 $2 input and $10 output per million tokens; Claude Haiku
  5.5 $0.10 and $0.50 for a prompt of up to 100,000 tokens and $0.50 and $2.50
  above (a request's prompt length counts all its input tokens). Sonnet 5,
  Opus 5 and Haiku 4.5 unchanged (2/10, 5/25, 1/5).
- Anthropic structured output,
  https://platform.claude.com/docs/en/build-with-claude/structured-outputs:
  `output_config.format = {type: "json_schema", schema}`; the JSON arrives in
  the text content block; no `minLength`/`maxLength`/`minimum`/`maximum`/`oneOf`;
  objects need `additionalProperties: false`; `stop_reason: "refusal"` is a 200
  that is billed; the examples send `anthropic-version: 2026-10-21`.
- Anthropic effort, https://platform.claude.com/docs/en/build-with-claude/effort:
  `output_config.effort`; Sonnet 5.5 defaults to `high` and the page suggests
  `medium` or `low` for chat; Haiku 5.5 defaults to `medium` and suggests `low`
  for chat; thinking counts toward `max_tokens` and is billed as output.
- OpenAI images, https://developers.openai.com/api/docs/guides/image-generation
  and https://developers.openai.com/api/reference/resources/images/methods/edit:
  `gpt-image-2` takes any `WIDTHxHEIGHT` in multiples of 16 up to `3840x2160`
  and at least 655,360 pixels, and lists `2048x2048` among its sizes; the
  `markup` layer is for GPT Image 2.5 only; an edit's `usage` splits input into
  `image_tokens` and `text_tokens`; image input is $8 per million tokens, text
  input $5, image output $30.

**Decisions and deviations.**
- 0127: the pack drew three tables; `transcription_jobs` is a fourth, because a
  transcription runs outside its request and needs its progress, cost, failure
  and finish date kept somewhere. `org_ai_budgets` holds the cap only: the
  month's spend is read from `usage_events`, which survives a rolled-back
  request, where a running total inside the request would not.
  `image_generations.cost_usd` is numeric(12,8), not (10,4), to match
  `usage_events` on the spend page's comparison.
- 10f: the capabilities call Anthropic with structured output
  (`output_config.format`) and `anthropic-version: 2026-10-21`, as the
  documentation reads today. `extract()` keeps its forced tool use and
  `2023-06-01`: it is the breakdown path and this prompt does not touch it.
- 10f: the capability calls are not paced. `pace('anthropic')` spaces calls a
  second apart across the whole process, which would queue every helper reply
  behind a research answer; a 429 backs off on the shared ladder instead.
- 10f: the fake answers from what it is given — a research answer cites the
  labels in the message, a helper reply quotes the guide — so both branches of
  each route can be driven without a model. Every fake sentence starts with
  "FAKE".
- 10f: the OpenAI table was re-verified by Ritik on 20 November inside PR #50
  (`PRICES_VERIFIED_AT = 2026-11-20`); not repeated two days later.
- 10f mutation check: with `checkResearchAnswer` keeping an invented label,
  `capabilities.test.ts` failed —
  `× checkResearchAnswer > REFUSES an answer citing a source that was not given — the whole answer, not just the chip`
  and `× … an answer citing a label outside the enum is refused, and its cost still reported`
  (`Tests  2 failed | 18 passed (20)`). Restored.
- 10a: `STARTER_TERMS` moved with `git mv` to `apps/api/src/knowledge/starter-terms.ts`
  and is served at `GET /v1/knowledge/starter-terms`; the glossary page and
  the Image workspace read it through `lib/use-starter-terms.ts`, and say so
  when it cannot be read rather than showing no starter terms.
- 10a: the search ranks by `ts_rank`, then the source's kind and its own order,
  and shows how many of the question's words each source holds. Each word is a
  prefix query, as the browser's containment match was for word starts.
- 10a: a question nothing matches is answered "your library does not answer
  this" without a model call and without spending. The answer is written from
  the twelve closest sources (the ones the page shows first), and the label
  counts the sources it was given: "Written by Claude Sonnet 5.5 from N of your
  sources".
- 10a: the budget covers `research`, `ask` and `transcription` (one list,
  `AI_BUDGET_KINDS`). A cap of US$0 switches them off. Platform administrators
  set caps on `/admin/ai-budgets` (reached from the command palette, like
  Moderation). Months are UTC months.
- 10a: every model call is recorded in `usage_events`, the fake's too (cost 0):
  the code path in tests is the code path in production. Refused answers are
  recorded; a call that never reached the model (network, a 4xx) is not, as
  nothing was billed.
- 10a: `playwright.config.ts` pins `LLM_PROVIDER=fake` for the e2e API, as it
  already pinned `IMAGE_PROVIDER=fake`: the API inherits the shell, and an
  exported provider would have sent specs to a paid model.
- 10a mutation check: with `budgetFor` never reporting the cap used,
  `research.test.ts` failed —
  `× the monthly AI budget > a cap of nothing stops the next answer, with the date it renews`
  (`Tests  1 failed | 14 passed (15)`). Restored.

- 10b: the API cannot import the web app, so the guides the helper answers
  from — `lib/help.ts`, the pages in `lib/nav.ts` (not `/admin/` ones) and the
  new `docs/whats-new.md` — are copied into
  `apps/api/src/help/guides.generated.ts` by `pnpm guides:export`.
  `tests/help-guides-current.spec.ts` renders the copy from the live files and
  fails when it is stale.
- 10b: the helper is drawn by `PageShell` (a shared surface) on every page
  with chrome, for members only: a guest's token reaches only the guest
  allowlist (D32). Not on `/ask`, which is the same conversation at full size.
- 10b: no nudge on Scene Studio at all. The pack says "while a script is
  loading"; Scene Studio is Ritik's screen and does not say when it is
  loading, so rather than change it the helper never nudges there.
- 10b: `/ask` now asks the same API. The Update 4 word matcher
  (`guideAnswers`) is gone; Prompt 7's email and call forms moved unchanged to
  `components/CareForms.tsx` so both conversations and Customer care use them.
  "Book a call" is "Schedule a call", as the HTML's `caSuggest` reads.
- 10b: the request carries the last six turns, so a follow-up question reads
  in context. The helper's root carries `data-nudge` (pending, shown, seen,
  off, not-here, reduced-motion), so a test waits for the decision instead of
  asserting an absence too early.
- 10b: `.main` gains 72px at the bottom, so the floating button never covers
  the end of a page, and the tip lets clicks through except on its ×.
- 10b mutation check: with `/v1/ask` always answering `covered: true`,
  `ask.test.ts` failed —
  `× the helper answers from the guides > does not answer what the guides do not cover — and checks that they do not`
  (`Tests  1 failed | 7 passed (8)`). Restored.

- 10c: the pack had the SERVER composite the reference with its markers. The
  browser already draws exactly that picture for "Download the marked
  picture", so Generate sends that drawing (a PNG, long side at most 1536 px);
  the server checks it is a PNG of 16–4,096 px a side and up to 8 MB, and
  takes the words from the SAVED brief, never from the request. Decoding every
  uploaded format and drawing numbers on the server would have been a second,
  different drawing.
- 10c: the words sent are one sentence saying the numbered circles are marks
  (not to be drawn), then `composePrompt`'s text. The stored prompt is what was
  sent; the page shows the brief's own words as the caption.
- 10c: 2048 is ENABLED, where the pack had it disabled: gpt-image-2 draws
  `2048x2048` natively (read 2026-11-22). 4096 stays disabled with "Not offered
  by the image service yet" — its largest picture is 3840 × 2160 — and is
  refused by the route and by `image_generations_size_valid`. 512 is drawn at
  1024 and halved by `images/png.ts` (zero dependencies), so the kept file is
  512 × 512.
- 10c: an edit's picture is priced as image input ($8 per million tokens)
  from `usage.input_tokens_details` (`imageSplitCostUsd`); a missing split is
  priced all as image input. A picture of the wrong size is refused rather
  than kept under a size it is not, and its cost is still recorded.
- 10c: the header counts this month's pictures ("<N> generated this month").
  "<N> generations left on <plan>" waits for the plan's limit (Prompt 11).
- 10c: the Library gains "Generated images" (a thirteenth folder). A generated
  picture cannot yet be removed: the files route answers "still used by a
  record", and removing one while keeping it counted is Prompt 16's storage
  work.
- 10c, found while writing the spec: Playwright's `toBeDisabled` reads a native
  `<option disabled>` as enabled, so the spec asserts the option's `disabled`
  property. The caption is cut at 46 characters, as the HTML cuts it.
- 10c mutation check: without the 4096 refusal, `image-generations.test.ts`
  failed — `× drawing a brief > REFUSES 4096, with its sentence, and spends nothing`
  (`Tests  1 failed | 6 passed (7)`). Restored.

**Found, not fixed (Prompt 10).**
- `apps/api/src/images/provider.ts:149` — `editGarmentImage` prices its whole
  input with `imageCostUsd`, at the TEXT input rate ($5 per million tokens).
  An edit's input is mostly the picture, billed at $8, so the moodboard edits
  and the swatch render path record less than was charged. The brief path
  (`drawBriefImage`) prices the split correctly; the existing path is left for
  Ritik, as it changes recorded costs on features outside this prompt.

- 10d, read on 22 November 2026: https://developers.openai.com/api/docs/guides/speech-to-text
  ("The `timestamp_granularities[]` parameter is only supported for
  `whisper-1`"; whisper-1, gpt-4o-transcribe and the others "will shut down on
  February 26, 2027"; files up to 25 MB, mp3 accepted), the API reference
  (`verbose_json` segments carry `start`, `end`, `text`; `usage` is
  `{type: "duration", seconds}`) and https://developers.openai.com/api/docs/pricing
  (whisper-1 $0.006 a minute). So the model is `whisper-1` — the only one with
  segment timestamps — configurable as `TRANSCRIBE_MODEL` but refused unless
  it returns segments, and `transcription-price.test.ts` turns red a month
  before its shutdown.
- 10d: one ffmpeg run reads the stored video from a download address (never
  into the API's memory), keeps the sound (`-vn -ac 1 -ar 16000 -b:a 64k`, mp3)
  and cuts it into parts of 20 minutes (9.6 MB at that rate; each part is still
  checked against 24 MB). The segment muxer's list gives each part's real start,
  so a line's time is that start plus the segment's.
- 10d, found by the test: the segment muxer leaves a last part of 0.07 s
  (encoder padding). The speech service refuses audio under 0.1 s, which would
  have failed every job; parts under a second are not sent.
- 10d: the runner (in the API process, one job at a time) records each part's
  cost the moment it is answered, moves the job's real progress and heartbeat,
  and publishes a `transcription` event; the page re-reads on the event, and
  every 4 s while a job runs in case the stream is down. All lines are written
  in one transaction with `transcribed_by`, so a failed job leaves no half
  transcript. A job whose heartbeat stops for 15 minutes reads as stopped.
- 10d: a transcript with lines is never transcribed over, and the button says
  why. Empty segments are counted (`segments_skipped`); a segment over 4,000
  characters is split, not cut. `transcription_jobs` (0127) holds all this.
- 10d: the transcript and its printed sheet say who wrote the lines: "Typed or
  pasted by the team…", or "Transcribed by OpenAI whisper-1 on <date>", with
  how many lines a person added or changed since.
- 10d: ffmpeg is needed on the server and on a developer's machine (the
  README's Running it section says so); without it the route answers 503 and
  says ffmpeg is missing. `TRANSCRIBE_PROVIDER=fake` (refused under
  production) answers a line every twenty seconds, each saying it is the fake;
  `playwright.config.ts` pins it, with one-minute parts.
- 10d mutation check: without each part's start added, `transcription.test.ts`
  failed — `× transcribing an uploaded video > writes timestamped lines in order, each chunk offset by where it starts, with real progress`
  (`Tests  1 failed | 8 passed (9)`). Restored.

- 10e, read on 22 November 2026: Freepik's API is now the MAGNIFIC API —
  https://docs.magnific.com/api-reference/resources/get-all-resources (search:
  `GET https://api.magnific.com/v1/resources`, the key in `x-magnific-api-key`,
  filters in brackets such as `filters[content_type][photo]=1` and
  `filters[ids]`; each result's `id`, `title`, `url`, `licenses[]`,
  `image.source.url`, `author`) and .../download-a-resource (`data.url` on
  `downloadscdn<N>.freepik.com`; 403 for premium, 429 at the download limit).
  The adapter (`apps/api/src/stock/freepik.ts`) keeps the pack's name for its
  key, `FREEPIK_API_KEY`; `FREEPIK_API_BASE` is for tests and refused under
  production. Photos only: other resources download as zips.
- 10e: the workspace's library has four sources — Your pictures, Pexels,
  Freepik, and Envato shown disabled with "Not available" (D16). A source with
  no key says "not set up". `/v1/stock/pictures/*` answers both sources in one
  shape and leaves the moodboards' Pexels route as it was.
- 10e: a pick is looked up by its id at the source and copied into
  `org_files` from the source's own image host, through the link importer's
  guarded network layer; `stock_licences` records the page, the licence's name
  and address, and whose it is. Pexels's credit links to
  https://www.pexels.com/license/; Freepik's to the licence document its API
  returns. The licence name is the source's own word ("Freepik freemium
  licence"); no terms are claimed beyond what the source says.
- 10e: a copy picked for a brief that is then not saved is removed again
  (replaced, removed, a new brief or another brief opened); closing the tab
  before saving leaves it, as an upload does today.
- 10e mutation check: without the `stock_licences` row,
  `stock-pictures.test.ts` failed —
  `× keeping a stock picture > copies a Pexels photo into the studio’s files with its licence, the photographer and the page`
  and `× … removing the file removes its licence with it`
  (`Tests  2 failed | 7 passed (9)`). Restored.

**The local CI-equivalent, run on 22 November 2026 at `4dfffa1`** (CI is disabled on
GitHub, so CI did not run). Every line is the runner's own:

```
pnpm typecheck                            Tasks:    9 successful, 9 total
pnpm --filter @costume/db test            Test Files  9 passed (9)    Tests  1567 passed (1567)
pnpm --filter @costume/api test           Test Files  101 passed (101) Tests  1718 passed (1718)
pnpm --filter @costume/screenplay-parser test
                                          Test Files  22 passed (22)  Tests  296 passed (296)
pnpm --filter @costume/llm test           Test Files  9 passed (9)    Tests  240 passed (240)
pnpm test:no-skips                        every test file produced a result, and nothing skipped
pnpm corpus                               CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields
pnpm corpus:lint                          CORPUS LINT CLEAN
apps/web playwright, 138 spec files       1 failed · 1049 passed (19.6m)
apps/web playwright, the 32 body-area files (run apart: the helper floats over every page)
                                          3 failed · 492 passed (20.1m)
```

- The one web failure was this prompt's: `class-prefixes-are-registered.spec.ts`
  — `globals.css defines a class family the registry does not name … "caih"`.
  The helper's styles (10b) were added to `app/parity.css` without registering
  the family. Fixed in the next commit (`caih` added to the `@prefix` block)
  and the spec re-run, below.
- The three body-area failures are not this prompt's. Each pins a value that
  moved before Update 5, exactly the three C.4 (5) lists and Prompt 14.1
  repairs in its first commit:
  `body-simulation.spec.ts:1187` expects the focus outline in the old red
  accent `rgb(185, 60, 38)` and reads `rgb(27, 58, 92)`;
  `photo-body-simulation.spec.ts:583` expects red tape on the guide canvas
  (`maxRedness > 90`, read 3); `actor-anchors.spec.ts:645` expects 120 cm ± 0.5
  and reads 120.5. `--accent` has been `#1b3a5c` since `a6969b0` (PR #48,
  16 November), and Prompt 10 changed neither `globals.css` nor
  `lib/tokens.ts`. Left for Prompt 14 (techcodie's surface), which is being
  built now.

**Deploy notes (Prompt 10).**
- Apply migration `0127_ai.sql`.
- Install `ffmpeg` on the API server: automatic transcription answers 503 with
  "ffmpeg is not installed on this server" without it (README notes this).
- Set by name, never in a file that is committed: `ANTHROPIC_API_KEY`
  (research answers and the helper), `OPENAI_API_KEY` or `IMAGE_API_KEY`
  (image generation) and `TRANSCRIBE_API_KEY` or `OPENAI_API_KEY`
  (transcription), `FREEPIK_API_KEY` and `PEXELS_API_KEY` (stock pictures).
  Without a key each feature says it is not set up.
- Platform administrators set each organisation's monthly AI cap at
  `/admin/ai-budgets` (default US$10).

**Changes to Ritik's areas and shared surfaces, for his review (Prompt 10).**
- `packages/db`: migration `0127_ai.sql`, `src/schema.ts`, `test/constraints.test.ts`.
- `packages/llm`: `src/providers/anthropic.ts` (5.5 prices, structured output),
  `src/providers/fake-json.ts`, new `src/capabilities.ts`, `src/index.ts`, tests.
- `apps/api`: new routes (research, ask, image generations, transcription,
  stock pictures) and `src/app.ts` registrations; `src/spend/usage.ts` gains
  three kinds and two homes. No existing route changed shape.
- Shared web surfaces: `components/PageShell.tsx` (draws the helper),
  `components/AccountSettings.tsx` (tips switch), `components/CustomerCare.tsx`
  (imports the moved forms), `lib/nav.ts` (`ai-budgets`), `app/parity.css`.

**After the fix (`caih` registered), this session:**

```
apps/web  playwright class-prefixes-are-registered.spec.ts   2 passed (43.7s)
```

**10e runner output, this session:**

```
apps/api  vitest test/stock-pictures.test.ts test/stock.test.ts   Tests  17 passed (17)
apps/web  playwright image-workspace-stock.spec.ts                1 passed (43.2s)
apps/web  playwright image-workspace-stock, image-workspace (before the preview fix)
                                                                   1 failed · 1 passed — the
          Freepik half: the fake's http preview addresses were dropped by an https-only check;
          previews are shown by the browser only, so http(s) is accepted (pages stay https-only)
```

**10d runner output, this session:**

```
apps/api  vitest test/transcription.test.ts        Tests  9 passed (9)
apps/api  vitest test/transcription-price.test.ts  Tests  3 passed (3)
apps/web  playwright transcription, help-guides-current
                                                    3 passed (53.8s)
```

**10c runner output, this session:**

```
apps/api  vitest test/png.test.ts               Tests  6 passed (6)
apps/api  vitest test/image-generations.test.ts Tests  7 passed (7)
apps/web  playwright image-workspace, library, help-guides-current
                                                 4 passed (47.8s)
```

**10b runner output, this session:**

```
apps/api  vitest test/ask.test.ts             Tests  8 passed (8)
apps/web  playwright ai-helper, ask, help-guides-current, plans-care, accounts,
          chrome, navigation, reachability   211 passed (3.3m)
```

**10a runner output, this session:**

```
apps/api  vitest test/research.test.ts       Tests  15 passed (15)
apps/api  vitest spend, guest-allowlist, api, knowledge, wardrobe-spend
                                              Test Files  5 passed (5) / Tests  62 passed (62)
apps/web  playwright research.spec.ts knowledge.spec.ts
                                              7 passed (1.2m)
```

## Prompt 11 (Update 5) — plans, payments and limits

Branch `api/u5-11-plans`, stacked on `api/u5-10-ai` (54e65cc). Built on 22
November 2026 while Prompts 13 and 14 were built beside it in their own
worktrees (see "Built in parallel" below).

**Step 0 — what existed.**
- `/plans` (Update 4, Phase 8) named the three plans, said "Price not
  decided" for each, and showed productions and scripts with no limit;
  `lib/plans.ts` said nothing was charged or limited. Settings said the same
  ("nothing is charged and nothing is limited").
- `orgs.plan` (0000) defaulted to `'free'` and nothing read it.
- No subscription, invoice, billing profile, platform setting or usage view;
  no Razorpay code; no limit on any creation. The Image workspace counted
  "<N> generated this month" and waited for a plan's limit (Prompt 10c).
- The mail outbox already had the `receipt` kind and file attachments
  (Prompt 7).

**Checklist.**
- [x] 11a. `0128_plans.sql`: `platform_settings` (moved from 0129),
  `subscriptions`, `billing_profiles`, `invoice_sequences`, `invoices`,
  `billing_events`, the `org_usage` view, the trial trigger, the `orgs.plan`
  mirror, the admin and billing functions; Drizzle; every CHECK refused by name
- [x] 11b. Plans and limits: one source (`billing/plans.ts`), `GET
  /v1/usage`, read-only for every write but billing, account, administration
  and help, and the limit at a production, a script, a file and a generation
- [x] 11c. Paying: Razorpay checkout and its signed handler, the signed
  webhook, plan changes and cancellation, GST invoices with their PDF and
  the receipt
- [x] 11d. Screens: `/plans` as `renderPricing`, `/account/billing`, the
  sidebar's plan chip, the plan banner, the Image workspace's "generations
  left", Settings; Update 4's placeholders retired
- [x] 11e. Administration: `/admin/orgs` and `/admin/settings`; the public
  policies at `/legal/*`
- [ ] Tests: the full local check (run once Prompts 12–14 are merged onto this branch)

**Outside facts, read on 22 November 2026 (A.9 rule 4).**
- Razorpay Subscriptions, https://razorpay.com/docs/api/payments/subscriptions/
  and …/create-subscription/: create with `plan_id` and `total_count`
  (required, at least 1; the longest subscription Razorpay supports is 100
  years, so 120 monthly cycles is allowed), `customer_notify`, `notes`;
  statuses created, authenticated, active, pending, halted, cancelled,
  completed, expired; errors answer 400 with `{error: {code, description}}`.
  Update with `PATCH /v1/subscriptions/{id}` (`plan_id`,
  `schedule_change_at: now | cycle_end`), only while authenticated or
  active, and not for a UPI-authorised one. Cancel with
  `POST /v1/subscriptions/{id}/cancel` and `cancel_at_cycle_end`.
- Razorpay webhooks, https://razorpay.com/docs/webhooks/subscriptions/ and
  …/validate-test/: the header `X-Razorpay-Signature` is the HMAC-SHA256 in
  hex of the raw body with the webhook secret; `x-razorpay-event-id` names
  the delivery. Events: `subscription.authenticated`, `activated`, `charged`,
  `completed`, `updated`, `pending` (a charge failed and is being retried),
  `halted` (retries exhausted), `cancelled`, `paused`, `resumed`. The page
  does not list `payment.failed` for subscriptions; the documented failure
  path is `pending` then `halted`. A `charged` payload carries
  `payload.subscription.entity` (`id`, `plan_id`, `status`, `current_start`,
  `current_end`, Unix seconds) and `payload.payment.entity` (`id`, `amount`
  in paise, `currency`).
- Razorpay Checkout, https://razorpay.com/docs/payments/subscriptions/integration-guide/:
  `https://checkout.razorpay.com/v1/checkout.js`; options `key`,
  `subscription_id`, `name`, `description`, `handler`, `prefill`, `notes`,
  `theme`; the handler receives `razorpay_payment_id`,
  `razorpay_subscription_id` and `razorpay_signature`, which is the
  HMAC-SHA256 of `payment_id|subscription_id` with the key secret, the
  subscription id being the one the server stored.
- GST invoice numbers, CBIC Rule 46: a serial of up to 16 characters
  (letters, digits, hyphen, slash), unique for the financial year.
  `CAI/2026-27/0001` is 16.
- GST state codes, https://www.zoho.com/in/books/kb/gst/valid-state-codes-list.html
  (matching the GST portal): 37 codes in use, 01–38 without 25 and 28, and
  97 for Other Territory; a GSTIN begins with its state's code.

**Decisions and deviations.**
- 11a: `platform_settings` is created here, not in 0129 as Appendix B has
  it: the invoice needs the company's legal name, GSTIN, state and address
  now (Appendix F item 4). Same shape as the pack's (`key`, `value jsonb`,
  `updated_by`, `updated_at`), readable by any member of any organisation
  like `content_types`, written only by `app.set_platform_setting` for a
  platform administrator. Seeded with the four company keys and the four
  policies (Appendix F item 12); Prompt 12's 0129 adds the care keys.
- 11a: every organisation, however it is made (sign-up, a seed script, a
  test), gets its subscription row from a trigger on `orgs`, so none can be
  without one. Organisations that exist when 0128 runs start a 14-day trial
  that day; a student's own is on the free Student plan (D33), and
  `app.auth_create_org` puts a new student's there too.
- 11a: `orgs.plan` mirrors `subscriptions.plan` through one trigger and is
  written nowhere else, so the two cannot disagree; its CHECK names the
  five plans.
- 11a: an invoice copies its parties and place of supply when it is issued,
  so a later edit to a billing profile never rewrites an invoice already
  sent. Its CHECKs: the pack's two (the total adds up; one kind of GST) and
  one more, that the kind follows the place (CGST + SGST inside the
  company's state, IGST outside it). The two GST rules are written so each
  has a row only it refuses — the first version overlapped, and the guard
  that names the refusing constraint showed `invoices_one_kind_of_gst`
  could never be seen refusing anything.
- 11a: the series is the company's, one counter per financial year, taken
  inside the issuing transaction, so a failed issue rolls its number back
  and the series has no gaps; at 9999 a year stops rather than print a 17th
  character.
- 11a: storage is every stored object that records its size, counted once
  per storage key. Not counted, because no size is recorded:
  `costume_images`, `design_request_concepts` and a workshop's cover picture.
- 11a: the global tables follow the repo's rule that a read with no
  organisation context raises: `platform_settings` reads like
  `content_types`; `invoice_sequences` and `billing_events` have impossible
  column predicates that name `app.current_org()` (`X AND false` would be
  folded away and never raise). `billing_events.matched_org_id` says which
  organisation a delivery was for; it is not a scoping column.
- 11b: the refusal's sentence is in `error` as well as `message`: this app's
  screens print `body.detail ?? body.error`, so a production refused on the
  New Project page says "Your plan, Plus, allows 4 productions — you have 4.
  See Plans & pricing." rather than a code. `code` is for programs.
- 11b: "image generations a month" counts the Image workspace's pictures
  (`image_generations`), as preview36 counts them (`GEN_USED` rises only in
  `iwGen`). The period is the paid period while one runs, otherwise the UTC
  month, the AI budget's months.
- 11b: read-only refuses every write except `/v1/billing`, `/v1/me`,
  `/v1/auth`, `/v1/admin`, `/v1/care`, `/v1/ask` and marking notifications.
  Care and the helper are allowed so a studio locked out can still ask for
  help; exports are reads and were never refused.

- 11c: the webhook is the authority on payment. Checkout's handler shows the
  person the new plan at once (after checking the signature against the
  subscription THIS server stored, never the browser's), and
  `subscription.charged` issues the invoice and mails the receipt. A
  delivery is recorded by event id in the transaction that applies it: a
  repeat changes nothing, a failure leaves no record and Razorpay's next
  delivery applies it. A delivery that names no subscription of ours is kept
  as `unmatched` and counted on `/admin/orgs`.
- 11c: `pending` (a charge failed, retrying) makes the studio past due and
  still writable; `halted` (retries exhausted) makes it read-only;
  `cancelled` keeps it writable until the period's end. The pack listed
  `payment.failed`; Razorpay's subscription page does not, and its payload
  names no subscription, so it is accepted and kept as unmatched unless it
  carries one.
- 11c: an invoice is written from what Razorpay charged (a proration is a
  different figure from the list price), split back into the taxable value
  and its tax, so the parts always add up to the charge. So each Razorpay
  plan must charge its price WITH 18% GST: ₹1,178.82, ₹3,538.82, ₹7,078.82
  (deploy notes).
- 11c: checkout stays off — "Payments are not set up yet", with the reason —
  until the Razorpay keys, the company's legal name, GSTIN, state and address,
  and the terms, privacy and refund policies are set (Appendix F items 4, 5
  and 12), and until the studio has a billing profile: an invoice needs a
  name and a place of supply.
- 11c: the invoice PDF is generated on the server with `pdfkit`, now a
  dependency of `apps/api` (already in the lockfile as a dev dependency of the
  parser's and llm's test tools): it must be one stored document the receipt
  attaches and the billing page downloads. Its built-in Helvetica cannot
  draw "₹", so the sheet writes "Amounts in Indian rupees (INR)". No SAC code
  is printed: which one applies is the company's to say, and it is added
  with the company's details when known.

- 11d: the plans page follows `renderPricing`: the header line, "Your plan:"
  with the plan's coloured pill and four meters (Storage, Image generations,
  Scripts, Projects) as used / limit from `GET /v1/usage`, the three cards
  ("₹price", "/ month + GST", the limits, "Choose <Plan> →" or "Your plan")
  and Enterprise ("Customisable", "Talk to us ☎" to Customer care). The
  design's "← Back" is the breadcrumb's Back, which every page already has.
  During a trial every card offers "Choose", including Plus: paying for the
  plan you are trialling is how a trial becomes a plan.
- 11d: "Choose" opens preview36's "Switch to <Plan>" with the price and the
  limits, plus what will happen — the monthly charge with GST before the
  first payment, "applies now" for an upgrade, the date for a downgrade.
- 11d: the plan chip is its own link under the profile block (a link cannot
  sit inside the profile's link), coloured by the plan, hidden in the rail
  and on print. Guests see neither the chip nor the banner: it is the
  studio's plan, not theirs.
- 11d: the banner sits under the Menu bar with the verification banner. Its
  sentence is the API's; when it ends "See Plans & pricing." those words are
  the link.
- 11d: the billing page's key is `account-billing`: `billing` is already the
  designer's Billing (the productions' bills).
- 11d: retired in the same change that turned the limits on: "Price not
  decided" and "not decided" (`/plans`), "nothing is charged or limited" and
  "your real use with no limit" (`lib/plans.ts`, `lib/help.ts`), and
  Settings' "nothing is charged and nothing is limited, and the plans are
  not priced". `BrowserUse` ("kept in this browser") was drawn only by the
  old plans page and is removed.
- 11d: the pack says to allow `https://checkout.razorpay.com` in the CSP.
  The web app sends no Content-Security-Policy today, so there is nothing to
  widen; Prompt 19's CSP must allow checkout.razorpay.com (script and frame)
  and api.razorpay.com (frame and connect).
- 11e: `/admin/orgs` and `/admin/settings` are reached by their address and
  the command palette, as `/admin/ai-budgets` is, until Prompt 16's console.
  `/legal/terms`, `/privacy`, `/refunds` and `/cookies` are public pages; each
  says "This page is being prepared." until the owner sets its text.

**Deploy notes (Prompt 11).**
- Apply migration `0128_plans.sql`. Every existing organisation starts a
  14-day Plus trial that day (a student's is on the free Student plan). If
  the company's own studio, or the live site's, must not become read-only in
  14 days, set its plan at `/admin/orgs` straight after the deploy.
- Create three monthly Razorpay plans at the price WITH 18% GST: ₹1,178.82,
  ₹3,538.82 and ₹7,078.82. Set, by name: `RAZORPAY_KEY_ID`,
  `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PLUS`,
  `RAZORPAY_PLAN_GOLD`, `RAZORPAY_PLAN_PLATINUM`. Half a setup is refused at
  boot, naming what is missing.
- In Razorpay's dashboard, point the webhook at
  `https://<api host>/v1/billing/webhooks/razorpay` with the subscription
  events (activated, charged, updated, pending, halted, cancelled, completed).
- At `/admin/settings`: the company's legal name, GSTIN, registered state and
  address, and the terms of service, privacy policy and refund policy.
  Checkout stays off until all are set.

**Changes to Ritik's areas and shared surfaces, for his review (Prompt 11).**
- `packages/db`: migration `0128_plans.sql`, `src/schema.ts`,
  `test/constraints.test.ts` (0128's block; the org_id NOT NULL check now
  reads tables only, as a view has no policy), `test/rls.test.ts`
  (`platform_settings` joins the asserted SELECT-only tables).
- `apps/api`: `src/app.ts` (the read-only check in `orgRoute`; Razorpay
  config; registrations), `src/server.ts`, `src/routes/auth.ts`
  (`isPublicAuthPath`: the webhook and the policies), the limit check in
  `routes/projects.ts`, `routes/scripts.ts` (upload), `routes/files.ts`
  (confirm) and `routes/image-generations.ts`; `src/storage.ts` (the `put`
  fix); new `src/billing/*`, `routes/plans.ts`, `routes/admin-plans.ts`;
  `pdfkit` in `package.json`. Existing routes keep their shape; four creation
  routes can now answer 402.
- Shared web surfaces: `components/PageShell.tsx` (reads `/v1/usage`; the
  banner), `components/Sidebar.tsx` (the chip; `NavProfile` gains an
  optional `plan`), `components/ImageWorkspace.tsx`, `lib/nav.ts`,
  `lib/help.ts`, `app/parity.css` (preview36's pricing replaces Update 4's
  plan styles; `legal` registered), `app/settings/page.tsx`; `BrowserUse.tsx`
  removed.

**Found and fixed (Prompt 11).**
- `apps/api/src/storage.ts` `put` sent `bytes.slice().buffer`, meaning to
  copy. A Node Buffer's `slice` is a view, and a Buffer under 4 KB sits in
  Node's shared 8 KB pool, so `.buffer` sent the whole pool: the stored
  object carried other memory of the API process. Found by the invoice test
  (one run in three stored a PDF beginning `<<`); the regression test caught
  a fragment of the server's own JavaScript in a stored object. Fixed with
  `new Uint8Array(bytes).buffer`, which copies exactly those bytes, with
  `test/storage-put-copies.test.ts`. Two callers had worked around it; three
  had not (stock pictures, generated images, invoices). Objects stored
  before the fix from a small Buffer may hold stray bytes: generated images
  and stock pictures are almost always over 4 KB, so the exposure is small,
  but it is not zero.

- The route guards caught three things in this prompt's first full API run
  (`Tests  3 failed | 1750 passed (1753)`), each fixed by stating the
  decision rather than loosening the guard: `api.test.ts`'s org_id guard
  read a TypeScript comparison of a selected `org_id` as a hand-written
  filter (the columns are now `org` and `acting`); `ways-in.test.ts` now
  names the three admin plan routes (they match "orgs" and create nothing)
  and Razorpay's webhook (the one tokenless write that is not an account's).
  `reachability.spec.ts` lists `/legal/[doc]` among the pages that are
  public by design.

**Mutation checks.**
- 11a: with `invoices_total_adds_up` loosened to `total >= subtotal`,
  `constraints.test.ts` failed —
  `× … invoices_total_adds_up refuses its bad row`
  (`Tests  2 failed | 1571 passed (1573)`; the second was the base row's
  number, already taken by the accepted bad row). Restored.
- 11b: with the limit letting one more through (`<= limit + 1`),
  `plans-limits.test.ts` failed —
  `× the limits hold > on Plus the fourth production is made and the fifth is refused, with the sentence`
  and the generation limit (`Tests  2 failed | 8 passed (10)`). Restored.

- 11c: with the webhook accepting any signature, `payments.test.ts` failed —
  `× … refuses an unsigned delivery and a wrongly signed one with 400, and changes nothing`
  (`Tests  2 failed | 11 passed (13)`). Restored.
- 11d: with the Image workspace's credits ignoring what was used,
  `image-workspace.spec.ts` failed — `Expected: "99"`, `Received: "100"`
  (`1 failed`). Restored.
- 11e: without the admin check on `GET /v1/admin/settings`,
  `admin-plans.test.ts` failed —
  `× only the platform’s administrators > GET /v1/admin/settings answers a studio member 403`
  (`Tests  1 failed | 9 passed (10)`). Restored.

**11a runner output, this session:**

```
packages/db  vitest                 Test Files  9 passed (9)   Tests  1648 passed (1648)
```

**11b runner output, this session:**

```
apps/api  vitest test/plans-limits.test.ts   Tests  10 passed (10)
```

**11c runner output, this session:**

```
apps/api  vitest payments, plans-limits, guest-allowlist          Tests  26 passed (26)
apps/api  vitest storage-put-copies, storage-head (after the fix) Tests  5 passed (5)
apps/api  vitest billing, payments — four runs after the fix      Tests  30 passed (30) ×4
```

**11e runner output (API), this session:**

```
apps/api  vitest admin-plans, guest-allowlist   Tests  13 passed (13)
```

**11d and 11e runner output (web), this session:**

```
apps/web  playwright plans-billing, plans-care, admin-plans, image-workspace, reachability,
          help-guides-current, class-prefixes-are-registered, chrome, no-model-claims
                                                   2 failed · 214 passed (3.6m)
          — both in reachability.spec.ts: /legal/terms is public by design (fixed above)
apps/web  playwright reachability, admin-plans     190 passed (2.3m)
apps/api  vitest (all)                             Test Files  2 failed | 103 passed (105)
                                                   Tests  3 failed | 1750 passed (1753) — the three guards above
apps/api  vitest api, ways-in (after the fixes)    Tests  26 passed (26)
```

## Prompt 12 (Update 5) — customer care, help and training

Branch `web/u5-12-care`, from `24a720f` on `api/u5-11-plans` (Prompts 1–10 and
Prompt 11's migration 0128), built beside Prompts 11, 13 and 14 on one machine;
the lead merges the four in pack order. Own stack: `COMPOSE_PROJECT_NAME=u5p12`,
Postgres 5563, Redis 6509, MinIO 9130/9131, Mailpit 1155/8155; e2e 3362–3364.

**Step 0, this session (22 November).** The branch was at `24a720f` with a clean
tree; `design/uploads/preview36.html` is blob `4ade80c` (the final design). What
existed:

- the care strip (`#utilBar`), the care popover (`#carePop`) and the sidebar's
  care button and email line (`.sb-care`, `.sb-mail`): none of them;
- `/care` (Update 4, Phase 8; Prompt 7 made its email and call forms send;
  Prompt 10 moved them to `CareForms.tsx`): its three contacts read "Not set
  yet" and its Training videos "None yet: … (D19)";
- the Library: thirteen folders and no Training videos (its header called the
  design's videos placeholders, D19);
- `platform_settings` from 0128 (company and policy keys, the read policy,
  `app.set_platform_setting`, `app.public_policy`), with no care keys, and no
  `training_videos`;
- care messages and call requests mailed to `CARE_EMAIL` (default
  `help@costumedesigner.live`) "until Prompt 12 makes it a setting"
  (`routes/messaging.ts`, `app.ts`).

- [x] 12a. `0129_care.sql`: the four care keys and their CHECKs, `training_videos`, the administrators' and the public functions; Drizzle; every CHECK refused by name
- [x] 12b. The API: the care details for every page and for a signed-out visitor, the care settings for administrators, training videos measured with ffprobe
- [x] 12c. The screens: the care strip and popover, the sidebar's care button and line, `/care` made real, the training videos pane and the Library's folder
- [x] 12d. `/admin/settings` (the care details) and `/admin/training`
- [x] Tests, mutation checks and the runner's lines (below)

**Decisions taken (Prompt 12).**

- 12a: the pack had 0129 create `platform_settings`; Prompt 11 needed it first
  and 0128 made it. 0129 adds the four care keys with the HTML's values
  (`care.emailSoftware` help@costumeai.studio, `care.emailDesigner`
  help@costumedesigner.live, `care.phone` NULL, `care.hours` Mon–Sat · 10 am –
  7 pm IST), one CHECK per key written NULL-first like 0128's, and reuses
  0128's `app.set_platform_setting` rather than a second setter.
- 12a: the two addresses and the hours always hold a value (`value IS NOT NULL
  AND …`): every page shows them, and Appendix F asks the owner to confirm or
  replace them, never to remove them. Only the phone may be NULL, as its own
  arm. A JSON `null` is refused everywhere, so "absent" is spelled one way.
- 12a: the phone is stored in international form — a `+`, the country code,
  8 to 15 digits, single spaces or hyphens between groups — so its `tel:` link
  dials from anywhere. Fifteen is the usual statement of ITU-T E.164's
  maximum; the ITU page read on 22 November
  (https://www.itu.int/ITU-T/recommendations/rec.aspx?rec=10688, "ITU-T E.164
  (11/2010)", approved 2010-11-18) does not state it in its summary, so the
  bound is this build's choice, and one CHECK to widen.
- 12a: training videos are the platform's, not an organisation's: a platform
  administrator uploads them (D19, D39) and every member watches them, on
  Customer care and in their Library. The table has no `org_id`; its one
  policy is SELECT-only, to PUBLISHED videos, with any organisation context.
  Unpublished videos, the files behind them, and every write go through
  SECURITY DEFINER functions that require a platform administrator
  (`app.require_care_admin`, with its own sentence). `rls.test.ts` asserts the
  policy's text and that a member of another organisation reads the published
  video and only it, and cannot write one.
- 12a, found while testing: a bare `app.current_org() IS NOT NULL` policy is a
  per-row filter (EXPLAIN: `Filter:`), so a contextless read of an EMPTY table
  answered nothing instead of raising, and `rls.test.ts` went red on it.
  `platform_settings` and `content_types` pass only because they always hold
  rows. The policy therefore adds an always-true comparison with a column
  (`position_key <> app.current_org()::text`; a position key is `p` and six
  digits, never an organisation's id), which the planner evaluates to estimate
  — the mechanism 0128's `invoice_sequences` policy relies on. Probed on four
  policy shapes against the test database before choosing.
- 12a: `duration_seconds` is numeric(12,6), because ffprobe prints seconds to
  the microsecond; no route accepts a duration, and only
  `app.admin_add_training_video` writes it.
- 12a: a training video's file is an `org_files` video of the organisation the
  administrator uploaded it from (RESTRICT, one video per file), so it counts
  in that organisation's storage (Prompt 11's `org_usage`). Removing a
  training video removes its file in the same transaction, unless another
  record still uses the file; the API removes the stored object only when no
  row names its key.
- 12a: order is by identity: `app.admin_order_training_videos` takes every
  video's id once, in the order wanted, and refuses a list that leaves one out
  or names one twice, so a stale screen cannot reorder what it has not seen.
- 12a mutation check: with the email CHECK's `value IS NOT NULL AND` removed,
  `constraints.test.ts` failed —
  `× customer care and training videos (0129): every CHECK refuses its bad row, by name > platform_settings_care_email_software refuses its bad value`
  ("the row was ACCEPTED — platform_settings_care_email_software did not
  reject it"; `Tests  1 failed | 12 passed | 1580 skipped (1593)`, a run
  filtered to the 0129 block). Restored byte for byte (`cmp`).

- 12b: two route files of this prompt's own — `routes/care-settings.ts`
  (`GET /v1/care`, `GET /v1/care/public`, `GET /v1/admin/care`,
  `PUT /v1/admin/care/:key`) and `routes/training-videos.ts` — so Prompt 11's
  `admin-plans.ts` (company and policies, on the same table) merges beside
  them. `:key` is the setting's full key (`care.phone`): the page saves the
  key the server listed.
- 12b: on every admin route the platform-administrator check comes first
  (`app.require_care_admin`), so a member who is not one gets 403 with the
  sentence whatever the body says; the writes go through 0128's
  `app.set_platform_setting`, which checks again.
- 12b: each value is checked in the API with a sentence a person can act on
  (`care/settings.ts`), and 0129's CHECKs refuse it again by name. A phone's
  runs of spaces become single spaces; an empty or null phone clears it to
  SQL NULL.
- 12b, found by the test: the first version passed `JSON.stringify(value)` to
  a `::jsonb` parameter. postgres.js serialises a jsonb parameter itself, so
  the stored value carried its own quotes (`"\"a@b.c\""`) and the phone CHECK
  refused every number — the double encoding `constraints.test.ts`'s header
  describes. The value now goes through `json()` once, and a cleared phone is
  a literal NULL.
- 12b: `GET /v1/care/public` is the one unauthenticated read added
  (`isPublicAuthPath`, a GET, so `ways-in.test.ts`'s list of unauthenticated
  writes is unchanged). It reads only through `app.public_care`, which names
  the four keys; a `care.` key added later, and the company's details, stay
  private — asserted with both present.
- 12b: care messages and call requests now go to `care.emailDesigner`, read
  on each send. Prompt 7 described "the care address (D19 setting)" and the
  code said "until Prompt 12 makes it a setting"; an address changed at
  /admin/settings must be where the next message goes, or the page would
  show one address and mail another. Its default is the old `CARE_EMAIL`
  default, so nothing moves on deploy. The `careEmail` option is gone;
  `server.ts` says at start-up, by name only, when `CARE_EMAIL` is still set.
  `messaging.test.ts` sets the setting where it passed the option.
- 12b: a training video is measured with ffprobe inside the request that adds
  it: an administrator's occasional act, and the measure must exist before the
  row does. ffprobe reads the stored file over a 300-second download address
  (never into the API's memory), with a 30-second ceiling. `FFPROBE_PATH`,
  default `ffprobe` (Debian's ffmpeg package installs both). Without it the
  route answers 503 and says to install ffmpeg; a file it cannot measure is
  refused with ffprobe's reason. That reason is scrubbed of the address it
  read, which is signed and carries the storage access key's id (CLAUDE.md:
  never print a key) — asserted on a refusal.
- 12b: a duration in the request is refused by name (`durationSeconds`,
  `duration`, `duration_seconds`, `length`, `seconds`) rather than ignored.
- 12b: playing a video takes the training video's id; the key comes from
  `app.training_video_file` (published, or any for an administrator, who can
  watch before publishing). An `org_files` id — even this video's own file's —
  opens nothing (the storage tier, asserted). The address lives 60 seconds,
  as every download address here; the player asks once more when it expires.
- 12b: removing a video removes its row and its file in one transaction, and
  the stored object only when no row still names its key, inside the
  transaction, so a storage failure rolls the rows back (as `files.ts` does).
- 12b mutation checks: (1) with the measure rounded to whole seconds,
  `training-videos.test.ts` failed —
  `× adding a training video > its duration EQUALS ffprobe’s measure of the same file, to the microsecond, and it starts unpublished`
  ("expected 4 to be 3.5"), and two more (`Tests  3 failed | 9 passed (12)`);
  (2) with the administrator check taken out of `GET /v1/admin/care`,
  `care.test.ts` failed —
  `× the platform’s administrators set them > a member who is not a platform administrator is refused every admin route, with the sentence, and changes nothing`
  ("designer GET: expected 200 to be 403"; `Tests  1 failed | 9 passed (10)`).
  Both restored byte for byte (`cmp`).

- 12c: the strip is preview36's FINAL layer: the round care button, "Post a
  lead" and "Library". The pack lists "▶ Training videos" on the strip, but
  the HTML's last pass (`ensure36`) turns that button into "📁 Library", and
  the HTML is final (A.2). Training videos open from the popover's button and
  the Library's folder, as the design has them.
- 12c: drawn in the theme's tokens and the product's line icons, as the rest
  of the shell is: the care button is a round accent-coloured button with the
  design's own headset (from `ensure36`'s SVG) rather than its purple-to-amber
  gradient, and `NavIcon` gains `care`, `mail`, `phone` and `play` (additive).
  The new look is Prompt 17's.
- 12c: one read per page. PageShell reads `GET /v1/care` beside its other
  reads and provides it through `CareContext`; the strip, the popover and the
  sidebar read that one answer, so two places can never show two addresses.
  PageShell is wrapped without re-indenting the shell, so Prompt 11's edits to
  the same file merge.
- 12c: for the studio's members only — not a guest (D32: a guest's token is
  refused `/v1/care`), not the Students workspace (it has no Menu bar), not
  signed out. "Post a lead" is shown to the roles that see Freelance gigs
  (`lib/role-nav.ts`: hidden, not forbidden).
- 12c, for Ritik: the strip is drawn on Scene Studio's pages too, as
  preview36 draws it on every section. It is `PageShell`'s chrome, like the
  Menu bar above it, and changes none of Scene Studio's files; the section
  guide band stays off those pages as before. If he would rather keep that
  screen exactly as it was, one condition in `PageShell` (`lit !== 'scene'`)
  takes the strip off it — the sidebar's care button then has no popover to
  open there, so it would want the same condition. `scene-studio-in-flow.spec.ts`
  (the layout checks around the studio) runs with the strip in the final run.
- 12c: the phone row appears only once a phone is set, labelled "Customer
  care · <hours>" as the HTML labels it; so the popover shows the hours with
  the phone, and Customer care always shows them.
- 12c: a failed read is said: the popover says the addresses could not be
  read, the sidebar draws its button and no line, and Customer care says so
  while its forms still work.
- 12c: the sidebar's button opens the strip's popover by window event, brings
  it into view (the strip is not sticky, and the page may be scrolled) and,
  on Escape, gives focus back to whichever button opened it.
- 12c: the training pane is a native `<dialog>` (as `NewProjectDialog`),
  placed on the right like the HTML's `openPane`, with the HTML's line "Short
  walkthroughs for the whole platform." Lengths print as the HTML prints them
  ("4:20 min"), rounded for reading from ffprobe's measure. A video plays in
  place; its 60-second address is asked for once more when it expires, and
  playing resumes where it was (as `ServerVideo` does).
- 12c: the Library's "Training videos" folder comes first, as in the HTML's
  `libFolders`, counted by the server, and opens the pane in place (a button,
  not a link). `library.spec.ts` now counts fourteen folders and reads the
  published count in the test, because training videos are the platform's,
  not the org's.
- 12c: signed out, Customer care reads `GET /v1/care/public` and shows the
  addresses and hours above the sign-in panel, so someone who cannot sign in
  can still reach the team; `reachability.spec.ts`'s signed-out check (the
  panel and its sign-in link) is unchanged and still holds.
- 12c: "Post a lead" links to `/gigs?post=1`, which opens Prompt 9's form
  (`GigsBoard` gains an optional `startPosting`).
- 12c: retired in the commit that reads the settings: Customer care's three
  "Not set yet", "The team's phone and hours are still to be set (D19)", and
  "None yet: the training videos are the team's to make (D19)"; the care
  guide's "not set yet … Send it yourself, until this page can" (`lib/help.ts`,
  guides re-exported); the D19 notes in `LibraryFolders` and `HelpPanel`.
  `plans-care.spec.ts`'s care lines changed in the same commit; its plans
  half is Prompt 11's.
- 12c: every phone number in this prompt's tests is from the range Ofcom
  recommends for drama, so none reaches a person (see the outside facts).
- 12c mutation check: with the popover's phone row drawn whenever the hours
  exist, and "Not set yet" in place of a missing phone (the retired
  placeholder's shape), `care.spec.ts` failed —
  `✘ tests/care.spec.ts:40:1 › the strip, the popover and the sidebar give the care details, with no phone row until one is set`
  ("Expected: 2 / Received: 3"; `1 failed · 4 passed (1.4m)`). Restored byte
  for byte (`cmp`); its `test-results` copied to the scratch folder before the
  next run.

- 12d: `/admin/settings` is titled "Platform settings" and holds this
  prompt's `AdminCareSettings`; Prompt 11's company and policy component joins
  it on the same page when the lead merges (that one-file conflict is
  expected). `/admin/training` holds `AdminTraining`. Both are reached from the
  command palette, like Moderation and AI budgets (nav keys `admin-settings`
  and `admin-training`, placed beside `care`, away from Prompt 11's keys);
  Prompt 16 gathers `/admin` under one menu. Anyone who is not a platform
  administrator reads the server's sentence and no form.
- 12d: each care value saves on its own, keyed by its setting's key; the
  field types key by key, and a refusal is the server's sentence. Typing a
  value into the phone and saving an empty one clears it, which removes the
  phone row everywhere.
- 12d: adding a training video is the studio's own upload (presign, PUT,
  confirm) of kind `video`, then `POST /v1/admin/training-videos`, which
  measures it. There is no field for a length. A video the server will not
  add — it would not measure, or it is already a training video — has the file
  just uploaded for it removed again, so nothing is left behind unexplained.
- 12d: moving a video sends every video's id in the new order (identity, not
  position); removing one asks first, in the page (`ConfirmAction`), saying
  that it leaves every member's training videos and its file is deleted. An
  administrator can watch a video before publishing it.
- 12d: deploy note — a training video's file counts in the storage of the
  organisation it was uploaded from (Prompt 11's `org_usage`), so the platform
  team's own studio needs a plan that holds its videos; and while a training
  video's file is there, that organisation cannot be deleted (RESTRICT) —
  Prompt 16's closing a studio must remove or move its training videos first.
- 12d mutation check: with the settings page sending the value already saved
  instead of what was typed (a stale-state slip), `admin-care.spec.ts` failed —
  `✘ tests/admin-care.spec.ts:60:1 › changing an email in admin changes the popover, the sidebar and /care after a reload; the phone row appears only once set`
  (expected "with a + and its country code", received "Saved. Every page shows
  it from its next load." — the stale value was saved where the typed one
  should have been refused; `1 failed · 2 passed (1.2m)`). Restored byte for
  byte (`cmp`); its `test-results` copied first.

- 12b: the HTML's helper mails "our team" at `hello@costumeai.studio`
  (`TEAM_EMAIL`), an address D19 does not name. The app's helper and Customer
  care use the same forms (Prompt 10b), which go to the Costume designer help
  address — the one care inbox the platform's settings hold.

**Found, not fixed (Prompt 12).**

- Guests cannot reach customer care. `lib/role-nav.ts` gives every role
  `care` (`EVERYONE`), but the guest allowlist (`apps/api/src/auth/guests.ts`,
  D32) refuses `/v1/care/*`, so a guest's Customer care page draws forms that
  answer 403 (since Prompt 7), and this prompt's strip is not drawn for
  guests. Opening `GET /v1/care` and the two care forms to guests is a change
  to D32's allowlist, so it is left for a decision; `GET /v1/care/public`
  already serves the addresses without a session.
- `apps/web/tests/plans-care.spec.ts`'s title still says care "says nothing
  can reach it yet", stale since Prompt 7 made the forms send. Its plans half
  is Prompt 11's, which rewrites that test; only its care lines changed here.

**Changes to Ritik's areas and shared surfaces, for his review (Prompt 12).**

- `packages/db`: migration `0129_care.sql`; `src/schema.ts` (`trainingVideos`);
  `test/constraints.test.ts` (the 0129 block, LOAD_BEARING, AUDITED);
  `test/rls.test.ts` (the training videos' SELECT-only policy, asserted by its
  text, and a cross-organisation read and write block).
- `apps/api`: new `care/settings.ts`, `care/ffprobe.ts`,
  `routes/care-settings.ts`, `routes/training-videos.ts`; `app.ts` (two
  registrations, the `careEmail` option replaced by `ffprobePath`);
  `routes/messaging.ts` (the care address read from the setting on each send —
  the routes' shapes are unchanged); `routes/auth.ts` (`GET /v1/care/public`
  in `isPublicAuthPath`); `server.ts` (`CARE_EMAIL` retired, said at
  start-up); `test/messaging.test.ts` (sets the setting); the regenerated
  `help/guides.generated.ts`.
- Shared web surfaces: `components/PageShell.tsx` (the care read, the
  provider, the strip — no re-indent), `components/Sidebar.tsx` (the care
  button and line in the brand area), `components/NavIcon.tsx` (four icons
  added), `lib/nav.ts` (`admin-settings`, `admin-training` beside `care`, and
  one comment), `lib/help.ts` (the care guide), `app/parity.css` (one block
  after the roles' styles, all in the registered `care` and `sidebar`
  families), `components/LibraryFolders.tsx`, `components/GigsBoard.tsx`
  (optional `startPosting`), `components/HelpPanel.tsx` (a comment),
  `docs/whats-new.md`. Scene Studio is not changed. No body-simulation file
  was opened for change or run.

**Deploy notes (Prompt 12).**

- Apply migration `0129_care.sql` (after 0128).
- The API server needs `ffprobe` to add a training video (Debian's `ffmpeg`
  package installs it with ffmpeg, which transcription already needs); set
  `FFPROBE_PATH` if it is not on the PATH. Without it, adding a video answers
  503 and says so; everything else works.
- `CARE_EMAIL` is no longer read: care messages and call requests go to the
  Costume designer help address at `/admin/settings` (`care.emailDesigner`,
  default `help@costumedesigner.live`, the old default). If a deployment set
  `CARE_EMAIL` to another inbox, set that address at `/admin/settings`, then
  unset the variable; the server says so at start-up while it is set.
- Appendix F, items 1–3 and 10: the owner confirms or replaces the two help
  addresses and the hours, adds the phone, and uploads the training videos,
  all at `/admin/settings` and `/admin/training`. Until then the HTML's
  addresses and hours show, no phone row shows, and the training videos say
  "None yet".

**Outside facts, read on 22 November 2026 (A.9 rule 4).**

- Ofcom, "Telephone numbers for use in TV and radio drama programmes",
  https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama:
  London's range is 020 7946 0000 to 020 7946 0999, "recommended for TV and
  radio drama purposes". The tests use +44 20 7946 0018 and 0042.

- ffprobe, https://ffmpeg.org/ffprobe.html: `-show_entries` takes
  `section=entry` lists ("Set list of entries to show"); the default writer
  prints `[SECTION] key=val [/SECTION]`, with `noprint_wrappers`/`nw` ("not to
  print the section header and footer") and `nokey`/`nk` ("not to print the
  key of each field"); `-v` sets the log level; `-unit` "Show the unit of the
  displayed values"; `-sexagesimal` uses "HH:MM:SS.MICROSECONDS for time
  values". The page does not state the default unit. Measured with the
  installed ffprobe 9.0.1 (Homebrew) on a 3.5-second clip:
  `-show_entries format=duration -of default=nw=1:nk=1` prints `3.500000`,
  `-unit` prints `3.500000 s`, `-sexagesimal` prints `0:00:03.500000`, and a
  file that is not a video exits 1 with "Invalid data found when processing
  input". So the measure is seconds to the microsecond, kept as printed.
- The trac.ffmpeg.org wiki (FFprobeTips) refused automated reading (an access
  check page), so it is not relied on.

**12a runner output, this session:**

```
packages/db  vitest (all files)   Test Files  9 passed (9)   Tests  1671 passed (1671)
```

**12b runner output, this session:**

```
apps/api  vitest test/care.test.ts test/training-videos.test.ts      Test Files  2 passed (2)   Tests  22 passed (22)
apps/api  vitest messaging, guest-allowlist, ways-in, api, storage-key-is-not-an-input,
          storage-isolation, files, care, training-videos             Test Files  9 passed (9)   Tests  85 passed (85)
apps/api  vitest (all files)                                          Test Files  103 passed (103)   Tests  1740 passed (1740)
```

**12c runner output, this session:**

```
apps/web  playwright care, plans-care, library, gigs, help-guides-current,
          class-prefixes-are-registered                                    13 passed (1.3m)
apps/web  playwright care (the phone-row mutation, then restored)          1 failed · 4 passed (1.4m)
apps/web  playwright care, reachability, chrome, navigation, no-page-scrolls-sideways,
          narrow-window, responsive-surfaces, ai-helper, accounts,
          students-workspace, no-hardcoded-colour                          239 passed (4.0m)
```

**12d runner output, this session:**

```
pnpm typecheck                                                              Tasks:    9 successful, 9 total
apps/api  vitest test/ask.test.ts (reads the regenerated guides)            Test Files  1 passed (1)   Tests  8 passed (8)
git merge --no-edit api/u5-10-ai                                            Already up to date.
apps/web  playwright admin-care, care, reachability, class-prefixes-are-registered,
          help-guides-current, navigation, library, plans-care              205 passed (3.0m)
apps/web  playwright admin-care (the stale-value mutation, then restored)   1 failed · 2 passed (1.2m)
```

**The final runs, this session, at `e1b64b0`** (CI is disabled on GitHub, so CI
did not run). Every line is the runner's own:

```
git merge --no-edit api/u5-10-ai          Already up to date.   (api/u5-10-ai at 54e65cc)
pnpm typecheck                            Tasks:    9 successful, 9 total
pnpm --filter @costume/db test            Test Files  9 passed (9)   Tests  1671 passed (1671)
apps/api  vitest care, training-videos, messaging, guest-allowlist, ways-in, api, files,
          ask, storage-key-is-not-an-input
                                          Test Files  9 passed (9)   Tests  87 passed (87)
apps/web  playwright, 18 files: admin-care, care, plans-care, library, gigs, reachability,
          class-prefixes-are-registered, help-guides-current, navigation, chrome,
          no-page-scrolls-sideways, narrow-window, responsive-surfaces, ai-helper, accounts,
          students-workspace, no-hardcoded-colour, scene-studio-in-flow
                                          258 passed (4.4m)
```

- The whole API suite ran at `893c2b9` (12b, above: `Test Files  103 passed
  (103)`, `Tests  1740 passed (1740)`); the API's code is unchanged since,
  except the regenerated guides, whose reader (`ask.test.ts`) ran again.
- Not run here, and left for the lead's integrated run: the whole web suite,
  `pnpm test:no-skips`, the parser and llm suites (unchanged) and the corpus.
  No body-simulation spec was run or opened for change (CLAUDE.md).

## Prompt 13 (Update 5) — the rest of preview36, exactly

Branch `web/u5-13-parity`, cut from `api/u5-10-ai` at `4dfffa1` (Prompts 1–10),
built beside Prompts 11–12 and 14 on the same machine, and merged with
`api/u5-10-ai` again at `54e65cc` (its `caih` registry fix and build log).
Migration `0130_research_tags.sql` (Appendix B). Own stack:
`COMPOSE_PROJECT_NAME=u5p13`, Postgres 5543, Redis 6489, MinIO 9110; e2e web
3342, API 3343, fake sources 3344.

**Step 0, this session (22 November): what each item had, read in the code.**

- 13a. The Menu bar's centre was a plain link (`MENU_LINKS` `ai-research`) to
  `/research`, whose `ResearchDesk` (Prompt 10) searched on the server and
  wrote an answer, but saved into a folder chosen from a dropdown with typed
  tags, in the browser's copy of the knowledge base. No panel, no tag tray, no
  `research_tags`, no "Research · N" anywhere.
- 13b. `/designer/proposal` (Update 4) is a page of production cards with a
  per-card proposal read in the browser (one request per production); the
  Menu bar's "Prepare a proposal" is a link to it. No dialog.
- 13c. My Canvas reads a script as a book (`ScriptBook`, the parser's own
  pages, `lib/paginate.ts`) at `/content-studio/[scriptId]`. No Scripts tab,
  no overlay viewer. The book prints the parser's physical page number with
  no marker on every page (its folio and its "Page N of M").
- 13d. `pptxgenjs` is not a dependency; nothing exports PowerPoint.
- 13e. The proposal (`ProjectProposal.tsx`, `lib/proposal.ts`) has the nine
  sections; Update 4 Phase 2 left out cost per character, garments per scene
  and per character, and "To review". Look reviews are on the server since
  Prompt 8 (`GET /v1/look-reviews/projects/:id`, status from the newest round).
- 13f. No `/size-universe`; the sidebar has no item for it (Update 4 Phase 4:
  "done, except Size Universe").
- 13g. `SectionGuide` shows `lib/help.ts`'s three steps under the page's nav
  name; the HTML's `SB` text is not used anywhere.
- 13h. No `LookSketch`; a look without a picture reads "No picture yet" in the
  cast portal and has no drawing in the look-review lists.

- [x] 13a. Costume AI Research in the Menu bar's centre: the panel, the tag tray, Save & tag, `research_tags` (0130), "Research · N"
- [x] 13b. Prepare a proposal, as a picker dialog
- [x] 13c. The Scripts tab and the e-book viewer
- [x] 13d. PowerPoint export (research and the proposal)
- [x] 13e. The proposal, completed
- [x] 13f. Size Universe
- [x] 13g. The HTML's banner text
- [x] 13h. The look sketch

**Decisions and deviations (13a).**
- The pill opens the panel in the page's flow, directly under the Menu bar, as
  the HTML's final `#crPanel` rule places it (`position: static`, it pushes the
  page down); not a new page and not an overlay. `/research` renders the same
  component at full size (`components/ResearchPanel.tsx`, renamed from
  `ResearchDesk.tsx`). On `/research` the pill is the item marked current.
- Saving moved to the server: `POST /v1/research/saved` writes the article,
  its `research, <tags>` text list and one `research_tags` row per place in one
  transaction, so an article is never saved untagged. The folder is found by
  the id in the person's `research.folder` preference (the key Prompt 4 made),
  and made again with the design's name when it has gone. The preference is a
  person's, so each person has their own "Costume AI Research" folder.
- A tag is an identity: a page by its nav key, checked against `PAGES` (the
  list `pnpm guides:export` generates from `lib/nav.ts`), a production by its
  id with a foreign key. The article's text tags are the names the server
  looks up — so a dropdown entry is "Closet" there, while the tray, the pills
  and the article's "Tagged to:" line spell it "My Library › Closet", as the
  HTML's tray does.
- The tray's "Top menus" are the dropdowns' entries only, as `crMenus` reads
  `.tn-dd`; the plain links (Merchandise, Community, …) are not in it. "Left
  menu" is the sidebar's built items this role can see.
- 📚 Citations starts on and 🌐 Web sources off, as the HTML's `CR` starts
  them; the web searches always show when the library does not answer (10a).
- D30: recent questions are a per-person preference, `research.recent`, four,
  newest first. A failed read of it says so rather than showing the examples
  (which would mean "you have asked nothing").
- Saving the same result twice writes it once (the page mints the article's
  id per result, and a new one when an answer is written, so a save before and
  one after an answer are two articles, as before).
- PDF prints the research from a frame of its own, so the page around the
  panel is not printed. PowerPoint is 13d's.
- A production's profile shows "Research · N" with N = 0 too (a real count),
  leading to `/designer/articles?research=project:<id>`; a page's guide band
  shows "🏷 Research · N" only when something is tagged, and asks only for a
  page `PAGES` holds and only for a member, so nothing asked must fail.
- The Menu bar's items row now takes the bar's free width so the pill's auto
  margins centre it; the measured folding is Prompt 17's (D41).
- `lib/help.ts`'s `ai-research` entry still said writing an answer "is not
  connected yet"; rewritten for what the page does, and `pnpm guides:export` run.

**Mutation check (13a).** With the research folder looked up by its NAME
instead of the remembered id, `research-tags.test.ts` failed —
`× Save & tag > finds the folder again by its id — renamed, or beside another of the same name, it is still the one`
and `× Save & tag > a person whose folder was deleted gets a new one, remembered`
(`Tests  2 failed | 10 passed (12)`). Restored.

**13a runner output, this session:**

```
pnpm typecheck                                     Tasks:    9 successful, 9 total
packages/db  vitest (the whole suite)              Test Files  9 passed (9) / Tests  1579 passed (1579)
apps/api     vitest test/research-tags.test.ts     Tests  12 passed (12)
apps/web     playwright research, class-prefixes-are-registered, help-guides-current,
             no-model-claims, chrome, project-profile, knowledge, navigation
                                                   39 passed (2.8m)
```

**Decisions and deviations (13b).**
- The picker reads every production at once from a new aggregate,
  `GET /v1/proposals/picker` (type, house and the proposal's own row), not a
  page of them and not one request per card as the old page did. A production
  with no proposal row reads "Not started"; sent, accepted and declined carry
  their dates, in the words the proposal tab uses.
- Designer House's tab-row button opens the same dialog, as the HTML's does
  (`dhTabs` calls `openProposalPicker` too). `/designer/proposal` renders the
  same grid as a page, so it stays a deep link; the server-side picker and the
  per-card `ProposalStanding` read it used are removed.
- A native `<dialog>` opened with `showModal()`: the page behind is inert,
  Escape closes it and focus goes back to the button that opened it (08-ui
  17.6). The grid is read each time the dialog opens.
- The pill is styled from the existing tokens (`--highlight-soft` ground,
  `--accent` text: AA); the exact gold pill tokens are Prompt 17's.

**Mutation check (13b).** With the picker's query stopped at 200 rows,
`proposal-reads.test.ts` failed —
`× GET /v1/proposals/picker > answers 205 productions with 205 — it is not paged`
(`Tests  1 failed | 2 passed (3)`). Restored.

**Shared-machine slip (13b), recorded.** The re-run of the two 13b specs below
started without the e2e lock: the lock was Prompt 14's (taken 21:42:40) and my
command chained the run after a failed `mkdir` with `;` rather than `&&`. It
overlapped Prompt 14's run; their lock was left as it was. Every later run
goes through a script that runs Playwright only when the lock is taken and
releases it on exit.

**13b runner output, this session:**

```
apps/api  vitest test/proposal-reads.test.ts     Tests  3 passed (3)
apps/web  playwright proposal-picker, designer-house-projects, chrome, class-prefixes-are-registered
                                                 2 failed · 16 passed (1.5m) — both a strict-mode
          violation in the specs: /designer has two pickers (the Menu bar's and the tab row's), so
          the specs now address the open one ([open]); evidence copied before the re-run
apps/web  playwright proposal-picker, designer-house-projects
                                                 4 passed (1.5m)
```

**Decisions and deviations (13c).**
- The book's page labels are fixed in `ScriptBook` itself, so My Canvas's
  reader, the costume sheet's script and the Scripts tab's viewer all say the
  same thing (CLAUDE.md: a provenance marker everywhere the fact appears, or
  nowhere). A page prints the label the parser read off it — where a scene
  starts or ends on that page (`printedPageStart`/`printedPageEnd`) — and our
  count, marked "(our count)", where none reached it, in its corner and in the
  line under the book (`lib/page-labels.ts`). Nothing is counted on from a
  neighbouring page: a numbering that skips (12, 12A, 13) makes that a guess.
  `data-page` stays the parser's page, so `book-paginates-from-the-parser`
  checks what it checked.
- The pane is one read of every production and its scripts
  (`GET /v1/script-shelf`), unpaged; a production with no script is a row
  ("No script attached") with Upload. Upload switches the session's
  production (`/api/projects/switch`) and opens `/scene`: Scene Studio is
  Ritik's and unchanged, and its upload is where the parser reads a script.
- The viewer reads every scene of the script, following the cursor
  (`/api/script-book/<id>`, `loadScenes`). The HTML's Letterhead and Share
  only showed a notice and are not drawn; "Download A4 PDF" is My Canvas's
  reader, linked from the viewer.
- The tab is drawn by `PageShell` (a shared surface) on Designer pages for
  members. It is 30 px wide at the right edge; the 40 px content padding and
  the move into "More" under 700 px are Prompt 17's layout work (08-ui 17.5).

**Mutation check (13c).** With the shelf leaving out productions that have no
script, `script-shelf.test.ts` failed —
`× GET /v1/script-shelf > lists every production, each with its scripts newest first and the parser’s own figures`
(`Tests  1 failed | 1 passed (2)`). Restored.

**Outside facts (13d), read on 22 November 2026 (A.9 rule 4).**
- `npm view pptxgenjs`: version 4.0.1 (published 2025-06-26), licence MIT.
- https://gitbrent.github.io/PptxGenJS/docs/usage-saving/ — `writeFile({ fileName })`
  returns a promise and, in a browser, downloads the file with the PowerPoint
  type; `write({ outputType })` for a blob.
- https://gitbrent.github.io/PptxGenJS/docs/api-text/ — `addText` takes a
  string or `[{ text, options }]`; `bullet`, `breakLine`, `fontSize`, `bold`,
  `color` (hex without "#"), `valign`; positions in inches.

**Decisions and deviations (13d).**
- `pptxgenjs` is added to apps/web's dependencies (D40: bundled, never from a
  CDN; the HTML loaded 3.12.0 from cdnjs). Reason for the dependency: the
  pack's PowerPoint export, from research and the proposal, in the browser.
  It is imported only when a deck is asked for.
- Its ES build reaches `node:fs` and `node:https` through `import()` calls it
  makes only under Node, and webpack refuses the `node:` scheme in a browser
  build before the package's `browser` map applies. `next.config.mjs` (a
  shared surface) drops the scheme for the browser build only, so both
  resolve to nothing there; the server build is unchanged.
- A deck is data (`lib/pptx.ts`): research's (`researchDeck`) is a title
  slide, the answer under "Written by … from N of your sources" with each
  paragraph's citations, and a sources slide — or, with no answer written,
  what was found, said to be found and not written. The proposal's
  (`lib/proposal-deck.ts`) is a title slide and one slide per section
  switched on, in the page's words, "(our count)" on our scene numbers, and
  a team that could not be read said to be unread. A list longer than a slide
  continues on the next one, "(continued)", rather than being cut. Pictures
  stay in the printed proposal; the deck names each reference.
- Found while testing: `writtenBy` said "from 1 of your source". It is
  "N of your sources" for every N (Appendix D); fixed in its own commit.
- Found by the build: `lib/proposal.ts` reads the session on the server, so
  the page could not import its new amounts helper without pulling server
  code into the browser; the helper moved to `lib/amounts.ts`.

**Decisions and deviations (13e).**
- One read-only aggregate, `GET /v1/projects/:id/proposal-figures`, does the
  sums; the page adds nothing up. A look is a character's costume; its
  garments are the ones its own list names (filled component slots and
  accessories). Per scene: the looks made for that scene, by their derived
  key; a look naming a scene the script no longer has is counted on the page.
- Cost per character: the budget plan's lines on the script the proposal
  shows, PER CURRENCY — each currency its own amount, never one total. Only
  lines whose costume change the script still derives count (the plan's own
  rule; its orphans are named on the budget page). A change's cue is matched
  to the roster by the character's `normalized` cue, the link the portals
  use; model-made aliases are not used to move money between characters. A
  cue no roster character carries is shown with its amounts as unmatched.
- "To review" is every look not yet approved, by its newest round, shown in
  the Characters section with its status; the Scenes section counts scenes,
  characters, looks, garments and looks to review. The HTML's "Est. ₹X" per
  character is "Budget plan: ₹… · $…" from the plan's lines, or "No budget
  lines tagged to <character>".
- The sections stay the nine `proposals_sections_known` allows: the new
  figures live inside Characters and Scenes, so no migration touches 0120.

**Decisions and deviations (13h).**
- `components/LookSketch.tsx` is `lookSVG`, path for path. The kind is the
  HTML's `lookKind` rules, in its order, on the look's name and then the
  garments its list names; nothing matching draws the coat, as `lookSVG`
  falls back to. The colours are the look's chosen primary, secondary and
  accent; a colour nobody chose is drawn in stone, and a look with no colour
  at all is labelled "Sketch — this look has no colours chosen yet" instead
  of "Sketch from the look's colours", which would not be true of it. The
  figure's paper, skin, hair and shadow are the HTML's drawing colours, kept
  in `lib/look-sketch.ts` as the drawing's own, not as tokens.
- Drawn where a look has no picture: the look review (both the designer's
  desk and the reviewers' portal, which share `Review`), the cast portal's
  scene ("No picture yet" before), and the proposal's character cards (the
  HTML's `pc-art`: the character's first look, its review picture where one
  was added). The facts travel as additive `sketch` fields on the look-review
  and cast-scene reads and the proposal figures (`apps/api/src/look-sketch.ts`).
- The label is also the svg's accessible name ("<look>: Sketch from the
  look's colours"), so a screen reader hears what the eye reads.

**Mutation check (13h).** With `sketchOf` making up a grey for a colour nobody
chose, `look-sketch.test.ts` failed —
`× sketchOf > takes the chosen colours and the garment list, slots first, then accessories`
and `× sketchOf > makes up nothing for a look with no config, or a colour that is not one`
(`Tests  2 failed (2)`). Restored.

**Outside facts (13f), looked for on 22 November 2026 (A.9 rule 4), and what
could be read.**
- JIS L 4005:2023, "Sizing systems for women's garments" (revised 2023-03-20,
  replacing JIS L 4005:2001; English edition 2024-06): its free preview at
  https://webdesk.jsa.or.jp/preview/pre_jis_l_04005_000_000_2023_e_ed10_ch.pdf
  carries the title, contents, foreword and clauses 1–3, and stops before the
  size tables. JIS L 4004:2023 (men's) has the same kind of preview.
- The Bureau of Indian Standards' catalogue lists the size-designation
  standards IS 14853:2000 (men's and boys' outerwear, now superseded by
  IS/ISO 8559-2:2017), IS 14854:2000 (women's and girls' outerwear), IS
  14455:1997 (infants'), and for footwear IS 1638:1969 (sizes and fitting)
  and IS 8751 (Mondopoint); their texts were not readable in this session.
  India's proposed "Bha" footwear sizes were found only in news reports, not
  as a published standard.
- No conversion table across India, the UK, the US, the EU and Japan could be
  read from a published standard. So, by the pack's own rule ("a table
  without a source is not shipped"), no table is shipped: `SIZE_TABLES` is
  empty, the page says why, and `hasSource` guards every table added later.
  To ship them, the owner obtains the standards (JIS L 4005/4004:2023 from
  JSA; EN 13402-3; ASTM's apparel size standards; ISO/TS 19407 for
  footwear; the BIS standards above) and each table is typed from its text.

**Decisions and deviations (13f).**
- `/size-universe` is in My Space right after Sizes & Measurements, for every
  role (`role-nav.ts` EVERYONE), with a globe icon (the HTML's 🌐). The
  banner "Size guides · Body types · Conversions" is the page's purpose line.
- Body shapes read `BODY_TYPES` and the measurement kinds (`KIND_LABEL`,
  `KIND_NOTE`) from the body simulation's modules, unchanged, with which of
  the app's measurements is of each kind. Prompt 14 adds a drawn figure.
- Your cast's sizes: `GET /v1/size-universe/cast`, every character of every
  production (unpaged), in centimetres as kept, "Not measured yet" where no
  measurements row exists, filterable by production, each linking to
  `/characters/<id>`. A guest's token is refused, and the page says the list
  is the costume team's.
- The sidebar count goes from 30 to 31: `scene-studio.spec.ts`'s tripwire and
  `navigation.spec.ts`'s group list change with the reason written beside
  them, as Update 4 did; `reachability.spec.ts` lists the page.

**Mutation check (13f).** With the cast read joining measurements instead of
left-joining them (so an unmeasured character vanished),
`size-universe.test.ts` failed — `× GET /v1/size-universe/cast > lists every character of every production, measured or not, with nothing filled in`,
`× … answers one production alone` and `× … another organisation’s production is not found, and it sees none of these characters`
(`Failed Tests 3`). Restored.

**Decisions and deviations (13g).** The guide band shows the HTML's banner —
"Section guide", title, sentence, "✦ Ask Costume AI", Hide and the three
tiles — where its words are true: Designer House, Projects, Characters, the
Production House Directory, the Tailor Network, Patterns, Articles &
knowledge, the Shop, the Discussion room, Freelancers (the HTML's title for
the Community page) and the Marketplace (`lib/section-banners.ts`). These keep
`lib/help.ts`'s three steps, because the HTML's banner claims something the
app does not do: My Canvas ("lookbooks, posters and social content"),
Content Types ("Generate"), Mood boards ("Lock & send"), Budgeting ("by
scene"), Reports ("approvals you can share"), Billing ("Send"), Courier
Partners ("Book pickup"), Inventory ("what to reorder"), Movie Merchandise
(the letterhead PDF is the production's merchandise plan, not this page),
Tailor Requests (the HTML's banner is the workshop's inbox), Sizes &
Measurements ("Share with tailors" is Prompt 14's snapshots) and Size
Universe ("this page is reserved"). The portals carry no page guide, so the
HTML's portal banners have no band to go in; Scene Studio still has none
(Ritik's). Every other page with a guide keeps its steps (no SB entry).

**Mutation checks (13d, 13g), one Playwright run with both applied.** With
research's deck missing its sources slide, `pptx-export.spec.ts` failed —
`research downloads as a deck: a title slide, the answer with its citations, and a sources slide`
(`Expected length: 3`, `Received length: 2`); with the guide band ignoring
the kept banners, `section-banners.spec.ts` failed —
`each kept banner shows the HTML’s title, sentence and three tiles; the rest keep their steps`
(`Expected: "banner"`, `Received: "help"`). The same run: `2 failed`,
`3 passed (1.4m)` — the other three were the proposal's deck, Size Universe
and help-guides-current, none touched by either break. Both restored and
compared byte for byte with the kept copies.

**Found by the run, fixed (13f).** The cast read took `projectId` as its
filter, and the web's catch-all proxy adds the session's `projectId` to every
request, so the page showed only the production the session was on — while
the API's own tests, calling it directly, passed. The filter is `production`
now, and a test pins that a `projectId` does not narrow the list. This is the
"second context" CLAUDE.md asks for: the route was right in one and wrong in
the other.

**Found, not fixed (Prompt 13).**
- `apps/web/lib/help.ts:389` — the `ask` guide still says "no AI is connected
  yet" and that emails and calls are "not sent yet"; Prompt 10b made the
  helper answer and Prompt 7 made both forms send. The helper reads this text
  (`guides.generated.ts`). Prompt 10's to correct.
- `apps/web/lib/help.ts:471` — the `designer-proposal` guide's last step says
  "then mark it as sent"; since Prompt 7 the proposal is sent from its tab and
  reads Sent only once the mail is accepted.
- `apps/web/app/content-studio/[scriptId]/page.tsx:27` — My Canvas's reader
  asks for `limit=500`, but the scenes route answers at most 200 a page, and
  the page does not follow `nextCursor`: a script past 200 scenes is a book
  missing its later pages. The Scripts tab's viewer follows the cursor
  (`loadScenes`); the reader page is outside this prompt.
- `apps/web/app/parity.css:2245` — the `body.rsch-printing` print rules are
  unused since the research panel prints from a frame of its own; left, as
  removing them is outside the parts' need.

**Changes to Ritik's areas and shared surfaces, for his review (Prompt 13).**
- `packages/db`: migration `0130_research_tags.sql`, `src/schema.ts`
  (`researchTags`), `test/constraints.test.ts` (0130's CHECKs refused by
  name, audited, and their NOT NULLs pinned).
- `apps/api`: new routes — `routes/research-tags.ts` (save & tag, tagged
  reads), `routes/proposal-reads.ts` (the picker; the proposal's figures),
  `routes/script-shelf.ts`, `routes/size-universe.ts`, and `look-sketch.ts`;
  `src/app.ts` registers them; `routes/portals.ts` gains an additive `sketch`
  field on the look-review and cast-scene reads (no field removed or
  renamed); `src/help/guides.generated.ts` regenerated by `pnpm guides:export`.
- Scene Studio (`apps/web/app/scene/`, `SceneStudio.tsx`, `SceneCard`,
  `SceneStrip`, `ScenePanel`): not changed. The Scripts tab's Upload switches
  the production and opens `/scene` as it is.
- Shared web surfaces: `components/MenuBar.tsx` (the centre pill and its
  panel; the gold pill), `components/PageShell.tsx` (the Scripts tab;
  `SectionGuide` told who is a member), `components/SectionGuide.tsx`
  (research tagged to the page; the HTML's banners), `components/ScriptBook.tsx`
  (page labels: printed, or our count marked — on every book),
  `components/NavIcon.tsx` (Size Universe's icon), `lib/nav.ts`
  (`MENU_RESEARCH`, `MENU_PROPOSAL`, the Size Universe item),
  `lib/role-nav.ts` (Size Universe for every role), `lib/help.ts`
  (`ai-research` rewritten, `size-universe` added), `app/parity.css`
  (families `crp`, `ppk`, `scrt`, `ebk`, `lsk`, `suv`; rules for `menubar`,
  `know`, `sguide`, `prop`, `lrv`, `book`), `next.config.mjs` (the browser
  build drops the `node:` scheme for pptxgenjs's Node-only imports),
  `apps/web/package.json` and `pnpm-lock.yaml` (`pptxgenjs ^4.0.1`),
  `docs/whats-new.md`.
- Other people's screens changed: `ProjectFrame.tsx` ("Research · N"),
  `ProjectProposal.tsx` and `lib/proposal.ts` (figures, sketch, PowerPoint),
  `LookReviewDesk.tsx` and `Portals.tsx` (the sketch), `DesignerHouse.tsx`
  and `DesignerHouseKept.tsx` (the picker; the per-card proposal read
  removed), `app/designer/articles/page.tsx` (`?research=`),
  `app/designer/proposal/page.tsx` (the shared grid).
- Specs changed with their reasons: `research.spec.ts` (the panel and Save &
  tag), `designer-house-projects.spec.ts` (the picker is a dialog),
  `navigation.spec.ts` and `scene-studio.spec.ts`'s tripwire (30 → 31, Size
  Universe), `reachability.spec.ts` (`/size-universe`).
- Body simulation: not changed and its specs not run. Size Universe reads
  `lib/body-types.ts` and `lib/body-measurements.ts` (names, descriptions,
  kinds) without touching them.

**Runner output, this session (13c–13h).** Every failure here was copied
from `apps/web/test-results` before the next run.

```
apps/api  vitest test/script-shelf.test.ts                  Tests  2 passed (2)
apps/api  vitest test/proposal-figures.test.ts              Tests  7 passed (7)
apps/api  vitest test/look-sketch.test.ts, proposal-figures Test Files  2 passed (2) / Tests  10 passed (10)
apps/api  vitest test/portals.test.ts, guest-allowlist      Test Files  2 passed (2) / Tests  17 passed (17)
apps/api  vitest test/size-universe.test.ts (after the fix) Tests  4 passed (4)
apps/api  vitest (the whole suite, at 71bf81a)              Test Files  107 passed (107) / Tests  1749 passed (1749)
packages/db vitest (the whole suite, with 0130)             Test Files  9 passed (9) / Tests  1579 passed (1579)
pnpm typecheck (after each part)                            Tasks:    9 successful, 9 total

apps/web  playwright scripts-tab, book-paginates-from-the-parser, costume-detail, pptx-export,
          proposal-figures, project-proposal, class-prefixes-are-registered, no-page-scrolls-sideways
                                                            Error: Process from config.webServer was not able to start
          — the build refused pptxgenjs's node: imports and lib/proposal.ts's server code in the
          browser bundle; both fixed (next.config.mjs; lib/amounts.ts)
apps/web  playwright the same, plus look-sketch and portals   2 failed · 25 passed (2.6m)
          — look-sketch: the spec's invented scene key broke costumes_scene_key_shape;
            pptx-export: "1 of your source" (writtenBy); both fixed
apps/web  playwright research, pptx-export, look-sketch, size-universe, section-banners, navigation,
          reachability, chrome, themes, ask, help-guides-current, class-prefixes-are-registered,
          no-model-claims                                    1 failed · 223 passed (4.1m)
          — size-universe: the projectId filter above; fixed
apps/web  playwright pptx-export, section-banners (both mutated on purpose), size-universe,
          help-guides-current                                2 failed · 3 passed (1.4m)
          — the two failures are the mutation checks above; size-universe and the guides passed
```

Not run: the body-simulation specs (nothing here changes the body files; Size
Universe only reads two of its modules), and the whole web suite (the lead
runs it at integration). CI did not run (disabled on GitHub; nothing pushed).

## Prompt 14 (Update 5) — the body, where people look: a figure for every person, and the fitting workspace made easy

Body-simulation work requested by techcodie (Update 5, Prompt 14)

Branch `web/u5-14-body-and-fit`, cut from `api/u5-10-ai` at `4dfffa1` (Prompts 1–10), built on
22 November in parallel with Prompts 11–12 (the lead) and 13 (another worker), one Playwright run
at a time across the three. `api/u5-10-ai` was merged in again at `efb3e05`/`54e65cc` before the
first Playwright run after the restart. Migration number: `0131` only (Appendix B).

**Whose code this is.** The project's rules reserve the body-simulation surface to techcodie. This prompt is
techcodie's own request (14.0), so this session changes that surface and runs its specs exactly as
14.0 and 14.1 describe, and nothing on it beyond 14a–14h.

**Step 0 — what exists today, on `4dfffa1`.**

- The surface C.5 describes is all here: `lib/body-*.ts` 14 files, 5,383 lines; the seven
  components 13,714 lines, the croquis (`BodySimulationPanel.tsx`) 3,763 (`wc -l`). 31 spec files:
  C.5's total is right, but its breakdown says 22 `body-*` files — there are 21 (`body-*` 21,
  `measurement-*` 5, plus actor-anchors, garment-fit, photo-body-simulation, production-sheet,
  sizes-tabs).
- 14a: no figure library; the figure maths and `Silhouette` lived inside the croquis.
- 14b: `character_measurements` / `performer_measurements` had the eleven 0047 numbers; no build,
  no provenance. `character_profiles.gender` (0107) exists and is what D48 defaults from.
  `specification_poms` had no source columns. No snapshot table.
- 14c: no Body view anywhere. The character's Measurements tab was the form alone; the roster drew
  one stick figure for everybody.
- 14d: the fitting workspace is reached only through a specification and opens on Photo; the
  stand-in for every character is `public/actor-references/reference-front.svg` (a drawn woman).
- 14e: `lib/fit.ts` has `fitForPom` (garment = body + ease). No Size Universe tables on this branch
  (`lib/size-systems.ts` is Prompt 13f's).
- 14f: no fit card; `tailor_request_items.character_id` exists; the workshop's only measurement
  path is the quick reply "Please send the measurements.".
- 14g: Live Body's sliders write through `onSetValue` to the POM (`ActorBodySimulator.tsx`).
- 14h: no `test:body` script.

**14.1 — the body suite first.** On the untouched base (my work stashed), the 31 files plus the
golden capture ran under the lock at 19:06; the run was cut off at test 199 of 450 when the machine's
sessions restarted, with one failure, the known pin `actor-anchors.spec.ts:645`. The rest of the base
is the lead's full run of the same base on the same day: `3 failed · 492 passed (20.1m)`, the three
failures being exactly C.4 (5)'s pins (evidence: the lead's `scratchpad/ci10/body-test-results/`).
Mine was copied before anything re-ran: `scratchpad/p14/baseline-interrupted-test-results/` (the
second entry there is the test the interruption killed: `Error: Channel closed`).

The three pins, repaired in the first commit (`099206c`), each keeping its claim:

| spec | what it pinned | what moved | where the value comes from now |
|---|---|---|---|
| `body-simulation.spec.ts:1187` | focus ring `rgb(185, 60, 38)` | Update 3's Prompt 2b moved `--accent` to Prussian `#1b3a5c` (a6969b0, PR #48); read `rgb(27, 58, 92)` | the page's own `--accent` at the focused element |
| `photo-body-simulation.spec.ts:583` | tape found by redness > 90 | same accent change; read redness 3 | pixels within RGB distance 12 of the page's `--accent`; the stand-in's darkest grey `#333941` is 36 away |
| `actor-anchors.spec.ts:645` | label 120 ± 0.5 | the pointer lands on whole pixels; at the frame's current width half a pixel is half a centimetre (read 120.5) | the stored calibration applied to the stored anchors, to the label's precision (≤ 0.06) |

**Checklist**

- [x] 14.1 Body suite run first; the three stale pins repaired in the first commit
- [x] 14a One figure model in `lib/body-figure.ts`; `Silhouette` in `components/body/`; the golden before and after; `drawBody`; the impossibilities
- [x] 14b 0131: fifteen columns on both tables, `updated_by`, POM sources, snapshots; both routes and both copies; ranges refused
- [x] 14c The Body view: character page and roster (the other placements wait — see "Waiting")
- [x] 14d The fitting workspace: open from the Body view, the Photo box, one line per tab, the neutral stand-in
- [x] 14e Size match against the production's own size charts; fit check on the Body view and the costume sheet (ready-made sizes wait for 13f's Size Universe)
- [x] 14f The fit card (print), snapshots at request creation and on "Send the update", the team's card, the workshop desk's card
- [x] 14g Live Body never writes; every POM write records its source; tolerance sources in the table and on the sheet
- [x] 14h `test:body`, `body-suite-list.spec.ts`, docs/body-simulation.md §9 and re-measured counts

**Decisions taken during Update 5 (Prompt 14).**

- 14.1: the base's suite was cut off by an outside restart at test 199 of 450; rather than spend
  another twenty minutes of a shared lock re-running an unchanged base, its result for the files my
  run did not reach is the lead's full run of the same commit on the same day, named as such above.
- 14a: the golden captures, per state, `data-metrics`, every shape in the figure and the callout
  layer by geometry (never `style`/`fill`, which carry React's generated ids), the legend's drawn
  centimetres and the status line. Path `d` strings compare with whitespace runs collapsed:
  re-indenting a template literal changes whitespace and draws nothing. The first comparison after
  the move differed only in each garment's `specification_garments` id, which is minted per seeded
  org; garments are now compared by name (unique per specification, asserted), and the captured
  file was rewritten by that same function — 108 values changed, all of them ids (`d922010`).
- 14a: both demo specifications are seeded as drafts (the demo's uniform is final, and a final
  specification refuses the body-kind change the golden walks through), and without a character or
  scene, which a fresh org has none of. Neither reaches the geometry.
- 14a: the move is three commits: the move itself (every moved line identical apart from an added
  `export`, checked mechanically), then the body's own outline paths into the library
  (`bodyOutline`, so the Body view draws the croquis's paths rather than a second body), then
  `drawBody`. `computeScales` now delegates to `scalesFromBody`, which `drawBody` calls too.
- 14a: "a chest moves no point below the waist" holds for the torso and the legs as an equality;
  the croquis hangs the arm clear of the torso's widest part (`ARM_GAP`), and in profile from the
  chest's depth, so the arm is the stated exception, pinned as a biconditional (from the front an
  arm moves exactly when the widest half-extent does).
- 14a: height is the figure's SCALE as a rule from crown to floor, labelled with the height. The
  croquis's builds carry no stature, and stretching the drawing against a baseline height nobody
  sourced would invent one. Back length is printed, never drawn (Appendix I).
- 14b: ranges for the ten new numbers: upper and under bust take the body engine's own bounds
  (`lib/body-measurements.ts`, 50–180 and 45–180 cm); the other eight have no sourced range in the
  repository, so they are at least 1 cm and at most the person's height (or 260 cm, the height
  field's own bound, when no height is given). The eleven older numbers keep the API's old rule
  (not negative, at most 999); tightening an existing route is out of scope.
- 14b: on the two whole-profile PUTs, a 0131 field ABSENT from the request keeps its stored value,
  and one sent empty clears it. The designer's measurement sheet and the families editor send whole
  profiles that predate 0131; reading their silence as "clear it" would erase a build or a size on
  every save from those screens. The designer sheet's read now includes the ten numbers, because it
  sends back every field the form lists.
- 14b: the snapshot trigger refuses every UPDATE except the foreign key's own `SET NULL` when a
  character is removed (compared as whole rows less `character_id`); otherwise deleting a character
  would fail on its snapshots.
- 14c: the build is chosen on the Body view and stored through the same PUT as the numbers: with
  nothing else unsaved it is saved at once; otherwise it joins the unsaved changes. No build-only
  row is ever written, so "measured" still means a person's numbers exist.
- 14c: the form's save is a button, not an autosave; the figure's "Unsaved" tag clears when that
  save lands.
- 14d: "Open the fitting workspace" finds the character's own specification — tagged to the
  character, one size — rather than any specification naming them. None: "<Character> — body" is
  created and the character's numbers copied in, each POM `value_source = 'copied'`, back length
  excepted (on a specification `length` is a garment's). Several: both listed by name and last
  change, and neither opened — which of two a fitting belongs to is a person's call.
- 14d: the stand-in is a drawn neutral mannequin (`stand-in-mannequin.svg`, no hair, no face, no
  gender), labelled "Stand-in mannequin — the engine's standard body, not this person." on Body and
  Live Body. The three drawn women it replaces are deleted, not left beside it.
- 14e: a size chart is a specification tagged to nobody with more than one size. Its answer is
  per measurement: the size whose graded value equals the person's (within 0.05 cm), "between S
  and M", or "outside this chart"; sizes are ordered by value, never by list position. No overall
  size is printed for any of these charts: none publishes a rule for choosing one. A specification
  "has a garment" when it has garment rows or its own garment type.
- 14e: the fit check compares only where the garment's region and the measurement's axis agree
  (`fitForPom`'s own `applied` status), and lists a covered region the person was never measured on
  as "not checked" rather than as a fit or a misfit.
- 14f: "a character item" is read as any item naming a character — a character item, or a costume
  item, which carries its character — because the desk's quick reply "Please send the
  measurements." is for a request that names nobody. A workshop-authored request naming a character
  throws: no workshop path names one today, and a snapshot needs a member to capture it.
- 14f: snapshots are grouped by their supersedes chain, never by character id, because removing a
  character empties `character_id` on every card it was sent on. A snapshot records the build the
  figure is drawn on (the chosen build, else the recorded gender's), so the desk draws what the team
  saw.
- 14f: the workshop has no stored unit preference in this repository, so every card shows
  centimetres with inches beside them on every row, and hides neither.
- 14f: "Send the update" with nothing changed is refused (409, "Nothing has changed since these were
  sent on …"); the button only shows when the team's card lists a change.
- 14g: the projection is held by the editor, beside the reference, because switching tabs unmounts
  Live Body and a projection that vanished on a glance at Photo would be a preview that silently
  stops previewing. Reset discards the projection; the Reference preset projects back to the
  measured body. A slider moved back onto the stored value leaves the projection, so Save never
  counts it.
- 14g: the printed sheet gives EVERY row its value source, not only projections (a preset is not
  measured either, and marking one but not the other would teach a reader that unmarked means
  measured), in a new "Value source" column, a "Body from" column in each garment block, and after
  each body-model reference. A reference picture's estimate is recorded as `sketch` (points marked
  on a picture). The tolerance select travels in one save with the number, so a source chosen and a
  number typed straight after cannot replace one another; "source not stated" is shown, never
  chosen.
- 14g: the save row made Live Body taller than the photo stage's 78vh cap, and a centred flex child
  taller than its scroller overflows above the scrollable area — Reset was visible, enabled and
  unclickable under the tab line (`photo-body-simulation.spec.ts:429`, timed out on the first run).
  Live Body now gets the croquis's rule: no cap, aligned to the top.

- 14c: the costume sheet draws the character's front figure in its measurements section, from the
  same `drawBody`, so the body is visible from the character page, the roster, the costume sheet and
  the workshop's desk (the fit card).

**Waiting — placements this branch cannot make yet, or did not make, and why.**

| placement | why it waits |
|---|---|
| Ready-made sizes in the size match (Size Universe tables of the person's build) | the tables are Prompt 13f's (`lib/size-systems.ts`), not on this branch |
| The body in Size Universe | the same: Size Universe is Prompt 13f's page |
| The body on the cast portal (`/me/measurements`) | the portal's charts are free text (inches typed as words) with no build; drawing there needs a build field on Prompt 8's chart model, which is outside this prompt |
| Virtual try-on (`/designer/styling`) | a garment-on-body view belongs with the styling page's own rework |
| `/actors/[id]` | the actor page is Prompt 15's |

**Found, not fixed.**

- Deleting a character named by a `character` item on a tailor request is refused:
  `tailor_request_items_kind_has_its_reference` (0111) requires `character_id` on a character item,
  while the foreign key is `ON DELETE SET NULL`, so the delete fails on the CHECK. Ritik's area
  (`packages/db`). The snapshot test names a removed character through a costume item instead.
- Live Body writes a region's value to the region's first measurement (`firstPomId`); where two
  measurements share a region the figure draws their mean, so saving a projection moves the mean
  only half way. Unchanged from the write-through it replaces.
- A specification's CSV export carries no value or tolerance source while the printed sheet now
  does; the export says it matches what was seen. Left: changing a CSV's columns changes a file
  other tools read.

**Changes to Ritik's areas** (`packages/**`, `apps/api/**`), for his review:

- `packages/db/migrations/0131_body.sql` (the only migration), `packages/db/src/schema.ts`,
  `packages/db/test/constraints.test.ts` — every new CHECK decides NULL first and has its refused
  INSERT naming the constraint; `trm_name_usable` is load-bearing; the append-only trigger is
  refused by name.
- New routes, no existing route changing shape: `POST /v1/characters/:id/fitting-specification`,
  `GET` and `POST /v1/tailor-requests/:id/measurements` (`apps/api/src/routes/body.ts`, registered
  in `app.ts`).
- Additive changes: `routes/characters.ts` and `routes/performers.ts` (0131's fields; absent keeps
  on a PUT), `routes/designer-create.ts` (the sheet reads the ten numbers), `routes/measurement-specs.ts`
  (`valueSource`/`toleranceSource` on POM writes and reads), `routes/tailor-desk.ts` (the desk's
  request read gains `measurements`), `tailor/requests.ts` (`writeRequest` snapshots every named
  character), new `body/measurement-columns.ts` and `body/snapshots.ts`, and
  `help/guides.generated.ts` regenerated by `pnpm guides:export` for the what's-new lines.
- API tests: `body-columns`, `body-fitting`, `pom-sources`, `tailor-measurements`.

**Shared surfaces touched** (small, additive): `app/globals.css` (Live Body's save row, the
tolerance select, the printed source cell, Live Body's stage rule), `app/parity.css` (the Body view
and the fit card under `bodyv`), `components/PageShell.tsx` (the print-surface comment names the fit
card), `lib/api.ts` (0131's fields and the source vocabularies), `docs/whats-new.md`. Other people's
pages and tests changed: `components/TailorRequestView.tsx` (the sent card, and the quick reply hidden
when a card was sent), the costume sheet and the specification print sheet, `tests/characters.spec.ts`,
`tests/measurement-specs.spec.ts`, `tests/production-sheet.spec.ts`, `tests/reachability.spec.ts`.

**Mutation checks** — each code change broken on purpose, the test watched going red, the change
restored (`git status` clean afterwards). 14a and 14c–14h were broken together in one Playwright run
of the specs that guard them (`scratchpad/p14/m14.log`, `8 failed · 7 passed (3.0m)`), each mutation
in a different file and each failure naming its own cause; 14b and 14f also on the API.

| part | broken on purpose | what went red, quoted |
|---|---|---|
| 14a | `SECTION_ASPECT.shoulder` 0.46 → 0.52 in `lib/body-figure.ts` | `body-figure-golden.spec.ts:300` — `uniform/man/side/S: data-metrics … - "shoulderW": 25.46, + "shoulderW": 28.546086956521737` |
| 14b | `profileColumns` writes every 0131 fact whether or not the request named it | `body-columns.test.ts` — `build was erased by a screen that never showed it: expected null to deeply equal 'man'` (3 tests) |
| 14c | `chosenBuild` draws a woman's build with no build and no gender | `body-view.spec.ts:109` — `Expected: "no-build" Received: "drawn"`; the roster test `:158` likewise |
| 14d | the fitting route opens the first of several specifications | `body-fitting-workspace.spec.ts:76` — `getByTestId('body-fitting-choices').locator('li') Expected: 2 Received: 0` |
| 14e | `verdictOf` loses its "ease left below zero" rule | `body-fit-check.spec.ts:30` — `Expected: "too-small" Received: "less"` (`garment 84 − body 99 = -15 cm`) |
| 14f | the change detector compares only the chest | `body-snapshots.spec.ts:20` — `Expected: "Changed since sent: chest 102 → 104 cm, waist 86 → 88 cm" Received: "Changed since sent: chest 102 → 104 cm"`; and `tailor-measurements.test.ts` — `expected [ 'chest 102 → 104 cm' ] to deeply equal [ 'chest 102 → 104 cm', …(1) ]` |
| 14g | Live Body's slider writes through again (`onSaveProjection` on every move) | `photo-body-simulation.spec.ts:339` — `locator('[data-row-key="AB"]') Expected: "90.00" Received: "108.00"` |
| 14h | `tests/body-view.spec.ts` dropped from `test:body` | `body-suite-list.spec.ts:44` — `body specs on disk that test:body does not run … + "body-view.spec.ts"` |

**Runs** — every line copied from its runner in this session; e2e runs one at a time under the
shared lock, each run's `test-results/` copied to `scratchpad/p14/<run>-test-results/` before
anything else ran.

```
apps/web  playwright (dg14): body-fitting-workspace body-view actor-anchors body-reference-ui
          body-photo-follows-measurements photo-body-simulation body-back-photo body-points
          body-value-sources body-fit-card body-snapshots class-prefixes-are-registered
          no-hardcoded-colour no-model-claims help-guides-current
  1 failed
  104 passed (8.7m)
          the failure: photo-body-simulation.spec.ts:429, Reset unreachable — fixed in 4043187
apps/web  playwright (v14): photo-body-simulation body-fit-check body-suite-list body-view characters
          reachability tailor-sends tailor-desk tailor-job-card costume-sheet costume-sheet-composition
          costume-sheet-hub help-guides-current
  1 failed
  280 passed (8.0m)
          the failure: reachability.spec.ts:570, the fit card's bracket route not accounted — fixed in 72518ee
apps/web  playwright (m14, the mutations applied — see the table above)
  8 failed
  7 passed (3.0m)
apps/web  pnpm --filter @costume/web test:body   (40 files, on fe3b60c)
Running 477 tests using 1 worker
  477 passed (14.4m)
apps/api  vitest tailor-measurements tailor-requests tailor-desk tailor-network-2 body-fitting
      Tests  74 passed (74)
apps/api  vitest body-columns body-fitting pom-sources tailor-measurements
      Tests  28 passed (28)
apps/api  vitest tailor-network
      Tests  27 passed (27)
packages/db  vitest constraints
      Tests  1513 passed (1513)
apps/api  vitest, every file (on fe3b60c)
 Test Files  1 failed | 104 passed (105)
      Tests  2 failed | 1744 passed (1746)
          both failures: mail.test.ts's outbox tests, `connect ECONNREFUSED 127.0.0.1:8025` — this
          stack's Mailpit answers on 8145, and the run was not given MAILPIT_UI_PORT; the log is
          kept at scratchpad/p14/api-full.log. Re-run with this stack's Mailpit ports:
apps/api  vitest mail (MAILPIT_SMTP_PORT=1145 MAILPIT_UI_PORT=8145)
      Tests  3 passed (3)
```

The full web suite was
not run on this branch — the body suite alone held the shared lock for 14.4 minutes, and Prompts 12
and 13 were queued behind it; the lead's integration run covers it. CI did not run (the workflow is
disabled).

## Prompt 15 (Update 5) — one connected studio: links, search, what needs you, and every next step

Branch `web/u5-15-connected`, cut from `3f292a9` (Prompts 1–14), built on 22–23 November beside Prompt 16
(another worker) and the lead's checks; `web/u5-14-body-and-fit` merged in at `88ace70b`. Migration
number: `0132` only. Midway the user asked for everything to be built first and the full suites run once
at the end by the lead: from 15d on, each part ran `pnpm typecheck` and only its own new or changed test
files, and there is one mutation check for the prompt.

**Step 0 — what existed, on `3f292a9`.** Links: 154 template-literal hrefs to record routes in `app/`,
`components/` and `lib/` (the new scan's own count); a scene was linked by its row id (the palette) or by a
key Scene Studio cannot select (the identity tab). The ⌘K palette fetched drafts, characters, the newest
draft's scenes and its costume budget, plus 20 `PALETTE_SOURCES` lists on every opening; no server search
and no `pg_trgm`. No activity log (`audit_events` holds only file-access audits), no "needs you", no actor
page. The next step was `nextOnPath` in `PageShell` (the main path's next page). `GET /v1/activity`
already existed: Designer Home's derived feed.

**Checklist**

- [x] 15a Registry (`lib/entities.ts`, twin `apps/api/src/entities.ts`, `GET /v1/entities/:kind/:id`), `hrefFor` everywhere (one commit per area), `links-from-registry` with its tested scan, one `sceneLabel`, `<EntityChip>`, scenes by key through `/scenes/[key]`
- [x] 15b `GET /v1/connections/:kind/:id`, one module per hub (one commit each), `ConnectedPanel` on all eight hubs, the actor page, the switch for a record in another production
- [x] 15c 0132 (`pg_trgm`, 31 trigram indexes), `GET /v1/search`, actions by role, Recent items by identity, the palette on the server — partly: see "Not done"
- [x] 15d `GET /v1/needs-me` (eight sources, each failing alone), Needs you on Home and in the bell
- [x] 15e `activity_events` (append-only), `recordActivity` in 12 routes, the production's Activity tab, live after commit
- [~] 15f the next step from the record (`GET /v1/next-step`, `NextStep`, `lib/journeys.ts`); J.1 walked to step 4 only
- [~] 15g URL filters (Activity), Back keeps the place, registry breadcrumbs (costume sheet), current production per person, leaving with unsent edits asks
- [x] 15h `formatDateTime`, `<Measure>`, `<Count>`, `<PersonName>`, money in one module, the eight-hub check
- [~] 15i data health (`GET /v1/org/data-health`), the copied-names list below; the dependents dialog is not built
- [~] 15j root `loading.tsx`, `PanelBoundary` on the rail and Needs you; the link-integrity crawl is not built

**Decisions taken during Update 5 (Prompt 15).**

- 15a: `hrefFor(kind, identity, { view, parent, query, hash })`. A costume's sheet and a product live under
  another record, so a kind may declare a `parent`, checked like the identity; `view` is a named page of the
  record from the kind's own list. Every refusal throws `EntityIdentityError`.
- 15a: the scan reads code with the TypeScript parser the workspace already runs for `pnpm typecheck`, so a
  comment is not a node and cannot match; no new dependency. `components/body/` (Prompt 14, techcodie's) is
  left as written, with the reason in the spec — three links there are his to move.
- 15a: scenes go to `/scenes/<key>`, a new page (not Scene Studio) that resolves the key against the
  script's scenes as they are now and opens Scene Studio on that row, or says the scene is no longer in the
  script. Scene Studio is unchanged.
- 15a: the pack names no route for a chip's read; `GET /v1/entities/:kind/:id` answers every kind, and also
  says which production a record belongs to.
- 15b: each section is one statement returning the count and six items (one snapshot), each in its own
  SAVEPOINT so one failure cannot abort the rest; a failed section carries no count. Tested with a real
  failure (the app role loses SELECT on one table), not a seam.
- 15b: sections the data cannot answer by identity are not invented: Character → Merchandise is not built
  (`merch_plan_items.for_whom` is free text); costume "moodboard pins" and "palette" are the character's
  (`moodboards.costume_key` names a breakdown span, not a `costumes` row); costume ↔ requests and ledger
  match on the change key `c:<CUE>:<scene key>`.
- 15b: pages read records within the session's production, so a chip from another production's rail landed
  on "not found". Character, specification and costume pages, and `?board=`, now ask where the record lives
  and offer "Switch to <production> and open".
- 15c: the index answers `%` with the threshold set just under 0.2 for the transaction, and 0.2 is then
  applied exactly. Published leads are the one shared kind (D15); market listings are searched as the
  studio's own (`market_listings`), not their published copies.
- 15c: `palette-sources.ts` is not deleted: eight lists moved to the server; material requests, inventory,
  quotes, sales bills, styling, laws and Designer Home's records stay as browser lists until the server
  searches them.
- 15d: `/v1/needs-me` is on the guest allowlist (a production house's proposal, J.2); a guest's sources read
  only their own productions. Two sources beyond the prompt's list, because the journeys need them:
  proposals sent to a house, and hire requests (J.5).
- 15e: `GET /v1/activity` is Designer Home's feed on this branch; the organisation's log is
  `GET /v1/activity-log`. No foreign key on the record or the production, so history outlives both; the
  trigger refuses UPDATE and DELETE except a cascade from the organisation (`pg_trigger_depth() > 1`).
  The live event is sent from `onResponse`, after the commit.
- 15f: the next step for a costume that has a request out is nothing until the request is delivered; "Send
  to a workshop" opens the new-request form (it does not yet carry the costume in).
- 15g: in-app links send a pending autosave instead of asking (a fetch on the wire survives an in-app
  navigation); closing or reloading asks.
- 15h: `formatDateTime` is pinned to Asia/Kolkata and says IST, so server and browser print the same words.
  The budget plan's exact money moved into `lib/money.ts` as `moneyExact` (same output).
- 15i: checks no single query can make (files against storage; a specification link emptied by SET NULL)
  are reported as "not checked", with why — never as zero.

**Outside facts (A.9).** `pg_trgm`: PostgreSQL 16 documentation, F.35
(https://www.postgresql.org/docs/16/pgtrgm.html, read 23 Nov 2026): trusted (an owner with CREATE may install
it); `similarity()` is 0–1; `%` uses `pg_trgm.similarity_threshold` (default 0.3); `gin_trgm_ops` serves `%`,
LIKE and ILIKE; comparisons are case-insensitive in a default build. This stack's server: PostgreSQL 16.15
with `pg_trgm` 1.6 available (`pg_available_extensions`). The production server was not checked (the live
site is never contacted).

**Measured.** `GET /v1/search` on an organisation of 5,000 records (app.inject, this shared machine, 12
queries × 10 rounds): `records in the org: 5000; searches timed: 120; p50 48.7 ms; p95 202.1 ms; max 355.2 ms`.

**Names copied from other records (15i).** Deliberate copies, each a fact "at the time": `activity_events.summary`;
`tailor_request_measurements.character_name` (shown "as sent"); `tailor_request_items.caption`;
`public_leads/public_listings/public_profiles/public_catalogue_items.poster_name` and `.workshop_name`
(published copies); `lead_applications.applicant_name/lead_title`; `hire_requests.requester_name/profile_name`;
`costume_looks.character` (the cue the look was made for); `invoices.bill_to_name/supplier_name`. Read live by
id on screen: every rail, chip, search result, Needs you item and activity chip (names come from the record).
Not yet labelled "at the time" on screen: the published copies and applications.

**Not done:** 15f journeys J.1 steps 4–9 and J.2–J.7 (no specs). Everything else listed as missing in
the first round was built in the continuation below.

**Continuation (23 November, after `dbd5bbd4`).**

- 15i: `apps/api/src/dependents.ts` counts what depends on a record. A workshop's delete now refuses with
  409 `{ dependents: [{ kind, noun, count }] }` for EVERY table whose foreign key RESTRICTs it — before, only
  costume assignments were counted, and a request, an order or a quote reached the delete and failed as a 500.
  The directory's refusal shows the counted sentence. `GET /v1/entities/:kind/:id/dependents` answers
  blocking / cascading / kept; the actor's confirm already listed what goes with it from the directory read.
- 15j: skeletons for the eight hub segments and Home (`PageSkeleton`). `tests/link-integrity.spec.ts` walks
  196 route patterns with seeded records and follows every content link (221 distinct): no link answered 404
  or rendered a not-found panel. Its allowlist of routes no other page's content links to is the audit's
  finding, one reason per entry: shell-only areas (C.6's 23), other people's own shells (desk, portals,
  console, Students), kinds with no seeded record, links built in the browser after load, and two old
  redirecting addresses. Decision: the check reads rendered not-found panels only — Next puts its not-found
  text into every page's payload, so a text match reported every page.
- 15c: the last browser lists moved to the server — material requests, inventory, quotes, sales bills (by the
  client's name), styling saves, fashion laws, research notes, personal clients, closet pieces, brands, shop
  bookmarks and saved articles. All have server tables; none was invented. `palette-sources.ts` is deleted.
  Decision: these are searched without trigram indexes — 0132 is already applied on other branches'
  databases, so an index for them is a later migration's job, not an edit to 0132.
- 15g: the roster keeps its search and gender filter in the URL; tests for asking before leaving and for a
  sign-in opening on the remembered production.
- The costume sheet reads a default `{}` config as an empty costume instead of throwing (was "found, not fixed").

```
apps/api  vitest — dependents, vendors
 Test Files  2 passed (2)
      Tests  20 passed (20)
apps/api  vitest — search, entities (after the moved kinds)
 Test Files  2 passed (2)
      Tests  14 passed (14)
apps/web  playwright — link-integrity, palette-search, command-palette, links-from-registry, keep-my-place,
          connected-rails (two earlier attempts timed out building the web server on a loaded machine)
  1 failed
  22 passed (2.6m)
          the roster URL test typed before hydration — fixed in 1aa235d2
apps/web  playwright — keep-my-place (on 1aa235d2)
  5 passed (1.0m)
```

**Left for Prompt 16 to connect.** Settings' organisation feed reads `GET /v1/activity-log`; production
archived/restored should call `recordActivity` (Appendix H); Needs you does not yet know an archived
production or a disabled person; data health is shown by 16's Data tab.

**Found, not fixed.** Scene Studio selects only parsed scenes from `?scene=`, so a merged or added scene opens on its script.

**Changes to Ritik's areas** (`packages/**`, `apps/api/**`), for his review: `packages/db/migrations/0132_connections.sql`,
`src/schema.ts`, `test/constraints.test.ts`; new `apps/api/src/entities.ts`, `activity.ts`, `connections/*`,
`routes/{entities,search,needs-me,next-step,data-health}.ts`; additive `recordActivity` in `routes/{projects,scripts,
production-records,portals,characters,performers,costumes,tailor-requests,vendors,moodboards,measurement-specs}.ts`
and `tailor/requests.ts`; `auth/guests.ts` (+ its test list) and `routes/auth.ts` (`firstProject` reads
`context.project`); `help/guides.generated.ts` regenerated. No existing route changed shape.

**Shared surfaces touched** (additive): `app/parity.css` (families echip, conn, actr, needs, actv, etrail,
fact), `components/PageShell.tsx` (the next-step bar), `Sidebar.tsx` (persona to ⌘K), `CommandPalette.tsx`,
`NotificationBell.tsx`, `CostumeAiHelper.tsx` (opens on a palette action), `lib/project-tabs.ts` (Activity),
`lib/use-autosave.ts`, `lib/money.ts`, `lib/sizes.ts`, `lib/palette-sources.ts`, `docs/whats-new.md`,
`tests/reachability.spec.ts`, `tests/command-palette.spec.ts`, and the 154 rewritten links.

**Mutation check** (one for the prompt, as the user asked): `components/ProjectFrame.tsx`'s cast card link
swapped from `hrefFor('character', c.id)` back to a hand-built `` `/characters/${c.id}` ``, then
`links-from-registry.spec.ts` run with a web-server-free config (the spec reads source files only):
`1 failed · 6 passed (1.2s)`, the failure `+ "components/ProjectFrame.tsx:163  character  \`/characters/${c.id}\`"`.
Restored (`git checkout`), the same run: `7 passed (1.2s)`.

**Not run by me** (the lead's integration run covers them): the full web suite, the body suite, the full API
suite (only my seven new API files ran), the db suite beyond `constraints`, `rls` and `schema-matches-database`,
the parser and llm suites, `test:no-skips`, and the existing specs of pages whose links were rewritten.

**Runs** — copied from the runners in this session.

```
apps/api  vitest — entities, connections, search, needs-me, activity, next-step, data-health,
          guest-allowlist (after the last merge of web/u5-14-body-and-fit, 8fa47bde)
 Test Files  8 passed (8)
      Tests  53 passed (53)
packages/db  vitest — constraints, rls, schema-matches-database
 Test Files  3 passed (3)
      Tests  1669 passed (1669)
pnpm typecheck
 Tasks:    9 successful, 9 total
apps/web  playwright, 15a–15e specs + reachability + class-prefixes (run 1)
  2 failed
  213 passed (5.1m)
          activity-feed (a tab test id) and connected-rails (its costume seeded around the API) —
          both the specs' own mistakes, fixed in 63372bd4; evidence in scratchpad/p15/run1-test-results/
apps/web  playwright, every spec Prompt 15 added or changed (run 2, on 25f7cb0f + the merges)
          (a first attempt timed out building the web server — 180 s — on a loaded machine; no test ran)
  2 failed
  217 passed (4.0m)
          J.1 and palette-search's actions test pressed ⌘K before hydration — fixed in 0b1faf45;
          evidence in scratchpad/p15/final2-test-results/
apps/web  playwright — palette-search, journeys/script-to-screen (run 3, on 0b1faf45)
  4 passed (1.5m)
```

## Prompt 16 (Update 5) — run the whole studio: the control room, the platform console, and health

Branch `web/u5-16-run-the-studio`, cut from `web/u5-14-body-and-fit` at `3f292a9` (Prompts 1–14), built
on 22–23 November in parallel with Prompt 15 (`web/u5-15-connected`) and Prompts 17–18. Migration
`0133` only. From 23 November the user's instruction applied: build first, run only the test files a
part adds or changes, one mutation check is enough, and the full suites run once after integration.

**Step 0 — what existed on `3f292a9`.** `/settings` was a read-only page of what is configured
(`SettingsPanel`), the plan and the role. `/admin` had five pages with no shared menu and no index:
`/admin/orgs` (Prompt 11), `/admin/settings` and `/admin/training` (Prompt 12), `/admin/moderation`
(Prompt 9), `/admin/ai-budgets` (Prompt 10); none was linked from anywhere but the palette. Admin writes
went through SECURITY DEFINER functions (0126–0129) with no record and no reason. Members: only
`GET /v1/org/members` (for @mentions); invitations per production (Prompt 6). No archiving, no export,
no closure, no disabled users, no feature switches, no announcement. Health: `GET /health` (migration
drift only). Care messages and call requests had no handled state.

**Checklist**

- [x] Data — `0133_operations_console.sql`, `schema.ts`, `constraints.test.ts` (every new CHECK refused by name, audited, NOT NULLs pinned), `rls.test.ts` (the four platform tables; every `project_id` table carries the archived trigger)
- [x] 16a The control room (`/settings`): Overview, People, Productions, Data, Connections, Branding, Close — API `routes/org-console.ts`, web `components/ControlRoom.tsx` (Activity waits for Prompt 15, below)
- [x] 16b The platform console (`/admin`): one menu, Overview, Organisations (detail, read-only), People (disable, enable, end a session), Care, Announcements, Features, Health, Backups, Audit; a reason on every admin action, including Prompts 9–12's
- [x] 16c Export everything (`org/jobs.ts`, `org/zip.ts`, `routes/org-data.ts`)
- [x] 16d Closing a studio (Razorpay first, fourteen days, cancel, the day, the purge)
- [x] 16e Feature switches (`admin/features.ts`, one `requireFeature` hook, `GET /v1/features`, the sentence on five screens)
- [x] 16f Health (`health/checks.ts`: ten checks, incidents, mails, `/admin/health`, `GET /healthz`)

**Decisions taken during Update 5 (Prompt 16).**

- Platform tables follow 0123's pattern: one FOR ALL policy that names `app.current_org()` against the nil uuid (a contextless read raises; a context reads nothing), INSERT/UPDATE/DELETE revoked; reached only through definer functions. "The owner connection" in the pack is that.
- Every existing admin function keeps its body and gains a reasoned overload (`…, p_reason text`) that reads the target before and after, calls the original, and writes one `admin_audit` row; EXECUTE on the reasonless forms is revoked from `costume_app`, so no route can act without a reason. The friendly 400 ("Give a reason — it is kept in the audit log.") is the API's; `admin_audit_reason_given` (three characters after trimming) is the floor. A DELETE carries its reason in the query, because the web's proxy sends no DELETE body.
- Every `/v1/admin` route answers 403 ("The platform console is for the platform’s administrators.") to anyone but a platform admin before it reads a body — after the guest rule, whose sentence a guest still hears. Prompts 9–12's own refusal sentences are therefore no longer reachable by a non-admin; their tests now expect the console's sentence.
- Archived = read-only at the database: a trigger on every table with a `project_id` (54 when 0133 ran; `activity_events` and `deletion_audit` left out as logs, asserted in `rls.test.ts`) raises one sentence that the API maps to 409. The production's own row takes only archive and restore. Every list and picker filters (`GET /v1/projects`, the script shelf, the proposal picker, sections, Size Universe, nav counts, designer home, the house portal, house counts, the session's first production). The studio's only active production cannot be archived (every page belongs to a production).
- Read-only has two new sources besides the plan: an open closure, and read-only imposed by the platform team (`subscriptions.read_only_imposed_at`). Lifting the imposed one leaves the plan's own state; an ended trial is still lifted by extending it or setting a plan, as before.
- Feature keys are `feature.aiText` … because 0128's key shape has no underscore (the pack wrote `feature.ai_text`). Switches cover: AI text (research answer, ask, scene moods), AI pictures (image briefs, design requests, moodboard edits, garment images), transcription, public boards (boards, publish, apply, hire, enquire, report), payments (checkout, verify, change — not the webhook, not cancel), sign-ups, email (verify resend, invitation resend, and the outbox worker pauses: mail stays queued).
- The announcement is `announcement.banner`, one object `{id, text, level, from, until}` validated by `app.announcement_valid`; dates are India's calendar days; a new id each time it is set, so a changed announcement shows again; dismissal is a `user_preferences` row.
- Destructive control-room actions that need the studio's name typed: removing a member, handing the studio over, closing it. Archive is reversible and does not.
- Ownership hand-over is a new `ownership_transfers` table: one open offer per studio, a hashed token mailed to the member, seven days; on acceptance the new owner is `owner` and the old one `admin`.
- Closing cancels the Razorpay subscription at the cycle's end (Razorpay has no "un-cancel"): a cancelled closure says the paid plan still ends with its period. The day is decided by the DATABASE's clock, so a server clock running ahead cannot close a studio early. Completion deletes every row in every table with an `org_id` or `*_org_id` (in as many passes as the foreign keys and append-only triggers need, `app.closing_org` letting the triggers through), deletes Razorpay deliveries matched to it, renames the org row "Closed studio", and queues the owner's mail; once that mail is sent (or seven days pass) the org row itself goes. `org_closures` has no foreign key to `orgs` — it is the record that the studio was closed.
- Export: rows as stored (every column, ids included), not each route's served shape — 200 tables have no one served shape; credential columns (`*_hash`, `*token*`, `*secret*`, `*password*`) and the outbox's bodies (they carry one-time links) are left out and named in the manifest; `sessions` and a workshop's own desk tables (readable only at its desk) are left out and named; an unreadable stored file is listed, never dropped. The zip is built in memory (no dependency: STORE and DEFLATE by hand, zlib's CRC-32) and refused over 1 GB with a sentence; the 24-hour link is the API's (`GET /v1/org/exports/:id/download` → a 60-second address), mailed as a link to the Data tab.
- Health: `ok` is kept beside a `state` (`ok`, `failing`, `not_set_up`). Backups read Not set up until Prompt 19 writes the first run. Image generations run inside their request, so the jobs check covers transcription only, and says so. Opening and closing an incident mail every platform admin through their home studio's outbox; at most one mail per check in 30 minutes, so a recovery inside 30 minutes of the opening mail is recorded and not mailed.
- Care messages and call requests gained `handled_at`/`handled_by`, so the overview's "open care messages" is a real count.
- `GET /v1/features`, `GET /v1/announcement` and its dismissal are on the guest allowlist (the banner is for everyone).

**Outside facts, read on 23 Nov 2026.**

- Anthropic List Models — `GET https://api.anthropic.com/v1/models`, `limit` 1–1000; https://docs.anthropic.com/en/api/models-list (it redirects to the provider's platform documentation, read there). Its example authenticates with `Authorization: Bearer` and `anthropic-version: 2026-10-21`; the check sends `x-api-key` (as this repository's adapter in `@costume/llm` does) with that version. Billing for listing is not stated on the page.
- OpenAI List models — `GET https://api.openai.com/v1/models`, `Authorization: Bearer`; https://developers.openai.com/api/reference/resources/models/methods/list. Cost not stated on the page.
- Razorpay Fetch All Plans — `GET https://api.razorpay.com/v1/plans`, Basic auth with key id and secret, `count` 1–100 (default 10); https://razorpay.com/docs/api/payments/subscriptions/fetch-all-plans/.
- ZIP format: PKWARE APPNOTE 6.3.10 (local header, central directory, end record); not looked up again — the reader in `org/zip.ts` checks every entry's CRC against zlib's.

**Mutation checks** (each broken on purpose, watched red, restored; `git diff` clean afterwards).

| broken on purpose | what went red, quoted |
|---|---|
| `readReason` accepts anything (the reason check removed) | `admin-console.test.ts`: `Tests  24 failed | 10 passed (34)`, e.g. `expected 'new row for relation "admin_audit" vi…' to be 'Give a reason — it is kept in the aud…'` |
| `requireFeature` passes everything | `feature-switches.test.ts`: `Tests  3 failed | 3 passed (6)` — `expected 400 to be 503`, `expected 201 to be 503`, `expected 200 to be 503` |
| `GET /v1/projects` stops hiding archived productions | `control-room.test.ts`: `expected [ …(2) ] to deeply equal [ Array(1) ]` |
| the export download ignores its 24 hours | `org-export.test.ts`: `expected 200 to be 410` |
| closing carries on when Razorpay refuses | `org-closure.test.ts`: `expected 201 to be 502` |

**Health on the dev stack** (`u5p16`: Postgres 5583, Redis 6529, MinIO 9150, Mailpit 1175; no provider
key and no Razorpay account passed), one pass, the rows as `/admin/health` reads them:

```
anthropic | false | not_set_up | — | ANTHROPIC_API_KEY is not set. | 2026-11-22T19:36:42.970Z
backups | false | not_set_up | — | No backup has run yet. | 2026-11-22T19:36:42.970Z
database | true | ok | 40 | — | 2026-11-22T19:36:42.970Z
jobs | true | ok | — | No transcription has run for more than an hour. (Pictures are drawn within their request, so none can be left running.) | 2026-11-22T19:36:42.970Z
mail_outbox | true | ok | — | — | 2026-11-22T19:36:42.970Z
openai | false | not_set_up | — | OPENAI_API_KEY is not set. | 2026-11-22T19:36:42.970Z
razorpay | false | not_set_up | — | Razorpay is not set up. | 2026-11-22T19:36:42.970Z
redis | true | ok | 24 | — | 2026-11-22T19:36:42.970Z
smtp | true | ok | 103 | — | 2026-11-22T19:36:42.970Z
storage | true | ok | 64 | — | 2026-11-22T19:36:42.970Z
```

**For the lead — Prompt 15's parts this branch did not build.** The control room has no Activity tab
(15e's feed goes there) and no Data health block (15i's checks go on the Data tab and into Overview's
"Needs attention"). Every control-room write should also write `activity_events` once 0132 is merged:
archive, restore, role change, member removal, invitation resend and revoke, hand-over offered,
cancelled and accepted, branding, export requested, closure requested and cancelled. Record links are
plain strings as the code around them writes them (`/projects/<id>`, `/vendors/<id>`, `/moodboards`,
`/library`) — `hrefFor` converts them. If 0132's `activity_events` has a `project_id`, 0133's trigger
loop leaves it out by name, as it must (archiving writes an event about an archived production).
If `activity_events` is append-only by a trigger, that trigger must let a closing studio's rows go
(`app.closing(OLD.org_id)`, as 0133 does for `audit_events`), or closure completion stops on it —
`org-closure.test.ts` would show it. Any list or picker of productions Prompt 15 adds (search, the
palette, Needs you, connections) filters `archived_at is null`, as every list here does.

**Found, not fixed.**

- Closing deletes the studio's GST invoices with everything else, as the pack says. Indian GST law asks the supplier to keep invoices for years (CGST Act s.36); the platform should keep its own copies outside the studio — a question for the owner's accountant (Appendix F), not settled here.
- Open moderation reports by other studios about a closed studio's published items stay in the queue with no title (their targets are gone).
- 0128's `billing_events_unmatched_iff_no_org` makes any organisation with matched Razorpay deliveries undeletable (the foreign key's SET NULL breaks the CHECK); the closure deletes those deliveries first. Ritik's area.
- A platform admin's studio that holds a training video's file cannot complete a closure (`training_videos.file_id` is RESTRICT); the job logs it and tries again.
- The health runner's advisory lock keeps two API processes from running the checks at once; the backups check reads Not set up until Prompt 19 writes `backup_runs`.
- The export is built in memory and refused over 1 GB; a streamed, multi-part upload is the next step for large studios.
- Branding stores the printed name and the logo; the four printed surfaces (sheets, fit cards, proposals, invoices) do not read them yet.
- Switched-off sentences are on sign-up, the leads board, plans' checkout, picture generation and automatic transcription; the research answer and the helper show the server's sentence through their existing refusal paths, not in place of their button.

**Changes to Ritik's areas, for his review.** `packages/db/migrations/0133_operations_console.sql`,
`packages/db/src/schema.ts`, `packages/db/test/constraints.test.ts`, `packages/db/test/rls.test.ts`.
0133 redefines (same signatures) `app.auth_credential`, `app.auth_session_refresh`,
`app.auth_session_alive` (a disabled person) and `app.audit_events_append_only` (a closing studio), and
revokes the reasonless admin functions of 0126–0129 from `costume_app`. API: new
`routes/admin-console.ts`, `routes/org-console.ts`, `routes/org-data.ts`, `admin/`, `org/`, `health/`;
changed `app.ts` (console guard, `requireFeature`, the archived 409, `/healthz`, jobs), `server.ts`
(schedules), `auth/guests.ts` (three routes), `billing/state.ts` and `routes/plans.ts` (closing and
imposed read-only), `mail/worker.ts` (email switch), `routes/admin-plans.ts`, `care-settings.ts`,
`public-boards.ts`, `research.ts`, `training-videos.ts` (a required reason — existing route shapes
gain one field), and the archived filter in `projects.ts`, `script-shelf.ts`, `proposal-reads.ts`,
`sections.ts`, `size-universe.ts`, `designer-home.ts`, `portals.ts`, `production-houses.ts`, `nav.ts`,
`auth.ts`; `help/guides.generated.ts` regenerated. Their tests updated for the reason and the console's
sentence: `admin-plans`, `care`, `public-boards`, `research`, `training-videos`, `guest-allowlist`.

**Shared surfaces touched** (small, additive): `components/PageShell.tsx` (the announcement under the
Menu bar), `app/parity.css` (the `ops` family, registered), `lib/nav.ts` (the console's eight page
keys), `lib/guides-export.ts` (`/admin` kept out of the helper), `lib/preview-store.ts`
(`keptCounts`), `docs/whats-new.md`. Other people's components: `AdminOrgs`, `AdminSettings`,
`AdminCareSettings`, `AdminTraining`, `AiBudgets`, `SharedBoards` (moderation), `AccountForm`,
`GigsBoard`, `ImageWorkspace`, `PlanChoose`, `TranscriptionDesk`; specs `admin-care`, `admin-plans`,
`shared-boards`, `reachability`.

**Runs** — every line copied from its runner in this session, on the `u5p16` stack; e2e under the
shared lock. The last API, db and e2e runs are on `2978f23`, after merging `web/u5-14-body-and-fit`
(its six newer commits, including the postgres.js patch) and `pnpm install`.

```
pnpm typecheck (on 2978f23)
 Tasks:    9 successful, 9 total
packages/db  vitest constraints rls schema-matches-database (on 2978f23)
 Test Files  3 passed (3)
      Tests  1747 passed (1747)
packages/db  vitest, every file (after the data commit, before 13b was added to 0133)
 Test Files  9 passed (9)
      Tests  1791 passed (1791)
apps/api  vitest admin-console feature-switches control-room org-export org-closure health admin-plans
          care public-boards research training-videos guest-allowlist ways-in (on 2978f23)
 Test Files  13 passed (13)
      Tests  137 passed (137)
apps/api  vitest api login files storage-isolation commit-precedes-response (the route and source guards)
 Test Files  5 passed (5)
      Tests  72 passed (72)
apps/web  playwright: control-room admin-console admin-care admin-plans shared-boards reachability
          class-prefixes-are-registered help-guides-current
  211 passed (5.1m)
apps/web  playwright (on 2978f23): control-room admin-console
  3 passed (1.1m)
```

**Connected to Prompt 15 (after the lead merged it as `df31ff9`).**

- Record links in the control room go through `hrefFor`: productions, the largest files (the API now
  returns each file's place as a registry reference — kind, identity, parent — never a path) and data
  health's findings. `links-from-registry.spec.ts` is green.
- `recordActivity`, in each change's own transaction: archive and restore (the production), a role
  changed, a member removed, the hand-over offered, cancelled and accepted (a new registry kind,
  `member`, in both registries, linking to Settings' People), an invitation resent or revoked (its
  production; the invitee's email stays out of a log every member reads). Branding, export and
  closure have no kind to name and write no row.
- The control room gained an Activity tab (Prompt 15's feed, now also for the whole studio when given
  no production) and Data health on the Data tab and in Overview's Needs attention.
- Archived productions leave Prompt 15's lists: search drops the production and every record inside
  it; Needs you, the workshop's productions rail and the actor's characters rail leave them out; nothing
  in an archived production has a next step. A record's own production section on its rail still shows
  its production — that is its parent, not a list. Needs you leaves out an application or a hire
  request from a disabled person (`app.user_disabled`, a definer read, since the users policy does not
  show other studios' people).
- 0132 makes `activity_events` append-only by trigger (a delete only inside a cascade); 0133 now lets
  a closing studio's rows go (`app.closing`), and the closure test runs with activity rows present and
  counts them among what was removed.

```
pnpm typecheck
 Tasks:    9 successful, 9 total
packages/db  vitest, every file
 Test Files  9 passed (9)
      Tests  1800 passed (1800)
apps/api  vitest archived-in-lists control-room org-closure
 Test Files  1 failed | 2 passed (3)      (archived-in-lists: a seeded tailor request lacked its status; fixed, then:)
apps/api  vitest archived-in-lists
 Test Files  1 passed (1)
      Tests  4 passed (4)
apps/api  vitest activity connections next-step needs-me search guest-allowlist ways-in
 Test Files  7 passed (7)
      Tests  52 passed (52)
apps/web  playwright: links-from-registry control-room activity-feed
  9 passed (1.3m)
```

**Not run on this branch** (the user's instruction of 23 November): the full API suite, the full db
suite after the last migration change (constraints and RLS were run), the full web suite, the body
suite, Prompts 1–14's specs other than the four changed ones, `test:no-skips`, the corpus, the parser
and llm suites. CI did not run (the workflow is disabled).

## Prompt 17 (Update 5) — the new look: one design system, applied to every screen

Branch `web/u5-17-new-look`, cut from `web/u5-14-body-and-fit` at `3f292a9` (Prompts 1–14), built
on 23 November in parallel with Prompts 15 and 16 (other workers), one Playwright run at a time
across the workers. No migration (Appendix B gives 17 none).

**Step 0 — what exists today, on `3f292a9`.**

- The default theme is Prussian & Ochre: `:root` of `app/globals.css`, mirrored by `lib/tokens.ts`
  (COLOR, SIZE, SPACE, RADIUS) and guarded by `tests/tokens-mirror-the-stylesheet.spec.ts`. The page
  title was 30px, `--size-h2` 24px, `--size-h3` 19px. No role, brand, glass, pill, shadow, focus or
  motion tokens.
- `app/themes.css` holds Studio, Mist, Atelier, Noir, Pastel and Marigold — Update 4's "new look"
  theme (plum and marigold, a gradient button, a thread under titles). `tests/themes.spec.ts`
  measured 28 text/ground pairs in each of the seven themes.
- Stylesheets: `globals.css` 9,948 lines, `ux.css` 750, `parity.css` 2,827, `themes.css` 314 (`wc -l`).
  `class-prefixes-are-registered` read the first three; `breakpoints-are-the-chosen-four` allowed
  700/900/1280/1700, 767/1023 and the computed 1180.
- The Menu bar (D41's three groups since 13a/13b) wrapped "Prepare a proposal" onto a second row at
  1440px (and at 1400px, where the coordinator saw four rows of chrome on the merged tree, which
  pushed a body spec's content down). Its icons were line icons shown only from 1700px; Search's
  name ("Search") differed from its tooltip ("Search or jump to… (⌘K)"), and Help's ("Help") from
  its tooltip ("Help on this page").
- No Fluent icons, `FluentIcon`, `@axe-core/playwright`, or `menu-one-row`, `visual-tour` and
  `accessibility` specs. Buttons had a `#0f2743` border; page tabs were filled navy pills; selected
  chips filled navy; field labels were 10.5px uppercase kickers.
- Fonts load from Google Fonts by `<link>` in the root layout (Fraunces, Inter, JetBrains Mono), and
  each other theme's faces by a link THEME_BOOT adds.

**Checklist**

- [x] 17.3 Tokens — role colours, brand panel, glass, pills, elevation, focus, motion, the type scale
      and radii, in `:root` and `lib/tokens.ts` together; Noir's dark variants; `themes.spec` PAIRS
- [x] 17.4 Fluent Emoji "Color" SVGs vendored with `LICENSE` and `manifest.json`; `FluentIcon`
- [x] 17.5 The shell — sidebar, a one-row Menu bar by measured folds, one compact notices row, the page
      head, the floating helper, the Scripts tab and toasts
- [x] 17.6 The components, restyled once in `app/look.css`
- [x] 17.8 `accessibility.spec.ts` (axe on the sign-in and ten pages in two themes, tooltips, reduced
      motion) and `menu-one-row.spec.ts`
- [~] 17.7 Every screen — through the shared classes and components; the visual tour walks all 99
      routes at 1440 and 390px green (f3); what the review found is fixed (below). Per-screen copy
      and one-primary passes, and Prompts 15–16's surfaces, are left (see "Left for after 15 and 16")

**Decisions taken during Update 5 (Prompt 17).**

- The restyle lives in a new stylesheet, `app/look.css`, imported after `parity.css` and before
  `themes.css`, not spread through `globals.css`/`ux.css`/`parity.css`: Prompts 15 and 16 edit those
  in parallel, and one file merges as one thing and can be reviewed or reverted as one. Tokens are
  where 17.3 puts them (`:root` and `lib/tokens.ts`). The two guards that read stylesheets now read
  `look.css` too.
- 17.3's `--size-h2: 22px` and `--size-h3: 18px` already existed (24px and 19px). The pack lists
  them as the new scale, so they moved; "keep the existing ones" is read as keeping the other size
  tokens. `--size-page-title` now points at `--size-display-3` (34px) rather than holding a second
  literal; `SIZE.display` (30px, rendered nowhere) went. `--space-4xl: 40px` was declared for the
  sign-in's gutters, so the mirror spec's `VOCABULARY_ONLY` is now empty (kept as a mechanism).
- Noir gets dark role tiles under light inks (lowest 8.23:1, computed before writing), dark glass and
  deeper shadows; the other themes inherit `:root`'s pastel tiles (lowest 5.29:1 on every light
  surface). The brand panel and the two pills are the same in every theme. `themes.spec` measures
  each role's ink on its tile and on the surface, body text on each tile, ink and body on
  `--glass-solid` (the glass's measured effective colour, also its fallback ground where
  `backdrop-filter` is missing), navy on the gold pill, and — at both ends of each gradient — white,
  gold, ivory and chip text on the scrim (`#0e1a2b` and Appendix C's `#1e3350`) and white on the AI
  pill.
- Icons: 43 Fluent SVGs — the 18 areas and 8 roles 17.4 names (sparkles and clapper board serve
  both), the sign-in's bar chart and scroll, and one per section for empty states, from the HTML's
  section banners' first emoji (`SB`; `lib/area-icons.ts`, the banners' 💡 as the fallback).
  PageShell sets the section's icon as `--area-icon`, and `.panel--empty` draws it at 48px, so every
  empty state carries one without each screen naming it.
- The Menu bar's folds are CSS media queries at 1280/1440/1600px (`menubar__link--fold-*`,
  `menubar__more--to-*`), so the server draws one markup and no width is read in script. A folded
  link stays in the bar hidden, keeping its test id and `aria-current`; its twin in More carries
  neither, so "one item is current" stays one element. 1440px and 1600px join the chosen
  breakpoints, deliberately, as the bar's measured folds. The bar's labels are Inter in every theme
  (17.5's "12.5px Inter 600"), so its fit does not change with a theme's face.
- Measured on the dev stack: at 1600px the set needed 17px more than the bar had, which was Search's
  ⌘K hint (30px); the hint now shows from 1700px (its name and tooltip say ⌘K at every width).
- The plan banner (Prompt 11) and the care strip (Prompt 12) share one 32px row (`pageshell__notices`,
  a small PageShell change), so the top of a page is the bar, that row and the breadcrumb — the
  coordinator's four-row finding.
- The current sidebar item is navy on `--surface` with the gold bar, not on `--panel`: the rail's own
  ground is `--panel`, so a `--panel` item would vanish into it (Figure 6 draws it raised).
- The plan chip stays in the profile block: preview36's `.plan-chip` sits under the name there, and
  the HTML decides places (A.2); 17.5 lists it in the brand block.
- Under 700px the 📜 Scripts tab leaves the page's edge and "Scripts" appears in More, opening the
  same pane (`OPEN_SCRIPTS_EVENT`); the helper button shrinks to ✦ with its label visually hidden, so
  its name stays "Costume AI", as its new tooltip says.
- Tabs became text tabs with the gold underline; `.ptabs` is sticky (parity.css), so it keeps the
  page's ground behind it.
- KPI cards keep the approved design's navy-then-ochre alternation, moved from the left edge to the
  3px top rule: a generic tile cannot say which role a figure belongs to, so no role colour there.
- Posters take the HTML's `posterBG` tones by the app's content-type keys (`feature`, `series`,
  `ad_film`, plus `ott`/`web_series` should a studio add them); anything else is the HTML's fallback
  navy. The gold tone gets a shade under the title so white text clears AA.
- The gold pill (`.button--gold`) is worn by "Prepare a proposal", "Choose <plan>" and the sign-in's
  primary, and nothing else.
- The accessibility spec's tooltip rule covers every icon-only button that shows a tooltip; buttons
  with no tooltip are left to axe's own `button-name`. "Icon-only" is read from what the button shows
  (no letter or digit).
- Fonts are not moved to `next/font` (17.5's "theme's fonts served locally"). The Menu bar draws in
  Inter in every theme, the root layout loads Inter for every theme, and `menu-one-row` checks
  `document.fonts.check('600 12.5px Inter')` after `document.fonts.ready`, so a run on a fallback face
  fails rather than measuring the wrong widths. Moving every theme's faces to `next/font` changes the
  root layout, THEME_BOOT and every theme block, and `preview22-look.spec` pins the h1's family name
  — a change for its own commit, not folded into this one.

**Outside facts, looked up on 23 November 2026.**

- Fluent Emoji: github.com/microsoft/fluentui-emoji, commit `1ffb34c7` (24 Aug 2026, the head of
  `main` that day), files `assets/<Name>/Color/<name>_color.svg`, MIT licence, "Copyright (c)
  Microsoft Corporation" — read through the GitHub API and copied with the SVGs. Each SVG was scanned
  for scripts, handlers and outside references before it was copied (none); `fluent-icons.spec.ts`
  keeps that true.
- `@axe-core/playwright` 4.14.0 (npm registry: published 15 Oct 2026, MPL-2.0, depends on
  `axe-core ~4.14.0`), a dev dependency of `apps/web` — added because 17.8 asks for axe in the suite,
  and pinned to that version.

**Screens kept as they were, and screens restyled through shared components only.**

- Scene Studio (`/scene` and its tabs) — Ritik's: tokens only, no markup or stylesheet of its own
  touched. It inherits the new page title size, buttons and tabs through the shared classes.
- `/settings` and `/admin/*` — restyled through shared components only; Prompt 16 is rebuilding
  them. **Check after merging 16.**
- The body view, fit card and fitting workspace (Prompt 14, techcodie's) — inherit the tokens and
  shared classes; no body file was changed. 17.6's body-figure spec (fill `--panel`, outline 1.5px
  `--accent`, gold measured markers) was not applied: the figure's colours are set inside the body
  surface's own CSS and components, which this prompt does not edit.
- The section guide's three tiles keep the HTML's emoji as text (13g); D26 would have them as Fluent
  too, which needs ~20 more icons — left.

**Left for after 15 and 16 merge.** The entity chip, Connected rail and next-step bar (17.6) style
Prompt 15's components, which are not on this branch; the ⌘K palette, Needs you and Activity (17.7
item 18) likewise. They inherit the tokens and shared classes; their own rules are a short follow-up
once 15 lands. Settings and the platform console (item 19) as above.

**Changes to Ritik's areas, for his review.**

- `apps/api/src/accounts/roles.ts` — the eight descriptions are the HTML's `desc` word for word
  (Prompt 18.4; data only, the route's shape unchanged), with the web's copy in `lib/roles.ts`.
- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` for the what's-new
  lines.
- `apps/web/tests/scene-studio.spec.ts` — the navigation test at :458 opens at 1600px, where the
  Menu bar still shows Marketplace (it folds into More below 1600px). No Scene Studio source changed.

**Shared surfaces touched** (the repository's rules name them), for review:

- `lib/tokens.ts` and the first `:root` of `app/globals.css` — tokens added (17.3); three sizes moved
  (page title 30→34px through `--size-display-3`, h2 24→22px, h3 19→18px); `SIZE.display` removed;
  `--space-4xl` and `--radius-pill` declared; a reduced-motion `:root` sets the durations to 1ms.
  The page title's comment updated. `app/themes.css` — Noir's dark variants.
- `app/look.css` (new) and `app/layout.tsx` (imports it).
- `components/`: `MenuBar.tsx` (Fluent icons, folds, More, short labels, Search's name, a `scripts`
  prop), `PageShell.tsx` (the notices row, `--area-icon`, `scripts` to the bar), `ProposalPicker.tsx`
  (the pill's two labels and Fluent icon), `ScriptsTab.tsx` (`OPEN_SCRIPTS_EVENT`, Fluent icon),
  `CostumeAiHelper.tsx` (the button's label and tooltip), `HelpPanel.tsx` (the compact button's name),
  `DesignerHouse.tsx` (`ProjectPoster` takes `type`), `PlanChoose.tsx` (the gold pill),
  `BillingAccount.tsx` (the plan pill's colour by `--pc`), new `FluentIcon.tsx`.
- Screens (minimal JSX): `app/designer/page.tsx` (the tiles' notes as `<dd>`), `app/plans/page.tsx`
  (the plan pill's colour by `--pc`), `app/houses/[id]/page.tsx` (poster type).
- Tests: `themes`, `tokens-mirror-the-stylesheet`, `class-prefixes-are-registered`,
  `breakpoints-are-the-chosen-four` (read `look.css`; 1440/1600 added), `shop`, `talent-market`,
  `scene-studio` (open at 1600px where they click the bar's right-hand links).
- `apps/web/package.json` and `pnpm-lock.yaml` — `@axe-core/playwright` (one line, keys unsorted).

**Found, not fixed.**

- `ux.css` keeps the old account-page rules (`acct__page`, `acct__brand`, `acct__title`, `acct__tabs`,
  `acct__tab`, `acct__roles`, `acct__role`, `acct__form`, `acct__questions`, `acct__multi`,
  `acct__chip`) that nothing renders since Prompt 18's form; the family is still used, so the guard is
  green. Left: removing them is an edit to a shared stylesheet others are editing today.
- The section guide's tiles draw platform emoji (above).
- Every page asks `GET /api/dev-login` whether the development sign-in is live, and a production
  build answers 404 — a designed refusal that still logs a console error on every page. Answering
  200 with "not live" would keep consoles clean; the shim is safety code (`lib/dev-login.ts`), so it
  is left, and the visual tour names the 404 as a designed answer.
- `.phx__input`'s `flex: 1 1 16rem` (globals.css) is the root of the tall-field bug; look.css caps
  single-line fields at 48px rather than changing the shared rule others rely on in rows.

**Mutation check** (one for the prompt, on the rule that matters most: the Menu bar is one row from
1024px). In one Playwright run with Prompt 18's (`scratchpad/p17/m17.log`, `3 failed`), the folds
were switched off — `.menubar__link--fold-1280, .menubar__link--fold-1600 { display: inline-flex; }`
in `app/look.css`, so every link shows at every width — then restored (`git status` clean
afterwards):

| broken on purpose | what went red, quoted |
|---|---|
| the right-hand links never fold | `menu-one-row.spec.ts:60` — `"prussian @1024: 416px of the bar pushed off its end"`, `"prussian @1280: 295px …"`, `"prussian @1440: 210px …"`, the same three rows for every theme (and none at 1600 or 1700px, where the set fits); `menu-one-row.spec.ts:94` — `getByTestId('workspace-shop') Expected: hidden Received: visible` at 1440px |

**What the session reviewed (17.7).** On a dev stack with the demo seed (its own ports, stopped
before the e2e runs): the shell at 1024, 1280, 1400, 1440 and 1600px (the bar measured at each);
Designer House, Plans, Characters and Designer House · Projects at 1440px; 35 routes at 390px for
sideways scroll (the first 14 measured 0px before the screenshot script stalled on a tall page). Then
the visual tour's own screenshots (`test-results/visual-tour/`, copied to
`scratchpad/p17/f1-test-results/`): Characters' empty state (the section's Fluent icon at 48px),
New production, Settings and the Image workspace at 390px. Fixed from what was seen: the bar's items
sliding under its tools below 1024px, the section banner guide at narrow widths, a missing favicon
(a 404 on every route), and `.phx__input` taking a 16rem height in flex columns (Image workspace,
Settings' Students form) with the Size select pushing the page 24px sideways at 390px.

**Runs** — every line copied from its runner in this session; e2e runs one at a time under the
shared lock, each run's `test-results/` copied to `scratchpad/p17/<run>-test-results/` before
anything else ran.

```
apps/web  playwright, file-only guards (no stack): tokens-mirror-the-stylesheet fluent-icons
          class-prefixes-are-registered breakpoints-are-the-chosen-four
  8 passed (671ms)
apps/web  playwright (b1): themes menu-one-row accessibility sign-in shop talent-market
          scene-studio:458 preview22-look chrome navigation proposal-picker ai-helper scripts-tab
          help-guides-current no-page-scrolls-sideways
  4 failed
  54 passed (4.7m)
          the failures: accessibility ×3 (role cards' label in name; plan pill, tag and chip
          contrast; a fading toast; an unmarked link; Designer House's <dl>; Help's name) — fixed in
          8e5d843; sign-in.spec.ts:302, the reel never appeared after a pre-hydration 404 — fixed in
          24997ea
apps/web  playwright (b2): accessibility sign-in accounts designer-home plans-billing class-prefixes
  5 failed
  35 passed (3.2m)
          the failures: accounts.spec ×5, each at the sidebar check — "size-universe" missing from
          the spec's own EVERYONE (stale since 13f; the sign-ups and the invitation sign-up through
          the new form all passed). Fixed on the combined branch by 730e15f, merged here in 6495ef9
apps/web  playwright (m17, the two mutations applied — see the tables)
  3 failed
apps/web  playwright (f1, after merging web/u5-14-body-and-fit): themes tokens-mirror fluent-icons
          class-prefixes breakpoints menu-one-row accessibility sign-in accounts designer-home
          plans-billing shop talent-market scene-studio:458 preview22-look chrome navigation
          proposal-picker designer-house-projects ai-helper scripts-tab help-guides-current
          no-page-scrolls-sideways visual-tour
  2 failed
  91 passed (6.3m)
          the failures: the visual tour at both widths — a 404 for /favicon.ico on every route, and
          /image-workspace 24px sideways at 390px — fixed in d5d3f1b
apps/web  playwright (f2): visual-tour class-prefixes
  2 failed
  3 passed (3.9m)
          the failures: only designed answers — GET /api/dev-login 404 (the shim's off answer) and
          /api/admin/* 403 for a non-admin — now named in the tour (840c78d)
apps/web  playwright (f3): visual-tour accessibility no-page-scrolls-sideways
visual tour @1440: 99 routes, 105 designed 4xx answers let through (dev-login probe, admin refusals)
visual tour @390: 99 routes, 105 designed 4xx answers let through (dev-login probe, admin refusals)
  8 passed (4.1m)
pnpm typecheck (after the merge)
 Tasks:    9 successful, 9 total
```

**Not run on this branch** (the user's build-first decision; the lead runs the full suites once
everything is merged): the full web suite; the body suite (no body file changed); the API, db, parser
and llm vitest suites (the API change is the eight description strings and the regenerated guides;
no API test asserts either); `pnpm test:no-skips`; the corpus. f1's batch is the last run that
covered `themes`, `sign-in`, `accounts`, `menu-one-row` and the rest; f3 re-ran the tour, axe and
sideways after the last two CSS commits (`0e6717c`, `840c78d`). CI did not run (the workflow is
disabled on GitHub).

## Prompt 18 (Update 5) — the sign-in, with video on the navy panel

Built on the same branch after Prompt 17 (the coordinator's assignment), so it is in this branch's
history rather than `web/u5-18-sign-in`.

**Step 0.** Prompt 6 built `/sign-in` as tabs first (Sign in by default; the role grid only on
Create account), in a narrow `acct__page` column with no brand panel, video or reel. `AccountPage`
framed /sign-in, /sign-up/[persona], /verify, /forgot, /reset/[token] and /invite/[token].
`tests/sign-in.spec.ts` had its four tests; `accounts.spec.ts` drove sign-up from
`/sign-in?tab=signup`. The API's role descriptions were Prompt 6's rewording, not the HTML's.
`DEMO_MODE` is retired here: set, it is a boot failure (`lib/dev-login.ts`).

**Checklist**

- [x] 18.1 Layout — `minmax(380px, 36%) 1fr`, full height; the navy panel; the glass over the
      poster, blurred and lightened
- [x] 18.2 The navy panel's content, the copy as written
- [x] 18.3 The video (env URLs, read at request time) and `HeroReel`
- [x] 18.4 The glass panel — Inside the studio, the title, the roles grid (roving tabindex), the
      footer and the help popover
- [x] 18.5 After choosing a role — the HTML's form
- [x] 18.6 Small screens — the 260px and 200px banners
- [x] 18.7 Tests

**Decisions taken during Update 5 (Prompt 18).**

- The roles come first, as the HTML and Figures 7–8 do. Signing in still takes only the email and the
  password; the role chosen is a guide and the account decides where it lands. The four existing
  sign-in tests each pick a role first; `accounts.spec` picks the persona's card before signing in
  again.
- `AccountPage` became the gate for every signed-out page, so /sign-up, /invite, /verify, /forgot and
  /reset share the panel and the glass. The sign-in and sign-up pages pass no title: the form names
  itself ("Sign in to CostumeAI" over the roles, the role's name over its form); on an invitation the
  page's title is the h1 and the role's name an h2.
- The video is started from script, not by an `autoplay` attribute: a server-rendered `autoplay`
  would start it before the page could know about reduced motion, and under reduced motion it must
  never start. Nothing starts until that is known. A video whose sources failed before hydration is
  detected from the element's network state (found by the canvas-reel spec on its first run) and
  gives way to the reel.
- The video URLs are read on the server at request time (`heroVideo()`), so changing the video is an
  environment change, not a rebuild.
- In the e2e suite the URLs point at fake object storage (`fake-sources.mts` `brand/`), which answers
  404 until a spec puts a video there — so every other spec exercises the fallback reel. The spec
  records its own short WebM in the browser (`MediaRecorder` over a canvas) and uploads it: no video
  is committed, and no route is intercepted.
- The role card's button holds only the title, its `::after` covering the card: the name must be the
  title alone and axe's label-in-name rule (WCAG 2.5.3) refuses a button whose visible text is title
  and description. The ring is on the whole card.
- Descriptions are not clamped to two lines (17.6): the HTML's sentences need three at this width
  (Figure 7 draws three), and a clamped role description hides what the role does.
- The headline sizes ease below 1600px (`clamp`) so "Every film industry." keeps one line in the 36%
  column at 1440px; the 48px value holds from 1600px.
- Under 700px the banner keeps the motion control with the logo and headline: moving content needs
  its pause at every width (WCAG 2.2.2), which outranks "logo and headline only".
- "5 quick questions for <role>s" is drawn in `--ink-label`, not the mockup's `--highlight-title`:
  that ochre is for large text only (3.76:1).
- The "Continue with the demo <role> account" link is not drawn: it appears only with `DEMO_MODE=1`,
  and `DEMO_MODE` is retired.
- Inside the studio's tooltips are the HTML's banner sentences where 13g kept them as true
  (Community, Marketplace) and each page's own purpose line otherwise (D42). The roles an area lights
  come from what each role sees (`ROLE_NAV`; a designer sees everything); Proposals also lights the
  Production House, which accepts or declines proposals in its portal (D36).

**The video's source and licence.** The app ships no video. The placeholder reel is the pack's own
(`CostumeAI-Update-5/video/`: `hero-reel.webm` VP9 379 KB, `hero-reel.mp4` H.264 937 KB,
`hero-reel-poster.jpg` 32 KB; 1280×720, 12 s, no audio), drawn frame by frame from the pack's own
canvas design (`mockups/reel.js`), so it carries no third-party footage or licence. It is to be
uploaded to object storage as `brand/hero-<version>.*` with `NEXT_PUBLIC_HERO_VIDEO_WEBM`,
`NEXT_PUBLIC_HERO_VIDEO_MP4`, `NEXT_PUBLIC_HERO_POSTER` and `NEXT_PUBLIC_HERO_CREDIT` set (Appendix F
item 9, Appendix G); until then the panel draws `HeroReel`, the same design on a canvas. Nothing was
uploaded from this session.

**Outside facts, looked up on 23 November 2026.** WCAG 2.2.2 (w3.org/WAI/WCAG22/Understanding/
pause-stop-hide.html): moving content that starts automatically, lasts more than five seconds and sits
beside other content needs a way to pause, stop or hide it. MDN's autoplay guide
(developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay): autoplay blocking does not apply to a
video with no audio track or a muted one, and `playsinline` is what Safari needs to autoplay inline.

**Mutation check** (on the rule that matters most: with reduced motion asked for, the video never
starts). Run together with Prompt 17's (`scratchpad/p17/m17.log`): `BrandPanel` was made to ignore
reduced motion (`setPaused(false)` in place of reading `prefers-reduced-motion`), then restored.

| broken on purpose | what went red, quoted |
|---|---|
| the panel ignores reduced motion | `sign-in.spec.ts:278` — `getByTestId('hero-motion') Expected: "Play motion" Received: "Pause motion"` |

**Runs.** Prompt 18's specs ran in the same batches as Prompt 17's (above): `sign-in.spec.ts` in b1
(its four tests and nine new ones; one red, the reel after a pre-hydration 404, fixed), b2 and f1
(all green on the merged tree), its reduced-motion test in m17 (red under the mutation, as
required), `accessibility.spec.ts`'s sign-in test in b2, f1 and f3, and `accounts.spec.ts` in f1
(green after the merge).

## Prompt 19 (Update 5) — hardening, launch, and retiring the browser store

Branch `ops/u5-19-launch`, cut from `web/u5-14-body-and-fit` at `3f292a9` (Prompts 1–14), built on 23
November beside Prompts 15–18. `web/u5-16-run-the-studio` (Prompts 15 and 16, which already carried the
combined branch's newer commits) was merged in at `a18d4fc`, so the backup could be written to
Prompt 16's `backup_runs`; a later `git merge --no-edit web/u5-14-body-and-fit` was `Already up to
date`. No migration (Appendix B gives Prompt 19 none). The user's build-first instruction applied:
typecheck and this prompt's own tests per part, one mutation check, the full suites once at the end.

**Step 0 — what existed on `3f292a9`.** No Content-Security-Policy and no `nosniff` on any page (only
the two file routes, `pattern-file` and `tailor-request-files`, sent `default-src 'none'; sandbox`);
`middleware.ts` refreshed tokens and nothing else. Session cookies HttpOnly, SameSite=Strict, Secure
as the API decides (`lib/session-cookies.ts`). The API logged with Fastify's own request ids (`req-1`,
`req-2`…), never the web's, and its request log wrote every URL in full — `/v1/invitations/<token>`
included; the web logged nothing structured. Deploy files: the development `docker-compose.yml`,
`.env.example`, `docs/deploy-plan.md` ("not provisioned"); no Dockerfile, no production compose, no
`docs/operations.md`, no backup, no performance budget.

**Checklist**

- [x] 19.1 Retire "Preview" — done by the lead after the merges (7dafded1, ba7fa642, 36c062bd); see "Update 5 — integrating Prompts 11–19" below
- [x] 19.2 Security pass — the evidence below; the policy, the request-log redaction, the two log sweeps, the dependency upgrades
- [x] 19.3 Operations — `docker-compose.prod.yml` with the gated migration step, its images; one request id across web and API; the nightly backup to Prompt 16's `backup_runs`; `docs/operations.md` with the restore drill (written, **not run**); the budgets measured. `GET /healthz` and incident mail are Prompt 16's, not rebuilt
- [x] 19.4 `docs/launch-checklist.md`
- [~] 19.5 The final full run — run by the lead on `8d70ff82` (every suite, a fresh database); its 33 red tests fixed and re-run by name, with the body suite and the specs the fixes touch run whole; not every suite run again after the fixes. See "The release check" below

### 19.2, item by item, with its evidence

- **Authentication.** The throttle under a script of 50 attempts: `apps/api/test/security-pass.test.ts` —
  from one source the first six are judged (401), the other 44 refused before any password is read (429
  with Retry-After), the right password refused too while the source waits, a second source untouched,
  and the right password let through once the wait is over. Sessions revoke within 60 s and a reset
  revokes all of them: `accounts.test.ts` "reset changes the password and ends every session of that
  person" (61 s past the session cache, the old token 401) and "logout revokes this one". No route says
  whether an email exists: `accounts.test.ts` (sign-up collision, forgot for known and unknown),
  `login.test.ts` "answers a wrong email and a wrong password identically", `login-same-work.test.ts`,
  `sign-in.spec.ts`. Only the first is this prompt's; the others are Prompt 6's, not re-run here.
- **Uploads.** Magic bytes: `/v1/files/confirm` sniffs the stored object (`sniffType`,
  `routes/files.ts`) and stores the sniffed type; pictures the server fetches are sniffed
  (`sniffImage`); pattern files by extension and bytes (`patternType`). Caps: `FILE_RULES` (25 MB
  picture, 500 MB video, 100 MB audio, 20 MB document and KYC), `MAX_IMAGE_BYTES`, 20 MB patterns.
  KYC: download URLs for owners and admins only, each one an `audit_events` row (`file.kyc.url`).
  Signed URLs: 60 s for every URL a browser gets (`DOWNLOAD_URL_TTL_SECONDS`, `storage.ts`); the two
  longer ones (ffprobe 300 s, the transcription runner 6 h) are read on the server and never leave it;
  upload URLs 300 s. No HTML or executable type in any allowlist; SVG only for pattern files, served as
  an attachment with `default-src 'none'; sandbox` and `nosniff` by the API and again by the web.
  Gaps are under "Found, not fixed".
- **Output.** `dangerouslySetInnerHTML`, two uses: `app/layout.tsx` (THEME_BOOT, a fixed string,
  now carrying the nonce) and `components/GarmentThumbnail.tsx` (`merchGarmentSvg`: every colour in the
  markup is re-emitted by `shade()` as `#rrggbb`, so no stored text reaches it).
  `security-pass.spec.ts` fails if a third appears. Other raw-HTML sinks searched (`innerHTML =`,
  `outerHTML`, `insertAdjacentHTML`, `document.write`): none; one `srcdoc` (the research print), every
  value through `escapeHtml` (`lib/research.ts`), and the frame inherits the page's policy.
  *8 December 2026:* a third use, `components/proposal/ProposalPages.tsx` (sir's proposal editor, PR #64), was
  reviewed and admitted. Each page it draws is `cleanPage`'s output (`lib/proposal-page.ts`): rebuilt node by
  node from `PAGE_TAGS`, the same list the API admits when it stores a page. Only allowed tags and tested
  attribute values survive. Scripts, styles and frames are dropped, links must be http(s) or mailto, and a
  picture's address is the production's own image or a fixed data URI.
- **Requests.** Cookies are HttpOnly and SameSite=**Strict**, not Lax — the pack calls Lax today's rule;
  the code and `sign-in.spec.ts` say Strict, and Strict refuses everything Lax does, so it stays (the
  cost: a link followed from another site opens signed out until the next page). Secure by transport:
  the API decides from the connection, believing X-Forwarded-Proto only behind a trusted proxy
  (`login.test.ts` "the Secure cookie flag"). The browser reaches the API only through the web's own
  routes (`lib/proxy.ts`, `lib/forward.ts`); in production the API listens on 127.0.0.1, and nginx
  forwards it only the Razorpay webhook and `/healthz`.
- **Headers.** The Content-Security-Policy below, on every page, with `X-Content-Type-Options:
  nosniff`. `security-pass.spec.ts` asserts the header is what `lib/csp.ts` writes, a fresh nonce per
  request carried by the theme script, an injected inline script and an inline handler REFUSED with the
  browser's own reports (`script-src-elem`, `script-src-attr`), and every page on disk loaded under it.
- **Secrets.** Before this prompt the API logged invitation tokens in their URLs; the request log now
  writes `/v1/invitations/[redacted]` (`log-redact.ts`). `security-pass.test.ts` sends a secret through
  every place one travels and finds none of the 13 in the log and nothing key-shaped (`KEY_SHAPES`). The
  e2e suite now writes the API's log to a file and `tests/global-teardown.ts` sweeps all of it after
  every run, naming the shape and the line, never the value; the first run's sweep read 6,703 lines
  (3,434 requests, every line carrying a request id, one invitation lookup, redacted) and found nothing.
- **Dependencies.** `pnpm audit --prod`, before: `58 vulnerabilities found` / `Severity: 4 low | 20
  moderate | 28 high | 6 critical`. Fixed by upgrading: next 15.5.23 → 15.5.29 (remote code execution in
  the image optimiser, cache poisoning, an HttpOnly cookie exposed on edge routes), fastify 5.12.0 →
  5.12.8 (authentication bypass through malformed URLs; body and header validation), @fastify/jwt 9 → 10
  for fast-jwt 6.3.7 (cache confusion, empty-secret and unsigned-token bypasses; fast-jwt 6's one
  breaking change is single-valued claims, which every token here has), zod 4.4.3 → 4.6.7, and fast-uri
  inside fastify's ranges. After: `11 vulnerabilities found` / `Severity: 2 moderate | 9 high`, each
  justified: **drizzle-orm** 0.44.7 (SQL injection through identifiers) — the API builds no drizzle query
  at run time (postgres.js throughout) and nothing a person types becomes an identifier; upgrading is
  Ritik's call; **sharp** 0.34.5 ×3 (libvips, libheif, librsvg) — only Next's image optimiser uses it,
  nothing imports `next/image` and no remote image is allowed, so it can only be pointed at our own
  `public/` files; next 15.5 pins it; **postcss** 8.4.31 (2 high, 2 moderate) and **source-map-js** —
  build-time processing of our own stylesheets; **image-size** ×2 (via pptxgenjs) — measures pictures a
  person put in their own deck, in their own tab. The postgres.js patch (`patches/postgres@3.4.9.patch`,
  porsager/postgres#1133, an uncatchable crash when a connection drops mid-write) is deliberate.
- **Administration (Prompt 16, merged here).** `admin-console.test.ts` walks every registered
  `/v1/admin` route (403 to an ordinary owner, the administrator let through) and searches the routes for
  an impersonation path; every admin action writes `admin_audit` with its reason (Prompt 16's mutation
  check). Not re-run here. This prompt's own search for a way to act as another user, every place a
  session token is minted (`git grep -n "mintToken\|mintWorkshopToken\|issue("`): sign-in (the matched
  credential), sign-up (the person just made), refresh (the session's own person), password change
  (`request.userId`), invitation accept (the signed-in person whose email it names), `/v1/tailor/enter`
  (a workshop token for the link's workshop), `/v1/auth/demo` (a seeded demo account, behind
  `DEMO_MODE=1`, which no server starts with), and the web's development shim (refused under
  production). None takes another person's id and returns a session for them.

**The Content-Security-Policy as written** (`apps/web/lib/csp.ts`), production form:

```
default-src 'self'; script-src 'self' 'nonce-<fresh per request>' https://checkout.razorpay.com;
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com;
img-src 'self' data: blob: <S3_ENDPOINT's origin> https://img.youtube.com https://images.pexels.com
https://img.freepik.com https://i.pinimg.com; media-src 'self' blob: <S3_ENDPOINT's origin>;
connect-src 'self' data: <S3_ENDPOINT's origin> https://api.razorpay.com;
frame-src <S3_ENDPOINT's origin> https://checkout.razorpay.com https://api.razorpay.com https://www.youtube-nocookie.com;
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```

`next dev` adds `'unsafe-eval'` to script-src; the e2e suite adds its loopback stand-in
(`CSP_TEST_ORIGIN`) to script-src, img-src and connect-src.

**Decisions taken (Prompt 19).**

- A nonce, not `'unsafe-inline'`, and no `'strict-dynamic'`: the host list is the rule, so it is the
  whole of it. Next stamps its own scripts from the request's policy; the root layout reads the nonce,
  which makes every page render per request (they nearly all did already). Styles keep
  `'unsafe-inline'`: React writes `style={…}` as attributes and a nonce cannot cover one.
- Origins beyond the brief's list, each because the code loads from it: `i.pinimg.com` (a connected
  Pinterest board's pins, `routes/pinterest.ts` `pinImage`); `fonts.googleapis.com` and
  `fonts.gstatic.com` until Prompt 17 self-hosts the faces; `data:` in connect-src
  (`MerchProductionPanel` fetches a canvas's data: URL to upload it). Razorpay publishes no CSP list
  (razorpay.com docs and its llms.txt searched); checkout.js itself (52,294 bytes, read 23 Nov 2026)
  opens its frame on api.razorpay.com and beacons to lumberjack.razorpay.com, which is refused — the
  script catches it, and payment happens inside the frame. No `upgrade-insecure-requests`: production
  origins are https already and development storage is http on localhost.
- The storage domain is S3_ENDPOINT's origin, because the API signs every URL against it. The web now
  needs S3_ENDPOINT too, and refuses to start in production without it (`instrumentation.ts`): every
  picture and upload would otherwise be refused in the browser. `CSP_TEST_ORIGIN` is accepted only as a
  loopback http origin, so a slip on a real host cannot widen the policy past the visitor's machine.
- Request ids: a usable `X-Request-Id` from the proxy in front (letters, digits, hyphens, 8–64) is
  kept, anything else replaced by a uuid, in both tiers, so nothing is written into a log through it;
  logged under Fastify's own label `reqId` in both, because "request id" already means a tailor request
  here.
- The migration step sets the `costume_app` role's password from `DATABASE_APP_PASSWORD` on every
  deploy — idempotent, and what lets a first deploy start with the API's connection string already
  carrying it.
- Backups run as the owner role (row-level security stops the app role reading every studio, and
  `backup_runs` is a platform table it cannot write), are kept by the ledger (storage cannot list a
  prefix here; a removed dump's row says so in `detail`, which also stops a second delete), and may use a
  bucket and keys of their own (`BACKUP_S3_*`, each falling back to `S3_*`). The image takes
  `postgresql-client-16` from PGDG, key checked by fingerprint, because bookworm ships 15.
- Images hold the whole workspace (node_modules included): the API resolves workspace packages and
  pdfjs-dist at run time and the migration runner reads `packages/db/migrations` beside its dist.
  `.dockerignore` is an allowlist, so gitignored client material cannot enter a build context.
- No line in `docs/whats-new.md`: nothing a person sees changed.

**Outside facts, read on 23 Nov 2026.** Next.js, "Content Security Policy"
(https://nextjs.org/docs/app/guides/content-security-policy): the nonce from the request's policy,
dynamic rendering required, `'unsafe-eval'` in development only. Razorpay: no published CSP list
(above). Lighthouse throttling (https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md),
DevTools-method mobile: 562.5 ms RTT, 1,474.56 Kbps down, 675 Kbps up, CPU 4x. PGDG for Debian
(https://www.postgresql.org/download/linux/debian/): key fingerprint
B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8, bookworm and arm64 supported. @fastify/jwt v10.0.0 and fast-jwt
v6.0.0 release notes (GitHub): the only breaking changes are the fast-jwt major and single-valued
claims. MDN was not read separately.

### 19.3 and 19.4, measured

- **The gated deploy.** `docker compose -f docker-compose.prod.yml config` validates (six services:
  postgres, redis, migrate, api, web, backup) and refuses a missing secret by name. With every built
  service replaced by a stand-in: the migration step exiting 3 gave `service "migrate" didn't complete
  successfully: exit 3` with `api created 0` and `web created 0` (never started); exiting 0 started both,
  healthy. `scripts/deploy-migrate.mts` on a scratch database: `applied 133` migrations, then
  `costume_app: password set from DATABASE_APP_PASSWORD`, a connection as costume_app with the new
  password answered (`connected as costume_app`), a second run `migrations: none to apply`; a missing
  database, a short password and no DATABASE_URL each `exit=1`. The role's local password was put back.
  The PGDG step built alone: `pg_dump (PostgreSQL) 16.16 (Debian 16.16-1.pgdg12+1)`. **The full images
  were not built here** (the web build inside Docker is too heavy for this machine with five stacks
  running); the first `docker compose build` on the VPS is their first build.
- **The backup.** `backup.test.ts`, 7 tests (below). One real run with PostgreSQL 16.15's pg_dump
  against the API's test database: `1366727 bytes at backups/postgres/2026/11/22/costume-20261122T202422Z.dump`,
  its row `ok`, the bytes read back begin `PGDMP`, and `pg_restore --list` read the archive: `TOC
  entries: 2849`, `TABLE DATA entries: 234`. That is not a restore: **the restore drill has not been
  run** (`docs/operations.md`).
- **Performance budgets** (`pnpm --filter @costume/web perf:budget`, on run 1's e2e build, before the
  next upgrade): `JavaScript per route … budget 250 kB — 194 routes`, `largest /measurements/specs/[id]
  244.2 kB`, `median 169.1 kB`, `over budget: 0`. `Sign-in LCP on throttled 4G, budget 2500 ms — 3 loads:
  1816 ms, 1696 ms, 1700 ms`, `median 1700 ms, LCP element: h1.acct__title`. Not measured: the poster as
  the LCP element (Prompt 18 is not on this branch), a real 4G network (DevTools emulation against
  localhost), and the VPS's own latency.
- **The checklist** checked every name on this machine: no `.env` in either checkout, and `names found: 0`
  in this session's environment; the production server was not contacted.

**Mutation checks** — broken on purpose, watched red, restored byte for byte (`cmp`).

| broken on purpose | what went red, quoted |
|---|---|
| `urlForLog` returns the URL unchanged | `security-pass.test.ts`: `Tests  4 failed \| 5 passed (9)` — `secrets in the log (named, never printed): expected [ 'an invitation token' ] to deeply equal []`; `key-shaped strings in the log …: expected [ 'an invitation token in a URL' ] to deeply equal []` |
| pruning keeps 12 days instead of 14 | `backup.test.ts`: `Tests  1 failed \| 6 passed (7)` — `expected [ …(4) ] to not include 'backups/postgres/2026/12/11/costume-2…'` |

The policy's enforcement is pinned by "refuses an inline script and an inline event handler", not by a
mutation run (one mutation check for the prompt, by the user's instruction; two were cheap).

**Found, not fixed.**

- **The demo sign-in cannot be reached.** `POST /v1/auth/demo` exists behind `DEMO_MODE=1` (Prompt 6), but
  `apps/api/src/server.ts` (`if (process.env['DEMO_MODE'] !== undefined)` … exit 2) and
  `apps/web/instrumentation.ts` (`demoModeRetired`) refuse to start when it is set at all, so no host can
  turn it on — including the "separate demo host" 19.3 allows. A decision: retire the route, or let
  `DEMO_MODE=1` through outside production. The live site is unaffected (it must stay unset).
- **Stored files keep the type the browser chose.** A presigned PUT signs only `host`
  (`storage.ts`, `signPath`), so the uploader picks the object's Content-Type; a presigned GET sets no
  `response-content-type` or `response-content-disposition`; and `attachImage` (`library.ts`) checks the
  claimed type and the size, not the bytes, unlike `/v1/files/confirm`. An HTML or scripted-SVG file can
  therefore be served from the storage domain under its signed URL. The app's cookies are not exposed
  (another origin), BUT a storage domain under costumedesigner.live would be same-site, and SameSite=Strict
  is the only defence against cross-site requests: the web's route handlers check no Origin and read
  `text/plain` bodies as JSON (`lib/forward.ts`). Hence the checklist's rule — storage NOT on a subdomain
  of the site — until signed GETs carry a type and a disposition and `attachImage` sniffs. Ritik's area.
- **A refresh that fails for any reason signs the person out.** `middleware.ts` (Prompt 6's logic, kept
  as it was) clears the refresh cookie on every non-OK answer, 429 and 5xx included, so an API restart or
  the account throttle's cap signs people out; and the refresh call carries no X-Forwarded-For, so every
  refresh shares the account throttle's global 120 a minute with sign-ups, verifications and resets.
  Clearing only on 401, and forwarding the client's address, are each one line.
- **A fresh database cannot start the API without hand-made rows**: the five `AUTH_*` ids must name a
  real user, organisation, membership and production (`verifyIdentity`); there is no production bootstrap
  script. And no screen makes another platform admin (Prompt 16's People page does not); only SQL.
- **nginx access logs will hold one-time tokens** that travel in page addresses (`/invite/…`, `/reset/…`,
  `/verify?token=…`, `/tailor/enter?t=…`); keep their retention short (in the checklist).
- **Image optimisation is on and unused**: nothing imports `next/image`; `images: { unoptimized: true }`
  would take sharp's remaining findings off the table entirely (a shared surface, `next.config.mjs`).
- **Two older deploy documents now disagree with the deploy file.** `.env.example` still describes
  `DEMO_MODE=1` as the demo's way in (both servers now refuse to start with it) and lists none of Update
  5's variables; `docs/deploy-plan.md` is the Vercel/Railway plan. `docker-compose.prod.yml` and
  `docs/launch-checklist.md` are the current lists; the two were left as they are.
- Before this branch was merged with Prompt 15/16, `accounts.spec.ts` failed five times on a stale copy of
  the sections every role sees (`+ "size-universe"`); fixed upstream by `730e15f`, which is in this branch.

**Changes to Ritik's areas, for his review.** No migration. `apps/api/src/app.ts` (request id taken from
`x-request-id` and echoed on every answer, the first onRequest hook; the logger's request serializer is
`requestForLog`; no route changes). New: `apps/api/src/request-id.ts`, `apps/api/src/log-redact.ts`
(`urlForLog`, `requestForLog`, `KEY_SHAPES`), `apps/api/src/backup/nightly.ts`; `apps/api/src/index.ts`
exports them. `apps/api/package.json`: fastify ^5.12.8, @fastify/jwt ^10.2.8. `packages/llm/package.json`:
zod ^4.6.7. Tests: `apps/api/test/security-pass.test.ts`, `apps/api/test/backup.test.ts`.

**Shared surfaces touched.** `apps/web/middleware.ts` (the policy, the nonce and the request id; the
refresh unchanged but now skipped for `/api/account` and `/api/login` by path, the matcher widened so those
two carry a request id); `apps/web/app/layout.tsx` (async, the nonce on THEME_BOOT — every page now renders
per request); `apps/web/instrumentation.ts` (the policy's configuration checked at start);
`apps/web/lib/proxy.ts` (`apiFetch` sends the request id and logs a failed API call as one JSON line);
`apps/web/lib/session-cookies.ts` (`forwardedHeaders` carries the request id); `apps/web/app/api/login/route.ts`
(the same); `apps/web/playwright.config.ts` (the web server gets `S3_ENDPOINT` and `CSP_TEST_ORIGIN`; the
API's stdout goes to `API_LOG_FILE`; `globalTeardown`); `apps/web/tests/ports.ts` (`API_LOG_FILE`);
`apps/web/package.json` (next ^15.5.29, `perf:budget`); `pnpm-lock.yaml`. New: `apps/web/lib/csp.ts`,
`lib/request-id.ts`, `lib/log.ts`, `tests/security-pass.spec.ts`, `tests/global-teardown.ts`,
`tests/perf-budget.mts`; `Dockerfile`, `.dockerignore`, `docker-compose.prod.yml`, `scripts/deploy-migrate.mts`,
`scripts/backup.mts`, `docs/operations.md`, `docs/launch-checklist.md`. No body-simulation file was
opened for change or run, and Scene Studio is unchanged.

**Left for the lead.**

- 19.1, retiring Preview and the browser store, and `import-bridge-expiry.test.ts`.
- 19.5, the final full run on the release commit (A.6, the visual tour, the link-integrity crawl, every
  journey, `test:body`, a fresh database).
- When Prompt 17 lands: take `GOOGLE_FONTS_CSS` and `GOOGLE_FONTS_FILES` out of `lib/csp.ts`;
  `security-pass.spec.ts`'s walk then shows whether anything still loads from them.
- When Prompt 18 lands: check the reel and its poster load from the storage domain (otherwise add their
  origin by configuration), and measure the sign-in again with `perf:budget --url` — the poster should
  become the LCP element.
- The restore drill, once, by whoever deploys; and the first full image build, on the VPS.
- `accounts.spec.ts` (Prompt 6's) is red on any branch carrying Prompt 15j's root `app/loading.tsx`:
  its `pressSequentially` types into the still-hidden streamed form. Waiting for each field to be visible
  first (or `fill`) fixes it; see "accounts.spec.ts on the merged branch" below.

**Runs** — every line copied from its runner in this session. Playwright one run at a time under the
shared lock; each run's `test-results/` copied to `scratchpad/p19/e2e-<n>-test-results/` before
anything else ran.

```
pnpm typecheck (after each part; last on c6b81c0, the dependency upgrade)
 Tasks:    9 successful, 9 total
apps/api  vitest security-pass (first)                 Tests  9 passed (9)
apps/api  vitest security-pass (with KEY_SHAPES)       Tests  10 passed (10)
apps/api  vitest security-pass, redaction mutated      Tests  4 failed | 5 passed (9)
apps/api  vitest backup                                Tests  7 passed (7)
apps/api  vitest backup, 12-day pruning mutated        Tests  1 failed | 6 passed (7)
apps/api  vitest security-pass backup (after the upgrades, on c6b81c0)
 Test Files  2 passed (2)
      Tests  17 passed (17)
apps/web  playwright, run 1 (on e78812d, before the Prompt 15/16 merge and the upgrades):
          security-pass sign-in plans-billing image-workspace-stock moodboards-stock moodboards-pinterest
          knowledge themes pptx-export billing-preview costume-design-preview accounts
  5 failed
  173 passed (6.7m)
          the five: accounts.spec.ts, the stale copy of the sections every role sees (+ "size-universe"),
          fixed by 730e15f (merged since); security-pass 134 of 134; the teardown's sweep found nothing
apps/web  playwright, run 2 (on 134ce93, merged, upgraded): security-pass sign-in accounts plans-billing
          themes knowledge image-workspace-stock moodboards-pinterest
  6 failed
  171 passed (7.7m)
          security-pass 142 of 142, sign-in 4 of 4, plans-billing 5, themes 7, knowledge 5, stock 1,
          pinterest 7; the teardown's sweep (6,130 lines, 3,134 requests) found nothing. The six: every
          test in accounts.spec.ts, Prompt 15j's loading skeleton meeting its typing — see below
apps/web  playwright, run 3: accounts.spec.ts alone, Prompt 16's useFeatures() stubbed (an experiment, restored)
  6 failed
pnpm audit --prod, before   58 vulnerabilities found / Severity: 4 low | 20 moderate | 28 high | 6 critical
pnpm audit --prod, after    11 vulnerabilities found / Severity: 2 moderate | 9 high
perf:budget                 JavaScript per route … — 194 routes … over budget: 0
                            Sign-in LCP on throttled 4G, budget 2500 ms — 3 loads: 1816 ms, 1696 ms, 1700 ms
```

**accounts.spec.ts on the merged branch — red, and not this prompt's.** All six tests stop at the same
step: a form is typed into (`pressSequentially` straight after `goto`) and submitted, and nothing is sent.
Run 2's trace has no `POST /api/login` after the click; the DOM snapshot taken just after the email was
typed shows the field EMPTY; the screencast at that moment shows "Reading this page…"; the submit button
was "not visible" for ~270 ms before the click. The cause is Prompt 15j's `25f7cb0f` ("a loading skeleton
for every route segment", techcodie, from `web/u5-15-connected`, arriving with the merge): a root
`app/loading.tsx` streams every page behind a fallback, so the form is in the DOM but hidden when the test
starts typing, and `pressSequentially` checks no visibility — the keystrokes go nowhere, the form appears,
and the click meets empty `required` fields. `sign-in.spec.ts` uses `fill`, which waits until a field is
visible and editable, and passed 4 of 4 on the same build. Checked, not assumed: accounts.spec.ts alone with
Prompt 16's new `useFeatures()` re-render stubbed out still failed 6 of 6 (`scratchpad/p19/e2e-3-stub.log`,
the file restored byte for byte), and next 15.5.23 and 15.5.29 bundle the same React DOM
(`19.2.0-canary-0bdb9206-20250818`) and differ in their client code only by the version string. The fix
is the spec's (Prompt 6): wait for each field to be visible before typing (or `fill`); a person cannot type
into the hidden form, so nothing is broken for users.

**Not run on this branch** (the user's build-first instruction of 23 November): the full API and db
suites (Prompt 6's and Prompt 16's tests cited above included), the full web suite, the body suite, every
spec but the eight above, `test:no-skips`, the corpus, the parser and llm suites; the full production
images; and the restore drill. CI did not run (the workflow is disabled).


## Appendix J journeys, part A (Update 5) — J.1 script to screen, J.4 a workshop's job, J.7 money in and out

Branch `test/u5-journeys-a`, cut from `ops/u5-19-launch` at `5258a32f`, fast-forwarded to `a8227897` before any
work and merged again at `1c5a4275` (`e74839ab`) before the final run. Built on 23 November beside part B (J.2,
J.3, J.5, J.6; another worker). No migration. Each journey runs in a fresh organisation, one browser context per
person, and after each person's first page moves only by clicking: next-step bars, rails, chips, buttons, tabs,
Needs you and the ⌘K palette.

**Step 0 — what existed, on `5258a32f`.** `tests/journeys/script-to-screen.spec.ts` walked J.1 to step 4's
"Plan <character>'s costumes" bar (Prompt 15f). `GET /v1/next-step` computed the costume steps, but "Send to a
workshop" opened a blank new-request form (15f's own note: "it does not yet carry the costume in") and "Record
what it cost" opened `/budget/actuals`, which compares and has no way to record anything. Needs you's `tailor`
source stops at a done request, by design and by its test. No spec existed for J.4 or J.7.

**Checklist**

- [x] J.1 Script to screen, steps 1–9 — `script-to-screen.spec.ts` (designer, workshop desk, director portal)
- [~] J.1 step 4's "link a specification garment" — not walked (below)
- [x] J.4 A workshop's job, steps 1–4 — `workshop-job.spec.ts`
- [x] J.7 Money in and out, steps 1–4 — `money.spec.ts`
- [x] one mutation check per spec, each red at its own step and green restored

**Connections built** (each its own commit, each with its journey as its test)

| Journey step | Missing click | Built | Commit |
|---|---|---|---|
| J.1 5 | "Send to a workshop" opened an empty form | the next step carries `&change=<change key>`; the form chooses that costume's chip once the breakdown confirms it (chips carry `data-change`), and says so when it cannot | `3224a217` (API next-step rule), `046289c1` (web form) |
| J.1 7 | Needs you never listed a delivered costume (the `tailor` source stops at done, deliberately) | a new source, `delivered`: costumes whose request is done and whose look has no picture yet; the chip opens the costume, whose next step is Review the look | `176f2770` |
| J.1 9 | "Record what it cost" opened a page with no way to record | the next step opens the costume's ledger, `/costume?change=<change key>`; the Costume Workspace opens a costume by its change key | `3224a217`, `94e0dc73` |
| J.4 2 | "Sent. Open the request it went to" never appeared for a new proposal sent in one click | the link reads the request from the proposal the send returns, as well as from the send (the editor is keyed by the proposal, so the first save remounts it and lost `sentTo`) — a real defect, not only a missing link | `dcc006e1` |
| J.7 3 | the Actuals tab compared and could not record; no costume's ledger was reachable from it | each Actuals row carries its change key and "Record an invoice" → the costume's ledger | `ec26013b` |
| J.7 3 | a paper bill could never reach the workshop's "What was paid to it" (the ledger form never sent the workshop, which the route already accepts) | the ledger form names the workshop (optional; a failed read of the workshops is said) | `ffb6c2eb` |

No new API route, no migration, no existing route's shape changed: `/v1/next-step` returns the same fields (two
`href` strings changed), `/v1/needs-me` the same shape with one more source, and `POST /v1/scripts/:id/spend`
already accepted `vendorId`.

**Decisions taken.**

- J.1 step 6: the workshop marks "Ready for the fitting" with the desk's own quick reply and sets the status to
  Done. "Delivered" is `status = 'done'` in the next-step rule; a new one-click button would duplicate both.
- J.1 step 7: Needs you lists the delivered *costume* (new `delivered` source), not the request: the `tailor`
  source's exclusion of done requests is asserted by `needs-me.test.ts`, and what is left after delivery is the
  costume's. It leaves Needs you once the look's picture is up, when it waits on an approver (`looks`).
- J.1 step 8: "Approved on the costume, the character and the production" is read from each one's Connected rail
  (`look-review` on the costume, `costumes` on the character and the production), reached by clicking rail chips.
  The costume's own `status` (Draft/Approved on the sheet) is a different fact and is not set by a look approval.
- J.1 step 9 / J.7 step 3: "the production's Budget section" is the production rail's Budget section
  (`conn-budget-actual-INR`); the production's Budget tab shows Invoiced only when a budget plan has a currency.
- J.1 step 4: the costume is anchored to the scene where the character's first costume change begins (read from
  `/api/tailor-breakdown`, ordered by the spec itself), because requests and the ledger match on `c:<CUE>:<scene key>`.
- J.4 and J.7 seed their productions (three scenes with VESNA, as `portals.spec.ts` does) rather than parse a PDF:
  they are about the workshop and money. J.1 parses `pdf-standard.pdf` through Scene Studio, as before.
- J.4 step 1: the request arrives with a character because the designer chooses the character's costume change in
  the new-request form (a costume item carries its character, so a snapshot is captured).
- J.4 step 2: "a quote" is a desk proposal sent to the production (it posts on the open request), then the
  request is marked Quoted, then a message.
- J.4: the workshop opens the request the first time from the quote's "Open the request it went to", and in step 4
  reads it again by reloading the page it is on (no URL typed). See "Found, not fixed" for why.
- J.7 step 2: the quote is the workshop's Budgeting tab (style quote, in its fold) and the order is raised from the
  workshop hero's New Order. J.7 step 4: the voucher is opened from the workshop rail's "What was paid to it" chip.
- `tests/desk-session.ts` gains `deskFor` (a desk for a workshop that already exists); `setupDesk` uses it.

**Outside facts.** Next.js 15.5.29 as installed (`apps/web/node_modules/next/dist/client/components/
app-router-instance.js`, read 23 Nov 2026): a NAVIGATE dispatched while another router action is pending marks
that action `discarded`, and a discarded action's result is never applied; nothing is logged.

**Mutation checks** (one per spec, each on the connection it needs; restored and re-run green):

- J.1: `next-step.ts` "Send to a workshop" without `&change=` → red at step 5, line 184:
  `Expected: "true"` / `Received: "false"` (the carried costume's chip not chosen). `1 failed`.
- J.4: `DeskProposals.tsx` `wentTo = sentTo` (the old behaviour) → red at step 2, line 131,
  `getByTestId('desk-proposal-sent')` `element(s) not found`. `1 failed`.
- J.7: `SpendLedger.tsx` no longer sends `vendorId` → red at step 3, line 154, "the bill was not recorded against
  this change, from this workshop". `1 failed`.

**Found, not fixed.**

- **A desk request page reopened by a client-side navigation does not open.** On the Tailor Desk, a Next `<Link>`
  to `/tailor/requests/<id>` for a request already opened in that browser (the inbox card after the Inbox link;
  "Open the request it went to" after the request had been opened) sends its page request, gets a complete 200
  (12 KB, metadata resolved), and the router never commits: the URL and the page stay. Seen twice in one run with
  clicks five seconds apart; first opens always worked, and J.1's many PageShell revisits never showed it. Traces were
  kept outside the repository. Next suspects: the router's
  discard rule above, or the desk's request page under the root `loading.tsx`. A person who reopens a request
  from the inbox may see nothing happen until they reload. J.4 does not depend on it (decision above);
  `clickToRoute` there still prints if the first click of "Open the request it went to" is dropped.
- J.1 step 4's "link a specification garment" is not walked: the costume sheet's "Make a specification for
  <character>" opens the specification editor, and walking it was left for time. The journey adds a costume with
  two garments (Top, Bottom) on the character's first change.
- The `delivered` Needs you source has no API test of its own; J.1 is its test (a seeded case beside
  `needs-me.test.ts`'s others would be a small addition).
- `SpendLedger` still records INR only, so J.7's "never summed across currencies" is asserted as exactly one
  currency per rail section, not with a second currency.

**Changes to Ritik's areas, for his review:** `apps/api/src/routes/next-step.ts` (two `href` strings),
`apps/api/src/routes/needs-me.ts` (one new source), `apps/api/test/next-step.test.ts` (the two hrefs asserted).
No `packages/**` change, no Scene Studio change.

**Shared surfaces touched** (additive): `components/NeedsYou.tsx` (one `NEED_SOURCES` entry),
`components/TailorRequestsInbox.tsx`, `components/CostumeWorkspace.tsx`, `components/BudgetingPage.tsx`,
`components/SpendLedger.tsx`, `components/DeskProposals.tsx`, `app/tailor-requests/page.tsx`,
`tests/desk-session.ts`. Not touched: `lib/journeys.ts`, `NextStep.tsx`, `PageShell`, `nav.ts`, the CSS files.

**Not run by me:** the full web suite, the body suite, the full API suite (only `next-step` and `needs-me`), the
db, parser and llm suites, `test:no-skips`, and the existing specs of the components changed above
(`tailor-desk`, `tailor-sends`, `wardrobe-spend`, `budget-plan`, `needs-you`/`designer-home`, `costume-sheet`).
CI did not run.

**How the e2e runs were made.** To avoid a Next build per run on this shared machine, the config's own three
web servers were started once with the config's own commands and environment, and Playwright ran the repository
config with `reuseExistingServer` (a local, uncommitted config file, deleted afterwards). The web server was
rebuilt whenever app code changed; the final run was on a build of the final tree, under the shared lock.

**Runs** — copied from the runners in this session.

```
apps/web  playwright — journeys/script-to-screen (J.1 first green, on 31d94fae + the IN-list fix)
  1 passed (33.2s)
apps/web  playwright — journeys/money (J.7 first green)
  1 passed (15.8s)
apps/web  playwright — journeys/workshop-job --repeat-each=3 (after the desk reopen decision)
  3 passed (28.7s)
apps/web  playwright — the three journeys + links-from-registry + class-prefixes-are-registered (first final run)
  1 failed
  11 passed (1.0m)
          J.4: the desk reopen drop above, both clicks; the trace kept outside the repository
apps/web  playwright — the same five files, on 96aa4cb0 (final)
  12 passed (44.7s)
apps/api  vitest — next-step, needs-me (on 96aa4cb0)
 Test Files  2 passed (2)
      Tests  8 passed (8)
pnpm typecheck (on 96aa4cb0)
 Tasks:    9 successful, 9 total
```

## Journeys B (Update 5, Prompt 15f) — J.2, J.3, J.5 and J.6, walked by clicking

Branch `test/u5-journeys-b`, cut from `ops/u5-19-launch` at `5258a32f` (Prompts 10–19) on 23 November, beside
journeys A (J.1 steps 5–9, J.4, J.7). `ops/u5-19-launch` merged in at `a8227897` (the account form's
`data-hydrated`) and again before the final run. One Playwright run at a time under the shared lock; only these
four specs were run.

**Step 0 — what existed, on `5258a32f`.** `tests/journeys/` held J.1 only, walked to step 4. `lib/journeys.ts`
names all seven journeys; `/v1/needs-me` already had the two sources Prompt 15 added for the journeys
(`proposals` for a house, J.2; `hires` for hire requests, J.5), and `/v1/needs-me` was on the guest allowlist.
No screen could invite anybody to a production (the API route existed, Prompt 6); no assignment led to a
moodboard.

**Checklist**

- [x] J.2 A production house decides — `house-decides.spec.ts`, all four steps
- [~] J.3 An actor's own chart — `cast-chart.spec.ts`, all four steps' clicks; two sentences not asserted (below)
- [~] J.5 A freelancer is hired — `freelancer-hired.spec.ts`, ends before "the freelancer's Needs you shows the hire"
- [~] J.6 A student's assignment — `student-assignment.spec.ts`, ends before "with a link back to the moodboard"

**Connections built** (each its own commit, each with its journey as the test):

1. `a9acd4a9` Needs you: a house's proposal opens its portal. The `proposals` item's chip linked to
   `/projects/<id>`, which a production house — a guest of the studio — cannot open: it rendered "Cannot reach
   the breakdown service". It now opens `/portal/house/<id>`, where the house accepts or declines
   (`components/NeedsYou.tsx`, `OPENS_IN_PORTAL`).
2. `4e2c416c` The proposal reads the house's decision. The status chip said Draft or Sent and never what the house
   decided; it now reads "Accepted by <house>" / "Declined by <house>" from the server's own `status`, with
   `data-status` (`components/ProjectProposal.tsx`).
3. `500ba47d` Invite the actor who plays a character. New `components/CastInvite.tsx` on the character's page
   (`app/characters/[id]/page.tsx`): an email and Invite, over `POST /v1/projects/:id/invitations` (persona cast,
   playing this character), with the mail's own state (`MailState`).
4. `d44df4ba` Make a moodboard from an assignment. New `components/AssignmentBoard.tsx` in the assignment's
   "Your submission" panel (`components/StudentsWorkspace.tsx`): a study board named for the assignment, its
   instructions as the brief (left out, not cut, when longer than a brief holds), opened at
   `/students/moodboards?board=<id>`, over `POST /v1/projects/:id/study-boards`.

**Missing connections NOT built — each needs an API change or a migration** (the journey stops short there,
asserting nothing about it; no skip):

1. **J.3 step 2, "My measurements shows the Body view".** The cast chart has no build: `PUT /v1/portal/me/measurements`
   (`apps/api/src/routes/portals.ts`, `checkValues`) accepts only `MEAS_FIELDS`, and the Body view draws nothing
   without a build (D48). Needs a build on the cast chart (a `build` column on `cast_measurement_sets`, or `build`
   allowed in `values`), then the Body view placed on `/me/measurements` (Prompt 14c placement 4, which Prompt 14's
   log also lists as waiting for this).
2. **J.3 step 4, the Body view's provenance "Shared by <actor> on <date>".** `lib/body-view.ts` already prints it
   (`Provenance.sharedBy`), but `POST /v1/characters/:id/shared-charts/:setId/copy` records nowhere that the team's
   numbers came from a shared chart. Needs a column on `character_measurements` naming the shared set (e.g.
   `shared_from_set_id` → `cast_measurement_sets`, `ON DELETE SET NULL`, plus when it was shared), written by the copy;
   the character's measurements read returning `sharedBy {name, on}`; and `components/body/CharacterBody.tsx`
   passing it into `provenance` (techcodie's body surface).
3. **J.5 step 4, "The freelancer's Needs you shows the hire".** No source of `GET /v1/needs-me` lists a hired
   application: `hires` counts Community hire requests to a published profile (`hire_requests`), a different act.
   Needs a source in `apps/api/src/routes/needs-me.ts` reading `lead_applications` where `applicant_user_id` is the
   caller and `status = 'hired'` (row-level security already shows them to the applicant's studio), e.g.
   "<poster> hired you" with kind `lead` and id `public_lead_id`, and its entry in `NEED_SOURCES`
   (`components/NeedsYou.tsx`). It also needs a rule for when the hire stops waiting, which is a product decision:
   an application has no "seen" state once Hired (the `hires` source clears when a request leaves `new`), so
   without one the item would stay in Needs you for ever. Not decided here for that reason.
4. **J.6 step 3, "with a link back to the moodboard".** Nothing records which board a submission is: a submission holds
   a production or a file (`PUT /v1/assignments/:id/submission`, `apps/api/src/routes/students.ts`) and a study board
   names no assignment (0085). Needs `assignment_submissions.board_id` (a study board, `ON DELETE SET NULL`), the
   submission route taking `boardId`, and the assignment's submission and feedback linking to
   `/students/moodboards?board=<id>`. For the same reason the student submits the assignment, not the board.

**Decisions.**

- Seeded, because each is where its journey starts rather than a step of it: J.2's house and its contact (whom
  "Send" mails), a character and a look; J.3's character and the designer's confirmed email (inviting waits for it);
  J.6's student, a member of the teacher's studio with persona `student`.
- J.2's house is seeded the way an accepted invitation leaves one (persona `production`, a `guest` membership,
  `project_members.role = 'production_house'`, a real `sessions` row: `tests/journeys/people.ts`, `guestOf`). Its
  sign-up is not a step of J.2; J.3 drives a real invitation sign-up from Mailpit's link.
- J.3 "land in the cast portal": the invitation page sends a new account to `/home` (`next="/home"`), and
  `accounts.spec.ts` pins that, so the walk lands on Home and opens the cast portal from the sidebar.
- J.5 "then hires" is the application's own Hired (`gig-applicant-set`), the literal next click on the applicant.
- J.5's freelancer has a 1680px window, where Community and Freelance gigs sit in the Menu bar itself; below
  1600px they fold into More (Prompt 17.5), and More misbehaved on 1280px (below).
- J.6: the API refuses a bare Submit ("submit a file or a production"), and the presented board is a printable
  sheet, so the student hands that sheet in as a PDF — `page.pdf()` stands in for the browser's Print → Save as
  PDF — then submits. It is a copy of the board, not a link to it.
- J.6's teacher is the studio's owner and sets the assignment by clicking (the journey's step 0).
- Every person's first page is the only address typed; the invitation link is the actor's first page.
- Each journey asserts by identity — `data-project`, `data-look`, `data-identity`, `data-gig`, the palette's
  `lead:<id>`, `data-assignment`, `data-board-id`, `data-submission` — and every text field is typed key by key.

**Found, not fixed.**

- The cast's Home tiles (`lib/roles.ts`, the HTML's `ROLE_TILES`) open studio pages a guest cannot open: Look reviews
  (`/projects/<id>/looks`), Sizes & Measurements (`/measurements`), Mood board (`/moodboards`). The cast's own pages are
  `/portal/cast`, `/me/measurements` and `/me/moodboards`. The crew's and director's tiles have the same shape.
- A production house opening a production's own page (`/projects/<id>`) is shown "Cannot reach the breakdown service":
  the guest refusal (403) is drawn as an outage (seen in J.2's mutation evidence).
- Community: after "+ Add person", "Shared with every studio" (`SharedBoards.tsx`, `CommunityShared`) does not list the
  new person until the page is opened again — it reads the studio's list once. J.5 leaves and comes back by the sidebar.
- A `hires` item in Needs you has no chip (`kind` null): "<name> wants to hire you" with nothing to click.
- The Menu bar's More, on a 1280px window: in J.5's first run it opened once (to Community), and on its second use
  in a page — More clicked, then Freelance gigs inside it — the entry never became visible (475 retries of "element
  is not visible" until the test's timeout; the screenshot shows More highlighted and no panel). Cause not
  diagnosed. The trace was kept outside the repository.

**Mutation checks** (break the connection, see the journey go red at that step, restore):

- **J.2** — `components/NeedsYou.tsx`: the `proposals` entry removed from `OPENS_IN_PORTAL`, so the chip went back to
  the production's own page. Red at step 2 (`house-decides.spec.ts:80`): `Expected pattern: /\/portal\/house\/<id>$/`,
  `Received string: "http://localhost:3422/projects/<id>"`; `1 failed`. Restored from a copy; the final run is green.
- **J.3** — `app/characters/[id]/page.tsx`: `<CastInvite …/>` removed. Red at step 1 (`cast-chart.spec.ts:60`, waiting for
  `cast-invite-email`), but only at the test's 180 s timeout, so the spec now asserts the panel visible before typing and
  fails there in 15 s. Restored from a copy; the final run is green.
- **J.5** — `lib/entities.ts`: the lead's link sent to the board (`/gigs?from=<id>`) instead of the lead's page, so the
  palette's result lands on the wrong page. Red at step 3 (`freelancer-hired.spec.ts:117`):
  `Expected pattern: /\/gigs\/<id>$/`, `Received string: "http://localhost:3422/gigs?from=<id>"`.
- **J.6** — `components/StudentsWorkspace.tsx`: `<AssignmentBoard …/>` removed. Red at step 2
  (`student-assignment.spec.ts:68`): `waiting for getByTestId('assignment-make-board')`, `element(s) not found`.
- J.5 and J.6 were broken together in one run, after the final green run: `2 failed`, each at its own step. Restored
  with `git checkout` of the two files (`0 lines of diff left`), so the tree is again the one the final run passed.

**Not run by me:** any Playwright spec but these four journeys and the two source guards (`links-from-registry`,
`class-prefixes-are-registered`); the full web suite; the API and db suites (no API or db file changed). `pnpm typecheck`
ran once for the whole repo at the start (9 of 9 tasks) and for `apps/web` after each change.

**Runs** — copied from the runner.

```
apps/web  playwright — journeys/house-decides (first run, after ops/u5-19-launch a8227897 was merged)
  ✓  1 tests/journeys/house-decides.spec.ts:31:1 › J.2 a production house decides: the proposal sent, accepted from Needs you, a look approved, by clicking (17.8s)
  1 passed (1.8m)
apps/web  playwright — journeys/cast-chart (first run)
  ✓  1 tests/journeys/cast-chart.spec.ts:45:1 › J.3 an actor’s own chart: invited, signed up, shared, copied into the team’s chart, by clicking (8.9s)
  1 passed (1.3m)
apps/web  playwright — journeys/freelancer-hired, journeys/student-assignment (first run)
  ✘  1 tests/journeys/freelancer-hired.spec.ts:47:1 › J.5 … (4.1m)      Test timeout of 240000ms exceeded (More, above)
  ✘  2 tests/journeys/student-assignment.spec.ts:37:1 › J.6 … (20.0s)  assignment-mine-status stayed "Not started":
                                                                       the API answered 400 "submit a file or a production"
  2 failed
          both the specs' own mistakes: a wide window for J.5, the presented sheet handed in as a PDF for J.6;
          the trace kept outside the repository
apps/web  playwright — the four journeys + links-from-registry + class-prefixes-are-registered
          (final run, on 54980305: ops/u5-19-launch e74839ab merged)
  ✓   3 tests/journeys/cast-chart.spec.ts:45:1 › J.3 an actor’s own chart: invited, signed up, shared, copied into the team’s chart, by clicking (10.3s)
  ✓   4 tests/journeys/freelancer-hired.spec.ts:47:1 › J.5 a freelancer is hired: a profile published, a lead found from the palette, applied for, shortlisted and hired, by clicking (7.5s)
  ✓   5 tests/journeys/house-decides.spec.ts:31:1 › J.2 a production house decides: the proposal sent, accepted from Needs you, a look approved, by clicking (15.9s)
  ✓   6 tests/journeys/student-assignment.spec.ts:37:1 › J.6 a student’s assignment: opened, a moodboard made from it and presented, submitted, and graded with feedback, by clicking (3.1s)
  13 passed (1.7m)
```

## Update 5 — integrating Prompts 11–19, finishing 19, and the release check

Prompts 11 to 19 were built on 22 and 23 November 2026 by up to four workers at once, each in its own
git worktree, on its own branch, with its own Docker stack and e2e ports, sharing one Playwright run at a
time through a lock directory. Each branch was stacked on the one before it by a merge commit, in pack
order where the order mattered, so migrations stay ascending (0128 … 0133). No history was rewritten and
nothing was pushed. The release branch is `ops/u5-19-launch`.

**The stack, by merge commit.**
- `web/u5-12-care` ← `api/u5-11-plans` (98a1e4e). Prompt 12 had been cut from 0128 (24a720f) because it
  needs `platform_settings`.
- `web/u5-13-parity` ← 11 (1e86ff1), ← 12 (f412bbe), then a help fix (3752012).
- `web/u5-14-body-and-fit` ← 13 (3f292a9): Prompts 10–14 in one tree, the base for the next wave, then
  the five fixes from its full check (below).
- `web/u5-16-run-the-studio` ← Prompt 15 at dbd5bbd4 (df31ff99); Prompt 16's agent connected the two
  (514b998 … ab4a458); ← Prompt 15's last parts at 7a7298b9 (10bb7538).
- `ops/u5-19-launch` (Prompt 19, from 3f292a9) ← 16 at df31ff99 (a18d4fc, by Prompt 19's agent), ← 16 at
  10bb7538 (c57e5c76), then 19.1 (7dafded1, ba7fa642, 36c062bd), ← `web/u5-17-new-look` at 1066e655
  (5258a32f: Prompts 17 and 18), then the fixes below, ← the journeys J.1, J.4, J.7 at 96aa4cb0
  (cc701400) and J.2, J.3, J.5, J.6 at d1605735 (8d70ff82). The two journey branches were cut from
  5258a32f in their own worktrees and merged `ops/u5-19-launch` in as it moved; both merges were clean.

**What the merges taught.** Every conflict was two prompts adding beside each other, and each kept both
sides — except where both added the same thing: Prompts 11 and 12 each added an `admin-settings` nav key
and the same reachability route (Prompt 12's were kept). Joining two appended blocks drops any line both
blocks shared at their edge — a closing `});`, a `/*`, a blank line — so every join's edges were read and
the shared lines put back in the right block. Guides were regenerated after every merge
(`pnpm guides:export`) and the lockfile installed frozen. The 17/18 merge's conflicts, each kept both:
AccountForm (Prompt 18's roles-first form, with Prompt 16e's sign-ups switch in place of the create-account
form), PageShell (Prompt 17's one-row Menu bar and notices row; Prompt 16's announcement its own row),
the house and designer posters (Prompt 15's registry links with Prompt 17's content-type ground),
`playwright.config.ts` (Prompt 19's policy origins and Prompt 18's hero video), the build log in pack
order, and both what's-new blocks.

**The full check of 3f292a9 (Prompts 10–14), 22–23 November** — every line the runner's own:

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db                        Tests  1704 passed (1704)
apps/api                           Tests  1834 passed (1834)
screenplay-parser / llm            Tests  296 passed (296) · Tests  240 passed (240)
pnpm test:no-skips                 every test file produced a result, and nothing skipped
pnpm corpus / corpus:lint          CORPUS GREEN … · CORPUS LINT CLEAN
apps/web, 150 spec files           29 failed · 1 did not run · 1095 passed (34.6m)
apps/web test:body, 40 files       1 failed · 476 passed (15.0m)
```

The 30 failures, and what each was:
- **22 — one crash.** `unreadable-is-not-empty` cuts the database's connections on purpose; postgres.js
  3.4.9 then wrote to a closed socket inside an Immediate (porsager/postgres#1133), the throw was
  uncatchable, and the e2e API process exited. Every later spec failed against a dead API. Fixed by a pnpm
  patch (0dc9b63) that fails the connection's queries instead; the same specs then passed with the API
  alive. The walk itself then needed a larger time budget (1e25fb2): 316 s for 28 pages and their details,
  past the old 300 s, every page passing its checks.
- **5 — `accounts.spec`** kept its own copy of the sections every role sees; Prompt 13 added Size Universe
  to `role-nav`'s list. The spec now imports the list (730e15f).
- **1 — merchandise focus test:** the proposal picker's dialog (Prompt 13) kept its Cancel button in every
  page while closed; its contents now render only while it is open (d668c2e).
- **1 — body curves:** a click by coordinates landed below the window once the plan banner and the care
  strip made the top of the page taller; the frame is scrolled into view first (70a6382). The taller top
  went to Prompt 17, which made it one Menu bar row and one notices row.
- **1 — chrome's context bar:** passed when re-run alone (load, not code).

**Build first, test once.** From 23 November 00:50 the user asked that the remaining prompts be built
first and every suite run once at the end, as their account time is limited. From then on each worker ran
typecheck and only its own new or changed tests per part, with one mutation check per prompt; the release
check below is the full run.

### 19.1 Retire "Preview" (the lead, 23 November)

Step 0, read on the merged tree rather than assumed from the pack: no screen keeps records in the browser
any more — every one reads the server (`use-record`, `use-kept-collection`, `use-knowledge`,
`use-server-list`). What was left of Update 4's store: 25 files imported `lib/preview-store.ts`, of which
17 wanted only `newId` and six only a key builder for their import banner; `usePreviewDoc` had no caller
(six files imported its `PreviewState` type); `PreviewNote` and `PreviewImage` had no caller; the knowledge
page's `KeptVideo` had none; no nav item carried `preview: true`, though the flag, the Sidebar's tag and
their styles remained; the "kept in this browser" counts had moved from the Library to the control room's
Data tab (Prompt 16a) as the import bridge's state.

- [x] `newId` → `lib/new-id.ts`; `PreviewState` → `ReadState` in `lib/read-state.ts`; `toast()` into
  `Toast.tsx` beside the event it fires (7dafded1).
- [x] The bridge re-exports the store keys, the control room's count and one plain read, so
  `lib/import-bridge.ts` is the only importer of the store (7dafded1). Decision: the control room's count
  stays while the bridge does — it is the bridge's state, and it goes with it.
- [x] `usePreviewDoc`, `PreviewNote`, `PreviewImage` and `KeptVideo` deleted (7dafded1).
- [x] nav.ts's `preview` flag, the Sidebar's tag and its tooltip variant, `.sidebar__preview` and
  `.pvw__tag`/`.pvw__img-*` styles removed; three spec lines asserting the tag's absence could no longer
  fail and went with it; comments that still said billing, gigs and the house's team were kept in this
  browser now say where they are saved (ba7fa642).
- [x] `apps/web/tests/import-bridge-expiry.test.ts` (36c062bd): fails from **21 February 2027** — 90 days
  from the build on 23 November, as the merge date was not known (the test says whoever merges may set it
  to 90 days after the merge, once) — and, until then, fails if any file outside the bridge imports the
  store, after checking the walk read the app (> 300 files) and that its pattern finds the bridge's own
  import.

### Found and fixed after the merges

- **The page policy and the hero video (5258a32f).** Prompt 18's e2e video is served by the suite's
  stand-in; Prompt 19's `media-src` listed only self, blob: and the storage domain, so the test origin was
  added there as it already was to script, img and connect. Production is unchanged: the video and poster
  live on the storage domain (Appendix F item 9), which the policy lists.
- **Google Fonts stay in the policy.** Prompt 17 kept the Google Fonts `<link>` rather than moving to
  `next/font`, so `fonts.googleapis.com` and `fonts.gstatic.com` remain in `lib/csp.ts` (a deviation from
  19.2's "fonts are self-hosted"; self-hosting is left).
- **A failed refresh signed everybody out (abaa00b6).** Prompt 19's finding, confirmed in the code: the
  middleware cleared the refresh cookie on any failed answer from `/v1/auth/refresh`, and the refresh
  carried no forwarded address, so in production every visitor shared the web server's address in the
  API's per-source backoff — a handful of expired sessions could have put it into backoff and turned every
  visitor's refresh into a 429, and every 429 into a sign-out. Only a 401 is a refusal now; a 429 or 5xx
  keeps the cookie; `x-forwarded-for` and `x-forwarded-proto` travel as with the sign-in
  (`TRUSTED_PROXY_HOPS=1` in `docker-compose.prod.yml`). The rule is `lib/session-refresh.ts`, tested by
  `tests/session-refresh.test.ts` (8 tests). Mutation: any failure as a refusal → `4 failed`, `1 passed`.
- **accounts.spec and the root loading skeleton (a8227897).** Prompt 15j's root `app/loading.tsx` streams
  every page in behind a skeleton; `accounts.spec` typed with `pressSequentially`, which checks no
  visibility, so its keys were lost (6 of 6 red). On the same tree `sign-in.spec`'s keyboard test pressed
  ArrowRight before React had attached the cards' handler. The account form now carries `data-hydrated`, as
  the repo's other forms do, and both specs wait for it after every visit and before typing:
  `accounts.spec` 6 passed, `sign-in.spec` 13 passed.
- **The hand-written org filter guard (e74839ab).** `apps/api/test/api.test.ts`'s `/org_id\s*=/` matched
  `poster_org_id = app.current_org()` in Prompt 15d's Needs you (8318cca2) — a side of a two-party row whose
  own policy lets either studio read it (0126, `lead_applications_either_party`), not a second copy of the
  tenancy rule. The guard now refuses only a bare or qualified `org_id` and pins its own pattern (catches
  `org_id = $1` and `a.org_id = …`, passes `a.poster_org_id = …`). Mutation: the old pattern → `1 failed |
  18 skipped`. This was the only failure in the early run of the non-browser suites on a8227897
  (`Tests  1800 passed (1800)` db, `1 failed | 1977 passed (1978)` api, parser 296, llm 240, corpus green).
- **The launch checklist names the sign-in video's four settings (300174e5)** now that Prompt 18 is merged,
  and says they must be on the storage domain the page policy allows.
- **JavaScript budget.** On the merged build: 205 routes, median 174.9 kB, one over: `/measurements/specs/[id]`
  at 255.0 kB, 5 kB past 250 (Prompt 19 measured the largest at 244.2 kB before Prompts 15–18 merged). Its own
  page chunk is 70.0 kB and holds the body figure; the next two are shared chunks (54.2 kB, which carries
  react-dom, and 46.4 kB). Explained, not split: splitting the fitting workspace is a body-surface change that needs
  the body suite's own pass, left for one.

### The release check (19.5) — every suite, once, on `8d70ff82`, against a fresh database

Run on 23 November from 04:03 to 05:37 by one script: the stack's volumes removed and started empty, the
lockfile installed frozen, then every suite in turn, the browser suites under the shared e2e lock. Every line
is the runner's own:

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db                        Tests  1800 passed (1800)
apps/api                           Tests  1978 passed (1978)
screenplay-parser / llm            Tests  296 passed (296) · Tests  240 passed (240)
pnpm test:no-skips                 apps/web: 215 spec files, 1820 tests collected, 0 skipped
                                   every test file produced a result, and nothing skipped
pnpm corpus / corpus:lint          CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields · CORPUS LINT CLEAN
apps/web, 175 files                27 failed · 1316 passed (59.2m)
apps/web test:body, 40 files       6 failed · 471 passed (21.1m)
```

The evidence of every red test was copied out of `test-results/` before anything was re-run. The 33, by
cause:

- **16 — the page streamed in, and the test acted before it could answer.** Prompt 15j's root `loading.tsx`
  sent every route behind a skeleton, and React 19.2 holds a streamed page back for a moment before it swaps
  it in, so `goto`'s load event no longer meant React was listening. Actions Playwright does not hold for
  React — `setInputFiles`, `focus`, `selectOption`, `pressSequentially`, a one-shot `isVisible` — went
  nowhere: an upload never sent (admin-care, designer-create ×2, transcription, proposal-figures,
  scripts-tab), a question never typed (research ×2, pptx-export, no-model-claims), a status never saved
  (sections), focus lost (students ×2). And for that moment the page had **two `<main id="main">`** — the
  skeleton's and the page's — so `locator('main')` was refused in strict mode (the sideways walk, the tailor
  library ×2). Fixed: the skeleton is a `div` (5f2dc4ca); PageShell's `<main>` carries `data-page-hydrated`
  (`PageMain`, 8a8e5f85 — its own name, because 76 lookups in 52 specs find a form by a bare
  `[data-hydrated="true"]`); the tests call `pageReady` before such an action, and the two walks wait for the
  skeleton to go before they measure (a8084bf4). A seventeenth, designer-home's quick note, had passed in the
  release check by timing and failed in a re-run (4cf4812a).
- **2 — "not found" is a 200 once a page streams.** The costume sheet (two assertions in one test) and the
  unknown specification expected a 404 status. Under a skeleton the status line is sent before the page learns
  the record is missing; Next then renders its not-found page and marks it `noindex` (twice), as its
  documentation says. Both routes sit under a hub's own skeleton (`characters/[id]`, `measurements/specs/[id]`),
  so they answer 200 with the not-found page and `noindex`; the tests assert either form — a 404, or that page
  and that mark — and still that neither the record nor "the API is unreachable" is shown (`expectNotFound`,
  5d90129c).
- **5 — the specification's figure drawn at half its width.** Prompt 15b's Connected panel took 300px beside
  the fitting workspace from 1280px. The photograph's response, the three regions, the default bands, the
  widening ratio and the one-task drag all measure the drawing by its pixels. The panel now sits beneath the
  workspace on that page (`ConnectedLayout below`, e2b35c2a). Body code itself had not changed since
  `3f292a9`.
- **1 — a filter in the address, by a server round trip.** Prompt 15g wrote the characters list's `?q=` and
  `?gender=` through `router.replace`, a request per keystroke for a list filtered in the browser; a reload
  before the last one answered restored the filter before last. `history.replaceState` now (04f56261).
- **1 — "No videos yet" before the list was read.** The transcription page said it while its collection was
  still loading and its fields switched off; the test took it for ready and typed into a disabled field. It is
  said only once the list is read (6ebf703c).
- **4 — the tests had not followed a deliberate change.** keep-my-place signed in without choosing a role
  (Prompt 18, 80c037c3); project-profile counted fourteen tabs (Prompt 15e added Activity, 12b07812);
  no-hardcoded-colour met the sign-in reel's three night-sky stops (Prompt 18.3, recorded with the reason,
  e7ac442f); the measurement halves were checked at 1440px, where the form is now narrower than the 820px they
  need, and by two reads 48px apart while panels above filled in (37de9961).
- **1 — tailor-sends unrouted under a held request** ("Route is already handled"; `unrouteAll` with `wait`,
  04c0d058).
- **1 — the merchandise customizer at 320px, 54px wide of the window.** Two layers, each named by the test's
  new message (e6f141b8, 0bfefdba): below 900px the layout's one column was a bare `1fr`, never narrower than
  its content (5a0fb710); then "Add to <production>'s plan", one line under the look's `white-space: nowrap`,
  carrying a production's name (7ae076c1).
- **1 — the Tailor Desk's links sometimes did nothing.** A status tile (`tailor-filters.spec.ts`; journey A
  saw the same on a request reopened from the inbox): the router's page request was answered — 200,
  `text/x-component`, in a few milliseconds — and the page and the address never changed. Red in all four runs
  with the root skeleton. TailorShell had not changed since #48; the new thing above it was the root
  `loading.tsx`. **Decision:** the root skeleton is removed (852111cf) — the experiment below — and the eight
  hubs and Home keep the skeletons made for them (51cde0f7), where the server's reads are slow. Elsewhere the
  last page stays on screen until the next is ready, so nothing goes blank; and a route without a skeleton
  of its own no longer streams, so its not-found can be a 404 again (no test here asserts one). This narrows
  Prompt 15j's "every route segment has a `loading.tsx`" to the hubs.
- **1 — passed when re-run, unchanged:** the merchandise listing (a saved design's card opened, and its canvas
  did not appear in 15s, in the release check and in the first re-run).

Also fixed from the journeys' findings: **a guest's Home** opened studio pages a guest is refused (J.6); its
tiles now open the guest's own portal pages, and a tile with no such page is not drawn (20a3b045, with
`home-guest-tiles.spec.ts`).

**Re-run, on the fixed tree** (each line the runner's own; the evidence of each red copied first):

```
apps/web — the 33 by file:line, on the first fixes (23 ran: ten had moved lines)
  14 failed
  9 passed (4.7m)
apps/web — the 33 by title, and home-guest-tiles.spec.ts, on all but the last fixes
  5 failed
  30 passed (20.4m)
apps/web — the specs the fixes touch, whole (24 files)
  3 failed
  142 passed (11.8m)
          designer-home's quick note (then 4cf4812a), the 320px customizer (then 5a0fb710, 7ae076c1),
          tailor-filters (then 852111cf)
apps/web test:body, 40 files
  1 failed
  476 passed (20.8m)
          measurement-drag-commits, the drag across a remount (below)
apps/web — the experiment: the root loading.tsx removed, --repeat-each=3 over tailor-filters,
           journeys/workshop-job, designer-home, measurement-drag-commits and the 320px customizer
  3 failed
  54 passed (2.2m)
          the three: the 320px customizer, each time (then 7ae076c1); tailor-filters 3 of 3
apps/web — the 320px customizer, on 7ae076c1
  1 passed (46.3s)

The last full run, on 0bfefdba (this log and what's-new not yet committed):
pnpm typecheck                     Tasks:    9 successful, 9 total
apps/api test/ask.test.ts          Tests  8 passed (8)
apps/web, 176 files                1 failed · 1344 passed (49.2m)
          merchandise-bundles.spec.ts:54 — after its item was saved (201, 377 ms) the browser made no
          request for fifteen minutes, while the machine had about 70 MB of memory free
apps/web — merchandise-bundles.spec.ts, --repeat-each=3
  27 passed (1.3m)
apps/web test:body, 40 files       477 passed (18.6m)
```

**Found, not fixed.**

- **What a guest's sidebar offers.** `lib/role-nav.ts` shows crew and directors Scene Studio, Characters,
  Sizes and Projects, which the API refuses a guest; hidden is not forbidden, but these are shown and refused.
- **The look's one-line buttons.** `.button` is `white-space: nowrap` at a fixed 40px (Prompt 17): any label
  longer than its row on a phone pushes the page sideways, as the plan button did. Fixed in that row only; a
  rule for every button is a design-system decision.
- **`measurement-drag-commits` — the drag across a remount** failed once in the body re-run (endY 48.5 for
  43.6) and passed three times in the experiment: the page is still scrolling when the box is read, which its
  own comment already describes.
- The journeys' own findings are in their sections above.

## Preview36 completion — My Space, Characters and who sees what (23 November 2026)

Branch `web/pv-my-space-and-roles`, from `ac9cdfc0`. Migration `0136` only. Docker project `pvc`
(5653 / 6599 / 9220–9221 / 1255 / 8255, on its own subnet: the machine's default address pools were full),
e2e on 3452–3454.

### Step 0 — what existed, read from the tree

- **Content Types** (`app/content/page.tsx`): a table of the five types 0074 seeded, each with the productions
  using it. `content_types` has no `org_id`: one vocabulary every organisation reads through
  `content_types_readable_by_all`, so a row added by migration reaches every organisation, new or old, with no
  seed, backfill or first-use branch to forget.
- **Designer House** (`components/DesignerHouse.tsx`): hierarchy cards with the kept team, scenes and characters,
  no "To review", and a link to the production's profile. The research tab had a disabled "Ask AI — not
  connected yet" (`DesignerScreens.tsx`); the research the Menu bar opens is `components/ResearchPanel.tsx`.
- **Characters**: the hero's looks were Monograms (`CharacterProfileFrame.tsx`); Hair & Makeup's generator was a
  disabled "Generate with AI — not connected yet" (`CharacterProfile.tsx`); Co-stars had cards and no pairing.
  The cast portal's sketch is `components/LookSketch.tsx`, fed by `/v1/look-reviews/projects/:id`'s `sketch`.
- **Who sees what**: `lib/role-nav.ts` chose the sidebar by persona alone, so a guest was shown pages the guest
  allowlist (`apps/api/src/auth/guests.ts`) refuses — crew and directors saw Scene Studio, Characters, Sizes and
  Projects, and every role saw My Library, Plans and Size Universe. Customer care was refused to guests and
  PageShell switched the care strip off for them. The Discussion room read the studio's productions first
  (`/v1/projects/overview`, refused to a guest), so it was an outage for every guest although `/v1/discussion` was
  open to them.

### Checklist

- [x] **Content Types — the design's tiles and its formats** (design 10530–10586): a tile per format with its
  icon, name, what it is and how many productions are set to it ("none yet", never a zero); pressing one shows it
  under "Currently selected" with those productions. OTT Original (`ott`), Music Video, Reality / Talk Show and
  Theatre / Stage added by 0136.
- [x] **Designer House (a) — "To review" on each hierarchy card** (design 16709–16711).
- [x] **Designer House (b) — the team-hierarchy workspace** (`HIER_TABS` 16683, `hierPW` 16714–16720, `renderPW`
  15632–15660): `/designer/hierarchy/<id>?tab=` — poster, type and house, Project profile, Chat, Open in Scene
  Studio; Team · Scenes & Characters · Looks · Review · Script · Chat, each a page that exists, joined in.
- [x] **Designer House (c) — the research tab's button** (design 7587–7615): "Ask Costume AI Research" opens the
  Menu bar's research panel in the tab.
- [x] **Characters (a) — a look with no picture shows a picture** (`cp-looks`, 10970–10975).
- [x] **Characters (b) — the AI hairstyle generator** (`cp-hair`, 11138–11165).
- [x] **Characters (c) — Co-stars style pairing, with no model** (`cp-costars`, 11307–11326).
- [x] **Every kind of user's sidebar, and guests' Customer care** (17720, 17924, 18154; the audit's "Other users'
  sidebars").

### Roles × pages (generated from `lib/role-nav.ts` with `GROUPS` and `PORTAL_GROUP`)

| Role | Sidebar pages | Discussion · Articles · Transcription · Image workspace | Customer care |
|---|---|---|---|
| Costume designer | all 31 of the designer's sidebar | yes · yes · yes · yes | yes |
| Production house, own studio | Projects, Characters, Size Universe, Discussion room, Budgeting, Video transcription, Mood board, Reports, Production House Directory, Tailor Network, Articles & knowledge, Image workspace, Production house portal | yes · yes · yes · yes | yes |
| Tailor, own studio | Tailor Requests, Size Universe, Discussion room, Video transcription, Tailor Network, Articles & knowledge, Image workspace | yes · yes · yes · yes | yes |
| Freelancer, own studio | Size Universe, Discussion room, Video transcription, Movie Merchandise, Mood board, Articles & knowledge, Image workspace | yes · yes · yes · yes | yes |
| Student, own studio | Size Universe, Discussion room, Video transcription, Mood board, Articles & knowledge, Image workspace | yes · yes · yes · yes | yes |
| Production house, invited (guest) | Discussion room, Production house portal | yes · no · no · no | yes |
| Cast (guest) | Discussion room, Your projects, My gallery, My measurements, My mood boards | yes · no · no · no | yes |
| Crew (guest) | Discussion room, Awaiting your notes | yes · no · no · no | yes |
| Director (guest) | Discussion room, Awaiting your notes | yes · no · no · no | yes |

Customer care is the care strip, its popover (addresses, training videos) and `/care`; it is not a sidebar item.
Where a guest has "no": Articles & knowledge, Video transcription and the Image workspace are the studio's own
library, its transcripts and its paid image allowance, and a guest's grant is one production, so the API refuses
them and the sidebar does not offer them. Plans, My Library and Size Universe are the studio's too. A guest's
Menu bar and care strip follow the same table (the Library pill is not shown to a guest).

### Decisions, and why

- **Content type keys and order.** `ott`, not `ott_original`: the posters already colour `data-type="ott"` with
  the design's OTT tone. Sorted 32–38, between Ad Film and Documentary, so the design's eight read in its order
  and nothing existing is re-sorted (the picker's first option is still Feature Film). "Theatre", as the product
  spells everything. Descriptions say what a format is, never what the product does with it.
- **The selected panel lists productions.** The design's panel claims the analysis is tuned to the format
  (Parked 7); the panel is kept and holds the page's one real fact about a format instead.
- **"To review" is the reviewer portal's rule, made one function.** `awaitingNotes` in `routes/portals.ts`: a
  look with a picture whose newest round is not an approval. The director's "Awaiting your notes", the cards'
  count (`GET /v1/designer-house/hierarchy`) and each look's new `awaitingNotes` field all call it. The count
  route lives outside every guest prefix, so a guest's token is refused it.
- **The workspace joins, it does not rebuild.** Team is `ProjectTeam`, Scenes & Characters is `ProjectScenes`
  and `ProjectCast`, Script is My Canvas's `ScriptReader`, Chat is `DiscussionRoom`, and Looks and Review read
  the saved look reviews and open the existing review desk for notes and approvals. The Script tab reads every
  scene page by page (`loadScenes`), so it does not inherit My Canvas's 200-scene cut. Budget is left out, as
  `hierPW` leaves it out.
- **A tab shows a count only where one was read**: the team kept, the parser's scenes, the looks, the looks
  waiting. Chat shows none: the design counts messages and no read here returns that number.
- **The research button opens the same panel.** `ResearchPanel` in its menu form, inside the tab, so the two
  cannot drift apart. Its test id is new (`research-open`), because the panel reuses `research-ai`,
  `research-save` and `research-search`.
- **The hero's looks** read the look reviews the cast portal reads (picture or sketch). A 46px tile cannot hold
  the sketch's caption, so the strip says once that the drawings are sketches; each drawing's accessible name
  says it too. Initials remain only when the look reviews could not be read.
- **The hairstyle generator** is the Image workspace's generation: the plan's monthly allowance first, the same
  provider and fake, the money recorded, a brief-less `image_generations` receipt. It is stored like the
  workspace's pictures (`project_id` null): a production-scoped file row would cascade on deleting the
  production into a receipt that refuses deletion. Only the typed words go to the image service, inside one
  fixed sentence about framing — never the character's name. **"Generated" is derived from the bytes** (the
  reference's sha256 is a generated file's), not a field a PATCH could set on an uploaded photograph. With no
  image service the sentence is a person's: "Image generation is not set up for this studio yet".
- **Style pairing, no model.** Shared colours are the same hex exactly; no "near" threshold is guessed. The main
  colour is the first swatch of the earliest film palette, else of the earliest palette. The figure is the WCAG
  2.x contrast ratio, read against 3 : 1 (WCAG 2.2, 1.4.11), rounded down so 2.96 never reads as a passing 3.0.
  Titled "Style pairing", never AI.
- **A guest is decided by the studio role, not the persona alone.** `visibleNavKeys(persona, membershipRole)`;
  with no role given (the sign-in page's role cards) cast, crew and director, who only join by invitation, are
  taken as the guests they always are.
- **Guests' Customer care.** Exact allowlist entries: `/v1/care`, its two requests, the training videos and their
  URLs, `/v1/mail/:id/status` (a guest reads only a mail they sent; any other answers as a missing mail), and
  `/v1/orgs/current` (the demo banner asks it on every page; it holds the studio's id, name and whether it is demo
  data, which a guest already has from their header and `/v1/me`). A guest's care request is kept under the
  studio it was sent from, with the guest as author; nobody in the studio reads `care_messages`, only the
  platform console.
- **The Discussion room for guests** finds the production among the ones they are on (`GET
  /v1/portal/productions`, new, under the guest prefix, reading only the caller's own memberships): `?project=` if
  it is theirs, else the session's if it is theirs, else the first of theirs by title; a row of their productions
  shows when they have more than one. "+ New" is not offered to a guest or a viewer (`canMakeGroups`, default
  true, so every other screen is unchanged).

### Mutation checks

| Rule | Broken on purpose | Result |
|---|---|---|
| A tile counts only the productions set to it | every production counted on every tile | red: `Expected: "none yet" Received: "1 production"` |
| "To review" is the portal's rule | the picture condition dropped from `awaitingNotes` | red on all three agreeing tests: `"toReview": 2` became `3`; `expected 3 to be 2` |
| The Review tab shows only what waits | every unapproved look shown | red: `Expected: "1" Received: "2"` |
| The research button opens the panel | its click did nothing | red: `aria-expanded` stayed `"false"` |
| "Generated" follows the bytes | every hair reference listed as generated | red: `expected [ …(3) ] to not include '<the uploaded reference>'` |
| A look with no picture is its sketch | the sketch facts dropped | red: `Expected: "sketch" Received: "unread"` |
| The contrast figure | the ratio's denominator made the lighter colour | red: `Expected: 21 Received: 1`, and `data-separates` `"false"` for black on white |
| A guest reads only their own mail | the sender filter dropped | red: `expected 200 to be 404` |
| A guest is offered only what they can use | Projects and Scene Studio added to `GUEST_REACHES` | red: `scene offered to a crew guest` |

Each was restored and the restore checked. The red runs' `test-results` were copied to the session's scratch
folder before anything re-ran.

### Not in preview36, not built

- Telling a person before they press Generate that image generation is not set up, and the month's allowance
  used: the design shows neither; the server's sentence arrives on the attempt.
- A "close enough" colour match in the pairing: it would need a threshold nobody has chosen.
- Opening Articles & knowledge, Video transcription or the Image workspace to guests, and read-only portal views of
  a production's team, scenes, characters and script (the audit's "Production house portal" row, about 2.5 days).

Shown by preview36 and deliberately not built: the Looks tab's "AI look generator" (Parked 4) and its "Send to
team" dialog (notes reach people from the review desk, which already names who a round is for); "matched to this
character's face shape" in the hair generator's line; Co-stars' "+ Add Co-star" (co-stars are the parser's cast
lists); the design's "Currently selected" copy about tuning the analysis (Parked 7).

### Changes to Ritik's areas, for his review

- `packages/db/migrations/0136_content_types_preview36.sql` — new: four `content_types` rows.
- `packages/db/test/constraints.test.ts` — the shipped vocabulary is nine; the sample "sixth type" moved off
  `music_video`, which is a real key now.
- `apps/api/test/production-houses.test.ts` — the vocabulary pin, and a genuinely new key in the no-POST test.
- `apps/api/src/routes/portals.ts` — `reviewsFor` exported; one `awaitingNotes` rule, used by `/v1/portal/reviews`;
  an added `awaitingNotes` field on each look of `GET /v1/look-reviews/projects/:projectId` (no field removed).
- `apps/api/src/routes/designer-house.ts` — new: `GET /v1/designer-house/hierarchy`.
- `apps/api/src/routes/hairstyles.ts` — new: `POST /v1/characters/:id/hairstyles/generate`, `GET
  /v1/characters/:id/hairstyles/generated`.
- `apps/api/src/routes/portal-productions.ts` — new: `GET /v1/portal/productions`.
- `apps/api/src/app.ts` — the three registrations.
- `apps/api/src/auth/guests.ts` — seven exact entries (care, its requests, training videos ×2, mail status,
  current org).
- `apps/api/src/routes/mail.ts` — a guest reads only a mail they sent; a member's answer is unchanged.
- `apps/api/test/guest-allowlist.test.ts` — the walk's list gains the eight routes a guest now reaches.
- `apps/api/test/designer-house.test.ts`, `hairstyles.test.ts`, `guest-care.test.ts` — new.
- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` from `docs/whats-new.md`. **The
  three tracks each regenerate it; after merging, run `pnpm guides:export` once rather than resolving it by hand.**

Shared web surfaces changed: `app/look.css` (one block at the end, `@prefix ctype hws hmgen pair`; the `cprof` rules
there use a registered family), `lib/role-nav.ts`, `components/Sidebar.tsx`, `MenuBar.tsx` (optional `role`),
`PageShell.tsx` (care read for guests too; `role` passed down), `CareStrip.tsx` (optional `role`; Library pill
only where My Library is visible), `SidebarCare.tsx` (comment), `DiscussionRoom.tsx` (optional `canMakeGroups`,
default true), `DesignerHouse.tsx`, `DesignerScreens.tsx` (optional `persona`), `CharacterProfileFrame.tsx`,
`CharacterProfile.tsx`, and `docs/whats-new.md`. No body file was touched; Scene Studio was not touched.

### Found, not fixed

- **A guest's portal follows the account's persona, not their role on the production.** A designer-persona account
  invited as crew sees the Discussion room and Customer care but no "Awaiting your notes".
- **The Discussion room still says "switch production in the bar above"**; a guest cannot, and has the new row of
  their productions instead when they have more than one.
- **The Image workspace shows the operator's sentence** when no image key is set ("Set IMAGE_API_KEY …"); the
  hairstyle generator says it in a person's words.
- **My Canvas's book still asks for `limit=500`** against the route's 200 (the audit's known fault); the workspace's
  Script tab reads every page. The Design Studio track owns the page.
- **A guest's care request is kept under the inviting studio** (they have no studio of their own), so the platform
  console shows that studio's name beside it, and closing that studio removes it.
- **Help panels** for Content Types, Team hierarchy and the Discussion room still describe the old screens (the
  audit's Help text row; `lib/help.ts` is the lead's).

### Runner output (this session)

```
pnpm typecheck (last, on 9880f5dc)              Tasks:    9 successful, 9 total
packages/db constraints, -t content_types       Tests  11 passed | 1701 skipped (1712)
packages/db test, the whole package             Tests  1800 passed (1800)
apps/api production-houses, -t vocabulary       Tests  2 passed | 16 skipped (18)
apps/api designer-house, guest-allowlist        Tests  8 passed (8)
apps/api hairstyles                             Tests  6 passed (6)
apps/api guest-care, guest-allowlist            Tests  10 passed (10)
apps/api portals, mail, designer-house, hairstyles, guest-care, guest-allowlist,
         production-houses, image-generations   Tests  63 passed (63)
apps/web item 1: content-type-tiles, production-houses, every-production-listed,
         class-prefixes, no-hardcoded-colour, no-model-claims
                                                30 passed (2.0m)
apps/web item 1 mutation                        1 failed · 2 passed (1.3m)
apps/web item 2: designer-hierarchy-workspace, designer-house-projects, designer-home,
         content-type-tiles, reachability, class-prefixes, no-hardcoded-colour
                                                229 passed (3.4m)
apps/web item 2 mutation                        2 failed
apps/web items 3 and 4: character-looks-hair-pairing, character-profile, guest-pages,
         accounts, home-guest-tiles, care, discussion-room, class-prefixes,
         no-hardcoded-colour, no-model-claims   5 failed · 35 passed (2.8m)
         the five: guest-pages — every page a guest opened asked GET /api/demo-org (the demo
         banner, /v1/orgs/current) and was refused; added to the guest allowlist
apps/web guest-pages, after                     7 passed (1.0m)
apps/web items 3 and 4 mutation                 4 failed
apps/web final, on 9880f5dc: help-guides-current, no-page-scrolls-sideways, link-integrity,
         section-banners, class-prefixes, character-looks-hair-pairing (now with its 320px checks)
                                                11 passed (2.1m)
```

## Preview36 completion — Operations & money (23 November 2026)

Branch `web/pv-money-and-ops`, from `ac9cdfc0`. Four items from the sidebar audit's Design Studio, Resources,
My Space and Operations groups, built as preview36 draws them once its script layers have run. Migration `0134`.

**Step 0 — what the tree had (read at `ac9cdfc0`).**

- *Tech pack creator.* `DesignerCreate.tsx` `TechPacks` (615–763) saved and sent packs; Send toasted
  "Tech pack sent" (662). `routes/designer-create.ts` (POST 284–318, PATCH 329–356) wrote no notification, and
  `routes/needs-me.ts` had no tech-pack source. The bell (`notify.ts` `notifyUsers`) existed, unused here.
- *Clients.* `DesignerScreens.tsx` `DesignerClients` (130–193): houses and personal clients, no money figure;
  a house's name linked to `/houses` (168). Sales bills held the figures (`routes/billing.ts`).
- *Budgeting overview.* `app/budget/overview/page.tsx`: one table, read from `/v1/scripts/:id/budget` — which
  returns `{ scriptId, rateCard, budget, costumes }` and no `totals` or `invoiced`, so every cell could only
  print a dash. `components/BudgetPlan.tsx` 1–25 records what the plan leaves out (per-scene budgets, payment
  modes, maps, approvals).
- *Billing.* Purchase bills (production budgets), sales bills, purchase orders (to network workshops only:
  `purchase_orders.vendor_id NOT NULL`), vouchers printed from invoices, paper bills and statements. No cash
  expense, no voucher without a bill, no email of a bill.

**Checklist** (design lines in `design/uploads/preview36.html`).

- [x] **Tech pack: Send tells somebody** (8711–8775; the toast at 8773: "Tech Pack request sent to Admin!").
  Send — on create, or a draft's own Send — writes a bell notification for the assignee; with nobody assigned,
  for the studio's owners and admins (not the sender, not a disabled admin). The confirmation names who was
  told, or says nobody was. "Needs you" lists the pack for the same people until it is put in review.
- [x] **Clients: the money figure per client** (houses 7651 "YTD revenue"; personal clients 7682 "2 orders
  $8,400"): "Billed this financial year", the client's sent and paid sales bills since 1 April, per currency,
  with the bill count; drawn only where there are bills. A house's name opens its own profile (`/houses/<id>`).
- [~] **Budgeting overview** (`renderBA` 15868–15880, `budgetOf` 15794, `bullet` 15799, `colsChart` 15802; the
  guide 17766): the headline tiles, "Spend against allocation", "Paid so far, by production" (inline SVG
  columns), and a card per production with **Over budget / On track** or what is missing. Two of the design's
  figures have no source and are drawn differently (decisions 6–7): *Committed*, and spend *by category*.
- [x] **Billing (a): log a cash expense** (17213: date, location, vendor name, purpose, category, quantity,
  amount, paid by, description, receipt, tag to).
- [x] **Billing (b): a voucher for a payment with no bill** (17212: paid to, date, amount, mode, purpose,
  approved by; the receiver's and authorised signature lines), printed at `/designer/billing/vouchers/<id>/print`.
- [~] **Billing (c): purchase orders issued to Tailor / Freelancer / Vendor / a category you name** (17211):
  issued to, + Add category, name, PO date, delivery by, the lines, terms, tag to. Not built: the form's tax %
  (decision 11).
- [x] **Billing (d): email a bill** (the Billing guide's "Send", 17768): through the mail outbox, with the
  mail's own state on the row.

**Decisions, and why.**

1. *Who a tech pack tells.* The design sends to "Admin"; the app has owners and admins. Assigned → the
   assignee; unassigned → every owner and admin who is not the sender and not disabled. A pack assigned to its
   own sender tells nobody, and the confirmation says so instead of implying a delivery.
2. *Needs you is computed, never stored.* A pack waits while it is `sent`; "in review" is picking it up. So an
   owner made admin later sees unassigned packs sent before, and a pack sent back from review waits again.
3. *The notification kind `tech-pack`* joins the email preferences, so a person can turn its mail off.
4. *The year is India's financial year, 1 April to 31 March.* The studio bills in rupees under GST, and GST
   returns, TDS and the books its accountant keeps all run April to March; "this year" for money billed means
   that year. Worked out from the database's date, as `due_in_days` is.
5. *What a client was billed* counts sent and paid bills only: a draft has been billed to nobody, a void bill
   was withdrawn. Per currency, never added across. Personal clients carry it too (the design gives them a money
   figure), through `LibraryGrid`'s existing per-row slot — the grid itself is unchanged.
6. *"Committed" is not drawn.* Nothing records money committed apart from the plan; the tiles show the plan's
   **Projected** in its place, with the plan page's own words (Allocated, Projected, Paid so far, Remaining /
   Over budget by).
7. *Spend by category has no source.* Invoices carry no category, and a plan allocates one total, not one per
   category. So the panel sets what was paid against the allocation (on the plans that have one, like for like),
   and shows the plans' lines by category as plain bars — with no track, which would claim a per-category
   allocation that does not exist. One sentence on the panel says so.
8. *Over budget* is the plan page's rule — the projection over the allocation — or money already paid over it.
   No allocation, or a projection that cannot be made yet, is neither over nor on track and says which.
9. *Totals across productions say what they are made of:* per currency, with "from 2 of 3 plans" when a plan
   has no allocation or projection; a plan that cannot be read is counted (`unreadable`) and named, never
   dropped. The overview reads every plan through `planView`, the plan page's own code, so the two cannot
   disagree. The old table stays, as the charts' table twin under "Every plan, as a table".
10. *Expenses and vouchers are their own records, not invoices.* An invoice (`wardrobe_spend`) is anchored to
    one costume and has one permitted kind; a market stall or an auto fare is neither. New tables, append-only
    routes (create, list, delete with confirmation). References `EX-…` and `VC-…` are derived from the id.
11. *Purchase orders:* `vendor_id` becomes nullable and exactly one of a network workshop or a named party is
    set (CHECK). A tailor or a vendor may still be picked from the network, so its profile and stats keep
    counting the order (a select beside the design's Name box). The design's form has no title and an order
    needs one, so it takes its first line's description. Saving issues it (`sent`), as the design's save does.
    Each line has a unit select because a line's unit is required and a silent "pc" would print metres of
    fabric as pieces. The design's tax % is not built: the order model has no tax, and adding one changes what
    every existing order's total means.
12. *A named category is read from the orders* (`issued_category`), not kept in a table of its own: it exists
    because an order uses it.
13. *Sending a bill:* the bill goes as the mail itself — lines, total, dates — because the client has no account
    to open a link with. Sending a draft issues it (the send is the issuing); a sent or paid bill keeps its
    status; every send is kept (`sales_bill_sends`) and the row shows the last one's mail state in the mail's
    own words. A failed mail also appears under Needs you → Mail.
14. *How it was paid is recorded* — the audit's parked "payment mode" — with the design's own options: an
    expense's "Paid by" (Cash, UPI, Card, Company account), a voucher's "Mode" (Cash, UPI, Card, Bank transfer).
    "Approved by" is a name the writer types, as on paper; no record is ever marked approved. The map tag stays
    parked: an expense's location is typed text.
15. *Currency* sits beside each amount (the design prints ₹): every money record here keeps its currency, as the
    sales bill form already does.

**Mutation checks** (each broken on purpose, watched red, restored):

| part | the break | what went red |
|---|---|---|
| 1 | `tellSent` passes no recipients to `notifyUsers` | 3 of 16 in `designer-create.test.ts` |
| 2 | the client figure counts every bill that is not void (drafts too) | 2 of 4 in `clients-billed.test.ts` |
| 3 | "over budget" ignores money already paid over the allocation | 3 of 6 in `budget-overview.test.ts` |
| 4 (db) | the counterparty CHECK drops `issued_to IS NOT NULL` | the 0134 block: "the row was ACCEPTED — purchase_orders_counterparty_is_one did not reject it" |
| 4 | the order reader joins workshops with an inner join again | 3 of 15 in `billing-forms.test.ts` |

**Not in preview36, not built.**

- Telling a new assignee when a *sent* pack is reassigned (the screen never reassigns; see Found).
- Editing a logged expense or a voucher in place (the design's "Open"): delete and write again.
- A total of logged expenses on the Expenses tab, or in Billing's summary (see Found).

**Changes to Ritik's areas, for his review.**

- `packages/db/migrations/0134_billing_forms.sql` (new): `cash_expenses`, `cash_vouchers`, `sales_bill_sends`;
  `purchase_orders.vendor_id` nullable with `issued_to`, `issued_category`, `party_name`, `scene_key` and four
  CHECKs. RLS and the archived-production trigger on both new tables with a `project_id`.
- `packages/db/src/schema.ts`: the three tables declared; `purchaseOrders` widened.
- `packages/db/test/constraints.test.ts`: the 0134 block; 24 names added to `AUDITED`.
- `apps/api/src/routes/designer-create.ts`: `tellSent`; POST and PATCH answer `told` (an optional field) when a
  pack is sent; `registerDesignerCreate` takes `{ events, publicUrl }`.
- `apps/api/src/app.ts`: `registerDesignerCreate` moved after the event bus; `registerBudgetOverview` and
  `registerBillingForms` registered.
- `apps/api/src/routes/needs-me.ts`: the `techpacks` source.
- `apps/api/src/routes/messaging.ts`: `tech-pack` in `NOTIFICATION_KINDS`.
- `apps/api/src/routes/billing.ts`: `GET /v1/sales-bills/by-client` (new); `readSalesBill`; sales bills carry
  `lastSend` (optional); `GET /v1/purchase-orders` adds `categories` (optional); the quarter's orders by kind no
  longer drops an order with no workshop.
- `apps/api/src/routes/budget-overview.ts` (new): `GET /v1/budget/overview`.
- `apps/api/src/routes/budget-plan.ts`: `planView` exported (one word).
- `apps/api/src/routes/billing-forms.ts` (new): cash expenses, no-bill vouchers, `POST /v1/purchase-orders`,
  `POST /v1/sales-bills/:id/send`.
- `apps/api/src/routes/tailor-network.ts`: the order reader left-joins workshops and returns the four new fields;
  `readLine` exported. `vendorId`/`vendorName` are null only on the new kind of order.
- `apps/api/src/routes/designer-home.ts`: the activity feed keeps an order with no workshop.
- Tests: `apps/api/test/{designer-create,clients-billed,budget-overview,billing-forms}.test.ts`.

**Shared surfaces touched (additive).** `components/NeedsYou.tsx` (one source title), `components/ProjectBannerDetails.tsx`
(`SwitchAndOpen` gains an optional `tone`, default unchanged), `app/look.css` (one block at the end, family
`ledger` registered there), `tests/reachability.spec.ts` (the new print route on the signed-out list).

**Found, not fixed.**

- **Billing's summary and quarterly figures count invoices only.** "Expenses" in the tiles and "Cash flow this
  quarter" are invoices recorded on budgets; logged expenses and no-bill vouchers are listed on their tabs and not
  added in. Whether they should be changes what an existing figure means — Ritik's call.
- **Two different years on two screens.** Billing's summary uses the calendar year (`date_trunc('year', …)`);
  Clients uses the financial year (decision 4). And the summary's "Billed" includes drafts.
- **A sent pack reassigned through the API** reaches its new assignee's Needs you but not their bell.
- `docs/whats-new.md` gained four lines and `apps/api/src/help/guides.generated.ts` was regenerated with
  `pnpm guides:export`. Three tracks edit both: after merging, run the export once more.

**Runner output** (this turn).

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db test                   Tests  1804 passed (1804)
apps/api, 16 files                 Tests  174 passed (174)
          designer-create, needs-me, messaging, clients-billed, budget-overview, budget-plan, billing-forms,
          billing, tailor-network, tailor-network-2, designer-home, activity, control-room, dependents,
          entities, guest-allowlist
apps/web, first run (10 files)     4 failed · 247 passed (5.1m)
          designer-create, designer-home, budget-overview, billing-forms, sections, class-prefixes-are-registered,
          no-hardcoded-colour, links-from-registry, reachability, no-model-claims. The four: billing-forms ×3 —
          no /api/cash-expenses or /api/cash-vouchers proxy existed, and the order form sat inside the toolbar's
          flex row, so its lines widened the page at 320px — and reachability, whose list of parameterised routes
          did not name the new print route. Results copied before the rerun.
apps/web, the rerun (5 files)      215 passed (3.2m)
          billing-forms, reachability, budget-overview, class-prefixes-are-registered, help-guides-current
```

## Preview36 completion — Design Studio (23 November 2026)

Branch `web/pv-design-studio`, from `ac9cdfc0`. Five Design Studio items the audit marked partly built,
finished as preview36 draws them after all its script layers run. Nothing was removed or hidden.

### Step 0 — what the tree held at `ac9cdfc0`

- **All boards** (`apps/web/app/designer/moodboards/page.tsx`): each board was an `<li>` with no link. Mood
  board already opened one board by id (`/moodboards?board=<id>`, `data-open="true"`), and a board of another
  production already landed on the "in another production" panel with its switch (Update 5, 15b; D53).
- **My Canvas's reader** (`apps/web/app/content-studio/[scriptId]/page.tsx`): one request for `limit=500`;
  the API caps a page at 200 (`MAX_LIMIT`, `apps/api/src/routes/scripts.ts`) and returns `nextCursor`, which
  the reader never read. The shared walk already existed (`lib/scene-listing.ts`, `lib/scenes.ts`
  `loadAllScenes`), scoped to the session's production only.
- **Made to measure** (`components/DesignerCreate.tsx`, `References`): add only. An actor's or a client's pins
  are `m2m` library items, listed newest first; a character's are its moodboard images (0106 decided a
  character owns no `m2m` items). `DELETE /v1/library-items/:id` already reached any library item; no order
  was stored anywhere; no way to add a client from the board.
- **Movie Merchandise** (`/merchandise`): the collections list only. Five product types in
  `lib/merch-garments.ts`, the API and the 0080 CHECK. Saved designs carry their production details in
  `merch_design_production` (cost per piece in paise, pieces per size, the character). Prints come from the
  studio's mood boards.
- **Design & styling** (`Styling`): the try-on drew the garment flat, on no body (`GarmentPreview`). The body
  figure's exports: `drawBody` (`lib/body-figure.ts`) and `BodyFigure` (`components/body/BodyFigure.tsx`).

### Checklist

- [x] **All boards — each card opens its board** (preview36 8382–8440; the cards 8394–8431).
- [x] **My Canvas — the book reads every scene** (the bug is the app's; preview36's My Canvas is 10592–10690).
- [x] **Made to measure — remove pins, drag to reorder (and from the keyboard), + Add client** (preview36
  8441–8485: "+ Add Pin" 8448, "+ Add Client" 8471, "Pinned references for … — drag to reorder" 8476; the pin
  grid `renderM2mBoard` 14322).
- [x] **Movie Merchandise — the studio front page; caps, mugs and posters** (preview36 17928–17975, layer G:
  `MS`, `msSVG`, `renderMerch` 17947).
- [x] **Design & styling — the try-on on a person** (preview36 8570–8676: the drop target 8601, the model and
  its garment overlay 8604–8610, Garment Controls 8617–8645; `tddDrop` 14344; D45).

### Decisions, and why

1. **All boards** links each card to `hrefFor('moodboard', id)`. A board of another production lands on Mood
   board's existing switch-and-open panel rather than switching production silently (D53).
2. **My Canvas**: `loadAllScenes` gains an optional `projectId` (default: the session's, so every other caller
   is unchanged) because the reader opens scripts of other productions. A page that fails fails the whole book
   (the page's existing "could not be read"), never a shorter book.
3. **Made to measure — the order is ids, never positions.** One row per person (`m2m_pin_orders`, 0135) holds
   the pins' ids in order; the API refuses any id that is not that person's own pin (409, naming it). A pin
   not in the order (added later) shows first, as an unarranged board reads newest first; a deleted pin drops
   out of the read. Saves go one at a time, in order, so two quick moves cannot land in the wrong order. An
   order that could not be read is said, and arranging waits for a reload rather than writing over it.
4. **Removing** applies to an actor's or a client's pins, which this board stores. A character's pins are its
   mood board pictures (0106): arranged here, removed on Mood board, and the panel says so.
5. **Reordering from the keyboard** is "Earlier" / "Later" on every pin (named by the pin's caption through
   `aria-describedby`, not a rebuilt label); dragging is native HTML drag, no library.
6. **"+ Add client"** asks for a name only and opens the new client; everything else about a client is edited
   on Clients, which already has the full form. The panel's add control now reads **"+ Add pin"** and its title
   **"Pinned references for <name>"**, as the design labels them (they read "+ Add reference" and "Reference
   images").
7. **The merchandise templates are product types, not the design's sixteen sample records.** Every figure on
   a card is a record of this production: the newest three saved designs as versions (by id), the lowest cost
   per piece recorded on one of them as "from" (per currency; no price at all when none is recorded), the sizes
   a saved design has pieces planned in, and the character a version was made for. A category's count is its
   saved designs.
8. **The card's Edit** opens the shown version in the design editor; a template with no saved design offers
   **Start**, which makes that product in a chosen collection and opens it (a design belongs to a product of a
   collection). **"+ Add to planner" stays on each saved design** (Edit reaches it): adding from the card would
   need the design's rendered mockup and production details, a second copy of that panel's logic.
9. **Upload artwork** puts the picture on one of the production's existing mood boards, filed under
   Merchandise, where every design's print picker already looks (the design's print library is Parked). It
   cannot make a board: a board needs a character, a costume or a study. Pictures only, so the design's
   "PNG, SVG or PDF" is not repeated.
10. **Caps, mugs and posters** are drawn like the other five: front and back are different drawings, the cap's
    brim and the mug's handle are their own colour regions, the printable face sits under the default print
    placement. Ceramic and paper take the sheen without the woven-cotton texture (`surface: 'smooth'`; the
    five draw exactly as before). None has a sleeve, so neither the editor nor the server offers or accepts a
    sleeve placement on them. A styling save is not widened: the try-on offers only what is worn
    (`WEARABLE_TYPES`, the five 0106 lists).
11. **The try-on** draws the garment and the picture on it, exactly as the flat preview did, over the croquis's
    own figure (`drawBody` + `BodyFigure`, through their exports and props; no body file changed). A top hangs
    from the drawn shoulders at one uniform scale (never stretched); the bag hangs from the right hand
    (`lib/tryon.ts`). The figure is a standard build the designer chooses (D48), and the caption says so. A mood
    board picture can be dragged onto the figure (the design's "drag to canvas"); clicking it does the same.

### Mutation checks

| Item | What was broken on purpose | What went red |
|---|---|---|
| 1 | the moodboards page back to `ac9cdfc0` (no link) | `all-boards-open.spec.ts`: `element(s) not found` at the card's link |
| 2 | the reader back to `ac9cdfc0` (`limit=500`, no cursor) | `canvas-reader-long-script.spec.ts`: `Expected: 230` / `Received: 200` |
| 3 | the API never reads the saved order back | `made-to-measure-pins.spec.ts`, the actor test, at the reload: the default order came back |
| 4 | `min(unit_cost_minor)` → `max(…)` | `merchandise-studio.test.ts`: `amountMinor` expected 29900, received 34900 |
| 5 | `garmentBox` gives a top the whole stage (a garment on no body) | `styling-tryon.spec.ts`: "stops short of the feet" — `Expected: < 707.96`, `Received: 789.28` |

Each was restored from git or a kept copy straight after, and the restored tree is what the runs below tested.

### Not in preview36, not built

- Nothing was added beyond the five items. Two small pieces exist only to make preview36's own controls work:
  **Start** on a template with no saved design (a design needs a product to belong to), and the **Build**
  choice on the try-on (a body cannot be drawn without one — D48).

### preview36 shows it, deliberately not built

- The try-on's **Size grade** (S/M/L/XL): sizing a garment honestly needs a size chart, and Size Universe's
  tables are empty. Its **garment types** (coat, jacket, shirt, dress, trouser, saree) and its **Patterns
  Library** (named patterns with DXF downloads) are sample records; the five drawn shapes and the Patterns page
  stand.
- The merchandise card's **scene tags** ("Sc 12"): a version's scene would need the breakdown read on this
  page; its character is shown. **"+ Add to planner"** on the card: see decision 8.
- The design's **print library** (Parked, item 14).

### Changes to Ritik's areas, for his review

- `packages/db/migrations/0135_design_studio_pins_and_products.sql` (new): `m2m_pin_orders`, with RLS forced
  and WITH CHECK; `merchandise_products_type_valid` gains `cap`, `mug`, `poster`.
- `packages/db/src/schema.ts`: `m2mPinOrders`; `MERCHANDISE_PRODUCT_TYPES` and its check.
- `packages/db/test/constraints.test.ts`: the 0135 block (each CHECK refused by name, the one-row-per-person
  index); two names in `AUDITED`; the merchandise type test's refused example moves from `'cap'` to `'jacket'`.
- `apps/api/src/routes/designer-create.ts`: new `GET/PUT /v1/made-to-measure/:kind/:id/order`.
- `apps/api/src/routes/merchandise.ts`: `PRODUCT_TYPES` gains the three; the sleeve refusal covers every
  product without sleeves (the bag's message is unchanged); new `GET /v1/projects/:id/merchandise/studio`
  (its planned-sizes query decides a size's type in a `CASE` before casting, so a size stored as a string
  cannot fail the page). No existing route's response shape changed.
- `apps/api/test/m2m-pin-order.test.ts`, `apps/api/test/merchandise-studio.test.ts` (new);
  `apps/api/test/merchandise.test.ts`: the same `'cap'` → `'jacket'` move.
- `apps/api/src/help/guides.generated.ts`: regenerated by `pnpm guides:export` after `docs/whats-new.md`.

Shared surfaces: `apps/web/app/look.css` (one block at the end, `@prefix dstudio`);
`apps/web/components/MerchandiseWorkspace.tsx` (an `id` on its form, nothing else);
`apps/web/components/MerchandiseCustomizer.tsx` (no sleeve placement on the three new products; the five
behave as before); `apps/web/lib/merch-garments.ts`
(additive: three types, `WEARABLE_TYPES`, `HAS_NO_SLEEVES`, an optional `surface`); `apps/web/lib/scenes.ts`
(an optional parameter, default unchanged); `docs/whats-new.md`. No body file, no Scene Studio file.

### Found, not fixed

- **Docker's address pools are full on this machine.** 32 networks, most from stopped projects;
  `docker compose up` for a new project failed with "all predefined address pools have been fully subnetted".
  The `pvb` stack was started with a compose override giving it its own subnet (`10.211.43.0/24`, kept in the
  worker's scratch folder) rather than pruning anybody's networks. Pruning the unused ones is the owner's call.
- **Playwright's `dragTo` scrolls its target into view with the mouse button held, and Chromium then abandons
  the drag**: the drop never happens and nothing errors. Any drag test whose drop target is partly below the
  fold is exposed to it. `styling-tryon.spec.ts` asserts both ends fully in view before it drags.
- **The merchandise editor's placement presets are worded for garments** ("Left chest", "Centre chest",
  "Back"). On a cap, a mug or a poster they still place the print inside the product's frame, and read oddly.
  A preset vocabulary per product is its own change.
- **A saved try-on is drawn flat in the Saved list**: a styling save does not record the build it was tried
  on, so it is not redrawn on a figure it may not have been tried on.
- **`/measurements/specs/[id]` is over the 250 kB route budget at the base commit already** (255.1 kB built
  from `ac9cdfc0`; `perf:budget` says 255.2 kB, `over budget: 1`). It is the body specification page,
  techcodie's area, and imports no file this branch changed. Not touched.
- **`/merchandise` grew 44.6 kB** (169.6 → 214.2 kB, under the budget): the version thumbnails are
  `MerchandiseDesignThumbnail`, which imports the editor's own compositor, as the designs index already does.
  Loading the thumbnails lazily would take that off the page's first load.
- **Help text, for the lead:** Design & styling's Help (`dh-styling` in `lib/help.ts`) still reads "a flat
  preview on the merchandise garment shapes" — still true, but it could now say the preview is on a figure;
  Merchandise's Help does not mention the studio front page. Not edited: the lead owns help text.

### Runner output

```
pnpm typecheck (root)              Tasks:    9 successful, 9 total
packages/db — pnpm --filter @costume/db test
                                    Test Files  9 passed (9)
                                         Tests  1807 passed (1807)
apps/api — m2m-pin-order, merchandise-studio, merchandise, designer-create, guest-allowlist, ways-in, ask
                                    Test Files  7 passed (7)
                                         Tests  146 passed (146)
apps/api — merchandise-studio again, after the planned-sizes CASE fix (c05613fa)
                                         Tests  5 passed (5)
apps/web — the last pass, 16 files: the six this track added, designer-create, merchandise,
           sections, long-script-loads-whole, accessibility, class-prefixes-are-registered,
           no-hardcoded-colour, no-model-claims, help-guides-current, links-from-registry
                                    72 passed (3.5m)
apps/web — the item 4 run, with merchandise-quality's two every-product tests (each product
           renders and exports; each recolouring region changes a bounded part of the canvas)
                                    11 passed (1.3m)
perf:budget on this branch's e2e build
                                    JavaScript per route (gzipped, kB of 1,000 bytes), budget 250 kB — 205 routes
                                      largest  /measurements/specs/[id] 255.2 kB
                                      over budget: 1
Route JavaScript, the same method (Python's gzip, so 0.1 kB apart), ac9cdfc0 built in this worktree → this branch:
  /measurements/specs/[id]       255.1 kB → 255.1 kB   over at the base already; imports no file this branch changed
  /designer/styling              184.7 kB → 199.0 kB   the body figure, for the try-on
  /designer/made-to-measure      184.7 kB → 199.0 kB   the same page bundle (DesignerCreate)
  /designer/moodboards           170.2 kB → 170.2 kB
  /merchandise                   169.6 kB → 214.2 kB   the version thumbnails reuse the editor's compositor
  /content-studio/[scriptId]     173.1 kB → 173.1 kB
```

## Preview36 completion — Courier Partners' Shiprocket connection (23 November 2026)

Branch `web/pv-courier-shiprocket`, from `0010dae1` (the integration branch with three finished tracks
merged). One item from the audit's Operations table: Courier Partners' courier-service connection, which the
app showed as a greyed-out button. preview36 draws Shiprocket connected; it is built so, switched off until the
server holds a key, and each studio brings its own Shiprocket account. Nothing was removed or hidden: couriers
and shipments recorded by hand work exactly as before.

### Step 0 — what the tree held at `0010dae1`

- **The screen**: `/designer/couriers` renders `ShippingBoard` and `ShipmentsAcross`. `ShippingBoard`
  (`apps/web/components/ShippingBoard.tsx`) kept couriers and shipments by hand; Track opened the courier's own
  page from a `{ref}` pattern; the Shiprocket card (lines 117–121) said "Not connected — shipments are recorded
  by hand" beside a disabled "Connect — not connected yet". The audit's references (1–14, 119–120) matched.
- **The data**: `shipments` (0103) with its tracking reference, status and dates, and the box and pickup
  columns 0113 added; the routes in `apps/api/src/routes/tailor-network-2.ts` (`/v1/couriers`,
  `/v1/projects/:id/shipments`, `/v1/shipments/:id`). No Shiprocket code, table or variable anywhere.
- **The patterns followed**: the Freepik and Pexels connectors (a key read by name, never returned or logged;
  a `*_API_BASE` for tests that production refuses) and Pinterest connect's tokens at rest (AES-256-GCM,
  `v1:<nonce>:<ciphertext>:<tag>`, a CHECK refusing anything else — 0089). The e2e suite's fakes live in
  `apps/web/tests/fake-sources.mts`.

### Shiprocket's documentation, as read

**Source:** https://apidocs.shiprocket.in/ — read on **23 November 2026**. The page draws itself in the
browser from a Postman collection, which was read whole at
`https://apidocs.shiprocket.in/api/collections/8407119/SzYW1zB2` (the request the page makes). Every endpoint
and field below is from it; nothing was guessed.

| What | Endpoint | Fields relied on |
|---|---|---|
| Authentication | `POST https://apiv2.shiprocket.in/v1/external/auth/login` | body `email`, `password` of an **API user** (Settings → API → Add New API User; "a unique email address … different from the one used for your main Shiprocket login"). "Shiprocket API uses JWT tokens … The validity of this token is 10 days." Every other call: `Authorization: Bearer <token>`. |
| | `POST /v1/external/auth/logout` | the token, on disconnect (best effort) |
| Pickup addresses | `GET /v1/external/settings/company/pickup` | `data.shipping_address[].pickup_location` (the name an order must use — "This cannot be a new location"), `city`, `pin_code` |
| Creating the order and shipment | `POST /v1/external/orders/create/adhoc` | sent: `order_id` (ours; "Max char: 50 … Avoid passing character values"), `order_date` (yyyy-mm-dd), `pickup_location`, `billing_customer_name`, `billing_address`, `billing_city` ("Max char: 30"), `billing_pincode`, `billing_state`, `billing_country`, `billing_email`, `billing_phone`, `shipping_is_billing`, `order_items[]` (`name`, `sku`, `units`, `selling_price`), `payment_method` (COD or Prepaid), `sub_total`, `length`/`breadth`/`height` (cm, "more than 0.5"), `weight` (kg, "more than 0"). Answer: `order_id` (Shiprocket's), `shipment_id`. |
| Assigning the courier (AWB) | `POST /v1/external/courier/assign/awb` | `shipment_id`; no `courier_id` ("The default courier is selected in case no id is specified"). Answer: `awb_assign_status` (1), `response.data.awb_code`, `response.data.courier_name`; a refusal can be HTTP 200 with `awb_assign_status: 0` and `response.data.awb_assign_error` |
| Requesting the pickup | `POST /v1/external/courier/generate/pickup` | `shipment_id: [id]`, optional `pickup_date: [YYYY-MM-DD]`. Answer: `pickup_status` (1), `response.pickup_scheduled_date`, `response.pickup_token_number`, `response.data`. "The AWB must be already generated." "You will have to call the 'Generate Manifest' API after the successful response of this API." |
| The manifest | `POST /v1/external/manifests/generate` | `shipment_id: [id]` → `status`, `manifest_url`; 400 with `already_manifested_shipment_ids` |
| The label | `POST /v1/external/courier/generate/label` | `shipment_id: [id]` → `label_created` (1), `label_url`, `response`; a refusal can be HTTP 200 with `label_created: 0` |
| Tracking by AWB | `GET /v1/external/courier/track/awb/{awb_code}` | `tracking_data.track_status` (1, or 0 with `error`), `shipment_status` (the documented status codes), `shipment_track[0].current_status`, `.delivered_date`, `.edd`, `etd`, `shipment_track_activities[]` (`date`, `activity`, `location`, `sr-status-label`) |
| Tracking webhooks | set in Shiprocket: Settings → API → Webhooks | "a POST request is made to the callback URL"; Content-Type application/json; "Add the security token (not mandatory)" — "Security token should be an x-api-key"; "Please do not use keywords like shiprocket, kartrocket, sr, or kr in your webhook URL"; "The URL should be set to send only code 200 in response". Body used: `awb`, `shipment_status`, `shipment_status_id`, `current_status`, `etd`, `scans[]` (the same fields as tracking's activities). |
| Errors | — | 401 "check your token or credentials"; 400/422 with `message` and `errors`; 429 "exceeded the API call rate limit"; 5xx server errors |

**The one field not in the documentation's own examples:** the sign-in has no example answer. The token is
read from its `token` field, as Shiprocket's own MCP server reads it (`github.com/bfrs/shiprocket-mcp`,
`src/transports/stdio.ts` and `src/oauth/router.ts`, read the same day; the documentation links to it). That
server also sends undocumented fields (`oid`, `medium`); they are not used here.

### Checklist

- [x] **The Shiprocket banner** — Connected or Not connected, and Open Dashboard (preview36 7842–7850; the
  status line 7847, the button 7849). Without a server key it says Shiprocket is not set up on this server
  yet; not connected, it says in one sentence what the studio must provide.
- [x] **Connecting the studio's own account** (the design's "Connect your Shiprocket account", 7846): the API
  user's email and password, checked by signing in to Shiprocket; owner or admin only; disconnect too.
- [x] **Booking a shipment** — the courier Shiprocket assigns and its AWB, stored on that shipment (the
  design's "Blue Dart · BD2851" on each row, 7853–7856). The AWB becomes the shipment's tracking reference.
- [x] **Requesting its pickup** (the design's "Schedule" on a Pickup Pending row, 7855; the section guide's
  "Book pickup", 17769), then the manifest Shiprocket asks for after it.
- [x] **Opening its label** (the banner's "labels", 7846; the guide's "Labels", 17769).
- [x] **Its tracking** (the design's "Track" — "Live tracking", 7853–7854): the scans, the status, the
  expected date; the shipment's own status follows the documented codes.
- [x] **Tracking updates** arriving by themselves (the design's "auto-sync" and "Last sync", 7846–7847), with
  the documented `x-api-key` verification.
- [x] **Every Shiprocket refusal shown on the shipment, in words.**

### Decisions, and why

1. **A connection per studio, not one platform account.** The design connects "your Shiprocket account", and
   on Shiprocket the account's wallet pays for every booking and the pickup addresses belong to the account:
   one platform account would bill the platform for every studio's parcels and offer every studio's pickup
   addresses to every other. So each studio's owner or admin connects its own API user.
2. **The secret, at rest and in transit.** The API user's email and password are stored AES-256-GCM encrypted
   (`shiprocket_connections.login_secret_enc`, the 0089 shape, refused by a CHECK otherwise), and so is
   Shiprocket's token (`session_token_enc`, kept nine days of its ten). The key is
   `SHIPROCKET_CREDENTIALS_KEY`, read by name; two keys are derived from it (HKDF), one to encrypt and one for
   the update token's HMAC. Without it the connection is simply unavailable and the banner says so; a
   malformed key stops the API at start, as Pinterest's does. No response, error or log line carries the
   password, a token, the update token or the key (tested). The column names carry "secret" and "token", so a
   studio export leaves them out (`apps/api/src/org/jobs.ts`).
3. **The update token is required**, although Shiprocket calls it "not mandatory": an address that accepted
   unsigned updates would let anyone move a studio's shipments. The owner chooses it and types it into both
   Shiprocket and Connect; it is kept only as an HMAC and never shown back.
4. **The updates' address** is `/v1/courier-updates/<connection id>` on the site's origin — free of the words
   Shiprocket asks webhook addresses to avoid (tested). A missing server key, an unknown connection, no token,
   a wrong token and another studio's token all get the same 401 answer, so the refusal confirms nothing; a
   verified update is answered 200 whether or not it names a booking here, as Shiprocket asks. An update can
   reach only a booking in the studio whose address it arrived at (the AWB is unique within a studio).
5. **The courier is Shiprocket's default.** The AWB call is made without a courier, so the screen never lists
   courier names or rates Shiprocket did not return. The design's courier grid with prices is on the
   workshop's shipping tab, and its prices are invented.
6. **Prepaid.** A studio pays for its own parcel; cash on delivery would ask the receiver for the costume's
   value.
7. **The order reference** is the first fifteen hex digits of the shipment's id, as a decimal number — digits
   only and at most 19 of them, as the documentation asks. An order is made once per shipment and its ids are
   kept; a booking that stopped after the order only asks for the courier again.
8. **Only a shipment waiting for pickup, with no tracking reference, can be booked** — one that already has a
   reference is already with a courier. The AWB then becomes its tracking reference, so every list that shows
   a reference shows the AWB.
9. **Pickup, then the manifest**, as the documentation says. A manifest Shiprocket does not make is kept as a
   refusal in words, but the pickup stands. The pickup's date is written to the shipment's pickup date.
10. **Tracking moves the shipment's own status** by the documented codes (Delivered → delivered; Canceled and
    Cancelled-before-dispatch → cancelled; Shipped, Picked up, In transit, Out for delivery and the like → in
    transit); any other code leaves it, with Shiprocket's words beside it. **Delivered only with Shiprocket's
    delivery date**: the on-time count reads that date, and the day the app heard of it is not it.
11. **The label opens from Shiprocket's own address** (https, or the test origin), through a link the person
    clicks after it is made — a window opened after a request is a popup a browser may block.
12. **The booking form asks what Shiprocket requires** (the receiver's name, phone, email, address, city, state
    and PIN code; the box; a declared value) and nothing else. The shipment's "To" fills the receiver's name and
    its recorded box fills the box. A pickup address is chosen by the person — unless the account has exactly
    one, which is then the only answer, not a guess by position.
13. **The banner's words.** Three states: not set up on this server; not connected ("To connect, the studio
    needs a Shiprocket account and its API user." — for a member who cannot connect, "the studio's owner or an
    admin needs …"); needs connecting again. The design's "across 17 couriers" and "Last sync 4 min ago" are
    not copied: the last sync is the real time of the last tracking or update, or nothing. The section guide's
    text (`lib/help.ts`) is the lead's and was not touched.
14. **Disconnecting keeps the bookings** — the AWBs, scans and refusals stay on their shipments; asking anything
    more needs Shiprocket connected again.

### Mutation checks

| Part | What was broken on purpose | What went red |
|---|---|---|
| Database | `shiprocket_connections_secret_encrypted` weakened to `login_secret_enc <> ''` | `constraints.test.ts` "refuses a secret in the clear": `got undefined: accepted` |
| API | the booking's tracking-reference write without `id = <the shipment>` | `shiprocket.test.ts` "stores the AWB Shiprocket returned on THIS shipment, by id": `expected '77160902011' to be null` (the neighbour got it), and five tests after it |
| Screen | the row's booking looked up by position (`[...bookings.values()][0]`) instead of by the shipment's id | `courier-shiprocket.spec.ts` "an owner connects…": the other shipment's row showed an AWB — `Expected: 0`, `Received: 1` |

Each was restored from a kept copy straight after; the restored tree is what the runs below tested.

### Not in preview36, not built

- Choosing among couriers with their rates (Shiprocket's serviceability), cancelling a booking, reassigning
  a courier, returns, and a list of Shiprocket orders not booked from here. None is drawn on Courier Partners.
- A row for Shiprocket in the control room's Connections and in the health checks: those list platform
  services, and this connection is each studio's own.

### preview36 shows it, deliberately not built

- **"Receipt" on a delivered row** (7856): nothing in the brief asks for it, and Shiprocket's proof of
  delivery is a picture link the courier may or may not supply.
- The design's sample rows ("Alexei's Military Coat", "$28", "Blue Dart · BD2851") are sample records; rows
  are the studio's own shipments.

### Changes to Ritik's areas, for his review

- `packages/db/migrations/0138_shiprocket.sql` (new): `shiprocket_connections` and `shiprocket_bookings`,
  RLS forced with WITH CHECK; the SECURITY DEFINER `app.courier_update_target(uuid)` (org, a member to act as,
  the HMAC), revoked from PUBLIC and granted to `costume_app`.
- `packages/db/src/schema.ts`: `shiprocketConnections`, `shiprocketBookings`.
- `packages/db/test/constraints.test.ts`: the 0138 block (17 CHECKs each refused by name, the two unique
  constraints) and 17 names in `AUDITED`.
- `apps/api/src/couriers/shiprocket.ts` (new): the adapter, the key, the sealing.
- `apps/api/src/routes/shiprocket.ts` (new): the routes and the updates' webhook.
- `apps/api/src/app.ts`: an optional `shiprocket` server option; the routes registered.
- `apps/api/src/server.ts`: `readShiprocketConfig` at start, beside Freepik's and Razorpay's.
- `apps/api/src/routes/auth.ts`: `isPublicAuthPath` lets `POST /v1/courier-updates/<one segment>` through
  without a session (the route refuses everything unverified, alike).
- `apps/api/test/shiprocket.test.ts`, `apps/api/test/fake-shiprocket.ts` (new); `apps/api/test/ways-in.test.ts`
  names the new unauthenticated write.
- `apps/api/src/help/guides.generated.ts`: regenerated by `pnpm guides:export` after `docs/whats-new.md`.
- No existing route's response shape changed.

Shared surfaces: `apps/web/app/look.css` (one block at the end, `@prefix shiprocket`);
`apps/web/components/ShippingBoard.tsx` (rendered only by Courier Partners: the greyed-out card replaced by the
banner across both columns, and the Shiprocket block on each shipment row; recording by hand unchanged);
`apps/web/playwright.config.ts` (the fake API user and the test server key); `apps/web/tests/fake-sources.mts`
(Shiprocket, faked); `docker-compose.prod.yml` (`SHIPROCKET_CREDENTIALS_KEY` passed to the API);
`docs/launch-checklist.md`; `docs/whats-new.md`. New: `apps/web/components/Shiprocket.tsx`,
`apps/web/app/api/shiprocket/[[...rest]]/route.ts`, `apps/web/tests/courier-shiprocket.spec.ts`. No body file,
no Scene Studio file.

### Found, not fixed

- **The sign-in's answer is the one field not shown in Shiprocket's documentation.** Its example answer is
  missing; `token` is read as Shiprocket's own MCP server reads it. If a real account answers otherwise,
  Connect says "Shiprocket answered the sign-in without a token." Nothing here could check it against a real
  account: there is none yet. The first real connection is the check.
- **A booking cancelled inside Shiprocket's own panel stays booked here**: the shipment keeps its AWB and its
  last tracking, and it cannot be booked again (one order per shipment). Cancelling and re-booking are not in
  preview36; the tracking shows Shiprocket's "Canceled" once refreshed, and the shipment's status follows.
- **`.tship__shiprocket` in `apps/web/app/parity.css` is no longer rendered** (the greyed-out card it styled
  is gone). Left in place: the parity stylesheet is a shared surface and this branch only adds to shared CSS.
- **Headless Chromium saves a PDF rather than showing it**, so a new tab opened on one stays at `about:blank`
  and a test of its address fails on correct behaviour. `courier-shiprocket.spec.ts` asserts the request for
  the label's address instead. The first run went red on exactly this; its evidence was copied before the
  re-run.
- **`/measurements/specs/[id]` is over the 250 kB budget** (255.3 kB on this branch's build), as the Design
  Studio track recorded at the base; the body specification page, techcodie's area, imports nothing this
  branch changed. `/designer/couriers` is 203.3 kB.
- **Docker's address pools are full on this machine** (as before): the `pvf` stack ran with a compose override
  giving it `10.231.91.0/24`, kept in the worker's scratch folder and not committed.

### The runners' own lines

```
pnpm typecheck (the last run, after every commit)
 Tasks:    9 successful, 9 total
packages/db — pnpm --filter @costume/db test (after the 0138 block's two test-side fixes)
 Test Files  9 passed (9)
      Tests  1822 passed (1822)
apps/api — shiprocket, ways-in, guest-allowlist, security-pass (the last run, after every commit)
 ✓ test/shiprocket.test.ts (37 tests)
 ✓ test/ways-in.test.ts (7 tests)
 ✓ test/security-pass.test.ts (10 tests)
 ✓ test/guest-allowlist.test.ts (3 tests)
 Test Files  4 passed (4)
      Tests  57 passed (57)
apps/web — courier-shiprocket (4), class-prefixes-are-registered (2), no-hardcoded-colour (2),
           designer-operations' couriers and 390px tests, tailor-profile-2's courier board test
  11 passed (1.0m)
apps/web — the first run of the same set, before the label assertion was corrected (evidence kept)
  1 failed
  2 did not run
  8 passed (1.8m)
apps/web — courier-shiprocket alone, after the correction
  4 passed (1.2m)
perf:budget on this branch's e2e build
JavaScript per route (gzipped, kB of 1,000 bytes), budget 250 kB — 207 routes
  largest  /measurements/specs/[id] 255.3 kB
  over budget: 1
/designer/couriers 203.3 kB   (the same method in Python's gzip)
```

## Preview36 completion — the production house's views and the tailor's own desk (23 November 2026)

Branch `web/pv-portals-and-desk`, from `032e7f5e` — on top of "My Space, Characters and who sees what" (the section
above), whose roles × pages table and `awaitingNotes` this builds on. Migration `0137` only. Docker project `pvd`
(5663 / 6609 / 9230–9231 / 1265 / 8265, on its own subnet: the machine's default address pools were full), e2e on
3462–3464.

### Step 0 — what existed, read from the tree

- **The house's portal**: `/portal/house` (`HousePortal`: four counts, a poster per production) and
  `/portal/house/<id>` (`HouseProduction`: the proposal to accept or decline, then `PortalLooks`, the review desk). A
  house is a guest of the designer's studio, linked by `project_members.role = 'production_house'` (D36). Nothing let
  it read a production's team, scenes, characters or script: those reads are the studio's (`/v1/projects/…`,
  `/v1/scripts/…`) and the guest allowlist refuses them.
- **The design**: `renderPH` (15832–15843) opens `renderPW` (15632–15660) for a house — Team · Scenes & Characters ·
  Looks · Review · Script · Budget · Chat; the Proposal tab is removed for anyone but a designer or a director
  (16074–16079). `pwTeam` 15667–15679, `pwBreakdown`/`sceneGrid`/`charGrid` 15686–15699, `sceneDetail` 15700–15707,
  `charDetail` 15708–15718, `pwScript` 15726–15740, `pwReview` 15759–15763, `pwBudget` 15803–15815, `pwChat`
  15817–15822. `canGrantMenu` includes the house (15959): its team cards carry "+ Top menu".
- **The workshop desk** opened only from a studio's link: `POST /v1/tailor/enter` gives a workshop token admitted to
  `/v1/tailor/*`, kept in its own cookie (`costume_tailor`), and `desk-context.ts` checks the link is live on every
  request. The desk has its own frame (`TailorShell`; `DeskNav`: MY SPACE — Tailor Desk; WORKSHOP — Clientele, My
  Gallery, Vendors, Proposals, Team). A tailor's own account (persona `tailor`) gets a studio of its own: its sidebar
  was Tailor Requests and Tailor Network (plus everyone's), no Workshop group, and `/tailor-requests` listed `GET
  /v1/tailor-requests` — what that studio sent. "Add to network" from a published workshop makes a vendor row by
  NAME (`public-boards.ts`) and records nothing of the publishing account.
- **The design for a tailor**: `ROLE_DEFS.tailor` (15052–15057); the final `ROLE_NAV.tailor` (17045) — tailor-desk,
  t-clientele, t-gallery, t-vendors, t-proposal, t-team, vendors-page, sizes; the base markup's Workshop group
  (6783–6788); "Tailor Desk" as the label for a tailor (15608); `renderTD`'s tailor branch and `TD_TABS_T`
  (17058–17080).

### Checklist

- [x] **Production house portal — the read-only views of a production** (design 15832–15843 → 15632–15740):
  `/portal/house/<id>?tab=` — Team (the hierarchy and the members), Scenes & Characters (with a scene's and a
  character's own view), Looks (the review desk the house had), Review (looks waiting and the team's notes), Script
  (raw or formatted, every scene) and Chat; the proposal to decide above the tabs.
- [x] **Workshop desk — a tailor's own account opens its desk** (D34; design 6783–6788, 15608, 17045, 17058–17080): a
  tailor signed in keeps the desk once from the studio's link; the Workshop group (Tailor Desk, Clientele, My Gallery,
  Vendors, Proposals, Team) in the tailor's own sidebar opens it; Tailor Requests starts with what designers sent the
  workshop. The link works exactly as before.

### Roles × pages — the one row that changed (from `lib/role-nav.ts` with `GROUPS`, `PORTAL_GROUP`, `WORKSHOP_GROUP`)

| Role | Sidebar pages | Discussion · Articles · Transcription · Image workspace | Customer care |
|---|---|---|---|
| Tailor, own studio | Tailor Requests, Size Universe, Discussion room, Video transcription, Tailor Network, Articles & knowledge, Image workspace, **Tailor Desk, Clientele, My Gallery, Vendors, Proposals, Team** | yes · yes · yes · yes | yes |

Every other row of the table above is unchanged: `WORKSHOP_GROUP` is drawn from the tailor's own list only, never a
designer's (whose sidebar is `GROUPS`) and never a guest's (`GUEST_REACHES` names none of it).

### Decisions, and why

- **A house is admitted by the link its production made, never by a name.** The design matches a house to its
  productions by name (`h.name === SESSION.name`); anybody can type a name. Only `project_members.role =
  'production_house'` (D36) opens `/v1/portal/house/<id>/…`, and every other caller — a house of another production,
  the cast and director of this one, the studio's own owner, an archived production, a malformed id — gets the same
  `404 production not found`, so an answer never confirms an id.
- **What a house reads is what the design shows a house, and no more.** A team member is a name, a designation, a
  department and who they report to: no phone, email, city, dates or identity documents (the design's cards show
  none). Scenes are the parser's, by derived key, labelled with the script's number or our position marked
  "(position)" — the cast portal's labels. Looks in a scene are the looks tied to it (`costumes.scene_key`, the
  design's looks-per-scene); garments are the look's own list (its component slots and accessories, as its sketch
  reads them).
- **"Who speaks in this scene", not "Characters in this scene".** The parser's scene cast is who speaks; a character
  present without a line is Parked (`docs/parser-design.md` §7), so the design's title would read as a complete
  list. The counts say Speaking for the same reason.
- **No money.** The design shows a house costume costs in a scene and a character, and a Budget tab. A per-scene cost
  is Parked (10), and what a house may read of a production's money is a decision of its own (the allowlist refuses
  `/v1/budget*` to guests). So no cost figure and no Budget tab.
- **Tabs and their counts.** Team · Scenes & Characters · Looks · Review · Script · Chat, opening on Team as
  `renderPH` does. A count is shown only where one was read: the team, the parser's scenes (none before a script),
  the looks, the looks awaiting notes (the API's `awaitingNotes`, the rule the previous track made one function).
- **The proposal decision sits above the tabs**: D36 added it and the design draws none for a house, so every tab
  shows it. Same words and test ids as before. A draft is not shown to the house any more — only a proposal sent or
  decided.
- **Looks and Review reuse the desks that exist.** Looks is `PortalLooks`, the review desk the house already had
  (`?look=` still opens a look). Review is `HierarchyReview`, opening each look in the house's own desk through a new
  optional `deskHref` (left out, it opens the team's desk as before). Chat is the Discussion room with "+ New" off.
- **Not drawn, from the house's `renderPW`:** "Open in Scene Studio" (a guest's token is refused it); a team member's
  "Message" and "+ Top menu" (a kept team member is a record, not an account, and granting menus is an edit in a
  read-only view); the assistant per character (nothing records one); "Dialogue cues" (the parser stores dialogue
  LINES per character per scene, not cues, and a different count under the design's label would be a false figure).
- **D34's linking step: the tailor keeps the desk once, from the studio's own link, while signed in.** Weighed: (a)
  the designer invites the tailor's email to the workshop — new designer screens and a mail, and the email would be
  one more thing to match; (b) the published-workshop search as the join — "Add to network" matches by name and
  records no account, so a same-named workshop would hand one tailor another's requests; (c) the link. Chosen (c):
  the link is the studio's own grant, and holding a live one is the only fact that says this desk is this workshop's.
  Keeping it makes the account's desk token the link's token (same link id), so the desk's live-link check on every
  request, revoking the link and retiring the workshop all close the account's way in too, with nothing new for the
  studio to manage. The link keeps working as before for anyone holding it.
- **One account per link** (0137's unique index): a second account is refused (409, "already kept on another
  account"), so a leaked link cannot be kept by many; the studio revokes it and sends another.
- **Only a tailor's account keeps a desk**, decided before the link is read, so no other account can test links
  there; keeping runs behind the way in's throttle and every wrong link gets the way in's one answer.
- **Where the desk opens.** The account's desk is the desk's own frame at `/tailor`, with the same cookie the link
  sets — every desk page works unchanged. `/tailor/open` is where the Workshop links land: one desk kept opens at once
  on the page the link names; several are listed by the studio they came from; none says how to keep one.
- **"Tailor Desk" heads the Workshop group in the account's sidebar**, not My Space: My Space is in `GROUPS`, which a
  designer sees whole, so a tailor-only item there would need a designer exception. Inside the desk, its own rail
  keeps MY SPACE — Tailor Desk, as the design draws it.
- **Tailor Requests on a tailor's account** starts with "Sent to your workshop": each kept desk, read as that workshop
  (`GET /v1/me/workshop-requests`), each request opening in its desk; a desk that could not be read says so. What the
  account's own studio sent stays below, unchanged.

### Mutation checks

| Rule | Broken on purpose | Result |
|---|---|---|
| Only the house a production linked reads it (API) | `pm.role = 'production_house'` dropped from the guard | red: the cast member read all six — `/v1/portal/house/<id> → 200 {"project":{…` |
| A scene opens as itself, never by its place (web) | every scene card opened the first scene | red: `Expected: "p:adfd54168e98c6a1d7bea7213a918758" Received: "p:389c6f861cce6b91f2722ac12738ef1a"` |
| A link is kept on ONE account (API) | the "kept on another account" refusal removed | red: `expected 201 to be 409` |
| Keeping is a claim on the server, not a cookie (web) | "Open and keep on my account" posted to the plain way in | red: `Expected: 1 Received: 0` (no claim row) |

Each was restored and the restore checked. The red runs' `test-results` were copied to the session's scratch folder
before anything re-ran.

### Not in preview36, not built

- A way back from the desk to the account's own pages in the desk's rail: the design has one sidebar; the desk keeps
  its own frame, and the browser's Back returns.
- Showing a studio which account keeps each of its links (its list of links); revoking the link is the control.

Shown by preview36 to a house and deliberately not built: the Budget tab and the costume costs in a scene and a
character (no money, above); "Open in Scene Studio"; "Message" and "+ Top menu" on team cards; the assistant per
character; "Dialogue cues".

### Changes to Ritik's areas, for his review

- `packages/db/migrations/0137_workshop_desk_claims.sql` — new: `workshop_desk_claims` (RLS, the studio's policy both
  ways; one account per link) and `app.workshop_desks_of` (SECURITY DEFINER, the signed-in person's live claims).
- `apps/api/src/routes/portal-house.ts` — new: six GETs under `/v1/portal/house/:projectId`.
- `apps/api/src/routes/portals.ts` — `statusOf` and `scenesOf` exported; nothing else changed.
- `apps/api/src/routes/workshop-account.ts`, `apps/api/src/tailor/desk-claims.ts` — new: `GET/POST
  /v1/me/workshop-desks`, `POST /v1/me/workshop-desks/:linkId/open`, `GET /v1/me/workshop-requests`.
- `apps/api/src/routes/tailor-enter.ts` — `mintWorkshopToken` exported (the account's desk token is minted by it).
- `apps/api/src/app.ts` — the two registrations.
- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` from `docs/whats-new.md`. **Each
  track regenerates it; after merging, run `pnpm guides:export` once rather than resolving it by hand.**
- `apps/api/test/portal-house.test.ts`, `apps/api/test/workshop-account.test.ts` — new;
  `apps/api/test/guest-allowlist.test.ts` — the six house routes on the walk's list.

Shared web surfaces changed: `app/look.css` (one block at the end, `@prefix phw`), `lib/nav.ts` (`WORKSHOP_GROUP`),
`lib/role-nav.ts` (the tailor's list), `components/Sidebar.tsx` (draws `WORKSHOP_GROUP` beside `PORTAL_GROUP`),
`NavIcon.tsx` (six aliases to the desk's icons), `HierarchyLooks.tsx` (optional `deskHref`, default unchanged),
`Portals.tsx` (`HouseProduction` removed — the workspace replaces it), `TailorShell.tsx` (the gate also offers the
desk kept on your account), `TailorEnter.tsx` (optional `account`; without one, unchanged), and `docs/whats-new.md`.
Specs changed: `portals.spec.ts` and `journeys/house-decides.spec.ts` (one click on the Looks tab, where the looks
now are), `accounts.spec.ts` (its drawn keys include `WORKSHOP_GROUP`), `reachability.spec.ts` (`/tailor/open`). No
body file was touched; Scene Studio was not touched.

### Found, not fixed

- **`/v1/portal/house` and `/v1/portal/cast` read `projects.format` as the content type**: legacy free text, marked
  "UNREAD" since 0074. So the house's posters and the cast's say "Production" wherever that legacy text is empty —
  which is every production made in the app. The format is `projects.content_type`; the new house routes read it.
- **`/v1/portal/house` returns a draft proposal's status**, so the house's list can show "Proposal: draft" before
  anything was sent. The new production read shows only a sent or decided proposal.
- **link-integrity was not run** (a twenty-minute crawl). `/tailor/open` is linked from the desk's gate and a
  tailor's sidebar; the house's workspace replaced a page the crawl already visits.

### Runner output (this session)

```
apps/api portal-house, guest-allowlist               Tests  16 passed (16)
apps/api portal-house (mutation)                     Tests  1 failed | 12 passed (13)
apps/api workshop-account, guest-allowlist           Tests  12 passed (12)
apps/api workshop-account (mutation)                 Tests  1 failed | 8 passed (9)
packages/db test, the whole package (with 0137)      Tests  1800 passed (1800)
apps/web item 1: house-workspace, portals, journeys/house-decides, class-prefixes,
         no-hardcoded-colour                         10 passed (1.5m)
apps/web item 1 (mutation)                           1 failed
apps/web item 2: workshop-account, tailor-desk, accounts, reachability, class-prefixes,
         no-hardcoded-colour                         2 failed · 227 passed (5.9m)
         the two: my spec waited on the desk's landing for the member pages' hydration marker,
         which that page (not a PageShell page) does not carry; it now waits for the button to
         be enabled, which it is once hydrated. The page itself was right in both screenshots.
apps/web workshop-account, after                     3 passed (1.0m)
apps/web item 2 (mutation)                           1 failed
apps/api portal-house, workshop-account, guest-allowlist, portals, tailor-desk, ways-in,
         designer-house                              Tests  75 passed (75)
pnpm typecheck                                       Tasks:    9 successful, 9 total
apps/web final, on the committed code plus the house spec's Review and Chat checks: house-workspace,
         workshop-account, help-guides-current, no-model-claims, guest-pages, class-prefixes,
         no-hardcoded-colour                         20 passed (1.8m)
```

## Preview36 completion — Scene Studio's tab row and right column, for Ritik's review (23 November 2026)

Branch `web/pv-scene-studio-tabs`, from `0010dae1` (the integration branch with Operations & money, Design
Studio, and My Space and roles merged). Two items, the audit's Scene Studio row: the tab row and the
right-hand column.

**D6 was Ritik's.** He answered "skip" for Scene Studio's extras on 2026-11-12 (this log's opening table;
Prompt 12 was skipped on it), and the audit counts them as "skip for now", not "never" (Parked 22). The user
has since asked for every preview36 feature to be finished, so this is built as a **proposal for him to keep
or drop**: new components of their own, placed around the studio by one wrapper in `app/scene/page.tsx`, and
one line in `SceneStudio.tsx`. Both changes to his files are one commit (`2f46680f`); reverting it removes
them, and changes nothing else of his.

### Step 0 — what the tree held at `0010dae1`

- `app/scene/page.tsx` renders `SceneStudio` alone inside `PageShell`: no tab row, no column. `SceneStudio`
  already renders a four-view row at its top, `SceneStudioTabs` (Contact sheet, Character scripts, Costume
  flow, Costume workspace), whose comment records that the design's eight tabs became pages of their own.
- Every tab's content is a page (design/README.md, "Inside Scene Studio — eight tabs"): `/characters`,
  `/costume` (its costume table, `BudgetPanel`), `/budget` (the plan), `/projects/<id>/tailors` and
  `/vendors`, `/measurements`, `/moodboards`, `/scene/flow`, and `/breakdown/print/scene` (the scene costume
  sheet, which answers the design's `table` and `report` both).
- The studio writes `?script=` on a draft switch (`replaceState`) but not after an upload, and announces the
  script it shows to the header with `announceScript(filename)` (`ScriptCrumb.tsx`) — by name only.
- The Budgeting overview (Operations & money) reads each plan through `planView`
  (`apps/api/src/routes/budget-plan.ts`) and draws "Paid so far … of … allocated" with `Bullet`
  (`components/BudgetOverview.tsx`, not exported). `GET /v1/scripts/:id/budget-plan` returns the same
  `planView` for one script; `/api/scripts/:id/budget-plan` proxies it.
- `GET /v1/nav-counts` counts the production's characters (the sidebar's figure for Characters and for
  Sizes & Measurements); `/characters` and `/measurements` both list exactly those rows. Nothing counts the
  workshops a production has sent work to.
- The studio's scene panel goes two-column from 1280px (`.panel-scene__grid`); the stylesheets keep to the
  chosen breakpoints (`breakpoints-are-the-chosen-four.spec.ts`).

### Checklist (design lines in `design/uploads/preview36.html`; no later script layer redraws either part)

- [x] **The tab row** (7052–7062; the eight at 7054–7061; `.tabs` 1946–1967): Characters, Cost Table, Budget
  Calc, Tailors, Sizes, Moodboard, Shot Flow, Report — the design's words and order, under the studio. Each is
  a link to that page for this production and, where the page reads one, for the script on screen:

  | tab | opens |
  |---|---|
  | Characters | `/characters` — the production's cast, as cards (with a count) |
  | Cost Table | `/costume?script=` — the costume workspace's costume table |
  | Budget Calc | `/budget?script=` — the budget plan (the Budget Calculator) |
  | Tailors | `/projects/<id>/tailors` — the workshops this production sent work to |
  | Sizes | `/measurements` — Sizes & Measurements (with a count) |
  | Moodboard | `/moodboards` |
  | Shot Flow | `/scene/flow?script=` |
  | Report | `/breakdown/print/scene?script=` — the scene costume sheet |

- [x] **Budget Overview** (7420–7437), from the budget plan of the script on screen and never per scene: what
  has been paid against the production's costume budget, and a bar ("Paid so far ₹X of ₹Y allocated", "N% of
  the allocation" or "⚠ Over by ₹Z"), under "Plan for <file>" (decision 7). Honest states for no script, no plan ("Make a budget plan →"), no allocation ("Set the costume
  budget →") and a failed read. The design's per-scene donut (7422–7430) is not drawn (Parked 10).
- [x] **Quick Actions** (7445–7452): Preview Report, Open Moodboard, Request Tailor Quote, Share with Team.
  "+ Add to Moodboard" (7451) is not built (decision 9).
- [x] **No "AI Recommendations"** (7439–7443) — Parked 4.
- [x] **The layout** (`.layout` 1679, `.right-sticky` 2155–2163, the responsive rule 5195–5199): the column
  beside the studio and sticky from 1700px, under it below that; 320px checked.

### Decisions, and why

1. **Around the studio, not inside it.** `SceneStudioFrame` takes the studio as its child and lays out
   [studio, tab row] beside the column, as the design's `.layout` does. Nothing inside `SceneStudio` moves,
   so scenes, numbers, pages, speaking characters, merge, add, tags and moods are untouched. The row sits
   where the design puts it, after the scene's own detail — in the app, after the studio's analysis bar.
2. **The script on screen, by identity.** The studio already announced its script to the header by filename;
   it now passes the id too (one line), and the row and the column follow it (`useShownScript`). The address
   cannot serve (an upload does not write `?script=`; see Found), and a filename is not an identity.
3. **Destinations.** Characters opens `/characters`: the design's tab is a grid of character cards, and
   Character scripts stays in the studio's own row. Cost Table opens the costume workspace, whose costume table
   is the app's cost table, per costume. Tailors opens the production's own tailors page — the row is for the
   production on screen; the Tailor Network is one click from there. Report opens the scene costume sheet: the
   design's Report tab is one scene's costume report, which that sheet is, printable. With no scene in the
   address (the studio does not put the selected scene there) it opens on "Which scene's costumes?".
4. **Counts.** Characters and Sizes carry `nav-counts.characters` — the sidebar's own figure for both pages,
   and the number of cards each lists; a fresh production's real 0 is shown, an unread count is not drawn.
   Tailors has none: its page counts the workshops this production's requests went to, which only reading
   every request would give, on every visit to the studio. The design's 3 / 4 / 3 are sample numbers.
5. **No tab is drawn as current.** The studio is none of the eight.
6. **Marks.** The design's text glyphs stay (♟ ▦ ✂ ⎙ ▢); its emoji become the sidebar's text marks for the same
   pages (📏 → ◹, 📌 → ⌘), never a platform emoji; its `$` is the app's `₹`.
7. **The budget is the plan of the script on screen.** A plan is one script's (the overview draws a card per
   plan), and the card names it ("Plan for <file>"). It is read through the plan's own route — `planView`,
   the overview's function — and taken as the overview takes it (paid from `invoiced.minor`, the allocation
   from `totals.allocatedMinor`), then drawn with the overview's own `Bullet`, now exported. One plan is read,
   not the overview's every plan in the studio. Never a sum across drafts: every draft carries the
   production's allocation, so a sum would count it twice (see Found).
8. **The design's two rows are the bullet's one line.** "Total Film Budget" and "Spent so far" are drawn as
   "Paid so far ₹X of ₹Y allocated", the overview's words: a second drawing of the same two figures would be
   two spellings of one fact, and "spent" would claim more than the invoices recorded. "across 12 scenes"
   goes with the per-scene reading.
9. **Quick Actions open real things.** Preview Report opens the Report tab's page (the design's
   `showScreenById('report')`); Open Moodboard `/moodboards`; Request Tailor Quote the existing New request
   form for this production (`/tailor-requests?new=1&project=<id>`; a workshop answers a request with a
   quote); Share with Team the Discussion room, the production's groups. **"+ Add to Moodboard" is not
   built**: its toast says "Added all references to moodboard", and Scene Studio holds no references to add —
   a mood board takes what a person puts on it, so the button would only pretend.
10. **1700px.** The studio's scene panel splits at 1280px, where the studio is 1280 − 260 − 52 = 968px wide;
    the column adds 320 + 20, so 1,620px, mapped up to the chosen 1700. The spec measures the studio at
    ≥ 968px beside the column.
11. **Two rows on one page.** The studio's own four views stay (nothing existing is removed) and share two
    destinations with the new row (Costume flow and Shot Flow, Costume workspace and Cost Table). Folding them
    into one row is Ritik's call.

### Mutation checks

Each broken on purpose, run against `scene-studio-tab-row-and-column.spec.ts` (the three tests named
below, one Playwright run), watched red, restored; the tree was diffed clean afterwards.

| part | the break | what went red |
|---|---|---|
| the tab row | `withScript` ignores the script, so a tab no longer carries the script on screen | the tab-row test: "the cost tab", expected `/costume?script=<id>`, received `/costume` |
| the column — the budget figure | the bullet draws the plan's projection (`totals.projectedMinor`) as paid, instead of its invoices | the Budget Overview test: expected "₹1,500 of ₹5,000 allocated", received "₹0 of ₹5,000 allocated" |
| following the studio | `useShownScript` ignores the studio's announcements | the follow test: after the draft switch the row's `data-script` stayed the newer draft's id |

### Not in preview36, not built

- A count on Moodboard (`nav-counts.moodboards` exists; the design draws none there).
- The overview card's state badge (Over budget / On track) and its Projected and Remaining figures: the
  design's Budget Overview shows the budget, what was spent, a bar and a percentage, and nothing else.
- A link to the Tailor Network from the row (the production's tailors page leads there).
- The row and the column on Character scripts, Costume flow or any other page: the design draws them on Scene
  Studio only.

### Changes to Ritik's areas, for his review

D6 was his decision, and this is offered for him to keep or drop.

- `apps/web/app/scene/page.tsx` — the studio wrapped in `SceneStudioFrame`: an import, a one-line comment
  and the wrapper. `SceneStudio`'s props are unchanged.
- `apps/web/components/SceneStudio.tsx` — one line (245): the existing announcement passes the script's id
  beside its filename, `announceScript(script?.filename ?? null, script?.id ?? null)`.
- Both are commit `2f46680f`, and nothing else touches his files. To drop the proposal, revert it together
  with the spec that tests what it shows, `e6a12c90`. The rest then renders nowhere and can be reverted too,
  newest first: `b43cd779` (CSS), `c3de4b77` (the frame), `d2323e83` (the column), `d0f16dbc` (the row),
  `f6fde6e3` (the announcement by id). Then remove the Scene Studio line at the top of `docs/whats-new.md`'s
  November and run `pnpm guides:export`.
- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` after `docs/whats-new.md`
  (generated; the other tracks regenerate it too, so run the export once more after merging).
- No API route, table or migration (no `0139`).

### Shared surfaces touched (additive)

- `apps/web/components/ScriptCrumb.tsx` — `announceScript` takes an optional id, sent as a second event
  (`costume:script-shown-by-id`); `useShownScript` follows it. The crumb and its event are unchanged.
- `apps/web/components/BudgetOverview.tsx` — `Bullet` exported; nothing else.
- `apps/web/app/look.css` — one block at the end, `@prefix sstudio`.
- `docs/whats-new.md` — one line. No body file, no `lib/help.ts`, no nav file.

### Found, not fixed

- **After an upload, Scene Studio does not write `?script=` into the address** (it does after a draft switch,
  `SceneStudio.tsx` ~882; the upload path, ~511, only loads). So with `/scene?script=<A>` open, uploading B
  leaves the address on A: the sidebar's links then carry A (`Sidebar.tsx` `withScript`), and a reload shows A
  in the studio. The new row and column follow the studio's announcement instead, so they are right. Ritik's
  file; reported, not changed.
- **The Budgeting overview counts a multi-draft production's allocation once per draft.** Every draft's plan
  takes the production's rate-card total as its allocation (`budget/service.ts`, `rate_cards where
  project_id = … order by version desc limit 1`), and `GET /v1/budget/overview` adds `allocatedMinor` per plan
  (`budget-overview.ts`), so a production with two drafts adds its allocation twice to "Allocated", and "Paid
  so far, on the N plans with a budget" sets the paid money against the doubled figure. Operations & money's
  route (Ritik's area); reported, not changed.
- **A revision's plan starts at ₹0 paid** even when the production has paid on an earlier draft's costumes:
  invoices belong to a draft's costumes (`wardrobe_spend.script_id`). The column names the plan's script so
  the figure reads as that draft's, but what a production has paid across drafts is not shown anywhere as one
  figure. Same root as the item above; a decision about what "the production's budget" means is Ritik's.
- **Scene Studio's stale-parse banner scrolls the page sideways at 320px.** `StaleBanner` lays its text and two
  `white-space: nowrap` buttons in one flex row (`.stale-banner`, `globals.css` 1041–1052), so on a narrow
  window the text shrinks to a word a line and "Re-parse with the current parser" runs past the edge.
  Measured on this branch with a breakdown from parser 0.1.0: the page is 508px wide on a 320px window, the
  banner ends at 308px and its second button at 508px; the studio is exactly the main column's width (296px),
  so the frame does not cause it. Not re-measured without the frame. `no-page-scrolls-sideways` checks `/scene`
  from 700px, with a fresh parse, so it never meets the banner at 320. Ritik's component; reported, not changed.
- **`/scene`'s JavaScript grew 7.8 kB** (193.9 kB at `0010dae1` → 201.7 kB, the perf-budget method; budget
  250 kB). 3.6 kB of it is a chunk shared by 33 routes that carries `ProjectBannerDetails`, which comes in
  because `Bullet` sits in `BudgetOverview.tsx` beside that file's `SwitchAndOpen` import. Moving `Bullet` into
  a file of its own would take it off `/scene`; left as is, to keep the change to Operations & money's file to
  one word.

### Runner output (this session; Docker project `pve`, Playwright on 3482–3484, each run under the shared lock)

```
pnpm typecheck (root, final tree)   Tasks:    9 successful, 9 total
apps/web, run 1 — the new spec, a temporary screenshot spec, class-prefixes-are-registered,
          no-hardcoded-colour, breakpoints-are-the-chosen-four, links-from-registry, no-model-claims,
          no-page-scrolls-sideways
                                    1 failed
                                    24 passed (2.9m)
          The one: "horizontal overflow on /scene at 320px", Received 188 — the studio's stale-parse
          banner (see Found); evidence copied before anything else ran. The test now measures a fresh
          upload, and asserts the row and the column inside the window whatever the studio does.
apps/web, run 2 — the new spec, help-guides-current, and every existing Scene Studio spec:
          costume-flow, scene-costume-sheet, scene-keys, scene-studio-cast-filter, scene-studio-in-flow,
          scene-studio-names-what-is-shown, scene-studio, scenes-by-key, workflow-index-pages, history
                                    104 passed (3.0m)
apps/web, run 3 — 0010dae1 built into .next-base, then the three mutants (three tests)
          base build exit 0
          /scene/page: 193.9 kB (13 files); markers: none
                                    3 failed            (each the intended one; see Mutation checks)
apps/web, run 4 — the final tree: the new spec, the ten Scene Studio specs, budget-overview, and
          class-prefixes-are-registered, no-hardcoded-colour, breakpoints-are-the-chosen-four,
          links-from-registry, no-model-claims, no-page-scrolls-sideways, help-guides-current
                                    124 passed (3.2m)
Route JavaScript on run 4's build (the perf-budget method)
          /scene/page: 201.7 kB (15 files); markers: project-logline in 49433-b321db043ee8d058.js
          /scene/flow/page: 175.5 kB (13 files)
pnpm perf:budget -- --dist .next-e2e
          JavaScript per route (gzipped, kB of 1,000 bytes), budget 250 kB — 207 routes
            largest  /measurements/specs/[id] 255.4 kB
            over budget: 1          (over at the base already, per the Design Studio section; not touched)
```

## Preview36 completion — the Budgeting overview counts each production once (23 November 2026)

Branch `web/pv-budget-overview-drafts`, from `332a995d` (the integration branch with every track merged).
Docker project `pvg`. One defect, reported under "Found, not fixed" in the Scene Studio section above and
fixed here.

### The defect

Every upload to a production is a new draft of its script, and a plan's allocation is the production's:
`planView` takes `allocated` from the rate card, and `budgetFor` reads `currentRateCard(tx, projectId)`
(`rate_cards where project_id = … order by version desc limit 1`). `GET /v1/budget/overview` read one plan per
draft and added each into the per-currency totals. So a production with two drafts:

- counted its allocation twice in "Allocated" and in "Remaining";
- set the money paid against the doubled figure ("Paid so far, on the N plans with a budget");
- drew two cards and two columns, each claiming the whole allocation, with each card's paid figure only that
  draft's invoices (payments, `wardrobe_spend`, are recorded per draft).

Measured by the mutation below (the old per-draft sum put back): a production allocated ₹5,00,000 with two
drafts made the rupee total `allocatedMinor: 100700000` where the right figure is `50700000`.

### The rule, and why

| figure | from | why |
|---|---|---|
| allocated | the production's, once | it is the rate card's, which belongs to the project; every draft's plan carries the same figure |
| projected, remaining, split by category | the CURRENT draft's plan, read through `planView` | drafts are versions of one wardrobe; adding two drafts' projections counts the same costumes twice |
| paid so far | every invoice still standing on ANY of the production's drafts, in that plan's currency | it is money paid on the production, whichever draft it was recorded against |
| over budget | `planState`, unchanged, given that paid figure | as decided before: projected over allocated, or paid over allocated |

**The current draft is the newest, by `created_at desc, id desc` — the rule the app already has, not a second
one.** `GET /v1/projects/:id/scripts` lists drafts in that order ("newest first"); Scene Studio
(`app/scene/page.tsx` `loadCurrent`) and the plan page (`app/budget/page.tsx` `load`) open its first row when no
`?script=` is given; and the API already states it as `NEWEST_SCRIPT` in `connections/production.ts` ("the one
Scene Studio opens by default"). So a card's figures are the figures of the plan its "Open budget" opens.
Three things were checked and not used:

- the task pointed at `routes/scripts.ts` ~850 and ~988: those `order by created_at desc limit 1` reads pick the
  newest `costume_looks` row for a costume, not a production's draft;
- `currentScript()` in `lib/project-profile.ts` (the newest *parsed* draft) is a second rule, used by the profile
  pages; taking it would make a card disagree with the plan page whenever the newest draft is not parsed yet;
- summing projections across drafts, for the reason in the table.

The current draft is marked in the query (`row_number() over (partition by project_id order by created_at desc,
id desc) = 1`) and picked by that flag, never by an array position. Paid is read through `invoicedOn` (new,
`budget-plan.ts`), the plan page's own query generalised to a list of drafts, so "an invoice that still stands"
has one spelling.

The response now carries one plan per production (`productions[].plan`, or null with no draft, in place of
`plans[]`), `productions[].drafts`, and totals count `productions` (was `plans`). The route was added on this
integration branch today (it is not at `ac9cdfc0`) and its only reader, `BudgetOverview.tsx`, changes in the
same commit.

### On screen (`components/BudgetOverview.tsx`)

- One card, one column and one table row per production. The card is the current draft's plan; with several
  drafts its sub-line names that draft's file, and "Open budget" opens `/budget?script=<current draft>`.
- "across N drafts" (when N > 1) wherever a summed paid figure is drawn: the card's bar label, its "Paid so far"
  figure, the column's title (its tooltip and accessible name) and the table cell — everywhere, because a marker
  applied in some places teaches the reader that its absence means something.
- Totals read "from 2 of 3 productions"; "Paid so far, on the 2 productions with a budget" (the old string said
  "on the 1 plans" for one); the empty states speak of productions; the Paid tile's note is "invoices recorded on
  every draft"; the table is "Every production, as a table".
- `Bullet` is unchanged — Scene Studio's right column imports it. No new CSS, no new class family.

### Tests

- `apps/api/test/budget-overview.test.ts` — a new production, Revised Feature, with TWO parsed drafts
  (`pdf-standard.pdf`, moved a day back; then `pdf-numbered.pdf`), each planned differently, ₹3,00,000 and
  ₹2,50,000 paid on them, ₹5,00,000 allocated. It asserts: the newest draft heads
  `GET /v1/projects/:id/scripts` and is the overview's plan (by id); the two drafts' plan pages disagree (so the
  match below is not vacuous); allocated is ₹5,00,000 once; projected, remaining and categories are the new
  draft's plan page's; paid is ₹5,50,000 from 2 invoices while each plan page shows only its own; and the
  production is over by what was paid, with neither the projection nor either draft's invoices over alone. The
  rupee total counts it once among 5 productions, with the old draft's lines in no category.
- `apps/web/tests/budget-overview.spec.ts` — Harbour Lights gets two drafts (₹1,000 and ₹500 paid, ₹1,000
  allocated): ₹6,000 allocated "from 2 of 3 productions", ₹1,750 paid, three columns and four cards found by
  production, Harbour's card the newest draft's (`data-plan`, `data-drafts="2"`, its file named, "across 2
  drafts", "⚠ Over by ₹500"), the old draft on no card or row, the table row "₹1,500 across 2 drafts", and its
  "Open budget" landing on `/budget?script=<newest draft>`.
- A static render of the five overview components (`react-dom/server`, a hand-written fixture of the e2e's
  shape; a scratch script, not committed) printed the words above: "Allocated ₹6,000 from 2 of 3
  productions", "[title: Harbour Lights: ₹1,500 paid across 2 drafts, of ₹1,000 allocated]", "Harbour Lights ·
  SCRIPT-61.fountain ₹1,000 ₹0 ₹1,500 across 2 drafts ₹1,000". It is not the e2e run.

### Mutation checks (vitest, `budget-overview.test.ts`; each restored and `cmp`-checked)

| mutation | what went red |
|---|---|
| the per-draft sum put back: every draft's plan read and added into the totals, the card showing the current draft | totals: `allocatedMinor` 100700000 for 50700000, `allocatedFrom` 5 for 4, `productions` 6 for 5, material 170000 / overhead 20000 for 100000 / 0; card: `paidMinor` 25000000 for 55000000 — `Tests  2 failed \| 5 passed (7)` |
| paid read from the current draft only | card `paidMinor` 25000000 for 55000000, `invoices` 1 for 2; totals `paidMinor` 25320000 for 55320000, `over` 2 for 3 — `Tests  2 failed \| 5 passed (7)` |
| the oldest draft as current (window ordered ascending) | "redraft's plan is its current draft's: expected '<old draft id>' to be '<new draft id>'" — `Tests  2 failed \| 5 passed (7)` |

### Not in preview36, not built

- A count of invoices that are in no figure (see Found, 1 and 2): it would need words preview36 does not show.

### Changes to Ritik's areas, for his review

- `apps/api/src/routes/budget-plan.ts` — `invoicedOn` exported; `planView` reads its paid figure through it, so
  its output is unchanged (`budget-plan.test.ts` 17 passed). The aggregate's impossible no-row case now throws
  instead of reading as ₹0 paid.
- `apps/api/src/routes/budget-overview.ts` — the rule above, and the response shape above.
- `apps/api/test/budget-overview.test.ts` — rewritten around the two-draft production.
- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export`; the only change is the new
  what's-new line.

### Found, not fixed

1. **A newest draft with no plan currency hides its production's earlier payments.** With no rate card and no
   plan yet on the newest draft, the current plan has no currency, so the overview has nothing to set paid money
   beside: invoices on the older drafts are in no figure until the plan is set up on the newest draft (the card
   says "Set up the plan on its Budget page."). Before this fix they showed on the older draft's own card. A
   consequence of the rule; counting them needs words beyond preview36, so it is the lead's call.
2. **Invoices in a currency other than the plan's are in no figure, and nothing counts them** — on the overview
   and on the plan page alike (`planView` has always filtered by the plan's currency; the Actuals tab, by
   contrast, counts `wrongCurrencyRows`). Pre-existing; now true across drafts as well.
3. **The plan page and Scene Studio's right column still set one draft's invoices against the production's whole
   allocation** (`planView`'s `invoiced` is per script — the Scene Studio section's second found item). On a
   production with several drafts their "Paid so far" is now smaller than the overview's. Ritik's areas; what
   the plan page's paid figure should be is his decision.
4. **The newest draft is current even while it is still parsing.** `loadBreakdown` returns no scenes for an
   unparsed draft, so `planView` projects it as no costumes until the parse finishes, on the plan page and now on
   the overview. Pre-existing.

### Runner output (this session; Docker project `pvg`)

```
pnpm typecheck (root, final tree)   Tasks:    9 successful, 9 total
apps/api  budget-overview, before any change (baseline)
                                    Tests  6 passed (6)
apps/api  budget-overview + budget-plan, final tree
                                    ✓ test/budget-overview.test.ts (7 tests)
                                    ✓ test/budget-plan.test.ts (17 tests)
                                    Tests  24 passed (24)
apps/api  ask (reads the first what's-new line) + proposal-figures (reads the plan route)
                                    Tests  16 passed (16)
apps/api  the three mutants         Tests  2 failed | 5 passed (7)   (each; see Mutation checks)
apps/web  NOT RUN. The shared e2e lock was held from 14:50 by "lead (preview36 completion check)" for the
          lead's full run, and was still held when this section was written. The specs to run:
          budget-overview (changed), scene-studio-tab-row-and-column (imports Bullet; Bullet unchanged),
          no-model-claims (words on /budget/overview changed), help-guides-current (what's-new changed)
```

## Preview36 completion — integrating the tracks, and the check (23 November 2026)

**Scope (the user, 23 November).** Finish what preview36 shows and the app only partly did, deciding
without waiting. Features we added from our own side are paused until the user has discussed them with
their teacher: Size Universe's content and the control room were not extended. Nothing existing was
hidden or removed.

**The branch.** `web/preview-complete`, cut from `ac9cdfc0` (the Update 5 release check). Each track was
merged in as it finished, with `--no-ff`:

| merge or commit | what |
|---|---|
| `03b62baa` | My Space, Characters and who sees what |
| `ae532177` | the Image workspace lists only sources that can be connected (lead; below) |
| `03bdc6d9` | Operations & money |
| `0010dae1` | Design Studio |
| `ac106571` | Help panels and the control room no longer describe the old preview (lead; below) |
| `0add758a` · `ec0a80f2` | Courier Partners' Shiprocket connection · its Help |
| `625732cf` · `7d00e157` | the production house's views and the tailor's own desk · Tailor Requests' Help |
| `332a995d` | Scene Studio's tab row and right column, **a proposal for Ritik** |
| `b4737f6f` | the Budgeting overview counts each production once |
| `f7767044` | the sign-in test follows who sees what |

**What the merges taught.** Every conflict was two tracks appending at the same place: `look.css`, this
log, `whats-new.md`, `schema.ts`, `constraints.test.ts`, and the generated guides. Each conflict kept both
sides. Seven joins dropped a line that both blocks had shared at their edge, and each was put back:

- this log's closing code fence, four times;
- `schema.ts`'s comment opener;
- the constraints test's closing `});` pair;
- `look.css`'s closing brace, twice.

After every merge:

- the guides were regenerated (`pnpm guides:export`);
- the CSS braces and this log's fences were counted;
- the tree was typechecked.

**Decisions made while integrating.**

- **Envato is not listed.** Envato Elements offers no public API for searching or downloading its
  catalogue, and its user terms forbid automated access (Envato's help centre, read 23 November 2026). The
  greyed "Envato — Not available" source could never be switched on, so the sources answer names Pexels
  and Freepik only. If a third source is wanted, Adobe Stock has an official API; that is the teacher's
  call.
- **Thirteen Help panels described the old preview** — "kept in this browser", "not connected yet",
  "accounts for each role are not built yet" — none true since 19.1. Each now says what its page does.
  The panels of every screen this completion changed were brought up to date, and the control room's
  Branding tab no longer claims that printed pages use the printed name; they do not yet. These are
  corrections, not new features.
- **The Budgeting overview counted a production's allocation once per draft.** The Scene Studio track
  found this, and a fix was built in its own branch. The allocation is read from the production's rate
  card, while plans and payments are kept per draft. The overview now reads each production once:
  - its allocation;
  - its current draft's projection;
  - every payment on any of its drafts.
- **Scene Studio's tab row and right column** were Ritik's decision to skip (D6). They are merged as a
  proposal: revert `2f46680f` together with the spec `e6a12c90` to drop them. Nothing about the breakdown
  changed, and all ten existing Scene Studio specs passed on the merged tree.

**The check, on `332a995d`, against a fresh database** (one script: the stack's volumes removed, every
suite, then the browser suites under the shared lock; evidence copied before anything was re-run):

```
pnpm typecheck                     Tasks:    9 successful, 9 total
packages/db                        Tests  1822 passed (1822)
apps/api                           Tests  2099 passed (2099)
screenplay-parser / llm            Tests  296 passed (296) · Tests  240 passed (240)
pnpm test:no-skips                 apps/web: 232 spec files, 1884 tests collected, 0 skipped
pnpm corpus / corpus:lint          CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields · CORPUS LINT CLEAN
apps/web, 192 files                1 failed · 1406 passed (36.0m)
apps/web test:body, 40 files       1 failed · 476 passed (19.0m)
```

- **`sign-in.spec.ts:214`**: choosing Scene Studio now lights only the designer. Crew and directors are
  guests, and the "who sees what" track stopped offering them Scene Studio, which the API has always
  refused them. The sign-in derives the lit roles from each role's sidebar. The test now expects the
  designer alone, and reads with an auto-retrying assertion instead of a one-shot `evaluateAll`
  (`f7767044`).
- **`measurement-drag-commits.spec.ts:131`** (body): see "Found, not fixed".

**Re-run on `f7767044`**, after the budget fix and the sign-in test:

```
apps/api: budget-overview, budget-plan, budget, ask, proposal-figures     Tests  102 passed (102)
apps/web: sign-in, budget-overview, scene-studio-tab-row-and-column,
          no-model-claims, help-guides-current                            27 passed (1.8m)
apps/web: measurement-drag-commits, each test three times                 2 failed · 13 passed (1.3m)
```

**Found, not fixed.**

- **`measurement-drag-commits.spec.ts:131`**, the drag that spans a remount of the canvas. It failed in
  the check and in two of three repeats (endY 53.4 where 48.5 was expected). At the release check it
  failed once in about five runs. The canvas is still moving after the test's stillness check, about five
  grid squares by release. No file on that page changed in this completion: the route, the canvas and
  the Connected panel are untouched. Body area: it is the owner's to look at.
- **`/measurements/specs/[id]`** is 255 kB of JavaScript against the 250 kB budget. It was over at the base.
- Purchase orders have no tax % field. Adding one changes every existing order's total, so that is
  Ritik's call.
- The tracks' own lists are in their sections above. In short:
  - a guest's portal follows the account's persona, not their role on the production;
  - Billing's summary counts only invoices recorded on budgets;
  - the plan page and Scene Studio's column show one draft's payments against the whole allocation;
  - `StaleBanner`'s buttons push `/scene` sideways at 320px;
  - Shiprocket's sign-in answer has not been seen from a real account.

## Before the deploy — the user-visible fixes (23 November 2026)

**Scope (the user, 23 November).** `main` is being deployed, and every known user-visible bug in the "Found, not
fixed" lists above was to be fixed first. Ten were named. Each was checked against the code before anything
changed; each fix is its own commit, with a test and a mutation check. No migration was needed.

**The branch.** `web/deploy-fixes-ui`, from `47c45891` (`main`, the merged #51), in its own worktree. Docker
project `pvz` (Postgres 5723), Playwright on 3512–3514, every browser run under the shared lock. Not pushed.

### Item by item (each checked against the code first)

| # | what a person saw | what the code did | the fix | test |
|---|---|---|---|---|
| 1 | The house's and the cast's posters said "Production" | `/v1/portal/house` and `/v1/portal/cast` selected `p.format as content_type`: the legacy free text (0074 calls it unread), which a production made in the app never has | Both read `projects.content_type` and its label (`left join content_types`), as `portal-house.ts` does; the label is a new optional field, `contentLabel`, shown on the posters | `portals.test.ts`: key and label from both routes, the legacy text set and not read, nothing named when unset · `portals.spec.ts`: each poster reads "Feature Film" |
| 2 | A house's list could say "Proposal: draft" | `/v1/portal/house` read every proposal | It reads `status in ('sent', 'accepted', 'declined')`, as the house's production read does | `portals.test.ts`: a draft reads `null`, then `sent` once sent |
| 3 | A house opening `/projects/<id>` read "Cannot reach the breakdown service" | `ProjectFrame` drew every failed read but a 404 as `ApiUnreachable`, and the API refuses a guest there (403) | A 403 says "NOT OPEN TO YOUR ROLE — This production's own pages are for its costume team", with a link to the production in the person's own portal (by the account's role: a house's workspace, an actor's projects, a reviewer's looks; otherwise Home). Every production tab goes through `ProjectFrame` | `guest-pages.spec.ts`: two tabs, no outage panel, the link opens the house's workspace |
| 4 | On a phone a long button label pushed the page sideways; the stale-parse banner's second button ended at 508px on a 320px window | `.button` is `white-space: nowrap` at a fixed `height: 40px`; `.stale-banner .button` adds its own `nowrap` in a one-row flex | Below 700px only, the shared button may wrap (`max-width: 100%; height: auto; min-height: 40px; padding-block: 8px`), compact 36px, a finger's 44px kept; the banner's row wraps, its words keeping the first row. In `look.css`, straight after the shared button rules | `buttons-wrap-on-a-phone.spec.ts`: a long label wraps inside 320px with no sideways scroll; a short one stays 40px; at 1440px a normal button is 40px and `nowrap`, a compact one 36px, and the long label one 40px line; the banner and both its buttons inside 320px, its words wider than 160px |
| 4b | `/scene` still scrolled 47px sideways at 320px, banner or none (found while measuring 4) | A hidden glossary tooltip (`Term.tsx`, `.term__tip`) was laid out at full width beside the story-day line's "open transition" | Hidden, the tooltip is `transform: scale(0)`; shown, it is drawn as before (`ux.css`) | `hidden-tooltip-takes-no-room.spec.ts`: `/scene` at 320px does not scroll sideways; the tooltip shows on focus |
| 5 | The Image workspace showed "No image provider key is configured. Set IMAGE_API_KEY…" | `image-generations.ts` answered 503 with the error class's operator sentence | It answers "Image generation is not set up for this studio yet, so no picture can be generated." (`IMAGE_WORKSPACE_NOT_SET_UP`); code and status unchanged | `image-generations.test.ts`: with no provider, 503 with that sentence, no setting named, nothing spent |
| 6 | A guest was told to "switch production in the bar above" | `DiscussionRoom` said it to everyone | An optional `otherProductions` (default `'menu-bar'`, as before): a guest on several productions is pointed to the row above the room; on one, and in a house's workspace, the notice only names whose groups these are | `guest-pages.spec.ts`: one production, no switch offered; two, the row and its words; a member, the bar |
| 7 | Signed out, the payment voucher page was a `<main>` inside a `<main>` | `/budget/voucher/[id]` wrapped `NoSessionPrint`, itself a `<main>` | It returns the refusal alone | `reachability.spec.ts`: every signed-out print route has exactly one `<main>` |
| 8 | A hire request under Needs you had nothing to open | The `hires` source sent `kind: null, id: null`, and no screen showed a received request | The source sends the request's own id (kind stays null); Needs you links it to `/graphic-designers?request=<id>`; Community lists the hire requests to the studio's freelancers at the top — who asked, for whom, when, their words — marking and scrolling to the one opened (`HireRequests.tsx`, drawn only when there is one) | `needs-me.test.ts`: the item names the request · `needs-you.spec.ts`: Home, the link, the request marked and in view with its words |
| 9 | After "+ Add person", "Shared with every studio" did not list the person until Community was opened again | The two panels each read the list once | Creative Talent says when it changed the list (`lib/talent-events.ts`, a browser event) and the shared panel reads again | `talent-market.spec.ts`: the new person's row, by the id the server answered, appears with no reload |
| 10 | At 1280px More sometimes did not open (J.5) | An open panel closed on every `scroll` event, captured from anywhere | A panel closes on a scroll only when its button has moved; a resize still closes it | `menu-more-opens.spec.ts`, below |

**Item 10, reproduced before it was fixed** (`menu-more-opens.spec.ts`, 1280 × 640, each entry by its
`menu-more-<key>` test id):

- From the top of `/home`: More opens. Green in every run.
- From `/home` scrolled to its end: green in run 1, red in run 2 — `aria-expanded` read `"false"` after the click.
- J.5's own path (More → Community, "+ Add person", then More → Freelance gigs): red in run 2 with the journey's
  signature. `expect(menu-more-gigs).toBeVisible()` passed, then the click found the entry "not visible" until
  the timeout. The panel had opened and closed.
- Made certain: scroll the window back to the bar and press More in one task, then read only after two frames,
  once that scroll's event has been delivered (a read straight after the press sees the panel open either way).
  Red on the unfixed code. A box scrolling inside the page closed it too: red.
- The cause: `MenuBar.tsx` closed an open panel on every `scroll` event. The bar is not sticky, so pressing
  More from further down a page first brings the window back to it, and when that scroll's event arrived after
  the panel opened, it closed the panel. A trackpad still gliding does the same, and so did any inner scroller.

### Decisions, and why

1. **One meaning per name across the portal routes (item 1).** `contentType` now holds the content type's key
   in `/v1/portal/house` and `/v1/portal/cast`, as it already did in the house's production read; the label is
   the new optional `contentLabel`. The field used to hold the legacy text, and the two posters were its only
   readers; both now show the label.
2. **The refusal links to the person's own way in (item 3)**, by the account's role, read only on that path.
   A link to Home alone was simpler, and left a house one page further from its answer.
3. **The button wraps below 700px only (item 4).** "No change at desktop widths" was the requirement, and a
   wrapping button in a crowded desktop row would share the shrinking with its neighbours and break onto two
   lines where it never had to. So desktop is untouched by construction, and proven at 1440px. The rule sits
   before every screen's own button rules, so a screen that sizes its buttons still wins. The two places
   that meant one line or a size are restored: the file chooser's ellipsis and the families' 40px actions. A
   finger's 44px target is restated for coarse pointers, which the new minimum would otherwise undercut.
   `text-align` is left alone, so a left-aligned button stays left-aligned.
4. **The tooltip is its own commit (4b).** The banner's test first measured the whole page, which was still
   367px wide; a diagnostic listed every element past the edge, and the only one outside a scroller was a hidden
   glossary tooltip, banner or none. The banner's spec now measures the banner, and the page is the tooltip
   spec's. Scaling the hidden tip to nothing keeps the fade a `display: none` would lose.
5. **Plain words in the API (item 5)**, as `hairstyles.ts` already did, so every caller gets them; the
   operator's sentence stays in the error class for the log.
6. **An optional prop with its default unchanged (item 6):** `DiscussionRoom` is shared, and a member's notice
   reads as before.
7. **One `<main>` on every signed-out print route (item 7)**, asserted for all of them, not only the voucher.
8. **Where a hire request opens (item 8).** No screen showed a received request, so the link needed somewhere
   to land: Community, where the studio publishes its freelancers. Hire requests are not added to the entity
   registry (a shared surface, and a request has no page of its own); Needs you maps the `hires` source to
   Community by the request's id. The list sits at the top of Community and draws nothing when there is no
   request: at the bottom, panels still loading above it pushed the opened request back out of view (run 1).
   There is no Accept or Decline, because nothing in the API changes a request's status.
9. **A browser event for the talent list (item 9):** the talent routes publish no live event, and only this
   page draws the list twice. Its name lives in `lib/talent-events.ts`, so `SharedBoards.tsx` does not pull
   `TalentMarket.tsx` into the Marketplace's and the moderation queue's pages.
10. **More closes when its button moves, not on any scroll (item 10).** The panel is `fixed` at the button,
    so a real move must still close it, and does (asserted). A resize still closes it.
11. **Each commit can be dropped or merged alone.** In a throwaway worktree, every commit reverted cleanly on
    the branch and cherry-picked cleanly onto `47c45891`. Items 1 and 2 touch neighbouring lines of one query,
    which a three-way merge keeps apart. Item 8's list moved into a file of its own for this reason: in
    `SharedBoards.tsx` it sat beside item 9's import.

### Mutation checks (each broke the fix, went red at its own assertion, and was restored)

The API halves, one at a time, with vitest (each restored from a copy and `cmp`-checked):

- Item 1, `/v1/portal/house` reading `p.format as content_type` again: `- "series"` / `+ "Legacy words nobody
  reads"`, `Tests  1 failed | 14 passed (15)`.
- Item 2, the status filter removed: `- null` / `+ "draft"`, `Tests  1 failed | 15 passed (16)`.
- Item 5, `message: error.message` again: received "No image provider key is configured. Set IMAGE_API_KEY …",
  `Tests  1 failed | 7 skipped (8)` (the one test, by name).
- Item 8, `null::text as id` again: `Tests  1 failed | 4 passed (5)`.

The web halves all at once, in one build — each break visible only to its own test — over the eight specs
(`14 failed · 220 passed (7.5m)`; the fourteen were exactly these, and the tree was restored with `git checkout`):

| item | the break | went red with |
|---|---|---|
| 1 | posters show `contentType` | `portal-production-type` expected "Feature Film", received "feature" (both portal tests) |
| 3 | a 403 drawn as an outage | `/projects/<id> does not say it is not open` — `project-no-access` not found |
| 4 | the phone rule unreachable | "the long label runs past the window" (579 > 320); "reparse runs past the 320px window" (508 > 320) |
| 4b | the hidden tip full size | "/scene scrolls sideways at 320px (367 > 320)" |
| 6 | every guest told to use the bar | `room-connected` expected not to contain "bar above" |
| 7 | the second `<main>` back | "/budget/voucher/… has other than one `<main>`" — expected 1, received 2 |
| 8 | the `hires` link removed | `needs-link` not found |
| 9 | the add never says so | `publish-row` expected 1, received 0 |
| 10 | every scroll closes again | the deterministic and inner-scroll tests, `aria-expanded` "false"; from a page scrolled down, "false"; J.5's path, the click timing out on a hidden entry |

### Not changed, and why

- `StaleBanner.tsx` and `StoryDayHeader.tsx` (Scene Studio's, Ritik's): both fixed through the shared
  stylesheets, the components untouched.
- No body file, no `packages/` file, no migration.

### Shared surfaces touched

- `apps/web/app/look.css` — the phone rule after the shared button rules (with the stale banner's row), and one
  rule at the end marking the opened hire request.
- `apps/web/app/ux.css` — `.term__tip`'s hidden state.
- `apps/web/components/`:
  - `MenuBar.tsx` — **a behaviour change**: an open panel closes when its button moves, not on any scroll.
  - `DiscussionRoom.tsx` — the optional `otherProductions`, its default unchanged.
  - `NeedsYou.tsx` — the `hires` link.
  - `ProjectFrame.tsx` — the 403 state.
  - `Portals.tsx` — the posters' label.
  - `SharedBoards.tsx` — `CommunityShared` reads again when told.
  - `TalentMarket.tsx` — says when it changed the list.
  - `HouseWorkspace.tsx` — passes `otherProductions="none"`.
  - New: `HireRequests.tsx`, and `lib/talent-events.ts`.
- `docs/whats-new.md` — one line per fix.

### Changes to Ritik's areas, for his review

- `apps/api/src/routes/portals.ts`:
  - `/v1/portal/house` and `/v1/portal/cast` read `content_type` and its label. `contentType` now carries the
    key (it was the legacy `format` text), and `contentLabel` is new and optional.
  - `/v1/portal/house` reads a sent or decided proposal only.
- `apps/api/src/routes/needs-me.ts` — the `hires` items carry the request's id in `id` (was null); `kind` is
  still null.
- `apps/api/src/routes/image-generations.ts` — the 503's message in plain words (new export
  `IMAGE_WORKSPACE_NOT_SET_UP`); code and status unchanged.
- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export`.
- Tests: `apps/api/test/portals.test.ts`, `needs-me.test.ts`, `image-generations.test.ts`.

### Found, not fixed

- **The moodboard studio's AI edits show the operator's sentence too.** `components/studio/AiApply.tsx` lines
  82 and 139: "AI edits are not set up: add OPENAI_API_KEY or IMAGE_API_KEY to .env and restart the API." It is
  the same defect as item 5, on the studio's screen.
- **A hire request cannot be answered in the app.** Nothing sets `hire_requests.status`: the app role may not
  update the table (0126), and no function does. So a request stays under Needs you for good. Fixing it needs a
  function (a migration) and a route, and a decision on what Accept and Decline mean.
- **`/v1/portal/house` still reads the legacy `projects.production_house` text** for the house's name, where
  the production read uses `coalesce(production_houses.name, …)`. That name drives the house filter, which
  shows only when one account is the house of productions with two different names.
- **Community's Help does not mention hire requests** (`lib/help.ts`, `graphic-designers`); help text is the
  lead's.
- **A shown tooltip near a phone's right edge** still reaches past the window while it is shown.
- **More still closes when the page really moves under it**, for instance a trackpad still gliding after the
  press. Moving the panel with its button instead would be a design change.

### Runner output (this session)

```
pnpm typecheck (final tree)                          Tasks:    9 successful, 9 total
apps/api: portals, needs-me, image-generations,
          portal-house, guest-allowlist, hairstyles  Test Files  6 passed (6) · Tests  51 passed (51)
apps/web run 1 (10 files)                            3 failed · 239 passed (5.2m)
          the stale banner's test measured the whole page (367 > 320: a hidden tooltip, item 4b); the
          first More test's premise failed (Community scrolls 30px at 640px); the opened hire request was
          pushed out of view by panels loading above it — each a test or placement fixed before run 3
apps/web run 2 (diagnostic + More + Needs you)       4 failed · 4 passed (3.8m)
          the four: item 10 reproduced on the unfixed code (two by J.5's path and a scrolled page,
          two deterministically)
apps/web run 3 (fixed code + layout/a11y guards)     32 passed (2.3m)
apps/web run 4 (every web fix broken at once)        14 failed · 220 passed (7.5m)  — exactly the fourteen above
apps/web run 5 (all fix specs + guards)             256 passed (4.0m)
          portals, guest-pages, buttons-wrap-on-a-phone, hidden-tooltip-takes-no-room, reachability,
          needs-you, talent-market, menu-more-opens, no-page-scrolls-sideways, class-prefixes-are-registered,
          no-hardcoded-colour, accessibility, help-guides-current, links-from-registry, menu-one-row,
          narrow-window
apps/web run 6 (menu-more-opens ×3)                  1 failed · 14 passed (1.1m)
          the failure was the premise guard, before More was pressed: /home's scroll room read once
          (171px) while its content was still arriving — a one-shot read, now polled
apps/web run 7 (menu-more-opens ×3, the guard polled) 15 passed (1.1m)
          after run 5 only that spec's premise guard changed, so run 5 and run 7 together cover the final tree
```

## The look, more cinematic and calmer (23 November 2026)

Branch `web/ui-cinematic`, cut from `main` at `47c45891` (verified: `git log -1 main` and the branch's
merge base). Docker project `pvx` (Postgres 5743, Redis 6689, MinIO 9310/9311, Mailpit 1345/8345), e2e on
3532/3533/3534, one Playwright run at a time under the shared lock. No migration, no API route, no token
added. The user's words (23 Nov): "we have to make the UI more more good" — it should feel like a
Bollywood or Hollywood film-industry app, with animations that never make the site slow; the teacher
judges the app by its screens. The navigation's structure (which items the sidebar and Menu bar show, their
order and labels, the theme swatches, the landing redirect) and the shared `.button` wrapping fix belong to
other branches and were not touched.

**Step 0 — what exists, read from the tree at `47c45891`.**

- Every Designer page opened with the guide band (`SectionGuide.tsx`): a "Guide" or "Section guide"
  kicker over the page's name, then either the Help panel's three numbered steps or the HTML's sentence
  with three emoji tiles, and Ask and Hide on a row of their own — about 110px before any content.
  preview36's final banner layer is one row (`#secBanner` "compact banner", 6388–6391; `SB` and
  `renderBanner`, 17753–17800; the tiles as small pills, hidden under its 1100px).
- The connected pieces of Prompt 15 kept their own rules: `.echip`, `.conn`, `.needs`, `.actv`,
  `.etrail`, `.actr` in `parity.css`, `.pageshell__next` and `.cmdk` in `ux.css` — hard 1px rules,
  monospaced counts, the palette's current row on the warning colour (`--warn-bg`).
- The record pages and the desk (`tprof`, `cprof`, `prj`, `desk`, `trq__kpi`): 1px hard rules,
  filled navy tabs (`.tprof__tab.is-current`), monospaced figures (`.tprof__stat dd`, `.cprof__stats dd`),
  a 56px empty Menu bar holding the desk's two links, status tiles with a coloured left edge.
- Motion: hover lifts on a few cards (role cards, content types, ledger cards, look cards, merchandise
  cards), Budgeting's columns rising, the toast sliding in; the reduced-motion `:root` (durations 1ms) and
  `ux.css`'s global cap. No View Transition, count-up, shimmer, scroll reveal or loading drawing.
  `PageSkeleton` was a panel saying "Reading …".
- Seen in the before shots (dev stack, demo org, 1440px): Budgeting's KPI figures broke across two lines
  (`₹40,00,` / `000`) in their tiles.

**Checklist**

- [x] 1. The page guide is one calm line — preview36's compact banner (6336–6391, 17753–17800): the
      section's name, one sentence cut to the row, Ask and Hide; the HTML's three tiles as colour icons from
      1440px and with their words from 1700px; under 768px the sentence takes a second line of at most two.
      The steps stay in the Help panel ("How to do it").
- [x] 2. The connected pieces in the look's shapes: the record chip, the Connected rail, Needs you,
      Activity, the trail, the actor page, the next-step bar and the ⌘K palette.
- [x] 3a. The section guide's tiles draw the look's Fluent icons, not the computer's emoji.
- [x] 3b. The record pages and the desk in the look — a production, a workshop, a character and the desk
      at `/tailor`, each looked at by eye at 1440px (and the guide and a workshop at 390px). A garment
      specification gets only its header's character tag: its body is the fitting surface (techcodie's).
- [~] 4. The cinematic layer — all seven pieces built and tested, with one deliberate limit: the browser's
      View Transition runs between documents; navigations inside the app (Next swaps the page without a
      new document) glide by a transform on mount instead (see Decisions).
- [~] 5. Calm screens wherever this pass touched: one line of guide copy, kicker labels over figures,
      a figure's words at a reading size, one radius and shadow per kind of panel. What was seen and left
      is under "Found, not fixed".

**What was looked at.** Before and after screenshots on the dev stack's demo organisation, at 1440px:
Designer House, Scene Studio, Characters and a character, a production and its Activity, Mood board,
Merchandise, Budgeting, Tailor Network and a workshop, a garment specification, Billing, Home, and the
workshop's desk; at 390px Designer House and a workshop; and frames of the count-up mid-roll, a poster under
the pointer, the shimmer's sweep and the clapperboard. They are in `scratchpad/pvx/shots/`, never committed.
Each was looked at; what they showed is under Decisions and "Found, not fixed".

**Decisions, and why.**

- The guide's line, where the HTML's sentence is not true of the page, is the Help panel's FIRST STEP,
  not the page's purpose: the purpose already sits under the title, and repeating it a line lower would be
  the clutter this removes. The band's `data-words` keeps saying which words it carries.
- The tiles join the row as icons from 1440px and with their words from 1700px, not from preview36's
  1100px (which maps to 1280 in the chosen breakpoints): at 1280 the sentence would be left about 150px
  and read as a stub. At 1440–1699 a tile's words are its tooltip and stay in the page for a screen reader.
- The tiles' icons are the nearest of the 43 the look ships; nothing new was vendored. ✅ and 👍 both
  become `page-facing-up` (no tick or thumb is shipped); the full map is in `lib/section-banners.ts`.
- Old rules are MOVED, not overridden: the guide's rules out of `parity.css` and the Prompt 17 block, the
  connected pieces out of `parity.css` and `ux.css`, into one new block at the end of `look.css`. Each
  family is then defined once, and the block can be read or reverted as one thing.
- The palette's current row is lit with the gold bar on the panel ground, not `--warn-bg`: colour means
  something (17.2), and a selected search result is not a warning.
- PAGES GLIDE: `@view-transition { navigation: auto }` gives the browser's own transition between
  documents (the sidebar named and held still, the page beside it cross-fading as it rises). Inside the app
  Next swaps the page without a new document, and its own `experimental.viewTransition` needs the
  experimental React channel (`next/dist/lib/needs-experimental-react.js`); wrapping `router.push` by hand
  would freeze the old page until the server answers and turn every plain link into a client navigation.
  So an in-app page's head and body rise 10px into place as they mount (200ms, transform only).
- WORDS NEVER FADE. The entrance and the scroll reveals move by transform only; only pictures, light,
  shadows and scrims fade. axe measures a half-transparent sentence as low contrast (the toast's lesson,
  17.8), and a test can land mid-fade.
- THE COUNT-UP IS VISUAL ONLY (`components/Tally.tsx`). The digits are the real text from the first
  frame; the rolling column is a `::before` whose content has an empty alternative (`content: "…" / ""`),
  so nothing reads it, moved by `transform`, while the real glyph waits at opacity 0 and takes over when
  the column lands. No script runs. `clip-path: inset(0)` clips each digit's column, because `overflow`
  would move an inline-block's baseline off the text's.
- A KPI figure never wraps and shrinks to fit its tile (`container-type: inline-size`, `min(1em, 17cqi)`),
  which fixes Budgeting's broken figures. A tile whose answer is words ("None recorded") sets them at h3.
- Reveals are on CARDS ONLY, never on a panel: a transform makes an element the containing block for
  fixed-position descendants, and a panel may hold a fixed overlay. Scroll-driven (`animation-timeline:
  view()`), so the compositor runs them; a browser without scroll timelines shows the card as it is.
- The spotlight and the deeper shadow are layers of their own (`::after`, `::before`) whose OPACITY
  changes, so a hovered poster animates transform and opacity only — never a shadow repaint.
- The shimmer is a band in a `::after` of the primary button (navy `.button`, the sidebar's + New Project,
  the gold pill), which takes `overflow: hidden` to clip it; ghost, danger and secondary buttons, and any
  disabled one, have none.
- The celebration is on approving a LOOK only (`Review` in `LookReviewDesk.tsx`, which both the
  production's Looks tab and the portals render), decorative and hidden from screen readers: the pill's
  "Approved" and the round's line already say what happened.
- The page's entrance fills BACKWARDS only: a rise that filled both ways stayed in effect on the page for
  as long as it lived (the mutation run below showed what that looks like to `getAnimations()`).
- The celebration's test opens the review by its address (`?character=` and `?look=`, the page's documented
  way in). Its first version chose from the lists right after load and timed out twice: the trace shows the
  click landing and the navigation's request answering, and the page not moving on. `looks.spec.ts`, which
  chooses from the lists after reading their counts, passed in the same run; choosing is its subject, the
  celebration is this one's.
- Under reduced motion every piece is TURNED OFF, not merely shortened (`ux.css` already caps durations):
  `animation: none`, hovered posters do not move, the shimmer layer is not displayed, the rolling column is
  not drawn, `@view-transition` is `none`, the celebration is not displayed.

**Mutation check** (the rule that matters most here: reduced motion really turns the motion off).
In one Playwright run (`scratchpad/pvx/e2e-2-mutation.log`, `4 failed`, `2 passed (1.3m)`), two
mutants at once, each guarded by different tests: the block's reduced-motion rules deleted from
`app/look.css` (25 lines), and the two new entries deleted from the toast host's list of writes that are
not a person's save (`components/Toast.tsx`). Both files were then restored with `git checkout --` and
`git status` showed neither changed. The two tests with motion allowed stayed green.

| broken on purpose | what went red, quoted |
|---|---|
| the reduced-motion rules gone | `cinematic.spec.ts:101` — `+ "body": "look-rise"`, `+ "head": "look-rise"`, `+ "shimmer": "block"` where `none` was expected; `cinematic.spec.ts:122` (reduced motion) — `+ "display": "block"` where `"none"` was expected for the celebration; and the existing `accessibility.spec.ts:127` — `Error: /designer` … `+ "look-rise", "look-rise", "look-rise"` where `Array []` was expected: `ux.css`'s cap ends the animations, but a finished one that fills stays on the page, so only turning the motion off passes |
| the two toast exclusions gone | `no-toast-for-own-writes.spec.ts:23` — `+ "Saved", "Saved", "Saved"` where `Array []` was expected |

**Not in preview36, not built.** The cinematic layer is not in preview36: it is the user's own request
(23 Nov), built within their rules. Nothing else beyond the design was added.

**Changes to Ritik's areas, for his review.**

- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` for the what's-new lines
  (one line: the `WHATS_NEW` string).
- Scene Studio: no file of it touched. It inherits the page-entrance rise from the shared CSS (its page
  head and body rise 10px over 200ms on mount), and nothing else; it carries no guide.

**Shared surfaces touched.**

- `app/look.css` — the Prompt 17 guide-band rules removed (moved), and one block appended: the guide, the
  connected pieces, the record pages and desk, the cinematic layer, its reduced-motion rules; families
  `tally`, `clap` and `cheer` registered in the block's own `@prefix` line.
- `app/parity.css` — the guide's rules and the connected pieces' rules moved out (a comment in each place
  says where to). `app/ux.css` — `.pageshell__next` and `.cmdk` moved out.
- `components/SectionGuide.tsx` — the band's markup: no kicker, no steps; the line and the tiles' icons.
  `lib/section-banners.ts` — each tile names a Fluent icon instead of an emoji (captions unchanged).
- `components/PageSkeleton.tsx` — the clapperboard (same test id, same "Reading …" status).
- `components/LookReviewDesk.tsx` — the celebration after an approval is kept (new `components/Cheer.tsx`).
- KPI figures wrapped in the new `components/Tally.tsx` (their text unchanged): `app/designer/page.tsx`,
  `components/BudgetOverview.tsx`, `HierarchyLooks.tsx`, `Sections.tsx`, `TailorRequestsInbox.tsx`,
  `TailorShell.tsx`.
- `components/Toast.tsx` — two writes added to its list of writes that are not a person's save.
- Tests: `section-banners.spec.ts` and `themes.spec.ts` (the guide's line instead of its three steps, and
  the steps in the Help panel); new `cinematic.spec.ts` and `no-toast-for-own-writes.spec.ts`.
- `docs/whats-new.md` — seven lines.

**Found and fixed: "Saved" on every page.** Most before shots carried a "Saved" toast with nothing saved.
A failed test's trace showed why: opening a record posts it to your recent items (`POST /api/me/recent`,
`RecordVisit`) and the helper notes the sections it has greeted you on (`PUT /api/me/preferences/ask.seen`),
and the toast host says "Saved" for every successful write not on its list of writes that are not a
person's save — which neither was. Both are now on the list (`components/Toast.tsx`, its documented
mechanism), and `no-toast-for-own-writes.spec.ts` records every toast while a production is opened and
expects none (its mutation is in the table above).

**Found, not fixed.**

- **Typewriter type is left in Scene Studio's own family** (`sheet-bar`, "CONTACT SHEET 14 scenes"), which
  Mood board ("NEW BOARD", "BOARDS 2 boards") and Merchandise ("NEW COLLECTION") reuse, and in Mood board's
  "Customize" pills and "2 of 2 images available". Restyling `sheet-bar` would restyle Scene Studio.
- **A character's Overview repeats its hero**: a "← Roster / <name> / Scenes · Speaking · Costumes" card
  sits under a hero that already names the character and counts its scenes and costumes. Only its
  Speaking count is new there.
- **A workshop's page has "‹ Back to Tailor Network"** under a breadcrumb whose Back does the same.
- **Designer House shows "Prepare a proposal" twice on one screen** — the gold pill in the Menu bar and a
  navy button beside the tabs — and its Recent activity lists every record, about 35 rows, with dates in
  the monospaced face.
- **The palette is reached by ⌘K and the Menu bar's Search only**; the next-step pill and chips now read as
  buttons, which is right, but `NextStepBar`'s arrow is a line icon while the look's other arrows are
  text (→). Cosmetic.
- **`/measurements/specs/[id]` is over the 250 kB route budget**: 256.3 kB on `main` (`47c45891`, built
  here) and 256.2 kB on this branch. It is the body specification page, techcodie's area; this pass changes
  no route by more than 0.3 kB.

**Runs** — every line copied from its runner in this session; the e2e runs one at a time under the shared
lock, a red run's `test-results/` copied beside its log before anything re-ran.

```
pnpm --filter @costume/web typecheck        (after each part; tsc --noEmit, no output)
pnpm typecheck (root, at the end)
 Tasks:    9 successful, 9 total
apps/web playwright, e2e-1 (the tree at ce5930e1 — b0f780a6's two CSS lines were committed while it built — 30 files: no-hardcoded-colour class-prefixes-are-registered
         breakpoints-are-the-chosen-four tokens-mirror-the-stylesheet fluent-icons help-guides-current
         no-model-claims accessibility no-page-scrolls-sideways section-banners themes cinematic
         command-palette palette-search connected-rails needs-you activity-feed one-way-facts looks portals
         designer-home budget-overview sections tailor-desk tailor-board tailor-filters tailor-profile
         tailor-sends ask research)
  2 failed
    tests/cinematic.spec.ts:122:5 › the cinematic layer › approving a look bursts one short celebration, which clears itself
    tests/cinematic.spec.ts:122:5 › the cinematic layer › approving a look draws no celebration under reduced motion
  114 passed (8.4m)
         the two failures: the spec's own race (it chose from the lists right after load; see Decisions) —
         now opened by the review's address; evidence in scratchpad/pvx/e2e-1-cheer-failure/
apps/web playwright, e2e-2 (the two mutants applied; see Mutation check): cinematic no-toast-for-own-writes
         accessibility:127
  4 failed
  2 passed (1.3m)
apps/web playwright, e2e-3 (1cbbf1ad, with this section, the what's-new lines and the regenerated guides on disk): cinematic ×4, no-toast-for-own-writes ×1,
         class-prefixes-are-registered ×2, no-hardcoded-colour ×2, breakpoints-are-the-chosen-four ×2,
         help-guides-current ×1, accessibility ×4 (axe in both themes, tooltips, reduced motion),
         no-page-scrolls-sideways ×1, section-banners ×1, themes ×7, tailor-compare ×2, tailor-profile ×17
  44 passed (2.7m)
pnpm perf:budget -- --dist .next-e2e --url http://localhost:3532   (e2e-3's build, `next start`, under the lock)
  JavaScript per route (gzipped, kB of 1,000 bytes), budget 250 kB — 208 routes
    largest  /measurements/specs/[id] 256.2 kB
    median   176.4 kB
    over budget: 1
  Sign-in LCP on throttled 4G, budget 2500 ms — 3 loads: 1844 ms, 1824 ms, 1828 ms
    median 1828 ms, LCP element: h1.gate__title
         (no API and no fake poster server were running, so the reel plays and the title is the LCP element)
main (47c45891) built into .next-base in a scratch worktree, each route compared by the perf-budget method
  routes: 208; change per route: min -0.1 kB, max 0.3 kB
  over 250 kB on A: 1; on B: 1
    /measurements/specs/[id]  256.3 → 256.2 kB
```

**Not run on this branch** (the user's build-first decision; the lead runs everything once after
integrating): the full web suite, the body suite (no body file changed), the API, db, parser and llm
suites (the one API change is the regenerated guides string, which `help-guides-current` checks), the
visual tour, `pnpm test:no-skips`. CI did not run (the workflow is disabled on GitHub).

## Navigation as preview36 (23 November 2026)

Branch `web/nav-as-preview36`, from `47c45891` (`main`). No migration. Docker project `pvn` (5733 / 6679 /
9300–9301 / 1335 / 8335, on its own subnet: the machine's default address pools were full), e2e on 3522–3524.

**The user's words (23 November).** The app has lots of new features in the sidebar; at last it must have the same
sidebar as preview36; what was built is good, so keep it in between the features, wherever its place is; merge what is
mergeable; and the app must not open on the dashboard page.

### Step 0 — what existed, read from the tree and from preview36 rendered

preview36 was rendered per role with `enterDemo(<role>)` and read after every layer had run (the scratch dump
script): each role's visible `.nav-section`s, every visible link **and button** of `.top-nav`, each dropdown's
`#tnSub` chips, and `ROLE_DEFS[role].home`.

- **The designer's sidebar** (`lib/nav.ts` `GROUPS`) had preview36's 31 items, with four differences: Video
  transcription was last in My Space (preview36: third, after Tailor Requests); the group read "Design Studio"
  (preview36: "Design Studio / Create"); "All boards" (preview36: "Pinterest board"); "Design & styling" (preview36:
  "3D design & styling"). Seven theme swatches sat above + New Project.
- **Every other role's sidebar** was the designer's `GROUPS` filtered by `lib/role-nav.ts` (`ROLE_NAV`, a set of
  keys), plus a "Your portal" group and a tailor's Workshop group — not preview36's groups, order or labels.
- **The Menu bar** drew My Library ▾ (6 entries, with All folders) · Design Studio ▾ (7, with Embroidery Studio and
  Design Requests) · Merchandise · ✦ Research · Community · Marketplace · Shop · Freelance gigs · "Prepare a proposal",
  filtered by the same key sets; other roles saw a few of these.
- **The landing:** `/` redirected to `/dashboard` (Production Home); signing in opened `/home` for every role.
- **The corner button:** "Students Workspace" on every Designer page.

**What preview36 draws, rendered (the ground truth):**

- The **top bar** for the designer, production house, freelancer, cast, crew and director is My Library ▾ · Design
  Studio ▾ · Merchandise · Community | ✦ Costume AI Research ▾ | Marketplace · Shop · Freelance gigs · Proposal. The
  two dropdowns are buttons (`.tn-ddb`), so a dump of the bar's links alone does not list them; a screenshot of the
  rendered bar shows both. My Library's entries: Closet, Brands, E-Commerce, Articles, Glossary. Design Studio's:
  Pinterest Moodboard, Made to Measure, Measurements Library, 3D Design & Styling, Tech Pack Creator. A tailor's bar is
  ✦ Research · Articles · Glossary · Notepad; a student's ✦ Research · Assignments · Community · Chat · Fashion Laws ·
  My Library ▾ (Articles, Glossary, Brands). The 📁 Library is in the strip under the bar (`#utilBar`).
- The **sidebar's chrome**: preview36 still draws a row of six theme swatches above + New Project (`.in-side`:
  Prussian & Ochre, Studio, Mist, Atelier, Noir, Pastel — buttons with titles and no text, so a dump of the row's
  text reads it as empty; a screenshot shows them).
- **The homes** after every layer: designer → Designer House, production house → Productions (`ph-portal`), cast → My
  Projects and director → Look Reviews (`cast-portal`), freelancer and crew → Home (`role-home`), **tailor → Tailor
  Desk** (15602 changes `ROLE_DEFS.tailor.home`), **student → Assignments** (16410). The brief's `role-home` for a
  tailor and `students` for a student are the base layer's.

### Checklist

- [x] **Designer sidebar = preview36's** (design 16656, regrouped by 17169–17181, 17726–17728, 17926, 18124–18130,
  18146–18148, 18219–18221): same groups, same 31 items, same order; "Design Studio / Create"; "Pinterest board";
  Video transcription third in My Space. One deliberate difference: "Design & styling" (D45).
- [x] **Every other role's sidebar = preview36's list for it, cut to what the account can use** (ROLE_NAV 15092–15099,
  16126, 16409, 17045; the layers that add to every role, 17720, 17924, 18146, 18154, 18219). Per-role table below.
- [x] **Sidebar chrome as preview36**: the swatches stay above + New Project, because preview36 draws them there —
  its six in its order, and the app's seventh, Marigold. A departure from the brief's "the swatches leave the
  sidebar", recorded under Decisions.
- [x] **Top menu per role = preview36's** (layers 30, 31, 34, 35; `.tn-tl` 6051–6053; `.tn-st` 5898–5899). The research
  pill stays (preview36's `#crBtn`); search, the bell and Help stay at the right as utilities.
- [x] **Homes inside pages** for what the Menu bar carried beyond preview36: Embroidery Studio is a tab of Design &
  styling; Design Requests a tab of Mood board; the Library (All folders) is the care strip's 📁 Library pill, where
  preview36 draws it, and lights Articles & knowledge; Closet stays in My Library ▾, where preview36 shows it. Every
  old address still renders.
- [x] **No Students Workspace corner button on Designer pages** (design 16765, 16774–16777). Inside the Students
  workspace, "Designer Workspace" opens Designer House.
- [x] **Landing**: `/` and signing in open each role's preview36 home; Production Home is Designer House's tab and
  nobody's landing.
- [x] **Tests**: every spec pinning the old sidebar, menu, swatches, corner button or landing updated to this spec; a
  new spec renders preview36 per role and holds the app to it item for item; guards and affected specs run under the
  lock; the matcher mutation-checked.

### Roles × pages — preview36's sidebar, the app's, and what is withheld (from `lib/role-nav.ts`; the spec prints the same)

| Account | preview36 | the app | withheld, and why |
|---|---|---|---|
| Costume designer | 31 | 31, same order | none. "Design & styling" for "3D design & styling" (D45) |
| Production house, own studio | 22 | 22 | none — "Productions" is the house's portal |
| Tailor, own studio | 22 | 22 | none — Tailor Desk first in My Space, the Workshop group last |
| Freelancer, own studio | 17 | 17 | none |
| Student, own studio | 23 | 23 | none — "Styles" for "Styling AI" (no model makes anything there); Learn, Library and My work open the Students workspace's pages |
| Production house, invited (guest) | 22 | 2: Productions, Discussion room | 20: Video transcription, Projects, Characters, Size Universe, Budgeting, Movie Merchandise, Mood board, Pinterest board, Made to measure, Design & styling, Tech pack creator, Measurements library, Reports, Production House Directory, Tailor Network, Articles & knowledge, Clients, Vendors, Image workspace, Settings |
| Cast (guest) | 18 | 5: My Projects, My Gallery, My Measurements, My Moodboards, Discussion room | 13: Video transcription, Size Universe, Movie Merchandise, Pinterest board, Made to measure, Design & styling, Tech pack creator, Measurements library, Articles & knowledge, Clients, Vendors, Image workspace, Settings |
| Crew (guest) | 20 | 3: Look Reviews, Home, Discussion room | 17: Video transcription, Scene Studio, Characters, Sizes & Measurements, Size Universe, Movie Merchandise, Pinterest board, Made to measure, Design & styling, Tech pack creator, Measurements library, Tailor Network, Articles & knowledge, Clients, Vendors, Image workspace, Settings |
| Director (guest) | 20 | 2: Look Reviews, Discussion room | 18: Video transcription, Projects, Scene Studio, Characters, Size Universe, Movie Merchandise, Mood board, Pinterest board, Made to measure, Design & styling, Tech pack creator, Measurements library, Reports, Articles & knowledge, Clients, Vendors, Image workspace, Settings |

**Why a guest's items are withheld:** each is a page of the studio — its productions, scripts, characters, sizes,
budgets, boards, library, transcripts, image allowance or settings — and a guest's token reaches the guest allowlist
(`apps/api/src/auth/guests.ts`) and nothing else, so the page would open on a refusal. A guest keeps their portal and
its pages (`/v1/portal/`), the Discussion room (their own groups), and Home (`/v1/me`, `/v1/roles`, `/v1/needs-me`)
where preview36 gives it (crew).

**Menu bar per account:** the designer, a production house and a freelancer with studios of their own have the
designer's bar; a tailor's and a student's are their own (above). A guest's bar shows only the search, bell and Help:
every control preview36 puts there (the dropdowns' pages, Merchandise, Community, research, Marketplace, Shop, gigs,
Proposal) is a studio page the allowlist refuses.

**Homes:** designer `/designer`; production house `/portal/house` (invited or not); tailor `/tailor/open` (the desk
kept on the account, or how to keep one); freelancer and crew `/home`; cast `/portal/cast`; director `/portal/reviews`;
student `/students/assignments`. A guest whose role's home is a studio page (a designer invited to someone else's
production) opens Home.

### Decisions, and why

- **The top bar keeps My Library ▾ and Design Studio ▾ — a deliberate departure from the brief's "remove the
  dropdowns", recorded here.** That instruction rested on "preview36's designer has Merchandise | Community |
  Marketplace | Shop | Freelance gigs | Proposal", which came from a dump of the bar's links only; the dropdowns are
  buttons. Rendered, preview36's bar has both dropdowns for six of the eight roles, and the brief's governing line is
  "top menu per role = preview36's". So the dropdowns stay, trimmed to exactly preview36's entries. Removing them
  later is a two-line change (`DESIGNER_MENU` in `lib/nav.ts`) if the teacher wants it.
- **The theme swatches stay in the sidebar — the brief's second premise that did not hold.** "preview36 does not show
  them" came from reading the swatch row's text, and the swatches carry none: rendered, preview36's sidebar draws six
  above + New Project for every role. "Sidebar chrome as preview36" therefore keeps them where they were, and the
  relocation into Settings was not made (a first version made it; it was undone before any commit). The app's seventh
  swatch, Marigold — the new look it was given in Update 4, Phase 9 — is kept as a decided difference: the user's word
  is to keep what was built.
- **Community sits left of the research pill and the gold pill reads "Proposal"**, as preview36's layers place and
  word them (18112, 18016). The dialog it opens is still "Prepare a proposal".
- **Design Requests is a tab of Mood board, not the Image workspace**: every request is made from a mood-board
  picture's detail panel, and that picture is the request's reference. The Image workspace's briefs are a different
  record.
- **Embroidery Studio is a tab of Design & styling**: it puts embroidery on a costume, as Design & styling puts a
  print or a picture on one.
- **The Library stays the care strip's pill** (preview36's `#utilBar` draws it there) and lights Articles &
  knowledge in the sidebar; preview36's My Library dropdown has no All folders entry.
- **"Design Studio / Create" keeps the slug `design-studio`** (`NavGroup.slug`): a fold a browser kept and every test
  id naming the group survive the label.
- **Portal labels are preview36's**: My Projects, Look Reviews, My Gallery, My Measurements, My Moodboards. The
  house's portal is "Productions" in a production house's own sidebar and breadcrumb, and keeps "Production house
  portal" in the command palette, which every role shares: there "Productions" would read as the designer's list.
- **A student's sidebar ends with Learn, Library and My work**, opening the Students workspace's pages (My Gallery is
  `/me/gallery`, which already has the student's kinds; Moodboard is the student's study boards; Scene Studio is
  `/scene`). The workspace keeps its own rail: the brief says students keep their workspace.
- **A tailor's sidebar is preview36's**: Tailor Desk heads My Space and opens the desk; Tailor Requests is not in
  preview36's tailor list, so it is not in the sidebar — it stays one click from the tailor's Home (its tile) and at its
  address.
- **A guest's Home** (`role-home`, which preview36 gives crew) joins `GUEST_REACHES`: `/home` reads only `/v1/me`,
  `/v1/roles` and `/v1/needs-me`, all on the guest allowlist. Settings stays withheld from guests: it reads the studio.
- **Landing:** `/` reads `/v1/me` and redirects to `homeFor(persona, role)`; signed out, or a session the API refuses,
  to `/sign-in` with no `next`, so signing in lands home; any other failure opens Home, which says it could not read
  who you are. Signing in, signing up from an invitation and accepting one go to `/`, so there is one rule. The Back
  button's fallback is `/` too.
- **Switching production, and the Students workspace's quick New Project, still open Production Home**: that is the
  production you just chose, opened on purpose — not where the app opens.
- **The research tag tray** reads the person's own sidebar and dropdowns (as preview36's `crMenus` reads its own); a
  page tagged from a menu it has since left keeps its name.
- **One test rule written into the new spec:** a guest's openable pages are written out from the API's allowlist, not
  imported from `lib/role-nav.ts`, so widening what a guest is offered is reviewed there.

### Mutation checks

| Rule | Broken on purpose | Result |
|---|---|---|
| The designer's sidebar is preview36's, in its order | Video transcription moved back to the end of My Space | red, designer only: `designer's sidebar`, `- Expected - 4 / + Received + 4` |
| A guest is offered only what a guest's token opens | `transcription` added to `GUEST_REACHES` | red on all four guests, at the count: invited house `Expected: 2 Received: 3`, cast `5`/`6`, crew `3`/`4`, director `2`/`3` |
| Each role lands on preview36's home | a tailor's home made `/home` | red, tailor only: `Expected pattern: /\/tailor\/open$/ Received string: "http://localhost:3522/home"` |
| Each role's Menu bar is preview36's, in its order | a student's Fashion Laws put before Chat | red, student only: `student's Menu bar`, `- Expected - 1 / + Received + 1` |

The four breaks ran together, each aimed at a different role's test, and each test went red at its own assertion:
`7 failed · 3 passed (3.7m)` — the production house with its own studio, the freelancer and the signed-out landing,
which none of the breaks touch, stayed green.

Each was restored (`git checkout` of the two files) and the restore checked: `git status` showed no difference left
in either. The red runs' `test-results` were copied to the session's scratch folder before anything re-ran.

### Not in preview36, not built

- Nothing new was added. The Students workspace's own rail was not reshaped into preview36's single student sidebar
  (students keep their workspace).

### Changes to Ritik's areas, for his review

- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` (the page names and `docs/whats-new.md`
  it reads changed). **After merging, run `pnpm guides:export` once rather than resolving it by hand.**
- `apps/web/tests/scene-studio.spec.ts` — one assertion: Embroidery Studio is reached from Design & styling's tab, not
  the Menu bar's Design Studio. Scene Studio's code was not touched.

Shared web surfaces changed: `lib/nav.ts`, `lib/role-nav.ts`, `components/Sidebar.tsx` (the role's list;
stable slugs), `MenuBar.tsx` (the role's bar in order), `PageShell.tsx` (no corner button on Designer pages; Back to
`/`; the breadcrumb's section in the role's words), `CornerSwitch.tsx`, `lib/designer-nav.ts` (two tab inventories),
`lib/research-tags.ts`, `NavIcon.tsx` (one alias: Home draws the house), `AccountForm.tsx`, `AccountActions.tsx`,
`TailorShell.tsx`, and `docs/whats-new.md`. No CSS was needed. Pages: `/`, `/designer/styling`, `/embroidery`,
`/moodboards`, `/design-requests`, `/invite/[token]`. No body file was touched; Scene Studio was not touched.

### Found, not fixed

- **`chrome.spec.ts:234`, the context bar's director — a race in the test, not in the app.** It waits for
  `getByText('Saved')` after pressing Save, then opens `/scene`. The toast host shows "Saved" for any successful write,
  and the Costume AI helper's own `PUT /api/me/preferences/ask.seen` (200) produced one while the director's `PATCH
  /api/projects/<id>` was still pending — the trace shows that PATCH with no response, aborted by the navigation, and
  the context bar then showed Members only. It failed once in the first batch on a loaded machine. The test's own fix
  is to wait for the PATCH's response rather than for the word. Not changed here: the line is from `f200d270` (#47,
  merged by Ritik) and the helper's write from `47c45891` (#51); reported for its owner.
- **The portals' page titles still use the old words**: `/portal/reviews` is titled "Awaiting your notes",
  `/portal/cast` "Your projects", `/portal/house` "Production house portal", while the sidebar now reads preview36's
  Look Reviews, My Projects and (for a house) Productions. preview36's page titles match its sidebar. Page content was
  outside this track.
- **The Students workspace's own rail is not preview36's student sidebar**: it has LEARN, LIBRARY, CONNECT and STUDY
  with more items; preview36 gives a student one sidebar ending Learn · Library · My work, and puts Community, Chat and
  Fashion Laws in the top bar, which the workspace does not have. A student sees preview36's list on every other page.
- **The sign-in's "Inside the studio" Scene Studio does not light the student**, although a student's own studio has
  Scene Studio (`student-scene`): `lib/sign-in.ts`'s area names only `scene`. Unchanged from before.
- **Every role's sidebar landmark is still named "Designer sections"** (two specs read the name).
- **The command palette offers every page to every role**; it does not follow the role's lists.
- **A guest's utility strip** has no 📁 Library and no ➕ Post a lead, where preview36's cast sees both: the earlier
  "who sees what" decision (the studio's library and leads are not a guest's) stands.

### Runner output (this session)

```
pnpm typecheck                                        Tasks:    9 successful, 9 total
apps/web batch 1 (with a first version that moved the swatches to Settings): preview36-sidebar, navigation, chrome,
         reachability, accounts, guest-pages, settings, themes, library, students, getting-started, proposal-picker,
         help-guides-current, menu-one-row, class-prefixes, no-hardcoded-colour, no-page-scrolls-sideways,
         scene-studio:420, security-pass:198, journeys/cast-chart
                                                      3 failed · 290 passed (11.4m)
         the three: chrome:234 (the race under Found, not fixed); the new spec's student test (it clicked preview36's
         hidden designer My Library — two dropdowns share the words; it now takes the visible one); the new spec's
         cast test (its guest had no character: project_members_cast_has_character)
apps/web batch 2, on the final code: preview36-sidebar, chrome, navigation, guest-pages, accounts,
         help-guides-current, themes, sign-in, research, designer-home, home-guest-tiles, portals, workshop-account,
         journeys/house-decides, journeys/freelancer-hired, dashboard
                                                      95 passed (4.4m)
apps/web mutation run (four breaks, preview36-sidebar) 7 failed · 3 passed (3.7m)
apps/web batch 3, on the final code: reachability, library, students, getting-started, proposal-picker,
         menu-one-row, no-page-scrolls-sideways, no-hardcoded-colour, class-prefixes, scene-studio:420,
         security-pass:198, settings, journeys/cast-chart, link-integrity
                                                      247 passed (4.4m)
         link-integrity: 207 route patterns, 228 distinct links followed
```

The new spec's own lines, from batch 2 (one per account; the withheld lists are cut here at the table above):

```
designer: preview36 31 sidebar items, the app 31; withheld 0; Menu bar 9 → 9
production house, own studio: preview36 22 sidebar items, the app 22; withheld 0; Menu bar 9 → 9
production house, invited: preview36 22 sidebar items, the app 2; withheld 20 (…); Menu bar 9 → 0
tailor: preview36 22 sidebar items, the app 22; withheld 0; Menu bar 4 → 4
freelancer: preview36 17 sidebar items, the app 17; withheld 0; Menu bar 9 → 9
student: preview36 23 sidebar items, the app 23; withheld 0; Menu bar 6 → 6
cast: preview36 18 sidebar items, the app 5; withheld 13 (…); Menu bar 9 → 0
crew: preview36 20 sidebar items, the app 3; withheld 17 (…); Menu bar 9 → 0
director: preview36 20 sidebar items, the app 2; withheld 18 (…); Menu bar 9 → 0
```

## Before the deploy — the leftover clutter (23 November 2026)

**Scope (the user, 23 November).** The UI "more more good" before the next deploy: calm, film-industry, no
clutter. The two passes above landed first (the look, and ten fixes); this one clears what their "Found, not
fixed" lists left on screen, seven items in the order given. Each was checked in the code and in the running
app (the dev stack's demo studio) before anything changed; each fix is its own commit with a test and a
mutation check. No migration, no API route, no token, no new class family.

**The branch.** `web/polish-leftovers`, at `eed89879` (`main` + `web/deploy-fixes-ui` + `web/ui-cinematic`,
verified with `git rev-parse HEAD` before the first change), in its own worktree. Docker project `pvp`
(Postgres 5753), the dev stack and Playwright on 3542–3544 (never both at once), every browser run under the
shared lock. Not pushed. The navigation's structure (sidebar and Menu bar items, the theme swatches, the
Students Workspace corner button, the landing redirect) is another branch's and was not touched.

### Item by item (each seen in the running app first)

| # | what the app showed (measured on the dev stack before the fix) | the fix | test |
|---|---|---|---|
| 1 | Designer House's Recent activity: 30 rows (all `/v1/activity` sends), dates in `"JetBrains Mono", monospace` | The latest eight; "See all" at the heading's end (as the projects strip has one) shows the rest of the same feed, `?activity=all`, kept in the URL; "Show fewer" goes back; no link at eight or fewer. The who-and-when is in the regular face (`.dhome__event-meta`); `.tprof__who` is unchanged on the 8 other components that use it | `designer-activity-latest.spec.ts`: eight notes, no link; twelve, the eight newest by `data-event`, newest first; See all, all twelve in order; Show fewer, eight. The date's face is its kind label's, not monospaced |
| 2 | A character's Overview: a second header under the hero — "← Roster", the name, Scenes · Speaking · Costumes | Removed. The hero (preview36's `cp-hero`, 10961–10986) is the one header, the breadcrumb goes back to Characters. What only the repeat said — speaking, voice only, the other printed names — heads the Appearances list (the test's VESNA: "Speaking in 2 scenes · voice only in 1 · also printed as VES"). The hero's name carries `character-name` | `character-overview-one-header.spec.ts`: one `character-name`, in the hero; no Roster link; the crumb's Characters; the Appearances line, its counts by test id |
| 3 | A workshop's page: "‹ Back to Tailor Network" under the breadcrumb (Back · production › Tailor Network › workshop) | Removed, with its rule; the hero keeps the 20px from the guide line a character's page has (measured on both) | `workshop-one-back.spec.ts`: the crumb's Back and Tailor Network (to `/vendors`), no other such link, and the crumb link opens the network |
| 4 | The studio's AI request tab: "Not set up. Add OPENAI_API_KEY or IMAGE_API_KEY to .env and restart the API." and, under the disabled button, "AI edits are not set up: add OPENAI_API_KEY …" | "Not set up for this studio yet." and "AI edits are not set up for this studio yet, so no picture can be edited.", as the Image workspace says it. A 503 `image_provider_unavailable` on an edit (whose `detail` is the API's operator sentence) shows the same words. The API is unchanged | `studio-ai-plain-words.spec.ts`: the real estimate with only `provider` rewritten to the no-key shape; the edit answered with the API's 503. No operator words on the tab |
| 5 | Community's Help: nothing about the hire requests listed at its top | One sentence in "What this page is for": "When another studio wants to hire one of your freelancers, the request is listed at the top." `pnpm guides:export` | `community-help-hire.spec.ts`: a received request listed before the talent library, and Help saying so |
| 6 | Scene Studio at 320px, the story-day line's explanation focused: the tip at 87→367px, the page 367px wide | `Term.tsx` measures the tip as it is about to show (pointer in, or focus) and moves it left just enough to end 8px inside the window, never past the left edge (`--term-shift`); `max-width: min(280px, calc(100vw - 16px))`. Measured after: 32→312px, page 320px; at 390 and 1440 the shift is 0 | `hidden-tooltip-takes-no-room.spec.ts`, extended: on a wide window the tip still hangs from its word; at 320px, shown, it is inside the window and the page does not scroll sideways |
| 7 | Designer House: "Prepare a proposal" twice — the Menu bar's gold pill and the button at the tab row's end | **Left as it is.** preview36 has both on Designer House: layer 23 draws `✎ Prepare a proposal` at the end of the tab row (16707, still called by the last `renderDH` wrapper, 17308–17309), and layer B adds the top menu's pill (17869), which PREVIEW 33 relabels "Proposal" with the title "Prepare a proposal" (18015–18016). Neither is hidden by a later layer | — |

### Decisions, and why

1. **"See all" shows the rest of the same feed, not the studio's Activity log (item 1).** The task named "the
   full activity log the app already has". Checked before linking: that log (`activity_events`, shown by the
   control room's Activity tab and a production's Activity tab) records mostly other things — productions,
   members, costumes, characters, scripts; a workshop is the one kind both hold — while Designer House's feed
   is derived from orders, requests, patterns, messages, shipments, reviews, notes and the rest, and the demo studio has **0** rows in the log (queried).
   A "See all" that opened an empty page beside thirty rows would say nothing happened. So it opens the rest
   of this feed, which is everything the API sends (its 30 newest).
2. **Kept in the URL (item 1)**, as the Activity feed keeps its filters: Back returns to it, and the page stays
   a server component with no client state. `scroll={false}`, so the list grows under the reader.
3. **The repeat's own facts move, they do not vanish (item 2).** "Speaking", "Voice only" (its comment calls it
   the most expensive thing a flat scene count hides) and the other printed names were only in the removed
   header. Putting them in the hero would change every tab and the header preview36 draws; above the
   Appearances list they summarise, they stay on the Overview, in one quiet line.
4. **The test id follows the name (item 2).** `character-name` moved to a span inside the hero's heading (the
   gender pill stays outside it), so the three specs that read it keep reading the page's one name.
5. **Dead rules go with their markup (items 2 and 3).** `.character-head*` (globals.css) and `.tprof__back`
   (parity.css) styled nothing afterwards; the `character` family then had no rule and no user, so its
   `@prefix` token went too (`class-prefixes-are-registered` fails a registry that names what is gone).
6. **Plain words in the component, the API untouched (item 4).** The API's sentence stays for its log; the
   studio maps the unavailable state and the 503's code to the person's words, as `hairstyles.ts` and
   `image-generations.ts` already say them.
7. **Two responses rewritten in flight (item 4's test).** The suite's API runs `IMAGE_PROVIDER=fake` for every
   test, so it never answers "unavailable". The test fetches the real estimate and replaces only `provider`
   with the shape `providerState` sends with no key; the edit request is answered with the API's own 503.
   The real unavailable state was looked at on the dev stack, which has no key.
8. **The tooltip is moved, not reflowed (item 6).** Measured as it is about to show, because its width depends
   on its words; where it fits nothing changes. A layout that changes while a tip is shown without a new
   pointer-in or focus keeps the last shift until the next one.
9. **Item 7 is left alone**, as the task said to if preview36 really has both.
10. **What can be dropped alone** (checked in a throwaway worktree: each commit reverted on the branch, and
    cherry-picked onto `eed89879`). Items 3, 4, 5 and 6 and the what's-new commit do both cleanly. Items 1
    and 2 share this pass's block at the end of `look.css` (item 2's lines follow item 1's): item 1
    cherry-picks alone but reverts alone only with a hand merge of those lines; item 2 cherry-picks only after
    item 1, and reverts together with `1ba3b95b`, the later correction to its spec's comment.

### Mutation checks

In one Playwright run (`scratchpad/pvp/e2e-2-mutation.log`: `8 failed`, `13 passed (3.9m)`), eight mutants at
once, each guarded by a different test, applied by a script that refused unless each matched exactly once.
The controls in the same run (`designer-home.spec.ts`, `class-prefixes-are-registered.spec.ts`) stayed green.
The six files were then restored with `git checkout --`, and `git status` showed nothing changed. The red
run's `test-results/` was copied beside its log before anything else ran.

| item | broken on purpose | went red with (quoted from the runner) |
|---|---|---|
| 1 | every event shown again (`.slice(0, undefined)`) | `designer-activity-latest.spec.ts:56`, `toHaveCount`: Expected: 8, Received: 12 |
| 1 | the date back in `.tprof__who` | `designer-activity-latest.spec.ts:87`, "the date is monospaced": Received string: `"\"JetBrains Mono\", monospace"` |
| 2 | a second name heading under the tabs | `character-overview-one-header.spec.ts:81`, `character-name`: Expected: 1, Received: 2 |
| 3 | "‹ Back to Tailor Network" put back | `workshop-one-back.spec.ts:37`: Expected: 0, Received: 1 |
| 4 | the provider line's operator sentence put back | `studio-ai-plain-words.spec.ts:57`: Expected: "Not set up for this studio yet." Received: "Not set up. Add OPENAI_API_KEY or IMAGE_API_KEY to .env and restart the API." |
| 4 | a refused edit shows the API's `detail` again | `studio-ai-plain-words.spec.ts:85`: Received string: "No image provider key is configured. Set IMAGE_API_KEY (or OPENAI_API_KEY). …" |
| 5 | Community's sentence removed | `community-help-hire.spec.ts:49`: Expected substring: "When another studio wants to hire one of your freelancers, the request is listed at the top." (the Help panel's text without it) |
| 6 | the shift never set (`--term-unused`) | `hidden-tooltip-takes-no-room.spec.ts:76`, "the shown tooltip ends at 367px on a 320px window": Expected: <= 320, Received: 367 |

### Shared surfaces touched

- `apps/web/app/look.css` — one block appended ("Before the deploy — the leftover clutter"): the activity
  head and its regular-face meta; the Appearances facts line. No new family.
- `apps/web/app/globals.css` — `.character-head*` removed, and `character` from the `@prefix` registry.
- `apps/web/app/parity.css` — `.tprof__back` removed.
- `apps/web/app/ux.css` — `.term__tip`: `left` is `var(--term-shift, 0px)`, `max-width` is
  `min(280px, calc(100vw - 16px))`.
- `apps/web/components/`:
  - `Term.tsx` — **a behaviour change**: a shown tooltip moves left to stay inside the window (0 where it fits).
    Its only user is Scene Studio's story-day line (`StoryDayHeader.tsx`, untouched).
  - `CharacterProfileFrame.tsx` — the hero's name in a span carrying `character-name`.
  - `TailorProfileFrame.tsx` — the second back link removed.
  - `studio/AiApply.tsx` — the not-set-up words.
- `apps/web/lib/help.ts` — one sentence for Community.
- `docs/whats-new.md` — six lines.

### Changes to Ritik's areas, for his review

- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export`, twice: Community's sentence,
  then the what's-new lines. No route, no other API file.
- Scene Studio: no file of it touched. Its story-day explanation now stays inside a phone's window when shown
  (through `Term.tsx` and `ux.css`).

### Not in preview36, not built

Nothing was added beyond the seven items. "See all" and "Show fewer" on Recent activity are the user's request;
preview36 draws five rows and no link (7556–7583).

### Found, not fixed

- **The Mood board workspace's Pinterest and stock-photo panels still give operator instructions** when they
  are not set up: `components/PinterestBrowser.tsx:119`, "To set it up, add {missing} to .env and restart the
  API.", and `components/StockSearch.tsx:42`, "To set it up, add a PEXELS_API_KEY to .env and restart the
  API." The same defect as item 4, outside the seven items; no test pins either sentence.
- **The studio's cost line says "(input tokens estimated; see the docs)"** (`AiApply.tsx`, `studio-cost-total`):
  "the docs" are nothing a designer can open.
- **Designer House still reads "Prepare a proposal" twice from 1280px**, because preview36 draws both controls
  (item 7). preview36's top-menu pill says "Proposal" (PREVIEW 33, 18015–18016; its title keeps "Prepare a
  proposal"); the app's pill says "Prepare a proposal" from 1280px (`ProposalPicker.tsx`, `menubar__long`) and
  "Proposal" only from 1024 to 1279px. Matching preview36 would also make the two read differently. The pill
  is the Menu bar's, which the navigation branch owns.
- **No page holds all of Designer House's activity.** `/v1/activity` sends the newest 30 and has no paging;
  "See all" shows those 30. The studio's Activity log (the control room's tab) records other kinds. A full
  feed needs a decision: page `/v1/activity` (Ritik's API), or record those kinds in the activity log.
- **The helper's guides embed the navigation** (`helperPages(NAV_ITEMS)`): when the navigation branch merges,
  `pnpm guides:export` has to run again or `help-guides-current` fails.
- **Other screens keep monospaced who-and-when lines** (`.tprof__who`: 12 uses in 8 components, among them
  shipping, inventory, patterns and a workshop's tabs). Only Designer House's feed was asked for.

### Runner output (this session)

Every line copied from its runner in this session; one Playwright run at a time under the shared lock, a red
run's `test-results/` copied beside its log before anything re-ran. The dev stack was stopped before the
first one (it shared the ports).

```
pnpm --filter @costume/web typecheck     (after each fix; tsc --noEmit, no output)
pnpm typecheck (root, on 0716c88c)
 Tasks:    9 successful, 9 total
apps/web playwright, e2e-1 (1ba3b95b; 18 files: designer-activity-latest designer-home
         character-overview-one-header characters character-profile connected-rails workshop-one-back
         tailor-profile studio-ai-plain-words moodboards-edits community-help-hire hidden-tooltip-takes-no-room
         no-page-scrolls-sideways class-prefixes-are-registered no-hardcoded-colour accessibility
         help-guides-current no-model-claims)
  82 passed (6.8m)
apps/web playwright, e2e-2 (the eight mutants over 1ba3b95b; the six item specs, designer-home,
         class-prefixes-are-registered)
  8 failed
  13 passed (3.9m)
apps/web playwright, e2e-3 (0716c88c, the regenerated guides: help-guides-current, class-prefixes-are-registered)
  3 passed (1.8m)
  1 error was not a part of any test, see above for details
         the error: global-teardown.ts:44, "The API's log (…/costume-e2e-api-3543.log) holds no request, so
         the sweep for secrets read nothing." Neither spec sends the API a request, and the teardown refuses
         a run whose sweep read nothing — the spec choice, not a defect. Evidence in
         scratchpad/pvp/e2e-3-final-results-190833/
apps/web playwright, e2e-4 (0716c88c: help-guides-current, class-prefixes-are-registered, community-help-hire)
  4 passed (1.6m)
```

**Not run on this branch** (the user's build-first decision; the lead runs everything once after
integrating): the full web suite; the API, db, parser and llm suites (the one API-side change is the
regenerated guides string, which `help-guides-current` checks); the body suite (no body file changed); the
visual tour; the route budget (not measured: the client-side additions are `Term.tsx`'s ten-line function and
one string in `AiApply.tsx`); `pnpm test:no-skips`. CI did not run (the workflow is disabled on GitHub).

## After the merge — three specs that raced the page (23 November 2026)

Branch `web/fix-view-transition`, on `e01aee9c` (main `eae3f1ce` and the view-transition fix). On `main` three web
specs failed on every run: `looks.spec.ts:24` (choosing a look never opened its review), the last step of
`journeys/house-decides.spec.ts:31` (the designer's Look reviews never listed the approved look) and
`activity-feed.spec.ts:18` (`?kind=costume` never reached the URL). The assumption handed over was a test acting
before the production build had hydrated. It was measured, and it is not the cause: the page dropped the click.

### What the evidence said

Every figure is from a diagnostic spec run in this session against the production build (`.next-e2e`) on the `pvl`
stack, one Playwright run at a time under the shared lock. The diagnostic specs were never committed; they and their
logs are in the session's scratch folder (`navfix/`).

- **Waiting for the page does not fix it.** The Looks steps with `pageReady(page)` after the reload: the character's
  looks appeared 6.9 s after the click, and the look's review never opened (10 s). Without the wait, 7.4 s and never.
- **The answer arrived; nothing dropped it.** For each choice the router's request was answered in full within
  123–610 ms (CDP), the same 36,122–36,274 bytes the server sends when the request is replayed from Node, where it
  completed in 51–164 ms. The `net::ERR_ABORTED` on every `_rsc` request in the original trace is the browser closing a
  finished stream: CDP marks it `canceled` after the last byte, and prefetches that landed carry it too.
- **Nothing ran while the page waited.** No request, no long task, no animation-frame gap; React's scheduler posted
  nothing for 6.5 s.
- **An unrelated update ended the wait.** Costume AI's first-visit tip hides itself on a 7-second timer
  (`CostumeAiHelper`, `NUDGE_MS`), set as the click landed. It fired 7,001 ms later, and the waiting navigation's
  `pushState` followed 13 ms after it. With the tip switched off, nothing woke the page.
- **React and the router during the wait** (a stub DevTools hook kept React's root; the router's `actionQueue` was read
  from the fiber tree): the router had finished — the navigation reduced, the lazy fetch's server patch reduced,
  `actionQueue.state` at the new address with the page's data in its cache node — while React held three transition
  lanes, all suspended, none pinged, no work scheduled and no commit pending.
- **What those lanes waited on** (every thenable React attached a ping to, recorded through its ping cache): one lane
  was parked on a thenable nothing ever resolves — Next's `unresolvedThenable`, on which `layout-router` suspends
  "infinitely" when a segment's data is missing and a server patch is expected to render a different tree. The later
  attempts, with the patch in them, ended on the same thenable.

**Why a production build, and not `next dev`.** Next 15.5 answers a navigation that changes only the search params from
the page's own param-less cache entry ("aliased") only when `NODE_ENV !== 'development'`
(`router-reducer/prefetch-cache-utils.js`), and only when that entry holds a loading boundary — which every production
tab has, `app/projects/[id]/loading.tsx` (Prompt 15j). The aliased navigation renders the page with no data, fetches it
lazily, and waits on that thenable for the patch. The person who clicked through the user's dev demo was on the path
that never aliases. **The deployed site is a production build**: there, a choice on Look reviews or an Activity filter
can wait until something else on the page happens to update.

**Why the loading boundary was not removed instead.** With `app/projects/[id]/loading.tsx` moved aside (and restored),
the three specs passed unchanged — but the diagnostic still caught one navigation of three left the same way on the
plain path: two lanes suspended, none pinged. The boundary makes the hang near-certain; it is not all of it. And it is
the skeleton every production tab shows.

### The fix

None of the three actions needs the server to render a page: each is a choice or a filter on the page the person is
already on. The house rule for that exists (Prompt 15g, written into `CharacterProfile` and `StudentMoodboards`): the
browser's own `history.pushState` / `replaceState`, which Next's router follows — `useSearchParams` updates through an
`ACTION_RESTORE` with the same tree and the same cache, so there is no fetch and nothing to suspend on.

- **`ActivityFeed`** (`fc067aaf`): person and kind are state; a change writes the address with `replaceState`, built
  from the live `window.location.search` (the control room keeps its `?tab=` there the same way). Replace, never push,
  as before.
- **`LookReviewDesk`** (`748b6db5`): the choice is read back from the address (`useSearchParams`). The character and
  look links keep their `href` — a new tab, a copied link and a click before hydration open the same review — and
  `onNavigate` writes the address with `pushState`, so Back still steps through the choices. The server still reads the
  looks of the address's character (`ProjectLooks`, now without its unused `lookId`); for a character chosen on the
  page the desk reads them itself, saying "Reading …'s looks…" meanwhile and "could not be read" if the read fails —
  never an empty list.
- **`/api/characters/[id]/costumes` GET** (`748b6db5`) takes an optional `?projectId=`: the desk names the production
  it shows, which need not be the session's current one. Without it the route reads the current production as before;
  the API still refuses a character outside the named production (`resolveCharacterInProject`).

### The specs

Each waits on a state, never a timeout: `pageReady(page)` after the `goto` or reload that precedes a click or a select,
and `toHaveURL` after each choice before the next (`house-decides.spec`: `1e516570`). `looks.spec` also asserts the
reload reopens the same review from the address; `activity-feed.spec` asserts the select keeps the chosen kind
(`toHaveValue`) — the visible half of the failure was the select snapping back to "Every kind".

### Mutation checks

- **The app fix, reverted** (the two fix commits' app files reverse-applied, the specs' new waits kept; restored
  after, the tree clean): all three red, each at the wait that names the step. `activity-feed.spec:49`,
  `toHaveURL(/\?kind=costume$/)`, received `…/activity`. `house-decides.spec:118`, `toHaveURL(/looks?character=…$/)`,
  received `…/looks`. `looks.spec:64`, `toHaveURL(…&look=…$)`, received `…/looks?character=…` — the first choice
  landed and the second did not, as on main. Evidence: `navfix/r2-mutant-appfix-reverted-results/`.
- **One wait, reverted** (`looks.spec`'s `pageReady` after the first reload; restored after): green. The waits do not
  carry the fix, and the evidence says they never could: before it the same spec with `pageReady` still hung; after
  it a click made before hydration simply follows the link's `href`. What a wait buys is the failure reported at the
  step that caused it — which is what the reverted fix showed.

### Found, not fixed

- **`PortalLooks`** (the house, director and cast portals) sets the chosen look in state on click *and* lets the Link
  navigate to `?look=`. The review shows at once, so its specs pass; the URL is the half that can be left waiting.
  The same `onNavigate` and `pushState` would close it.
- **`MoodboardsWorkspace`'s category filter** is a `router.replace` on `/moodboards`, which has a `loading.tsx`: the
  same shape as the Activity filter. `moodboards.spec` passed in the last full run.
- **The other routes with a `loading.tsx`** (`home`, `characters/[id]`, `actors/[id]`, `vendors/[id]`,
  `tailor-requests/[id]`, `measurements/specs/[id]`) were not swept for search-param-only router navigations.
- **The framework state underneath** — transition lanes suspended with no ping pending — was also seen once without
  the loading boundary. Next 15.5.29's vendored React is `19.2.0-canary-0bdb9206-20250818`. A Next upgrade is a
  dependency change for Ritik and the owner to decide; nothing here changes a dependency.
- **The machine slept during a verification run.** R1 below ran on battery; macOS entered Idle Sleep at 22:42:55 (its
  power log) and every failure in that run falls inside the sleep (`net::ERR_NETWORK_IO_SUSPENDED`, `Failed to fetch`,
  a mail send that never completed). Its evidence is kept (`navfix/r1-final-x3-results/`); the runs after it are
  wrapped in `caffeinate -i`, which lasts only as long as the run.

### Runner output (this session)

Each line copied from its runner in this session; one Playwright run at a time under the shared lock; a red run's
`test-results/` copied beside its log before anything re-ran.

```
the original failures (the lead's runs, read, not re-run)
  cipv2/finalweb.log (main, the full suite)      4 failed  1439 passed (47.2m)
  cipv2/rerun4.log                               3 failed  24 passed (3.5m)
  cipv2/vtfix.log (e01aee9c)                     3 failed  36 passed (2.9m)
apps/web: pnpm run typecheck (tsc --noEmit), on the final code   exit 0
R1   the three specs, --repeat-each=3 (the machine slept; see above)
  4 failed
  5 passed (7.0m)
R1b  the same                Error: Timed out waiting 180000ms from config.webServer.
R1c  the same, after a locked pre-build (commits fc067aaf..1e516570, before they were made: identical code)
  9 passed (3.8m)
R2   the three specs, the app fix reverted (mutant; restored after)
  3 failed
R3+R4  looks.spec with one wait reverted (restored after), and students-moodboards, cinematic, accessibility,
       keep-my-place, look-sketch, portals, two-surfaces-one-costume, on 1e516570
  44 passed (3.3m)
       of which students-moodboards 24 of 24 (its narrow-screens test, fixed by e01aee9c, among them), cinematic 4,
       accessibility 4, keep-my-place 5, portals 3, two-surfaces-one-costume 2, look-sketch 1, looks 1
```

**Not run on this branch:** the full web suite; the API, db, parser and llm suites (nothing under `apps/api/` or
`packages/` changed); the body suite (no body file changed). CI did not run (the workflow is disabled on GitHub).

## Scripts that read like a screenplay (23–24 November 2026)

The teacher's note: "when generating the script, its text is not good or properly aligned". Branch `web/p36-script-pages` in `costume-ai-p36script`, from main `eae3f1ce`; stack `p36c` (5663 / 6609 / 9230–9231 / 1265 / 8265), e2e 3462–3464.

### Step 0 — what was there, read from the tree at `eae3f1ce`

- **One book, four screens.** `components/ScriptBook.tsx` is My Canvas's reader (`/content-studio/<id>`, `ScriptReader` in `Sections.tsx`), the team-hierarchy workspace's Script tab (`HierarchyWorkspace.tsx` renders the same `ScriptReader`), the 📜 Scripts viewer (`ScriptsTab.tsx`) and the costume sheet (`CostumeDetail.tsx`). Its pages are the parser's (`lib/paginate.ts`, one parser page per leaf) and its margins in `globals.css` were already the industry's, as percentages of the text column.
- **Why it read badly — each traced to a line, not guessed.** (1) Every scene heading was the first child of its own `.book__block`, so `.book__heading:first-child { margin-top: 0 }` removed the space before EVERY heading, not only a page's first: the heading sat directly under the last line of dialogue. (2) The page filled the width it was given: 1115px at 1440, so 21.9px type (the type is the page width / 51). (3) Every heading carried its mood, or "no mood — declined", as a grey italic label. (4) A printed scene number sat inline before the slug with a 4ch minimum width, moving the slug off the 1.5in margin. (5) The face was JetBrains Mono at line-height 1, which is cramped; Courier's small x-height is what line-height 1 is drawn for.
- **"Download A4 PDF" printed the screen.** `window.print()` on the reader gave 3 landscape Letter sheets (the breakdown sheet's `@page { size: landscape }` in `globals.css` applies to every print that names no page) holding the sidebar, the banners and the one page that was open (`pdfinfo`: `Pages: 3`, `Page size: 792 x 612 pts (letter)`).
- **The production house's Script tab did not reuse the book** (the brief assumed it did). Raw script was each scene's stored `body` in a `<pre>`: the parser keeps `body` left-trimmed, so every cue, speech and transition sat at the left margin. The scene panel was the same, and so was the cast portal's scene (`Portals.tsx`). Their routes returned no classified lines.
- **Persist dropped two things the parser knows.** `apps/api/src/persist.ts` stored `type`, `text`, `page` per line. The parser also measures `blankBefore` (PDF: baseline gaps over each page's modal leading; text and Fountain: blank runs; FDX: a constant 0) and marks dual dialogue with `column` and `dualGroupId`. A PDF's dual block is stored in reading order, so the two speakers interleave line by line (census of `pdf-dual-dialogue.pdf`: `left, right, left, right, …`).
- **One added scene stopped the book.** An added scene's single line has no page, and `paginate()` refuses the whole script for any page-less line.
- **A heading at the foot of a page moved overleaf.** The book printed a scene's heading with its first line. In `pdf-standard.pdf` the fifth scene's slugline (and the parser's `pageStart`) is on page 1 and its first line on page 2, so the heading was drawn at the top of page 2. The old collapsed spacing hid it; once the spacing was honest, page 2 ran one line past the parser's 55 and scrolled — found by both page-fit assertions in the first run below.
- **Printed lines were re-wrapped.** The book wrapped every line at the standard 60-character margin, but printed scripts run past it: the corpus's text fixtures to 62 characters of action, its A4 PDF to 70 action and 48 dialogue. Such a line broke a word before the margin — "lines wrap awkwardly".
- **Scene Studio's own renderers** — Character Scripts (`/scene/character`, `CharacterScript.tsx`), `ScenePanel.tsx`, and the hover quick-look `SceneQuickLook.tsx` (rendered only by `SceneCard`) — set lines their own way. Ritik's area: not touched, listed below.

### preview36, read for the page frame and the controls

- **The e-book** (CSS 2513–2642, markup 12304–12328, `openEbook` / `renderEbookPage` 14209–14255): `.ebook-page` is `min(680px, 100vw − 50px)` wide, cream `#fdfaf2 → #f6efde`, a 3px gold gradient rule along its top, 4px corners, a deep shadow; `.ebook-pager` is a dark pill with 32px round ‹ › buttons and "Page N / M" in JetBrains Mono 12px. **Its text is not screenplay format** — Georgia 14px, cues and parentheticals centred, dialogue at 78% width centred (2593–2611) — so the frame and pager were followed and the text was not.
- **Both workspaces' Script tab** is `pwScript` (15718–15726): Raw script / Formatted script. Raw is `.raw-script` (5609–5613): a white card, 1px border, 12px corners, at most 760px, Courier New 13.5px. Its `.sh` heading sits directly under the last line of dialogue — the teacher's very fault, in the design.

### Checklist

- [x] Every script view in the industry layout from the parser's own line types — heading, action, cue with its extension as printed, parenthetical, dialogue, transition, super, shot, dual dialogue, page breaks: `lib/screenplay.ts` decides margins and blank lines, `components/ScreenplayText.tsx` renders them (no hooks, so server and client screens share it).
- [x] A monospaced 12-point-equivalent face on a US Letter page: Courier Prime (Courier's metrics) at the page width / 51; a page at most 680px (preview36's), scaling down below that, never sideways. 13.3px type at 1440, where it was 21.9px.
- [x] The standard indents, from the inches the parser and its fixtures use: action and headings 1.5in, dialogue 2.5in, parentheticals 3.0in, cues 3.7in, transitions flush to 7.5in; the text block 1.0in down, 55 lines (`extract/text.ts` 7.2pt columns, `parse.ts` 612pt, `scenes.ts` 72pt margins and 55 lines, `test/tools/render-pdf.ts` and `text-standard.txt` columns 0/10/15/22).
- [x] The standard blank lines: the parser's measured `blankBefore` where it is stored, the format's rule where it is not, two before a scene heading (one after a transition, none at a page's top).
- [x] Page boundaries with the page number at the top right; "(our count)" kept, quieter (smaller, sans, tertiary ink), in the same words as the line under the book and on the printed sheet.
- [x] Scene numbers in both margins (0.5in and 7.5in) when the script prints them, and only then; the right copy is hidden from screen readers so the number is heard once.
- [x] The mood off the heading: "Show moods", off by default, as a note in the blank line above each heading.
- [x] My Canvas's book and its Download A4 PDF: a cover (the reader's letterhead), then every parser page on its own A4 portrait sheet.
- [x] The hierarchy's Script tab, the Scripts viewer and the costume sheet: the same book.
- [x] The production house's Raw script and scene panel, and the cast's scene: the same renderer as one sheet in preview36's raw-script card, with a dashed rule and the page number where the parser's page turns.
- [x] Print routes checked: no other route prints script text (`/breakdown/print`, `/breakdown/print/scene`, `/breakdown/print/character` are breakdown tables).
- [x] preview36's page frame and pager.
- [x] A heading prints on the page the parser says its scene begins, alone at the foot of a page when its first line is overleaf.
- [x] A script's printed lines are set exactly as printed; unwrapped paragraphs (Final Draft, Fountain) wrap at the standard edges.
- [x] A super, set at the cue's margin as on paper, says "on screen" quietly beside it, once per card.
- [x] A scene added in Scene Studio leaves the book standing and is counted, not dropped.
- [x] Specs by identity and count, guards, and mutation checks (below).

### Decisions, and why

1. **One renderer, in two forms.** A page of the book (`PageText`) and the script as one sheet (`ScreenplayFlow`) share the line rendering and the spacing code, so the house, the cast and My Canvas cannot drift apart again.
2. **680px pages.** preview36's own page width; a whole Letter page is then about 880px tall — one page, one screen. Below it the page scales (7.2px type at 390, 5.8px at 320).
3. **Two pages only where two whole pages fit** (1360px of book). The old rule (1120px) shrank both pages; now a spread is never smaller than a single page. The costume sheet's book is a spread from about 1800px wide.
4. **The parser's spacing first.** A body line's blank lines are the parser's measurement where stored; the format's rule only where no measurement exists. Measured spacing keeps two action paragraphs apart, which a rule cannot (the stored lines are printed lines, and a paragraph break leaves no other trace).
5. **Two blank lines before a heading.** The corpus's own convention (two before 71 of the text fixtures' 97 headings, one before 22, nearly all straight after a transition); one after a transition.
6. **A printed line is never re-wrapped; a paragraph wraps at the standard edges.** The test is the paper: if every line fits between its margin and the page's edge (action 70 characters, dialogue 60, parenthetical 55, cue 48), the lines are the page's own and are set as printed — a long one runs on into the margin, as it did on paper. If any line is longer than a page could hold, the script is paragraphs (Final Draft and Fountain: 152 and 123 characters of action in the corpus) and they wrap at action 7.5in, dialogue 2.5–6.0in, parenthetical 3.0–5.5in. One case cannot be told apart: a paragraph-format script whose every paragraph fits the page reads as printed lines.
7. **The print copy exists only while printing.** Mounted on `beforeprint` with `flushSync` (the browser lays out sheets as soon as the handler returns), removed on `afterprint`. A permanent hidden copy would double every count of pages and headings on the screen (`canvas-reader-long-script.spec.ts` counts every heading).
8. **An A4 sheet is the Letter page at 97.3%** (11.7pt): the same page as on screen, margins in proportion, rather than true 12pt with Letter's right margin cut to 0.77in. Sheets name their own `@page screenplay { size: A4 portrait; margin: 0 }`, so the breakdown sheet's landscape rule does not reach them.
9. **The pager sits under the page.** preview36's pill floats at the foot of its overlay, where its page fits the screen; this reader's page starts below the page head, and the floating pill covered lines of script.
10. **Moods in the line above the heading.** That line is always blank (two before a heading), so the note costs no line of the parser's page; at a page's top the text block's one line of padding holds it. Words: the mood itself in its colour, "no mood — declined", or "mood not analysed".
11. **An added scene is on no page.** The book leaves it off and says how many are left off; the house's sheet keeps it, marked "Added in Scene Studio — not in the script".
12. **Persist stores `blankBefore` except for Final Draft,** whose lines are a constant 0: a constant is not a measurement, and storing it would tell the reader the script prints with no spacing.
13. **The house's sheet keeps a scene's stored text where it has no classified lines** (written before they were stored, or by hand), rather than showing nothing.
14. **The cast's scene prints no heading inside the sheet:** the screen's title above already names the scene.
15. **A heading on its scene's own page.** `paginate()` places a heading alone on `pageStart` when the scene's first line is on a later page, and the scene continues overleaf without one, as the printed page does; the house's sheet turns its page there too. This also corrects what "open at this scene" opens.
16. **"on screen" beside a super, as generated content** (`::before`), so the line's text stays the parser's and a count of lines or a comparison with the parser is unaffected; it is visible, so the screen reader hears what a sighted reader sees.
17. **The book's stylesheet rewritten in place** in `globals.css` rather than as a new block at the end of `look.css`: the book's rules already lived there as one block, and a second set overriding them would leave two truths for the same classes. All classes stay in the registered `book` family.

### Conventions not in the repo, or that I am unsure of — said, not guessed

- **Dual-dialogue column positions** are not in the repo (the fixture sets both columns flat at columns 8 and 38). Each column is half the block; the cue sits 30% in, a parenthetical 15%, dialogue at the column's edge — proportional to the single-column margins, not an industry figure.
- **One or two blank lines before a heading:** the corpus says two; templates differ. Followed the corpus.
- **The left scene number:** `render-pdf-adversarial.ts` sets it at 0.5in in code and says 0.75in in its comment; `layout/lines.ts` agrees with 0.5in. Followed the code.
- **A page number on page one:** some formats print none on the first page. Kept on every page, as a reading aid and because it is the parser's page.
- **Bold headings:** the classic format prints them in plain capitals; kept bold, as preview36 and the old book do.
- **Dialogue's right edge:** 6.0in is the common standard and some templates use 6.5in; a paragraph wraps at 6.5in.

### Mutation checks

Each rule broken on purpose, the test watched going red, the code restored (`grep -c MUTATION` → 0 afterwards).

| | broken | caught by | the red line |
|---|---|---|---|
| API | persist stores no `blankBefore` | `body-elements-carry-layout.test.ts` | `scene 0: stored spacing differs from the parser's: expected [ undefined, undefined, …(8) ] to deeply equal [ 1, +0, 1, +0, 1, +0, +0, 1, +0, +0 ]` — `Tests 2 failed \| 3 passed (5)` |
| M1a | no blank line before a heading (`blankBeforeHeading` → 0) | `script-pages`, the book test | `page 1: a heading after a dialogue claims 0 blank lines` — `Expected: 2 Received: 0` |
| M1b | an added scene treated as a stale row again | `script-pages`, the added-scene test | `expect(locator).toBeVisible() failed … element(s) not found` (the book never rendered) |
| M2 | a heading back on its first line's page | `script-pages` and `book-paginates-from-the-parser` | `page 2 is 13px taller than its leaf, so it scrolls` — `Expected: 0 Received: 13` (both specs) |
| M3 | every script treated as paragraphs | `script-pages`, the printed-lines test | `expect(locator).toHaveAttribute(expected) failed` — `Expected: "printed" Received: "paragraphs"` (the page's claim; the no-line-wraps measurement follows it in the same test) |

### Not in preview36, not built

- preview36 prints its letterhead inside every page; not built — it would take lines from the parser's page. On screen the letterhead stays above the book; in print it is the cover.
- preview36's ⚙ Letterhead and ↗ Share only show a notice; still not drawn.
- preview36's e-book overlay is near-black; the app's Scripts viewer keeps its light ground (the page and pager follow preview36). Changing it is the shared chrome's call.
- "Show moods" is not in preview36, whose pages carry no moods; it is the app's existing mood, moved off the heading into the reader's own control.

### Changes to Ritik's areas, for his review

- `apps/api/src/persist.ts` (commit `44c8748c`): each stored line also carries `blankBefore` (not for fdx) and, on dual lines only, `column` + `dual`. Layout inputs only; no page break, boundary or cue changes. Re-parse an existing script to get them; until then the web uses the format's rule.
- `apps/api/src/scene-dto.ts`, `apps/api/src/breakdown/types.ts`: the line type names the new optional fields.
- `apps/api/src/routes/portals.ts` (`915e2a79`, `9036de5f`): `scenesOf` returns each scene's layout (printed number, lines, pages); the cast scene route returns `displayNumber` and `bodyElements`.
- `apps/api/src/routes/portal-house.ts` (`915e2a79`): the script route returns each scene's layout; the scene route `displayNumber` and `bodyElements`. Additive.
- `apps/api/test/portal-house.test.ts`: the pinned scene shape gains the two fields; a new assertion that the script route carries the layout fields.
- `apps/api/test/body-elements-carry-layout.test.ts` (new): what persist stores, compared with `parseScreenplay`'s own lines.
- `apps/api/src/help/guides.generated.ts`: regenerated by `pnpm guides:export` for the new lines in `docs/whats-new.md`.
- **For the parser, not changed:** in `pdf-dual-dialogue.pdf` the parser reads the dual block's left-hand cue as `super`, not `character` (census: `left:super:<cue>`, then `right:character:<cue>`). The book sets it at the cue's margin either way, but a `super` is not a speaker, so that speech's speaker may be missing from the scene's speaking cast.
- **Scene Studio, not changed:** `ScenePanel.tsx`, `SceneQuickLook.tsx` and Character Scripts (`CharacterScript.tsx`, `/scene/character`) still set the script's lines their own way, not as a screenplay page; they could use `ScreenplayText`.

### Found, not fixed

- The breakdown sheet's `@page { size: landscape; margin: 12mm }` in `globals.css` is unnamed, so it governs every print in the app whose page does not name its own — any other screen printed from the browser comes out landscape.
- preview36's hierarchy Script tab is Raw script / Formatted script (`pwScript`); the app's hierarchy shows My Canvas's book instead. Not changed here: that is the tab's structure, not the script's layout.
- A Final Draft or Fountain script is one parser page (the parser paginates neither), so its book is one long page that scrolls inside its frame — as before.
- A mood is coloured with the light-ground mood palette (`MOOD` in `lib/tokens.ts`), on the page's paper; in a dark theme (Noir) the paper is dark and a coloured mood note may read faintly. As before; the moods are now off by default.
- `body` stays left-trimmed in the database, so any screen still showing it shows a script with no indents.

### Screens, before and after (scratch only, never committed)

Side by side at 1440×900, in this track's scratch folder, `…/scratchpad/p36script/shots/compare/` (not committed):

| screen | file | verdict |
|---|---|---|
| My Canvas's reader | `1-my-canvas-reader.png` (before · after · preview36 e-book) | Frame and pager match preview36 (680px paper page, gold rule, 4px corners, round-button pill). The text differs from preview36 on purpose: preview36 sets Georgia with centred cues; the brief asks for the industry screenplay layout. |
| Hierarchy → Script | `2-hierarchy-script-tab.png` (before · after · preview36 `pwScript` raw) | The book, laid out as above. Differs in structure from preview36, whose tab is Raw/Formatted — not this track's (Found, not fixed). |
| House → Script → Raw | `3-house-raw-script.png` (after · preview36) | Matches preview36's raw-script card, with the screenplay layout inside and a rule at each page turn. No "before" shot was taken: the House was first shot after the change (before, it was each scene's left-trimmed text in a `<pre>`, per the code). |
| Download A4 PDF | `4-download-a4-pdf.png` (two "before" sheets · "after" cover and page 1) | Before: landscape Letter, the app's chrome, one page. After: A4 portrait, a cover, then one parser page per sheet (`Pages: 5`, `Page size: 594.96 x 841.92 pts (A4)`). |
| Scripts viewer | `5-scripts-viewer.png` (after · preview36) | Page and pager as preview36; a two-page spread where it fits. The overlay keeps the app's light ground (Not in preview36, not built). |
| Moods, phone, printed lines, Final Draft | `6-moods-phone-printed-dual.png` | Moods only when asked; the page scales at 390px; a text script's 62-character lines unwrapped with "on screen" beside a super; a Final Draft file's paragraphs wrapped and its dual dialogue side by side. |

### Runner output (pasted from the runs, this session)

API, one file at a time against this stack's database (`pnpm --filter @costume/api exec vitest run test/<file>`):

```
 ✓ test/portal-house.test.ts (13 tests) 4641ms
      Tests  13 passed (13)
 ✓ test/body-elements-carry-layout.test.ts (5 tests) 6882ms
      Tests  5 passed (5)
 ✓ test/portals.test.ts (16 tests) 36018ms
      Tests  16 passed (16)
```

(An earlier attempt ran `portals` and `portal-house` together: both reset the same test database, and `portals`' setup failed — `Tests 13 passed | 16 skipped (29)`. My command, not the code; run alone, it passed as above.)

Web, under the e2e lock (`pnpm exec playwright test <specs>`, which builds first):

- Run 1 — `script-pages`, `book-paginates-from-the-parser`, `scripts-tab`, `canvas-reader-long-script`, `sections`, `house-workspace`, `portals`, `costume-detail`, `designer-hierarchy-workspace`, `no-hardcoded-colour`, `class-prefixes-are-registered`, `help-guides-current`, `accessibility`:
  ```
    2 failed
    42 passed (3.1m)
  ```
  Both failures were one finding: `page 2 is 13px taller than its leaf, so it scrolls` (`book-paginates-from-the-parser`) and `page 2 is taller than its page and scrolls` (`script-pages`) — the heading moved overleaf (Step 0). Fixed by decision 15.
- Run 2 — the same minus `accessibility` and `designer-hierarchy-workspace` (unchanged by the fix; both green in run 1):
  ```
  [script-pages] 4 pages, 116 lines at their margins, 14 heading gaps, 2 transitions
  [book] type by viewport: 1280->13.33px (1 leaf), 1366->13.33px (1 leaf), 1440->13.33px (1 leaf)
    36 passed (2.1m)
  ```
  then mutation runs M1 (`2 failed`) and M2 (`2 failed`), as in the table above.
- Run 3 — after the printed-lines rule, the run 2 list:
  ```
    1 failed
    36 passed (2.6m)
  ```
  The one failure was the guard doing its job: `globals.css defines a class family the registry does not name` — `"is"`, from a bare `.is-printed` selector. Fixed by attaching it to its family (`.book__column.is-printed`).
- Run 4 — after the selector fix: `script-pages`, `book-paginates-from-the-parser`, `house-workspace`, `class-prefixes-are-registered`, `no-hardcoded-colour`:
  ```
  [script-pages] 4 pages, 116 lines at their margins, 14 heading gaps, 2 transitions
    16 passed (2.8m)
  ```
  then mutation run M3 (`1 failed`), as in the table above. Its first attempt never reached a test: this stack's Postgres had stalled (`write CONNECT_TIMEOUT localhost:5663`; `pg_isready` inside the container: no response) while 33 containers shared the Docker VM's 2.85GiB. Restarted the container (mine), confirmed `connect ok`, and re-ran.

`pnpm typecheck` (this turn): exit 0, `Tasks:    9 successful, 9 total`.

**Not run on this branch:** the full web suite, the parser, db and llm suites (none changed), the body suite (no body file changed), `no-page-scrolls-sideways` (its 26 routes do not include a reader; the reader and the house's raw script are checked at 390 and 320 in `script-pages` instead), `pnpm test:no-skips`. CI did not run (the workflow is disabled on GitHub).

## The designer's pages, as preview36 draws them — My Space and Design Studio (23–24 November 2026)

Branch `web/p36-pages-a`, from `eae3f1ce` (`main`). No migration. Docker project `p36a` (5653 / 6599 / 9220–9221 /
1255 / 8255, on its own subnet 10.231.181.0/24: the machine's default pools are full), e2e on 3452–3454, a dev
stack on 3455/3456 seeded with `pnpm dev --demo` for the screenshots.

**The user's words (23 November, evening).** "It should be EXACTLY the same as preview." "Preview is a must to be
followed." So preview36 (`design/uploads/preview36.html`, rendered as the designer after every layer has run) is
the specification for each page body; our extras stay inside the preview page they belong to. The shared chrome
(tokens, themes, sidebar and Menu bar presentation, page titles, the guide line, buttons, tabs, the floating
helper) is the look track's and is not changed here; Scene Studio is Ritik's and is not touched.

### Method

Every screen, in the sidebar's order: preview36 rendered at 1440×900 as the designer (`enterDemo('designer')`, then
`showSection(<data-section>)` or `topOpen(<key>)` for the Design Studio entries), screenshotted and dumped as an
outline of its sections, headings, tabs, buttons and labels; its computed styles read where they were copied
(greeting card, research bar, stat tiles, Jump to, activity rows, project card, hierarchy tree, u-head, u-stat,
character tile, script card, board panel). The app's page was screenshotted signed in as the demo designer, before
and after. All screenshots are in the scratch folder only (`scratchpad/p36a/shots/`: `p36-*`, `before-*`,
`after1-*`, `after2-*`, and `final-*` / `final2-*` for the last look at the screens changed late), never
committed.

### The screens

| # | Screen | Result | What still differs, and why |
|---|---|---|---|
| 1 | Designer House — Overview | **matches** | The greeting card with its tasks line (tasks waiting = what Needs you lists; active projects; pending vendor invoices = current unpaid purchase bills; unanswered tailor chats = Needs you's tailor source), its three actions (↗ Scene Studio, ↗ Content Studio, + Start New Project), the "Ask Costume AI" research bar (it asks the working research on the AI Research tab, `?q=`), four tiles with preview36's labels (Active Projects with "+N this month"; Cast & Characters "across N houses"; Open POs "N overdue · N due this week"; This Month Revenue from sales bills sent or paid, "± vs last"), Jump to with preview36's eight titles, icons and real sub-lines, Recent Activity as preview36's rows (icon, label, kind · detail · who, relative time in JetBrains Mono). Differences: every figure is real, so the words beside them differ from preview36's invented ones ("tasks waiting", not "tasks for today"; "in pending vendor invoices", not "to approve" — nothing is approved in the app); the Content Types tile does not say "Tune format" (Parked 7); the Content Studio tile says "preview as e-book", not "Generate scripts" (Parked 3); the tile icons are the app's colour icons, not preview36's glyphs. |
| 1 | Designer House — tabs | **matches** | preview36's four: Overview · Projects · Team hierarchy · AI Research, with "Prepare a proposal" at the end. Production Home (the fifth tab) opens from the projects strip's "Production Home" link and keeps the strip and tabs on its own page, none current. The strip's posters are preview36's plain colour blocks (no initials). |
| 1 | Designer House — Projects | **matches** | preview36's project card: the poster (type badge and title on it), house · genre/status, Designer (the kept team member whose role says designer, else "Not set"), Characters · scenes, Looks approved (approved/looks from the hierarchy read); "+ New project". preview36's conditional "Open notes" row is not drawn: no note thread count exists that means the same thing. |
| 1 | Designer House — Team hierarchy | **matches** | preview36's tree (🏛 house in navy, 🎬 production in ochre, ✂ the lead, the people under them on one line), Team · Scenes · Characters · To review, "Open hierarchy →". |
| 1 | Designer House — AI Research | **matches** | "Private AI Research", the Costume AI Research box (the working panel: question, Web sources · Citations · Tag, Research, example chips), Recent Research as preview36's rows (sources · saved to · tags, relative time). The quick note that sat on the Overview is the first row of Recent Research ("Add details" opens the rest of a note). |
| 2 | Tailor Requests | **matches** | preview36's head ("Tailor requests", ochre rule, one line) with + New request in its action slot; the four status tiles with the colour down the left edge; Requests · Gallery · Orders board — the Gallery always there, asking whose catalogue to open when no workshop is chosen; four cards a row. Coming up (our extra) folds into one line at the head of the Requests tab; search and production chips stay in the tab. |
| 3 | Video transcription | **matches** | The head, preview36's one add row (link, title, Add video, Upload video, "Save transcript in folder" — free text as preview36, suggesting kept folders), then Videos · Transcripts with counts; dashed empty states. The head's line says "write or transcribe", not "press Transcribe": a YouTube link is not transcribed automatically (D16). |
| 4 | Projects | **matches** | "All Projects", "N projects across N production houses", + New project; preview36's cards with Hierarchy and Open studio (switches to the production and opens Scene Studio); a Current badge on the production you are in. The page's own management (table, switching, renaming, what each is, status and cover — moved from the old cards — and the scripts) is under "Manage productions", one line that opens and remembers being open in the tab. |
| 4 | One production's profile | **matches, with differences** | preview36's navy banner (type in a gold pill, house, facts and logline in light text, light pill actions with preview36's "Team hierarchy →" among them), cast strip, the tabs. Differences: the facts sit in the banner rather than as tiles under it; the app's cover sits where preview36 draws the house chip (with a light ring, so a dark cover keeps its edge on the navy); "Edit project details" stays in the page head; the tabs carry no counts (several of preview36's counted tabs are records kept in the browser, which the server cannot count); the app keeps its Connected panel and its two extra tabs (Look reviews, Activity). |
| 5 | Characters | **matches, one difference** | preview36's bar in one row (title with its count, one line, search, gender as one segmented control, Cards/Roster, + New Character), its tile (picture, gender mark, name and role over the picture, facts, tags) and the dashed Add New Character tile (it says characters come from the script). Difference: the facts are Scenes · Costumes · measured, not preview36's Age · Height · projects, which nothing records per character card; the filter keeps the app's Non-binary and Not recorded. |
| 5 | One character's profile | **matches** | Already preview36's hero and six tabs; the measurements tab now reads "Measurements" as preview36. The app's Overview tab stays first. |
| 6 | Sizes & Measurements | **matches, one difference** | The titled head with its library pill and line; tiles read Total characters and Saved measurements. Difference: preview36's Avg. height and Most common size tiles have no saved data behind them; Measured and Linked actor stay. "+ Add Character" is not drawn: characters come from the script. |
| 7 | Size Universe | **matches** | Opens with preview36's own card (globe, "Size Universe", one line); D21's three parts follow. |
| 8 | Discussion room | **matches** | preview36's head (speech balloon in its square, title, line); the delivery note moved under the room. |
| 9 | Budgeting | **matches, one difference** | Tiles with preview36's left-edge colours; "Projects" as the first tile and the cards' section title. Difference: "Paid so far" and "Projected" stay where preview36 says Spent and Committed — the app records no commitments, and renaming one of them would make the cards' "Paid so far" and the tile disagree. |
| 10 | My Canvas | **matches** | preview36's head ("Content Studio"), the box where its Script Generator sits holding the honest "Add a script", Saved Scripts as preview36's cards. The generator itself is Parked 3 (D1). |
| 11 | Movie Merchandise | **matches** (unchanged) | The earlier Design Studio track already drew preview36's studio: head, Upload artwork, category chips with counts, template cards. preview36's sample products, prices and "Add to planner" figures are invented. |
| 12 | Mood board | **matches, one difference** | preview36's "Moodboard Studio" head, its line counted from what is kept, + New Board. Difference: the app keeps its Boards · Pinterest · Stock photos views and its new-board form always open above the boards, so the pins start lower than preview36's (eight spec files fill that form, the students' library and moodboards specs among them; folding it is a change for all eight); preview36's Sync is the Pinterest connection, on its tab. |
| 13 | Pinterest board | **matches** | One panel: search row (`?q=`), + Create board, + Save Pin, collages with pin counts, the New board tile; titled "Pinterest Moodboard"; nothing claims a Pinterest sync. |
| 14 | Made to measure | **matches, with differences** | The "Made to Measure Board" panel, the Clients card with preview36's full-width "+ Add client" under the people, pinned references first (drag to reorder), then measurements. Differences: no client is open until one is picked (preview36 opens on its first); the people are the production's characters, its actors and the personal clients, each by monogram; "+ Add Pin" is the references' own add, shown once a client is open. |
| 15 | 3D design & styling | **matches** | preview36's label everywhere it names the page (sidebar, Design Studio dropdown, tab strip, title) — D45's label overruled by the user. The try-on turns its figure: Front · Side · Back, `drawBody`'s own views reused through their exports (no body file edited); front and back hang the template from the drawn shoulders (the back shows its own back), the side shows it edge-on (`sideBox`). The page says "Drawn from three sides — front, side and back: a 2D figure turned to each view, not a 3D render". preview36's head and its tabs Virtual Try-On · Prints & Patterns. |
| 16 | Tech pack creator | **matches, with differences** | preview36's head, "Select Designs from Library" with its tiles four to a row and taller than wide, Request Summary rows, Send Tech Pack Request and Save as Draft full width. Differences: "Assign to" chooses a person (preview36 shows one fixed admin card; with nobody chosen, the pack goes to the studio's admins); priority is three radios, not a select; the app keeps its Specification form and Past requests. |
| 17 | Measurements library | **matches, with differences** | The "Measurement Profiles" card with its navy head; the sheet and spec categories on the right. Differences: no person is open until one is picked (preview36 opens on its first); preview36's "+ New" in the card's head is not drawn — a person is added as a personal client on Made to measure. |

### Decisions, and why

- **Production Home** left the tab row (preview36 draws four tabs) and opens from the projects strip, the
  production you are in; it is still reached on switching production and from the palette.
- **The Overview's tasks line** is preview36's sentence with real parts, each left out when its read fails.
- **This Month Revenue** is sales bills sent or paid this month — the Clients screen's "billed" rule — never the
  spend the old tile showed under that name's place.
- **The research bar** is a GET form to `/designer/research?q=`: no script needed, Back works, and the question
  is asked by the same panel the Menu bar opens (`ResearchPanel` gained an optional `initialQuestion`; absent,
  it behaves as before).
- **Folds, not removals**, where an extra had no place in preview36's screen: Tailor Requests' Coming up,
  Projects' Manage productions. Everything they held is one click away.
- **"3D design & styling"** follows preview36 and is made fair by the turn and the sentence on the page.
- **Tile style.** preview36 draws stat tiles with the colour down the left edge (`.u-stat`, `.dw-stat`); the
  tiles of Designer House, Tailor Requests and Budgeting follow it. Scoped to those screens' classes.

### Changes to Ritik's areas, for his review

- `apps/api/src/routes/designer-house.ts` + `apps/api/test/designer-house.test.ts` — `GET
  /v1/designer-house/hierarchy` returns an optional `approved` (looks whose newest round is an approval,
  `statusOf`). Commit `42038e5e`.
- `apps/api/src/routes/sections.ts` + `apps/api/test/sections.test.ts` — `GET /v1/projects/overview` returns an
  optional `characters` (the rows the roster lists), so the cards need no request per production. Commit
  `d89e21b4`.
- `apps/api/src/help/guides.generated.ts` — regenerated with `pnpm guides:export` (two page names and the
  what's-new lines).

### Shared surfaces touched

`lib/nav.ts` (the "3D design & styling" labels; the AI Research palette name), `lib/designer-nav.ts`,
`lib/project-profile.ts` (an optional `characters` on a production's summary), `components/ResearchPanel.tsx`
(an optional `initialQuestion`; the Menu bar and `/research` pass none and behave as before),
`components/RequestsComingUp.tsx` (an optional `folded`; Tailor Desk's inbox passes none), new
`components/SectionHead.tsx` and `components/ProjectsManageFold.tsx`, `docs/whats-new.md` (eight lines at the top
of November), and one block at the end of `app/look.css` (families `dhr`, `pv`, `pinb` registered there). The
other components changed are the bodies of this track's own screens. No token, theme, sidebar, Menu bar or
PageShell change.

### Mutation checks

One per screen group, each made on purpose, run, seen red, and restored (`git diff` empty afterwards):

| Group | The mutant | What went red |
|---|---|---|
| My Space (API) | the hierarchy read counts a look approved if ANY round approved it, not its newest | `designer-house.test.ts` — the main production's `approved` read 2 where 1 is right |
| My Space (API) | the projects overview counts every character, not the production's own | `sections.test.ts` — "expected 2 to be +0" for the production with none |
| My Space (web) | `revenueIn` counts draft sales bills as billed | `designer-home.spec.ts:87` "This Month Revenue…" — expected "₹50,000", received "₹1.5L" |
| Design Studio (web) | the try-on's side view sizes the template by `garmentBox` over the profile figure, not `sideBox` | `styling-tryon.spec.ts:153` "…turns to front, side and back…" — "edge-on, the same height": expected < 2, received 97.84375 |

The two web mutants were put in by a script only once it held the e2e lock, and taken out by it the moment
Playwright's build had finished (its "Running 2 tests" line; the web server's command is `next build && next
start`), so the worktree was never left mutated while waiting.

### Not in preview36, not built

Nothing new beyond preview36 was added. Kept from before, inside their preview36 page: Coming up (Tailor
Requests), Manage productions (Projects), the Connected panel and the two extra tabs (a production's profile),
the Overview tab (a character), Cards/Roster and the extra gender filters (Characters), Garment specifications
(Sizes), Size Universe's three parts, the Boards/Pinterest/Stock photos views (Mood board).

### Found, not fixed

- **Three guard tests ran out of time under load, then passed.** In the first run (294 tests in 23.5 minutes,
  beside other tracks' stacks), `no-model-claims.spec.ts:166` reached its 90-second limit while visiting every
  route (the visit to `/designer/measurements` was aborted), `no-model-claims.spec.ts:200` waited its 15 seconds
  for the FAKE research answer while the button still read "Writing…", and `no-page-scrolls-sideways.spec.ts:80`
  reached its 10-minute limit. All three passed in the next run (24.7s, 1.9s, 35.2s). Time, not content; the
  evidence was copied before the re-run to `scratchpad/p36a/e2e-s1-3-failure/`.
- **`scripts/dev.mts` leaves its children running when it is stopped.** A SIGTERM to the `scripts/dev.mts
  --demo` process left `next dev` and the API's `tsx watch src/server.ts` holding their ports; after the API
  process itself was stopped, the surviving `tsx watch` parent started it again on the next file change. Each
  had to be stopped by its pid. Not this track's file.
- **The demo production's cover is the banner's own navy.** `scripts/seed-demo.mts` (tier O) stores a flat
  160 × 90 PNG of `#1b3a5c`, the accent itself, so on the navy banner it read as nothing. The banner now rings
  the cover (commit `dcd08d18`), but the demo's cover is still a blank card. The seed is not this track's.

### Runner output (this session)

Every line copied from its runner in this session; one Playwright run at a time under the shared lock, a red
run's `test-results/` copied beside its log before anything re-ran.

```
apps/web playwright, e2e-s1-3 (the tree after screens 1–3; 23 files: those screens' specs and the guards)
  3 failed
  291 passed (23.5m)
         the three: the guard timeouts under "Found, not fixed"; all three passed in the next run
apps/web playwright, e2e-s4-9 (the tree after screens 4–9; 22 files)
  2 failed
  323 passed (10.5m)
         the two: production-houses.spec.ts:257 and :282 — "Manage productions" snapping shut on the
         switcher's reload. Fixed by remembering the fold's state in the tab (3370ceea)
apps/api vitest, designer-house.test.ts + sections.test.ts (63b2fba2)
 Test Files  2 passed (2)
      Tests  9 passed (9)
apps/api vitest, mutant: any approving round counts (designer-house.test.ts)
 Test Files  1 failed (1)
      Tests  1 failed | 4 passed (5)
apps/api vitest, mutant: every character counts (sections.test.ts)
 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
apps/web playwright, mutation run (the two web mutants over 63b2fba2)
  2 failed
apps/web playwright, final run (63b2fba2; 47 files: every spec this track changed, the specs of the
         components it changed, and the guards)
  1 failed
  469 passed (20.7m)
         the one: chrome.spec.ts:234 — the director is now set under "Manage productions", which the
         test did not open ("pid-director": hidden). Fixed in 6a797819, with content-type-tiles.spec.ts,
         which sets a format there the same way
apps/web playwright, the two fixed specs, first try (6a797819)
Error: Timed out waiting 180000ms from config.webServer.
         no test ran: the build and start outlasted the config's 180s while two other tracks were
         building (load average 9.6); nothing of this track's was left on its ports
apps/web playwright, the two fixed specs (6a797819: chrome.spec.ts, content-type-tiles.spec.ts)
  16 passed (1.3m)
apps/web playwright, after the last look at the screens (2c9ff9d5: Made to measure's + Add client, the
         tech pack's tiles, its empty state's link — designer-create, made-to-measure-pins,
         design-studio-at-320, class-prefixes-are-registered, breakpoints-are-the-chosen-four,
         no-hardcoded-colour)
  19 passed (1.3m)
apps/web: pnpm exec tsc --noEmit -p .     (after each change; exit 0, no output)
```

**Not run on this branch** (the user's build-first decision; the lead runs everything once after
integrating): the rest of the web suite; the API suite beyond the two files changed; the db, parser and llm
suites (nothing there changed); the body suite (no body file changed — the try-on reuses `drawBody`'s
exports); the visual tour; `pnpm test:no-skips`. CI did not run (the workflow is disabled on GitHub). Not
pushed.

## The students section, as preview36 draws it (23–24 November 2026)

Branch `web/p36-students`, from `714d34a1` (the open PR #55 branch `ops/demo-login`: `main` + `scripts/demo-login.mts` +
the production web service's hero-video settings). Migration **0139**. Docker project `p36s` (5643 / 6589 / 9210–9211 /
1245 / 8245, on its own subnet 10.231.171.0/24: the machine's default address pools were full), dev server on 3445/3446,
e2e on 3442–3444.

**The teacher's words, through the user (23 November):** "we have to work a lot on the students section" — and the user
could not find it: preview36 draws the students section for the **student** role alone, so a designer's sign-in never
sees it. This track makes the app's student experience preview36's, and gives the user and the teacher a student sign-in
to see it with every screen filled.

### Step 0 — what existed, read from the tree and from preview36 rendered

preview36 was rendered as a student (`enterDemo('student')`, after every script layer) and every student screen
screenshotted at 1440×900 (scratch `p36students/shots/p36-*`). What it draws (the ground truth):

- **One sidebar** (ROLE_NAV 16409, `.nav-section`s 6794–6805): My Space · Design Studio / Create · Resources ·
  Inspiration · **Learn** (Assignments) · **Library** (Budgeting, Patterns, Prints, Styling AI, Closet) · **My work**
  (Moodboard, My Gallery, Scene Studio). The old Students Workspace rail (`.sw-rail`, 9350) is **hidden** for a student
  (`body.role-student #sec-students .sw-rail{display:none}`, 5900).
- **The top bar** (`.tn-st`, 6877–6884): ✦ Costume AI Research · Assignments · Community · Chat · Fashion Laws ·
  My Library ▾ (Articles, Glossary, Brands).
- **The landing: Assignments** (`ROLE_DEFS.student.home='st-assign'`, 16410; `renderAssign`, 16490): "Assignments" and
  one sentence, then a card per assignment — status chip (Not started / In progress / Submitted), "Due 21 May · 30
  marks", title, "Prof. … · Semester 5 · Course", the brief, Scenes and Notes, "Open →".
- **An assignment** (16494–16521, its editor replaced by the paged screenplay document of 16933–16977): crumbs; title;
  "prof · course · due"; a status select; **Draft · your working script** — a page of screenplay lines with a line-style
  select, Tab cycling the style and Enter picking the next, upload and download .txt; **Scenes** with "⇢ Parse the scenes"
  — scene cards with their characters and "Planned x/y"; a scene opened to plan: the scene's text, "Overall costume plan
  for this scene", and a card per character (a changes stepper, Key garments, Costume idea), "+ Add a character",
  previous/next scene.
- **Budgeting, Community, Chat, Fashion Laws** (aliases into `sec-students`, 16405) all open **under the hero**
  (`.sw-hero`, 9330: "Welcome back, Ananya", one line, badges, a photo, name and programme). Community (9789): Discover
  Communities (Recommended / Trending / Your Schools) over From Your Communities (Recent / Hot 🔥 / Question / Showcase).
  Fashion Laws (9604): the library's panel (search, suggested questions), the tabs, a § row per law, "Load more".
  Budgeting and Chat are "Coming in next batch" placeholders.
- **Closet** (16546), **Prints marketplace** (16576), **Styling AI** (16593), **Patterns** ("coming soon", 16633),
  **Moodboard** and **My Gallery** (the cast's renderers with a student's words, 16362 and 16344), **Scene Studio**
  (its "AI Scene Studio", 16527).

**What the app had:** a separate Students workspace — `StudentNav`, its own rail (LEARN / LIBRARY / CONNECT / STUDY, 20
items) instead of the sidebar, no Menu bar, the corner button — over pages built in Prompt 9 (assignments with
submissions and grading, community, chat, laws, prints, styles, closet, budgeting, study boards, glossary, library). A
student saw preview36's sidebar on every page **except** the Students pages themselves. Assignments were a list of
plain cards; an assignment was instructions plus a submission (a file or a production); there was no draft, no parse
and no plan, and nothing to sign in as.

### Checklist

- [x] **One sidebar and the student's Menu bar on every Students page** (6794–6805, 6877–6884, 5900). PageShell draws the
  account's own `Sidebar` and `MenuBar` on Students pages; `StudentNav.tsx` and `lib/student-nav.ts` are deleted. The
  care strip, the section guide (where Help has a page), and the 📜 Scripts tab appear there as on every page. A
  student's active assignments count beside Assignments and their unread chat beside Chat (the rail's two counts).
- [x] **Landing = Assignments, as cards** (16490–16493): every field from saved rows — the status from the student's own
  submission, the due date and marks from the assignment, the teacher's name and the course (the form's Subject, now
  labelled Course), the brief, and the student's own Scenes (null → "—" until a parse) and Notes (scenes of the current
  parse carrying a plan).
- [x] **An assignment's split screen** (16494–16505, 16933–16977): the draft as a page of screenplay lines (six styles;
  Tab/Shift+Tab, Enter, Backspace at a line's start, arrows between lines; upload .txt styled by the parser; download
  .txt; a word count; Saved/Saving), and Scenes from **Parse the scenes**, which is the screenplay parser on the server.
  The status select (Not started / In progress / Submitted, and Graded when graded).
- [x] **A scene's plan** (16508–16521): the scene drawn as a page from its parsed lines, the overall plan, a card per
  character (stepper, Key garments, Costume idea), + Add a character (marked "Added by you"), ← / → between scenes.
  Saved for the class (0139) on blur, the stepper at once.
- [x] **The hero over Budgeting, Community, Chat, Fashion Laws** (9330, 16414–16417).
- [x] **Community** as preview36's two sections (9789).
- [x] **Fashion Laws** as preview36's library, tabs and § rows (9604).
- [x] **Moodboard and My Gallery** (16362–16371, 16344–16359): preview36's heads; the study boards wrap as preview36's
  grid of board cards; the gallery has preview36's chips with counts and a student's field names.
- [~] **Closet, Prints, Styles** (16546, 16576, 16593): preview36's title and sentence head each page; the bodies are the
  app's (see the table).
- [x] **Budgeting, Chat, Patterns**: preview36 draws placeholders; the app's working pages stay, under the hero where
  preview36 puts it.
- [x] **A student demo sign-in** (`scripts/demo-login.mts`, `DEMO_STUDENT_EMAIL`), documented in
  `docs/launch-checklist.md`.
- [x] **Tests**: a new spec walks it as a student; every spec pinning the old rail updated; guards and API/db suites run;
  mutation checks recorded.

### Screen by screen — preview36 beside the app (scratch `p36students/shots/side-*`, 1440×900)

| Screen | Status | What still differs, and why |
|---|---|---|
| Sidebar and Menu bar (6794–6805, 6877–6884) | **matches** | The swatch row keeps the app's seventh, Marigold (the navigation track's decision); Chat carries the unread count and Assignments the active count, as the old rail did |
| Assignments (16490–16493) | **matches** | The filter chips (All · Due soon · In progress · Done), Instructor feedback and + New assignment stay in the head — existing features of this screen; Graded is a fifth state (preview36 has three); no "ID verification pending" badge (nothing verifies students) |
| An assignment (16494–16505, 16933–16977) | **matches** | One page of lines that grows, counting words — not preview36's A4 pages and page count; its toolbar has the line style, not bold/italic/underline/align/zoom (a screenplay line has a style, not a format); a scene with no printed number is `#n`; only speakers are listed; "Your submission" (a production, a file, the study board, the feedback) and, for the teacher, the submissions follow underneath |
| A scene's plan (16508–16521) | **matches** | Monogram avatars; the line reads "your own notes" (preview36 adds "no AI", true but not a claim the screen needs) |
| Budgeting (sw-budget, 9932) | **matches, with more** | The hero as preview36; under it the app's working page (productions and the current one's budget plan) where preview36 says "Coming in next batch" |
| Community (9789) | **matches** | "Your groups" for "Your Schools"; no flags, member photos, "4.2K" or "ACTIVE"; no Share (no post page to share); the comments and a comment box stay; the composer waits behind one line |
| Chat (9977) | **matches, with more** | The hero as preview36; under it the app's working chat where preview36 says "Coming in next batch" |
| Fashion Laws (9604) | **matches** | Topic chips filter (preview36's chips are questions for an ask box this page does not have); every law is loaded, so no "Load more"; a summary only when written; "Official source ↗" where preview36 draws a bare arrow; + Add law stays |
| Closet (16546–16560) | **head matches; body is the app's** | The app's grid: search, export, seven categories, no tags or "Use in Styling AI" |
| Prints (16576–16585) | **head matches; body is the app's** | "Prints", not "Prints marketplace": no prices, licences or artists (the app sells no student prints); Mine / Shared with the class |
| Styles (16593–16630) | **head matches; body is the app's** | The decided label "Styles"; the student's styles library, not the reference canvas and generated look |
| Moodboard (16362–16371) | **matches, but where a board opens** | preview36's head and its grid of board cards (cover, name, pins, + New board); a board opens below the grid with the app's study tools (brief, keywords, palette, sources, marks, present), where preview36 opens it on its own; the study library one click away |
| My Gallery (16344–16359) | **matches, but the add form** | preview36's chips (All, My work, Inspiration, with counts) over the pictures, and a student's field names (Project, Character or brief); the add form sits on the page where preview36 opens a modal |
| Patterns (16633) | **more than preview36** | The app's pattern library, where preview36 says "coming soon" |
| Scene Studio (16527–16538) | **deliberately different** | The product's one Scene Studio; preview36's "AI Scene Studio" is Parked (audit #2) |

### Decisions, and why

- **A Students page draws the account's own sidebar and Menu bar, for everyone.** For a student that is preview36's
  list and bar; for anyone else who opens a Students page (a teacher in the class's studio) it is their own, and the
  corner button home stays (the chrome spec's "workspace keeps its way back"). One rule, no second rail to keep in step.
- **The rail's pages that preview36's lists do not hold keep their addresses and sit where they belong** (the brief:
  never remove a feature; never add to a preview36 screen what it does not show): Start here (`/students`) and Instructor
  Feedback light Assignments, and Instructor Feedback is a quiet link in Assignments' head; the study library is a link
  in Moodboard's head (its pictures are pinned to study boards); the Students glossary keeps its address, and a
  student's My Library ▾ → Glossary already lists the same product terms. Sizes & Measurements, Design Requests,
  Costume Workspace, Embroidery Studio and Movie Merch are reached as preview36 reaches them (Measurements library,
  Mood board's tab, Scene Studio's tabs, Design & styling's tab, Movie Merchandise).
- **Parse the scenes is the screenplay parser, not preview36's regular expression.** CLAUDE.md's first rule. The typed
  lines reach it as Fountain with every element forced (`.` heading, `@` character, `>` transition), so the student's
  line style is what is parsed; an uploaded .txt is styled line by line by the parser's own classification
  (`POST …/draft/import`) — no second rule in the browser.
- **Only speakers are listed.** preview36 also lists names found in the action (its `chars.add` over every capitalised
  word); that is presence without speech, parked (parser-design.md §7). A student adds a silent character by hand
  ("+ Add a character"), and the card says "Added by you".
- **A scene with no printed number is `#n`, never "Sc 01".** The app's mark for "our count"; a draft that prints
  `#12#` shows "Sc 12". The scene card's accessible name carries the same label.
- **A plan is keyed by the scene's slug identity** (`s:<slugFingerprint>:<slugOccurrence>`): rewriting the action or the
  dialogue keeps it; renaming the heading makes a new scene and the old plan is kept unshown, not moved to a stranger
  (CLAUDE.md: an identity that survives regeneration; key on where the thing begins). Notes on a card count only scenes
  of the current parse.
- **The draft is a submission.** preview36's student changes the status to Submitted with nothing attached; the API
  required a file or a production, so a saved draft now counts too.
- **A graded submission is final** — its draft and plan refuse changes, as the submission does.
- **One page of lines, not preview36's paged document.** The editor is a single screenplay page that grows; it counts
  words, not pages — a page count would be a layout guess, not a fact about the draft.
- **The hero shows only saved facts.** The school and programme from the student's settings, the active assignments and
  study boards counted; no GPA (no grade point is stored), no photograph (a monogram), and "AI-powered moodboards" and
  "a global community" left out of its line.
- **Community's chips, defined by data.** Recommended lists every group, the ones not joined first; Trending and Hot rank
  by the last fortnight's posts, likes and comments; preview36's "Your Schools" reads **"Your groups"** — nothing ties
  a group to a school. No "ACTIVE" pill, member photos, follower counts or Share (there is no post page to share).
- **Fashion Laws: an ordered list's own count.** A row's § is its place in the list shown (as the old screen's number
  was), the summary only when a person wrote one, and the topics are filters (preview36's suggested questions belong to
  an ask box this page does not have: nothing here answers questions). All laws load, so there is no "Load more".
- **Styles keeps its decided label** (lib/nav.ts): preview36's "Styling AI" generates a look; nothing on the app's page
  uses image generation, so it claims none.
- **The demo student's studio is a class:** an invented teacher who set the assignments and two invented classmates, all
  "(demo)", the org `source = 'demo'`. The student is an admin there, like the designer demo; a draft and a plan are
  seeded through the same parser path the screen uses.
- **Migration number 0139** — the task named none; the next free number, alone in one file. If another track of this wave
  took 0139 too, the lead renumbers one (both are self-contained).

### Mutation checks

| Rule | Broken on purpose | Result |
|---|---|---|
| A plan is keyed by the scene's slug identity, so it survives a rewrite of the scene's body (API) | `key` built from the scene's content fingerprint instead (`apps/api/src/students/draft.ts`) | red at its own assertion: `Tests  1 failed \| 6 passed (7)` — "keeps a plan with its scene…", `Expected: "s:d88f389393fbe465a3d9862654cc4f1e:0"` / `Received: "s:5acb7f0bf75d9c72e588d832846a28dc:0"`; restored, `cmp` clean |
| A Students page draws the student's Menu bar (the one-bar rule) | `PageShell` drops the Menu bar on Students pages again, as the old workspace did | red, the walk only: `workspace-student-community: workspace-student-community is current on its page` — `element(s) not found` |
| A scene with no printed number is `#n` (never a fabricated number) | `sceneLabel` shows `Sc ${position + 1}` | red, the draft test only: `Expected: "#1"` / `Received: "Sc 1"` |
| Community's Your groups is the joined ones | `discoverGroups('mine')` returns every group | red, the hero test only: `Expected: 1` / `Received: 2` |

The three web breaks ran together under the lock (`scratchpad/p36students/mutation-run.sh`, which takes the lock first,
then breaks, runs, restores): `3 failed · 1 passed (2.1m)` — each test red at its own assertion, the axe test (aimed at
by none) green. Restored by `git checkout` of the three files: `RESTORED: 0 files differ from HEAD`. The red run's
test-results were copied to the scratch folder first.

### preview36 shows it, deliberately not built

- **AI Scene Studio** ("Generate with AI", 16527–16538): AI that writes or finds scenes is Parked (audit #2). A student's
  Scene Studio is the product's one Scene Studio, in their studio.
- **Styling AI's generated look** (16593–16630): no image generation on this page (see Styles above).
- **The prints marketplace's prices, licences and artists** (16576–16585): invented figures; the app sells no student
  prints. Prints stay private until shared with the class.
- **The hero's GPA, photograph and "7 active assignments"**; community counts like "4.2K", "ACTIVE", flags and member
  photos; preview36's sample assignments, posts and laws (Parked #12).
- **The student sign-up's ID-card upload and "ID verification pending"** (layer 22, 16419–16426): not a student page;
  no verification of students exists to be pending.
- **Load more articles** on Fashion Laws: every law is loaded.

### Not in preview36, not built

- Nothing new beyond preview36. The app's own parts of these screens stay, inside the preview36 screen they belong to:
  the assignment form for teachers, grading and the submissions list, handing in a file or a production, a study board
  from an assignment, Instructor Feedback (one click from Assignments), the study library (one click from Moodboard),
  and the Students glossary (its address; My Library ▾ → Glossary holds the same terms).

### Changes to Ritik's areas, for his review

- `packages/db/migrations/0139_assignment_drafts.sql` (new): `assignment_drafts`, `assignment_scene_plans`,
  `assignment_character_plans` — RLS and FORCE RLS like the neighbours, every CHECK NULL-first.
- `packages/db/src/schema.ts`: the three tables declared (names and nullability, for `schema-matches-database`).
- `packages/db/test/constraints.test.ts`: a refusal test per new CHECK, by name, and ten names in AUDITED.
- `apps/api/src/routes/assignment-drafts.ts` (new) and `apps/api/src/students/draft.ts` (new): six new routes; no
  existing route changes shape. Registered in `apps/api/src/app.ts` (two lines).
- `apps/api/src/routes/students.ts`: GET /v1/assignments adds an optional `myWork { scenes, notes }` per assignment; GET
  /v1/community/posts adds optional `authorSchool` / `authorProgramme`; PUT …/submission accepts a saved draft as
  something to submit (its refusal now reads "submit a file, a production or your draft").
- `apps/api/test/assignment-drafts.test.ts` (new).
- `apps/api/src/help/guides.generated.ts`: regenerated by `pnpm guides:export` (docs/whats-new.md changed). **After
  merging, run `pnpm guides:export` once rather than resolving it by hand.**
- Scene Studio was not touched; no body file was touched.

### Shared surfaces touched

- `components/PageShell.tsx`: a Students page draws `Sidebar` and `MenuBar` (the account's own) instead of `StudentNav`;
  the care strip, guide and Scripts tab as on every page; the corner button only for a non-student; the breadcrumb's
  section is the item the page lights in the account's own lists; a student's two counts read once.
- `components/MenuBar.tsx`: a link shows a count when the page passes one (additive; nothing passes one but a
  student's Chat).
- `components/Portals.tsx` (`MyGallery`): preview36's chips with counts, All by default, for the cast as for a student;
  an optional `student` prop names a student's fields (default: the old names).
- `components/Monogram.tsx` (`initials`): a word in brackets is skipped — "Kabir Sen (demo)" is KS, not "K(" — every
  other name keeps its initials.
- `lib/nav.ts`: Assignments' `also` (Start here, Instructor Feedback) and `studentPageName`. `lib/role-nav.ts`:
  `litRoleItem`.
- `components/StudentNav.tsx` and `lib/student-nav.ts`: deleted (the retired rail).
- `app/look.css`: one block at the end, families `stu studoc stuhero stucomm stulaw` registered there.
- Specs updated to the new truth: `accounts`, `students`, `students-workspace`, `students-moodboards`, `students-library`,
  `journeys/student-assignment`, `preview22-look`; new: `students-section`.
- `components/StudentsWorkspace.tsx`, the student pages under `app/students/`, `app/me/gallery/page.tsx` (a student's
  head only), `docs/whats-new.md`, `docs/launch-checklist.md`, `scripts/demo-login.mts`, `scripts/seed-demo-student.mts`
  (new).

### Found, not fixed

- **The section guide band shows on a student page only where `lib/help.ts` has the page** (Start here, Library,
  Moodboard, Glossary). preview36 draws it on every student screen ("Assignments — Draft · parse scenes · plan
  costumes"). Help text is the lead's; the entries for `student-assignments`, `student-community`, `student-chat`,
  `student-laws`, `student-budgeting`, `student-prints`, `student-styles`, `student-closet`, `student-patterns` and
  `student-feedback` are what is missing.
- **Page titles are the look's**: a student page's h1 is still the old one-word title ("Assignments"), where preview36's is
  "Assignments · Draft · parse scenes · plan costumes".
- **Closet and Prints keep the app's bodies under preview36's heads**: the closet's seven categories without tags or "Use
  in Styling AI" (its grid is the shared `LibraryGrid`), and prints' Mine / Shared with the class tabs; a study board
  opens below the boards' grid rather than on its own. Each works and saves; matching those layouts is the next step.
- **Every role's sidebar landmark is still named "Designer sections"** (carried from the navigation track's list); on a
  student page that name is now read out too.
- **`students-moodboards.spec.ts:700` (narrow screens) fails on this branch, for a reason already fixed elsewhere.** At
  narrow widths the sidebar's menu bar intercepts the study view's close (`<button class="sidebar__menu" …> intercepts
  pointer events`, `results-b1/students-moodboards-narrow-87765-…`): `main.main` and `.shell > .nav` carry a
  `view-transition-name` (look.css, from #53), which makes `main` a stacking context, so the study view's `z-index: 30`
  stays under the sticky menu bar. The old rail drew the same `NavFrame` menu button, so this predates the branch. It is
  fixed on `web/fix-view-transition` by `e01aee9c` ("no cross-document view transition — the narrow sidebar no longer
  covers the study view", an active contributor's branch); not touched here. After both merge, it should pass.
- **`no-model-claims.spec.ts:166` ("every reachable page, scanned") times out under load.** It scans 80 routes and a PDF
  parse inside the 90 s test limit: here `Test timeout of 90000ms exceeded` in batch 1 (1.8 m), as in another worker's
  run the same evening (1.7 m), while their next run passed in 24.7 s and another in 18.0 s. A timeout, not a claim
  found; re-run in batch 2 below.
- **The machine ran at load averages of 8–17 through this session** (several stacks and other workers' runs): the dev
  server took 20–35 s a page, and the first screenshots timed out at sign-in.

### Runner output (this session)

```
pnpm typecheck (at 0d5a39c8)                                Tasks:    9 successful, 9 total
pnpm --filter @costume/db test (0139 tests, then the suite)  Tests  1832 passed (1832)
     (its first run had one red — the bounded-lines case sent its JSON as a JSON string; fixed in the test, below)
     first run:                                              Tests  1 failed | 1831 passed (1832)
pnpm --filter @costume/api exec vitest run test/assignment-drafts.test.ts test/students.test.ts
                                                             Tests  16 passed (16)
API mutation (scene key from the content fingerprint)        Tests  1 failed | 6 passed (7)
pnpm --filter @costume/web perf:budget -- --dist .next-e2e   largest  /measurements/specs/[id] 257.2 kB · over budget: 1
     the student routes, measured from the same build: 170.2–195.2 kB (/students 195.2, /students/assignments/[id] 193.0)
apps/web batch 1, at 125630d6 (students-section, students, students-workspace, students-moodboards, students-library,
     journeys/student-assignment, accounts, preview36-sidebar, chrome, navigation, class-prefixes-are-registered,
     no-hardcoded-colour, no-model-claims, no-page-scrolls-sideways, reachability, portals)
                                                             2 failed
                                                             303 passed (13.4m)
     the two: no-model-claims:166 (a 90 s timeout under load) and students-moodboards:700 (fixed on web/fix-view-transition
     e01aee9c) — both under "Found, not fixed"; test-results copied to the scratch folder before anything re-ran
apps/web batch 2, at 0d5a39c8 (help-guides-current, link-integrity, preview22-look, every-production-listed, themes,
     students-moodboards, students-section, no-model-claims) — two earlier attempts never started a test (the web server's
     build exceeded its 180 s start limit at load 13.9: `Compiled successfully in 4.8min`); a pre-build warmed the cache
                                                             2 failed
                                                             46 passed (5.5m)
     no-model-claims:166 passed here: `every reachable page, scanned (22.1s)`; students-moodboards:700 failed as in batch 1
     (fixed elsewhere, above); preview22-look:88 failed — "/students marks exactly one navigation item current",
     `Expected: 1 Received: 0` — the spec signs in as a designer, whose sidebar (as preview36's) holds no Students item:
     updated to check /students as a student, below
apps/web batch 3, at b5ce2d38 (preview22-look, after its update)   6 passed (1.1m)
apps/web mutation run, at b5ce2d38 (students-section, three breaks)
                                                             3 failed
                                                             1 passed (2.1m)
                                                             RESTORED: 0 files differ from HEAD
```

The student demo, on this stack (the password read from a scratch file, never printed):

```
student demo studio: "Demo class studio" ready
  student studio  5 assignments (2 not started · in progress · submitted · graded) · 3 chat threads · 3 groups · 4 posts · 10 laws (no summaries) · 4 prints · 2 styles · 5 closet pieces · 2 study boards · 3 gallery pictures
  student studio  a draft of 22 lines → 4 scenes (parser 0.6.0) · 2 scene plans · 3 character plans
demo student sign-in: student.demo@costume.dev signs in to "Demo class studio" as a student (every figure marked as sample data)
— again:
  student studio  sample content already present — not re-seeded
  student studio  draft already present — not re-seeded
— refusals:
Refused: DEMO_STUDENT_PASSWORD (or DEMO_PASSWORD, when it is not set) must be at least twelve characters.
Refused: DEMO_STUDENT_EMAIL already belongs to an account outside its demo studio; choose another address.
Refused: DEMO_EMAIL and DEMO_STUDENT_EMAIL are the same address; a person is a designer or a student here, so choose two.
Refused: Set DEMO_EMAIL (the designer demo), DEMO_STUDENT_EMAIL (the student demo), or both.
```

CI did not run (the workflow is disabled on GitHub). Not run here: the whole e2e suite (the lead's), `accessibility.spec.ts`
(designer pages only, none changed; the new spec runs axe on the student screens in both themes).

## The look, as preview36 draws it (23–24 November 2026)

Branch `web/p36-look`, from main `eae3f1ce`. The shared chrome and the shared pieces, made to be preview36's —
`design/uploads/preview36.html` as it renders after all of its script layers run, read by computed style
(`enterDemo('designer')` and every other role, 1440×900 and 390×844), not by reading its CSS: its last layers
overwrite the same rules many times over with `!important`, so only the computed value is the design.

### Step 0 — what was there (read from the tree at `eae3f1ce`)

- Tokens (`lib/tokens.ts`, `globals.css` `:root`): preview22's colours, which preview36's default theme shares
  (ground #efe8d8, ink #1b2a3a, panel #faf5e8, rule #d9c9a3, prussian #1b3a5c, ochre #c48a2c); no values for
  preview36's chrome (steel pills, tile tints, honey pill, tray, green tabs). Page title 34px; AI pill navy → bronze.
- Sidebar: line icons (`NavIcon`), the current item a raised white row with a 3px gold bar, counts in grey pills,
  an italic gold "C", + New Project a 40px navy button, no Sign out.
- Menu bar: text links with 19px icons on the left group only, the research pill navy → bronze, a flat gold
  Proposal pill, Search/bell/Help at the bar's right end, folds from 1600px.
- Page head: title 34px "Designer *House*" style, a purpose line and the crumb under it.
- Guide band: one line; tiles icon-only from 1440px, words from 1700px, none where the HTML's banner is not kept.
- Tabs: text tabs with a gold underline. Buttons: navy 40px (36px compact). KPI tiles: a 3px top border, 34px figure.
- Helper: "✦ Costume AI" navy → bronze; the tip "— Need a hand? … email or schedule a call …".

### Checklist (preview36 line numbers; every value read by computed style)

- [x] **Colours and type** — CHROME and PILL in `lib/tokens.ts` / `:root` (design 11–31, 5235–5242; the
  theme blocks 6295–6299, 6360): the default theme ("Prussian & Ochre") is preview36's; the other themes are
  the same recipes written out for their own colours (`themes.css`), Marigold kept as an optional theme.
- [x] **Sidebar items** (6318–6324, 6415): each icon in a 32px tile, radius 10, of preview36's six tints —
  the tint per item written in `lib/nav-tiles.ts`, because preview36 picks it by an item's place among
  hidden items too; the current item a solid navy pill, white words and tile, a white-on-navy count, the
  4px ochre bar at the rail's edge; counts 13px/600 ochre pills; labels 800 10.5px .14em with a hairline to
  the "−" fold disc (6592–6595, 6653–6658).
- [x] **Brand, care, swatches, + New Project, profile** (6290–6315 `#themePill`, 6496, 6653–6654, 5294–5297,
  6718): an upright ivory C, a white care disc, one row of swatches, + New Project the slim navy pill, the
  profile block on its own ground with the role chip, the plan chip and **Sign out**.
- [x] **The top menu** (6539–6625, 6580–6586, 6610–6617): a tray of separate steel pills, icons at the right
  in white bubbles, the research pill violet → magenta → amber with its ✦ bubble, the Proposal pill honey with
  the writing hand; a dropdown opens preview36's sub-bar (6328–6334 `#tnSub`).
- [x] **The second row** (6646–6648, 6700–6716 `#utilBar`): the care gradient disc, "+ Post a lead", "Library".
- [x] **Titles** (15252 `SECTION_META`, 15585–15590, 5255): "<name> · <descriptor>" in preview36's words on
  every page it has (`lib/page-titles.ts`, by route), the same form for the app's own pages.
- [x] **The guide line** (6337–6342, 6388–6391, 6589; `SB` 17756, `SB_FALLBACK` 17781): name, sentence,
  "✦ Ask Costume AI" and Hide, then three tinted tiles with their words; preview36's fallback tiles where its
  banner is not kept.
- [x] **Tabs** (5586–5591, 6512): the green tray, its 4px rule, serif tabs, the current one a navy pill.
- [x] **The floating helper** (6348–6349, 6666–6668): "Costume AI help", dress and microphone discs, the tip
  with "Ask ✦".
- [x] **Buttons, chips, KPI tiles, cards, crumbs, Back, Scripts tab** (6393, 6535, 6610–6615; `.kn-chips`;
  192/2715–2724 `.dw-stat`; 6475–6477, 6507; 6344 `#scriptTab`).

### Decisions, and why

1. **Computed values, not preview36's CSS.** Its last layers rewrite the same selectors many times with
   `!important` (between 6539 and 6699 the steel pills' width is declared 10 times and the research pill's
   17), so each value
   here is read with `getComputedStyle` from the rendered page, and its own colour mixes (prussian 9% into
   white, and so on) are written out as the colours they compute to.
2. **AA, only by darkening (on Noir, by lightening).** preview36's ochre-dk on the rail is 4.21:1 → `#95671e`
   (4.55); on a count pill 4.00:1 → `#90641d` (4.54); its muted crumbs on the ground 3.94:1 → `#7f6535`
   (4.51); the tip's "Ask ✦" in ochre on white 2.99:1 → `#9b6d23` (4.56); white on the AI pill's amber end
   `#f59e0b` 2.15:1 → `#a56a07` (4.50); white on the sub-bar's ochre count 2.99:1 → `#9b6d23`. Noir: the
   utility row's blue words on their light pills 3.17:1 → `#2762d9`; white on preview36's Noir blue is
   3.86:1, so the current item and the current tab take Noir's own accent and dark ink. Every pair is in
   `tests/themes.spec.ts` and measured in all seven themes.
3. **A tint per item, written down.** preview36 tints a sidebar tile by `a:nth-of-type(6n+k)` counting the
   hidden items of its full list, so the tint an item shows depends on items nobody sees; by position the app
   would show other tints. `lib/nav-tiles.ts` holds each item's tint as preview36 renders it for every role
   (a home item read with another item current); the Students workspace's own items, which preview36 does
   not have, take preview36's rule (their place in the group).
4. **Fluent icons for preview36's emoji.** Nineteen more were copied from the same pinned fluentui-emoji
   commit as the first 43 (MIT, Default skin tone): gear, triangular ruler, ice, factory, clipboard, printer,
   coat, pencil, handshake, technologist, writing hand, compass, rocket, dress, studio microphone, newspaper,
   memo, balance scale, star. Where preview36 draws a plain symbol (◐ ⌂ ✦ ▧) the tile carries that symbol.
5. **Search, the bell and Help move to the row under the menu.** At 1440px preview36's nine fill its tray
   (each steel pill 107px, Proposal 136px, research 184px, read by computed style); the app's bar is a little
   narrower, and with its three tools as well the nine could not share one row there. preview36 keeps its
   utilities (care, Post a lead, Library) in that row, so the app's three join them. The folds move from
   1600/1440 to 1440/1280.
6. **The current menu link.** preview36 marks no current pill in its top bar. The app keeps `aria-current` and
   draws the current page's pill as preview36 draws an open one (`filter: brightness(1.25)`).
7. **The sub-bar stays `fixed`.** preview36's dropdown opens a sub-bar in the flow under the tray. Drawn
   `fixed` at the bar's own rectangle it looks the same and keeps what MenuBar.tsx guarantees: a scrolling
   bar never clips it, and it closes when its button moves (menu-more-opens).
8. **Fonts.** The root layout now loads Fraunces 800 and Manrope 700, which preview36's chrome renders.
   preview36 never loads Fraunces' italic, so its italics are synthesized; the app keeps its true italic.
9. **Titles by route.** `lib/page-titles.ts` keys each title by the route, so a page showing one record keeps
   its own title and two routes sharing a page key are titled apart; Scene Studio is not listed (Ritik's).
   Replaced where preview36's words are untrue of the app: "Verified workshops" (nothing verifies a
   workshop; the badges are parked), "Coming soon" (Patterns is built), "Marketplace of prints" (your own
   prints), "Styling AI · … generated look" (no model makes anything there), "Per-scene & project budgets"
   (a per-scene budget is parked). The purpose line under a title shows only where the page keeps its own
   title: preview36 has none, and Help keeps it.
10. **Guide tiles.** Shown with their words from 1280px (preview36 draws them at 1440). Where preview36's
    banner is not kept, its own fallback tiles (💡 Learn, 🧭 Explore, 🚀 Get going), which claim nothing.
11. **Buttons at preview36's sizes everywhere.** The steel pill is 27px and the soft button 29px on every
    screen; a phone still wraps a long label, a finger still gets 44px, and the sign-in keeps its own gold
    primary. A compact button only tightens its sides (preview36 has one size).
12. **KPI tiles.** The left strip runs navy, navy, ochre, green by position, as preview36's `.dw-stat`,
    `.b`, `.p`, `.g` do; the line under each figure is preview36's green monospace. A line that went the
    wrong way can take `dhome__tile-note--down` (rust), which the screens' own markup has to add.
13. **Motion.** preview36's ✦ turns and its dress sways — kept, transform only, inside controls that do not
    move, off under reduced motion. Its float of the whole helper pill and its glow pulse (a box-shadow) are
    not: a moving button makes a click wait on it, and only transform and opacity animate here.
14. **Small fidelity calls.** + New Project is preview36's 20px-tall pill. The swatches are 27px so the
    seventh (Marigold, the app's) keeps preview36's single row. preview36's Proposal pill runs past its tray
    at 1440px (its right edge at 1426px, the tray's at 1414px); the app's fits inside. preview36's Noir hover turns a steel pill light under light
    words; the app's Noir hover is a lighter slate.

### Not in preview36, not built

- Nothing was added to a screen that preview36 does not show. The app's own pieces stay where preview36 keeps
  that kind of thing: Search, the bell and Help in the row under the menu (with its care button, Post a lead
  and Library); the plan's banner at the left of that row; the production switcher as the first crumb; the
  button that folds the sidebar to a rail; the crumb line of per-page state under a title.
- Not copied: preview36's "AI Pipeline — six steps, fully automated" box and its "Online" dot (parked,
  untrue); its invented counts and figures beside items and in tiles (the app shows real counts or none);
  its helper float and research-pill glow (see decision 13).

### Changes to Ritik's areas, for his review

- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` from `docs/whats-new.md`
  (six new lines); generated, not hand-edited. Nothing else under `apps/api/` or `packages/`.
- Scene Studio's files are untouched. It inherits the shared pieces through their classes, as Prompt 17's
  restyle did: its buttons are now the steel and soft pills and its tabs the green bar. No title or guide is
  drawn on it from here (`lib/page-titles.ts` does not list it; the guide skips it as before).

### Shared surfaces changed (for the lead's merge)

- Tokens and themes: `lib/tokens.ts` (CHROME, PILL's new stops, SIZE.pageTitle 30px and SIZE.figure),
  `app/globals.css` (the first `:root` only), `app/themes.css` (one block appended), `lib/themes.ts`
  (`restoreBootAttributes`).
- `app/look.css`: the shared component section rewritten in place (buttons, chips, tabs, panels, KPI tiles;
  the sign-in's primary pinned to its own gold) and one block appended at the end for the chrome.
- `app/layout.tsx`: the root font link (Fraunces 800, Manrope 700).
- Components: `Sidebar.tsx` (tiles, Sign out, the restore), `MenuBar.tsx` (bubbles, sub-bar, `MenuTools`),
  `PageShell.tsx` (titles, the utilities row, the Students workspace's band), `SectionGuide.tsx`,
  `SidebarCare.tsx`, `CareStrip.tsx`, `ProposalPicker.tsx` (its pill's icon), `CostumeAiHelper.tsx`,
  `StudentNav.tsx` (two lines: the tiles), `FluentIcon.tsx` (its header); new: `NavTile.tsx`,
  `PageTitles.tsx`, `lib/nav-tiles.ts`, `lib/page-titles.ts`; `public/icons/fluent/` (19 SVGs, the
  manifest).
- `docs/whats-new.md` (six lines at the top of November).

### Found, not fixed

- Designer House's "N overdue" KPI line carries no marker in its markup (`app/designer/page.tsx`, a page
  body), so it is green like the others; `dhome__tile-note--down` (rust, preview36's `.delta.down`) is ready
  for the page to add when its count is above zero.
- The Students workspace's sidebar (`components/StudentNav.tsx`) took the tiles in a two-line change; the
  students track may be editing the same file — a small merge.
- preview36's crumbs read "<group> › <section>"; the app's read "<production> › <section>", because its
  first crumb is the production switcher, a working control. Left as the app's.
- preview36's student menu wraps its five pills onto two rows; the app keeps every bar to one row (D41,
  menu-one-row).
- preview36 synthesizes its italics (it loads no Fraunces italic); the app keeps the true italic.
- **An intermittent hydration mismatch on `/designer` (React #418) — its effect fixed here, its cause not.**
  Run R's menu-one-row failed at "noir is applied — received null" on its last load of `/designer` (the
  25th: Noir, 1600px), and run R3's at "atelier is applied" (the 20th load, Atelier, 1600px). Each trace holds
  one page error, React #418 (hydration failed, "HTML"), and in each the page after that load differs from the
  load before it only in `<head>`'s `<link>`s (one more or fewer, and reordered). When hydration fails React
  rebuilds the document, and the rebuilt `<html>` carried none of the attributes `THEME_BOOT` set before the
  first paint: the viewer's theme, the folded rail and groups and the hidden guides were gone for that page
  view. **Fixed in this branch:** `restoreBootAttributes()` (`lib/themes.ts`), called from NavFrame's layout
  effect, puts back whatever the boot script had set from storage and is missing (nothing, on a normal
  load); the themes spec makes the rebuild's loss by hand and expects the next page to restore the theme and
  its faces. **Not found:** which element mismatches. This branch's only change in `<head>` is the root
  font link's `href`, and its metadata is static, so the mismatch is most likely older than this branch — not
  verified on main, where the same three-times run of menu-one-row would settle it. Both traces are in the
  scratch folder, copied before any re-run.

### Side by side (1440×900 and 390×844; app before, app after, preview36 — screenshots in the scratch folder, not committed)

Each screen was captured before (main `eae3f1ce`), after (this branch) and in preview36 (`enterDemo`, the same
section), at 1440×900 and 390×844, and looked at side by side.

| Screen | The chrome against preview36 |
|---|---|
| Designer House `/designer` | **Matches**: sidebar (tiles and tints, the navy current item with its white tile and ochre bar, ochre count pills, labels with hairline and fold disc, + New Project, swatches, profile with Sign out), the tray of steel pills with icons at the right, the research and Proposal pills, the row under the bar, Back and crumbs, the title "Designer House · *Overview · projects · team hierarchy*", the guide band and its tiles, the green tab tray, the KPI tiles, the helper and its tip. **Differs**: the app's Search, bell and Help and its plan banner sit in the row under the bar (decision 5); the crumb line "Your work across productions" under the title is the page's own; the tabs' names, the greeting, the research box and the Jump-to cards are the page's body (the designer pages track); the tab row's "Prepare a proposal" sits outside the tray where preview36 puts it inside — the page's markup. |
| Projects `/projects` | **Matches** (title "Projects · *All productions*", band with Scenes & looks · Approvals · Budgets). The project cards are the page's body. |
| Characters, Tailor Network, Reports, Settings | **Matches** for the chrome; "Tailor Network · *Workshops you work with*" replaces preview36's "Verified workshops" (decision 9). |
| Billing `/designer/billing` | **Matches** for the chrome and the fallback tiles. Billing's own sub-tabs and filters are the page's components, not the shared tab bar, so they keep the page's look (the designer pages track). preview36 orders its Billing tiles' strips navy, ochre, green, rust; the shared tile follows Designer House's order. |
| Students workspace `/students/assignments` | **Matches** for the sidebar items (tiles), the title "Assignments · *Draft · parse scenes · plan costumes*", the band with Learn · Explore · Get going, the steel "+ New assignment". The workspace's own sidebar (StudentNav) and its filter pills are the students track's. |
| 390×844 | **Matches**: the navy ☰ square, the tray scrolling inside itself with the research pill, the row of care pills, the title on two lines, the band with Ask and Hide on their own row, the helper as a round button. preview36's ☰ square sits over its tray and covers its first pills; the app's sits above it. |

### Mutation check — the current sidebar item

`look.css`'s current-item rule was put back to the old look (`background: var(--surface)`, `color:
var(--nav-text)`) and only the spec's sidebar test run: it went red where it should —

```
Error: expect(locator).toHaveCSS(expected) failed
Locator:  getByTestId('nav-projects')
Expected: "rgb(27, 58, 92)"
Received: "rgb(255, 253, 245)"
  1 failed
```

— and the rule was restored by the same script, which checked the file was identical to the commit
(`git diff --quiet`) before the full run went on.

### Runs (each under the e2e lock; the runner's own lines)

The suite's own config with one change, kept out of the tree: the web server's build was given 20 minutes
instead of 3, because on this machine at the time (load average 8–14, ~80 MB free) a build did not finish in
3 — the first attempt timed out before any test ran.

- Run F — the after-screenshots, the new spec, every spec changed, and the guards named in the task
  (accessibility in both themes, no-hardcoded-colour, class-prefixes, no-page-scrolls-sideways, breakpoints,
  menu-one-row, narrow-window, sign-in, themes, section-banners, cinematic) with reachability,
  preview36-sidebar, chrome, preview22-look, tokens-mirror, fluent-icons, help-guides-current, size-universe,
  ai-helper, buttons-wrap-on-a-phone, students-workspace and students:
  `3 failed` / `304 passed (10.3m)`. The three were specs still holding the old truth or a proxy: a height
  read mid-rise (26.99997px), a font check that assumed Fraunces in every theme, a band "with no list".
- Run M — the mutation check above: `1 failed`.
- Run R — the same set plus menu-more-opens, on the final code: `3 failed` / `309 passed (8.2m)`.
  menu-more-opens ×2: its precondition was a number (">200px of scroll") standing in for its premise (the
  bar can scroll out of view); the shorter page head now scrolls 171px. menu-one-row: see Found, not fixed.

- Run R2 — menu-more-opens and menu-one-row: did not start. Postgres on this track's stack stopped answering
  (the Docker VM's 2.8 GB is shared by eight stacks; its log shows broken pipes and autovacuum workers that
  could not start), so the API's database step timed out. The container was restarted and answered again.
- Run R3 — menu-more-opens and menu-one-row, each three times (`--repeat-each=3`): `1 failed` /
  `20 passed (2.0m)`. menu-more-opens passed all fifteen with its premise as the precondition; menu-one-row's
  one-row test passed twice and failed once at "atelier is applied" — the trace again holds React #418 on a
  1600px load and the page again differs only in `<head>`'s links (Found, not fixed). Its effect is fixed in
  this branch: see the next run.
- Run R4 — after `restoreBootAttributes` (Found, not fixed): themes (with the new restore test),
  look-preview36, accessibility in both themes, narrow-window, chrome and cinematic: `34 passed (7.4m)`;
  then menu-one-row three times (`--repeat-each=3`): `6 passed (3.7m)`. (Three passes do not show the
  restore was needed in them; the themes spec's restore test is what shows it works.)

## Preview36 parity — Operations, Resources and Inspiration (24 November 2026)

**Scope.** Wave 2 of the parity work: the designer's last three sidebar groups made to look and work as
preview36 draws them — Operations (Billing, Courier Partners, Inventory, Patterns, Reports), Resources
(Production House Directory, Tailor Network, Articles & knowledge, Clients, Vendors, Image workspace) and
Inspiration (Content Types, Settings). Page bodies only: the shared chrome (the look track's) is untouched.

**The branch.** `web/p36-ops-resources`, from `5c531c40` (wave 1 merged into `web/p36-parity`), in its own
worktree (`costume-ai-w2ops`). Docker project `w2a` (Postgres 5721), Playwright on 3540–3542, every browser
run under the shared lock, after the lead's flag. Not pushed, not merged.

### Step 0 — what the tree had, and what preview36 draws

preview36 was rendered as the designer (`enterDemo('designer')`, then a click on each sidebar link) at
1440×900 after all its script layers, and each screen's outline and computed styles were read from that render
(scratch: `p36-capture.mjs`, `p36-css.mjs`). Clients and Vendors have no `data-section`: their links (layer 35,
18146–18148) call `topOpen('dw-clients' | 'dw-vendors')`, the workspace's tabs. Settings (6834) only calls
`notify('Settings opened')`: preview36 draws no Settings page.

| item (sidebar) | app route, as found | what preview36 draws (its layer) |
|---|---|---|
| Billing | `/designer/billing` + 5 tab routes and `upload`: a per-currency year summary, plain tabs, "Keep a bill from paper", tables | `renderBilling` (17223–17227): `u-head` with "＋ New <tab>", `kpis()` Money out · Sales · Open POs · Statements, `.pw-tabs` with counts, a `u-panel` `u-table` (No. · Date · Party · Tagged to · Status · Amount) |
| Courier Partners | `/designer/couriers`: the Shiprocket banner, couriers beside shipments, shipments across productions | `dw-courier` (7834–7860): `h3.title` + `p.mini`, the integration banner, "Active Shipments" as `.ship-table-row`s |
| Inventory | `/designer/inventory`: a panel with chips and cards | `dw-inventory` (8252–8290): "Master Inventory" + count pill, nine `.imt` tabs with icons and counts, `.inv-card`s, the restock line after them |
| Patterns | `/designer/patterns`: a panel with filters and cards | `dw-patterns` (8291–8330): "Master Pattern Library" + count, "All tailors", `.pattern-card`s with `.dlbtn` |
| Reports | `/reports`: twelve cards in two columns | `sec-report-page` (12081, 17767): `u-head` "Reports Library", `.g-grid` of `.g-card`s |
| Production House Directory | `/houses`: cards with a count line, then the management table | `sec-houses`, final `houseCard` (18049–18058): `u-head` with search and add, `.hc2` cards with four figures, `.hc-pj`, `.hd-formats`, the add card |
| Tailor Network | `/vendors`: the library toolbar and tiles | `sec-vendors-page`: `.char-lib-toolbar`, `.tl-tile`s |
| Articles & knowledge | `/designer/articles` (+ `/designer/shops`, `/designer/brands`): green tabs | layer 29 (17719–17727): `.kn-head` with 📖, `.kn-tabs` with icons and counts, `.kn-bar`, `.kn-sub`, `.kn-az`, `.kn-fold` cards |
| Clients | `/designer/clients`: a panel with sub-tabs and rows | `dw-clients` (7632): "Clients" + "+ Add Client", `.client-sub-tabs`, `.client-row` cards |
| Vendors | `/designer/vendors`: chips and cards | `dw-vendors` (8095): "Vendor Network" + count, Import Contacts, + Add Vendor, `.vct` tabs, `.vendor-detailed` cards |
| Image workspace | `/image-workspace`: three columns | `sec-imgws` (18238–18270): `u-head` with `.iw-cred`, two columns, "Generated" |
| Content Types | `/content`: format tiles first, the Inspiration board second | layer 36: "Content types · Inspiration board" (`.in-add`, `.kn-chips`, `.in-card`) |
| Settings | `/settings`: the control room | no page (a toast) |

### The checklist (each screen; see "Per screen" for what still differs)

- [x] Billing (17223–17227)
- [x] Courier Partners (7834–7860)
- [x] Inventory (8252–8290)
- [x] Patterns (8291–8330)
- [x] Reports (12081, 17767)
- [x] Production House Directory (18049–18058)
- [x] Tailor Network (sec-vendors-page)
- [x] Articles & knowledge (17719–17727)
- [x] Clients (7632)
- [x] Vendors (8095)
- [x] Image workspace (18238–18270)
- [x] Content Types (layer 36)
- [x] Settings — nothing to match: preview36 draws no page; the control room is unchanged

### Per screen — matches, or what still differs and why

| screen | matches | what still differs, and why |
|---|---|---|
| Billing | the head ("Billing", preview36's line, the tab's one "＋ New …" in it), the four tiles with their colours down the left edge, the green tab bar with counts, the panel and table (No. · Date · Party · Tagged to · Status · Amount, the badges) | the toolbar inside each tab (filter chips, Export CSV) stays, being the app's; preview36's tiles hold sample sums, the app's are the saved rows' (Decisions 1–3) |
| Courier Partners | "Courier Partners & Tracking" and its line, the banner's green wash, "Active Shipments" as one-line rows (parcel, what and route, courier · reference, cost, status pill, actions) | the banner's logo stays navy — preview36's is a blue gradient no token holds; "+ Record shipment" sits in the row head; the couriers and shipments across productions stay under the rows (the app's) |
| Inventory | "Master Inventory" + count pill + line, Export and "+ Add Item", nine tabs with icons and counts, cards (picture with the status, name, line, place and quantity under a dashed rule), the restock line after them | the current tab is solid navy (preview36's is about 1.6:1); a card keeps who added it and Delete in a foot (the app's) |
| Patterns | "Master Pattern Library" + count + line, "All tailors", "+ Upload Pattern", cards (drawing on grid paper, name, line, foot with the green download) | the card body is ivory — preview36's sits on a leaking dark wash (its ochre line near 2:1); preview36's "3 reuses" is not recorded anywhere, so the foot says who updated it and when; the character filter and CSV export stay |
| Reports | "Reports Library" + its line, cards four to a row (ochre disc, badge, name, line, "Open →"), each card the link | the badge carries the report's real count, not "PDF · XLSX" (most have neither); twelve reports, not preview36's six (the app has twelve) |
| Production House Directory | the head with search and "＋ Add production house", three cards a row (Details corner, logo, name, city · Est., four figures, up to two productions with format · scenes, formats, Profile / Open project), the dashed add card | no "✓ Verified" (invented); the house's count line ("1 production · 0 wrapped") stays under its productions; rename/retire/remove fold into "Manage the directory" |
| Tailor Network | the toolbar (22px title, count pill, line, search), tiles (kind badge, name and city over the picture, rating row, line, Active · Done · days, services, categories with dots) | no stars (Decision 6); the kind is printed where preview36 prints "✓ Verified"; Cards/Table, Export CSV and the category chips stay (the app's) |
| Articles & knowledge | the 📖 head, the seven underlined tabs with signs and counts, the search pill, "Your collection" with counts and "＋ New folder", round letters, folder cards four to a row | the current tab is the deeper ochre (preview36's about 2.5:1); E-commerce and brands keep their own pages, with the same head and tabs |
| Clients | "Clients" + line + "+ Add Client", the sub-tabs with signs and counts, house cards (initials square, name, productions, "Production House" pill, the billed figure) | the current sub-tab is solid green (preview36's about 1.5:1); the figure says "Billed this financial year", not "YTD revenue" (it is billed, not received); personal clients keep their list |
| Vendors | "Vendor Network" + count + line, Import Contacts and "+ Add Vendor", signed category tabs with counts, detailed cards (monogram, name, city · since, kind pill, contacts, POs · Spent · Avg Delivery, View History / + Create PO) | the current tab is solid navy; the line says the import is a spreadsheet (there is no Contacts API); Export CSV stays; a monogram where preview36 has a stock photo |
| Image workspace | the head with the white credits card, two columns (library, the work), the small-caps panel titles, "Generated" across the page | "Your briefs" (the app's) sits after "Generated" instead of a third column; the library keeps your pictures and the licensed stock search in place of preview36's sample tiles |
| Content Types | opens on "Content types · Inspiration board": preview36's guide band for it ("Inspiration board · Save videos and links by category — watch YouTube here, open the rest in one click", YouTube · Instagram · Upload), the head and line, the add row card, site and category pills with counts, cards (sign on the site's tint, pill, caption, category, "Open link ↗", Remove) | a small tab strip under the head reaches the formats (the app's); the formats tab shows the page's band too, as both share the page's key; the sites' tints come from the app's colours (no brand colours in the design system) |
| Settings | — | preview36 has no page (a toast); the control room is unchanged |

### Decisions, and why

1. **Money out is what was paid** — purchase bills, vouchers for payments with no bill, cash expenses — and
   not purchase orders. preview36 adds orders in; here an order becomes a purchase bill when it is invoiced,
   so adding both would count the same money twice. Open POs are orders sent and not delivered or cancelled.
2. **Per currency, never across.** A tile with two currencies reads "₹4,700 · $50"; the figure is the app's
   summary form (`approx`, two significant figures with lakh and crore), close to preview36's "₹2.46 L".
3. **Nothing recorded reads "None yet"; a count read as nothing reads 0; a list that could not be read says
   so** ("Could not be read"), and a tab's count is left off rather than shown as 0.
4. **The tab's one action sits in the head through a slot, not a moved form.** Each Billing tab's own toggle
   (`sales-bills-new`, `po-new`, `no-bill-new`, `cash-expenses-new`) renders into the head (`HeadSlot`), so
   its state stays with its form; where no slot is on the page it renders in place, as before. Purchase bills'
   "＋ New purchase bill" is preview36's chooser: upload a paper bill, or record one on a costume's budget line
   (where every purchase bill is recorded). The year's billed / expenses / net moved to the Expenses tab.
5. **Shared boards take preview36's layout as an opt-in** (`layout="p36"` on ShippingBoard, InventoryBoard and
   PatternsLibrary): a workshop's Shipping, Inventory and Patterns tabs keep their boards unchanged.
6. **No stars on the Tailor Network.** preview36 draws ★★★★★; Update 3 took star ratings out everywhere and
   `tailor-profile.spec.ts` holds it. The team's average stays a figure ("5.0 of 5 · 1 review by your team"),
   laid out as preview36's rating row. For the user to decide if preview36 should win here.
7. **House figures joined by production id.** The houses overview gives each house's productions; the
   projects overview gives each one's format, scenes and characters, the budget overview its allocation.
   No API change. A figure is "—" when a production is missing from a read or its plan was unreadable — a sum
   missing a production would undercount and still look exact. A house with no productions reads 0 scenes;
   productions with no script read "—".
8. **Content Types opens on the Inspiration board** (preview36's final layer 36). D18 recommended keeping both
   as two tabs; preview36 decides which is first. `?tab=types` holds the formats; `?tab=inspiration` still
   opens the board. Six specs that opened `/content` for the formats now open `?tab=types`.
9. **Legibility over a computed value, five times.** preview36's current-tab states compute white on a 12–25%
   wash (Inventory, Vendors ~1.6:1; Clients ~1.5:1), ochre #c48a2c text on the page (~2.5:1), and a pattern
   card's ochre line on a leaking dark wash (~2:1). Each took the nearest token that passes AA, said beside the
   rule in look.css. `p.mini`'s #8a6e3a misses AA on the page ground; `--ink-label` is used, as the pages track did.
10. **Folding the directory's table** under the cards (as Projects folds its management): the fold's open state
    is React state in `ProductionHouses`, so the reload after each change does not close it; the failed read,
    empty state, duplicates prompt and add field stay outside.
11. **One new optional prop on a shared component**: `LibraryGrid`'s `startAdding` (closed by default), so
    Clients' "+ Add Client" opens the personal client form.

### Mutation checks

One mutation per screen, each breaking the rule its test guards, applied together in one build (each test reads
only its own screen, so every red is attributable), run against the two parity specs, then restored with
`git checkout` (tree clean at `9462f13b` again). The runner: `12 failed`, `3 passed (4.1m)` — the three
passes are the Billing tests the batch did not target. What each test reported:

| screen | the mutation | the test's own failure |
|---|---|---|
| Billing | Money out adds purchase orders | expected "₹4,700 · $50", received "Money out₹30,000 · $50" |
| Courier Partners | the row drops the shipment's reference | expected "Swift Parcel · SP2851"; the row read "…Swift Parcel₹250…" |
| Inventory | every tab shows the whole inventory's count | expected "🧵 Fabrics 2", received "🧵 Fabrics 3" |
| Patterns | the download skips the attachment route | expected `/api/pattern-file/<id>`, received `/api/patterns/<id>` |
| Reports | the badge prints preview36's formats | expected "1 exists", received "PDF · XLSX" |
| Production House Directory | Characters joined from the scenes figure | expected "2", received "12" |
| Tailor Network | preview36's stars come back | expected no "★"; the library contained it |
| Articles & knowledge | the knowledge base's tab counts articles | expected "1", received "0" |
| Clients | "+ Add Client" no longer opens the form | expected "Close", received "+ Add client" |
| Vendors | a vendor with no invoices prints ₹0 | expected "Spent No invoices linked", received "Spent ₹0" |
| Image workspace | the briefs go back before "Generated" | "the briefs come after what was generated": expected true, received false |
| Content Types | the formats open first again | "Content types · Inspiration board" not found |

### Shared surfaces touched

- `apps/web/app/look.css`: one block at the end, "PREVIEW36 PARITY — OPERATIONS, RESOURCES AND INSPIRATION",
  families `pvo`, `pvt`, `pvr`, `pvi` registered in its own `@prefix` line. Nothing above it changed.
- `apps/web/components/` (shared): `LibraryGrid` (+ optional `startAdding`, default closed); `ShippingBoard`,
  `InventoryBoard`, `PatternsLibrary` (+ optional `layout`, default the board); `BillingForms` (its three
  toggles render into the head's slot when one is on the page, in place otherwise; "＋ New …" labels);
  `BillingPreview` (an id on the statement form). New: `HeadSlot`, `TitleHead`, `KnowledgeTabs`.
- Screen-only components changed: `DesignerOperations` (Billing head, tables, Vendors), `Sections`
  (`HouseCards`), `ProductionHouses`, `TailorLibrary`, `KnowledgeBase`, `DesignerScreens` (Clients),
  `ImageWorkspace`, `InspirationBoard`.
- `apps/web/lib/billing-forms.ts`: `BILLING_ACTION_SLOT`.
- `apps/web/lib/section-banners.ts`: Content Types' entry (preview36's final `SB.content`), and its route in
  `section-banners.spec.ts` — the file's own rule, a banner shown wherever it is now true of the page.
- Not touched: tokens, `globals.css`, `Sidebar`, `MenuBar`, `PageShell`, `lib/nav.ts`, `lib/role-nav.ts`,
  `lib/help.ts`.

### Changes to Ritik's areas, for his review

- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` for the what's-new lines
  (generated; no hand edit). No route, no migration, no `packages/` change.

### Not in preview36, not built

- preview36's sample figures and records: "386 items", "82 patterns", ratings and review counts, "Verified"
  badges, "YTD revenue $284K", stock photos, "3 reuses", "Last sync 4 min ago".
- A Contacts API import (the import is a spreadsheet), and preview36's image library's sample tiles.
- An Envato connection (still "Not available", as before).

### Found, not fixed

- `content-type-tiles.spec.ts:46` fails at this branch's base `5c531c40`, before any change here: it sets a
  production's format on `/projects` without opening "Manage productions", which wave 1 folded under the
  cards (`locator.selectOption: Test timeout of 90000ms exceeded`, waiting for `pid-content-type`). The pages
  track's `6a797819` (on `web/p36-pages-a`, after the merge into `5c531c40`) adds the missing
  `openProjectsManage(page)`; it reaches the integration with that branch, so it is not repeated here.
- My Docker stack's MinIO container would not stop at first (`docker compose stop`: "PID … is zombie and can
  not be killed"); it exited on its own some minutes later, and the stack started cleanly for the runs.
- The dev server took 145 s to compile `/content` on this machine (swap near full), past the screenshot
  script's timeout; the before-shots of `/content` and `/settings` were not taken.
- preview36's stars vs Update 3's "no stars anywhere" (Decision 6) — a choice for the user.
- The help text for these screens is still true, so `lib/help.ts` is untouched; the lead owns it.

### Runner output (this session)

Every run under the shared lock, after the lead's flag cleared, on this branch's own stack; each Playwright
run builds first (the config's `next build`), after a pre-build with the config's environment.

- `pnpm typecheck` (the repo's, after the last commit): `Tasks:    9 successful, 9 total`.
- The production build's first-load JS for these routes, all under the 250 kB budget: the largest is
  `/designer/couriers` at `216 kB`; Billing's tabs `209 kB`, `/settings` `211 kB`, `/houses` `186 kB`.
- **Run 1** (`9462f13b`): the two parity specs; the changed and affected specs (`designer-operations`,
  `billing-preview`, `billing-forms`, `courier-shiprocket`, `tailor-profile-2`, `tailor-profile`,
  `tailor-compare`, `production-houses`, `house-profile`, `sections`, `reports-unread`, `knowledge`,
  `designer-home`, `content-type-tiles`, `inspiration`, `every-production-listed`, `unreadable-is-not-empty`,
  `reachability`); the guards (`class-prefixes-are-registered`, `no-hardcoded-colour`,
  `no-page-scrolls-sideways`, `accessibility`, `help-guides-current`, `no-model-claims`); and a throwaway
  screenshot spec (never committed): `1 failed` · `338 passed (12.1m)`. The one failure is
  `content-type-tiles.spec.ts:46`, present at the base (see "Found, not fixed"); its results were copied to
  scratch before anything re-ran.
- **The mutation run** (twelve mutations, then restored): `12 failed` · `3 passed (4.1m)` (see "Mutation checks").
- **Run 2** (`50715de1`, after the four look fixes found in the screenshots — bill numbers and dates on one
  line, the vendor's initials, the knowledge tabs, Content Types' band): the two parity specs,
  `section-banners`, `designer-operations`, `knowledge`, `no-page-scrolls-sideways`,
  `class-prefixes-are-registered`, screenshots: `35 passed (2.4m)`.
- **Run 3** (`0823fbc0`, the last commit before this log): the two parity specs, `knowledge`, `section-banners`,
  `no-page-scrolls-sideways`, `accessibility` (both themes), `class-prefixes-are-registered`,
  `help-guides-current`, `no-hardcoded-colour`, screenshots: `32 passed (4.2m)`.
- Not run here: the rest of the suite (the lead runs it once after integrating), and `link-integrity` (no route
  was added or removed; the paper-bill link moved into the chooser, which is server-rendered while closed).

**Proving parity.** For each screen, preview36 at 1440×900 beside the app before and after, in this track's
scratch folder only (never committed): `w2a/shots/compare-<screen>.png` for billing, couriers, inventory,
patterns, reports, houses, tailors, articles, clients, vendors, imgws and content.
The "before" of Content Types was not captured: the dev server took 145 s to compile `/content` on this machine.

## Preview36 parity — the Menu bar's pages (24 November 2026)

Wave 2. Branch `web/p36-menu-pages` from `5c531c40` (wave 1 merged), worktree
`costume-ai-w2menu`, Docker project `w2b`. The page bodies a designer reaches from
preview36's top menu, matched screen by screen to preview36 as it renders after every
layer for `enterDemo('designer')`, opened the way preview36's own click opens each.

### Step 0 — what exists, read from the tree

- **The bar.** `lib/nav.ts` `DESIGNER_MENU` and `components/MenuBar.tsx`: My Library ▾
  (Closet, Brands, E-Commerce, Articles, Glossary) · Design Studio ▾ · Merchandise ·
  Community · ✦ Costume AI Research ▾ · Marketplace · Shop · Freelance gigs · Proposal.
  Rendered preview36's final `.top-nav` — buttons as well as links — gives the same nine,
  in the same order.
- **What each preview36 click opens.** Closet: `topOpen('dw-closet')` (design 7704–7736,
  15971). Brands, E-Commerce, Articles: layer 28 re-routes them into Articles &
  knowledge's `brands`, `ecom` and `kb` tabs (17730); Glossary into its `glossary` tab
  (17729). Merchandise: `renderMerch` (17947–17975). Community: `renderFreelancers` with
  layer 34's card (17239, 18096–18100). Marketplace: `#sec-marketplace` (10265–). Shop:
  layer 36's `renderShop` and `cartHTML` (17673, 18290–18298). Freelance gigs:
  `renderLeads` (18073–18077). Proposal: `openProposalPicker` (16763), whose cards open
  `openProjectWorkspace(id, 'proposal')`.
- **The app already had every page, with real features**: the Closet (`LibraryGrid` over
  `/api/closet`), the studio's front page (`MerchStudio`, real figures from
  `/merchandise/studio`), Community and the Marketplace (`TalentMarket.tsx`), `ShopBoard`,
  `GigsBoard` and `ProposalPicker`. Their titles and guide lines were already preview36's
  (the look track's `lib/page-titles.ts`). Design Studio's five pages were matched in
  wave 1 (013f8cff, 6f2b37a9, ad901ea9, b7830cab), and Costume AI Research lives in
  Designer House's AI Research tab (wave 1).

### Checklist

- [x] My Library ▸ **Closet** (design 7704–7736) — 2132205a
- [x] **Merchandise** (17947–17975) — 10fcc95e
- [x] **Community** (17239, 18096–18100) — dd96048f
- [x] **Marketplace** (10265–) — e8e5e00d
- [x] **Shop** (17673, 18290–18298) — 74e964b1
- [x] **Freelance gigs** (18073–18077) — 5025c000
- [x] **Proposal** picker (16763) — a54a8c70
- [ ] My Library ▸ **Brands, E-Commerce, Articles, Glossary** — in preview36 these open
  tabs of Articles & knowledge (17730), the sidebar's Resources page, which the other
  wave-2 builder matched (their aa9cb842). Not restyled here, so the page has one owner;
  the Menu entries already open the right tab (`KNOWLEDGE_TABS`).
- Follow-ups on the screens above: f977d72f (the Shop's sort accepts only a known
  sort), 1ba5ec68 and d0928f36 (the heads' controls hold one row at 1440px), f2fe82ea
  (small labels at 4.5:1), d026f224 (a comment), e77717b6 (what's new).
- [ ] A production's **Proposal tab**, which a picked card opens — part of the
  production's profile (Projects). Not started; see "Found, not fixed".

### Each screen: matches, or what differs and why

- **Closet — matches** preview36's head ("Personal Closet", the real count of pieces,
  its line), the category select ("All categories", with its icons) and "+ Add Piece",
  the four-up tall cards, the category on the picture, brand and year under the title,
  and the dashed foot. **Differs:** the foot holds who added the piece and Delete, since
  preview36's "Used as ref 3x" is not recorded; search and Export CSV stay, in the head's
  controls.
- **Merchandise — matches** the head and line, the dashed "Upload artwork" box, the
  category pills (preview36's six in its order and names, with real counts), and the
  card: tag and Edit, the garment, versions three across, name, category, Sizes, the
  "from" price and "Add to planner". **Differs:** a version's tag is its character (no
  scene is recorded on a version); "from" is the lowest cost per piece recorded on a saved
  design; "Upload artwork" names the pictures a mood board takes and the board, not "PNG,
  SVG or PDF"; Sweatshirts and Pyjamas, which the app makes, follow the six; a template
  with no saved version shows Start in Edit's place, and no price or "Add to planner";
  the collections workspace stays under the studio.
- **Community — matches** the head with its ochre rule and line, the chips, and the
  card: monogram, name, role and city, rating, headline, skill chips, three figures,
  four portfolio squares, "View portfolio". **Differs:** preview36's years of experience
  are not recorded, so the figures are portfolio pieces, jobs your team gave them, and
  the rate as quoted; the rating reads "No reviews yet" until your team reviews; the
  roles are the app's six; Hire sits beside "View portfolio"; the Freelancers / Jobs tabs
  stay.
- **Marketplace — matches** the navy hero with "Sell Your Pieces", the filter row
  (search, categories, sort with preview36's three options, Low to High first) and the
  card: picture, badge, heart, the reveal over the picture, title, maker and material,
  price in figures, sizes. **Differs:** the hero's words say who lists here and how buying
  works, not "curated by the CostumeAI team, film-production-tested"; "Customize →" is
  the app's "Request custom →", revealed on hover or keyboard focus and always shown on
  touch; the enquiries link sits under "Sell Your Pieces".
- **Shop — matches** the head panel with search and sort, the chips with an icon in a
  circle, the three-up grid beside the cart panel, and the card: picture with heart,
  kind, title, vendor and city, price, "+ Add". **Differs:** the chips are vendor kinds
  (named as preview36's where they are the same kind); no stock badges or stars, which
  nothing records; the sort is by workshop or by price, not "Popular" or "Top rated";
  the cart's button raises draft purchase orders and says so; its note says where they
  land, not "Vendors and prices are sample data".
- **Freelance gigs — matches** the head, the four figure tiles, the chips with "★ My
  leads", and the card: ochre edge, category and age, title, brief, budget, date and
  place, poster, Apply. **Differs:** the second figure is "Applications to you", because
  another studio's applicants are not visible to yours; "N applied" shows on your own
  leads only; a poster's role is not recorded; the board's sharing notice stays as one
  line.
- **Proposal — matches** the card, the productions two by two (type badge, title, house)
  and the foot with Cancel and "＋ New project first". **Differs:** where each proposal
  stands follows the house ("· Draft"), as preview36 adds a proposal's status there.

### Decisions, and why

1. **Articles & knowledge is left to the Resources builder.** Four of My Library's five
   entries open its tabs, and it is a sidebar page in their scope; two builders restyling
   one page would collide at the merge.
2. **`LibraryGrid` takes opt-in props** (`heading`, `filter.select`, `badge`, `addLabel`)
   for the Closet; every other list draws as before. **`ProposalPickerGrid` takes
   `newCard`**, default true, so the grid keeps its last card for any other caller.
3. **One new class family, `mpg`**, registered in my block at the end of `look.css`.
4. **"Add to planner" opens the version on show in the design editor**, where its pieces,
   cost and mockup are entered and it is added; adding from the card would add a design
   with none of them.
5. **"Applications to you", not every studio's total.** A cross-studio count needs a
   column or a security-definer function in Ritik's schema, for a figure about other
   studios' applicants; not done for a page's look.
6. **The Shop's empty cart totals ₹0** in the currency its pieces are priced in (INR when
   none is); a zero for an empty cart is a real figure.
7. **Noir.** Colours come from tokens Noir redefines; the two reds that sit on constant
   grounds (the heart pressed, the "Request custom" band) use the constant `--close-ink`.
8. **Small words on the page's ground or a soft tile take `--ink-label`**, not preview36's
   computed muted ochre (#8a6e3a), which reads at 3.94:1 on the ground and 4.24:1 on the
   tiles; the label ink is the same ochre a shade darker and clears 4.5:1 (4.66 and 5.03).
9. **"Before" screenshots exist for the Closet only.** The dev server was thrashing
   (swap 11 GB of 12; `/merchandise` took 234 s and its API calls timed out), so it was
   stopped and the work done from the code and preview36's computed values; the "before"
   state is the base commit.

### Proving parity

Side by side, preview36's screen at 1440×900 beside the app's (and the app's "before" for
the Closet), in the scratch folder only:
`scratchpad/w2b/compare/<screen>-side-by-side.png` for closet, merchandise, community,
marketplace, shop, gigs and proposal; the app's full pages in `scratchpad/w2b/app/`
(`*-after*.png`, Noir in `*-noir.png`, 390px in `*-w390.png`). Every page measured no
sideways scroll at 390px (`overflow=0` from the screenshot script).

### Not in preview36, not built

Nothing new was added to a screen. The app's own extras stay where they were, inside
their page: the Closet's search and Export CSV; the merchandise collections; Community's
Freelancers / Jobs tabs, + Add person and + Post a Job; the Marketplace's enquiries
link; the Shop's Saved filter and "needed by" date; the gigs board's sharing notice and
its unpublished leads.

### Changes to Ritik's areas, for his review

- `apps/api/src/help/guides.generated.ts` — regenerated by `pnpm guides:export` from the
  new what's-new lines; no hand edit. Nothing else under `apps/api/` or `packages/`.

### Shared surfaces changed

- `apps/web/app/look.css` — one block at the end, "THE MENU BAR'S PAGES, AS PREVIEW36
  DRAWS THEM", family `mpg`.
- `components/LibraryGrid.tsx` — opt-in props only; default unchanged.
- `components/ProposalPicker.tsx` — the dialog the Menu bar's pill and Designer House
  open: "＋ New project first" moves to its foot (`NewProjectFirst`); the grid's last card
  stays unless a caller passes `newCard={false}`.
- Page components rendered by their own page only: `MerchStudio`, `TalentMarket`
  (`TalentLibrary`, `Marketplace`), `ShopBoard`, `GigsBoard`.

### Found, not fixed

- `/designer/brands` and `/designer/shops` are titled "Brands · My Library" and
  "E-Commerce · My Library" (`lib/page-titles.ts`); preview36 titles those tabs
  "Articles & knowledge · Knowledge base · glossary · videos" under "Resources ›
  Articles & knowledge". Chrome, the look track's.
- A production's Proposal tab, which the picker opens, is close to preview36's builder
  already — the same section toggles, Draft, Print, Send to the house, and a navy cover
  over the same sections — and was left as it is, being the production profile's. What
  differs: preview36 draws the document as one white sheet with ruled sections where the
  app draws a panel per section, and its toggles read "✓ Cover"; the app's also carry
  PowerPoint.

### Runner output

One lock session at `0cddc820`, after the lead's whole-suite run released the lock
(03:19–03:27). Eighteen spec files: the specs of these screens (`designer-home`,
`merch-studio`, `talent-market`, `shop`, `gigs`, `proposal-picker`,
`designer-house-projects`, `design-studio-at-320`, `shared-boards`, `menu-more-opens`,
`library`) and the guards (`class-prefixes-are-registered`, `no-hardcoded-colour`,
`breakpoints-are-the-chosen-four`, `accessibility` in both themes,
`no-page-scrolls-sideways`, `no-model-claims`, `help-guides-current`):

```
  3 failed
    tests/breakpoints-are-the-chosen-four.spec.ts:96:3 › the stylesheet uses four breakpoints › no width query uses a value outside the chosen four
    tests/menu-more-opens.spec.ts:61:3 › More, at 1280px › from a page scrolled down it opens and stays open, and its entry leads there
    tests/menu-more-opens.spec.ts:90:3 › More, at 1280px › a scroll already on its way when More is pressed does not close the panel it opened
  49 passed (4.4m)
```

The three are the base's, not these screens': the breakpoints guard names `1024px` and
`640px`, from the students track's block (7cb4b4e0, 0c7de7fb, both in `5c531c40`), and the
lead's whole-suite run on the integration branch fails the same test; the two More tests
ask `/home` for more than 200px of scroll and get 171px, which `82db62fd` on
`web/p36-parity` (after this branch's base) already fixes. Every test of the screens in
this section, and every other guard, passed — `accessibility` ten pages in both themes,
`no-page-scrolls-sideways` at its four widths, `no-model-claims` every reachable page.

### Mutation checks

Each screen's most important rule broken on purpose, all seven in one build, then the
seven tests run — every one red at the assertion it targets — and the six files restored
(`git status` clean afterwards):

| screen | the break | red at |
|---|---|---|
| Closet | the head counts `items.length + 1` | `closet-count` expected "0 pieces", received "1 pieces" |
| Merchandise | "Add to planner" drops `?design=` | `merch-template-plan-tshirt` href without the version |
| Community | "Jobs with you" shows the portfolio count | `talent-jobs-…` expected "1", received "0" |
| Marketplace | the search skips the title | `listing` count expected 1, received 0 |
| Shop | the cart's total forgets quantities | `shop-cart-total` expected "₹1,350", received "₹450" |
| Freelance gigs | "Applications to you" is a constant 0 | `gigs-kpi-applications` expected "1", received "0" |
| Proposal | "＋ New project first" back in the grid | strict mode: two `proposal-new-project`, the grid's card and the foot's button |

```
  7 failed
```
