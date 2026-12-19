# Promo videos — the product, filmed by a robot

`record.mts` drives the real app in a browser, adds title cards and captions,
and writes each tour as a **landscape** video (1920 × 1080, for YouTube and
LinkedIn) or a **reel** (1080 × 1920, for Instagram Reels and YouTube Shorts).
A new video is a new tour: a few lines saying what to click and what to
caption. Why this rather than an AI video model, and what posting needs, is
in [`docs/promo-videos.md`](../../docs/promo-videos.md).

Nothing here has been run against a live app yet. Read "Before the first real
recording" below.

## Record

The app must already be running (for example `pnpm dev`), and the recorder
signs in as a **dedicated promo account** — a tour adds a sample script, a
sample book and a sample board to whoever is signed in.

```sh
# check every tour against the rules; opens no browser
pnpm exec tsx scripts/promo/record.mts --check

# every word each video will show, in order, for a person to approve; opens no browser
pnpm exec tsx scripts/promo/record.mts --storyboard --format landscape

# record one tour, wide first
PROMO_EMAIL=... PROMO_PASSWORD=... \
  pnpm exec tsx scripts/promo/record.mts --tour scene-studio --format landscape

# every tour, wide (the default), with the site's address on the last frame
PROMO_EMAIL=... PROMO_PASSWORD=... \
  pnpm exec tsx scripts/promo/record.mts --site costumedesigner.live

# the reels: the same command with --format reel, on a SECOND fresh promo account
```

**One shape per account for two of the tours.** `scene-studio` leaves its
sample script in the production, and the app has no way to delete the
`moodboard` tour's board; each refuses to start while its sample is there. So a
second take of either on the same account can only be refused, and the
recorder refuses `--format both` for them before a browser opens, saying what
resets each. Their other shape needs a second fresh promo account, where a
person agrees to the pictures consent again. `research-books` removes its book
afterwards, so `--tour research-books --format both` works on one account.

Options: `--tour <id|all>`, `--format reel|landscape|both` (default
`landscape`), `--base-url`
(default `http://localhost:3000`), `--out` (default `~/costume-promo-videos`;
anything inside the repository is refused), `--site`, `--storage-state <file>`
(a saved signed-in state instead of the two variables), `--allow-remote` (to
film a live site; https only), `--headed`, `--cursor`, `--check`,
`--storyboard`. `--help` lists them.

Each take writes, outside the repository:

| file | what |
|---|---|
| `<tour>-<format>-<UTC>.webm` | the video: VP8, 25 fps, no sound |
| `<tour>-<format>-<UTC>.srt` | the captions as subtitles, from the same list that drew them |
| `<tour>-<format>-<UTC>.json` | the manifest: measured length, cues, frames received, first-frame size, sha256, Playwright version, git SHA, cleanup failures |

A failed take keeps `.failed.webm`, `.failed.png` (the screen at the moment it
failed) and `.failed.json` (the error). **Copy them before re-running**; a new
take does not overwrite them, but they are the only record of what went wrong.

## The three tours

| id | starts at | needs first | shows |
|---|---|---|---|
| `scene-studio` | `/scene` | a production with no script yet | an invented web-series episode becomes a breakdown; one character's scenes; one scene opened with their lines marked |
| `research-books` | `/research` | the sample book not already on the shelf | a sample book goes on the shelf; a plain question finds the passage and the page it came from; the book is removed afterwards |
| `moodboard` | `/moodboards` | JUNO in the cast (record `scene-studio` first); the pictures consent form already agreed to by a person; no board of that name yet | a board for JUNO; four drawn references added one at a time |

None of them asks a model for anything, so none of them spends money.

## Writing a tour

A tour is data (`tour.ts`); see `tours/scene-studio.ts` for a whole one.

```ts
steps: [
  card('Scene Studio', 'From a screenplay to a scene-by-scene breakdown'),
  caption('Drop in a screenplay: PDF, Final Draft or Fountain'),
  upload(testId('file-input'), fixture('web-series-episode.pdf')),
  waitFor(testId('scene-count'), 'visible', 60_000),
  caption('Every scene, with its pages, its length and who speaks'),
  click(testId('cast-filter-chip', { attr: { 'data-key': 'JUNO' } })),
],
```

Add it to `tours/index.ts`. `--check` and the unit tests then hold it to these
rules (`validate.ts`):

- **Targets are identities.** A test id, the app's `data-`/`aria-` attributes,
  a role and name, or a label. No `nth`/`first`/`last`, no raw CSS, and
  `hasText` only for text the tour typed or uploaded itself. A row the app
  creates is addressed by the id it is given: `remember(...)` reads it, and
  `{{name}}` uses it.
- **No digits in a caption or card.** A number on screen must be the app's.
- **No caption credits a model with the breakdown**, ever. A caption that
  names a model at all must be `caption(text, 'model')`. "Nothing here is
  written by a model" is fine as it is.
- Captions at most 80 characters; a reel planned under 170 seconds so it stays
  a Short.
- Uploads only from `fixtures/` (invented scripts), the sample book writer, or
  the drawn pictures.

`apps/web/unit/promo-testids.test.ts` fails, naming the tour, if a test id a
tour uses is no longer set as a `data-testid` in the app, or if the element
carrying it no longer sets an attribute the tour narrows by. It cannot see an
attribute's value (`data-state="text"` is computed at run time) or a test id
handed down through a prop, so a first recording can still stop part-way.

## Before the first real recording

Written and unit-tested, never yet run against the app. Expect to adjust:

1. **Record `landscape` first** (the default), then `reel` on a second fresh
   promo account (see "One shape per account" above). The reel is the app's
   phone layout (360 px), where controls can move or fold.
2. **Resolution.** The reel needs Chrome to send frames at device pixels
   (1080 × 1920). If it sends CSS-pixel frames, Playwright pads them with grey
   instead of scaling; the recorder measures the first frame and refuses
   rather than writing that video. If it refuses, the reel needs another
   approach (frames through `onFrame`, encoded with ffmpeg).
3. **Quality.** Playwright 1.62 writes VP8 at about 1 Mbit/s. Fine text may
   smear while scrolling. The fix is the same ffmpeg route, or a Playwright
   upgrade (a shared lockfile change).
4. `--cursor` also prints the action's name ("Click") in a corner. Look at it
   before using it.
5. Scrolling uses `scrollIntoView`; `scrollBy` scrolls the window, which does
   nothing if a page scrolls an inner panel.

## Post

`publish.mts` posts a finished recording. **It is a dry run unless `--post` is
given.** The dry run checks everything that can be checked offline and prints
the first request each platform would get, with every secret cut to its last
four characters. Exit 0 means every platform you asked for is ready.

```sh
# what would happen; sends nothing
pnpm exec tsx scripts/promo/publish.mts --video ~/costume-promo-videos/<name>.webm --to youtube,linkedin

# send it. YouTube uploads as private unless --privacy says otherwise
pnpm exec tsx scripts/promo/publish.mts --video ~/costume-promo-videos/<name>.webm --to youtube --post
```

What it holds to (`posting.ts`, `platforms/*.ts`, all unit-tested against a
fake network in `apps/web/unit/promo-platforms.test.ts`):

- **The file must be the recording its manifest describes** — same sha-256 —
  and a failed take is never posted.
- **The post text is the video's own captions** plus the end card's line, and
  the honesty check runs on it again.
- **One post per recording per platform.** `posted.jsonl` beside the videos
  remembers; `--again` overrides.
- **YouTube** takes the WebM as it is. **Instagram** and **LinkedIn** need an
  MP4, which needs an ffmpeg with `libx264` and `aac` (Playwright's own ffmpeg
  has neither, and is refused by name). **Instagram** also needs the MP4 at a
  public https address (`--video-url`); it is downloaded and must match byte
  for byte before anything is posted.
- Secrets come from the environment and are named, never printed:
  `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN`;
  `INSTAGRAM_USER_ID`, `INSTAGRAM_ACCESS_TOKEN`, `IG_GRAPH_VERSION`;
  `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN`, `LINKEDIN_VERSION` (default
  `202611`).

YouTube's refresh token comes from a one-time sign-in by the channel owner:
`youtube-signin.mts` opens Google's page, takes the reply on this machine
(127.0.0.1, PKCE, a state check) and saves the three YouTube values to
`~/.config/costume-promo/youtube.env`, owner-only, printing the token only as
its last four characters.

Nothing has been posted with it yet. How to get each account's keys, and what
needs sir's approval, is in [`docs/promo-videos.md`](../../docs/promo-videos.md).
