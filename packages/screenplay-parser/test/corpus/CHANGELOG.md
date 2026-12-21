# Corpus expectation changelog

`test/corpus/expected/` is the source of truth. Making a test pass by editing
its expectation is the one unforgivable move in this repo, so the standing rule
is that expectations change only when the human owner explicitly says an
expectation is wrong.

That rule is enforced by review, and review needs an audit trail. Every
approved edit to a file under `expected/` gets an entry here: date, fixture,
field, old value, new value, the evidence, and who approved it. Without this,
"I checked with him" is unfalsifiable six months from now.

Fixture *additions* are not listed — only changes to an existing expectation.

---

## 2026-12-21 — text-sparse-intext-excerpt and text-custom-sparse-intext ADDED

NEW FIXTURES, not edits to an existing expectation. **No existing file under
`expected/` changed.** Each expectation was written by hand from the fixture's
construction before the parser was run on it.

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `text-sparse-intext-excerpt` | `gate:density-sparse-intext` | 8 measured pages, 2 scenes: `INT. CUSTOMS HOUSE - LONG CORRIDOR - NIGHT` on page 1 and `EXT. TRAM DEPOT - DAWN` on page 5. VESNA then ALEXEI speak in both. Nothing recurs. mustWarn `sparse_intext_reading` |
| `text-custom-sparse-intext` | `gate:relative-timed-custom` | 8 measured pages, 8 scenes, custom style: `INT. CUSTOMS HOUSE - NIGHT` and `VESNA'S APARTMENT - KITCHEN - NIGHT` printed twice each, four places visited once as bare `LOCATION - TIME`. Casts in the expectation |

The first fixture was written on 2026-12-19 with the sparse reading and never
merged; review found that reading's guard tested "every style was rejected"
where its premise is "no other reading could take the document", and that a
seven-scene custom script with two INT./EXT. headings came back as two scenes
at full confidence with no warning. It now also requires the new
`sparse_intext_reading` warning, which says the count was not confirmed.

The second pins the other half of that review: once custom:timed-peer read a
custom-style script's once-visited `PLACE - TIME` headings, the relative gate
compared that reading with the script's two INT. lines and rejected it as a
rule over-matching (8 >= 2 x 3). The script came back as one scene. A custom
candidate in the timed form is a heading by the format's own definition, and
is no longer counted against intext.

`gate:density` is GUARDED by both, so its allowlist entry is removed (the
mutation run reported it stale). In `text-custom-sparse-intext` the gate
rejects intext's two lines over eight measured pages and the custom style
reads all eight headings; with the gate disabled, intext takes the document
as 2 scenes at confidence 1.00. In `text-sparse-intext-excerpt`, disabled, the
reading stands at full confidence with no `sparse_intext_reading`.

**The pin.** `RECORDED` moved from `13f9823f…` to `5ef787b1…` with NO version
bump; the set without the two new fixtures still hashes to `13f9823f…` with
both gate changes in the tree.

---

## 2026-12-21 — fdx-undeclared-no-headings ADDED, for the review of fdx:undeclared-headings

NEW FIXTURE, not an edit to an existing expectation. **No existing file under
`expected/` changed.** The expectation was written by hand from the fixture's
construction before the parser was run on it, and passed as written.

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `fdx-undeclared-no-headings` | `custom:needs-separation` | A Final Draft file with no Scene Heading paragraph and no heading of any kind: `ACT ONE` typed as Action, two action paragraphs, cues and dialogue declared (VESNA, ALEXEI, DRAGUTIN MILOSAVLJEVIC). No scenes, style none, mustWarn `no_header_style_detected` |

Found by review: once a file that declares no heading fell through to the
boundary rules, slug.custom.v1 ran on Final Draft files for the first time.
They record no blank lines, so only the first paragraph passed its separation
test, and `ACT ONE` became the one heading of a one-scene document with no
warning, where the same words as text return no scenes and a warning. The
custom style no longer votes where the input records no blank line.

**The pin.** `RECORDED` moved from `994f6b20…` to `13f9823f…` with NO version
bump; the set without the new fixture still hashes to `994f6b20…` with the
change in the tree.

---

## 2026-12-21 — text-custom-timed-super ADDED, for the review of custom:timed-peer

NEW FIXTURE, not an edit to an existing expectation. **No existing file under
`expected/` changed.** The expectation was written by hand from the fixture's
construction before the parser was run on it, and passed as written.

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `text-custom-timed-super` | `custom:timed-label` | 3 scenes, headings `LOCATION - TIME` with no INT/EXT; `VESNA'S APARTMENT - KITCHEN - NIGHT` printed twice, `HARBOUR WALL - NIGHT` once. Inside the harbour scene a standalone card `SUPER: QUAY - NIGHT`, which is mustNotSplitOn. Casts VESNA, ALEXEI / DRAGUTIN MILOSAVLJEVIC, VESNA / ALEXEI, VESNA |

Found by review: the timed form read any all-caps `X - TIME` line as a
heading's peer, so an on-screen card ending in a time of day became a scene
boundary inside a custom-style scene. A line carrying a colon (a label:
`SUPER:`, `TITLE:`, `INSERT:`) is now not of that form. The card is 19
characters, outside the recurring heading's length band, so the older shape
path cannot reach it and the fixture tests the timed form alone.

**The pin.** `RECORDED` moved from `05e56d98…` to `994f6b20…` with NO version
bump; the set without the new fixture still hashes to `05e56d98…` with the
label refusal in the tree.

---

## 2026-12-19 — one text fixture ADDED for the custom style's timed headings

Added under the same decision as the entries below: every fixture added
tonight gets an entry. The expectation was written by hand from the fixture's
construction before the parser was run on it. **No existing file under
`expected/` changed.**

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `text-custom-timed-headings` | `custom:timed-peer` | 5 scenes, every heading `LOCATION - TIME` with no INT/EXT; one heading printed twice, three places visited once at 16, 54 and 19 characters. Casts VESNA, ALEXEI / ALEXEI, DRAGUTIN MILOSAVLJEVIC / DRAGUTIN MILOSAVLJEVIC, VESNA / VESNA, ALEXEI / ALEXEI, VESNA. Three action lines are mustNotSplitOn |

**The trap lines were changed once, before this landed, and why.** The first
draft's traps were 26 and 38 characters long, inside the recurring heading's
length band, and the corpus read both as headings — through slug.custom.v1's
older shape path, not the new one (the new one refuses a line with no
`- TIME` ending or with a lowercase letter). They were moved outside the band
so this fixture guards what it was written for. The older path's reach is a
known gap, recorded in the fixture's notes; it is not fixed here.

**The pin.** `RECORDED` moved from `437f7253…` to `05e56d98…` with NO version
bump; the set without the new fixture still hashes to `437f7253…` in the same
tree, custom-style change included.

---

## 2026-12-19 — fdx-headings-as-action ADDED

NEW FIXTURE, not an edit to an existing expectation. **No existing file under
`expected/` changed.**

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `fdx-headings-as-action` | `fdx:undeclared-headings` | 3 scenes whose headings are Action paragraphs (`INT. VESNA'S FLAT - NIGHT`, `EXT. TRUCK DEPOT - DAY`, `INT. TRAM DEPOT OFFICE - NIGHT`), no scene numbers; cues and dialogue declared. Casts VESNA, ALEXEI / DRAGUTIN, ALEXEI / VESNA, ALEXEI |

Found by the synthetic script s13-fdx-headings-as-action, which came back with
no scenes and no warning. The expectation was written by hand from the
fixture's construction before the parser was run on it, and passed as written.

**The pin.** `RECORDED` moved from `9b8db855…` to `437f7253…` with NO version
bump; the set without the fixture still hashes to `9b8db855…` with the change
in the tree.

## 2026-12-19 — text-scene-keyword-dotted-number ADDED

NEW FIXTURE, not an edit to an existing expectation. **No existing file under
`expected/` changed.**

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `text-scene-keyword-dotted-number` | `scenekeyword:dotted-number` | 3 scenes, headings `SCENE 5.1 - INT. VESNA'S FLAT - NIGHT`, `SCENE 5.2 - EXT. TRUCK DEPOT - DAY`, `SCENE 5.3 - INT. TRAM DEPOT OFFICE - NIGHT`, numbered 5.1, 5.2, 5.3 as printed. Casts VESNA, ALEXEI / DRAGUTIN, ALEXEI / VESNA, ALEXEI |

Found by the synthetic script x11-episode-dot-scene-numbers, whose eight
scenes all came back numbered 5 with headings starting `1 - `, `2 - `. The
expectation was written by hand from the fixture's construction before the
parser was run on it, and passed as written.

**The pin.** `RECORDED` moved from `18a25860…` to `9b8db855…` with NO version
bump; the set without the fixture still hashes to `18a25860…` with the change
in the tree.

## 2026-12-19 — text-scene-keyword-number-word ADDED

NEW FIXTURE, not an edit to an existing expectation. **No existing file under
`expected/` changed.**

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `text-scene-keyword-number-word` | `scenekeyword:number-word` | 3 scenes, headings `SCENE NO. 1 - INT. VESNA'S FLAT - NIGHT`, `SCENE NO. 2 - EXT. TRUCK DEPOT - DAY`, `SCENE NO.3 - INT. TRAM DEPOT OFFICE - NIGHT`. Casts VESNA, ALEXEI / DRAGUTIN, ALEXEI / VESNA, ALEXEI |

Found by the synthetic script x8-scene-no-scene-numbers, which came back with
no scenes at all. The expectation was written by hand from the fixture's
construction before the parser was run on it, and passed as written.

**The pin.** `RECORDED` moved from `bd19ed6d…` to `18a25860…` with NO version
bump; the set without the fixture still hashes to `bd19ed6d…` with the change
in the tree.

## 2026-12-19 — four text fixtures ADDED after review, and a correction

Added by the same decision as the entries below: every fixture added tonight
gets an entry. Each expectation was written by hand from the fixture's
construction before the parser was run on it; `text-scene-keyword-montage`
first failed on one field, sceneKind (the montage scene is a montage, by the
convention `text-montage.json` states), and passed once that was written in —
the expectation was completed, not moved to meet the parser. **No existing file
under `expected/` changed.**

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `text-screenplay-quoting-av` | `refuse:av-table-first` | 2 scenes; scene 1 quotes an advert as one `VIDEO   AUDIO` header row and one table row. Casts VESNA, ALEXEI / DRAGUTIN, ALEXEI. Refused outright before the fix |
| `text-scene-keyword-montage` | `unnumbered:markers` | 5 `SCENE n` scenes; SCENE 2 is a `MONTAGE:` of three shots typed as unnumbered headings (montage, no speaker); SCENE 3 is a phone call whose far end follows a trailing `PHONE CONVERSATION - INTERCUT:` (intercut, ALEXEI then VESNA). The four inner headings are mustNotSplitOn |
| `text-scene-keyword-flushleft` | `classify:heading-not-cue` | 3 scenes, each numbered by a bare `SCENE n` above its heading, the whole file flush left. Casts VESNA, ALEXEI / DRAGUTIN, ALEXEI / VESNA, ALEXEI |
| `text-scene-keyword-inserted-gate` | `gate:relative-inserted-intext` | 19 `SCENE n - LOCATION - TIME` headings with no INT/EXT and one unnumbered `INT. BRIDGE - MORNING` after SCENE 10: 20 scenes, one speaker each (PETYA in the inserted one); warning `unnumbered_scene` |

**The pin.** `RECORDED` moved from `cb084e46…` to `bd19ed6d…` with NO version
bump; the set without the four fixtures still hashes to `cb084e46…` in the same
tree, review fixes included.

**A correction to the entry below.** It says "every mechanism added on
2026-12-19 is now guarded by a corpus fixture". That was false when written:
`opensWithTwoCues` (the two-cue premise for a PDF dual block) and `dualRunOn`
(the longer column running on) have no mutation switch, and the corpus stays
green with either removed; the plain-text `sameRowAsPrevious` row count is not
switchable either. They are guarded by vitest only (`dual-dialogue.test.ts`,
`text-dual-dialogue.test.ts`). The corpus's expectations name a scene's cast
but not its line counts, so a fixture for the run-on would need a speaker whose
only line runs on, which a dual block cannot have. Also vitest-only from the
review fixes: the page-break cue/heading guard and its own tolerance
(`pdf-cue-across-page-break.test.ts`), the dual `NAME:` / title-case cues
(`dual-dialogue.test.ts`), the AV header row refused as dual dialogue
(`not-a-screenplay.test.ts`), the wrapped inserted heading in a PDF
(`unnumbered-inserted-scene.test.ts`) and the stage-play threshold
(`not-a-screenplay.test.ts`).

## 2026-12-19 — two PDF fixtures ADDED, same night, same decision

Both are generated by a new tool of their own, `test/tools/make-pdf-fixtures-dec19.ts`,
so that writing them never regenerates a PDF the corpus already pins; a rerun
writes byte-identical files. Expectations were written by hand from the
generator's rows before the parser was run on them; both passed as written.
**No existing file under `expected/` changed.**

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `pdf-flush-left-dialogue-heavy` | `pdf:leading-submultiple`, `pdf:page-break-blanks` | 3 flush-left pages, Helvetica 11 on 14pt, 2 scenes. Pages 1 and 2 set 8 blank-separated pairs against 7 and 6 adjacent ones, so the modal gap is the double one. VESNA's cue is the last row of full page 1 and her only speech the first row of page 2. Casts DRAGUTIN, SERGEI, VESNA (pages 1-2) and ALEXEI, SERGEI (pages 2-3) |
| `pdf-dual-left-only` | `classify:dual-own-column` (with `text-dual-dialogue`) | 1 page, 2 scenes; a dual block in a screenplay program's geometry whose LEFT speaker (MARIA) and right speaker (DUBROV) speak nowhere else; `pdf-dual-dialogue`'s left speaker also speaks single-column, so it could not show the left-hand loss |

**The pin.** `RECORDED` moved from `cc79acd2…` to `cb084e46…` with NO version
bump; the set without the two PDFs hashes to `cc79acd2…` in the same tree.

**The debt register.** `pdf:leading-submultiple` and `pdf:page-break-blanks`
were removed from `mutation-allowlist.json`. Every mechanism added on
2026-12-19 is now guarded by a corpus fixture; the four entries left are the
older gate and margin debts.

---

## 2026-12-19 — fixtures ADDED for the night's new mechanisms

Additions are normally not listed here. Tonight they are, by the owner's
decision for this night's work: every fixture added gets an entry saying what
was added and why. **No existing file under `expected/` changed.**

Every new fixture is invented, in the corpus vocabulary, and every expectation
was written by hand from the fixture's construction BEFORE the parser was run
on it — the counts below are what the fixture was built to contain. Each one
guards a mechanism that landed on 2026-12-19 with a vitest test but no corpus
fixture, so `corpus:mutate` could not see it; each now has a mutation switch,
and the switch is what proves the fixture depends on the mechanism.

| Fixture | Guards (mutation id) | What it contains, by hand count |
|---|---|---|
| `text-scene-keyword-unnumbered` | `rule:slug.unnumbered.v1` | 4 `SCENE n` scenes and 1 inserted `INT. TRAM - NIGHT` with no number (displayNumber null, its own speaker); an `INTERCUT WITH:` location inside SCENE 3 that must not split (mustNotSplitOn); warning `unnumbered_scene` |
| `text-scene-keyword-mixed` | `scenekeyword:abbreviation`, `scenekeyword:bare-above`, `gate:relative-carrying-intext` | 6 scenes numbered six ways: bare `SCENE 1` above its heading, `Sc. 2`, `SCENE 3 -`, `SC 4.`, `SCENE 5:`, `Sc. 6 -` |
| `text-onscreen-keyword-cues` | `classify:onscreen-keyword` | 2 scenes; `SUPER`, `TITLE CARD` and `CAPTION` at the cue margin with a card under each; 6 super lines, 4 speakers |
| `text-dual-dialogue` | `text:dual-dialogue`, `classify:dual-own-column` | 2 scenes; one plain-text dual block whose two speakers speak nowhere else |
| `text-joint-cue` | `characters:joint-cue` | 2 scenes; `VESNA AND DRAGUTIN MILOSAVLJEVIC` (both speak alone: split) and `PETYA AND OSIPOV` (neither does: kept as printed) |
| `text-cue-above-footer` | `cleanup:edge-walk` | 5 form-fed pages, 5 scenes; a cue in the slot above a `Page N of 5` footer on every page, VESNA only there on pages 2 and 3 |
| `text-av-script` | `refuse:av-script` | a VIDEO / AUDIO table: 0 scenes, warning `two_column_av_script` |
| `text-stage-play` | `refuse:stage-play` | a play with ACT/SCENE divisions and inline speech: 0 scenes, warning `stage_play_script` |
| `fountain-lyrics-dual` | `fountain:lyric`, `fountain:dual-caret` | 2 scenes; ALEXEI only sings (`~`), PETYA is cued only as `PETYA ^`, and `PETYA ^` must not reach a scene body |

**One expectation was corrected before it was committed, and not to the
parser's answer.** The first draft of `text-scene-keyword-unnumbered.json`
omitted `sceneKind` on SCENE 3, which therefore defaulted to `standard`; the
scene contains `INTERCUT WITH:`, and the corpus's own convention, stated in
`text-intercut.json` (trap 2), is `sceneKind: "intercut"` for such a scene. The
runner reported the difference; the convention, not the report, decided it.
`intercutWith` is deliberately not asserted there (see that fixture's notes).

**The pin.** All nine were added to `parser-baseline.json` and `RECORDED` in
`test/parser-version.test.ts` moved from `a09ca32d…` to `cc79acd2…` with NO
version bump: the old set still hashes to `a09ca32d…` in the same tree.

**The debt register.** `rule:slug.unnumbered.v1` (added on parser/fix-headers
as a known gap) and the twelve new switches the text and Fountain fixtures
guard were removed from `mutation-allowlist.json`. The two PDF switches
waited for their PDF fixture; see the entry above.

---

## 2026-09-01

### `text-single-scene.json` — `scenes` from one synthetic scene to `[]`

The parser no longer emits a scene when NO CANDIDATE DETECTOR FIRED AT ALL.

| | |
|---|---|
| **Fixture** | `text-single-scene.txt` — prose with no scene headings of any kind |
| **Field** | `scenes`: one object -> `[]`. `notes` rewritten to match. `sourceFormat`, `expectedStyle`, `pageCount` and `mustWarn` unchanged |
| **Old value** | one scene: `slug: ""`, `intExt: null`, `location: null`, `subLocation: null`, `timeOfDay: null`, `timeOfDayRaw: null`, `timeOfDayInherited: false`, `omitted: false`, `characters: []` |
| **New value** | `[]` |
| **Approved by** | Ritik, in the prompt: *"expected/text-single-scene.json: scenes [] approved."* |

**Why the old expectation was wrong.** Every field in the removed object was
null or empty. It recorded **nothing about the document** while presenting a
scene count — and a count is a claim. A costume director reading "1 scene" has
been given a boundary asserted on zero evidence, which is the rule this parser
is built on.

The original reasoning is worth keeping because it was not silly: *"a costume
director who uploads a treatment and gets an empty breakdown assumes the tool is
broken; one scene plus a visible warning is recoverable."* The risk is real. The
remedy was wrong — the WARNING is what makes an empty result recoverable, and
`mustWarn: ["no_header_style_detected"]` already holds it. An empty result with
an explanation is recoverable; a confident wrong one is not.

**The distinction the parser now draws**, which the old code conflated into one
branch:

| | |
|---|---|
| no candidate detector fired at all | **zero scenes** — nothing in the document looked like a heading to any style |
| detectors fired, no style survived profiling | **whole-document scene stays** — a best effort over OBSERVED evidence |

The warning already told them apart in prose — *"Candidates found: none"* versus
*"Candidates found: intext 3"* — but the code did not read it. The discriminator
is `profiled.candidateCounts` summing to zero.

**Scope, measured before the change.** Exactly one fixture in the corpus reaches
"nothing fired": this one. The other 56 are untouched, and the corpus was RED on
this single mismatch and nothing else.

**A trap moved.** The old notes used this fixture to assert that `WALTER` — all
caps at column 0 inside a paragraph — must not become a character cue. With zero
scenes there is no roster to check, so that trap is now carried by
`text-custom-headers.txt`, verified to have no INT/EXT and cues `WYN`, `COLM`.

**PARSER_VERSION 0.5.0 -> 0.6.0.** Scene-level output differs for a whole class
of input, so stored breakdowns of headingless documents are genuinely stale and
should be offered a re-parse. The rule separating this from the 2026-08-31
title-page change, which did NOT bump, is written beside the constant.

---

## 2026-08-31

### `pdf-titlepage.json` — NOTES ONLY. Every assertion is byte-identical.

The `notes` field claimed this fixture covers `markTitlePage`'s PRIMARY
mechanism and that **"THAT PATH IS TESTED BY NOTHING ELSE"**. Both halves were
false, and the second is why it mattered: anyone auditing coverage would have
believed the whole-page model was exercised. It never has been.

| | |
|---|---|
| **Fixture** | `pdf-titlepage.pdf` |
| **Field** | `notes` only — `sourceFormat`, `expectedStyle`, `pageCount`, `scenes` and `mustNotAppearInBody` are unchanged, byte for byte |
| **Old value** | "…it goes through the PRIMARY mechanism instead… THAT PATH IS TESTED BY NOTHING ELSE" |
| **New value** | states what it actually exercises: a title block SHARING page one with body content, and today neither mechanism |
| **Approved by** | Ritik, in the prompt: *"Correct its notes to say what it actually exercises."* |

**Evidence.** `text-titlepage.txt` is 59 lines and the renderer paginates at 55,
so the PDF has two pages — the old reasoning got that far and stopped. The title
block is only **31** lines, so the break falls MID-BODY: page one carries the 12
title lines **and fourteen lines of script**, beginning at
`INT. WAR ROOM - NIGHT` at the body margin.

The primary mechanism refuses it on three independent guards — 26 content lines,
body-margin prose, and a cue-and-dialogue pair. **The last two are TRUE**, so the
threshold is innocent and raising `MAX_TITLE_PAGE_LINES` from 25 would only hide
the real defect. Run the forward fallback on the same lines and it returns
exactly the right 12.

**The fixture is kept unchanged.** It is now the only example of a title block
sharing a page with body content, and rewriting it into what its notes claimed
would delete that. `pdf-titlepage-own-page.pdf` was ADDED beside it — a form feed
after the title block, so page one is title-only — and it reaches
`mechanism: "page"`. `test/title-page-mechanism.test.ts` asserts which mechanism
runs on each BY NAME, because both return 12 lines and a count cannot tell them
apart.

**Still open:** the dispatch is on `paginationKnown = pageCount > 1`, a proxy for
"the whole-page model applies". Attempting the primary and falling through turns
the corpus RED on `pdf-orphaned-wraps.pdf`, where the fallback's `bodyColumn` is
a global minimum and the orphaned wrap fragments hang left of the true body
margin. Not changed; awaiting a decision.

---

## 2026-08-21

### `pdf-a4-long-scenes.json` — NEW, and the eighths were derived from the RENDER

An addition, which this file says it does not track. Recorded anyway, for one
reason: **the values assert arithmetic, and where arithmetic came from is the
only thing that makes it evidence.** Six months on, "were these read back from
the parser" is exactly the question somebody will need answered, and the answer
has to be findable without re-deriving it.

| | |
|---|---|
| **Fixture** | `pdf-a4-long-scenes.pdf` — A4 595.92 x 842.88pt, 9.75pt on 17.25pt leading |
| **Field** | per-scene `eighths`: `10`, `8`, `9`, `7` |
| **Derived from** | **the render side** — page height, leading, and the rows each scene was authored to occupy |
| **NOT derived from** | the parser's read-back |
| **Approved by** | Repo owner, explicitly, in the prompt of 2026-08-21, with the derivation side named as the constraint |

**The arithmetic, checkable without running anything.** Lines per page is
`round((842.88 - 144) / 17.25) + 1 = 42`. Each scene's occupied rows are counted
by the renderer as it draws them and printed by
`test/tools/make-pdf-fixtures.ts`; `eighths = round(occupied / 42 * 8)` gives
50 -> 10, 43 -> 8, 45 -> 9, 35 -> 7.

The parser, run afterwards, agrees on all four. **That agreement is the result,
not the source.** Two independent computations of one quantity landing on the
same number is evidence; copying one into the other's expectation would have
asserted only that the code is self-consistent.

**Why the fixture exists.** Eighths are compared with a tolerance of +/- 1, and
on a scene of one or two eighths a 31% error in the denominator rounds away.
Forcing a wrong lines-per-page across the whole corpus failed exactly one of
eighteen PDF fixtures. These four scenes differ from their 55-line counterparts
by 2, 2, 2 and 3.

### `pdf-orphaned-wraps.json` and `pdf-shooting-script.json` — approved, DECLINED

Populating `eighths` on both was explicitly approved in the same prompt. It was
not done, and the measurement is the reason:

| fixture | eighths today | `+/- 1` accepts | under the wrong denominator |
|---|---|---|---|
| `pdf-shooting-script` | thirteen scenes of `1` | 0 to 2 | `1` |
| `pdf-orphaned-wraps` | 2, 3, 2, 2 | 1 to 3 | 1, 2, 1, 1 |

Every value stays inside the tolerance, so the assertions **could not fail on
the error class they would appear to cover.** That is the hazard this corpus
already documents in the other direction — a hand-guessed value certifying
arithmetic nobody verified — and a powerless value is the same thing wearing a
verified number.

Giving them power means lengthening their scenes, which changes what they are
fixtures for: margin recovery from an orphan column, and a heading flattened
into its scene number. Both are worth keeping as they are. **Reported rather
than done, so the decision is the owner's.**

## 2026-08-12

### `fdx-standard.json` — scene 11 (`INT. RADIO ROOM - NIGHT`), `characters`

| | |
|---|---|
| **Old** | `["MARIA", "SERGEI"]` |
| **New** | `[{ "name": "MARIA", "physicallyPresent": false }, "SERGEI"]` |
| **Approved by** | Repo owner, explicitly, in the prompt of 2026-08-12 |

**Evidence.** The fixture's own `notes` field, trap (6), states:

> Scene 11 cues 'MARIA (V.O.)' — she is a character in the scene but is NOT
> physically present and must not generate a costume.

The source has exactly one cue for MARIA in that scene, `MARIA (V.O.)`, and no
other. Under the expected-character shorthand a bare string means
`speaking: true, physicallyPresent: true`, so the expectation asserted she IS
physically present — directly contradicting its own notes.

**Root cause.** The object form of an expected character was introduced later
than this fixture. When it landed, `text-vo-os.json` and `text-montage.json`
were named as the backfill targets and `fdx-standard.json` was missed; the
V.O. distinction had been unexpressible when it was first written.

**Not a case of fitting the expectation to the parser.** The parser returned
`physicallyPresent: false`, which is what the notes required all along. The
expectation was stale, not the behaviour.

### `text-montage.json` — scene 4 (`EXT. ROCK BANK - DAWN`), `characters`

| | |
|---|---|
| **Old** | `["VIKTORIA"]` |
| **New** | `[{ "name": "VIKTORIA", "physicallyPresent": false }]` |
| **Approved by** | Repo owner, explicitly, in the prompt of 2026-08-12 |

**Evidence.** The fixture's own `notes` field, trap (6), states:

> Scene 4 is cued 'VIKTORIA (V.O.)' with no other cue in the scene — she
> speaks but is NOT physically present and must not generate a costume.

The source has exactly one cue in that scene, `VIKTORIA (V.O.)`. A bare string
asserts `physicallyPresent: true`, contradicting the notes.

**Root cause — and it is worse than the MARIA case.** When the object form of
an expected character was introduced, the summary of that change reported
`text-vo-os.json` **and `text-montage.json`** as backfilled. Only
`text-vo-os.json` actually was. The claim was false, and the false claim is
what left this expectation wrong for two further rounds of review.

**Consequence.** `pnpm corpus:lint` now derives voice-only cues from the source
and asserts the expectation marks them absent, so this class of drift is caught
by a check rather than by a promise. See `test/corpus-lint.ts`.

### `pdf-shooting-script.json` — `pageCount`, plus `revisionMarked` on every scene

| | |
|---|---|
| **Old** | `pageCount: 2`; no `revisionMarked` field on any scene |
| **New** | `pageCount: 3`; `revisionMarked` asserted on all 14 scenes, true and false alike |
| **Approved by** | Repo owner, explicitly, in the prompt of 2026-08-12 ("add the abutting-asterisk page to pdf-shooting-script and assert 12A* yields 12A plus revisionMarked") |

**Evidence.** The fixture gained a third page, so `pageCount` follows the
artifact. Four scenes were added with it (50, 50A, 51, and the mis-numbered
`52 ... 53`); additions are not otherwise logged here.

`revisionMarked` was asserted on scenes that already existed, which is why this
is logged. The fixture's notes already claimed the marks land "on 12A, 12B and
48 and on nothing else" and nothing checked either half of that. It is a
strengthening, not a relaxation: no existing assertion changed value, and the
parser's output was not consulted to choose them — they were read off the
renderer, which decides where the marks are printed.

### `pdf-edge-slot-collision.json` — `pageCount`, and the notes

| | |
|---|---|
| **Old** | `pageCount: 2` |
| **New** | `pageCount: 3` |
| **Approved by** | Not pre-approved. Flagged for review — see below |

**Evidence.** The fixture existed to guard `cleanup:repetition-slot` and did
not guard it: `MIN_PAGES_FOR_REPETITION` is 3, so repetition detection never
ran on a two-page document, and the edge width is `ceil(lines * 0.06)`, which
on pages that short is 1 — meaning the "different slots" the notes describe
(`top0` vs `top2`) could not exist, because only `top0` did. It passed while
testing nothing, and `corpus:mutate` reported the mechanism UNGUARDED.

The source now runs three pages of 17+ content lines with the heading at `top0`
on page one and `top1` on page two. With the mechanism disabled the fixture now
yields **three scenes instead of five**.

**Not fitting the expectation to the parser.** The parse was already correct;
the fixture was not exercising it. The scene list grew because the source grew.

### `pdf-titlepage.json` — `pageCount`

| | |
|---|---|
| **Old** | `1` |
| **New** | `2` |
| **Approved by** | Repo owner, explicitly, in the prompt of 2026-08-12 |

**Evidence.** `text-titlepage.txt` is 59 lines and the renderer paginates at
55, so the PDF has two physical pages. This is a property of the ARTIFACT, not
of the parse — the twin declares no pagination at all — which is the one
category the owner named as genuine expectation-authoring.

**Contrast, and it is the whole point.** `pdf-continued` and
`pdf-realistic-density` presented as the same kind of problem and were not.
Both sources declare their own pagination in their furniture (printed pages
22–24, and 1–8), at 38–46 lines rather than 55. Rendered at the default they
produced artifacts that contradicted themselves — two printed page numbers on
one physical page, and physical pages carrying none — and the parser, reading
the first printed number on each page, slid every attribution after the first
collision. Those two were fixed by correcting the ARTIFACT, and their
expectations were not touched: every field they already asserted now passes
unchanged. `pdf-titlepage` has nothing to declare, so it is authored.

### NOT CHANGED — `pdf-realistic-density.json`, two `eighths` values

Flagged rather than edited. Scene 1 asserts `9`, scene 6 asserts `6`; the
parser now returns `11` and `8`. The other eight values agree within tolerance
(six of them did not before today).

Both paths now agree with each other — the text estimate and the PDF
measurement return the same ten numbers — and the disagreement is with the
hand-authored values, which were derived when the artifact was still paginated
at 55 lines instead of the 38–46 its own furniture declares. An independent
re-derivation from line arithmetic reproduced `11` and `8`, but that derivation
has its own off-by-one at the page edges and is not clean enough to overwrite
an expectation with. **Owner's call.**

### `pdf-devanagari.json` — REPLACED by `pdf-no-tounicode.json`

| | |
|---|---|
| **Old** | `pdf-devanagari`: `identicalTo: text-scene-keyword`, 6 scenes, permanently red |
| **New** | `pdf-no-tounicode`: `expectError: SCANNED_PDF_NO_TEXT_LAYER`, 0 scenes, green |
| **Approved by** | Repo owner, explicitly, in the prompt of 2026-08-12 |

**Evidence.** The artifact is rendered with macOS DevanagariMT, which produces
a PDF with no usable ToUnicode map: 89% of extracted characters come back
unmapped. It never round-tripped and never could, so the assertion that it
parses identically to its text twin was unsatisfiable.

Two different claims were tangled in one file — "we handle Devanagari" and "we
refuse a broken text layer". The second is true today and worth guarding today;
the first is blocked on vendoring a redistributable font. A permanently red
fixture reads as "work in progress" and stops carrying information.

**STILL OWED, and not tracked anywhere machine-checkable:** a Devanagari
fixture that DOES round-trip, blocked on vendoring Noto Sans Devanagari (OFL)
into `test/corpus/fonts/`. Until then the CID path is unproven and Devanagari
is covered only on the text path by `text-scene-keyword.txt`. Deliberately not
added to `mutation-allowlist.json`: that file is keyed on mutation ids and
drives the exit code of `corpus:mutate`, and a missing fixture is not a
mutation. The product finding is in `docs/parser-design.md` section 8.

### `pdf-shooting-script.json` — `printedPageStart` / `printedPageEnd` added to every scene

| | |
|---|---|
| **Old** | not asserted |
| **New** | `null` on all 14 scenes |
| **Approved by** | Not pre-approved. Adding assertions to an existing expectation — flagged here |

**Evidence.** Found by the new CLI, not by the corpus. `--scenes` reported
printed page 53 for every scene on page three. The renderer prints no page
numbers at all, so the correct value is null throughout.

**Cause.** Trap (8) prints a heading whose two margins disagree, `52 ... 53`.
Reconstruction correctly refuses to read a scene number off it and keeps all
three fragments. The stray `53` is then a bare numeral set hard right — exactly
the shape of a printed page number — and was harvested as one. A page number is
ALONE ON ITS BASELINE; this one shares a baseline with a heading, and
`isPageNumberLine` now requires that.

Fixing it exposed a second fault immediately: with the `53` no longer marked as
furniture, it counted toward `computeBodyRightEdge`, pushed the measured right
edge 14pt past the true margin, and `slug.marginnumber.v1` began reading every
scene number in the document as INSIDE the text block. `47 OMITTED` disappeared.
A bare numeral is never body text and is now excluded from that measurement —
the fourth instance of the segregate-before-you-measure rule, recorded in
`docs/parser-design.md` §1.

**Only additions.** No existing assertion changed value.

## 2026-08-15 — pdf-left-margin-numbered added

NEW FIXTURE, not an edit to an existing expectation.

A locked shooting script whose exporter flattens the scene number and the
heading into ONE text run beginning at the number's position, 54pt left of the
action margin. Anonymised from a real 85-page script; geometry copied exactly,
words invented.

It guards two mechanisms:

  - `margins:heading-column` — the heading role for a significant all-caps
    column left of action. Previously UNGUARDED; this fixture closes it.
  - `margins:action-prose-rank` — needs the ranking to keep the action role on
    the body column rather than on the heading column left of it. That
    allowlist entry was STALE as a result and has been REMOVED, so a regression
    is now caught rather than excused.

Mutation status: 15 of 20 guarded → 17 of 21 guarded, 5 allowlisted gaps → 4,
0 unexpected.

Runner change: `expectedMargins` is now COMPARED rather than ignored. It had to
be. The runner scores scenes, so a mechanism that only changes which column is
called what is invisible to it — `corpus:mutate` correctly reported the heading
role as unguarded while the fixture built for it sat there passing.

AUTHORING ERROR, recorded because the process caught it. Two `pageEnd` values in
the first draft of the expectation were transcribed as ranges from the CLI's
single-page PAGES column. The corpus flagged them and they were corrected
against an INDEPENDENT check — each scene must end before the next begins — not
against the parser's output.
