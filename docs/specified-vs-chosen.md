# Specified vs chosen — a spec, not an implementation

**Status: proposal. No code exists. Read this before any is written.**

---

## 1 · The problem, stated exactly

The founding rule of the image path is that a prompt may add craft and never
attributes. It is enforced mechanically: `apps/api/test/prompt-invents-nothing.test.ts`
renders the bare template with no garments and asserts that not one of the 232
words in the closed lexicon appears in it. Every attribute word that can reach
any prompt therefore came from a garment's own text.

**That rule is intact and it does not solve the problem it was written for.**

It stops the PROMPT inventing an attribute. It cannot stop the IMAGE showing
one, because a shirt cannot be rendered without a colour. Say nothing about
colour and the renderer picks one — silently, differently each time, and with
no record anywhere that a choice was made.

Three consequences, all of them live today:

1. **The two scopes disagree.** The per-garment image of a coat and the same
   coat on the whole-costume plate are two different documents sent to the
   renderer, so they come back different colours. A costume department looking
   at both is looking at two coats.
2. **Every regeneration disagrees again.** There is no reason for the second
   render of the same prompt to match the first.
3. **Nothing on screen says which parts were chosen.** The caption names a
   count of renderer-chosen elements; it cannot name WHICH, because nobody
   recorded them.

**Seeds do not fix this.** Seed locking needs a stable prompt, and the
per-garment and whole-costume prompts are two different documents by
construction. A seed makes one prompt reproducible; it says nothing about two.
The method that works across different prompts is a **locked attribute block**:
written once, stored, and reused verbatim in both.

---

## 2 · The two fields

Every garment carries two attribute sets. They are different KINDS of claim and
the whole design turns on never letting them merge.

| | `specified` | `chosen` |
|---|---|---|
| **Source** | the script | a design decision |
| **Authority** | the writer | us |
| **Mutable** | never | yes, by the designer |
| **Absent means** | the script said nothing — a fact | not yet proposed |
| **On screen** | stated plainly | **labelled a choice, every time** |
| **Exists today** | yes, `specifiedAttributes()` | no |

`specified` is unchanged by this proposal. It is derived from the garment's own
item text by a pure function against a closed lexicon, it has no write path, and
it must not acquire one. Its emptiness is the common case — eleven of twenty
garments in the spike carry no specified attribute — and that emptiness is a
fact about the script, not a gap to be filled.

`chosen` is new. It is what we decided, in the absence of instruction.

### 2.1 · Proposed in TEXT, never read back from an image

`chosen` is written as words before any image exists, and it is never derived
from a generated image afterwards.

This is the load-bearing constraint and it is worth being blunt about why. The
alternative — render first, then describe what came back — reverses the
direction of authority: the picture would become the record, and the record
would become a caption on it. Every failure this repo has already found in the
image path is a version of that reversal. An image cannot decline to assert; it
cannot say "the script did not specify a colour"; it can only show one. A
description read off it is therefore indistinguishable from a description of
the script, and once written down nothing marks which it was.

**The record governs the picture. The picture never governs the record.**

### 2.2 · One block, both scopes

Every prompt — per-garment and whole-costume — is built from
`specified + chosen` for the garments it names, and the block is byte-identical
in both. That is what makes the coat on the plate the same coat as the coat on
its own.

It is also the mechanism that makes regeneration stable without seeds: the same
stored block produces the same description, so the second render is asked for
the same thing as the first. Not identical output — no prompt guarantees that —
but the same garment rather than a different one.

---

## 3 · What the lexicon test becomes

Today: *every attribute word in a prompt appears in some garment's item text.*

Widened naively to *specified **or** chosen*, it becomes: *every attribute word
in a prompt appears in `specified` or in `chosen`* — which, since we write
`chosen` ourselves, is nearly vacuous. The test would still pass, still look
like the founding rule, and assert almost nothing. **A widened test that keeps
its old name is worse than a deleted one.**

So it splits into three, and the third is the one that carries the rule.

**Test A — the template still invents nothing.** Unchanged, and it must not be
touched. Render the bare template with no garments and no attribute block; not
one lexicon word may appear. This remains the strong mechanical form.

**Test B — the prompt's attribute words are exactly the union.** Every lexicon
word in a built prompt appears in that garment's `specified` or `chosen`. Weak
on its own, and honestly labelled as such in its own comment: it is a
containment check, not a provenance check.

**Test C — `chosen` is never presented as `specified`.** This is the one that
inherits the founding rule, and it asserts on OUTPUT SURFACES rather than on
the prompt:

- **The API.** The two sets are separate keys in the response, always. Never a
  merged `attributes` array. A test walks every route that returns a garment
  and fails if any response has a key holding both. The failure mode this
  prevents is a convenience field added later "so the UI doesn't have to
  concatenate" — which is precisely how the merge happens, six months on, in a
  commit that reads as tidying.
- **The screen.** Every rendered `chosen` value carries a visible marker in the
  same element, and the e2e asserts that a page showing a `chosen` value also
  shows its label. Not a legend elsewhere on the page — a legend is a promise
  about a screenshot nobody takes with them.
- **Export.** Any CSV, PDF or clipboard output distinguishes them, and if a
  format genuinely cannot carry the distinction, it carries only `specified`.
  A costume breakdown handed to a supplier is the surface where this matters
  most and the only one where the distinction can be silently lost by a format
  choice.
- **The prompt itself.** The two are introduced by different sentences, and the
  `chosen` sentence says the choice was ours. This is not for the renderer's
  benefit — it is so that the stored prompt, which is the only record of what
  was asked, still distinguishes them when read back in a year.

Test C is where the founding rule now lives. Its comment should say so, and
should say what it replaced, because a future reader will otherwise see A and B
and conclude the rule was weakened.

---

## 4 · How this interacts with Part 2 — entries that are not one garment

Measured this turn over 1045 current entries:

```
disjunction     106      ("X or Y", "cap/hat")
collective       35      ("undergarments", "sweat clothes", "eyewear")
hedge            11      ("as needed", "not specified in script", "optional")
conjunction       5      (genuine "and" joins, after discounting hyphenates)
                ----
at least one    133      12.7% of all entries
```

**An entry that does not denote one garment cannot hold one coherent attribute
set.** "tights or leggings" has no single colour, because there is no single
object. Proposing one produces a record that reads as a decision about a
garment nobody has decided on, and the plate then renders whichever half the
model preferred while the record claims both.

This is not a reason to fix the entries first. It is a reason for `chosen` to
have a fourth state.

**A garment whose entry is not one object gets `chosen = not applicable`, with
the reason recorded.** Not null — null means "not yet proposed", and the two
must not be confused, for the same reason `mood_declined` is deliberately
distinct from "not analysed". A garment in this state:

- is proposed nothing, and costs nothing to propose;
- renders on screen as **"this entry names more than one garment — no attribute
  can apply until it is one"**, which is a finding a designer can act on;
- is what makes the 12.7% visible as work rather than as silently degraded
  output.

The classifier that assigns this state is **not** part of this spec. Deciding
whether `cigarette (prop)` is wardrobe is a breakdown convention with
production-specific boundaries, and this codebase does not guess at those. What
is in scope is the STATE and its honest rendering; what fills it is a separate
decision that needs its own measurement.

**Consequence for sequencing:** the entry strings are going to change. That is
why `aggregationKey`'s fallback bug — `purse or clutch` keying as `clutch`
because neither noun is in `GARMENT_NOUNS`, so it falls through to a rule that
takes the last word of the whole string and inverts the first-alternative
convention — should be fixed AFTER the strings, not before. Fixing a key that
reads strings that are about to change is work done twice and moves the support
counts twice.

---

## 5 · The existing garments with no `chosen`

Every garment in the database, today. 1045 entries across 91 costumes.

**Lazy on first render, not batch.** Three reasons, in order of weight:

1. **Batch spends on garments nobody will ever image.** Eight plates have been
   generated in the product's life. Proposing attributes for 1045 entries to
   serve those is spending on the 99%.
2. **`chosen` is a design decision, and design decisions made in advance of
   being needed are made without the context that would make them good.** A
   batch run produces 1045 unreviewed choices that then look authoritative
   because they are stored.
3. **A batch is one moment.** The prompt, the model and the lexicon will all
   change; a batch bakes one version of all three into every row at once, and
   nothing marks which rows were written when.

**What an unset garment does meanwhile:** nothing, visibly. It renders as
**"no attributes chosen yet"** — the same register as `specified`'s "nothing",
because both are honest statements rather than gaps. A garment with unset
`chosen` **can still be imaged**; the prompt simply carries no attribute block
for it, which is exactly today's behaviour. Nothing regresses while the field
fills in.

The proposal fires when a user first opens the workspace for a costume, not
when they click generate — so the text is on screen and editable BEFORE any
money is spent on a picture of it. A choice a designer sees only after paying
for the image is a choice they were not offered.

---

## 6 · Where the designer edits, and provenance

**Reuse the prompt-editor pattern exactly. Do not invent a second.**

That pattern already exists and is already tested: `costume_images.prompt_source`
is `generated | user_edited`, the edited text is what goes to the provider AND
what is stored, and the screen says *"This prompt was edited by hand. The
costume record above does not describe this image."*

`chosen` takes the same shape:

- **`chosen_source`: `proposed | user_edited`.** Same vocabulary, same meaning,
  same iff-style constraint tying it to the presence of `chosen`.
- **An edited choice outranks a proposed one and is never silently replaced.**
  Re-proposing over a `user_edited` value requires the user to say so, and the
  screen says which they are looking at. The failure this prevents is a
  background re-proposal quietly discarding a designer's decision, which would
  be indistinguishable from the model having agreed with them.
- **Editing is in the costume workspace, on the garment row**, beside
  `specified` and visibly subordinate to it — the two columns adjacent, one
  labelled as the script's and one as ours. Not in the prompt editor: the
  prompt is downstream of the record, and editing a record through a document
  built from it is how they come apart.
- **Clearing a `chosen` value returns it to unset**, not to empty. "The
  designer removed the colour" and "nobody has proposed one" are different
  states and the schema must hold both.

`specified` gets no editor. If the script's attributes are wrong, the
extraction is wrong, and the fix is upstream.

---

## 7 · What it costs to propose for the full set

**Projected from token arithmetic, not measured. No attribute proposal has ever
been run.** The two anchors below are real: the price table and the observed
output volume of the look extraction.

Measured, this turn, over 91 current looks:

```
looks   91      input 1,219,830 tok    output 104,722 tok    $0.0639 total
                                       1,151 output tok per look, across 5 draws
```

`gpt-5-nano` is `$0.05 / 1M` input and `$0.40 / 1M` output.

**One call per costume, not per garment**, because the garment list is the
input either way and 1045 calls would pay the instruction cost 1045 times.

**One draw, not five.** The look extraction takes five draws because it is
MEASURING something — support across draws is evidence about what the script
says. A `chosen` attribute is a DECISION, and five draws of "what colour should
this coat be" returns five different colours with no sense in which agreement
among them means anything. Consensus is a tool for facts. This is not a fact.

**The input is the garment list and its `specified` set — not the span text.**
Feeding the scenes would let the model read attributes off the script, which is
`specified`'s job, done deterministically, and blurring that boundary is the
one thing this whole design exists to prevent. It also happens to be what makes
this cheap: the look extraction's 13,405 input tokens per look are almost
entirely span text, and none of it is needed here.

| | input tok | output tok | per costume | × 91 |
|---|---:|---:|---:|---:|
| low | 600 | 250 | $0.000130 | **$0.012** |
| high | 900 | 600 | $0.000285 | **$0.026** |

**Under $0.03 for every costume in both scripts.** For comparison, the eight
whole-costume plates already generated cost $0.0670 — so proposing attributes
for all 91 costumes is roughly a third of what has already been spent imaging
eight of them.

Lazy proposal means this total is never actually spent; it is the ceiling if
every costume were opened.

---

## 8 · What is deliberately NOT in this spec

- **The classifier for §4's fourth state.** Needs its own measurement and a
  convention decision that is not ours to guess.
- **The `aggregationKey` fix.** Real, diagnosed, and correctly sequenced after
  the entry strings change.
- **Seed locking.** Orthogonal. It may still be worth doing per-prompt once the
  attribute block makes the two prompts describe the same garment, but it
  solves a different problem and is not needed for this one.
- **Any decision about whether props belong in wardrobe.**

---

## 9 · Open question I cannot resolve from here

**Does a locked attribute block actually make the two scopes agree?**

The whole design rests on it and it is unmeasured. The block makes the two
prompts DESCRIBE the same garment; whether the renderer then DRAWS the same
garment is an empirical question about the model, and a plate holding twelve
garments has far less room to honour a colour than a single-garment frame does.

**The measurement is small and should run before the schema is built:** one
costume, one per-garment image and one whole-costume plate, both carrying an
identical hand-written attribute block, scored by eye for whether the named
attributes match across the two. $0.0164 at the fitted price — $0.00806 for
the single garment and $0.00836 for an eleven-garment plate. If they
do not match, the block is not the remedy and the design needs rethinking
before a migration exists to unpick.
