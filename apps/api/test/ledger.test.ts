/**
 * SIR'S BILLING & EXPENSES APP, ON STORED ROWS (0176).
 *
 * Every figure his Overview prints is asserted against rows written here and
 * worked by hand: a document's totals from its lines, what was paid from its
 * payments, the period's sums per currency. Every action is watched landing in
 * the database: a document and its lines, an expense and the voucher it asked
 * for, statement lines imported (or refused line by line, writing nothing), a
 * line matched to a payment. Documents are found by id, never by position.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { Kpis } from '../src/ledger-math.js';
import type { DocumentRead } from '../src/routes/ledger.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';

let app: FastifyInstance;
let owner: postgres.Sql;
let today = '';
let ana = '';
let viewer = '';
let outsider = '';
let houseId = '';
let vendorId = '';
let theirHouse = '';
let receiptId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

interface Workspace {
  today: string; documents: DocumentRead[]; earlier: { id: string; source: string; grandMinor: number; payStatus: string }[];
  kpis: Record<'month' | 'last' | 'quarter' | 'fy' | 'all', Kpis>; nextNumbers: Record<string, string>;
  expenses: { id: string; amountMinor: number; voucherId: string | null; category: string; paidBy: string }[];
  bankLines: { id: string; state: string; inMinor: number; outMinor: number; suggestion: { documentId: string } | null; matched: { documentId: string } | null }[];
  bankAccounts: { id: string; name: string; last4: string | null }[];
  seller: { name: string; fromProfile: boolean }; parties: { customers: { kind: string; id: string; name: string }[]; suppliers: { id: string }[] };
  lastFooter: { sales: { terms: string | null } | null; purchases: unknown }; untaxedCount: number;
}
const workspace = async (headers = as(ana)): Promise<Workspace> => (await call('GET', '/v1/ledger', undefined, headers)).json<Workspace>();

/** His first tax invoice, by its lines: ₹1,50,662.00 when rounded. */
const firstInvoice = (over: Record<string, unknown> = {}) => ({
  type: 'invoice', number: `INV-${today.slice(0, 4)}-0001`, issuedOn: today, dueOn: null, reference: 'PO-118',
  party: { kind: 'house', id: houseId }, partyName: 'Lantern Pictures', partyPerson: 'N. Kapoor', partyEmail: 'accounts@lantern.test',
  partyPhone: '+91 98200 11001', partyAddress: '14, Link Road, Mumbai', partyGstin: '27aabcm1234f1z5',
  gstMode: 'intra', roundOff: true, shipLabel: 'Shipping & handling', shipMinor: 0, discountMinor: 0,
  notes: 'Thank you for your business.', terms: 'Payment due in 30 days.', bankAccountName: 'Atelier Nine', bankBranch: 'HDFC, Andheri',
  bankAccountNumber: '5010 0012 345678', bankIfsc: 'hdfc0000123', bankUpi: 'atelier@hdfcbank', template: 'red', status: 'sent',
  lines: [
    { name: 'Costume design, lead cast, 12 looks', hsn: '9988', description: null, quantity: 12, unit: 'pcs', rateMinor: 950000, discountPct: 0, taxPct: 18 },
    { name: 'Hand embroidery (per piece)', hsn: '9988', description: 'Zardozi', quantity: 12, unit: 'pcs', rateMinor: 120000, discountPct: 5, taxPct: 18 },
  ],
  ...over,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const [d] = await owner<{ d: string }[]>`select current_date::text as d`;
  today = d?.d ?? '';
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@ledger.test', 'Ana Brook') returning id`;
  ana = a?.id ?? '';
  const [v] = await owner<{ id: string }[]>`insert into users (email) values ('vera@ledger.test') returning id`;
  viewer = v?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer'), (${ORG}, ${viewer}::uuid, 'viewer')`;
  const [h] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, city, created_by) values (${ORG}, 'Lantern Pictures', 'Mumbai', ${ana}::uuid) returning id`;
  houseId = h?.id ?? '';
  const [ven] = await owner<{ id: string }[]>`insert into vendors (org_id, name, kind, contact_name, created_by) values (${ORG}, 'Needle Row', 'tailor', 'F. Khan', ${ana}::uuid) returning id`;
  vendorId = ven?.id ?? '';
  const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'picture', ${`orgs/${ORG}/receipt.png`}, ${'e'.repeat(64)}, 10, 'image/png', 'receipt.png', ${ana}::uuid) returning id`;
  receiptId = f?.id ?? '';
  // A sales bill from before this page (0105): paid, ₹10,000.
  const [sb] = await owner<{ id: string }[]>`
    insert into sales_bills (org_id, production_house_id, issued_on, status, paid_on, currency, created_by)
    values (${ORG}, ${houseId}, ${today}, 'paid', ${today}, 'INR', ${ana}::uuid) returning id`;
  await owner`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, created_by)
    values (${ORG}, ${sb?.id ?? ''}, 'Fittings', 2, 500000, ${ana}::uuid)`;

  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@ledger.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  const [th] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${OTHER}, 'Their House', ${outsider}::uuid) returning id`;
  theirHouse = th?.id ?? '';
  await owner`select set_config('app.current_org', ${ORG}, false)`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('a studio with only an earlier sales bill', () => {
  it('counts it in his Overview, names it as what it is, and invents nothing else', async () => {
    const w = await workspace();
    expect(w.documents).toHaveLength(0);
    expect(w.earlier.map((e) => [e.source, e.grandMinor, e.payStatus])).toEqual([['sales-bill', 1000000, 'paid']]);
    expect(w.kpis.all.totalSales).toEqual({ INR: 1000000 });
    expect(w.kpis.all.paid).toEqual({ INR: 1000000 });
    expect(w.kpis.all.receivables).toEqual({});
    expect(w.kpis.all.totalExpenses).toEqual({});
    expect(w.untaxedCount).toBe(1);
    expect(w.nextNumbers['invoice']).toBe(`INV-${today.slice(0, 4)}-0001`);
    expect(w.lastFooter.sales).toBeNull();
    expect(w.seller).toEqual({ name: 'Atelier Nine', address: null, gstin: null, fromProfile: false });
    expect(w.parties.customers.map((c) => c.name)).toEqual(['Lantern Pictures']);
  });
});

describe('documents', () => {
  let invoiceId = '';
  it('a tax invoice is stored with its lines, and every total is worked from them', async () => {
    const r = await call('POST', '/v1/ledger/documents', firstInvoice());
    expect(r.statusCode).toBe(201);
    const doc = r.json<{ document: DocumentRead }>().document;
    invoiceId = doc.id;
    expect(doc.totals).toEqual({ subMinor: 12768000, taxMinor: 2298240, cgstMinor: 1149120, sgstMinor: 1149120, igstMinor: 0,
      flatMinor: 0, shipMinor: 0, roundMinor: -40, grandMinor: 15066200 });
    expect(doc.lines.map((l) => l.amountMinor)).toEqual([11400000, 1368000]);
    expect([doc.payStatus, doc.paidMinor, doc.balanceMinor]).toEqual(['sent', 0, 15066200]);
    // Codes are stored as codes: upper case; spaces out of the account number.
    expect([doc.partyGstin, doc.bank.ifsc, doc.bank.accountNumber]).toEqual(['27AABCM1234F1Z5', 'HDFC0000123', '50100012345678']);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from bill_document_lines where document_id = ${invoiceId}::uuid`;
    expect(n).toBe(2);
  });

  it('his Overview counts it, and the next number follows it; the next document carries the last one’s terms', async () => {
    const w = await workspace();
    expect(w.kpis.month.totalSales).toEqual({ INR: 15066200 + 1000000 });
    expect(w.kpis.month.receivables).toEqual({ INR: 15066200 });
    expect(w.nextNumbers['invoice']).toBe(`INV-${today.slice(0, 4)}-0002`);
    expect(w.lastFooter.sales?.terms).toBe('Payment due in 30 days.');
  });

  it('a number names one document of its kind; a sent one names who it is for and has an item', async () => {
    const dup = await call('POST', '/v1/ledger/documents', firstInvoice());
    expect(dup.statusCode).toBe(409);
    expect(dup.json<{ error: string }>().error).toBe(`Tax Invoice INV-${today.slice(0, 4)}-0001 already exists. Give this one another number.`);
    const nobody = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-X-1', partyName: '', party: null }));
    expect(nobody.json<{ error: string }>().error).toBe('Name the customer before marking it sent.');
    const empty = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-X-2', lines: [] }));
    expect(empty.json<{ error: string }>().error).toBe('Add at least one item before marking it sent.');
    const blank = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-X-3', status: 'draft',
      lines: [{ name: '', hsn: null, description: null, quantity: 1, unit: 'pcs', rateMinor: 0, discountPct: 0, taxPct: null }] }));
    expect(blank.json<{ error: string }>().error).toBe('Item 1 needs a name or a rate.');
  });

  it('a sale is never to a workshop, and another studio’s house is not found', async () => {
    const toVendor = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-X-4', party: { kind: 'vendor', id: vendorId } }));
    expect(toVendor.json<{ error: string }>().error).toBe('A sale is to a production house or a client.');
    const theirs = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-X-5', party: { kind: 'house', id: theirHouse } }));
    expect(theirs.statusCode).toBe(404);
  });

  it('saving again replaces the lines and the totals follow; a sent document stays sent', async () => {
    const r = await call('PUT', `/v1/ledger/documents/${invoiceId}`, firstInvoice({ type: undefined, gstMode: 'inter', roundOff: false,
      lines: [{ name: 'Costume rental (per day)', hsn: '9987', description: null, quantity: 14, unit: 'day', rateMinor: 250000, discountPct: 10, taxPct: 18 },
        { name: 'Fittings and alterations', hsn: null, description: null, quantity: 1, unit: 'pcs', rateMinor: 1800000, discountPct: 0, taxPct: 18 }] }));
    expect(r.statusCode).toBe(200);
    const doc = r.json<{ document: DocumentRead }>().document;
    expect([doc.totals.subMinor, doc.totals.igstMinor, doc.totals.cgstMinor, doc.totals.grandMinor]).toEqual([4950000, 891000, 0, 5841000]);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from bill_document_lines where document_id = ${invoiceId}::uuid`;
    expect(n).toBe(2);
    const back = await call('PUT', `/v1/ledger/documents/${invoiceId}`, firstInvoice({ type: undefined, status: 'draft' }));
    expect(back.statusCode).toBe(409);
    expect(back.json<{ error: string }>().error).toBe('A document marked sent stays sent.');
  });

  it('past its due date it is overdue, and his Overview says so', async () => {
    const r = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-OLD-0002', issuedOn: '2026-01-05', dueOn: '2026-02-04',
      lines: [{ name: 'Wardrobe supervision', hsn: null, description: null, quantity: 1, unit: 'pcs', rateMinor: 100000, discountPct: 0, taxPct: null }] }));
    const doc = r.json<{ document: DocumentRead }>().document;
    expect(doc.payStatus).toBe('overdue');
    const w = await workspace();
    expect(w.kpis.all.overdueInvoices).toBe(1);
    expect(w.kpis.all.overdueReceivable).toEqual({ INR: 100000 });
  });

  it('a purchase invoice and a debit note make his payables; a draft is counted as a draft', async () => {
    const purchase = await call('POST', '/v1/ledger/documents', firstInvoice({ type: 'purchase', number: 'PUR-2026-0001', party: { kind: 'vendor', id: vendorId },
      partyName: 'Needle Row', partyGstin: null, gstMode: 'intra', roundOff: false,
      lines: [{ name: 'Raw silk (per metre)', hsn: '5007', description: null, quantity: 60, unit: 'mtr', rateMinor: 78000, discountPct: 0, taxPct: 5 }] }));
    expect(purchase.statusCode).toBe(201);
    expect(purchase.json<{ document: DocumentRead }>().document.totals.grandMinor).toBe(4914000);
    await call('POST', '/v1/ledger/documents', firstInvoice({ type: 'debit', number: 'DN-2026-0001', party: null, partyName: 'Needle Row', partyGstin: null,
      gstMode: 'intra', roundOff: false, lines: [{ name: 'Short supply', hsn: null, description: null, quantity: 1, unit: 'pcs', rateMinor: 14000, discountPct: 0, taxPct: null }] }));
    await call('POST', '/v1/ledger/documents', firstInvoice({ type: 'quote', number: 'QTN-2026-0001', status: 'draft' }));
    const w = await workspace();
    expect(w.kpis.month.totalPurchases).toEqual({ INR: 4914000 - 14000 });
    expect(w.kpis.month.payables).toEqual({ INR: 4914000 - 14000 });
    expect(w.kpis.all.draftInvoices).toBe(1);
  });

  it('a viewer reads and writes nothing; another studio sees none of it', async () => {
    const r = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-V-1' }), as(viewer));
    expect(r.statusCode).toBe(403);
    expect((await workspace(as(outsider, OTHER))).documents).toHaveLength(0);
    expect((await call('DELETE', `/v1/ledger/documents/${invoiceId}`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('cash & bank', () => {
  it('Add bank keeps the last four digits and nothing more', async () => {
    const r = await call('POST', '/v1/ledger/bank-accounts', { name: 'HDFC Bank · Current', accountNumber: '50100012345678', ifsc: 'HDFC0000123' });
    expect(r.statusCode).toBe(201);
    const [row] = await owner<{ account_last4: string }[]>`select account_last4 from bank_accounts where org_id = ${ORG}`;
    expect(row?.account_last4).toBe('5678');
  });

  it('a statement CSV is refused line by line, by its line numbers, and nothing is kept', async () => {
    const csv = ['date,description,debit,credit', `${today},NEFT · LANTERN PICTURES,,58410`, '2026-13-01,BAD DATE,,100', `${today},,10,`,
      `${today},BOTH WAYS,10,10`, `${today},WORDS,ten,`].join('\n');
    const r = await call('POST', '/v1/ledger/bank-lines/import', { csv });
    expect(r.statusCode).toBe(400);
    expect(r.json<{ refused: { line: number; reason: string }[] }>().refused).toEqual([
      { line: 3, reason: 'The date must be YYYY-MM-DD (it says "2026-13-01").' },
      { line: 4, reason: 'It needs a description, up to 300 characters.' },
      { line: 5, reason: 'A line is money in (credit) or money out (debit): exactly one of them.' },
      { line: 6, reason: 'Debit must be an amount (it says "ten").' },
    ]);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from bank_statement_lines`;
    expect(n).toBe(0);
  });

  it('a good file is kept; a line is suggested for the invoice whose balance it equals, and matching it records the payment', async () => {
    const csv = `date,description,debit,credit\n${today},NEFT · LANTERN PICTURES,,"58,410.00"\n${today},BANK CHARGES QTR,354,\n`;
    const r = await call('POST', '/v1/ledger/bank-lines/import', { csv });
    expect(r.json<{ imported: number }>().imported).toBe(2);
    const w = await workspace();
    const credit = w.bankLines.find((l) => l.inMinor === 5841000);
    const invoice = w.documents.find((d) => d.number === `INV-${today.slice(0, 4)}-0001`);
    expect(credit?.suggestion?.documentId).toBe(invoice?.id);
    expect(w.bankLines.find((l) => l.outMinor === 35400)?.suggestion).toBeNull();
    const m = await call('POST', `/v1/ledger/bank-lines/${credit?.id ?? ''}/match`, { documentId: invoice?.id });
    expect(m.statusCode).toBe(200);
    expect(m.json<{ document: DocumentRead }>().document).toMatchObject({ payStatus: 'paid', paidMinor: 5841000, balanceMinor: 0 });
    const [pay] = await owner<{ amount: string; line: string }[]>`select amount_minor::text as amount, bank_line_id::text as line from bill_payments`;
    expect(pay).toEqual({ amount: '5841000', line: credit?.id });
    expect((await call('POST', `/v1/ledger/bank-lines/${credit?.id ?? ''}/match`, { documentId: invoice?.id })).statusCode).toBe(409);
    expect((await call('POST', `/v1/ledger/bank-lines/${credit?.id ?? ''}/ignore`)).statusCode).toBe(409);
    const after = await workspace();
    expect(after.bankLines.find((l) => l.id === credit?.id)?.state).toBe('matched');
    expect(after.kpis.month.paid).toEqual({ INR: 5841000 + 1000000 });
  });

  it('money out never pays a sale, and an ignored line is set aside', async () => {
    const w = await workspace();
    const charge = w.bankLines.find((l) => l.outMinor === 35400);
    const sale = w.documents.find((d) => d.number === 'INV-OLD-0002');
    const wrong = await call('POST', `/v1/ledger/bank-lines/${charge?.id ?? ''}/match`, { documentId: sale?.id });
    expect(wrong.json<{ error: string }>().error).toBe('Money out pays a purchase invoice.');
    expect((await call('POST', `/v1/ledger/bank-lines/${charge?.id ?? ''}/ignore`)).statusCode).toBe(200);
    expect((await workspace()).bankLines.find((l) => l.id === charge?.id)?.state).toBe('ignored');
  });

  it('deleting a document takes its payments with it, and its line is open again', async () => {
    const w = await workspace();
    const invoice = w.documents.find((d) => d.number === `INV-${today.slice(0, 4)}-0001`);
    expect((await call('DELETE', `/v1/ledger/documents/${invoice?.id ?? ''}`)).statusCode).toBe(204);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from bill_payments`;
    expect(n).toBe(0);
    expect((await workspace()).bankLines.find((l) => l.inMinor === 5841000)?.state).toBe('open');
  });
});

describe('his Add Expense', () => {
  it('is a cash expense with his fields; asking for a voucher writes one, with his transaction type', async () => {
    const r = await call('POST', '/v1/ledger/expenses', {
      spentOn: today, spentAt: '14:30', amountMinor: 120000, paidBy: 'Bank Transfer', party: { kind: 'vendor', id: vendorId }, vendorName: '',
      category: 'Travel', gstin: '27aahfm2345r1z6', voucher: true, department: 'Wardrobe', expenseType: 'Fitting runs', gstRate: 18,
      note: 'Andheri to Bandra', receiptFileId: receiptId,
    });
    expect(r.statusCode).toBe(201);
    const [row] = await owner<Record<string, unknown>[]>`
      select e.vendor_name, e.paid_by, e.gstin, e.gst_rate::text as gst, to_char(e.spent_at, 'HH24:MI') as at, v.pay_mode, v.paid_to, v.purpose, v.amount_minor::text as amount
      from cash_expenses e join cash_vouchers v on v.id = e.voucher_id`;
    expect(row).toEqual({ vendor_name: 'Needle Row', paid_by: 'Bank Transfer', gstin: '27AAHFM2345R1Z6', gst: '18.00', at: '14:30',
      pay_mode: 'Bank transfer', paid_to: 'Needle Row', purpose: 'Andheri to Bandra', amount: '120000' });
    expect((await workspace()).kpis.month.totalExpenses).toEqual({ INR: 120000 });
  });

  it('refuses an expense with no amount, no payee or a category not his, in words', async () => {
    const base = { spentOn: today, amountMinor: 500, paidBy: 'Cash', vendorName: 'Courier', category: 'Shipping' };
    expect((await call('POST', '/v1/ledger/expenses', { ...base, amountMinor: 0 })).json<{ error: string }>().error).toBe('Enter an amount first.');
    expect((await call('POST', '/v1/ledger/expenses', { ...base, vendorName: '  ' })).json<{ error: string }>().error)
      .toBe('Say who was paid: pick them from the directory, or type a name under Paid to.');
    expect((await call('POST', '/v1/ledger/expenses', { ...base, category: 'Catering' })).json<{ error: string }>().error).toBe('Choose one of the categories.');
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from cash_expenses`;
    expect(n).toBe(1);
  });
});

describe('e-mailing a document', () => {
  it('sends the party every line and the totals, from the sender, and marks a draft sent', async () => {
    const draft = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-MAIL-1', status: 'draft' }));
    expect(draft.statusCode, draft.body).toBe(201);
    const id = draft.json<{ document: DocumentRead }>().document.id;
    const r = await call('POST', `/v1/ledger/documents/${id}/email`);
    expect(r.statusCode, r.body).toBe(201);
    const out = r.json<{ document: DocumentRead; mail: { to: string; label: string } }>();
    expect(out.document.status).toBe('sent');
    expect(out.mail.to).toBe('accounts@lantern.test');
    const rows = await owner<{ to_email: string; reply_to: string | null; subject: string; text_body: string }[]>`
      select to_email, reply_to, subject, text_body from mail_outbox where subject like ${'%INV-MAIL-1%'}`;
    expect(rows).toHaveLength(1);
    const m = rows[0];
    expect([m?.to_email, m?.reply_to, m?.subject]).toEqual(['accounts@lantern.test', 'ana@ledger.test', 'Tax Invoice INV-MAIL-1 from Atelier Nine']);
    expect(m?.text_body).toContain('Costume design, lead cast, 12 looks: 12 pcs × ₹9,500 = ₹1,14,000');
    expect(m?.text_body).toContain('Total: ₹1,50,662');
    expect(m?.text_body).toContain('IFSC: HDFC0000123');
  });

  it('refuses a document with no e-mail for the party, and a viewer; neither leaves a mail', async () => {
    const none = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-MAIL-2', status: 'draft', partyEmail: null }));
    expect(none.statusCode, none.body).toBe(201);
    const id = none.json<{ document: DocumentRead }>().document.id;
    const r = await call('POST', `/v1/ledger/documents/${id}/email`);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'This tax invoice has no e-mail for the party. Add their e-mail in the party details, save, and send again.' });
    expect((await call('POST', `/v1/ledger/documents/${id}/email`, undefined, as(viewer))).statusCode).toBe(403);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from mail_outbox where subject like ${'%INV-MAIL-2%'}`;
    expect(n).toBe(0);
    const [{ status } = { status: '' }] = await owner<{ status: string }[]>`select status from bill_documents where id = ${id}::uuid`;
    expect(status).toBe('draft');
  });
});

describe('a payment recorded by hand', () => {
  it('records cash against a sent invoice, never more than is owed or after today, and removes it again', async () => {
    const made = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-HAND-1', issuedOn: '2026-01-05', dueOn: null }));
    expect(made.statusCode, made.body).toBe(201);
    const doc = made.json<{ document: DocumentRead }>().document;
    expect(doc.totals.grandMinor).toBe(15066200);
    const url = `/v1/ledger/documents/${doc.id}/payments`;

    const part = await call('POST', url, { amountMinor: 5000000, paidOn: '2026-01-20' });
    expect(part.statusCode, part.body).toBe(201);
    const after = part.json<{ document: DocumentRead }>().document;
    expect([after.paidMinor, after.balanceMinor, after.payStatus]).toEqual([5000000, 10066200, 'partial']);
    expect(after.payments.map((p) => [p.amountMinor, p.paidOn, p.bankLineId])).toEqual([[5000000, '2026-01-20', null]]);

    const over = await call('POST', url, { amountMinor: 10066201, paidOn: today });
    expect(over.statusCode).toBe(409);
    expect(over.json()).toEqual({ error: 'That is more than the ₹1,00,662 still owed on INV-HAND-1.' });
    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
    expect((await call('POST', url, { amountMinor: 100, paidOn: tomorrow })).json()).toEqual({ error: 'A payment cannot be dated after today.' });
    expect((await call('POST', url, { amountMinor: 100, paidOn: '2026-01-01' })).json()).toEqual({ error: 'INV-HAND-1 was issued on 2026-01-05; a payment for it comes after.' });
    expect((await call('POST', url, { amountMinor: 0, paidOn: today })).json()).toEqual({ error: 'Give an amount above zero.' });
    expect((await call('POST', url, { amountMinor: 100, paidOn: '2026-02-30' })).json()).toEqual({ error: 'Give the day it was paid.' });
    expect((await call('POST', url, { amountMinor: 100, paidOn: today, method: 'cash' })).json()).toEqual({ error: 'unknown field(s): method' });
    expect((await call('POST', url, { amountMinor: 100, paidOn: today }, as(viewer))).statusCode).toBe(403);

    const rest = await call('POST', url, { amountMinor: 10066200, paidOn: today });
    expect(rest.statusCode, rest.body).toBe(201);
    const paid = rest.json<{ document: DocumentRead }>().document;
    expect([paid.balanceMinor, paid.payStatus]).toEqual([0, 'paid']);
    expect((await call('POST', url, { amountMinor: 100, paidOn: today })).json()).toEqual({ error: 'INV-HAND-1 is already paid.' });

    const first = paid.payments.find((p) => p.amountMinor === 5000000);
    expect(first).toBeDefined();
    const gone = await call('DELETE', `/v1/ledger/payments/${first?.id ?? ''}`);
    expect(gone.statusCode, gone.body).toBe(200);
    const back = gone.json<{ document: DocumentRead }>().document;
    expect([back.paidMinor, back.balanceMinor, back.payStatus]).toEqual([10066200, 5000000, 'partial']);
  });

  it('refuses a draft and a quotation, and will not remove a payment matched from a bank statement line', async () => {
    const draft = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-HAND-2', status: 'draft' }));
    const draftId = draft.json<{ document: DocumentRead }>().document.id;
    const d = await call('POST', `/v1/ledger/documents/${draftId}/payments`, { amountMinor: 100, paidOn: today });
    expect([d.statusCode, d.json()]).toEqual([409, { error: 'A draft is not owed yet; mark it sent first.' }]);

    const quote = await call('POST', '/v1/ledger/documents', firstInvoice({ type: 'quote', number: 'QT-HAND-1' }));
    expect(quote.statusCode, quote.body).toBe(201);
    const q = await call('POST', `/v1/ledger/documents/${quote.json<{ document: DocumentRead }>().document.id}/payments`, { amountMinor: 100, paidOn: today });
    expect([q.statusCode, q.json()]).toEqual([409, { error: 'A quotation is not paid; record payments on a tax invoice or a purchase invoice.' }]);

    // The statement credit the bank-line tests left open again pays a fresh invoice; that payment is the bank's to undo.
    const inv = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-HAND-3' }));
    expect(inv.statusCode, inv.body).toBe(201);
    const line = (await workspace()).bankLines.find((l) => l.inMinor === 5841000 && l.state === 'open');
    expect(line).toBeDefined();
    const m = await call('POST', `/v1/ledger/bank-lines/${line?.id ?? ''}/match`, { documentId: inv.json<{ document: DocumentRead }>().document.id });
    expect(m.statusCode, m.body).toBe(200);
    const pay = m.json<{ document: DocumentRead }>().document.payments.find((p) => p.bankLineId === line?.id);
    expect(pay).toBeDefined();
    const r = await call('DELETE', `/v1/ledger/payments/${pay?.id ?? ''}`);
    expect([r.statusCode, r.json()]).toEqual([409, { error: 'This payment came from a bank statement line; undo it from Cash & Bank.' }]);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from bill_payments where id = ${pay?.id ?? ''}::uuid`;
    expect(n).toBe(1);
  });
});

describe('a note names the invoice it corrects (0198)', () => {
  it('a credit note names a sent tax invoice; the read, the mail and the delete all keep to it', async () => {
    const inv = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-NOTE-1', issuedOn: '2026-02-01', dueOn: null }));
    expect(inv.statusCode, inv.body).toBe(201);
    const invoice = inv.json<{ document: DocumentRead }>().document;
    const cn = await call('POST', '/v1/ledger/documents', firstInvoice({ type: 'credit', number: 'CN-NOTE-1', issuedOn: '2026-02-10', dueOn: null }));
    expect(cn.statusCode, cn.body).toBe(201);
    const note = cn.json<{ document: DocumentRead }>().document;
    expect(note.against).toBeNull();

    const set = await call('PUT', `/v1/ledger/documents/${note.id}/against`, { documentId: invoice.id });
    expect(set.statusCode, set.body).toBe(200);
    expect(set.json<{ document: DocumentRead }>().document.against).toEqual({ id: invoice.id, type: 'invoice', typeName: 'Tax Invoice', number: 'INV-NOTE-1', issuedOn: '2026-02-01' });
    expect((await workspace()).documents.find((d) => d.id === note.id)?.against?.number).toBe('INV-NOTE-1');

    // The mail to the party says which invoice it corrects.
    expect((await call('POST', `/v1/ledger/documents/${note.id}/email`)).statusCode).toBe(201);
    const [m] = await owner<{ text_body: string }[]>`select text_body from mail_outbox where subject like ${'%CN-NOTE-1%'}`;
    expect(m?.text_body).toContain('It corrects Tax Invoice INV-NOTE-1, issued 2026-02-01.');

    // The invoice cannot be deleted from under its note.
    const del = await call('DELETE', `/v1/ledger/documents/${invoice.id}`);
    expect([del.statusCode, del.json()]).toEqual([409, { error: 'Credit Note CN-NOTE-1 corrects this document. Delete that note, or point it at another document, first.' }]);
    // Cleared, it can.
    const cleared = await call('PUT', `/v1/ledger/documents/${note.id}/against`, { documentId: null });
    expect(cleared.json<{ document: DocumentRead }>().document.against).toBeNull();
    expect((await call('DELETE', `/v1/ledger/documents/${invoice.id}`)).statusCode).toBe(204);
  });

  it('refuses the wrong pairings, a draft invoice, an invoice dated after the note, and a note on an invoice', async () => {
    const inv = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-NOTE-2', issuedOn: '2026-03-05', dueOn: null }));
    const invoice = inv.json<{ document: DocumentRead }>().document;
    const draft = await call('POST', '/v1/ledger/documents', firstInvoice({ number: 'INV-NOTE-3', issuedOn: '2026-03-01', dueOn: null, status: 'draft' }));
    const draftId = draft.json<{ document: DocumentRead }>().document.id;
    const cn = await call('POST', '/v1/ledger/documents', firstInvoice({ type: 'credit', number: 'CN-NOTE-2', issuedOn: '2026-03-02', dueOn: null }));
    const note = cn.json<{ document: DocumentRead }>().document;
    const put = (id: string, body: unknown) => call('PUT', `/v1/ledger/documents/${id}/against`, body);
    const said = async (id: string, body: unknown): Promise<[number, unknown]> => { const r = await put(id, body); return [r.statusCode, r.json()]; };

    expect(await said(note.id, { documentId: invoice.id })).toEqual([409, { error: 'INV-NOTE-2 is dated 2026-03-05, after this note (2026-03-02); a note comes after the invoice it corrects.' }]);
    expect(await said(note.id, { documentId: draftId })).toEqual([409, { error: 'INV-NOTE-3 is still a draft; a note corrects an invoice that was sent.' }]);
    expect(await said(invoice.id, { documentId: draftId })).toEqual([409, { error: 'Only a credit note or a debit note names the invoice it corrects.' }]);
    const quote = await call('POST', '/v1/ledger/documents', firstInvoice({ type: 'quote', number: 'QT-NOTE-1', issuedOn: '2026-03-01', dueOn: null }));
    expect(await said(note.id, { documentId: quote.json<{ document: DocumentRead }>().document.id })).toEqual([409, { error: 'A credit note corrects a tax invoice.' }]);
    expect(await said(note.id, { documentId: 'not-a-uuid' })).toEqual([400, { error: 'documentId must be a uuid or null' }]);
    expect(await said(note.id, { documentId: null, extra: 1 })).toEqual([400, { error: 'unknown field(s): extra' }]);
    expect((await call('PUT', `/v1/ledger/documents/${note.id}/against`, { documentId: null }, as(viewer))).statusCode).toBe(403);
    const [{ corrects } = { corrects: 'unread' }] = await owner<{ corrects: string | null }[]>`select corrects_id::text as corrects from bill_documents where id = ${note.id}::uuid`;
    expect(corrects).toBeNull();
  });
});
