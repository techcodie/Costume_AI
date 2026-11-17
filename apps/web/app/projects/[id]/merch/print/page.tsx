/**
 * A production's merchandise plan, printable on the house's letterhead
 * (preview36 layer 28, "Generate PDF on letterhead"). A print surface: no
 * sidebar, and the `print-sheet` class keeps it in the default colours
 * whatever theme the screen is set to.
 */
import { MerchPrintSheet } from '../../../../../components/MerchPrintSheet';
import { NoSessionPrint } from '../../../../../components/StatePanels';
import { loadProject } from '../../../../../lib/project-profile';
import { readSession } from '../../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="This merchandise plan" />;
  const loaded = await loadProject(session, id);
  if (!loaded.ok) {
    return (
      <main className="print-sheet" data-testid="merch-sheet-missing">
        <p>{loaded.status === 404 ? 'No production here has that address.' : 'This production could not be read.'}</p>
      </main>
    );
  }
  const p = loaded.value;
  return <MerchPrintSheet projectId={p.id} title={p.title} houseName={p.houseName} typeLabel={p.contentLabel} />;
}
