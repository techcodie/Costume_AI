# What a costume record is keyed on, and why there are two keys

A costume plot lists a **change** — a new costume — its **description**, and the
**scenes it is worn in**. The description belongs to the change; the scene list
is an attribute of it.

That sentence is the whole of this document. Two keys exist because two kinds of
record hang off a costume and they stand in opposite relationships to that scene
list.

| key | shape | answers | moves when |
|---|---|---|---|
| `costume_key` | `c:<CHARACTER>:sha256(derived scene keys)` | **which span is this** | the extent changes |
| `change_key` | `c:<CHARACTER>:<first scene's derived key>` | **which change is this** | never, while the change begins where it began |

Both live in `budget/costumes.ts`. `deriveCostumes` sets both on every span.

**Which column went, precisely:** 0058 dropped **`garment_choices.costume_key`**
and nothing else. `costume_looks.costume_key`, `costume_images.costume_key` and
`garment_states.costume_key` are all untouched and still hold the span-extent
hash. "`costume_key` untouched" below always means the *identity function* in
`costumes.ts`, which is unchanged; only the one column on the one table was
replaced by `change_key`.

## The rule

**An identity derived from a set is destroyed by editing the set.**

So: if a record describes a thing whose extent can be edited, key it on **where
the thing begins**, not on its extent.

`costume_key` is a hash over the span's scene set. Splitting a span — which is a
first-class operation, `costume_split`, and now a button on the continuity
panel — produces two new sets and therefore two new keys. Any record keyed on the
old one belongs to neither half.

## What that cost, measured

On a scratch copy of the dev database, through the real endpoint:

```
BEFORE   56 spans, 12 choice keys, 109 rows, ORPHANED 0
POST /v1/scripts/:id/operations   kind=costume_split      (accepted, seq 6)
AFTER    57 spans, 12 choice keys, 109 rows, ORPHANED 1 key / 3 rows
```

No error. No conflict. No warning. The rows stayed in the table addressed by a
key nothing would ask for again, and the screen looked correct afterwards.

**The three rows in that instance all held `chosen: []`** — empty proposals, not
decisions a designer had made — so nothing visible was lost that time. The
mechanism is what matters: it destroys whatever is there, and on the same
database four other spans carry between 6 and 16 garments with real chosen
values.

## Why the span hash is right for a look and wrong for a choice

`costume_looks` stays keyed on `costume_key`, deliberately.

A **look** is an answer computed across a specific set of scenes. When the set
changes the answer no longer describes it, and the look must stop matching — the
costume then correctly reads as *undescribed* until somebody asks again. That is
the behaviour `budget/costumes.ts` documents on `Costume.id`, and it is why
`costume_key` was moved OFF character-plus-first-scene: after a split the first
half kept its key and silently kept the parent's outfit, an answer computed over
four scenes now describing one.

A **choice** is a designer's decision about a garment on a change. It does not
describe an extent, so editing the extent must not touch it. After a split the
first half is still the same change and keeps its choices; the second half is a
new change with nothing said about it yet.

Same key shape, opposite verdict, because the two records mean different things.
Getting this backwards in either direction loses data silently.

## The read path, and what "survives" actually means

Presence in the table is not the claim. The claim is that **the designer still
sees their choice**, and the path that decides it is:

```
GET /v1/scripts/:id/budget
  -> choiceFor(c.changeKey, garment.item)
  -> costumes[].garments[].chosen
  -> CostumeWorkspace -> CostumeDetail -> CostumeRecord
```

Verified end to end on a span carrying **15 garments with visible chosen
attributes**, split mid-span:

```
BEFORE   scenes=5   visible choices: 15 garments
SPLIT    2 new spans; both render 0 garments
RE-ASK   a look now exists for both halves
         half scenes=1   KEPT the anchor   visible choices: 15 garments
         half scenes=4   new change        visible choices:  0 garments
```

**Note the middle line, because it is not obvious.** Immediately after a split
neither half renders any garment at all: the budget payload builds `garments`
from the stored look, the look is keyed on the extent, and it correctly did not
follow. So a choice is not visible again until a look exists for the new span.
The choice is preserved; it is not *displayed* until the costume is described
again. Before this change it was not preserved either, and re-asking brought
back an outfit with every attribute decision missing.

## This key shape is the future `choose_garment` payload, on purpose

`c:<CHARACTER>:<scene key>` is a character plus a scene reference — exactly what
`costume_split` already anchors on, and what replays onto the next draft.

`choose_garment` is declared in the operation vocabulary and written by nothing:
choices currently go to the `garment_choices` table via `PUT /choices`, outside
the log, so they do not appear in `/history`, cannot be undone, and are not
replayed. When that moves onto the log, the operation body carries this anchor
and the migration is writing **the event**. It is not re-keying the record a
second time.

## What did NOT become impossible

**A re-parse that drops the anchor scene still orphans the choice**, and this
change does not address it. If the scene a change begins at stops existing —
its fingerprint moves, it is merged away, or the draft no longer contains it —
then no current span begins there and the rows are unreachable, exactly as
before.

How it surfaces: `PATCH /v1/scripts/:id/reparse` reports it, in the response, as

```
orphanedChoices: "N design decisions whose change no longer begins anywhere"
```

reported whether or not it is zero, so the next re-parse has a baseline. That is
the only place it surfaces. **A split does not report it** — nothing counts
orphans on the operation path — and neither does any screen. So the residual
hazard is silent everywhere except a re-parse response that nothing renders.

The exposure today is small and measured: 7 re-parses have happened since the
140 choice rows were written, including a parser bump 0.5.0 → 0.6.0, and every
one matched 100% `byFingerprint` with `dropped: 0`. The anchors held because the
fingerprints never moved. That is the case this change is safe against, not
proof of the case it is not.

**And three other tables key on `costume_key` and were not touched:**

| table | rows in dev | same defect? |
|---|---|---|
| `costume_looks` | 899 | no — extent-sensitive is correct for a look |
| `costume_images` | 15 | **probably yes** — an image of a garment is a decision about a change, not about an extent |
| `garment_states` | 0 | **probably yes**, same argument; empty today, so nothing to lose yet |

`costume_images` already has an orphan count on the re-parse path for the same
reason. Neither was changed here because neither was measured, and this document
would rather name them than imply the class is closed.
