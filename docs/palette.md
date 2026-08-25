# The palette — a spec, not an implementation

**Status: PARTLY BUILT. §2, §3, §4, §5 and §7 are implemented. §6 (upload and
extraction) and §8 (the editor) are NOT — see §12.**

§7.1 has been measured and the hypothesis it carried is dead. Read it before
anything else in here: it invalidates two figures previously reported as
findings, and it names a behaviour that matters more than the palette does.

---

## 1 · What `chosen` does not solve

`chosen` makes one garment agree with itself. The coat on its own and the coat
on the plate now carry the same words, and the measurement says the renderer
honours them: a jacket recorded as `colour: mustard; material: corduroy` came
back mustard corduroy in both frames, from a byte-identical block.

**Nothing makes the FILM cohere.** Each garment is decided alone, against 236
words, in a call that knows about one costume. So a coat can be `burgundy` and
the scarf that should match it `crimson`, and both are individually defensible.
Sixteen garments in one plate came back with eight blacks — not because anyone
chose a monochrome look, but because `black` is the safe answer to every
question asked in isolation.

That is the gap: **`chosen` gives consistency, and a production needs
coherence.** They are different properties and the second one cannot be reached
by improving the first.

Costume departments do not solve this per garment. A palette is set for the
show and for character groups, and the craft writing on it is emphatic that
**why** a colour was chosen carries more than which colour it was — a palette
without a reason is a swatch book, and a swatch book does not survive contact
with a director asking "why is she in green here".

So the palette carries reasons, and they are a first-class field rather than a
notes column.

---

## 2 · The object

**Project level, not script level.** Draft 4 of the same film is the same
production; a palette that reset on re-upload would be a palette nobody
maintained.

```
palettes
  id, org_id, project_id
  name            text        'Act One', 'The Precinct'
  created_by, created_at

palette_colours
  id, org_id, palette_id
  word            text        MUST exist in attribute_vocabulary
  hex             text        for the swatch. Display only — see §6
  role            text        'key' | 'neutral'
  reason          text        NOT NULL. Why this colour is in this palette
  sort            integer
```

**4–8 key colours plus neutrals.** Not enforced as a hard cap — a production
that wants nine is not wrong — but the proposal path and the UI both assume
that range, and a palette of thirty is a vocabulary with extra steps.

**`reason` is NOT NULL.** This is the load-bearing decision in the schema. A
nullable reason becomes an empty reason on every row within a month, and the
field that was supposed to carry the craft becomes decoration. If somebody
genuinely cannot say why, that is a finding about the palette, not a case to
accommodate.

**`word` references the vocabulary.** A palette colour is a word a prompt can
use, so it must be a word the vocabulary holds. Adding `oxblood` to a palette
adds it to the vocabulary first, by the same authored act, with the same
template-collision guard — one door in, not two.

### 2.1 · Designed for per-character, not built as per-character

The craft assigns colour per character, and per-character palettes are the
obvious next step. **They are not in this unit of work**, and the schema is
shaped so adding them later is an additive migration rather than a rewrite:

```
palette_assignments        -- LATER. Not built now.
  palette_id, scope ('project' | 'character'), character_normalized
```

Nothing in this spec may assume a single palette per project in a way that
makes the second one a restructure. Concretely: **every read goes through one
function** — `paletteFor(projectId, character?)` — which today ignores the
character argument and returns the project palette. When assignments arrive,
that function changes and nothing else does.

---

## 3 · The rule that must not break

**The palette governs `chosen`. It never touches `specified`.**

If the script says a red coat, it is a red coat against an all-blue palette.
The writer's word is not a suggestion the design overrides, and a system that
quietly recoloured it would be making a claim about the script that the script
does not make — which is the same failure `chosen` was built to end, arriving
from the other direction.

**This is the same distinction Test C carries, so it is enforced the same way:
on output surfaces, mechanically.**

Three assertions, and the third is the one that matters:

- **The proposer never sees `specified`'s job.** Its enum is the palette; it is
  told what the script already specifies and instructed not to choose for those
  fields. Unit-testable without a provider.
- **`specified` still equals its own derivation.** The existing assertion —
  the API's `specified` equals `specifiedAttributes(item)` exactly — already
  catches any write to that column from any source, including a palette. It
  needs no change, and that is the point of having made it a derivation check
  rather than a containment one.
- **A garment whose script colour is outside the palette KEEPS IT, and the
  prompt still says the script specified it.** The test seeds a red coat and a
  blue-only palette, builds both prompts, and asserts the block still reads
  *"the script specifies colour: red"* — not recoloured, not dropped, not
  moved into the chosen sentence. **Then it breaks it deliberately**: make the
  palette overwrite `specified`, and assert the test fails. A compensating test
  nobody has watched fail is not compensating.

---

## 4 · The conflict list, which falls out for free

Once a palette exists, this is a `SELECT`:

> **"7 garments the script specifies fall outside your palette."**

With the list, and each one's script-stated colour.

That is a note a costume director actually wants — it is the first thing they
would work out by hand — and **only we can compute it**, because only we kept
script-stated and designer-chosen in separate columns. A product that had
merged them into one `attributes` array could not produce this sentence at all.

It is a **note, never an action.** Nothing recolours, nothing warns, nothing
gates. The script says what it says; the palette is ours; the tension between
them is information for a person.

---

## 5 · The default palette is the film's own

**Proposed from the script's OWN specified colours.** Free, no model call, and
honest in a way nothing else here is: it is not a recommendation, it is a
count.

```
the script specifies:  black ×14, blue ×9, burgundy ×3, grey ×3, red ×2, …
```

Take the most frequent, offer them as a starting palette with the reason
pre-filled as **"the script specifies this colour on N garments"** — a true
statement the designer can keep, edit, or delete.

This is the right default because it cannot be wrong. It makes no aesthetic
claim; it reports what the writer already wrote. A designer who replaces all
of it has lost nothing, and one who keeps it has a palette grounded in the
text rather than in a model's taste.

---

## 6 · Upload → extract → name → edit

A designer has a reference image. Pixel arithmetic, **no model call, no API
cost.**

1. **Extract.** k-means or median-cut over the uploaded pixels, k = 6–8.
   Deterministic, and cheap enough to run in the request.
2. **Name.** Each swatch is matched to its nearest named colour, because
   **a prompt needs a word, not a hex.** The renderer cannot be told `#B8860B`;
   it can be told `mustard`. Match in a perceptually uniform space (CIELAB,
   ΔE) rather than RGB distance, or the nearest name is frequently wrong in a
   way that looks arbitrary.
3. **Constrain to the vocabulary.** The nearest name must be a word the
   vocabulary holds. If the nearest match is not, the designer is offered the
   term to ADD — the existing authored act, with its author and its
   template-collision guard — rather than it appearing by itself.
4. **Edit.** Swatches are editable and every one needs its `reason` before the
   palette saves.

**On the naming list.** The XKCD colour survey is the usual source because it
is common usage rather than paint-industry names — `mustard` and `teal` rather
than `Pantone 7548 C`. Our vocabulary is much smaller than that list, so the
mapping is: swatch → nearest XKCD name → nearest vocabulary word. The middle
step exists because XKCD's density is what makes the nearest-name step
meaningful; jumping straight to 61 colours would map half the spectrum onto
`brown`.

**The hex is display only.** It is never sent to a renderer and it is never the
authority. Two reasons: the prompt takes words, and a hex stored beside a word
is one fact in two columns that will eventually disagree. If they ever conflict,
**the word wins** and the hex is a stale swatch.

---

## 7 · How the proposal call changes

Today the proposer's enum is the whole vocabulary — 61 colours, 52 materials.
With a palette it is **the palette's colours plus the neutrals**: six to ten
words.

**That is small enough to be enforced at decode time.** With a handful of
permitted values, an invalid colour is not something we validate and repair —
it is a token the decoder cannot emit. The repair path stops being the
mechanism and becomes the fallback for a provider that does not support
constrained decoding.

**Keep the repair path anyway.** It is measured, it is tested, and the provider
is not ours. Deleting a guard because the current provider makes it unnecessary
is how a guard is missing on the day the provider changes.

### 7.1 · Whether this helps the whole-batch declines — MEASURED. It does not.

**Run before crediting the palette with anything, as this section required.
The answer is that the hypothesis was not merely wrong — the question was
badly posed, because the baseline is not what one sample suggested.**

Ten costumes, same hash-ranked sample as the without-palette run, palette of
six script-derived colours plus a neutral. $0.001379:

```
EMPTY BATCHES: 5 of 10        (without a palette, one earlier sample: 1 of 10)
garments asked 100, got a colour 50 (50%)
```

Read alone that looks like the palette making things worse. It is not, and the
acceptance costume shows why. Five trials with the palette and five without, on
one sixteen-garment costume, $0.001351:

```
trial 1 PALETTE  empty=true   coloured= 0/15
trial 2 PALETTE  empty=true   coloured= 0/15
trial 3 PALETTE  empty=true   coloured= 0/15
trial 4 PALETTE  empty=true   coloured= 0/15
trial 5 PALETTE  empty=true   coloured= 0/15
trial 6 NO-PAL   empty=false  coloured=15/15   black:8 blue:2 gold:2 navy:1 white:1 brown:1
trial 7 NO-PAL   empty=true   coloured= 0/15
trial 8 NO-PAL   empty=true   coloured= 0/15
trial 9 NO-PAL   empty=true   coloured= 0/15
trial 10 NO-PAL  empty=true   coloured= 0/15
```

**Without any palette, the same costume declined four times out of five.** The
whole-batch decline is far more common than the first sample showed, it is
**bimodal** — a call produces everything or nothing, never a partial — and its
rate varies enough between costumes that a ten-costume sample cannot pin it.

So: **inconclusive at this n, and the palette is not credited with anything.**
1-of-10 against 5-of-10 is not distinguishable when the underlying process
swings 0-of-5 to 1-of-5 on one costume with no change at all.

**Two things this invalidates that were previously reported as findings:**

- The "50% colour coverage" figure is an average over a bimodal process. It is
  not "half the garments got a colour"; it is "about half the CALLS produced
  everything". Those need different fixes.
- The eight-blacks-of-sixteen observation was one draw of a mostly-empty
  process. It is still a real observation of what a productive call produces —
  and it is a much weaker basis for the coherence argument than one sample
  made it look.

**The coherence argument for the palette stands on its own** and does not need
this: a coat decided alone can be `burgundy` while the scarf that should match
it is `crimson`, and no amount of per-garment consistency fixes that.

**What should be measured next, and it is not the palette.** The whole-batch
decline is now the largest unexplained behaviour in the feature, and it is
worth more than any palette tuning. Candidate causes, none tested: batch size
(twelve to sixteen garments in one call), the garment names themselves, and
sampling variance at `reasoning_effort: minimal`. A cheap first cut is one
garment per call on the same costume — if the decline vanishes, it is the
batch.

## 8 · The chosen-value editor

Currently unwired: the route exists, nothing on the page calls it, and that is
the largest gap in the feature. It belongs here rather than in a separate unit
because **the palette changes what the control should be.**

Without a palette it is a search over 236 words — a combobox, and a bad one.
With a palette it is **six swatches and a clear button**, which is the control a
designer actually wants and is buildable well.

- On the garment row, beside `specified` and visibly subordinate to it.
- Swatches show the palette's colours with their names; hovering shows the
  `reason`, because the reason is the point.
- **An "outside the palette" affordance exists** and is deliberately one step
  further away — a designer must be able to choose off-palette, and doing so
  should feel like a decision rather than a slip.
- Clearing sets `chosen` to `[]`, which is a designer's decision, distinct from
  the `null` that means nobody has been here.
- Every edit sets `user_edited` and is never overwritten by a proposal — the
  existing provenance, unchanged.

---

## 9 · Out of scope, and why it must not be re-proposed

**Style conditioning on an uploaded reference image.** Not "later" — no.

A designer's reference board is other people's photographs: film stills,
fashion editorial, someone's street photography. **Looking at those is what
designers have always done. Feeding them into a generation pipeline is a
different act**, and the difference is not a technicality about how models
work — it is the difference between reference and reproduction.

**Six extracted swatches are not a derivative work.** A colour is not
copyrightable, and reporting that an image is 22% ochre reports a fact about
pixels. **A style-conditioned render might be**, because it carries the
image's particular arrangement into the output.

This is the same reasoning that excluded FLUX. The line has been drawn once
already and it is drawn in the same place here: **extract the palette, never
condition on the image.**

---

## 10 · The risk this creates, and what it means for the prompts

**A tight palette makes every plate look the same.** Six colours across sixteen
garments produces a flat, repetitive frame — and the plate exists so a costume
department can tell the garments apart at a glance.

This is a known problem with a known answer: **monochrome productions get their
variety from texture.** A film shot in greys is not visually flat, because the
greys are wool, leather, oilcloth, corduroy, satin — the variety lives in
material and weave rather than in hue.

So, for the prompt templates:

- **`material` becomes as important as `colour`, not a secondary field.** The
  proposer currently returns a material for 37% of garments against 50% for
  colour. Under a palette that ratio should invert, and the prompt should ask
  for material with the same force it now asks for colour — with the same
  reasoning attached: a garment has a surface whether or not we name one, and
  declining to name it hands the decision to the renderer.
- **The craft sentences already carry the vocabulary for this** — "seams,
  topstitching, hems, closures, fastenings, cuffs and collars" — and that
  language should be strengthened rather than replaced, because it is craft
  and not attribute. It says how the photograph is made, not what the garment
  is.
- **Do not add a "vary the textures" instruction.** That is an aesthetic claim
  the record does not support, and it is exactly the kind of sentence that
  invents evidence. The variety comes from proposing a material per garment,
  which is a recorded decision, not from telling the renderer to make things
  look different.

**And measure it.** One plate under a palette, scored the same way the
completeness scoring was: are the sixteen garments still individually
distinguishable? If they are not, the palette is too tight for a plate and
the plate needs a different treatment — not the palette loosened.

---

## 11 · End-to-end verification

1. **Default palette.** Seed a script with known specified colours; propose the
   default; assert the palette's colours are the most frequent ones and each
   reason names its count.
2. **The rule holds.** Red coat, blue-only palette. Both prompts still say the
   script specifies red. **Then break it and assert the test fails.**
3. **Conflict list.** Same fixture: assert the count and that it names the coat.
4. **Proposal constrained.** With a palette, the proposer's enum is the
   palette; assert a colour outside it cannot be stored.
5. **Extraction is deterministic.** Same image twice, same swatches. No model,
   no network, and the assertion is byte equality on the extracted set.
6. **Nothing regresses without a palette.** A project with no palette proposes
   exactly as it does today, from the full vocabulary.

---

## 12 · What is built, and what is not

Written down because a spec that reads as done when half of it is not is the
same failure as a count that reads as complete.

**Built**

- §2 the object — `palettes` and `palette_colours`, migration 0037, with
  `reason` NOT NULL and not blank, RLS on both.
- §2.1 `paletteFor(projectId, character?)` accepts and ignores the character
  argument, so assignments are additive.
- §3 the rule, and its deliberate break, in
  `apps/api/test/palette-never-overrides-specified.test.ts`.
- §4 `conflictsWithPalette`.
- §5 `defaultPaletteFrom`, with an alphabetical tiebreak so two reads agree.
- §7 the proposer narrows its colour enum to the palette when one exists, and
  falls back to the full vocabulary when none does.

**Known and NOT closed — the one the review named that this unit did not fix**

`estimateImageUsd` has no caller. The quote a user actually sees is
re-implemented in the browser (`GarmentImages.tsx`), so the ten tests on the
server function test a function the product does not call. The two copies agree
today and can drift silently, which is the shape this codebase forbids
everywhere else.

The fix is to serve the quote rather than the coefficients, or to move the
arithmetic into a shared package. Neither is large; both change a response
shape, and doing it inside a palette commit would bury it. **Named here so the
next unit starts with it.**

**Not built, and each is self-contained enough to land on its own**

- **§6 upload → extract → name.** k-means, CIELAB matching and the XKCD
  intermediate list are a substantial piece of work with no dependency on
  anything above; a palette can be created from §5's default without it.
- **§8 the chosen-value editor.** Still the largest gap in the whole feature —
  the route exists and no control calls it. The palette makes it a
  six-swatch control rather than a 236-word combobox, which is why it waited,
  and it is now unblocked.
- **§11 steps 5 (extraction determinism) and the upload half of 1**, because
  they test §6.

**Not built on purpose:** per-character palettes (§2.1), style conditioning
(§9).
