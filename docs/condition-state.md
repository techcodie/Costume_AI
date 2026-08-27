# Condition state

**Status: SPEC. Not built.** Written for review; build follows approval.

---

## 0 · The claim, and what the data says about it

A costume department tracks on three axes: **character × story day × condition
state**. The source calls condition "the axis everyone forgets", and:

> "A single costume can exist as clean, lightly worn, rain soaked, blood stage
> one, blood stage two, and burned. Each state is a distinct physical garment,
> or several, because you cannot un-bloody a shirt between takes."

And the consequence that matters to a producer:

> "a single hero jacket that needs a stunt copy, a damaged copy and a spare is
> four jackets, and that conversation frequently happens after the jacket has
> been chosen and priced as one."
>
> "Multiples are a budget problem disguised as a wardrobe problem."

**Where we are, measured this turn:**

| | |
|---|---|
| costumes | 91 |
| garments | 1045 |
| `condition` vocabulary words available | 30 |
| garments with a chosen `condition` | **0** |

Zero. Not "few". The proposer's rule 5 says pattern, era, condition and fit
"SHOULD usually be empty", and condition is the one where that instruction is
wrong — a garment's condition is not an aesthetic flourish like a pattern, it
is *how many of this thing you are buying*.

So we currently price a hero coat in three states as one coat. The number a
producer signs is wrong, and it is wrong in the direction that costs money.

---

## 1 · A state is a variant record, not a field

The decision that makes everything else follow: **a condition state is a
distinct physical garment**. Not an adjective on one.

```
garment            "wool overcoat"           ← the design. One row.
  └ state  clean            × 1 multiple     ← what you buy. N rows.
  └ state  blood stage one  × 2 multiples
  └ state  burned           × 1 multiple
```

### Shared, on the garment

Everything that is a **design decision about the item itself**, because it is
the same coat in every state:

- the item text, layer, and its derived `aggregationKey`
- `specified` attributes — the script's words, which do not vary by state
- `chosen` colour, material, pattern, era, fit
- which costume (character × span) it belongs to

### Per state

Everything that is a fact about **a physical object you acquire and track**:

- the state name (`clean`, `blood stage one`, …)
- **multiples** — how many of THIS state exist. The stunt copy, the spare.
- its own generated image
- its own sourcing status, and eventually its own location
- an optional note (what the distress is, which scene it starts at)

### Why not a field

A field would let one garment hold one condition. The whole point is that a
garment holds *several simultaneously* — the clean shirt and the bloodied
shirt exist at the same time, in different boxes, because you cannot un-bloody
a shirt between takes. A field forces the model to be wrong about the case it
exists for.

This is also why `not_applicable` and the "condition is recorded but not
editable here" note went into `CostumeRecord` rather than an editor: the field
was never going to be the answer, and building one would have meant holding it
in two places later.

---

## 2 · What it does to the budget — the number that stops being wrong

Today: `garments × tier rate`. A garment is one line.

Proposed: **a garment costs the sum of its states' multiples**, and a state
with no multiples costs nothing because it does not exist.

```
wool overcoat
  clean            × 1     1 × rate
  blood stage one  × 2     2 × rate
  burned           × 1     1 × rate
                          ───────────
                           4 × rate     ← today this line reads 1 × rate
```

**The default is one state, one multiple**, so every existing costume prices
exactly as it does now until somebody adds a state. That is deliberate: the
feature must not silently inflate every budget on the day it ships.

Three things this must carry, all of which this codebase has scars about:

1. **The estimate says which it is.** A costume with states priced by states,
   and one without priced as one-each, are different claims. The response
   should carry the state count so a screen can say "4 garments, 7 physical
   items" rather than presenting one number for both.
2. **A state added after pricing changes the quote**, and the change should be
   visible as a change rather than a new number appearing. The source's
   complaint is exactly this — the conversation "frequently happens after the
   jacket has been chosen and priced as one".
3. **`estimateImageUsd` is untouched.** Image cost is per image; more states
   means more images means more cost, which the existing per-cell quote
   already handles. Nothing about condition changes the price *model* — only
   how many things there are.

---

## 3 · What it does to the grid — not sixty-four cells

Sixteen garments in four states is **not** 64 cells. Two reasons: most
garments have exactly one state, and a wall of 64 thumbnails is not a thing
anybody reads.

**The grid stays one cell per garment.** A garment with more than one state
shows:

- the image of its **primary** state (`clean` unless one is marked otherwise)
- a quiet marker: `3 states · 4 items`
- the states themselves in the **detail**, which is where the prompt editor,
  provenance and record already live

So the grid's completeness guarantee is unchanged and still means what it
says: *sixteen garments listed, sixteen cells, sixteen designs*. The count of
physical items is a different count and appears as its own figure, never added
to the first — the same rule the plate and the per-garment images already
follow, where "seven garment images plus one costume image" is not eight.

Opening the detail gives one row per state, each with its own image cell,
multiples control and generate button. That is where sixty-four things can
live, because you are looking at one garment when you are there.

---

## 4 · How a state is created — by a human, always

**Agreed, and the extraction must not do it.**

The script saying "his shirt is soaked in blood" is *evidence that a state
exists*. It is not a decision about which states to build. That decision is
design and budget: whether you need blood stage one and two or just one,
whether the stunt copy is a separate state or a multiple of an existing one,
whether the burned version is worth building at all.

This is the same line the whole product already draws. `specified` is what the
script says; `chosen` is what we decided. A state is firmly on the `chosen`
side, and further from the script than a colour is.

**What the extraction MAY do:** surface the evidence. A scene whose text
mentions blood, rain, mud, tearing or burning against a character who has a
costume there is a *prompt to a human*, rendered as "the script mentions this
here" with the line quoted — never as a state that now exists. Deterministic
keyword matching over text the parser already holds, not a model call.

The distinction is the one from the palette: **propose without deciding, and
make the proposal require a click.** Nothing is created until somebody makes
it.

---

## 5 · The `condition` attribute — it becomes the state name

It does not disappear, and it does not stay an attribute.

The 30 words already in `attribute_vocabulary` under `kind = 'condition'` are
exactly the vocabulary a state name needs — and they are already a controlled
list that grows only by an authored act, which is the property that stops a
production inventing `bloodstained` and `blood-stained` as two states.

So: **`condition` stops being a choosable attribute and becomes the vocabulary
that state names are drawn from.** The rows stay, the `choosable` flag stays,
the picker moves from the garment editor to the state creator.

Measured, this costs nothing to existing data: **0 of 1045 garments have a
chosen condition**, so there is no `chosen` value to migrate anywhere. Had the
attribute editor shipped for condition, this would have been a migration; it
did not, and that is why.

One thing to decide at build time rather than now: whether a state name is
restricted to the vocabulary or free text with the vocabulary as suggestions.
`blood stage one` and `blood stage two` are the shape a production actually
uses, and they are not in a 30-word list. My inclination is vocabulary-backed
with an authored-addition path, exactly like colour — but that is worth
arguing rather than assuming.

---

## 6 · Migration — what a state does to identity

This is the part that can go quietly wrong, so it gets the most care.

`garment_choices` is keyed on `(script_id, costume_key, aggregation_key)`.
Adding a state axis changes what "a garment" means, so it changes what that
key addresses.

**The answer: it does not change.** Choices stay on the GARMENT, not the
state, because everything in `chosen` is a design decision about the item and
is shared across states — a bloodied navy coat is still navy. So:

- `garment_choices` keeps its key exactly as it is. **No migration.**
- states live in a new table keyed `(script_id, costume_key, aggregation_key,
  state_name)` — the garment's identity plus the state's name.
- the state name is part of the key, so it must be **derived and stable**, not
  a row id: a re-parse rebuilds `costume_looks` and would orphan any state
  pointing at a row uuid. This is the `p:`/`m:`/`a:` lesson, and the new table
  must carry the same discipline — a CHECK on the key shape, and a name that
  survives re-extraction.

**What existing choices do: nothing.** Every current garment has zero states,
prices as one item, and keeps its chosen attributes untouched. The first state
somebody creates is additive.

**The one real risk**, named so it is not discovered later: `aggregation_key`
moved this turn — 88 of 340 distinct entries, keys 158 → 142. Any state table
built on it inherits that. States should be created *after* that settles, or
the first re-key orphans them the way `costume_key` orphaned 110 looks.

---

## 7 · What this does NOT include

- **Story day.** The third axis, and genuinely separate work. A costume span
  is currently derived from scene continuity, which is a proxy for story day
  and not the same thing. Naming it here so it is not assumed to be covered.
- **Location and check-in/out.** The source lists these as things Airtable
  does well. They are wardrobe logistics, not breakdown, and belong after.
- **Photographs of real garments.** Distinct from generated references, and a
  different storage and permissions problem.

---

## 8 · Open questions for review

1. **Is a "multiple" a count, or its own rows?** A count is simpler and
   probably right — but a stunt copy and a spare have different fates, and a
   count cannot tell them apart. My inclination: a count now, with the note
   that it is a count.
2. **Does a state need its own image, or does one image serve?** Cost says
   one; the source says a bloodied shirt is a different object. My inclination
   is per-state images, generated on demand, because that is the same argument
   the composed grid already won.
3. **Vocabulary-backed state names, or free text?** §5.
4. **Does the budget's tier apply per state?** A blood double of a principal's
   coat is arguably not a principal-tier purchase. This is a rate-card
   question and I do not have a view worth acting on — it needs a costume
   director.
