import { describe, expect, it } from 'vitest';

import { CATEGORIES } from '../lib/tailors';
import { NETWORK, networkFigures, type NetworkVendor } from '../lib/vendor-network';

const vendor = (kind: string, activeOrders: number, reviewAverage: number | null, reviewCount: number, retiredAt: string | null = null): NetworkVendor =>
  ({ kind, retiredAt, stats: { activeOrders, reviewAverage, reviewCount } });

describe('Vendor Network', () => {
  it('has a library chip for each of its four cards', () => {
    expect(NETWORK).toHaveLength(4);
    for (const c of NETWORK) expect(CATEGORIES.find((x) => x.key === c.key)?.kinds).toEqual([c.key]);
  });

  it('counts a category from its own working workshops, and weighs the rating by reviews', () => {
    const list = [vendor('print', 2, 5, 1), vendor('print', 1, 3, 3), vendor('print', 9, 1, 9, '2026-01-01'), vendor('fabric', 4, null, 0)];
    expect(networkFigures(list, 'print')).toEqual({ vendors: 2, activeOrders: 3, rating: 3.5 });
    expect(networkFigures(list, 'fabric')).toEqual({ vendors: 1, activeOrders: 4, rating: null });
    expect(networkFigures(list, 'tailor')).toEqual({ vendors: 0, activeOrders: 0, rating: null });
  });
});
