'use client';

/**
 * Designer Home's Operations screens (design 6213–6330): Billing's five tabs,
 * Vendors, and the shipments-across-productions half of Courier Partners.
 *
 * ── EVERY FIGURE IS A RECORDED BILL ──
 *
 * Purchase bills are the invoices productions record on their budget; sales
 * bills are what this designer invoices; the summary and expenses figures are
 * computed by the API from those rows and nothing else, per currency. No
 * forecast, no estimate, no figure added across currencies. Where nothing is
 * recorded the screen says so instead of printing a zero that looks measured.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ISSUED_TO_LABEL, orderParty } from '../lib/billing-forms';
import { money } from '../lib/money';
import { CATEGORIES, KIND_LABEL, PO_STATUS_LABEL, addedBy, downloadCsv, dueText, type TailorVendor } from '../lib/tailors';
import { NewPurchaseOrder, SendBill, type LastSend, type Production } from './BillingForms';
import { ConfirmAction } from './ConfirmAction';
import { Monogram } from './Monogram';
import { TOAST_EVENT } from './Toast';
import { hrefFor } from '../lib/entities';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;
const day = (iso: string | null): string => (iso === null ? '—'
  : new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));

function useList<T>(url: string, pick: (body: Record<string, unknown>) => T[]): { rows: T[] | null; failed: boolean; reload: () => Promise<void> } {
  const [rows, setRows] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);
  const picker = useRef(pick);
  const reload = useCallback(async () => {
    const r = await fetch(url).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setRows(picker.current((await r.json()) as Record<string, unknown>));
  }, [url]);
  useEffect(() => { void reload(); }, [reload]);
  return { rows, failed, reload };
}

function State({ failed, empty, testid, children }: { failed: boolean; empty: boolean; testid: string; children: React.ReactNode }): React.ReactElement {
  if (failed) return <p className="tlib__error" role="alert" data-testid={`${testid}-failed`}>Could not load this list. Reload to try again.</p>;
  if (empty) return <p className="tlib__empty" data-testid={`${testid}-empty`}>{children}</p>;
  return <></>;
}

/* ── the tab bar: tabs are URLs ─────────────────────────────────────────── */

export const BILLING_TABS = [
  { key: 'purchase', label: 'Purchase bills', href: '/designer/billing' },
  { key: 'sales', label: 'Sales bills', href: '/designer/billing/sales' },
  { key: 'orders', label: 'Purchase orders', href: '/designer/billing/orders' },
  { key: 'vouchers', label: 'Vouchers', href: '/designer/billing/vouchers' },
  { key: 'expenses', label: 'Expenses', href: '/designer/billing/expenses' },
  /* preview36 layer 26: the sixth tab. Kept in this browser for now (BillingPreview.tsx). */
  { key: 'statements', label: 'Bank statements', href: '/designer/billing/statements' },
] as const;

export function BillingTabs({ current }: { current: (typeof BILLING_TABS)[number]['key'] }): React.ReactElement {
  return (
    <nav className="dbill__tabs" aria-label="Billing" data-testid="billing-tabs">
      {BILLING_TABS.map((t) => (
        <Link key={t.key} href={t.href} className={`dhome__tab${t.key === current ? ' is-current' : ''}`}
          aria-current={t.key === current ? 'page' : undefined} data-testid={`billing-tab-${t.key}`}>{t.label}</Link>
      ))}
    </nav>
  );
}

/* ── summary tiles ──────────────────────────────────────────────────────── */

interface Summary { year: number; byCurrency: { currency: string; billedMinor: number; expensesMinor: number; netMinor: number }[] }

export function BillingSummary(): React.ReactElement {
  const [s, setS] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void (async () => {
      const r = await fetch('/api/billing/summary').catch(() => null);
      if (r === null || !r.ok) { setFailed(true); return; }
      setS((await r.json()) as Summary);
    })();
  }, []);
  if (failed) return <p className="tlib__error" role="alert">Could not load the summary.</p>;
  if (s === null) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  if (s.byCurrency.length === 0) {
    return <p className="tprof__muted" data-testid="billing-summary-empty">No bills recorded this year — billed, expenses and net appear once there are.</p>;
  }
  return (
    <div className="dhome__tiles" data-testid="billing-summary">
      {s.byCurrency.map((c) => (
        <div key={c.currency} className="dhome__tile" data-currency={c.currency}>
          <span className="dhome__label">{c.currency} · {s.year}</span>
          <span data-testid={`billing-billed-${c.currency}`}>Billed {money(c.billedMinor, c.currency)}</span>
          <span data-testid={`billing-expenses-${c.currency}`}>Expenses {money(c.expensesMinor, c.currency)}</span>
          <strong data-testid={`billing-net-${c.currency}`}>Net {money(c.netMinor, c.currency)}</strong>
        </div>
      ))}
      <p className="tprof__muted">From recorded bills only.</p>
    </div>
  );
}

/* ── purchase bills ─────────────────────────────────────────────────────── */

interface PurchaseBill {
  id: string; scriptId: string; projectTitle: string; payee: string | null; vendorId: string | null; vendorName: string | null;
  reference: string | null; amountMinor: number; currency: string; incurredOn: string; dueOn: string | null; paidOn: string | null;
  state: 'current' | 'corrected' | 'withdrawn'; payStatus: 'paid' | 'overdue' | 'pending'; createdAt: string; createdBy: string;
}
const PAY_LABEL = { paid: 'Paid', overdue: 'Overdue', pending: 'Pending' } as const;
const STATE_LABEL = { current: null, corrected: 'Corrected — superseded', withdrawn: 'Withdrawn' } as const;

export function PurchaseBills(): React.ReactElement {
  const { rows, failed, reload } = useList<PurchaseBill>('/api/purchase-bills', (b) => b['bills'] as PurchaseBill[]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'overdue' | 'paid'>('all');
  const [error, setError] = useState<string | null>(null);
  const shown = (rows ?? []).filter((b) => filter === 'all' || (b.state === 'current' && b.payStatus === filter));
  const count = (k: 'pending' | 'overdue' | 'paid'): number => (rows ?? []).filter((b) => b.state === 'current' && b.payStatus === k).length;

  const markPaid = async (b: PurchaseBill): Promise<void> => {
    const r = await fetch(`/api/spend-payment/${b.id}/payment`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paidOn: new Date().toISOString().slice(0, 10) }),
    });
    if (!r.ok) { setError(await errorOf(r, 'Not marked.')); return; }
    setError(null); toast('Marked paid');
    await reload();
  };

  return (
    <section className="tprof__panel" data-testid="purchase-bills">
      <div className="tlib__toolbar">
        <div className="tlib__chips" role="group" aria-label="Filter by payment">
          {(['all', 'pending', 'overdue', 'paid'] as const).map((k) => (
            <button key={k} type="button" className={`tlib__chip${filter === k ? ' is-current' : ''}`} aria-pressed={filter === k}
              data-testid={`purchase-bills-filter-${k}`} onClick={() => setFilter(k)}>
              {k === 'all' ? 'All' : PAY_LABEL[k]} <span className="tlib__chip-count">{k === 'all' ? rows?.length ?? 0 : count(k)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="button button--ghost button--sm" disabled={shown.length === 0} data-testid="purchase-bills-export"
          onClick={() => downloadCsv('purchase-bills.csv', ['Production', 'Payee', 'Vendor', 'Reference', 'Amount', 'Currency', 'Invoiced', 'Due', 'Paid', 'Status', 'State'],
            shown.map((b) => [b.projectTitle, b.payee, b.vendorName, b.reference, b.amountMinor / 100, b.currency, b.incurredOn, b.dueOn, b.paidOn, PAY_LABEL[b.payStatus], b.state]))}>
          Export CSV
        </button>
      </div>
      <p className="tprof__muted">The invoices each production recorded on its budget. Amounts are corrected there, never here.</p>
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      <State failed={failed} empty={rows !== null && rows.length === 0} testid="purchase-bills">
        No invoices recorded yet. A production records them on its Budget page.
      </State>
      {rows === null && !failed ? <p className="tprof__muted" aria-busy="true">Loading…</p> : null}
      {shown.length === 0 ? null : (
        <div className="phx__table-wrap">
          <table className="phx__table">
            <thead><tr><th scope="col">Payee</th><th scope="col">Production</th><th scope="col">Amount</th><th scope="col">Due</th><th scope="col">Status</th><th scope="col" aria-label="Actions" /></tr></thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id} data-testid="purchase-bill" data-bill={b.id} data-status={b.payStatus} data-state={b.state}>
                  <td>
                    {b.vendorId === null ? (b.payee ?? 'No payee recorded') : <Link href={hrefFor('vendor', b.vendorId)}>{b.vendorName}</Link>}
                    {b.reference === null ? null : <span className="tprof__muted"> · {b.reference}</span>}
                    <br /><span className="tprof__muted">{addedBy(b.createdBy, b.createdAt)}</span>
                  </td>
                  <td>{b.projectTitle}</td>
                  <td>{money(b.amountMinor, b.currency)}</td>
                  <td>{day(b.dueOn)}</td>
                  <td>{STATE_LABEL[b.state] ?? (b.payStatus === 'paid' ? `Paid ${day(b.paidOn)}` : PAY_LABEL[b.payStatus])}</td>
                  <td>
                    {b.state === 'current' && b.payStatus !== 'paid' ? (
                      <button type="button" className="button button--ghost button--sm" data-testid={`purchase-bill-pay-${b.id}`} onClick={() => { void markPaid(b); }}>
                        Mark paid
                      </button>
                    ) : null}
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

/* ── vouchers: one per current invoice, printed from what was recorded ──── */

export function Vouchers(): React.ReactElement {
  const { rows, failed } = useList<PurchaseBill>('/api/purchase-bills', (b) => b['bills'] as PurchaseBill[]);
  const current = (rows ?? []).filter((b) => b.state === 'current');
  return (
    <section className="tprof__panel" data-testid="vouchers">
      <p className="tprof__muted">A payment voucher for each current invoice, printed from what the production recorded.</p>
      <State failed={failed} empty={rows !== null && current.length === 0} testid="vouchers">No current invoices to print a voucher for.</State>
      <ul className="dhome__activity">
        {current.map((b) => (
          <li key={b.id} className="dhome__event" data-testid="voucher" data-bill={b.id}>
            <span className="dhome__event-what">{b.vendorName ?? b.payee ?? 'No payee recorded'} — {money(b.amountMinor, b.currency)} · {b.projectTitle}</span>
            <Link className="button button--ghost button--sm" href={hrefFor('voucher', b.id, { parent: b.scriptId })} data-testid={`voucher-open-${b.id}`}>Print voucher</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── sales bills ────────────────────────────────────────────────────────── */

export interface SalesBill {
  id: string; reference: string; client: { kind: 'house' | 'personal'; id: string; name: string }; projectId: string | null; projectTitle: string | null;
  issuedOn: string; dueOn: string | null; paidOn: string | null; status: 'draft' | 'sent' | 'paid' | 'void'; dueInDays: number | null;
  currency: string; note: string | null; lines: { id: string; description: string; quantity: number; rateMinor: number; amountMinor: number }[];
  totalMinor: number; createdAt: string; createdBy: string;
  /** The last time it was emailed (preview36 completion, 0134); null when it never was. */
  lastSend?: LastSend | null;
}
const BILL_STATUS = { draft: 'Draft', sent: 'Sent', paid: 'Paid', void: 'Void' } as const;

export function SalesBills({ projects }: { projects: readonly { id: string; title: string }[] }): React.ReactElement {
  const { rows, failed, reload } = useList<SalesBill>('/api/sales-bills', (b) => b['bills'] as SalesBill[]);
  const [houses, setHouses] = useState<{ id: string; name: string }[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string; email: string | null }[]>([]);
  const today = new Date().toISOString().slice(0, 10);
  const blank = { open: false, client: '', projectId: '', issuedOn: today, dueOn: '', currency: 'INR', description: '', quantity: '1', rate: '' };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const [h, p] = await Promise.all([fetch('/api/production-houses').catch(() => null), fetch('/api/personal-clients').catch(() => null)]);
      if (h?.ok === true) setHouses((((await h.json()) as { houses?: { id: string; name: string; retired: boolean }[] }).houses ?? []).filter((x) => !x.retired));
      if (p?.ok === true) setPeople(((await p.json()) as { items?: { id: string; title?: string; name?: string; email?: string | null }[] }).items?.map((x) => ({ id: x.id, name: x.name ?? x.title ?? '', email: x.email ?? null })) ?? []);
    })();
  }, []);

  const create = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const [kind, id] = form.client.split(':');
    if (id === undefined || id === '') { setError('Choose who the bill is to.'); return; }
    const lines = form.description.trim() === '' ? [] : [{ description: form.description.trim(), quantity: Number(form.quantity),
      rateMinor: Math.round(Number(form.rate === '' ? '0' : form.rate) * 100) }];
    const r = await fetch('/api/sales-bills', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...(kind === 'house' ? { productionHouseId: id } : { personalClientId: id }),
        projectId: form.projectId === '' ? null : form.projectId, issuedOn: form.issuedOn, dueOn: form.dueOn === '' ? null : form.dueOn,
        currency: form.currency, lines }),
    });
    if (!r.ok) { setError(await errorOf(r, 'Not saved.')); return; }
    setForm(blank); setError(null); toast('Bill saved as a draft');
    await reload();
  };
  const move = async (b: SalesBill, status: SalesBill['status']): Promise<void> => {
    const r = await fetch(`/api/sales-bills/${b.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
    if (!r.ok) { setError(await errorOf(r, 'Not changed.')); return; }
    setError(null); await reload();
  };
  const remove = async (b: SalesBill): Promise<void> => {
    const r = await fetch(`/api/sales-bills/${b.id}`, { method: 'DELETE' });
    if (!r.ok) { setError(await errorOf(r, 'Not deleted.')); return; }
    toast('Deleted'); await reload();
  };

  return (
    <section className="tprof__panel" data-testid="sales-bills">
      <div className="tlib__toolbar">
        <button type="button" className="button button--primary button--sm" data-testid="sales-bills-new" onClick={() => setForm((f) => ({ ...f, open: !f.open }))}>+ New bill</button>
        <button type="button" className="button button--ghost button--sm" disabled={(rows ?? []).length === 0} data-testid="sales-bills-export"
          onClick={() => downloadCsv('sales-bills.csv', ['Reference', 'Client', 'Production', 'Issued', 'Due', 'Paid', 'Status', 'Total', 'Currency'],
            (rows ?? []).map((b) => [b.reference, b.client.name, b.projectTitle, b.issuedOn, b.dueOn, b.paidOn, BILL_STATUS[b.status], b.totalMinor / 100, b.currency]))}>
          Export CSV
        </button>
      </div>
      {form.open ? (
        <form className="tlib__form" onSubmit={(e) => { void create(e); }} data-testid="sales-bills-form">
          <div className="tlib__form-row">
            <select className="pid__select" aria-label="Bill to" value={form.client} data-testid="sales-bills-client" onChange={(e) => setForm((f) => ({ ...f, client: e.target.value }))}>
              <option value="">Bill to…</option>
              {houses.length === 0 ? null : <optgroup label="Production houses">{houses.map((h) => <option key={h.id} value={`house:${h.id}`}>{h.name}</option>)}</optgroup>}
              {people.length === 0 ? null : <optgroup label="Personal clients">{people.map((p) => <option key={p.id} value={`personal:${p.id}`}>{p.name}</option>)}</optgroup>}
            </select>
            <select className="pid__select" aria-label="Production" value={form.projectId} data-testid="sales-bills-project" onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}>
              <option value="">No production</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
          <div className="tlib__form-row">
            <label>Issued <input type="date" className="phx__input" value={form.issuedOn} data-testid="sales-bills-issued" onChange={(e) => setForm((f) => ({ ...f, issuedOn: e.target.value }))} /></label>
            <label>Due <input type="date" className="phx__input" value={form.dueOn} data-testid="sales-bills-due" onChange={(e) => setForm((f) => ({ ...f, dueOn: e.target.value }))} /></label>
            <label>Currency <input className="phx__input" value={form.currency} maxLength={3} data-testid="sales-bills-currency" onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))} /></label>
          </div>
          <div className="tlib__form-row">
            <input className="phx__input" placeholder="Line, e.g. Costume design, 10 days" aria-label="Line description" value={form.description} maxLength={200}
              data-testid="sales-bills-line" onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            <input className="phx__input" type="number" min="0.001" step="any" aria-label="Quantity" value={form.quantity} data-testid="sales-bills-qty" onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} />
            <input className="phx__input" type="number" min="0" step="0.01" aria-label="Rate" placeholder="Rate" value={form.rate} data-testid="sales-bills-rate" onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))} />
          </div>
          <div className="tlib__dialog-actions"><button type="submit" className="button button--primary button--sm" data-testid="sales-bills-save">Save draft</button></div>
        </form>
      ) : null}
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      <State failed={failed} empty={rows !== null && rows.length === 0} testid="sales-bills">No bills yet. A bill goes to a production house or a personal client.</State>
      {(rows ?? []).length === 0 ? null : (
        <div className="phx__table-wrap">
          <table className="phx__table">
            <thead><tr><th scope="col">Bill</th><th scope="col">Client</th><th scope="col">Total</th><th scope="col">Due</th><th scope="col">Status</th><th scope="col" aria-label="Actions" /></tr></thead>
            <tbody>
              {(rows ?? []).map((b) => (
                <tr key={b.id} data-testid="sales-bill" data-bill={b.id} data-status={b.status}>
                  <td>{b.reference}<br /><span className="tprof__muted">{addedBy(b.createdBy, b.createdAt)}</span></td>
                  <td>{b.client.name}{b.projectTitle === null ? null : <span className="tprof__muted"> · {b.projectTitle}</span>}</td>
                  <td data-testid={`sales-bill-total-${b.id}`}>{money(b.totalMinor, b.currency)}</td>
                  <td>{b.status === 'paid' ? `Paid ${day(b.paidOn)}` : dueText(b.dueInDays) ?? day(b.dueOn)}</td>
                  <td data-testid={`sales-bill-status-${b.id}`}>{BILL_STATUS[b.status]}</td>
                  <td className="tlib__actions">
                    <Link className="button button--ghost button--sm" href={hrefFor('sales-bill', b.id)} data-testid={`sales-bill-print-${b.id}`}>Print</Link>
                    {b.status === 'void' ? null : (
                      <SendBill billId={b.id} lastSend={b.lastSend ?? null} onSent={reload}
                        suggested={b.client.kind === 'personal' ? people.find((x) => x.id === b.client.id)?.email ?? null : null} />
                    )}
                    {b.status === 'draft' ? <button type="button" className="button button--ghost button--sm" data-testid={`sales-bill-send-${b.id}`} onClick={() => { void move(b, 'sent'); }}>Mark sent</button> : null}
                    {b.status === 'sent' ? <button type="button" className="button button--ghost button--sm" data-testid={`sales-bill-paid-${b.id}`} onClick={() => { void move(b, 'paid'); }}>Mark paid</button> : null}
                    {b.status === 'sent' ? <button type="button" className="button button--ghost button--sm" data-testid={`sales-bill-void-${b.id}`} onClick={() => { void move(b, 'void'); }}>Void</button> : null}
                    {b.status === 'draft' ? (
                      <ConfirmAction label="Delete" confirmLabel="Delete draft" consequence="This draft bill and its lines are deleted." testid={`sales-bill-delete-${b.id}`}
                        onConfirm={() => { void remove(b); }} />
                    ) : null}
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

/* ── purchase orders across productions ─────────────────────────────────── */

interface Order {
  id: string; reference: string; projectTitle: string; title: string; status: string;
  /* A workshop of the network, or (0134) a named party with what kind it is. */
  vendorId: string | null; vendorName: string | null; partyName?: string | null; issuedTo?: string | null; issuedCategory?: string | null;
  orderedOn: string; dueOn: string | null; dueInDays: number | null; currency: string; totalMinor: number; createdBy: string; createdAt: string;
}

export function PurchaseOrders({ productions = [] }: { productions?: readonly Production[] }): React.ReactElement {
  const [categories, setCategories] = useState<string[]>([]);
  const { rows, failed, reload } = useList<Order>('/api/purchase-orders', (b) => {
    setCategories((b['categories'] as string[] | undefined) ?? []);
    return b['orders'] as Order[];
  });
  return (
    <section className="tprof__panel" data-testid="purchase-orders">
      {/* The new order's button and form sit above the toolbar, never inside its row: the form's lines would widen the row. */}
      <NewPurchaseOrder productions={productions} categories={categories} onSaved={reload} />
      <div className="tlib__toolbar">
        <p className="tprof__muted">Every order, across productions: to a workshop of the network, or to anybody you name.</p>
        <button type="button" className="button button--ghost button--sm" disabled={(rows ?? []).length === 0} data-testid="purchase-orders-export"
          onClick={() => downloadCsv('purchase-orders.csv', ['Reference', 'Vendor', 'Title', 'Production', 'Status', 'Ordered', 'Due', 'Total', 'Currency'],
            (rows ?? []).map((o) => [o.reference, orderParty(o).name, o.title, o.projectTitle, PO_STATUS_LABEL[o.status] ?? o.status, o.orderedOn, o.dueOn, o.totalMinor / 100, o.currency]))}>
          Export CSV
        </button>
      </div>
      <State failed={failed} empty={rows !== null && rows.length === 0} testid="purchase-orders">No purchase orders yet. Issue one here, or from a workshop&rsquo;s profile.</State>
      {(rows ?? []).length === 0 ? null : (
        <div className="phx__table-wrap">
          <table className="phx__table">
            <thead><tr><th scope="col">Order</th><th scope="col">Vendor</th><th scope="col">Production</th><th scope="col">Total</th><th scope="col">Status</th><th scope="col" aria-label="Print" /></tr></thead>
            <tbody>
              {(rows ?? []).map((o) => (
                <tr key={o.id} data-testid="purchase-order" data-order={o.id}>
                  <td>{o.reference} · {o.title}<br /><span className="tprof__muted">{addedBy(o.createdBy, o.createdAt)}</span></td>
                  <td data-testid={`purchase-order-party-${o.id}`}>
                    {o.vendorId === null ? orderParty(o).name : <Link href={hrefFor('vendor', o.vendorId)}>{o.vendorName}</Link>}
                    {orderParty(o).kind === null ? null : <span className="tprof__pill">{orderParty(o).kind}</span>}
                  </td>
                  <td>{o.projectTitle}</td>
                  <td>{money(o.totalMinor, o.currency)}</td>
                  <td>{PO_STATUS_LABEL[o.status] ?? o.status}{dueText(o.dueInDays) === null ? null : <span className="tprof__muted"> · {dueText(o.dueInDays)}</span>}</td>
                  <td><Link className="button button--ghost button--sm" href={hrefFor('purchase-order', o.id)} data-testid={`purchase-order-print-${o.id}`}>Print</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ── expenses: this quarter, from recorded bills only ───────────────────── */

interface Expenses {
  invoicesByCategory: { category: string; currency: string; totalMinor: number }[];
  ordersByCategory: { category: string; currency: string; totalMinor: number }[];
  cashFlow: { currency: string; billedMinor: number; paidMinor: number; expensesMinor: number; netMinor: number }[];
}

function Bars({ rows, testid }: { rows: Expenses['invoicesByCategory']; testid: string }): React.ReactElement {
  if (rows.length === 0) return <p className="tprof__muted" data-testid={`${testid}-empty`}>Nothing recorded this quarter.</p>;
  const max = new Map<string, number>();
  for (const r of rows) max.set(r.currency, Math.max(max.get(r.currency) ?? 0, r.totalMinor));
  return (
    <ul className="dbill__bars" data-testid={testid}>
      {rows.map((r) => (
        <li key={`${r.category}-${r.currency}`} className="dbill__bar" data-category={r.category}>
          <span>{r.category === 'unassigned' ? 'No vendor linked' : KIND_LABEL[r.category] ?? ISSUED_TO_LABEL[r.category] ?? r.category}</span>
          <span className="dbill__track" aria-hidden="true"><span className="dbill__fill" style={{ width: `${(100 * r.totalMinor) / (max.get(r.currency) || 1)}%` }} /></span>
          <span>{money(r.totalMinor, r.currency)}</span>
        </li>
      ))}
    </ul>
  );
}

export function ExpensesView(): React.ReactElement {
  const [e, setE] = useState<Expenses | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void (async () => {
      const r = await fetch('/api/billing/expenses').catch(() => null);
      if (r === null || !r.ok) { setFailed(true); return; }
      setE((await r.json()) as Expenses);
    })();
  }, []);
  if (failed) return <p className="tlib__error" role="alert">Could not load expenses.</p>;
  if (e === null) return <p className="tprof__muted" aria-busy="true">Loading…</p>;
  return (
    <div className="dhome__stack" data-testid="expenses">
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Invoices this quarter, by vendor kind</h3>
        <Bars rows={e.invoicesByCategory} testid="expenses-invoices" />
      </section>
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Purchase orders this quarter, by vendor kind</h3>
        <p className="tprof__muted">Sent or later; drafts and cancelled orders are not counted.</p>
        <Bars rows={e.ordersByCategory} testid="expenses-orders" />
      </section>
      <section className="tprof__panel">
        <h3 className="tprof__panel-title">Cash flow this quarter</h3>
        {e.cashFlow.length === 0 ? <p className="tprof__muted" data-testid="expenses-cashflow-empty">No bills recorded this quarter.</p> : (
          <dl className="dbill__facts" data-testid="expenses-cashflow">
            {e.cashFlow.map((c) => (
              <div key={c.currency} data-currency={c.currency}>
                <dt>{c.currency}</dt>
                <dd>Billed {money(c.billedMinor, c.currency)} · received {money(c.paidMinor, c.currency)} · expenses {money(c.expensesMinor, c.currency)} · net received {money(c.netMinor, c.currency)}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="tprof__muted">From recorded bills only.</p>
      </section>
    </div>
  );
}

/* ── vendors ────────────────────────────────────────────────────────────── */

type VendorRow = TailorVendor;
interface Spend { vendorId: string; currency: string; totalMinor: number; invoices: number }

/** RFC 4180-ish: quoted cells, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) out.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) out.push(row);
  return out;
}

const IMPORT_COLUMNS = ['name', 'kind', 'phone', 'email', 'city', 'website'] as const;

export function DesignerVendors(): React.ReactElement {
  const { rows, failed, reload } = useList<VendorRow>('/api/vendors', (b) => ((b['vendors'] as VendorRow[] | undefined) ?? []).filter((v) => v.retiredAt === null));
  const [spend, setSpend] = useState<{ spend: Spend[]; orders: { vendorId: string; count: number }[] }>({ spend: [], orders: [] });
  const [category, setCategory] = useState('all');
  const [preview, setPreview] = useState<{ rows: Record<string, string>[]; results: { row: number; name: string; ok: boolean; error: string | null }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const r = await fetch('/api/vendor-spend').catch(() => null);
      if (r?.ok === true) setSpend((await r.json()) as typeof spend);
    })();
  }, [rows]);

  const shown = useMemo(() => {
    const kinds = CATEGORIES.find((c) => c.key === category)?.kinds ?? [];
    return (rows ?? []).filter((v) => kinds.length === 0 || kinds.includes(v.kind));
  }, [rows, category]);

  const choose = async (file: File): Promise<void> => {
    const table = parseCsv(await file.text());
    const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
    const unknown = header.filter((h) => !(IMPORT_COLUMNS as readonly string[]).includes(h));
    if (!header.includes('name')) { setError('The first row must name the columns, and one of them must be "name".'); return; }
    if (unknown.length > 0) { setError(`Unknown column(s): ${unknown.join(', ')}. Use ${IMPORT_COLUMNS.join(', ')}.`); return; }
    const parsed = table.slice(1).map((cells) => {
      const o: Record<string, string> = {};
      header.forEach((h, i) => { const v = (cells[i] ?? '').trim(); if (v !== '') o[h] = v; });
      return o;
    });
    if (parsed.length === 0) { setError('The file has a header row and nothing under it.'); return; }
    const r = await fetch('/api/vendors/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rows: parsed, dryRun: true }) });
    if (!r.ok) { setError(await errorOf(r, 'Could not read the file.')); return; }
    setError(null);
    setPreview({ rows: parsed, results: ((await r.json()) as { results: { row: number; name: string; ok: boolean; error: string | null }[] }).results });
  };
  const commit = async (): Promise<void> => {
    if (preview === null) return;
    const r = await fetch('/api/vendors/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rows: preview.rows }) });
    if (!r.ok) { setError(await errorOf(r, 'Not imported.')); return; }
    toast(`Imported ${preview.rows.length} vendor${preview.rows.length === 1 ? '' : 's'}`);
    setPreview(null); await reload();
  };
  const bad = preview?.results.filter((x) => !x.ok).length ?? 0;

  return (
    <section className="tprof__panel" data-testid="designer-vendors">
      <div className="tlib__toolbar">
        <div className="tlib__chips" role="group" aria-label="Vendor category">
          {CATEGORIES.map((c) => (
            <button key={c.key} type="button" className={`tlib__chip${category === c.key ? ' is-current' : ''}`} aria-pressed={category === c.key}
              data-testid={`designer-vendors-cat-${c.key}`} onClick={() => setCategory(c.key)}>
              {c.label} <span className="tlib__chip-count">{(rows ?? []).filter((v) => c.kinds.length === 0 || c.kinds.includes(v.kind)).length}</span>
            </button>
          ))}
        </div>
        <label className="button button--ghost button--sm">
          Import contacts (CSV)
          <input type="file" accept=".csv,text/csv" className="visually-hidden" data-testid="designer-vendors-import"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void choose(f); }} />
        </label>
        <button type="button" className="button button--ghost button--sm" disabled={shown.length === 0} data-testid="designer-vendors-export"
          onClick={() => downloadCsv('vendors.csv', ['Name', 'Kind', 'City', 'Phone', 'Email'], shown.map((v) => [v.name, KIND_LABEL[v.kind] ?? v.kind, v.city, v.phone, v.email]))}>
          Export CSV
        </button>
      </div>
      {error === null ? null : <p className="tlib__error" role="alert" data-testid="designer-vendors-error">{error}</p>}
      {preview === null ? null : (
        <div className="tlib__dialog" role="region" aria-label="Import preview" data-testid="designer-vendors-preview">
          <h3 className="tlib__dialog-title">Preview — {preview.rows.length} row{preview.rows.length === 1 ? '' : 's'}, nothing saved yet</h3>
          <ol>
            {preview.results.map((x) => (
              <li key={x.row} data-testid="designer-vendors-preview-row" data-ok={String(x.ok)}>
                Row {x.row}: {x.name === '' ? 'no name' : x.name} — {x.ok ? 'ready' : x.error}
              </li>
            ))}
          </ol>
          <p className="tprof__muted">{bad === 0 ? 'Every row is valid.' : `${bad} row${bad === 1 ? '' : 's'} need fixing in the file; nothing is imported until every row is valid.`}</p>
          <div className="tlib__dialog-actions">
            <button type="button" className="button button--ghost button--sm" onClick={() => setPreview(null)}>Cancel</button>
            <button type="button" className="button button--primary button--sm" disabled={bad > 0} data-testid="designer-vendors-commit" onClick={() => { void commit(); }}>Import all</button>
          </div>
        </div>
      )}
      <State failed={failed} empty={rows !== null && rows.length === 0} testid="designer-vendors">No vendors yet. Add one in the Tailor Network or import a CSV.</State>
      <ul className="dbrand__grid">
        {shown.map((v) => {
          const paid = spend.spend.filter((s) => s.vendorId === v.id);
          const orders = spend.orders.find((o) => o.vendorId === v.id)?.count ?? 0;
          return (
            <li key={v.id} className="dbrand__card" data-testid="designer-vendor" data-vendor={v.id}>
              <div className="tlib__heading"><Monogram name={v.name} /><strong>{v.name}</strong></div>
              <span className="tprof__muted">{KIND_LABEL[v.kind] ?? v.kind}{v.city === null ? '' : ` · ${v.city}`}{v.foundedYear === null ? '' : ` · founded ${v.foundedYear}`}</span>
              {v.phone === null && v.email === null ? null : <span>{[v.phone, v.email].filter((x) => x !== null).join(' · ')}</span>}
              {v.address === null ? null : <span>{v.address}</span>}
              {v.website === null ? null : <a href={v.website} target="_blank" rel="noopener noreferrer">{v.website.replace(/^https:\/\//, '')}</a>}
              <span className="tprof__muted" data-testid={`designer-vendor-turnaround-${v.id}`}>
                {v.stats.avgTurnaroundDays === null ? 'No delivered orders yet'
                  : `Average ${Math.round(v.stats.avgTurnaroundDays)} day${Math.round(v.stats.avgTurnaroundDays) === 1 ? '' : 's'} to deliver, from ${v.stats.turnaroundFrom} order${v.stats.turnaroundFrom === 1 ? '' : 's'}`}
              </span>
              <span data-testid={`designer-vendor-spend-${v.id}`}>
                {paid.length === 0 ? 'No invoices linked' : paid.map((s) => `${money(s.totalMinor, s.currency)} over ${s.invoices} invoice${s.invoices === 1 ? '' : 's'}`).join(' · ')}
                {` · ${orders} order${orders === 1 ? '' : 's'}`}
              </span>
              <div className="tlib__actions">
                <Link className="button button--ghost button--sm" href={hrefFor('vendor', v.id)} data-testid={`designer-vendor-view-${v.id}`}>View</Link>
                <Link className="button button--ghost button--sm" href={hrefFor('vendor', v.id, { query: { order: 'new' }, hash: 'orders' })} data-testid={`designer-vendor-po-${v.id}`}>+ Create PO</Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ── shipments across productions (Courier Partners) ────────────────────── */

interface Shipment { id: string; projectTitle: string; title: string; fromLabel: string; toLabel: string; courierName: string | null; trackingUrl: string | null; status: string; dueOn: string | null }
const SHIP_LABEL: Record<string, string> = { pickup_pending: 'Pickup pending', in_transit: 'In transit', delivered: 'Delivered', cancelled: 'Cancelled' };

export function ShipmentsAcross(): React.ReactElement {
  const { rows: all, failed } = useList<Shipment>('/api/shipments', (b) => b['shipments'] as Shipment[]);
  const [status, setStatus] = useState('active');
  const rows = all === null ? null : all.filter((s) => status === 'all' || (status === 'active' ? s.status === 'pickup_pending' || s.status === 'in_transit' : s.status === status));
  const n = (k: string): number => (all ?? []).filter((s) => k === 'all' || (k === 'active' ? s.status === 'pickup_pending' || s.status === 'in_transit' : s.status === k)).length;
  return (
    <section className="tprof__panel" data-testid="shipments-across">
      <h3 className="tprof__panel-title">Shipments across productions</h3>
      <div className="tlib__chips" role="group" aria-label="Filter shipments">
        {['active', 'delivered', 'cancelled', 'all'].map((k) => (
          <button key={k} type="button" className={`tlib__chip${status === k ? ' is-current' : ''}`} aria-pressed={status === k}
            data-testid={`shipments-across-filter-${k}`} onClick={() => setStatus(k)}>
            {k === 'active' ? 'Active' : k === 'all' ? 'All' : SHIP_LABEL[k]} <span className="tlib__chip-count">{n(k)}</span>
          </button>
        ))}
      </div>
      <State failed={failed} empty={rows !== null && rows.length === 0} testid="shipments-across">{(all ?? []).length === 0 ? 'No shipments recorded in any production yet.' : 'None with this status.'}</State>
      {(rows ?? []).length === 0 ? null : (
        <div className="phx__table-wrap">
          <table className="phx__table">
            <thead><tr><th scope="col">Shipment</th><th scope="col">Production</th><th scope="col">Courier</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {(rows ?? []).map((s) => (
                <tr key={s.id} data-testid="shipment-across" data-shipment={s.id}>
                  <td>{s.title}<br /><span className="tprof__muted">{s.fromLabel} → {s.toLabel}</span></td>
                  <td>{s.projectTitle}</td>
                  <td>{s.courierName ?? '—'}{s.trackingUrl === null ? null : <> · <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer">Track</a></>}</td>
                  <td>{SHIP_LABEL[s.status] ?? s.status}{s.dueOn === null ? null : <span className="tprof__muted"> · due {day(s.dueOn)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
