/** A tailor's Moodboard tab: what this workshop can make, as references your team added. */
import { LibraryGrid } from '../../../../components/LibraryGrid';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorMoodboardTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="moodboard">
      {(vendor) => (
        <section className="tprof__panel" data-testid="capabilities">
          <div className="tprof__panel-head">
            <h3 className="tprof__panel-title">What this workshop can make</h3>
          </div>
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
      )}
    </TailorProfileFrame>
  );
}
