/** Vendor Network's four categories, and each card's figures from the workshops on the list. */
export const NETWORK = [
  { key: 'tailor', title: 'Tailor Network', sub: 'Costumes, uniforms, period wear', tags: ['Costumes', 'Uniforms', 'Period'],
    about: 'Tailoring workshops for costumes, uniforms, period coats and aging effects. Fittings and trials included.' },
  { key: 'fabric', title: 'Fabric Resources', sub: 'Wool, silk, velvet, trims', tags: ['Wool', 'Silk', 'Trims'],
    about: 'Mills and suppliers for wool, silk, velvet, brocade and trims. Swatches, yardage and bulk orders.' },
  { key: 'print', title: 'Printing Resources', sub: 'Block, screen, digital', tags: ['Block', 'Screen', 'Digital'],
    about: 'Block, screen, digital and sublimation printers for prints, motifs and custom patterns on fabric.' },
  { key: 'embroidery', title: 'Embroidery Resources', sub: 'Zardosi, aari, chikan', tags: ['Zardosi', 'Aari', 'Chikan'],
    about: 'Hand and machine embroidery studios for zardosi, aari, chikan, mirror and sequin work.' },
] as const;

export interface NetworkVendor {
  kind: string;
  retiredAt: string | null;
  stats: { activeOrders: number; reviewAverage: number | null; reviewCount: number };
}

/** A category's workshops. The rating is the average of the team's reviews, or null where there are none. */
export function networkFigures(vendors: readonly NetworkVendor[], kind: string): { vendors: number; activeOrders: number; rating: number | null } {
  const own = vendors.filter((v) => v.kind === kind && v.retiredAt === null);
  const reviews = own.reduce((n, v) => n + (v.stats.reviewAverage === null ? 0 : v.stats.reviewCount), 0);
  const sum = own.reduce((n, v) => n + (v.stats.reviewAverage ?? 0) * v.stats.reviewCount, 0);
  return { vendors: own.length, activeOrders: own.reduce((n, v) => n + v.stats.activeOrders, 0), rating: reviews === 0 ? null : sum / reviews };
}
