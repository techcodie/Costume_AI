/** Students workspace — Closet: the same closet as Designer Home. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { LibraryGrid } from '../../../components/LibraryGrid';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-closet" workspace="students" title={<><em>Closet</em></>} crumb={session === null ? 'Not signed in' : 'Library'}>
      {session === null ? <NoSession /> : (
        <>
        {/* preview36's head for a student's Closet (`renderCloset`, design 16549). */}
        <header className="stu__head stu__head--page" data-testid="student-closet-head">
          <div>
            {/* No heading: the page's head line already says Closet (named once, the client, 20 December). */}
            <p className="stu__lede">Upload your garments, then find them again by category, brand or year.</p>
          </div>
        </header>
        <section className="tprof__panel">
          <LibraryGrid listUrl="/api/closet" itemBase="/api/closet" noun="piece" image layout="grid" search testid="closet" exportName="closet.csv"
            empty={{ line: 'Pieces you keep for reference go here.', lineArt: 'coat' }}
            fields={[
              { key: 'title', label: 'Title', kind: 'text', required: true, max: 120 },
              { key: 'brand', label: 'Brand', kind: 'text', max: 120 },
              { key: 'year', label: 'Year', kind: 'int' },
            ]}
            metaKeys={['brand', 'year', 'category']} />
        </section>
        </>
      )}
    </PageShell>
  );
}
