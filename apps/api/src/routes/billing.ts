/**
 * BILLING, AND THE CROSS-PRODUCTION READS DESIGNER HOME'S OPERATIONS SCREENS NEED.
 *
 *   - purchase bills: the production's recorded invoices, across productions,
 *     with Paid / Pending / Overdue computed and "mark paid"
 *   - sales bills: what a designer invoices a house or a personal client
 *   - the summary tiles and the expenses view, from recorded bills only
 *   - every purchase order and every shipment across productions
 *   - what each vendor was paid (current invoices linked to it), per currency
 *   - importing vendors from a CSV, previewed row by row before anything saves
 *
 * ── MONEY IS NEVER ADDED ACROSS CURRENCIES ──
 *
 * Every total here is grouped by currency. A figure in rupees and a figure in
 * dollars are two figures, and adding them would be a number nobody can act on.
 *
 * ── A CORRECTED OR WITHDRAWN INVOICE IS NOT COUNTED ──
 *
 * Only current rows (`superseded_by IS NULL AND voided_reason IS NULL`) enter a
 * total, exactly as /budget counts them. The purchase-bills list still shows
 * the others, marked, because reconciling against a supplier needs both.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, readFields, unknownFields } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { readPos } from './tailor-network.js';

const CURRENCY = /^[A-Z]{3}$/;
const KINDS = ['tailor', 'fabric', 'rental', 'embroidery', 'dyer', 'other', 'raw_material', 'factory', 'print'] as const;

const iso = (v: Date | string | null): string | null => (v === null ? null : v instanceof Date ? v.toISOString() : String(v));

/** "INV-1A2B3C4D": derived from the id, so it cannot collide or be edited. */
export function invoiceReference(id: string): string {
  return `INV-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

async function readSalesBills(tx: OrgTx, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const bills = await tx.unsafe<Record<string, unknown>[]>(`
    select b.id, b.production_house_id, h.name as house_name, b.personal_client_id, c.name as client_name,
           b.project_id, p.title as project_title, b.issued_on::text, b.due_on::text, b.paid_on::text, b.status,
           b.currency, b.note, b.created_at, u.display_name as who, u.email,
           case when b.status in ('paid','void') or b.due_on is null then null else (b.due_on - current_date) end as due_in_days,
           (select json_build_object('mailId', s.mail_id, 'toEmail', s.to_email, 'at', s.created_at)
              from sales_bill_sends s where s.sales_bill_id = b.id order by s.created_at desc, s.id desc limit 1) as last_send
    from sales_bills b
    left join production_houses h on h.id = b.production_house_id
    left join personal_clients c on c.id = b.personal_client_id
    left join projects p on p.id = b.project_id
    left join users u on u.id = b.created_by
    ${where} order by b.issued_on desc, b.created_at desc`, params as never[]);
  if (bills.length === 0) return [];
  const lines = await tx<{ id: string; sales_bill_id: string; description: string; quantity: string; rate_minor: string; amount: string }[]>`
    select id, sales_bill_id, description, quantity::text, rate_minor::text, round(quantity * rate_minor)::text as amount
    from sales_bill_lines where sales_bill_id = any(${bills.map((b) => b['id'] as string)}::uuid[])
    order by sort asc, created_at asc, id asc`;
  return bills.map((b) => {
    const mine = lines.filter((l) => l.sales_bill_id === b['id']);
    const total = mine.reduce((n, l) => n + Number(l.amount), 0);
    return {
      id: b['id'], reference: invoiceReference(b['id'] as string),
      client: b['production_house_id'] !== null
        ? { kind: 'house', id: b['production_house_id'], name: b['house_name'] }
        : { kind: 'personal', id: b['personal_client_id'], name: b['client_name'] },
      projectId: b['project_id'], projectTitle: b['project_title'],
      issuedOn: b['issued_on'], dueOn: b['due_on'], paidOn: b['paid_on'], status: b['status'],
      dueInDays: b['due_in_days'], currency: b['currency'], note: b['note'],
      lines: mine.map((l) => ({ id: l.id, description: l.description, quantity: Number(l.quantity), rateMinor: Number(l.rate_minor), amountMinor: Number(l.amount) })),
      totalMinor: total,
      createdAt: iso(b['created_at'] as Date | string), createdBy: (b['who'] as string | null) ?? b['email'],
      /** The last time it was emailed, and the mail that carried it (0134); null when it never was. */
      lastSend: (b['last_send'] as { mailId: string; toEmail: string; at: string } | null) ?? null,
    };
  });
}

/** One sales bill in the list's shape (the fields billing-forms.ts mails), or undefined. */
export interface SalesBillRead {
  id: string; reference: string; client: { kind: 'house' | 'personal'; id: string; name: string }; projectTitle: string | null;
  issuedOn: string; dueOn: string | null; status: 'draft' | 'sent' | 'paid' | 'void'; currency: string; note: string | null; totalMinor: number;
  lines: { id: string; description: string; quantity: number; rateMinor: number; amountMinor: number }[];
}
export async function readSalesBill(tx: OrgTx, id: string): Promise<SalesBillRead | undefined> {
  const [bill] = await readSalesBills(tx, 'where b.id = $1::uuid', [id]);
  return bill as unknown as SalesBillRead | undefined;
}

function readLine(raw: unknown): { description: string; quantity: number; rateMinor: number } | string {
  if (raw === null || typeof raw !== 'object') return 'a line must be an object';
  const l = raw as Record<string, unknown>;
  const extra = unknownFields(l, ['description', 'quantity', 'rateMinor']);
  if (extra.length > 0) return `unknown field(s) on a line: ${extra.join(', ')}`;
  const description = typeof l['description'] === 'string' ? l['description'].trim() : '';
  if (description === '' || description.length > 200) return 'a line needs a description, up to 200 characters';
  const q = l['quantity'];
  if (typeof q !== 'number' || !(q > 0) || q > 1e9) return 'quantity must be a number above 0';
  const r = l['rateMinor'];
  if (typeof r !== 'number' || !Number.isInteger(r) || r < 0) return 'rateMinor must be a whole number of minor units, 0 or more';
  return { description, quantity: q, rateMinor: r };
}

export function registerBilling(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /* ── purchase bills: recorded invoices across productions ── */

  app.get('/v1/purchase-bills', orgRoute(async ({ tx }) => {
    const rows = await tx<Record<string, unknown>[]>`
      select s.id, s.script_id, sc.filename, p.id as project_id, p.title as project_title,
             s.payee, s.vendor_id, v.name as vendor_name, s.reference, s.amount_minor::text, s.currency,
             s.incurred_on::text, s.due_on::text, s.paid_on::text,
             s.superseded_by, s.voided_reason, s.created_at, u.display_name as who, u.email,
             (s.paid_on is null and s.due_on is not null and s.due_on < current_date) as overdue
      from wardrobe_spend s
      join scripts sc on sc.id = s.script_id
      join projects p on p.id = sc.project_id
      left join vendors v on v.id = s.vendor_id
      left join users u on u.id = s.created_by
      order by s.incurred_on desc, s.created_at desc`;
    return {
      bills: rows.map((r) => ({
        id: r['id'], scriptId: r['script_id'], projectId: r['project_id'], projectTitle: r['project_title'],
        payee: r['payee'], vendorId: r['vendor_id'], vendorName: r['vendor_name'], reference: r['reference'],
        amountMinor: Number(r['amount_minor']), currency: r['currency'],
        incurredOn: r['incurred_on'], dueOn: r['due_on'], paidOn: r['paid_on'],
        state: r['voided_reason'] !== null ? 'withdrawn' : r['superseded_by'] !== null ? 'corrected' : 'current',
        payStatus: r['paid_on'] !== null ? 'paid' : r['overdue'] === true ? 'overdue' : 'pending',
        createdAt: iso(r['created_at'] as Date | string), createdBy: (r['who'] as string | null) ?? r['email'],
      })),
    };
  }));

  /** Mark paid (or set due / vendor) on a CURRENT invoice. The amount is never edited here. */
  app.patch('/v1/spend/:id/payment', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'invoice id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['paidOn', 'dueOn', 'vendorId']);
    if (extra.length > 0) {
      return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}`, detail: 'Only the payment facts change here; correct an amount with a new entry.' });
    }
    const read = readFields([
      { key: 'paidOn', column: 'paid_on', kind: 'date' },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
      { key: 'vendorId', column: 'vendor_id', kind: 'ref', table: 'vendors', noun: 'vendor' },
    ], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const [row] = await tx<{ superseded_by: string | null; voided_reason: string | null }[]>`
      select superseded_by, voided_reason from wardrobe_spend where id = ${id}::uuid`;
    if (row === undefined) return reply.code(404).send({ error: 'invoice not found' });
    if (row.superseded_by !== null || row.voided_reason !== null) {
      return reply.code(409).send({ error: 'only a current invoice can be marked', detail: 'This row was corrected or withdrawn.' });
    }
    const vendor = read.values.get('vendor_id');
    if (typeof vendor === 'string') {
      const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendor}::uuid`;
      if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    }
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    values.push(id);
    await tx.unsafe(`update wardrobe_spend set ${sets.join(', ')} where id = $${values.length}::uuid`, values as never[]);
    return { ok: true };
  }));

  /* ── sales bills ── */

  app.get('/v1/sales-bills', orgRoute(async ({ tx }) => {
    const bills = await readSalesBills(tx, '', []);
    return { bills, count: bills.length };
  }));

  /*
   * WHAT EACH CLIENT WAS BILLED THIS FINANCIAL YEAR — preview36's Clients
   * screen (7632) shows a "YTD revenue" figure per client.
   *
   * ── THE YEAR IS INDIA'S FINANCIAL YEAR, 1 APRIL TO 31 MARCH ──
   *
   * The studio bills in rupees under GST, and GST returns, TDS and the books
   * its accountant keeps all run April to March, so "this year" for money
   * billed means that year, not the calendar one. It is worked out from the
   * database's date, as `due_in_days` is, and returned so the screen can say
   * which year it is.
   *
   * ── WHAT COUNTS ──
   *
   * Bills issued in that year that were sent or paid. A draft has been billed
   * to nobody yet and a void bill was withdrawn, so neither is money billed.
   * Per currency, never added across; a client with no such bill is absent,
   * so the screen shows no figure rather than a zero that looks measured.
   */
  app.get('/v1/sales-bills/by-client', orgRoute(async ({ tx }) => {
    const [fy] = await tx<{ first: string; last: string }[]>`
      select (date_trunc('year', current_date - interval '3 months') + interval '3 months')::date::text as first,
             (date_trunc('year', current_date - interval '3 months') + interval '15 months' - interval '1 day')::date::text as last`;
    if (fy === undefined) throw new Error('impossible: the financial year query returned no row');
    const rows = await tx<{ kind: 'house' | 'personal'; id: string; currency: string; total: string; bills: number }[]>`
      select case when b.production_house_id is not null then 'house' else 'personal' end as kind,
             coalesce(b.production_house_id, b.personal_client_id)::text as id, b.currency,
             coalesce(sum((select coalesce(sum(round(l.quantity * l.rate_minor)), 0) from sales_bill_lines l where l.sales_bill_id = b.id)), 0)::text as total,
             count(*)::int as bills
      from sales_bills b
      where b.status in ('sent', 'paid') and b.issued_on >= ${fy.first}::date and b.issued_on <= ${fy.last}::date
      group by 1, 2, 3 order by 1, 2, 3`;
    const clients = new Map<string, { kind: 'house' | 'personal'; id: string; totals: { currency: string; totalMinor: number; bills: number }[] }>();
    for (const r of rows) {
      const key = `${r.kind}:${r.id}`;
      const client = clients.get(key) ?? { kind: r.kind, id: r.id, totals: [] };
      client.totals.push({ currency: r.currency, totalMinor: Number(r.total), bills: r.bills });
      clients.set(key, client);
    }
    return { financialYear: { from: fy.first, to: fy.last }, counted: ['sent', 'paid'], clients: [...clients.values()] };
  }));

  app.post('/v1/sales-bills', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['productionHouseId', 'personalClientId', 'projectId', 'issuedOn', 'dueOn', 'currency', 'note', 'lines']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'productionHouseId', column: 'production_house_id', kind: 'ref', table: 'production_houses', noun: 'production house' },
      { key: 'personalClientId', column: 'personal_client_id', kind: 'ref', table: 'personal_clients', noun: 'client' },
      { key: 'projectId', column: 'project_id', kind: 'ref', table: 'projects', noun: 'production' },
      { key: 'issuedOn', column: 'issued_on', kind: 'date', required: true },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
      { key: 'note', column: 'note', kind: 'text', max: 1000 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const house = read.values.get('production_house_id') ?? null;
    const client = read.values.get('personal_client_id') ?? null;
    if ((house === null) === (client === null)) return reply.code(400).send({ error: 'bill either a production house or a personal client — one of them' });
    const currency = body['currency'];
    if (typeof currency !== 'string' || !CURRENCY.test(currency)) return reply.code(400).send({ error: 'currency must be a three-letter code' });
    const due = read.values.get('due_on');
    if (typeof due === 'string' && due < (read.values.get('issued_on') as string)) return reply.code(400).send({ error: 'dueOn cannot be before issuedOn' });
    const rawLines = body['lines'] ?? [];
    if (!Array.isArray(rawLines) || rawLines.length > 100) return reply.code(400).send({ error: 'lines must be a list of up to 100' });
    const lines = [];
    for (const raw of rawLines) {
      const l = readLine(raw);
      if (typeof l === 'string') return reply.code(400).send({ error: l });
      lines.push(l);
    }
    for (const [column, table, noun] of [['production_house_id', 'production_houses', 'production house'], ['personal_client_id', 'personal_clients', 'client'], ['project_id', 'projects', 'production']] as const) {
      const v = read.values.get(column);
      if (typeof v !== 'string') continue;
      const rows = await tx.unsafe<{ id: string }[]>(`select id from "${table}" where id = $1::uuid`, [v]);
      if (rows.length === 0) return reply.code(404).send({ error: `${noun} not found` });
    }
    const [bill] = await tx<{ id: string }[]>`
      insert into sales_bills (org_id, production_house_id, personal_client_id, project_id, issued_on, due_on, currency, note, created_by)
      values (${membership.orgId}::uuid, ${house as string | null}, ${client as string | null}, ${(read.values.get('project_id') ?? null) as string | null},
        ${read.values.get('issued_on') as string}, ${(due ?? null) as string | null}, ${currency}, ${(read.values.get('note') ?? null) as string | null},
        ${membership.userId}::uuid)
      returning id`;
    for (const [i, l] of lines.entries()) {
      await tx`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, sort, created_by)
        values (${membership.orgId}::uuid, ${bill?.id ?? ''}::uuid, ${l.description}, ${l.quantity}, ${l.rateMinor}, ${i}, ${membership.userId}::uuid)`;
    }
    const [created] = await readSalesBills(tx, 'where b.id = $1::uuid', [bill?.id ?? '']);
    return reply.code(201).send({ bill: created });
  }));

  app.patch('/v1/sales-bills/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'bill id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['status', 'dueOn', 'paidOn', 'note']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'status', column: 'status', kind: 'enum', options: ['draft', 'sent', 'paid', 'void'], required: true },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
      { key: 'paidOn', column: 'paid_on', kind: 'date' },
      { key: 'note', column: 'note', kind: 'text', max: 1000 },
    ], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [bill] = await tx<{ issued_on: string; status: string }[]>`select issued_on::text, status from sales_bills where id = ${id}::uuid`;
    if (bill === undefined) return reply.code(404).send({ error: 'bill not found' });
    // A paid bill says when: marking paid without a date records today; leaving paid clears it.
    if (read.values.get('status') === 'paid' && !read.values.has('paid_on')) {
      const [today] = await tx<{ d: string }[]>`select current_date::text as d`;
      read.values.set('paid_on', today?.d ?? null);
    }
    if (read.values.has('status') && read.values.get('status') !== 'paid') read.values.set('paid_on', null);
    const due = read.values.get('due_on');
    if (typeof due === 'string' && due < bill.issued_on) return reply.code(400).send({ error: 'dueOn cannot be before the issue date' });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    values.push(id);
    await tx.unsafe(`update sales_bills set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    const [updated] = await readSalesBills(tx, 'where b.id = $1::uuid', [id]);
    return { bill: updated };
  }));

  /** Only a draft may be deleted. A sent bill is a record that somebody was invoiced; void it instead. */
  app.delete('/v1/sales-bills/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'bill id must be a uuid' });
    const [bill] = await tx<{ status: string }[]>`select status from sales_bills where id = ${id}::uuid`;
    if (bill === undefined) return reply.code(404).send({ error: 'bill not found' });
    if (bill.status !== 'draft') return reply.code(409).send({ error: 'only a draft can be deleted', detail: 'Void a sent bill instead.' });
    await tx`delete from sales_bills where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /* ── the summary tiles and the expenses view, from recorded bills only ── */

  app.get('/v1/billing/summary', orgRoute(async ({ tx }) => {
    const billed = await tx<{ currency: string; total: string }[]>`
      select b.currency, coalesce(sum(round(l.quantity * l.rate_minor)), 0)::text as total
      from sales_bills b join sales_bill_lines l on l.sales_bill_id = b.id
      where b.status <> 'void' and date_trunc('year', b.issued_on) = date_trunc('year', current_date)
      group by b.currency order by b.currency`;
    const spent = await tx<{ currency: string; total: string }[]>`
      select currency, sum(amount_minor)::text as total from wardrobe_spend
      where superseded_by is null and voided_reason is null and date_trunc('year', incurred_on) = date_trunc('year', current_date)
      group by currency order by currency`;
    const currencies = [...new Set([...billed.map((b) => b.currency), ...spent.map((s) => s.currency)])].sort();
    return {
      year: new Date().getUTCFullYear(),
      byCurrency: currencies.map((c) => {
        const b = Number(billed.find((x) => x.currency === c)?.total ?? 0);
        const e = Number(spent.find((x) => x.currency === c)?.total ?? 0);
        return { currency: c, billedMinor: b, expensesMinor: e, netMinor: b - e };
      }),
    };
  }));

  app.get('/v1/billing/expenses', orgRoute(async ({ tx }) => {
    // This quarter. Invoices grouped by the vendor's kind (or "unassigned"),
    // purchase-order lines by their vendor's kind; per currency.
    const invoices = await tx<{ category: string; currency: string; total: string }[]>`
      select coalesce(v.kind, 'unassigned') as category, s.currency, sum(s.amount_minor)::text as total
      from wardrobe_spend s left join vendors v on v.id = s.vendor_id
      where s.superseded_by is null and s.voided_reason is null
        and date_trunc('quarter', s.incurred_on) = date_trunc('quarter', current_date)
      group by 1, 2 order by 1, 2`;
    // An order issued outside the network (0134) has no workshop: it is grouped by what it was issued to — a
    // tailor, a freelancer, a vendor, or the category the studio named — rather than dropped from the figure.
    const orders = await tx<{ category: string; currency: string; total: string }[]>`
      select coalesce(v.kind, case when po.issued_to = 'category' then po.issued_category else po.issued_to end) as category,
             po.currency, round(sum(l.quantity * l.rate_minor))::text as total
      from purchase_orders po left join vendors v on v.id = po.vendor_id join purchase_order_lines l on l.purchase_order_id = po.id
      where po.status <> 'cancelled' and po.status <> 'draft'
        and date_trunc('quarter', po.ordered_on) = date_trunc('quarter', current_date)
      group by 1, 2 order by 1, 2`;
    const billedPaid = await tx<{ currency: string; billed: string; paid: string }[]>`
      select b.currency, sum(round(l.quantity * l.rate_minor))::text as billed,
             sum(case when b.status = 'paid' then round(l.quantity * l.rate_minor) else 0 end)::text as paid
      from sales_bills b join sales_bill_lines l on l.sales_bill_id = b.id
      where b.status <> 'void' and date_trunc('quarter', b.issued_on) = date_trunc('quarter', current_date)
      group by b.currency order by b.currency`;
    const toRows = (rows: typeof invoices) => rows.map((r) => ({ category: r.category, currency: r.currency, totalMinor: Number(r.total) }));
    const currencies = [...new Set([...invoices, ...billedPaid].map((r) => r.currency))].sort();
    return {
      invoicesByCategory: toRows(invoices),
      ordersByCategory: toRows(orders),
      cashFlow: currencies.map((c) => {
        const bp = billedPaid.find((x) => x.currency === c);
        const exp = invoices.filter((x) => x.currency === c).reduce((n, x) => n + Number(x.total), 0);
        const paid = Number(bp?.paid ?? 0);
        return { currency: c, billedMinor: Number(bp?.billed ?? 0), paidMinor: paid, expensesMinor: exp, netMinor: paid - exp };
      }),
      basis: 'recorded bills only',
    };
  }));

  /* ── across productions ── */

  /** Every purchase order across productions, in the same shape the per-production list uses. */
  app.get('/v1/purchase-orders', orgRoute(async ({ tx }) => {
    // The categories the studio has named on orders (0134), so "Issued to" offers them again. Read from the orders, never kept apart.
    const named = await tx<{ category: string }[]>`
      select distinct issued_category as category from purchase_orders where issued_category is not null order by 1`;
    return { orders: await readPos(tx, 'true', []), categories: named.map((r) => r.category) };
  }));

  app.get('/v1/shipments', orgRoute(async ({ tx }) => {
    const rows = await tx<Record<string, unknown>[]>`
      select s.id, s.project_id, p.title as project_title, s.title, s.from_label, s.to_label, s.courier_id, c.name as courier_name,
             s.tracking_ref, c.tracking_url_pattern, s.cost_minor::text, s.currency, s.status, s.shipped_on::text, s.due_on::text,
             s.delivered_on::text
      from shipments s join projects p on p.id = s.project_id left join couriers c on c.id = s.courier_id
      order by coalesce(s.shipped_on, s.created_at::date) desc, s.id desc`;
    return {
      shipments: rows.map((r) => ({
        id: r['id'], projectId: r['project_id'], projectTitle: r['project_title'], title: r['title'],
        fromLabel: r['from_label'], toLabel: r['to_label'], courierId: r['courier_id'], courierName: r['courier_name'],
        trackingRef: r['tracking_ref'],
        trackingUrl: r['tracking_url_pattern'] !== null && r['tracking_ref'] !== null
          ? (r['tracking_url_pattern'] as string).replace('{ref}', encodeURIComponent(r['tracking_ref'] as string)) : null,
        costMinor: r['cost_minor'] === null ? null : Number(r['cost_minor']), currency: r['currency'], status: r['status'],
        shippedOn: r['shipped_on'], dueOn: r['due_on'], deliveredOn: r['delivered_on'],
      })),
    };
  }));

  /** What each vendor was paid: current invoices linked to it, per currency, and its order count. */
  app.get('/v1/vendor-spend', orgRoute(async ({ tx }) => {
    const rows = await tx<{ vendor_id: string; currency: string; total: string; invoices: string }[]>`
      select vendor_id, currency, sum(amount_minor)::text as total, count(*)::text as invoices from wardrobe_spend
      where vendor_id is not null and superseded_by is null and voided_reason is null
      group by vendor_id, currency order by vendor_id, currency`;
    const orders = await tx<{ vendor_id: string; n: string }[]>`select vendor_id, count(*)::text as n from purchase_orders group by vendor_id`;
    return {
      spend: rows.map((r) => ({ vendorId: r.vendor_id, currency: r.currency, totalMinor: Number(r.total), invoices: Number(r.invoices) })),
      orders: orders.map((o) => ({ vendorId: o.vendor_id, count: Number(o.n) })),
    };
  }));

  /*
   * IMPORT VENDORS FROM A CSV. The browser parses the file and sends rows; this
   * validates every row and answers with per-row errors. `dryRun: true` saves
   * nothing — that is the preview. A real import saves only when EVERY row is
   * valid, in one transaction, so a half-imported list cannot happen.
   */
  app.post('/v1/vendors/import', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['rows', 'dryRun']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const rows = body['rows'];
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) return reply.code(400).send({ error: 'rows must be a list of 1 to 500' });
    const dryRun = body['dryRun'] === true;
    const results: { row: number; name: string; ok: boolean; error: string | null }[] = [];
    const valid: Map<string, string | number | boolean | string[] | null>[] = [];
    for (const [i, raw] of rows.entries()) {
      if (raw === null || typeof raw !== 'object') { results.push({ row: i + 1, name: '', ok: false, error: 'not a row' }); continue; }
      const r = raw as Record<string, unknown>;
      const unknownCols = unknownFields(r, ['name', 'kind', 'phone', 'email', 'city', 'website']);
      if (unknownCols.length > 0) { results.push({ row: i + 1, name: String(r['name'] ?? ''), ok: false, error: `unknown column(s): ${unknownCols.join(', ')}` }); continue; }
      const read = readFields([
        { key: 'name', column: 'name', kind: 'text', max: 200, required: true },
        { key: 'kind', column: 'kind', kind: 'enum', options: KINDS },
        { key: 'phone', column: 'phone', kind: 'text', max: 60 },
        { key: 'email', column: 'email', kind: 'email', max: 200 },
        { key: 'city', column: 'city', kind: 'text', max: 120 },
        { key: 'website', column: 'website', kind: 'https', max: 300 },
      ], r, 'create');
      if ('error' in read) { results.push({ row: i + 1, name: String(r['name'] ?? ''), ok: false, error: read.error }); continue; }
      results.push({ row: i + 1, name: read.values.get('name') as string, ok: true, error: null });
      valid.push(read.values);
    }
    const errors = results.filter((r) => !r.ok).length;
    if (dryRun || errors > 0) return { dryRun, imported: 0, errors, results };
    for (const v of valid) {
      const columns = ['org_id', 'created_by', ...v.keys()];
      const values = [membership.orgId, membership.userId, ...v.values()];
      await tx.unsafe(`insert into vendors (${columns.map((c) => `"${c}"`).join(', ')}) values (${values.map((_, i) => `$${i + 1}`).join(', ')})`, values as never[]);
    }
    return reply.code(201).send({ dryRun: false, imported: valid.length, errors: 0, results });
  }));

}
