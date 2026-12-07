'use client';

/**
 * His Add Expense (`expAdd()`): basic details, his transaction types, the
 * directory or a name typed, his categories and quick picks, the GST number,
 * "Create a voucher for this expense", the additional details and his GST
 * chips, notes, the receipt (uploaded to the studio's files, as Billing's
 * receipts already are), his month calendar and the recent expenses — the
 * studio's own, from the server.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { uploadFile } from '../../../lib/files';
import { EXPENSE_CATS, EXPENSE_GST, EXPENSE_MODES, type LedgerRead, type PartyKind } from '../../../lib/ledger';
import { fd, money, toMinor } from '../../../lib/ledger-math';
import { Ico, b } from './parts';

interface Form {
  spentOn: string; spentAt: string; amount: string; paidBy: string; party: string; vendorName: string; category: string;
  gstin: string; voucher: boolean; department: string; expenseType: string; gst: string; note: string;
}

export function ExpenseForm({ data, ro, pickOnOpen, onCancel, onSaved, say, goExpenses }: {
  data: LedgerRead; ro: boolean; pickOnOpen: boolean;
  onCancel: () => void; onSaved: (amountMinor: number) => Promise<void>; say: (t: string, long?: boolean) => void; goExpenses: () => void;
}): React.ReactElement {
  const [f, setF] = useState<Form>({ spentOn: data.today, spentAt: '', amount: '', paidBy: '', party: '', vendorName: '', category: 'Miscellaneous',
    gstin: '', voucher: false, department: '', expenseType: '', gst: '', note: '' });
  const [month, setMonth] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ fileId: string; name: string; url: string | null } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]): void => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => { if (pickOnOpen) window.setTimeout(() => fileRef.current?.click(), 50); }, [pickOnOpen]);
  useEffect(() => () => { if (receipt?.url != null) URL.revokeObjectURL(receipt.url); }, [receipt]);

  const amountMinor = toMinor(f.amount);
  const shown = Number.isNaN(amountMinor) ? 0 : amountMinor;
  const parties = [...data.parties.customers, ...data.parties.suppliers];
  const recent = useMemo(() => [...data.expenses].sort((a, x) => (a.spentOn < x.spentOn ? 1 : -1)).slice(0, 5), [data.expenses]);

  const M = month ?? f.spentOn.slice(0, 7);
  const y = Number(M.slice(0, 4));
  const m = Number(M.slice(5, 7)) - 1;
  const first = new Date(y, m, 1).getDay();
  const dim = new Date(y, m + 1, 0).getDate();
  const shift = (n: number): void => { const d = new Date(y, m + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };

  const attach = async (file: File): Promise<void> => {
    const pdf = file.type === 'application/pdf';
    setUploading(true);
    const up = await uploadFile(file, { kind: pdf ? 'document' : 'picture' });
    setUploading(false);
    if (!up.ok) { say(`The receipt was not attached: ${up.error}`, true); return; }
    setReceipt({ fileId: up.file.id, name: file.name, url: pdf ? null : URL.createObjectURL(file) });
    say('Receipt attached');
  };

  const save = async (): Promise<void> => {
    if (Number.isNaN(amountMinor) || amountMinor <= 0) { say('Enter an amount first'); return; }
    if (f.paidBy === '') { say('Choose the transaction type'); return; }
    const [kind, id] = f.party === '' ? [null, null] : f.party.split(':');
    setSaving(true);
    const r = await fetch('/api/ledger/expenses', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        spentOn: f.spentOn, spentAt: f.spentAt === '' ? null : f.spentAt, amountMinor, paidBy: f.paidBy,
        party: kind === null || id === null || id === undefined ? null : { kind: kind as PartyKind, id }, vendorName: f.vendorName, category: f.category,
        gstin: f.gstin, voucher: f.voucher, department: f.department, expenseType: f.expenseType, gstRate: f.gst === '' ? null : Number(f.gst),
        note: f.note, receiptFileId: receipt?.fileId ?? null,
      }),
    }).catch(() => null);
    setSaving(false);
    if (r === null) { say('The studio could not be reached. Check the connection and try again.', true); return; }
    if (!r.ok) { const e = await r.json().catch(() => ({})) as { error?: string }; say(e.error ?? 'The expense did not save.', true); return; }
    await onSaved(amountMinor);
  };

  return (
    <div data-testid="s7-bill-expense-form">
      <div className={b('bar')}>
        <button type="button" className={b('btn', 'sec2')} onClick={onCancel}>← Cancel</button>
        <b style={{ font: '600 17px var(--obl-fb)' }}>Add Expense</b>
        <span className={b('mono')} style={{ color: 'var(--obl-mut)' }}>Track every business expense and stay on top of your finances</span>
        <span style={{ flex: 1 }} />
        <button type="button" className={b('btn', 'sec2')} onClick={() => fileRef.current?.click()} disabled={uploading}>Attach receipt</button>
        <button type="button" className={b('btn')} onClick={() => { void save(); }} disabled={ro || saving || uploading} data-testid="s7-bill-expense-save">Save Expense</button>
      </div>
      <div className={b('sum3', 'bx')} style={{ padding: '12px 16px' }}>
        <div><small>Total amount</small><b data-testid="s7-bill-expense-total">{money(shown)}</b></div>
        <div><small>Transaction date</small><b>{fd(f.spentOn)}</b></div>
        <div><small>Category</small><b>{f.category}</b></div>
      </div>
      <div className={b('exg')}>
        <div>
          <div className={b('bx', 'card')}>
            <h4>1. Basic details</h4>
            <div className={b('fg', 'c3')}>
              <label className={b('f')}>Date *<input className={b('in')} type="date" value={f.spentOn} onChange={(e) => { set('spentOn', e.target.value === '' ? data.today : e.target.value); setMonth(null); }} /></label>
              <label className={b('f')}>Time<input className={b('in')} type="time" value={f.spentAt} onChange={(e) => set('spentAt', e.target.value)} /></label>
              <label className={b('f')}>Amount *<input className={b('in')} inputMode="decimal" placeholder="0" value={f.amount} onChange={(e) => set('amount', e.target.value)} data-testid="s7-bill-expense-amount" /></label>
            </div>
            <div style={{ margin: '12px 0 4px', font: '600 11px var(--obl-fb)' }}>Transaction type *</div>
            <div className={b('tg')}>
              {EXPENSE_MODES.map((x) => <button key={x} type="button" className={b(f.paidBy === x && 'on')} data-mode={x} aria-pressed={f.paidBy === x} onClick={() => set('paidBy', x)}>{x}</button>)}
            </div>
            <div className={b('fg', 'c2')} style={{ marginTop: 12 }}>
              <label className={b('f')}>Company / person <small>Optional · link to a buyer or supplier</small>
                <select className={b('in')} value={f.party} onChange={(e) => set('party', e.target.value)} data-testid="s7-bill-expense-party">
                  <option value="">Select from directory</option>
                  {parties.map((p) => <option key={`${p.kind}:${p.id}`} value={`${p.kind}:${p.id}`}>{p.name}</option>)}
                </select>
              </label>
              <label className={b('f')}>Paid to / description<input className={b('in')} placeholder="Not linked, enter manually" value={f.vendorName} onChange={(e) => set('vendorName', e.target.value)} data-testid="s7-bill-expense-who" /></label>
            </div>
            <label className={b('f')} style={{ marginTop: 10 }}>Category *
              <select className={b('in')} value={f.category} onChange={(e) => set('category', e.target.value)} data-testid="s7-bill-expense-category">
                {EXPENSE_CATS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
            <div style={{ margin: '10px 0 4px', font: '600 11px var(--obl-fb)' }}>Quick categories</div>
            <div className={b('tg')}>
              {EXPENSE_CATS.slice(0, 10).map((x) => <button key={x} type="button" className={b(f.category === x && 'on')} data-cat={x} onClick={() => set('category', x)}>{x}</button>)}
            </div>
            <div className={b('fg', 'c2')} style={{ marginTop: 12 }}>
              <label className={b('f')}>GST number<input className={b('in')} placeholder="Optional" value={f.gstin} onChange={(e) => set('gstin', e.target.value)} /></label>
              <label className={b('f')} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 22 }}>
                <input type="checkbox" checked={f.voucher} onChange={(e) => set('voucher', e.target.checked)} data-testid="s7-bill-expense-voucher" /> Create a voucher for this expense
              </label>
            </div>
          </div>
          <div className={b('bx', 'card')}>
            <h4>2. Additional details</h4>
            <div className={b('fg', 'c2')}>
              <label className={b('f')}>Department / team<input className={b('in')} placeholder="Optional" value={f.department} onChange={(e) => set('department', e.target.value)} /></label>
              <label className={b('f')}>Expense type<input className={b('in')} placeholder="Optional" value={f.expenseType} onChange={(e) => set('expenseType', e.target.value)} /></label>
            </div>
            <div className={b('tg')} style={{ marginTop: 10 }}>
              {EXPENSE_GST.map((x) => (
                <button key={x} type="button" className={b(f.gst === String(x) && 'on')} data-tax={x} aria-pressed={f.gst === String(x)}
                  onClick={() => set('gst', f.gst === String(x) ? '' : String(x))}>GST {x}%</button>
              ))}
            </div>
          </div>
          <div className={b('bx', 'card')}>
            <h4>3. Notes</h4>
            <textarea className={b('in')} placeholder="Optional notes" value={f.note} onChange={(e) => set('note', e.target.value)} />
          </div>
          <div className={b('bx', 'card')}>
            <h4>Attached receipt</h4>
            <div className={b('tg')}><button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}><Ico n="up" /> {uploading ? 'Uploading…' : 'Attach file'}</button></div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" hidden data-testid="s7-bill-expense-receipt"
              onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file !== undefined) void attach(file); }} />
          </div>
        </div>
        <div>
          <div className={b('bx', 'card')}>
            <h4>Receipt preview</h4>
            <div className={b('rc')}>
              {receipt === null ? 'No receipt attached yet.' : receipt.url === null ? receipt.name : (
                // eslint-disable-next-line @next/next/no-img-element
                <img alt="Receipt" src={receipt.url} />
              )}
            </div>
          </div>
          <div className={b('bx', 'card')}>
            <div className={b('rowl')} style={{ padding: '0 0 8px' }}>
              <b>{new Date(y, m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</b>
              <span className={b('a')}><button type="button" className={b('x')} aria-label="Previous month" onClick={() => shift(-1)}>‹</button> <button type="button" className={b('x')} aria-label="Next month" onClick={() => shift(1)}>›</button></span>
            </div>
            <div className={b('cal')}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <b key={`${d}${i}`}>{d}</b>)}
              {Array.from({ length: first }, (_, i) => <button key={`o${i}`} type="button" className={b('o')} disabled aria-hidden="true" />)}
              {Array.from({ length: dim }, (_, i) => {
                const day = `${y}-${String(m + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
                return <button key={day} type="button" data-day={day} className={b(day === f.spentOn && 'on', day === data.today && 'td')} onClick={() => set('spentOn', day)}>{i + 1}</button>;
              })}
            </div>
          </div>
          <div className={b('bx', 'card')}>
            <div className={b('rowl')} style={{ padding: '0 0 4px' }}>
              <b>Recent expenses</b>
              <span className={b('a')} style={{ font: '600 11px var(--obl-fb)', color: 'var(--obl-navy)', cursor: 'pointer' }} role="link" tabIndex={0}
                onClick={goExpenses} onKeyDown={(e) => { if (e.key === 'Enter') goExpenses(); }}>View all</span>
            </div>
            {recent.length === 0 ? <div className={b('empty')} style={{ padding: 12 }}>No expenses recorded yet.</div> : recent.map((r) => (
              <div className={b('rowl')} key={r.id}>
                <span className={b('d')} style={{ background: 'var(--obl-navy)' }} />
                <div><b>{r.category}</b><small>{fd(r.spentOn)}</small></div>
                <span className={b('a')}>{money(r.amountMinor, r.currency)}</span>
              </div>
            ))}
          </div>
          <div className={b('bx', 'card')}>
            <h4>Smart tips</h4>
            <ul className={b('tip')} style={{ margin: 0, paddingLeft: 16 }}>
              <li>Link this expense to a buyer or supplier to keep your records organised.</li>
              <li>Add GST details for accurate tax reporting.</li>
              <li>Attach a receipt to improve record keeping.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
