# Study boards — the Students workspace's own moodboard

Branch `web/student-moodboards`, built on `web/moodboards`. Migration 0085 is
a proposal for Ritik's review, like 0073 and 0079–0084 before it.

## Why students get a different board

| | Designer (`/moodboards`) | Student (`/students/moodboards`) |
|---|---|---|
| A board belongs to | a character, or one costume, of the production | a question being researched: a period, a silhouette, a mood |
| What it carries | reference images, categories, notes, annotations, design requests, merch print sources | the same pins, plus a **brief**, mood **keywords**, a **palette** and **sources & credits** |
| What it is for | dressing a production | studying, and handing in |
| How it ends | a design request, a costume, merch | a printable sheet (`/students/moodboards/:id/present`) to print or save as a PDF |

Before this branch, the Students workspace's "Moodboards" item opened the
Designer's page with the Designer's sidebar. Now it opens the student's own
boards inside the Students workspace.

## What a student can do

- **Make study boards.** Each has a name, a brief ("what is this board for?")
  and up to 12 keywords. The boards sit in a strip with real covers and pin
  counts. The selected board is kept in `?board=`, so a reload or a shared
  link reopens it.
- **Pin images.** Use "Add pin", drag files onto the board, or paste an image.
  A dropped *link* is never fetched; the page asks the student to save the
  image first. The same picture pinned twice is one pin, and the page says so.
- **Study a pin** (`?pin=`), in a dialog:
  - **Mark** what they noticed: a point, what it is, and the observation.
    These are the same annotation rows the Designer writes. Marks can be placed
    and moved with the keyboard alone.
  - **Find the colours**: median cut over the pixels, in the browser, using
    the same function as the costume palette (`lib/swatches.ts`). No AI is
    involved and the image goes nowhere. Any colour can be added to the
    board's palette.
  - **Crop a detail** into a new pin on the same board, with its own category
    and note.
  - Change the pin's **category** and its note ("why I pinned it"), or
    **remove** it after confirming.
- **Edit the board**: rename it, edit the brief, add or remove keywords, add
  palette colours with a colour picker, and write sources and credits.
- **Search** across their boards: names, briefs, keywords, notes and marks.
  The page always says how many match, out of how many.
- **Delete a board.** The confirmation states the real number of pins and
  marks, and the result reports what the server actually removed.
- **Print or save as PDF.** The sheet shows the brief, keywords, palette
  (hex under each swatch), every pin with its numbered marks, and the sources.
  Empty fields say "not written yet" instead of disappearing.

The Students home shows "Your study boards" with real counts, and the Library
has a Study Boards card.

## Data — packages/db 0085

A study board is a `moodboards` row with `subject_kind = 'study'`:

- It has **no** character, script or costume key. This is a third arm of the
  existing `moodboards_subject_matches_kind` CHECK.
- It has four columns that only a study board may carry: `brief` (nullable,
  1–1000), `keywords` (`text[]`, at most 12, each 1–32, no leading or
  trailing blank, `'{}'` by default), `palette` (`text[]` of lowercase
  `#rrggbb`, at most 12) and `sources` (nullable, 1–2000).
- Its pins are ordinary `moodboard_images` rows, so upload, categories, notes
  and annotations have one implementation.

Every new CHECK has a constraint test that inserts the refused row and names
the constraint. The array checks refuse a NULL element before any per-line
regex runs, because `array_to_string` skips NULLs (the 0032/0055 shape).

Not here, on purpose: assignment, course, deadline or grade. None of those
exist yet (see `students-workspace-backend-handoff.md`). When they do, a study
board gains a foreign key to an assignment, not a string that resembles one.

## API — apps/api/src/routes/study-boards.ts

| Route | |
|---|---|
| `GET /v1/projects/:id/study-boards` | the project's study boards with their pins, in creation order |
| `POST /v1/projects/:id/study-boards` | `{ name, brief?, keywords? }` |
| `GET /v1/study-boards/:id?projectId=` | one board with its pins (the printable sheet reads this) |
| `PATCH /v1/study-boards/:id?projectId=` | any of `name, brief, keywords, palette, sources`; `null` clears brief/sources |
| `DELETE /v1/study-boards/:id?projectId=` | removes the board, its pins and marks; returns the counts removed |

Every query here filters `subject_kind = 'study'`, so these routes cannot
reach a production board even when given its id. Pins go through the
existing moodboard image and annotation routes, unchanged.

The Designer's `GET /v1/projects/:id/moodboards` now selects character and
costume boards only. Without that filter, a study board fell through to the
costume branch and was reported as an orphaned costume. The API test for it
fails when the filter is removed; that was checked.

## Tests

- `packages/db/test/constraints.test.ts`: the 0085 block, plus the audited
  CHECK list and the NOT NULLs those checks depend on.
- `apps/api/test/study-boards.test.ts`: 36 tests. They cover create, edit and
  delete with every refusal, pins through the existing routes, the two lists,
  and isolation from another project and another org.
- `apps/web/tests/students-moodboards.spec.ts`: 24 Playwright tests on the real
  stack, each in a fresh org. One of them pins a race that was found by driving
  the page: a mark started while the previous one was still saving lost the
  student's typing when that save landed.

## How to try it

1. Run the app as usual (`pnpm dev`) and sign in.
2. Switch to **Students** with the workspace switcher and open **Moodboards**.
3. Create a board with a brief and a few keywords, then add two or three images.
4. Click an image to study it: mark something, find its colours, add one to
   the palette, crop a detail.
5. Write the sources, then choose **Present or print** and print or save the
   sheet as a PDF.
