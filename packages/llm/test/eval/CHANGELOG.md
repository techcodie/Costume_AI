# Eval label changelog

`test/eval/labels/` and `test/eval/real-labels/` are the source of truth for
scoring. A label changed after a run has been scored against it changes what
every past number meant, so every change is recorded here with its reasoning.

`mood_source` moves from `drafted` to `human-corrected` and **must never be
edited again by anything but a human**.

---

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
