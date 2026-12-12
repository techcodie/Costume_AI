/**
 * WHERE A PRODUCT STANDS ON THE SHOP (lib/shop-where.ts). Sir added a product in the admin panel's Shop on 13 December
 * 2026 and it was stored but seen nowhere: it was Pending, under a brand that was Pending too. The admin's message
 * after a save now says whether the product is on the Shop and, when it is not, every reason, with what to click.
 */
import { describe, expect, it } from 'vitest';

import { whereOnShop } from '../lib/shop-where';

const verified = { name: 'Vesna Atelier', status: 'Verified' };
const pending = { name: 'Vesna Atelier', status: 'Pending' };

describe('whereOnShop', () => {
  it('a Live product of a Verified brand is on the Shop', () => {
    expect(whereOnShop('Live', verified)).toBe('it is on the Shop now');
  });

  it('names both reasons when the product and its brand are both Pending, which is what sir met', () => {
    const said = whereOnShop('Pending', pending);
    expect(said).toMatch(/^not on the Shop yet: /);
    expect(said).toContain('waiting for approval (Approve it in Products)');
    expect(said).toContain('Vesna Atelier is not verified yet (Verify it in Brands)');
  });

  it('a Live product of an unverified brand is off the Shop because of the brand alone', () => {
    const said = whereOnShop('Live', pending);
    expect(said).toContain('Vesna Atelier is not verified yet');
    expect(said).not.toContain('approval');
  });

  it('a Hidden or Rejected product says to set it Live; a suspended brand says so', () => {
    expect(whereOnShop('Hidden', verified)).toBe('not on the Shop yet: it is Hidden (set its status to Live)');
    expect(whereOnShop('Rejected', { name: 'Dragutin Tailoring', status: 'Suspended' }))
      .toBe('not on the Shop yet: it is Rejected (set its status to Live); and Dragutin Tailoring is suspended');
  });

  it('never says "on the Shop" without the brand: an unread brand is a reason, not a pass', () => {
    expect(whereOnShop('Live', undefined)).toBe('not on the Shop yet: its brand could not be read');
  });
});
