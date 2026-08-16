# design/ — the approved prototype, as approved

This is the HTML prototype Ritik signed off on. It is committed **unchanged**:
same filenames, same directory shape, same 1,557 inline `style=""` attributes.
Nothing here has been tidied, split, reformatted or "improved". If it looks odd,
that is what the approved artefact looks like, and knowing that is the point.

**Do not edit these files.** They are a reference, not a source tree. The design
is the input to `apps/web`, and `apps/web` is where changes happen. If the
prototype is wrong about something, the fix is a note in this README and a
different decision in `apps/web` — see *Where the built app already departs from
this*, below.

---

## What each file is

| File | Size | What it is |
|---|---|---|
| `uploads/preview17.html` | 798 KB | **The design.** One self-contained page: markup, CSS and JS inline. Open it in a browser directly — no server, no build. This is the file to read. |
| `CostumeAI Studio.dc.html` | 615 KB | The design tool's own wrapper. A thin `<x-dc>` host element that loads `support.js`. Same design, wrapped in editor scaffolding. |
| `support.js` | 68 KB | The wrapper's runtime. Belongs to the design tool, not to us. |
| `.thumbnail` | 25 KB | WebP preview image the design tool generated. An export artefact; nothing references it. |

To see the design: open `uploads/preview17.html`. Ignore the other three unless
you are curious about the tool.

### One file was deliberately NOT committed

`uploads/pasted-1786523862327-0.png` — 950 KB, 1200×1869. It is a screenshot of
an unrelated film-review site ("REWIND", a Dune title page), pasted into the
design tool as reference and never used. **It is referenced zero times by either
HTML file** (verified by grep on both), so excluding it changes nothing about how
the design renders. It stayed out to keep a 950 KB binary out of the history;
whether it comes back under Git LFS is Ritik's call and is open.

---

## The pages that exist in the design

The prototype is a single file with 18 top-level sections, switched by
`goSection(name)` which shows `#sec-<name>`. The sidebar's 13 items reach 12 of
them — Settings has no section at all — and a second "Workspaces" switcher lower
down reaches the remaining 6.

### Sidebar — WORKSPACE

| Design section | Sidebar label | Built? |
|---|---|---|
| `sec-dashboard` | Dashboard | ✗ |
| `sec-projects` | Projects | ✗ |
| `sec-scene` | Scene Studio | **✓ BUILT** — `apps/web/app/scene/page.tsx` |
| `sec-content-studio` | Content Studio | ✗ |
| `sec-characters` | Characters | ✗ |
| `sec-sizes` | Sizes & Measurements | ✗ |

### Sidebar — PRODUCTION

| Design section | Sidebar label | Built? |
|---|---|---|
| `sec-houses` | Production Houses | ✗ |
| `sec-content` | Content Types | ✗ |
| `sec-budget-page` | Budgeting | ✗ |
| `sec-vendors-page` | Tailor Network | ✗ |

### Sidebar — INSPIRATION

| Design section | Sidebar label | Built? |
|---|---|---|
| `sec-moodboard` | Moodboards | ✗ |
| `sec-report-page` | Reports | ✗ |
| — | Settings | ✗ — no section; the prototype's link just fires `notify('Settings opened')` |

### The "Workspaces" switcher — six more sections, not in the sidebar

`sec-designer-workspace` (Designer Home), `sec-students`, `sec-budget-calc`,
`sec-graphic-designers`, `sec-merchandise` (Movie Merch), `sec-marketplace`.
**None built.** These were cut from `apps/web/components/Sidebar.tsx` on purpose
— see that file's header comment for why.

### Inside Scene Studio — eight tabs

Only the first is built. `showScreen()` swaps `.screen` elements by id.

| Tab id | What it shows | Built? |
|---|---|---|
| `cards` | The scene contact sheet | **✓ BUILT** (rebuilt — see below) |
| `table` | Character × garment × vendor × cost grid | ✗ |
| `budget` | Per-scene budget breakdown | ✗ |
| `vendors` | Verified tailors for the scene | ✗ |
| `sizes-tab` | Cast & sizes for the scene | ✗ |
| `moodboard-tab` | Pinterest-synced references | ✗ |
| `timeline` | Shot-by-shot costume flow | ✗ |
| `report` | Exportable scene costume report | ✗ |

### Other surfaces worth knowing exist

Drawers (`openDrawer`): `analysis`, `recommendation`, `shot1`–`shot5`.
Designer-workspace drawers (`showDwTab`): overview, research, moodboard, closet,
brands, patterns, techpack, 3d, m2m, inventory, ecom, courier, billing, clients,
vendors, articles, mlib.
Character profile tabs (`showCpTab`): identity, measure, palette, moodboard,
hair, costars.
Billing tabs (`showBillTab`): expense, po, purchase, sales, voucher.
Modals (`openModal`): newProject, newHouse, newClient, newFamily,
newCharProfile, addCharSizes, addCostar, editMeasure, compare, fabric, product,
quote, share, upload.

---

## What is actually built: one page

**Scene Studio (`/scene`) and nothing else.** `apps/web/app/page.tsx` is a
redirect to it. Every other route in `apps/web/app/api/` is a proxy the Scene
Studio needs.

Everything above marked ✗ is unbuilt and available. Start with
`apps/web/README.md` — it covers the tokens, the reusable components, and how to
run the stack without Ritik's API key.

---

## Where the built app already departs from this

The prototype was approved as a *direction*, not as a spec. Seven departures are
already in `apps/web`, each for a stated reason. Read these before assuming the
design is the contract — the reasons generalise to the pages you build.

1. **The sidebar counts are gone.** The design shows `Projects 12`,
   `Production Houses 7`, `Tailor Network 24`, `Moodboards 3`,
   `Sizes & Measurements 18`, `Content Studio 3`. Every one of those numbers was
   invented for the mockup. A count is a claim; an invented count is a false one.
   The built sidebar shows a mono `SOON` tag in that slot instead.

2. **The six extra workspaces are gone**, for the same reason plus scope.

3. **The "AI Pipeline" panel is gone.** It read: *"Scene → characters →
   emotions → garments → budget → tailors. Six steps, fully automated."* One of
   those six exists.

4. **The Scene Generator is not AI.** The design says the AI "builds the
   scene-by-scene breakdown automatically". It does not. A deterministic parser
   finds scenes, scene numbers, page ranges and speaking characters; the model
   is only ever asked for mood and costume brief. This is the repo's governing
   rule, in `CLAUDE.md`, and it is not negotiable in a page you build either.

5. **The scene card lost its photograph.** 134 of the design's 178px card was a
   stock photo. It carried no information and looked like it did. See
   `apps/web/components/SceneCard.tsx`.

6. **The design has no error, warning or empty state.** Zero occurrences of
   "error", "failed", "retry", "warning" or "confidence" across 612 KB. The
   built app has `ParseErrorPanel`, `ProfileStrip` and `StaleBanner` because
   refusing to guess is a feature the customer pays for, and it does not look
   like one unless it says so. **Any page you build needs these three states.**

7. **Mood is a closed set of seven and can be declined.** The design shows free
   adjectives (*"Focused · authoritative · leading discussion"*). Real mood is
   one of seven tags, or explicitly declined — on real scripts the model declines
   about a quarter of scenes, and that is displayed as a visible hole, not as a
   grey pill that looks like an answer.

Two more the design assumes and nothing produces: **timecodes** (`00:00–00:24`
in the timeline tab) and **non-speaking character presence**. There is no video,
so no timecodes exist. Detecting who is present but silent is *parked* with
evidence — best measured recall was ~16% — see `docs/parser-design.md` §7.
Do not build a UI that requires either.
