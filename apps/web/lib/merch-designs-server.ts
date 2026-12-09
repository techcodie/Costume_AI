/**
 * The studio's merchandise designs for the production the session is in, read
 * the way "My movie merchandise library" has always read them (collection →
 * product → design), shared now with "My selected movie merchandise" so the
 * two pages can never disagree about what a design is. Server-only.
 *
 * Moved unchanged from app/merchandise/designs/page.tsx; see its header for
 * why the reads are shaped this way.
 */
import { apiFetch, readSession, unreadable } from './proxy';
import { loadProjectTitles } from './project-profile';
import type { MerchandiseDesignRow } from '../components/MerchandiseDesignsIndex';
import type {
  MerchandiseCollectionListResponse, MerchandiseProductListResponse, MerchandiseDesignListResponse,
  MoodboardListResponse,
} from './api';

export async function loadAllDesigns(
  session: Awaited<ReturnType<typeof readSession>>,
): Promise<{ rows: MerchandiseDesignRow[]; unreachable: boolean }> {
  if (session === null) return { rows: [], unreachable: false };
  try {
    const collectionsResult = await apiFetch<MerchandiseCollectionListResponse>(
      session, `/v1/projects/${session.projectId}/merchandise/collections`,
    );
    if (!collectionsResult.ok) return { rows: [], unreachable: unreadable(collectionsResult) };
    const collections = collectionsResult.body.collections;

    let anyUnreachable = false;
    const perCollection = await Promise.all(collections.map(async (collection) => {
      const productsResult = await apiFetch<MerchandiseProductListResponse>(
        session, `/v1/merchandise/collections/${collection.id}/products?projectId=${session.projectId}`,
      );
      if (!productsResult.ok) {
        anyUnreachable = anyUnreachable || unreadable(productsResult);
        return [];
      }
      const perProduct = await Promise.all(productsResult.body.products.map(async (product) => {
        const designsResult = await apiFetch<MerchandiseDesignListResponse>(
          session, `/v1/merchandise/products/${product.id}/designs?projectId=${session.projectId}`,
        );
        if (!designsResult.ok) {
          anyUnreachable = anyUnreachable || unreadable(designsResult);
          return [];
        }
        return designsResult.body.designs.map((design) => ({ design, product, collection }));
      }));
      return perProduct.flat();
    }));

    return { rows: perCollection.flat(), unreachable: anyUnreachable };
  } catch {
    return { rows: [], unreachable: true };
  }
}

/** The SAME resolvable-reference-image list `MerchandiseCustomizer`'s own
 * parent page already loads per-product (`flattenReferenceImages`) — one
 * project-wide fetch here, not per-design, so a card's moodboard-kind
 * print can be resolved to a real URL without the heavier per-design cost
 * a second round trip per card would add. A failed or missing fetch
 * degrades to an empty list, which `MerchandiseDesignsIndex` already
 * treats as "resolve nothing, show the flat thumbnail" — not a page
 * failure, since the design list itself is still correct without it. */
export async function loadReferenceImages(
  session: Awaited<ReturnType<typeof readSession>>,
): Promise<{ id: string; url: string }[]> {
  if (session === null) return [];
  try {
    const result = await apiFetch<MoodboardListResponse>(session, `/v1/projects/${session.projectId}/moodboards`);
    if (!result.ok) return [];
    const out: { id: string; url: string }[] = [];
    for (const board of result.body.moodboards) {
      for (const image of board.images) {
        if (image.available && image.url !== null) out.push({ id: image.id, url: image.url });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function loadProjectTitle(session: Awaited<ReturnType<typeof readSession>>): Promise<string | null> {
  if (session === null) return null;
  const result = await loadProjectTitles(session);
  /* Never the project's id: a production account whose list did not hold the pinned project read
     "dec0de00-…" in the page's head (the UI sweep, 9 December 2026). */
  if (!result.ok) return 'This production';
  return result.value.find((p) => p.id === session.projectId)?.title ?? 'This production';
}

/** This person's picks ("My selected movie merchandise"), by design id; null when they could not be read. */
export async function loadPicks(session: Awaited<ReturnType<typeof readSession>>): Promise<string[] | null> {
  if (session === null) return null;
  try {
    const r = await apiFetch<{ picks: { designId: string }[] }>(session, '/v1/merchandise/picks');
    return r.ok ? r.body.picks.map((p) => p.designId) : null;
  } catch {
    return null;
  }
}
