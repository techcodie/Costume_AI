/**
 * THE LEDGER — sir's 7 December "Billing & Expenses" app, on stored rows (0176).
 *
 *   GET                 /v1/ledger                              everything his app shows, with every total computed here
 *   POST                /v1/ledger/documents                    a tax invoice, quotation, credit note, purchase invoice or debit note
 *   PUT DELETE          /v1/ledger/documents/:id                saved again (header and lines), or deleted
 *   POST                /v1/ledger/expenses                     his Add Expense (a cash_expenses row; a voucher too, when asked)
 *   POST                /v1/ledger/bank-accounts                his Add bank
 *   POST                /v1/ledger/bank-lines/import            a statement CSV, every line checked; all or nothing
 *   POST                /v1/ledger/bank-lines/:id/match         a line paid a document: a payment is recorded
 *   POST                /v1/ledger/bank-lines/:id/ignore        a line set aside
 *
 * Not under /v1/billing: that prefix is the platform's own billing, which a
 * read-only studio may still write to (billing/state.ts). These are the
 * studio's books, and a read-only studio's books are read-only.
 *
 * ── EVERY FIGURE IS COMPUTED, AND PER CURRENCY ──
 *
 * A document's totals are worked from its lines (ledger-math.ts); what was
 * paid is the sum of its payments; Paid, Partial and Overdue follow from those
 * and the due date. His Overview's ten figures are worked here for each of his
 * five periods, so switching the period reads, never recomputes. Money is
 * never added across currencies.
 *
 * ── THE STUDIO'S EARLIER BILLS COUNT ──
 *
 * Before this page the studio recorded sales bills (0105) and purchase bills
 * (the production's invoices, 0071/0105). They are the same money, so they
 * are in the lists and the totals, named as what they are ("Sales bill",
 * "Purchase bill") and opened on their own pages. They carry no tax breakdown,
 * so the GST summary leaves them out and says how many it left out.
 *
 * ── NOTHING IS INVENTED ──
 *
 * The seller is the studio's billing profile (or its name). A new document's
 * notes, terms and bank details are the ones on the studio's last document of
 * that side, or empty. No rate of tax is chosen for anybody.
 */
import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { readCsv, readNumberCell } from '../csv-lines.js';
import {
  DOC_TYPES, PERIODS, TYPES, kpis, nextNumber, payStatus, totals,
  type DocType, type GstMode, type KpiDoc, type Kpis, type PayStatus, type Period, type Totals,
} from '../ledger-math.js';
import { UUID, unknownFields } from '../library.js';
import type { Membership, OrgTx } from '../org-context.js';
import { readProducts } from './catalogue.js';
import { expenseReference } from './billing-forms.js';
import { invoiceReference } from './billing.js';

const CURRENCY = 'INR';
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** His CATS, in his order: the expense categories his quick pick and reports use. */
export const EXPENSE_CATS = ['Fabric', 'Tailoring', 'Embroidery', 'Costume hire', 'Travel', 'Packaging', 'Shipping', 'Samples', 'Marketing', 'Freelancer', 'Office', 'Miscellaneous'] as const;
/** His transaction types. */
export const EXPENSE_MODES = ['Cash', 'Bank Transfer', 'UPI', 'Card', 'Cheque', 'Other'] as const;
/** The same modes as a voucher writes them (0134 spelled the bank transfer in lower case). */
const VOUCHER_MODE: Record<string, string> = { Cash: 'Cash', 'Bank Transfer': 'Bank transfer', UPI: 'UPI', Card: 'Card', Cheque: 'Cheque', Other: 'Other' };

const TEAM_ONLY = 'Only the studio’s team changes the books.';

const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : String(v));
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
  && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

export function refuseViewer(membership: Membership, reply: DeferredReply): DeferredReply | null {
  return membership.role === 'viewer' || membership.role === 'guest' ? reply.code(403).send({ error: TEAM_ONLY }) : null;
}

/* ── documents: read ──────────────────────────────────────────────────────── */

export interface LineRead {
  id: string; name: string | null; hsn: string | null; description: string | null; quantity: number; unit: string | null;
  rateMinor: number; discountPct: number; taxPct: number | null; amountMinor: number;
}
export type PartyKind = 'house' | 'personal' | 'vendor';
export interface DocumentRead {
  id: string; source: 'document'; type: DocType; typeName: string; side: 'sales' | 'purchases'; number: string;
  /** 0198: the invoice a credit or debit note corrects; null on every other document and on a note that names none. */
  against: { id: string; type: DocType; typeName: string; number: string; issuedOn: string } | null;
  issuedOn: string; dueOn: string | null; reference: string | null;
  party: { kind: PartyKind; id: string } | null;
  partyName: string | null; partyPerson: string | null; partyEmail: string | null; partyPhone: string | null;
  partyAddress: string | null; partyGstin: string | null;
  gstMode: GstMode; roundOff: boolean; shipLabel: string | null; shipMinor: number; discountMinor: number;
  notes: string | null; terms: string | null;
  bank: { accountName: string | null; branch: string | null; accountNumber: string | null; ifsc: string | null; upi: string | null };
  template: 'reg' | 'red' | 'min'; status: 'draft' | 'sent'; payStatus: PayStatus; currency: string;
  lines: LineRead[]; totals: Omit<Totals, 'lineMinor'>; paidMinor: number; balanceMinor: number;
  payments: { id: string; amountMinor: number; paidOn: string; bankLineId: string | null }[];
  createdAt: string; updatedAt: string;
}
/** A bill recorded before this page: in the lists and the totals, opened on its own page. */
export interface EarlierRead {
  id: string; source: 'sales-bill' | 'purchase-bill'; type: 'invoice' | 'purchase'; typeName: string; side: 'sales' | 'purchases';
  number: string; issuedOn: string; dueOn: string | null; partyName: string; currency: string;
  grandMinor: number; paidMinor: number; balanceMinor: number; status: 'draft' | 'sent'; payStatus: PayStatus; href: string;
}

const n = (v: unknown): number => Number(v);
const nn = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function readDocuments(tx: OrgTx, today: string, where = '', params: unknown[] = []): Promise<DocumentRead[]> {
  const docs = await tx.unsafe<Record<string, unknown>[]>(`
    select d.*, d.issued_on::text as issued, d.due_on::text as due,
      a.doc_type as against_type, a.number as against_number, a.issued_on::text as against_issued
    from bill_documents d left join bill_documents a on a.id = d.corrects_id ${where}
    order by d.issued_on desc, d.created_at desc, d.id desc`, params as never[]);
  if (docs.length === 0) return [];
  const ids = docs.map((d) => d['id'] as string);
  const lines = await tx<Record<string, unknown>[]>`
    select id, document_id, name, hsn, description, quantity::text, unit, rate_minor::text, discount_pct::text, tax_pct::text
    from bill_document_lines where document_id = any(${ids}::uuid[]) order by position asc, id asc`;
  const pays = await tx<Record<string, unknown>[]>`
    select id, document_id, amount_minor::text, paid_on::text as paid_on, bank_line_id
    from bill_payments where document_id = any(${ids}::uuid[]) order by paid_on asc, created_at asc, id asc`;
  return docs.map((d) => {
    const id = d['id'] as string;
    const type = d['doc_type'] as DocType;
    const mine = lines.filter((l) => l['document_id'] === id).map((l) => ({
      id: l['id'] as string, name: l['name'] as string | null, hsn: l['hsn'] as string | null, description: l['description'] as string | null,
      quantity: n(l['quantity']), unit: l['unit'] as string | null, rateMinor: n(l['rate_minor']), discountPct: n(l['discount_pct']),
      taxPct: nn(l['tax_pct']),
    }));
    const gstMode = d['gst_mode'] as GstMode;
    const t = totals({ gstMode, roundOff: d['round_off'] as boolean, shipMinor: n(d['ship_minor']), discountMinor: n(d['discount_minor']), lines: mine });
    const payments = pays.filter((p) => p['document_id'] === id).map((p) => ({
      id: p['id'] as string, amountMinor: n(p['amount_minor']), paidOn: p['paid_on'] as string, bankLineId: p['bank_line_id'] as string | null,
    }));
    const paidMinor = payments.reduce((s, p) => s + p.amountMinor, 0);
    const status = d['status'] as 'draft' | 'sent';
    const dueOn = d['due'] as string | null;
    const party = d['production_house_id'] !== null ? { kind: 'house' as const, id: d['production_house_id'] as string }
      : d['personal_client_id'] !== null ? { kind: 'personal' as const, id: d['personal_client_id'] as string }
        : d['vendor_id'] !== null ? { kind: 'vendor' as const, id: d['vendor_id'] as string } : null;
    const { lineMinor, ...sums } = t;
    const againstId = d['corrects_id'] as string | null;
    const againstType = d['against_type'] as DocType | null;
    const against = againstId === null || againstType === null ? null
      : { id: againstId, type: againstType, typeName: TYPES[againstType].name, number: d['against_number'] as string, issuedOn: d['against_issued'] as string };
    return {
      id, source: 'document' as const, type, typeName: TYPES[type].name, side: TYPES[type].side, number: d['number'] as string, against,
      issuedOn: d['issued'] as string, dueOn, reference: d['reference'] as string | null, party,
      partyName: d['party_name'] as string | null, partyPerson: d['party_person'] as string | null, partyEmail: d['party_email'] as string | null,
      partyPhone: d['party_phone'] as string | null, partyAddress: d['party_address'] as string | null, partyGstin: d['party_gstin'] as string | null,
      gstMode, roundOff: d['round_off'] as boolean, shipLabel: d['ship_label'] as string | null, shipMinor: n(d['ship_minor']),
      discountMinor: n(d['discount_minor']), notes: d['notes'] as string | null, terms: d['terms'] as string | null,
      bank: {
        accountName: d['bank_account_name'] as string | null, branch: d['bank_branch'] as string | null,
        accountNumber: d['bank_account_number'] as string | null, ifsc: d['bank_ifsc'] as string | null, upi: d['bank_upi'] as string | null,
      },
      template: d['template'] as 'reg' | 'red' | 'min', status, currency: d['currency'] as string,
      payStatus: payStatus({ type, status, dueOn, grandMinor: t.grandMinor, paidMinor }, today),
      lines: mine.map((l, i) => ({ ...l, amountMinor: lineMinor[i] ?? 0 })),
      totals: sums, paidMinor, balanceMinor: Math.max(0, t.grandMinor - paidMinor), payments,
      createdAt: iso(d['created_at'] as Date | string), updatedAt: iso(d['updated_at'] as Date | string),
    };
  });
}

async function readEarlier(tx: OrgTx, today: string): Promise<EarlierRead[]> {
  const sales = await tx<Record<string, unknown>[]>`
    select b.id, b.issued_on::text as issued, b.due_on::text as due, b.status, b.currency,
           coalesce(h.name, c.name) as party,
           coalesce((select sum(round(l.quantity * l.rate_minor)) from sales_bill_lines l where l.sales_bill_id = b.id), 0)::text as total
    from sales_bills b
    left join production_houses h on h.id = b.production_house_id
    left join personal_clients c on c.id = b.personal_client_id
    where b.status <> 'void'`;
  const purchases = await tx<Record<string, unknown>[]>`
    select s.id, s.incurred_on::text as issued, s.due_on::text as due, s.paid_on::text as paid, s.amount_minor::text as amount,
           s.currency, s.reference, coalesce(v.name, s.payee) as party
    from wardrobe_spend s left join vendors v on v.id = s.vendor_id
    where s.superseded_by is null and s.voided_reason is null`;
  const out: EarlierRead[] = [];
  for (const b of sales) {
    const grand = n(b['total']);
    const paid = b['status'] === 'paid' ? grand : 0;
    const status = b['status'] === 'draft' ? 'draft' as const : 'sent' as const;
    const dueOn = b['due'] as string | null;
    out.push({
      id: b['id'] as string, source: 'sales-bill', type: 'invoice', typeName: 'Sales bill', side: 'sales',
      number: invoiceReference(b['id'] as string), issuedOn: b['issued'] as string, dueOn, partyName: (b['party'] as string | null) ?? '—',
      currency: b['currency'] as string, grandMinor: grand, paidMinor: paid, balanceMinor: Math.max(0, grand - paid), status,
      payStatus: payStatus({ type: 'invoice', status, dueOn, grandMinor: grand, paidMinor: paid }, today), href: '/designer/billing/sales',
    });
  }
  for (const s of purchases) {
    const grand = n(s['amount']);
    const paid = s['paid'] === null ? 0 : grand;
    const dueOn = s['due'] as string | null;
    out.push({
      id: s['id'] as string, source: 'purchase-bill', type: 'purchase', typeName: 'Purchase bill', side: 'purchases',
      number: (s['reference'] as string | null) ?? '—', issuedOn: s['issued'] as string, dueOn, partyName: (s['party'] as string | null) ?? '—',
      currency: s['currency'] as string, grandMinor: grand, paidMinor: paid, balanceMinor: Math.max(0, grand - paid), status: 'sent',
      payStatus: payStatus({ type: 'purchase', status: 'sent', dueOn, grandMinor: grand, paidMinor: paid }, today), href: '/designer/billing/purchase',
    });
  }
  return out;
}

/* ── documents: write ─────────────────────────────────────────────────────── */

interface DocWrite {
  number: string; issuedOn: string; dueOn: string | null; reference: string | null;
  party: { kind: PartyKind; id: string } | null;
  partyName: string | null; partyPerson: string | null; partyEmail: string | null; partyPhone: string | null; partyAddress: string | null; partyGstin: string | null;
  gstMode: GstMode; roundOff: boolean; shipLabel: string | null; shipMinor: number; discountMinor: number;
  notes: string | null; terms: string | null;
  bankAccountName: string | null; bankBranch: string | null; bankAccountNumber: string | null; bankIfsc: string | null; bankUpi: string | null;
  template: 'reg' | 'red' | 'min'; status: 'draft' | 'sent';
  lines: { name: string | null; hsn: string | null; description: string | null; quantity: number; unit: string | null; rateMinor: number; discountPct: number; taxPct: number | null }[];
}

const DOC_KEYS = ['number', 'issuedOn', 'dueOn', 'reference', 'party', 'partyName', 'partyPerson', 'partyEmail', 'partyPhone', 'partyAddress',
  'partyGstin', 'gstMode', 'roundOff', 'shipLabel', 'shipMinor', 'discountMinor', 'notes', 'terms', 'bankAccountName', 'bankBranch',
  'bankAccountNumber', 'bankIfsc', 'bankUpi', 'template', 'status', 'lines'] as const;
const LINE_KEYS = ['name', 'hsn', 'description', 'quantity', 'unit', 'rateMinor', 'discountPct', 'taxPct'] as const;

/** Optional text: empty is NULL; too long is a sentence. */
function text(v: unknown, label: string, max: number): string | null | { error: string } {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') return { error: `${label} must be text` };
  const t = v.trim();
  if (t === '') return null;
  if (t.length > max) return { error: `${label} must be ${max} characters or fewer` };
  return t;
}
const isErr = (v: unknown): v is { error: string } => typeof v === 'object' && v !== null && 'error' in v;

export function readDocBody(body: Record<string, unknown>, type: DocType): DocWrite | { error: string } {
  const unknown = unknownFields(body, [...DOC_KEYS, 'type']);
  if (unknown.length > 0) return { error: `unknown field(s): ${unknown.join(', ')}` };
  const T = TYPES[type];
  const number = text(body['number'], 'Number', 40);
  if (isErr(number)) return number;
  if (number === null) return { error: 'Give the document a number.' };
  if (!isDay(body['issuedOn'])) return { error: 'Date must be a day (YYYY-MM-DD).' };
  const issuedOn = body['issuedOn'];
  const dueRaw = body['dueOn'] ?? null;
  if (dueRaw !== null && dueRaw !== '' && !isDay(dueRaw)) return { error: 'Due date must be a day (YYYY-MM-DD).' };
  const dueOn = dueRaw === null || dueRaw === '' ? null : dueRaw as string;
  if (dueOn !== null && dueOn < issuedOn) return { error: `The ${type === 'quote' ? 'valid-till' : 'due'} date is before the document’s date.` };
  const fields: Record<string, string | null> = {};
  for (const [key, label, max] of [['reference', 'Reference / PO', 100], ['partyName', 'Company name', 200], ['partyPerson', 'Contact person', 120],
    ['partyPhone', 'Phone', 60], ['partyAddress', 'Address', 500], ['shipLabel', 'The charge’s label', 60], ['notes', 'Notes', 2000],
    ['terms', 'Terms & conditions', 2000], ['bankAccountName', 'Account name', 120], ['bankBranch', 'Bank & branch', 120]] as const) {
    const v = text(body[key], label, max);
    if (isErr(v)) return v;
    fields[key] = v;
  }
  const email = text(body['partyEmail'], 'Email', 200);
  if (isErr(email)) return email;
  if (email !== null && !EMAIL.test(email)) return { error: 'That email does not look like an address.' };
  const gstinRaw = text(body['partyGstin'], 'GSTIN', 15);
  if (isErr(gstinRaw)) return gstinRaw;
  const gstin = gstinRaw === null ? null : gstinRaw.toUpperCase();
  if (gstin !== null && !GSTIN.test(gstin)) return { error: 'A GSTIN is 15 characters, e.g. 27AABCM1234F1Z5.' };
  const accRaw = text(body['bankAccountNumber'], 'Account number', 40);
  if (isErr(accRaw)) return accRaw;
  const acc = accRaw === null ? null : accRaw.replace(/\s+/g, '');
  if (acc !== null && !/^[0-9A-Za-z]{4,34}$/.test(acc)) return { error: 'An account number is 4 to 34 letters or digits.' };
  const ifscRaw = text(body['bankIfsc'], 'IFSC', 11);
  if (isErr(ifscRaw)) return ifscRaw;
  const ifsc = ifscRaw === null ? null : ifscRaw.toUpperCase();
  if (ifsc !== null && !IFSC.test(ifsc)) return { error: 'An IFSC is 11 characters, e.g. HDFC0000123.' };
  const upi = text(body['bankUpi'], 'UPI ID', 200);
  if (isErr(upi)) return upi;
  if (upi !== null && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$/.test(upi)) return { error: 'A UPI ID looks like name@bank.' };
  let party: DocWrite['party'] = null;
  const p = body['party'];
  if (p !== null && p !== undefined) {
    if (typeof p !== 'object') return { error: 'party must be { kind, id }' };
    const { kind, id } = p as { kind?: unknown; id?: unknown };
    if (typeof id !== 'string' || !UUID.test(id)) return { error: 'party.id must be a uuid' };
    const allowed: PartyKind[] = T.side === 'sales' ? ['house', 'personal'] : ['vendor'];
    if (!allowed.includes(kind as PartyKind)) return { error: T.side === 'sales' ? 'A sale is to a production house or a client.' : 'A purchase is from a workshop of the studio’s.' };
    party = { kind: kind as PartyKind, id };
  }
  const gstMode = body['gstMode'];
  if (gstMode !== 'intra' && gstMode !== 'inter' && gstMode !== 'none') return { error: 'GST type is CGST + SGST, IGST or No tax.' };
  if (typeof body['roundOff'] !== 'boolean') return { error: 'roundOff must be true or false' };
  for (const k of ['shipMinor', 'discountMinor'] as const) {
    const v = body[k];
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) return { error: `${k === 'shipMinor' ? 'The charge' : 'The flat discount'} must be 0 or more.` };
  }
  const template = body['template'];
  if (template !== 'reg' && template !== 'red' && template !== 'min') return { error: 'The design is Regular, Classic Red or Minimal Studio.' };
  const status = body['status'];
  if (status !== 'draft' && status !== 'sent') return { error: 'status must be draft or sent' };
  const rawLines = body['lines'];
  if (!Array.isArray(rawLines) || rawLines.length > 200) return { error: 'lines must be a list of up to 200 items' };
  const lines: DocWrite['lines'] = [];
  for (const [i, raw] of rawLines.entries()) {
    const at = `Item ${i + 1}`;
    if (raw === null || typeof raw !== 'object') return { error: `${at} must be an object` };
    const l = raw as Record<string, unknown>;
    const extra = unknownFields(l, LINE_KEYS);
    if (extra.length > 0) return { error: `unknown field(s) on ${at}: ${extra.join(', ')}` };
    const name = text(l['name'], `${at}’s name`, 200);
    if (isErr(name)) return name;
    const hsn = text(l['hsn'], `${at}’s HSN/SAC`, 8);
    if (isErr(hsn)) return hsn;
    if (hsn !== null && !/^[0-9]{2,8}$/.test(hsn)) return { error: `${at}’s HSN/SAC must be 2 to 8 digits.` };
    const description = text(l['description'], `${at}’s description`, 500);
    if (isErr(description)) return description;
    const unit = text(l['unit'], `${at}’s unit`, 20);
    if (isErr(unit)) return unit;
    const q = l['quantity'];
    if (typeof q !== 'number' || !Number.isFinite(q) || q < 0 || q > 1e9) return { error: `${at}’s quantity must be 0 or more.` };
    const r = l['rateMinor'];
    if (typeof r !== 'number' || !Number.isSafeInteger(r) || r < 0) return { error: `${at}’s rate must be 0 or more.` };
    const dc = l['discountPct'];
    if (typeof dc !== 'number' || !Number.isFinite(dc) || dc < 0 || dc > 100) return { error: `${at}’s discount must be 0 to 100%.` };
    const tx = l['taxPct'] ?? null;
    if (tx !== null && (typeof tx !== 'number' || !Number.isFinite(tx) || tx < 0 || tx > 100)) return { error: `${at}’s tax must be 0 to 100%.` };
    if (name === null && r === 0) return { error: `${at} needs a name or a rate.` };
    lines.push({ name, hsn, description, quantity: Math.round(q * 1000) / 1000, unit, rateMinor: r, discountPct: Math.round(dc * 100) / 100, taxPct: tx === null ? null : Math.round((tx as number) * 100) / 100 });
  }
  if (status === 'sent') {
    if (fields['partyName'] === null) return { error: `Name the ${T.side === 'sales' ? 'customer' : 'supplier'} before marking it sent.` };
    if (lines.length === 0) return { error: 'Add at least one item before marking it sent.' };
  }
  return {
    number, issuedOn, dueOn, reference: fields['reference'] ?? null, party,
    partyName: fields['partyName'] ?? null, partyPerson: fields['partyPerson'] ?? null, partyEmail: email, partyPhone: fields['partyPhone'] ?? null,
    partyAddress: fields['partyAddress'] ?? null, partyGstin: gstin, gstMode, roundOff: body['roundOff'] as boolean,
    shipLabel: fields['shipLabel'] ?? null, shipMinor: body['shipMinor'] as number, discountMinor: body['discountMinor'] as number,
    notes: fields['notes'] ?? null, terms: fields['terms'] ?? null, bankAccountName: fields['bankAccountName'] ?? null,
    bankBranch: fields['bankBranch'] ?? null, bankAccountNumber: acc, bankIfsc: ifsc, bankUpi: upi, template, status, lines,
  };
}

const PARTY_TABLE: Record<PartyKind, string> = { house: 'production_houses', personal: 'personal_clients', vendor: 'vendors' };

async function partyExists(tx: OrgTx, party: { kind: PartyKind; id: string }): Promise<boolean> {
  const rows = await tx.unsafe<{ id: string }[]>(`select id from ${PARTY_TABLE[party.kind]} where id = $1::uuid`, [party.id]);
  return rows.length > 0;
}

async function writeLines(tx: OrgTx, orgId: string, documentId: string, lines: DocWrite['lines']): Promise<void> {
  await tx`delete from bill_document_lines where document_id = ${documentId}::uuid`;
  for (const [i, l] of lines.entries()) {
    await tx`insert into bill_document_lines (org_id, document_id, position, name, hsn, description, quantity, unit, rate_minor, discount_pct, tax_pct)
      values (${orgId}::uuid, ${documentId}::uuid, ${i}, ${l.name}, ${l.hsn}, ${l.description}, ${l.quantity}, ${l.unit}, ${l.rateMinor},
        ${l.discountPct}, ${l.taxPct})`;
  }
}

const NUMBER_TAKEN = (type: DocType, number: string): string => `${TYPES[type].name} ${number} already exists. Give this one another number.`;

/* ── bank ─────────────────────────────────────────────────────────────────── */

export interface BankLineRead {
  id: string; lineOn: string; description: string; inMinor: number; outMinor: number; currency: string;
  state: 'open' | 'matched' | 'ignored'; matched: { documentId: string; number: string } | null;
  suggestion: { documentId: string; number: string; partyName: string | null } | null;
}

/**
 * His lineSug(): the open invoice (money in) or purchase invoice (money out) whose
 * balance is within a rupee of the line, else the first whose party's name is in
 * the line's description. Drafts, quotations and notes are never suggested.
 */
export function suggest(line: { inMinor: number; outMinor: number; description: string; currency: string }, docs: readonly DocumentRead[]): DocumentRead | null {
  const amount = line.inMinor > 0 ? line.inMinor : line.outMinor;
  const side = line.inMinor > 0 ? 'sales' : 'purchases';
  const open = docs.filter((d) => d.status !== 'draft' && (d.type === 'invoice' || d.type === 'purchase') && d.payStatus !== 'paid'
    && d.side === side && d.currency === line.currency);
  const byAmount = open.find((d) => Math.abs(d.balanceMinor - amount) < 100);
  if (byAmount !== undefined) return byAmount;
  const words = line.description.toUpperCase();
  return open.find((d) => d.partyName !== null && words.includes(d.partyName.toUpperCase())) ?? null;
}

async function readBankLines(tx: OrgTx, docs: readonly DocumentRead[]): Promise<BankLineRead[]> {
  const rows = await tx<Record<string, unknown>[]>`
    select l.id, l.line_on::text as day, l.description, l.money_in_minor::text as inm, l.money_out_minor::text as outm, l.currency, l.ignored_at,
           p.document_id, d.number
    from bank_statement_lines l
    left join bill_payments p on p.bank_line_id = l.id
    left join bill_documents d on d.id = p.document_id
    order by l.line_on desc, l.created_at desc, l.id desc`;
  return rows.map((r) => {
    const base = { inMinor: n(r['inm']), outMinor: n(r['outm']), description: r['description'] as string, currency: r['currency'] as string };
    const state = r['document_id'] !== null ? 'matched' as const : r['ignored_at'] !== null ? 'ignored' as const : 'open' as const;
    const s = state === 'open' ? suggest(base, docs) : null;
    return {
      id: r['id'] as string, lineOn: r['day'] as string, ...base, state,
      matched: r['document_id'] === null ? null : { documentId: r['document_id'] as string, number: r['number'] as string },
      suggestion: s === null ? null : { documentId: s.id, number: s.number, partyName: s.partyName },
    };
  });
}

/* ── expenses ─────────────────────────────────────────────────────────────── */

export interface ExpenseRead {
  id: string; reference: string; spentOn: string; spentAt: string | null; amountMinor: number; currency: string; paidBy: string; category: string;
  vendorName: string; party: { kind: PartyKind; id: string } | null; gstin: string | null; department: string | null; expenseType: string | null;
  gstRate: number | null; note: string | null; receipt: { fileId: string; fileName: string; fileType: string } | null; voucherId: string | null;
}

async function readExpenses(tx: OrgTx, where = '', params: unknown[] = []): Promise<ExpenseRead[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select e.id, e.spent_on::text as day, to_char(e.spent_at, 'HH24:MI') as at, e.amount_minor::text as amount, e.currency, e.paid_by, e.category,
           e.vendor_name, e.production_house_id, e.personal_client_id, e.vendor_id, e.gstin, e.department, e.expense_type, e.gst_rate::text as gst,
           e.description, e.receipt_file_id, f.original_name, f.content_type, e.voucher_id
    from cash_expenses e left join org_files f on f.id = e.receipt_file_id
    ${where} order by e.spent_on desc, e.created_at desc, e.id desc`, params as never[]);
  return rows.map((r) => ({
    id: r['id'] as string, reference: expenseReference(r['id'] as string), spentOn: r['day'] as string, spentAt: r['at'] as string | null,
    amountMinor: n(r['amount']), currency: r['currency'] as string, paidBy: r['paid_by'] as string, category: r['category'] as string,
    vendorName: r['vendor_name'] as string,
    party: r['production_house_id'] !== null ? { kind: 'house', id: r['production_house_id'] as string }
      : r['personal_client_id'] !== null ? { kind: 'personal', id: r['personal_client_id'] as string }
        : r['vendor_id'] !== null ? { kind: 'vendor', id: r['vendor_id'] as string } : null,
    gstin: r['gstin'] as string | null, department: r['department'] as string | null, expenseType: r['expense_type'] as string | null,
    gstRate: nn(r['gst']), note: r['description'] as string | null,
    receipt: r['receipt_file_id'] === null ? null
      : { fileId: r['receipt_file_id'] as string, fileName: (r['original_name'] as string | null) ?? 'receipt', fileType: (r['content_type'] as string | null) ?? '' },
    voucherId: r['voucher_id'] as string | null,
  }));
}

/* ── the workspace read ───────────────────────────────────────────────────── */

export interface Party { kind: PartyKind; id: string; name: string; person: string | null; email: string | null; phone: string | null; address: string | null }

async function readParties(tx: OrgTx): Promise<{ customers: Party[]; suppliers: Party[] }> {
  const houses = await tx<{ id: string; name: string; city: string | null }[]>`
    select id, name, city from production_houses where retired_at is null order by lower(name), id`;
  const clients = await tx<{ id: string; name: string; city: string | null; email: string | null; phone: string | null }[]>`
    select id, name, city, email, phone from personal_clients order by lower(name), id`;
  const vendors = await tx<{ id: string; name: string; contact_name: string | null; email: string | null; phone: string | null; address: string | null; city: string | null }[]>`
    select id, name, contact_name, email, phone, address, city from vendors where retired_at is null order by lower(name), id`;
  return {
    customers: [
      ...houses.map((h) => ({ kind: 'house' as const, id: h.id, name: h.name, person: null, email: null, phone: null, address: h.city })),
      ...clients.map((c) => ({ kind: 'personal' as const, id: c.id, name: c.name, person: null, email: c.email, phone: c.phone, address: c.city })),
    ],
    suppliers: vendors.map((v) => ({
      kind: 'vendor' as const, id: v.id, name: v.name, person: v.contact_name, email: v.email, phone: v.phone,
      address: [v.address, v.city].filter((x): x is string => x !== null && x.trim() !== '').join(', ') || null,
    })),
  };
}

export async function readSeller(tx: OrgTx, orgId: string): Promise<{ name: string; address: string | null; gstin: string | null; fromProfile: boolean }> {
  const [row] = await tx<{ name: string; printed_name: string | null; legal_name: string | null; gstin: string | null; a1: string | null; a2: string | null; city: string | null; pin: string | null }[]>`
    select o.name, o.printed_name, b.legal_name, b.gstin, b.address_line1 as a1, b.address_line2 as a2, b.city, b.pin
    from orgs o left join billing_profiles b on true where o.id = ${orgId}::uuid`;
  // `on true`: RLS already narrows billing_profiles to this studio's one row; a hand-written tenancy filter is banned (api.test.ts).
  if (row === undefined) return { name: '', address: null, gstin: null, fromProfile: false };
  const address = row.a1 === null ? null : [row.a1, row.a2, [row.city, row.pin].filter((x) => x !== null).join(' ')].filter((x) => x !== null && x !== '').join(', ');
  return { name: row.legal_name ?? row.printed_name ?? row.name, address, gstin: row.gstin, fromProfile: row.legal_name !== null };
}

export interface Footer {
  notes: string | null; terms: string | null; template: 'reg' | 'red' | 'min'; shipLabel: string | null;
  bank: { accountName: string | null; branch: string | null; accountNumber: string | null; ifsc: string | null; upi: string | null };
}

export function registerLedger(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/ledger', orgRoute(async ({ tx, membership }) => {
    const [{ today } = { today: new Date().toISOString().slice(0, 10) }] = await tx<{ today: string }[]>`select current_date::text as today`;
    const documents = await readDocuments(tx, today);
    const earlier = await readEarlier(tx, today);
    const expenses = await readExpenses(tx);
    const kpiDocs: KpiDoc[] = [
      ...documents.map((d) => ({ type: d.type, status: d.status, issuedOn: d.issuedOn, dueOn: d.dueOn, currency: d.currency, grandMinor: d.totals.grandMinor, paidMinor: d.paidMinor })),
      ...earlier.map((d) => ({ type: d.type, status: d.status, issuedOn: d.issuedOn, dueOn: d.dueOn, currency: d.currency, grandMinor: d.grandMinor, paidMinor: d.paidMinor })),
    ];
    const byPeriod = Object.fromEntries(PERIODS.map((p) => [p, kpis(kpiDocs, expenses, p, today)])) as Record<Period, Kpis>;
    const year = today.slice(0, 4);
    const nextNumbers = Object.fromEntries(DOC_TYPES.map((t) => [t, nextNumber(t, year, documents.filter((d) => d.type === t).map((d) => d.number))])) as Record<DocType, string>;
    const lastOf = (side: 'sales' | 'purchases'): Footer | null => {
      const d = [...documents].filter((x) => x.side === side).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
      return d === undefined ? null : { notes: d.notes, terms: d.terms, template: d.template, shipLabel: d.shipLabel, bank: d.bank };
    };
    const [accounts, products, sheet] = [
      await tx<{ id: string; name: string; account_last4: string | null; ifsc: string | null }[]>`
        select id, name, account_last4, ifsc from bank_accounts order by created_at asc, id asc`,
      await readProducts(tx),
      await tx<{ locked: boolean }[]>`select locked from catalogue_sheets`,
    ];
    return {
      today, currency: CURRENCY,
      canWrite: membership.role !== 'viewer' && membership.role !== 'guest',
      seller: await readSeller(tx, membership.orgId),
      parties: await readParties(tx),
      documents, earlier, expenses, kpis: byPeriod, nextNumbers,
      lastFooter: { sales: lastOf('sales'), purchases: lastOf('purchases') },
      products, sheetLocked: sheet[0]?.locked === true,
      bankAccounts: accounts.map((a) => ({ id: a.id, name: a.name, last4: a.account_last4, ifsc: a.ifsc })),
      bankLines: await readBankLines(tx, documents),
      /** Bills with no tax breakdown, left out of the GST summary (his Reports), counted so the page can say so. */
      untaxedCount: earlier.length,
    };
  }));

  app.post('/v1/ledger/documents', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const type = body['type'];
    if (typeof type !== 'string' || !(DOC_TYPES as readonly string[]).includes(type)) return reply.code(400).send({ error: 'type must be invoice, quote, credit, purchase or debit' });
    const read = readDocBody(body, type as DocType);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.party !== null && !(await partyExists(tx, read.party))) return reply.code(404).send({ error: 'That directory entry was not found.' });
    let id: string;
    try {
      const [row] = await tx.savepoint((sp) => sp<{ id: string }[]>`
        insert into bill_documents (org_id, doc_type, number, issued_on, due_on, reference, production_house_id, personal_client_id, vendor_id,
          party_name, party_person, party_email, party_phone, party_address, party_gstin, gst_mode, round_off, ship_label, ship_minor, discount_minor,
          notes, terms, bank_account_name, bank_branch, bank_account_number, bank_ifsc, bank_upi, template, status, currency, created_by)
        values (${membership.orgId}::uuid, ${type}, ${read.number}, ${read.issuedOn}, ${read.dueOn}, ${read.reference},
          ${read.party?.kind === 'house' ? read.party.id : null}, ${read.party?.kind === 'personal' ? read.party.id : null},
          ${read.party?.kind === 'vendor' ? read.party.id : null}, ${read.partyName}, ${read.partyPerson}, ${read.partyEmail}, ${read.partyPhone},
          ${read.partyAddress}, ${read.partyGstin}, ${read.gstMode}, ${read.roundOff}, ${read.shipLabel}, ${read.shipMinor}, ${read.discountMinor},
          ${read.notes}, ${read.terms}, ${read.bankAccountName}, ${read.bankBranch}, ${read.bankAccountNumber}, ${read.bankIfsc}, ${read.bankUpi},
          ${read.template}, ${read.status}, ${CURRENCY}, ${membership.userId}::uuid)
        returning id`);
      if (row === undefined) throw new Error('impossible: the document insert returned no row');
      id = row.id;
    } catch (error) {
      if ((error as { constraint_name?: string }).constraint_name === 'bill_documents_number_once') return reply.code(409).send({ error: NUMBER_TAKEN(type as DocType, read.number) });
      throw error;
    }
    await writeLines(tx, membership.orgId, id, read.lines);
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    const [document] = await readDocuments(tx, today, 'where d.id = $1::uuid', [id]);
    return reply.code(201).send({ document });
  }));

  app.put('/v1/ledger/documents/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'document id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const [stored] = await tx<{ doc_type: DocType; status: string }[]>`select doc_type, status from bill_documents where id = ${id}::uuid for update`;
    if (stored === undefined) return reply.code(404).send({ error: 'document not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (body['type'] !== undefined && body['type'] !== stored.doc_type) return reply.code(400).send({ error: 'A document keeps its kind; make a new one instead.' });
    const read = readDocBody(body, stored.doc_type);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (stored.status === 'sent' && read.status === 'draft') return reply.code(409).send({ error: 'A document marked sent stays sent.' });
    if (read.party !== null && !(await partyExists(tx, read.party))) return reply.code(404).send({ error: 'That directory entry was not found.' });
    try {
      await tx.savepoint((sp) => sp`
        update bill_documents set number = ${read.number}, issued_on = ${read.issuedOn}, due_on = ${read.dueOn}, reference = ${read.reference},
          production_house_id = ${read.party?.kind === 'house' ? read.party.id : null},
          personal_client_id = ${read.party?.kind === 'personal' ? read.party.id : null},
          vendor_id = ${read.party?.kind === 'vendor' ? read.party.id : null},
          party_name = ${read.partyName}, party_person = ${read.partyPerson}, party_email = ${read.partyEmail}, party_phone = ${read.partyPhone},
          party_address = ${read.partyAddress}, party_gstin = ${read.partyGstin}, gst_mode = ${read.gstMode}, round_off = ${read.roundOff},
          ship_label = ${read.shipLabel}, ship_minor = ${read.shipMinor}, discount_minor = ${read.discountMinor}, notes = ${read.notes},
          terms = ${read.terms}, bank_account_name = ${read.bankAccountName}, bank_branch = ${read.bankBranch},
          bank_account_number = ${read.bankAccountNumber}, bank_ifsc = ${read.bankIfsc}, bank_upi = ${read.bankUpi},
          template = ${read.template}, status = ${read.status}, updated_at = now()
        where id = ${id}::uuid`);
    } catch (error) {
      if ((error as { constraint_name?: string }).constraint_name === 'bill_documents_number_once') return reply.code(409).send({ error: NUMBER_TAKEN(stored.doc_type, read.number) });
      throw error;
    }
    await writeLines(tx, membership.orgId, id, read.lines);
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    const [document] = await readDocuments(tx, today, 'where d.id = $1::uuid', [id]);
    return { document };
  }));

  app.delete('/v1/ledger/documents/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'document id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    // A note that names this document as the one it corrects keeps it: the database refuses (0198), and this says why.
    const naming = await tx<{ doc_type: DocType; number: string }[]>`select doc_type, number from bill_documents where corrects_id = ${id}::uuid order by number, id`;
    if (naming.length > 0) {
      const list = naming.map((x) => `${TYPES[x.doc_type].name} ${x.number}`).join(', ');
      return reply.code(409).send({ error: naming.length === 1
        ? `${list} corrects this document. Delete that note, or point it at another document, first.`
        : `${list} correct this document. Delete those notes, or point them at another document, first.` });
    }
    // Its lines and payments go with it; a statement line it was matched to is open again.
    const rows = await tx<{ id: string }[]>`delete from bill_documents where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'document not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── his Add Expense ── */

  app.post('/v1/ledger/expenses', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['spentOn', 'spentAt', 'amountMinor', 'paidBy', 'party', 'vendorName', 'category', 'gstin', 'voucher',
      'department', 'expenseType', 'gstRate', 'note', 'receiptFileId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    if (!isDay(body['spentOn'])) return reply.code(400).send({ error: 'Date must be a day (YYYY-MM-DD).' });
    const spentAt = body['spentAt'] ?? null;
    if (spentAt !== null && spentAt !== '' && (typeof spentAt !== 'string' || !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(spentAt))) return reply.code(400).send({ error: 'Time must be HH:MM.' });
    const amount = body['amountMinor'];
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) return reply.code(400).send({ error: 'Enter an amount first.' });
    const paidBy = body['paidBy'];
    if (typeof paidBy !== 'string' || !(EXPENSE_MODES as readonly string[]).includes(paidBy)) return reply.code(400).send({ error: 'Choose the transaction type: Cash, Bank Transfer, UPI, Card, Cheque or Other.' });
    const category = body['category'];
    if (typeof category !== 'string' || !(EXPENSE_CATS as readonly string[]).includes(category)) return reply.code(400).send({ error: 'Choose one of the categories.' });
    let party: { kind: PartyKind; id: string } | null = null;
    const p = body['party'];
    if (p !== null && p !== undefined) {
      const { kind, id } = p as { kind?: unknown; id?: unknown };
      if (!['house', 'personal', 'vendor'].includes(kind as string) || typeof id !== 'string' || !UUID.test(id)) return reply.code(400).send({ error: 'party must be { kind, id } from the directory' });
      party = { kind: kind as PartyKind, id };
    }
    let partyName: string | null = null;
    if (party !== null) {
      const rows = await tx.unsafe<{ name: string }[]>(`select name from ${PARTY_TABLE[party.kind]} where id = $1::uuid`, [party.id]);
      if (rows[0] === undefined) return reply.code(404).send({ error: 'That directory entry was not found.' });
      partyName = rows[0].name;
    }
    const typed = text(body['vendorName'], 'Paid to', 200);
    if (isErr(typed)) return reply.code(400).send({ error: typed.error });
    const vendorName = typed ?? partyName;
    if (vendorName === null) return reply.code(400).send({ error: 'Say who was paid: pick them from the directory, or type a name under Paid to.' });
    const gstinRaw = text(body['gstin'], 'GST number', 15);
    if (isErr(gstinRaw)) return reply.code(400).send({ error: gstinRaw.error });
    const gstin = gstinRaw === null ? null : gstinRaw.toUpperCase();
    if (gstin !== null && !GSTIN.test(gstin)) return reply.code(400).send({ error: 'A GST number is 15 characters, e.g. 27AAHFM2345R1Z6.' });
    const department = text(body['department'], 'Department / team', 120);
    if (isErr(department)) return reply.code(400).send({ error: department.error });
    const expenseType = text(body['expenseType'], 'Expense type', 120);
    if (isErr(expenseType)) return reply.code(400).send({ error: expenseType.error });
    const note = text(body['note'], 'Notes', 1000);
    if (isErr(note)) return reply.code(400).send({ error: note.error });
    const gstRate = body['gstRate'] ?? null;
    if (gstRate !== null && (typeof gstRate !== 'number' || !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100)) return reply.code(400).send({ error: 'GST must be a rate from 0 to 100.' });
    const receipt = body['receiptFileId'] ?? null;
    if (receipt !== null) {
      if (typeof receipt !== 'string' || !UUID.test(receipt)) return reply.code(400).send({ error: 'receiptFileId must be a file id' });
      const [f] = await tx<{ kind: string }[]>`select kind from org_files where id = ${receipt}::uuid`;
      if (f === undefined) return reply.code(404).send({ error: 'The receipt file was not found.' });
      if (f.kind !== 'picture' && f.kind !== 'document') return reply.code(400).send({ error: 'A receipt is a picture or a PDF.' });
    }
    const voucher = body['voucher'] ?? false;
    if (typeof voucher !== 'boolean') return reply.code(400).send({ error: 'voucher must be true or false' });
    let voucherId: string | null = null;
    if (voucher) {
      // His "Create a voucher for this expense": the same payment, as a voucher, saying what it was for.
      const [v] = await tx<{ id: string }[]>`
        insert into cash_vouchers (org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, created_by)
        values (${membership.orgId}::uuid, ${body['spentOn'] as string}, ${vendorName}, ${amount}, ${CURRENCY}, ${VOUCHER_MODE[paidBy] ?? 'Other'},
          ${note ?? expenseType ?? `${category} expense`}, ${membership.userId}::uuid)
        returning id`;
      voucherId = v?.id ?? null;
    }
    const [row] = await tx<{ id: string }[]>`
      insert into cash_expenses (org_id, spent_on, spent_at, vendor_name, category, amount_minor, currency, paid_by, description, receipt_file_id,
        production_house_id, personal_client_id, vendor_id, gstin, department, expense_type, gst_rate, voucher_id, created_by)
      values (${membership.orgId}::uuid, ${body['spentOn'] as string}, ${spentAt === '' ? null : spentAt as string | null}, ${vendorName}, ${category},
        ${amount}, ${CURRENCY}, ${paidBy}, ${note}, ${receipt as string | null},
        ${party?.kind === 'house' ? party.id : null}, ${party?.kind === 'personal' ? party.id : null}, ${party?.kind === 'vendor' ? party.id : null},
        ${gstin}, ${department}, ${expenseType}, ${gstRate as number | null}, ${voucherId}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: the expense insert returned no row');
    const [expense] = await readExpenses(tx, 'where e.id = $1::uuid', [row.id]);
    return reply.code(201).send({ expense });
  }));

  /* ── cash & bank ── */

  app.post('/v1/ledger/bank-accounts', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['name', 'accountNumber', 'ifsc']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const name = text(body['name'], 'Account name', 120);
    if (isErr(name)) return reply.code(400).send({ error: name.error });
    if (name === null) return reply.code(400).send({ error: 'Name is required' });
    const acc = text(body['accountNumber'], 'Account number', 40);
    if (isErr(acc)) return reply.code(400).send({ error: acc.error });
    const digits = acc === null ? null : acc.replace(/\s+/g, '');
    if (digits !== null && !/^[0-9]{4,34}$/.test(digits)) return reply.code(400).send({ error: 'An account number is digits, at least four of them.' });
    const ifscRaw = text(body['ifsc'], 'IFSC', 11);
    if (isErr(ifscRaw)) return reply.code(400).send({ error: ifscRaw.error });
    const ifsc = ifscRaw === null ? null : ifscRaw.toUpperCase();
    if (ifsc !== null && !IFSC.test(ifsc)) return reply.code(400).send({ error: 'An IFSC is 11 characters, e.g. HDFC0000123.' });
    // Only the last four digits are kept: the page shows no more, so it stores no more.
    const [row] = await tx<{ id: string }[]>`
      insert into bank_accounts (org_id, name, account_last4, ifsc, created_by)
      values (${membership.orgId}::uuid, ${name}, ${digits === null ? null : digits.slice(-4)}, ${ifsc}, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ account: { id: row?.id ?? '', name, last4: digits === null ? null : digits.slice(-4), ifsc } });
  }));

  /** His statement CSV: date (YYYY-MM-DD), description, debit, credit — every line checked, and nothing kept unless all are good. */
  app.post('/v1/ledger/bank-lines/import', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['csv']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const csv = body['csv'];
    if (typeof csv !== 'string' || csv.trim() === '') return reply.code(400).send({ error: 'Choose a CSV file: date (YYYY-MM-DD), description, debit, credit.' });
    if (csv.length > 2_000_000) return reply.code(413).send({ error: 'The file is over 2 MB. Split it and import each part.' });
    const records = readCsv(csv);
    const refusedLines: { line: number; reason: string }[] = [];
    const good: { day: string; description: string; out: number; in: number }[] = [];
    for (const [i, rec] of records.entries()) {
      const [d = '', desc = '', debit = '', credit = ''] = rec.cells.map((c) => c.trim());
      // A first line that names the columns is the header, not a line of the statement.
      if (i === 0 && !DAY.test(d) && /[a-z]/i.test(d)) continue;
      if (rec.cells.length < 4) { refusedLines.push({ line: rec.line, reason: 'It needs four cells: date, description, debit, credit.' }); continue; }
      if (!isDay(d)) { refusedLines.push({ line: rec.line, reason: `The date must be YYYY-MM-DD (it says "${d}").` }); continue; }
      if (desc === '' || desc.length > 300) { refusedLines.push({ line: rec.line, reason: 'It needs a description, up to 300 characters.' }); continue; }
      const out = readNumberCell(debit);
      const inn = readNumberCell(credit);
      if (out === undefined || (out !== null && out < 0)) { refusedLines.push({ line: rec.line, reason: `Debit must be an amount (it says "${debit}").` }); continue; }
      if (inn === undefined || (inn !== null && inn < 0)) { refusedLines.push({ line: rec.line, reason: `Credit must be an amount (it says "${credit}").` }); continue; }
      const outMinor = Math.round((out ?? 0) * 100);
      const inMinor = Math.round((inn ?? 0) * 100);
      if ((outMinor > 0) === (inMinor > 0)) { refusedLines.push({ line: rec.line, reason: 'A line is money in (credit) or money out (debit): exactly one of them.' }); continue; }
      good.push({ day: d, description: desc, out: outMinor, in: inMinor });
    }
    if (refusedLines.length > 0) {
      const k = refusedLines.length;
      return reply.code(400).send({ error: `${k} line${k === 1 ? ' was' : 's were'} refused, so nothing was imported. Correct ${k === 1 ? 'it' : 'them'} and import the file again.`, refused: refusedLines });
    }
    if (good.length === 0) return reply.code(400).send({ error: 'The file has no statement lines.', refused: [] });
    if (good.length > 5000) return reply.code(413).send({ error: 'A file can add up to 5,000 lines at a time.', refused: [] });
    for (const g of good) {
      await tx`insert into bank_statement_lines (org_id, line_on, description, money_in_minor, money_out_minor, currency, created_by)
        values (${membership.orgId}::uuid, ${g.day}, ${g.description}, ${g.in}, ${g.out}, ${CURRENCY}, ${membership.userId}::uuid)`;
    }
    return reply.code(201).send({ imported: good.length });
  }));

  app.post('/v1/ledger/bank-lines/:id/match', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'line id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['documentId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const documentId = body['documentId'];
    if (typeof documentId !== 'string' || !UUID.test(documentId)) return reply.code(400).send({ error: 'documentId must be a document id' });
    const [line] = await tx<{ day: string; inm: string; outm: string; currency: string; ignored: boolean; paid: boolean }[]>`
      select l.line_on::text as day, l.money_in_minor::text as inm, l.money_out_minor::text as outm, l.currency, l.ignored_at is not null as ignored,
             exists (select 1 from bill_payments p where p.bank_line_id = l.id) as paid
      from bank_statement_lines l where l.id = ${id}::uuid for update`;
    if (line === undefined) return reply.code(404).send({ error: 'statement line not found' });
    if (line.paid) return reply.code(409).send({ error: 'This line is already matched.' });
    if (line.ignored) return reply.code(409).send({ error: 'This line was ignored.' });
    const [{ today } = { today: '' }] = await tx<{ today: string }[]>`select current_date::text as today`;
    await tx`select id from bill_documents where id = ${documentId}::uuid for update`;
    const [doc] = await readDocuments(tx, today, 'where d.id = $1::uuid', [documentId]);
    if (doc === undefined) return reply.code(404).send({ error: 'document not found' });
    const inMinor = n(line.inm);
    const amount = inMinor > 0 ? inMinor : n(line.outm);
    const wanted = inMinor > 0 ? 'invoice' : 'purchase';
    if (doc.type !== wanted) return reply.code(409).send({ error: inMinor > 0 ? 'Money in pays a tax invoice.' : 'Money out pays a purchase invoice.' });
    if (doc.status === 'draft') return reply.code(409).send({ error: 'A draft is not owed yet; mark it sent first.' });
    if (doc.currency !== line.currency) return reply.code(409).send({ error: 'The line and the document are in different currencies.' });
    if (doc.balanceMinor <= 0) return reply.code(409).send({ error: `${doc.number} is already paid.` });
    // His match: the line pays the document, and never more than is owed.
    const pay = Math.min(amount, doc.balanceMinor);
    await tx`insert into bill_payments (org_id, document_id, amount_minor, paid_on, bank_line_id, created_by)
      values (${membership.orgId}::uuid, ${documentId}::uuid, ${pay}, ${line.day}, ${id}::uuid, ${membership.userId}::uuid)`;
    const [after] = await readDocuments(tx, today, 'where d.id = $1::uuid', [documentId]);
    return { document: after, paidMinor: pay };
  }));

  app.post('/v1/ledger/bank-lines/:id/ignore', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'line id must be a uuid' });
    const refused = refuseViewer(membership, reply);
    if (refused !== null) return refused;
    const [line] = await tx<{ paid: boolean }[]>`
      select exists (select 1 from bill_payments p where p.bank_line_id = l.id) as paid from bank_statement_lines l where l.id = ${id}::uuid for update`;
    if (line === undefined) return reply.code(404).send({ error: 'statement line not found' });
    if (line.paid) return reply.code(409).send({ error: 'This line is matched to a payment.' });
    await tx`update bank_statement_lines set ignored_at = coalesce(ignored_at, now()) where id = ${id}::uuid`;
    return { ignored: true };
  }));
}
