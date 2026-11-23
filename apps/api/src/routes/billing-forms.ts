/**
 * BILLING'S CREATE FORMS — preview36 completion (17171–17235, `BILL` and
 * `billDoc`): the kinds of record Billing could not write before.
 *
 *   GET  POST         /v1/cash-expenses             a cash expense
 *   DELETE            /v1/cash-expenses/:id
 *   GET  POST         /v1/cash-vouchers             a voucher for a payment with no bill
 *   GET  DELETE       /v1/cash-vouchers/:id         (the GET is the printed voucher's read)
 *   POST              /v1/purchase-orders           an order issued to a tailor, freelancer, vendor or named category
 *   POST              /v1/sales-bills/:id/send      email a sales bill through the mail outbox
 *
 * PROPOSAL: `apps/api/**` is Ritik's area. Migration 0134.
 *
 * ── HOW IT WAS PAID IS A RECORDED FACT ──
 *
 * The design's own options, and only those: an expense was paid by Cash, UPI,
 * Card or the company account; a voucher's mode is Cash, UPI, Card or a bank
 * transfer. "Approved by" on a voucher is a name the person writing it typed,
 * as on a paper voucher — nothing in the product approves anything, so no
 * record here is ever marked approved.
 *
 * ── TAGS ARE IDENTITIES ──
 *
 * A production by id, a character by id within that production, a scene by its
 * derived key. A scene or a character without its production is refused.
 *
 * ── A REFERENCE IS DERIVED FROM THE ID ──
 *
 * EX-…, VC-… as PO-… and INV-… already are, so it cannot collide or be edited.
 *
 * ── AN ORDER TO SOMEBODY OUTSIDE THE NETWORK ──
 *
 * The design's order names who it is for in a text box, under "Issued to:
 * Tailor / Freelancer / Vendor / a category you add". A workshop of the
 * network is still named by its id (so its orders, stats and profile keep
 * counting it); anybody else by name. The design's form has no title, and an
 * order needs one, so it takes its first line's description — words the person
 * typed, never invented. Saving issues it ("sent"), as the design's save does.
 *
 * ── SENDING A BILL ──
 *
 * The bill goes as the mail itself — its lines, its total, its dates — because
 * the client has no account to open a link with. Sending a draft issues it
 * (status "sent"): the send is the issuing. The mail's own row says whether it
 * went, and every send is kept (`sales_bill_sends`), so the screen never says
 * "sent" for a mail that was not.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, unknownFields } from '../library.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import type { OrgTx } from '../org-context.js';
import { Refused, dropFiles, toColumn, type Field } from '../records.js';
import type { Storage } from '../storage.js';
import { invoiceReference, readSalesBill } from './billing.js';
import { readLine as readOrderLine, readPos } from './tailor-network.js';

export const EXPENSE_CATEGORIES = ['Fabric', 'Trims', 'Tailoring', 'Transport', 'Food', 'Rentals', 'Dry-clean', 'Other'] as const;
export const EXPENSE_PAID_BY = ['Cash', 'UPI', 'Card', 'Company account'] as const;
export const VOUCHER_PAY_MODES = ['Cash', 'UPI', 'Card', 'Bank transfer'] as const;
export const ISSUED_TO = ['tailor', 'freelancer', 'vendor', 'category'] as const;

const CURRENCY = /^[A-Z]{3}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const derived = (prefix: string) => (id: string): string => `${prefix}-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
/** "EX-1A2B3C4D" and "VC-1A2B3C4D": derived from the id, so they cannot collide or be edited. */
export const expenseReference = derived('EX');
export const voucherReference = derived('VC');

const text = (key: string, column: string, max: number, required = false): Field => ({ key, column, spec: { kind: 'text', max, required } });
const TAG_KEYS = ['projectId', 'sceneKey', 'characterId'] as const;

/** The production, then the scene and the character within it. */
async function readTags(tx: OrgTx, body: Record<string, unknown>): Promise<{ projectId: string | null; sceneKey: string | null; characterId: string | null }> {
  const projectId = await toColumn(tx, null, { key: 'projectId', column: 'project_id', spec: { kind: 'row', table: 'projects', noun: 'production' } }, body['projectId']) as string | null;
  const sceneKey = await toColumn(tx, projectId, { key: 'sceneKey', column: 'scene_key', spec: { kind: 'scene' } }, body['sceneKey']) as string | null;
  if (sceneKey !== null && projectId === null) throw new Refused('sceneKey needs the production it belongs to');
  const characterId = await toColumn(tx, projectId, { key: 'characterId', column: 'character_id', spec: { kind: 'character' } }, body['characterId']) as string | null;
  return { projectId, sceneKey, characterId };
}

function readMoney(body: Record<string, unknown>): { amountMinor: number; currency: string } {
  const amount = body['amountMinor'];
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) throw new Refused('amountMinor must be a whole number of minor units, 0 or more');
  const currency = body['currency'];
  if (typeof currency !== 'string' || !CURRENCY.test(currency)) throw new Refused('currency must be a three-letter code, e.g. INR');
  return { amountMinor: amount, currency };
}

async function readValues(tx: OrgTx, fields: readonly Field[], body: Record<string, unknown>, projectId: string | null): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  for (const f of fields) out.set(f.column, await toColumn(tx, projectId, f, body[f.key]));
  return out;
}

const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : String(v));

/* ── cash expenses ───────────────────────────────────────────────────────── */

const EXPENSE_FIELDS: readonly Field[] = [
  { key: 'spentOn', column: 'spent_on', spec: { kind: 'date' } },
  text('place', 'place', 200), text('vendorName', 'vendor_name', 200, true), text('purpose', 'purpose', 300),
  { key: 'category', column: 'category', spec: { kind: 'enum', options: EXPENSE_CATEGORIES, required: true } },
  { key: 'quantity', column: 'quantity', spec: { kind: 'num', min: 0, max: 1_000_000_000, above: true } },
  { key: 'paidBy', column: 'paid_by', spec: { kind: 'enum', options: EXPENSE_PAID_BY, required: true } },
  text('description', 'description', 1000),
  { key: 'receiptFileId', column: 'receipt_file_id', spec: { kind: 'file', fileKind: ['document', 'picture'] } },
];

async function readExpenses(tx: OrgTx, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select e.id, e.spent_on::text, e.place, e.vendor_name, e.purpose, e.category, e.quantity::text, e.amount_minor::text, e.currency,
           e.paid_by, e.description, e.receipt_file_id, f.original_name as receipt_name, f.content_type as receipt_type,
           e.project_id, p.title as project_title, e.scene_key, e.character_id, c.canonical_name as character_name,
           e.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as created_by
    from cash_expenses e
    left join org_files f on f.id = e.receipt_file_id
    left join projects p on p.id = e.project_id
    left join characters c on c.id = e.character_id
    join users u on u.id = e.created_by
    ${where} order by e.spent_on desc, e.created_at desc, e.id desc`, params as never[]);
  return rows.map((r) => ({
    id: r['id'], reference: expenseReference(r['id'] as string), spentOn: r['spent_on'], place: r['place'], vendorName: r['vendor_name'],
    purpose: r['purpose'], category: r['category'], quantity: r['quantity'] === null ? null : Number(r['quantity']),
    amountMinor: Number(r['amount_minor']), currency: r['currency'], paidBy: r['paid_by'], description: r['description'],
    receipt: r['receipt_file_id'] === null ? null : { fileId: r['receipt_file_id'], fileName: r['receipt_name'], fileType: r['receipt_type'] },
    projectId: r['project_id'], projectTitle: r['project_title'], sceneKey: r['scene_key'],
    characterId: r['character_id'], characterName: r['character_name'],
    createdAt: iso(r['created_at'] as Date | string), createdBy: r['created_by'],
  }));
}

/* ── vouchers for a payment with no bill ────────────────────────────────── */

const VOUCHER_FIELDS: readonly Field[] = [
  { key: 'paidOn', column: 'paid_on', spec: { kind: 'date' } },
  text('paidTo', 'paid_to', 200, true),
  { key: 'payMode', column: 'pay_mode', spec: { kind: 'enum', options: VOUCHER_PAY_MODES, required: true } },
  text('purpose', 'purpose', 300, true), text('approvedBy', 'approved_by', 120),
];

async function readVouchers(tx: OrgTx, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select v.id, v.paid_on::text, v.paid_to, v.amount_minor::text, v.currency, v.pay_mode, v.purpose, v.approved_by,
           v.project_id, p.title as project_title, v.scene_key, v.character_id, c.canonical_name as character_name,
           v.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as created_by
    from cash_vouchers v
    left join projects p on p.id = v.project_id
    left join characters c on c.id = v.character_id
    join users u on u.id = v.created_by
    ${where} order by v.paid_on desc, v.created_at desc, v.id desc`, params as never[]);
  return rows.map((r) => ({
    id: r['id'], reference: voucherReference(r['id'] as string), paidOn: r['paid_on'], paidTo: r['paid_to'],
    amountMinor: Number(r['amount_minor']), currency: r['currency'], payMode: r['pay_mode'], purpose: r['purpose'], approvedBy: r['approved_by'],
    projectId: r['project_id'], projectTitle: r['project_title'], sceneKey: r['scene_key'],
    characterId: r['character_id'], characterName: r['character_name'],
    createdAt: iso(r['created_at'] as Date | string), createdBy: r['created_by'],
  }));
}

/* ── a bill, as mail ─────────────────────────────────────────────────────── */

const mailMoney = (minor: number, currency: string): string => {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
};
const mailDay = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

interface BillForMail {
  reference: string; client: { name: string }; projectTitle: string | null; issuedOn: string; dueOn: string | null;
  currency: string; note: string | null; totalMinor: number;
  lines: { description: string; quantity: number; rateMinor: number; amountMinor: number }[];
}

/** The bill in the mail's own words: every line, the total and the dates. Nothing a model wrote. */
export function billMail(bill: BillForMail, studio: string): { subject: string; text: string; html: string } {
  const dates = [`Issued ${mailDay(bill.issuedOn)}`, bill.dueOn === null ? null : `due ${mailDay(bill.dueOn)}`].filter((x): x is string => x !== null).join(', ');
  return layout({
    subject: `Bill ${bill.reference} from ${studio}`,
    heading: `Bill ${bill.reference}`,
    paragraphs: [
      `From ${studio} to ${bill.client.name}${bill.projectTitle === null ? '' : `, for ${bill.projectTitle}`}.`,
      `${dates}.`,
      ...(bill.lines.length === 0 ? ['This bill has no lines.']
        : bill.lines.map((l) => `${l.description}: ${l.quantity} × ${mailMoney(l.rateMinor, bill.currency)} = ${mailMoney(l.amountMinor, bill.currency)}`)),
      `Total: ${mailMoney(bill.totalMinor, bill.currency)}`,
      ...(bill.note === null ? [] : [bill.note]),
    ],
  });
}

export function registerBillingForms(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  /* ── cash expenses ── */

  app.get('/v1/cash-expenses', orgRoute(async ({ tx }) => {
    const expenses = await readExpenses(tx, '', []);
    return { expenses, count: expenses.length };
  }));

  app.post('/v1/cash-expenses', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...EXPENSE_FIELDS.map((f) => f.key), 'amountMinor', 'currency', ...TAG_KEYS]);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    let id: string;
    try {
      const tags = await readTags(tx, body);
      const v = await readValues(tx, EXPENSE_FIELDS, body, tags.projectId);
      if (v.get('spent_on') === null) throw new Refused('spentOn is required');
      const { amountMinor, currency } = readMoney(body);
      const [row] = await tx<{ id: string }[]>`
        insert into cash_expenses (org_id, spent_on, place, vendor_name, purpose, category, quantity, amount_minor, currency, paid_by,
          description, receipt_file_id, project_id, scene_key, character_id, created_by)
        values (${membership.orgId}::uuid, ${v.get('spent_on') as string}, ${v.get('place') as string | null}, ${v.get('vendor_name') as string},
          ${v.get('purpose') as string | null}, ${v.get('category') as string}, ${v.get('quantity') as number | null}, ${amountMinor}, ${currency},
          ${v.get('paid_by') as string}, ${v.get('description') as string | null}, ${v.get('receipt_file_id') as string | null},
          ${tags.projectId}, ${tags.sceneKey}, ${tags.characterId}, ${membership.userId}::uuid)
        returning id`;
      if (row === undefined) throw new Error('impossible: the expense insert returned no row');
      id = row.id;
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      throw error;
    }
    const [expense] = await readExpenses(tx, 'where e.id = $1::uuid', [id]);
    return reply.code(201).send({ expense });
  }));

  app.delete('/v1/cash-expenses/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'expense id must be a uuid' });
    const [gone] = await tx<{ receipt_file_id: string | null }[]>`delete from cash_expenses where id = ${id}::uuid returning receipt_file_id`;
    if (gone === undefined) return reply.code(404).send({ error: 'expense not found' });
    // The receipt was uploaded for this expense. If something else names the same file, it stays.
    if (gone.receipt_file_id !== null) {
      const fileId = gone.receipt_file_id;
      await tx.savepoint(async (sp) => { await dropFiles(sp as unknown as OrgTx, storage, [fileId]); }).catch(() => undefined);
    }
    return reply.code(204).send(undefined);
  }));

  /* ── vouchers for a payment with no bill ── */

  app.get('/v1/cash-vouchers', orgRoute(async ({ tx }) => {
    const vouchers = await readVouchers(tx, '', []);
    return { vouchers, count: vouchers.length };
  }));

  app.get('/v1/cash-vouchers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'voucher not found' });
    const [voucher] = await readVouchers(tx, 'where v.id = $1::uuid', [id]);
    if (voucher === undefined) return reply.code(404).send({ error: 'voucher not found' });
    return { voucher };
  }));

  app.post('/v1/cash-vouchers', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...VOUCHER_FIELDS.map((f) => f.key), 'amountMinor', 'currency', ...TAG_KEYS]);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    let id: string;
    try {
      const tags = await readTags(tx, body);
      const v = await readValues(tx, VOUCHER_FIELDS, body, tags.projectId);
      if (v.get('paid_on') === null) throw new Refused('paidOn is required');
      const { amountMinor, currency } = readMoney(body);
      const [row] = await tx<{ id: string }[]>`
        insert into cash_vouchers (org_id, paid_on, paid_to, amount_minor, currency, pay_mode, purpose, approved_by,
          project_id, scene_key, character_id, created_by)
        values (${membership.orgId}::uuid, ${v.get('paid_on') as string}, ${v.get('paid_to') as string}, ${amountMinor}, ${currency},
          ${v.get('pay_mode') as string}, ${v.get('purpose') as string}, ${v.get('approved_by') as string | null},
          ${tags.projectId}, ${tags.sceneKey}, ${tags.characterId}, ${membership.userId}::uuid)
        returning id`;
      if (row === undefined) throw new Error('impossible: the voucher insert returned no row');
      id = row.id;
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      throw error;
    }
    const [voucher] = await readVouchers(tx, 'where v.id = $1::uuid', [id]);
    return reply.code(201).send({ voucher });
  }));

  app.delete('/v1/cash-vouchers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'voucher id must be a uuid' });
    const gone = await tx`delete from cash_vouchers where id = ${id}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'voucher not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── a purchase order issued to anybody ── */

  app.post('/v1/purchase-orders', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['issuedTo', 'category', 'vendorId', 'partyName', 'orderedOn', 'dueOn', 'currency', 'note', 'lines', ...TAG_KEYS]);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    let id: string;
    try {
      const tags = await readTags(tx, body);
      if (tags.projectId === null) throw new Refused('projectId is required: an order belongs to one production');
      const issuedTo = body['issuedTo'];
      if (typeof issuedTo !== 'string' || !(ISSUED_TO as readonly string[]).includes(issuedTo)) throw new Refused(`issuedTo must be one of ${ISSUED_TO.join(', ')}`);
      const category = typeof body['category'] === 'string' ? body['category'].trim() : '';
      if (issuedTo === 'category' && (category === '' || category.length > 60)) throw new Refused('name the category, up to 60 characters');
      if (issuedTo !== 'category' && body['category'] !== undefined && body['category'] !== null && category !== '') throw new Refused('a category is named only when the order is issued to one');
      const vendorId = body['vendorId'] ?? null;
      const partyName = typeof body['partyName'] === 'string' ? body['partyName'].trim() : '';
      if ((vendorId === null) === (partyName === '')) throw new Refused('say who the order is for: a workshop of the network (vendorId) or a name (partyName) — one of them');
      if (vendorId !== null) {
        if (typeof vendorId !== 'string' || !UUID.test(vendorId)) throw new Refused('vendorId must name a workshop of the network');
        const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
        if (v === undefined) throw new Refused('vendorId names a workshop that is not in this studio');
      }
      if (partyName.length > 200) throw new Refused('partyName must be 200 characters or fewer');
      const dates = await readValues(tx, [
        { key: 'orderedOn', column: 'ordered_on', spec: { kind: 'date' } }, { key: 'dueOn', column: 'due_on', spec: { kind: 'date' } },
        text('note', 'note', 1000),
      ], body, tags.projectId);
      const ordered = dates.get('ordered_on') as string | null;
      if (ordered === null) throw new Refused('orderedOn is required');
      const due = dates.get('due_on') as string | null;
      if (due !== null && due < ordered) throw new Refused('dueOn cannot be before orderedOn');
      const currency = body['currency'];
      if (typeof currency !== 'string' || !CURRENCY.test(currency)) throw new Refused('currency must be a three-letter code, e.g. INR');
      const raw = body['lines'];
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) throw new Refused('an order needs 1 to 100 lines');
      const lines = [];
      for (const [i, item] of raw.entries()) {
        const line = readOrderLine(item, i);
        if (typeof line === 'string') throw new Refused(line);
        lines.push(line);
      }
      const first = lines[0];
      if (first === undefined) throw new Error('impossible: an order with lines has no first line');
      const [po] = await tx<{ id: string }[]>`
        insert into purchase_orders (org_id, project_id, vendor_id, title, character_id, scene_key, issued_to, issued_category, party_name,
          status, ordered_on, due_on, currency, note, created_by)
        values (${membership.orgId}::uuid, ${tags.projectId}::uuid, ${vendorId as string | null}, ${first.description.slice(0, 200)},
          ${tags.characterId}, ${tags.sceneKey}, ${issuedTo}, ${issuedTo === 'category' ? category : null}, ${partyName === '' ? null : partyName},
          'sent', ${ordered}, ${due}, ${currency}, ${dates.get('note') as string | null}, ${membership.userId}::uuid)
        returning id`;
      if (po === undefined) throw new Error('impossible: the order insert returned no row');
      for (const [i, l] of lines.entries()) {
        await tx`
          insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, sort, created_by)
          values (${membership.orgId}::uuid, ${po.id}::uuid, ${l.description}, ${l.quantity}, ${l.unit}, ${l.rateMinor}, ${i}, ${membership.userId}::uuid)`;
      }
      id = po.id;
    } catch (error) {
      if (error instanceof Refused) return reply.code(400).send({ error: error.message });
      throw error;
    }
    const [order] = await readPos(tx, 'po.id = $1::uuid', [id]);
    return reply.code(201).send({ order });
  }));

  /* ── email a sales bill ── */

  app.post('/v1/sales-bills/:id/send', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'bill id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['to']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const to = typeof body['to'] === 'string' ? body['to'].trim() : '';
    if (!EMAIL.test(to) || to.length > 200) return reply.code(400).send({ error: 'Give the email address to send the bill to.' });
    const bill = await readSalesBill(tx, id);
    if (bill === undefined) return reply.code(404).send({ error: 'bill not found' });
    if (bill.status === 'void') return reply.code(409).send({ error: 'a void bill is not sent' });
    const [org] = await tx<{ name: string }[]>`select name from orgs where id = ${membership.orgId}::uuid`;
    const [me] = await tx<{ email: string }[]>`select email from users where id = ${membership.userId}::uuid`;
    const rendered = billMail({ ...bill, reference: invoiceReference(id) }, org?.name ?? 'The costume department');
    const mailId = await enqueueMail(tx, membership, {
      to, kind: 'notify', subject: rendered.subject, text: rendered.text, html: rendered.html, ...(me === undefined ? {} : { replyTo: me.email }),
    });
    await tx`insert into sales_bill_sends (org_id, sales_bill_id, mail_id, to_email, created_by)
             values (${membership.orgId}::uuid, ${id}::uuid, ${mailId}::uuid, ${to}, ${membership.userId}::uuid)`;
    // Sending a draft is issuing it; a sent or paid bill keeps its status.
    if (bill.status === 'draft') await tx`update sales_bills set status = 'sent', updated_at = now() where id = ${id}::uuid`;
    const sent = await readSalesBill(tx, id);
    return reply.code(201).send({ mailId, bill: sent });
  }));
}
