import { hrefFor } from './entities';
/**
 * Extra kinds of record the command palette (⌘K) can find, one entry per kind.
 *
 * ── THE SERVER SEARCHES MOST KINDS NOW (Update 5, Prompt 15c) ──
 *
 * Workshops, orders, patterns, shipments, tech packs, assignments, talent and
 * listings moved to `GET /v1/search`, with every kind Appendix H names; their
 * browser lists are gone. What is left here are the kinds the server does not
 * search yet — material requests, inventory, quotes, sales bills, styling
 * saves, fashion laws and Designer Home's records — fetched on opening, as
 * before. This file is deleted in the commit that moves the last of them.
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
  // Prompt 4 — patterns, material requests, inventory, quotes, couriers and shipments.
  {
    url: '/api/project-material-requests',
    rows: (body) => ((body as { requests?: { id: string; title: string; vendorId: string; vendorName: string; status: string }[] }).requests ?? [])
      .map((r) => ({
        id: `request:${r.id}`, kind: 'Request', label: r.title, detail: `Material request · ${r.vendorName} · ${r.status}`,
        href: hrefFor('vendor', r.vendorId, { view: 'requests' }), haystack: `${r.title} ${r.vendorName}`.toLowerCase(),
      })),
  },
  {
    url: '/api/inventory',
    rows: (body) => ((body as { items?: { id: string; name: string; category: string; vendorId: string | null; vendorName: string | null }[] }).items ?? [])
      .map((i) => ({
        id: `inventory:${i.id}`, kind: 'Inventory', label: i.name, detail: `Inventory · ${i.category}${i.vendorName === null ? '' : ` · at ${i.vendorName}`}`,
        href: i.vendorId === null ? '/vendors' : hrefFor('vendor', i.vendorId, { view: 'inventory' }),
        haystack: `${i.name} ${i.category} ${i.vendorName ?? ''}`.toLowerCase(),
      })),
  },
  {
    url: '/api/project-style-quotes',
    rows: (body) => ((body as { quotes?: { id: string; title: string; vendorId: string; vendorName: string }[] }).quotes ?? [])
      .map((q) => ({
        id: `quote:${q.id}`, kind: 'Quote', label: q.title, detail: `Quote · ${q.vendorName}`,
        href: hrefFor('vendor', q.vendorId, { view: 'budgeting' }), haystack: `${q.title} ${q.vendorName} quote`.toLowerCase(),
      })),
  },
  // Prompt 6 — sales bills.
  {
    url: '/api/sales-bills',
    rows: (body) => ((body as { bills?: { id: string; reference: string; client: { name: string } }[] }).bills ?? []).map((b) => ({
      id: `bill:${b.id}`, kind: 'Bill', label: `${b.reference}  ${b.client.name}`, detail: 'Sales bill',
      href: hrefFor('sales-bill', b.id),
      haystack: `${b.reference} ${b.client.name}`.toLowerCase(),
    })),
  },
  // Prompt 7 — tech packs in this production, and styling saves.
  {
    url: '/api/styling',
    rows: (body) => ((body as { items?: { id: string; title: string }[] }).items ?? []).map((it) => ({
      id: `styling:${it.id}`, kind: 'Styling', label: it.title, detail: 'Styling save', href: '/designer/styling',
      haystack: it.title.toLowerCase(),
    })),
  },
  // Prompt 9 — assignments you can see, and fashion laws.
  {
    url: '/api/laws',
    rows: (body) => ((body as { laws?: { id: string; title: string; jurisdiction: string }[] }).laws ?? []).map((l) => ({
      id: `law:${l.id}`, kind: 'Law', label: l.title, detail: `Fashion law · ${l.jurisdiction}`, href: '/students/laws', haystack: l.title.toLowerCase(),
    })),
  },
  // Prompt 10 — creative talent and marketplace listings.
  // Prompt 5 — Designer Home's records.
  ...([
    ['/api/research-notes', 'Note', 'Research note (yours)', '/designer/research', 'title'],
    ['/api/personal-clients', 'Client', 'Personal client', '/designer/clients', 'name'],
    ['/api/closet', 'Closet', 'Closet piece', '/designer/closet', 'title'],
    ['/api/brands', 'Brand', 'Brand', '/designer/brands', 'name'],
    ['/api/shop-bookmarks', 'Shop', 'Shop bookmark', '/designer/shops', 'name'],
    ['/api/saved-articles', 'Article', 'Saved article', '/designer/articles', 'title'],
  ] as const).map(([url, kind, detail, href, field]) => ({
    url,
    rows: (body: unknown) => ((body as { items?: Record<string, unknown>[] }).items ?? []).map((it) => ({
      id: `${kind.toLowerCase()}:${String(it['id'])}`, kind, label: String(it[field] ?? ''), detail, href,
      haystack: String(it[field] ?? '').toLowerCase(),
    })),
  })),
];
