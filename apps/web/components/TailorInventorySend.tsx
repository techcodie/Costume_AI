'use client';

/**
 * THE INVENTORY TAB (preview25 `tpInv`, design line 16237; Update 3, Prompt
 * 3b): what we hold, and what we're sending to this workshop.
 *
 * One table, three states (0113): an item we hold is earmarked for the
 * workshop ("Move to sending →"), then sent with the rest ("Send to … →"),
 * after which it is held at the workshop and says when it went. A sent item
 * stays sent; only an earmark that has not gone can be taken back.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { dayText } from '../lib/tailor-requests';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';
import { hrefFor } from '../lib/entities';

interface Item {
  id: string; name: string; category: string; unit: string; onHand: number; note: string | null; imageUrl: string | null;
  dispatchVendorId: string | null; dispatchedAt: string | null;
}
type Phase = 'loading' | 'ready' | 'failed';

const CATEGORIES = ['fabric', 'garment', 'trim', 'button', 'embroidery', 'accessory', 'footwear', 'prop', 'jewellery', 'other'] as const;
const UNITS = ['m', 'pc', 'pk', 'spool', 'set', 'kg'] as const;
const cap = (s: string): string => `${s[0]?.toUpperCase() ?? ''}${s.slice(1)}`;
const EMPTY = { name: '', category: 'fabric', unit: 'm', quantity: '', note: '', list: 'have' as 'have' | 'send' };

export function TailorInventorySend({ vendorId, vendorName }: { vendorId: string; vendorName: string }): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [have, setHave] = useState<Item[]>([]);
  const [sending, setSending] = useState<Item[]>([]);
  const [tab, setTab] = useState<'have' | 'send'>('have');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const [h, s] = await Promise.all([
      fetch('/api/inventory?list=have').catch(() => null),
      fetch(`/api/inventory?dispatchVendorId=${vendorId}`).catch(() => null),
    ]);
    if (h === null || !h.ok || s === null || !s.ok) { setPhase('failed'); return; }
    setHave(((await h.json()) as { items: Item[] }).items);
    setSending(((await s.json()) as { items: Item[] }).items);
    setPhase('ready');
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const act = async (url: string, init: RequestInit): Promise<void> => {
    setError(null);
    const r = await fetch(url, init);
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not changed (${r.status}).`);
    await load();
  };

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.name.trim() === '') { setError('Name is required.'); return; }
    const qty = form.quantity.trim() === '' ? 0 : Number(form.quantity.trim());
    if (!Number.isFinite(qty) || qty < 0) { setError('The quantity is a number, 0 or more.'); return; }
    setBusy(true);
    try {
      let up: { sha256: string; mediaType: string } | null = null;
      if (image !== null) {
        const u = await uploadFile(image, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in u) { setError(u.error); return; }
        up = u;
      }
      const r = await fetch('/api/inventory', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(), category: form.category, unit: form.unit, onHand: qty,
          ...(form.note.trim() === '' ? {} : { note: form.note.trim() }),
          ...(form.list === 'send' ? { dispatchVendorId: vendorId } : {}),
          ...(up === null ? {} : up),
        }),
      });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not saved (${r.status}).`); return; }
      setTab(form.list);
      setForm(EMPTY); setImage(null); setAdding(false);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const send = async (): Promise<void> => {
    setBusy(true); setError(null); setDone(null);
    try {
      const r = await fetch(`/api/tailors/${vendorId}/inventory-sends`, { method: 'POST' });
      const body = await r.json().catch(() => ({})) as { requestId?: string; error?: string };
      if (!r.ok || body.requestId === undefined) { setError(body.error ?? `Not sent (${r.status}).`); return; }
      setDone(body.requestId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="inv-failed"><p className="tsend__error" role="alert">The inventory could not be read. This is a failed request, not an empty store.</p></section>;
  }
  const list = tab === 'have' ? have : sending;
  const waiting = sending.filter((i) => i.dispatchedAt === null).length;
  return (
    <section className="tsend" data-testid="inv" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">Inventory</h3>
          <p className="tsend__lede">What we hold, and what we&rsquo;re sending to {vendorName}&rsquo;s workshop.</p>
        </div>
        <div className="tsend__actions">
          <button type="button" className="button" disabled={!hydrated} aria-expanded={adding} data-testid="inv-add"
            onClick={() => setAdding((v) => !v)}>+ Add inventory</button>
        </div>
      </div>
      {adding ? (
        <form className="tsend__form" onSubmit={(e) => { void add(e); }} data-testid="inv-form">
          <div className="tsend__grid">
            <label className="tsend__field"><span className="tsend__label">Name</span>
              <input className="phx__input" value={form.name} maxLength={120} placeholder="e.g. Brass buttons 24 mm" data-testid="inv-name"
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
            <label className="tsend__field"><span className="tsend__label">Category</span>
              <select className="phx__input" value={form.category} data-testid="inv-category" onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}
              </select></label>
            <label className="tsend__field"><span className="tsend__label">Quantity</span>
              <input className="phx__input" value={form.quantity} inputMode="decimal" placeholder="e.g. 120" data-testid="inv-qty"
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></label>
            <label className="tsend__field"><span className="tsend__label">Unit</span>
              <select className="phx__input" value={form.unit} data-testid="inv-unit" onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select></label>
            <label className="tsend__field is-wide"><span className="tsend__label">Notes</span>
              <input className="phx__input" value={form.note} maxLength={1000} placeholder="Colour, size, lot number" data-testid="inv-note"
                onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} /></label>
            <label className="tsend__field"><span className="tsend__label">Image</span>
              <input type="file" accept={IMAGE_TYPES.join(',')} data-testid="inv-image" onChange={(e) => setImage(e.target.files?.[0] ?? null)} /></label>
            <label className="tsend__field"><span className="tsend__label">Add to</span>
              <select className="phx__input" value={form.list} data-testid="inv-list"
                onChange={(e) => setForm((f) => ({ ...f, list: e.target.value === 'send' ? 'send' : 'have' }))}>
                <option value="have">Inventory we have</option>
                <option value="send">Inventory we&rsquo;re sending</option>
              </select></label>
          </div>
          <div className="tsend__foot">
            <button type="button" className="button button--ghost" onClick={() => setAdding(false)}>Cancel</button>
            <button type="submit" className="button" disabled={busy} data-testid="inv-save">{busy ? 'Saving…' : 'Update inventory'}</button>
          </div>
        </form>
      ) : null}
      <div className="tsend__subtabs" role="tablist" aria-label="Lists">
        {([['have', 'Inventory we have', have.length], ['send', 'Inventory we’re sending', sending.length]] as const).map(([k, l, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tsend__subtab${tab === k ? ' is-on' : ''}`}
            data-testid={`inv-tab-${k}`} onClick={() => setTab(k)}>
            {l} <span className="tsend__n" data-testid={`inv-count-${k}`}>{n}</span>
          </button>
        ))}
      </div>
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="inv-error">{error}</p>}
      {done === null ? null : <p className="tsend__done" role="status" data-testid="inv-sent">Sent. <Link href={hrefFor('tailor-request', done)}>Open the request</Link></p>}
      {phase === 'ready' && list.length === 0 ? (
        <p className="tsend__empty" data-testid="inv-empty">Nothing here yet — use &ldquo;Add inventory&rdquo;.</p>
      ) : (
        <div className="tstock__grid">
          {list.map((i) => (
            <article key={i.id} className="tstock__card" data-testid="inv-card" data-item={i.id}>
              {i.imageUrl === null ? null : <div className="tstock__img" style={{ backgroundImage: `url("${i.imageUrl}")` }} role="img" aria-label={i.name} />}
              <div className="tstock__badges">
                <span className="tsend__badge">{cap(i.category)}</span>
                {i.dispatchedAt === null ? null : <span className="tsend__badge is-ok" data-testid="inv-sent-badge">Sent {dayText(i.dispatchedAt)}</span>}
              </div>
              <h4 className="tstock__name">{i.name}</h4>
              <p className="tstock__qty">{i.onHand} {i.unit}{i.note === null ? '' : ` · ${i.note}`}</p>
              <div className="tstock__acts">
                {tab === 'have' ? (
                  <>
                    <button type="button" className="button button--ghost button--sm" data-testid="inv-move"
                      onClick={() => { void act(`/api/inventory/${i.id}/dispatch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ vendorId }) }); }}>
                      Move to sending →
                    </button>
                    <ConfirmAction label="Remove" confirmLabel="Delete item" consequence={`Delete “${i.name}” from your inventory? It cannot be undone.`}
                      onConfirm={() => { void act(`/api/inventory/${i.id}`, { method: 'DELETE' }); }} testid={`inv-remove-${i.id}`}
                      className="button button--ghost button--sm" />
                  </>
                ) : i.dispatchedAt === null ? (
                  <button type="button" className="button button--ghost button--sm" data-testid="inv-unmove"
                    onClick={() => { void act(`/api/inventory/${i.id}/undispatch`, { method: 'POST' }); }}>
                    Remove
                  </button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
      {tab === 'send' && waiting > 0 ? (
        <div className="tsend__foot">
          <button type="button" className="button" disabled={busy} data-testid="inv-send" onClick={() => { void send(); }}>
            {busy ? 'Sending…' : `Send to ${vendorName} →`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
