'use client';

/**
 * FREELANCE GIGS AS SIR DREW THEM ON 7 DECEMBER: Hiring, Offering services
 * and My gigs, as photo cards — a requirement with its pay, city, start, the
 * poster and "View our portfolio"; a person with their experience, rate,
 * city and "View my portfolio". Filters by city, engagement and sort, role
 * chips, "Offer your services" and "Post a requirement", apply or hire on
 * WhatsApp, or send it to a dashboard.
 *
 * On the app's records (0126, 0143, 0177): a requirement is a published lead
 * that names a crew role; a person offering services is a published
 * portfolio; "Send to dashboard" is an application (or a message to a
 * freelancer) the other side reads and answers in the app; "N applicants" is
 * the applications received. A WhatsApp button opens only a number its owner
 * wrote with + or 00 — a requirement's own field, or a number a freelancer
 * chose to show — and otherwise says there is none. "KYC verified" is the
 * platform's own identity check, a yes or no; no document number is shown.
 *
 * Its own words (headings, tab names, fixed labels, buttons and hints) are <W>
 * texts the site owner types over in Live editing (lib/site-words.ts, key
 * `freelance-gigs`). Records, counts, form fields and every state or error
 * line are the app's and stay as they are; so do a gig card's parts, whose
 * words are the CMS card design's (0219).
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { isOff, useFeatures } from '../../lib/features';
import { uploadFile } from '../../lib/files';
import { initialsOf, people, postedOf, whatsappLink } from '../../lib/people';
import { StudioIcon, WhatsAppIcon } from '../studio/StudioIcon';
import { CardBands } from '../site/CardSections';
import { useCardParts } from '../site/CardParts';
import { W, useWordOf } from '../site/Words';
import { FeatureOff } from '../FeatureOff';
import { toast } from '../Toast';

export type GigTab = 'jobs' | 'talent' | 'mine';

export interface Gig {
  id: string; title: string; role: string; engagement: string | null; crew: number | null; pay: string | null; duration: string | null; start: string | null;
  city: string | null; note: string; skills: string[]; whatsapp: string | null; poster: string; posterKind: string | null; status: string; publishedAt: string | null;
  mine: boolean; pictures: string[]; applicants: number | null; myApplication: string | null;
}
interface MyGig {
  id: string; publicId: string | null; title: string; role: string; engagement: string | null; crew: number | null; pay: string | null; duration: string | null;
  start: string | null; city: string | null; note: string; skills: string[]; whatsapp: string | null; status: string; createdAt: string | null; pictures: string[];
  applications: { id: string; name: string; message: string; portfolioUrl: string | null; status: string; at: string | null }[];
}
export interface Talent {
  id: string; name: string; role: string; category: string; city: string | null; caption: string | null; bio: string | null; years: number | null;
  rateText: string | null; ratePer: string | null; instagram: string | null; tags: string[]; tools: string[]; jobs: { title: string; detail: string; note: string }[];
  services: { label: string; value: string }[]; languages: string | null; available: boolean; nextFree: string | null; replyTime: string | null;
  email: string | null; phone: string | null; whatsapp: string | null; isSample: boolean; mine: boolean; emailVerified: boolean; kycVerified: boolean;
  since: number | null; works: { title: string; url: string | null }[]; rating: { average: number; count: number } | null;
}
interface Board {
  roles: string[]; engagements: string[]; me: { freelancer: boolean; portfolioId: string | null; canPost: boolean };
  hiring: Gig[]; saved: string[]; savedGigs: Gig[]; mine: MyGig[];
  applications: { id: string; publicLeadId: string; title: string; poster: string | null; role: string | null; status: string; at: string | null }[];
  talent: Talent[];
}

/** His `RC`: each role's colour. */
const ROLE_COLOUR: Readonly<Record<string, string>> = {
  'Costume designer': '#7a3cff', 'Assistant designer': '#5b3fd0', 'Wardrobe supervisor': '#0e7490', Tailor: '#c2410c', 'Cutter and pattern maker': '#b45309',
  'Embroidery artist': '#b3123f', Stylist: '#c0152f', Dresser: '#0f8f57', 'Costume illustrator': '#2563eb', 'Dyer and fabric artist': '#8a5a14',
  'Milliner and accessories': '#9b5fc0', 'Background wardrobe': '#475569',
};
/** His `CITY`, for a requirement's form. */
const CITIES = ['Mumbai', 'Delhi NCR', 'Jaipur', 'Kolkata', 'Chennai', 'Hyderabad', 'Bengaluru', 'Pune', 'Lucknow', 'Surat'] as const;
const AVAILABILITY = ['Available now', 'Free from next week', 'Booked'] as const;
const APP_STATUS: Readonly<Record<string, string>> = { new: 'New', shortlisted: 'Shortlisted', declined: 'Declined', hired: 'Hired' };
/** A crew role's craft on a portfolio (0143's six). */
const CRAFT: Readonly<Record<string, string>> = {
  Tailor: 'tailoring', 'Cutter and pattern maker': 'tailoring', 'Embroidery artist': 'embroidery', Stylist: 'styling', Dresser: 'styling',
  'Wardrobe supervisor': 'styling', 'Background wardrobe': 'styling', 'Costume illustrator': 'illustration', 'Costume designer': 'illustration',
  'Assistant designer': 'illustration', 'Dyer and fabric artist': 'textile', 'Milliner and accessories': 'accessories',
};
const colourOf = (role: string): string => ROLE_COLOUR[role] ?? '#444';
const tint = (role: string): React.CSSProperties => ({ '--sv-c': colourOf(role) } as React.CSSProperties);
const AVATAR = ['#7a1530', '#0f7a5a', '#1b3a5c', '#b3123f', '#5d3f8f', '#b45309'] as const;
const avatarColour = (name: string): string => AVATAR[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR.length] ?? '#7a1530';
/** A person's availability as his card says it, from what they recorded. */
function availabilityOf(t: Talent): { text: string; cls: 'sv-ok' | 'sv-soon' | 'sv-bz' } {
  if (t.available) return { text: 'Available now', cls: 'sv-ok' };
  if (t.nextFree !== null) {
    const d = new Date(`${t.nextFree}T00:00:00`);
    return { text: `Free from ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`, cls: 'sv-soon' };
  }
  return { text: 'Booked', cls: 'sv-bz' };
}
const rateOf = (t: Talent): string | null => (t.rateText === null ? null : `${t.rateText}${t.ratePer === null ? '' : ` / ${t.ratePer}`}`);
/** The rupees in a rate a person wrote, to sort by; a rate without a number sorts last. */
const rateNumber = (t: Talent): number => { const n = Number((t.rateText ?? '').replace(/[^\d]/g, '')); return n > 0 ? n : Number.POSITIVE_INFINITY; };

type Portfolio = { kind: 'job'; gig: Gig } | { kind: 'talent'; talent: Talent };
type Act = { kind: 'job'; gig: Gig; via: 'wa' | 'dash' } | { kind: 'talent'; talent: Talent; via: 'wa' | 'dash' };

export function GigsStudio({ initialTab, startPosting, startOffering, me }: {
  initialTab: GigTab; startPosting: boolean; startOffering: boolean; me: { name: string };
}): React.ReactElement {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tab, setTab] = useState<GigTab>(initialTab);
  const [role, setRole] = useState('All');
  const [city, setCity] = useState('All');
  const [eng, setEng] = useState('All');
  const [sort, setSort] = useState('new');
  const [q, setQ] = useState('');
  const [slide, setSlide] = useState<Record<string, number>>({});
  const [pf, setPf] = useState<Portfolio | null>(null);
  const [act, setAct] = useState<Act | null>(null);
  const [posting, setPosting] = useState(startPosting);
  const [offering, setOffering] = useState(startOffering);
  const [applicantsOf, setApplicantsOf] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  // Sharing across studios can be switched off by the platform team (Feature flags): then nothing here is read.
  const off = isOff(useFeatures(), 'publicBoards');

  const load = useCallback(async () => {
    const r = await people<Board>('GET', '/api/gigs');
    if (!r.ok) { setFailed(r.error); return; }
    setFailed(null); setBoard(r.value);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const saved = useMemo(() => new Set(board?.saved ?? []), [board]);
  const counts = { jobs: board?.hiring.length ?? 0, talent: board?.talent.length ?? 0, mine: board?.mine.length ?? 0 };
  const jobs = tab === 'jobs';
  const talentTab = tab === 'talent';

  const listedJobs = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (board?.hiring ?? []).filter((j) => (role === 'All' || j.role === role) && (city === 'All' || j.city === city) && (eng === 'All' || j.engagement === eng)
      && (term === '' || `${j.title}${j.role}${j.city ?? ''}${j.poster}${j.note}${j.skills.join(' ')}`.toLowerCase().includes(term)));
  }, [board, role, city, eng, q]);
  const listedTalent = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (board?.talent ?? []).filter((t) => (role === 'All' || t.role.toLowerCase() === role.toLowerCase()) && (city === 'All' || t.city === city)
      && (term === '' || `${t.name}${t.role}${t.city ?? ''}${t.bio ?? ''}${t.tags.join(' ')}`.toLowerCase().includes(term)));
    if (sort === 'exp') return [...list].sort((a, b) => (b.years ?? -1) - (a.years ?? -1) || a.id.localeCompare(b.id));
    if (sort === 'rate') return [...list].sort((a, b) => rateNumber(a) - rateNumber(b) || a.id.localeCompare(b.id));
    return list;
  }, [board, role, city, q, sort]);
  const listedMine = useMemo(() => (board?.mine ?? []).filter((j) => role === 'All' || j.role === role), [board, role]);
  const cities = useMemo(() => {
    const from = talentTab ? (board?.talent ?? []).map((t) => t.city) : (board?.hiring ?? []).map((j) => j.city);
    return [...new Set(from.filter((c): c is string => c !== null))].sort((a, b) => a.localeCompare(b));
  }, [board, talentTab]);

  const switchTab = (t: GigTab): void => {
    setPf(null); setTab(t); setRole('All'); setSort('new');
    // The address follows the tab, so a reload or a shared link opens it; the page is not read again for it.
    window.history.replaceState(null, '', t === 'jobs' ? '/gigs' : `/gigs?tab=${t === 'talent' ? 'services' : 'mine'}`);
  };
  const toggleSave = async (g: Gig): Promise<void> => {
    const on = saved.has(g.id);
    const r = await people<{ saved: boolean }>(on ? 'DELETE' : 'PUT', `/api/gigs/${encodeURIComponent(g.id)}/save`);
    if (!r.ok) { toast(r.error); return; }
    toast(r.value.saved ? 'Saved to your dashboard' : 'Removed from saved');
    await load();
  };
  const closeJob = async (g: MyGig): Promise<void> => {
    const r = await people<{ status: string }>('POST', `/api/leads/${encodeURIComponent(g.id)}/status`, { status: 'filled' });
    if (!r.ok) { toast(r.error); return; }
    toast('Requirement closed');
    await load();
  };

  const head = (
    <div className="sv-sp-head">
      <span className="sv-sp-logo"><StudioIcon n="brief" s={26} sw={1.6} /></span>
      <h1 className="sv-sp-title"><W s="freelance-gigs.head">Freelance gigs</W></h1>
      <div className="sv-gg-hb">
        <div className="sv-ld-cc sv-ld-big sv-gg-big">
          {([
            ['jobs', <W s="freelance-gigs.tabs">Hiring</W>, 'brief'],
            ['talent', <W s="freelance-gigs.tabs">Offering services</W>, 'user'],
            ['mine', <W s="freelance-gigs.tabs">My gigs</W>, 'star'],
          ] as const).map(([k, label, icon]) => (
            <button data-w-view key={k} type="button" className={tab === k && pf === null ? 'sv-on' : undefined} aria-pressed={tab === k} data-k={k} onClick={() => switchTab(k)}
              data-testid="s7-gigs-tab" data-tab={k}>
              <StudioIcon n={icon} s={14} sw={2.2} />{label}<em data-testid="s7-gigs-count">{board === null ? '' : counts[k]}</em>
            </button>
          ))}
        </div>
        <span className="sv-gg-sp" />
        <button data-w-view type="button" className="sv-x2-b" onClick={() => setOffering(true)} data-testid="s7-gigs-offer"><StudioIcon n="user" s={13} sw={2.2} /> <W s="freelance-gigs.head">Offer your services</W></button>
        {board?.me.canPost === false ? null : (
          <button data-w-view type="button" className="sv-x2-b sv-gold" onClick={() => setPosting(true)} data-testid="s7-gigs-post"><StudioIcon n="plus" s={13} sw={2.4} /> <W s="freelance-gigs.head">Post a requirement</W></button>
        )}
      </div>
      <Link className="sv-x sv-sp-x sv-a" href="/studio/my-space" data-testid="s7-gigs-close">✕ <W s="freelance-gigs.head">Close</W></Link>
    </div>
  );

  const shownCount = jobs ? listedJobs.length : talentTab ? listedTalent.length : listedMine.length;
  return (
    <div className="sv-abp sv-sup sv-lbp sv-x2 sv-ldp sv-ggp sv-own" data-testid="s7-gigs" data-tab={tab} data-hydrated={board === null ? 'false' : 'true'}>
      {head}
      <div className="sv-x2-pg sv-ldl sv-ggl">
        {off ? <FeatureOff feature="publicBoards" /> : null}
        {failed !== null && !off ? <div className="sv-x2-empty" role="alert"><b>Freelance gigs could not be read</b><p>{failed}</p></div> : null}
        {pf !== null ? <GigPortfolio pf={pf} board={board} onClose={() => setPf(null)} onAct={(a) => setAct(a)} /> : (
          <>
            <div className="sv-ld-fb">
              <label className="sv-cl-s"><StudioIcon n="search" s={15} sw={2} />
                <input placeholder={talentTab ? 'Search people, skills, cities…' : 'Search roles, productions, skills…'} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" data-testid="s7-gigs-search" />
              </label>
              {tab === 'mine' ? null : (
                <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="City" data-testid="s7-gigs-city">
                  <option value="All">All</option>
                  {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
              {jobs ? (
                <select value={eng} onChange={(e) => setEng(e.target.value)} aria-label="Engagement" data-testid="s7-gigs-engagement">
                  <option value="All">Any engagement</option>
                  {(board?.engagements ?? []).map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              ) : null}
              {tab === 'mine' ? null : (
                <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort" data-testid="s7-gigs-sort">
                  {(jobs ? [['new', 'Newest']] : [['new', 'Best match'], ['exp', 'Most experience'], ['rate', 'Lowest rate']]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              )}
              <span className="sv-gg-cn" data-testid="s7-gigs-shown">{board === null ? '' : `${shownCount} ${talentTab ? (shownCount === 1 ? 'person offering services' : 'people offering services') : tab === 'mine' ? 'of your requirements' : `open requirement${shownCount === 1 ? '' : 's'}`}`}</span>
            </div>
            <div className="sv-ld-nd sv-gg-rc">
              {['All', ...(board?.roles ?? [])].map((r) => (
                <button data-w-view key={r} type="button" className={role === r ? 'sv-on' : undefined} aria-pressed={role === r} onClick={() => setRole(r)} data-testid="s7-gigs-role" data-role={r}>{r}</button>
              ))}
            </div>
            {board !== null && shownCount === 0 ? (
              <div className="sv-x2-empty" data-testid="s7-gigs-empty">
                <StudioIcon n="search" s={28} sw={1.4} />
                {tab === 'mine' && board.mine.length === 0 ? <><b>No requirements yet</b><p>Post a requirement and it appears here with its applicants.</p></>
                  : talentTab && board.talent.length === 0 ? <><b>Nobody is offering services yet</b><p>Freelancers who publish a portfolio appear here.</p></>
                    : jobs && board.hiring.length === 0 ? <><b>No open requirements yet</b><p>Post one, and every studio on CostumeAI sees it.</p></>
                      : <><b>Nothing matches</b><p>Try another role, city or search.</p></>}
              </div>
            ) : null}
            <div className="sv-ld-gr">
              {jobs ? listedJobs.map((g) => (
                <JobCard key={g.id} g={g} saved={saved.has(g.id)} now={now} index={slide[g.id] ?? 0} onSlide={(i) => setSlide({ ...slide, [g.id]: i })}
                  onSave={() => { void toggleSave(g); }} onPortfolio={() => setPf({ kind: 'job', gig: g })} onAct={(via) => setAct({ kind: 'job', gig: g, via })}
                  onMine={() => switchTab('mine')} />
              )) : null}
              {talentTab ? listedTalent.map((t) => (
                <TalentCard key={t.id} t={t} index={slide[t.id] ?? 0} onSlide={(i) => setSlide({ ...slide, [t.id]: i })}
                  onPortfolio={() => setPf({ kind: 'talent', talent: t })} onAct={(via) => setAct({ kind: 'talent', talent: t, via })} />
              )) : null}
              {tab === 'mine' ? listedMine.map((g) => (
                <MyCard key={g.id} g={g} now={now} index={slide[g.id] ?? 0} onSlide={(i) => setSlide({ ...slide, [g.id]: i })}
                  onApplicants={() => setApplicantsOf(g.id)} onClose={() => { void closeJob(g); }} />
              )) : null}
            </div>
            {tab === 'mine' && board !== null ? <MineExtras board={board} now={now} /> : null}
            <div className="sv-gg-xl"><W s="freelance-gigs.leads-link">Looking for garments, fabric or quotes instead of people?</W> <Link href="/gigs?tab=leads" data-testid="s7-gigs-leads"><W s="freelance-gigs.leads-link">Open Leads</W> →</Link></div>
          </>
        )}
      </div>
      {act !== null ? <ActDialog act={act} me={me} onClose={() => setAct(null)} onDone={() => { setAct(null); void load(); }} /> : null}
      {posting ? <PostRequirement roles={board?.roles ?? []} engagements={board?.engagements ?? []} onClose={() => setPosting(false)}
        onDone={() => { setPosting(false); switchTab('jobs'); void load(); }} /> : null}
      {offering ? <OfferServices me={me} freelancer={board?.me.freelancer === true} roles={board?.roles ?? []} onClose={() => setOffering(false)}
        onDone={() => { setOffering(false); switchTab('talent'); void load(); }} /> : null}
      {applicantsOf !== null ? <Applicants gig={board?.mine.find((g) => g.id === applicantsOf)} onClose={() => setApplicantsOf(null)} onChanged={() => { void load(); }} /> : null}
    </div>
  );
}

/** One of his pay, city and availability pills; on a gig card (`ka`, `kb`) its label and value carry their part keys (0219). */
function Stat({ a, b, ka, kb }: { a: string; b: string; ka?: string; kb?: string }): React.ReactElement {
  return <div><u data-part={ka}>{a}</u><b data-part={kb}>{b}</b></div>;
}

/** His `refHTML(j)` / `port(t)`: the pictures, one at a time, with arrows and dots. */
function Slides({ urls, index, onSlide, alt, cls, prev }: { urls: string[]; index: number; onSlide: (i: number) => void; alt: string; cls: string; prev: string }): React.ReactElement {
  const i = ((index % urls.length) + urls.length) % urls.length;
  return (
    <div className={cls}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a presigned link from the studio's own storage */}
      <img src={urls[i]} alt={`${alt} ${i + 1}`} />
      {urls.length > 1 ? (
        <>
          <button type="button" className="sv-ld-ar sv-l" aria-label={`Previous ${prev}`} onClick={() => onSlide(i - 1)}><StudioIcon n="chev" s={14} sw={2.4} /></button>
          <button type="button" className="sv-ld-ar sv-r" aria-label={`Next ${prev}`} onClick={() => onSlide(i + 1)}><StudioIcon n="chev" s={14} sw={2.4} /></button>
          <div className="sv-ld-dt">{urls.map((u, k) => <i key={u} className={k === i ? 'sv-on' : undefined} />)}</div>
        </>
      ) : null}
    </div>
  );
}

/**
 * One gig in the Hiring tab; also drawn by the CMS's Profile cards (components/cms/pages/ProfileCards.tsx).
 * Its bands go through <CardBands>, which draws them exactly as here unless the gigs' card design in the CMS has sections (0218).
 * Each part carries its key (data-part) for the design's per-part look (0219), and its words and icons come through
 * `useCardParts`, which gives back the card's own unless the design changes them. "No WhatsApp given" is a fact about the
 * gig, so the design's words for the WhatsApp button never replace it.
 */
export function JobCard({ g, saved, now, index, onSlide, onSave, onPortfolio, onAct, onMine }: {
  g: Gig; saved: boolean; now: number; index: number; onSlide: (i: number) => void; onSave: () => void; onPortfolio: () => void; onAct: (via: 'wa' | 'dash') => void;
  onMine: () => void;
}): React.ReactElement {
  const wa = whatsappLink(g.whatsapp, '');
  const t = useCardParts('fl', g.id);
  const title = t.words('title', g.title);
  const note = t.words('desc', g.note);
  return (
    <article className="sv-ld-c sv-tc sv-gg-j" style={tint(g.role)} data-testid="s7-gig" data-gig={g.id}>
      <CardBands page="fl" head={1} bodyClass="sv-tc-bd" tokens={{ title, price: g.pay ?? '', city: g.city ?? '', seller: g.poster }} bands={[
        ['photo', <div key="photo" className="sv-tc-ph">
          {g.pictures.length > 0 ? <Slides urls={g.pictures} index={index} onSlide={onSlide} alt="Reference image" cls="sv-gg-rf sv-tc-hero" prev="reference" />
            : <div className="sv-ld-im sv-no sv-tc-mono"><span>{initialsOf(g.poster)}</span></div>}
          <span className="sv-tc-tab" data-part="role">{g.role}</span>
          <div className="sv-tc-st">
            <Stat a={t.label('pay_l', 'Pay')} b={g.pay ?? 'Not given'} ka="pay_l" kb="pay" />
            <Stat a={t.label('city_l', 'City')} b={g.city ?? 'Not given'} ka="city_l" kb="city" />
            <Stat a={t.label('avail_l', 'Availability')} b={g.start ?? 'Not given'} ka="avail_l" kb="avail" />
            <div className="sv-tc-pf">
              <b data-w-view className="sv-gg-who" role="button" tabIndex={0} onClick={onPortfolio} onKeyDown={(e) => { if (e.key === 'Enter') onPortfolio(); }} data-part="org">{g.poster}</b>
              <button data-w-view type="button" onClick={onPortfolio} data-testid="s7-gig-portfolio" data-part="port">{t.label('port', 'View our portfolio')} {t.icon('port', <StudioIcon n="arrowr" s={11} sw={2.4} />)}</button>
            </div>
          </div>
        </div>],
        ['title', <h3 key="title" data-part="title">{title}</h3>],
        ['details', note === '' ? null : <p key="details" data-part="desc">{note}</p>],
        ['tags', <div key="tags" className="sv-tc-tg">
          <div className="sv-gg-sk">
            {g.engagement === null ? null : <span data-part="skills">{g.engagement}</span>}
            {g.crew !== null && g.crew > 1 ? <span data-part="skills">{g.crew} needed</span> : null}
            {g.skills.slice(0, 1).map((s) => <span key={s} data-part="skills">{s}</span>)}
          </div>
          {g.duration === null ? null : <span className="sv-tc-du" title="Required duration" data-part="dur">{t.icon('dur', <StudioIcon n="clock" s={11} sw={2.2} />)} {g.duration}</span>}
        </div>],
        ['poster', <div key="poster" className="sv-tc-ps">
          <span className="sv-ld-av" style={{ background: avatarColour(g.poster) }}>{initialsOf(g.poster)}</span>
          <div>
            <b data-w-view className="sv-gg-who" role="button" tabIndex={0} title="View our portfolio" onClick={onPortfolio} onKeyDown={(e) => { if (e.key === 'Enter') onPortfolio(); }} data-part="pname">{g.poster}</b>
            <small data-part="pkind">{g.posterKind ?? 'Studio'} · {postedOf(g.publishedAt, now)}</small>
          </div>
          <button type="button" className={`sv-ld-sv${saved ? ' sv-on' : ''}`} aria-label="Save job" aria-pressed={saved} onClick={onSave} data-testid="s7-gig-save" data-part="save">{t.icon('save', <StudioIcon n="bookmark" s={16} sw={2} />)}</button>
        </div>],
        ['actions', g.mine ? (
          <div key="actions" className="sv-ld-ac">
            <button data-w-view type="button" className="sv-ld-wa" onClick={onMine} data-testid="s7-gig-applicants"><StudioIcon n="users" s={14} sw={2} /> {g.applicants ?? 0} applicant{g.applicants === 1 ? '' : 's'}</button>
            <button data-w-view type="button" className="sv-ld-ds" onClick={onMine}>Your requirement</button>
          </div>
        ) : (
          <div key="actions" className="sv-ld-ac">
            <button data-w-view type="button" className="sv-ld-wa" disabled={wa === null} title={wa === null ? 'The poster gave no WhatsApp number' : undefined} onClick={() => onAct('wa')} data-testid="s7-gig-wa" data-part="wa">
              {t.icon('wa', <StudioIcon n="phone" s={14} sw={2} />)} {wa === null ? 'No WhatsApp given' : t.label('wa', 'Apply on WhatsApp')}
            </button>
            {g.myApplication !== null
              ? <button type="button" className="sv-ld-ds" disabled data-testid="s7-gig-applied">Applied · {APP_STATUS[g.myApplication] ?? g.myApplication}</button>
              : <button data-w-view type="button" className="sv-ld-ds" onClick={() => onAct('dash')} data-testid="s7-gig-dash" data-part="dash">{t.icon('dash', <StudioIcon n="send" s={13} sw={2} />)} {t.label('dash', 'Send to dashboard')}</button>}
          </div>
        )],
      ]} />
    </article>
  );
}

function TalentCard({ t, index, onSlide, onPortfolio, onAct }: { t: Talent; index: number; onSlide: (i: number) => void; onPortfolio: () => void; onAct: (via: 'wa' | 'dash') => void }): React.ReactElement {
  const av = availabilityOf(t);
  const urls = t.works.map((w) => w.url).filter((u): u is string => u !== null);
  const wa = whatsappLink(t.whatsapp, '');
  return (
    <article className="sv-ld-c sv-tc sv-gg-t" style={tint(t.role)} data-testid="s7-talent" data-talent={t.id}>
      <div className="sv-tc-ph">
        {urls.length > 0 ? <Slides urls={urls} index={index} onSlide={onSlide} alt={`Portfolio of ${t.name}`} cls="sv-ld-im sv-gg-pf" prev="picture" />
          : <div className="sv-ld-im sv-no"><span><StudioIcon n="image" s={26} sw={1.4} /></span><b>No portfolio yet</b></div>}
        {urls.length > 1 ? <span className="sv-ld-ct">{(((index % urls.length) + urls.length) % urls.length) + 1}/{urls.length}</span> : null}
        <span className="sv-tc-tab">{t.role}</span>
        <div className="sv-tc-st">
          <Stat a="Experience" b={t.years === null ? 'Not given' : `${t.years} yrs`} />
          <Stat a="Rate" b={rateOf(t) ?? 'Not given'} />
          <Stat a="City" b={t.city ?? 'Not given'} />
          <div className="sv-tc-pf">
            <b data-w-view className="sv-gg-who" role="button" tabIndex={0} onClick={onPortfolio} onKeyDown={(e) => { if (e.key === 'Enter') onPortfolio(); }}>
              {t.name}{t.kycVerified ? <i title="KYC verified"><StudioIcon n="check" s={9} sw={3.4} /></i> : null}
            </b>
            <button data-w-view type="button" onClick={onPortfolio} data-testid="s7-talent-portfolio"><W s="freelance-gigs.talent">View my portfolio</W> <StudioIcon n="arrowr" s={11} sw={2.4} /></button>
          </div>
        </div>
      </div>
      <div className="sv-tc-bd">
        <span className={`sv-gg-av ${av.cls}`}>{av.text}{t.isSample ? ' · Sample' : ''}</span>
        {t.bio === null ? null : <p>{t.bio}</p>}
        <div className="sv-gg-sk">{t.tags.slice(0, 3).map((s) => <span key={s}>{s}</span>)}</div>
        {t.mine ? (
          <div className="sv-ld-ac"><Link className="sv-ld-ds" href="/graphic-designers" data-testid="s7-talent-edit"><W s="freelance-gigs.talent">Edit your portfolio</W></Link></div>
        ) : (
          <div className="sv-ld-ac">
            <button data-w-view type="button" className="sv-ld-wa" disabled={wa === null} title={wa === null ? 'No WhatsApp number shown' : undefined} onClick={() => onAct('wa')} data-testid="s7-talent-wa">
              <StudioIcon n="phone" s={14} sw={2} /> {wa === null ? 'No WhatsApp shown' : <W s="freelance-gigs.talent">Hire on WhatsApp</W>}
            </button>
            <button data-w-view type="button" className="sv-ld-ds" onClick={() => onAct('dash')} data-testid="s7-talent-dash"><StudioIcon n="send" s={13} sw={2} /> <W s="freelance-gigs.actions">Send to dashboard</W></button>
          </div>
        )}
      </div>
    </article>
  );
}

function MyCard({ g, now, index, onSlide, onApplicants, onClose }: { g: MyGig; now: number; index: number; onSlide: (i: number) => void; onApplicants: () => void; onClose: () => void }): React.ReactElement {
  const open = g.status === 'open';
  return (
    <article className="sv-ld-c sv-tc sv-gg-j" style={tint(g.role)} data-testid="s7-mygig" data-lead={g.id} data-status={g.status}>
      <div className="sv-tc-ph">
        {g.pictures.length > 0 ? <Slides urls={g.pictures} index={index} onSlide={onSlide} alt="Reference image" cls="sv-gg-rf sv-tc-hero" prev="reference" />
          : <div className="sv-ld-im sv-no sv-tc-mono"><span>{initialsOf(g.title)}</span></div>}
        <span className="sv-tc-tab">{g.role}</span>
        <div className="sv-tc-st">
          <Stat a="Pay" b={g.pay ?? 'Not given'} />
          <Stat a="City" b={g.city ?? 'Not given'} />
          <Stat a="Availability" b={g.start ?? 'Not given'} />
        </div>
      </div>
      <div className="sv-tc-bd">
        <h3>{g.title}</h3>
        {g.note === '' ? null : <p>{g.note}</p>}
        <div className="sv-tc-tg">
          <div className="sv-gg-sk">
            {g.engagement === null ? null : <span>{g.engagement}</span>}
            {g.crew !== null && g.crew > 1 ? <span>{g.crew} needed</span> : null}
            <span>{open ? 'Open' : g.status === 'filled' ? 'Closed' : 'Withdrawn'}</span>
          </div>
          {g.duration === null ? null : <span className="sv-tc-du"><StudioIcon n="clock" s={11} sw={2.2} /> {g.duration}</span>}
        </div>
        <div className="sv-tc-ps"><div><small>Posted {postedOf(g.createdAt, now)}{g.publicId === null ? ' · not on the board' : ''}</small></div></div>
        <div className="sv-ld-ac">
          <button data-w-view type="button" className="sv-ld-wa" onClick={onApplicants} data-testid="s7-mygig-applicants">
            <StudioIcon n="users" s={14} sw={2} /> {g.applications.length} applicant{g.applications.length === 1 ? '' : 's'}
          </button>
          {open ? <button type="button" className="sv-ld-ds" onClick={onClose} data-testid="s7-mygig-close"><W s="freelance-gigs.mine">Close job</W></button> : null}
        </div>
      </div>
    </article>
  );
}

/** My gigs, below the cards: what you applied to and what you saved — both read from the records. */
function MineExtras({ board, now }: { board: Board; now: number }): React.ReactElement {
  return (
    <div className="s7-gg-mine">
      <h4><W s="freelance-gigs.mine">Your applications</W></h4>
      {board.applications.length === 0 ? <p className="s7-gg-none">You have not applied to a requirement yet.</p> : (
        <ul data-testid="s7-gigs-applications">
          {board.applications.map((a) => (
            <li key={a.id} data-application={a.id}><b>{a.title}</b><span>{a.poster ?? 'A studio'}{a.role === null ? '' : ` · ${a.role}`} · {postedOf(a.at, now)}</span><em>{APP_STATUS[a.status] ?? a.status}</em></li>
          ))}
        </ul>
      )}
      <h4><W s="freelance-gigs.mine">Saved requirements</W></h4>
      {board.savedGigs.length === 0 ? <p className="s7-gg-none">Nothing saved. The bookmark on a requirement saves it here.</p> : (
        <ul data-testid="s7-gigs-saved">
          {board.savedGigs.map((g) => (
            <li key={g.id} data-gig={g.id}><b>{g.title}</b><span>{g.poster} · {g.role}{g.city === null ? '' : ` · ${g.city}`}</span><em>{g.status === 'open' ? 'Open' : 'Closed'}</em></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * His `modal(d, {title, sub, ok, body})`. `s`, where given, is the section of the button that opens it, whose text the
 * title is: one text, one key, so a renamed opener and its dialog's title (and accessible name) say the same. A title
 * made from data (an applicant count, a person's name) has none, and is drawn as it is.
 */
function X2Modal({ title, s, sub, ok, onOk, onClose, busy = false, wide = false, testid, children }: {
  title: string; s?: string; sub?: string; ok: string | null; onOk?: () => void; onClose: () => void; busy?: boolean; wide?: boolean; testid: string; children: React.ReactNode;
}): React.ReactElement {
  const word = useWordOf();
  return (
    <div className="sv-x2-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid={testid}>
      <div className={`sv-x2-md${wide ? ' sv-wide' : ''}`} role="dialog" aria-modal="true" aria-label={s === undefined ? title : word(s, title)}>
        <header><div><h3>{s === undefined ? title : <W s={s}>{title}</W>}</h3>{sub === undefined ? null : <p>{sub}</p>}</div><button data-w-view type="button" aria-label="Close" onClick={onClose}>✕</button></header>
        <div className="sv-x2-mb">{children}</div>
        <footer>
          <button data-w-view type="button" className="sv-x2-b sv-g" onClick={onClose}>{ok === null ? 'Close' : 'Cancel'}</button>
          {ok === null ? null : <button type="button" className="sv-x2-b" disabled={busy} onClick={onOk} data-testid={`${testid}-ok`}>{ok}</button>}
        </footer>
      </div>
    </div>
  );
}

/** His `act(d, id, ch)`: apply to a requirement, or ask a freelancer, on WhatsApp or to their dashboard. */
function ActDialog({ act, me, onClose, onDone }: { act: Act; me: { name: string }; onClose: () => void; onDone: () => void }): React.ReactElement {
  const job = act.kind === 'job';
  const number = job ? act.gig.whatsapp : act.talent.whatsapp;
  const who = job ? act.gig.poster : act.talent.name;
  const first = me.name.split(/\s+/)[0] ?? me.name;
  const [via, setVia] = useState<'wa' | 'dash'>(act.via === 'wa' && whatsappLink(number, '') !== null ? 'wa' : 'dash');
  const [subject, setSubject] = useState(job ? `Application: ${act.gig.title}` : `Hiring enquiry: ${act.talent.role}${act.talent.city === null ? '' : ` in ${act.talent.city}`}`);
  const [message, setMessage] = useState(job
    ? `Hi ${act.gig.poster} team, I saw "${act.gig.title}" on CostumeAI Studio. I work as a ${act.gig.role.toLowerCase()}${act.gig.duration === null ? '' : ` and I am available for ${act.gig.duration.toLowerCase()}`}. Happy to share my portfolio.\n\nThanks,\n${first}`
    : `Hi ${act.talent.name.split(/\s+/)[0] ?? act.talent.name}, I found your profile on CostumeAI Studio. I am looking for a ${act.talent.role.toLowerCase()}. Are you available?\n\nThanks,\n${first}`);
  const [busy, setBusy] = useState(false);
  const send = async (): Promise<void> => {
    const text = message.trim();
    if (text === '') { toast('Write a short message'); return; }
    if (via === 'wa') {
      const link = whatsappLink(number, text);
      if (link === null) { toast(job ? 'The poster gave no WhatsApp number.' : 'No WhatsApp number is shown.'); return; }
      window.open(link, '_blank', 'noopener');
      toast('WhatsApp opened with your message');
      onClose();
      return;
    }
    setBusy(true);
    const full = `${subject.trim()}\n\n${text}`.slice(0, 2000);
    const r = job
      ? await people<{ id: string }>('POST', `/api/leads/board/${encodeURIComponent(act.gig.id)}/apply`, { message: full })
      : await people<{ id: string }>('POST', `/api/community/portfolios/${encodeURIComponent(act.talent.id)}/requests`, { kind: 'message', message: full });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    toast(job ? `Application sent to ${who}'s dashboard` : `Request sent to ${who}'s dashboard`);
    onDone();
  };
  const waOk = whatsappLink(number, '') !== null;
  return (
    <X2Modal title={`${job ? 'Apply to' : 'Hire'} ${who}`} sub={job ? act.gig.title : `${act.talent.role}${act.talent.city === null ? '' : ` · ${act.talent.city}`}`}
      ok={via === 'wa' ? 'Open WhatsApp' : 'Send to dashboard'} onOk={() => { void send(); }} onClose={onClose} busy={busy} testid="s7-gig-act">
      <div className="sv-x2-fl"><label>Send via</label>
        <div className="sv-x2-sg">
          <button data-w-view type="button" className={via === 'wa' ? 'sv-on' : undefined} disabled={!waOk} onClick={() => setVia('wa')} data-testid="s7-act-via" data-via="wa"><StudioIcon n="phone" s={13} sw={2} /> WhatsApp</button>
          <button data-w-view type="button" className={via === 'dash' ? 'sv-on' : undefined} onClick={() => setVia('dash')} data-testid="s7-act-via" data-via="dash"><StudioIcon n="send" s={13} sw={2} /> Dashboard</button>
        </div>
      </div>
      <div className="sv-x2-fl"><label>From and to</label><p className="s7-x2-p">{first} (you) → {who}</p></div>
      <div className="sv-x2-fl"><label>Subject<input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} data-testid="s7-act-subject" /></label></div>
      <div className="sv-x2-fl"><label>Message<textarea rows={5} value={message} maxLength={1800} onChange={(e) => setMessage(e.target.value)} data-testid="s7-act-message" /></label></div>
      <p className="s7-x2-hint">{via === 'wa' ? <W s="freelance-gigs.act">Opens WhatsApp with this message ready to send, to the number they gave.</W>
        : <W s="freelance-gigs.act">It lands in their dashboard and they can answer from there.</W>}{waOk ? '' : ` ${job ? 'The poster gave no WhatsApp number.' : 'They show no WhatsApp number.'}`}</p>
    </X2Modal>
  );
}

/** His "Post a requirement": the role, how many, engagement, pay, duration, city, a note, a WhatsApp number and up to two reference images. */
function PostRequirement({ roles, engagements, onClose, onDone }: { roles: string[]; engagements: string[]; onClose: () => void; onDone: () => void }): React.ReactElement {
  const [v, setV] = useState({ title: '', role: 'Tailor', crew: '1', engagement: engagements[0] ?? 'Per day', pay: '', duration: '', start: '', city: 'Mumbai', note: '', skills: '', whatsapp: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => { for (const u of urls) URL.revokeObjectURL(u); };
  }, [files]);
  const post = async (): Promise<void> => {
    if (v.title.trim() === '') { toast('Give the requirement a title'); return; }
    setBusy(true);
    const ids: string[] = [];
    for (const f of files) {
      const up = await uploadFile(f, { kind: 'picture' });
      if (!up.ok) { setBusy(false); toast(up.error); return; }
      ids.push(up.file.id);
    }
    const r = await people<{ id: string; publicId: string }>('POST', '/api/gigs', {
      title: v.title, role: v.role, crew: v.crew, engagement: v.engagement, pay: v.pay, duration: v.duration, start: v.start, city: v.city, note: v.note,
      skills: v.skills, whatsapp: v.whatsapp, pictureFileIds: ids,
    });
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    toast(`Requirement posted · ${v.role}`);
    onDone();
  };
  return (
    <X2Modal title="Post a requirement" s="freelance-gigs.head" sub="Hire costume crew. Every studio on CostumeAI sees it." ok="Post requirement" onOk={() => { void post(); }} onClose={onClose} busy={busy} wide testid="s7-gig-post">
      <div className="sv-x2-fl"><label>Title<input placeholder="e.g. Tailors for a 40-piece wedding order" maxLength={200} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} data-testid="s7-post-title" /></label></div>
      <div className="sv-ld-f2">
        <label>Role you need<select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} data-testid="s7-post-role">{roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
        <label>How many<input inputMode="numeric" value={v.crew} onChange={(e) => setV({ ...v, crew: e.target.value })} data-testid="s7-post-crew" /></label>
        <label>Engagement<select value={v.engagement} onChange={(e) => setV({ ...v, engagement: e.target.value })} data-testid="s7-post-engagement">{engagements.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        <label>Pay<input placeholder="e.g. ₹1,500 / day" maxLength={80} value={v.pay} onChange={(e) => setV({ ...v, pay: e.target.value })} data-testid="s7-post-pay" /></label>
        <label>Duration<input placeholder="e.g. 3 weeks" maxLength={60} value={v.duration} onChange={(e) => setV({ ...v, duration: e.target.value })} data-testid="s7-post-duration" /></label>
        <label>City<select value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} data-testid="s7-post-city">{CITIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        <label>Starts<input placeholder="e.g. In 3 weeks" maxLength={60} value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} data-testid="s7-post-start" /></label>
        <label>Skills <small>separate with commas</small><input placeholder="e.g. Menswear, Hand finishing" maxLength={300} value={v.skills} onChange={(e) => setV({ ...v, skills: e.target.value })} data-testid="s7-post-skills" /></label>
      </div>
      <div className="sv-x2-fl"><label>Short note<textarea rows={3} placeholder="What the work is, tools, fabric provided…" maxLength={4000} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} data-testid="s7-post-note" /></label></div>
      <div className="sv-ld-f2">
        <label><span className="sv-gg-wl"><WhatsAppIcon s={13} /> WhatsApp / contact number</span>
          <input inputMode="tel" placeholder="+91 98765 43210" maxLength={30} value={v.whatsapp} onChange={(e) => setV({ ...v, whatsapp: e.target.value })} data-testid="s7-post-whatsapp" />
        </label>
        <label>Reference images (up to 2)<input type="file" accept="image/*" multiple onChange={(e) => {
          const picked = [...(e.target.files ?? [])].filter((f) => f.type.startsWith('image/'));
          if (picked.length > 2) toast('Only the first 2 images are used');
          setFiles(picked.slice(0, 2));
        }} data-testid="s7-post-images" /></label>
      </div>
      <p className="s7-x2-hint"><W s="freelance-gigs.post">The WhatsApp number is shown on the requirement so applicants can message you. Write it with the country code (+91 or 0091).</W></p>
      <div className="sv-gg-rp">{/* eslint-disable-next-line @next/next/no-img-element -- a local preview of a chosen file */}
        {previews.map((u) => <span key={u}><img src={u} alt="" /></span>)}</div>
    </X2Modal>
  );
}

/** His "Offer your services": the person's own portfolio, written by their own account and published to every studio (0143). */
function OfferServices({ me, freelancer, roles, onClose, onDone }: { me: { name: string }; freelancer: boolean; roles: string[]; onClose: () => void; onDone: () => void }): React.ReactElement {
  const [v, setV] = useState({ name: me.name, role: 'Costume designer', rate: '', years: '', availability: 'Available now', city: 'Mumbai', skills: '', bio: '' });
  const [existing, setExisting] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const rolesKey = roles.join('|');
  useEffect(() => {
    if (!freelancer) return;
    void (async () => {
      const r = await people<{ portfolio: Record<string, unknown> | null }>('GET', '/api/community/mine');
      if (!r.ok || r.value.portfolio === null) return;
      const p = r.value.portfolio;
      setExisting(p);
      const str = (k: string): string => (typeof p[k] === 'string' ? p[k] : '');
      setV({
        name: str('name') || me.name, role: roles.includes(str('role')) ? str('role') : 'Costume designer', rate: str('rateText').replace(/[^\d,]/g, ''),
        years: typeof p['years'] === 'number' ? String(p['years']) : '', availability: p['available'] === true ? 'Available now' : p['nextFree'] !== null ? 'Free from next week' : 'Booked',
        city: str('city') || 'Mumbai', skills: Array.isArray(p['tags']) ? (p['tags'] as string[]).join(', ') : '', bio: str('bio'),
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the roles are read by their names, not the array's identity
  }, [freelancer, me.name, rolesKey]);
  const publish = async (): Promise<void> => {
    if (v.name.trim() === '') { toast('Add your name'); return; }
    setBusy(true);
    // The rest of the portfolio is kept as it is: this form changes only what it shows.
    const kept = existing ?? {};
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const r = await people<{ id: string }>('PUT', '/api/community/mine', {
      ...kept, showreel: kept['showreelId'] ?? null, behind: kept['behindId'] ?? null,
      name: v.name, role: v.role, category: CRAFT[v.role] ?? 'styling', rateText: v.rate.trim() === '' ? null : `₹${v.rate.replace(/[^\d,]/g, '')}`, ratePer: v.rate.trim() === '' ? null : 'day',
      years: v.years.trim() === '' ? null : v.years, available: v.availability === 'Available now', nextFree: v.availability === 'Free from next week' ? nextWeek : null,
      city: v.city, tags: v.skills.split(',').map((s) => s.trim()).filter((s) => s !== '').slice(0, 8), bio: v.bio,
    });
    if (!r.ok) { setBusy(false); toast(r.error); return; }
    const pub = await people<unknown>('POST', '/api/community/mine/publish');
    setBusy(false);
    if (!pub.ok) { toast(pub.error); return; }
    toast('Profile published');
    onDone();
  };
  if (!freelancer) {
    return (
      <X2Modal title="Offer your services" s="freelance-gigs.head" sub="Show your skills and rate to people who are hiring." ok={null} onClose={onClose} testid="s7-gig-offer">
        <p className="s7-x2-p"><W s="freelance-gigs.offer">Services are offered from a freelancer’s own account, so that what is shown is yours to change.</W> <Link href="/sign-up?role=freelancer"><W s="freelance-gigs.offer">Register as a freelancer</W></Link><W s="freelance-gigs.offer">, then publish your profile here.</W></p>
      </X2Modal>
    );
  }
  return (
    <X2Modal title="Offer your services" s="freelance-gigs.head" sub="Show your skills and rate to people who are hiring." ok="Publish profile" onOk={() => { void publish(); }} onClose={onClose} busy={busy} wide testid="s7-gig-offer">
      <div className="sv-ld-f2">
        <label>Your name<input maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} data-testid="s7-offer-name" /></label>
        <label>Your role<select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} data-testid="s7-offer-role">{roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
        <label>Day rate (₹)<input inputMode="numeric" placeholder="e.g. 2,500" maxLength={20} value={v.rate} onChange={(e) => setV({ ...v, rate: e.target.value })} data-testid="s7-offer-rate" /></label>
        <label>Experience (years)<input inputMode="numeric" placeholder="e.g. 6" maxLength={2} value={v.years} onChange={(e) => setV({ ...v, years: e.target.value })} data-testid="s7-offer-years" /></label>
        <label>Availability<select value={v.availability} onChange={(e) => setV({ ...v, availability: e.target.value })} data-testid="s7-offer-availability">{AVAILABILITY.map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
        <label>City<select value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} data-testid="s7-offer-city">
          {[...new Set([...CITIES, v.city])].map((c) => <option key={c} value={c}>{c}</option>)}
        </select></label>
      </div>
      <div className="sv-x2-fl"><label>Skills <small>separate with commas</small><input placeholder="Menswear, Period, Budgeting" maxLength={300} value={v.skills} onChange={(e) => setV({ ...v, skills: e.target.value })} data-testid="s7-offer-skills" /></label></div>
      <div className="sv-x2-fl"><label>About you<textarea rows={3} placeholder="What you do best" maxLength={1200} value={v.bio} onChange={(e) => setV({ ...v, bio: e.target.value })} data-testid="s7-offer-bio" /></label></div>
      <p className="s7-x2-hint"><W s="freelance-gigs.offer">Pictures, recent work and contact details are kept in</W> <Link href="/graphic-designers"><W s="freelance-gigs.offer">your portfolio</W></Link>.</p>
    </X2Modal>
  );
}

/** His "N applicants": the applications this requirement received, each answered in place. */
function Applicants({ gig, onClose, onChanged }: { gig: MyGig | undefined; onClose: () => void; onChanged: () => void }): React.ReactElement {
  const decide = async (id: string, status: string): Promise<void> => {
    const r = await people<{ status: string }>('POST', `/api/lead-applications/${encodeURIComponent(id)}/status`, { status });
    if (!r.ok) { toast(r.error); return; }
    toast(`Marked ${APP_STATUS[status]?.toLowerCase() ?? status}`);
    onChanged();
  };
  const apps = gig?.applications ?? [];
  return (
    <X2Modal title={`${apps.length} applicant${apps.length === 1 ? '' : 's'}`} sub={gig?.title} ok={null} onClose={onClose} testid="s7-gig-applicants">
      {apps.length === 0 ? <p className="s7-x2-p">Nobody has applied yet.</p> : apps.map((a) => (
        <div key={a.id} className="sv-ld-vr" data-application={a.id}>
          <span className="sv-ld-av" style={{ background: avatarColour(a.name) }}>{initialsOf(a.name)}</span>
          <div><b>{a.name}</b><small>{APP_STATUS[a.status] ?? a.status}</small><p className="s7-x2-p">{a.message}</p>
            {a.portfolioUrl === null ? null : <a href={a.portfolioUrl} target="_blank" rel="noopener noreferrer"><W s="freelance-gigs.applicants">Portfolio</W></a>}</div>
          <div className="s7-app-acts">
            {(['shortlisted', 'hired', 'declined'] as const).filter((s) => s !== a.status).map((s) => (
              <button key={s} type="button" className="sv-x2-b sv-g sv-sm" onClick={() => { void decide(a.id, s); }} data-testid="s7-applicant-status" data-status={s}>
                {s === 'shortlisted' ? <W s="freelance-gigs.applicants">Shortlist</W> : s === 'hired' ? <W s="freelance-gigs.applicants">Hire</W> : <W s="freelance-gigs.applicants">Decline</W>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </X2Modal>
  );
}

/**
 * His portfolio brochure (`pfView`), four pages in two spreads, on what was
 * recorded: a person's pictures, role, place, years, rate, what they do,
 * recent work, skills, tools, ways of working, contact and identity check; a
 * studio's requirement pictures, kind, note, skills, its other open
 * requirements and its WhatsApp. A section with nothing recorded is left out.
 */
function GigPortfolio({ pf, board, onClose, onAct }: { pf: Portfolio; board: Board | null; onClose: () => void; onAct: (a: Act) => void }): React.ReactElement {
  const [spread, setSpread] = useState(0);
  const [pi, setPi] = useState(0);
  const [pj, setPj] = useState(0);
  const T = pf.kind === 'talent';
  const name = T ? pf.talent.name : pf.gig.poster;
  const sub = T ? pf.talent.role : pf.gig.posterKind ?? 'Studio';
  const para = T ? pf.talent.bio ?? '' : pf.gig.note;
  const pics = T ? pf.talent.works.filter((w): w is { title: string; url: string } => w.url !== null) : pf.gig.pictures.map((u, k) => ({ title: `Reference ${k + 1}`, url: u }));
  const skills = T ? pf.talent.tags : pf.gig.skills;
  const colour = colourOf(T ? pf.talent.role : pf.gig.role);
  const recent = T
    ? pf.talent.jobs.map((j) => ({ t: j.title, r: j.detail, y: j.note }))
    : (board?.hiring ?? []).filter((g) => g.poster === pf.gig.poster && g.id !== pf.gig.id).slice(0, 4).map((g) => ({ t: g.title, r: g.role, y: g.city ?? '' }));
  const wa = T ? pf.talent.whatsapp : pf.gig.whatsapp;
  const n = Math.max(pics.length, 1);
  const i = ((pi % n) + n) % n;
  const j = ((pj % n) + n) % n;
  const act = (via: 'wa' | 'dash'): void => onAct(T ? { kind: 'talent', talent: pf.talent, via } : { kind: 'job', gig: pf.gig, via });
  const mine = T ? pf.talent.mine : pf.gig.mine;

  const page1 = (
    <div className="sv-pf-pg sv-g">
      <div className="sv-pf-r1">
        <div className="sv-pf-cr">
          {pics.length === 0 ? <div className="sv-pf-ph s7-pf-empty"><StudioIcon n="image" s={30} sw={1.4} /><span>No pictures yet</span></div> : pics.map((p, k) => (
            // eslint-disable-next-line @next/next/no-img-element -- presigned links from the studio's own storage
            <img key={p.url} className={k === i ? 'sv-on' : undefined} src={p.url} alt={p.title} />
          ))}
          {pics.map((p, k) => <div key={`c:${p.url}`} className={`sv-pf-cp${k === i ? ' sv-on' : ''}`}><b>{p.title}</b><small>{String(k + 1).padStart(2, '0')} · {sub}</small></div>)}
          {pics.length > 1 ? (
            <>
              <button type="button" className="sv-pf-ar sv-l" aria-label="Previous" onClick={() => setPi(i - 1)}>‹</button>
              <button type="button" className="sv-pf-ar sv-r" aria-label="Next" onClick={() => setPi(i + 1)}>›</button>
              <div className="sv-pf-dt">{pics.map((p, k) => <i key={p.url} className={k === i ? 'sv-on' : undefined} />)}</div>
            </>
          ) : null}
        </div>
        <div className="sv-pf-vt"><i /><b>{name}</b><small>{T ? (pf.talent.years === null ? '' : `${pf.talent.years} yrs`) : sub}</small></div>
      </div>
      <small className="sv-pf-no">01/04</small>
    </div>
  );
  const page2 = (
    <div className="sv-pf-pg sv-g">
      <small className="sv-pf-kk">{T ? <W s="freelance-gigs.portfolio">PROFILE</W> : <W s="freelance-gigs.portfolio">PRODUCTION HOUSE PROFILE</W>}</small>
      <h2>{sub}</h2>
      <div className="sv-pf-fa">
        <div><u><W s="freelance-gigs.portfolio">Name</W></u><span>{name}</span></div>
        <div><u><W s="freelance-gigs.portfolio">Location</W></u><span>{(T ? pf.talent.city : pf.gig.city) ?? 'Not given'}</span></div>
        {T && pf.talent.since !== null ? <div><u><W s="freelance-gigs.portfolio">Working since</W></u><span>{pf.talent.since}</span></div> : null}
        <div><u>{T ? <W s="freelance-gigs.portfolio">Rate</W> : <W s="freelance-gigs.portfolio">Pay offered</W>}</u><span>{(T ? rateOf(pf.talent) : pf.gig.pay) ?? 'Not given'}</span></div>
      </div>
      {para === '' ? null : <><h4>What {T ? 'I' : 'we'} do</h4><p>{para}</p></>}
      {recent.length === 0 ? null : (
        <><h4>{T ? <W s="freelance-gigs.portfolio">Recent work</W> : <W s="freelance-gigs.portfolio">Other requirements</W>}</h4>
          <ul className="sv-pf-rw">{recent.map((r) => <li key={`${r.t}|${r.r}|${r.y}`}><b>{r.t}</b><span>{r.r}</span><em>{r.y}</em></li>)}</ul></>
      )}
      {skills.length === 0 ? null : <><h4><W s="freelance-gigs.portfolio">Expertise</W></h4><div className="sv-pf-sk">{skills.map((s) => <span key={s}>{s}</span>)}</div></>}
      {T && pf.talent.instagram !== null ? (
        <div className="sv-pf-lk"><h4>Find {T ? 'me' : 'us'} online</h4>
          <div className="sv-pf-sr"><a className="sv-pf-so sv-pf-brand" href={`https://instagram.com/${encodeURIComponent(pf.talent.instagram)}`} target="_blank" rel="noopener noreferrer"><span>Instagram</span></a></div>
        </div>
      ) : null}
      <small className="sv-pf-no">02/04</small>
    </div>
  );
  const page3 = (
    <div className="sv-pf-pg sv-a">
      <small className="sv-pf-kk">SELECTED WORK · {pics.length} IMAGE{pics.length === 1 ? '' : 'S'}</small>
      <div className="sv-pf-sc">
        <div className="sv-pf-tr" style={{ transform: `translateX(${-j * 100}%)` }}>
          {pics.length === 0 ? <div><div className="sv-pf-ph s7-pf-empty"><span>No pictures yet</span></div></div> : pics.map((p, k) => (
            <div key={p.url}><div className="sv-pf-ph">{/* eslint-disable-next-line @next/next/no-img-element -- presigned link */}<img src={p.url} alt={p.title} /></div><h5>{p.title}</h5><small>{String(k + 1).padStart(2, '0')} · {sub}</small></div>
          ))}
        </div>
        {pics.length > 1 ? <><button type="button" className="sv-pf-ar sv-l" aria-label="Previous" onClick={() => setPj(j - 1)}>‹</button><button type="button" className="sv-pf-ar sv-r" aria-label="Next" onClick={() => setPj(j + 1)}>›</button></> : null}
      </div>
      {pics.length > 1 ? <div className="sv-pf-dt sv-s">{pics.map((p, k) => <i key={p.url} className={k === j ? 'sv-on' : undefined} />)}</div> : null}
      <small className="sv-pf-no">03/04</small>
    </div>
  );
  const page4 = (
    <div className="sv-pf-pg sv-a">
      <small className="sv-pf-kk">WORKING WITH {T ? 'ME' : 'US'}</small>
      {T && pf.talent.services.length > 0 ? <><h4><W s="freelance-gigs.portfolio">Way of working</W></h4><ol className="sv-pf-ol">{pf.talent.services.map((s) => <li key={s.label}>{s.label}{s.value === '' ? '' : ` — ${s.value}`}</li>)}</ol></> : null}
      {T && pf.talent.tools.length > 0 ? <><h4><W s="freelance-gigs.portfolio">Software and tools</W></h4><div className="sv-pf-sk">{pf.talent.tools.map((s) => <span key={s}>{s}</span>)}</div></> : null}
      <h4>Contact {T ? 'me' : 'us'}</h4>
      <ul className="sv-pf-ct">
        {wa === null ? null : <li><u><W s="freelance-gigs.portfolio">WhatsApp</W></u><span>{wa}</span></li>}
        {T && pf.talent.email !== null ? <li><u><W s="freelance-gigs.portfolio">Email</W></u><span>{pf.talent.email}</span></li> : null}
        <li><u><W s="freelance-gigs.portfolio">Based in</W></u><span>{(T ? pf.talent.city : pf.gig.city) ?? 'Not given'}</span></li>
        {T && pf.talent.replyTime !== null ? <li><u><W s="freelance-gigs.portfolio">Replies</W></u><span>{pf.talent.replyTime}</span></li> : null}
        {T && pf.talent.languages !== null ? <li><u><W s="freelance-gigs.portfolio">Languages</W></u><span>{pf.talent.languages}</span></li> : null}
      </ul>
      {mine ? null : (
        <div className="sv-pf-ac">
          <button data-w-view type="button" disabled={whatsappLink(wa, '') === null} onClick={() => act('wa')}><StudioIcon n="phone" s={13} sw={2} /> {T ? 'Hire' : 'Apply'} on WhatsApp</button>
          <button data-w-view type="button" onClick={() => act('dash')}><StudioIcon n="send" s={12} sw={2} /> <W s="freelance-gigs.actions">Send to dashboard</W></button>
        </div>
      )}
      {T ? (
        <><h4><W s="freelance-gigs.portfolio">Identity check</W></h4>
          {pf.talent.kycVerified ? (
            <div className="sv-pf-kr"><div className="sv-pf-kc"><span className="sv-pf-ok"><StudioIcon n="check" s={13} sw={2.6} />KYC verified</span></div></div>
          ) : <p className="s7-pf-note">Not verified yet. The platform checks identity documents; nothing of them is shown here.</p>}</>
      ) : null}
      <small className="sv-pf-no">04/04</small>
    </div>
  );
  return (
    <div className="sv-pf-wrap" style={{ '--sv-c': colour } as React.CSSProperties} data-testid="s7-portfolio" data-kind={pf.kind}>
      <div className="sv-pf-top">
        <div><small>{T ? <W s="freelance-gigs.portfolio">PORTFOLIO</W> : <W s="freelance-gigs.portfolio">PRODUCTION HOUSE PORTFOLIO</W>}</small><h3>{name}</h3></div>
        <div className="sv-pf-nv">
          <button data-w-view type="button" className={spread === 0 ? 'sv-on' : undefined} onClick={() => setSpread(0)}><W s="freelance-gigs.portfolio">Pages 1 to 2</W></button>
          <button data-w-view type="button" className={spread === 1 ? 'sv-on' : undefined} onClick={() => setSpread(1)}><W s="freelance-gigs.portfolio">Pages 3 to 4</W></button>
          <button data-w-view type="button" className="sv-pf-x" onClick={onClose} data-testid="s7-portfolio-close"><StudioIcon n="close" s={13} sw={2.2} /> <W s="freelance-gigs.portfolio">Close</W></button>
        </div>
      </div>
      <div className="sv-pf-bk" data-sp={spread}>{spread === 0 ? <>{page1}{page2}</> : <>{page3}{page4}</>}</div>
      <div className="sv-pf-dots"><button data-w-view type="button" onClick={() => setSpread(1 - spread)} aria-label="Turn page">{spread === 1 ? <>‹ <W s="freelance-gigs.portfolio">Previous spread</W></> : <><W s="freelance-gigs.portfolio">Next spread</W> ›</>}</button></div>

    </div>
  );
}
