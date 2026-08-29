# Specified vs chosen — a spec, not an implementation

**Status: proposal. No code exists. Read this before any is written.**

> **Revision, after an audit for self-containment, then two decisions.**
>
> The first draft argued the design and never said where anything lived. Gaps
> filled below and marked: §2.4 storage, §10 files and interfaces, §11
> end-to-end verification. §9's open question is **answered by measurement**.
>
> Two points were then decided by the owner and are marked **[DECIDED]**:
> **§2.3** — `chosen` draws on a controlled vocabulary that grows by an
> explicit authored act, NOT a closed hardcoded list, because a closed list
> means a designer cannot say `oxblood`. **§5** — the proposal is folded into
> the generate action rather than firing on page open, so navigation never
> spends.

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

### 2.3 · What a `chosen` value IS  **[DECIDED — a controlled vocabulary]**

An earlier fill made `chosen` a word from the same hardcoded 232-word lexicon
`specified` uses. **That was wrong, and the objection is decisive: a closed
list means a costume designer cannot say `oxblood` or `houndstooth`.** A test
that constrains the product is a test that will be deleted, and rightly.

**Two vocabularies, and they are different on purpose.**

| | `specified` | `chosen` |
|---|---|---|
| vocabulary | the hardcoded `LEXICON` — 232 words | the `attribute_vocabulary` TABLE |
| grows by | nothing. It is closed | an explicit, authored act |
| why | it reads the SCRIPT | it records OUR decision |

`specified`'s list must stay closed and hardcoded. It is matched against the
writer's words to decide what the script *said*, so widening it changes what
every existing garment is read as saying, retroactively and silently. That is
not a designer's decision to make, and it is not the same kind of act at all.

`chosen` is ours, so its vocabulary is ours to extend.

**A `chosen` value is `{ kind, word }` where `word` exists in
`attribute_vocabulary`.** At most one word per kind per garment: two colours
for one coat is two decisions in a field with room for one, and the prompt
would state both.

**The vocabulary grows only by an explicit act.**

- A row in `attribute_vocabulary` carries `word`, `kind`, `added_by` and
  `created_at` — the same provenance shape as an edited prompt.
- **A term NEVER enters as a side effect of a model proposing it.** The
  proposer's schema is an enum built from the table as it stands, so an
  unlisted word is a schema violation rather than a new row. A vocabulary that
  grows when a model uses a word is not a controlled vocabulary; it is a log of
  whatever the model said.
- Seeded from the existing `LEXICON` so nothing starts empty and the two agree
  on day one.

**Test B reads the table**, so it keeps its teeth: nothing undeclared reaches a
prompt. It is still a containment check rather than a provenance check, and its
comment still says so.

#### 2.3.1 · The one thing this needs, or it breaks Test A

**Adding a term must be refused if that term already appears in the bare
prompt template.**

Test A asserts the template with no garments contains no attribute word. It
passes today because the craft language and the lexicon happen not to overlap.
The craft sentences contain `flat`, `natural`, `soft`, `plain`, `even`,
`sharp` — none of which is in the 232 words. **The moment the vocabulary is a
table, a designer can add `plain` as a colour and Test A starts failing**, in a
file about the template, because of an edit made somewhere else entirely.

Test A must not be loosened for that: it is the strong mechanical form and the
reason the whole guarantee holds. Instead the ADD path validates the candidate
against the bare template and refuses with a message naming the collision. The
failure then lands where the mistake was made, at the moment it was made,
instead of surfacing later as a mysterious break in an unrelated test.

This is the only interaction I can find between the growing vocabulary and the
existing guarantees, and with the guard in place Test B is strictly stronger
than the hardcoded version — it constrains the same way while letting the
product say `oxblood`.

### 2.4 · Where it is stored  **[FILLED]**

The first draft said `chosen` and `chosen_source` are fields and never said of
what. Garments are not rows: they live in `costume_looks.items`, a jsonb array
on a row that is **superseded and replaced** every time the look is
re-extracted.

**`chosen` must not live in `items`.** Putting it there means a re-extraction
silently discards every design decision on that costume, which is the same
class of loss as the one 0032 and 0033 just closed — work destroyed by a
regeneration, with nothing saying so.

**A separate table, `garment_choices`, keyed by derived identity:**

| column | | |
|---|---|---|
| `org_id`, `script_id` | | scoping and RLS, as everywhere |
| `costume_key` | text | the DERIVED costume key, never a row id |
| `aggregation_key` | text | which garment, by the same key the aggregation uses |
| `chosen` | jsonb | `SpecifiedAttribute[]`, or `[]`. NULL means unset |
| `chosen_source` | text | `proposed` \| `user_edited`, iff `chosen` is not NULL |
| `state` | text | `chosen` \| `not_applicable` — §4's fourth state |
| `reason` | text | why, when `state` is `not_applicable`. NULL otherwise |

Unique on `(script_id, costume_key, aggregation_key)`.

**Why `aggregation_key` and not the item string.** The item string is what a
re-extraction changes; the aggregation key is what the support counting already
treats as garment identity, so a choice follows the garment through a re-run
that renames it. It also inherits `aggregationKey`'s known fallback defect
(§8) — which is an argument for fixing that defect before this table has rows
in it, and is recorded here rather than discovered later.

**Consequence, stated because it is the point:** re-extracting a look does not
touch `garment_choices`. A design decision outlives the extraction it was made
against, and a choice whose garment no longer exists is visible as an orphan
rather than deleted — the same reasoning as `u:` in 0032.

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

**A garment whose entry is not one object gets `state = not_applicable`, with
the reason recorded.**

**[FILLED] Nothing assigns this state in this unit of work.** The classifier is
out of scope (below), so the state is storable, renderable and reachable only
by a human or a later classifier. An implementer must not build an automatic
assignment for it, and must not omit the state because nothing writes it — a
state that exists before its writer is how the writer stays honest when it
arrives. Not null — null means "not yet proposed", and the two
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

**[DECIDED — folded into the generate action.]** The first draft fired the
proposal when a user opened a costume workspace. That spends money on
navigation, and nothing else in this product does: image generation is a
button, the analyse gate is a button, the look run is a button with a
projection and a ceiling in front of it. Twenty clicks looking for the right
costume would have bought twenty proposals.

**The resolution is one button, not two.** Generating a garment's image
proposes its attributes first when it has none, and the quoted cost covers both
steps. So:

- Nothing fires on opening a workspace. Navigation is free.
- There is no separate "propose" action to discover, ignore, or forget.
- The quote on the generate button includes the proposal when one is needed and
  does not when it is not, so the figure is true either way.
- The proposal is still recorded as text before the image exists — §2.1 holds,
  because the proposal step completes and is stored before the renderer is
  called.

What is given up: a designer cannot see the proposed attributes and edit them
*before* the first image is paid for. They can edit and regenerate. That is a
real cost and it is the right trade — the alternative charges everyone who
browses, to spare the one who wanted to review first.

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

## 9 · The open question — ANSWERED BY MEASUREMENT

**Does a locked attribute block actually make the two scopes agree?**

**Yes, categorically. Measured, two images, $0.014985.**

One garment — `mustard yellow corduroy coat`, three lexicon attributes and a
colour no renderer defaults to — rendered alone, and again inside the largest
costume in the database at nineteen garments. Same string verbatim in both
prompts, built by the shipped builders. The crowded plate's coat came back
unmistakably mustard corduroy, and every garment in that frame carrying NO
stated attribute came back neutral.

Two findings that change how the result should be read, and neither is a bug:

**It buys CATEGORICAL consistency, not pixel consistency.** "Mustard" held
across both frames; the exact shade did not — deeper alone, more golden in the
plate. A locked block fixes the attribute that was named, not the rendition of
it. **A shade shift between two frames is the mechanism working, not failing**,
and anyone reading it as a defect will "fix" it by adding precision the script
never gave.

**Unspecified garments already render in a narrow neutral band** — charcoal,
brown, navy, cream, black — not a wild scatter. So `chosen` is not rescuing us
from chaos. It exists to make a decision that is currently being made silently
by the renderer into one that is explicit, recorded and editable by the person
whose job it is. That changes the pitch, not the design: the value is
accountability, not variance reduction.

### The original wording, kept for the record

*Written before the measurement. The estimate below said $0.0164; it actually
cost $0.014985, and the answer was yes.*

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

---

## 10 · Files and interfaces  **[FILLED]**

The first draft named one file. This is the surface the work touches.

**Exists, and is read but not changed**

- `apps/api/src/images/attributes.ts` — `LEXICON`, `ATTRIBUTE_KINDS`,
  `ATTRIBUTE_WORDS`, `SpecifiedAttribute`, `specifiedAttributes()`. The closed
  vocabulary `chosen` draws from. **No new words are added for this.**

**Changed**

- `apps/api/src/images/garment-image.ts` — `promptFor(item)` gains the block.
- `apps/api/src/images/costume-image.ts` — `wholeCostumePromptFor(garments)`
  gains the same block, byte-identical per garment.
- `apps/api/src/routes/scripts.ts` — the budget response carries `chosen`
  alongside `specified`, as a separate key (§3, Test C).
- `apps/web/components/CostumeRecord.tsx` — a `chosen` column beside
  `The script specified`, labelled as a choice on every rendered value.
- `apps/api/test/prompt-invents-nothing.test.ts` — Tests A and B.

**New**

- `packages/db/migrations/00NN_attribute_vocabulary.sql` — §2.3, the table the
  vocabulary lives in, seeded from `LEXICON`, with the collision guard's
  reasoning recorded beside it.
- `packages/db/migrations/00NN_garment_choices.sql` — §2.4.
- `apps/api/src/images/choose.ts` — the proposer: prompt, strict schema whose
  per-kind enum is built FROM THE VOCABULARY TABLE at call time, and the call.
  One per costume, one draw (§7).
- `apps/api/src/images/vocabulary.ts` — reads the table, and the add path with
  the §2.3.1 template-collision guard.
- `apps/api/src/images/attribute-block.ts` — builds the block both prompts use.
  **One function, two consumers**, for the reason `numberedGarmentList` is one
  function with two consumers: two builders would diverge silently and the
  divergence would look like the renderer's fault.
- `apps/api/test/chosen-is-never-specified.test.ts` — Test C.
- `packages/llm/src/providers/fake-json.ts` — a `garment_choices` responder, so
  the proposal path is testable without a key.

**Out of scope, restated so it is not rediscovered:** the §4 classifier, the
`aggregationKey` fix, seed locking, any props decision, and any change to
`specifiedAttributes` or the lexicon.

---

## 11 · End-to-end verification  **[FILLED]**

The first draft ended with a pre-build measurement and never said how anyone
would know the built thing worked. This is that step, and it runs against the
fake provider so it costs nothing and is part of the suite.

1. **Propose.** Seed a costume whose garments carry no specified attribute.
   Run the proposer against the fake. Assert every garment now has `chosen`
   with `chosen_source = 'proposed'`, and that every word is in the lexicon.
2. **One block, both scopes.** Build the per-garment prompt for one of those
   garments and the whole-costume prompt for its costume. Assert the attribute
   block for that garment is **byte-identical** in the two strings. This is
   §2.2, and it is the only assertion that proves it.
3. **Edit outranks.** Write a `user_edited` choice. Re-run the proposer.
   Assert the edited value is unchanged and its source is still `user_edited`.
4. **Test C fires.** Assert the API response has `specified` and `chosen` as
   separate keys and no key containing both; assert the rendered row shows a
   choice marker on every `chosen` value. **Then break it deliberately** —
   merge the two in the response — and assert the test FAILS. A compensating
   test nobody has watched fail is not carrying anything.
5. **Nothing regresses unset.** A garment with no `chosen` still images, and
   its prompt carries no attribute block — today's behaviour exactly.

Step 4's deliberate break is the one that must not be skipped. It is the whole
reason Test C exists.

---

## 12 · Is there a THIRD state? — measured, and the answer is *not here*

`docs/story-day.md` §8 introduced **`assumed`**: a story day that exists only
because nothing contradicted it. That is neither `specified` nor `chosen`, and
before it became a column the question had to be settled for the whole repo —
one vocabulary, one home, which is why the answer lives here rather than only
in the story-day spec.

**The question was answered from the data, not from reasoning about it.**

### What the tables actually hold

| where | values found | what they distinguish |
|---|---|---|
| `garment_choices` | 133 `chosen_source=proposed`, 4 `user_edited`, 3 `state=proposal_empty` | who produced a **chosen** value — a model or a person |
| `scene_characters.source` | **304 of 304 `parser`** (292 speaking + present, 12 speaking + not present) | schema permits `parser \| llm \| user`; the data uses one |
| `scene_analyses.mood_declined` | 60 `true`, 142 `false` | the model **looked and said none apply**, versus never asked |
| `garment_states` | **0 rows** | the table is empty; the data cannot answer for condition state |
| `attribute_vocabulary.source` | 236 `seed` | seeded versus designer-authored |

### The finding

**`assumed` is story-day-specific. It is NOT repo-wide, and it does not become
a shared enum.**

Every third state already in the repo answers **"who produced this value"** — a
parser, a model, a person, a seed. `assumed` answers a different question:
**nothing produced it, and the gap is filled by continuation.** A story day
spanning the 17 undecidable `NIGHT -> NIGHT` transitions is not a value anyone
made; it is the absence of a boundary, given a name so a screen can mark it.

Collapsing those two ideas into one enum would put "a model proposed this" and
"nobody knows" in the same column, which is the merge this whole document
exists to prevent — one level up.

### Condition state — the reason above was wrong, and here is the real one

`garment_states` has no rows, so nothing was measured. The first draft rested
the confinement on *"a required `created_by` leaves no room for a value nobody
authored"*. **That reason does not hold, and it is worth saying why before
somebody relies on it.**

`created_by NOT NULL` refuses a **null**. It does not refuse a **non-human**. A
service account handed a token would satisfy it perfectly and record a false
author — which is strictly worse than a null, because a null is visibly missing
and a false author is indistinguishable from a real one.

So the write paths were enumerated instead. Every reference to the table in
source, `dist/` excluded:

| path | kind | what supplies `created_by` |
|---|---|---|
| `apps/api/src/images/states-store.ts:95` `writeState` | **INSERT** | its `createdBy` argument — required, no default |
| `apps/api/src/images/states-store.ts:115` `deleteState` | DELETE | — |
| `apps/api/src/images/states-store.ts:48` `statesFor` | read | — |
| `apps/api/src/routes/scripts.ts:838` | read (existence check before spending) | — |
| `packages/db/test/garment-states.test.ts:72` | INSERT, **test only**, own database | a fixture user |
| `scripts/budget-snapshot.mts:34`, `scripts/key-orphans.mts:98` | read | — |

**`writeState` has exactly one caller:** `apps/api/src/routes/scripts.ts:1680`,
the `PUT /v1/scripts/:id/states` route, which passes `membership.userId`.
`withOrgContext` sets that from the request's JWT `sub` and then requires a
`memberships` row for it (`org-context.ts:88–92`). There is no seed, no
backfill, no script and no service path that writes a state.

**Is a derived state planned? No — it is explicitly forbidden, and the code
matches.** `stateEvidence()` reads scene text and returns quoted lines; it
**has no caller anywhere** — verified by grep across `apps/`, `packages/` and
`scripts/`. `docs/condition-state.md` §4 says the extraction may surface
evidence and never creates a state, and
`apps/api/test/condition-state.test.ts:218` — *"a state is created by a human,
never by the extraction"* — source-scans importers to keep it that way. Story
day does not change this: it is scene-level and never touches a garment.

**So the actual guard is: one write path, and it is an HTTP route requiring an
authenticated principal — not the NOT NULL.** The confinement holds today
because no non-human principal exists.

**And the condition under which it stops holding is nameable.** The moment a
service or deploy identity is issued a token, `created_by` records that
identity and the column can no longer be read as "a person decided this". The
guard then has to become explicit — a role check on the route, or a column
recording *what kind* of principal wrote the row — and this section is the
record that the requirement was known before it was needed rather than
discovered afterwards.

### What breaks in the existing two-state surfaces

**Nothing.** `assumed` never appears in them, because story day does not feed
them. Enumerated rather than estimated — every source file that branches on
`specified` vs `chosen`, `dist/` excluded as build output:

```
apps/api/src/images/render-path.ts        colourFrom: 'chosen' | 'specified' | null
apps/api/src/images/choices-store.ts
apps/api/src/routes/scripts.ts
apps/web/lib/api.ts
apps/web/components/CostumeRecord.tsx
apps/web/components/GarmentGrid.tsx
apps/web/components/GarmentImages.tsx
packages/db/migrations/0034_attribute_vocabulary_and_choices.sql
```

and the tests that hold them to it:

```
apps/api/test/render-path.test.ts
apps/api/test/chosen-is-never-specified.test.ts
apps/api/test/choices-end-to-end.test.ts
apps/web/tests/costume-record.spec.ts
packages/db/test/constraints.test.ts
```

None of these gains a third branch. A story day is not an attribute of a
garment and never reaches `render-path.ts`, which is the only place a
two-valued `colourFrom` decides anything expensive.

### The founding rule, in its full form

> **The script's word, a person's decision, and a gap nothing contradicted are
> three different facts — and any surface that renders one of them as another is
> lying about who is answerable for it.**

The first two are this document. The third is confined to story day, and
`docs/story-day.md` §8(b) is where it is specified.
