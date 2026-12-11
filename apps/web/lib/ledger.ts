/**
 * SIR'S BILLING & EXPENSES APP (7 December): what /api/ledger answers, and the
 * page's helpers for it. Every total in it was worked by the server from
 * stored rows; the page only arranges them.
 */
import type { Product } from './catalogue';
import type { DocType, GstMode, Period } from './ledger-math';

export type PartyKind = 'house' | 'personal' | 'vendor';
export type PayStatus = 'draft' | 'sent' | 'partial' | 'paid' | 'overdue';
export type Money = Record<string, number>;

export interface Party { kind: PartyKind; id: string; name: string; person: string | null; email: string | null; phone: string | null; address: string | null }
export interface DocLine {
  id: string; name: string | null; hsn: string | null; description: string | null; quantity: number; unit: string | null;
  rateMinor: number; discountPct: number; taxPct: number | null; amountMinor: number;
}
export interface DocTotals {
  subMinor: number; taxMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number;
  flatMinor: number; shipMinor: number; roundMinor: number; grandMinor: number;
}
export interface Bank { accountName: string | null; branch: string | null; accountNumber: string | null; ifsc: string | null; upi: string | null }
export interface Doc {
  id: string; source: 'document'; type: DocType; typeName: string; side: 'sales' | 'purchases'; number: string;
  /** 0198: the invoice a credit or debit note corrects (GST prints its number and date on the note). */
  against: { id: string; type: DocType; typeName: string; number: string; issuedOn: string } | null;
  issuedOn: string; dueOn: string | null; reference: string | null; party: { kind: PartyKind; id: string } | null;
  partyName: string | null; partyPerson: string | null; partyEmail: string | null; partyPhone: string | null; partyAddress: string | null; partyGstin: string | null;
  gstMode: GstMode; roundOff: boolean; shipLabel: string | null; shipMinor: number; discountMinor: number; notes: string | null; terms: string | null;
  bank: Bank; template: 'reg' | 'red' | 'min'; status: 'draft' | 'sent'; payStatus: PayStatus; currency: string;
  lines: DocLine[]; totals: DocTotals; paidMinor: number; balanceMinor: number;
  payments: { id: string; amountMinor: number; paidOn: string; bankLineId: string | null }[];
}
export interface Earlier {
  id: string; source: 'sales-bill' | 'purchase-bill'; type: 'invoice' | 'purchase'; typeName: string; side: 'sales' | 'purchases';
  number: string; issuedOn: string; dueOn: string | null; partyName: string; currency: string;
  grandMinor: number; paidMinor: number; balanceMinor: number; status: 'draft' | 'sent'; payStatus: PayStatus; href: string;
}
export interface Expense {
  id: string; reference: string; spentOn: string; spentAt: string | null; amountMinor: number; currency: string; paidBy: string; category: string;
  vendorName: string; party: { kind: PartyKind; id: string } | null; gstin: string | null; department: string | null; expenseType: string | null;
  gstRate: number | null; note: string | null; receipt: { fileId: string; fileName: string; fileType: string } | null; voucherId: string | null;
}
export interface Kpis {
  totalSales: Money; totalPurchases: Money; receivables: Money; payables: Money; paid: Money;
  overdueInvoices: number; overdueReceivable: Money; overduePayable: Money; totalExpenses: Money; draftInvoices: number;
}
export interface Footer { notes: string | null; terms: string | null; template: 'reg' | 'red' | 'min'; shipLabel: string | null; bank: Bank }
export interface BankLine {
  id: string; lineOn: string; description: string; inMinor: number; outMinor: number; currency: string;
  state: 'open' | 'matched' | 'ignored'; matched: { documentId: string; number: string } | null;
  suggestion: { documentId: string; number: string; partyName: string | null } | null;
}
export interface LedgerRead {
  today: string; currency: string; canWrite: boolean;
  seller: { name: string; address: string | null; gstin: string | null; fromProfile: boolean };
  parties: { customers: Party[]; suppliers: Party[] };
  documents: Doc[]; earlier: Earlier[]; expenses: Expense[];
  kpis: Record<Period, Kpis>; nextNumbers: Record<DocType, string>;
  lastFooter: { sales: Footer | null; purchases: Footer | null };
  products: Product[]; sheetLocked: boolean;
  bankAccounts: { id: string; name: string; last4: string | null; ifsc: string | null }[];
  bankLines: BankLine[]; untaxedCount: number;
}

/** A row of his Sales or Purchases list: one of the studio's documents, or a bill recorded before this page. */
export interface ListRow {
  id: string; source: Doc['source'] | Earlier['source']; type: DocType; typeName: string; number: string; party: string;
  issuedOn: string; dueOn: string | null; currency: string; grandMinor: number; balanceMinor: number; payStatus: PayStatus; href: string | null;
}

export function listRows(data: LedgerRead, side: 'sales' | 'purchases'): ListRow[] {
  const docs: ListRow[] = data.documents.filter((d) => d.side === side).map((d) => ({
    id: d.id, source: d.source, type: d.type, typeName: d.typeName, number: d.number, party: d.partyName ?? '—', issuedOn: d.issuedOn,
    dueOn: d.dueOn, currency: d.currency, grandMinor: d.totals.grandMinor, balanceMinor: d.balanceMinor, payStatus: d.payStatus, href: null,
  }));
  const earlier: ListRow[] = data.earlier.filter((e) => e.side === side).map((e) => ({
    id: e.id, source: e.source, type: e.type, typeName: e.typeName, number: e.number, party: e.partyName, issuedOn: e.issuedOn,
    dueOn: e.dueOn, currency: e.currency, grandMinor: e.grandMinor, balanceMinor: e.balanceMinor, payStatus: e.payStatus, href: e.href,
  }));
  return [...docs, ...earlier].sort((a, b) => (a.issuedOn < b.issuedOn ? 1 : a.issuedOn > b.issuedOn ? -1 : a.number.localeCompare(b.number)));
}

/** His CATS. */
export const EXPENSE_CATS = ['Fabric', 'Tailoring', 'Embroidery', 'Costume hire', 'Travel', 'Packaging', 'Shipping', 'Samples', 'Marketing', 'Freelancer', 'Office', 'Miscellaneous'] as const;
/** His transaction types. */
export const EXPENSE_MODES = ['Cash', 'Bank Transfer', 'UPI', 'Card', 'Cheque', 'Other'] as const;
/** His GST chips on an expense. */
export const EXPENSE_GST = [0, 5, 12, 18] as const;

/** A day plus n days, as his addD(). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A key the page mints for a row it holds, never stored and never the row's content (a palette row's lesson). */
let minted = 0;
export const mintKey = (): string => { minted += 1; return `k${minted}`; };
