/**
 * THE SHOP. With no tab, sir's 7 December SHOP page; `?tab=instagram` and `?tab=brands` (his Shop menu: Instagram
 * sellers, Brands) open his store on those sellers, `?tab=all` on both, `?product=<id>` one product
 * (components/commerce/ShopStudio.tsx, on 0168's live products of verified brands and 0178's channel).
 *
 * `?tab=workshops` (and the older `?kind=`) is what the Shop was before his 7 December page (preview36 layers 29
 * and 36): the catalogue pieces of the workshops and suppliers in the Tailor Network, and a cart that goes out as
 * purchase orders (components/ShopBoard.tsx), with the CostumeAI shop above. His page links to it.
 *
 * Every piece is read here from its vendor's catalogue. A retired vendor is
 * not in the shop, nor one your team marked "do not use" — the page says how
 * many were left out for that, and how many catalogues could not be read.
 */
import { ShopShared } from '../../components/SharedBoards';
import { ShopCatalogue } from '../../components/ShopCatalogue';
import { PageShell } from '../../components/PageShell';
import { ShopBoard } from '../../components/ShopBoard';
import { ShopStudio, type ShopStart } from '../../components/commerce/ShopStudio';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import type { Session } from '../../lib/api';
import { loadProjects } from '../../lib/project-profile';
import { apiFetch, readSession } from '../../lib/proxy';
import { PageCards } from '../../components/site/PageCards';
import { W, WordsProvider } from '../../components/site/Words';
import { pageCardDesign } from '../../lib/page-cards-server';
import { readPageWords } from '../../lib/site-words-server';
import type { ShopPiece } from '../../lib/shop';

export const dynamic = 'force-dynamic';

interface VendorRow { id: string; name: string; kind: string; city: string | null; standing: string; retiredAt: string | null }
interface PieceRow { id: string; title: string; category: string | null; imageUrl: string | null; priceMinor: number | null; currency: string | null }

async function catalogue(session: Session, v: VendorRow): Promise<ShopPiece[] | null> {
  try {
    const r = await apiFetch<{ items?: PieceRow[] }>(session, `/v1/vendors/${v.id}/work`);
    if (!r.ok) return null;
    return (r.body.items ?? []).map((p) => ({
      id: p.id, title: p.title, category: p.category, imageUrl: p.imageUrl, priceMinor: p.priceMinor, currency: p.currency,
      vendor: { id: v.id, name: v.name, city: v.city, kind: v.kind },
    }));
  } catch {
    return null;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Shop({ searchParams }: { searchParams: Promise<{ kind?: string; tab?: string; product?: string; words?: string | string[] }> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const { kind, tab, product } = sp;
  const session = await readSession();
  const title = <><em><W s="shop.title">Shop</W></em></>;
  if (session === null) return <PageShell active="shop" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  if (tab !== 'workshops' && (typeof kind !== 'string' || kind === '')) {
    const start: ShopStart = typeof product === 'string' && UUID.test(product) ? { view: 'product', id: product }
      : tab === 'instagram' ? { view: 'store', src: 'ig' } : tab === 'brands' ? { view: 'store', src: 'brand' } : tab === 'all' ? { view: 'store', src: 'all' } : { view: 'home' };
    const [words, design] = await Promise.all([readPageWords('shop', sp.words === 'edit'), pageCardDesign('shop')]);
    return (
      <WordsProvider page="shop" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
        <PageShell active="shop" title={title} crumb="Brands and Instagram sellers" bare><PageCards page="shop" design={design}><ShopStudio start={start} /></PageCards></PageShell>
      </WordsProvider>
    );
  }
  const [vendors, productions, me] = await Promise.all([
    apiFetch<{ vendors?: VendorRow[] }>(session, '/v1/vendors').catch(() => null),
    loadProjects(session),
    apiFetch<{ persona: string | null }>(session, '/v1/me').catch(() => null),
  ]);
  if (vendors === null || !vendors.ok) return <PageShell active="shop" title={title} crumb="Could not be read"><ApiUnreachable what="The shop" /></PageShell>;
  const live = (vendors.body.vendors ?? []).filter((v) => v.retiredAt === null);
  const usable = live.filter((v) => v.standing !== 'do_not_use');
  const left = live.length - usable.length;
  const read = await Promise.all(usable.map((v) => catalogue(session, v)));
  const pieces = read.flatMap((r) => r ?? []);
  const unread = read.filter((r) => r === null).length;
  const words = await readPageWords('shop', sp.words === 'edit');
  return (
    <WordsProvider page="shop" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active="shop" title={title} crumb="From your workshops’ catalogues">
      {/* Sir's CMS Shop (0168): what the platform's admins put live, ordered here. */}
      <ShopCatalogue />
      {left === 0 ? null : (
        <p className="know__hint" data-testid="shop-left-out">
          {left} vendor{left === 1 ? '' : 's'} your team marked &ldquo;do not use&rdquo; {left === 1 ? 'is' : 'are'} not in the shop.
        </p>
      )}
      <ShopBoard
        orgId={session.orgId}
        pieces={pieces}
        unreadVendors={unread}
        productions={productions.ok ? productions.value.map((p) => ({ id: p.id, title: p.title })) : []}
        current={session.projectId}
        {...(typeof kind === 'string' && kind !== '' ? { startKind: kind } : {})}
      />
      {/* Published workshop catalogues (Update 5, Prompt 9, D34); a workshop publishes its own pieces here. */}
      <ShopShared workshop={me?.ok === true && me.body.persona === 'tailor'} />
    </PageShell>
    </WordsProvider>
  );
}
