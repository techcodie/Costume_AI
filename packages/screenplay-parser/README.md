# @costume/screenplay-parser

Deterministic screenplay parser. **The parser is the product; the LLM is a
garnish.** No stage of this package may call a model.

Reads `.fdx`, `.fountain`, `.pdf` and `.txt` and returns every scene, its
number exactly as printed, its page range, its length in eighths, and who
speaks in it. Where it cannot do that honestly it raises an error instead —
`SCANNED_PDF_NO_TEXT_LAYER` exists because a confident wrong breakdown is worse
than a refusal. A costume director who finds one missing scene stops trusting
the tool permanently.

Scene boundaries, scene numbers, page ranges and speaking-character extraction
are never a model's job. Mood, costume briefs, non-speaking presence and alias
resolution are, later, elsewhere. See [`docs/parser-design.md`](../../docs/parser-design.md)
for the rules this build produced and the approaches that failed.

---

## The pipeline

Four stages. Each is deterministic, and each hands the next a slightly less raw
representation of the same page.

```
  bytes
    │
    ├─ 1. EXTRACTION            extract/{pdf,text,fdx,fountain}.ts
    │      A PDF has no lines and no words — it has runs of glyphs at
    │      coordinates. layout/lines.ts rebuilds lines from baselines, splits
    │      columns, and lifts scene numbers out of the page margins.
    │      Output: PositionedLine[] — text plus x, xEnd, y, page.
    │
    ├─ 2. LAYOUT ANALYSIS       layout/{watermark,margins,cleanup,classify}.ts
    │      Segregate everything that is not body text FIRST — watermarks, the
    │      title page, running headers, page numbers, dual columns — then
    │      cluster the remaining left edges into a margin profile, then give
    │      every line a type from its column.
    │      Output: MarginProfile + ClassifiedLine[], each carrying the signals
    │      that decided it.
    │
    ├─ 3. FORMAT PROFILING      profile.ts
    │      Which header style is this document written in? Every style's rules
    │      vote, three gates can veto, and precedence — not count — picks the
    │      winner, because the loosest rule always matches most.
    │      Output: ParseProfile.
    │
    └─ 4. SCENE ASSEMBLY        rules/, scenes.ts, heading.ts, characters.ts
           Under the winning style only, run the rule set over every candidate
           line. Non-splitters are checked before any rule. Each boundary
           records the rule that made it.
           Output: Scene[] -> ParseResult.
```

Two things run backwards through all of it and are worth knowing up front:

- **Every boundary records `boundaryRuleId`.** When a scene is wrong, the first
  question is which rule claimed it, and the answer is in the data.
- **Every line records `reason`** — a `+`-joined list of the signals that
  classified it. That string is how a bad split gets diagnosed.

---

## The CLI

```
pnpm --filter @costume/screenplay-parser cli <file...> [options]
# or, after a build:  screenplay-parser <file...> [options]
```

| | |
|---|---|
| `--stats` | format, style, confidence, counts, warnings, parse time |
| `--scenes` | one line per scene: number, slug, pages, eighths, cast |
| `--profile` | the header-style decision, the rule table, the margin profile |
| `--json` | the whole `ParseResult` |
| `--explain <n>` | everything behind scene *n* |
| `--why <line>` | why line *line* did **not** become a boundary |
| `--report <n>` | the above, wrapped for pasting into a bug report |
| `--classify` | every line with its type, confidence and signals |
| `--dump-lines` | every line with its raw geometry |
| `--force-style <s>` | override the header style |
| `--password <p>` | password for an encrypted PDF |
| `--warnings-only` | warnings only; exit 2 if there were any |

Exit codes: **0** parsed, **1** parse error, **2** `--warnings-only` and the
document produced warnings.

### `--scenes`

```
$ screenplay-parser test/corpus/scripts/pdf-shooting-script.pdf --scenes

#   NUM  SLUG                                        PAGES  PRINTED  8THS  CAST
0   10   INT. TRAWLER SVETLANA - WHEELHOUSE - NIGHT  1      -        1/8   OSIPOV, PETYA
1   11   EXT. TRAWLER SVETLANA - DECK - CONTINUOUS   1      -        1/8   -
2   12   INT. WAR ROOM - NIGHT                       1      -        1/8   ALEXEI
3   12A  INT. WAR ROOM - MAP ALCOVE - NIGHT *        1      -        1/8   DUBROV
4   12B  INT. RADIO ROOM - NIGHT *                   1      -        1/8   -
5   13   EXT. ROCK BANK - DAWN                       1      -        1/8   -
6   46   INT. SUBMARINE B-59 - CONTROL ROOM - DAY    1      -        1/8   YEVGENI
7   47   OMITTED                                     1      -        1/8   -
8   48   INT. TRAWLER SVETLANA - HOLD - DAY *        1-2    -        1/8   PETYA, OSIPOV
9   49   EXT. ROCK BANK - DAY                        2      -        1/8   -
10  50   INT. SUBMARINE B-59 - TORPEDO ROOM - DAY *  3      -        1/8   YEVGENI
11  50A  INT. SUBMARINE B-59 - CONTROL ROOM - DAY *  3      -        1/8   -
12  51   EXT. ROCK BANK - DUSK                       3      -        1/8   -
13  -    INT. SUBMARINE B-59 - WARDROOM - NIGHT      3      -        1/8   -

  ~ = eighths estimated, not measured    * = revision-marked
```

Four things in that output are the whole point of the package:

- **`12A`, `12B`, `50A` keep their letters.** Scene numbers are locked at the
  shooting schedule. They are read off the page and **never** regenerated, and
  the sequence jumping 13 → 46 is correct, not a gap to be closed.
- **`47 OMITTED`** is a real numbered scene whose text is one word. Dropping it
  breaks the numbering the entire schedule hangs off.
- **Scene 13 has no number** because its two printed margins disagree — the
  page prints `52` on the left and `53` on the right. One of them is wrong and
  we cannot tell which, so we report none. Guessing puts a wrong locked number
  on a strip board.
- **`~` on eighths** means estimated rather than measured. An estimate
  presented as a measurement is a day of shooting nobody costed.

---

## Debugging a bad split

Two different failures, two different tools.

**A scene is WRONG** — bad slug, bad boundary, wrong cast. Use `--explain <n>`.

**A scene is MISSING** — and this is the one that matters, because a wrong
scene is visible in the output and a missing scene is not. `--explain` cannot
help: there is no scene *n* to explain. Use `--why <line>` on the line that
should have started it.

Find the line number with `--classify`, then ask.

### `--why` — the guard working

`text-dialogue-mentions.txt` has a detective reading a screenplay aloud, so a
line of dialogue begins with `INT.`. It must not become a scene:

```
$ screenplay-parser test/corpus/scripts/text-dialogue-mentions.txt --why 32

── why line 32 ───────────────────────────────────────────────────────────────
raw text       "INT. Stay by the car."
line index     32
page           1
x / xEnd       72.0 .. 223.2  (col 10)
margin bucket  dialogue (0.0pt off)
blankBefore    0
case           mixed case
classified as  dialogue  (confidence 0.95)
signals        margin:dialogue + rule:dialogue.margin.v1
── verdict ───────────────────────────────────────────────────────────────────
  NOT a boundary, and the rules never saw it.
  classified as dialogue before the rules ran, and only action/unknown lines are offered to them — margin:dialogue + rule:dialogue.margin.v1
  This line sits inside scene 2, "EXT. THE HOUSE - NIGHT", which starts at line 28.
── rules considered, strongest first ─────────────────────────────────────────
    RULE                  PRIO  VERDICT
    slug.marginnumber.v1  130   declined, no scene number was harvested from this baseline's margins
    slug.montage.v1       120   declined, not a TITLED montage — bare MONTAGE is a non-splitter, not a scene
 -  slug.scenekeyword.v1  110   not run: applies to style "scene_keyword", document style is "intext"
    slug.intext.v1        100   declined, not at the action margin: line at col 10 (x 72.0), action margin col 0 (x 0.0)
 -  slug.numbered.v1      90    not run: applies to style "numbered", document style is "intext"
 -  slug.custom.v1        50    not run: applies to style "custom", document style is "intext"
  document style is "intext" — rules marked "-" belong to another style and never ran.
  NOTE: verdicts above are HYPOTHETICAL. The line was stopped by the gate before the rules ran.
── margin profile the decision was made against ──────────────────────────────
confidence     1.00
action         col 0  (x 0.0)
dialogue       col 10  (x 72.0)
character      col 22  (x 159.0)
parenthetical  (not resolved)
── neighbourhood ─────────────────────────────────────────────────────────────
    #   PG  COL     BB   TYPE       TEXT
    28  p1  col 0   bb2  slugline   EXT. THE HOUSE - NIGHT
    29  p1  col 0   bb1  action     Cold, as advertised. The door is open, as advertise…
    30  p1  col 0   bb0  action     Nobody goes in for a while.
    31  p1  col 22  bb1  character  HALLORAN
>>  32  p1  col 10  bb0  dialogue   INT. Stay by the car.
    33  p1  col 22  bb1  character  INT
    34  p1  col 10  bb0  dialogue   You are enjoying that.
    35  p1  col 0   bb2  slugline   INT. THE HOUSE - NIGHT
    36  p1  col 0   bb1  action     Bare boards, a chair, and forty pages face down on …
```

**How to read it.** Two independent guards rejected this line, and the output
distinguishes them, which matters because they fail in different situations:

1. **The gate.** Classification runs before the rules, and only lines it left
   as `action` or `unknown` are offered to them. This line sits in the dialogue
   column, so the rules never saw it. This is the answer more often than any
   rule is.
2. **The margin check**, shown as hypothetical. Had the gate not stopped it,
   `slug.intext.v1` would have declined anyway: `col 10` is not `col 0`.

The **neighbourhood** is usually where the real answer lives. Line 33 is worth
noticing — a character cue that is literally the word `INT`, at the character
margin, which the roster records as a speaker.

Every decline is printed by the guard that made it, not re-derived by the
explain path. A second implementation written to describe the rules drifts from
the rules, and then `--why` is most confidently wrong exactly when you need it.

### `--explain` — a scene that exists

```
$ screenplay-parser test/corpus/scripts/text-continued.txt --explain 1

── scene 1 ───────────────────────────────────────────────────────────────────
slug           INT. WAR ROOM - NIGHT
boundary rule  slug.intext.v1
scene number   (none printed)
int/ext        INT
location       WAR ROOM
time of day    NIGHT
kind           standard
pages          1-2   printed 22..23
length         4/8~   (estimated)
lines          15..41
cast           DUBROV, ALEXEI, MARIA
revision mark  no

── the heading line ──────────────────────────────────────────────────────────
raw text       "INT. WAR ROOM - NIGHT"
line index     15
page           1
x / xEnd       0.0 .. 151.2  (col 0)
margin bucket  action (0.0pt off)
blankBefore    2
case           ALL CAPS
classified as  slugline  (confidence 0.95)
signals        margin:action + allcaps + blankBefore:2 + rule:action.margin.v1 + promoted:slug.intext.v1

── rule decisions ────────────────────────────────────────────────────────────
    RULE                  PRIO  VERDICT
    slug.marginnumber.v1  130   declined, no scene number was harvested from this baseline's margins
    slug.montage.v1       120   declined, not a TITLED montage — bare MONTAGE is a non-splitter, not a scene
 -  slug.scenekeyword.v1  110   not run: applies to style "scene_keyword", document style is "intext"
>>  slug.intext.v1        100   MATCHED slug "INT. WAR ROOM - NIGHT", confidence 0.95
 -  slug.numbered.v1      90    not run: applies to style "numbered", document style is "intext"
 -  slug.custom.v1        50    not run: applies to style "custom", document style is "intext"

── every line in the scene ───────────────────────────────────────────────────
#   PG  COL  BB  TYPE            CONF  REASON                                    TEXT
15  p1  0    2   slugline        0.95  margin:action + allcaps + blankBefore:2…  INT. WAR ROOM - NIGHT
16  p1  0    1   action          0.80  margin:action + blankBefore:1 + rule:ac…  DUBROV comes in with his coat still on, whi…
...
27  p1  10   0   dialogue        0.95  margin:dialogue + rule:dialogue.margin.…  here until somebody senior enough
28  p1  28   0   page_furniture  0.95  furniture:more-marker                     (MORE)
29  p1  52   1   page_furniture  0.95  furniture:repeats-at-page-edge(page 1)    (CONTINUED)
30  p2  60   1   page_furniture  0.95  furniture:repeats-at-page-edge(page 2)    23.
31  p2  0    0   page_furniture  0.95  furniture:repeats-at-page-edge(page 2)    CONTINUED:
32  p2  22   1   character       0.95  margin:character + allcaps + blankBefor…  DUBROV (CONT'D)
33  p2  10   0   dialogue        0.95  margin:dialogue + rule:dialogue.margin.…  to be blamed decides otherwise,
```

Lines 28–31 are the reason this fixture exists. One speech is split by a page
break: `(MORE)`, `(CONTINUED)`, the printed page number `23.`, and `CONTINUED:`
are all page furniture, dropped, and `DUBROV (CONT'D)` is flagged so the
character is not counted twice. Note `pages 1-2  printed 22..23` — the physical
and printed page spaces are separate and disagreeing here is normal.

### `--report`

`--report <n>` wraps either view with the parser version, source hash, format,
profile and warnings, fenced for pasting. Pair it with `--why` to report a
line; alone it reports a scene. The reader needs no access to the file — which
matters, because most of what we will be debugging is under NDA and cannot be
attached to anything.

---

## Adding a corpus fixture

`test/corpus/` is the source of truth. 51 fixtures, boundary and character F1
at 1.000.

**Read [`test/corpus/CHANGELOG.md`](test/corpus/CHANGELOG.md) before touching
anything under `expected/`.** Making a test pass by editing its expectation is
the one unforgivable move here. Changes to an existing expectation need the
owner's approval and a changelog entry with old value, new value and evidence.

1. **Write the script.** `test/corpus/scripts/<name>.txt` for text, or add a
   renderer call in `test/tools/make-pdf-fixtures.ts` for a PDF. Real
   screenplay prose, not lorem ipsum — the traps only appear in real writing.
2. **Hand-write the expectation.** `test/corpus/expected/<name>.json`.
   Expectations are never generated: the moment a tool can produce the expected
   output, the corpus stops being an independent statement of what the parser
   owes us and becomes a record of what it already does.
3. **Write the `notes` field properly.** Number the traps. Say what would break
   and why anything tuned is tuned that way — a fixture whose constants look
   arbitrary gets "simplified" by the next person and quietly stops testing
   anything. Several in this corpus did exactly that.
4. **Prefer `identicalTo` over a copy** when a PDF fixture renders a text
   fixture. It asserts the two parse to the same `ParseResult`, comparing every
   field rather than the handful a copy happens to list, and it cannot drift.
   `identicalTo` is a **bug detector, not an expectation**: when it fails, the
   default assumption is that the parser is wrong.
5. **Run everything.**

```
pnpm --filter @costume/screenplay-parser corpus          # score every fixture
pnpm --filter @costume/screenplay-parser corpus:lint     # fixture vs expectation
pnpm --filter @costume/screenplay-parser corpus:mutate   # is the corpus discriminating?
pnpm --filter @costume/screenplay-parser test            # unit tests
```

`corpus:mutate` is the one people skip and should not. It measures the
**corpus**, not the parser: it disables one mechanism at a time and asks
whether anything fails. A mechanism whose removal breaks nothing is untested.
Every fixture passing at 1.000 is not evidence of coverage — a suite that
catches nothing also passes at 1.000. Three known gaps are tracked in
`test/corpus/mutation-allowlist.json`, each naming the fixture that would close
it.

Adding a rule? `test/rules/justifications.test.ts` has a completeness check
that fails until the new rule has a negative test derived from its own stated
justification. A rule's justification is a claim about behaviour, and an
unenforced claim is a comment, not a guarantee.

---

## Layout

```
src/
  parse.ts              orchestration; the only public entry point
  cli.ts                the diagnostic CLI
  explain.ts            why a line did or did not become a boundary
  types.ts              the domain model
  errors.ts             ParseError and its codes
  profile.ts            header-style profiling and its three gates
  scenes.ts             scene assembly, page ranges, eighths
  heading.ts            slugline parsing: INT/EXT, location, time of day
  characters.ts         cue extraction and the roster
  extract/              pdf, text, fdx, fountain
  layout/               watermark, lines, margins, cleanup, classify
  rules/                the rule registry, six slugline rules, non-splitters
test/
  corpus/               fixtures, expectations, thresholds, changelog
  corpus-runner.ts      scoring harness
  corpus-mutate.ts      mutation testing over the corpus
  rules/                unit tests, including justifications.test.ts
  tools/                the PDF fixture generators
  real/                 REAL CLIENT SCREENPLAYS, NDA, gitignored
```

`test/real/` is gitignored except for its `README.md` and `.gitkeep`. Never add
a negation that would commit a script file there.

## Dependencies

One runtime dependency: **`pdfjs-dist`**, for PDF text extraction, used through
its legacy build with the worker disabled and a minimal `DOMMatrix` shim so it
does not pull in a 26 MB native canvas. **`pdfkit`** is a dev dependency used
only to generate the committed PDF fixtures; CI never runs it.

Everything else is zero-dependency by policy. Adding one requires saying why.
