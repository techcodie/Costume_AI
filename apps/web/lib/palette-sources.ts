/**
 * Extra kinds of record the command palette (⌘K) can find, one entry per kind.
 *
 * The prototype parity build adds many kinds of record, and each is findable in
 * the same commit that adds it: a new entry here, nothing else. Each source is
 * one GET through the web's own `/api` proxy and a mapping from its body to
 * palette rows. A source that fails to load is left out of that search; the
 * palette's own scenes, characters and costumes still answer.
 */
export interface PaletteRow { id: string; kind: string; label: string; detail: string; href: string; haystack: string }

export interface PaletteSource {
  url: string;
  rows: (body: unknown) => PaletteRow[];
}

export const PALETTE_SOURCES: readonly PaletteSource[] = [
  {
    // The Tailor Network (Prompt 3): every workshop not retired.
    url: '/api/vendors',
    rows: (body) => ((body as { vendors?: { id: string; name: string; city: string | null; retiredAt: string | null; tags?: string[] }[] }).vendors ?? [])
      .filter((v) => v.retiredAt === null)
      .map((v) => ({
        id: `vendor:${v.id}`, kind: 'Workshop', label: v.name,
        detail: `Workshop${v.city === null ? '' : ` · ${v.city}`}`,
        href: `/vendors/${encodeURIComponent(v.id)}`,
        haystack: [v.name, v.city ?? '', ...(v.tags ?? [])].join(' ').toLowerCase(),
      })),
  },
  {
    // Purchase orders in this production, by reference or title.
    url: '/api/project-purchase-orders',
    rows: (body) => ((body as { orders?: { id: string; reference: string; title: string; vendorId: string; vendorName: string }[] }).orders ?? [])
      .map((o) => ({
        id: `order:${o.id}`, kind: 'Order', label: `${o.reference}  ${o.title}`,
        detail: `Order · ${o.vendorName}`,
        href: `/vendors/${encodeURIComponent(o.vendorId)}#orders`,
        haystack: `${o.reference} ${o.title} ${o.vendorName}`.toLowerCase(),
      })),
  },
];
