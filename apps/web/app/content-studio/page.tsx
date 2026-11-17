/**
 * My Canvas (preview36's name for Content Studio, layer 30): every script in
 * the organisation, read as the design's cards, with a logline the team
 * writes. No AI writing. The route keeps its address.
 */
import { PageShell } from '../../components/PageShell';
import { ContentStudio } from '../../components/Sections';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="content-studio" title={<>My <em>Canvas</em></>} crumb={session === null ? 'Not signed in' : 'Every script in your organisation'}>
      {session === null ? <NoSession /> : <ContentStudio currentProjectId={session.projectId} />}
    </PageShell>
  );
}
