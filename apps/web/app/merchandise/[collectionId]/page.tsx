/**
 * One collection's product catalogue — T-Shirt, Hoodie, Sweatshirt, Pyjama,
 * Bag, and packs of any of them. See apps/web/components/MerchandiseCatalogue.tsx
 * for the interactive half.
 */
import Link from 'next/link';

import { DevBanner } from '../../../components/DevBanner';
import { Sidebar } from '../../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { MerchandiseCatalogue } from '../../../components/MerchandiseCatalogue';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import type { MerchandiseProductListResponse } from '../../../lib/api';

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
  let notFound = false;
  let apiUnreachable = false;
  if (session !== null) {
    try {
      const result = await apiFetch<MerchandiseProductListResponse>(
        session, `/v1/merchandise/collections/${collectionId}/products`,
      );
      if (result.ok) data = result.body;
      else if (result.status === 404) notFound = true;
      apiUnreachable = unreadable(result);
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
            {data === null ? 'Collection' : data.collection.name} <em>Catalogue</em>
          </h1>
          <div className="page-head__crumb">
            <Link href="/merchandise">Movie Merchandise</Link>
            {data !== null ? ` · ${data.collection.name}` : null}
          </div>
        </header>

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
          <MerchandiseCatalogue
            collection={data.collection}
            initialProducts={data.products}
            printImageId={printImageId}
            printLabel={printLabel}
          />
        )}
      </main>
    </div>
  );
}
