/**
 * A workshop's profile opens on its CATALOGUE (preview25 `tpCatalogue`; Update 3,
 * Prompt 3b). What was the Profile tab — workshop details, orders and your
 * team's reviews — sits in a fold at the foot, closed unless an order is being
 * started or the details were asked for; nothing was removed. The references
 * your team added for what the workshop can make are a second fold.
 *
 * A fabric supplier opens on its Fabric Library (preview36; 0196): its materials and prices, each added
 * to a costume's costing. Any other supplier keeps the same list in a "Materials and prices" fold.
 */
import { FabricLibrary } from '../../../components/FabricLibrary';
import { LibraryGrid } from '../../../components/LibraryGrid';
import { TailorCatalogue } from '../../../components/TailorCatalogue';
import { TailorProfileFrame } from '../../../components/TailorProfileFrame';
import { TailorProfileTab } from '../../../components/TailorProfileTab';

export const dynamic = 'force-dynamic';

export default async function TailorCatalogueTab({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ order?: string; details?: string }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  const { order, details } = await searchParams;
  return (
    <TailorProfileFrame id={id} tab="catalogue">
      {(vendor, projectId) => (
        <>
          {/* preview36's fabric supplier opens on its Fabric Library; any other supplier keeps a price list in a fold. */}
          {vendor.kind === 'fabric' ? <FabricLibrary key={`f-${projectId}`} vendorId={vendor.id} vendorName={vendor.name} projectId={projectId} fabric /> : null}
          <TailorCatalogue key={projectId} vendorId={vendor.id} vendorName={vendor.name} />
          <details className="tsend__fold" id="workshop-details" data-testid="workshop-details-fold" open={order === 'new' || details === 'open'}>
            <summary>Workshop details, orders and your team&rsquo;s reviews</summary>
            <TailorProfileTab vendor={vendor} projectId={projectId} />
          </details>
          {vendor.kind === 'fabric' ? null : (
            <details className="tsend__fold" data-testid="materials-fold">
              <summary>Materials and prices</summary>
              <FabricLibrary key={`m-${projectId}`} vendorId={vendor.id} vendorName={vendor.name} projectId={projectId} fabric={false} />
            </details>
          )}
          <details className="tsend__fold" data-testid="capabilities-fold">
            <summary>What this workshop can make</summary>
            <section className="tprof__panel" data-testid="capabilities">
              <p className="tprof__muted">References your team added for the kinds of pieces this workshop takes on.</p>
              <LibraryGrid
                listUrl={`/api/tailors/${vendor.id}/capabilities`} itemBase="/api/library-items"
                noun="reference" image layout="masonry" testid="capability-grid" exportName="capabilities.csv"
                empty={{ line: 'Pictures of what this workshop can make go here.', lineArt: 'pin' }}
                fields={[
                  { key: 'title', label: 'Title', kind: 'text', required: true, max: 120 },
                  { key: 'note', label: 'Note', kind: 'textarea', max: 1000 },
                ]}
                metaKeys={['note']}
              />
            </section>
          </details>
        </>
      )}
    </TailorProfileFrame>
  );
}
