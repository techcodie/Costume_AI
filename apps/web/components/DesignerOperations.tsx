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

import { BILLING_ACTION_SLOT, ISSUED_TO_LABEL, orderParty } from '../lib/billing-forms';
import { BILLING_COLLECTIONS, type BankStatement } from '../lib/billing-preview';
import { approx, money } from '../lib/money';
import { CATEGORIES, KIND_LABEL, PO_STATUS_LABEL, addedBy, downloadCsv, dueText, type TailorVendor } from '../lib/tailors';
import { useKeptCollection } from '../lib/use-kept-collection';
import { NewPurchaseOrder, SendBill, type LastSend, type Production } from './BillingForms';
import { ConfirmAction } from './ConfirmAction';
import { HeadSlot, InHeadSlot } from './HeadSlot';
import { Monogram } from './Monogram';
import { SectionHead } from './SectionHead';
import { SectionTabs } from './SectionTabs';
import { TitleHead } from './TitleHead';
import { OnboardTailor } from './OnboardTailor';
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
  { key: 'purchase', label: 'Purchase bills', href: '/designer/billing/purchase' },
  { key: 'sales', label: 'Sales bills', href: '/designer/billing/sales' },
  { key: 'orders', label: 'Purchase orders', href: '/designer/billing/orders' },
  { key: 'vouchers', label: 'Vouchers', href: '/designer/billing/vouchers' },
  { key: 'expenses', label: 'Expenses', href: '/designer/billing/expenses' },
  /* preview36 layer 26: the sixth tab, saved for the team (BillingPreview.tsx). */
  { key: 'statements', label: 'Bank statements', href: '/designer/billing/statements' },
] as const;
export type BillingTab = (typeof BILLING_TABS)[number]['key'];

/* ── the head: preview36's renderBilling — its u-head, kpis() and .pw-tabs (design 17223–17227) ──
 *
 * The four tiles are preview36's — Money out, Sales, Open POs, Statements —
 * each from saved rows, and a money figure is summed per currency, never
 * across them. Money out is what was paid: the purchase bills productions
 * recorded, the vouchers for payments with no bill, and the cash expenses.
 * preview36 adds purchase orders in too; here an order is not money out — it
 * becomes a purchase bill when it is invoiced, so adding both would count the
 * same money twice. Open POs are orders sent and not yet delivered or cancelled.
 *
 * Each tab carries the count of what it lists, read from the same rows; a count
 * that could not be read is left off rather than shown as 0. The figures are
 * read again whenever a toast says something was saved or deleted on the page,
 * so a bill added below is counted in the head without a reload. */

interface Amount { amountMinor: number; currency: string }
interface Overview { purchase: PurchaseBill[] | null; sales: SalesBill[] | null; orders: Order[] | null; vouchers: Amount[] | null; expenses: Amount[] | null }
const UNREAD: Overview = { purchase: null, sales: null, orders: null, vouchers: null, expenses: null };
const OPEN_PO = new Set(['sent', 'accepted', 'in_progress', 'ready']);

/** Summed per currency, in the app's summary figure (two significant figures, lakh and crore). */
function perCurrency(rows: readonly Amount[]): string | null {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + r.amountMinor);
  if (by.size === 0) return null;
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([c, m]) => approx(m, c)).join(' · ');
}

async function readRows<T>(url: string, key: string): Promise<T[] | null> {
  const r = await fetch(url, { cache: 'no-store' }).catch(() => null);
  if (r === null || !r.ok) return null;
  return (((await r.json()) as Record<string, unknown>)[key] as T[] | undefined) ?? [];
}

export function BillingHead({ current, action }: {
  current: BillingTab;
  /** The tab's action when it is not a form below (Purchase bills' chooser); otherwise the form's toggle fills the slot. */
  action?: React.ReactNode;
}): React.ReactElement {
  const [o, setO] = useState<Overview>(UNREAD);
  /** The first read has come back (each list in it read, or not). */
  const [settled, setSettled] = useState(false);
  const statements = useKeptCollection<BankStatement[]>(BILLING_COLLECTIONS.statements, null, []);
  const reloadStatements = statements.reload;
  const load = useCallback(async () => {
    const [purchase, sales, orders, vouchers, expenses] = await Promise.all([
      readRows<PurchaseBill>('/api/purchase-bills', 'bills'), readRows<SalesBill>('/api/sales-bills', 'bills'),
      readRows<Order>('/api/purchase-orders', 'orders'), readRows<Amount>('/api/cash-vouchers', 'vouchers'),
      readRows<Amount>('/api/cash-expenses', 'expenses'),
    ]);
    setO({ purchase, sales, orders, vouchers, expenses });
    setSettled(true);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const again = (): void => { void load(); void reloadStatements(); };
    window.addEventListener(TOAST_EVENT, again);
    return () => window.removeEventListener(TOAST_EVENT, again);
  }, [load, reloadStatements]);

  const currentBills = o.purchase?.filter((b) => b.state === 'current') ?? null;
  const out = currentBills === null || o.vouchers === null || o.expenses === null ? undefined
    : perCurrency([...currentBills, ...o.vouchers, ...o.expenses]);
  const sales = o.sales === null ? undefined
    : perCurrency(o.sales.filter((b) => b.status !== 'void').map((b) => ({ amountMinor: b.totalMinor, currency: b.currency })));
  const openPos = o.orders === null ? undefined : String(o.orders.filter((x) => OPEN_PO.has(x.status)).length);
  const kept = statements.state === 'ready' ? String(statements.value.length) : undefined;
  const counts: Record<BillingTab, number | null> = {
    purchase: o.purchase?.length ?? null,
    sales: o.sales?.length ?? null,
    orders: o.orders?.length ?? null,
    /* The Vouchers tab lists both: a voucher for each payment with no bill, and one for each current invoice. */
    vouchers: o.vouchers === null || currentBills === null ? null : o.vouchers.length + currentBills.length,
    expenses: o.expenses?.length ?? null,
    statements: statements.state === 'ready' ? statements.value.length : null,
  };
  const tiles: [string, string | null | undefined, string, boolean][] = [
    ['Money out', out, 'money-out', settled], ['Sales', sales, 'sales', settled], ['Open POs', openPos, 'open-pos', settled],
    ['Statements', kept, 'statements', statements.state !== 'loading'],
  ];
  return (
    <>
      {/* No title: every page this head opens is titled Billing in its head line already (named once, the client, 20 December). */}
      <SectionHead
        line="Bills, purchase orders, vouchers, expenses and bank statements — each tagged to a project, scene and character."
        aside={action ?? <HeadSlot id={BILLING_ACTION_SLOT} />}
        testid="billing-head"
      />
      <dl className="pvo-stats" data-testid="billing-tiles">
        {tiles.map(([label, value, key, done]) => (
          <div key={key} className="pvo-stats__tile" data-testid={`billing-tile-${key}`}>
            <dt>{label}</dt>
            {/* undefined: not read yet — or, once the reads are back, a read that failed, which says so; null: read, and
                nothing is recorded — said, not printed as a zero. */}
            {value === undefined ? (done ? <dd className="is-quiet" role="note">Could not be read</dd> : <dd className="is-quiet" aria-busy="true">…</dd>)
              : value === null ? <dd className="is-quiet">None yet</dd>
                : <dd>{value}</dd>}
          </div>
        ))}
      </dl>
      <SectionTabs tabs={BILLING_TABS.map((t) => ({ ...t, count: counts[t.key] }))} active={current} label="Billing" testid="billing-tab" />
    </>
  );
}

/**
 * Purchase bills' "＋ New purchase bill": preview36's chooser — upload a bill you
 * received, or create one. Here "create" is recording the invoice against a
 * costume's budget line, where every purchase bill is recorded.
 */
export function NewPurchaseBill(): React.ReactElement {
  return (
    <details className="pvo-new" data-testid="billing-new-purchase">
      <summary className="button button--primary button--sm">＋ New purchase bill</summary>
      <div className="pvo-new__menu">
        <Link className="pvo-new__choice" href="/designer/billing/upload" data-testid="billing-paper">
          <b>⇧ Upload</b><small>Image or PDF — preview and tag it</small>
        </Link>
        <Link className="pvo-new__choice" href="/budget/actuals" data-testid="billing-create">
          <b>✎ Create</b><small>Record it on a costume&rsquo;s budget line</small>
        </Link>
      </div>
    </details>
  );
}

/** The old bar, kept for any page still rendering it alone: the same tabs, no counts. */
export function BillingTabs({ current }: { current: BillingTab }): React.ReactElement {
  return <SectionTabs tabs={BILLING_TABS} active={current} label="Billing" testid="billing-tab" />;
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
          {/* preview36's u-table: No. · Date · Party · Tagged to · Status · Amount, and the row's action. */}
          <table className="phx__table">
            <thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">Party</th><th scope="col">Tagged to</th><th scope="col">Status</th><th scope="col" className="pvo-num">Amount</th><th scope="col" aria-label="Actions" /></tr></thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id} data-testid="purchase-bill" data-bill={b.id} data-status={b.payStatus} data-state={b.state}>
                  <td><b className="pvo-no">{b.reference ?? '—'}</b></td>
                  <td className="pvo-date">{day(b.incurredOn)}</td>
                  <td>
                    {b.vendorId === null ? (b.payee ?? 'No payee recorded') : <Link href={hrefFor('vendor', b.vendorId)}>{b.vendorName}</Link>}
                    <br /><span className="tprof__muted">{addedBy(b.createdBy, b.createdAt)}</span>
                  </td>
                  <td className="pvo-tag">{b.projectTitle}</td>
                  <td>
                    <span className={`pvo-badge${b.state !== 'current' ? '' : b.payStatus === 'paid' ? ' is-ok' : b.payStatus === 'overdue' ? ' is-bad' : ' is-ochre'}`}>
                      {STATE_LABEL[b.state] ?? (b.payStatus === 'paid' ? `Paid ${day(b.paidOn)}` : PAY_LABEL[b.payStatus])}
                    </span>
                    {b.state === 'current' && b.payStatus !== 'paid' && b.dueOn !== null ? <span className="tprof__muted"> · due {day(b.dueOn)}</span> : null}
                  </td>
                  <td className="pvo-num">{money(b.amountMinor, b.currency)}</td>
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
      <InHeadSlot id={BILLING_ACTION_SLOT}>
        <button type="button" className="button button--primary button--sm" aria-expanded={form.open} data-testid="sales-bills-new"
          onClick={() => setForm((f) => ({ ...f, open: !f.open }))}>{form.open ? 'Close' : '＋ New sales bill'}</button>
      </InHeadSlot>
      <div className="tlib__toolbar">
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
          {/* preview36's u-table: No. · Date · Party · Tagged to · Status · Amount, and the row's actions. */}
          <table className="phx__table">
            <thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">Party</th><th scope="col">Tagged to</th><th scope="col">Status</th><th scope="col" className="pvo-num">Amount</th><th scope="col" aria-label="Actions" /></tr></thead>
            <tbody>
              {(rows ?? []).map((b) => (
                <tr key={b.id} data-testid="sales-bill" data-bill={b.id} data-status={b.status}>
                  <td><b className="pvo-no">{b.reference}</b></td>
                  <td className="pvo-date">{day(b.issuedOn)}</td>
                  <td>{b.client.name}<br /><span className="tprof__muted">{addedBy(b.createdBy, b.createdAt)}</span></td>
                  <td className="pvo-tag">{b.projectTitle ?? '—'}</td>
                  <td>
                    <span className={`pvo-badge${b.status === 'paid' ? ' is-ok' : b.status === 'void' ? '' : ' is-ochre'}`} data-testid={`sales-bill-status-${b.id}`}>{BILL_STATUS[b.status]}</span>
                    {(() => {
                      const when = b.status === 'paid' ? `paid ${day(b.paidOn)}` : dueText(b.dueInDays) ?? (b.dueOn === null ? null : `due ${day(b.dueOn)}`);
                      return when === null ? null : <span className="tprof__muted"> · {when}</span>;
                    })()}
                  </td>
                  <td className="pvo-num" data-testid={`sales-bill-total-${b.id}`}>{money(b.totalMinor, b.currency)}</td>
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
          {/* preview36's u-table: No. · Date · Party (with what it was issued to) · Tagged to · Status · Amount, and Print. */}
          <table className="phx__table">
            <thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">Party</th><th scope="col">Tagged to</th><th scope="col">Status</th><th scope="col" className="pvo-num">Amount</th><th scope="col" aria-label="Print" /></tr></thead>
            <tbody>
              {(rows ?? []).map((o) => (
                <tr key={o.id} data-testid="purchase-order" data-order={o.id}>
                  <td><b className="pvo-no">{o.reference}</b><br /><span className="tprof__muted">{o.title}</span></td>
                  <td className="pvo-date">{day(o.orderedOn)}</td>
                  <td data-testid={`purchase-order-party-${o.id}`}>
                    {o.vendorId === null ? orderParty(o).name : <Link href={hrefFor('vendor', o.vendorId)}>{o.vendorName}</Link>}
                    {orderParty(o).kind === null ? null : <> <span className="pvo-badge is-ochre">{orderParty(o).kind}</span></>}
                    <br /><span className="tprof__muted">{addedBy(o.createdBy, o.createdAt)}</span>
                  </td>
                  <td className="pvo-tag">{o.projectTitle}</td>
                  <td>
                    <span className={`pvo-badge${o.status === 'delivered' ? ' is-ok' : o.status === 'cancelled' || o.status === 'draft' ? '' : ' is-ochre'}`}>{PO_STATUS_LABEL[o.status] ?? o.status}</span>
                    {dueText(o.dueInDays) === null ? null : <span className="tprof__muted"> · {dueText(o.dueInDays)}</span>}
                  </td>
                  <td className="pvo-num">{money(o.totalMinor, o.currency)}</td>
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

/* preview36's signs on the vendor categories (`.vct`) and on a vendor's kind (`.vd-cat-pill`); a category is named by its kind. */
const VENDOR_SIGN: Record<string, string> = { print: '🖨️', tailor: '✂', fabric: '🧵', rental: '👗', embroidery: '✨', raw_material: '🎀', factory: '🏭', dyer: '🎨' };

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

  const count = (c: (typeof CATEGORIES)[number]): number => (rows ?? []).filter((v) => c.kinds.length === 0 || c.kinds.includes(v.kind)).length;
  return (
    <section className="pvr-vend" data-testid="designer-vendors">
      <TitleHead
        title="Vendor Network"
        count={rows === null ? null : `${rows.length} contact${rows.length === 1 ? '' : 's'}`}
        line="Categorized vendors with full purchase history. Import your contacts from a spreadsheet."
        aside={(
          <>
            <label className="button button--secondary button--sm">
              <span aria-hidden="true">📱</span> Import Contacts
              <input type="file" accept=".csv,text/csv" className="visually-hidden" data-testid="designer-vendors-import"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void choose(f); }} />
            </label>
            <button type="button" className="button button--ghost button--sm" disabled={shown.length === 0} data-testid="designer-vendors-export"
              onClick={() => downloadCsv('vendors.csv', ['Name', 'Kind', 'City', 'Phone', 'Email'], shown.map((v) => [v.name, KIND_LABEL[v.kind] ?? v.kind, v.city, v.phone, v.email]))}>
              Export CSV
            </button>
            <OnboardTailor label="+ Add Vendor" onCreated={() => { void reload(); }} />
          </>
        )}
        testid="designer-vendors-head"
      />
      {/* preview36's `.vendor-cats-tabs`: every category with its sign and how many it holds. */}
      <div className="pvr-vend__tabs" role="group" aria-label="Vendor category">
        {CATEGORIES.map((c) => (
          <button key={c.key} type="button" className={`pvr-vend__tab${category === c.key ? ' is-on' : ''}`} aria-pressed={category === c.key}
            data-testid={`designer-vendors-cat-${c.key}`} onClick={() => setCategory(c.key)}>
            {VENDOR_SIGN[c.key] === undefined ? null : <><i aria-hidden="true">{VENDOR_SIGN[c.key]}</i>{' '}</>}
            {c.label} <span className="pvr-vend__ct">{count(c)}</span>
          </button>
        ))}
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
      <State failed={failed} empty={rows !== null && rows.length === 0} testid="designer-vendors">No vendors yet. Add one here or in the Tailor Network, or import a CSV.</State>
      <ul className="pvr-vend__grid">
        {shown.map((v) => {
          const paid = spend.spend.filter((s) => s.vendorId === v.id);
          const invoices = paid.reduce((n, s) => n + s.invoices, 0);
          const orders = spend.orders.find((o) => o.vendorId === v.id)?.count ?? 0;
          const days = v.stats.avgTurnaroundDays === null ? null : Math.round(v.stats.avgTurnaroundDays);
          const contact: [string, string, string | null][] = [['📞', 'Phone', v.phone], ['✉', 'Email', v.email], ['📍', 'Address', v.address]];
          return (
            <li key={v.id} className="pvr-vend__card" data-testid="designer-vendor" data-vendor={v.id}>
              <div className="pvr-vend__head">
                <span className="pvr-vend__av"><Monogram name={v.name} size="fill" /></span>
                <div className="pvr-vend__who">
                  <h3 className="pvr-vend__name" title={v.name}>{v.name}</h3>
                  <small>{[v.city, v.foundedYear === null ? null : `since ${v.foundedYear}`].filter((x) => x !== null).join(' · ') || 'City not recorded'}</small>
                  <span className="pvr-vend__pill">{VENDOR_SIGN[v.kind] === undefined ? null : <span aria-hidden="true">{VENDOR_SIGN[v.kind]} </span>}{KIND_LABEL[v.kind] ?? v.kind}</span>
                </div>
              </div>
              {/* preview36's `.vd-contact`: what was recorded, each on its own line; nothing is drawn for what was not. */}
              {contact.every(([, , x]) => x === null) && v.website === null ? null : (
                <div className="pvr-vend__contact">
                  {contact.map(([sign, what, x]) => (x === null ? null : <span key={what}><span aria-hidden="true">{sign} </span><span className="visually-hidden">{what}: </span>{x}</span>))}
                  {v.website === null ? null : (
                    <span><span aria-hidden="true">🌐 </span><a href={v.website} target="_blank" rel="noopener noreferrer">{v.website.replace(/^https:\/\//, '')}</a></span>
                  )}
                </div>
              )}
              {/* `.vd-history`: purchase orders, what was paid on its invoices, and how long a delivery takes — each read from the rows. */}
              <div className="pvr-vend__history">
                <div className="pvr-vend__h"><span>POs</span>{' '}<b>{orders}</b></div>
                <div className="pvr-vend__h" data-testid={`designer-vendor-spend-${v.id}`}>
                  <span>Spent</span>{' '}
                  {paid.length === 0 ? <b className="is-none">No invoices linked</b> : (
                    <><b className="is-green">{paid.map((s) => money(s.totalMinor, s.currency)).join(' · ')}</b>{' '}<small>over {invoices} invoice{invoices === 1 ? '' : 's'}</small></>
                  )}
                </div>
                <div className="pvr-vend__h" data-testid={`designer-vendor-turnaround-${v.id}`}>
                  <span>Avg Delivery</span>{' '}
                  {days === null ? <b className="is-none">No delivered orders yet</b> : (
                    <><b>{days} day{days === 1 ? '' : 's'}</b>{' '}<small>from {v.stats.turnaroundFrom} order{v.stats.turnaroundFrom === 1 ? '' : 's'}</small></>
                  )}
                </div>
              </div>
              <div className="pvr-vend__acts">
                <Link className="pvr-vend__act" href={hrefFor('vendor', v.id)} data-testid={`designer-vendor-view-${v.id}`}>View History</Link>
                <Link className="pvr-vend__act is-primary" href={hrefFor('vendor', v.id, { query: { order: 'new' }, hash: 'orders' })} data-testid={`designer-vendor-po-${v.id}`}>+ Create PO</Link>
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
