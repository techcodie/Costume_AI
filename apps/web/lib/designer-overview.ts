/**
 * DESIGNER HOUSE'S OVERVIEW FIGURES — pure functions over rows the API
 * already returns (the designer's pages as preview36, 23–24 November 2026).
 *
 * preview36 draws "You have 3 tasks … · $12,400 in pending vendor invoices ·
 * 2 unread chats", "Active Projects 12 · +2 this month", "Cast & Characters
 * 142 · across 7 houses" and "This Month Revenue $48.2K · +$8K vs last". Each
 * of those is invented there. Here each is a count or a sum of saved rows,
 * worked out by one function below, so a figure on the screen and the rule
 * behind it are one thing to read and to test. Money is summed per currency
 * and never added across currencies.
 */

/** A sum of money in one currency, in minor units. */
export interface Amount { currency: string; minor: number }

/** "2026-11" for a date, in the server's calendar (the page renders on the server). */
export function monthOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The month before `month` ("2026-01" → "2025-12"). */
export function monthBefore(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Sums per currency, in a fixed (alphabetical) order so a page renders the same twice. */
export function sumByCurrency(rows: readonly Amount[]): Amount[] {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + r.minor);
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ currency, minor }));
}

/** A purchase bill as `GET /v1/purchase-bills` lists it. */
export interface PurchaseBill { amountMinor: number; currency: string; state: string; payStatus: string }

/**
 * "₹X in pending vendor invoices": recorded invoices that are current (not
 * corrected, not withdrawn) and not paid — pending or overdue.
 */
export function pendingInvoices(bills: readonly PurchaseBill[]): Amount[] {
  return sumByCurrency(bills
    .filter((b) => b.state === 'current' && b.payStatus !== 'paid')
    .map((b) => ({ currency: b.currency, minor: b.amountMinor })));
}

/** A sales bill as `GET /v1/sales-bills` lists it. */
export interface SalesBill { issuedOn: string; status: string; currency: string; totalMinor: number }

/**
 * Revenue for a month: sales bills issued in it that were sent or paid. A
 * draft has been billed to nobody yet and a void bill was withdrawn — the
 * rule Clients' "billed this financial year" already uses
 * (`/v1/sales-bills/by-client`).
 */
export function revenueIn(bills: readonly SalesBill[], month: string): Amount[] {
  return sumByCurrency(bills
    .filter((b) => (b.status === 'sent' || b.status === 'paid') && b.issuedOn.slice(0, 7) === month)
    .map((b) => ({ currency: b.currency, minor: b.totalMinor })));
}

/**
 * The change from last month, when both months are in ONE currency (or one
 * of them is empty): this month minus last. Null when the two months hold
 * different or several currencies, where a single difference would add
 * across currencies.
 */
export function changeFromLast(now: readonly Amount[], last: readonly Amount[]): Amount | null {
  const currencies = new Set([...now, ...last].map((a) => a.currency));
  if (currencies.size !== 1) return null;
  const [currency] = [...currencies] as [string];
  const sum = (xs: readonly Amount[]): number => xs.reduce((n, a) => n + a.minor, 0);
  return { currency, minor: sum(now) - sum(last) };
}

/** Productions started in `month`, from the list's `createdAt`. */
export function startedIn(rows: readonly { createdAt?: string | null }[], month: string): number {
  return rows.filter((r) => typeof r.createdAt === 'string' && monthOf(new Date(r.createdAt)) === month).length;
}

/** How many production houses the productions belong to (a production with none counts toward none). */
export function housesAcross(rows: readonly { productionHouseId?: string | null }[]): number {
  return new Set(rows.map((r) => r.productionHouseId).filter((h): h is string => typeof h === 'string' && h !== '')).size;
}

/**
 * When something happened, as preview36's activity rows say it ("12 min ago",
 * "5 hrs ago", "1 day ago"); older than a week, the date. `now` is passed in
 * so the rule can be tested without a clock.
 */
export function ago(at: string, now: Date): string {
  const then = new Date(at);
  const s = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (s < 60) return 'just now';
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min ago`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hr' : 'hrs'} ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: then.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}
