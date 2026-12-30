/**
 * FREELANCE GIGS — sir's 7 December page (components/people/GigsStudio.tsx):
 * Hiring, Offering services and My gigs as photo cards, on the shared crew
 * requirements and the published portfolios (0126, 0143, 0177).
 *
 *   /gigs                      Hiring
 *   /gigs?tab=services         Offering services            (&offer=1 opens "Offer your services")
 *   /gigs?tab=mine             My gigs
 *   /gigs?post=1               Hiring, with "Post a requirement" open
 *   /gigs?tab=leads            THE LEADS BOARD (preview36 layer 34, components/GigsBoard.tsx): every
 *                              studio's leads — his "Leads", a page of its own beside Freelance gigs
 *                              (&post=1 opens "Post a lead")
 *
 * The top bar's quick "Post a lead" arrives with what it already said
 * (`?post=1&need=&budget=&note=&kind=`), and a lead's link with `?lead=`: both
 * are the Leads board's, so they open it.
 *
 * Its fixed words are the site owner's to type over in Live editing (key
 * `freelance-gigs`; `?words=edit` opens them): both views are wrapped, so what
 * either draws reads what was published. Live editing opens Hiring, which draws
 * no header; the Leads board's header title (components/PageTitles.tsx) is not
 * reached there.
 */
import { GigsBoard, type LeadPrefill } from '../../components/GigsBoard';
import { GigsStudio, type GigTab } from '../../components/people/GigsStudio';
import { GIG_CATEGORIES } from '../../lib/gigs';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import { PageCards } from '../../components/site/PageCards';
import { WordsProvider } from '../../components/site/Words';
import { pageCardDesign } from '../../lib/page-cards-server';
import { readPageWords } from '../../lib/site-words-server';

export const dynamic = 'force-dynamic';

/* The top bar's quick form names a need in the teacher's words; each is the board's category of that name, or Other. */
const NEED_CATEGORY: Readonly<Record<string, string>> = {
  Tailor: 'Tailors', 'Pattern maker': 'Pattern makers', Stylist: 'Stylists', Illustrator: 'Illustrators', 'Embroidery artist': 'Embroidery artists',
};

interface Query { post?: string; need?: string; budget?: string; note?: string; kind?: string; tab?: string; offer?: string; lead?: string; words?: string | string[] }

/** `?need=&budget=&note=&kind=` — what the top bar's "Post a lead" already said; the full form starts from it. */
function prefillOf(q: Query): LeadPrefill | undefined {
  const need = q.need?.slice(0, 60).trim() ?? '';
  if (need === '' && (q.budget ?? '') === '' && (q.note ?? '') === '') return undefined;
  const category = NEED_CATEGORY[need] ?? 'Other';
  const budget = q.budget?.slice(0, 40).trim() ?? '';
  return {
    title: need === '' ? '' : `${need} needed`,
    kind: q.kind === 'wish' ? 'wish' : 'real',
    category: (GIG_CATEGORIES as readonly string[]).includes(category) ? category : 'Other',
    budget: budget === '' || budget.startsWith('₹') ? budget : `₹${budget}`,
    brief: q.note?.slice(0, 2000) ?? '',
  };
}

export default async function Gigs({ searchParams }: { searchParams: Promise<Query> }): Promise<React.ReactElement> {
  const session = await readSession();
  const q = await searchParams;
  const title = <>Freelance <em>gigs</em></>;
  if (session === null) return <PageShell active="gigs" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const [me, words] = await Promise.all([
    apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
    readPageWords('freelance-gigs', q.words === 'edit'),
  ]);
  const who = me?.ok === true ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  const prefill = prefillOf(q);
  if (q.tab === 'leads' || prefill !== undefined || typeof q.lead === 'string') {
    return (
      <WordsProvider page="freelance-gigs" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
      <PageShell active="gigs" title={<>Freelance gigs <em>· Leads</em></>} crumb="Wish lists and real requirements" bare keepCrumbs named="Freelance gigs">
        <GigsBoard orgId={session.orgId} me={who} startPosting={q.post === '1'} prefill={prefill} />
      </PageShell>
      </WordsProvider>
    );
  }
  const tab: GigTab = q.tab === 'services' ? 'talent' : q.tab === 'mine' ? 'mine' : 'jobs';
  return (
    <WordsProvider page="freelance-gigs" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell active="gigs" title={title} crumb="Costume crew, on demand" bare keepCrumbs named="Freelance gigs">
      <PageCards page="fl" design={await pageCardDesign('fl')}>
        <GigsStudio initialTab={tab} startPosting={q.post === '1'} startOffering={q.offer === '1'} me={{ name: who.name === '' ? who.email : who.name }} />
      </PageCards>
    </PageShell>
    </WordsProvider>
  );

}
