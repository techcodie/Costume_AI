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
