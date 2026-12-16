'use client';

/**
 * THE LEADS BOARD (preview36 layer 34 `renderLeads`, layer 36's gig page) —
 * shared across studios since Update 5, Prompt 9 (D15).
 *
 * Every studio's open leads, searchable by a word and a category. Posting a
 * lead PUBLISHES IT AT ONCE, as the HTML says ("It appears for everyone in
 * Leads"). Its contact details stay with your studio: other studios reach you
 * by applying, with a message and a portfolio link, and your own lead shows
 * its applicants with their status. Gigs kept in this browser before arrive
 * unpublished, each with Publish, because they were private when kept.
 *
 * Reference pictures are not on the board: a picture is a file of the studio
 * that posted it, and another studio cannot open it.
 *
 * The board's own words (its head, the figures' labels, the shared-board note,
 * buttons and hints) are <W> texts of Freelance gigs in Live editing (key
 * `freelance-gigs`); leads, counts, categories, form fields and state lines
 * are not. The lead's own page (GigPage, /gigs/[id]) is not a designed page
 * and is left as it is.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { GIG_CATEGORIES, GIGS_COLLECTION, linesOf, postedAgo } from '../lib/gigs';
import { orgKey, type BridgeSpec } from '../lib/import-bridge';
import { mailtoLink } from '../lib/project-preview';
import { ImportBanner } from './ImportBanner';
import { ReportPublic } from './ReportPublic';
import { FeatureOff } from './FeatureOff';
import { isOff, useFeatures } from '../lib/features';
import { hrefFor } from '../lib/entities';
import { W } from './site/Words';

export interface BoardLead { id: string; title: string; category: string; budget: string; neededBy: string | null; place: string; brief: string; needs: string[]; deliverables: string[]; status: string; poster: string; publishedAt: string; mine: boolean; myApplication: string | null }
interface Application { id: string; name: string; message: string; portfolioUrl: string; status: string; at: string }
export interface MyLead { id: string; publicId: string | null; hidden: boolean; title: string; category: string; status: string; contact: { name: string; role: string; email: string; phone: string }; applications: Application[]; createdAt: string }

const STATUS_WORD: Record<string, string> = { new: 'New', shortlisted: 'Shortlisted', declined: 'Declined', hired: 'Hired' };
/** preview36's last chip: the leads your studio posted. Not a category a lead can have, so it cannot collide with one. */
const MY_LEADS = '★ My leads';
/** A poster's initials for the round mark beside their name (preview36's `.ld-by i`). */
const initialsOf = (name: string): string => name.split(/\s+/).filter((w) => w !== '').slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '·';

async function send(path: string, body?: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { ok: r.ok, body: await r.json().catch(() => ({})) as Record<string, unknown> };
  } catch { return { ok: false, body: { error: 'The studio could not be reached.' } }; }
}
const errorOf = (b: Record<string, unknown>, fallback = 'That did not go through.'): string => (typeof b['error'] === 'string' ? b['error'] : fallback);

function useLeads(): { board: BoardLead[] | null; mine: MyLead[] | null; error: string | null; reload: () => Promise<void> } {
  const [board, setBoard] = useState<BoardLead[] | null>(null);
  const [mine, setMine] = useState<MyLead[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const [b, m] = await Promise.all([fetch('/api/leads/board', { cache: 'no-store' }), fetch('/api/leads/mine', { cache: 'no-store' })]);
      if (!b.ok || !m.ok) { setError(`The studio answered ${b.ok ? m.status : b.status}.`); return; }
      setBoard((await b.json() as { leads: BoardLead[] }).leads);
      setMine((await m.json() as { leads: MyLead[] }).leads);
      setError(null);
    } catch { setError('The studio could not be reached.'); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { board, mine, error, reload };
}

/** What the top bar's quick "Post a lead" already said (components/studio/StudioPanels.tsx), to start the full form from. */
export interface LeadPrefill { title: string; category: string; budget: string; brief: string }

export function GigsBoard({ orgId, me, startPosting = false, prefill }: {
  orgId: string; me: { name: string; email: string };
  /** Arrived from the top bar's "Post a lead" (Update 5, Prompt 12): the form is open. */
  startPosting?: boolean;
  prefill?: LeadPrefill;
}): React.ReactElement {
  /* Prompt 16e: the public boards switched off by the platform team say so, in place of the board. */
  const features = useFeatures();
  const { board, mine, error, reload } = useLeads();
  /* A category, or MY_LEADS — preview36's "★ My leads". */
  const [category, setCategory] = useState('All');
  const [q, setQ] = useState('');
  const [posting, setPosting] = useState(startPosting);
  useEffect(() => { if (startPosting) setPosting(true); }, [startPosting]);
  const needle = q.trim().toLowerCase();
  const shown = (board ?? [])
    .filter((g) => category === 'All' || (category === MY_LEADS ? g.mine : g.category === category))
    .filter((g) => needle === '' || `${g.title} ${g.brief} ${g.place} ${g.category} ${g.poster}`.toLowerCase().includes(needle));
  const unpublished = (mine ?? []).filter((l) => l.publicId === null);
  const importSpec: BridgeSpec<unknown> = { storeKey: orgKey(orgId, GIGS_COLLECTION), collection: 'leads', itemsOf: (d) => (Array.isArray(d) ? d as Record<string, unknown>[] : []) };
  const now = Date.now();
  if (isOff(features, 'publicBoards')) return <div className="gig" data-testid="gigs"><FeatureOff feature="publicBoards" /></div>;
  return (
    <div className="gig" data-testid="gigs">
      {/* preview36's head (`.u-head`): "Freelance gigs", its line, the search and "Post a lead". */}
      <div className="mpg-head">
        <div className="mpg-head__text">
          <h3 className="mpg-head__title"><W s="freelance-gigs.head">Freelance gigs</W></h3>
          <p className="mpg-head__line"><W s="freelance-gigs.leads-head">Post what you need — freelancers, tailors and studios see it instantly.</W></p>
        </div>
        <div className="mpg-head__acts">
          <input className="phx__input mpg-head__search" aria-label="Search leads" placeholder="Search leads…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="gigs-search" />
          <button type="button" className="button mpg-gig__post" onClick={() => setPosting(!posting)} data-testid="gigs-post">
            <span aria-hidden="true">📤</span><W s="freelance-gigs.leads-head">Post a lead</W> <span className="mpg__go" aria-hidden="true">＋</span>
          </button>
        </div>
      </div>
      {/* preview36's four figures (`.ld-kpi`), each read from the board. Another studio's applicants are theirs to see,
          so the second figure counts the applications to the leads your studio posted, and says so. */}
      <dl className="mpg-gig__kpis" data-testid="gigs-kpis">
        <div><dt><W s="freelance-gigs.leads-figures">Open leads</W></dt><dd data-testid="gigs-kpi-open">{board === null ? '—' : board.filter((g) => g.status === 'open').length}</dd></div>
        <div><dt><W s="freelance-gigs.leads-figures">Applications to you</W></dt><dd data-testid="gigs-kpi-applications">{mine === null ? '—' : mine.reduce((n, l) => n + l.applications.length, 0)}</dd></div>
        <div><dt><W s="freelance-gigs.leads-figures">You applied</W></dt><dd data-testid="gigs-kpi-applied">{board === null ? '—' : board.filter((g) => g.myApplication !== null).length}</dd></div>
        <div><dt><W s="freelance-gigs.leads-figures">You posted</W></dt><dd data-testid="gigs-kpi-posted">{board === null ? '—' : board.filter((g) => g.mine).length}</dd></div>
      </dl>
      <p className="mpg-gig__shared" data-testid="gigs-shared">
        <b><W s="freelance-gigs.leads-shared">Every studio sees this board.</W></b> <W s="freelance-gigs.leads-shared">A lead you post appears here for everyone at once. Your contact details stay with your studio: people reach you by applying.</W>
      </p>
      <ImportBanner spec={importSpec} onMoved={() => { void reload(); }} />
      {posting ? <PostForm me={me} prefill={prefill} onCancel={() => setPosting(false)} onPosted={() => { setPosting(false); void reload(); }} /> : null}
      {unpublished.length === 0 ? null : (
        <section className="know__panel" aria-label="Not published" data-testid="gigs-unpublished">
          <h3 className="know__h"><W s="freelance-gigs.leads-kept">Kept from this browser, not published</W></h3>
          <p className="know__hint"><W s="freelance-gigs.leads-kept">These were private when kept. Nobody else sees them until you publish one.</W></p>
          <ul className="gig__list">
            {unpublished.map((l) => (
              <li key={l.id} data-testid="gig-unpublished" data-lead={l.id}>
                <b>{l.title}</b> <small>{l.category}</small>{' '}
                <button type="button" className="button button--ghost button--sm" onClick={() => { void send(`/api/leads/${encodeURIComponent(l.id)}/publish`).then(() => reload()); }} data-testid="gig-publish"><W s="freelance-gigs.leads-kept">Publish</W></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {/* preview36's chips (`.fchips`): every category with its real count, then "★ My leads". */}
      <div className="mpg-chips" role="group" aria-label="Looking for">
        {['All', ...GIG_CATEGORIES, MY_LEADS].map((c) => {
          const n = board === null ? null : c === 'All' ? board.length : c === MY_LEADS ? null : board.filter((g) => g.category === c).length;
          return (
            <button key={c} type="button" className={`mpg-chips__chip${category === c ? ' is-on' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)}
              data-testid={c === MY_LEADS ? 'gigs-mine' : 'gigs-category'} data-category={c === MY_LEADS ? undefined : c}>
              {c} {n === null ? null : <span className="mpg-chips__n">{n}</span>}
            </button>
          );
        })}
      </div>
      {error !== null ? <p className="prj__note" role="alert" data-testid="gigs-unread">The board could not be read: {error}</p>
        : board === null ? <p className="know__hint" aria-busy="true">Reading the board…</p>
          : board.length === 0 ? <p className="prj__empty" data-testid="gigs-empty">No leads on the board yet. Post what you need: a poster, a pattern, a stylist for two days.</p>
            : shown.length === 0 ? <p className="know__hint">No lead matches.</p> : (
              <ul className="mpg-gig__grid" data-testid="gigs-grid">
                {shown.map((g) => {
                  /* Your own lead counts its applicants (they are yours to see); another studio's does not show theirs. */
                  const applied = g.mine ? mine?.find((l) => l.publicId === g.id)?.applications.length ?? null : null;
                  return (
                    /* preview36's lead (`.ld-card`): the ochre edge, the category and when, the title and brief, the
                       budget, date and place, then who posted it and the one action. */
                    <li key={g.id} className="mpg-gig__card" data-testid="gig" data-gig={g.id} data-mine={g.mine ? 'true' : 'false'}>
                      <div className="mpg-gig__top"><span className="mpg-gig__cat">{g.category}</span><small>{postedAgo(g.publishedAt, now)}</small></div>
                      <h4 className="mpg-gig__title"><Link href={hrefFor('lead', g.id)} data-testid="gig-open">{g.title}</Link></h4>
                      <p className="mpg-gig__brief">{g.brief === '' ? 'No brief written.' : g.brief}</p>
                      <p className="mpg-gig__meta">
                        <span>💰 {g.budget === '' ? 'Budget open' : g.budget}</span>
                        <span>📅 {g.neededBy === null ? 'Date flexible' : g.neededBy}</span>
                        <span>📍 {g.place === '' ? 'Remote' : g.place}</span>
                      </p>
                      <div className="mpg-gig__foot">
                        <div className="mpg-gig__by">
                          <i aria-hidden="true">{initialsOf(g.mine ? 'Your studio' : g.poster)}</i>
                          <div>
                            <b data-testid="gig-poster">{g.mine ? 'Your studio' : g.poster}{g.status === 'filled' ? ' · filled' : ''}</b>
                            {applied === null ? null : <small data-testid="gig-applied-count">{applied} applied</small>}
                          </div>
                        </div>
                        <div className="mpg-gig__acts">
                          {g.mine ? null : <ReportPublic kind="lead" id={g.id} />}
                          <Link className="button mpg-gig__go" href={hrefFor('lead', g.id)}>
                            {g.mine ? 'Applicants' : g.myApplication === null ? 'Apply' : `Applied · ${STATUS_WORD[g.myApplication] ?? g.myApplication}`}
                            <span className="mpg__go" aria-hidden="true">→</span>
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
    </div>
  );
}

function PostForm({ me, prefill, onCancel, onPosted }: { me: { name: string; email: string }; prefill?: LeadPrefill; onCancel: () => void; onPosted: () => void }): React.ReactElement {
  const [f, setF] = useState({
    title: prefill?.title ?? '', category: prefill?.category ?? (GIG_CATEGORIES[0] as string), budget: prefill?.budget ?? '', neededBy: '', place: '',
    brief: prefill?.brief ?? '', needs: '', deliverables: '',
    contactName: me.name, contactRole: '', contactEmail: me.email, contactPhone: '',
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof f, label: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}): React.ReactElement => (
    <label className="gig__field"><span>{label}</span>
      <input className="phx__input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`gig-form-${k}`} {...extra} /></label>
  );
  const post = async (): Promise<void> => {
    if (f.title.trim() === '') { setProblem('Give the lead a title.'); return; }
    setBusy(true);
    const r = await send('/api/leads', {
      title: f.title, category: f.category, budget: f.budget, neededBy: f.neededBy, place: f.place, brief: f.brief,
      needs: linesOf(f.needs), deliverables: linesOf(f.deliverables),
      contact: { name: f.contactName, role: f.contactRole, email: f.contactEmail, phone: f.contactPhone },
    });
    setBusy(false);
    if (!r.ok) { setProblem(errorOf(r.body)); return; }
    onPosted();
  };
  return (
    <section className="gig__form" aria-label="Post a lead" data-testid="gig-form">
      <div className="gig__fields">
        {field('title', 'Title', { placeholder: 'e.g. Poster design for a period drama' })}
        <label className="gig__field"><span>Looking for</span>
          <select className="phx__input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} data-testid="gig-form-category">
            {GIG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
        {field('budget', 'Budget', { placeholder: '₹25,000, or ₹6,500 a day' })}
        {field('neededBy', 'Needed by', { type: 'date' })}
        {field('place', 'City, or Remote', { placeholder: 'Mumbai, or Remote' })}
        <label className="gig__field gig__field--wide"><span>The brief</span>
          <textarea className="phx__input" rows={3} value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} data-testid="gig-form-brief" /></label>
        <label className="gig__field gig__field--wide"><span>What you need from them, one a line</span>
          <textarea className="phx__input" rows={3} placeholder={'A portfolio with three relevant pieces\nSource files on delivery'} value={f.needs} onChange={(e) => setF({ ...f, needs: e.target.value })} data-testid="gig-form-needs" /></label>
        <label className="gig__field gig__field--wide"><span>Deliverables, one a line</span>
          <textarea className="phx__input" rows={2} value={f.deliverables} onChange={(e) => setF({ ...f, deliverables: e.target.value })} data-testid="gig-form-deliverables" /></label>
        {field('contactName', 'Who to contact (kept with your studio)')}
        {field('contactRole', 'Their role', { placeholder: 'e.g. Costume supervisor' })}
        {field('contactEmail', 'Email', { type: 'email' })}
        {field('contactPhone', 'Phone', { type: 'tel' })}
      </div>
      <p className="know__hint"><W s="freelance-gigs.leads-form">Posting publishes the lead for every studio. Who to contact is not shown to them.</W></p>
      <div className="know__acts">
        <button type="button" className="button button--primary button--sm" disabled={busy} onClick={() => { void post(); }} data-testid="gig-form-save"><W s="freelance-gigs.leads-form">Post the lead</W></button>
        <button type="button" className="button button--ghost button--sm" onClick={onCancel}><W s="freelance-gigs.leads-form">Cancel</W></button>

      </div>
      {problem === null ? null : <p className="prj__note" role="alert" data-testid="gig-form-problem">{problem}</p>}
    </section>
  );
}

export function GigPage({ gigId }: { gigId: string }): React.ReactElement {
  const { board, mine, error, reload } = useLeads();
  if (error !== null) return <p className="prj__note" role="alert" data-testid="gig-unread">The lead could not be read: {error}</p>;
  if (board === null || mine === null) return <p className="know__hint" aria-busy="true">Reading the lead…</p>;
  const g = board.find((x) => x.id === gigId);
  if (g === undefined) {
    return <p className="prj__note" data-testid="gig-missing">This lead is not on the board: it was withdrawn, or it never was. <Link href="/gigs">Every lead</Link></p>;
  }
  const own = g.mine ? mine.find((l) => l.publicId === g.id) : undefined;
  const similar = board.filter((x) => x.id !== g.id && x.category === g.category);
  return (
    <div className="gig" data-testid="gig-page" data-gig={g.id}>
      <section className="gig__hero">
        <div>
          <span className="know__badge">{g.category}</span>
          <h2 className="gig__page-title">{g.title}</h2>
          <p className="gig__meta">
            <span>{g.budget === '' ? 'Budget open' : g.budget}</span>
            <span>{g.neededBy === null ? 'Date flexible' : `Needed by ${g.neededBy}`}</span>
            <span>{g.place === '' ? 'Remote' : g.place}</span>
            <span>Posted {postedAgo(g.publishedAt, Date.now())} by {g.mine ? 'your studio' : g.poster}</span>
          </p>
        </div>
        {own === undefined ? <ReportPublic kind="lead" id={g.id} /> : <LeadStatus lead={own} reload={reload} />}
      </section>
      <div className="gig__body">
        <div className="gig__main">
          <section className="know__panel" aria-label="Brief">
            <h3 className="know__h">Brief</h3>
            <p className="know__text">{g.brief === '' ? 'No brief written.' : g.brief}</p>
            {g.needs.length === 0 ? null : <><h3 className="know__h">What we need</h3><ul className="gig__list" data-testid="gig-needs">{g.needs.map((n, i) => <li key={`${i}:${n}`}>{n}</li>)}</ul></>}
            {g.deliverables.length === 0 ? null : <><h3 className="know__h">Deliverables</h3><ul className="know__tags" data-testid="gig-deliverables">{g.deliverables.map((d, i) => <li key={`${i}:${d}`}>{d}</li>)}</ul></>}
          </section>
          {own === undefined ? <Apply lead={g} reload={reload} /> : <Applicants lead={own} reload={reload} />}
        </div>
        <aside className="gig__side">
          {own === undefined ? null : (
            <section className="know__panel" aria-label="Who to contact" data-testid="gig-contact">
              <h3 className="know__h">Who to contact</h3>
              <p className="gig__who"><b>{own.contact.name === '' ? 'Not named' : own.contact.name}</b>{own.contact.role === '' ? null : <small>{own.contact.role}</small>}</p>
              {own.contact.email === '' ? null : <a className="button button--ghost button--sm" href={mailtoLink(own.contact.email) ?? undefined}>Email {own.contact.email}</a>}
              <p className="know__hint">Kept with your studio: other studios do not see this.</p>
            </section>
          )}
          <section className="know__panel" aria-label="Similar leads">
            <h3 className="know__h">Similar leads</h3>
            {similar.length === 0 ? <p className="know__hint">None in {g.category} yet.</p> : (
              <ul className="gig__list">
                {similar.map((s) => <li key={s.id}><Link href={hrefFor('lead', s.id)} data-testid="gig-similar" data-gig={s.id}>{s.title}</Link> <small>{s.budget}</small></li>)}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function LeadStatus({ lead, reload }: { lead: MyLead; reload: () => Promise<void> }): React.ReactElement {
  const [problem, setProblem] = useState<string | null>(null);
  const set = async (status: string): Promise<void> => {
    const r = await send(`/api/leads/${encodeURIComponent(lead.id)}/status`, { status });
    setProblem(r.ok ? null : errorOf(r.body));
    await reload();
  };
  return (
    <div className="know__acts" data-testid="gig-status" data-status={lead.status}>
      {lead.status === 'open'
        ? <button type="button" className="button button--ghost button--sm" onClick={() => { void set('filled'); }} data-testid="gig-mark-filled">Mark as filled</button>
        : <button type="button" className="button button--ghost button--sm" onClick={() => { void set('open'); }} data-testid="gig-reopen">Open it again</button>}
      <button type="button" className="button button--ghost button--sm" onClick={() => { void set('withdrawn'); }} data-testid="gig-withdraw">Withdraw from the board</button>
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
    </div>
  );
}

function Apply({ lead, reload }: { lead: BoardLead; reload: () => Promise<void> }): React.ReactElement {
  const [message, setMessage] = useState('');
  const [portfolio, setPortfolio] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (lead.myApplication !== null) {
    return <section className="know__panel" aria-label="Your application"><h3 className="know__h">Your application</h3><p data-testid="gig-applied">You applied. Its status: {STATUS_WORD[lead.myApplication] ?? lead.myApplication}.</p></section>;
  }
  if (lead.status !== 'open') return <section className="know__panel"><p className="know__hint">This lead is filled; it takes no more applications.</p></section>;
  const apply = async (): Promise<void> => {
    setBusy(true);
    const r = await send(`/api/leads/board/${encodeURIComponent(lead.id)}/apply`, { message, portfolioUrl: portfolio });
    setBusy(false);
    if (!r.ok) { setProblem(errorOf(r.body)); return; }
    setProblem(null);
    await reload();
  };
  return (
    <section className="know__panel" aria-label="Apply" data-testid="gig-apply">
      <h3 className="know__h">Apply</h3>
      <label className="gig__field gig__field--wide"><span>Why you are right for it</span>
        <textarea className="phx__input" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="gig-apply-message" /></label>
      <label className="gig__field"><span>A portfolio link (https://…)</span>
        <input className="phx__input" value={portfolio} onChange={(e) => setPortfolio(e.target.value)} data-testid="gig-apply-portfolio" /></label>
      <p className="know__hint">{lead.poster} sees your name, this message and the link.</p>
      <button type="button" className="button button--primary button--sm" disabled={busy} onClick={() => { void apply(); }} data-testid="gig-apply-send">Send the application</button>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="gig-apply-problem">{problem}</p>}
    </section>
  );
}

function Applicants({ lead, reload }: { lead: MyLead; reload: () => Promise<void> }): React.ReactElement {
  const [problem, setProblem] = useState<string | null>(null);
  const set = async (id: string, status: string): Promise<void> => {
    const r = await send(`/api/lead-applications/${encodeURIComponent(id)}/status`, { status });
    setProblem(r.ok ? null : errorOf(r.body));
    await reload();
  };
  return (
    <section className="know__panel" aria-label="Applicants" data-testid="gig-applicants">
      <h3 className="know__h">Applicants <span>{lead.applications.length}</span></h3>
      {lead.applications.length === 0 ? <p className="know__hint" data-testid="gig-no-applicants">Nobody has applied yet.</p> : (
        <ul className="gig__list">
          {lead.applications.map((a) => (
            <li key={a.id} data-testid="gig-applicant" data-application={a.id} data-status={a.status}>
              <b>{a.name}</b> <small>{STATUS_WORD[a.status] ?? a.status}</small>
              <p>{a.message}</p>
              {a.portfolioUrl === '' ? null : <a href={a.portfolioUrl} target="_blank" rel="noreferrer noopener">Portfolio</a>}
              <div className="know__acts">
                {(['shortlisted', 'hired', 'declined'] as const).filter((s) => s !== a.status).map((s) => (
                  <button key={s} type="button" className="button button--ghost button--sm" onClick={() => { void set(a.id, s); }} data-testid="gig-applicant-set" data-to={s}>{STATUS_WORD[s]}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
    </section>
  );
}
