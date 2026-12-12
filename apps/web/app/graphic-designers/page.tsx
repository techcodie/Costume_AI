/**
 * Community — under sir's 7 December Community header (Discussion room,
 * Designer directory, Shared mood boards; who is active now; how many
 * designers): components/people/CommunityDirectoryHead.tsx. Below it, the
 * teacher's design (27 November 2026): the studio's four tabs,
 * then freelancers' own published portfolios (components/CommunityStudio.tsx,
 * on 0143). Below it, as before: hire requests to your studio's freelancers,
 * the talent your team keeps, and what is shared across studios. The route
 * keeps its address.
 *
 * `?request=<id>` is a hire request Needs you opened (before the deploy,
 * 23 November 2026): Hire requests marks it and brings it into view.
 */
import { CommunityStudio } from '../../components/CommunityStudio';
import { CommunityDirectoryHead } from '../../components/people/CommunityDirectoryHead';
import { HireRequests } from '../../components/HireRequests';
import { CommunityShared } from '../../components/SharedBoards';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';
import { TalentLibrary } from '../../components/TalentMarket';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ request?: string | string[]; q?: string | string[] }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { request, q } = await searchParams;
  /* "Find designers in {city}" on the About page: the directory opens searched for that city. */
  const query = typeof q === 'string' ? q.trim().slice(0, 80) : '';
  const asked = typeof request === 'string' && UUID.test(request) ? request : null;
  return (
    <PageShell active="graphic-designers" title={<>Community <em>· Freelancers</em></>} bare={session !== null} keepCrumbs
      crumb={session === null ? 'Not signed in' : 'Costume illustrators, tailors, embroiderers and stylists to hire for your next production'}>
      {session === null ? <NoSession /> : (
        <>
          {/* Sir's 7 December Community: this is its Designer directory, under his header and its three tabs. */}
          <CommunityDirectoryHead />
          <div className="s7-dir-body">
            <CommunityStudio initialQuery={query} />
            {/* First of the older surfaces, where nothing loading above can push it away; it draws nothing when there is no request. */}
            <HireRequests asked={asked} />
            <TalentLibrary />
            {/* Shared across studios (Update 5, Prompt 9, D15). */}
            <CommunityShared />
          </div>
        </>
      )}
    </PageShell>
  );
}
