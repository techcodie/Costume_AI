# Story day

**Status: SPEC. Nothing here is built.**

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

This is the whole point and nothing else in the product can produce it.

> **Same story day, same costume, unless a change is described.**

Once every scene carries a story day, the check is a set operation over data
that already exists:

- For each (character, story day), collect the costumes the derivation assigned.
- **More than one costume on one story day, with no `wardrobe_line` between
  them, is a finding.** Either the span was split where it should not have been,
  or the script describes a change nobody recorded.
- The finding names the scenes and the two costumes. It **does not merge them** —
  same rule as every other derived boundary here.

That is a report a supervisor can act on and cannot get from scene order,
because scene order is not story order.

The inverse is also available and is the cheaper win: **one costume spanning
several story days** is normal and expected; **one costume spanning a story day
boundary the user has just corrected** is the thing to re-examine.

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
decision:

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
looking at `1 story day` learns nothing; a designer looking at `1 story day ·
18 of 112 headings carried a time` knows immediately not to trust it, and knows
why.

It appears **wherever a story day is shown** — the scene view, the continuity
report, and any export — for the reason §2 exists at all: a derivation covering
a minority of the question has to say so at the point of use, not in a
document.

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

## 9 · Migration

**None.** Confirmed:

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
