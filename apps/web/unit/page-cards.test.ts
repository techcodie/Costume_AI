/**
 * SIR'S PROFILE CARDS, THE DESIGN AS A PAGE APPLIES IT (lib/page-cards.ts).
 *
 * Pinned:
 *   - a key the design does not have adds no property and no attribute, so
 *     that part of the card stays the page's own; an empty design adds
 *     nothing but the page's name;
 *   - a design read back keeps only what 0216 would keep: a colour that is
 *     not #rrggbb, a size outside his sliders, a font or part that is not
 *     offered are left out, never guessed;
 *   - the parts offered are each page's own.
 */
import { describe, expect, it } from 'vitest';

import { asDesign, CARD_PARTS, designAttrs } from '../lib/page-cards';

describe('a page card design', () => {
  it('adds one property and one attribute per key it has, and nothing for the keys it does not', () => {
    expect(designAttrs('shop', {})).toEqual({ style: {}, data: { 'data-pcd': 'shop' } });
    const a = designAttrs('fl', { bg: '#fff4e6', rad: 12, tf: 'Georgia', hide: ['stats', 'poster'] });
    expect(a.style).toEqual({ '--pcd-bg': '#fff4e6', '--pcd-rad': '12px', '--pcd-tf': 'Georgia, serif' });
    expect(a.data).toEqual({ 'data-pcd': 'fl', 'data-pcd-bg': '', 'data-pcd-rad': '', 'data-pcd-tf': '', 'data-pcd-hide': 'stats poster' });
  });

  it('reads back only what the database would keep', () => {
    expect(asDesign('shop', null)).toBeNull();
    expect(asDesign('shop', ['bg'])).toBeNull();
    expect(asDesign('shop', {
      bg: 'red', tc: '#000000;background:url(x)', btn: '#6a4fd0', rad: 41, ts: 20, w: 300, fit: 'stretch', tf: 'Comic Sans', hide: ['maker', 'stats', 3],
    })).toEqual({ btn: '#6a4fd0', ts: 20, hide: ['maker'] });
  });

  it('offers each page its own parts', () => {
    expect(CARD_PARTS.shop.map(([k]) => k)).toContain('maker');
    expect(CARD_PARTS.fl.map(([k]) => k)).not.toContain('maker');
    expect(CARD_PARTS.merch).toEqual(CARD_PARTS.ds);
  });
});
