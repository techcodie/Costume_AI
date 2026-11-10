/**
 * One collection's product catalogue — T-Shirt, Hoodie, Sweatshirt, Pyjama,
 * Bag, and packs of any of them. See apps/web/components/MerchandiseCatalogue.tsx
 * for the interactive half.
 */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { MerchandiseCatalogue } from '../../../components/MerchandiseCatalogue';
import { MerchandiseBundles } from '../../../components/MerchandiseBundles';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import type { MerchandiseProductListResponse, MerchandiseBundleListResponse } from '../../../lib/api';

export const dynamic = 'force-dynamic';

export default async function MerchandiseCollectionPage({
  params, searchParams,
}: {
  params: Promise<{ collectionId: string }>;
  searchParams: Promise<{ printImage?: string; printLabel?: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const { collectionId } = await params;
  const printParams = await searchParams;
  const printImageId = printParams.printImage ?? null;
  const printLabel = printParams.printLabel ?? null;

  let data: MerchandiseProductListResponse | null = null;
  let bundles: MerchandiseBundleListResponse['bundles'] = [];
  let notFound = false;
  let apiUnreachable = false;
  // Tracked separately from `apiUnreachable`: the products fetch is this
  // page's primary content and failing it blocks the whole page (below).
  // A failed BUNDLES fetch must not silently read as "no bundles yet" —
  // that is the exact "empty list looks like a dead service" confusion
  // `ApiUnreachable` exists to prevent — so it gets its own honest state,
  // scoped to just that section, without blocking the products the fetch
  // next to it already loaded correctly.
  let bundlesUnreachable = false;
  if (session !== null) {
    try {
      const [productsResult, bundlesResult] = await Promise.all([
        apiFetch<MerchandiseProductListResponse>(
          session, `/v1/merchandise/collections/${collectionId}/products?projectId=${session.projectId}`,
        ),
        apiFetch<MerchandiseBundleListResponse>(
          session, `/v1/merchandise/collections/${collectionId}/bundles?projectId=${session.projectId}`,
        ),
      ]);
      if (productsResult.ok) data = productsResult.body;
      else if (productsResult.status === 404) notFound = true;
      if (bundlesResult.ok) bundles = bundlesResult.body.bundles;
      apiUnreachable = unreadable(productsResult);
      bundlesUnreachable = unreadable(bundlesResult);
    } catch {
      apiUnreachable = true;
      bundlesUnreachable = true;
    }
  }

  return (
    <PageShell
      active="merchandise"
      title={<>{data === null ? 'Collection' : data.collection.name} <em>Catalogue</em></>}
      crumb={<><Link href="/merchandise">Movie Merchandise</Link>
            {data !== null ? ` · ${data.collection.name}` : null}</>}
    >

    {session === null ? (
      <NoSession />
    ) : apiUnreachable ? (
      <ApiUnreachable what="an empty product list looks exactly like a collection with no products yet." />
    ) : notFound || data === null ? (
      <section className="panel panel--empty" data-testid="merchandise-collection-not-found">
        <div className="panel__eyebrow">NOT FOUND</div>
        <h2 className="panel__headline">This collection does not exist, or is not yours</h2>
        <p className="panel__detail">
          <Link href="/merchandise">Back to Movie Merchandise</Link>
        </p>
      </section>
    ) : (
      <>
        <MerchandiseCatalogue
          collection={data.collection}
          initialProducts={data.products}
          printImageId={printImageId}
          printLabel={printLabel}
        />
        <MerchandiseBundles
          collectionId={collectionId}
          initialBundles={bundles}
          unreachable={bundlesUnreachable}
        />
      </>
    )}
    </PageShell>
  );
}
