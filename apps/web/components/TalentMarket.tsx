'use client';

/**
 * Graphic Designers (design 8397–8519) and the Marketplace (8667–8766).
 *
 * Creative talent: nothing here says "verified". A rating is the team's
 * average from stored reviews, or "No reviews yet". The rate note is shown as
 * it was quoted to the team.
 *
 * Marketplace: listings by members of this organisation; the price and badge
 * are the seller's statement; there is no online payment — an enquiry goes to
 * the seller.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { money } from '../lib/money';
import { talentChanged } from '../lib/talent-events';
import { addedBy } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { LineArt } from './LineArt';
import { Monogram } from './Monogram';
import { W } from './site/Words';
import { TalentExtras } from './TalentExtras';
import { TOAST_EVENT } from './Toast';
import { hrefFor } from '../lib/entities';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;
async function getJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url).catch(() => null);
  return r === null || !r.ok ? null : (await r.json()) as T;
}

export const ROLE_LABEL: Record<string, string> = {
  graphic_design: 'Graphic design', surface_design: 'Surface design', jacquard: 'Jacquard', pattern_making: 'Pattern making', video_editing: 'Video editing', other: 'Other',
};
export interface Talent {
  id: string; name: string; role: string; headline: string | null; skills: string[]; rateNote: string | null; city: string | null;
  email: string | null; phone: string | null; reviewAverage: number | null; reviewCount: number; jobCount: number; addedBy: string; createdAt: string;
  portfolio: { id: string; title: string; imageUrl: string | null }[];
}
interface Job { id: string; title: string; brief: string | null; role: string; budgetNote: string | null; status: 'open' | 'in_progress' | 'closed'; talentId: string | null; talentName: string | null; createdAt: string; createdBy: string }
const JOB_STATUS = { open: 'Open', in_progress: 'In progress', closed: 'Closed' } as const;
const rating = (t: Talent): string => (t.reviewAverage === null ? 'No reviews yet' : `★ ${t.reviewAverage.toFixed(1)} · ${t.reviewCount} review${t.reviewCount === 1 ? '' : 's'} by your team`);

/* preview36's chips name the people ("Graphic designers") and a card the person ("Graphic designer"); the roles are the app's own. */
const ROLE_PEOPLE: Record<string, string> = {
  graphic_design: 'Graphic designers', surface_design: 'Surface designers', jacquard: 'Jacquard designers', pattern_making: 'Pattern makers', video_editing: 'Video editors', other: 'Other',
};
const ROLE_PERSON: Record<string, string> = {
  graphic_design: 'Graphic designer', surface_design: 'Surface designer', jacquard: 'Jacquard designer', pattern_making: 'Pattern maker', video_editing: 'Video editor', other: 'Other',
};

/** preview36's four portfolio squares (`.flc-th`): the person's pieces with a picture, or one line saying there are none. */
function Thumbs({ images, name }: { images: { id: string; imageUrl: string | null }[]; name: string }): React.ReactElement {
  const shown = images.filter((i) => i.imageUrl !== null).slice(0, 4);
  if (shown.length === 0) return <div className="mpg-comm__thumbs is-empty"><LineArt name="document" label={`${name} — no portfolio yet`} /></div>;
  return (
    <div className="mpg-comm__thumbs">
      {/* eslint-disable-next-line @next/next/no-img-element -- a presigned portfolio picture, not a page asset */}
      {shown.map((i) => <img key={i.id} src={i.imageUrl ?? ''} alt="" />)}
    </div>
  );
}

function JobForm({ talent, onDone }: { talent: Talent | null; onDone: () => void }): React.ReactElement {
  const [form, setForm] = useState({ title: '', brief: '', role: talent?.role ?? 'graphic_design', budgetNote: '' });
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    const r = await fetch('/api/talent-jobs', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: form.title, brief: form.brief || null, role: form.role, budgetNote: form.budgetNote || null, ...(talent === null ? {} : { talentId: talent.id }) }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    toast(talent === null ? 'Job posted' : `Job started with ${talent.name}`); onDone();
  };
  return (
    <section className="tprof__panel" data-testid="job-form">
      <h3 className="tprof__panel-title">{talent === null ? 'Post a job' : `Hire ${talent.name}`}</h3>
      <div className="dcreate__fields">
        <label className="dcreate__field"><span>Title</span><input className="phx__input" value={form.title} maxLength={200} data-testid="job-title" onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></label>
        <label className="dcreate__field"><span>Role</span>
          <select className="pid__select" value={form.role} data-testid="job-role" onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="dcreate__field"><span>Budget note</span><input className="phx__input" value={form.budgetNote} maxLength={80} onChange={(e) => setForm((f) => ({ ...f, budgetNote: e.target.value }))} /></label>
      </div>
      <label className="dcreate__field"><span>Brief</span><textarea className="phx__input" rows={3} maxLength={4000} value={form.brief} data-testid="job-brief" onChange={(e) => setForm((f) => ({ ...f, brief: e.target.value }))} /></label>
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      <div className="tlib__dialog-actions"><button type="button" className="button button--primary button--sm" data-testid="job-save" onClick={() => { void save(); }}>{talent === null ? 'Post job' : 'Start job'}</button></div>
    </section>
  );
}

export function TalentLibrary(): React.ReactElement {
  const [tab, setTab] = useState<'talent' | 'jobs'>('talent');
  const [talent, setTalent] = useState<Talent[] | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [role, setRole] = useState('all');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<{ talent: Talent | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', role: 'graphic_design', headline: '', skills: '', rateNote: '', city: '' });
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [t, j] = await Promise.all([getJson<{ talent: Talent[] }>('/api/talent'), getJson<{ jobs: Job[] }>('/api/talent-jobs')]);
    setTalent(t?.talent ?? []); setJobs(j?.jobs ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const q = query.trim().toLowerCase();
  const shown = (talent ?? []).filter((t) => (role === 'all' || t.role === role) && (q === '' || [t.name, t.headline ?? '', ...t.skills].join(' ').toLowerCase().includes(q)));
  const addTalent = async (): Promise<void> => {
    const r = await fetch('/api/talent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      name: draft.name, role: draft.role, headline: draft.headline || null, rateNote: draft.rateNote || null, city: draft.city || null,
      skills: draft.skills.split(',').map((x) => x.trim()).filter((x) => x !== '') }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setAdding(false); setDraft({ name: '', role: 'graphic_design', headline: '', skills: '', rateNote: '', city: '' }); setError(null); await load();
    // "Shared with every studio" lists the same people: it reads again (lib/talent-events.ts).
    talentChanged();
  };
  return (
    <div className="dhome__stack" data-testid="talent">
      {/* preview36's head (`.u-head`): "Freelancers" and its line; the app's search, + Add person and + Post a Job on the right. */}
      <div className="mpg-head">
        <div className="mpg-head__text">
          <h3 className="mpg-head__title"><W s="community.talent">Freelancers</W></h3>
          <p className="mpg-head__line"><W s="community.talent">Open a card to see the portfolio, rates and to hire or message.</W></p>
        </div>
        <div className="mpg-head__acts">
          <input className="phx__input mpg-head__search" type="search" placeholder="Search name or skill" aria-label="Search talent" value={query} data-testid="talent-search" onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="button button--secondary button--sm" data-testid="talent-add" onClick={() => setAdding((a) => !a)}>+ <W s="community.talent">Add person</W></button>
          <button type="button" className="button button--primary button--sm" data-testid="talent-post-job" onClick={() => setForm({ talent: null })}>+ <W s="community.talent">Post a Job</W></button>
        </div>
      </div>
      <nav className="dbill__tabs" aria-label="Talent">
        {(['talent', 'jobs'] as const).map((t) => (
          <button key={t} type="button" className={`dhome__tab${tab === t ? ' is-current' : ''}`} aria-pressed={tab === t} data-testid={`talent-tab-${t}`} onClick={() => setTab(t)}>
            {t === 'talent' ? <W s="community.talent-tab">Freelancers</W> : `Jobs (${(jobs ?? []).length})`}
          </button>
        ))}
      </nav>
      {adding ? (
        <section className="tprof__panel" data-testid="talent-form">
          <div className="dcreate__fields">
            <label className="dcreate__field"><span>Name</span><input className="phx__input" value={draft.name} maxLength={120} data-testid="talent-name" onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Role</span>
              <select className="pid__select" value={draft.role} data-testid="talent-role" onChange={(e) => setDraft((d) => ({ ...d, role: e.target.value }))}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="dcreate__field"><span>City</span><input className="phx__input" value={draft.city} maxLength={120} onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Headline</span><input className="phx__input" value={draft.headline} maxLength={120} onChange={(e) => setDraft((d) => ({ ...d, headline: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Skills, comma-separated</span><input className="phx__input" value={draft.skills} data-testid="talent-skills" onChange={(e) => setDraft((d) => ({ ...d, skills: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Rate, as quoted to you</span><input className="phx__input" value={draft.rateNote} maxLength={80} data-testid="talent-rate" onChange={(e) => setDraft((d) => ({ ...d, rateNote: e.target.value }))} /></label>
          </div>
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
          <div className="tlib__dialog-actions"><button type="button" className="button button--primary button--sm" data-testid="talent-save" onClick={() => { void addTalent(); }}>Save</button></div>
        </section>
      ) : null}
      {form === null ? null : <JobForm talent={form.talent} onDone={() => { setForm(null); setTab('jobs'); void load(); }} />}
      {tab === 'talent' ? (
        <>
          {/* preview36's chips (`.fchips`): every role, with how many people the team keeps in it. */}
          <div className="mpg-chips" role="group" aria-label="Role">
            {['all', ...Object.keys(ROLE_LABEL)].map((r) => (
              <button key={r} type="button" className={`mpg-chips__chip${role === r ? ' is-on' : ''}`} aria-pressed={role === r} data-testid={`talent-chip-${r}`} onClick={() => setRole(r)}>
                {r === 'all' ? <W s="community.talent-chips">All</W> : ROLE_PEOPLE[r] ?? ROLE_LABEL[r]} <span className="mpg-chips__n">{(talent ?? []).filter((t) => r === 'all' || t.role === r).length}</span>
              </button>
            ))}
          </div>
          {talent === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : shown.length === 0 ? <p className="tlib__empty" data-testid="talent-empty">No one here yet.</p> : (
            <ul className="mpg-comm__grid">
              {shown.map((t) => (
                /* preview36's freelancer card (`.flc`). Its experience years are not recorded, so they are not drawn; the
                   figures are the person's portfolio pieces, the jobs your team gave them and the rate as it was quoted. */
                <li key={t.id} className="mpg-comm__card" data-testid="talent-card" data-talent={t.id}>
                  <div className="mpg-comm__head">
                    <span className="mpg-comm__av" aria-hidden="true"><Monogram name={t.name} size="md" /></span>
                    <div className="mpg-comm__who">
                      <h4 className="mpg-comm__name"><Link href={hrefFor('talent', t.id)}>{t.name}</Link></h4>
                      <small>{ROLE_PERSON[t.role] ?? ROLE_LABEL[t.role] ?? t.role}{t.city === null ? '' : ` · 📍 ${t.city}`}</small>
                    </div>
                    <span className={`mpg-comm__rating${t.reviewAverage === null ? ' is-none' : ''}`} data-testid={`talent-rating-${t.id}`}
                      title={t.reviewAverage === null ? undefined : rating(t)}>
                      {t.reviewAverage === null ? 'No reviews yet' : `★ ${t.reviewAverage.toFixed(1)}`}
                    </span>
                  </div>
                  {t.headline === null ? null : <p className="mpg-comm__tagline">{t.headline}</p>}
                  {t.skills.length === 0 ? null : (
                    <p className="mpg-comm__skills">{t.skills.slice(0, 4).map((s, i) => <span key={`${i}:${s}`} data-tone={i % 4}>{s}</span>)}</p>
                  )}
                  <dl className="mpg-comm__stats">
                    <div><dt><W s="community.talent-card">Portfolio</W></dt><dd data-testid={`talent-portfolio-${t.id}`}>{t.portfolio.length}</dd></div>
                    <div><dt><W s="community.talent-card">Jobs with you</W></dt><dd data-testid={`talent-jobs-${t.id}`}>{t.jobCount}</dd></div>
                    <div><dt><W s="community.talent-card">Rate, as quoted</W></dt><dd data-testid={`talent-rate-${t.id}`}>{t.rateNote ?? 'Not quoted'}</dd></div>
                  </dl>
                  <Thumbs images={t.portfolio} name={t.name} />
                  <div className="mpg-comm__acts">
                    <Link className="button mpg-comm__view" href={hrefFor('talent', t.id)} data-testid={`talent-view-${t.id}`}>
                      <W s="community.talent-card">View portfolio</W> <span className="mpg__go" aria-hidden="true">→</span>
                    </Link>
                    <button type="button" className="button button--secondary button--sm" data-testid={`talent-hire-${t.id}`} onClick={() => setForm({ talent: t })}><W s="community.talent-card">Hire</W></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : jobs === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : (
        <div className="dhome__stack" data-testid="jobs">
          {(['open', 'in_progress', 'closed'] as const).map((st) => {
            const list = jobs.filter((j) => j.status === st);
            return (
              <section key={st} className="tprof__panel" data-testid={`jobs-${st}`}>
                <h3 className="tprof__panel-title">{JOB_STATUS[st]} <span className="tprof__pill">{list.length}</span></h3>
                {list.length === 0 ? <p className="tprof__muted">None.</p> : (
                  <ul className="dhome__activity">{list.map((j) => (
                    <li key={j.id} className="dhome__event" data-testid="job" data-job={j.id}>
                      <span className="dhome__event-what"><strong>{j.title}</strong> · {ROLE_LABEL[j.role] ?? j.role}{j.talentName === null ? '' : ` · ${j.talentName}`}<br /><span className="tprof__muted">{addedBy(j.createdBy, j.createdAt)}</span></span>
                    </li>
                  ))}</ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TalentProfile({ id, orgId, productions }: {
  id: string;
  /** With both, the profile also draws preview36's Hire, Messages, Documents & notes and Charges (TalentExtras.tsx). */
  orgId?: string;
  productions?: { id: string; title: string }[];
}): React.ReactElement {
  const [data, setData] = useState<{ talent: Talent; jobs: Job[]; reviews: { id: string; rating: number; comment: string | null; createdBy: string; createdAt: string }[] } | null | undefined>(undefined);
  const [review, setReview] = useState({ rating: '5', comment: '' });
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { const b = await getJson<NonNullable<typeof data>>(`/api/talent/${id}`); setData(b); }, [id]);
  useEffect(() => { void load(); }, [load]);
  const addImage = async (file: File): Promise<void> => {
    if (title.trim() === '') { setError('Give the portfolio piece a title first.'); return; }
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
    if ('error' in up) { setError(up.error); return; }
    const r = await fetch(`/api/talent/${id}/portfolio`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: title.trim(), ...up }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setTitle(''); setError(null); await load();
  };
  const addReview = async (): Promise<void> => {
    const r = await fetch(`/api/talent/${id}/reviews`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rating: Number(review.rating), comment: review.comment || null }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setError(null); await load();
  };
  if (data === undefined) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  if (data === null) return <p className="tlib__empty">No such person in this organisation.</p>;
  const t = data.talent;
  return (
    <div className="dhome__stack" data-testid="talent-profile">
      <section className="tprof__panel">
        <div className="tlib__heading"><Monogram name={t.name} size="lg" /><div><h2 className="tprof__panel-title">{t.name}</h2><p className="tprof__muted">{ROLE_LABEL[t.role]}{t.city === null ? '' : ` · ${t.city}`}</p></div></div>
        {t.headline === null ? null : <p>{t.headline}</p>}
        <p data-testid="talent-profile-rating">{rating(t)}</p>
        {t.rateNote === null ? null : <p className="tprof__muted">Rate, as quoted: {t.rateNote}</p>}
        <p className="tprof__muted">{[t.email, t.phone].filter((x) => x !== null).join(' · ')}</p>
      </section>
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Portfolio <span className="tprof__pill">{t.portfolio.length}</span></h3>
        <div className="tlib__form-row">
          <input className="phx__input" placeholder="Title" aria-label="Portfolio piece title" value={title} data-testid="portfolio-title" onChange={(e) => setTitle(e.target.value)} />
          <label className="button button--ghost button--sm">+ Add image<input type="file" accept={IMAGE_TYPES.join(',')} className="visually-hidden" data-testid="portfolio-file"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void addImage(f); }} /></label>
        </div>
        {t.portfolio.length === 0 ? <p className="tlib__empty">No portfolio yet.</p> : <ul className="dcreate__refs">{t.portfolio.map((p) => <li key={p.id} data-testid="portfolio-item">{p.imageUrl === null ? <Monogram name={p.title} /> : <img src={p.imageUrl} alt={p.title} />}<span>{p.title}</span></li>)}</ul>}
      </section>
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Jobs <span className="tprof__pill">{data.jobs.length}</span></h3>
        {data.jobs.length === 0 ? <p className="tprof__muted">None yet.</p> : <ul>{data.jobs.map((j) => <li key={j.id}>{j.title} — {JOB_STATUS[j.status]}</li>)}</ul>}
      </section>
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Reviews by your team <span className="tprof__pill">{data.reviews.length}</span></h3>
        <ul>{data.reviews.map((r) => <li key={r.id} data-testid="talent-review">{'★'.repeat(r.rating)} {r.comment ?? ''} <span className="tprof__muted">{addedBy(r.createdBy, r.createdAt)}</span></li>)}</ul>
        <div className="tlib__form-row">
          <select className="pid__select" aria-label="Rating" value={review.rating} data-testid="review-rating" onChange={(e) => setReview((v) => ({ ...v, rating: e.target.value }))}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}</select>
          <input className="phx__input" placeholder="Comment" aria-label="Comment" maxLength={1000} value={review.comment} onChange={(e) => setReview((v) => ({ ...v, comment: e.target.value }))} />
          <button type="button" className="button button--ghost button--sm" data-testid="review-save" onClick={() => { void addReview(); }}>Add review</button>
        </div>
      </section>
      {orgId === undefined || productions === undefined ? null : (
        <TalentExtras
          orgId={orgId}
          talent={{ id: t.id, name: t.name, role: t.role, email: t.email, phone: t.phone }}
          productions={productions}
          onHired={() => { void load(); }}
        />
      )}
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
    </div>
  );
}

/* ── marketplace ────────────────────────────────────────────────────────── */

export interface Listing {
  id: string; title: string; description: string | null; maker: string | null; material: string | null; priceMinor: number; currency: string;
  sizes: string[]; category: string; badge: string | null; status: 'draft' | 'listed' | 'sold' | 'withdrawn'; seller: string; isSeller: boolean;
  createdAt: string; saved: boolean; saves: number; images: { id: string; title: string; imageUrl: string | null }[];
  /** 0168 · sir's Marketplace: rent or sell, the city, and how many times somebody other than the seller opened it. */
  offer: 'rent' | 'sell'; city: string | null; views: number;
}
/** Rent or sell, as a card says it; a rental's price is for a day (his "/ day"). */
export const OFFER_LABEL = { rent: 'For rent', sell: 'For sale' } as const;
const perDay = (l: { offer: 'rent' | 'sell' }): string => (l.offer === 'rent' ? ' / day' : '');
const CATEGORY_LABEL: Record<string, string> = { period: 'Period', modern: 'Modern', bridal: 'Bridal', heritage: 'Heritage', embroidered: 'Embroidered', other: 'Other' };
const BADGE_LABEL: Record<string, string> = { film_used: 'Used on film', limited: 'Limited', heritage: 'Heritage', sustainable: 'Sustainable', new: 'New', military: 'Military', bridal: 'Bridal' };
const STATUS_LABEL = { draft: 'Draft — only you can see it', listed: 'Listed', sold: 'Sold', withdrawn: 'Withdrawn' } as const;

function EnquiryForm({ listing, kind, onDone }: { listing: Listing; kind: 'buy' | 'custom'; onDone: () => void }): React.ReactElement {
  const [form, setForm] = useState({ message: '', contactName: '', contactEmail: '' });
  const [error, setError] = useState<string | null>(null);
  const send = async (): Promise<void> => {
    const r = await fetch(`/api/market/listings/${listing.id}/enquiries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, ...form }) });
    if (!r.ok) { setError(await errorOf(r, 'Not sent.')); return; }
    toast('Enquiry sent to the seller'); onDone();
  };
  return (
    <section className="tprof__panel" data-testid="enquiry-form">
      <h3 className="tprof__panel-title">{kind === 'buy' ? 'Enquire to buy' : 'Request custom'} — {listing.title}</h3>
      <p className="tprof__muted">There is no online payment here. Your enquiry goes to the seller, who replies to the contact you give.</p>
      <textarea className="phx__input" rows={3} maxLength={2000} placeholder="Your message" aria-label="Message" value={form.message} data-testid="enquiry-message" onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} />
      <div className="tlib__form-row">
        <input className="phx__input" placeholder="Your name" aria-label="Your name" value={form.contactName} data-testid="enquiry-name" onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))} />
        <input className="phx__input" placeholder="Your email" aria-label="Your email" value={form.contactEmail} data-testid="enquiry-email" onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))} />
      </div>
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      <div className="tlib__dialog-actions"><button type="button" className="button button--primary button--sm" data-testid="enquiry-send" onClick={() => { void send(); }}>Send to seller</button></div>
    </section>
  );
}

/* preview36's sort, in its order and with its words; the first is what the page opens on, as there. */
const SORTS = [['price_asc', 'Price: Low to High'], ['price_desc', 'Price: High to Low'], ['newest', 'Newest First']] as const;

/** `startSelling`: the menu's "Sell" opens the page with its listing form open (?sell=1). */
export function Marketplace({ startSelling = false }: { startSelling?: boolean } = {}): React.ReactElement {
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<string>(SORTS[0][0]);
  const [query, setQuery] = useState('');
  const [selling, setSelling] = useState(startSelling);
  const [enquiry, setEnquiry] = useState<Listing | null>(null);
  const [draft, setDraft] = useState({ title: '', maker: '', material: '', price: '', currency: 'INR', sizes: '', category: 'period', badge: '', description: '', offer: 'sell', city: '' });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const b = await getJson<{ listings: Listing[] }>(`/api/market/listings?sort=${sort}${category === 'all' ? '' : `&category=${category}`}`);
    setListings(b?.listings ?? []);
  }, [sort, category]);
  useEffect(() => { void load(); }, [load]);
  const toggle = async (l: Listing): Promise<void> => { await fetch(`/api/market/listings/${l.id}/save`, { method: 'POST' }); await load(); };
  const sell = async (status: 'draft' | 'listed'): Promise<void> => {
    const r = await fetch('/api/market/listings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      title: draft.title, maker: draft.maker || null, material: draft.material || null, priceMinor: Math.round(Number(draft.price || '0') * 100),
      currency: draft.currency, sizes: draft.sizes.split(',').map((x) => x.trim()).filter((x) => x !== ''), category: draft.category,
      badge: draft.badge || null, description: draft.description || null, status, offer: draft.offer, city: draft.city.trim() || null }) });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    const { listing } = (await r.json()) as { listing: Listing };
    if (file !== null) {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if (!('error' in up)) await fetch(`/api/market/listings/${listing.id}/images`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: draft.title, ...up }) });
    }
    setSelling(false); setFile(null); setError(null); toast(status === 'listed' ? 'Listed' : 'Saved as a draft'); await load();
  };
  const q = query.trim().toLowerCase();
  const shown = (listings ?? []).filter((l) => q === '' || [l.title, l.maker ?? '', l.material ?? '', l.description ?? ''].join(' ').toLowerCase().includes(q));
  return (
    <div className="dhome__stack" data-testid="marketplace">
      {/* preview36's navy hero (`.mkt-hero`). Its "curated by the CostumeAI team, film-production-tested" was the
          design's claim and is not the app's: the words say who lists here and how buying works. */}
      <section className="mpg-mkt__hero">
        <div className="mpg-mkt__hero-text">
          <h2 className="mpg-mkt__title">CostumeAI Marketplace</h2>
          <p className="mpg-mkt__line">One-of-a-kind garments listed by members of your studio — to buy, sell or rent. There is no online payment: an enquiry goes to the seller.</p>
          <span className="mpg-mkt__badge">✨ Listed by your studio · Enquiries go to the seller · Custom requests open</span>
        </div>
        <div className="mpg-mkt__hero-acts">
          <button type="button" className="mpg-mkt__sell" data-testid="market-sell" onClick={() => setSelling((s) => !s)}>Sell Your Pieces</button>
          <Link className="mpg-mkt__inbox" href="/marketplace/inbox" data-testid="market-inbox">Enquiries to you</Link>
        </div>
      </section>
      {selling ? (
        <section className="tprof__panel" data-testid="market-form">
          <div className="dcreate__fields">
            <label className="dcreate__field"><span>Title</span><input className="phx__input" value={draft.title} maxLength={200} data-testid="market-title" onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} /></label>
            {/* 0168 · sir's Marketplace asks whether a piece is to rent or to sell, and where it is. */}
            <label className="dcreate__field"><span>Rent or sell</span>
              <select className="pid__select" value={draft.offer} data-testid="market-offer" onChange={(e) => setDraft((d) => ({ ...d, offer: e.target.value === 'rent' ? 'rent' : 'sell' }))}>
                <option value="sell">Sell it</option><option value="rent">Rent it out (the price is for a day)</option>
              </select>
            </label>
            <label className="dcreate__field"><span>City</span><input className="phx__input" value={draft.city} maxLength={80} data-testid="market-city" onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Maker</span><input className="phx__input" value={draft.maker} maxLength={120} onChange={(e) => setDraft((d) => ({ ...d, maker: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Material</span><input className="phx__input" value={draft.material} maxLength={120} onChange={(e) => setDraft((d) => ({ ...d, material: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Price</span><input className="phx__input" type="number" min={0} step="0.01" value={draft.price} data-testid="market-price" onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Sizes, comma-separated</span><input className="phx__input" value={draft.sizes} data-testid="market-sizes" onChange={(e) => setDraft((d) => ({ ...d, sizes: e.target.value }))} /></label>
            <label className="dcreate__field"><span>Category</span>
              <select className="pid__select" value={draft.category} data-testid="market-category" onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="dcreate__field"><span>Badge — your statement</span>
              <select className="pid__select" value={draft.badge} onChange={(e) => setDraft((d) => ({ ...d, badge: e.target.value }))}><option value="">None</option>{Object.entries(BADGE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="dcreate__field"><span>Image</span><input type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          </div>
          <label className="dcreate__field"><span>Description</span><textarea className="phx__input" rows={3} maxLength={4000} value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} /></label>
          {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--ghost button--sm" data-testid="market-draft" onClick={() => { void sell('draft'); }}>Save draft</button>
            <button type="button" className="button button--primary button--sm" data-testid="market-list" onClick={() => { void sell('listed'); }}>List it</button>
          </div>
        </section>
      ) : null}
      {enquiry === null ? null : <EnquiryForm listing={enquiry} kind="custom" onDone={() => setEnquiry(null)} />}
      {/* preview36's filter row (`.mkt-filter`): search, the categories, and the sort at the far end. */}
      <div className="mpg-mkt__filter">
        <input className="mpg-mkt__search" type="search" placeholder="⌕ Search pieces..." aria-label="Search pieces" value={query}
          data-testid="market-search" onChange={(e) => setQuery(e.target.value)} />
        <div className="mpg-mkt__cats" role="group" aria-label="Category">
          {['all', ...Object.keys(CATEGORY_LABEL)].map((c) => (
            <button key={c} type="button" className={`mpg-mkt__cat${category === c ? ' is-on' : ''}`} aria-pressed={category === c} data-testid={`market-chip-${c}`} onClick={() => setCategory(c)}>
              {c === 'all' ? 'All' : CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <select className="mpg-mkt__sort" aria-label="Sort" value={sort} data-testid="market-sort" onChange={(e) => setSort(e.target.value)}>
          {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {listings === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : listings.length === 0 ? <p className="tlib__empty" data-testid="market-empty">Nothing listed yet.</p>
        : shown.length === 0 ? <p className="tlib__empty" data-testid="market-no-match">No piece matches.</p> : (
        <ul className="mpg-mkt__grid">
          {shown.map((l) => (
            /* preview36's piece (`.mkt-card`): the picture with the seller's badge, ♥ and "Customize →" (here, Request
               custom) over it; the title, maker and material; the price in figures and the sizes. */
            <li key={l.id} className="mpg-mkt__card" data-testid="listing" data-listing={l.id} data-price={l.priceMinor}>
              <div className="mpg-mkt__img">
                <Link href={hrefFor('listing', l.id)} className="mpg-mkt__img-link" aria-label={l.title}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a presigned listing picture, not a page asset */}
                  {l.images[0]?.imageUrl == null ? <Monogram name={l.title} size="fill" /> : <img src={l.images[0].imageUrl} alt={l.title} />}
                </Link>
                {l.badge === null ? null : <span className="mpg-mkt__badge-pill">{BADGE_LABEL[l.badge] ?? l.badge}</span>}
                <button type="button" className="mpg-mkt__wish" aria-pressed={l.saved} aria-label={l.saved ? 'Saved — unsave' : 'Save'} data-testid={`save-${l.id}`} onClick={() => { void toggle(l); }}>{l.saved ? '♥' : '♡'}</button>
                {l.isSeller || l.status !== 'listed' ? null : <button type="button" className="mpg-mkt__custom" data-testid={`custom-${l.id}`} onClick={() => setEnquiry(l)}>Request custom →</button>}
              </div>
              <div className="mpg-mkt__body">
                <Link href={hrefFor('listing', l.id)} className="mpg-mkt__name">{l.title}</Link>
                {l.maker === null && l.material === null ? null : <small>{[l.maker, l.material].filter((x) => x !== null).join(' · ')}</small>}
                <small data-testid={`offer-${l.id}`}>{[OFFER_LABEL[l.offer], l.city].filter((x) => x !== null && x !== '').join(' · ')}</small>
                {l.status === 'listed' ? null : <span className="tprof__pill mpg-mkt__status">{STATUS_LABEL[l.status]}</span>}
              </div>
              <div className="mpg-mkt__foot">
                <span className="mpg-mkt__price" data-testid={`price-${l.id}`}>{money(l.priceMinor, l.currency)}{perDay(l)}</span>
                {l.sizes.length === 0 ? null : <span className="mpg-mkt__sizes">{l.sizes.join(' ')}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ListingDetail({ id }: { id: string }): React.ReactElement {
  const [l, setL] = useState<Listing | null | undefined>(undefined);
  const [enquire, setEnquire] = useState(false);
  const load = useCallback(async () => { const b = await getJson<{ listing: Listing }>(`/api/market/listings/${id}`); setL(b?.listing ?? null); }, [id]);
  useEffect(() => { void load(); }, [load]);
  if (l === undefined) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  if (l === null) return <p className="tlib__empty" data-testid="listing-missing">No such listing — or it is a draft only its seller can see.</p>;
  return (
    <div className="dhome__stack" data-testid="listing-detail">
      <section className="tprof__panel">
        {l.images.length === 0 ? <Monogram name={l.title} size="lg" /> : <ul className="dcreate__refs">{l.images.map((i) => <li key={i.id}>{i.imageUrl === null ? null : <img src={i.imageUrl} alt={i.title} />}</li>)}</ul>}
        <h2 className="tprof__panel-title">{l.title}</h2>
        <p className="gmkt__price">{money(l.priceMinor, l.currency)}{perDay(l)}</p>
        <p className="tprof__muted" data-testid="listing-offer">{[OFFER_LABEL[l.offer], l.city].filter((x) => x !== null && x !== '').join(' · ')}</p>
        <p className="tprof__muted">{[l.maker, l.material, CATEGORY_LABEL[l.category], l.badge === null ? null : `${BADGE_LABEL[l.badge]} (the seller’s statement)`].filter((x) => x != null).join(' · ')}</p>
        {l.sizes.length === 0 ? null : <p>Sizes: {l.sizes.join(', ')}</p>}
        {l.description === null ? null : <p>{l.description}</p>}
        <p className="tprof__muted">Listed by {l.seller} · {STATUS_LABEL[l.status]}{l.isSeller ? ` · opened ${l.views} time${l.views === 1 ? '' : 's'} by others` : ''}</p>
        {l.isSeller || l.status !== 'listed' ? null : <button type="button" className="button button--primary button--sm" data-testid="listing-enquire" onClick={() => setEnquire(true)}>Enquire to buy</button>}
      </section>
      {enquire ? <EnquiryForm listing={l} kind="buy" onDone={() => setEnquire(false)} /> : null}
    </div>
  );
}

export function MarketInbox(): React.ReactElement {
  const [rows, setRows] = useState<{ id: string; listingId: string; listingTitle: string; kind: string; message: string; contactName: string; contactEmail: string; status: string; createdAt: string }[] | null>(null);
  const load = useCallback(async () => { const b = await getJson<{ enquiries: NonNullable<typeof rows> }>('/api/market/inbox'); setRows(b?.enquiries ?? []); }, []);
  useEffect(() => { void load(); }, [load]);
  const mark = async (id: string, status: string): Promise<void> => { await fetch(`/api/market/enquiries/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) }); await load(); };
  if (rows === null) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  return (
    <section className="tprof__panel" data-testid="market-inbox-list">
      <h3 className="tprof__panel-title">Enquiries on your listings <span className="tprof__pill">{rows.length}</span></h3>
      {rows.length === 0 ? <p className="tlib__empty" data-testid="market-inbox-empty">No enquiries yet.</p> : (
        <ul className="dhome__activity">{rows.map((e) => (
          <li key={e.id} className="dhome__event" data-testid="enquiry" data-status={e.status}>
            <span className="dhome__event-what"><strong>{e.listingTitle}</strong> — {e.kind === 'buy' ? 'to buy' : 'custom request'} · {e.status}<br />{e.message}<br />
              <span className="tprof__muted">{e.contactName} · <a href={`mailto:${e.contactEmail}`}>{e.contactEmail}</a></span></span>
            {e.status === 'new' ? <button type="button" className="button button--ghost button--sm" onClick={() => { void mark(e.id, 'replied'); }}>Mark replied</button> : null}
          </li>
        ))}</ul>
      )}
    </section>
  );
}
