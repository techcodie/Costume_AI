'use client';

/**
 * INVENTORY (design 10270–10325; Designer Home's master inventory, 6655–6691).
 *
 * Category tabs with real counts; four-column cards — the image or a line
 * drawing, the status pill, the name, the note, "Received <n> · On hand <n>".
 * The pill (In stock / Low / Out) is the API's, computed from on-hand and the
 * reorder level on every read; nothing here decides it.
 *
 * The restock line names every low and out item, and its action pre-fills a
 * material request (on a tailor) or a purchase order (Designer Home).
 *
 * Two layouts. `board` (the default, a workshop's Inventory tab) is the panel
 * above. `p36` is the designer's Inventory as preview36 draws `dw-inventory`
 * (design 8252–8290): "Master Inventory" with its count, the category tabs
 * with their icons and counts, cards with the status on the picture and the
 * place and quantity under a dashed rule, and "⚠ Restock needed" after them.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { addedBy, downloadCsv } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';
import { LineArt } from './LineArt';
import { TitleHead } from './TitleHead';

export interface InventoryItem {
  id: string; name: string; category: string; unit: string; onHand: number; received: number | null;
  reorderLevel: number | null; stockStatus: 'in_stock' | 'low' | 'out'; vendorId: string | null; vendorName: string | null;
  locationNote: string | null; imageUrl: string | null; note: string | null; createdAt: string; createdBy: string;
}

const CATEGORIES = ['fabric', 'garment', 'trim', 'button', 'embroidery', 'accessory', 'footwear', 'prop', 'jewellery', 'other'] as const;
const UNITS = ['m', 'pc', 'pk', 'spool', 'set', 'kg'] as const;
const STATUS_LABEL = { in_stock: 'In stock', low: 'Low', out: 'Out' } as const;
const DRAWING: Record<string, string> = { fabric: 'document', garment: 'coat', footwear: 'garment', jewellery: 'pin' };

/* preview36's tabs (`inv-master-tabs`), in its order, with its icons and plural names; "Other" only when something is in it. */
const P36_TABS: readonly (readonly [string, string, string])[] = [
  ['fabric', '🧵', 'Fabrics'], ['garment', '👗', 'Garments'], ['trim', '🎀', 'Trims'], ['button', '🔘', 'Buttons'],
  ['embroidery', '✨', 'Embroidery'], ['accessory', '👜', 'Accessories'], ['footwear', '👞', 'Footwear'], ['prop', '🎁', 'Props'],
  ['jewellery', '💍', 'Jewellery'], ['other', '▫', 'Other'],
];
/* preview36's words on the picture. */
const P36_STATUS = { in_stock: 'In Stock', low: 'Low Stock', out: 'Out' } as const;

export function InventoryBoard({ vendorId = null, restockBase, testid = 'inventory', layout = 'board' }: {
  vendorId?: string | null;
  /** Where "Request restock" goes; the low and out items' names ride along as `?restock=`. */
  restockBase: string;
  testid?: string;
  /** `p36`: the designer's Master Inventory as preview36 draws it (see above). The default keeps the board. */
  layout?: 'board' | 'p36';
}): React.ReactElement {
  const [items, setItems] = useState<InventoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [category, setCategory] = useState('all');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', category: 'fabric', unit: 'm', onHand: '', reorderLevel: '', note: '' });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await fetch(vendorId === null ? '/api/inventory' : `/api/inventory?vendorId=${vendorId}`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setItems(((await r.json()) as { items: InventoryItem[] }).items);
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => {
    const out: Record<string, number> = { all: items?.length ?? 0 };
    for (const c of CATEGORIES) out[c] = (items ?? []).filter((i) => i.category === c).length;
    return out;
  }, [items]);
  const shown = (items ?? []).filter((i) => category === 'all' || i.category === category);
  const needing = (items ?? []).filter((i) => i.stockStatus !== 'in_stock');

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.name.trim() === '') { setError('Give the item a name.'); return; }
    const onHand = form.onHand.trim() === '' ? 0 : Number(form.onHand);
    if (!(onHand >= 0)) { setError('On hand must be a number, 0 or more.'); return; }
    const payload: Record<string, unknown> = {
      name: form.name.trim(), category: form.category, unit: form.unit, onHand, vendorId,
      reorderLevel: form.reorderLevel.trim() === '' ? null : Number(form.reorderLevel),
      note: form.note.trim() === '' ? null : form.note.trim(),
    };
    if (file !== null) {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { setError(up.error); return; }
      payload['sha256'] = up.sha256;
      payload['mediaType'] = up.mediaType;
    }
    const r = await fetch('/api/inventory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    setForm({ name: '', category: 'fabric', unit: 'm', onHand: '', reorderLevel: '', note: '' });
    setFile(null); setAdding(false);
    await load();
  };

  const p36 = layout === 'p36';
  const exportButton = (
    <button type="button" className="button button--ghost button--sm" disabled={shown.length === 0} data-testid={`${testid}-export`}
      onClick={() => downloadCsv('inventory.csv', ['Name', 'Category', 'Unit', 'On hand', 'Received', 'Reorder level', 'Status', 'Location'],
        shown.map((i) => [i.name, i.category, i.unit, i.onHand, i.received, i.reorderLevel, STATUS_LABEL[i.stockStatus], i.vendorName ?? i.locationNote]))}>
      {p36 ? '⇩ Export' : 'Export CSV'}
    </button>
  );
  const addButton = (
    <button type="button" className={`button button--sm${p36 ? ' button--primary' : ''}`} data-testid={`${testid}-add`} disabled={!hydrated}
      onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : p36 ? '+ Add Item' : '+ Add item'}</button>
  );
  const formEl = adding ? (
        <form className="libgrid__form" onSubmit={(e) => { void add(e); }} data-testid={`${testid}-form`}>
          <label className="libgrid__field"><span className="phx__label">Name</span>
            <input className="phx__input" value={form.name} maxLength={120} data-testid={`${testid}-name`}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Category</span>
            <select className="pid__select" value={form.category} data-testid={`${testid}-category`}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select></label>
          <label className="libgrid__field"><span className="phx__label">Unit</span>
            <select className="pid__select" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}>
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select></label>
          <label className="libgrid__field"><span className="phx__label">On hand</span>
            <input className="phx__input" inputMode="decimal" value={form.onHand} data-testid={`${testid}-onhand`}
              onChange={(e) => setForm((f) => ({ ...f, onHand: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Reorder at (optional)</span>
            <input className="phx__input" inputMode="decimal" value={form.reorderLevel} data-testid={`${testid}-reorder`}
              onChange={(e) => setForm((f) => ({ ...f, reorderLevel: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Note (optional)</span>
            <input className="phx__input" value={form.note} maxLength={1000} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Image (optional)</span>
            <input type="file" accept={IMAGE_TYPES.join(',')} disabled={!hydrated} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <button type="submit" className="button button--sm" data-testid={`${testid}-save`}>Save item</button>
        </form>
  ) : null;
  const messages = (
    <>
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
      {failed ? <p className="tprof__error" role="alert">The inventory could not be read. That is a failed request, not an empty store.</p> : null}
      {items !== null && items.length === 0 ? (
        <div className="libgrid__empty" data-testid={`${testid}-empty`}><LineArt name="document" /><p>Fabric, trims and finished pieces held {vendorId === null ? 'anywhere' : 'at this workshop'} go here.</p></div>
      ) : null}
    </>
  );
  const restockLink = (
    <Link href={`${restockBase}?restock=${encodeURIComponent(needing.map((i) => i.name).join(', '))}`} data-testid={`${testid}-restock-link`}>
      {vendorId === null ? 'Create PO with vendor →' : 'Request restock →'}
    </Link>
  );

  if (p36) {
    return (
      <section className="pvo-inv" data-testid={testid} data-hydrated={hydrated ? 'true' : 'false'}>
        <TitleHead
          title="Master Inventory"
          count={items === null ? null : `${items.length} item${items.length === 1 ? '' : 's'}`}
          line="Every garment, fabric, trim, accessory and prop across all projects."
          aside={<>{exportButton}{addButton}</>}
          testid={`${testid}-head`}
        />
        <div className="pvo-inv__tabs" role="group" aria-label="Category">
          <button type="button" className={`pvo-inv__tab${category === 'all' ? ' is-on' : ''}`} aria-pressed={category === 'all'} data-testid={`${testid}-chip-all`}
            onClick={() => setCategory('all')}>All <span>{counts['all'] ?? 0}</span></button>
          {P36_TABS.filter(([c]) => c !== 'other' || counts[c] !== 0 || category === c).map(([c, icon, label]) => (
            <button key={c} type="button" className={`pvo-inv__tab${category === c ? ' is-on' : ''}`} aria-pressed={category === c} data-testid={`${testid}-chip-${c}`}
              onClick={() => setCategory(c)}>
              <i aria-hidden="true">{icon}</i> {label} <span>{counts[c] ?? 0}</span>
            </button>
          ))}
        </div>
        {formEl}
        {messages}
        <ul className="pvo-inv__grid">
          {shown.map((i) => {
            const about = [i.note, i.received === null ? null : `Received ${i.received} ${i.unit}`].filter((x): x is string => x !== null);
            return (
              <li key={i.id} className="pvo-inv__card" data-testid={`${testid}-item`} data-item={i.id} data-status={i.stockStatus}>
                <div className="pvo-inv__img">
                  {i.imageUrl === null ? <LineArt name={DRAWING[i.category] ?? 'garment'} label={i.name} /> : <img src={i.imageUrl} alt={i.name} />}
                  <span className={`pvo-inv__status is-${i.stockStatus}`}>{P36_STATUS[i.stockStatus]}</span>
                </div>
                <div className="pvo-inv__body">
                  <b>{i.name}</b>
                  <small>{about.length === 0 ? (P36_TABS.find(([c]) => c === i.category)?.[2] ?? i.category) : about.join(' · ')}</small>
                  <div className="pvo-inv__stock">
                    <span>{i.vendorName ?? i.locationNote ?? 'No place recorded'}</span>
                    <b>{i.onHand} {i.unit}</b>
                  </div>
                  <div className="pvo-inv__foot">
                    <span className="tprof__who">{addedBy(i.createdBy, i.createdAt)}</span>
                    <ConfirmAction label="Delete" confirmLabel="Delete item" consequence={`Remove “${i.name}” from inventory? It cannot be undone.`}
                      onConfirm={() => { void fetch(`/api/inventory/${i.id}`, { method: 'DELETE' }).then(load); }}
                      testid={`${testid}-delete-${i.id}`} className="button button--ghost button--small" />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {needing.length === 0 ? null : (
          <p className="pvo-inv__restock" data-testid={`${testid}-restock`}>
            <b>⚠ Restock needed:</b>{' '}
            {needing.map((i) => (i.stockStatus === 'out' ? `${i.name} (out of stock)` : `${i.name} (${i.onHand} ${i.unit} left)`)).join(', ')}.{' '}
            {restockLink}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="tprof__panel" data-testid={testid} data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Inventory {items === null ? null : <span className="tprof__pill">{items.length}</span>}</h3>
        <div className="tlib__actions">
          {exportButton}
          {addButton}
        </div>
      </div>
      <div className="tlib__chips" role="group" aria-label="Category">
        {(['all', ...CATEGORIES] as const).filter((c) => c === 'all' || counts[c] !== 0 || category === c).map((c) => (
          <button key={c} type="button" className="tlib__chip" aria-pressed={category === c} data-testid={`${testid}-chip-${c}`}
            onClick={() => setCategory(c)}>
            {c === 'all' ? 'All' : c[0]?.toUpperCase() + c.slice(1)} <span className="tlib__chip-count">{counts[c] ?? 0}</span>
          </button>
        ))}
      </div>
      {needing.length === 0 ? null : (
        <p className="tinv__restock" data-testid={`${testid}-restock`}>
          {needing.length} need{needing.length === 1 ? 's' : ''} restocking: {needing.map((i) => `${i.name} (${STATUS_LABEL[i.stockStatus].toLowerCase()})`).join(', ')}.{' '}
          {restockLink}
        </p>
      )}
      {formEl}
      {messages}
      <ul className="tinv__grid">
        {shown.map((i) => (
          <li key={i.id} className="tinv__card" data-testid={`${testid}-item`} data-item={i.id} data-status={i.stockStatus}>
            <div className="tpat__preview">
              {i.imageUrl === null ? <LineArt name={DRAWING[i.category] ?? 'garment'} label={i.name} /> : <img src={i.imageUrl} alt={i.name} />}
              <span className={`tinv__pill is-${i.stockStatus}`}>{STATUS_LABEL[i.stockStatus]}</span>
            </div>
            <b className="tpat__name">{i.name}</b>
            {i.note === null ? null : <span className="tpat__meta">{i.note}</span>}
            <span className="tprof__mono">
              {i.received === null ? '' : `Received ${i.received} · `}On hand {i.onHand} {i.unit}
            </span>
            {vendorId === null && i.vendorName !== null ? <span className="tpat__meta">At {i.vendorName}</span> : null}
            <span className="tprof__who">{addedBy(i.createdBy, i.createdAt)}</span>
            <ConfirmAction label="Delete" confirmLabel="Delete item" consequence={`Remove “${i.name}” from inventory? It cannot be undone.`}
              onConfirm={() => { void fetch(`/api/inventory/${i.id}`, { method: 'DELETE' }).then(load); }}
              testid={`${testid}-delete-${i.id}`} className="button button--ghost button--small" />
          </li>
        ))}
      </ul>
    </section>
  );
}
