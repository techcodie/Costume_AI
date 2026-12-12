'use client';

/**
 * SIR'S 7 DECEMBER BILLING ("Billing & Expenses · CostumeAI Studio"), on the
 * studio's books.
 *
 * His markup and words, his class names under the `obl-` prefix
 * (app/studio-obl.css is his stylesheet, copied). What his app kept in the
 * browser is the API's here: documents, expenses, bank accounts and statement
 * lines (/api/ledger), and the products, which are the Inventory sheet's
 * (/api/catalogue). Every figure is the server's, read again after each save.
 *
 * ── WHERE IT IS NOT HIS, AND WHY ──
 *
 *   - His sample parties, products, documents and bank lines are not shown:
 *     the studio's own are, and an empty list says so.
 *   - A new document's notes, terms and bank details are the studio's last
 *     document's (his were a sample studio's); a rate of tax is never chosen.
 *   - "Save & send" is two buttons: "Save & mark sent" (sent by hand) and "Save & e-mail", which mails
 *     the document to the party's e-mail and only then marks it sent (apps/api/src/routes/ledger-mail.ts).
 *   - The studio's bills recorded before this page are in his lists and
 *     totals as "Sales bill" and "Purchase bill", opened on their own pages.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';

import type { Product } from '../../lib/catalogue';
import { EXPENSE_CATS, mintKey, type BankLine, type LedgerRead, type ListRow } from '../../lib/ledger';
import { TYPES, money, toMinor, toNumber, type DocType, type Period } from '../../lib/ledger-math';
import { send } from '../../lib/ops-fetch';
import { Editor, bodyOf, editOf, newDoc, type EditDoc, type EditLine } from './billing/Editor';
import { ExpenseForm } from './billing/ExpenseForm';
import { Ico, b, type IconName } from './billing/parts';
import { BankView, DocList, ExpenseList, Home, Products, Reports, type BankTab, type Filter, type View } from './billing/Views';

const TABS: [View, string, string, IconName][] = [
  ['home', 'Overview', 'Dashboard summary', 'grid'], ['sales', 'Sales', 'Manage sales invoices', 'doc'],
  ['purchases', 'Purchases', 'Manage purchase invoices', 'cart'], ['expenses', 'Expenses', 'Track business expenses', 'wallet'],
  ['products', 'Products', 'Products & inventory', 'box'], ['bank', 'Cash & Bank', 'Cash, bank, reconciliation', 'bank'],
  ['reports', 'Reports', 'Insights & analytics', 'chart'],
];

type Modal =
  | { kind: 'hsn' } | { kind: 'cats' } | { kind: 'addprod' } | { kind: 'addbank' }
  | { kind: 'refused'; title: string; lines: { line: number; reason: string }[] };

/** Each screen opened gets its own key, so an editor or a form never carries the last one's state. */
type Screen = { kind: 'view' } | { kind: 'edit'; key: string; start: { doc: EditDoc; lines: EditLine[] } } | { kind: 'expadd'; key: string; pick: boolean };

export function BillingApp({ initial }: { initial: LedgerRead }): React.ReactElement {
  const router = useRouter();
  const [data, setData] = useState<LedgerRead>(initial);
  const [view, setView] = useState<View>('home');
  const [screen, setScreen] = useState<Screen>({ kind: 'view' });
  const [period, setPeriod] = useState<Period>('fy');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [sub, setSub] = useState<'catalog' | 'stock' | 'pcats'>('catalog');
  const [bankTab, setBankTab] = useState<BankTab>('overview');
  const [modal, setModal] = useState<Modal | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const csvRef = useRef<HTMLInputElement | null>(null);
  const ro = !data.canWrite;

  const say = useCallback((t: string, long = false) => {
    setToast(t);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), long ? 4200 : 2200);
  }, []);
  const reload = useCallback(async (): Promise<void> => {
    const r = await send<LedgerRead>('GET', '/api/ledger');
    if (r.ok) setData(r.body); else say(r.error, true);
  }, [say]);
  const go = (v: View, f: Filter = 'all'): void => { setView(v); setFilter(f); setScreen({ kind: 'view' }); window.scrollTo(0, 0); };

  const act = (a: string): void => {
    if (a.startsWith('new:')) { if (!ro) { setScreen({ kind: 'edit', key: mintKey(), start: newDoc(a.slice(4) as DocType, data) }); window.scrollTo(0, 0); } return; }
    if (a === 'expadd') { setScreen({ kind: 'expadd', key: mintKey(), pick: false }); window.scrollTo(0, 0); return; }
    if (a === 'bill') { setScreen({ kind: 'expadd', key: mintKey(), pick: true }); window.scrollTo(0, 0); return; }
    if (a === 'hsn' || a === 'cats' || a === 'addprod') { setModal({ kind: a }); return; }
    if (a === 'catalog' || a === 'stock' || a === 'pcats') { setSub(a); go('products'); }
  };

  const open = (row: ListRow): void => {
    if (row.href !== null) { router.push(row.href); return; }
    const d = data.documents.find((x) => x.id === row.id);
    if (d !== undefined) { setScreen({ kind: 'edit', key: mintKey(), start: editOf(d) }); window.scrollTo(0, 0); }
  };

  const saveDoc = async (doc: EditDoc, lines: EditLine[], mode: 'draft' | 'sent' | 'email'): Promise<void> => {
    const body = bodyOf(doc, lines);
    if ('error' in body && typeof body['error'] === 'string') { say(body['error']); return; }
    const r = doc.id === null
      ? await send<{ document: { id: string; number: string } }>('POST', '/api/ledger/documents', body)
      : await send<{ document: { id: string; number: string } }>('PUT', `/api/ledger/documents/${encodeURIComponent(doc.id)}`, body);
    if (!r.ok) { say(r.error, true); return; }
    const { id, number } = r.body.document;
    /* A note's invoice is saved by its own route (0198), after the note and before any mail, so the mail names it. */
    if (doc.type === 'credit' || doc.type === 'debit') {
      const before = doc.id === null ? '' : data.documents.find((x) => x.id === doc.id)?.against?.id ?? '';
      if (doc.against !== before) {
        const a = await send<{ document: { id: string } }>('PUT', `/api/ledger/documents/${encodeURIComponent(id)}/against`, { documentId: doc.against === '' ? null : doc.against });
        if (!a.ok) { await reload(); say(`Saved · ${number}. The invoice it corrects was not saved: ${a.error}`, true); go(TYPES[doc.type].side); return; }
      }
    }
    if (mode === 'email') {
      /* Saved first, so a refused mail never loses the edit; the server marks it sent only when the mail is queued. */
      const m = await send<{ mail: { to: string; label: string } }>('POST', `/api/ledger/documents/${encodeURIComponent(id)}/email`);
      await reload();
      if (m.ok) say(`Saved and e-mailed to ${m.body.mail.to} · ${number} · ${m.body.mail.label}`);
      else say(`Saved · ${number}. Not e-mailed: ${m.error}`, true);
      go(TYPES[doc.type].side);
      return;
    }
    await reload();
    say(`${mode === 'sent' ? 'Saved and marked sent · ' : 'Draft saved · '}${number}`);
    go(TYPES[doc.type].side);
  };
  /* A payment recorded by hand (cash, a cheque, a transfer with no statement imported); the editor stays open. */
  const payDoc = async (id: string, amountMinor: number, paidOn: string): Promise<boolean> => {
    const r = await send<{ document: { number: string; balanceMinor: number } }>('POST', `/api/ledger/documents/${encodeURIComponent(id)}/payments`, { amountMinor, paidOn });
    if (!r.ok) { say(r.error, true); return false; }
    await reload();
    say(`${money(amountMinor)} recorded on ${r.body.document.number}${r.body.document.balanceMinor === 0 ? ' · paid in full' : ` · ${money(r.body.document.balanceMinor)} still owed`}`);
    return true;
  };
  const unpay = async (paymentId: string): Promise<void> => {
    const r = await send<{ document: { number: string } }>('DELETE', `/api/ledger/payments/${encodeURIComponent(paymentId)}`);
    if (!r.ok) { say(r.error, true); return; }
    await reload();
    say(`Payment removed · ${r.body.document.number}`);
  };
  const deleteDoc = async (id: string): Promise<void> => {
    const d = data.documents.find((x) => x.id === id);
    const r = await send<null>('DELETE', `/api/ledger/documents/${encodeURIComponent(id)}`);
    if (!r.ok) { say(r.error, true); return; }
    await reload();
    say('Deleted');
    go(d === undefined ? 'sales' : d.side);
  };
  const deleteExpense = async (id: string): Promise<void> => {
    const r = await send<null>('DELETE', `/api/cash-expenses/${encodeURIComponent(id)}`);
    if (!r.ok) { say(r.error, true); return; }
    await reload();
    say('Expense deleted');
  };
  const stock = async (id: string, delta: number): Promise<void> => {
    const r = await send<{ product: Product }>('POST', `/api/catalogue/products/${encodeURIComponent(id)}/stock`, { delta });
    if (!r.ok) { say(r.error, true); if (r.status === 423) await reload(); return; }
    setData((d) => ({ ...d, products: d.products.map((p) => (p.id === id ? r.body.product : p)) }));
  };
  const match = async (line: BankLine): Promise<void> => {
    if (line.suggestion === null) return;
    const r = await send<{ document: { number: string } }>('POST', `/api/ledger/bank-lines/${encodeURIComponent(line.id)}/match`, { documentId: line.suggestion.documentId });
    if (!r.ok) { say(r.error, true); await reload(); return; }
    await reload();
    say(`Matched to ${r.body.document.number}`);
  };
  const ignore = async (line: BankLine): Promise<void> => {
    const r = await send<{ ignored: boolean }>('POST', `/api/ledger/bank-lines/${encodeURIComponent(line.id)}/ignore`);
    if (!r.ok) { say(r.error, true); return; }
    await reload();
  };
  const importLines = async (file: File): Promise<void> => {
    const r = await send<{ imported: number }>('POST', '/api/ledger/bank-lines/import', { csv: await file.text() });
    if (r.ok) { await reload(); say(`${r.body.imported} line${r.body.imported === 1 ? '' : 's'} imported`); return; }
    const lines = Array.isArray(r.body['refused']) ? (r.body['refused'] as { line: number; reason: string }[]) : [];
    if (lines.length > 0) setModal({ kind: 'refused', title: r.error, lines }); else say(r.error, true);
  };

  const glow = (e: React.PointerEvent<HTMLDivElement>): void => {
    const box = (e.target as HTMLElement).closest<HTMLElement>('.obl-bx');
    if (box === null) return;
    const r = box.getBoundingClientRect();
    box.style.setProperty('--obl-mx', `${e.clientX - r.left}px`);
    box.style.setProperty('--obl-my', `${e.clientY - r.top}px`);
  };

  const editing = screen.kind !== 'view';
  const head = (
    <div className={b('hb')}>
      <span className={b('ic')}><Ico n="doc" /></span><div><h1>Billing &amp; Expenses</h1></div>
      <small>Track sales and purchase invoices, expenses and bank in one place.</small>
      <span className={b('sp')} />
      {editing ? null : (
        <>
          <select className={b('pill')} value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Period" data-testid="s7-bill-period">
            <option value="month">This month</option><option value="last">Last month</option><option value="quarter">This quarter</option>
            <option value="fy">This financial year</option><option value="all">All time</option>
          </select>
          <button type="button" className={b('pill')} data-go="products" data-testid="s7-bill-pill-catalog" onClick={() => { setSub('catalog'); go('products'); }}><Ico n="grid" /> Catalog</button>
          <button type="button" className={b('pill')} data-go="products" data-sub="stock" data-testid="s7-bill-pill-inventory" onClick={() => { setSub('stock'); go('products'); }}><Ico n="box" /> Inventory</button>
        </>
      )}
    </div>
  );

  let body: React.ReactNode;
  if (screen.kind === 'edit') {
    body = <Editor key={screen.key} data={data} start={screen.start} ro={ro} onBack={() => go(TYPES[screen.start.doc.type].side)} onSave={saveDoc} onDelete={deleteDoc} onPay={payDoc} onUnpay={unpay} />;
  } else if (screen.kind === 'expadd') {
    body = (
      <ExpenseForm key={screen.key} data={data} ro={ro} pickOnOpen={screen.pick} say={say} onCancel={() => go('expenses')} goExpenses={() => go('expenses')}
        onSaved={async (amount) => { await reload(); say(`Expense saved · ${money(amount)}`); go('expenses'); }} />
    );
  } else {
    body = (
      <>
        <div className={b('tabs')} role="tablist" aria-label="Billing">
          {TABS.map(([key, name, line, icon]) => (
            <button key={key} type="button" role="tab" aria-selected={view === key} className={b('tab', view === key && 'on')} data-go={key} data-testid={`s7-bill-tab-${key}`} onClick={() => go(key)}>
              <i><Ico n={icon} /></i><b>{name}</b><small>{line}</small>
            </button>
          ))}
        </div>
        {view === 'home' ? <Home k={data.kpis[period]} go={go} act={act} />
          : view === 'sales' || view === 'purchases' ? (
            <DocList data={data} side={view} filter={filter} setFilter={setFilter} q={q} setQ={setQ} ro={ro} onOpen={open}
              onNew={(t) => act(`new:${t}`)} />
          ) : view === 'expenses' ? <ExpenseList data={data} period={period} ro={ro} onAdd={() => act('expadd')} onDelete={deleteExpense} />
            : view === 'products' ? <Products data={data} sub={sub} setSub={setSub} ro={ro} onAdd={() => setModal({ kind: 'addprod' })} onStock={stock} />
              : view === 'bank' ? (
                <BankView data={data} tab={bankTab} setTab={setBankTab} ro={ro} onAddBank={() => setModal({ kind: 'addbank' })}
                  onImport={() => csvRef.current?.click()} onMatch={match} onIgnore={ignore} />
              ) : <Reports data={data} />}
      </>
    );
  }

  return (
    <div className="obl-root obl-own" onPointerMove={glow} data-testid="s7-billing" data-view={editing ? screen.kind : view}>
      <div className={b('wrap')}>{head}{body}</div>
      <input ref={csvRef} type="file" accept=".csv,text/csv" hidden data-testid="s7-bill-stmt-csv"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void importLines(f); }} />
      <div className={b('toast', toast !== null && 'on')} role="status" aria-live="polite" data-testid="s7-bill-toast">{toast}</div>
      <div className={b('mo', modal !== null && 'on')} onClick={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        {modal === null ? null : (
          <div role="dialog" aria-modal="true" aria-label={modal.kind === 'refused' ? 'Lines refused' : modal.kind}>
            <ModalBody modal={modal} data={data} close={() => setModal(null)} say={say} reload={reload} />
          </div>
        )}
      </div>
    </div>
  );
}

function ModalBody({ modal, data, close, say, reload }: {
  modal: Modal; data: LedgerRead; close: () => void; say: (t: string, long?: boolean) => void; reload: () => Promise<void>;
}): React.ReactElement {
  if (modal.kind === 'hsn') {
    const coded = data.products.filter((p) => p.hsn !== null && p.name !== null);
    return (
      <>
        <h4>HSN / SAC codes in use</h4>
        {coded.length === 0 ? <div className={b('empty')}>No product has an HSN or SAC code yet.</div> : (
          <table className={b('tb')} data-testid="s7-bill-hsn">
            <tbody>
              <tr><th>Code</th><th>Product</th><th className={b('r')}>GST</th></tr>
              {coded.map((p) => <tr key={p.id} data-product={p.id}><td className={b('mono')}>{p.hsn}</td><td>{p.name}</td><td className={b('r')}>{p.gstRate === null ? '—' : `${p.gstRate}%`}</td></tr>)}
            </tbody>
          </table>
        )}
        <button type="button" className={b('btn')} onClick={close}>Close</button>
      </>
    );
  }
  if (modal.kind === 'cats') {
    return (
      <>
        <h4>Expense categories</h4>
        <div className={b('tg')}>{EXPENSE_CATS.map((x) => <button key={x} type="button" tabIndex={-1}>{x}</button>)}</div>
        <p className={b('mono')} style={{ color: 'var(--obl-mut)' }}>Categories used in quick pick and reports.</p>
        <button type="button" className={b('btn')} onClick={close}>Close</button>
      </>
    );
  }
  if (modal.kind === 'addprod') return <AddProduct close={close} say={say} reload={reload} />;
  if (modal.kind === 'addbank') return <AddBank close={close} say={say} reload={reload} />;
  return (
    <>
      <h4>{modal.title}</h4>
      <table className={b('tb')} data-testid="s7-bill-refused">
        <tbody>
          <tr><th>Line</th><th>Why</th></tr>
          {modal.lines.map((l) => <tr key={l.line} data-line={l.line}><td className={b('mono')}>{l.line}</td><td>{l.reason}</td></tr>)}
        </tbody>
      </table>
      <button type="button" className={b('btn')} onClick={close}>Close</button>
    </>
  );
}

/** His "Add product" modal, saved to the catalogue the Inventory sheet shows. No category, unit or rate of tax is chosen for anybody. */
function AddProduct({ close, say, reload }: { close: () => void; say: (t: string, long?: boolean) => void; reload: () => Promise<void> }): React.ReactElement {
  const [f, setF] = useState({ name: '', cat: '', hsn: '', unit: '', rate: '', tax: '', stock: '', min: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>): void => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); };
  const save = async (): Promise<void> => {
    if (f.name.trim() === '') { say('Name is required'); return; }
    const rate = f.rate.trim() === '' ? null : toMinor(f.rate);
    const tax = toNumber(f.tax);
    const stockN = toNumber(f.stock);
    const min = toNumber(f.min);
    if ((rate !== null && Number.isNaN(rate)) || [tax, stockN, min].some((x) => x !== null && Number.isNaN(x))) { say('Rate, tax, stock and reorder level must be numbers'); return; }
    const r = await send('POST', '/api/catalogue/products', { name: f.name, category: f.cat, hsn: f.hsn, unit: f.unit, rateMinor: rate, gstRate: tax, quantity: stockN, moq: min });
    if (!r.ok) { say(r.error, true); return; }
    close();
    await reload();
    say('Product added');
  };
  const field = (k: keyof typeof f, label: string, ph: string, testid?: string): React.ReactElement => (
    <label className={b('f')}>{label}<input className={b('in')} value={f[k]} placeholder={ph} onChange={set(k)} data-testid={testid} /></label>
  );
  return (
    <>
      <h4>Add product</h4>
      <div className={b('fg', 'c2')}>
        {field('name', 'Name', '', 's7-bill-np-name')}{field('cat', 'Category', 'e.g. Fabric')}{field('hsn', 'HSN/SAC', 'e.g. 5007')}{field('unit', 'Unit', 'e.g. mtr')}
        {field('rate', 'Rate (₹)', '0', 's7-bill-np-rate')}{field('tax', 'Tax %', '—')}{field('stock', 'Opening stock', 'Leave empty if not counted', 's7-bill-np-stock')}{field('min', 'Reorder level', '0')}
      </div>
      <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
        <button type="button" className={b('btn')} onClick={() => { void save(); }} data-testid="s7-bill-np-save">Save product</button>
        <button type="button" className={b('btn', 'sec2')} onClick={close}>Cancel</button>
      </div>
    </>
  );
}

/** His "Add bank account": only the last four digits of the number are kept. */
function AddBank({ close, say, reload }: { close: () => void; say: (t: string, long?: boolean) => void; reload: () => Promise<void> }): React.ReactElement {
  const [name, setName] = useState('');
  const [acc, setAcc] = useState('');
  const [ifsc, setIfsc] = useState('');
  const save = async (): Promise<void> => {
    if (name.trim() === '') { say('Name is required'); return; }
    const r = await send('POST', '/api/ledger/bank-accounts', { name, accountNumber: acc, ifsc });
    if (!r.ok) { say(r.error, true); return; }
    close();
    await reload();
    say('Bank added');
  };
  return (
    <>
      <h4>Add bank account</h4>
      <div className={b('fg')}>
        <label className={b('f')}>Account name<input className={b('in')} value={name} onChange={(e) => setName(e.target.value)} data-testid="s7-bill-nb-name" /></label>
        <label className={b('f')}>Account number (last 4 digits shown)<input className={b('in')} inputMode="numeric" value={acc} onChange={(e) => setAcc(e.target.value)} data-testid="s7-bill-nb-acc" /></label>
        <label className={b('f')}>IFSC<input className={b('in')} value={ifsc} onChange={(e) => setIfsc(e.target.value)} /></label>
      </div>
      <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
        <button type="button" className={b('btn')} onClick={() => { void save(); }} data-testid="s7-bill-nb-save">Save</button>
        <button type="button" className={b('btn', 'sec2')} onClick={close}>Cancel</button>
      </div>
    </>
  );
}

