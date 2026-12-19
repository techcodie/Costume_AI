# What happens with a 200-page, 5 MB PDF

Measured on Saturday 19 December 2026, 06:18 to 06:35 IST, on an Apple M3 (8 cores, arm64) with 8 GB of RAM. The
machine was **not quiet**: about eight other jobs ran beside these, and `uptime` showed load averages between 4.5 and
11 (printed beside each table). Read every time below as an upper bound for this hardware.

**The short answer.**

- **A 200-page script works, at 5 MB too.** As a PDF, at 266 KB or at 4.9 MB, or as plain text, it is read whole in
  well under a second of wall time. Every scene and every speaking character came out right.
- **A 5 MB file works in the assistant's library now.** Before this change, a 200-page reference PDF passed the 5 MB
  check and was then refused for having "more text than can be kept". The bound is now as many characters as 5 MB has
  bytes: a .txt within 5 MB always fits, and the 5 MB PDFs measured stay under it.
- **Past 400 pages, a script is now refused, and says why**: on upload, in the re-parse preview and in the re-parse.
  Before, a PDF that long came back as a breakdown of its first 400 pages, with no warning.

## The test documents

All invented: no real script, book, brand or person. They are written by two committed generators and are never
committed themselves.

| document | made with | pages | bytes |
|---|---|---|---|
| (a) a screenplay in standard format, PDF | `npx tsx scripts/qa/big-screenplay.mts <dir>` | 200 | 265,769 |
| (a) the same screenplay, plain text | same command | 200 | 311,219 |
| (a) the same screenplay with a picture in the margin of every page, PDF | `… big-screenplay.mts <dir> --picture 100` | 200 | 4,936,452 (4.71 MiB) |
| (b) a costume and fabric handbook, A4, set close, a picture a page | `npx tsx scripts/qa/big-handbook.mts <dir>` | 200 | 5,094,438 (4.86 MiB) |
| (b) the same handbook, its pictures shrunk to 8 pixels | `… big-handbook.mts <dir> --swatch 8` | 200 | 1,144,788 |
| (b) 900 such pages: the most text this generator fits in 5 MB | `… big-handbook.mts <dir> --pages 900 --swatch 8` | 900 | 5,167,986 (4.93 MiB) |
| (a) at 450 pages, past the page limit | `… big-screenplay.mts <dir> --pages 450` | 450 | — |

The screenplay's right answers are known because the generator wrote them: it saves a truth file naming every scene
and every speaker. It has 196 scenes and 25 speaking characters, plus a title page. The screenplay's dialogue comes
from a small pool of invented lines, so many passages repeat word for word. That is why the assistant drops so many
repeated passages from it below, and it is not true of a real script.

## Scene Studio: the parser

Parser 0.7.0, the built command line in the parser-fixes worktree at `1efd6adf`. Its `dist` already existed and was
not rebuilt: it was built at 05:45:42, after the last parser source commit before `1efd6adf` (`caf19ef2`, 05:44:57),
and the parser's source is the same at both. That worktree has moved on since. Three runs each, timed with `/usr/bin/time -l`. The wall time includes starting Node.

`uptime` at the time: `6:18 up 6 days, 2:25, 1 user, load averages: 7.10 11.32 9.49`

| file | wall, 3 runs | median | peak memory, median | parser's own time, median |
|---|---|---|---|---|
| 200-page PDF | 0.59 s, 0.48 s, 0.49 s | **0.49 s** | 195,264,512 B (186 MiB) | 447.7 ms |
| 200-page text | 0.16 s, 0.16 s, 0.17 s | **0.16 s** | 107,036,672 B (102 MiB) | 121.0 ms |
| 200-page PDF, 4.71 MiB (`uptime` 6:35, load 9.96 8.09 7.99) | 0.97 s, 0.59 s, 0.62 s | **0.62 s** | 227,672,064 B (217 MiB) | 567.7 ms |

What it found, against the known answers. All nine runs were identical:

| | PDF | text | 5 MB PDF | truth |
|---|---|---|---|---|
| pages | 200 | 200 | 200 | 200 |
| scenes | 196 | 196 | 196 | 196 |
| scene headings that differ | 0 | 0 | 0 | — |
| scenes whose speakers differ | 0 | 0 | 0 | — |
| speaking characters | 25 | 25 | 25 | 25 |

**A 5 MB PDF that is not a script.** The 5 MB handbook is not a script, so the parser returns it as ONE scene and warns
that it found no scene headings. It takes 1.68 s, 1.17 s and 1.14 s of wall time (median 1.17 s), with a median peak
of 239,763,456 B. `uptime`: `6:32 … load averages: 8.82 7.85 7.97`.

**`scripts/parse-timing.mts`**, run in-process with this branch's parser source on a folder holding the two
screenplay files (`SCRIPTS_DIR=<dir> npx tsx scripts/parse-timing.mts --runs 3`). Load at start: 4.46 6.72 7.95.

```
  file       size  pages  scenes       p50
  #1       260 KB    200     196     198ms
  #2       304 KB    200     196      76ms
   8 at once   p50    1165ms   6.21x single
```

## Scene Studio: the upload path and its limits

A script never passes through the API as bytes. The browser hashes it, asks the API for an upload link, sends the file
**straight to storage**, then asks the API to parse it. The API reads the file back from storage and parses it during
that request.

| limit | where | value | what a person sees |
|---|---|---|---|
| file size in the browser | `apps/web/components/SceneStudio.tsx:533` (the PUT) | **none** | Nothing. Any size is sent. |
| file types in the picker | `apps/web/components/SceneStudio.tsx:1332` | .pdf .fdx .fountain .txt .docx | The file picker offers these types. |
| size of the API request | `apps/api/src/app.ts:537` (Fastify's default: no `bodyLimit` is set) | 1 MiB of JSON | Nothing. The request holds a hash and a file name, never the file. |
| upload link lifetime | `apps/api/src/storage.ts:51` `UPLOAD_URL_TTL_SECONDS` | 300 s | The link must be used within 5 minutes of being issued, and the browser starts the upload at once. If storage refuses the upload: "The file did not finish uploading. The link may have expired." with a retry (`SceneStudio.tsx:538`). Whether an upload that starts in time but runs past 5 minutes is cut off depends on the storage server, and was not tested. 5 MB at 1 Mbit/s takes about 40 s. |
| file size in storage | `apps/api/src/storage.ts` (signed PUT, no length condition) | **none in this code** | Nothing. |
| pages | `apps/api/src/persist.ts:46` `MAX_PAGES`, checked by `parseWithinCeiling` (`persist.ts:63`), and by `parseSourceWithinCeiling` (`persist.ts:71`) which it calls, on upload (`persist.ts:136`), re-parse preview (`reparse-preview.ts:152`) and re-parse (`reparse.ts:173`) | 400 | Past 400, a panel: "This is longer than one script. Upload episodes or parts separately. A feature runs 90–130 pages. This is well past that…" (`apps/web/components/ParseErrorPanel.tsx:56`; the API's 413 is `apps/api/src/parse-errors.ts:62`). Nothing is saved. |

**So a 5 MB, 200-page PDF is accepted end to end.** Nothing in this code limits bytes on the script path. One limit
is not in this repository and was not checked tonight: the live server's reverse proxy in front of storage, which can
cap a request body. A test of the live upload settles it.

**The page limit used to cut instead of refusing.** The parser's PDF reader stops at `maxPages` and still reports
`truncated: false`. So, before this change, a 450-page PDF came back as 400 pages and **392 of its 444 scenes**, with
no warning (parser 0.7.0, measured). A text, Fountain or Final Draft file had no page limit at all. A PDF past 400
pages, and a text file whose pages are marked, now get the 413 above, on upload, in the re-parse preview and in the
re-parse; that is tested in `apps/api/test/script-page-ceiling.test.ts`. A text file marks its pages only with form
feeds or page furniture (its page numbers, `CONTINUED`); with neither, the parser counts it as ONE page however long
it is (`pageCount` in `packages/screenplay-parser/src/types.ts`), so the page limit never refuses it: 450 scenes of
such text were parsed whole, `pageCount 1`. A Fountain or Final Draft file is refused only as far as the parser's own
page count for it reaches 401, and that is not tested here. The parser itself is unchanged.

There is still no byte limit on a script. A very large text file is parsed whole before the page check can refuse
it.

## The assistant's library: a 5 MB reference file

These timings run this branch's own `apps/api/src/assistant/files.ts` (`readFile`), `furniture.ts` and
`research/extract.ts` from a small script, file by file, plus five answers from `engine.ts` `ask()` per question over
every passage kept. The engine is the same one each customer question runs.

`uptime` before the fix: `6:20 … load averages: 6.94 9.91 9.16`. After: `6:25 … load averages: 4.91 7.24 8.21`. The
two handbook columns' times are from the run after the fix. The two screenplay columns are from the run before it:
they are within both bounds, so the fix does not change their path.

| | handbook, 200 pages, 4.86 MiB | 900 pages, 8-pixel pictures, 4.93 MiB | screenplay PDF | screenplay text |
|---|---|---|---|---|
| characters as extracted | 1,059,347 | 4,781,485 | 213,446 | 311,020 |
| characters kept | **1,036,386** (5,182 a page) | **4,677,792** (5,198 a page) | 205,255 | 311,219 |
| furniture lines removed | 400 | 1,800 | 0 | 0 |
| passages cut | 5,104 | 23,030 | 2,662 | 5,413 |
| repeated passages removed | 39 | 188 | 727 | 3,358 |
| passages kept | 5,065 | 22,842 | 1,935 | 2,055 |
| over 500,000 characters (the old bound)? | **yes, by 536,386: refused** | **yes: refused** | no | no |
| over 5,242,880 (the new bound)? | no: kept | no: kept | no | no |
| over 50,000 passages? | no | no | no | no |
| `readFile`, wall | 546 ms | 2,867 ms | 158 ms | 7 ms |
| one answer, `ask()`, median of 5 | 17–19 ms | 86–91 ms | 3–4 ms | 2 ms |

Peak memory of the whole measuring process (Node, the TypeScript loader, both PDFs read): 462,110,720 B.

**The new bound, and where it comes from.** `TEXT_MAX_CHARS` (`apps/api/src/assistant/files.ts:33`) is now
`FILE_MAX_BYTES`, which is 5,242,880: as many characters as 5 MB has bytes. In the database it is
`assistant_items_body_bounded`, raised by `packages/db/migrations/0236_assistant_body_bound.sql`, a new migration
rather than an edit to 0232, because the 19 Dec release branches carry 0232 with the old bound and the migration
ledger records file names only.

- A **.txt** is UTF-8, so at least one byte per character. Any text file within 5 MB is within the bound.
- The **PDFs measured** hold less. Pages set close keep about 5,200 characters each. As PDF bytes, they cost about 5.7 KB a page
  with no pictures (1,144,788 bytes for 200 pages). So 5 MB of nothing but such pages is about 900 pages and
  4.7 million characters, which is the 900-page column above. A PDF from a program that stores its text more
  compactly than this generator may hold more; that was not measured, and such a file past the bound is refused
  whole with the sentence below, never cut.
- A **.docx** is zipped. A 5 MB Word file of nothing but text can unzip to more than 5,242,880 characters. Such a file
  is still refused, and the message says so.

## Every limit on the assistant's path, and what a person sees

| limit | where | value | what a person sees |
|---|---|---|---|
| file size, admin's upload, in the browser | `apps/web/components/cms/assistant/AddDataTab.tsx:76` (copy at `:140`, `model.ts:14`) | 5 MB | "<name> is over 5 MB (<size>)". Nothing is sent. |
| file size, customer's attachment, in the browser | `apps/web/lib/assistant-chat.ts:38`; admin's Try it tab `ChatTab.tsx:134` | the admin's setting, 1 to 5 MB | "<name> (<size>): This file is over the size limit. The limit is N MB." |
| file size, on the server | `apps/api/src/assistant/files.ts:18` `FILE_MAX_BYTES`; DB `0232` `assistant_items_bytes_range` (line 188) | 5,242,880 B | The same refusal, from the API. |
| request body | `apps/api/src/assistant/files.ts:20` `FILE_BODY_LIMIT`, on `routes/assistant.ts:210, 242, 422` | 5 MB × 1.4 + 64 KB | Nothing for a file within 5 MB: base64 makes 5 MB about 7 MB. |
| PDF read time | `apps/api/src/research/extract.ts:38` `EXTRACT_TIME_MS` | 30 s | "This file took too long to read. Try a smaller file…". The slowest file measured took 2.9 s. |
| PDF pages read | `apps/api/src/research/extract.ts:33`, used at `:182` | 2,000 | **Nothing**: pages after 2,000 are left out without a word. A 5 MB PDF reaches 2,000 pages only if each page averages under 2.6 KB. |
| text kept | `apps/api/src/assistant/files.ts:33` `TEXT_MAX_CHARS`; DB `assistant_items_body_bounded`, `0232` line 191 (500,000), raised by `0236` | 5,242,880 characters | Library: "This file has more text than can be kept (5,242,880 characters, or 50,000 passages). Split it into smaller files." (`files.ts:111`, a 422). Chat: "…than one question can read (…). Attach a shorter file." (`routes/assistant.ts:65`). |
| passages | `apps/api/src/assistant/files.ts:35` `PASSAGES_MAX`; DB `0232` line 198 | 50,000 | The same sentence. A file of very short lines reaches this limit first, so the sentence names both limits. |

## Not measured tonight, and why

- **Nothing touched a database, a browser or a server.** These need a test run against a database:
  - the database refusal test (`packages/db/test/constraints.test.ts`: after `0236`, 5,242,880 characters kept, one
    more refused);
  - the scripts route's 413 end to end;
  - one more cost: on **every customer question**, `app.assistant_snapshot` (0232) sends every library item's passages
    from the database. A library holding the 900-page file sends about 4.7 million characters of JSON per question.
    That cost is not measured here.
- **The live upload.** The reverse proxy in front of storage, and how long the parse takes on the server's own CPU.
- **Two things noticed and left alone:**
  - The assistant's furniture check does not recognise a screenplay's page number `47.` (with its full stop): it
    removed 0 lines from a 200-page script. The numbers stay in passages; search ignores digits.
  - On the handbook, the parser's watermark warning lists the running header and the "Page N of 200" footer as text
    "set at an angle, or far larger than the body text". It is neither. That warning's wording is the parser's.
  - The library's PDF reader stops at 2,000 pages without saying so (`research/extract.ts:182`). This is the same kind
    of silent cut as the script page limit had. It is not reachable by the files measured here.
