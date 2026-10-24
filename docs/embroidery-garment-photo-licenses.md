# Embroidery Studio — real garment photo licences

Two real, properly-licensed t-shirt photographs, shipped as product assets
(`apps/web/public/embroidery/garment-photo-{white,grey}-tee.png`) — the
first real photographic garment bases this product has ever shipped. See
`docs/photographic-garment-asset-brief.md` for the earlier, stricter
("one base photo, recolourable into every colour") effort this sidesteps:
by sourcing a SEPARATE photo per colour instead of one photo to be
recoloured, the hard blocker that effort hit (needing strong directional
lighting specifically so a recolour technique has enough luminance range
to work) no longer applies — each photo only needs to look right in its
own, already-correct colour.

**RE-SOURCED once already.** The original white/black pair (a grey-
background flat lay and a hanging shot with strong diagonal window-light
shadows) was reported back as reading like amateur product photos rather
than the clean studio quality a reference site (placeit.net) sets as the
bar. Both were replaced. The table below is the current, shipped pair.

| File | Garment | Source | Licence | Photographer | Date obtained |
|---|---|---|---|---|---|
| `garment-photo-white-tee.png` | White, flat lay, no print, background alpha-matted out | [Pexels](https://www.pexels.com/photo/a-blank-white-shirt-12025472/) | [Pexels License](https://www.pexels.com/license/) | Mr. Mockup (@mr-mockup-2312788) | 2026-10-20 |
| `garment-photo-grey-tee.png` | Heathered sage-grey, on a hanger, no print, background alpha-matted out | [Shopify Burst](https://www.shopify.com/stock-photos/photos/grey-t-shirt) | [Burst License](https://www.shopify.com/stock-photos/legal/terms) ("Licensed Photos") | Shopify Partners | 2026-10-20 |

Both downloaded at native resolution (white: 7600×5066; grey: 7952×5304),
re-encoded to 2000px-wide, then had their studio background **removed**
(alpha channel set to 0 outside the garment's own silhouette, feathered
2px at the edge) — see "Containment" below for why. Both licences
explicitly permit this ("edit them as you like" / "adapt"). RGB pixels
inside the garment silhouette are untouched: no crop, no recolour, no
retouch — the edit only ever removes pixels outside the garment, never
changes one inside it.

## Containment — why the background was removed

A real photographed garment is an opaque rectangle with no alpha
channel, so neither compositor (`composeOnGarment`,
`composePrintOnGarment`) had anything to clip a design TO — a design
dragged past the garment's own edge rendered on the photo's own
background instead of disappearing, which both checkpoints since Phase
56 recorded as a known, accepted v1 limitation. The user later made this
an explicit requirement ("must not go out from the t-shirt").

Fixed by giving each photo a REAL alpha silhouette — background pixels
set fully transparent, garment pixels left fully opaque, a 2px feather
at the boundary so the cut doesn't look jagged — then adding the
identical silhouette `destination-in` clip `composePrintOnGarment`
already had (Phase 16/17) to `composeOnGarment` as well, which never had
one. Both compositors now refuse to draw a single design pixel outside
wherever the loaded garment image is actually opaque, verified by
dragging a design well past the sleeve/hem on both photos, in both
Embroidery Studio and Movie Merchandise, and confirming it renders as
fully invisible (not merely dimmed or spilling onto the backdrop) rather
than asserted from the code alone.

Segmentation method, since it differed per photo and is worth recording:
the white photo (shirt and background both near-neutral, overlapping
luminance ranges — 177-240 vs 208-225, measured directly, no clean global
threshold exists) used a 1D "shrink-wrap from four directions" scan —
per row and per column, from each edge inward, tracking a slowly-adapting
local reference colour and stopping only once it crosses a threshold
step, independently per direction, keeping a pixel as background only
where every direction agrees. The grey photo's white-painted-brick
backdrop defeated that same scan (its mortar lines are small but hard
edges, breaking the 1D trackers every few pixels) but turned out to have
a much stronger, more reliable signal available: the brick is almost
perfectly neutral (R≈G≈B, measured directly) while the heathered shirt
consistently reads greener (G − R of roughly 14-16 across six sample
points) and darker — a direct two-condition per-pixel classifier, then a
largest-connected-component cleanup pass to discard the handful of
brick-texture pixels that passed the test in isolation.

## Licence terms, as they apply here

### White tee — Pexels License

Confirmed directly against [pexels.com/license](https://www.pexels.com/license/)
before using the photo (not assumed from the "free" label alone):

- **Commercial use is explicitly covered** — the licence page's own
  examples include e-commerce use.
- **Attribution is not required** (credit is optional, not necessary).
- **Modification is explicitly allowed** ("edit them as you like") — this
  product composites embroidery onto the photo, which is exactly that.
- Restrictions that do **not** apply here: no trademark/brand use, no
  identifiable person, no unaltered resale as a standalone stock image, no
  redistribution on another stock platform.

### Grey tee — Shopify Burst License ("Licensed Photos")

**Chosen deliberately over a murkier trade-off, with the user's explicit
sign-off**: after checking roughly 15 real candidates across Pexels,
Unsplash, and Burst, no black or dark-neutral t-shirt photo existed
anywhere at this same clean-studio quality bar — confirmed, not assumed,
including probing Burst's own CDN for plausible "black t-shirt" filenames
directly (`black-tshirt`, `black-shirt`, `blank-black-t-shirt`, etc. —
all resolve to Burst's soft-404 page, not a real photo). This grey photo
was the closest clean match found anywhere, and black was **dropped
entirely** rather than kept at the old, visibly worse quality — see
"Why only two colours" below.

Confirmed directly against
[shopify.com/stock-photos/legal/terms](https://www.shopify.com/stock-photos/legal/terms).
Burst splits its catalogue into two licence tiers; this photo is a
**"Licensed Photo"** (the page's own "License: Burst Some Rights
Reserved" badge), not the simpler CC0 "Creative Commons Photo" tier the
white photo's source library effectively matches:

- **Commercial use**: "free to adapt and use the Licensed Content for
  free for commercial and noncommercial purposes."
- **Attribution**: not required, though encouraged.
- **Modification**: permitted ("adapt").
- **The restriction that makes this tier different**: "not permitted to
  sell any unaltered Licensed Content as digital photo files or in any
  other form," and may not "offer the Licensed Content for sale in any
  way."
- **Why this is read as compatible with how the photo is actually used
  here**: the photo is never sold, downloaded, or distributed as a file
  in its own right — it is a static asset rendered inside the product,
  always with embroidery composited on top for anyone using the garment
  -base picker. Nobody using CostumeAI can extract the original,
  unaltered photo from it the way buying a stock-photo file would. This
  reading is **not a legal determination**; it is the basis on which a
  human (the user, informed of this exact trade-off before choosing this
  option) approved using it.

## What this is, and is not, approved for

This is the **technical/licence vetting only** — the automated half of
what `docs/photographic-garment-asset-brief.md` §10 calls the full
approval bar for a photographic garment asset. That document's own two
human gates still apply, and the **licence verification** gate for the
grey photo specifically has a real, narrow basis recorded above (not a
blanket sign-off) — but the **visual review** gate is not satisfied by
this file alone:

- **Visually reviewed** — a named human has opened the full-resolution
  photograph and confirmed it looks right for this use.
- **Licence verified** — a named human has independently confirmed the
  licence actually permits this product's real commercial use. For the
  white photo this is straightforward (Pexels License, no carve-outs
  relevant here). For the grey photo, the basis is recorded above and
  needs a named person's explicit agreement with that reading, not just
  this document's own restatement of it.

Both photos are visually inspected and described in the Phase 56
checkpoint (`docs/ai-context/2026-10-19.md`), but that is this agent's
own description, not the sign-off the brief requires. **Treat these as
staged for review, not production-approved**, until a named person
confirms both.

## Why only two colours, for now

Black was searched for specifically and explicitly **dropped rather than
replaced**: of roughly 15 real candidates checked (downloaded and
visually inspected, not judged from a text description) across Pexels,
Unsplash, and Shopify's Burst library, every one failed on a printed
logo, multiple overlapping garments, a hand or person in frame, or a
crumpled pile with a visible brand tag — Burst has no plain black t-shirt
in its catalogue at all (confirmed by probing its CDN directly for
plausible filenames, all of which 404). Grey was accepted in black's
place as the closest clean, dark-neutral match found anywhere.

Navy and red/maroon were not re-attempted this round — the prior
sourcing pass (Phase 56's first attempt) already found nothing clean and
freely-licensed for those, and that search was not repeated here. This
matches this project's own prior documented experience
(`docs/photographic-garment-asset-brief.md`, Phases 33-34): clean,
isolated, freely-licensed product photography of a *specific* plain
colour is genuinely thin. Expanding the colour set is explicitly left as
follow-up work, not blocked on anything structural — the integration
takes any further photo meeting this same bar with no code changes
beyond adding it to the garment list.
