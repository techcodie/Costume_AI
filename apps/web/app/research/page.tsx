/**
 * COSTUME AI RESEARCH (preview36 layer 31: the button at the centre of the
 * menu). The design opens it as a panel under the menu; here, as with
 * Prepare a proposal, it is its own page, reached from the same place.
 *
 * The search and the answer run on the server (Update 5, Prompt 10a): see
 * components/ResearchDesk.tsx.
 */
import { PageShell } from '../../components/PageShell';
import { ResearchDesk } from '../../components/ResearchDesk';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Research(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Costume AI <em>research</em></>;
  if (session === null) return <PageShell active="ai-research" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="ai-research" title={title} crumb="Search everything you keep">
      <ResearchDesk />
    </PageShell>
  );
}
