'use client';

/**
 * BILLING'S CREATE FORMS — preview36 completion (17171–17235, `billDoc`): a
 * cash expense, a voucher for a payment with no bill, a purchase order issued
 * to anybody, and sending a sales bill by email.
 *
 * The fields are the design's, in its order, each saved for the team by the
 * API (migration 0134). Where the design's form says something nothing
 * records, it is not drawn: a voucher is never "Approved" by the product (the
 * person writing it types who approved it), and an expense has no constant
 * "Logged" status. The design's own options are the only ones offered for how
 * money was paid.
 *
 * Tags are identities: a production by id, a scene by its derived key (read
 * from `/api/project-refs`, as paper bills do), a character by id. A line of
 * an order keeps a client-side id for its React key, never its description —
 * a key built from a field being typed loses the field's focus on every
 * keystroke.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { BILLING_ACTION_SLOT, ISSUED_TO_LABEL } from '../lib/billing-forms';
import { uploadFile } from '../lib/files';
import { moneyExact } from '../lib/money';
import { newId } from '../lib/new-id';
import { addedBy } from '../lib/tailors';
import { KeptFileView } from './BillingPreview';
import { ConfirmAction } from './ConfirmAction';
import { InHeadSlot } from './HeadSlot';
import { MailState } from './MailState';
import { useFileUrl } from './ServerMedia';
import { TOAST_EVENT } from './Toast';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;
const day = (iso: string): string =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const today = (): string => new Date().toISOString().slice(0, 10);
/** Rupees (or any major unit) as typed, to minor units; null when it is not an amount. */
const toMinor = (typed: string): number | null => {
  const n = Number(typed.replace(/[,\s₹]/g, ''));
  return typed.trim() === '' || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100);
};
const MAX_RECEIPT_BYTES = 20 * 1024 * 1024;

export const EXPENSE_CATEGORIES = ['Fabric', 'Trims', 'Tailoring', 'Transport', 'Food', 'Rentals', 'Dry-clean', 'Other'] as const;
export const EXPENSE_PAID_BY = ['Cash', 'UPI', 'Card', 'Company account'] as const;
export const VOUCHER_MODES = ['Cash', 'UPI', 'Card', 'Bank transfer'] as const;
const ORDER_UNITS = ['pc', 'm', 'set', 'pair', 'lot', 'kg', 'hr'] as const;

export interface Production { id: string; title: string }

/* ── a production's scenes and characters, for the tag selects ──────────── */

interface Refs { hasScript: boolean; scenes: { key: string; label: string }[]; characters: { id: string; name: string }[] }

/** Each production's refs, fetched once per production however often the page re-renders. */
function useRefs(projectIds: readonly string[]): Map<string, Refs | 'unread'> {
  const [refs, setRefs] = useState<Map<string, Refs | 'unread'>>(new Map());
  const asked = useRef(new Set<string>());
  const wanted = [...new Set(projectIds.filter((id) => id !== ''))].sort().join(',');
  useEffect(() => {
    for (const id of wanted === '' ? [] : wanted.split(',')) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void fetch(`/api/project-refs/${id}`).then(async (r) => {
        const body = r.ok ? ((await r.json()) as Refs) : null;
        setRefs((m) => new Map(m).set(id, body ?? 'unread'));
      }, () => { setRefs((m) => new Map(m).set(id, 'unread')); });
    }
  }, [wanted]);
  return refs;
}

interface Tags { projectId: string; sceneKey: string; characterId: string }
const NO_TAGS: Tags = { projectId: '', sceneKey: '', characterId: '' };

/** The design's "Tag to": a production, then a scene and a character of it. */
function TagFields({ productions, tags, onChange, refs, testid, needsProduction = false }: {
  productions: readonly Production[]; tags: Tags; onChange: (t: Tags) => void; refs: Map<string, Refs | 'unread'>; testid: string; needsProduction?: boolean;
}): React.ReactElement {
  const r = tags.projectId === '' ? undefined : refs.get(tags.projectId);
  const pick = (empty: string, n: number): string => (tags.projectId === '' ? 'Choose a production first' : r === undefined ? 'Reading…' : r === 'unread' ? 'Could not be read' : n === 0 ? empty : 'None');
  return (
    <div className="bpv__grid" role="group" aria-label="Tag to">
      <label className="bpv__field"><span>Production{needsProduction ? '' : ' (optional)'}</span>
        <select className="phx__input" value={tags.projectId} data-testid={`${testid}-project`}
          onChange={(e) => onChange({ projectId: e.target.value, sceneKey: '', characterId: '' })}>
          <option value="">{needsProduction ? 'Choose a production' : 'None'}</option>
          {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select></label>
      <label className="bpv__field"><span>Scene</span>
        <select className="phx__input" value={tags.sceneKey} data-testid={`${testid}-scene`}
          disabled={r === undefined || r === 'unread' || r.scenes.length === 0} onChange={(e) => onChange({ ...tags, sceneKey: e.target.value })}>
          <option value="">{pick('No scenes read yet', r !== undefined && r !== 'unread' ? r.scenes.length : 0)}</option>
          {r === undefined || r === 'unread' ? null : r.scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select></label>
      <label className="bpv__field"><span>Character</span>
        <select className="phx__input" value={tags.characterId} data-testid={`${testid}-character`}
          disabled={r === undefined || r === 'unread' || r.characters.length === 0} onChange={(e) => onChange({ ...tags, characterId: e.target.value })}>
          <option value="">{pick('No characters yet', r !== undefined && r !== 'unread' ? r.characters.length : 0)}</option>
          {r === undefined || r === 'unread' ? null : r.characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
    </div>
  );
}

interface Tagged { projectId: string | null; projectTitle: string | null; sceneKey: string | null; characterName: string | null }

/** "Harbour Lights · 12 · INT. … · Vesna": the production's title, the scene's own label, the character. */
function taggedTo(t: Tagged, refs: Map<string, Refs | 'unread'>): string {
  if (t.projectId === null) return 'Not tagged';
  const r = refs.get(t.projectId);
  const scene = t.sceneKey === null ? null : r === undefined ? 'Reading…' : r === 'unread' ? 'Scene could not be read'
    : r.scenes.find((s) => s.key === t.sceneKey)?.label ?? 'A scene no longer in the script';
  return [t.projectTitle ?? 'A production', scene, t.characterName].filter((x): x is string => x !== null).join(' · ');
}

function useRecords<T>(url: string, key: string): { rows: T[] | null; failed: boolean; reload: () => Promise<void> } {
  const [rows, setRows] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const r = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setFailed(false);
    setRows((((await r.json()) as Record<string, unknown>)[key] as T[] | undefined) ?? []);
  }, [url, key]);
  useEffect(() => { void reload(); }, [reload]);
  return { rows, failed, reload };
}

/** The receipt, opened from its own presigned link — the file is the studio's, read through its own route. */
function ReceiptLink({ fileId, testid }: { fileId: string; testid: string }): React.ReactElement {
  const { url, error } = useFileUrl(fileId);
  if (error !== null) return <span className="tprof__muted" role="note">Receipt could not be opened</span>;
  if (url === null) return <span className="tprof__muted" aria-busy="true">Receipt…</span>;
  return <a className="button button--ghost button--sm" href={url} target="_blank" rel="noopener noreferrer" data-testid={testid}>Receipt</a>;
}

/* ── a cash expense ─────────────────────────────────────────────────────── */

interface Expense extends Tagged {
  id: string; reference: string; spentOn: string; place: string | null; vendorName: string; purpose: string | null; category: string;
  quantity: number | null; amountMinor: number; currency: string; paidBy: string; description: string | null;
  receipt: { fileId: string; fileName: string; fileType: string } | null; createdAt: string; createdBy: string;
}

const BLANK_EXPENSE = () => ({ spentOn: today(), place: '', vendorName: '', purpose: '', category: 'Fabric', quantity: '', amount: '', currency: 'INR', paidBy: 'Cash', description: '' });

export function CashExpenses({ productions }: { productions: readonly Production[] }): React.ReactElement {
  const { rows, failed, reload } = useRecords<Expense>('/api/cash-expenses', 'expenses');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(BLANK_EXPENSE);
  const [tags, setTags] = useState<Tags>(NO_TAGS);
  const [receipt, setReceipt] = useState<{ fileId: string; fileName: string; fileType: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const refs = useRefs([tags.projectId, ...(rows ?? []).map((e) => e.projectId ?? '')]);
  const set = (k: keyof ReturnType<typeof BLANK_EXPENSE>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (): Promise<void> => {
    if (form.vendorName.trim() === '') { setProblem('Name the vendor.'); return; }
    const amountMinor = toMinor(form.amount);
    if (amountMinor === null) { setProblem('Give the amount, as a number.'); return; }
    const quantity = form.quantity.trim() === '' ? null : Number(form.quantity);
    if (quantity !== null && !(quantity > 0)) { setProblem('A quantity is a number above 0.'); return; }
    const r = await fetch('/api/cash-expenses', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        spentOn: form.spentOn, place: form.place.trim() || null, vendorName: form.vendorName.trim(), purpose: form.purpose.trim() || null,
        category: form.category, quantity, amountMinor, currency: form.currency, paidBy: form.paidBy, description: form.description.trim() || null,
        receiptFileId: receipt?.fileId ?? null, projectId: tags.projectId || null, sceneKey: tags.sceneKey || null, characterId: tags.characterId || null,
      }),
    });
    if (!r.ok) { setProblem(await errorOf(r, 'Not saved.')); return; }
    setForm(BLANK_EXPENSE()); setTags(NO_TAGS); setReceipt(null); setProblem(null); setOpen(false); toast('Expense logged');
    await reload();
  };
  const remove = async (e: Expense): Promise<void> => {
    const r = await fetch(`/api/cash-expenses/${e.id}`, { method: 'DELETE' });
    if (!r.ok) { setProblem(await errorOf(r, 'Not deleted.')); return; }
    toast('Deleted'); await reload();
  };

  return (
    <section className="tprof__panel" data-testid="cash-expenses">
      <div className="tlib__toolbar">
        <h3 className="tprof__panel-title">Logged expenses {rows === null ? null : <span className="tprof__pill">{rows.length}</span>}</h3>
        <InHeadSlot id={BILLING_ACTION_SLOT}>
          <button type="button" className="button button--primary button--sm" aria-expanded={open} data-testid="cash-expenses-new" onClick={() => setOpen((o) => !o)}>{open ? 'Close' : '＋ New expense'}</button>
        </InHeadSlot>
      </div>
      {open ? (
        <div className="bpv__form ledger-form" data-testid="cash-expense-form">
          <div className="bpv__grid">
            <label className="bpv__field"><span>Date</span><input className="phx__input" type="date" value={form.spentOn} data-testid="cash-expense-date" onChange={set('spentOn')} /></label>
            <label className="bpv__field"><span>Location</span><input className="phx__input" value={form.place} maxLength={200} placeholder="Where was it spent?" data-testid="cash-expense-place" onChange={set('place')} /></label>
            <label className="bpv__field"><span>Vendor name</span><input className="phx__input" value={form.vendorName} maxLength={200} data-testid="cash-expense-vendor" onChange={set('vendorName')} /></label>
            <label className="bpv__field"><span>Purpose</span><input className="phx__input" value={form.purpose} maxLength={300} data-testid="cash-expense-purpose" onChange={set('purpose')} /></label>
            <label className="bpv__field"><span>Category</span>
              <select className="phx__input" value={form.category} data-testid="cash-expense-category" onChange={set('category')}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select></label>
            <label className="bpv__field"><span>Quantity</span><input className="phx__input" inputMode="decimal" value={form.quantity} data-testid="cash-expense-quantity" onChange={set('quantity')} /></label>
            <label className="bpv__field"><span>Amount</span><input className="phx__input" inputMode="decimal" value={form.amount} data-testid="cash-expense-amount" onChange={set('amount')} /></label>
            <label className="bpv__field"><span>Currency</span><input className="phx__input" value={form.currency} maxLength={3} data-testid="cash-expense-currency" onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} /></label>
            <label className="bpv__field"><span>Paid by</span>
              <select className="phx__input" value={form.paidBy} data-testid="cash-expense-paid-by" onChange={set('paidBy')}>
                {EXPENSE_PAID_BY.map((m) => <option key={m} value={m}>{m}</option>)}
              </select></label>
            <label className="bpv__field bpv__field--wide"><span>Description</span><input className="phx__input" value={form.description} maxLength={1000} data-testid="cash-expense-description" onChange={set('description')} /></label>
          </div>
          <label className="button button--ghost button--sm bpv__pick">
            {uploading ? 'Uploading…' : receipt === null ? 'Receipt (optional): an image or a PDF' : `Receipt: ${receipt.fileName}`}
            <input type="file" accept="image/png,image/jpeg,application/pdf" className="visually-hidden" data-testid="cash-expense-receipt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f === undefined) return;
                if (f.size > MAX_RECEIPT_BYTES) { setProblem('That file is over 20 MB; receipts are kept up to 20 MB.'); return; }
                setProblem(null); setUploading(true);
                void uploadFile(f, { kind: 'document' }).then((up) => {
                  setUploading(false);
                  if (!up.ok) setProblem(`The receipt was not uploaded: ${up.error}`);
                  else setReceipt({ fileId: up.file.id, fileName: f.name, fileType: f.type });
                });
              }} />
          </label>
          {receipt === null ? null : <div className="bpv__stage"><KeptFileView file={receipt} title="The receipt" /></div>}
          <p className="ledger-sub">Tag to</p>
          <TagFields productions={productions} tags={tags} onChange={setTags} refs={refs} testid="cash-expense" />
          {problem === null ? null : <p className="tlib__error" role="alert" data-testid="cash-expense-problem">{problem}</p>}
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--ghost button--sm" onClick={() => { setOpen(false); setProblem(null); }}>Cancel</button>
            <button type="button" className="button button--primary button--sm" disabled={uploading} data-testid="cash-expense-save" onClick={() => { void save(); }}>Save expense</button>
          </div>
        </div>
      ) : null}
      {failed ? <p className="tlib__error" role="alert" data-testid="cash-expenses-failed">The expenses could not be read. Reload to try again.</p> : null}
      {rows !== null && rows.length === 0 ? <p className="tlib__empty" data-testid="cash-expenses-empty">No expenses logged yet. Log cash spent at a market, a stall or on the road.</p> : null}
      {(rows ?? []).length === 0 ? null : (
        <div className="phx__table-wrap">
          <table className="phx__table">
            <thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">Vendor</th><th scope="col">Tagged to</th><th scope="col">Paid by</th><th scope="col">Amount</th><th scope="col" aria-label="Actions" /></tr></thead>
            <tbody>
              {(rows ?? []).map((e) => (
                <tr key={e.id} data-testid="cash-expense" data-expense={e.id}>
                  <td><b className="tprof__mono">{e.reference}</b><br /><span className="tprof__muted">{addedBy(e.createdBy, e.createdAt)}</span></td>
                  <td>{day(e.spentOn)}</td>
                  <td>{e.vendorName}{e.place === null ? null : <span className="tprof__muted"> · {e.place}</span>}<br /><span className="tprof__muted">{[e.category, e.purpose].filter((x) => x !== null).join(' · ')}</span></td>
                  <td className="tprof__muted">{taggedTo(e, refs)}</td>
                  <td>{e.paidBy}</td>
                  <td data-testid={`cash-expense-amount-${e.id}`}>{moneyExact(e.amountMinor, e.currency)}{e.quantity === null ? null : <span className="tprof__muted"> · ×{e.quantity}</span>}</td>
                  <td className="tlib__actions">
                    {e.receipt === null ? null : <ReceiptLink fileId={e.receipt.fileId} testid={`cash-expense-receipt-${e.id}`} />}
                    <ConfirmAction label="Delete" confirmLabel="Delete expense" consequence={`Delete ${e.reference}? Its receipt goes with it.`}
                      testid={`cash-expense-delete-${e.id}`} onConfirm={() => { void remove(e); }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ── a voucher for a payment with no bill ───────────────────────────────── */

interface NoBillVoucher extends Tagged {
  id: string; reference: string; paidOn: string; paidTo: string; amountMinor: number; currency: string; payMode: string;
  purpose: string; approvedBy: string | null; createdAt: string; createdBy: string;
}

const BLANK_VOUCHER = () => ({ paidTo: '', paidOn: today(), amount: '', currency: 'INR', payMode: 'Cash', purpose: '', approvedBy: '' });

export function NoBillVouchers({ productions }: { productions: readonly Production[] }): React.ReactElement {
  const { rows, failed, reload } = useRecords<NoBillVoucher>('/api/cash-vouchers', 'vouchers');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(BLANK_VOUCHER);
  const [tags, setTags] = useState<Tags>(NO_TAGS);
  const [problem, setProblem] = useState<string | null>(null);
  const refs = useRefs([tags.projectId, ...(rows ?? []).map((v) => v.projectId ?? '')]);
  const set = (k: keyof ReturnType<typeof BLANK_VOUCHER>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (): Promise<void> => {
    if (form.paidTo.trim() === '') { setProblem('Say who was paid.'); return; }
    const amountMinor = toMinor(form.amount);
    if (amountMinor === null) { setProblem('Give the amount, as a number.'); return; }
    if (form.purpose.trim() === '') { setProblem('Say what it was for, and why there is no bill.'); return; }
    const r = await fetch('/api/cash-vouchers', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        paidTo: form.paidTo.trim(), paidOn: form.paidOn, amountMinor, currency: form.currency, payMode: form.payMode, purpose: form.purpose.trim(),
        approvedBy: form.approvedBy.trim() || null, projectId: tags.projectId || null, sceneKey: tags.sceneKey || null, characterId: tags.characterId || null,
      }),
    });
    if (!r.ok) { setProblem(await errorOf(r, 'Not saved.')); return; }
    setForm(BLANK_VOUCHER()); setTags(NO_TAGS); setProblem(null); setOpen(false); toast('Voucher written');
    await reload();
  };
  const remove = async (v: NoBillVoucher): Promise<void> => {
    const r = await fetch(`/api/cash-vouchers/${v.id}`, { method: 'DELETE' });
    if (!r.ok) { setProblem(await errorOf(r, 'Not deleted.')); return; }
    toast('Deleted'); await reload();
  };

  return (
    <section className="tprof__panel" data-testid="no-bill-vouchers">
      <div className="tlib__toolbar">
        <h3 className="tprof__panel-title">Payments with no bill {rows === null ? null : <span className="tprof__pill">{rows.length}</span>}</h3>
        <InHeadSlot id={BILLING_ACTION_SLOT}>
          <button type="button" className="button button--primary button--sm" aria-expanded={open} data-testid="no-bill-new" onClick={() => setOpen((o) => !o)}>{open ? 'Close' : '＋ New voucher'}</button>
        </InHeadSlot>
      </div>
      {open ? (
        <div className="bpv__form ledger-form" data-testid="no-bill-form">
          <div className="bpv__grid">
            <label className="bpv__field"><span>Paid to</span><input className="phx__input" value={form.paidTo} maxLength={200} data-testid="no-bill-paid-to" onChange={set('paidTo')} /></label>
            <label className="bpv__field"><span>Date</span><input className="phx__input" type="date" value={form.paidOn} data-testid="no-bill-date" onChange={set('paidOn')} /></label>
            <label className="bpv__field"><span>Amount</span><input className="phx__input" inputMode="decimal" value={form.amount} data-testid="no-bill-amount" onChange={set('amount')} /></label>
            <label className="bpv__field"><span>Currency</span><input className="phx__input" value={form.currency} maxLength={3} data-testid="no-bill-currency" onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} /></label>
            <label className="bpv__field"><span>Mode</span>
              <select className="phx__input" value={form.payMode} data-testid="no-bill-mode" onChange={set('payMode')}>
                {VOUCHER_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select></label>
            <label className="bpv__field"><span>Purpose</span><input className="phx__input" value={form.purpose} maxLength={300} placeholder="Why no bill? e.g. auto fare, street vendor" data-testid="no-bill-purpose" onChange={set('purpose')} /></label>
            <label className="bpv__field"><span>Approved by</span><input className="phx__input" value={form.approvedBy} maxLength={120} data-testid="no-bill-approved-by" onChange={set('approvedBy')} /></label>
          </div>
          <p className="ledger-sub">Tag to</p>
          <TagFields productions={productions} tags={tags} onChange={setTags} refs={refs} testid="no-bill" />
          {problem === null ? null : <p className="tlib__error" role="alert" data-testid="no-bill-problem">{problem}</p>}
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--ghost button--sm" onClick={() => { setOpen(false); setProblem(null); }}>Cancel</button>
            <button type="button" className="button button--primary button--sm" data-testid="no-bill-save" onClick={() => { void save(); }}>Save voucher</button>
          </div>
        </div>
      ) : null}
      {failed ? <p className="tlib__error" role="alert" data-testid="no-bill-failed">These vouchers could not be read. Reload to try again.</p> : null}
      {rows !== null && rows.length === 0 ? <p className="tlib__empty" data-testid="no-bill-empty">No vouchers for payments without a bill yet.</p> : null}
      {(rows ?? []).length === 0 ? null : (
        <div className="phx__table-wrap">
          <table className="phx__table">
            <thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">Paid to</th><th scope="col">Tagged to</th><th scope="col">Mode</th><th scope="col">Amount</th><th scope="col" aria-label="Actions" /></tr></thead>
            <tbody>
              {(rows ?? []).map((v) => (
                <tr key={v.id} data-testid="no-bill-voucher" data-voucher={v.id}>
                  <td><b className="tprof__mono">{v.reference}</b><br /><span className="tprof__muted">{addedBy(v.createdBy, v.createdAt)}</span></td>
                  <td>{day(v.paidOn)}</td>
                  <td>{v.paidTo}<br /><span className="tprof__muted">{v.purpose}</span></td>
                  <td className="tprof__muted">{taggedTo(v, refs)}</td>
                  <td>{v.payMode}</td>
                  <td>{moneyExact(v.amountMinor, v.currency)}</td>
                  <td className="tlib__actions">
                    <Link className="button button--ghost button--sm" href={`/designer/billing/vouchers/${v.id}/print`} data-testid={`no-bill-print-${v.id}`}>Print voucher</Link>
                    <ConfirmAction label="Delete" confirmLabel="Delete voucher" consequence={`Delete ${v.reference}?`}
                      testid={`no-bill-delete-${v.id}`} onConfirm={() => { void remove(v); }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ── a purchase order issued to anybody ─────────────────────────────────── */

interface Workshop { id: string; name: string; kind: string; retiredAt: string | null }
interface OrderLine { key: string; description: string; quantity: string; unit: string; rate: string }
const blankLine = (): OrderLine => ({ key: newId(), description: '', quantity: '1', unit: 'pc', rate: '' });

/**
 * The design's "Issued to" — Tailor, Freelancer, Vendor, and categories the
 * studio adds — then who it is for. A tailor or a vendor may be a workshop of
 * the network, picked from it so its profile keeps counting the order;
 * anybody else is named.
 */
export function NewPurchaseOrder({ productions, categories, onSaved }: {
  productions: readonly Production[]; categories: readonly string[]; onSaved: () => Promise<void>;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [issuedTo, setIssuedTo] = useState('tailor');
  const [added, setAdded] = useState<string[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [vendorId, setVendorId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [orderedOn, setOrderedOn] = useState(today());
  const [dueOn, setDueOn] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [terms, setTerms] = useState('');
  const [lines, setLines] = useState<OrderLine[]>(() => [blankLine()]);
  const [tags, setTags] = useState<Tags>(NO_TAGS);
  const [problem, setProblem] = useState<string | null>(null);
  const refs = useRefs([tags.projectId]);
  useEffect(() => {
    if (!open) return;
    void fetch('/api/vendors').then(async (r) => {
      if (r.ok) setWorkshops((((await r.json()) as { vendors?: Workshop[] }).vendors ?? []).filter((v) => v.retiredAt === null));
    }).catch(() => undefined);
  }, [open]);
  const named = [...new Set([...categories, ...added])];
  const choice = issuedTo.startsWith('category:') ? 'category' : issuedTo;
  const fromNetwork = choice === 'tailor' ? workshops.filter((w) => w.kind === 'tailor') : choice === 'vendor' ? workshops.filter((w) => w.kind !== 'tailor') : [];
  const setLine = (key: string, patch: Partial<OrderLine>): void => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const amountOf = (l: OrderLine): number | null => { const q = Number(l.quantity); const r = toMinor(l.rate); return Number.isFinite(q) && q > 0 && r !== null ? Math.round(q * r) : null; };
  const draftTotal = lines.reduce((n, l) => n + (amountOf(l) ?? 0), 0);

  const save = async (): Promise<void> => {
    if (tags.projectId === '') { setProblem('Choose the production the order is for.'); return; }
    if (vendorId === '' && partyName.trim() === '') { setProblem('Say who the order is for.'); return; }
    const body: Record<string, unknown> = {
      issuedTo: choice, ...(choice === 'category' ? { category: issuedTo.slice('category:'.length) } : {}),
      ...(vendorId !== '' ? { vendorId } : { partyName: partyName.trim() }),
      orderedOn, dueOn: dueOn || null, currency, note: terms.trim() || null,
      projectId: tags.projectId, sceneKey: tags.sceneKey || null, characterId: tags.characterId || null,
      lines: lines.filter((l) => l.description.trim() !== '').map((l) => ({
        description: l.description.trim(), quantity: Number(l.quantity), unit: l.unit, rateMinor: toMinor(l.rate) ?? -1,
      })),
    };
    const r = await fetch('/api/purchase-orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { setProblem(await errorOf(r, 'Not saved.')); return; }
    setOpen(false); setVendorId(''); setPartyName(''); setDueOn(''); setTerms(''); setLines([blankLine()]); setTags(NO_TAGS); setProblem(null);
    toast('Purchase order issued');
    await onSaved();
  };

  return (
    <>
      <InHeadSlot id={BILLING_ACTION_SLOT}>
        <button type="button" className="button button--primary button--sm" aria-expanded={open} data-testid="po-new" onClick={() => setOpen((o) => !o)}>{open ? 'Close' : '＋ New purchase order'}</button>
      </InHeadSlot>
      {open ? (
        <div className="bpv__form ledger-form" data-testid="po-form">
          <div className="bpv__grid">
            <label className="bpv__field"><span>Issued to</span>
              <select className="phx__input" value={issuedTo} data-testid="po-issued-to" onChange={(e) => { setIssuedTo(e.target.value); setVendorId(''); }}>
                {Object.entries(ISSUED_TO_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                {named.map((c) => <option key={c} value={`category:${c}`}>{c}</option>)}
              </select></label>
            <div className="bpv__field"><span>&nbsp;</span>
              {adding === null
                ? <button type="button" className="button button--ghost button--sm" data-testid="po-add-category" onClick={() => setAdding('')}>+ Add category</button>
                : (
                  <span className="ledger-inline">
                    <input className="phx__input" value={adding} maxLength={60} aria-label="New category" placeholder="e.g. Jewellers" data-testid="po-category-name" onChange={(e) => setAdding(e.target.value)} />
                    <button type="button" className="button button--ghost button--sm" data-testid="po-category-add" onClick={() => {
                      const c = adding.trim();
                      if (c === '') return;
                      setAdded((a) => (a.includes(c) ? a : [...a, c])); setIssuedTo(`category:${c}`); setAdding(null); setVendorId('');
                    }}>Add</button>
                  </span>
                )}
            </div>
            {fromNetwork.length === 0 ? null : (
              <label className="bpv__field"><span>From your network (optional)</span>
                <select className="phx__input" value={vendorId} data-testid="po-workshop" onChange={(e) => setVendorId(e.target.value)}>
                  <option value="">Somebody not in your network</option>
                  {fromNetwork.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select></label>
            )}
            {vendorId !== '' ? null : (
              <label className="bpv__field"><span>Name</span><input className="phx__input" value={partyName} maxLength={200} placeholder="Who is this PO for?" data-testid="po-party" onChange={(e) => setPartyName(e.target.value)} /></label>
            )}
            <label className="bpv__field"><span>PO date</span><input className="phx__input" type="date" value={orderedOn} data-testid="po-date" onChange={(e) => setOrderedOn(e.target.value)} /></label>
            <label className="bpv__field"><span>Delivery by</span><input className="phx__input" type="date" value={dueOn} data-testid="po-due" onChange={(e) => setDueOn(e.target.value)} /></label>
            <label className="bpv__field"><span>Currency</span><input className="phx__input" value={currency} maxLength={3} data-testid="po-currency" onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></label>
          </div>
          <div className="phx__table-wrap">
            <table className="phx__table ledger-lines" data-testid="po-lines">
              <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Unit</th><th scope="col">Rate</th><th scope="col">Amount</th><th scope="col" aria-label="Remove" /></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={l.key} data-testid="po-line" data-line={l.key}>
                    <td><input className="phx__input" value={l.description} maxLength={200} placeholder="Item / service" aria-label={`Line ${i + 1} description`} data-testid="po-line-description" onChange={(e) => setLine(l.key, { description: e.target.value })} /></td>
                    <td><input className="phx__input" inputMode="decimal" value={l.quantity} aria-label={`Line ${i + 1} quantity`} data-testid="po-line-quantity" onChange={(e) => setLine(l.key, { quantity: e.target.value })} /></td>
                    <td><select className="phx__input" value={l.unit} aria-label={`Line ${i + 1} unit`} onChange={(e) => setLine(l.key, { unit: e.target.value })}>{ORDER_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select></td>
                    <td><input className="phx__input" inputMode="decimal" value={l.rate} aria-label={`Line ${i + 1} rate`} data-testid="po-line-rate" onChange={(e) => setLine(l.key, { rate: e.target.value })} /></td>
                    <td className="tprof__mono">{amountOf(l) === null ? '—' : moneyExact(amountOf(l) ?? 0, currency)}</td>
                    <td>{lines.length === 1 ? null : <button type="button" className="button button--ghost button--sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>×</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="tlib__toolbar">
            <button type="button" className="button button--ghost button--sm" data-testid="po-add-line" onClick={() => setLines((ls) => [...ls, blankLine()])}>+ Add line</button>
            <span className="tprof__muted" data-testid="po-draft-total">Total {moneyExact(draftTotal, currency)}</span>
          </div>
          <label className="bpv__field bpv__field--wide"><span>Terms</span><input className="phx__input" value={terms} maxLength={1000} placeholder="Payment & delivery terms" data-testid="po-terms" onChange={(e) => setTerms(e.target.value)} /></label>
          <p className="ledger-sub">Tag to</p>
          <TagFields productions={productions} tags={tags} onChange={setTags} refs={refs} testid="po" needsProduction />
          {problem === null ? null : <p className="tlib__error" role="alert" data-testid="po-problem">{problem}</p>}
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--ghost button--sm" onClick={() => { setOpen(false); setProblem(null); }}>Cancel</button>
            <button type="button" className="button button--primary button--sm" data-testid="po-save" onClick={() => { void save(); }}>Save purchase order</button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/* ── send a sales bill by email ─────────────────────────────────────────── */

export interface LastSend { mailId: string; toEmail: string; at: string }

/**
 * "Send" (the Billing guide's): the bill goes as the mail itself, to the
 * address typed here. Where it is, in the mail's own words, beside it — never
 * "sent" before the mail's row says so.
 */
export function SendBill({ billId, suggested, lastSend, onSent }: {
  billId: string; suggested: string | null; lastSend: LastSend | null; onSent: () => Promise<void>;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(suggested ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (): Promise<void> => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to.trim())) { setProblem('Give an email address.'); return; }
    setBusy(true);
    const r = await fetch(`/api/sales-bills/${billId}/send`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: to.trim() }) });
    setBusy(false);
    if (!r.ok) { setProblem(await errorOf(r, 'Not sent.')); return; }
    setOpen(false); setProblem(null); toast(`Bill queued to ${to.trim()}`);
    await onSent();
  };
  return (
    <span className="ledger-send" data-testid={`sales-bill-send-box-${billId}`}>
      {lastSend === null ? null : (
        <span className="tprof__muted" data-testid={`sales-bill-last-send-${billId}`}>Emailed to {lastSend.toEmail}: <MailState mailId={lastSend.mailId} /></span>
      )}
      {open ? (
        <span className="ledger-inline">
          <input className="phx__input" type="email" value={to} aria-label="Send the bill to" placeholder="client@example.com" data-testid={`sales-bill-email-${billId}`} onChange={(e) => setTo(e.target.value)} />
          <button type="button" className="button button--primary button--sm" disabled={busy} data-testid={`sales-bill-email-send-${billId}`} onClick={() => { void send(); }}>Send</button>
        </span>
      ) : (
        <button type="button" className="button button--ghost button--sm" data-testid={`sales-bill-email-open-${billId}`}
          onClick={() => { setTo((t) => (t === '' ? suggested ?? '' : t)); setOpen(true); }}>{lastSend === null ? 'Send' : 'Send again'}</button>
      )}
      {problem === null ? null : <span className="tlib__error" role="alert">{problem}</span>}
    </span>
  );
}
