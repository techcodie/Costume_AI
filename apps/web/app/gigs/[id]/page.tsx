/** One freelance gig (preview36 layer 36's gig page), kept in this browser (components/GigsBoard.tsx). */
import { GigPage } from '../../../components/GigsBoard';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Gig({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  const title = <>Freelance <em>gig</em></>;
  if (session === null) return <PageShell active="gigs" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="gigs" title={title} crumb="Freelance gigs" item="A gig">
      <GigPage orgId={session.orgId} gigId={id} />
    </PageShell>
  );
}
