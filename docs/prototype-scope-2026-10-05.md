# The prototype's scope, measured against what exists

**Branch** `web/prototype-scope`, off `web/ui-completion` at `308d0e6`.
**Measured** 2026-10-05 in `/Users/anshbaheti/costume-ai-proto`, `node v22.23.3`.

The approved prototype — `design/uploads/preview17.html`, 795,596 characters —
is the reference for the whole application, not only for the screens built so
far. This document classifies all eighteen of its sections against the data
that would have to exist to build each one honestly.

## The rule this document is written under

`design/README.md` opens with *"READ THIS FIRST: the design's central claim
about how this works is wrong"*, and that is not a footnote. The prototype says
the AI *"builds the scene-by-scene breakdown automatically"* and that the
pipeline is *"six steps, fully automated"*. It is not. A deterministic parser
finds scenes, boundaries, numbers, page ranges, eighths and the speaking
roster; the model is asked for a mood tag and a costume brief on a scene the
parser has already bounded.

Two more rules follow from it and are the same rule: **the AI does not cost the
wardrobe** (its itemisation was measured at ~4.2 garments of the ~8 in an
outfit, so costing from it understated the wardrobe by half, always, in one
direction) and **the AI does not count the script**.

So: following the prototype means its **layout, scope and visual direction**.
It does not mean its claims. Where a section cannot be built without making one
of those claims, or without rendering a number nobody has, it is not built, and
the sidebar says so.

## Services and ports

Twenty-one sibling worktrees are live, so this run took its own stack:
`costume-postgres-proto` **59432**, `costume-redis-proto` **59379**,
`costume-minio-proto` **19900**/19901, e2e web **3160**, e2e api **3161**. No
container this session did not create was touched. `costume_web_e2e` was
dropped before the first run; on a fresh Postgres it did not exist.

---

## Gate 0 — the baseline

Run before anything was touched, so a later red can be attributed.

```
pnpm typecheck --force     Tasks: 9 successful, 9 total   Cached: 0 cached, 9 total
pnpm build --force         Tasks: 5 successful, 5 total   Cached: 0 cached, 5 total
pnpm --filter @costume/web test
                           839 passed (22.7m)   EXIT=0
```

`Cached: 0 cached` on both is the point — a replayed turbo log is not a
verification, and `globals.css` is not typechecked by anything, so only a real
build compiles it.

839 is `web/ui-completion`'s handover figure, unchanged, which is what branching
from a clean tree should produce.

---

## Section sizes, measured

```
sec-report-page         147.6 KB      sec-marketplace           7.6 KB
sec-designer-workspace  108.0 KB      sec-houses                6.3 KB
sec-vendors-page         54.1 KB      sec-content-studio        5.2 KB
sec-students             42.7 KB      sec-content               3.3 KB
sec-scene                35.6 KB      sec-projects              2.9 KB
sec-budget-calc          32.0 KB      sec-dashboard             1.3 KB
sec-characters           30.6 KB      sec-moodboard             1.3 KB
sec-sizes                15.6 KB      sec-budget-page           0.6 KB
sec-merchandise          11.3 KB
sec-graphic-designers    10.0 KB
```

Eighteen sections, all eighteen ids distinct. These agree with the figures in
the brief within rounding, so that measurement verifies.

---

## The eighteen, classified

Verdicts: **BUILD AS DRAWN** · **BUILD SCOPED** · **BUILD AS REFUSAL** ·
**DO NOT BUILD**. The test for every one is `apps/web/README.md` rule 6 — do
not build UI for data that does not exist — so each row names the table behind
it, or says there is none.

The schema module declares **39 `pgTable`s** (`grep -c 'pgTable(' packages/db/src/schema.ts`).
An earlier draft of this document said 47, counted from `CREATE TABLE` across
the migration files — which is a different measure, because it includes tables a
later migration dropped. The two numbers answer different questions and neither
is wrong; stating which was counted is the part that was missing.

The tables that decide most of this list are absent: there is no `families`, no `actors`, no `products`, no `orders`, no
`listings`, no `reviews`, no `ratings`, no `inventory`, no `vouchers`, no
`approvals`, no `annotations`, no `students` and no `assignments`.

### Already built

| section | route | note |
|---|---|---|
| `sec-dashboard` | `/dashboard` | **ours is richer than the prototype's 1.3 KB** |
| `sec-projects` | `/projects` | plus create and switch, which the prototype has no notion of |
| `sec-houses` | `/houses` | |
| `sec-content` | `/content` | built as a route by `web/ui-completion` |
| `sec-budget-page` | `/budget` | the prototype section is 0.6 KB and essentially empty |
| `sec-moodboard` | `/moodboards` | **ours is richer, minus Pinterest** — see refusals |
| `sec-scene` | `/scene` | Scene Studio, Ritik's surface |

### To build

| section | verdict | what backs it, or does not |
|---|---|---|
| `sec-vendors-page` | **BUILD SCOPED** | `vendors` and `costume_vendor_assignments` exist (0072). A **Measurement Glossary** is real and cheap: `pom_definitions` carries `name`, `code` **and `description`** — a read-back of a vocabulary somebody already seeded. Catalogue of past work, clientele database, ratings, reviews, turnaround, on-time %, order counts and the workshop walkthrough **video** have no tables and no mechanism |
| `sec-budget-calc` | **BUILD SCOPED** | `costumes`, `costume_looks`, `rate_cards`, `wardrobe_spend` and `scene_characters` exist, so scene × character × costume with an estimate is real. **Master Inventory, vouchers, approval workflow, shoot dates and allocated-vs-spent** do not exist |
| `sec-characters` | **BUILD SCOPED — co-stars only** | `characters` holds `normalized`, `canonical_name`, `is_from_cast_input`, `scene_count`, `speaking_scene_count` and **nothing else**. An earlier draft of this row listed `first_scene_id`: it was created in `0000_initial.sql` and **dropped in `0033_drop_stale_scene_references.sql`**, so reading the creating migration without grepping later ones produced a column that has not existed for thirty-three migrations — the trap `CLAUDE.md` names, and the dropping migration's own title says why it went. **Identity & Contact (stage name, age, gender, role, bio, photo) and Hair & Makeup have no columns at all**, and adding them is a schema decision in Ritik's area with privacy consequences, not a UI gap. Co-stars is derivable from `scene_characters` today |
| `sec-sizes` | **BUILD SCOPED** | `character_measurements`, `measurement_categories`, `pom_definitions` exist. **Family / ensemble grouping does not**: it needs a `families` table and an ACTOR identity distinct from a character, so the same person can return across projects. Neither exists |
| `sec-report-page` | **BUILD SCOPED — the library, not the customizer** | measured inside the section: `pin` 190, `drag` 61, `embroider` 54, `annot` 33, `canvas` 33, `tool` 28, `stitch` 17. Byte size was a PROXY for how much honest product a section holds and it came apart here. the Reports **library** is real — `/summary`, `/breakdown/print`, `/breakdown/print/character` and `/history` all exist and are largely unreachable from one another. But most of its 147 KB is **not a reports page**: it is an image customizer with draggable pins, tool modes (Colour, Fabric, Size, Modify, Embroidery, Note), undo/redo and "Save & Add to Character Spec". That needs an annotation model that does not exist, and its embroidery half duplicates a feature that is its own next task |

### To refuse — the screen exists and says it is not built

| section | why |
|---|---|
| `sec-content-studio` | *"✨ AI Script Generation — Generate scripts from prompts… AI writes a full script with scenes, characters, and dialogue."* This is the single claim the product exists to refuse. It is not pending anybody's time; there will be no commit that enables it |
| `sec-merchandise` | A "Movie Merchandise Studio" with a category picker, artwork upload and a customizer. The **preview half already exists** — the Embroidery Studio puts artwork on six garment shapes. The **commerce half has nothing**: no product table, no print areas, no order path, and the prices on screen (₹349, ₹449, ₹799, ₹249, ₹299) are invented |
| `sec-marketplace` | *"Curated, one-of-a-kind garments… every piece is film-production-tested — now available for private purchase."* A storefront with listings, prices (₹24,500, ₹18,000), badges, filters, sorting and "Sell Your Pieces". No listings, no sellers, no orders, no payments, no shipping — and "curated by CostumeAI" and "film-production-tested" are claims with nobody behind them |

### Do not build

| section | why, and what would have to become true |
|---|---|
| `sec-designer-workspace` | *"✨ Ask Claude — Research"* and *"Private AI Research"* — refused outright. The rest is a different application: Clients 14, Vendors 42, Closet 28, Brands 12, billing, courier partners, inventory, patterns, "$12,400 in pending vendor invoices", "2 unread chats". Every figure invented; none of those entities exists |
| `sec-students` | A student LMS — NIFT Mumbai, Semester 5, 7 assignments, 4.6 GPA, a 2.4K community, professors. And *"Describe your idea or paste a brief — AI builds the structure"*, which is the banned claim again. This is a different product for a different user |
| `sec-graphic-designers` | A talent marketplace: *"Hire verified graphic designers"*, star ratings, review counts, "From $120/design", "Hire" buttons, "Post a Job". Needs designers, jobs, reviews, payments. None exists, and **"verified"** is a word this product has no mechanism for |

---

## What is deliberately not implemented, because it would make a false claim

This list is the point of the document. Every item is drawn and styled in the
approved prototype and is **not** being built.

**Claims about what the model does**
- *"AI builds the scene-by-scene breakdown automatically"* and *"six steps,
  fully automated"* — the governing refusal
- *"✨ Script Generator — AI writes a full script"* (`sec-content-studio`)
- *"✨ Ask Claude — Research"*, *"Private AI Research"* (`sec-designer-workspace`)
- *"AI builds the structure"* from a pasted brief (`sec-students`)
- *"Scene Intelligence AI"* (`sec-scene`)

**Verification nobody performs**
- *"✓ Verified Workshop"*, *"Mandatory verification"*, *"6 verified workshops"*
- *"Hire verified graphic designers"*
- ratings (★4.8), review counts (142), on-time percentages (96%), turnaround
  (12 days) — no mechanism, no reviewer, no data

**Counts fabricated for the mockup**
- Characters Library **18**, Families **5**, Saved Measurements **142**,
  "Avg. Height 5'9\"", "Most Common Size M/32 — 7 characters", "+3 this month"
- Tailor Network **6**, Active Orders **7**, Delivered **284**,
  Catalogue · Past Work **28 pieces**
- Clients **14**, Vendors **42**, Closet **28**, Brands **12**, Community **2.4K**
- Moodboards **3 boards · 86 pins**, and 14/18/22/32 pins
- "Spent so far ₹1,37,050 · Remaining ₹62,950 · 68.5% of allocated budget used"
- Merch and marketplace prices: ₹349, ₹449, ₹799, ₹249, ₹299, ₹24,500, ₹18,000

**Integrations that do not exist**
- *"📌 Pinterest"* moodboard sync — no app, no OAuth, no account, nothing to
  sync with. `/moodboards` holds human uploads and says so

**Data the parser does not and will not produce**
- a shot timeline, which assumes **timecodes** — there is no video
- any surface assuming **non-speaking character presence**, which is parked
  with evidence at ~16% best measured recall (`docs/parser-design.md` §7).
  `present_characters` is stored and deliberately not displayed

**Real people's names in the mockup**
- the prototype names a working director and uses real-sounding production
  houses and actors. None of it is copied into a fixture, a test, a commit
  message or a seed here

---

## Ranked by what a costume supervisor would notice

Not by effort. Four of these are worth building; the ranking is the order they
earn their place on a screen.

1. **The Measurement Glossary** (`sec-vendors-page`). The cheapest real thing
   in the whole prototype. `pom_definitions` already carries a name, a code and
   a **description** per point of measure, seeded per organisation, and nothing
   anywhere reads it back. A tailor and a designer disagreeing about where
   "waist" is measured is a garment remade; a glossary is the fix, and it is a
   read of a table that already exists.

2. **Scene × character × costume** (`sec-budget-calc`). A view a supervisor
   genuinely works from, and distinct from `/budget`'s estimate-against-invoiced.
   The parser gives the cast per scene, `deriveCostumes` gives the spans, the
   rate card gives the money.

3. **Co-stars** (`sec-characters`). Which characters share scenes is derivable
   from `scene_characters` today and is not on any screen. It answers "who is
   in the fitting at the same time", which is scheduling.

4. **The Reports library** (`sec-report-page`). Not the customizer — the
   library. `/summary`, `/breakdown/print`, `/breakdown/print/character` and
   `/history` all exist and none links to another. `docs/reachability.md` calls
   this the project's standing bias: *"we are better at recording than at
   showing"*, with five of eight unreachable capabilities being read-backs of
   things already recorded.

### And the two that were asked for by name

**Movie Merch** and **Marketplace** are the two techcodie named for the
sidebar, and they are also the two with the least behind them — 11.3 KB and
7.6 KB of prototype, and nothing in the data layer. They go into the rail now
as **disabled items with a SOON tag**, which is what "separate in the left
side" asks for and is honest on the day it lands. `CLAUDE.md` is explicit that
an item flips from disabled to enabled **in the same commit that makes the
route real**, never before.

---

# What was built, and what was refused

## Built

| what | where | why it was honest to build |
|---|---|---|
| **Movie Merch and Marketplace in the rail**, disabled | `lib/nav.ts`, a new **COMMERCE** group | techcodie asked for both as their own items. Disabled is the only honest state: neither has a route, a table or an order path |
| **The Measurement Glossary** | `/measurements` | `pom_definitions` already carried name, code **and description**; `GET /v1/pom-definitions` already returned it sorted; nothing read it back |
| **Co-stars** | `/characters/[id]` | `scene_characters` is written on every parse and which characters appear together was on no screen. Derived at read time from the breakdown's derived scene keys, never stored |

## Refused, with the evidence

**The Reports hub — refused, and this reverses the brief's own Phase 2.**

The brief ranked `sec-report-page` the biggest honest gap off its 147 KB, and
re-scoped it mid-task to "a hub that makes four existing surfaces reachable
from one another". Measured, that premise does not hold either:

```
Summary             /summary              top-level nav item
Breakdown Export    /breakdown/print      top-level nav item
Revision History    /history              top-level nav item
Per-character       /breakdown/print/character
                    linked from /breakdown/print:233
```

All four are reachable — three in one click, the fourth in two. A hub would be
a fifth page listing four pages already to hand, which is the duplicate this
project has refused twice before: `/budget` as a duplicate of the costume
workspace, and Content Types as a route before it had anything only it could
say. `docs/reachability.md`'s "better at recording than at showing" is a real
bias and it was the right instinct, but it had already been acted on here.

The 147 KB itself was a **proxy** for how much honest product a section holds,
and it came apart exactly where the proxy rule says it does. Inside that
section: `pin` 190, `drag` 61, `embroider` 54, `annot` 33, `canvas` 33, `tool`
28, `stitch` 17. It is an image customizer, not a reports page, and it needs an
`annotations` table that does not exist while duplicating a feature the next
task already owns.

**Movie Merch and Marketplace as routes — refused.**

Both stay SOON rather than becoming refusal pages, which the brief names as the
correct outcome. A refusal page behind a nav item that cannot be clicked is a
page nobody reaches; a nav item that can be clicked says the feature exists.
The honest state is the one already shipped: visible, disabled, labelled.

What would have to become true: a product catalogue with print areas and
prices, an order path, and for the marketplace, listings, sellers, payments and
shipping. The preview half of merch — artwork on a garment — already exists as
the Embroidery Studio, which is why building a second one would be the
duplication `/budget` was refused for.

**Characters: Identity & Contact — refused.**

`characters` has no columns for stage name, age, gender, role, bio or photo.
Adding them is a schema decision in Ritik's area with privacy consequences, not
a UI gap.

**The Costume Budget Calculator — not attempted, and named rather than half-done.**

Ranked second of the four worth building and the largest remaining. It is not
hard because of the data — `costumes`, `costume_looks`, `rate_cards` and
`scene_characters` are all there — it is hard because getting it wrong is
expensive in one direction. `BudgetPanel`'s own comment calls per-scene
multiplication "the per-scene multiplication this whole model exists to
avoid", and the API's `perScene` field is deliberately rendered nowhere: a
costume worn in nine scenes is one costume, not nine. The prototype's layout
is scene rows with per-character money on each, which is precisely the shape
that implies the wrong total. That deserves its own task rather than the end of
this one.

## A coverage gap, named rather than papered over

`CoStars` distinguishes three sources — a breakdown, no script, and a failed
read — and only the first is asserted. The other two are **not reachable from
this suite**: the breakdown is read server-side, so `page.route` never sees the
request and cannot fail it, and taking the database offline does not isolate it
because the character read fails first and the page renders `ApiUnreachable`
instead. `no-script` cannot be seeded at all, because a character exists only
because a parse created it.

A `test.skip` would have reported a pass for an unchecked branch, which is what
this repo bans. The gap is written here and in `co-stars.spec.ts` instead.

---

# The sidebar decision

**Movie Merch and Marketplace are in the rail, disabled, in a fourth group
called COMMERCE.**

The three existing groups — WORKSPACE, PRODUCTION, INSPIRATION — are all about
making one production's costumes: reading the script, deriving the wardrobe,
measuring the cast, pricing it, finding who sews it. A storefront is neither
pre-production work nor inspiration. Under PRODUCTION it would sit in the
middle of the breakdown pipeline; under INSPIRATION it would call a shop a
reference. Their own group also makes the honest thing legible — two disabled
items together read as a stated direction, where the same two scattered among
working links read as broken ones.

**The reversal this enacts.** `lib/nav.ts` departure 2 cut six workspace tabs,
these two among them, reasoning: *"Seven disabled items read as a roadmap;
thirteen read as vapourware."* That is a judgement about how many unbuilt items
a reader tolerates — not a finding about these two screens. techcodie owns the
sidebar and decided differently for these two specifically, so these two come
back and the reasoning is cited rather than overridden.

**Recommendation on the other four: leave them cut.** Two disabled items is a
direction; six again is exactly what that sentence was written against. And
three of the four would have to be refused on their content regardless of the
count:

- **Designer Home** carries *"Private AI Research"* and *"✨ Ask Claude —
  Research"*, plus Clients 14, Vendors 42, Closet 28, Brands 12 and "$12,400 in
  pending vendor invoices" — none of which exists.
- **Students** is a different product for a different user — NIFT Mumbai,
  Semester 5, 7 assignments, a 4.6 GPA, a 2.4K community — and carries *"AI
  builds the structure"* from a pasted brief.
- **Graphic Designers** hires *"verified"* designers by star rating, with
  reviews and per-design pricing, needing designers, jobs, reviews and
  payments.

**Budget Calc** is the only one of the four with real data behind it, and it is
the one worth reconsidering — but as the scene × character × costume view
described above, not as the prototype's layout, and in its own task.

---

# For Ritik

Nothing under `packages/**` or `apps/api/**` was changed. The list below is
what this task found that belongs to him.

| what | why it is his |
|---|---|
| **Pinning a reference image to a specific look** | needs a table and an endpoint. Carried over from `web/ui-completion` |
| **Identity & Contact on a character** — stage name, age, gender, role, bio, photo | a schema decision with privacy consequences, not a UI gap |
| **A co-stars endpoint**, if this should not be derived client-side | today it is derived from the breakdown export at read time, which needs nothing new. A dedicated endpoint would be his |
| `analyse` / `analyze` in `SceneStudio.tsx` | Scene Studio |
| `RADIUS.pill`, and two mood colours below the AA contrast bar | `lib/tokens.ts` is a shared surface |

---

# What the embroidery task inherits

`EmbroideryStudio.tsx` 1,347 lines · `lib/embroidery.ts` 1,077 ·
`EmbroideryCanvas.tsx` 521 · `EmbroideryPlacement.tsx` 289. Three specs. No API
module of its own — it rides on `routes/costumes.ts` — and no migration of its
own.

Three things from this task land on its desk:

1. **The prototype's Reports section contains an embroidery surface**
   (`embroider` 54, `stitch` 17, an "Embroidery Library" with a Zardosi
   picker). It was refused here specifically so it is designed once, by the
   task that owns the feature, rather than twice.
2. **`sec-merchandise` is a second artwork-on-a-garment preview.** The studio
   already puts artwork on six garment shapes. If merch is ever built, it
   should reuse that rather than grow a parallel renderer.
3. **The honest limit is already on screen and should stay.** The studio states
   that its export is a preview PNG and *"not a DST/PES machine file — a
   machine file is a separate digitising step this does not do"*. Stitch path
   quality is the visible improvement; the machine format is the larger one.

---

# The gate

Phase 7, in CI's order. Every line is the runner's own output from that run.

```
install          pnpm install --frozen-lockfile     EXIT=0
typecheck        pnpm typecheck --force             EXIT=0   Tasks: 9 successful · Cached: 0 cached
build            pnpm build --force                 EXIT=0   Tasks: 5 successful · Cached: 0 cached
test             pnpm test                          EXIT=0
no-skips         pnpm test:no-skips                 EXIT=0
no-empty-tasks   pnpm test:no-empty-tasks           EXIT=0
corpus           pnpm corpus                        EXIT=0
corpus:lint      pnpm corpus:lint                   EXIT=0
corpus:mutate    pnpm corpus:mutate                 EXIT=0
```

`Cached: 0 cached` on both forced steps is the point: a replayed turbo log is
not a verification, and nothing typechecks `globals.css` — only a build
compiles it.

## Against the Phase 0 baseline

| package | baseline | after | |
|---|---|---|---|
| `screenplay-parser` | 236 | **236** | unchanged, and it had to be — `packages/` was never touched |
| `llm` | 178 | **178** | unchanged |
| `db` | 517 | **517** | unchanged |
| `api` | 865 | **865** | unchanged |
| `web` | 839 / 82 files | **845 / 84 files** | +6 tests, +2 spec files, all added here |

```
  packages/screenplay-parser: 21 files, 236 tests, 0 skipped
  packages/llm: 4 files, 178 tests, 0 skipped
  packages/db: 8 files, 517 tests, 0 skipped
  apps/api: 54 files, 865 tests, 0 skipped
  apps/web: 84 spec files, 845 tests collected, 0 skipped

  every test file produced a result, and nothing skipped
  every one of 5 turbo tasks has an implementer

  boundary   P 1.000  R 1.000  F1 1.000   (tp 352  fp 0  fn 0)
  character  P 1.000  R 1.000  F1 1.000   (tp 521  fp 0  fn 0)
CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields
CORPUS LINT CLEAN
GUARDED: 19 of 23, 4 allowlisted gap(s), 0 unexpected
```

`19 of 23, 4 allowlisted, 0 unexpected` is **unchanged**. An unchanged
allowlisted gap is not a finding; a new one would have been.

## The slim job

A detached throwaway worktree installed without optional dependencies, so the
parser runs with no native canvas:

```
pnpm install --frozen-lockfile --no-optional   EXIT=0
ok: canvas absent
pnpm corpus                                     EXIT=0
  boundary   F1 1.000      character  F1 1.000
CORPUS GREEN
```

Removed afterwards.

## One red along the way, and it was a tripwire working

The full suite reported `844 passed, 1 failed` before the gate. The failure was
`scene-studio.spec.ts`'s hardcoded nav count, which exists to go red when the
rail changes so that "a link appearing in the sidebar unremarked" cannot
happen. It fired on Movie Merch and Marketplace, correctly, and the review it
forced was the right one: those two point nowhere on purpose. Eighteen became
twenty, and both keys are now asserted disabled so the review is a test rather
than a memory.

That count stays a literal, deliberately. The *other* 18 — in
`reachability.spec.ts`'s icon test — was incidental non-vacuity and now reads
`NAV_ITEM_COUNT`, because a number nobody needs to review is the shared-number
defect `scripts/no-skips.mts` was rewritten to remove. Deriving the tripwire
would make it pass silently on exactly the change it exists to catch.

## What was NOT run, and is not claimed

**GitHub CI.** Payment-blocked, and this task was told not to gate on it.
Nothing here substitutes for it: the remote pipeline differs in a cold install,
absent services, absent gitignored fixtures and a slower machine.

**Nothing is pushed.** `web/prototype-scope` sits on `web/ui-completion`, which
sits on `integration/all`, none of which is pushed.
