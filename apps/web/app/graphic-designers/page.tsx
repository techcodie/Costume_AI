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
 *
 * Its fixed words are sir's to change in Live editing (0228; key "community"):
 * each is a <W> in the components below. Portfolios, people, requests and
 * counts are data, not words. The header's title and line are not drawn on
 * this page's signed-in path (its head is his), so they are not texts.
 */
import { CommunityStudio } from '../../components/CommunityStudio';
import { CommunityDirectoryHead } from '../../components/people/CommunityDirectoryHead';
import { HireRequests } from '../../components/HireRequests';
import { CommunityShared } from '../../components/SharedBoards';
import { PageShell } from '../../components/PageShell';
import { WordsProvider } from '../../components/site/Words';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';
import { readPageWords } from '../../lib/site-words-server';
import { TalentLibrary } from '../../components/TalentMarket';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ request?: string | string[]; q?: string | string[]; words?: string | string[] }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { request, q, words: wordsAsked } = await searchParams;
  /* "Find designers in {city}" on the About page: the directory opens searched for that city. */
  const query = typeof q === 'string' ? q.trim().slice(0, 80) : '';
  const asked = typeof request === 'string' && UUID.test(request) ? request : null;
  const title = <>Community <em>· Freelancers</em></>;
  if (session === null) return <PageShell active="graphic-designers" title={title} keepCrumbs crumb="Not signed in"><NoSession /></PageShell>;
  const words = await readPageWords('community', wordsAsked === 'edit');
  return (
    <WordsProvider page="community" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active="graphic-designers" title={title} bare keepCrumbs named="Community"
      crumb="Costume illustrators, tailors, embroiderers and stylists to hire for your next production">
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
    </PageShell>
    </WordsProvider>
  );
}
