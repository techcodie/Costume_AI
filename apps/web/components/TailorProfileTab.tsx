'use client';

/**
 * THE PROFILE TAB (design 9815–9856): Workshop details, autosaving; branches as
 * chips; the catalogue of past work; this workshop's orders; your team's reviews.
 *
 * ── AUTOSAVE SENDS THE WHOLE FORM ──
 *
 * `useAutosave` keeps one pending save and a second edit REPLACES the first
 * (CLAUDE.md, "a fix that removes a race"). So every save sends every field as
 * it now stands, from a ref — an edit to the address followed quickly by one to
 * the phone can never lose the address.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  PO_STATUS_LABEL, addedBy, dueText, type TailorVendor,
} from '../lib/tailors';
import { useAutosave } from '../lib/use-autosave';
import { money } from '../lib/money';
import { ConfirmAction } from './ConfirmAction';
import { LibraryGrid } from './LibraryGrid';

/* ── workshop details ─────────────────────────────────────────────────────── */

const DETAIL_FIELDS: readonly { key: keyof Draft; label: string; kind: 'text' | 'textarea' | 'int' | 'url'; max: number }[] = [
  { key: 'tagline', label: 'Tagline', kind: 'text', max: 120 },
  { key: 'masterTailor', label: 'Master tailor', kind: 'text', max: 120 },
  { key: 'teamSize', label: 'Team size', kind: 'int', max: 5 },
  { key: 'foundedYear', label: 'Founded', kind: 'int', max: 4 },
  { key: 'speciality', label: 'Speciality', kind: 'textarea', max: 1000 },
  { key: 'address', label: 'Address', kind: 'textarea', max: 300 },
  { key: 'city', label: 'City', kind: 'text', max: 120 },
  { key: 'phone', label: 'Workshop phone', kind: 'text', max: 60 },
  { key: 'email', label: 'Contact email', kind: 'text', max: 200 },
  { key: 'website', label: 'Website (https://)', kind: 'url', max: 300 },
  { key: 'videoUrl', label: 'Workshop video link (https://)', kind: 'url', max: 300 },
];

interface Draft {
  tagline: string; masterTailor: string; teamSize: string; foundedYear: string; speciality: string;
  address: string; city: string; phone: string; email: string; website: string; videoUrl: string;
}

function draftOf(v: TailorVendor): Draft {
  return {
    tagline: v.tagline ?? '', masterTailor: v.masterTailor ?? '', teamSize: v.teamSize?.toString() ?? '',
    foundedYear: v.foundedYear?.toString() ?? '', speciality: v.speciality ?? '', address: v.address ?? '',
    city: v.city ?? '', phone: v.phone ?? '', email: v.email ?? '', website: v.website ?? '', videoUrl: v.videoUrl ?? '',
  };
}

function WorkshopDetails({ vendor }: { vendor: TailorVendor }): React.ReactElement {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => draftOf(vendor));
  const latest = useRef(draft);
  const [error, setError] = useState<string | null>(null);
  const { state, trigger } = useAutosave<void>();

  const save = useCallback(async (): Promise<void> => {
    const d = latest.current;
    const text = (v: string): string | null => (v.trim() === '' ? null : v.trim());
    const int = (v: string): number | null => (v.trim() === '' ? null : Number(v.trim()));
    const r = await fetch(`/api/vendors/${vendor.id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tagline: text(d.tagline), masterTailor: text(d.masterTailor), teamSize: int(d.teamSize),
        foundedYear: int(d.foundedYear), speciality: text(d.speciality), address: text(d.address),
        city: text(d.city), phone: text(d.phone), email: text(d.email), website: text(d.website),
        videoUrl: text(d.videoUrl),
      }),
    });
    if (!r.ok) {
      const body = await r.json().catch(() => ({})) as { error?: string };
      setError(body.error ?? `Not saved (${r.status}).`);
      throw new Error('refused');
    }
    setError(null);
  }, [vendor.id]);

  const change = (key: keyof Draft, value: string): void => {
    const next = { ...latest.current, [key]: value };
    latest.current = next;
    setDraft(next);
    trigger(save, () => router.refresh());
  };

  return (
    <section className="tprof__panel" data-testid="workshop-details">
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Workshop details</h3>
        <span className="tprof__save" data-testid="workshop-save-state" aria-live="polite">
          {state === 'saving' || state === 'dirty' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Not saved' : ''}
        </span>
      </div>
      <div className="tprof__fields">
        {DETAIL_FIELDS.map((f) => (
          <label key={f.key} className={`tprof__field${f.kind === 'textarea' ? ' is-wide' : ''}`}>
            <span className="phx__label">{f.label}</span>
            {f.kind === 'textarea' ? (
              <textarea className="phx__input" rows={2} maxLength={f.max} value={draft[f.key]}
                data-testid={`workshop-${f.key}`} onChange={(e) => change(f.key, e.target.value)} />
            ) : (
              <input className="phx__input" maxLength={f.max} value={draft[f.key]}
                inputMode={f.kind === 'int' ? 'numeric' : f.kind === 'url' ? 'url' : undefined}
                data-testid={`workshop-${f.key}`} onChange={(e) => change(f.key, e.target.value)} />
            )}
          </label>
        ))}
      </div>
      {error === null ? null : <p className="tprof__error" role="alert" data-testid="workshop-error">{error}</p>}
      <BranchChips vendorId={vendor.id} />
    </section>
  );
}

/* ── branches ─────────────────────────────────────────────────────────────── */

interface Branch { id: string; label: string; address: string | null; createdBy: string; createdAt: string }

function BranchChips({ vendorId }: { vendorId: string }): React.ReactElement {
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tailors/${vendorId}/branches`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setBranches(((await r.json()) as { items: Branch[] }).items);
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (label.trim() === '') { setError('Give the branch a label.'); return; }
    const r = await fetch(`/api/tailors/${vendorId}/branches`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: label.trim(), address: address.trim() === '' ? null : address.trim() }),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    setLabel(''); setAddress(''); setAdding(false); setError(null);
    await load();
  };

  return (
    <div className="tprof__branches" data-testid="branches">
      <span className="phx__label">Branches</span>
      {failed ? <p className="tprof__error" role="alert">The branches could not be read.</p> : null}
      <div className="tprof__chips">
        {(branches ?? []).map((b) => (
          <span key={b.id} className="tprof__chip" data-testid="branch" data-branch={b.id}>
            {b.label}{b.address === null ? '' : ` · ${b.address}`}
            <ConfirmAction label="×" confirmLabel="Remove branch" consequence={`Remove the ${b.label} branch?`}
              onConfirm={() => { void fetch(`/api/vendor-branches/${b.id}`, { method: 'DELETE' }).then(load); }}
              testid={`branch-remove-${b.id}`} className="tprof__chip-x" />
          </span>
        ))}
        {branches !== null && branches.length === 0 ? <span className="tprof__muted">None recorded.</span> : null}
        <button type="button" className="tprof__chip is-add" data-testid="branch-add" onClick={() => setAdding((v) => !v)}>
          + Add branch
        </button>
      </div>
      {adding ? (
        <form className="tprof__inline" onSubmit={(e) => { void add(e); }}>
          <input className="phx__input" placeholder="Label, e.g. North yard" value={label} maxLength={80}
            data-testid="branch-label" onChange={(e) => setLabel(e.target.value)} aria-label="Branch label" />
          <input className="phx__input" placeholder="Address (optional)" value={address} maxLength={300}
            data-testid="branch-address" onChange={(e) => setAddress(e.target.value)} aria-label="Branch address" />
          <button type="submit" className="button button--sm" data-testid="branch-save">Add</button>
        </form>
      ) : null}
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
    </div>
  );
}

/* ── orders ───────────────────────────────────────────────────────────────── */

interface OrderLine { id: string; description: string; quantity: number; unit: string; rateMinor: number; amountMinor: number }
interface Order {
  id: string; reference: string; projectId: string; projectTitle: string; title: string; status: string;
  orderedOn: string; dueOn: string | null; deliveredOn: string | null; dueInDays: number | null;
  currency: string; totalMinor: number; lines: OrderLine[]; characterName: string | null;
  createdBy: string; createdAt: string;
}

const NEXT_STATUS: Record<string, string | null> = {
  draft: 'sent', sent: 'accepted', accepted: 'in_progress', in_progress: 'ready', ready: 'delivered',
  delivered: null, cancelled: null,
};

function VendorOrders({ vendorId, projectId }: { vendorId: string; projectId: string }): React.ReactElement {
  const params = useSearchParams();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(params.get('order') === 'new');
  const [form, setForm] = useState({ title: '', orderedOn: new Date().toISOString().slice(0, 10), dueOn: '', currency: 'INR',
    description: '', quantity: '1', unit: 'pc', rate: '' });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tailors/${vendorId}/purchase-orders`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setOrders(((await r.json()) as { orders: Order[] }).orders);
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const create = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.title.trim() === '') { setError('Give the order a title.'); return; }
    const lines = form.description.trim() === '' ? [] : [{
      description: form.description.trim(), quantity: Number(form.quantity), unit: form.unit,
      rateMinor: Math.round(Number(form.rate === '' ? '0' : form.rate) * 100),
    }];
    const r = await fetch('/api/project-purchase-orders', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vendorId, title: form.title.trim(), orderedOn: form.orderedOn,
        dueOn: form.dueOn === '' ? null : form.dueOn, currency: form.currency, lines }),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    setForm((f) => ({ ...f, title: '', description: '', rate: '', dueOn: '' }));
    setOpen(false);
    await load();
  };

  const move = async (o: Order, status: string): Promise<void> => {
    const r = await fetch(`/api/purchase-orders/${o.id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }),
    });
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not changed.');
    await load();
  };

  return (
    <section className="tprof__panel" id="orders" data-testid="vendor-orders">
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Orders {orders === null ? null : <span className="tprof__pill">{orders.length}</span>}</h3>
        <button type="button" className="button button--sm" data-testid="order-new" onClick={() => setOpen((v) => !v)}>
          {open ? 'Close' : '+ New Order'}
        </button>
      </div>
      {open ? (
        <form className="tprof__order-form" onSubmit={(e) => { void create(e); }} data-testid="order-form">
          <label className="tprof__field is-wide"><span className="phx__label">Title</span>
            <input className="phx__input" value={form.title} maxLength={200} data-testid="order-title"
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></label>
          <label className="tprof__field"><span className="phx__label">Ordered on</span>
            <input type="date" className="phx__input" value={form.orderedOn} data-testid="order-ordered"
              onChange={(e) => setForm((f) => ({ ...f, orderedOn: e.target.value }))} /></label>
          <label className="tprof__field"><span className="phx__label">Due on (optional)</span>
            <input type="date" className="phx__input" value={form.dueOn} data-testid="order-due"
              onChange={(e) => setForm((f) => ({ ...f, dueOn: e.target.value }))} /></label>
          <label className="tprof__field"><span className="phx__label">Currency</span>
            <input className="phx__input" value={form.currency} maxLength={3} data-testid="order-currency"
              onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} /></label>
          <label className="tprof__field is-wide"><span className="phx__label">First line (optional)</span>
            <input className="phx__input" placeholder="What, e.g. Wool, charcoal" value={form.description} maxLength={200}
              data-testid="order-line-description" onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></label>
          <label className="tprof__field"><span className="phx__label">Quantity</span>
            <input className="phx__input" inputMode="decimal" value={form.quantity} data-testid="order-line-quantity"
              onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></label>
          <label className="tprof__field"><span className="phx__label">Unit</span>
            <select className="pid__select" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}>
              {['m', 'pc', 'set', 'pair', 'lot', 'kg', 'hr'].map((u) => <option key={u} value={u}>{u}</option>)}
            </select></label>
          <label className="tprof__field"><span className="phx__label">Rate per unit</span>
            <input className="phx__input" inputMode="decimal" value={form.rate} data-testid="order-line-rate"
              onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))} /></label>
          <button type="submit" className="button button--sm" data-testid="order-save">Create order</button>
        </form>
      ) : null}
      {error === null ? null : <p className="tprof__error" role="alert" data-testid="order-error">{error}</p>}
      {failed ? <p className="tprof__error" role="alert">The orders could not be read. That is a failed request, not an empty list.</p> : null}
      {orders !== null && orders.length === 0 ? (
        <p className="tprof__muted" data-testid="orders-empty">No orders to this workshop yet. + New Order records the first.</p>
      ) : null}
      <ul className="tprof__orders">
        {(orders ?? []).map((o) => {
          const next = NEXT_STATUS[o.status] ?? null;
          const due = dueText(o.dueInDays);
          const here = o.projectId === projectId;
          return (
            <li key={o.id} className="tprof__order" data-testid="order" data-order={o.id} data-status={o.status}>
              <div className="tprof__order-main">
                <b>{o.title}</b>
                <span className="tprof__mono">{o.reference}</span>
                <span className={`tprof__status is-${o.status}`} data-testid="order-status">{PO_STATUS_LABEL[o.status] ?? o.status}</span>
                {due === null ? null : <span className={`tprof__due${(o.dueInDays ?? 0) < 0 ? ' is-late' : ''}`}>{due}</span>}
              </div>
              <div className="tprof__order-meta">
                <span className="tprof__mono">{money(o.totalMinor, o.currency)}</span>
                <span>{o.projectTitle}{o.characterName === null ? '' : ` · ${o.characterName}`}</span>
                <span className="tprof__who">{addedBy(o.createdBy, o.createdAt)}</span>
              </div>
              {here && next !== null ? (
                <div className="tprof__order-actions">
                  <button type="button" className="button button--ghost button--small" data-testid={`order-advance-${o.id}`}
                    onClick={() => { void move(o, next); }}>
                    Mark {PO_STATUS_LABEL[next]?.toLowerCase()}
                  </button>
                  <button type="button" className="button button--ghost button--small" data-testid={`order-cancel-${o.id}`}
                    onClick={() => { void move(o, 'cancelled'); }}>
                    Cancel order
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ── reviews ──────────────────────────────────────────────────────────────── */

interface Review { id: string; rating: number; comment: string | null; author: string; mine: boolean; updatedAt: string }

function VendorReviews({ vendorId }: { vendorId: string }): React.ReactElement {
  const router = useRouter();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [rating, setRating] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tailors/${vendorId}/reviews`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    const list = ((await r.json()) as { reviews: Review[] }).reviews;
    setReviews(list);
    const mine = list.find((x) => x.mine);
    if (mine !== undefined) { setRating(String(mine.rating)); setComment(mine.comment ?? ''); }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (rating === '') { setError('Choose a rating from 1 to 5.'); return; }
    const r = await fetch(`/api/tailors/${vendorId}/reviews/mine`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rating: Number(rating), comment: comment.trim() === '' ? null : comment.trim() }),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    setError(null);
    await load();
    router.refresh();
  };

  const mine = (reviews ?? []).some((x) => x.mine);
  return (
    <section className="tprof__panel" data-testid="vendor-reviews">
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Your team&rsquo;s reviews {reviews === null ? null : <span className="tprof__pill">{reviews.length}</span>}</h3>
      </div>
      <p className="tprof__muted">Written by members of this organisation, one each. The rating above is their average — no one else&rsquo;s.</p>
      <form className="tprof__inline" onSubmit={(e) => { void save(e); }} data-testid="review-form">
        <label className="visually-hidden" htmlFor="review-rating">Your rating</label>
        <select id="review-rating" className="pid__select" value={rating} data-testid="review-rating" onChange={(e) => setRating(e.target.value)}>
          <option value="">Your rating…</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)} {n}</option>)}
        </select>
        <label className="visually-hidden" htmlFor="review-comment">Your comment</label>
        <input id="review-comment" className="phx__input" placeholder="What was it like to work with them? (optional)"
          value={comment} maxLength={1000} data-testid="review-comment" onChange={(e) => setComment(e.target.value)} />
        <button type="submit" className="button button--sm" data-testid="review-save">{mine ? 'Update your review' : '+ Add review'}</button>
      </form>
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
      {failed ? <p className="tprof__error" role="alert">The reviews could not be read.</p> : null}
      {reviews !== null && reviews.length === 0 ? <p className="tprof__muted" data-testid="reviews-empty">No reviews yet.</p> : null}
      <ul className="tprof__reviews">
        {(reviews ?? []).map((r) => (
          <li key={r.id} className="tprof__review" data-testid="review" data-review={r.id}>
            <span className="tprof__mono">{'★'.repeat(r.rating)}<span className="visually-hidden">{r.rating} of 5</span></span>
            {r.comment === null ? null : <p>{r.comment}</p>}
            <span className="tprof__who">{addedBy(r.author, r.updatedAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── the tab ──────────────────────────────────────────────────────────────── */

export function TailorProfileTab({ vendor, projectId }: { vendor: TailorVendor; projectId: string }): React.ReactElement {
  return (
    <div className="tprof__profile">
      <div className="tprof__two">
        <WorkshopDetails vendor={vendor} />
        <section className="tprof__panel" data-testid="catalogue">
          <div className="tprof__panel-head"><h3 className="tprof__panel-title">Catalogue · Past work</h3></div>
          <p className="tprof__muted">Garments this workshop has produced — used as reference when assigning new work.</p>
          <LibraryGrid
            listUrl={`/api/tailors/${vendor.id}/work`} itemBase="/api/library-items"
            noun="piece" image layout="grid" limit={8} testid="catalogue-grid" exportName="catalogue.csv"
            empty={{ line: 'Pieces this workshop has made go here, with a photo of each.', lineArt: 'coat' }}
            fields={[
              { key: 'title', label: 'Title', kind: 'text', required: true, max: 120 },
              { key: 'category', label: 'Category', kind: 'text', max: 60 },
              { key: 'year', label: 'Year', kind: 'int' },
            ]}
            metaKeys={['category', 'year']}
          />
        </section>
      </div>
      <VendorOrders vendorId={vendor.id} projectId={projectId} />
      <VendorReviews vendorId={vendor.id} />
    </div>
  );
}
