# Condition state

**Status: APPROVED, BUILDING.** The four questions are answered in §8. §2 has
been CORRECTED — the version reviewed described a budget model this codebase
does not have.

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

### CORRECTION: the reviewed version of this section was wrong

It said "today: `garments × tier rate`". That is not what the code does.
`costCostume` produces ONE line — `rate = rates.costume[tier]` — and the
comment above it is explicit: *"THE GARMENTS ARE COUNTED, NOT COSTED."* A
costume's price is its character's tier. Garment count moves no figure at all.

This matters because the reviewed §2 asked for a change to a model that does
not exist, and building it as written would have invented a per-garment rate
nobody entered.

### What actually changes

A costume's rate covers **one complete costume: every garment, one state
each**. That is what it has always meant, and it is why the default costs
nothing new.

An ADDITIONAL state-multiple is an additional physical item, so it earns its
own line:

```
MARGIE · supporting                      rate
  supporting costume            1 ×    250000     ← unchanged, always
  + wool overcoat, blood stage one  2 ×  20833    ← 2 multiples of 1 extra state
  + wool overcoat, burned           1 ×  20833
```

**The extra-state rate is a garment's share of the costume rate** —
`costumeRate / garmentCount` — because that is the only per-garment figure this
production has actually entered. It invents no new rate-card field.

**Q4 is unresolved and this is the conservative default.** The constant is
named, and the question is written beside it verbatim for whoever can answer
it. Same-rate is the safe error: a producer who budgets high and spends low is
fine; the reverse is not.

### The property that must hold

**A garment defaults to one state and one multiple, so it contributes ZERO
extra state-multiples and no existing figure moves.** Asserted by running the
budget before and after and comparing every number, not by reasoning about it.

Two more things this carries:

1. **The estimate says which it is.** "4 garments, 7 physical items" — never
   one number standing for both. Adding them is the 267/644 defect and it
   would land in a header again.
2. **A state added after pricing changes the quote**, and the change is
   visible as a change. The source's complaint is exactly this: the
   conversation "frequently happens after the jacket has been chosen and priced
   as one".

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

## 8 · The four questions, answered

### Q1 — A multiple is a COUNT, labelled as one · ANSWERED

`multiples: 3` is honest. Three rows pretending to be separately tracked
objects are not — a stunt copy and a spare have different fates, and nothing
in the model would know which row was which.

Promote to rows when somebody actually needs to check one in separately. That
is a signal, not a guess.

### Q2 — Each state gets its own image, generated on demand · ANSWERED

Same argument the composed grid already won: a bloodied shirt is a different
object, and one image standing for three states is a caption claiming
something the picture does not show.

On demand, so an unstated state costs nothing and a state nobody has
generated is an empty cell rather than a charge.

### Q3 — Vocabulary-backed, with an authored-addition path · ANSWERED

Free text gives you `bloodstained` and `blood-stained` as two states with
nothing able to tell they are one. That is the identity problem, which this
codebase has now paid for five times.

`blood stage one` not being in the 30-word list is an argument for the
ADDITION PATH, not for free text. Exactly like colour: the vocabulary grows by
an authored act, and a state name must come from it.

### Q4 — NOT OURS. Built at the same rate, flagged · DEFERRED

Neither of us should decide whether a blood double is a principal-tier
purchase. It is deferred with a conservative default rather than blocking the
build: **same rate as the hero garment**, as a single named constant, marked
in the code as an unverified assumption.

Same-rate is the safe error — a producer who budgets high and spends low is
fine, the reverse is not — and it is one constant to change when an answer
arrives.

**The question, verbatim, for a costume designer:**

> When a hero coat needs a blood double and a stunt copy, do those get costed
> at the same rate as the hero garment, or lower — and does that differ
> between a principal and a background player?

It is written beside the constant in `apps/api/src/budget/states.ts` so it is
found by whoever changes the number, not only by whoever reads this file.

---

## 9 · What is asserted

- **No existing figure moves.** The budget is captured before and after and
  every number compared. A garment defaults to one state and one multiple, so
  it contributes zero extra state-multiples.
- **The extraction cannot create a state.** Tested directly: the evidence path
  writes nothing, and a state exists only after a human action.
- **The grid stays one cell per garment**, and the item count is a separate
  figure never added to the garment count.
- **`garment_choices` needs no migration** — a chosen value is a design
  decision shared across every state.

---

## 10 · Reachability — what shipped without a way in

The first build shipped the table, the CHECK constraints, the price model, the
API routes and the grid's `2 states · 3 items` marker. **Nothing on any screen
could create a row.** Every piece was tested and every piece was correct; the
gap was between them, so a state could only be made with `curl`, the marker was
a field that stayed empty forever, and the budget line was unreachable. From
the only position a user occupies, that is indistinguishable from broken.

Two things were closed:

**The editor.** `CostumeRecord` had a note explaining that condition is
deliberately not an attribute field. The reasoning was right and it was all
there was. It is now a `StateEditor` — existing states as rows, a picker over
the condition vocabulary, a multiples count, and a remove. The note's content
survives as the empty state: *one state, which the costume rate already
covers*.

**The authored-addition path.** Q3 said the vocabulary grows by an authored
act. `addTerm` had no route, no proxy and no UI, so in practice it was a fixed
list of the seeded words — and its shape rule `^[a-z0-9]+(-[a-z0-9]+)*$`
forbade spaces, which made **`blood stage one` structurally unrepresentable**.
That is the example this document uses twice.

The rule is now kind-dependent, because its reason is:

| kind | shape | why |
|---|---|---|
| colour, material, pattern, era, fit | one word, hyphens | matched against text a **token at a time**; a term with a space could never match and would sit there looking available |
| condition | one word, **or a 2–4 word phrase** | a state name is compared **whole**, against `state_name`. The reason above does not reach it |

A phrase is stored `choosable = false` and the database enforces the pairing
(0045). The two are one decision: a *chosen* attribute reaches the image prompt
and is checked there a word at a time, so a phrase would be the single value
able to reach a prompt unchecked. A phrase may therefore **name a state** and
may never **be a garment attribute**.

`stateNames` is consequently a different set from `vocabulary.condition` — the
latter is choosable-only and so is missing exactly the names states are usually
called. Both travel on the palette response.

### Still outstanding: Q2, per-state images

Not built, and not merely unstarted — there is a design question in the way.

A per-state image has to render *the bloodied one*, so the prompt must say
`bloodied`. But `bloodied` is a lexicon word, and the containment guarantee is
that a prompt states no attribute the garment did not specify or choose. A
state name in the prompt trips `inventedAttributes` unless the allowed set is
widened to include it — which is a real change to what the invention guarantee
means, not a plumbing detail.

The honest form of that change is probably "a state name is an allowed
attribute *for the image of that state*", but it needs deciding rather than
assuming. Building it without deciding would either weaken the check silently
or produce an image path that fails its own guard.
