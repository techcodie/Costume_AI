/**
 * One themed bundle — see migration 0084's own header and
 * `MerchandiseBundles.tsx` for the full reasoning. The interactive half
 * is `MerchandiseBundleDetail.tsx`.
 */
import Link from 'next/link';

import { PageShell } from '../../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../../components/StatePanels';
import { MerchandiseBundleDetail } from '../../../../../components/MerchandiseBundleDetail';
import { apiFetch, readSession, unreadable } from '../../../../../lib/proxy';
import type { MerchandiseBundleDetail as BundleDetail, MerchandiseProductListResponse } from '../../../../../lib/api';
import { hrefFor } from '../../../../../lib/entities';

export const dynamic = 'force-dynamic';

export default async function MerchandiseBundlePage({
  params,
}: {
  params: Promise<{ collectionId: string; bundleId: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const { collectionId, bundleId } = await params;

  let bundle: BundleDetail | null = null;
  let products: MerchandiseProductListResponse['products'] = [];
  let collectionName: string | null = null;
  let notFound = false;
  let apiUnreachable = false;

  if (session !== null) {
    try {
      const [bundleResult, productsResult] = await Promise.all([
        apiFetch<BundleDetail>(session, `/v1/merchandise/bundles/${bundleId}?projectId=${session.projectId}`),
        apiFetch<MerchandiseProductListResponse>(
          session, `/v1/merchandise/collections/${collectionId}/products?projectId=${session.projectId}`,
        ),
      ]);
      if (bundleResult.ok && bundleResult.body.collectionId === collectionId) bundle = bundleResult.body;
      else if (bundleResult.status === 404 || bundleResult.ok) notFound = true;
      if (productsResult.ok) {
        products = productsResult.body.products;
        collectionName = productsResult.body.collection.name;
      }
      apiUnreachable = unreadable(bundleResult) || unreadable(productsResult);
    } catch {
      apiUnreachable = true;
    }
  }

  return (
    <PageShell
      active="merchandise"
      title={<>{bundle === null ? 'Bundle' : bundle.name}</>}
      crumb={<><Link href="/merchandise">Movie Merchandise</Link>
            {' · '}
            <Link href={hrefFor('merch-collection', collectionId)}>{collectionName ?? 'Collection'}</Link></>}
    >

    {session === null ? (
      <NoSession />
    ) : apiUnreachable ? (
      <ApiUnreachable what="a bundle that failed to load looks exactly like one that was deleted." />
    ) : notFound || bundle === null ? (
      <section className="panel panel--empty" data-testid="merchandise-bundle-not-found">
        <div className="panel__eyebrow">NOT FOUND</div>
        <h2 className="panel__headline">This bundle does not exist, or is not yours</h2>
        <p className="panel__detail">
          <Link href={hrefFor('merch-collection', collectionId)}>Back to the catalogue</Link>
        </p>
      </section>
    ) : (
      <MerchandiseBundleDetail collectionId={collectionId} initialBundle={bundle} collectionProducts={products} />
    )}
    </PageShell>
  );
}
