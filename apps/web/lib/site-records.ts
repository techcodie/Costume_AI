/**
 * The records a page's grids show (0217, his designer's "Cards from the site"),
 * read on the server for one request.
 *
 * A grid shows Design Studio designs or Movie Merchandise products. Those are
 * read exactly as the Design Studio library and the merchandise catalogue read
 * them: with the visitor's own session, so a page shows nobody a record their
 * account would not see on those pages. A visitor who is not signed in is asked
 * to sign in (`signIn`). The card design saved in Profile cards is read with no
 * session, as the two pages read it.
 *
 * Only what the page's grids need is read: a page with no grid reads nothing.
 */
import type { PublicDesign, PublicMerch } from '../components/cms/content';
import type { SiteRecords } from '../components/site/CmsBlocks';
import { pageCardDesign } from './page-cards-server';
import { apiFetch, readSession } from './proxy';
import type { Block, RecordsOf } from './site-blocks';

export async function siteRecords(blocks: readonly Block[], next: string): Promise<SiteRecords | undefined> {
  const wanted = new Set<RecordsOf>(blocks.flatMap((b) => (b.t === 'records' ? [b.of] : [])));
  if (wanted.size === 0) return undefined;
  const session = await readSession();
  if (session === null) return { ds: null, merch: null, cards: {}, signIn: `/sign-in?next=${encodeURIComponent(next)}` };
  const read = async <T, R>(path: string, pick: (body: T) => R): Promise<R | null> => {
    const r = await apiFetch<T>(session, path).catch(() => null);
    return r !== null && r.ok ? pick(r.body) : null;
  };
  const [ds, merch, dsCards, merchCards] = await Promise.all([
    wanted.has('ds') ? read<{ designs: PublicDesign[] }, PublicDesign[]>('/v1/design-library', (b) => b.designs) : Promise.resolve(null),
    wanted.has('merch') ? read<{ products: PublicMerch[] }, PublicMerch[]>('/v1/merch-catalogue', (b) => b.products) : Promise.resolve(null),
    wanted.has('ds') ? pageCardDesign('ds') : Promise.resolve(null),
    wanted.has('merch') ? pageCardDesign('merch') : Promise.resolve(null),
  ]);
  return { ds, merch, cards: { ds: dsCards, merch: merchCards }, signIn: null };
}

/**
 * Everything a grid can be chosen from, for the CMS's designer and previews:
 * both pages' published records as this admin reads them, and both saved card
 * designs. A list that could not be read is null, and the designer says so.
 */
export async function designerRecords(): Promise<SiteRecords> {
  const session = await readSession();
  const read = async <T, R>(path: string, pick: (body: T) => R): Promise<R | null> => {
    if (session === null) return null;
    const r = await apiFetch<T>(session, path).catch(() => null);
    return r !== null && r.ok ? pick(r.body) : null;
  };
  const [ds, merch, dsCards, merchCards] = await Promise.all([
    read<{ designs: PublicDesign[] }, PublicDesign[]>('/v1/design-library', (b) => b.designs),
    read<{ products: PublicMerch[] }, PublicMerch[]>('/v1/merch-catalogue', (b) => b.products),
    pageCardDesign('ds'),
    pageCardDesign('merch'),
  ]);
  return { ds, merch, cards: { ds: dsCards, merch: merchCards }, signIn: null };
}
