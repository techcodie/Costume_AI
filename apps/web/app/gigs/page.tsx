/**
 * FREELANCE GIGS — THE LEADS BOARD (preview36 layer 34): every studio's
 * leads, shared since Update 5, Prompt 9 (D15). Posting publishes at once
 * (components/GigsBoard.tsx). Your name and email start the contact, which
 * stays with your studio. `?post=1` — the care strip's "Post a lead" (Update 5,
 * Prompt 12) — opens the form.
 */
import { GigsBoard, type LeadPrefill } from '../../components/GigsBoard';
import { GIG_CATEGORIES } from '../../lib/gigs';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

/* The top bar's quick form names a need in the teacher's words; each is the board's category of that name, or Other. */
const NEED_CATEGORY: Readonly<Record<string, string>> = {
  Tailor: 'Tailors', 'Pattern maker': 'Pattern makers', Stylist: 'Stylists', Illustrator: 'Illustrators', 'Embroidery artist': 'Other',
};

/** `?need=&budget=&note=&kind=` — what the top bar's "Post a lead" already said; the full form starts from it. */
function prefillOf(q: { need?: string; budget?: string; note?: string; kind?: string }): LeadPrefill | undefined {
  const need = q.need?.slice(0, 60).trim() ?? '';
  if (need === '' && (q.budget ?? '') === '' && (q.note ?? '') === '') return undefined;
  const category = NEED_CATEGORY[need] ?? 'Other';
  const budget = q.budget?.slice(0, 40).trim() ?? '';
  return {
    title: need === '' ? '' : `${q.kind === 'wish' ? 'Wish list: ' : ''}${need} needed`,
    category: (GIG_CATEGORIES as readonly string[]).includes(category) ? category : 'Other',
    budget: budget === '' || budget.startsWith('₹') ? budget : `₹${budget}`,
    brief: q.note?.slice(0, 2000) ?? '',
  };
}

export default async function Gigs({ searchParams }: { searchParams: Promise<{ post?: string; need?: string; budget?: string; note?: string; kind?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Freelance <em>gigs</em></>;
  if (session === null) return <PageShell active="gigs" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null);
  const who = me?.ok === true ? { name: me.body.displayName ?? '', email: me.body.email } : { name: '', email: '' };
  return (
    <PageShell active="gigs" title={title} crumb="Post what you need">
      <GigsBoard orgId={session.orgId} me={who} startPosting={(await searchParams).post === '1'} prefill={prefillOf(await searchParams)} />
    </PageShell>
  );
}
