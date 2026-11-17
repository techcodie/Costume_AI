/** A production's costume design proposal: its records, read fresh, with the designer's words kept in this browser. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProposalBuilder } from '../../../../components/ProjectProposal';
import { loadProposal } from '../../../../lib/proposal';
import { readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <ProjectFrame projectId={id} tab="proposal" render={async ({ project }) => {
      const session = await readSession();
      if (session === null) return null;
      return <ProposalBuilder data={await loadProposal(session, project)} />;
    }} />
  );
}
