'use client';

/**
 * THE DESK'S INBOX AND ORDERS BOARD (Update 3, Prompt 4b; preview25 `renderTD`,
 * tabs `inbox` and `orders`, design line 16429).
 *
 * Every request sent to this workshop — the designer's card, newest activity
 * first — and the same requests as a board by status. Nothing here is another
 * workshop's: the desk's inbox reads only this workshop's rows.
 *
 * "+ Add a job manually" records a job one of the productions working with this
 * workshop asked for outside a request, so it is on the board with the rest. A
 * request belongs to a production, and work for anyone outside this
 * organisation is not stored here — the form says so rather than offering a
 * free "project or movie" box that would have nowhere honest to go.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { DESK, deskJson, type Production } from '../lib/desk';
import { STATUS_LABEL, matchesFilter, type RequestCard, type RequestFilter, type RequestStatus } from '../lib/tailor-requests';
import { RequestBoard } from './RequestBoard';
import { RequestFilterBar } from './RequestFilterBar';
import { RequestsComingUp } from './RequestsComingUp';
import { TailorRequestCard } from './TailorRequestCard';

type Phase = 'loading' | 'ready' | 'failed';
/** The inbox route answers the newest 500 (apps/api/src/tailor/requests.ts, `readCards`); a full page may be the newest of more. */
const INBOX_CAP = 500;

/** Rupees as typed to minor units, or null when blank; NaN when it is not a number. */
function toMinor(v: string): number | null {
  const t = v.trim().replace(/,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : Number.NaN;
}

const BLANK = { projectId: '', subject: '', note: '', due: '', quantity: '', budget: '' };

function ManualJob({ onDone }: { onDone: () => void }): React.ReactElement {
  const [productions, setProductions] = useState<Production[] | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void deskJson<{ productions: Production[] }>('/productions').then((r) => {
      if (r.ok) setProductions(r.body.productions); else setUnreadable(true);
    });
  }, []);
  const set = (k: keyof typeof BLANK, v: string): void => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.projectId === '') { setError('Choose the production this job is for.'); return; }
    if (form.subject.trim() === '') { setError('Say what the job is.'); return; }
    const budget = toMinor(form.budget);
    if (Number.isNaN(budget)) { setError('The budget is an amount in rupees, 0 or more.'); return; }
    const quantity = form.quantity.trim() === '' ? null : Number(form.quantity);
    if (quantity !== null && (!Number.isInteger(quantity) || quantity < 1)) { setError('Quantity is a whole number from 1.'); return; }
    setBusy(true);
    try {
      const r = await deskJson<{ requestId: string }>('/requests', {
        method: 'POST',
        body: JSON.stringify({
          projectId: form.projectId, subject: form.subject.trim(),
          ...(form.note.trim() === '' ? {} : { note: form.note.trim() }),
          ...(form.due === '' ? {} : { dueOn: form.due }),
          ...(quantity === null ? {} : { quantity }),
          ...(budget === null ? {} : { budgetMinor: budget, currency: 'INR' }),
        }),
      });
      if (!r.ok) { setError(r.error); return; }
      setForm(BLANK);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  if (unreadable) {
    return (
      <p className="tsend__error" role="alert" data-testid="desk-job-failed">
        The productions you work with could not be read, so no job can be added just now. This is a failed request, not an empty list.
      </p>
    );
  }
  if (productions !== null && productions.length === 0) {
    return (
      <p className="tsend__empty" data-testid="desk-job-none">
        A job is added for a production that works with you here. None has sent you a request yet.
      </p>
    );
  }
  return (
    <form className="tsend tsend__form" onSubmit={(e) => { void submit(e); }} data-testid="desk-job-form">
      <h3 className="tsend__title">Add a job</h3>
      <div className="tsend__grid">
        <label className="tsend__field"><span className="tsend__label">Production</span>
          <select className="phx__input" value={form.projectId} data-testid="desk-job-project" onChange={(e) => set('projectId', e.target.value)}>
            <option value="">Choose…</option>
            {(productions ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select></label>
        <label className="tsend__field is-wide"><span className="tsend__label">What the job is</span>
          <input className="phx__input" value={form.subject} maxLength={200} data-testid="desk-job-subject"
            onChange={(e) => set('subject', e.target.value)} placeholder="e.g. Alter two waistcoats" /></label>
        <label className="tsend__field is-wide"><span className="tsend__label">Details</span>
          <textarea className="phx__input" rows={2} value={form.note} maxLength={4000} data-testid="desk-job-note"
            onChange={(e) => set('note', e.target.value)} /></label>
        <label className="tsend__field"><span className="tsend__label">Due</span>
          <input type="date" className="phx__input" value={form.due} data-testid="desk-job-due" onChange={(e) => set('due', e.target.value)} /></label>
        <label className="tsend__field"><span className="tsend__label">Quantity</span>
          <input className="phx__input" value={form.quantity} inputMode="numeric" data-testid="desk-job-quantity" onChange={(e) => set('quantity', e.target.value)} /></label>
        <label className="tsend__field"><span className="tsend__label">Budget (₹)</span>
          <input className="phx__input" value={form.budget} inputMode="decimal" data-testid="desk-job-budget" onChange={(e) => set('budget', e.target.value)} /></label>
      </div>
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-job-error">{error}</p>}
      <div className="tsend__foot">
        <button type="submit" className="button" disabled={busy} data-testid="desk-job-save">{busy ? 'Adding…' : 'Add job'}</button>
      </div>
    </form>
  );
}

export function DeskInbox({ view, status = null }: {
  view: 'inbox' | 'orders';
  /** The inbox's `?status=`, from the address; the tiles above set it. */
  status?: RequestStatus | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [requests, setRequests] = useState<RequestCard[]>([]);
  const [adding, setAdding] = useState(false);
  const [narrow, setNarrow] = useState<{ projectId: string | null; q: string }>({ projectId: null, q: '' });
  const [hydrated, setHydrated] = useState(false);
  const router = useRouter();
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await fetch(`${DESK}/inbox`).catch(() => null);
    if (r === null || !r.ok) { setPhase('failed'); return; }
    setRequests(((await r.json()) as { requests: RequestCard[] }).requests);
    setPhase('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** A move on the board: saved, written into the list, and the status tiles above (the server's) read again. */
  const move = useCallback(async (id: string, status: RequestStatus): Promise<string | null> => {
    const r = await deskJson<{ request: RequestCard }>(`/requests/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    if (!r.ok) return r.error;
    setRequests((rs) => rs.map((c) => (c.id === id ? r.body.request : c)));
    router.refresh();
    return null;
  }, [router]);

  if (phase === 'failed') {
    return <section className="tsend" data-testid="desk-inbox-failed"><p className="tsend__error" role="alert">The inbox could not be read. This is a failed request, not an empty inbox.</p></section>;
  }
  const card = (c: RequestCard) => <TailorRequestCard key={c.id} card={c} href={`/tailor/requests/${c.id}`} showVendor={false} />;
  const filter: RequestFilter = { status, ...narrow };
  const shown = requests.filter((c) => matchesFilter(c, filter));
  if (view === 'orders') {
    return (
      <RequestBoard requests={requests} ready={phase === 'ready'} prefix="desk" hrefOf={(c) => `/tailor/requests/${c.id}`}
        showVendor={false} move={move} />
    );
  }
  return (
    <div className="desk__inbox" data-testid="desk-inbox" data-phase={phase}>
      <div className="desk__gen-row">
        <button type="button" className="button" disabled={!hydrated} aria-expanded={adding} data-testid="desk-job-add"
          onClick={() => setAdding((v) => !v)}>+ Add a job manually</button>
        <span className="tsend__hint">For a job a production here asked for outside a request — it goes on your board with the rest.</span>
      </div>
      {adding ? <ManualJob onDone={() => { setAdding(false); void load(); }} /> : null}
      {phase === 'ready' ? (
        <RequestsComingUp requests={requests} hrefOf={(c) => `/tailor/requests/${c.id}`} showVendor={false}
          partialOf={requests.length >= INBOX_CAP ? requests.length : null} />
      ) : null}
      {phase === 'ready' && requests.length > 0 ? (
        <RequestFilterBar requests={requests} shown={shown.length} filter={filter} placeholder="Search subject, production, who sent it, messages…"
          onChange={(f) => setNarrow({ projectId: f.projectId, q: f.q })} clearStatus={() => router.push('/tailor')} />
      ) : null}
      {phase === 'ready' && requests.length === 0 ? (
        <div className="tsend__empty" data-testid="desk-inbox-empty">
          <b>Inbox is empty</b>
          <p>Requests appear when a designer sends you a look.</p>
        </div>
      ) : phase === 'ready' && shown.length === 0 ? (
        <div className="tsend__empty" data-testid="desk-no-match">
          <b>Nothing here matches</b>
          <p>No request on your desk has {status === null ? 'these words or this production' : `the status “${STATUS_LABEL[status]}” with these words or this production`}.</p>
        </div>
      ) : (
        <div className="trq__grid">{shown.map(card)}</div>
      )}
    </div>
  );
}
