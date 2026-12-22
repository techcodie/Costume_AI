# The no-break sweep: every page, every role, three widths, big data

The client's ask, 19 December 2026: one product that does not break. This sweep is how we find where it does. It
opens every page each role can reach, on an organisation filled with long and awkward data, at a phone (390×844), a
laptop (1024×768) and a wide screen (1440×900), and lists every break it finds.

**Status: written, typechecked and unit-tested; not yet run.** It was written on a night when the database, the
servers and the browser could not be started. Its first run is the real check, and it is expected to go red: finding
breaks is its job.

## Why the older checks missed things

His frame's root clips sideways: `.sv-root { overflow-x: clip }` in `apps/web/app/studio-app.css` (added in #61,
because the sticky bars need it). Anything that runs past the window's edge on a framed page is cut off, with no
scrollbar, and the document never grows wider. So every check that compares the document's width to the window's
(`no-page-scrolls-sideways.spec.ts`, `responsive-surfaces.spec.ts`, `studio-widths.spec.ts`,
`buttons-wrap-on-a-phone.spec.ts`) cannot fail on a page inside the frame. The 18 December large-data crawl had the
same blind spot. This sweep measures geometry instead: where each element ends, and what each clipping box cuts off.

## The files

| File | What it is |
|---|---|
| `apps/web/sweep/no-break-sweep.spec.ts` | The sweep: one test per role, and one targeted check of the card grids fixed on 19 December, at 360. |
| `apps/web/playwright.sweep.config.ts` | Runs the sweep, with the suite's own servers and database. `playwright test` does not read `sweep/`. |
| `apps/web/tests/no-break-plan.ts` | Which pages each role opens. Pure, so it is unit-tested. |
| `apps/web/tests/no-break-verdict.ts` | What counts as a break, and the grouped report. Pure, so it is unit-tested. |
| `apps/web/tests/cut-off.ts` | `cutOffAtRight` (already used by 11 specs) and the new `clippedText`. |
| `apps/web/tests/big-data-seed.ts` | Builds the big organisation and one account for each role. |
| `apps/web/tests/big-data-witnesses.ts` | The pages that must show the seeded rows, the tables they read, and the frame's parts a page's own content leaves out. Pure. |
| `scripts/qa/big-data.sql` | Copies one organisation's rows into long, awkward ones. |
| `apps/web/unit/no-break-plan.test.ts`, `no-break-verdict.test.ts`, `no-break-busy.test.ts`, `big-data-witnesses.test.ts` | The unit tests for the pure parts. `no-break-busy` runs the "still fetching" rule over every placeholder string in the app. |
| `apps/web/unit/no-break-sweep-config.test.ts` | Holds the sweep outside the suite's `testDir`, inside its own config's, and listed by `scripts/no-skips.mts`. |
| `apps/web/unit/big-data-sql.test.ts` | Holds the seeder and the SQL to the same function, columns and guards, and every witness table to being copyable (it reads `packages/db/src/schema.ts`). It reads the files; it runs no SQL. |

## The seed

The sweep seeds itself in `beforeAll`, once for each worker. You do not need to seed by hand to run it.

What it builds (`big-data-seed.ts`):

1. A fresh organisation (`seedOrg`), its hub records (`hub-seed.ts`: a production, the corpus characters VESNA and
   DRAGUTIN MILOSAVLJEVIC, an actor, a specification, a mood board, a workshop and a request), and a costume made
   through the API.
2. Extra rows carrying one invented word, **Quillfeather**: a character, a vendor, a request, a specification, a
   private client, a note, a production house, a sales bill, a purchase order, a marketplace listing, a talent
   profile, a merchandise collection with a product and a bundle, a shipment from the workshop, a class assignment, a
   shoot day (its call sheet), a tech pack, a written scene, a design request, a cash voucher, a student's study
   board, a paper bill and a bank statement (so the billing preview's two lists draw at all), and the workshop desk's
   own note and draft proposal. The organisation, the production, the owner and the
   workshop get long names, so the frame, the crumbs and the side menu carry long text on every page.
3. `scripts/qa/big-data.sql` copies the organisation's rows, aiming at about 120 rows a table (2 to 15 copies of each
   row). Names, titles and notes get suffixes from a ladder: about 1,900 characters of prose, words of 304, 120 and 60
   characters with no break in them, Devanagari, emoji, and `<img onerror>`/`<script>` text that must stay text. When a
   length check refuses a suffix, the copy tries the next shorter one. A copy that is still refused is counted, never
   forced.
4. One account for each role, in the same organisation, so every role sees the same data.

It prints how many tables grew, how many rows were added, which tables refused copies and why, and every table it
left alone with its reason. It fails if fewer than five tables grew, or if any table a witness page lists (below) did
not grow.

Columns ending in `_key`, by what they hold:

- a stored file's address (`storage_key`, `cover_storage_key`, `front_image_key`, `tryon_photo_key`, `portrait_key`…)
  is emptied in the copy where the column allows it, so no two rows share one file; where it is required, the table
  is left alone;
- an integer order (`order_key`) becomes the original's plus the copy's number, so each copy sorts after it;
- anything else (`scene_key`, `change_key`, `costume_key`, `target_costume_key`…) is copied unchanged. It names
  something that already exists: a second row pointing at an existing scene is not a minted key. A unique key that
  refuses the copy is counted.

What the SQL leaves alone, on purpose: accounts and sessions; scripts, scenes, analyses and the operation log (the
parser's output is the product, so copying it would fake it); any table with a `fingerprint` or `is_current` column
(the parse's derived identity); a table whose stored file's address is required, or whose order is a text position
(a copy cannot be given one without minting it); and logs, ledgers, usage, audit and tokens.

The SQL refuses to run anywhere except the e2e database (`costume_web_e2e`) or a QA copy (`costume_qa*`).

**To amplify an organisation by hand** (for example a QA copy of a database you want to look at in a browser):

```sh
psql "$DB" -v ON_ERROR_STOP=1 -f scripts/qa/big-data.sql \
  -c "select * from pg_temp.qa_big_data('<org uuid>')"
```

The file only defines the function; the second command runs it, in the same session. Run it once per organisation:
a second run doubles everything again.

## Running the sweep

It needs the same stack as the rest of the e2e suite: Docker running Postgres and MinIO, and the Playwright config
starting its own API and web build on its own ports. It does not touch the dev servers.

```sh
cd apps/web
pnpm run test:sweep                                                   # every role, one worker
pnpm exec playwright test -c playwright.sweep.config.ts -g designer    # one role
pnpm exec playwright test -c playwright.sweep.config.ts --workers=3    # roles split across 3 workers
```

The 12 roles: visitor (signed out), designer, platform-admin, workshop-desk, production-own, production-invited,
tailor, freelancer, student, cast, crew, director. There is no separate teacher role: a teacher has the designer's
frame plus `/students/**`, which the designer's walk already opens.

**How long.** About 570 addresses across the roles (567 when this was written, counted by `planFor` with every
record the seed makes; the designer alone opens 239), each at 3 widths: roughly 1,700 page loads. The 18 December
crawl took a median of 2.1 s a page at 1440 and 3.3 s at 390 (carried forward from that crawl, not measured here), so
expect about an hour to an hour and a half on one worker. On an 8 GB machine, do not run it next to another stack.

**Each worker seeds its own organisation, and a red role costs a new seed.** Playwright replaces a worker after a
test fails, and the new worker runs `beforeAll` again. So on a first run, where most roles are expected to fail, the
seed runs again before nearly every role: add a minute or two a role. Each role then sweeps its own copy of the same
seed: the same rows and names, in a different organisation.

**It is not part of the full e2e run.** It lives in `apps/web/sweep/`, which the suite's config never reads (its
`testDir` is `./tests`), and runs only under `playwright.sweep.config.ts`. Inside `pnpm test` it would add well over an
hour and a seed per role, and it stays red until its findings are worked through: every contributor's run would go
red for a reason that is not theirs, and a real regression could be read as "the known sweep red".
`scripts/no-skips.mts` lists both configs, so the sweep's file still has to load and still has to be collected by one
of them; a file that throws at import, or sits outside both, still fails that check. Run it on purpose, and report
its result as its own line.

## What it records

Each address at each width loads in a page of its own, so every error belongs to one load. The page is read only
after auto-retrying waits: the skeleton gone, the page hydrated, a `<main>` drawn, and nothing still busy. "Busy" is
an `aria-busy` region or any placeholder in the app's own words for still fetching ("Loading…", "Reading your cast's
sizes…", "Reading the groups…": `BUSY_TEXT` in `no-break-verdict.ts`), because most of them carry no `aria-busy`. If a
page never settles, that is recorded and the page is measured anyway.

| Kind | What it means |
|---|---|
| `page-overflow` | The page itself scrolls sideways. |
| `cut-off` | An element runs past the window's right edge (`cutOffAtRight`). Not counted: anything inside a sideways scroller, or fixed to the window. |
| `clipped-text` | A box that hides its overflow cuts its own text, or text starts left of the window (`clippedText`). |
| `menu-scrolls` | The open side menu scrolls sideways: something in it is wider than the menu. The menu scrolls (`overflow: auto`), so `cut-off` and `clipped-text` count what is inside it as reachable and cannot see this. |
| `pageerror` | An uncaught error in the page. |
| `console` | A console error. A 403 or 404 counts: it is a page asking for data it cannot have. |
| `hydration` | React #418, #423 or #425: the server and the browser drew different pages. Never excused. |
| `http-5xx` | A response the server failed. |
| `not-ready` | The page did not load, never settled, or could not be measured. |
| `blank` | The page's own content drew no text, so nothing of it was checked. The frame's parts inside `<main>` (crumbs, page head, guide, banners, the production bar) do not count: they draw on every page. |
| `seed-not-shown` | A designer page that lists one seeded table showed fewer than 10 Quillfeather texts in its own content (the frame left out: the crumbs and side menu carry the word on every page). Before amplification its list has one or two such rows; after it, 16 or more. |
| `markup-ran` | The seed's `<img onerror>` or `<script>` text ran as markup instead of staying text. |

Squeezed text (a column a few letters wide) is counted at 390, not failed.

**Not walked.** A page for a record the seed does not create is not opened, and the run prints each such route
pattern with its reason. Six when this was written, all on purpose (`NOT_SEEDED` in `no-break-plan.ts`):

- the CMS's own pages, `/admin/pages/[id]` and `/p/[slug]`: a CMS page has no organisation, so a seeded one would sit
  in the whole site's lists for every other test in the same database;
- a gig (`/gigs/[id]`) and a shared listing (`/marketplace/shared/[id]`): both are published to every studio in the
  database, for the same reason;
- a budget voucher (`/budget/voucher/[id]`): it is an invoice on a costume's ledger, opened with its script, and the
  seed keeps no ledger;
- `/soon/[slug]`: nothing is Coming soon any more.

To walk a new kind of record page, create the record in `baseRows` in `big-data-seed.ts` and return its id;
`no-break-plan.ts` already knows which slot each pattern takes.

## Reading the report

**First, before anything else: copy the results.** The next run deletes them.

```sh
cp -R apps/web/test-results /tmp/no-break-<date>/
```

For each role, the run prints one block:

```text
  designer: <visits> visits of <pages> pages; <n> breaks {"cut-off":<n>,"console":<n>,...}; <n> squeezed texts at 390 (counted, not failed)
    excused by ellipsis-with-title: <n> — ends in "…" on purpose and carries the whole text in its title…
    ...
cut-off: <n> on <n> pages
  select[notes-filter-production] — designer /notes@390, ...
  ...
```

(The shape only: the numbers come from the run.)

The breaks are grouped by kind, then by the element a fix would touch (its `data-testid` and classes), then by page.
**Fix by element, not by page:** one component fix usually clears many rows. The failing assertion's message is the
same grouped text.

Where the full detail lives:

- `no-break-<role>.json`, attached to the test (in the HTML report and in `test-results`): every finding, the planned
  addresses, the visit count, the tally and the excuse counts.
- `findings.jsonl`, in the test's output folder: one line per finding, written as it is found, so a test that times
  out still leaves its findings behind.

**Guards against a run that checked nothing:** every planned visit must have measured text in the page's own content
(a visit that threw, or drew only the frame, does not count; the run asserts the count equals the plan); a page whose
own content drew nothing is `blank`; the designer's witness pages must show at least 10 seeded rows in their own
content (otherwise `seed-not-shown`); and the seed fails if a witness page's table did not grow.

A witness is checked on the view its page opens on, because the sweep clicks nothing. So `/tailor-requests`
witnesses its workshop directory (vendors of kind `tailor`), not the requests behind its "Send requests" pill, and
`/designer/clients` witnesses its production houses, not the "Personal Clients" sub-tab. The sent requests and the
personal clients are not witnessed. `unit/big-data-witnesses.test.ts` holds the lines of code
those two pairings rest on.

## Excuses and the allowlist

Two lists in `no-break-verdict.ts`, and both are data with a reason:

- `CONSOLE_ALLOWED` starts **empty**. To excuse a console error, add a pattern and a reason. A hydration error is
  classified before this list is read, so no entry can excuse one, and the unit test refuses any pattern that would
  match one of React's hydration messages.
- `CLIP_EXCUSES` lists what `clippedText` may excuse, and why: an ellipsis with the full text in its `title`;
  visually hidden text; `aria-hidden` decoration; the text inside native inputs; and the frame's own root (whatever
  crosses it is reported by `cutOffAtRight`). The run prints how many elements each rule excused, so an excuse that
  starts hiding real breaks shows up as a number. The unit test holds this list equal to the rules `clippedText`
  actually applies.
- **One console line is decided by reading the page, not by a list.** "Blocked script execution in 'about:srcdoc'…"
  is what Chrome logs when Playwright's trace recorder tries its own script in a frame sandboxed without
  `allow-scripts` (22 December: a bare sandboxed frame holding no script logs nothing untraced and this line traced).
  It was `/admin/mktpl`'s red on every sweep. The same words also mean a stored email carried a script into a
  preview, so it is not in `CONSOLE_ALLOWED`: the sweep reads every sandboxed frame's `srcdoc` and counts the line
  as the recorder's (`console excused by trace-recorder: <n>`) only when none holds script-like markup and one is
  there to read. Otherwise it is a console finding.

## What to expect on the first run

- Many findings. The frame's clip has hidden overflow from every width check since #61.
- Two known ones until PR #98 (web/qa-18-dec) lands: the budget report's title at 390, and the size universe's print
  table at 390. Do not fix them again; they are fixed there.
- 403s and 404s on guests' and other roles' pages. Each one is a page asking for data its role cannot read. Fix the
  page, or add an allowlist entry with a reason.
- Hydration errors can be intermittent (1 in 150 loads of `/notes` on 18 December). The suite runs with no retries,
  so copy the results before re-running.
- Pages owned by other streams tonight (Scene Studio, the assistant's button, mood boards and looks, the breakdown
  print and approval pages, and the body simulation pages) are swept too. Report what is found there to their owners
  rather than fixing it.

## What the sweep must prove from 19 December's fixes

Four CSS fixes went in with the sweep, each acting only where content would otherwise overflow. None has been seen in
a browser yet. As first written, the walk could not tell most of them from the old CSS, so it would have reported
"no break" either way; each now has a check that can fail on the old CSS. Those checks are written and typechecked,
not yet run.

| Fix | Where | What can show it |
|---|---|---|
| Form controls are never wider than their box (not inside table cells) | `globals.css` | The walk: no `cut-off` on `select[notes-filter-production]` at 390 on `/notes`, or on any other picker with long titles. |
| Every page title wraps at 760px and below | `studio-app.css` | The walk: no `cut-off` or `clipped-text` on `h1.sv-sp-title.page-head__title` at 390 on record pages with long names. |
| The side menu's name line breaks a long name | `studio-app.css` | `menu-scrolls`, at 1024 and 1440 (at 390 the menu is folded). The menu scrolls, so before this check a name too long for it made it scroll sideways, which `cut-off` and `clipped-text` count as reachable. The owner's name is a long unbroken word. |
| Card grids never ask for a column wider than themselves: `.pay__two` (320px), `.bpv__list` (300px), `.fl-gls` (his floor, 280px), `.fl-cmp` (300px) | `payments.css`, `parity.css`, `fashion-law-app.css` | The last test in the sweep's file. It opens each grid at 360, where every one is narrower than its floor, and fails if a card runs past its own grid or the window. The walk cannot tell: at 390 a card that keeps its floor mostly eats into the page's padding and ends before the window's edge; the Fashion Law cards are drawn only once their tab is opened, which the walk never does (the test opens Glossary and Protect); and the billing lists draw only with something kept in them (the seed now keeps a paper bill and a bank statement). `unit/fashion-law-floors.test.ts` holds each Fashion Law track's floor to his. |

## Not covered

- Content behind a client-side tab, a dialog, or a menu that opens on a click. Each page is read as it first settles.
  Server-side tab addresses (`?tab=`) that the frame links to are opened as their own pages. The Fashion Law
  Glossary and Protect tabs are the one exception, opened on purpose by the card-grid test.
- Narrower phones (360 wide), apart from the card-grid test. Adding a width is one line in `WIDTHS` in `no-break-plan.ts`;
  it adds a third to the run.
