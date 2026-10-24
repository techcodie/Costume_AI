# Photographic garment asset brief

**Status: one asset needed, none acquired yet.** This is the complete,
standalone brief for the first photographic garment CostumeAI's
Merchandise Customizer needs. Hand this document directly to a
photographer, a stock-asset purchaser, or an authorised image
-generation operator — it does not assume the reader has read any
other project document.

Background: CostumeAI currently renders every garment as a
deterministic flat SVG illustration. The product's existing compositor
(`composeOnGarment`/`composePrintOnGarment`) already supports a real
photograph in place of that illustration with no code changes — the
only missing piece is a photograph that actually meets the bar below.
Five candidates have been examined and rejected (see
`docs/ai-context/2026-10-15.md`, "Phase 33"/"Phase 34" sections, for
the full record) — every rejection traces to this brief's own
requirements, most often **lighting**.

## 1. Exact initial garment

One **t-shirt**. This is CostumeAI's simplest existing product — one
recolourable secondary region (the collar) beyond the main body —
making it the right first target to prove the technique before a more
complex garment (a hoodie, with four regions) is attempted.

## 2. Camera angle and framing

Flat, front-on, perpendicular to the garment's own plane — a true
orthographic front view, not an angled or perspective shot. Garment
occupying roughly **35-55% of the total frame** by pixel area: close
enough to show real fabric detail, with enough surrounding margin for
a clean silhouette mask.

## 3. Background

One simple, flat, **mid-tone or saturated** background colour —
**not white or near-white**. A light garment against a light
background has repeatedly proven hard to separate cleanly (confirmed
directly: a background-removal attempt on exactly this combination
first produced a 99.7%-destroyed mask before being corrected). No
other objects in frame: no hanger, no price tag, no visible model.

## 4. Lighting — the single most important requirement

**Real directional studio lighting, producing genuine shadow depth
and bright highlights.** Every rejected candidate so far failed here,
not on resolution or cleanliness — professional "apparel mockup"
stock photography is usually lit intentionally FLAT (so a design
overlay reads cleanly), which is the opposite of what this technique
needs.

**The acceptance test is numeric, not a judgement call**: CostumeAI's
own `measureColourRange` function computes the luminance span (darkest
garment pixel to brightest, 0-1 scale) over the garment's own pixels.

| Span | Verdict |
|---|---|
| ≥ 0.55 | **Approved** — full light/medium/dark/saturated colour range |
| 0.35 - 0.55 | Marginal — some colours will not render convincingly |
| < 0.35 | Rejected |

The best candidate examined so far measured **0.404** (marginal) —
real but not enough directional contrast. A lighting setup with
visible, strong shadow under the sleeves, inside the collar, and along
the hem — not merely visible, genuinely deep — is what closes that
gap.

## 5. Fabric and material

Real weave/knit texture resolvable at normal viewing distance in the
final file. No heavy retouching that smooths folds and shadows away —
that would undo the lighting requirement above after the fact.

## 6. Minimum resolution

**Comfortably above 1600px on the long edge.** CostumeAI's existing
SVG renderer exports at 1600px wide; a photographic replacement
visibly softer than that at the same output size is a regression, not
an upgrade.

## 7. Silhouette and regional-mask requirements

Two deliverables beyond the photograph itself (see "Required
deliverables," below): a silhouette mask (opaque = garment, every
other pixel transparent) and a collar region mask (opaque = collar
only). Both must be **pixel-for-pixel the same dimensions as the
photograph** — CostumeAI's own validator rejects a mismatched mask
outright. The collar must be a genuinely separate, distinguishable
shape in the photograph (a crew-neck or contrast-trim collar reads
clearly; a collarless or identically-coloured collar does not give the
mask anything real to isolate).

## 8. Licence and ownership

One of:

- **CC0** (public domain dedication), or
- **CC BY** (attribution-only — **not** CC BY-SA/share-alike: a
  share-alike licence creates real complications for a proprietary
  commercial product and has already ruled out one otherwise-usable
  candidate), or
- An **original commission or paid licence** with documented,
  explicit commercial-use rights for this specific product.

Whichever applies, the deliverable must include: source/author name,
exact licence name, a URL to the licence's own text, and the date
obtained.

## 9. Required deliverables

1. The base photograph, meeting sections 1-6 above.
2. A silhouette mask (same pixel dimensions as the photograph).
3. A collar region mask (same pixel dimensions as the photograph).
4. Licence/attribution record per section 8.

## 10. Acceptance and rejection criteria

An asset is **not** approved merely because it exists or looks
attractive. CostumeAI's own contract (`lib/photographic-garments.ts`)
requires every one of the following before an asset may render in
production — four are automated, two require a named human:

| Gate | How it's cleared |
|---|---|
| Loadable | The photograph decodes successfully |
| Dimensions valid | Every mask matches the photograph's exact pixel size |
| Masks valid | `validateAssetMasks` returns zero issues (no empty/near-empty/excessive coverage, no region exceeding the silhouette, no region overlap) |
| Colour range approved | `measureColourRange` verdict is `'approved'` (span ≥ 0.55) — **not** `'marginal'` |
| Visually reviewed | A named human has opened the full-resolution photograph and every mask overlay together and confirmed they look right |
| Licence verified | A named human has independently confirmed the licence actually permits this product's real commercial use |

All six, together, are required — the product's own code
(`isReadyForProduction`) is structurally built so **no combination of
automated checks alone can mark an asset approved**; the two human
gates cannot be satisfied by any function, only by a recorded name and
date.

## What happens once this brief is satisfied

Measure the photograph and masks against `measureColourRange` and
`validateAssetMasks` (both already built and tested — no further
engineering needed to run them), record the two human sign-offs, and
the first `PhotographicGarmentAsset` is ready to register. Wiring it
into the Merchandise Customizer behind a clear photographic/vector
distinction is the next phase's own, comparatively small, task.
