# Synthetic scripts — the parser against a truth we wrote

Each directory here is ONE invented script, written so that its correct
breakdown is known because we wrote it. `check.mts` parses every format of it
the way an upload does and prints where the parser's answer differs.

This is a **measurement, not a test suite**. Nothing here is asserted in CI and
nothing here may be "fixed" by editing a truth file to agree with the parser.
A difference is a finding: either the parser is wrong, or the truth is — and the
default assumption is the parser (`docs/parser-design.md` §4).

```
pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/check.mts
pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/check.mts <id> --diffs 20
```

Then, on any line number it prints:

```
pnpm --filter @costume/screenplay-parser exec tsx src/cli.ts test/synthetic/<id>/script.pdf --why <line>
```

## Layout

```
test/synthetic/<id>/
  script.fountain | script.txt   the hand-written source
  script.pdf                     rendered with real screenplay geometry
  script.fdx                     where a Final Draft file makes sense
  truth.json                     hand-written; see below
```

A directory is a script directory if and only if it holds `truth.json`. The
checker names every other directory it skipped.

## truth.json

```json
{
  "id": "a-action-thriller",
  "kind": "feature spec, action thriller",
  "screenplay": true,
  "formats": ["fountain", "fdx", "pdf", "txt"],
  "notes": "what is on the page and which traps it sets",
  "scenes": [
    { "heading": "INT. WAREHOUSE - NIGHT", "number": null, "speakers": ["DANA", "OKAFOR"] },
    { "heading": "OMITTED", "number": "12C", "speakers": [], "omitted": true }
  ],
  "characters": ["DANA", "OKAFOR"]
}
```

| field | meaning | compared with |
|---|---|---|
| `id` | must equal the directory name | — |
| `kind` | free text: what sort of script this is | — |
| `screenplay` | `false` for documents the parser does not claim to read (a run-of-show, a song sheet). Reported in a separate table: a miss there is "a format we do not read", not "the parser is wrong on a screenplay". Default `true`. In such a document there are no cues, so `scenes[]` are its SEGMENTS (a numbered cue, a video segment), `number` is the segment's printed number, and `speakers` are the people the document names as appearing in it (an `On screen:` or `ON STAGE` entry), groups as printed without a head count | — |
| `formats` | which `script.<ext>` files exist: `fountain`, `fdx`, `pdf`, `txt`. A listed file that is missing is an ERROR, not a skip | — |
| `scenes[]` | every scene, in document order. Order IS the identity | `ParseResult.scenes` |
| `scenes[].heading` | the slugline as printed, whitespace collapsed, with any printed scene number and a `SCENE n` keyword removed — i.e. what `Scene.slug` holds. An omitted slot is `"OMITTED"`. `null` for a segment with no printed heading (then only the count and the speakers are compared) | `Scene.slug` |
| `scenes[].number` | the scene number exactly as printed (`"12A"`), `null` when none is printed. Never invented | `Scene.displayNumber` |
| `scenes[].speakers` | every character CUE in the scene, as printed (a joint cue: see *Speakers are people* below), extensions such as `(V.O.)` `(CONT'D)` removed, in order of first cue. A voice-over speaker is included — they are cued. A `SUPER`, a sign, a name in action prose: not included | `Scene.characters[].cue`, in order |
| (implied) | every truth speaker has lines under the cue, so a cue the parser reads with `speaking: false` is reported as lines lost | `Scene.characters[].speaking` |
| `scenes[].omitted` | `true` for an `OMITTED` slot. Default `false` | `Scene.omitted` |
| `characters` | every cued name in the script. MUST equal the union of `scenes[].speakers` (checked) | `ParseResult.characters`, by the checker's own normalised name of every printed cue (see below) |
| `refusal` | optional. A `ParseError` code from `src/errors.ts` (`SCANNED_PDF_NO_TEXT_LAYER`, `PDF_PASSWORD_REQUIRED`, ...) that an upload of these bytes must be refused with. Refusing with exactly that code is the right answer; parsing anyway, or refusing with another code, is ONE `refusal` difference (the scenes are not graded on top of it). `scenes` still say what is printed on the page. An unknown code is a malformed truth | the thrown `ParseError.code` |
| `password` | optional, only with `pdf` in `formats`. The PDF is parsed a second time with this password and graded as usual, on its own row `script.pdf +password` | `ParseResult` |

### Conventions the truth follows

These are the screenplay conventions the parser itself documents; where a
script tests something outside them, its `notes` say so.

- A **slugline starts a scene**. `LATER`, `BACK TO SCENE`, `INTERCUT`,
  `CONTINUOUS` as a line of its own, `SERIES OF SHOTS` / `MONTAGE` headers that
  are not sluglines: **not** new scenes. A montage or an intercut is ONE scene.
- An **omitted** scene is a scene: it holds its locked number.
- A heading **repeated at the top of the next page** (`CONTINUED:` furniture) is
  the same scene.
- Content before the first heading (title page, `PREVIOUSLY ON`, `FADE IN:`)
  belongs to no scene.
- **Speakers are cues only.** Non-speaking presence is parked by design
  (`docs/parser-design.md` §7); a truth that listed silent characters would grade
  the parser on something it deliberately does not do.
- **Speakers are people.** A joint cue, `A AND B` or `A & B`, is not a person.
  It counts as A and B, each placed by first speech like any cue (a tie inside
  the joint cue goes in printed order), when each of them also speaks alone
  somewhere in the same script. Otherwise it stays as printed: nothing then
  says the names are people of their own, and a costume list must never gain a
  person who does not exist. `n-animation-episode` is the case.

## How the checker compares

- Every format is parsed from **bytes, with no format hint** — what Scene Studio
  does. A `.fountain` file with no title page and no forcing marks is sniffed as
  plain text; the `READ AS` column shows that with `(!)`.
- Scenes are aligned by an **order-preserving** global alignment. Heading text,
  number and speakers are a similarity score inside it, never a lookup key — a
  heading can repeat twenty times in a soap. One missing scene reports as one
  missing scene, not as every later scene shifted.
- For a **missing** scene it finds the heading's line and prints the parser's own
  reason from `explainLine` — the same answer `--why <line>` gives.
- Line numbers are **parser line indices** (`ParseResult.lines`), the numbers
  `--why` and `--classify` use.
- Names are compared under the checker's OWN `norm`: Unicode NFC, uppercase,
  punctuation out — and **combining marks kept**. A Devanagari vowel sign is
  the only difference between मीना and मोना, two people; an accent typed as
  E + U+0301 is the same letter as a precomposed É. The roster is keyed by
  that `norm` of every printed cue a parser entry holds, never by the
  parser's own `normalized` field, so the parser's normaliser cannot grade
  itself. Besides `missing` and `extra`, the roster reports `merged` (one
  parser entry holding two people the truth names separately) and `split`
  (one person spread over two entries); the ROSTER column counts all four.
- `--time` adds the parser's own `stats.parseMs` per file. It is this run's
  measurement on this machine, never a threshold.
- A scene's speakers are compared as a SET, so a cue the parser deletes goes
  unseen whenever that person speaks again in the scene. The checker therefore
  also lists every line the parser classed as page furniture that is one of
  the scene's truth speakers (`cue removed as page furniture [NAME @line]`); the
  speech under such a cue is read as the previous speaker's. A `(CONT'D)` cue
  is not listed: its speech is the same speaker's.
- `check.test.ts` builds each wrong answer on purpose (a merged roster, a split
  one, a refusal with the wrong code, a parse where a refusal was expected, a
  cue removed as furniture, a cue typed with a decomposed accent) and asserts
  the checker names it — the last two through `compare` itself, not only its
  helpers. It also starts the command through a symlink and expects it to run.
- `check.mts` is only the command: it runs the checker unconditionally and
  exports nothing. The functions are in `grade.mts`, which is what tests and
  generators import. A guard deciding whether a file is "the one being run"
  compares paths, and started through a symlink it decided no: the command
  printed nothing and exited 0, even with `--strict`.

## Round 2: generated scripts

The directories below are written by `gen-round2/`, not by hand: each
`build-<family>.mts` authors its scenes in a `script-*.ts`, renders every
format and writes `truth.json` from the AUTHORED structure — never from a
rendered file, never from the parser. Rebuild with

```
pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/gen-round2/make.mts                 every round-2 script
pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/gen-round2/make.mts zl-fountain-syntax   only these ids
```

A rebuild is byte-identical to what is committed (checked with `shasum` over
two builds of every family). It needs macOS: the scans are rasterised by
`sips`, and Indic and Courier New text is drawn in the system fonts. The
committed file is the source of record where those differ.

| id | what it is | formats | what it tests |
|---|---|---|---|
| p-hindi-devanagari | Hindi drama entirely in Devanagari | fdx pdf txt | `दृश्य` headings; names that differ only by a vowel sign |
| p2-hindi-devanagari-english-slugs | English slugs and action, Devanagari cues and dialogue | all four | the same names under ordinary sluglines |
| q-tamil-dialogue | English cues, Tamil dialogue | all four | caseless dialogue under Latin cues |
| r-revised-shooting-script | locked shooting script with revisions | all four | A-numbers, OMITTED, revision marks, `CONTINUED:` page tops |
| r2-shooting-script-left-numbers | the same, numbers in the left margin only | pdf txt | one-sided scene numbers |
| s-paper-letter | family s baseline (one script, many containers) | all four | US Letter, the corpus renderer |
| s2-paper-a4 | family s on A4 | pdf txt | different page breaks, same breakdown |
| s3-scan-image-only | family s as a scan | pdf | refusal `SCANNED_PDF_NO_TEXT_LAYER` |
| s4-scan-app-footer | the scan plus a scanner app's footer | pdf | the same refusal with a line of real text present |
| s5-password-protected | family s with a user password | pdf | refusal `PDF_PASSWORD_REQUIRED`, then a parse with the password |
| s6-permissions-locked | family s with an owner password only | pdf | opens and parses |
| s7-text-utf16-notepad | family s as Notepad "Unicode" | txt | UTF-16LE with a byte-order mark |
| s8-text-windows-1252 | family s as Word plain text | txt | Windows-1252 bytes, curly apostrophes |
| s9-text-tab-indented | family s indented with tabs | txt | tab characters as indents |
| s10-pdf-word-per-item | family s, a text object per word | pdf | no space characters in the text layer |
| s11-pdf-glyph-per-item | family s, a text object per character | pdf | words and lines rebuilt from glyphs |
| s12-pdf-reverse-order | family s, objects bottom line first | pdf | content-stream order is not reading order |
| s13-fdx-headings-as-action | family s FDX, sluglines in the Action element | fdx | declared types that are wrong |
| s14-fdx-all-general | family s FDX, every paragraph General | fdx | a script pasted into Final Draft unformatted |
| s15-text-utf8-bom-crlf | family s as "UTF-8 with BOM", CRLF | txt | a byte-order mark and carriage returns that are not text |
| s16-fountain-bom-crlf | family s Fountain, the same bytes | fountain | the mark in front of the title page key |
| s17-pdf-margin-notes | family s with a costume change typed beside each slugline | pdf | a margin note on a slugline's line |
| s18-pdf-margin-notes-both | s17 with a second note in the left margin | pdf | notes on both sides of a slugline |
| s19-pdf-times-12 | family s typed in Times-Roman 12 on 14pt lines | pdf | a proportional face at the screenplay indents; other page breaks |
| s20-pdf-helvetica-11 | family s typed in Helvetica 11 on 13pt lines | pdf | the same, in a sans-serif face |
| t-feature-120-pages | feature spec, 117 scenes on 119 pages | all four | scale; a single take printed across nine pages |
| t2-feature-excerpt-long-take | three scenes of t around the take, on ten pages | all four | few scenes for the page count |
| t3-feature-excerpt-two-scenes | the take and the scene after, on nine pages | all four | the same, two scenes |
| t4-feature-excerpt-one-scene | the single take alone, 8 pages | all four | one scene with a slugline, longer than five pages |
| u-multicam-sitcom | US multi-camera sitcom episode | fdx pdf txt | `SCENE B` letters, act breaks, cast lists under headings |
| v-reel-and-youtube | a creator's reel and video plan | pdf txt | not a screenplay |
| w-two-hander-short | five-page two-hander | all four | the same two cues near page edges |
| w2-scene-per-page-bookends | a four-scene short, one scene per page | pdf txt | the same slugline heading two of four pages |
| w3-shot-headings | a five-scene short in a film's costume department | all four | eleven shot headings (CLOSE ON, INSERT, POV, BACK TO SCENE, LATER...) that start no scene; a `MOMENTS LATER` slugline that does |
| x-word-heading1-sluglines | family s, sluglines in a word processor's heading style | pdf | 16pt bold blue headings, long ones wrapped at the margin |
| x2-centered-sluglines | family s, sluglines bold, underlined and centred | pdf | a heading that starts wherever its length puts it |
| x3-bare-sluglines-recurring | family s, sluglines without INT./EXT. | pdf txt | bare location headings, one printed twice |
| x4-bare-sluglines-unique | x3 less the repeated scene | pdf txt | bare location headings, none printed twice |
| x5-centered-cues | family s, cues centred | pdf txt | a cue column that moves with the length of the name |
| x6-centered-cues-and-dialogue | family s, whole speeches centred | pdf txt | no fixed indent for cue, parenthetical or dialogue |
| x7-sc-dot-scene-numbers | family s, `SC. n - ` typed before every slugline | pdf txt | the scene keyword abbreviated |
| x8-scene-no-scene-numbers | family s, `SCENE NO. n - ` typed before every slugline | pdf txt | the scene keyword with `NO.` |
| x9-scene-keyword-control | family s, `SCENE n - ` typed before every slugline | pdf txt | the control for x7 and x8: only the keyword differs |
| x10-scene-number-own-line | family s, `SCENE n` on its own line directly above every slugline | pdf txt | a number that belongs to the line below it |
| x11-episode-dot-scene-numbers | family s, `SCENE 5.n - ` before every slugline | pdf txt | an episode and a scene in one number |
| y-colon-dialogue | family s with every speech typed `NAME: speech` | pdf txt | no indented cues; the sluglines unchanged |
| y2-two-column-dialogue | family s with every speech set as a borderless two-column table row | pdf txt | the name and the first line of the speech on one baseline |
| za-fashion-film | three-minute fashion film | all four | a name with a decomposed accent; sparse pages |
| zb-front-matter | period drama with five pages of front matter | all four | cast and LOCATIONS lists before page one |
| zc-transitions, zc2-transitions-ellipsis | transition stress, and a text twin | all four; txt | transitions on their own line, on a heading's line, with an ellipsis |
| zd, ze, zf, zq, zr, zs, zt (`-<language>-dialogue`) | Bengali, Telugu, Malayalam, Gujarati, Punjabi, Kannada, Marathi cues and dialogue | all four | two names that differ only by a vowel sign, in each script |
| zg-song-picturisation | a film song in screenplay form | all four | CHORUS, a slugline per location of one song |
| zh-watermark-diagonal, zh2-watermark-body-size-footer | recipient copies | pdf | a diagonal watermark; a small and a body-size footer |
| zi-slug-case-variants | sluglines typed twelve ways | all four | `Int.`, `INT`, `I/E`, `INTERIOR.` and the rest |
| zj-flush-left-docs | student short typed with no indents, A4 | pdf txt | no geometry to classify by; a BOM and CRLF text |
| zl-fountain-syntax | Fountain using the whole syntax | fountain | notes, boneyard, sections, `^` dual dialogue, `@` and `~` |
| zm-flashback-periods | drama across three periods | all four | period markers in headings: `(1947)`, `- 1975`, `- PRESENT`, a dream |
| zn-scan-with-ocr-layer | a searchable scan | pdf | an OCR text layer with four errors: `l` for `I` twice, `V` for `Y`, a speck read as a full stop |
| zo-two-up-print | family s printed two pages per sheet | pdf | two columns of pages |
| zp-sides-shoot-day | one day's sides under a call block | pdf txt | a numbered cast list beside numbered scenes |
| zu-long-sluglines | sluglines long enough to wrap | all four | the second row of a heading |
| zv-cue-grammar | cue typing stress | all four | colons, two extensions, joint and group cues, curly apostrophes |
| zw-treatment | a film treatment | pdf txt | not a screenplay: no scenes is the right answer |
| zx-multi-episode-file | three web episodes in one file | pdf txt | scene numbering restarting at 1 in each episode |
| zy-wordless-fashion-film | a fashion film with no dialogue | all four | sluglines with no cue anywhere in the script |
| zy2-fashion-film-closing-vo | zy with one closing voice-over line | all four | one scene in eight with a cue |
| zz-hindi-legacy-font | a Hindi short typed in a legacy Hindi font (Kruti Dev style) | pdf txt | a text layer of Latin letters where the page shows Hindi |
| zz2-hindi-legacy-font-english-slugs | zz with English sluglines | pdf txt | readable sluglines over cues stored as Latin letters |

Each truth's `notes` say what is on the page and which trap it sets; each
scene's `trap` says what that scene is testing.

## On screen — the same scripts through Scene Studio

`check.mts` asks whether the parser read a script correctly.
`apps/web/tests/synthetic-scripts-ui.spec.ts` asks what a person who uploads it
SEES, and whether the page holds up. One test per `script.<ext>` in this folder,
found at run time (a new script or format needs no edit there): it presses
"Attach script", picks the file in the real file chooser, walks every scene
with the arrow keys, opens the first scene and one character's script, and
looks at the page at 1440, 1024 and 390 px wide: at 1440 on the page the upload
left, at 1024 and 390 after loading the draft by its id.

**How to run it.** With the e2e stack up (Postgres, MinIO, Redis, Mailpit), from
`apps/web`, under the e2e lock, kept awake, with a NEW `--output` folder for
every run. On this Mac that is the browser-run block in `docs/checks.md` §6
(it lands with `docs/checks`), with this spec as its spec file. The ports are
read in two places, and unset they fall back to the stock ports (5432, 9000,
6379, 1025), which is not where a local e2e stack usually listens:

- the web, API and fake-sources servers' — `E2E_WEB_PORT`, `E2E_API_PORT`,
  `E2E_FAKE_SOURCES_PORT` — in `apps/web/tests/ports.ts`;
- the services' — `POSTGRES_PORT`, `MINIO_PORT`, `REDIS_PORT`, and `SMTP_PORT`
  or `MAILPIT_SMTP_PORT` — in `apps/web/playwright.config.ts`, and
  `POSTGRES_PORT` again in `apps/web/tests/fixtures.ts`.

```
cd apps/web
POSTGRES_PORT=<pg> MINIO_PORT=<minio> REDIS_PORT=<redis> SMTP_PORT=<smtp> MAILPIT_SMTP_PORT=<smtp> \
E2E_WEB_PORT=<web> E2E_API_PORT=<api> E2E_FAKE_SOURCES_PORT=<fake> NODE_OPTIONS=--max-old-space-size=4096 \
caffeinate -ims npx playwright test tests/synthetic-scripts-ui.spec.ts --workers=1 --output <new folder>
```

`zz-240-scenes-past-one-page` is here for the walk: 240 scenes, more than one
page of the scene listing (200), so the walk crosses that page on the upload's
own load, on a reload, and scene by scene with `#n` labels past #200. Its
`make.mts` writes the script and the truth from one authored list.

`--grep "j-indian-short-a4"` runs one script. The whole set has NOT been timed
yet — it was written before the stack could run it; reckoned from its steps,
under an hour. Put the first real time here.

**The gallery** is `<output>/synthetic-walk/index.html`, inside the run's own
output folder (`--output`; without it, `apps/web/test-results`). Playwright
empties that folder at the start of the next run into it, so a gallery holds
its own run's rows and no older ones, and a new `--output` folder for each run
keeps the last gallery. Copy it before a run reuses the folder.

How to read the gallery: it opens with the checker's two tables (screenplays,
and documents the parser does not claim to read), one line per row, then one
section per script with its pictures. Every row has three counts.
`summary.json` beside it holds the same records for a program to read.

| count | what it is |
|---|---|
| truth | scenes in `truth.json` |
| parser | what the API parsed from this upload |
| screen | scenes the walk reached on the page, one by one, by scene id |

- **Red** — the row failed. The page broke (content cut off at the edge, text
  squeezed on a phone, an error, a crash) or showed something other than what
  the parser produced: a UI defect.
- **Purple** — the row failed, and only because a document that is not a
  screenplay is shown as a confident breakdown: no warning on screen, or a cast
  member the document never names. The page showed the parser faithfully; the
  claim starts in the parser. Counted apart from red, so neither is read as the
  other.
- **Amber** — the parser and the truth differ. Recorded, never failed: this
  checker owns that question; `check.mts <id> --diffs 20` says which scene.
- **Grey** — what a row did not check, and why: a format the picker does not
  offer yet (said, never silently skipped), a refusal, 0 scenes, no cue that
  carries a name key.
- A malformed `truth.json`, or a format it declares that is not on disk, is
  red twice: at the top of the gallery, whatever `--grep` the run used, and as
  a failed row for each file it names.
- Pictures: `<id>/<format>-<width>.png` is the contact sheet with the first
  scene open (1440 right after the upload, 1024 and 390 reloaded),
  `-character` one character's script, and at 1440 the flow, costume and looks
  views. Click one for full size.

## Rules for adding a script

- **Invented names, places and dialogue only.** Nothing from a real screenplay —
  not a title, a character, a line, a slug. See CLAUDE.md, "a script leaks
  through PROSE". A real script is read where it lives with `--redact` and never
  becomes a fixture here.
- Write `truth.json` **by hand, from what you wrote**, before running the
  checker. Never paste parser output into it.
- Describe what people wear in the action lines. These scripts exist for a
  costume breakdown.
