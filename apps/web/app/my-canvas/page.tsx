/**
 * MY CANVAS, as sir's prototype draws it under My Space: everything saved across the studio, one box a collection.
 * Every collection is read from where its own page keeps the save; nothing is stored here.
 */
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { SavedCanvas, type Saved, type SavedCollection } from '../../components/SavedCanvas';
import { loadAllDesigns, loadPicks } from '../../lib/merch-designs-server';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface Wish { key: string; kind: string; refId: string; title: string; from: string; href: string; seller: string | null; price: { minor: number | null; currency: string | null; words: string | null } }

export default async function MyCanvasPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>My <em>Canvas</em></>;
  if (session === null) return <PageShell active="vendors" title={title} crumb="Not signed in"><NoSession /></PageShell>;

  /* null is "could not be read", which a box says, so it is never shown as nothing saved. */
  const get = async <T,>(path: string): Promise<T | null> => {
    try { const r = await apiFetch<T>(session, path); return r.ok ? r.body : null; } catch { return null; }
  };
  const [community, wishes, shops, components, picks, designs, boards, vendors, directory] = await Promise.all([
    get<{ saved: string[]; portfolios: { id: string; name?: string; displayName?: string; role?: string | null; city?: string | null; portraitUrl: string | null }[] }>('/v1/community'),
    get<{ items: Wish[] }>('/v1/wishlist'),
    get<{ items: { id: string; name: string; url: string; description: string | null }[] }>('/v1/shop-bookmarks'),
    get<{ saves: { id: string; type: string | null; category: string | null; subject: string | null; projectTitle: string | null }[] }>('/v1/component-saves'),
    loadPicks(session),
    loadAllDesigns(session),
    get<{ moodboards: { id: string; name?: string; title?: string; characterName?: string | null; imagesTotal: number; images: { url?: string | null }[] }[] }>(`/v1/projects/${session.projectId}/moodboards`),
    get<{ vendors: { id: string; name: string; kind: string; city?: string | null }[] }>('/v1/vendors'),
    get<{ items: { id: string; name: string; category: string; location: string | null; type: string | null; saved: boolean }[] }>('/v1/directory'),
  ]);

  const money = (p: Wish['price']): string => (p.minor !== null && p.currency !== null ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(p.minor / 100) : p.words ?? '');
  const wish = (kinds: readonly string[], remove: (w: Wish) => string): Saved[] | null => wishes === null ? null
    : wishes.items.filter((w) => kinds.includes(w.kind)).map((w) => ({ id: w.key, name: w.title, meta: w.seller ?? w.from, note: money(w.price), images: [], href: w.href, remove: remove(w) }));
  const byId = new Map(designs.rows.map((r) => [r.design.id, r.design]));
  const boardName = (b: { name?: string; title?: string; characterName?: string | null }): string => b.name ?? b.title ?? b.characterName ?? 'Mood board';

  const collections: SavedCollection[] = [
    { key: 'fr', title: 'Freelancers', line: 'Portfolios you saved', tone: 'violet', big: true,
      items: community === null ? null : community.portfolios.filter((p) => community.saved.includes(p.id)).map((p) => ({ id: p.id, name: p.displayName ?? p.name ?? 'Portfolio', meta: [p.role, p.city].filter(Boolean).join(' · '), note: '', images: p.portraitUrl ? [p.portraitUrl] : [], href: '/community', remove: `/api/community/saves/${p.id}` })) },
    { key: 'gj', title: 'Gig jobs', line: 'Jobs you saved', tone: 'rose', big: true, items: wish(['gig'], (w) => `/api/gigs/${w.refId}/save`) },
    { key: 'ml', title: 'Marketplace listings', line: 'To rent or buy', tone: 'amber', items: wish(['listing', 'public_listing'], (w) => `/api/library/saves/${w.kind}/${w.refId}`) },
    { key: 'sp', title: 'Shop products', line: 'Saved from the Shop', tone: 'orange', items: wish(['shop_product'], (w) => `/api/library/saves/${w.kind}/${w.refId}`) },
    { key: 'sb', title: 'Shop brands', line: 'Labels you follow', tone: 'violet',
      items: shops === null ? null : shops.items.map((s) => ({ id: s.id, name: s.name, meta: s.description ?? '', note: 'Storefront', images: [], href: '/designer/shops', remove: `/api/shop-bookmarks/${s.id}` })) },
    { key: 'dc', title: 'Design components', line: 'Garments, fabrics, prints', tone: 'indigo',
      items: components === null ? null : [
        ...components.saves.map((s) => ({ id: s.id, name: s.type ?? s.category ?? s.subject ?? 'Component', meta: s.category ?? '', note: s.projectTitle ?? '', images: [], href: '/components', remove: `/api/component-saves/${s.id}` })),
        ...(wish(['design_product'], (w) => `/api/library/saves/${w.kind}/${w.refId}`) ?? []),
      ] },
    { key: 'mm', title: 'Movie merchandise', line: 'Designs you picked', tone: 'green',
      items: picks === null || designs.unreachable ? null : picks.flatMap((id) => { const d = byId.get(id); return d ? [{ id, name: d.name, meta: 'Your pick for the film', note: '', images: [], href: '/merchandise/selected', remove: `/api/merch-picks/${id}` }] : []; }) },
    { key: 'mb', title: 'Mood boards', line: 'Boards and pins', tone: 'pink',
      items: boards === null ? null : boards.moodboards.map((b) => ({ id: b.id, name: boardName(b), meta: `${b.imagesTotal} image${b.imagesTotal === 1 ? '' : 's'}`, note: 'Board', images: b.images.flatMap((i) => (i.url ? [i.url] : [])).slice(0, 3), href: '/moodboards', remove: null })) },
    { key: 'tv', title: 'Tailors and vendors', line: 'Workshops and suppliers', tone: 'olive',
      items: vendors === null || directory === null ? null : [
        ...vendors.vendors.map((v) => ({ id: v.id, name: v.name, meta: v.city ?? '', note: v.kind, images: [], href: '/vendor-network', remove: null })),
        ...directory.items.filter((c) => c.saved).map((c) => ({ id: c.id, name: c.name, meta: c.location ?? '', note: c.type ?? c.category, images: [], href: c.category === 'client' ? '/directory/clients' : c.category === 'vendor' ? '/directory/vendors' : '/directory/contacts', remove: null })),
      ] },
  ];

  return (
    <PageShell active="my-canvas" title={title} crumb="">
      <SavedCanvas collections={collections} />
    </PageShell>
  );
}
