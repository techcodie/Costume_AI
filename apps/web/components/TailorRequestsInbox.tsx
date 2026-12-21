'use client';

/**
 * TAILOR REQUESTS — everything your team has sent to workshops, with their
 * replies (preview25 `renderTD` as a designer, design line 16429; Update 3,
 * Prompt 3b).
 *
 * One list, read from one table: every tab of every workshop profile writes a
 * request there, so this page, the orders board and the counts can never
 * disagree with what was sent. The tiles are `count(*)` by status over the same
 * filters; the board is the same cards by status.
 *
 * Filters come from the address: `?vendorId=` for one workshop and `?project=`
 * for one production, each shown as a badge with a way back to everything.
 *
 * AS PREVIEW36 DRAWS IT (the designer's pages as preview36, 24 November 2026):
 * the section head's one line (its title "Tailor requests" is left out, since
 * the page's own head line already names it: a page names itself once, the
 * client, 20 December) (and here "+ New
 * request" at its right), the four status tiles, then the three tabs —
 * Requests · Gallery · Orders board. The Gallery is a workshop's catalogue: one
 * workshop chosen (`?vendorId=`), it shows that workshop's pieces; none chosen,
 * it asks which, listing your workshops. "Coming up" folds into one line at the
 * head of the Requests tab, so the cards sit under the tabs as preview36 has
 * them. `?tab=gallery` or `?tab=board` opens on that tab.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import {
  NO_FILTER, STATUSES, STATUS_LABEL, matchesFilter, type RequestCard, type RequestFilter, type RequestList, type RequestStatus,
} from '../lib/tailor-requests';
import type { Catalogue, CataloguePiece, TailorBreakdown } from '../lib/tailors';
import { Monogram } from './Monogram';
import { RequestBoard } from './RequestBoard';
import { RequestFilterBar } from './RequestFilterBar';
import { RequestsComingUp } from './RequestsComingUp';
import { SectionHead } from './SectionHead';
import { TailorCatalogue } from './TailorCatalogue';
import { TailorRequestCard } from './TailorRequestCard';
import { hrefFor } from '../lib/entities';
import { Tally } from './Tally';

type Phase = 'loading' | 'ready' | 'failed';
type Tab = 'requests' | 'gallery' | 'board';

/** The note a request "like this piece" starts with: what the catalogue recorded, one fact a line. */
function likeNote(p: CataloguePiece): string {
  const kind = [p.category, p.year === null ? null : String(p.year)].filter((x): x is string => x !== null).join(', ');
  const madeFor = [p.madeFor, p.madeForName].filter((x): x is string => x !== null).join(' · ');
  return [
    `Like “${p.title}” from your catalogue${kind === '' ? '' : ` (${kind})`}.`,
    madeFor === '' ? null : `Made for: ${madeFor}.`,
    p.consumption === null ? null : `Consumption then: ${p.consumption}.`,
  ].filter((x): x is string => x !== null).join('\n');
}

type Like = { state: 'reading' } | { state: 'found'; piece: CataloguePiece } | { state: 'gone' } | { state: 'unread' };

function NewRequest({ vendorId, vendors, productionTitle, likePieceId, carry, onClose }: {
  vendorId: string | null; vendors: readonly { id: string; name: string }[]; productionTitle: string | null;
  /** A piece of this workshop's catalogue the request is "like", by id; the form names it once it is found. */
  likePieceId: string | null;
  /**
   * `&change=`: the costume a costume's next step "Send to a workshop" carries
   * in, by its change key (Appendix J, J.1 step 5). The form starts with it
   * chosen once the breakdown confirms it; one the breakdown does not have is
   * said, not sent.
   */
  carry: string | null;
  onClose: () => void;
}): React.ReactElement {
  const router = useRouter();
  const [form, setForm] = useState({ vendorId: vendorId ?? '', subject: '', note: '', due: '', quantity: '', budget: '', currency: 'INR' });
  const [keys, setKeys] = useState<string[]>([]);
  const [breakdown, setBreakdown] = useState<TailorBreakdown | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [like, setLike] = useState<Like | null>(null);
  useEffect(() => {
    void fetch('/api/tailor-breakdown').then((r) => (r.ok ? r.json() : null)).then((b: TailorBreakdown | null) => {
      setBreakdown(b);
      // Chosen only when the breakdown has it, so the request never names a costume the API would refuse.
      if (carry !== null && b !== null && b.costumes.some((c) => c.changeKey === carry)) {
        setKeys((k) => (k.includes(carry) ? k : [...k, carry]));
      }
    }).catch(() => undefined);
  }, [carry]);
  const carried = carry === null || breakdown === null ? null
    : breakdown.costumes.some((c) => c.changeKey === carry) ? 'chosen' : 'missing';
  useEffect(() => {
    if (likePieceId === null || vendorId === null) return;
    setLike({ state: 'reading' });
    void fetch(`/api/tailors/${vendorId}/catalogue`).then(async (r) => {
      if (!r.ok) { setLike({ state: 'unread' }); return; }
      const piece = ((await r.json()) as Catalogue).products.find((p) => p.id === likePieceId);
      if (piece === undefined) { setLike({ state: 'gone' }); return; }
      setLike({ state: 'found', piece });
      // Only into empty fields: anything typed while the catalogue was being read stays as typed.
      setForm((f) => ({
        ...f,
        subject: f.subject.trim() === '' ? `A piece like your ${piece.title}`.slice(0, 200) : f.subject,
        note: f.note.trim() === '' ? likeNote(piece) : f.note,
      }));
    }).catch(() => setLike({ state: 'unread' }));
  }, [likePieceId, vendorId]);

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.vendorId === '') { setError('Choose the workshop.'); return; }
    if (form.subject.trim() === '') { setError('Give the request a subject.'); return; }
    const quantity = form.quantity.trim() === '' ? null : Number(form.quantity.trim());
    if (quantity !== null && (!Number.isInteger(quantity) || quantity < 1)) { setError('The quantity is a whole number from 1.'); return; }
    const budget = form.budget.trim() === '' ? null : Math.round(Number(form.budget.replace(/,/g, '')) * 100);
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) { setError('The budget is an amount, 0 or more.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/project-tailor-requests', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vendorId: form.vendorId, subject: form.subject.trim(),
          ...(form.note.trim() === '' ? {} : { note: form.note.trim() }),
          ...(form.due === '' ? {} : { dueOn: form.due }),
          ...(keys.length === 0 ? {} : { changeKeys: keys }),
          ...(quantity === null ? {} : { quantity }),
          ...(budget === null ? {} : { budgetMinor: budget, currency: form.currency }),
        }),
      });
      const body = await r.json().catch(() => ({})) as { request?: { id: string }; error?: string };
      if (!r.ok || body.request === undefined) { setError(body.error ?? `Not sent (${r.status}).`); return; }
      router.push(hrefFor('tailor-request', body.request.id));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="tsend tsend__form" onSubmit={(e) => { void submit(e); }} data-testid="new-request">
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">New request</h3>
          <p className="tsend__lede">For {productionTitle ?? 'this production'}. It lands in the workshop&rsquo;s inbox with your note as the first message.</p>
        </div>
      </div>
      {like === null ? null : like.state === 'found' ? (
        <div className="trq__like" data-testid="new-request-like" data-piece={like.piece.id}>
          <span className="trq__like-img">
            {like.piece.imageUrl === null ? <Monogram name={like.piece.title} size="fill" /> : <img src={like.piece.imageUrl} alt="" />}
          </span>
          <span>A piece like <b>{like.piece.title}</b>, from the workshop&rsquo;s catalogue. An empty subject and note start from it; both are yours to change.</span>
        </div>
      ) : (
        <p className="tsend__hint" data-testid="new-request-like" data-state={like.state}>
          {like.state === 'reading' ? 'Reading the piece from the workshop’s catalogue…'
            : like.state === 'gone' ? 'That piece is no longer in the workshop’s catalogue, so the request does not name it.'
              : 'The workshop’s catalogue could not be read, so the piece is not named here. This is a failed read, not a missing piece.'}
        </p>
      )}
      <div className="tsend__grid">
        {vendorId !== null ? null : (
          <label className="tsend__field"><span className="tsend__label">Workshop</span>
            <select className="phx__input" value={form.vendorId} data-testid="new-request-vendor" onChange={(e) => setForm((f) => ({ ...f, vendorId: e.target.value }))}>
              <option value="">Choose…</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select></label>
        )}
        <label className="tsend__field is-wide"><span className="tsend__label">Subject</span>
          <input className="phx__input" value={form.subject} maxLength={200} placeholder="e.g. Palace ball — full ensemble" data-testid="new-request-subject"
            onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} /></label>
        <label className="tsend__field is-wide"><span className="tsend__label">Note</span>
          <textarea className="phx__input" value={form.note} maxLength={4000} rows={3} data-testid="new-request-note"
            onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} /></label>
        <label className="tsend__field"><span className="tsend__label">Due</span>
          <input type="date" className="phx__input" value={form.due} data-testid="new-request-due" onChange={(e) => setForm((f) => ({ ...f, due: e.target.value }))} /></label>
        <label className="tsend__field"><span className="tsend__label">Quantity</span>
          <input className="phx__input" value={form.quantity} inputMode="numeric" placeholder="1" data-testid="new-request-quantity"
            onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></label>
        <label className="tsend__field"><span className="tsend__label">Budget</span>
          <input className="phx__input" value={form.budget} inputMode="decimal" placeholder="₹" data-testid="new-request-budget"
            onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))} /></label>
        <label className="tsend__field"><span className="tsend__label">Currency</span>
          <select className="phx__input" value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}>
            {['INR', 'USD', 'EUR', 'GBP'].map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
      </div>
      <span className="tsend__label">Costumes from the breakdown</span>
      {breakdown === null || breakdown.costumes.length === 0 ? (
        <p className="tsend__hint" data-testid="new-request-no-costumes">
          {breakdown === null ? 'Reading the breakdown…' : 'No costumes in this production’s breakdown yet; the request can still be sent.'}
        </p>
      ) : (
        <div className="tsend__chips" role="group" aria-label="Costumes">
          {breakdown.costumes.map((c) => (
            <button key={c.changeKey} type="button" className={`tsend__chip${keys.includes(c.changeKey) ? ' is-on' : ''}`} aria-pressed={keys.includes(c.changeKey)}
              data-testid="new-request-costume" data-change={c.changeKey}
              onClick={() => setKeys((k) => (k.includes(c.changeKey) ? k.filter((x) => x !== c.changeKey) : [...k, c.changeKey]))}>
              {c.label}{c.garments.length === 0 ? '' : ` · ${c.garments.length} garments`}
            </button>
          ))}
        </div>
      )}
      {carried === 'missing' ? (
        <p className="tsend__hint" data-testid="new-request-carried" data-state="missing">
          The costume you came from does not begin a costume change in this production&rsquo;s breakdown, so it is not chosen here. Choose a costume above.
        </p>
      ) : null}
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="new-request-error">{error}</p>}
      <div className="tsend__foot">
        <button type="button" className="button button--ghost" onClick={onClose}>Cancel</button>
        <button type="submit" className="button" disabled={busy} data-testid="new-request-send">{busy ? 'Sending…' : 'Send request →'}</button>
      </div>
    </form>
  );
}

export function TailorRequestsInbox({ vendorId, vendorName, project, projectTitle, productionTitle, openNew, likePieceId = null, carryChangeKey = null, initialTab = 'requests' }: {
  vendorId: string | null;
  vendorName: string | null;
  /** The `?project=` filter, or null for every production. */
  project: string | null;
  projectTitle: string | null;
  /** The session's production: where a new request is created. */
  productionTitle: string | null;
  openNew: boolean;
  /** `&like=`: the catalogue piece a new request is "like", by id. */
  likePieceId?: string | null;
  /** `&change=`: the costume a new request starts with, by its change key. */
  carryChangeKey?: string | null;
  /** `?tab=`: the tab it opens on. */
  initialTab?: Tab;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<RequestList | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [creating, setCreating] = useState(openNew);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [galleryCount, setGalleryCount] = useState<number | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [filter, setFilter] = useState<RequestFilter>(NO_FILTER);
  useEffect(() => { setHydrated(true); }, []);

  const query = new URLSearchParams();
  if (vendorId !== null) query.set('vendorId', vendorId);
  if (project !== null) query.set('project', project);
  const qs = query.toString();

  const load = useCallback(async () => {
    const r = await fetch(`/api/tailor-requests${qs === '' ? '' : `?${qs}`}`).catch(() => null);
    if (r === null || !r.ok) { setPhase('failed'); return; }
    setData(await r.json() as RequestList);
    setPhase('ready');
  }, [qs]);

  useEffect(() => {
    void load();
    void fetch('/api/vendors').then((r) => (r.ok ? r.json() : null))
      .then((b: { vendors?: { id: string; name: string; retiredAt: string | null }[] } | null) =>
        setVendors((b?.vendors ?? []).filter((v) => v.retiredAt === null).map((v) => ({ id: v.id, name: v.name }))))
      .catch(() => undefined);
    if (vendorId !== null) {
      void fetch(`/api/tailors/${vendorId}/catalogue`).then((r) => (r.ok ? r.json() : null))
        .then((b: { productCount?: number } | null) => setGalleryCount(b?.productCount ?? null)).catch(() => undefined);
    }
  }, [load, vendorId]);

  /** A move on the board: saved, written into the list, and the tiles — counts over the same filters — read again. */
  const move = useCallback(async (id: string, status: RequestStatus): Promise<string | null> => {
    const r = await fetch(`/api/tailor-requests/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }),
    }).catch(() => null);
    if (r === null) return 'the server could not be reached. Nothing changed — try again.';
    const body = await r.json().catch(() => ({})) as { request?: RequestCard; error?: string };
    if (!r.ok || body.request === undefined) return body.error ?? `not saved (${r.status}).`;
    const saved = body.request;
    setData((d) => (d === null ? d : { ...d, requests: d.requests.map((c) => (c.id === id ? { ...c, ...saved } : c)) }));
    void load();
    return null;
  }, [load]);

  const clear = (key: 'vendorId' | 'project'): string => {
    const q = new URLSearchParams(qs);
    q.delete(key);
    const s = q.toString();
    return `/tailor-requests${s === '' ? '' : `?${s}`}`;
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="trq-failed"><p className="tsend__error" role="alert">The requests could not be read. This is a failed request, not an empty inbox.</p></section>;
  }
  const requests = data?.requests ?? [];
  const shown = requests.filter((c) => matchesFilter(c, filter));
  return (
    <div className="trq" data-testid="tailor-requests" data-phase={phase}>
      <SectionHead
        testid="trq-head"
        line={(
          <>
            Requests your team has sent to tailors, with their replies.
            {vendorId === null ? null : (
              <> <span className="tsend__badge" data-testid="trq-filter-vendor">{vendorName ?? 'This workshop'} <Link href={clear('vendorId')} aria-label="Show every workshop">×</Link></span></>
            )}
            {project === null ? null : (
              <>
                {' '}<span className="tsend__badge is-ochre" data-testid="trq-filter-project">{projectTitle ?? 'This production'}</span>
                {' '}<Link href={clear('project')} data-testid="trq-all-projects">all projects</Link>
              </>
            )}
          </>
        )}
        aside={(
          <button type="button" className="button trq__new" disabled={!hydrated} aria-expanded={creating} data-testid="new-request-open"
            onClick={() => setCreating((v) => !v)}>+ New request</button>
        )}
      />
      {creating ? <NewRequest vendorId={vendorId} vendors={vendors} productionTitle={productionTitle} likePieceId={likePieceId} carry={carryChangeKey} onClose={() => setCreating(false)} /> : null}
      <dl className="trq__kpis" data-testid="trq-kpis">
        {STATUSES.map((s) => {
          const on = filter.status === s;
          return (
            <div key={s} className={`trq__kpi is-${s}${on ? ' is-on' : ''}`} data-testid={`trq-kpi-${s}`}>
              <dt>
                {/* A tile shows only its status, in the list; pressed again, every status. */}
                <button type="button" className="trq__kpi-hit" aria-pressed={on} disabled={!hydrated} data-testid={`trq-kpi-${s}-toggle`}
                  onClick={() => { setFilter((f) => ({ ...f, status: on ? null : s })); setTab('requests'); }}>
                  {STATUS_LABEL[s]}<span className="visually-hidden"> — show only these</span>
                </button>
              </dt>
              <dd>{data === null ? '—' : <Tally value={data.statusCounts[s]} />}</dd>
            </div>
          );
        })}
      </dl>
      <div className="tsend__subtabs" role="tablist" aria-label="Views">
        <button type="button" role="tab" aria-selected={tab === 'requests'} className={`tsend__subtab${tab === 'requests' ? ' is-on' : ''}`}
          data-testid="trq-tab-requests" onClick={() => setTab('requests')}>
          Requests <span className="tsend__n" data-testid="trq-count">{data === null ? '…' : data.count}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'gallery'} className={`tsend__subtab${tab === 'gallery' ? ' is-on' : ''}`}
          data-testid="trq-tab-gallery" onClick={() => setTab('gallery')}>
          Gallery {vendorId === null || galleryCount === null ? null : <span className="tsend__n" data-testid="trq-gallery-count">{galleryCount}</span>}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'board'} className={`tsend__subtab${tab === 'board' ? ' is-on' : ''}`}
          data-testid="trq-tab-board" onClick={() => setTab('board')}>Orders board</button>
      </div>
      {tab === 'gallery' && vendorId !== null ? <TailorCatalogue vendorId={vendorId} vendorName={vendorName ?? 'This workshop'} /> : null}
      {tab === 'gallery' && vendorId === null ? (
        /* preview36's Gallery is one workshop's catalogue; with none chosen, it asks which. */
        <section className="trq__pick" aria-labelledby="trq-pick-title" data-testid="trq-gallery-pick">
          <h3 id="trq-pick-title" className="trq__pick-title">Whose gallery?</h3>
          {vendors.length === 0 ? (
            <p className="tsend__hint" data-testid="trq-gallery-none">No workshops in your Tailor Network yet. <Link href="/vendors">Add one</Link> and its catalogue shows here.</p>
          ) : (
            <ul className="trq__pick-list">
              {vendors.map((v) => (
                <li key={v.id}>
                  <Link className="tsend__chip" href={`/tailor-requests?vendorId=${v.id}&tab=gallery`} data-testid="trq-gallery-workshop" data-vendor={v.id}>{v.name}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {tab === 'requests' && data !== null ? (
        <RequestsComingUp requests={requests} hrefOf={(c) => hrefFor('tailor-request', c.id)} showVendor={vendorId === null}
          partialOf={data.count > requests.length ? requests.length : null} folded />
      ) : null}
      {tab === 'requests' && phase === 'ready' && requests.length > 0 ? (
        <RequestFilterBar requests={requests} shown={shown.length} filter={filter} onChange={setFilter}
          clearStatus={() => setFilter((f) => ({ ...f, status: null }))} placeholder="Search subject, production, workshop, messages…" />
      ) : null}
      {tab === 'requests' ? (
        phase === 'ready' && requests.length === 0 ? (
          <div className="tsend__empty" data-testid="trq-empty">
            <b>No requests yet</b>
            <p>A request appears here when your team sends a workshop a guide, a pattern, a budget, or anything else from its profile.</p>
          </div>
        ) : phase === 'ready' && shown.length === 0 ? (
          <div className="tsend__empty" data-testid="trq-no-match">
            <b>Nothing here matches</b>
            <p>No request {filter.status === null ? '' : `marked “${STATUS_LABEL[filter.status]}” `}has these words or this production.</p>
          </div>
        ) : (
          <div className="trq__grid">
            {shown.map((c) => <TailorRequestCard key={c.id} card={c} href={hrefFor('tailor-request', c.id)} />)}
          </div>
        )
      ) : null}
      {tab === 'board' ? (
        <RequestBoard requests={requests} ready={phase === 'ready'} prefix="trq" hrefOf={(c) => hrefFor('tailor-request', c.id)}
          showVendor move={move} />
      ) : null}
    </div>
  );
}
