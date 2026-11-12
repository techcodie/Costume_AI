# Sizes & Measurements tabs, and the budget plan

**Branch `web/sizes-and-budget`, 2026-11-06.** Two pieces of the approved
prototype (`design/uploads/preview17.html`) built on real data: the Sizes &
Measurements page's three tabs — Characters, Families, Analytics — and the
Budget Calculator, with printable payment vouchers. Migrations `0091` and
`0092`. `apps/api/**` and `packages/db/**` are Ritik's area: everything there is
a proposal for his review.

---

## 1 · Sizes & Measurements

Every page of the section now carries one header, laid out as the prototype's:
a line of description with the tab's own actions to its right, then a segmented
tab bar — **Characters · Families · Analytics · Garment specifications** — with
the API's count beside Characters and Families (left off, never zeroed, when it
could not be read). The sidebar opens it on Characters, as the prototype does.
The garment specifications keep their routes; they are one visible click away
from every tab.

### Characters (`/measurements`)

Four tiles with real counts (characters, measured *N of M* with a *show them*
link, linked to an actor, actors with saved sizes), then a card per character
as the prototype draws it: a monogram, scenes and who plays them, a neutral
figure with the height, the six working measurements, then height, weight and
shoe. An unmeasured character's card says what to do instead of showing eleven
dashes. The cast table is one toggle away and the choice is remembered; search,
a *not measured yet* filter, a units switch (*as recorded*, cm·kg, in·lb) and
CSV export of exactly what is on screen sit above both. Lengths stay stored in
centimetres; *As recorded* shows each character in the unit their measurer chose.

`?height=170-175&unit=cm` filters the cast to one height band — that is what a
height bucket on Analytics links to — with a chip that clears it.

### Families (`/measurements/families`)

A **family** is a saved group of actors whose sizes carry over between
productions — a real family, a regular ensemble, a background-cast pool. The
prototype drew five sample families with stock photographs; this tab starts
empty and holds only the people a production house adds. The cards follow the
prototype's grid — a monogram tile, members as initials, then *saved sizes N of
M* and *cast in* under a dashed rule — and the last card in the grid makes the
next family.

The person playing a character did not exist in the schema, so `0091` adds:

| table | holds |
|---|---|
| `performers` | a person, by name — "Actors" on screen. Named for the person so it cannot be confused with the actor reference image in measurement specs |
| `performer_measurements` | their saved sizes: the same eleven columns and units as `character_measurements`, so a copy in either direction moves column for column |
| `performer_groups`, `performer_group_members` | families, with a case- and space-insensitive unique name per org |
| `character_performers` | who plays a character. Holds `characters.id`, which is safe because persist.ts upserts characters `ON CONFLICT (project_id, normalized)` — a re-parse keeps every id. Asserted across a real re-parse in `performers.test.ts` |

`character_measurements` gains `copied_from_performer_id` and `copied_at`. The
character page has a *Who plays* panel: link an actor, copy their saved sizes
in one click (confirmed when it would replace measurements), or save the
character's measurements back onto the actor. A copy always says where it came
from and when, and an edit made afterwards is reported as one. Deleting an
actor keeps sizes already copied onto characters, with their date.

**Not collected:** the prototype's actor cards carried Instagram handles, phone
numbers and follower counts. None of those is a size, and an actor's contact
details are theirs to give, not this page's to collect.

### Analytics (`/measurements/analytics`)

Four tiles — measured *N of M*, and the median height, waist and chest with how
many people each is taken from — then who still needs measuring, the one thing
on the tab somebody can act on today. Then the spread, as the prototype draws
it: height as buckets, and chest, waist, hips, inseam and shoe sizes (as
written) as horizontal bars with the count printed on every row. Scope: this
production's characters, or every saved actor. Units: cm or in, banded at 5 cm
or 2 in.

- **The API counts; the page draws.** `GET /v1/projects/:id/measurement-analytics`
  returns the bands, medians, denominators and each field's busiest band.
  `bandsOf` asserts every band set accounts for every value it was given.
- **The line under a chart says "more fall in X than in any other band"**, not
  "most": the busiest of seven bands can hold two people. When bands tie,
  `busiestOf` returns all of them and the line says no single size leads.
- **A height bucket opens the characters it counted.** In this production each
  bucket links to the Characters tab filtered to that band, and the filter uses
  `bandsOf`'s own predicate (`from ≤ v < to`, inches as cm ÷ 2.54) — `inBand` in
  `apps/web/lib/sizes.ts` — so a value on a boundary cannot be counted in one
  band and listed in another. `sizes-tabs.spec.ts` clicks a bucket and asserts
  the one character it shows by id.
- **Every chart carries its denominator** — "3 of 4 characters measured for
  height" — and fewer than three values are not charted.
- **No S/M/L and no gender chart.** Neither is recorded, and a letter size worked
  out from centimetres is one brand's size chart presented as a fact about a
  person. The tab says so in a line rather than drawing an empty chart.

---

## 2 · The budget plan (`/budget`)

The prototype's Budget Calculator plans a wardrobe line by line. `/budget` is
now that plan; the estimate-vs-invoiced page moved unchanged to
`/budget/actuals`, the section's second tab.

The page follows the prototype's layout: a heading card with the facts it works
from (costumes, currency, which rate card, whether the plan is locked), the
allocation strip (allocated, remaining, paid so far, and how much of the
allocation the projection uses), then the costumes grouped by character beside
a sidebar that stays in view — the projected total over its ledger, the split by
category, the buffers, and lock and export. Each character is a card with its
costumes inside; an open costume shows its lines and one *+ Materials*,
*+ Tailoring*, *+ Sourcing & rental*, *+ Overhead* button each, which opens a
line of that kind with the cursor in the item field.

### A costume, not a scene

A costume is made once and worn across scenes, so a line belongs to a costume.
A scene-by-scene budget — the prototype's layout — counts the same coat in every
scene it appears in. `0092`'s `budget_lines` anchor on the costume's change key
(`c:CHARACTER:<scene key>`), the anchor `wardrobe_spend` already uses, so a
re-parse does not orphan a line (asserted across a real re-parse in
`budget-plan.test.ts`). A line whose costume a split re-cut is **collected and
named** in its own list, in no total, until somebody moves it.

### The arithmetic

Four categories — materials, tailoring, sourcing & rental, overhead — each line
`quantity × rate`, rounded once to a whole paisa. Then, in order:

| buffer | on |
|---|---|
| wastage | materials only — fabric is what gets cut wrong |
| contingency | everything so far |
| GST / tax | everything above |

Each is floored to a whole minor unit, as the rate card's own buffer is, so the
parts always sum to the total exactly. `applyBuffers` is tested with the
arithmetic written out by hand (₹7,600 of lines, 5% / 10% / 5% → ₹9,089.85).

### The projection, and what is never added to it

The rate card's tier figure stands in for every costume nobody has planned yet,
so the projection covers the whole wardrobe from day one and sharpens as
costumes are planned — each costume says which figure it is using. When an
unplanned costume has **no** figure (no rate card), the projection is null and
the page says *cannot project yet*, rather than showing a smaller total that
reads as complete.

Invoiced money is shown beside the plan as *paid so far*, labelled *not part of
the projection*, and is never added in. API spend is not read here at all
(`docs/wardrobe-spend.md` §3).

### Settings, lock, allocated budget

- `budget_plans`, one row per script: the currency (fixed once lines exist —
  nothing here converts) and the three buffers in basis points, 0–50%.
- **Lock** refuses every change and names who locked it and when. It is the
  honest part of the prototype's *Send for approval*: nobody approves anything
  in this product yet.
- **The allocated budget lives on the rate card**, which is versioned. Editing it
  on the plan writes the next rate-card version with every rate unchanged. Not
  offered on seeded example rates: saving would quietly promote them to this
  production's own.
- *Copy every line from another costume* is the prototype's *Duplicate*.

### Payment vouchers (`/budget/voucher/[id]`)

Each invoice on a costume's ledger has a *Print* link. The voucher shows the
production house, a reference taken from the record's id, the date, who was
paid, for which character's costume, the supplier's reference, and the amount in
figures and in Indian-grouped words. It also shows who recorded it and when, and
has blank signature lines. The prototype's payment mode, map tag and uploaded
logo are left out: nothing records them. A corrected or withdrawn invoice prints
with that status across it.

---

## 3 · Migrations

`0091_performers_and_families.sql` and `0092_budget_plan.sql`, numbered after
`0090`, the highest on any remote branch when they were written
(`origin/web/moodboards-studio`). Every table has RLS forced with one
`org_isolation` policy. Every new CHECK has a test in
`packages/db/test/constraints.test.ts` that watches it reject a row by name, is
in `AUDITED`, and has the NOT NULL columns it relies on pinned in
`LOAD_BEARING`.

## 4 · Routes added

| API | web page |
|---|---|
| `/v1/performers` (+ `/:id`, `/:id/measurements`, `/:id/measurements/from-character`) | `/measurements/families` |
| `/v1/performer-groups` (+ `/:id`, `/:id/members/:performerId`) | — |
| `/v1/characters/:id/performer`, `/v1/characters/:id/measurements/copy-from-performer` | the panel on `/characters/[id]` |
| `/v1/projects/:id/measurement-analytics` | `/measurements/analytics` |
| `/v1/scripts/:id/budget-plan` (+ `/lock`), `/v1/scripts/:id/budget-lines` (+ `/:lineId`, `/copy`) | `/budget` |
| — | `/budget/actuals` (moved from `/budget`), `/budget/voucher/[id]` |

## 5 · Deliberately not built

- A scene-by-scene budget view (see §2).
- Letter-size and gender analytics (see §1).
- Actor photographs and contact details (see §1).
- Payment modes, map tags and logo uploads on vouchers (nothing records them).
- An approval workflow; the lock stands in for the part of it that is true.
- Entering invoice amounts in rupees rather than paise on the costume ledger —
  the ledger's own design choice, left as it is.
