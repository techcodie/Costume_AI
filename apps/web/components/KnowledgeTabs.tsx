/**
 * ARTICLES & KNOWLEDGE'S HEAD AND TABS, AS PREVIEW36 DRAWS THEM (layer 29:
 * `kn-head`, `kn-tabs`) — on the three pages that are its tabs: Articles &
 * knowledge itself, E-commerce bookmarks and Favourite brands.
 *
 * The open book and the title with its line; then the seven tabs as a row of
 * links, each with its sign and — where it was read — how many it holds: the
 * knowledge base's folders, the saved links, bookmarks and brands, the
 * glossary's terms (the product's own and yours), the videos and the reference
 * pictures. A count that could not be read is left off, never shown as 0.
 * Tabs are links: each is its own address, so it can be sent and reloaded.
 */
import Link from 'next/link';

import { KNOWLEDGE_TABS } from '../lib/designer-nav';
import { apiFetch, readSession } from '../lib/proxy';
import { FluentIcon } from './FluentIcon';
import { SectionHead } from './SectionHead';

type TabKey = (typeof KNOWLEDGE_TABS)[number]['key'];

/* preview36's signs for its tabs, in its order. */
const SIGN: Record<TabKey, string> = { kb: '📖', links: '🔗', ecom: '🛍', brands: '⭐', glossary: '🔖', videos: '🎬', refs: '🎨' };

async function counts(): Promise<Partial<Record<TabKey, number>>> {
  const session = await readSession();
  if (session === null) return {};
  const read = async (path: string): Promise<Record<string, unknown> | null> => {
    try {
      const r = await apiFetch<Record<string, unknown>>(session, path);
      return r.ok ? r.body : null;
    } catch {
      return null;
    }
  };
  const rows = (b: Record<string, unknown> | null, key: string): number | null => (b === null || !Array.isArray(b[key]) ? null : (b[key] as unknown[]).length);
  const [base, links, shops, brands, starter, glossary, videos, refs] = await Promise.all([
    read('/v1/knowledge/knowledge-base'), read('/v1/saved-articles'), read('/v1/shop-bookmarks'), read('/v1/brands'),
    read('/v1/knowledge/starter-terms'), read('/v1/knowledge/glossary'), read('/v1/knowledge/videos'), read('/v1/knowledge/references'),
  ]);
  const listed = (b: Record<string, unknown> | null): number | null => (b === null ? null : typeof b['count'] === 'number' ? b['count'] : rows(b, 'items'));
  const starterN = rows(starter, 'terms');
  const ownN = rows(glossary, 'own');
  const out: Partial<Record<TabKey, number>> = {};
  const put = (k: TabKey, n: number | null): void => { if (n !== null) out[k] = n; };
  put('kb', rows(base, 'folders'));
  put('links', listed(links));
  put('ecom', listed(shops));
  put('brands', listed(brands));
  put('glossary', starterN === null || ownN === null ? null : starterN + ownN);
  put('videos', rows(videos, 'videos'));
  put('refs', rows(refs, 'items'));
  return out;
}

/**
 * `home`: on Articles & knowledge's own page, whose head line already says the name, the head drops its title (and the
 * open book drawn beside it) and keeps its line (a page names itself once, the client, 20 December). On Brands and Shops the title names the group
 * the page is a tab of, which their own head lines do not say, so it stays.
 */
export async function KnowledgeTabs({ active, home = false }: { active: TabKey; home?: boolean }): Promise<React.ReactElement> {
  const n = await counts();
  return (
    <div className="pvr-kn">
      <SectionHead
        /* The open book goes with the title: on its own above the line it would be a picture of nothing. */
        icon={home ? undefined : <FluentIcon name="open-book" size={24} />}
        title={home ? undefined : 'Articles & knowledge'}
        line="Write down how things are done, and keep the links, shops, brands, videos and references your team relies on."
        testid="articles-head"
      />
      <nav className="pvr-kn__tabs" aria-label="Articles & knowledge">
        {KNOWLEDGE_TABS.map((t) => {
          const on = t.key === active;
          const count = n[t.key];
          return (
            <Link key={t.key} href={t.href} className={`pvr-kn__tab${on ? ' is-on' : ''}`} aria-current={on ? 'page' : undefined} data-testid={`articles-tab-${t.key}`}>
              <i aria-hidden="true">{SIGN[t.key]}</i>
              {t.label}
              {count === undefined ? null : <b data-testid={`articles-tab-${t.key}-count`}>{count}</b>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
