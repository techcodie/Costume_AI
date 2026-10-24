/**
 * Product customisation — the most important page in Movie Merchandise.
 * Garment colour, front/back, print (pulled from an existing moodboard
 * reference), embroidery (the real Embroidery Studio pipeline, reused, not
 * duplicated), saved as a design.
 */
import Link from 'next/link';

import { DevBanner } from '../../../../../components/DevBanner';
import { Sidebar } from '../../../../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../../../../components/StatePanels';
import { MerchandiseCustomizer } from '../../../../../components/MerchandiseCustomizer';
import { apiFetch, readSession, unreadable } from '../../../../../lib/proxy';
import type {
  MerchandiseDesignListResponse, MerchandiseProductDetail, MoodboardListResponse,
} from '../../../../../lib/api';

export const dynamic = 'force-dynamic';

/** `designRequestId` has always been in this route's own response
 * (`GET /v1/design-requests/concepts/:id`) — it was simply not read into
 * this type, which is the whole of Phase 6's P1 gap on this one hop. */
interface ConceptPreview { id: string; url: string | null; available: boolean; designRequestId: string }

export default async function MerchandiseProductPage({
  params, searchParams,
}: {
  params: Promise<{ collectionId: string; productId: string }>;
  // `design` is a real, recognised query param of this route (the
  // customiser itself reads it client-side via `useSearchParams`, Phase
  // 51) but is not consumed HERE -- `initialDesigns` below already
  // carries every design `?design=` could possibly name, so there is
  // nothing server-side left for this value to resolve against.
  searchParams: Promise<{ printImage?: string; printLabel?: string; printConcept?: string; design?: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const { collectionId, productId } = await params;
  const printParams = await searchParams;

  let detail: MerchandiseProductDetail | null = null;
  let designs: MerchandiseDesignListResponse['designs'] = [];
  let moodboards: MoodboardListResponse['moodboards'] = [];
  let printConcept: ConceptPreview | null = null;
  let notFound = false;
  let apiUnreachable = false;

  if (session !== null) {
    try {
      const [productResult, designsResult, moodboardsResult] = await Promise.all([
        apiFetch<MerchandiseProductDetail>(
          session, `/v1/merchandise/products/${productId}?projectId=${session.projectId}`,
        ),
        apiFetch<MerchandiseDesignListResponse>(
          session, `/v1/merchandise/products/${productId}/designs?projectId=${session.projectId}`,
        ),
        apiFetch<MoodboardListResponse>(session, `/v1/projects/${session.projectId}/moodboards`),
      ]);
      if (productResult.ok) detail = productResult.body;
      else if (productResult.status === 404) notFound = true;
      if (designsResult.ok) designs = designsResult.body.designs;
      if (moodboardsResult.ok) moodboards = moodboardsResult.body.moodboards;
      apiUnreachable = unreadable(productResult) || unreadable(designsResult);

      // A concept carried forward from its Design Request, same mechanism
      // `?printImage=` already uses for a moodboard reference — resolved
      // server-side so a client never has to be trusted for its own
      // availability. A 404 here (deleted concept, wrong org, OR a concept
      // from a different project — Phase 10, the route now requires and
      // checks `projectId`) is not treated as apiUnreachable: the page
      // still renders, just without a pre-selected print.
      if (printParams.printConcept !== undefined) {
        const conceptResult = await apiFetch<ConceptPreview>(
          session,
          `/v1/design-requests/concepts/${printParams.printConcept}?projectId=${session.projectId}`,
        );
        if (conceptResult.ok) printConcept = conceptResult.body;
      }
    } catch {
      apiUnreachable = true;
    }
  }

  return (
    <div className="shell">
      <Sidebar active="merchandise" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            {detail === null ? 'Product' : detail.product.name} <em>Customize</em>
          </h1>
          <div className="page-head__crumb">
            <Link href="/merchandise">Movie Merchandise</Link>
            {detail !== null ? (
              <>
                {' · '}
                <Link href={`/merchandise/${collectionId}`}>{detail.collection.name}</Link>
                {` · ${detail.product.name}`}
              </>
            ) : null}
          </div>
        </header>

        {session === null ? (
          <NoSession />
        ) : apiUnreachable ? (
          <ApiUnreachable what="a design that failed to load looks exactly like a product with nothing saved yet." />
        ) : notFound || detail === null ? (
          <section className="panel panel--empty" data-testid="merchandise-product-not-found">
            <div className="panel__eyebrow">NOT FOUND</div>
            <h2 className="panel__headline">This product does not exist, or is not yours</h2>
            <p className="panel__detail">
              <Link href={`/merchandise/${collectionId}`}>Back to the catalogue</Link>
            </p>
          </section>
        ) : (
          <MerchandiseCustomizer
            product={detail.product}
            collection={detail.collection}
            project={detail.project}
            initialDesigns={designs}
            moodboards={moodboards}
            initialPrintImageId={printParams.printImage ?? null}
            initialPrintConcept={printConcept}
          />
        )}
      </main>
    </div>
  );
}
