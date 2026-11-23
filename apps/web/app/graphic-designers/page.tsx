/**
 * Community (preview35's name for Freelancers): creative talent your team
 * works with, and jobs. The route keeps its address.
 *
 * `?request=<id>` is a hire request Needs you opened (before the deploy,
 * 23 November 2026): Hire requests marks it and brings it into view.
 */
import { HireRequests } from '../../components/HireRequests';
import { CommunityShared } from '../../components/SharedBoards';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';
import { TalentLibrary } from '../../components/TalentMarket';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ request?: string | string[] }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { request } = await searchParams;
  const asked = typeof request === 'string' && UUID.test(request) ? request : null;
  return (
    <PageShell active="graphic-designers" title={<>Freelancer <em>Community</em></>} crumb={session === null ? 'Not signed in' : 'Freelancers your team works with'}>
      {session === null ? <NoSession /> : (
        <>
          {/* First, where nothing loading above can push it away; it draws nothing when there is no request. */}
          <HireRequests asked={asked} />
          <TalentLibrary />
          {/* Shared across studios (Update 5, Prompt 9, D15). */}
          <CommunityShared />
        </>
      )}
    </PageShell>
  );
}
