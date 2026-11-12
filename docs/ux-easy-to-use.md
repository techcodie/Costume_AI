# Easy to use: what changed, why, and what was left out

Branch `web/easy-to-use`. The goal was to make the app usable by someone who
has never seen it, and more polished, without changing what it claims. The
teacher's reference design ("template 17") was used for ideas: page layouts,
the Sizes & Measurements tab structure, Export CSV, the cm/in switch, summary
tiles. Its invented numbers, sample people, emoji icons, gradients and AI
claims were left out.

New styles live in `apps/web/app/ux.css`, imported once after `globals.css`.
Every new class is prefixed with its component's name and registered in that
file's own registry block. `class-prefixes-are-registered.spec.ts` now reads
both stylesheets. The only edits to `globals.css`-owned families are
overrides in `ux.css` where the navigation changed shape.

---

## 1 · Navigation

**Regrouped by the order of the work.** `lib/nav.ts`:

| group | items |
|---|---|
| (top) | Home (`/dashboard`) |
| Script | Scene Studio, Characters, Cast & Mood |
| Wardrobe | Costume Workspace, Sizes & Measurements, Moodboards, Embroidery Studio, Design Requests |
| Budget & makers | Budgeting, Tailor Network |
| Paperwork | Breakdown Export, Summary, Revision History |
| Setup (folded) | Productions, Production Houses, Content Types, Settings |
| Shop (folded) | Movie Merch, Marketplace (still disabled) |

- **Dashboard is named Home, and `/` opens it.** Home is now the page that
  says what to do next.
- **Content Studio is gone from the nav, not disabled.** `design/README.md`
  records it as a permanent refusal, so showing it as SOON promised a page
  that will never come. Tests now assert it is absent.
- **Folded groups open by themselves** when the current page is inside them.
  A `<details>` element: native and keyboard-operable.
- **The production is shown at the top of the rail.** Switching productions
  already worked (`POST /api/projects/switch`), so it is a switcher when the
  org has more than one production. Otherwise it links to Productions.
- **One inline SVG icon set** (`components/NavIcon.tsx`): one stroke width,
  16 and 20px, coloured by `currentColor`. No icon library.
- **Responsive.** Below 1024px the rail becomes icons, and each name appears
  as a tooltip on hover and on keyboard focus. Below 768px the nav becomes a
  drawer behind a Menu button. Escape closes it and returns focus to the
  button. These replace the older 900px stacked strip and the 700px rail.
  `narrow-window.spec.ts` and `students.spec.ts` were updated to the new
  layout and keep their claims: no sideways scroll, the nav stays reachable,
  the accent seam stays attached.
- **Command palette** (`components/CommandPalette.tsx`). Open it with ⌘K or
  Ctrl+K, or with "Search or jump to…" in the rail. It searches pages,
  scenes (by printed number, `#N` on a spec script, or heading), characters
  and costumes, all read from the real API each time it opens. It follows
  the ARIA 1.2 combobox/listbox pattern. Each result navigates by its
  identity: scene id, character id or costume id. The highlight follows the
  result id, never a list index.
  - Two pages had to learn to receive those links. Costume Workspace now
    reads `?costume=` on arrival, and Scene Studio now follows a `?scene=`
    that changes while the page stays mounted.
- **Breadcrumbs and one lit item.** Every page using `PageShell` shows
  Production › Section › Item. The Merchandise, Design Requests and Students
  pages were moved onto `PageShell` to get this. Detail pages light their
  list's section. `/design-requests/[id]` used to light Moodboards; it now
  lights Design Requests. `navigation.spec.ts` checks that each route lights
  exactly one item.
- **Students workspace.** It uses the same frame (drawer, search, icons). It
  gained a "Start here" item, so `/students` lights something, and its own
  breadcrumbs (Production › Students › page). The Designer/Students switch
  now says in one line what each workspace is for.

## 2 · Home and guidance

- **First run** (`HomeStart.tsx`): one sentence on what the app does, three
  numbered steps, and two buttons: **Upload a script** and **Try a sample
  script**. It keeps the `breakdown-no-scripts` test id because it does that
  panel's job.
- **The sample script** is `apps/web/public/samples/the-alteration.fountain`.
  It is an original screenplay with invented names: 10 scenes, 5 speaking
  characters, two story days, two NIGHT scenes back to back, and one
  "changes into" line. The button goes to `/scene?sample=1`. There, Scene
  Studio fetches the file and hands it to the same `onFile` the file input
  uses, so it takes the normal upload path. It only does this on a
  production with no script, once per page load. The counts are in
  `lib/sample.ts`, and `getting-started.spec.ts` checks them against what the
  parser produced.
- **Getting-started checklist** (`GettingStarted.tsx`). It is built only
  from state the server returns:
  - whether a script exists
  - the six stages from `/stages`, linked to the same pages StageBar uses
    (`STAGE_WHERE` is exported for this)
  - characters measured, shown as N of M
  - whether a rate card exists
  
  A failed read shows "could not be checked", never "not done". It can be
  hidden and brought back from Help.
- **Continue where you left off.** The last page visited is kept in
  `localStorage`, wrapped in try/catch, and Home links back to it.
- **Next step →** at the foot of each page on the main path: Scene Studio →
  Characters → Sizes & Measurements → Costume Workspace → Budgeting → Tailor
  Network → Breakdown Export. It follows `MAIN_PATH` in `lib/nav.ts`, by key.
- **Help on every page** (`HelpPanel.tsx`, text in `lib/help.ts`). It covers
  what the page is for, three steps, and the terms the page uses. Terms come
  from `lib/glossary.ts`, which now holds the Students glossary's list (moved
  there so it is written once). On Sizes, Help shows the existing
  `MeasurementGlossary`. Help is a side panel, not a modal.
- **Jargon underlines** (`Term.tsx`): a dotted underline, with the definition
  on hover and on keyboard focus, also set as the accessible description.
  Applied to the story-day summary and the open-transition count in Scene
  Studio's sheet bar.
- **"Show me around"**: four steps, offered once, never an overlay, can be
  skipped, and can be reopened from Help.

## 3 · Every page

- **Page header** (`PageShell`): title, a one-line purpose, breadcrumbs, an
  optional primary action on the right, and Help. Primary actions were added
  where the main task is a navigation: "Measure the cast" on Characters, and
  "Enter rates on Costume Workspace" on Budgeting. On the other pages the
  main action sits inside the page's own panel and was left there.
- **Loading**: no route-level skeleton. An `app/loading.tsx` was tried and
  removed: it makes Next stream every page, which sends status 200 before
  `notFound()` can answer 404, and `body-surface-polish.spec.ts` caught a
  deep link to an unknown spec returning 200. Pages keep their existing
  loading, empty and error panels; a failed read still never looks like an
  empty list.
- **Folding detail away when nothing is wrong.** When a parse is confident,
  has no warning above info and no close call, Scene Studio's format bar
  folds to "Read as a standard screenplay (INT./EXT. headings) · fountain ·
  10 scenes · 1 pages · Details". A warning, low confidence or a close call
  never folds. The scene and page counts and the no-scene-numbers fact stay
  on the folded line.
- **Toasts** (`Toast.tsx`): any successful write to the app's own API shows
  "Saved" or "Deleted". The host watches same-origin writes and skips calls
  that are not saves: sign-in, switching production, the upload and parse
  call, previews, and model runs. This covers every save without editing 35
  components. The cost is a generic message, and a new non-save POST has to
  be added to the skip list.
- **Asking before deleting** (`ConfirmAction.tsx`): five deletes used to run
  on one click. They now ask inline and say what will be lost: a costume, a
  moodboard note, a production house, a tailor assignment, and a garment
  state. The tests that clicked them now confirm too.
- **Accessibility.** Added a skip-to-content link, a visible focus ring on
  everything, reduced-motion support, and 44px targets on touch screens
  (`pointer: coarse`). Controls whose visible label and accessible name
  differed were fixed by showing the full text: the Sizes row link now reads
  "Measure BENNO" for everyone.

### Sizes & Measurements

One tab bar on every page of the section: **Characters, Families,
Analytics**, plus the existing Garment specs. The nav now opens the
Characters tab.

- **Characters**: summary tiles (characters; measured N of M; still to
  measure N of M), the existing table, a switch for lengths (as entered, cm
  or in), and **Export CSV**. The CSV is built from the rendered rows and
  always uses stored centimetres, with the unit in each column name.
- **Families**: a stated refusal. A family is a saved set of sizes for
  actors who come back across productions. That needs an actor record, and
  the app has none, so the tab explains what it will hold and why it is
  empty. It shows no invented families.
  *Superseded by `web/sizes-and-budget`, which adds actors and makes
  Families real: see `docs/sizes-and-budget.md` §1.*
- **Analytics**: for each field, how many characters it is recorded for
  (N of M), the smallest, middle and largest value, and a banded
  distribution drawn as plain bars. Shoe size and body type are counted as
  written. With nobody measured it says so instead of showing zero charts.

## 4 · Look and feel

The identity is unchanged: dark sidebar, warm paper, red accent, sharp
corners, the three typefaces in their existing roles, and mono for every
machine-made value. Existing tokens are unchanged. New tokens are
`LAYOUT.navRailWidth`, `drawerWidth`, `helpWidth` and `tapTarget`, plus
`OVERLAY`, declared in `ux.css`'s own `:root`. New components reuse the
existing button roles (`button`, `--ghost`, `--danger`, `--small`), the one
`panel` card and the existing table.

## Decisions worth knowing

1. **`web/sizes-and-budget` was not merged, because it does not exist.** The
   brief expected it on origin to provide actors, families and migrations
   0091/0092. It is not on origin, not local and not on the fork; main's
   migrations stop at 0085. `/budget` already exists on main and was only
   polished. The Families tab is a refusal rather than a second
   implementation of a schema that may exist elsewhere. No migration was
   added.
   *Superseded: the branch was pushed later, with `main` merged into it. It
   brings actors, Families, Analytics and the budget plan (migrations
   0091–0092); see `docs/sizes-and-budget.md`.*
2. **Breakpoints 767/1023 were added to the chosen widths** in
   `breakpoints-are-the-chosen-four.spec.ts`, deliberately, as the nav's own.
3. **Changed tests, each with the reason written in place:**
   - The nav tripwire count went from 21 to 20, and Content Studio is now
     asserted absent.
   - Folded groups are opened before they are clicked.
   - `nav-sizes` now points at `/measurements`.
   - The narrow-window and students specs were rewritten for the drawer.
   - The format bar is opened before its confidence is read.
   - Deletes are confirmed.
   
   No test was skipped, deleted or weakened.
4. **No new runtime dependencies.** Icons, bars, palette, tour, toasts and
   confirmations are written by hand.

## Found and fixed while verifying

The first full e2e run of this branch (1091 passed, 57 failed) found these,
each fixed in its own commit:

- **A route-level `app/loading.tsx` turned 404s into 200s.** Streaming sends
  the status before `notFound()` can set it. Removed.
- **Students subpages threw on the server.** PageShell called a function
  exported from the `'use client'` StudentNav. The list moved to
  `lib/student-nav.ts`.
- **Clicks and file choices made before hydration were lost** (README rule
  7) in Embroidery Studio's file input and on the drawer's Menu button. The
  heavier shell widened that window. The input now renders only after
  hydration, and the button is disabled until then.
- **The Menu bar sat above the study viewer's overlay** and blocked its close
  button. It now sits below page overlays.
- **The production name appears on every page**, so a test whose seeded
  production was named "…unverified…" found the word it forbids. The seed
  label was renamed.

## Left out, and why

- **Families with real data, and "who plays this character"**: these need an
  actor model, which is not on main (see decision 1).
  *Superseded: both arrive with `web/sizes-and-budget`.*
- **Cards for people**, from the reference design: the people would be
  actors, and the app has none. The cast table stays a table, because its
  job is comparison (see its header).
  *Partly superseded: `web/sizes-and-budget` adds actors, and its Sizes
  Characters tab shows a card per character with who plays them. The cast
  table is unchanged.*
- **A per-component toast message**: the toast host gives one generic
  message. A component can send its own through the `toast:show` event.
- **A confirmation on moodboard image removal**: its control is a span inside
  a clickable tile, and a confirmation button cannot sit inside another
  button. It was left as it was.
- **Primary header buttons on every page**: added only where the main task
  is a link elsewhere. Elsewhere the action stays in the page's panel, where
  it has its loading and error states.
- **Lint**: `pnpm lint` fails on purpose because the repo has no linter
  (see its message). `pnpm typecheck` is the static check.
