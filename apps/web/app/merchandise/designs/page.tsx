/**
 * Saved Merchandise Designs — project-wide index (Phase 9, P3 from the
 * workflow audit). Before this, a saved design was reachable only by
 * opening the exact product it was saved under and reading its own
 * "load a saved design" list — fine once you already know which product,
 * useless for "which designs exist in this project at all".
 *
 * NO NEW API. Composed server-side from three endpoints that already
 * exist, in the only order the data actually nests
 * (collection → product → design), each already project/collection/
 * product-scoped by RLS + the Phase 8 project check:
 *
 *   GET /v1/projects/:id/merchandise/collections
 *   GET /v1/merchandise/collections/:id/products   (per collection)
 *   GET /v1/merchandise/products/:id/designs        (per product)
 *
 * HONEST ABOUT THE COST OF THAT. This is N+1-shaped: one request per
 * collection, one more per product, all parallelised with `Promise.all`
 * at each level. For this product's actual scale (a handful of
 * collections, a handful of products each, per movie) that is a few dozen
 * requests on one page load, not thousands — acceptable, not invisible.
 * A project-wide `GET .../merchandise/designs` endpoint would replace
 * this with one query and is the obvious next step if collections/
 * products ever grow large enough for the fan-out to matter; not built
 * here because the existing endpoints already serve this page correctly,
 * and `apps/api` is Ritik's call on whether that tradeoff is worth a new
 * route. Documented, not hidden — see this phase's own checkpoint.
 *
 * Route static segment `designs` sits one level below the dynamic
 * `[collectionId]/page.tsx` for a REAL collection — Next.js resolves a
 * literal static segment before a dynamic one at the same level, and a
 * collection id is always a uuid, never the literal string `designs`, so
 * the two can never collide.
 */
import Link from 'next/link';

import { DevBanner } from '../../../components/DevBanner';
import { Sidebar } from '../../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { MerchandiseDesignsIndex, type MerchandiseDesignRow } from '../../../components/MerchandiseDesignsIndex';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import type {
  MerchandiseCollectionListResponse, MerchandiseProductListResponse, MerchandiseDesignListResponse,
  MoodboardListResponse,
} from '../../../lib/api';

export const dynamic = 'force-dynamic';

async function loadAllDesigns(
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
async function loadReferenceImages(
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

async function loadProjectTitle(session: Awaited<ReturnType<typeof readSession>>): Promise<string | null> {
  if (session === null) return null;
  try {
    const result = await apiFetch<{ projects?: { id: string; title: string }[] }>(session, '/v1/projects');
    if (!result.ok) return session.projectId;
    const match = (result.body.projects ?? []).find((p) => p.id === session.projectId);
    return match?.title ?? session.projectId;
  } catch {
    return session.projectId;
  }
}

export default async function MerchandiseDesignsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const [{ rows, unreachable }, projectTitle, referenceImages] = await Promise.all([
    loadAllDesigns(session), loadProjectTitle(session), loadReferenceImages(session),
  ]);

  return (
    <div className="shell">
      <Sidebar active="merchandise" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Saved <em>Merchandise Designs</em>
          </h1>
          <div className="page-head__crumb" data-testid="merchandise-designs-project-crumb">
            <Link href="/merchandise">Movie Merchandise</Link>
            {session === null ? ' · NOT SIGNED IN' : (
              <>
                {' · '}
                <span data-testid="merchandise-designs-project-name">{projectTitle}</span>
                {' · every saved design, across every collection and product'}
              </>
            )}
          </div>
        </header>

        {session === null ? (
          <NoSession />
        ) : unreachable ? (
          <ApiUnreachable what="an incomplete design list is worse than no list — nothing is shown as all of it." />
        ) : (
          <MerchandiseDesignsIndex rows={rows} referenceImages={referenceImages} />
        )}
      </main>
    </div>
  );
}
