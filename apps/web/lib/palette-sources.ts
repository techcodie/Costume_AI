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
    // Purchase orders across this org's productions (Prompt 6), by reference or title.
    url: '/api/purchase-orders',
    rows: (body) => ((body as { orders?: { id: string; reference: string; title: string; vendorId: string; vendorName: string }[] }).orders ?? [])
      .map((o) => ({
        id: `order:${o.id}`, kind: 'Order', label: `${o.reference}  ${o.title}`,
        detail: `Order · ${o.vendorName}`,
        href: `/vendors/${encodeURIComponent(o.vendorId)}#orders`,
        haystack: `${o.reference} ${o.title} ${o.vendorName}`.toLowerCase(),
      })),
  },
  // Prompt 4 — patterns, material requests, inventory, quotes, couriers and shipments.
  {
    url: '/api/patterns',
    rows: (body) => ((body as { patterns?: { id: string; name: string; garment: string; vendorId: string | null; vendorName: string | null }[] }).patterns ?? [])
      .map((p) => ({
        id: `pattern:${p.id}`, kind: 'Pattern', label: p.name, detail: `Pattern · ${p.garment}${p.vendorName === null ? '' : ` · ${p.vendorName}`}`,
        href: p.vendorId === null ? '/vendors' : `/vendors/${encodeURIComponent(p.vendorId)}/patterns`,
        haystack: `${p.name} ${p.garment} ${p.vendorName ?? ''}`.toLowerCase(),
      })),
  },
  {
    url: '/api/project-material-requests',
    rows: (body) => ((body as { requests?: { id: string; title: string; vendorId: string; vendorName: string; status: string }[] }).requests ?? [])
      .map((r) => ({
        id: `request:${r.id}`, kind: 'Request', label: r.title, detail: `Material request · ${r.vendorName} · ${r.status}`,
        href: `/vendors/${encodeURIComponent(r.vendorId)}/requests`, haystack: `${r.title} ${r.vendorName}`.toLowerCase(),
      })),
  },
  {
    url: '/api/inventory',
    rows: (body) => ((body as { items?: { id: string; name: string; category: string; vendorId: string | null; vendorName: string | null }[] }).items ?? [])
      .map((i) => ({
        id: `inventory:${i.id}`, kind: 'Inventory', label: i.name, detail: `Inventory · ${i.category}${i.vendorName === null ? '' : ` · at ${i.vendorName}`}`,
        href: i.vendorId === null ? '/vendors' : `/vendors/${encodeURIComponent(i.vendorId)}/inventory`,
        haystack: `${i.name} ${i.category} ${i.vendorName ?? ''}`.toLowerCase(),
      })),
  },
  {
    url: '/api/project-style-quotes',
    rows: (body) => ((body as { quotes?: { id: string; title: string; vendorId: string; vendorName: string }[] }).quotes ?? [])
      .map((q) => ({
        id: `quote:${q.id}`, kind: 'Quote', label: q.title, detail: `Quote · ${q.vendorName}`,
        href: `/vendors/${encodeURIComponent(q.vendorId)}/budgeting`, haystack: `${q.title} ${q.vendorName} quote`.toLowerCase(),
      })),
  },
  {
    url: '/api/project-shipments',
    rows: (body) => ((body as { shipments?: { id: string; title: string; toLabel: string; trackingRef: string | null; vendorId: string | null }[] }).shipments ?? [])
      .map((s) => ({
        id: `shipment:${s.id}`, kind: 'Shipment', label: s.title, detail: `Shipment · to ${s.toLabel}`,
        href: s.vendorId === null ? '/vendors' : `/vendors/${encodeURIComponent(s.vendorId)}/shipping`,
        haystack: `${s.title} ${s.toLabel} ${s.trackingRef ?? ''}`.toLowerCase(),
      })),
  },
  // Prompt 6 — sales bills.
  {
    url: '/api/sales-bills',
    rows: (body) => ((body as { bills?: { id: string; reference: string; client: { name: string } }[] }).bills ?? []).map((b) => ({
      id: `bill:${b.id}`, kind: 'Bill', label: `${b.reference}  ${b.client.name}`, detail: 'Sales bill',
      href: `/designer/billing/sales/${encodeURIComponent(b.id)}/print`,
      haystack: `${b.reference} ${b.client.name}`.toLowerCase(),
    })),
  },
  // Prompt 7 — tech packs in this production, and styling saves.
  {
    url: '/api/project-tech-packs',
    rows: (body) => ((body as { packs?: { id: string; title: string; status: string }[] }).packs ?? []).map((t) => ({
      id: `techpack:${t.id}`, kind: 'Tech pack', label: t.title, detail: `Tech pack · ${t.status.replace('_', ' ')}`,
      href: `/designer/tech-packs/${encodeURIComponent(t.id)}/print`, haystack: t.title.toLowerCase(),
    })),
  },
  {
    url: '/api/styling',
    rows: (body) => ((body as { items?: { id: string; title: string }[] }).items ?? []).map((it) => ({
      id: `styling:${it.id}`, kind: 'Styling', label: it.title, detail: 'Styling save', href: '/designer/styling',
      haystack: it.title.toLowerCase(),
    })),
  },
  // Prompt 9 — assignments you can see, and fashion laws.
  {
    url: '/api/assignments',
    rows: (body) => ((body as { assignments?: { id: string; title: string; subject: string | null }[] }).assignments ?? []).map((a) => ({
      id: `assignment:${a.id}`, kind: 'Assignment', label: a.title, detail: `Assignment${a.subject === null ? '' : ` · ${a.subject}`}`,
      href: `/students/assignments/${encodeURIComponent(a.id)}`, haystack: `${a.title} ${a.subject ?? ''}`.toLowerCase(),
    })),
  },
  {
    url: '/api/laws',
    rows: (body) => ((body as { laws?: { id: string; title: string; jurisdiction: string }[] }).laws ?? []).map((l) => ({
      id: `law:${l.id}`, kind: 'Law', label: l.title, detail: `Fashion law · ${l.jurisdiction}`, href: '/students/laws', haystack: l.title.toLowerCase(),
    })),
  },
  // Prompt 10 — creative talent and marketplace listings.
  {
    url: '/api/talent',
    rows: (body) => ((body as { talent?: { id: string; name: string; role: string }[] }).talent ?? []).map((t) => ({
      id: `talent:${t.id}`, kind: 'Talent', label: t.name, detail: `Creative talent · ${t.role.replace('_', ' ')}`,
      href: `/graphic-designers/${encodeURIComponent(t.id)}`, haystack: t.name.toLowerCase(),
    })),
  },
  {
    url: '/api/market/listings',
    rows: (body) => ((body as { listings?: { id: string; title: string; category: string }[] }).listings ?? []).map((l) => ({
      id: `listing:${l.id}`, kind: 'Listing', label: l.title, detail: `Marketplace · ${l.category}`,
      href: `/marketplace/${encodeURIComponent(l.id)}`, haystack: l.title.toLowerCase(),
    })),
  },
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
