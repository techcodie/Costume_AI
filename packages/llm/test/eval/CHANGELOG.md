# Eval label changelog

`test/eval/labels/` and `test/eval/real-labels/` are the source of truth for
scoring. A label changed after a run has been scored against it changes what
every past number meant, so every change is recorded here with its reasoning.

`mood_source` moves from `drafted` to `human-corrected` and **must never be
edited again by anything but a human**.

---

## 2026-08-15

### `custom-kitchen-end` — `present_characters`

| | |
|---|---|
| **Old** | `["WYN", "COLM"]` |
| **New** | `[]` |
| **Ruled by** | Repo owner, after an audit of all 19 delta labels |

**THE NAMES APPEAR NOWHERE IN THE SCENE.** The entire body is:

> THE KITCHEN
> The radio still going. Neither of them has sat down and
> the letter is on the table between the two chairs.

"Neither of them" establishes that two people are present. It does not name
them. WYN and COLM are knowable only from OTHER scenes in the same fixture,
and the model is given one scene at a time.

**Worse than unanswerable: answerable only via a NEIGHBOUR.** At batch size 8
the two names do appear in the payload — in a different scene sharing the
call, which the prompt explicitly says is unrelated ("Judge each scene on its
own — a scene sharing a call with others is not related to them"). So a model
scoring this label would be rewarded for ignoring an instruction, and at
batch size 1 the same label is unanswerable. **The same label graded
differently depending on batch size.**

That is the sharpest possible statement of the rule this produced:

> A ground-truth label that cannot be answered from the payload the model
> receives is not a label. It is a trap, and it scores the harness rather
> than the model.

Now enforced by a test rather than by review — see
`test/eval/harness.test.ts`, "every labelled delta is answerable from the
scene's own section". It was that test, not the hand audit, that found the
neighbour mechanism: the first pass searched the whole batch payload and
reported all 18 labels answerable.

**Denominator: delta recall is now over 16, not 19.** Recorded because a rate
whose denominator moved silently is the exact failure documented in
`docs/parser-design.md` §4.

RECORDED RATHER THAN DELETED because "no correct answer exists from a single
scene" is a finding about the label set. A silent removal loses it.

## 2026-08-13

### `romance-kitchen-reconciliation` — `mood_tag`

| | |
|---|---|
| **Old** | `romantic` / "Romantic / Sitting Beside Him" (drafted) |
| **New** | `tense` / "Tense / It Was Not About the Boat" (human-corrected) |
| **Ruled by** | Repo owner, explicitly |

**Reasoning, in the owner's terms.** The v2 definition of `romantic` is
*intimacy, attraction, longing*. Reconciliation without attraction is not
romantic. **A ROMANTIC badge tells a designer the look has to land
romantically**, and two people settling an argument at a kitchen table at dawn
does not need that from wardrobe.

The replacement tag is `tense` on the definition's own terms: the real thing is
still under the table. The scene's last exchange is "I am sorry about the boat"
/ "It was not about the boat" — what it *was* about is never said.

**Consequence for the v1→v2 comparison, and it matters.** `romantic` fell from
0.600 to 0.200 between prompt v1 and v2, which read as the largest regression
in the run. It was not a regression. The v2 prompt gave the model the owner's
definition, the model applied it correctly, and it diverged from a DRAFTED
LABEL that was wrong. **v2 must not be read as worse than v1 on this class.**

This is the first entry in the correction-rate column, and it is exactly the
case that column exists to surface: a drafted label disagreeing with the
taxonomy it was supposed to be drafted against.
