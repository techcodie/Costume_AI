'use client';

/**
 * SIR'S 7 DECEMBER INVENTORY ("Inventory · CostumeAI Studio"), on the stored
 * catalogue.
 *
 * His markup and his words, his class names under the `oin-` prefix
 * (app/studio-oin.css is his stylesheet, copied). What his app kept in the
 * browser is the API's here (/api/catalogue, 0176): a cell typed is saved to
 * its row, a column renamed, moved, added or deleted is saved to the sheet's
 * layout, the lock is the server's, Import CSV is checked line by line by the
 * server, Export Excel writes a real .xlsx of the stored rows.
 *
 * ── WHAT IS NOT HIS ──
 *
 * His sample products, suppliers and locations are not shown: the rows are
 * the studio's, and an empty sheet says so. His location chips are the
 * locations the studio's products already name, plus one typed. No rate of GST
 * is pre-chosen (his form chose 5%): the select starts empty. When the sheet
 * is locked, "+ Add Product" and "Import CSV" are dimmed as "+ Add row" is,
 * because the server refuses them too.
 *
 * ── EDITS ARE NEVER DROPPED ──
 *
 * A row's pending cells are gathered and saved together, a short pause after
 * the last keystroke and at once when the cell is left. A second cell typed
 * before the first saves joins it; it never replaces it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  GROUPS, GST_SLABS, KEY_FIELD, cell, exportRows, groups, inr0, isBuiltin, low, priceMinor, stats, units, visible,
  type GroupKey, type Product, type SheetColumn, type SheetRead,
} from '../../lib/catalogue';
import { uploadFile } from '../../lib/files';
import { moneyOf, toMinor, toNumber } from '../../lib/ledger-math';
import { send } from '../../lib/ops-fetch';
import { XLSX_TYPE, download, workbook } from '../../lib/xlsx';

type Tab = 'add' | 'catalogue' | GroupKey;
const TABS: [Tab, string][] = [['add', 'Add Single Product'], ['catalogue', 'Catalogue Management'], ['loc', 'Inventory by Admin'],
  ['supplier', 'Inventory by Supplier'], ['brand', 'Brand-wise'], ['cat', 'Category-wise'], ['name', 'Product-wise']];
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free size'];
const VIEWS: [string, string][] = [['front', 'Front'], ['back', 'Back'], ['side', 'Side view'], ['care', 'Wash care label'], ['other', 'Other']];
const MAX_IMAGE = 5 * 1048576;

/** His class names, under the copy's prefix. */
const c = (...names: (string | false | null | undefined)[]): string => names.filter((n): n is string => typeof n === 'string' && n !== '').map((n) => `oin-${n}`).join(' ');

type Modal =
  | { kind: 'delcol'; key: string; label: string }
  | { kind: 'addcol' }
  | { kind: 'refused'; title: string; lines: { line: number; reason: string }[] };

interface Fx { name: string; cat: string; brand: string; color: string; sku: string; hsn: string; desc: string; qty: string; moq: string; supplier: string; pb: string; gst: string }
const BLANK_FX: Fx = { name: '', cat: '', brand: '', color: '', sku: '', hsn: '', desc: '', qty: '', moq: '', supplier: '', pb: '', gst: '' };

const fieldOf = (key: string): string | null => (isBuiltin(key) ? KEY_FIELD[key] : null);

export function InventoryApp({ initial }: { initial: SheetRead }): React.ReactElement {
  const [data, setData] = useState<SheetRead>(initial);
  const [tab, setTab] = useState<Tab>('catalogue');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [stock, setStock] = useState<'all' | 'low' | 'ok'>('all');
  const [drill, setDrill] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const [busy, setBusy] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const say = useCallback((t: string, long = false) => {
    setToast(t);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), long ? 4200 : 2200);
  }, []);
  const readOnly = data.sheet.locked || !data.canWrite;

  const reload = useCallback(async (): Promise<void> => {
    const r = await send<SheetRead>('GET', '/api/catalogue');
    if (r.ok) setData(r.body);
    else say(r.error, true);
  }, [say]);

  /** A refusal from the server: its sentence, and the sheet as it now stands when the lock was the reason. */
  const refused = useCallback((r: { status: number; error: string }) => {
    say(r.error, true);
    if (r.status === 423 || r.status === 409) void reload();
  }, [reload, say]);

  /* ── the cells: drafts while typing, saved by row ── */
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const pending = useRef(new Map<string, Set<string>>());
  const timers = useRef(new Map<string, number>());
  const layoutRef = useRef(data.columns);
  layoutRef.current = data.columns;

  const flush = useCallback(async (rowId: string): Promise<void> => {
    const t = timers.current.get(rowId);
    if (t !== undefined) { window.clearTimeout(t); timers.current.delete(rowId); }
    const keys = pending.current.get(rowId);
    if (keys === undefined || keys.size === 0) return;
    pending.current.delete(rowId);
    const body: Record<string, unknown> = {};
    const extra: Record<string, unknown> = {};
    const sent: Record<string, string> = {};
    for (const key of keys) {
      const text = draftsRef.current[rowId]?.[key];
      if (text === undefined) continue;
      const col = layoutRef.current.find((x) => x.key === key);
      if (col === undefined) continue;
      let value: string | number | null = text.trim() === '' ? null : text;
      if (col.kind === 'n') {
        const parsed = key === 'pb' ? (text.trim() === '' ? null : toMinor(text)) : toNumber(text);
        if (parsed !== null && Number.isNaN(parsed)) { say(`${col.label} must be a number`); continue; }
        value = parsed;
      }
      sent[key] = text;
      const field = fieldOf(key);
      if (field !== null) body[field] = value; else extra[key] = value;
    }
    if (Object.keys(extra).length > 0) body['extra'] = extra;
    if (Object.keys(body).length === 0) return;
    const r = await send<{ product: Product }>('PATCH', `/api/catalogue/products/${encodeURIComponent(rowId)}`, body);
    if (r.ok) setData((d) => ({ ...d, products: d.products.map((p) => (p.id === rowId ? r.body.product : p)) }));
    else refused(r);
    // A cell typed again while this was in flight keeps its newer text, and saves next.
    setDrafts((d) => {
      const row = { ...(d[rowId] ?? {}) };
      for (const [k, v] of Object.entries(sent)) if (row[k] === v) delete row[k];
      return { ...d, [rowId]: row };
    });
  }, [refused, say]);

  const edit = (rowId: string, key: string, text: string): void => {
    setDrafts((d) => ({ ...d, [rowId]: { ...(d[rowId] ?? {}), [key]: text } }));
    const keys = pending.current.get(rowId) ?? new Set<string>();
    keys.add(key);
    pending.current.set(rowId, keys);
    const t = timers.current.get(rowId);
    if (t !== undefined) window.clearTimeout(t);
    timers.current.set(rowId, window.setTimeout(() => { void flush(rowId); }, 700));
  };

  useEffect(() => () => { for (const t of timers.current.values()) window.clearTimeout(t); }, []);

  /* ── column names ── */
  const [labels, setLabels] = useState<Record<string, string>>({});
  const rename = async (key: string): Promise<void> => {
    const typed = labels[key];
    if (typed === undefined) return;
    const col = data.columns.find((x) => x.key === key);
    const clear = (): void => setLabels((l) => { const n = { ...l }; delete n[key]; return n; });
    if (col === undefined || typed.trim() === col.label) { clear(); return; }
    if (typed.trim() === '') { say('A column needs a name'); clear(); return; }
    const r = await send<{ columns: SheetColumn[] }>('PATCH', `/api/catalogue/columns/${encodeURIComponent(key)}`, { label: typed.trim() });
    if (r.ok) setData((d) => ({ ...d, columns: r.body.columns })); else refused(r);
    clear();
  };

  /* ── drag: columns by key, rows by id ── */
  const [dragCol, setDragCol] = useState<string | null>(null);
  const [dragRow, setDragRow] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);
  const [overRow, setOverRow] = useState<string | null>(null);
  const endDrag = (): void => { setDragCol(null); setDragRow(null); setOverCol(null); setOverRow(null); };
  const dropCol = async (target: string): Promise<void> => {
    const from = dragCol;
    endDrag();
    if (from === null || from === target) return;
    const keys = data.columns.map((x) => x.key);
    const moved = keys.filter((k) => k !== from);
    moved.splice(keys.indexOf(target), 0, from);
    const before = data.columns;
    setData((d) => ({ ...d, columns: moved.map((k) => d.columns.find((x) => x.key === k)).filter((x): x is SheetColumn => x !== undefined) }));
    const r = await send<{ columns: SheetColumn[] }>('POST', '/api/catalogue/columns/order', { keys: moved });
    if (r.ok) setData((d) => ({ ...d, columns: r.body.columns }));
    else { setData((d) => ({ ...d, columns: before })); refused(r); }
  };
  const dropRow = async (target: string): Promise<void> => {
    const from = dragRow;
    endDrag();
    if (from === null || from === target) return;
    const ids = data.products.map((p) => p.id);
    const moved = ids.filter((id) => id !== from);
    moved.splice(ids.indexOf(target), 0, from);
    const before = data.products;
    setData((d) => ({ ...d, products: moved.map((id) => d.products.find((p) => p.id === id)).filter((p): p is Product => p !== undefined) }));
    const r = await send<{ order: string[] }>('POST', '/api/catalogue/products/order', { ids: moved });
    if (!r.ok) { setData((d) => ({ ...d, products: before })); refused(r); }
  };

  /* ── actions ── */
  const gridRef = useRef<HTMLDivElement | null>(null);
  const csvRef = useRef<HTMLInputElement | null>(null);

  const addRow = async (): Promise<void> => {
    setBusy(true);
    const r = await send<{ product: Product }>('POST', '/api/catalogue/products', {});
    setBusy(false);
    if (!r.ok) { refused(r); return; }
    setData((d) => ({ ...d, products: [...d.products, r.body.product] }));
    window.setTimeout(() => { const g = gridRef.current; if (g !== null) g.scrollTop = g.scrollHeight; }, 0);
  };
  const deleteRow = async (id: string): Promise<void> => {
    const r = await send<null>('DELETE', `/api/catalogue/products/${encodeURIComponent(id)}`);
    if (!r.ok) { refused(r); return; }
    setData((d) => ({ ...d, products: d.products.filter((p) => p.id !== id) }));
    say('Row deleted');
  };
  const setGst = async (id: string, v: string): Promise<void> => {
    const r = await send<{ product: Product }>('PATCH', `/api/catalogue/products/${encodeURIComponent(id)}`, { gstRate: v === '' ? null : Number(v) });
    if (r.ok) setData((d) => ({ ...d, products: d.products.map((p) => (p.id === id ? r.body.product : p)) })); else refused(r);
  };
  const toggleLock = async (): Promise<void> => {
    const r = await send<{ sheet: SheetRead['sheet'] }>('POST', '/api/catalogue/lock', { locked: !data.sheet.locked });
    if (!r.ok) { refused(r); return; }
    setData((d) => ({ ...d, sheet: r.body.sheet }));
    say(r.body.sheet.locked ? 'Sheet locked · editing is off' : 'Sheet unlocked');
  };
  const importCsv = async (file: File): Promise<void> => {
    setBusy(true);
    const r = await send<{ imported: number; columnsAdded: string[] }>('POST', '/api/catalogue/import', { csv: await file.text() });
    setBusy(false);
    if (r.ok) {
      await reload();
      say(`${r.body.imported} row${r.body.imported === 1 ? '' : 's'} imported${r.body.columnsAdded.length > 0 ? ` · new column${r.body.columnsAdded.length === 1 ? '' : 's'}: ${r.body.columnsAdded.join(', ')}` : ''}`, true);
      return;
    }
    const lines = Array.isArray(r.body['refused']) ? (r.body['refused'] as { line: number; reason: string }[]) : [];
    if (lines.length > 0) setModal({ kind: 'refused', title: r.error, lines });
    else refused(r);
  };
  const exportX = (): void => {
    download(workbook('Inventory', data.columns, exportRows(data.columns, data.products)), 'CostumeAI-inventory.xlsx', XLSX_TYPE);
    say(`Excel file exported · ${data.products.length} rows`);
  };

  /* ── his pointer glow on a box ── */
  const glow = (e: React.PointerEvent<HTMLDivElement>): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.oin-bx');
    if (b === null) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--oin-mx', `${e.clientX - r.left}px`);
    b.style.setProperty('--oin-my', `${e.clientY - r.top}px`);
  };

  const go = (t: Tab): void => { setTab(t); setDrill(null); };

  return (
    <div className="oin-root oin-own" onPointerMove={glow} data-testid="s7-inventory" data-locked={data.sheet.locked ? 'true' : 'false'}>
      <div className={c('wrap')}>
        <div className={c('tabs')} role="tablist" aria-label="Inventory">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={c('tab', tab === key && 'on')} data-tab={key} onClick={() => go(key)}>{label}</button>
          ))}
        </div>
        {tab === 'add' ? (
          <AddProduct data={data} say={say} onBack={() => go('catalogue')} onAdded={async () => { await reload(); go('catalogue'); say('Product added to the catalogue'); }} readOnly={readOnly} />
        ) : tab === 'catalogue' ? (
          <Catalogue
            data={data} q={q} setQ={setQ} cat={cat} setCat={setCat} stock={stock} setStock={setStock} readOnly={readOnly} busy={busy}
            drafts={drafts} edit={edit} flush={flush} labels={labels} setLabels={setLabels} rename={rename}
            drag={{ dragCol, dragRow, overCol, overRow, setDragCol, setDragRow, setOverCol, setOverRow, dropCol, dropRow, endDrag }}
            gridRef={gridRef} onAddProduct={() => go('add')} onAddRow={addRow} onDeleteRow={deleteRow} onGst={setGst}
            onDeleteCol={(col) => {
              if (data.columns.length <= 1) { say('A sheet needs at least one column'); return; }
              setModal({ kind: 'delcol', key: col.key, label: col.label });
            }}
            onAddCol={() => setModal({ kind: 'addcol' })} onLock={toggleLock} onImport={() => csvRef.current?.click()} onExport={exportX}
          />
        ) : (
          <Summary data={data} k={tab} drill={drill} setDrill={setDrill} onExport={exportX} />
        )}
      </div>
      <input ref={csvRef} type="file" accept=".csv,text/csv" hidden data-testid="s7-inv-csv"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void importCsv(f); }} />
      <div className={c('toast', toast !== null && 'on')} role="status" aria-live="polite" data-testid="s7-inv-toast">{toast}</div>
      <div className={c('mo', modal !== null && 'on')} onClick={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        {modal === null ? null : (
          <div role="dialog" aria-modal="true" aria-label={modal.kind === 'addcol' ? 'Add column' : modal.kind === 'delcol' ? `Delete column ${modal.label}` : 'Lines refused'}>
            {modal.kind === 'delcol' ? (
              <>
                <h4>Delete column &quot;{modal.label}&quot;?</h4>
                <p style={{ color: '#666', margin: '0 0 14px' }}>Its values are removed from every row.</p>
                <div className={c('bar')}>
                  <button type="button" className={c('btn')} data-testid="s7-inv-delcol-confirm" onClick={async () => {
                    const key = modal.key;
                    setModal(null);
                    const r = await send<{ columns: SheetColumn[] }>('DELETE', `/api/catalogue/columns/${encodeURIComponent(key)}`);
                    if (!r.ok) { refused(r); return; }
                    await reload();
                    say('Column deleted');
                  }}>Delete column</button>
                  <button type="button" className={c('btn', 'w')} onClick={() => setModal(null)}>Cancel</button>
                </div>
              </>
            ) : modal.kind === 'addcol' ? (
              <AddColumn onCancel={() => setModal(null)} onSave={async (label, kind) => {
                const r = await send<{ columns: SheetColumn[] }>('POST', '/api/catalogue/columns', { label, kind });
                if (!r.ok) { refused(r); return; }
                setModal(null);
                setData((d) => ({ ...d, columns: r.body.columns }));
                window.setTimeout(() => { const g = gridRef.current; if (g !== null) g.scrollLeft = g.scrollWidth; }, 0);
                say('Column added');
              }} />
            ) : (
              <>
                <h4>{modal.title}</h4>
                <table className={c('tb')} data-testid="s7-inv-refused">
                  <tbody>
                    <tr><th>Line</th><th>Why</th></tr>
                    {modal.lines.map((l) => (
                      <tr key={l.line} data-line={l.line}><td style={{ font: '500 11.5px var(--oin-fm)' }}>{l.line}</td><td>{l.reason}</td></tr>
                    ))}
                  </tbody>
                </table>
                <div className={c('bar')} style={{ marginTop: 12 }}><button type="button" className={c('btn')} onClick={() => setModal(null)}>Close</button></div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── his KPIs ─────────────────────────────────────────────────────────────── */

function Kpis({ rows }: { rows: readonly Product[] }): React.ReactElement {
  const s = stats(rows);
  return (
    <div className={c('kp')} data-testid="s7-inv-kpis">
      <div className={c('bx', 'kpi')}><small>Products (SKUs)</small><b data-testid="s7-inv-kpi-n">{s.n}</b></div>
      <div className={c('bx', 'kpi')}><small>Units in stock</small><b data-testid="s7-inv-kpi-units">{units(s.units)}</b></div>
      <div className={c('bx', 'kpi')}><small>Stock value (before GST)</small><b data-testid="s7-inv-kpi-value">{moneyOf(s.value, 'INR', 0)}</b></div>
      <div className={c('bx', 'kpi', s.below > 0 && 'red')}><small>Below minimum (MOQ)</small><b data-testid="s7-inv-kpi-below">{s.below}</b></div>
    </div>
  );
}

/* ── Catalogue Management: his sheet ──────────────────────────────────────── */

interface DragState {
  dragCol: string | null; dragRow: string | null; overCol: string | null; overRow: string | null;
  setDragCol: (k: string | null) => void; setDragRow: (k: string | null) => void; setOverCol: (k: string | null) => void; setOverRow: (k: string | null) => void;
  dropCol: (target: string) => Promise<void>; dropRow: (target: string) => Promise<void>; endDrag: () => void;
}

function Catalogue(props: {
  data: SheetRead; q: string; setQ: (v: string) => void; cat: string; setCat: (v: string) => void; stock: 'all' | 'low' | 'ok';
  setStock: (v: 'all' | 'low' | 'ok') => void; readOnly: boolean; busy: boolean;
  drafts: Record<string, Record<string, string>>; edit: (row: string, key: string, text: string) => void; flush: (row: string) => Promise<void>;
  labels: Record<string, string>; setLabels: React.Dispatch<React.SetStateAction<Record<string, string>>>; rename: (key: string) => Promise<void>;
  drag: DragState; gridRef: React.MutableRefObject<HTMLDivElement | null>;
  onAddProduct: () => void; onAddRow: () => Promise<void>; onDeleteRow: (id: string) => Promise<void>; onGst: (id: string, v: string) => Promise<void>;
  onDeleteCol: (col: SheetColumn) => void; onAddCol: () => void; onLock: () => Promise<void>; onImport: () => void; onExport: () => void;
}): React.ReactElement {
  const { data, readOnly, drag } = props;
  const L = data.sheet.locked;
  const cats = useMemo(() => [...new Set(data.products.map((p) => p.category).filter((x): x is string => x !== null))], [data.products]);
  const rows = visible(data.products, data.columns, props.q, props.cat, props.stock);
  const filtered = rows.length !== data.products.length;
  const dim = { opacity: 0.4 };
  return (
    <>
      <Kpis rows={data.products} />
      <div className={c('bar')}>
        <button type="button" className={c('btn')} data-go="add" data-testid="s7-inv-add-product" onClick={props.onAddProduct} disabled={readOnly} style={readOnly ? dim : undefined}>+ Add Product</button>
        <button type="button" className={c('btn', 'w')} data-testid="s7-inv-add-row" onClick={() => { void props.onAddRow(); }} disabled={readOnly || props.busy} style={readOnly ? dim : undefined}>+ Add row</button>
        <input className={c('in', 'sr')} id="oin-q" placeholder="Search product or SKU…" aria-label="Search product or SKU" value={props.q} onChange={(e) => props.setQ(e.target.value)} data-testid="s7-inv-search" />
        <select className={c('in', 'sr')} style={{ maxWidth: 150 }} aria-label="Stock" value={props.stock} onChange={(e) => props.setStock(e.target.value as 'all' | 'low' | 'ok')} data-testid="s7-inv-stock">
          <option value="all">All stock</option><option value="low">Below MOQ</option><option value="ok">Healthy</option>
        </select>
        <select className={c('in', 'sr')} style={{ maxWidth: 180 }} aria-label="Category" value={props.cat} onChange={(e) => props.setCat(e.target.value)} data-testid="s7-inv-category">
          <option value="">All categories</option>
          {cats.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <button type="button" className={c('btn', 'w', L && 'on')} style={L ? { color: '#fff' } : undefined} data-act="lock" data-testid="s7-inv-lock"
          disabled={!data.canWrite} onClick={() => { void props.onLock(); }}>{L ? '🔒 Locked' : '🔓 Lock sheet'}</button>
        <button type="button" className={c('btn', 'w')} data-testid="s7-inv-import" onClick={props.onImport} disabled={readOnly || props.busy} style={readOnly ? dim : undefined}>Import CSV</button>
        <button type="button" className={c('btn', 'w')} data-testid="s7-inv-export" onClick={props.onExport}>Export Excel</button>
        <button type="button" className={c('btn', 'w')} data-testid="s7-inv-pdf" onClick={() => window.print()}>Save as PDF</button>
      </div>
      <div className={c('gw', L && 'locked')} ref={props.gridRef} data-testid="s7-inv-grid">
        <table className={c('g')}>
          <thead>
            <tr>
              <th className={c('rn')}><div className={c('h')} style={{ padding: '9px 0', justifyContent: 'center', font: '500 10px var(--oin-fm)', color: '#888' }}>#</div></th>
              {data.columns.map((col) => (
                <th key={col.key} data-col={col.key} style={{ minWidth: col.width + 34 }} className={c(drag.overCol === col.key && 'dragover')}
                  onDragOver={(e) => { if (drag.dragCol !== null) { e.preventDefault(); drag.setOverCol(col.key); } }}
                  onDrop={(e) => { e.preventDefault(); void drag.dropCol(col.key); }}>
                  <div className={c('h')}>
                    <span className={c('grip')} draggable={!readOnly} title="Drag to move column" data-cg={col.key}
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', col.key); e.dataTransfer.effectAllowed = 'move'; drag.setDragCol(col.key); }}
                      onDragEnd={drag.endDrag}>⋮⋮</span>
                    <input value={props.labels[col.key] ?? col.label} data-rn={col.key} readOnly={readOnly} aria-label={`Column name: ${col.label}`}
                      onChange={(e) => { const v = e.target.value; props.setLabels((l) => ({ ...l, [col.key]: v })); }}
                      onBlur={() => { void props.rename(col.key); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                    <button type="button" className={c('cx')} title="Delete column" aria-label={`Delete column ${col.label}`} disabled={readOnly}
                      data-delcol={col.key} onClick={() => props.onDeleteCol(col)}>✕</button>
                  </div>
                </th>
              ))}
              <th className={c('addc')}><button type="button" className={c('btn', 'w')} data-testid="s7-inv-add-col" onClick={props.onAddCol} disabled={readOnly} style={readOnly ? dim : undefined}>+ Column</button></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td className={c('rn')} /><td colSpan={data.columns.length + 1} className={c('empty')} data-testid="s7-inv-empty">
                {data.products.length === 0 ? 'No products yet. Add a product, add a row, or import a CSV.' : 'No products match. Clear the filters or add a row.'}
              </td></tr>
            ) : rows.map((r, i) => (
              <tr key={r.id} data-row={r.id} className={c(low(r) && 'low', drag.overRow === r.id && 'dragover')}
                onDragOver={(e) => { if (drag.dragRow !== null) { e.preventDefault(); drag.setOverRow(r.id); } }}
                onDrop={(e) => { e.preventDefault(); void drag.dropRow(r.id); }}>
                <td className={c('rn')}>
                  <span className={c('grip')} draggable={!readOnly && !filtered} title="Drag to move row" data-rg={r.id}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'move'; drag.setDragRow(r.id); }}
                    onDragEnd={drag.endDrag}>⋮⋮</span> {i + 1}{' '}
                  <button type="button" className={c('rx')} title="Delete row" aria-label={`Delete row ${i + 1}`} data-delrow={r.id} disabled={readOnly}
                    onClick={() => { void props.onDeleteRow(r.id); }}>✕</button>
                </td>
                {data.columns.map((col) => {
                  if (col.kind === 'c') {
                    const p = priceMinor(r, data.columns);
                    return <td key={col.key} className={c('calc')} data-pc={col.key}>{p === null ? '—' : (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>;
                  }
                  if (col.kind === 'g') {
                    return (
                      <td key={col.key}>
                        <select data-c={col.key} value={r.gstRate === null ? '' : String(r.gstRate)} disabled={readOnly} aria-label={`${col.label}, row ${i + 1}`}
                          onChange={(e) => { void props.onGst(r.id, e.target.value); }}>
                          <option value="">—</option>
                          {GST_SLABS.map((x) => <option key={x} value={String(x)}>{x}</option>)}
                          {r.gstRate !== null && !(GST_SLABS as readonly number[]).includes(r.gstRate) ? <option value={String(r.gstRate)}>{r.gstRate}</option> : null}
                        </select>
                      </td>
                    );
                  }
                  const stored = cell(r, col.key);
                  const shown = props.drafts[r.id]?.[col.key] ?? (stored === null ? '' : String(stored));
                  return (
                    <td key={col.key} className={c(col.kind === 'n' && 'n')}>
                      <input data-c={col.key} value={shown} readOnly={readOnly} aria-label={`${col.label}, row ${i + 1}`}
                        inputMode={col.kind === 'n' ? 'decimal' : undefined}
                        onChange={(e) => props.edit(r.id, col.key, e.target.value)}
                        onBlur={() => { void props.flush(r.id); }} />
                    </td>
                  );
                })}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={c('crumb')} style={{ marginTop: 8 }}>
        {L ? `Locked${data.sheet.lockedBy === null ? '' : ` by ${data.sheet.lockedBy}`}: editing is off until it is unlocked.`
          : 'Drag the ⋮⋮ grip on a column header to move it left or right, and the grip on a row to move it up or down. Click a header name to rename it. Hover a header for the delete ✕.'}
      </div>
    </>
  );
}

function AddColumn({ onSave, onCancel }: { onSave: (label: string, kind: 't' | 'n') => Promise<void>; onCancel: () => void }): React.ReactElement {
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<'t' | 'n'>('t');
  return (
    <>
      <h4>Add column</h4>
      <label className={c('f')}>Column name<input className={c('in')} placeholder="e.g. Fabric width" value={label} onChange={(e) => setLabel(e.target.value)} data-testid="s7-inv-newcol-name" /></label>
      <div style={{ margin: '10px 0 4px', font: '600 11px var(--oin-fb)' }}>Type</div>
      <div className={c('tg')}>
        <button type="button" className={c(kind === 't' && 'on')} onClick={() => setKind('t')}>Text</button>
        <button type="button" className={c(kind === 'n' && 'on')} onClick={() => setKind('n')} data-testid="s7-inv-newcol-number">Number</button>
      </div>
      <div className={c('bar')} style={{ marginTop: 14 }}>
        <button type="button" className={c('btn')} data-testid="s7-inv-newcol-save" onClick={() => { void onSave(label.trim() === '' ? 'New column' : label.trim(), kind); }}>Add column</button>
        <button type="button" className={c('btn', 'w')} onClick={onCancel}>Cancel</button>
      </div>
    </>
  );
}

/* ── Add Single Product ───────────────────────────────────────────────────── */

function AddProduct({ data, say, onBack, onAdded, readOnly }: {
  data: SheetRead; say: (t: string, long?: boolean) => void; onBack: () => void; onAdded: () => Promise<void>; readOnly: boolean;
}): React.ReactElement {
  const [f, setF] = useState<Fx>(BLANK_FX);
  const [sizes, setSizes] = useState<string[]>([]);
  const [loc, setLoc] = useState('');
  const [addedLocs, setAddedLocs] = useState<string[]>([]);
  const [customSize, setCustomSize] = useState('');
  const [customLoc, setCustomLoc] = useState('');
  const [imgTab, setImgTab] = useState('front');
  const [images, setImages] = useState<Record<string, { file: File; url: string }>>({});
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cats = [...new Set(data.products.map((p) => p.category).filter((x): x is string => x !== null))];
  const sups = [...new Set([...data.suppliers, ...data.products.map((p) => p.supplier).filter((x): x is string => x !== null)])];
  const locs = [...new Set([...data.products.map((p) => p.location).filter((x): x is string => x !== null), ...addedLocs])];
  const set = (k: keyof Fx) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>): void => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); };
  const pb = toMinor(f.pb);
  const fin = Number.isNaN(pb) || f.gst === '' || f.pb.trim() === '' ? null : Math.round(pb * (1 + Number(f.gst) / 100));
  const g = (k: keyof Fx, label: string, opts: { ph?: string; type?: string; testid?: string } = {}): React.ReactElement => (
    <label className={c('f')}>{label}<input className={c('in')} type={opts.type} min={opts.type === 'number' ? 0 : undefined} placeholder={opts.ph ?? 'Optional'} value={f[k]} onChange={set(k)} data-testid={opts.testid} /></label>
  );

  const add = async (): Promise<void> => {
    if (f.name.trim() === '') { say('Product name is required'); return; }
    const qty = toNumber(f.qty);
    const moq = toNumber(f.moq);
    if (Number.isNaN(pb) || (qty !== null && Number.isNaN(qty)) || (moq !== null && Number.isNaN(moq))) { say('Quantity, MOQ and price must be numbers'); return; }
    setSaving(true);
    const r = await send<{ product: Product }>('POST', '/api/catalogue/products', {
      name: f.name, category: f.cat, brand: f.brand, color: f.color, sku: f.sku, hsn: f.hsn, description: f.desc,
      quantity: qty, moq, supplier: f.supplier, location: loc, sizes: sizes.join(', '),
      rateMinor: f.pb.trim() === '' ? null : pb, gstRate: f.gst === '' ? null : Number(f.gst),
    });
    if (!r.ok) { setSaving(false); say(r.error, true); return; }
    const id = r.body.product.id;
    const failed: string[] = [];
    for (const [view, img] of Object.entries(images)) {
      const up = await uploadFile(img.file, { kind: 'picture' });
      const put = up.ok ? await send('PUT', `/api/catalogue/products/${encodeURIComponent(id)}/images/${view}`, { fileId: up.file.id }) : null;
      if (!up.ok || put === null || !put.ok) failed.push(VIEWS.find(([k]) => k === view)?.[1] ?? view);
    }
    setSaving(false);
    for (const img of Object.values(images)) URL.revokeObjectURL(img.url);
    setF(BLANK_FX); setSizes([]); setLoc(''); setImages({});
    await onAdded();
    if (failed.length > 0) say(`Product added; the ${failed.join(', ')} picture${failed.length === 1 ? '' : 's'} did not upload`, true);
  };

  const current = images[imgTab];
  return (
    <div data-testid="s7-inv-add">
      <div className={c('crumb')}>Product › Add</div>
      <div className={c('bar')}>
        <b style={{ font: '400 28px var(--oin-sf)' }}>Add Product</b>
        <span style={{ flex: 1 }} />
        <button type="button" className={c('btn', 'w')} data-go="catalogue" onClick={onBack}>← Back</button>
        <button type="button" className={c('btn', 'w')} onClick={() => say('Draft kept in this form')}>Save draft</button>
        <button type="button" className={c('btn')} data-testid="s7-inv-add-save" disabled={saving || readOnly} style={readOnly ? { opacity: 0.4 } : undefined} onClick={() => { void add(); }}>
          {saving ? 'Adding…' : 'Add Product'}
        </button>
      </div>
      <div className={c('two')}>
        <div>
          <div className={c('bx', 'card')}>
            <h4>General information</h4>
            <p>Basic details, pricing, inventory and tax information for this product.</p>
            <label className={c('f')}>Product name *<input className={c('in')} placeholder="e.g. Sherwani, ivory raw silk" value={f.name} onChange={set('name')} data-testid="s7-inv-add-name" /></label>
            <div className={c('fg', 'c3')} style={{ marginTop: 10 }}>
              <label className={c('f')}>Category<input className={c('in')} list="oin-dl-cat" placeholder="Select or add" value={f.cat} onChange={set('cat')} data-testid="s7-inv-add-cat" /></label>
              {g('brand', 'Brand name')}{g('color', 'Color')}
            </div>
            <datalist id="oin-dl-cat">{cats.map((x) => <option key={x} value={x} />)}</datalist>
            <datalist id="oin-dl-sup">{sups.map((x) => <option key={x} value={x} />)}</datalist>
            <div className={c('fg', 'c2')} style={{ marginTop: 10 }}>{g('sku', 'SKU', { testid: 's7-inv-add-sku' })}{g('hsn', 'HSN code')}</div>
            <label className={c('f')} style={{ marginTop: 10 }}>Product description<textarea className={c('in')} placeholder="Optional" value={f.desc} onChange={set('desc')} /></label>
            <div className={c('fg', 'c3')} style={{ marginTop: 10 }}>
              {g('qty', 'Stock / quantity', { ph: '0', type: 'number', testid: 's7-inv-add-qty' })}{g('moq', 'Minimum qty (MOQ)', { ph: '0', type: 'number' })}
              <label className={c('f')}>Supplier<input className={c('in')} list="oin-dl-sup" placeholder="Optional" value={f.supplier} onChange={set('supplier')} /></label>
            </div>
            <div className={c('fg', 'c3')} style={{ marginTop: 10 }}>
              {g('pb', 'Price before GST (₹)', { ph: '0', type: 'number', testid: 's7-inv-add-pb' })}
              <label className={c('f')}>GST %
                <select className={c('in')} value={f.gst} onChange={set('gst')} data-testid="s7-inv-add-gst">
                  <option value="">—</option>
                  {GST_SLABS.map((x) => <option key={x} value={String(x)}>{x}</option>)}
                </select>
              </label>
              <label className={c('f')}>Final price<div className={c('fin')} data-testid="s7-inv-add-final">{fin === null ? '—' : inr0(fin)}</div></label>
            </div>
          </div>
          <div className={c('bx', 'card')}>
            <h4>Product location type</h4>
            <p>Optional — assign this product to a warehouse or retail store.</p>
            <div className={c('tg')}>
              {locs.map((l) => <button key={l} type="button" className={c(loc === l && 'on')} data-loc={l} onClick={() => setLoc(loc === l ? '' : l)}>{l}</button>)}
            </div>
            <div className={c('bar')} style={{ margin: '10px 0 0' }}>
              <input className={c('in')} placeholder="A location (e.g. Main Warehouse)" style={{ flex: 1 }} value={customLoc} onChange={(e) => setCustomLoc(e.target.value)} data-testid="s7-inv-add-loc" />
              <button type="button" className={c('btn', 'w')} onClick={() => {
                const v = customLoc.trim();
                if (v === '') return;
                if (!locs.includes(v)) setAddedLocs((a) => [...a, v]);
                setLoc(v); setCustomLoc('');
              }}>+ Add</button>
            </div>
          </div>
          <div className={c('bx', 'card')}>
            <h4>Variants</h4>
            <p>Sizes</p>
            <div className={c('tg')}>
              {[...SIZES, ...sizes.filter((z) => !SIZES.includes(z))].map((z) => (
                <button key={z} type="button" className={c(sizes.includes(z) && 'on')} data-size={z}
                  onClick={() => setSizes((s) => (s.includes(z) ? s.filter((x) => x !== z) : [...s, z]))}>{z}</button>
              ))}
            </div>
            <div className={c('bar')} style={{ margin: '10px 0 0' }}>
              <input className={c('in')} placeholder="Custom size (e.g. 32, One Size)" style={{ flex: 1 }} value={customSize} onChange={(e) => setCustomSize(e.target.value)} />
              <button type="button" className={c('btn', 'w')} onClick={() => { const v = customSize.trim(); if (v !== '' && !sizes.includes(v)) setSizes((s) => [...s, v]); setCustomSize(''); }}>+ Add</button>
            </div>
          </div>
        </div>
        <div className={c('bx', 'card')}>
          <h4>Product visual</h4>
          <p>Upload and organize this product&apos;s images.</p>
          <div className={c('tg')} style={{ marginBottom: 10 }}>
            {VIEWS.map(([k, label]) => <button key={k} type="button" className={c(imgTab === k && 'on')} data-it={k} onClick={() => setImgTab(k)}>{label}</button>)}
          </div>
          <div className={c('up')} role="button" tabIndex={0} onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click(); }}>
            {current === undefined ? (
              <div><div style={{ fontSize: 22 }}>+</div><div>Upload {(VIEWS.find(([k]) => k === imgTab)?.[1] ?? '').toLowerCase()} image</div></div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt={VIEWS.find(([k]) => k === imgTab)?.[1] ?? ''} src={current.url} />
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden data-testid="s7-inv-add-image" onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file === undefined) return;
            if (file.size > MAX_IMAGE) { say('Image is over 5 MB'); return; }
            setImages((m) => {
              const old = m[imgTab];
              if (old !== undefined) URL.revokeObjectURL(old.url);
              return { ...m, [imgTab]: { file, url: URL.createObjectURL(file) } };
            });
          }} />
          <p style={{ margin: '10px 0 0' }}>JPEG, PNG, WEBP or GIF, up to 5 MB.</p>
        </div>
      </div>
    </div>
  );
}

/* ── his grouped views ────────────────────────────────────────────────────── */

function Summary({ data, k, drill, setDrill, onExport }: {
  data: SheetRead; k: GroupKey; drill: string | null; setDrill: (v: string | null) => void; onExport: () => void;
}): React.ReactElement {
  const meta = GROUPS[k];
  if (!data.columns.some((col) => col.key === k)) {
    return <div className={c('bx')}><div className={c('empty')}>The &quot;{meta.label}&quot; column was deleted from the catalogue, so this view has nothing to group by.</div></div>;
  }
  const all = stats(data.products);
  const list = groups(data.products, k);
  const sum = (v: Record<string, number>): number => Object.values(v).reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...list.map((g) => sum(g.stats.value)));
  const open = drill === null ? undefined : list.find((g) => g.key === drill);
  if (open !== undefined) {
    return (
      <div data-testid="s7-inv-drill" data-group={open.key}>
        <div className={c('crumb')}><a role="button" tabIndex={0} onClick={() => setDrill(null)} onKeyDown={(e) => { if (e.key === 'Enter') setDrill(null); }}>{meta.title}</a> › {open.key}</div>
        <Kpis rows={open.rows} />
        <div className={c('bx')} style={{ padding: '10px 14px' }}>
          <table className={c('tb')}>
            <tbody>
              <tr><th>Product</th><th>SKU</th><th>Location</th><th className={c('r')}>Qty</th><th className={c('r')}>MOQ</th><th className={c('r')}>Value</th><th>Status</th></tr>
              {open.rows.map((r) => (
                <tr key={r.id} data-row={r.id}>
                  <td><b>{r.name ?? '—'}</b><div style={{ font: '400 10.5px var(--oin-fm)', color: '#888' }}>{r.category ?? ''}</div></td>
                  <td style={{ font: '500 11.5px var(--oin-fm)' }}>{r.sku ?? ''}</td>
                  <td>{r.location ?? ''}</td>
                  <td className={c('r')}>{r.quantity === null ? '—' : units(r.quantity)}</td>
                  <td className={c('r')}>{r.moq === null ? '—' : units(r.moq)}</td>
                  <td className={c('r')}><b>{inr0(Math.round((r.quantity ?? 0) * (r.rateMinor ?? 0)), r.currency)}</b></td>
                  <td>{r.quantity === null ? '—' : <span className={c('badge', low(r) ? 'lo' : 'ok')}>{low(r) ? 'Reorder' : 'Healthy'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  return (
    <div data-testid="s7-inv-summary" data-view={k}>
      <Kpis rows={data.products} />
      <div className={c('bar')}>
        <b style={{ font: '600 15px var(--oin-fb)' }}>{meta.title}</b>
        <span style={{ font: '400 11px var(--oin-fm)', color: 'var(--oin-mut)' }}>Click a row to see its products</span>
        <span style={{ flex: 1 }} />
        <button type="button" className={c('btn', 'w')} onClick={onExport}>Export Excel</button>
        <button type="button" className={c('btn', 'w')} onClick={() => window.print()}>Save as PDF</button>
      </div>
      <div className={c('bx', 'gw2')} style={{ padding: '10px 14px' }}>
        {list.length === 0 ? <div className={c('empty')}>No products yet, so there is nothing to group.</div> : (
          <table className={c('tb')}>
            <tbody>
              <tr><th>{meta.label}</th><th className={c('r')}>SKUs</th><th className={c('r')}>Units</th><th className={c('r')}>Stock value</th><th style={{ width: '22%' }}>Share of value</th><th className={c('r')}>Below MOQ</th></tr>
              {list.map((g) => (
                <tr key={g.key} className={c('row')} data-group={g.key} tabIndex={0} onClick={() => setDrill(g.key)} onKeyDown={(e) => { if (e.key === 'Enter') setDrill(g.key); }}>
                  <td><b>{g.key}</b></td>
                  <td className={c('r')}>{g.stats.n}</td>
                  <td className={c('r')}>{units(g.stats.units)}</td>
                  <td className={c('r')}><b>{moneyOf(g.stats.value, 'INR', 0)}</b></td>
                  <td><div className={c('hbar')}><i style={{ width: `${Math.max(2, Math.round((sum(g.stats.value) / max) * 100))}%` }} /></div></td>
                  <td className={c('r')}>{g.stats.below > 0 ? <span className={c('badge', 'lo')}>{g.stats.below}</span> : <span className={c('badge', 'ok')}>0</span>}</td>
                </tr>
              ))}
              <tr data-testid="s7-inv-summary-total">
                <td><b>Total</b></td><td className={c('r')}><b>{all.n}</b></td><td className={c('r')}><b>{units(all.units)}</b></td>
                <td className={c('r')}><b>{moneyOf(all.value, 'INR', 0)}</b></td><td /><td className={c('r')}><b>{all.below}</b></td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
