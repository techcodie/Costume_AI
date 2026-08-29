/**
 * WHICH PATH A GARMENT RENDERS THROUGH, AND WHAT IT COSTS TO SAY SO.
 *
 * Two claims are load-bearing and neither is visible by looking at a picture:
 *
 *   1. A garment with a chosen colour goes through the SWATCH path, because
 *      the word path measured mean dE 41.76 against 7.62 and never once landed
 *      inside the threshold the picker itself calls a match.
 *   2. The QUOTE knows that. The swatch adds ~1030 input tokens and nearly
 *      doubles a garment image, so a quote that ignored it would be about half
 *      — a user told the cheap price and billed the dear one, which is the
 *      cost-estimate defect this codebase already carries two scars from.
 */
import { describe, expect, it } from 'vitest';

import { pathForGarment, pathForPlate, withoutColour } from '../src/images/render-path.js';
import { estimateImageUsd, TOKEN_MODEL } from '../src/images/estimate.js';
import { promptFor } from '../src/images/garment-image.js';
import type { SpecifiedAttribute } from '../src/images/attributes.js';

/** A palette that knows nothing, so resolution falls to the word table. */
const NO_PALETTE = (): null => null;

describe('which path a garment renders through', () => {
  it('takes the swatch when a chosen colour has a hex on the palette', () => {
    const decision = pathForGarment({
      specified: [], chosen: [{ kind: 'colour', word: 'wine' }],
      storedHex: (w) => (w === 'wine' ? '#722f37' : null),
    });
    expect(decision.path).toBe('swatch');
    expect(decision.hex).toBe('#722f37');
    expect(decision.reason).toBe('chosen-colour');
  });

  it('prefers the palette hex over the representative for the same word', () => {
    /*
     * A designer who picked a specific burgundy must get THAT burgundy, not
     * our representative point for the word. The stored value is a decision
     * somebody made; the table is only a stand-in for when they have not.
     */
    const stored = pathForGarment({
      specified: [], chosen: [{ kind: 'colour', word: 'burgundy' }],
      storedHex: () => '#5c0a1e',
    });
    const derived = pathForGarment({
      specified: [], chosen: [{ kind: 'colour', word: 'burgundy' }], storedHex: NO_PALETTE,
    });
    expect(stored.hex).toBe('#5c0a1e');
    expect(derived.hex).toBe('#800020');
    expect(stored.hex).not.toBe(derived.hex);
  });

  it('still takes the swatch when the palette has no hex but the word resolves', () => {
    // Measured: 67 of 68 swatch-path garments across both scripts resolve this
    // way, because a palette proposed from the script stores words, not hexes.
    const decision = pathForGarment({
      specified: [], chosen: [{ kind: 'colour', word: 'navy' }], storedHex: NO_PALETTE,
    });
    expect(decision.path).toBe('swatch');
    expect(decision.hex).toBe('#000080');
  });

  it('falls back to words when nothing has been chosen, and says which', () => {
    const decision = pathForGarment({ specified: [], chosen: [], storedHex: NO_PALETTE });
    expect(decision.path).toBe('word');
    expect(decision.hex).toBeNull();
    /*
     * The REASON is distinct from an unresolvable colour on purpose. One sends
     * a designer to pick a colour; the other means we hold a word we cannot
     * draw. Collapsing them would send half of them to the wrong place.
     */
    expect(decision.reason).toBe('no-colour-anywhere');
  });

  it('falls back to words for a colour it cannot draw, keeping the word', () => {
    const decision = pathForGarment({
      specified: [], chosen: [{ kind: 'colour', word: 'heliotrope' }], storedHex: NO_PALETTE,
    });
    expect(decision.path).toBe('word');
    expect(decision.reason).toBe('unresolvable-colour');
    // The word survives, so a screen can say WHICH colour could not be drawn.
    expect(decision.word).toBe('heliotrope');
  });

  it('ignores non-colour attributes when deciding', () => {
    const decision = pathForGarment({
      specified: [], chosen: [{ kind: 'material', word: 'wool' }, { kind: 'pattern', word: 'herringbone' }],
      storedHex: NO_PALETTE,
    });
    expect(decision.path).toBe('word');
    expect(decision.reason).toBe('no-colour-anywhere');
  });

  /*
   * ── THE WRITER'S COLOUR RENDERS FROM A SWATCH TOO ──
   *
   * Measured: 46 of 1045 garments have a colour the script states, all 46
   * resolve to a hex, and 0 of them have a chosen colour — the sets are
   * disjoint because the proposer skips what the script already describes. So
   * reading only `chosen` left every one of them on the word path at mean
   * dE 41.76 with a hex one lookup away.
   */
  it('takes the swatch from a colour the SCRIPT specifies', () => {
    const decision = pathForGarment({
      specified: [{ kind: 'colour', word: 'navy' }],
      chosen: [],
      storedHex: NO_PALETTE,
    });
    expect(decision.path).toBe('swatch');
    expect(decision.hex).toBe('#000080');
    expect(decision.reason).toBe('specified-colour');
    expect(decision.colourFrom).toBe('specified');
    // OURS, and it says so. `navy` -> #000080 is a consistent reading, not a pick.
    expect(decision.hexFrom).toBe('representative');
  });

  it('lets a CHOSEN colour outrank the script, because that is a deliberate override', () => {
    /*
     * A designer who sets a colour on a garment the writer already described
     * has overruled the script on purpose. The picture follows the designer,
     * and the record still holds both separately.
     */
    const decision = pathForGarment({
      specified: [{ kind: 'colour', word: 'navy' }],
      chosen: [{ kind: 'colour', word: 'burgundy' }],
      storedHex: NO_PALETTE,
    });
    expect(decision.word).toBe('burgundy');
    expect(decision.colourFrom).toBe('chosen');
    expect(decision.reason).toBe('chosen-colour');
  });

  it('says a hex was PICKED when the palette holds one for the script\'s word', () => {
    const decision = pathForGarment({
      specified: [{ kind: 'colour', word: 'navy' }],
      chosen: [],
      storedHex: (w) => (w === 'navy' ? '#0b1f3a' : null),
    });
    expect(decision.hex).toBe('#0b1f3a');
    expect(decision.hexFrom).toBe('palette');
    // The WORD is still the writer's, even though the hex is a person's.
    expect(decision.colourFrom).toBe('specified');
  });

  it('DOES NOT TURN THE SCRIPT\'S COLOUR INTO A CHOICE', () => {
    /*
     * ── THE GUARD, AND IT IS THE POINT OF THE FEATURE ──
     *
     * This function returns a RENDERING decision. If its answer were ever
     * written back as a `chosen` row it would launder the script's words into
     * ours, and nothing downstream could tell a writer's colour from a
     * designer's — which is the whole reason the two sets are separate.
     *
     * Asserted structurally: the input arrays are frozen, so any attempt to
     * mutate `chosen` here throws rather than passing quietly.
     */
    const chosen: SpecifiedAttribute[] = [];
    const specified: SpecifiedAttribute[] = [{ kind: 'colour', word: 'navy' }];
    Object.freeze(chosen);
    Object.freeze(specified);
    const decision = pathForGarment({ specified, chosen, storedHex: NO_PALETTE });
    expect(decision.path).toBe('swatch');
    // `chosen` is untouched — the decision did not add to it.
    expect(chosen).toEqual([]);
    /*
     * And the decision NAMES the provenance rather than flattening it, so a
     * caller cannot mistake this for something a designer did.
     */
    expect(decision.colourFrom).toBe('specified');
  });

  it('NEVER sends a swatch for a plate — one garment, one swatch', () => {
    /*
     * A sheet carries several garments and the endpoint takes one reference
     * image, so a swatch would be one colour governing all of them, with the
     * association existing only in prose. Nothing afterwards could check it.
     */
    expect(pathForPlate().path).toBe('word');
    expect(pathForPlate().hex).toBeNull();
    expect(pathForPlate().reason).toBe('plate');
  });
});

describe('the colour leaves the text when the swatch carries it', () => {
  it('drops the colour and keeps everything else', () => {
    const kept = withoutColour([
      { kind: 'colour', word: 'navy' },
      { kind: 'material', word: 'wool' },
      { kind: 'pattern', word: 'herringbone' },
    ]);
    expect(kept.map((a) => a.kind)).toEqual(['material', 'pattern']);
  });

  it('names the attached image as a reference, or an edits call returns a rectangle', () => {
    const withSwatch = promptFor('overcoat', [], true);
    const without = promptFor('overcoat', [], false);
    expect(withSwatch).toContain('flat colour reference');
    expect(withSwatch).toContain('not a picture to modify');
    // The word path must not mention an attachment it is not sending.
    expect(without).not.toContain('attached image');
  });
});

describe('the quote knows which path it is quoting', () => {
  it('prices the swatch higher than the word for the same garment', () => {
    const word = estimateImageUsd({
      scope: 'garment', garmentCount: 1, hasAttributeBlock: true, rendersFromSwatch: false,
    });
    const swatch = estimateImageUsd({
      scope: 'garment', garmentCount: 1, hasAttributeBlock: true, rendersFromSwatch: true,
    });
    expect(swatch.usd).toBeGreaterThan(word.usd);
    expect(swatch.assumedInputTokens - word.assumedInputTokens)
      .toBe(TOKEN_MODEL.swatch.imageTokens);
  });

  it('is close to the measured swatch price, not half of it', () => {
    /*
     * THE NUMBER THAT MATTERS. Seven real edits calls came back at $0.011050
     * to $0.011265. A quote must land there rather than at the word path's
     * $0.006055 — that gap IS the defect this guards.
     */
    const swatch = estimateImageUsd({
      scope: 'garment', garmentCount: 1, hasAttributeBlock: true, rendersFromSwatch: true,
    });
    expect(swatch.usd).toBeGreaterThan(0.0095);
    expect(swatch.usd).toBeLessThan(0.0130);
  });

  it('says a swatch quote rests on a thin measurement', () => {
    // One isolated observation of the image's token cost, corroborated by six
    // totals. That doubt is stated rather than smoothed over.
    expect(estimateImageUsd({
      scope: 'garment', garmentCount: 1, hasAttributeBlock: false, rendersFromSwatch: true,
    }).thinlyMeasured).toBe(true);
    expect(TOKEN_MODEL.swatch.observations).toBe(1);
  });

  it('does not charge a plate for a swatch it never sends', () => {
    const plate = estimateImageUsd({
      scope: 'costume', garmentCount: 12, hasAttributeBlock: true, rendersFromSwatch: false,
    });
    const asIfSwatch = estimateImageUsd({
      scope: 'costume', garmentCount: 12, hasAttributeBlock: true, rendersFromSwatch: true,
    });
    expect(plate.usd).toBeLessThan(asIfSwatch.usd);
  });
});
