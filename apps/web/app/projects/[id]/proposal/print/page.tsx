/**
 * A production's costume design proposal as a printed document, or a PDF from
 * the print dialog (preview36 layer 20, "Print / PDF"). A print surface: no
 * sidebar, and the `print-sheet` class keeps it in the default colours
 * whatever theme the screen is set to.
 *
 * The production house opens this page from the mail's "Open the proposal"
 * link, and the studio's own reads refuse a house's guest token. So when they
 * refuse, the page asks for the proposal as the house was sent it; anybody who
 * is not that production's house is refused there too, and reads the message
 * below.
 */
import { ProposalSheet } from '../../../../../components/ProjectProposal';
import { HouseProposalSheet } from '../../../../../components/proposal/HouseProposalSheet';
import { NoSessionPrint } from '../../../../../components/StatePanels';
import { loadHouseProposal } from '../../../../../lib/house-proposal';
import { loadProject } from '../../../../../lib/project-profile';
import { loadProposal } from '../../../../../lib/proposal';
import { readSession } from '../../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="This proposal" />;
  const loaded = await loadProject(session, id);
  if (!loaded.ok) {
    const sent = await loadHouseProposal(session, id);
    if (sent !== null) return <HouseProposalSheet doc={sent} />;
    return (
      <main className="print-sheet" data-testid="proposal-sheet-missing">
        <p>{loaded.status === 404 ? 'No production here has that address.' : 'This production could not be read.'}</p>
      </main>
    );
  }
  return <ProposalSheet data={await loadProposal(session, loaded.value)} />;
}
