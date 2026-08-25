# The palette — a spec, not an implementation

**Status: proposal. No code exists. Read this before any is written.**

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

### 7.1 · Whether this helps the whole-batch declines — a HYPOTHESIS, not a claim

One run in ten came back empty for all twelve of its garments. The other nine
were productive. I do not know why, and I want to be explicit that the
following is a hypothesis to test rather than a reason to build:

**It might help.** "Choose a colour for this shirt" against 61 options is a
harder question than against six, and a harder question is one a model is more
likely to decline wholesale. A palette also gives the answer a justification —
*this production's colours are these* — which the current prompt cannot offer.

**It might not.** The decline may be a property of the batch (twelve garments
at once), of the particular garment names in it, or of sampling variance we
have one observation of. Nothing in the current data distinguishes those.

**The test is cheap and should run before the palette is credited with it:**
re-run the same ten costumes against a palette-constrained enum and compare
the decline count. Ten calls, roughly $0.0015. If the empty-batch count does
not move, the palette is still worth building for coherence and this paragraph
comes out.

---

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
