# Story day

**Status: BUILT.** The rule, the four-regime header, the correction flow
(migrations 0056 and 0057) and §5's question surface are all live. §11 lists what
is still deliberately absent.

This file was a spec and the header said *"nothing here is built"* long after
that stopped being true. It is kept as one document rather than split, because
every section's measurement is the argument for the thing above it.

The third axis. Character is built, condition state is built, and story day is
the one continuity actually runs on.

---

## 0 · Why it is the one that is left

Shooting happens out of order, so scene order tells a costume supervisor
nothing. The rule the department works to is:

> **Same story day means the same costume, unless a change is described.**

Nothing in this product can express that sentence today. A costume span is
derived from scene continuity, which is a *proxy* for story day and not the
same thing — `docs/condition-state.md` §7 already names the gap.

---

## 1 · The constraint that shapes everything

Story day is a **judgement**. `DAY`/`NIGHT` in a slugline is mechanical; *did
they sleep between these two scenes* is not. And a story day is a **boundary**,
so the founding rule applies without qualification:

> The parser is the product. The LLM is a garnish.
> Scene boundaries, scene numbers, page ranges and speaking-character
> extraction are **never** the LLM's job.

**The LLM never assigns a story day. Not as a proposal, not as a hint, not as a
tiebreak on the cases the derivation cannot decide.** The cases it cannot decide
are exactly where a model's confident wrong answer would be most expensive, and
§2 shows those cases are the *majority*.

So the shape is fixed before a line is written:

1. **Derive** candidates deterministically.
2. **Show** them as candidates, never as facts.
3. **Let the user correct** them.
4. **Record** corrections in the operation log — append-only, fingerprint-keyed,
   surviving a re-parse.

---

## 2 · What the page actually settles — measured before the rule was written

A rule designed from theory would present its guesses with the same confidence
as its certainties. So every scene-to-scene transition in both parsed scripts
was classified and counted first, with no rule applied.

`scripts/story-day-candidates.mts`, run redacted. **Script A — 84 scenes, 83
transitions, 83 of 84 sluglines carry a resolved time:**

| bucket | n | % | what it means |
|---|---|---|---|
| **new-day stated** | **0** | **0%** | the page never wrote "THE NEXT DAY" |
| same (CONTINUOUS/SAME) | 0 | 0% | |
| night-flip | 12 | 14.5% | a night boundary was crossed |
| unresolved (bare LATER) | 2 | 2.4% | the parser refuses to guess |
| no-change | 69 | 83.1% | same resolved time |

Broken down further:

```
out of NIGHT 6   into NIGHT 6   NIGHT->NIGHT (undecidable) 17
```

**Script B — 112 scenes: 6 have a resolved time, 12 more print one the parser
could not resolve. 94 of 112 sluglines carry no time at all.**

### The three findings that decide the design

**1. The unambiguous bucket is empty.** Zero stated day-jumps in 83
transitions. A rule that fires only on what the page states outright would
produce **one story day for an entire feature** — correct, useless, and
indistinguishable from not having the feature.

**2. The blind spot is bigger than the signal.** `NIGHT -> NIGHT` appears **17**
times and is genuinely undecidable: two consecutive night scenes are either the
same night or two different ones and the page says nothing either way. The rule
below can propose **6** boundaries. So the derivation is silent about roughly
three times as many transitions as it speaks to.

**3. A document can carry no signal at all.** On script B the derivation would
propose nothing, because the writer did not put times on the headings. That is
a real state and it must render as *"this script does not say"*, not as *"one
story day"*.

Together these are the argument for candidates-and-correction rather than
derived-and-done. **The derivation is a starting point covering a minority of
the question, and the interface has to say so.**

---

## 3 · The candidate rule

> **A new candidate story day begins at the first scene whose resolved time is
> not `NIGHT`, where the previous scene's resolved time was `NIGHT`.**

Leaving night, not entering it. That is the craft rule and it is not
arbitrary: you sleep at night, so the day increments when you come *out* of
one. `DAY -> NIGHT` is the same day continuing into the evening — which is why
6 of the 12 flips must **not** start a day.

Plus the arm that is currently unexercised but must exist:

> A **stated** jump — `THE NEXT DAY`, `TWO WEEKS LATER`, `THAT NIGHT` — also
> begins a new candidate day, wherever it appears.

It fired 0 times on both scripts. It stays because it is the only *unambiguous*
signal there is, and its absence here is a property of these two documents
rather than of screenplays.

**On script A this proposes 6 boundaries — 7 candidate story days across 84
scenes.**

### What the rule explicitly does not do

- It does not split `NIGHT -> NIGHT`. Seventeen transitions, unknowable from
  the page. They stay inside the running day and are **marked as unexamined**,
  not silently absorbed.
- It does not resolve bare `LATER`. The parser already refuses; so does this.
- It does not run at all on a document with no times. It reports that it
  cannot, with the count.

---

## 4 · How this relates to `costume.split.time_break.v1`

They are **the same signal counted in a different unit**, and the numbers say
so. `scripts/story-day-vs-timebreak.mts`, script A:

```
costume spans 55
  costume.continuity.v1               27
  costume.split.time_break.v1         24
  costume.split.wardrobe_line.v1       4

time_break splits 24, by what the page said:
   16  night-flip NIGHT -> DAY
    6  night-flip DAY -> NIGHT
    1  night-flip NIGHT -> DAWN
    1  night-flip NIGHT -> MORNING

night-flip transitions 12, time_break spans 24
```

**All 24 `time_break` splits sit on a night flip. None fired on a stated jump**
— `DAY_MARKER` in `apps/api/src/budget/costumes.ts` matched nothing on either
script, the same 0 the measurement found.

The difference is the **unit**, and it is structural:

| | story day | `time_break` |
|---|---|---|
| belongs to | the **document** — one value per scene | a **character's own sequence** |
| compares | scene *i* against scene *i−1* | a character's scene against their *previous appearance* |
| count here | 12 flips → 6 proposed boundaries | 24 splits |

A character absent for five scenes and returning after a night gets a
`time_break` split; the document-order transition into their return scene may
be `DAY -> DAY`. That is why 24 > 12, and it is correct for costumes.

> **This was measured wrong the first time and the error is worth recording.**
> Comparing each split against the *document-order* predecessor reported 21 of
> 24 as "not a night-flip" — because it was reading a scene the character was
> not in. The corrected pairing gives 24 of 24. The lesson is the repo's own:
> the unit a number is counted in is part of the number.

### What that implies

`time_break` is not replaced and does not become a consumer of story day —
not in this spec. It answers a per-character question and answers it correctly.
Story day is a second, document-level fact that enables §5, which
`time_break` cannot express because it has no notion of *other characters on
the same day*.

Whether `time_break` should eventually be **derived from** story day is a real
question and deliberately **out of scope**: it would change every existing
costume boundary, and that is not a change to make in the same commit as a new
axis.

---

## 5 · What story day buys — the continuity check

**This section was rewritten after measuring what it would emit. The original
proposal is kept at the end, because being wrong about which direction the
finding runs in is the most useful thing in this file.**

Measured by `scripts/story-day-continuity.mts` over the whole corpus and over
the two real scripts in the development database. Every number below came from
that script; nothing here is reasoned.

### The populations

| | corpus (53 of 57 parsed) | real scripts (2, 196 scenes) |
|---|---|---|
| (character, story day) pairs | 310 | 88 |
| pairs with >1 costume | 37 of 310 | 10 of 88 |
| — on a **settled** day → finding | 19 of 37 | 4 of 10 |
| — on an **exposed** day → question | 18 of 37 | 6 of 10 |
| characters appearing on >1 day | 76 of 202 | 11 of 57 |
| **costumes spanning >1 story day** | **22 of 331** | **10 of 90** |

Against the threshold registered before the run — *hundreds is a noise machine,
ten or fewer is not worth building* — **§5 as specified lands on "not worth
building": 19 findings across the entire corpus, and 2 across both real
scripts.** That alone would be an argument for spending the effort elsewhere.

The composition is the reason it is worse than the count.

### Every in-day boundary is a `time_break`, and most are circular

All 48 in-day costume boundaries in the corpus are `costume.split.time_break.v1`.
Not one is a `wardrobe_line`. Broken down by which way the time moved:

| | corpus | real |
|---|---|---|
| **entering** night (`DAY`/`DUSK`/`DAWN → NIGHT`) | 36 | 8 |
| **leaving** night (`NIGHT → DAY`/`DAWN`/`DUSK`) | 12 | 5 |

**The two derivations do not compare the same pair of scenes, and that is the
engine of everything here.** `storyDayCandidates` compares DOCUMENT-order
neighbours. `deriveCostumes` compares a character's PREVIOUS APPEARANCE. Neither
is wrong; nobody should "fix" either to match the other, because the difference
is what produces the signal.

It follows that:

- **Entering night can never start a story day.** The rule declines on purpose —
  going to bed is the same evening. So a costume split there falls inside a day
  *by construction*. §5 as specified would report it as *"two costumes on one
  day and nothing describes a change"* — when the thing that caused the split
  was the page saying `NIGHT`, and the split was **this tool's own rule acting
  on it**. That is the product restating its own decision as a contradiction.
  **14 of the 19 corpus findings and 1 of the 2 real findings are this.**
- **Leaving night inside a document day** is the opposite: this character's own
  timeline crossed a night that the document-order rule did not see, because
  other characters' scenes bridged it. Nothing circular. But it is **5 in the
  corpus and 1 on real scripts** — a residue, not a feature.

```
§5 AS SPECIFIED  — settled day, nothing described: 19 corpus / 2 real
§5 AS MEASURED   — of those, non-circular:          5 corpus / 1 real
```

### The false-finding question, answered

**On the corpus it cannot be answered, and the honest report is that it cannot.**
`wardrobe_line` fires **zero** times across all 57 fixtures, and only one fixture
contains a phrase that could match. "0 of 37 findings had a described change" is
a fact about these fixtures; an absence has no denominator.

**On the real scripts it can.** Of 10 multi-costume pairs, **5 have a change
described in the action line and 5 have nothing** — and in-day boundaries split
10 `time_break` to 8 `wardrobe_line`. So half of what a naive check would flag is
already explained by the page.

**§5 as specified was right about wardrobe lines and wrong about where its false
positives come from.** It already excludes `wardrobe_line`, so that source
contributes nothing. The false positives are the circular class it does not
exclude.

One channel is unused rather than absent: 58 of 91 current looks carry a note,
and `splitRule` never reads a note, a garment list or a condition state. A change
recorded by a designer in a look note is invisible to the check that would
contradict them.

### Where §5 should look — the direction reverses

The original text called one costume spanning several days *"normal and
expected"* and made the multi-costume case the finding. **The measurement says
to look the other way** — though, as the next section shows, looking is all it
gets to do. The argument is arithmetic:

- The multi-costume population is **19 / 2**, of which **14 / 1** are circular.
- Spanning a day boundary is **22 of 331 corpus costumes and 10 of 90 on real
  scripts — 11% of every costume on a real feature.** Roughly **five times** the
  multi-costume population, on the same data.
- `costumes.ts` states plainly that the dominant error of the span derivation is
  **over-merging**, because absence of evidence reads as continuity. Spanning is
  that error. The multi-costume case is the rarer, opposite one.
- And it is **not circular**. A costume spans a boundary when the character is
  absent either side of it — their own previous and next appearances are both
  `DAY`, so no rule fires, while the document crossed a night in between. The
  story day says a night passed; the costume says nothing changed; the two used
  **different evidence** and disagree. That is the thing story day buys and
  nothing else in the product can produce.

### But spanning is a QUESTION, not a finding

Spanning is where to LOOK. It is not a defect.

A coat worn three days running, a uniform, a character who did not go home — a
costume spanning two story days is **routinely correct**, and often deliberately
so. Rendering it as a finding asserts a defect where the truth is usually
intention, which is the same trust failure this section was redesigned to avoid,
pointed the other way. Getting the direction right does not license getting the
speech act wrong.

**The question it asks:**

> *"CHARACTER wears one costume across the night between day 2 and day 3. The
> script does not describe a change. Is that right?"*

It names the span, the boundary crossed, and what the derivation saw — and
asserts nothing. Answering "yes" is a `costume_join`, answering "no" is a
`costume_split`; both operations already exist and both replay across a
re-parse. The value is that the question is *asked at all*, on the 11% of
costumes where it applies, rather than a director discovering it on set.

### Is there any assertive case? Measured. No.

The one shape that could earn an assertion is a change the **script states**
inside a span the derivation did not split. Non-circular, and unambiguous if it
exists. It can exist at all only because `splitRule` looks exclusively at scenes
the character SPEAKS in — a wardrobe line in an action-only scene between two of
their appearances is invisible to it.

The threshold was registered before the run: *five or more on the real scripts →
worth building; one to four → marginal, report and do not build; zero → §5
asserts nothing.*

| | corpus | real scripts |
|---|---|---|
| spans with a wardrobe line **inside** them | **0 of 22** | **0 of 10** |
| spans whose stored look note describes a change | 0 of 22 | **0 of 7 spans that carry a note** |

The note row is a real zero and not a join failure: **55 of 90 derived costumes
matched one of 58 stored notes**, and 7 of the 10 spanning costumes carry one.
The join is reported beside its result precisely because
`costume_looks.scene_keys` once resolved 0 of 304 and nothing failed.

**So §5 asserts nothing at all. It is a question-only surface.** That is the
result, and the pre-registration says not to go looking for a different
assertion to justify the section.

### What §5 emits

| case | emits |
|---|---|
| costume spans a boundary between **settled** days | **QUESTION** — "one costume across a night the script states. Is that right?" |
| costume spans a boundary where either day is **exposed** | **QUESTION**, and a weaker one — the boundary itself may not be real, so it offers `story_day_examined` as well as `costume_split` |
| >1 costume in a day, boundary **entering** night | **NOTHING.** Suppressed outright. The tool made that split; reporting it back is not a finding |
| >1 costume in a day, boundary **leaving** night | **QUESTION, aimed at the DAY** — "this character crossed a night the day count did not record. Is this two days?" Offers `story_day_start`, which §8A supports |
| >1 costume in a day, boundary is a `wardrobe_line` | **NOTHING.** The script described it |
| anything | **no FINDING row exists.** Measured at zero, twice |

The two speech acts are unchanged from §8 — a finding asserts and asks to be
corrected; a question asserts nothing. What has changed is that **only one of
them is reachable**. The suppression rows are the important ones: they are the
difference between a report a supervisor reads and one they stop reading.

### Built

`apps/api/src/budget/continuity.ts` + `GET /v1/scripts/:id/continuity`, rendered
by `apps/web/components/ContinuityQuestions.tsx` on `/costume`, above the budget
— the answer changes how many costumes there are, so it reads before their cost.

The response carries `asserts: "nothing"` as a field, so a consumer cannot
present it as a defect list, and `continuity-asks-only.spec.ts` scans the
RENDERED text for fourteen assertive words (`contradict`, `error`, `wrong`,
`missed`, `should have`, `must`, …). Copy is the layer that drifts — a sentence
can be sharpened by somebody who never read the measurement — so the
prohibition is enforced where a reader sees it, not where it was written.

### The copy is true for what the data contains — measured

`SERGEI` spans day 1 to day 4, which crosses **three** nights. The first version
of the copy said *"whether a night passes here"*, singular, and it was wrong
about half the population it was written for:

| | corpus | real scripts |
|---|---|---|
| spanning costumes | 22 | 10 |
| cross exactly **one** boundary | 12 of 22 | 5 of 10 |
| cross **more** than one | 10 of 22 | 5 of 10 |
| of those, **mixed** settled/open | **10 of 10** | **5 of 5** |
| distribution | `{1: 12, 3: 10}` | `{1: 5, 2: 2, 4: 2, 5: 1}` |

**Every multi-boundary span is mixed.** So branching copy is not speculative
cover for a case that might occur — the mixed case is the *majority* of
multi-boundary spans in both sources, and there is no such thing as a
multi-boundary span that is uniformly one state.

There are three templates: all-settled, all-open, and mixed. The mixed one names
both numbers — *"crosses 3 nights: the script settles 1 and leaves 2 open"* —
because a question that gave one number would be asserting a uniformity the data
does not have.

**And it fixes a second error in the same sentence.** *"whether a night passes
here"* put the doubt at the boundary. A boundary is open because a day it
touches contains an unexamined `NIGHT -> NIGHT`; the uncertainty is INSIDE a day,
not at the crossing. The copy now says which nights are unsettled rather than
where.

### The prohibition is a template set, not a word list

`continuity-asks-only.spec.ts` originally scanned the rendered text for fourteen
assertive words. That is the shape this repo guards against in SQL — a hand list
covers the values somebody thought of, and one added later walks past it.
"Prose that reads as an accusation" is not expressible as a word list.

The copy comes from a **fixed set of templates** (`ASK`, `ANSWERS`), so the test
asserts the template set instead: every rendered question must EQUAL a string
built by `ASK` from that question's own numbers, read off its data attributes.
**A sentence that is not a template cannot reach the page.** That is total.

The word list stays only for the parts of the panel that are literal JSX — the
heading, the count and the empty state — and the test says so rather than
implying the coverage is complete.

### What is deliberately still not proposed

Reading look notes, garment lists or condition states as evidence of a described
change. The channel exists (58 of 91 looks carry a note) and closing it would
cut false findings further — but it makes the check depend on model output,
where today it depends only on the page and two deterministic rules. That is a
separate decision with its own argument, and folding it in here would smuggle
the model into a boundary check.

### The original proposal, kept

> For each (character, story day), collect the costumes the derivation assigned.
> More than one costume on one story day, with no `wardrobe_line` between them,
> is a finding. […] The inverse is also available and is the cheaper win: one
> costume spanning several story days is normal and expected.

Both halves are wrong in the same way. It named the rare, mostly-circular case
as the finding and dismissed the common, non-circular one as normal — and it
read entirely plausibly, which is why it needed measuring rather than reviewing.

---

## 6 · What it does to the grid and the budget

**Nothing.** Confirmed rather than assumed:

- A costume already spans scenes, and story day changes neither which scenes
  nor which garments. `deriveCostumes` is untouched by this spec.
- The grid is one cell per garment. Story day adds no garments.
- `costCostume` prices a costume from its character's tier in one line. No
  input to it moves.
- Condition-state multiples are unaffected — a state is a physical garment, not
  a day.

Story day is a **lens over the same rows**, not a new dimension of them. If a
future change makes it price something, that is a separate decision with a
separate number attached, and this paragraph is the record that it did not do
so here.

---

## 7 · How a user corrects one, and what it means

A candidate is a proposal, so correcting it is the ordinary case rather than an
exception.

**Two operations, both new kinds alongside `merge`, `add` and `approve`:**

| operation | meaning |
|---|---|
| `story_day.start.v1` at scene *k* | a story day **begins** here, whatever the derivation said |
| `story_day.continue.v1` at scene *k* | a story day **does not begin** here, suppressing a candidate |

Symmetrical with the existing costume `split` / `join`, and for the same reason:
the user must be able to assert both directions, because a derivation that can
only be added to is a derivation that cannot be corrected.

**They key on the scene fingerprint (`p:` / `m:` / `a:`), never a row id.** A
re-parse rebuilds `scenes`; the operation log survives it because it anchors on
fingerprints, which is why `scene_analyses.breakdown_key` resolved 194 of 194
where row uuids resolved 0 of 304.

**Downstream, when a user corrects one:**

- Story days after the correction **renumber**. Day numbers are ordinal labels
  over the sequence, not identities — nothing stores "day 4", so nothing breaks.
- The §5 continuity findings **recompute**. A correction is precisely how a
  supervisor says *"these two scenes are the same day, so why are there two
  costumes"*.
- Costume spans **do not move**. §4: different unit, and a user's costume
  split/join already outranks every derived rule. Making a story-day correction
  silently re-cut costumes would take a decision away from the person who made
  it.

**A corrected boundary is marked as the user's**, exactly as `costume.split.user.v1`
is today, so the screen never presents a person's judgement as the parser's.

---

## 8 · The no-signal case

Script B is not an edge case. **A spec script with sparse times is the ordinary
input** — most of what this product will be handed has no scene numbers and no
disciplined headings, and §2 measured exactly that: **18 of 112 headings carry a
time at all, and only 6 resolve.** Against script A's **83 of 84**, the two
documents are not the same kind of input, and a design that only describes the
first one has described the easy half.

Everything above says what happens when the rule finds boundaries. This says
what a designer sees when it finds none.

### The three regimes — script A and script B are not the same empty

An earlier draft of this section read as two states, signal and no-signal. It is
three, and conflating the middle one with either neighbour is how an axis comes
to look broken.

An earlier draft of this table had three regimes. Running the rule over all 53
corpus fixtures split one of them, and the split matters:

| regime | corpus | what the derivation knows | `dayCount` |
|---|---|---|---|
| **1 · boundaries found** | **31 of 50 parsed** | the page settles at least one transition | `n` ≥ 2 |
| **2 · one day, unexposed** | **9 of 50** | times present, no flip, and **no ambiguous transition either** | `1` |
| **3 · one day, EXPOSED** | **4 of 50** | times present, no flip, but **`NIGHT -> NIGHT` inside it** | `1`, and it is a claim |
| **4 · no signal at all** | **6 of 50** | the page never states a time | `null` |

The three parse failures are **outside every count above**: `zeroCandidates` is
incremented after the `continue` that records a failed parse, so 31 + 9 + 4 + 6
= 50, and the fixtures that never parsed are reported on their own line. An
earlier version printed these rates against a denominator of 53 — the set of
files, not the set measured — which is the denominator rule broken in the one
place it was written down. Fixed, and the fixed output is in §2's scripts.

### Why regime 3 is not regime 2

Both emit `1`. Only one of them is safe.

```
pdf-dual-dialogue.pdf        2 of 2 headings   days 1  undecidable 1   all NIGHT
text-more-at-cue-margin.txt  2 of 2 headings   days 1  undecidable 1   all NIGHT
text-short-excerpt.txt       2 of 2 headings   days 1  undecidable 1   all NIGHT
text-int-ext-variants.txt    6 of 6 headings   days 1  undecidable 1   mixed DAWN/DAY/DUSK/NIGHT
```

Two consecutive `NIGHT` scenes are **either the same night or two different
nights**, and the page does not say which. Emitting `1 story day` over them
asserts the first reading. That is the same confident falsehood (a) refuses at
document scale, only smaller — and smaller is not safer, because it is less
likely to be noticed.

The nine in regime 2 are different. `text-flashback.txt` is all `DAY`;
`pdf-numbered.pdf` is `DAY` then `NIGHT` and stops. A day running into its own
evening is one day, and no transition in those documents could have hidden a
boundary. `1` is not a claim there; it is the answer.

**The consumer that gets misled is §5's continuity check.** Under regime 2 it
can say *same day, same costume* across the whole document and be right. Under
regime 3 it would say the same thing across a transition that may well be a
night — so a legitimate change of costume the morning after would be reported
as a same-day contradiction. That is a wrong finding presented as a check
result, which is worse than no check.

So regime 3 emits `1` **with its exposure attached** — the `undecidable` count
travels with the day and the continuity check marks any finding that spans one
of those transitions as resting on an undecided boundary. It does not suppress
the finding: the answer is still true-but-partial, and §5 is still worth
running.

### Exposure belongs to a DAY, not to a script

A script-level flag is wrong on the first fixture that has both. `pdf-standard.pdf`
is regime 1 with five days and one open transition:

```
pdf-standard.pdf     regime 1  days  5  exposed 1   d1:a d2:o d3:o d4:o+1 d5:o
```

One day is exposed and **four are not**. A document-level count cannot say
which, so a consumer using it would mark all five — a claim about four days the
page fully settles. So `openTransitions` hangs off the day containing it, and
the document total exists for reporting only, documented as unable to answer
"which day".

### The corpus, re-reported per day

```
parsed 50 of 53 fixtures
regimes: 1=31  2=9  3=4  4=6   (sum 50)
candidate days across the corpus      94
days carrying >=1 open transition     26 of 94
fixtures containing an exposed day    26 of 50
```

**26 of 94 days is the size of the problem** — not "4 fixtures", which was the
regime-3 count and which understated it by a factor of six. Regime 3 is only
the case where the *whole script* is one exposed day; exposure is far more
common **inside** multi-day scripts, and it was invisible while the count was
per file.

**The two 26s are independent, and it was worth checking.** They come from
different expressions — one a sum over days, the other a count of files — and
they coincide only because of the distribution:

```
exposed days per affected fixture:
  1 exposed day(s): 26 fixture(s)

exposedDaysTotal  (sum over days)     26
affected.length   (count of fixtures) 26
max exposed days in any fixture       1
```

No fixture has two. So it is a coincidence of this corpus, not one variable
printed twice, and not an identity — the moment a fixture carries two exposed
days the numbers separate. Worth stating because two equal numbers side by side
are exactly the shape a copy-paste error takes, and "they happen to be equal"
is not something a reader should have to take on trust.

### §5's two speech acts — a finding and a question are different

**§5 is not built. This is the spec it must satisfy when it is.**

Same underlying data — one character, one story day, two different costumes —
means two different things depending on the transition it spans:

| the day's state | what the same data is | what the surface says |
|---|---|---|
| **settled** (`openTransitions === 0`) | a **finding** | *"MARIA wears two costumes on day 3 and nothing in the script describes a change."* |
| **exposed** (`openTransitions > 0`) | a **question** | *"Day 3 contains a night the script does not resolve. Are these one day or two?"* |

The difference is who is being told what. A **finding** asserts the breakdown
disagrees with itself and asks to be corrected. A **question** asserts nothing:
it says the page left something open and offers the designer the two operations
that can answer it — `story_day_start` to split the day, or
`story_day_examined` to record that no night passed.

**Not `story_day_continue`.** At an open transition the rule proposes no
candidate, so there is nothing for `continue` to suppress and writing one would
change nothing observable. That is §8A(a), and it is the reason migration 0057
exists.

**An open transition is never reported as a contradiction.** Doing so would
manufacture a wrong finding out of a genuine ambiguity, and on this corpus it
would do so for 26 of 94 days — a report a supervisor would stop reading.

**Which surface asks:** the continuity report, inline, at the day it concerns.
Not a separate queue: the question exists because of that day's data and is
answerable only while looking at it. The §8 column header carries the same
count so the exposure is visible before the report is opened, but the header
states and the report asks.

### And regimes 2–4 are three different "no boundary"s

A designer told only *"no boundary"* cannot act. Told which regime, they can:
regime 3 is a question for them to answer, regime 4 is a property of the
document that no judgement will change, and regime 2 needs nothing from them at
all.

### Where the empty state lives, given there is no day chip to hang it on

This is the hole (a) and (c) left between them: (a) says regime 3 emits no story
days, (c) says the heading fraction appears wherever a story day appears, and
together they render **nothing at all**.

**The notice belongs on the scene view's story-day column header — the surface
that exists whether or not any day does.** A column that is present and empty
with a header explaining why is a different object from a column that is absent,
and it is the only place guaranteed to render in all three regimes.

**BUILT.** `apps/web/components/StoryDayHeader.tsx`, rendered in the scene
view's `sheet-bar`. Four regimes, four strings, screenshotted in
`apps/web/tests/story-day-header.spec.ts`:

```
1  5 days · 4 from observed boundaries, 1 assumed · 1 with an open transition · 15 of 15 timed
2  1 day, assumed · nothing in the script divides it · 6 of 6 timed
3  1 day, assumed · the script leaves 1 transition open · 2 of 2 timed
4  no days · too few times to divide the script · 0 of 5 timed
```

**Regime 1 carries an exposure clause the other three do not**, and it is the
reason exposure is modelled per day: 26 of 94 candidate days across the corpus
have an open transition inside them, against the 4 fixtures that are wholly one
exposed day. A header that reported exposure only in regime 3 would understate
it six-fold.

**Nothing is styled as an error, in any regime.** No warn colour, no icon; the
no-signal string reads in the same muted tone as the scene count beside it,
because it is the same kind of statement. `no days · too few times to divide the
script` describes the SCREENPLAY. An earlier draft read `not derivable`, which
describes the tool and invites a reader to think it failed.

The **continuity report** of §5 carries the same line in the same words, because
it is the other surface where a reader would otherwise conclude the check ran
and found nothing. It says instead that the check **did not run**, and why.

### Telling "renders nothing" apart from "is broken", without reading the code

An axis that renders nothing and explains nothing is indistinguishable from one
that is broken, and a designer has no way into the source to find out. Three
things make the difference visible on the screen itself:

1. **The empty state names its own cause and cites a number.** `not derivable ·
   18 of 112 headings carried a time` could not be produced by a broken
   derivation — a crash renders no number, and a derivation that silently
   returned nothing has no fraction to print. **The presence of the denominator
   is the evidence that the code ran.**
2. **Regime 3 is a stated outcome, not an absence.** The column renders, the
   header renders, the sentence renders. Nothing about the screen is missing;
   one specific thing is reported as underivable.
3. **A failed read never renders as a finding** — the rule the rest of this
   product already follows. If the derivation itself errors, the surface says
   *the story-day derivation failed to run*, which is a third message distinct
   from both "7 candidates" and "not derivable". Three outcomes, three
   sentences, none of them silence.

### a) Zero boundaries emits NO story days, not one

The two candidate behaviours are not symmetrical.

**One story day covering every scene is a confident falsehood.** It asserts that
all 112 scenes happen on the same day — a claim the page never makes, and one
with teeth: §5's continuity check would then read every legitimate costume
change in the film as a same-day contradiction and report a wall of findings,
each of them wrong, all of them derived from a day boundary nobody observed. The
one thing this product must never do is present a derivation as a fact and then
reason confidently from it.

**No story days at all is a true but partial answer.** Nothing is known about
day boundaries in this document, which is exactly the case, and the surfaces
that depend on story day simply have nothing to show.

The repo's own rule decides it:

> THROW WHEN CONTINUING PRODUCES A CONFIDENT FALSEHOOD. COUNT WHEN CONTINUING
> PRODUCES A TRUE BUT PARTIAL ANSWER.

So: **count.** Not a throw — a screenplay without times on its headings is a
legitimate document and refusing to break it down would take a working product
away over an optional axis. The derivation emits zero story days and **a count
of what it examined and what it could not decide**, and that count goes on the
interface rather than into a log, because the caller is what decides whether the
answer meant anything.

**`no story days` and `one story day` must be distinguishable everywhere.** They
are different facts — "the script never said" against "the parser read the
script and found one day" — and collapsing them is the same defect as rendering
a failed read as an empty result. On script B the honest output is the first;
on a genuine single-day short film it would be the second.

**When there are no story days, §5 does not run.** A continuity check over an
absent axis produces either nothing or nonsense, and the screen says the check
did not run and why, rather than showing a clean report that was never
performed.

### b) An observed boundary and an assumed continuation are different objects

`specified` versus `chosen` does not have a slot for this, and forcing it into
one would be wrong in both directions. Three states, and only the third is a
decision.

**Scope settled from the data, in `docs/specified-vs-chosen.md` §12: `assumed`
is story-day-specific and does not become a shared enum.** Every other third
state in this repo answers *who produced a value* — `scene_characters.source`
is 304 of 304 `parser`, `garment_choices.chosen_source` is 133 `proposed`
against 4 `user_edited`, `mood_declined` is a model's refusal. `assumed`
answers the opposite question: nothing produced it. Nothing in the existing
`specified`/`chosen` surfaces gains a third branch, enumerated there.

| state | what it is | who is responsible |
|---|---|---|
| **observed** | a night flip or a stated jump is on the page | the evidence is the writer's; the *inference* that it starts a day is ours |
| **assumed** | the day continues because nothing contradicted it | nobody — this is an absence of evidence |
| **asserted** | a person said so (§7) | the user |

`assumed` is the one that matters here, and it is **not** `chosen`: nobody chose
it. It is the default that fills the gap between observations, and on script A
it covers the **17 `NIGHT -> NIGHT` transitions** the rule cannot decide — nearly
three times the **6** it can.

**The UI distinguishes them explicitly.** A scene inside an assumed continuation
carries a visible unexamined mark; a boundary the derivation observed carries
the transition that produced it (`NIGHT -> DAY`), so a reader can check the claim
against the heading. An assumed continuation shows what it is: *no evidence
either way — the page does not say whether a night passed here.*

**Regimes 2 and 3 do not need a fourth term, and the reason is a clean rule:**

> **A story day is `observed` only if it BEGINS at an observed boundary.
> Otherwise it is `assumed`. Day one is therefore always `assumed`.**

Nothing observed the start of the first day — the document simply began. So the
single day that regimes 2 and 3 emit is `assumed`, exactly as §12 defines it: it
exists because nothing contradicted it. Regime 1's day *two* onwards are
`observed`; its day one is not.

What separates regimes 2 and 3 is not provenance but **exposure**: how many
transitions the assumption survived without being tested. Regime 2's assumption
faced no ambiguous transition at all; regime 3's spans one or more. That is
already a number the derivation produces — `undecidable` — so it travels with
the day rather than becoming a fourth word for the same thing.

**An assumed continuation is never rendered or exported as though the script
stated it.** Not on screen, not in a print view, not in any export. The
distinction has to survive leaving the product, because the moment "day 3"
appears on a page with no provenance beside it, a costume department will plan
against it. This is the same rule that keeps a chosen `oxblood` from reading as
the writer's word, and it is load-bearing for the same reason.

### c) The number that says whether to trust the proposal

**How many of this script's headings carried a time at all**, printed as a
fraction of the scene count, beside the story-day count wherever it appears:

| | headings with a time | resolved | proposable boundaries |
|---|---|---|---|
| script A | 83 of 84 | 83 | 6 |
| script B | **18 of 112** | 6 | ~0 |

That fraction, and not the story-day count, is what separates *"the parser read
the script and found one day"* from *"the script never said."* A designer
looking at `1 story day` learns nothing; a designer looking at `1 day, assumed ·
18 of 112 timed` knows immediately not to trust it, and knows why.

**Where it appears today: the story-day column header, and nowhere else.**

> ⚠ **This was written as "wherever a story day appears, including exports", and
> that claim was VACUOUSLY TRUE — satisfied only because no export carries a
> story day.** A claim true because its subject is empty reads as verified to
> whoever checks it next, which is worse than an unmet obligation, because it
> looks discharged.

Restated as an **obligation on future work**, with addresses so it can be
checked:

| export path | carries a story day today? | obligation |
|---|---|---|
| `apps/web/components/MeasurementSpecEditor.tsx:1556` — Export JSON | no | if it ever does, it carries the fraction |
| `apps/web/components/MeasurementSpecEditor.tsx:1567` — Export CSV | no | same |
| `apps/web/app/measurements/specs/[id]/print/page.tsx` | no | same |
| `apps/web/app/globals.css:1402` — `@media print` | no | same |

All four are **measurement-spec** surfaces; none references a scene or a time.
So the rule to satisfy is not "the number is in the exports" — it is:

> **No surface may render or export a story day without the heading fraction
> beside it.** The day it becomes possible to violate that, it must be a test,
> not a sentence in this document.

### d) A rate is never printed without its denominator

Any acceptance or agreement figure this feature produces — how many proposed
boundaries a user kept, how often the derivation agreed with a correction —
**is printed with its denominator, always**:

```
4 of 6 candidates accepted          not  67%
0 of 0 candidates      n/a (0 candidates)     not  100%, and not 0%
```

**Zero boundaries accepted out of zero proposed is not 100%.** It is not a rate
at all, and rendering it as one would make script B — the document where the
derivation knows the least — display the most reassuring possible number. A
percentage over an empty denominator is the purest form of the failure this
whole section is about: a confident figure standing where there is no
information.

The constraint is on the figure, not the caller: **the formatter refuses a
percentage when the denominator is zero and emits `n/a (0 candidates)`**, so a
future surface cannot reintroduce it by computing the ratio itself.

---

## 8A · The two questions the correction flow had to answer first

**Both are answered and both are built.** The decisions are recorded here
because the reasoning is the load-bearing part, not the code.

### a) The two kinds, and the act they cannot express

Migration 0056 adds:

| kind | records |
|---|---|
| `story_day_start` | a story day **begins** at this scene, whatever the derivation said |
| `story_day_continue` | a story day does **not** begin here, suppressing a candidate the rule proposed |

**A designer cannot record "I looked at this open transition and it is ONE
night."** And that act is a real correction: it moves a day from *exposed* to
*settled* without changing the day count.

`story_day_continue` cannot carry it. It is defined as suppressing a
**candidate**, and at a `NIGHT -> NIGHT` transition the rule proposes no
candidate — so writing one there would be a no-op that changes nothing
observable. Overloading it would be worse: at a proposed boundary it would mean
*"the rule is wrong"*, at an open transition *"the rule is right and I checked"*.
Those are opposite facts about the derivation, and a log that cannot tell them
apart cannot report either.

Note the asymmetry — the *other* resolution is already expressible. If the
designer decides the two night scenes are two different nights, that IS a
boundary, and `story_day_start` says so. Only the confirming half is missing.

**So a third kind was needed, and migration 0057 adds it:**

| kind | there is a boundary | a candidate existed | records |
|---|---|---|---|
| `story_day_start` | **yes** | either | a story day **begins** here, whatever the derivation said |
| `story_day_continue` | no | **yes** | no boundary here, contradicting a proposal — **the rule is wrong** |
| `story_day_examined` | no | **no** | no boundary here and no proposal existed — **the rule was silent and a person filled the silence** |

Kinds 2 and 3 differ by **whether a candidate existed**, and nothing else.
Overloading one of them would make a single kind mean *"the rule is wrong"* at a
proposed boundary and *"the rule is right and I checked"* at an open transition
— opposite facts about the derivation, and a log that cannot tell them apart
cannot report either.

Without the third, §5 asks the same question forever and **26 of 94 never
shrinks** — the designer answers, nothing records the answer, and the next
report asks again. That is worse than not asking.

**Why `examined` and not a verb like its two siblings.** Every other kind in the
table is a base-form verb — merge, add, tag, untag, `costume_split`,
`choose_garment` — and `story_day_start` / `story_day_continue` read the same
way: they describe what the STORY DAY does. Under that convention the third kind
would have to be named for the story day *continuing*, which is what
`story_day_continue` already says. The two would be synonyms. The one thing that
separates them — whether the rule had proposed anything — is a fact about the
**act**, not about the story, so the name records the act.

**It is 0057, not an edit to 0056.** `0056` was already applied, and the
migration ledger keys on the FILE NAME: an edited `0056` would never re-run, so
a database that already had it would silently lack the third kind, and
`migration-drift` would not catch that because drift compares names and not
content. A migration that has been applied anywhere is immutable in practice
whatever the intent was. 0057 recreates both CHECKs — a CHECK cannot gain a
permitted value in place, and a constraint naming its governed kinds by hand
does not govern a kind added after it was written.

`packages/db/test/constraints.test.ts` watches it reject: an unauthored
`story_day_examined`, one carrying a row uuid, and a fourth kind nobody
declared. Asserting the constraint EXISTS would pass against all three.

### b) What a re-parse does to a correction

**Case 1 — the rule catches up.** A correction is written at scene X; the script
is revised; the rule now proposes a boundary at X on its own.

The operation **stays**. The log is append-only and nothing rewrites history;
deleting it would erase the record that a person made the call before the parser
could, which is the more interesting fact of the two.

The day is **both**, and `chosen` wins for provenance: a person asserted it and
the assertion is still true. But the agreement is information and must be shown
— *"you split this day; the derivation now proposes the same boundary
independently"*. That tells a designer the revision improved the input, which is
the kind of thing nobody discovers from a silent match. The correction is
**redundant, not wrong**, and never silently dropped.

**Case 2 — the scene is gone.** A correction at scene X; a re-parse; scene X no
longer exists. The log is append-only and fingerprint-keyed, so the operation
survives, pointing at a fingerprint no current scene has.

Of the three outcomes — dropped, orphaned and shown, orphaned and hidden —
**an operation that silently stops applying is the worst**, and it is not
hypothetical: it is `costume_looks.scene_keys` exactly, where 0 of 304 keys
resolved after one re-parse and *nothing failed*. The correct answer is
**orphaned and SHOWN**, marked unresolvable and surfaced with the key it points
at — the same `u:<old value>` discipline the repo already applies elsewhere:
*"Where a value genuinely cannot be resolved, mark it rather than dropping it."*

**How it is built: COLLECT, DO NOT APPLY.** This was thought to require changing
the replay's semantics. It does not, and the distinction is the whole answer.

`apps/api/src/breakdown/tags.ts` still declines to apply an operation whose
scene no longer resolves:

```ts
if (scene === undefined) continue;
```

That is **correct and unchanged**. A stale operation must not be attached to
whatever scene happens to be nearby; there is no positional fallback anywhere in
this codebase for exactly that reason. What was missing was never the decline —
it was that **nothing recorded the decline had happened**.

So `apps/api/src/breakdown/orphans.ts` walks the same log with the same
resolution and returns what did not land. The applied output of every replay is
byte-identical with that file present and with it deleted, and the check that
proves it is that **every existing replay test passes with no modification** —
36 files, 517 tests in `apps/api`, none touched.

**Uniform across all four kinds, and story day is not special.** The kinds whose
replay declines in silence are `tag`, `untag`, `costume_split` and
`costume_join`; story day joins them on the same terms. `merge`, `add` and
`approve` are deliberately excluded — they already report `scene_not_found` as a
conflict on the breakdown, and a second surface would double-count the same
loss. Every kind is classified into exactly one of three groups and a test
asserts the three partition `OPERATION_KINDS`, so a new kind cannot be added
without somebody deciding whether it names a scene.

**The preview ENUMERATES rather than counting.**
`apps/api/src/reparse-preview.ts` gained `operationsLosingTheirScene`: which
operations, at which scenes, saying what. `attached.operations` was already a
count and a count is the wrong instrument — a designer deciding whether to
accept a re-parse cannot act on "3", because the answer differs completely
between three stale tags on a cut scene and one story-day boundary somebody
spent an afternoon establishing. It is computed against the breakdown the
re-parse WOULD produce (parse + replayed log), not the bare parse, or a
correction keyed on a merged scene would be reported lost when the replay
recreates it.

**Where an already-committed orphan is visible after the fact.** Stated
precisely, because the answer is not uniform:

| kind | before the re-parse | after it |
|---|---|---|
| story day | `GET /v1/scripts/:id/reparse/preview` | **`GET /v1/scripts/:id/story-day` → `orphaned`, rendered in the Scene Studio header** |
| `tag` / `untag` | same preview | **nowhere yet** |
| `costume_split` / `costume_join` | same preview | **nowhere yet** |

The collector is uniform; the SURFACES are not, and pretending otherwise would
be the more comfortable half of a true sentence. Story day has one because item
4 built it. The other four kinds have the preview and nothing afterwards — which
is better than when this section was written, when they had neither, and is not
finished. Building those two surfaces is its own piece of work with its own
design questions (a tag list already renders per scene; a costume boundary does
not), and doing it inside a story-day change would be the kind of quiet scope
creep this file exists to argue against.

> **DEBT — UNEVEN ORPHAN SURFACES.** Story day renders orphaned corrections in
> the Scene Studio header; `tag`, `untag`, `costume_split` and `costume_join`
> render theirs nowhere. **The danger is the inference, not the gap**: a designer
> who watches a story-day correction come back as "no longer points at a scene
> in this draft" learns that this product tells you when your work stops
> applying — and is then wrong about the other four, silently, in exactly the
> situation where the loss matters. A partial surface teaches a general lesson.
> The two addresses are `apps/api/src/breakdown/tags.ts` (tag / untag) and
> `apps/api/src/budget/service.ts` → `userBoundaries` (costume_split /
> costume_join); both already resolve through `orphanedOperations`, so the data
> exists and only the rendering does not. Until it is paid, do not describe
> orphan reporting as a property of the operation log — it is a property of one
> axis of it.

---

## 9 · Migrations

**Two, and neither stores anything derived.** The earliest draft of this section
said *none*, on the reasoning below — which still holds for everything it
covered. What it missed is that `breakdown_operations.kind` is a fixed CHECK, so
a new operation kind cannot be written without widening it.

**Migration 0057** adds the third kind, `story_day_examined`, and recreates both
CHECKs so each covers it. It is a separate file rather than an edit to 0056
because 0056 was already applied and the ledger keys on the file name — see
§8A(a). Nothing has ever written a story-day row, so there is no existing data
either constraint could now refuse.

**Migration 0056** does exactly this and no more:

- `breakdown_operations_kind_valid` gains `story_day_start` and
  `story_day_continue`. Additive: the ten existing kinds are unchanged.
- `breakdown_operations_story_day_is_authored_and_keyed` is new. A story-day
  operation must name its author — `created_by` is nullable on this table and
  legitimately so for a backfilled `merge`, but a correction that exists only
  because a person overruled the derivation cannot have no person — and must
  address its scene by a derived key.
- Nothing is dropped, deleted or backfilled. No new table, no new column.

The NULL case is decided first in every arm, because a CHECK is satisfied by
UNKNOWN as well as TRUE. `body ->> 'sceneKey'` returns NULL when the key is
absent and `NULL ~ '...'` is UNKNOWN — the 0039 hole verbatim — so
`IS NOT NULL` is tested before the pattern, and the permitted case (a kind this
does not govern) is its own leading arm rather than something the others fall
through to. Nine tests in `packages/db/test/constraints.test.ts` watch it: three
accepts and six refusals, each naming the constraint that refused. Every one
INSERTS the row the constraint exists to refuse — querying `pg_constraint` and
finding it would pass against a constraint that never fires, which is the lesson
three CHECK holes taught.

**And the original reasoning, which is unchanged:**

- Story day is **derived** from `scenes.time_of_day`, which exists and is
  populated.
- Corrections live in `breakdown_operations`, which exists, is append-only, and
  already carries kinds it did not ship with.
- Nothing new is stored per scene. A `story_day` column would be a second copy
  of a derived value and would go stale on the next re-parse — the mistake
  `costume_looks.scene_keys` already paid for.

The only schema-adjacent change is the operation `kind` vocabulary, and
`breakdown_operations` was built for that.

---

## 10 · What is asserted when this is built

- **The derivation never proposes a boundary the page does not support.** The
  `NIGHT -> NIGHT` transitions are counted and reported as unexamined, not
  absorbed.
- **A document with no times reports that**, with the count, rather than
  rendering one story day.
- **No LLM call exists on this path.** Asserted the way the extraction's
  inability to create a condition state is asserted: by a test that fails if the
  module is ever imported from here.
- **A correction survives a re-parse**, proved against a real re-parse rather
  than asserted.
- **No existing budget figure moves.** Captured before and after and compared,
  the same assertion condition state carries.
- **The candidate count on script A is 6**, and a change to the rule that moves
  it says so in the same commit.

---

## 11 · What this does not include

- **Assigning story days to a shooting schedule.** That is scheduling, not
  breakdown.
- **Day/night counts for budgeting.** A real production figure, and it needs the
  schedule above.
- **Deriving `time_break` from story day.** §4 — a real question, deliberately
  deferred, because it would move every existing costume boundary.
- **Any model involvement whatsoever.** §1.
