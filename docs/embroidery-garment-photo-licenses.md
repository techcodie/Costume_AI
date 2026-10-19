# Embroidery Studio — real garment photo licences

Two real, properly-licensed t-shirt photographs, shipped as product assets
(`apps/web/public/embroidery/garment-photo-{white,black}-tee.jpg`) — the
first real photographic garment bases this product has ever shipped. See
`docs/photographic-garment-asset-brief.md` for the earlier, stricter
("one base photo, recolourable into every colour") effort this sidesteps:
by sourcing a SEPARATE photo per colour instead of one photo to be
recoloured, the hard blocker that effort hit (needing strong directional
lighting specifically so a recolour technique has enough luminance range
to work) no longer applies — each photo only needs to look right in its
own, already-correct colour.

| File | Garment | Source | Licence | Photographer | Date obtained |
|---|---|---|---|---|---|
| `garment-photo-white-tee.jpg` | White, flat lay, no print | [Pexels](https://www.pexels.com/photo/white-t-shirt-on-white-surface-12039633/) | [Pexels License](https://www.pexels.com/license/) | mockupbee | 2026-10-19 |
| `garment-photo-black-tee.jpg` | Black, on a hanger, no print | [Pexels](https://www.pexels.com/photo/a-black-shirt-hanging-on-the-wall-8532616/) | [Pexels License](https://www.pexels.com/license/) | Hanna Pad (@anna-nekrashevich) | 2026-10-19 |

## Licence terms, as they apply here

Confirmed directly against [pexels.com/license](https://www.pexels.com/license/)
before using either photo (not assumed from the "free" label alone):

- **Commercial use is explicitly covered** — the licence page's own
  examples include e-commerce use.
- **Attribution is not required** (credit is optional, not necessary).
- **Modification is explicitly allowed** ("edit them as you like") — this
  product composites embroidery onto these photos, which is exactly that.
- Restrictions that do **not** apply here: no trademark/brand use, no
  identifiable person (both photos show nobody), no unaltered resale as a
  standalone stock image, no redistribution on another stock platform.

## What this is, and is not, approved for

This is the **technical/licence vetting only** — the automated half of
what `docs/photographic-garment-asset-brief.md` §10 calls the full
approval bar for a photographic garment asset. That document's own two
human gates still apply and are **not satisfied by this file**:

- **Visually reviewed** — a named human has opened the full-resolution
  photograph and confirmed it looks right for this use.
- **Licence verified** — a named human has independently confirmed the
  licence actually permits this product's real commercial use (this
  document is the research toward that, not a substitute for a person
  making the call).

Both photos are visually inspected and described in the Phase 56
checkpoint (`docs/ai-context/2026-10-19.md`), but that is this agent's
own description, not the sign-off the brief requires. **Treat these as
staged for review, not production-approved**, until a named person
confirms both.

## Why only two colours, for now

Grey, navy, and red/maroon candidates were searched and rejected this
phase — a V-neck tunic miscategorised as a t-shirt, a well-lit trio of
shirts too overlapped to isolate one clean garment, and several
navy/red searches that only surfaced people wearing shirts, multi-colour
packs, or paid stock. This matches this project's own prior documented
experience (`docs/photographic-garment-asset-brief.md`, Phases 33-34):
clean, isolated, freely-licensed product photography of a *specific*
plain colour is genuinely thin, even though white and black are
abundant. Expanding the colour set is explicitly left as follow-up work,
not blocked on anything structural — the integration built in Phase 56
takes any further photo meeting this same bar with no code changes
beyond adding it to the garment list.
