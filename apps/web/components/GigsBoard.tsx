'use client';

/**
 * THE LEADS BOARD, as sir's prototype draws Leads: wish lists and real requirements, posted in a dialog with up to
 * four photos, filtered by type, need and city, saved, and replied to on WhatsApp or to the poster's dashboard.
 *
 * Posting PUBLISHES AT ONCE. Contact details stay with your studio; a WhatsApp number is the one thing shown to
 * others, and only when the poster writes it into that field. A WhatsApp reply leaves the app, so it is never listed
 * as sent. The lead's own page (GigPage, /gigs/[id]) keeps the applicants and the application.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { uploadFile } from '../lib/files';
import { GIG_CATEGORIES, GIGS_COLLECTION, LEAD_CITIES, LEAD_NEEDS, linesOf, needLabel, postedAgo, type LeadKind } from '../lib/gigs';
import { orgKey, type BridgeSpec } from '../lib/import-bridge';
import { whatsappLink } from '../lib/people';
import { mailtoLink } from '../lib/project-preview';
import { ImportBanner } from './ImportBanner';
import { ReportPublic } from './ReportPublic';
import { FeatureOff } from './FeatureOff';
import { isOff, useFeatures } from '../lib/features';
import { hrefFor } from '../lib/entities';
import { W } from './site/Words';
import { StudioIcon } from './studio/StudioIcon';

export interface BoardLead { id: string; title: string; category: string; budget: string; neededBy: string | null; place: string; brief: string; needs: string[]; deliverables: string[]; status: string; poster: string; publishedAt: string; mine: boolean; myApplication: string | null; kind: LeadKind; whatsapp: string | null; pictures: string[]; saved: boolean }
interface Application { id: string; name: string; message: string; portfolioUrl: string; status: string; at: string }
export interface MyLead { id: string; publicId: string | null; hidden: boolean; title: string; category: string; status: string; contact: { name: string; role: string; email: string; phone: string }; applications: Application[]; createdAt: string }

const STATUS_WORD: Record<string, string> = { new: 'New', shortlisted: 'Shortlisted', declined: 'Declined', hired: 'Hired' };
/** A poster's initials for the round mark beside their name (preview36's `.ld-by i`). */
const initialsOf = (name: string): string => name.split(/\s+/).filter((w) => w !== '').slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '·';

export async function send(path: string, body?: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { ok: r.ok, body: await r.json().catch(() => ({})) as Record<string, unknown> };
  } catch { return { ok: false, body: { error: 'The studio could not be reached.' } }; }
}
const errorOf = (b: Record<string, unknown>, fallback = 'That did not go through.'): string => (typeof b['error'] === 'string' ? b['error'] : fallback);

export function useLeads(): { board: BoardLead[] | null; mine: MyLead[] | null; error: string | null; reload: () => Promise<void> } {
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

/** What the top bar's quick "Post a lead" already said (components/studio/StudioPanels.tsx), to start the form from. */
export interface LeadPrefill { title: string; category: string; budget: string; brief: string; kind?: LeadKind }

type Tab = 'all' | 'mine' | 'replies';
type Sort = 'new' | 'budget' | 'soon';
interface Sent { id: string; publicLeadId: string; title: string; poster: string; message: string; status: string; at: string }

/** His four banners above the board. */
const BANNERS = [
  { k: 'wish', icon: 'heart', title: 'Wish list', line: 'Ideas and references that people want quoted. No pressure, no fixed date.' },
  { k: 'real', icon: 'check', title: 'Real requirement', line: 'Confirmed work with a budget and a date. Reply first, win the job.' },
  { k: 'post', icon: 'plus', title: 'Post a lead', line: 'Tell freelancers what you need in 30 seconds. Photos are optional.' },
  { k: 'wa', icon: 'phone', title: 'Reply on WhatsApp', line: 'One tap to message a poster who shared a number, or send your pitch to their dashboard.' },
] as const;

/** A budget is kept as typed; the sort reads its first figure, and an open budget sorts last. */
const amountOf = (budget: string): number => Number(/\d[\d,]*/.exec(budget)?.[0].replace(/,/g, '') ?? -1);
const shownBudget = (budget: string): string => (budget === '' ? 'Open budget' : /^\d[\d,]*$/.test(budget) ? `₹${budget}` : budget);
const daysLeft = (date: string, now: number): number => Math.ceil((new Date(`${date.slice(0, 10)}T23:59:59`).getTime() - now) / 86_400_000);

function Modal({ title, sub, onClose, children }: { title: string; sub: string; onClose: () => void; children: React.ReactNode }): React.ReactElement {
  useEffect(() => {
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); };
  }, [onClose]);
  return (
    <div className="ldb-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ldb-mo" role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" className="ldb-x" aria-label="Close" onClick={onClose}>✕</button>
        <h3>{title}</h3>
        <p className="ldb-sub">{sub}</p>
        {children}
      </div>
    </div>
  );
}

function Photos({ urls, title }: { urls: string[]; title: string }): React.ReactElement {
  const [at, setAt] = useState(0);
  if (urls.length === 0) return <div className="ldb-im ldb-no"><StudioIcon n="image" s={26} sw={1.4} /><b>No image</b></div>;
  const i = at % urls.length;
  return (
    <div className="ldb-im">
      {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to the poster's photo */}
      <img src={urls[i]} alt={title} />
      {urls.length === 1 ? null : <>
        <button type="button" className="ldb-ar ldb-l" aria-label="Previous image" onClick={() => setAt(i + urls.length - 1)}>‹</button>
        <button type="button" className="ldb-ar ldb-r" aria-label="Next image" onClick={() => setAt(i + 1)}>›</button>
        <span className="ldb-ct">{i + 1}/{urls.length}</span>
      </>}
    </div>
  );
}

export function GigsBoard({ orgId, me, startPosting = false, prefill }: {
  orgId: string; me: { name: string; email: string };
  /** Arrived from the top bar's "Post a lead" (Update 5, Prompt 12): the form is open. */
  startPosting?: boolean;
  prefill?: LeadPrefill;
}): React.ReactElement {
  /* Prompt 16e: the public boards switched off by the platform team say so, in place of the board. */
  const features = useFeatures();
  const { board, mine, error, reload } = useLeads();
  const [sent, setSent] = useState<Sent[]>([]);
  const [tab, setTab] = useState<Tab>('all');
  const [kind, setKind] = useState<'all' | LeadKind>('all');
  const [need, setNeed] = useState('All');
  const [city, setCity] = useState('All');
  const [sort, setSort] = useState<Sort>('new');
  const [q, setQ] = useState('');
  const [compose, setCompose] = useState<{ prefill?: LeadPrefill; kind: LeadKind } | null>(startPosting ? { prefill, kind: prefill?.kind ?? 'real' } : null);
  const [reply, setReply] = useState<{ lead: BoardLead; via: 'wa' | 'dash' } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { if (startPosting) setCompose({ prefill, kind: prefill?.kind ?? 'real' }); }, [startPosting]); // eslint-disable-line react-hooks/exhaustive-deps -- the form opens from what arrived, once
  const loadSent = useCallback(async () => {
    const r = await fetch('/api/leads/applications', { cache: 'no-store' }).catch(() => null);
    if (r?.ok === true) setSent((await r.json() as { applications: Sent[] }).applications);
  }, []);
  useEffect(() => { void loadSent(); }, [loadSent]);
  const turn = useCallback((by: number) => {
    const t = strip.current;
    if (t === null) return;
    const end = t.scrollLeft + t.clientWidth >= t.scrollWidth - 4;
    if (by > 0 && end) t.scrollTo({ left: 0, behavior: 'smooth' });
    else t.scrollBy({ left: by * ((t.firstElementChild?.clientWidth ?? 280) + 12), behavior: 'smooth' });
  }, []);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => { if (strip.current !== null && !strip.current.matches(':hover, :focus-within')) turn(1); }, 5200);
    return () => { window.clearInterval(timer); };
  }, [turn]);

  const importSpec: BridgeSpec<unknown> = { storeKey: orgKey(orgId, GIGS_COLLECTION), collection: 'leads', itemsOf: (d) => (Array.isArray(d) ? d as Record<string, unknown>[] : []) };
  const now = Date.now();
  if (isOff(features, 'publicBoards')) return <div className="gig" data-testid="gigs"><FeatureOff feature="publicBoards" /></div>;

  const all = board ?? [];
  const needle = q.trim().toLowerCase();
  const inTab = tab === 'mine' ? all.filter((g) => g.mine) : all;
  const shown = inTab
    .filter((g) => (kind === 'all' || g.kind === kind) && (need === 'All' || g.category === need) && (city === 'All' || g.place === city))
    .filter((g) => needle === '' || `${g.title} ${g.brief} ${g.place} ${g.category} ${g.poster}`.toLowerCase().includes(needle))
    .sort((a, b) => (sort === 'budget' ? amountOf(b.budget) - amountOf(a.budget)
      : sort === 'soon' ? (a.neededBy ?? '9999').localeCompare(b.neededBy ?? '9999') : b.publishedAt.localeCompare(a.publishedAt)));
  const cities = [...new Set([...LEAD_CITIES, ...all.map((g) => g.place).filter((p) => p !== '')])];
  /* His seven needs, and any other category a lead on the board actually has. */
  const needs = [...LEAD_NEEDS.map((n) => n.category), ...new Set(all.map((g) => g.category).filter((c) => !LEAD_NEEDS.some((n) => n.category === c)))];
  const unpublished = (mine ?? []).filter((l) => l.publicId === null);

  const save = async (g: BoardLead): Promise<void> => {
    const r = await fetch(`/api/gigs/${encodeURIComponent(g.id)}/save`, { method: g.saved ? 'DELETE' : 'PUT' }).catch(() => null);
    if (r?.ok !== true) { setNotice('That could not be saved.'); return; }
    setNotice(g.saved ? 'Removed from saved' : 'Saved to your wish list');
    await reload();
  };
  const close = async (g: BoardLead): Promise<void> => {
    const own = mine?.find((l) => l.publicId === g.id);
    if (own === undefined) return;
    const r = await send(`/api/leads/${encodeURIComponent(own.id)}/status`, { status: 'withdrawn' });
    setNotice(r.ok ? 'Lead closed' : errorOf(r.body));
    await reload();
  };

  const tabs: { k: Tab; label: string; n: number | null; test: string }[] = [
    { k: 'all', label: 'All leads', n: board === null ? null : all.length, test: 'gigs-all' },
    { k: 'mine', label: 'My leads', n: board === null ? null : all.filter((g) => g.mine).length, test: 'gigs-mine' },
    { k: 'replies', label: 'My replies', n: sent.length, test: 'gigs-replies' },
  ];

  return (
    <div className="gig ldb" data-testid="gigs">
      <div className="ldb-head">
        <h3><W s="freelance-gigs.head">Leads</W></h3>
        <p><W s="freelance-gigs.leads-head">Wish lists and real requirements from production houses, designers and brides. Reply on WhatsApp or send your pitch to their dashboard.</W></p>
      </div>
      <div className="ldb-bw">
        <button type="button" className="ldb-bp ldb-l" aria-label="Previous banner" onClick={() => turn(-1)}>‹</button>
        <div className="ldb-bt" ref={strip}>
          {BANNERS.map((b) => (
            <button key={b.k} type="button" className={`ldb-bn ldb-bn-${b.k}${kind === b.k ? ' ldb-on' : ''}`} onClick={() => {
              if (b.k === 'post') setCompose({ kind: 'real' });
              else if (b.k === 'wa') setNotice('Open a lead and tap Reply on WhatsApp');
              else setKind(kind === b.k ? 'all' : b.k);
            }}>
              <span className="ldb-bi"><StudioIcon n={b.icon} s={17} sw={2.2} /></span><span><b>{b.title}</b><small>{b.line}</small></span>
            </button>
          ))}
        </div>
        <button type="button" className="ldb-bp ldb-r" aria-label="Next banner" onClick={() => turn(1)}>›</button>
      </div>

      <div className="ldb-top">
        <div className="ldb-tabs" role="group" aria-label="Which leads">
          {tabs.map((t) => (
            <button key={t.k} type="button" className={tab === t.k ? 'ldb-on' : undefined} aria-pressed={tab === t.k} onClick={() => setTab(t.k)} data-testid={t.test}>
              {t.label}{t.n === null ? null : <em>{t.n}</em>}
            </button>
          ))}
        </div>
        <span className="ldb-sp" />
        <button type="button" className="ldb-btn" onClick={() => setCompose({ kind: 'wish' })} data-testid="gigs-wish"><StudioIcon n="heart" s={14} sw={2.2} /> Create wish list</button>
        <button type="button" className="ldb-btn ldb-gold" onClick={() => setCompose({ kind: 'real' })} data-testid="gigs-post"><StudioIcon n="plus" s={14} sw={2.4} /> Post a lead</button>
      </div>
      <p className="ldb-note" data-testid="gigs-shared">
        <b><W s="freelance-gigs.leads-shared">Every studio sees this board.</W></b> <W s="freelance-gigs.leads-shared">Your contact details stay with your studio. A WhatsApp number is shown only if you add one to the lead.</W>
      </p>
      <ImportBanner spec={importSpec} onMoved={() => { void reload(); }} />
      {notice === null ? null : <p className="ldb-toast" role="status">{notice}</p>}

      {tab === 'replies' ? (
        sent.length === 0 ? (
          <div className="ldb-empty"><b>No replies yet</b><p>Send your pitch to a poster&apos;s dashboard and it will be listed here.</p><button type="button" className="ldb-btn" onClick={() => setTab('all')}>Browse leads</button></div>
        ) : (
          <ul className="ldb-rl">
            {sent.map((s) => (
              <li key={s.id} className="ldb-rr" data-testid="gig-reply-sent">
                <span className="ldb-av">{initialsOf(s.poster)}</span>
                <div><b><Link href={hrefFor('lead', s.publicLeadId)}>{s.title}</Link></b><small>{s.poster} · {postedAgo(s.at, now)}</small><p>{s.message}</p></div>
                <em>{STATUS_WORD[s.status] ?? s.status}</em>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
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
          <div className="ldb-fb">
            <input className="ldb-search" aria-label="Search leads" placeholder="Search leads…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="gigs-search" />
            <div className="ldb-cc" role="group" aria-label="Type">
              {([['all', 'All'], ['wish', 'Wish lists'], ['real', 'Real requirements']] as const).map(([k, label]) => (
                <button key={k} type="button" className={kind === k ? 'ldb-on' : undefined} aria-pressed={kind === k} onClick={() => setKind(k)} data-testid="gigs-kind" data-kind={k}>
                  {label}{board === null ? null : <em>{k === 'all' ? inTab.length : inTab.filter((g) => g.kind === k).length}</em>}
                </button>
              ))}
            </div>
            <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} data-testid="gigs-city">
              <option value="All">All cities</option>{cities.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} data-testid="gigs-sort">
              <option value="new">Newest</option><option value="budget">Highest budget</option><option value="soon">Soonest deadline</option>
            </select>
            <span className="ldb-n">{board === null ? '' : `${shown.length} lead${shown.length === 1 ? '' : 's'}`}</span>
          </div>
          <div className="ldb-nd" role="group" aria-label="Looking for">
            {['All', ...needs].map((c) => (
              <button key={c} type="button" className={need === c ? 'ldb-on' : undefined} aria-pressed={need === c} onClick={() => setNeed(c)} data-testid="gigs-category" data-category={c}>{needLabel(c)}</button>
            ))}
          </div>
          {error !== null ? <p className="prj__note" role="alert" data-testid="gigs-unread">The board could not be read: {error}</p>
            : board === null ? <p className="know__hint" aria-busy="true">Reading the board…</p>
              : board.length === 0 ? <p className="prj__empty" data-testid="gigs-empty">No leads on the board yet. Post what you need: a poster, a pattern, a stylist for two days.</p>
                : shown.length === 0 ? <div className="ldb-empty"><b>No leads match</b><p>Try another category, city or search.</p></div> : (
                  <ul className="ldb-gr" data-testid="gigs-grid">
                    {shown.map((g) => {
                      /* Your own lead counts its replies (they are yours to see); another studio's does not show theirs. */
                      const applied = g.mine ? mine?.find((l) => l.publicId === g.id)?.applications.length ?? null : null;
                      const left = g.neededBy === null ? null : daysLeft(g.neededBy, now);
                      const poster = g.mine ? 'Your studio' : g.poster;
                      return (
                        <li key={g.id} className={`ldb-c${g.kind === 'wish' ? ' ldb-wish' : ''}`} data-testid="gig" data-gig={g.id} data-mine={g.mine ? 'true' : 'false'} data-kind={g.kind}>
                          {g.kind === 'wish' ? <span className="ldb-wt">♥ WISH LIST</span> : null}
                          <Photos urls={g.pictures} title={g.title} />
                          <div className="ldb-b">
                            <div className="ldb-tg">
                              <span className={`ldb-cb ldb-cb-${g.kind}`}>{g.kind === 'wish' ? 'Wish list' : 'Real requirement'}</span>
                              <em>{needLabel(g.category)}</em>
                              {left !== null && left >= 0 && left <= 7 ? <span className="ldb-ur">{left} day{left === 1 ? '' : 's'} left</span> : null}
                              {g.status === 'filled' ? <em>Filled</em> : null}
                            </div>
                            <h4><Link href={hrefFor('lead', g.id)} data-testid="gig-open">{g.title}</Link></h4>
                            <div className="ldb-mt">
                              <span>💰 {shownBudget(g.budget)}</span>
                              <span>📅 {g.neededBy === null ? 'No deadline' : g.neededBy.slice(0, 10)}</span>
                              <span>📍 {g.place === '' ? 'Remote' : g.place}</span>
                            </div>
                            <p>{g.brief === '' ? 'No brief written.' : g.brief}</p>
                            <div className="ldb-ps">
                              <span className="ldb-av">{initialsOf(poster)}</span>
                              <div><b data-testid="gig-poster">{poster}</b><small>{postedAgo(g.publishedAt, now)}</small></div>
                              <button type="button" className={`ldb-sv${g.saved ? ' ldb-on' : ''}`} aria-label={`Save ${g.title}`} aria-pressed={g.saved} onClick={() => { void save(g); }} data-testid="gig-save"><StudioIcon n="bookmark" s={16} sw={2} /></button>
                            </div>
                            <div className="ldb-ac">
                              {g.mine ? <>
                                <Link className="ldb-wa" href={hrefFor('lead', g.id)}>{applied === null ? 'Replies' : <span data-testid="gig-applied-count">{applied} {applied === 1 ? 'reply' : 'replies'}</span>}</Link>
                                <button type="button" className="ldb-ds" onClick={() => { void close(g); }} data-testid="gig-close">Close lead</button>
                              </> : <>
                                {g.whatsapp === null ? null : <button type="button" className="ldb-wa" onClick={() => setReply({ lead: g, via: 'wa' })} data-testid="gig-reply-wa">Reply on WhatsApp</button>}
                                {g.myApplication === null
                                  ? <button type="button" className="ldb-ds" onClick={() => setReply({ lead: g, via: 'dash' })} data-testid="gig-reply-dash">Send to dashboard</button>
                                  : <Link className="ldb-ds" href={hrefFor('lead', g.id)}>{`Applied · ${STATUS_WORD[g.myApplication] ?? g.myApplication}`}</Link>}
                              </>}
                            </div>
                            {g.mine ? null : <ReportPublic kind="lead" id={g.id} />}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
        </>
      )}
      {compose === null ? null : <PostForm me={me} prefill={compose.prefill} start={compose.kind} onCancel={() => setCompose(null)}
        onPosted={(note) => { setCompose(null); setTab('all'); setKind('all'); setNeed('All'); setCity('All'); setQ(''); setNotice(note); void reload(); }} />}
      {reply === null ? null : <Reply lead={reply.lead} via={reply.via} onCancel={() => setReply(null)}
        onSent={(note) => { setReply(null); setNotice(note); void reload(); void loadSent(); }} />}
    </div>
  );
}

function Reply({ lead, via, onCancel, onSent }: { lead: BoardLead; via: 'wa' | 'dash'; onCancel: () => void; onSent: (note: string) => void }): React.ReactElement {
  const canSend = lead.myApplication === null;
  const [how, setHow] = useState(via);
  const [message, setMessage] = useState(`Hi ${lead.poster}, I saw your lead "${lead.title}" on CostumeAI Studio. I can take this up. My quote: ₹____ and I can start by ____. Happy to share my portfolio.`);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = whatsappLink(lead.whatsapp, message.trim());
  const dash = async (): Promise<void> => {
    if (message.trim() === '') { setProblem('Write a short message'); return; }
    setBusy(true);
    const r = await send(`/api/leads/board/${encodeURIComponent(lead.id)}/apply`, { message: message.trim() });
    setBusy(false);
    if (!r.ok) { setProblem(errorOf(r.body)); return; }
    onSent(`Sent to ${lead.poster}'s dashboard`);
  };
  return (
    <Modal title={`Reply to ${lead.poster}`} sub={lead.title} onClose={onCancel}>
      {link === null || !canSend ? null : (
        <div className="ldb-cc" role="group" aria-label="Send via">
          <button type="button" className={how === 'wa' ? 'ldb-on' : undefined} aria-pressed={how === 'wa'} onClick={() => setHow('wa')}>WhatsApp</button>
          <button type="button" className={how === 'dash' ? 'ldb-on' : undefined} aria-pressed={how === 'dash'} onClick={() => setHow('dash')}>Dashboard</button>
        </div>
      )}
      <label className="ldb-fl">Message<textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="gig-reply-message" /></label>
      <p className="ldb-sub">{how === 'wa' ? 'Opens WhatsApp with this message ready to send. It is not listed under My replies.' : 'The poster sees your pitch in their dashboard and can answer from there.'}</p>
      {problem === null ? null : <p className="prj__note" role="alert">{problem}</p>}
      <div className="ldb-fa">
        <button type="button" className="ldb-btn" onClick={onCancel}>Cancel</button>
        {how === 'wa' && link !== null
          ? <a className="ldb-btn ldb-gold" href={link} target="_blank" rel="noopener noreferrer" onClick={onCancel} data-testid="gig-reply-open">Open WhatsApp</a>
          : <button type="button" className="ldb-btn ldb-gold" disabled={busy} onClick={() => { void dash(); }} data-testid="gig-reply-send">Send to dashboard</button>}
      </div>
    </Modal>
  );
}

function PostForm({ me, prefill, start, onCancel, onPosted }: { me: { name: string; email: string }; prefill?: LeadPrefill; start: LeadKind; onCancel: () => void; onPosted: (note: string) => void }): React.ReactElement {
  const [kind, setKind] = useState<LeadKind>(start);
  const [f, setF] = useState({
    title: prefill?.title ?? '', category: prefill?.category ?? (LEAD_NEEDS[0]?.category ?? 'Other'), budget: prefill?.budget ?? '', neededBy: '', place: 'Mumbai',
    brief: prefill?.brief ?? '', whatsapp: '', needs: '', deliverables: '',
    contactName: me.name, contactRole: '', contactEmail: me.email, contactPhone: '',
  });
  const [photos, setPhotos] = useState<{ id: string; file: File; url: string }[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof f, label: React.ReactNode, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}): React.ReactElement => (
    <label className="ldb-fl">{label}<input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`gig-form-${k}`} {...extra} /></label>
  );
  const add = (files: FileList | null): void => {
    const next = [...(files ?? [])].slice(0, 4 - photos.length).map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }));
    setPhotos((p) => [...p, ...next]);
  };
  const post = async (): Promise<void> => {
    if (f.title.trim() === '') { setProblem('Give the lead a title'); return; }
    setBusy(true);
    const ids: string[] = [];
    for (const p of photos) {
      const up = await uploadFile(p.file, { kind: 'picture' });
      if (!up.ok) { setBusy(false); setProblem(up.error); return; }
      ids.push(up.file.id);
    }
    const r = await send('/api/leads', {
      kind, title: f.title, category: f.category, budget: f.budget, neededBy: f.neededBy, place: f.place, brief: f.brief, whatsapp: f.whatsapp, pictureFileIds: ids,
      needs: linesOf(f.needs), deliverables: linesOf(f.deliverables),
      contact: { name: f.contactName, role: f.contactRole, email: f.contactEmail, phone: f.contactPhone },
    });
    setBusy(false);
    if (!r.ok) { setProblem(errorOf(r.body)); return; }
    onPosted(`Lead posted · ${kind === 'wish' ? 'Wish list' : 'Real requirement'}`);
  };
  return (
    <Modal title="Post a lead" sub="Freelancers, tailors and studios will see it instantly." onClose={onCancel}>
      <div data-testid="gig-form">
        <div className="ldb-ty" role="group" aria-label="Type">
          <button type="button" className={kind === 'real' ? 'ldb-on' : undefined} aria-pressed={kind === 'real'} onClick={() => setKind('real')} data-testid="gig-form-real"><b>✓ Real requirement</b><small>Confirmed work with a budget</small></button>
          <button type="button" className={kind === 'wish' ? 'ldb-on' : undefined} aria-pressed={kind === 'wish'} onClick={() => setKind('wish')} data-testid="gig-form-wish"><b>♥ Wish list</b><small>An idea you want quoted</small></button>
        </div>
        {field('title', 'Title', { placeholder: 'e.g. Sherwani x12 for a wedding sequence', maxLength: 200 })}
        <div className="ldb-f2">
          <label className="ldb-fl">What do you need?
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} data-testid="gig-form-category">
              {GIG_CATEGORIES.map((c) => <option key={c} value={c}>{needLabel(c)}</option>)}
            </select></label>
          {field('budget', 'Budget (₹)', { placeholder: 'e.g. 25,000', maxLength: 80 })}
          {field('neededBy', 'Needed by', { type: 'date' })}
          {field('place', 'City', { list: 'ldb-cities', maxLength: 120 })}
        </div>
        <datalist id="ldb-cities">{LEAD_CITIES.map((c) => <option key={c} value={c} />)}</datalist>
        <label className="ldb-fl">Short note<textarea rows={3} maxLength={4000} placeholder="Period, quantity, deadline…" value={f.brief} onChange={(e) => setF({ ...f, brief: e.target.value })} data-testid="gig-form-brief" /></label>
        <div className="ldb-fl"><span>Photos <small>optional, up to 4</small></span>
          <div className="ldb-up">
            {photos.map((p) => (
              <span className="ldb-th" key={p.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the photo being chosen, before it is uploaded */}
                <img src={p.url} alt="" />
                <button type="button" aria-label={`Remove ${p.file.name}`} onClick={() => setPhotos((x) => x.filter((y) => y.id !== p.id))}>✕</button>
              </span>
            ))}
            {photos.length >= 4 ? null : <label className="ldb-ab"><input type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} data-testid="gig-form-photos" />Add</label>}
          </div>
        </div>
        {field('whatsapp', <span>WhatsApp number <small>optional. Other studios see it, to reply on WhatsApp</small></span>, { inputMode: 'tel', placeholder: '+91 98765 43210', maxLength: 30 })}
        <details className="ldb-more" data-testid="gig-form-more">
          <summary>Contact and more detail (kept with your studio)</summary>
          <div className="ldb-f2">
            {field('contactName', 'Who to contact')}
            {field('contactRole', 'Their role', { placeholder: 'e.g. Costume supervisor' })}
            {field('contactEmail', 'Email', { type: 'email' })}
            {field('contactPhone', 'Phone', { type: 'tel' })}
          </div>
          <label className="ldb-fl">What you need from them, one a line<textarea rows={3} value={f.needs} onChange={(e) => setF({ ...f, needs: e.target.value })} data-testid="gig-form-needs" /></label>
          <label className="ldb-fl">Deliverables, one a line<textarea rows={2} value={f.deliverables} onChange={(e) => setF({ ...f, deliverables: e.target.value })} data-testid="gig-form-deliverables" /></label>
        </details>
        {problem === null ? null : <p className="prj__note" role="alert" data-testid="gig-form-problem">{problem}</p>}
        <div className="ldb-fa">
          <button type="button" className="ldb-btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="ldb-btn ldb-gold" disabled={busy} onClick={() => { void post(); }} data-testid="gig-form-save">Post lead</button>
        </div>
      </div>
    </Modal>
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
