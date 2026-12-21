/**
 * THE WORKSHOP'S DESK — PROPOSAL, Update 3, Prompt 4b (D8 = A). Migrations 0115–0117.
 *
 * Every route here runs AS THE WORKSHOP (tailor/desk-context.ts): the org, then
 * the workshop, then its live link, inside one transaction. The workshop's own
 * tables (0116) sit behind a policy no member's transaction satisfies. In the
 * shared tables it may write — its requests and their messages, its gallery,
 * its tags, four columns of its own vendor row — every statement here names
 * `vendor_id = <this workshop>` itself, and test/tailor-desk.test.ts covers each.
 *
 *  profile       GET/PATCH /v1/tailor/me · GET/PUT /v1/tailor/tags
 *  requests      GET /v1/tailor/inbox · GET/PATCH /v1/tailor/requests/:id · POST /v1/tailor/requests
 *                POST /v1/tailor/requests/:id/messages · GET /v1/tailor/files/:id · POST /v1/tailor/uploads
 *  productions   GET /v1/tailor/productions · GET /v1/tailor/productions/:id/breakdown
 *  gallery       GET/POST /v1/tailor/gallery · PATCH/DELETE /v1/tailor/gallery/:id
 *  clientele     GET /v1/tailor/clientele · POST /v1/tailor/clientele/link · DELETE /v1/tailor/clientele/link/:id
 *                GET/POST /v1/tailor/private-clients · DELETE /v1/tailor/private-clients/:id
 *  vendors       GET/POST /v1/tailor/contacts · DELETE /v1/tailor/contacts/:id
 *  team          GET/POST /v1/tailor/team · DELETE /v1/tailor/team/:id
 *  notepad       GET/POST /v1/tailor/notes · PATCH/DELETE /v1/tailor/notes/:id · POST …/lock · POST …/unlock
 *  proposals     GET/POST /v1/tailor/proposals · GET/PATCH/DELETE /v1/tailor/proposals/:id · POST …/send
 *  cost breakup  GET/PUT /v1/tailor/cost-sheets/:requestId · POST …/share
 *  glossary      GET /v1/tailor/glossary
 *
 * ── WHICH PRODUCTIONS A WORKSHOP MAY NAME ──
 *
 * Only those that have sent it a request. A note, a linked character, a manual
 * job and a proposal can each name a production; each is checked against that
 * list, so a workshop never learns about a production that has not come to it.
 */
import type { FastifyInstance } from 'fastify';

import type { WorkshopRouteWrapper } from '../app.js';
import { UUID, attachImage, listItems, readFields, unknownFields, type Field, type FieldValue } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import type { Workshop } from '../tailor/desk-context.js';
import { productionBreakdown, productionCharacters } from '../tailor/production.js';
import {
  MAX_BODY, MAX_FILES, MessageTooLong, REQUEST_STATUSES, money, readCards, readDetail, writeMessage, writeRequest,
  type NewFile,
} from '../tailor/requests.js';
import { WORK, cataloguePiece } from './tailor-network.js';
import { readAttachments } from './tailor-requests.js';
import { readChains } from '../body/snapshots.js';

const SHA256 = /^[0-9a-f]{64}$/;
const SCENE_KEY = /^(p|m|a):[0-9a-z]+$/;
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const CURRENCY = /^[A-Z]{3}$/;

const iso = (v: Date | string | null): string | null => (v === null ? null : v instanceof Date ? v.toISOString() : String(v));
const bad = (error: string) => ({ status: 400, error });

/** preview25's COST_HEADS (design line 16287), as the columns 0116 stores them. */
export const COST_HEADS = [
  ['master', 'Master'], ['stitching', 'Stitching'], ['finishing', 'Finishing'], ['embroidery', 'Embroidery'],
  ['raw_material', 'Raw material'], ['pattern', 'Pattern'], ['packaging', 'Packaging'], ['wastage', 'Wastage'],
  ['transport', 'Transport'], ['other', 'Other'],
] as const;
type Head = typeof COST_HEADS[number][0];

/* ── the productions this workshop may name ─────────────────────────────────── */

/** Productions with a request to this workshop from a member, by title — this query's own order. */
async function myProductions(tx: OrgTx, vendorId: string): Promise<{ id: string; title: string }[]> {
  return tx<{ id: string; title: string }[]>`
    select distinct p.id, p.title from tailor_requests r join projects p on p.id = r.project_id
    where r.vendor_id = ${vendorId}::uuid and r.created_by_vendor = false
    order by p.title asc, p.id asc`;
}

async function isMyProduction(tx: OrgTx, vendorId: string, projectId: string): Promise<boolean> {
  const [r] = await tx<{ one: number }[]>`
    select 1 as one from tailor_requests
    where vendor_id = ${vendorId}::uuid and project_id = ${projectId}::uuid and created_by_vendor = false limit 1`;
  return r !== undefined;
}

interface MyRequest { id: string; project_id: string; status: string; subject: string; budget_minor: string | null; currency: string | null }

async function myRequest(tx: OrgTx, vendorId: string, id: string): Promise<MyRequest | undefined> {
  const [r] = await tx<MyRequest[]>`
    select id, project_id, status, subject, budget_minor::text, currency from tailor_requests
    where id = ${id}::uuid and vendor_id = ${vendorId}::uuid`;
  return r;
}

/** A production this workshop may name, read from the body: absent, or one of its own. */
async function productionField(
  tx: OrgTx, vendorId: string, raw: unknown,
): Promise<{ projectId: string | null } | { status: number; error: string }> {
  if (raw === undefined || raw === null || raw === '') return { projectId: null };
  if (typeof raw !== 'string' || !UUID.test(raw)) return bad('projectId must be a uuid');
  if (!(await isMyProduction(tx, vendorId, raw))) return { status: 404, error: 'that production has not sent you a request' };
  return { projectId: raw };
}

/** New / in progress / quoted / done, from count(*). */
async function statusCounts(tx: OrgTx, vendorId: string): Promise<Record<string, number>> {
  const rows = await tx<{ status: string; n: number }[]>`
    select status, count(*)::int as n from tailor_requests where vendor_id = ${vendorId}::uuid group by status`;
  const out: Record<string, number> = {};
  for (const s of REQUEST_STATUSES) out[s] = rows.find((r) => r.status === s)?.n ?? 0;
  return out;
}

/* ── clientele, derived ─────────────────────────────────────────────────────── */

interface ClientRow {
  character_id: string; name: string; project_id: string; project_title: string; performer: string | null;
  requests: number; value_minor: string | null; currencies: number; currency: string | null;
}

/**
 * The characters this workshop has made for, from the requests members sent it:
 * a character item, a costume (its change key names the character), or a budget
 * line. "Value" is the sum of that character's sent budget lines — the only
 * money a request ties to one character — and only in a single currency.
 */
async function derivedClientele(tx: OrgTx, vendorId: string): Promise<ClientRow[]> {
  return tx<ClientRow[]>`
    with named as (
      select r.id as request_id, r.project_id, coalesce(i.character_id, c.id) as character_id
      from tailor_requests r
      join tailor_request_items i on i.request_id = r.id
      left join characters c on i.item_kind = 'costume' and c.project_id = r.project_id
        and c.normalized = split_part(i.change_key, ':', 2)
      where r.vendor_id = ${vendorId}::uuid and r.created_by_vendor = false
        and coalesce(i.character_id, c.id) is not null
      union
      select r.id, r.project_id, b.character_id
      from tailor_requests r join tailor_budget_lines b on b.request_id = r.id
      where r.vendor_id = ${vendorId}::uuid and r.created_by_vendor = false
    ), money as (
      select b.character_id, sum(b.garments * b.per_garment_minor)::text as value_minor,
             count(distinct b.currency)::int as currencies, min(b.currency) as currency
      from tailor_budget_lines b join tailor_requests r on r.id = b.request_id
      where r.vendor_id = ${vendorId}::uuid
      group by b.character_id
    )
    select n.character_id, ch.canonical_name as name, n.project_id, p.title as project_title,
           (select string_agg(pf.name, ', ' order by pf.name) from character_performers cp
              join performers pf on pf.id = cp.performer_id where cp.character_id = n.character_id) as performer,
           count(distinct n.request_id)::int as requests,
           m.value_minor, coalesce(m.currencies, 0) as currencies, m.currency
    from named n
    join characters ch on ch.id = n.character_id
    join projects p on p.id = n.project_id
    left join money m on m.character_id = n.character_id
    group by n.character_id, ch.canonical_name, n.project_id, p.title, m.value_minor, m.currencies, m.currency
    order by p.title asc, ch.canonical_name asc, n.character_id asc`;
}

async function readClientele(tx: OrgTx, vendorId: string): Promise<Record<string, unknown>> {
  const derived = await derivedClientele(tx, vendorId);
  const linked = await tx<{ id: string; character_id: string; name: string; project_id: string; project_title: string; performer: string | null }[]>`
    select l.id, l.character_id, ch.canonical_name as name, l.project_id, p.title as project_title,
           (select string_agg(pf.name, ', ' order by pf.name) from character_performers cp
              join performers pf on pf.id = cp.performer_id where cp.character_id = l.character_id) as performer
    from vendor_linked_characters l
    join characters ch on ch.id = l.character_id
    join projects p on p.id = l.project_id
    where l.vendor_id = ${vendorId}::uuid
    order by p.title asc, ch.canonical_name asc, l.id asc`;
  const priv = await tx<{ id: string; name: string; kind: string | null; phone: string | null; city: string | null;
    orders: number; value_minor: string | null; currency: string | null }[]>`
    select id, name, kind, phone, city, orders, value_minor::text, currency from vendor_private_clients
    where vendor_id = ${vendorId}::uuid order by lower(name) asc, id asc`;
  const fromCostumeAI = derived.map((c) => ({
    characterId: c.character_id, name: c.name, projectId: c.project_id, production: c.project_title,
    performer: c.performer, requests: c.requests,
    value: c.value_minor === null || c.currencies !== 1 || c.currency === null ? null : { minor: Number(c.value_minor), currency: c.currency },
    linkId: null as string | null,
  }));
  // A character linked by hand that a request already names is shown once, from the requests.
  for (const l of linked) {
    if (fromCostumeAI.some((c) => c.characterId === l.character_id)) continue;
    fromCostumeAI.push({ characterId: l.character_id, name: l.name, projectId: l.project_id, production: l.project_title,
      performer: l.performer, requests: 0, value: null, linkId: l.id });
  }
  return {
    fromCostumeAI,
    private: priv.map((c) => ({
      id: c.id, name: c.name, kind: c.kind, phone: c.phone, city: c.city, orders: c.orders,
      value: c.value_minor === null || c.currency === null ? null : { minor: Number(c.value_minor), currency: c.currency },
    })),
  };
}

/* ── the workshop's own lists: one reader, one writer per table ──────────────── */

interface OwnList {
  table: 'vendor_team_members' | 'vendor_contacts' | 'vendor_private_clients';
  noun: string;
  fields: readonly Field[];
  /** Values a writer must give that the table has no default for. */
  defaults?: Readonly<Record<string, FieldValue>>;
  check?: (values: ReadonlyMap<string, FieldValue>) => string | null;
}

const TEAM: OwnList = {
  table: 'vendor_team_members', noun: 'team member',
  fields: [
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'skill', column: 'skill', kind: 'text', max: 120 },
    { key: 'phone', column: 'phone', kind: 'text', max: 40 },
  ],
};

const CONTACTS: OwnList = {
  table: 'vendor_contacts', noun: 'contact',
  fields: [
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'relation', column: 'relation', kind: 'enum', options: ['buy_from', 'sell_to'], required: true },
    { key: 'items', column: 'items', kind: 'text', max: 200 },
    { key: 'phone', column: 'phone', kind: 'text', max: 40 },
    { key: 'city', column: 'city', kind: 'text', max: 80 },
  ],
};

const PRIVATE_CLIENTS: OwnList = {
  table: 'vendor_private_clients', noun: 'client',
  fields: [
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'kind', column: 'kind', kind: 'text', max: 80 },
    { key: 'phone', column: 'phone', kind: 'text', max: 40 },
    { key: 'city', column: 'city', kind: 'text', max: 80 },
    { key: 'orders', column: 'orders', kind: 'int', min: 0, max: 1_000_000 },
    { key: 'valueMinor', column: 'value_minor', kind: 'int', min: 0, max: 1e12 },
    { key: 'currency', column: 'currency', kind: 'text', max: 3 },
  ],
  // 0116 has no default for `orders`; a client added without a count has had none.
  defaults: { orders: 0 },
  check: (values) => {
    const amount = values.get('value_minor') ?? null;
    const currency = values.get('currency') ?? null;
    if ((amount === null) !== (currency === null)) return 'A value is an amount and its currency, both or neither.';
    if (typeof currency === 'string' && !CURRENCY.test(currency)) return 'currency must be a three-letter code, like INR';
    return null;
  },
};

async function insertOwn(
  tx: OrgTx, workshop: Workshop, spec: OwnList, body: Record<string, unknown>,
): Promise<{ id: string } | { status: number; error: string }> {
  const extra = unknownFields(body, spec.fields.map((f) => f.key));
  if (extra.length > 0) return bad(`unknown field(s): ${extra.join(', ')}`);
  const read = readFields(spec.fields, body, 'create');
  if ('error' in read) return bad(read.error);
  const refused = spec.check?.(read.values) ?? null;
  if (refused !== null) return bad(refused);
  const columns = ['org_id', 'vendor_id'];
  const values: unknown[] = [workshop.orgId, workshop.vendorId];
  for (const [column, value] of Object.entries(spec.defaults ?? {})) {
    if (!read.values.has(column)) { columns.push(column); values.push(value); }
  }
  for (const [column, value] of read.values) { columns.push(column); values.push(value); }
  const [row] = await tx.unsafe<{ id: string }[]>(
    `insert into "${spec.table}" (${columns.map((c) => `"${c}"`).join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    values as never[]);
  if (row === undefined) throw new Error(`impossible: the ${spec.noun} insert returned no row`);
  return { id: row.id };
}

/* ── notes, proposals, cost sheets: readers ───────────────────────────────── */

interface NoteRow {
  id: string; title: string | null; body: string | null; project_id: string | null; project_title: string | null;
  scene_key: string | null; character_id: string | null; character_name: string | null; assignee_id: string | null;
  assignee_name: string | null; locked_at: Date | string | null; created_at: Date | string; updated_at: Date | string;
}

const NOTE_SELECT = `
  select n.id, n.title, n.body, n.project_id, p.title as project_title, n.scene_key, n.character_id,
         ch.canonical_name as character_name, n.assignee_id, t.name as assignee_name, n.locked_at, n.created_at, n.updated_at
  from vendor_notes n
  left join projects p on p.id = n.project_id
  left join characters ch on ch.id = n.character_id
  left join vendor_team_members t on t.id = n.assignee_id`;

function toNote(n: NoteRow): Record<string, unknown> {
  return {
    id: n.id, title: n.title, body: n.body, projectId: n.project_id, production: n.project_title,
    sceneKey: n.scene_key, characterId: n.character_id, character: n.character_name,
    assigneeId: n.assignee_id, assignee: n.assignee_name, lockedAt: iso(n.locked_at),
    createdAt: iso(n.created_at), updatedAt: iso(n.updated_at),
  };
}

async function readNote(tx: OrgTx, vendorId: string, id: string): Promise<NoteRow | undefined> {
  const [n] = await tx.unsafe<NoteRow[]>(`${NOTE_SELECT} where n.id = $1::uuid and n.vendor_id = $2::uuid`, [id, vendorId]);
  return n;
}

interface ProposalRow {
  id: string; title: string; client_name: string; project_id: string | null; project_title: string | null;
  delivery_days: number; terms: string | null; status: string; sent_at: Date | string | null; request_id: string | null;
  created_at: Date | string; updated_at: Date | string;
}
interface ProposalLineRow { id: string; proposal_id: string; style: string; quantity: number; rate_minor: string; currency: string; sort_order: number }

async function readProposals(tx: OrgTx, storage: Storage, vendorId: string, id: string | null): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<ProposalRow[]>(`
    select v.id, v.title, v.client_name, v.project_id, p.title as project_title, v.delivery_days, v.terms, v.status,
           v.sent_at, v.request_id, v.created_at, v.updated_at
    from vendor_proposals v left join projects p on p.id = v.project_id
    where v.vendor_id = $1::uuid ${id === null ? '' : 'and v.id = $2::uuid'}
    order by v.updated_at desc, v.id desc`, (id === null ? [vendorId] : [vendorId, id]) as never[]);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const lines = await tx<ProposalLineRow[]>`
    select id, proposal_id, style, quantity, rate_minor::text, currency, sort_order from vendor_proposal_lines
    where proposal_id = any(${ids}::uuid[]) order by sort_order asc, id asc`;
  const refs = await tx<{ proposal_id: string; library_item_id: string; title: string; storage_key: string | null }[]>`
    select r.proposal_id, r.library_item_id, li.title, li.storage_key from vendor_proposal_refs r
    join library_items li on li.id = r.library_item_id
    where r.proposal_id = any(${ids}::uuid[]) order by li.title asc, r.library_item_id asc`;
  return rows.map((r) => {
    const mine = lines.filter((l) => l.proposal_id === r.id);
    const currencies = [...new Set(mine.map((l) => l.currency))];
    return {
      id: r.id, title: r.title, clientName: r.client_name, projectId: r.project_id, production: r.project_title,
      deliveryDays: r.delivery_days, terms: r.terms, status: r.status, sentAt: iso(r.sent_at), requestId: r.request_id,
      createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
      lines: mine.map((l) => ({ id: l.id, style: l.style, quantity: l.quantity, rateMinor: Number(l.rate_minor),
        currency: l.currency, amountMinor: l.quantity * Number(l.rate_minor) })),
      // A total in one currency only: lines in two are not added together.
      total: currencies.length === 1 && currencies[0] !== undefined
        ? { minor: mine.reduce((n, l) => n + l.quantity * Number(l.rate_minor), 0), currency: currencies[0] } : null,
      refs: refs.filter((x) => x.proposal_id === r.id).map((x) => ({
        libraryItemId: x.library_item_id, title: x.title,
        imageUrl: x.storage_key === null ? null : storage.presignDownload(x.storage_key).url,
      })),
    };
  });
}

/** A proposal's lines and references from a body, checked; the references must be this workshop's gallery. */
async function proposalParts(
  tx: OrgTx, vendorId: string, body: Record<string, unknown>,
): Promise<{ lines: { style: string; quantity: number; rate: number }[] | null; currency: string | null; refs: string[] | null }
  | { status: number; error: string }> {
  let lines: { style: string; quantity: number; rate: number }[] | null = null;
  let currency: string | null = null;
  if (body['lines'] !== undefined) {
    const raw = body['lines'];
    if (!Array.isArray(raw) || raw.length > 50) return bad('lines must be a list of up to 50');
    const c = body['currency'];
    if (typeof c !== 'string' || !CURRENCY.test(c)) return bad('currency must be a three-letter code, like INR');
    currency = c;
    lines = [];
    for (const [i, l] of raw.entries()) {
      const { style, quantity, rateMinor } = (l ?? {}) as Record<string, unknown>;
      const s = typeof style === 'string' ? style.trim() : '';
      if (s === '' || s.length > 200) return bad(`line ${i + 1}: a style, up to 200 characters`);
      if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) return bad(`line ${i + 1}: quantity must be a whole number from 1`);
      if (typeof rateMinor !== 'number' || !Number.isInteger(rateMinor) || rateMinor < 0 || rateMinor > 1e12) return bad(`line ${i + 1}: the rate must be a whole number of minor units, 0 or more`);
      lines.push({ style: s, quantity, rate: rateMinor });
    }
  }
  let refs: string[] | null = null;
  if (body['refs'] !== undefined) {
    const raw = body['refs'];
    if (!Array.isArray(raw) || raw.length > 12 || !raw.every((x) => typeof x === 'string' && UUID.test(x))) {
      return bad('refs must be a list of up to 12 gallery piece ids');
    }
    refs = [...new Set(raw as string[])];
    if (refs.length > 0) {
      const mine = await tx<{ id: string }[]>`
        select id from library_items where id = any(${refs}::uuid[]) and vendor_id = ${vendorId}::uuid and library = 'vendor_work'`;
      if (mine.length !== refs.length) return { status: 404, error: 'a reference is not a piece in your gallery' };
    }
  }
  return { lines, currency, refs };
}

async function writeProposalParts(tx: OrgTx, workshop: Workshop, proposalId: string, parts: {
  lines: { style: string; quantity: number; rate: number }[] | null; currency: string | null; refs: string[] | null;
}): Promise<void> {
  if (parts.lines !== null && parts.currency !== null) {
    await tx`delete from vendor_proposal_lines where proposal_id = ${proposalId}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    for (const [i, l] of parts.lines.entries()) {
      await tx`
        insert into vendor_proposal_lines (org_id, vendor_id, proposal_id, style, quantity, rate_minor, currency, sort_order)
        values (${workshop.orgId}::uuid, ${workshop.vendorId}::uuid, ${proposalId}::uuid, ${l.style}, ${l.quantity}, ${l.rate},
          ${parts.currency}, ${i})`;
    }
  }
  if (parts.refs !== null) {
    await tx`delete from vendor_proposal_refs where proposal_id = ${proposalId}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    for (const ref of parts.refs) {
      await tx`
        insert into vendor_proposal_refs (org_id, vendor_id, proposal_id, library_item_id)
        values (${workshop.orgId}::uuid, ${workshop.vendorId}::uuid, ${proposalId}::uuid, ${ref}::uuid)`;
    }
  }
}

interface CostLineRow extends Record<string, unknown> {
  id: string; label: string; sub: string | null; change_key: string | null; budget_minor: string | null;
  days: number | null; currency: string; sort_order: number;
}

/** A cost line as JSON: the ten heads, its total (computed, never stored), and whether it is over its budget. */
function toCostLine(l: CostLineRow): Record<string, unknown> {
  const heads: Record<string, number | null> = {};
  let total = 0;
  for (const [head] of COST_HEADS) {
    const raw = l[`${head}_minor`];
    const v = raw === null || raw === undefined ? null : Number(raw);
    heads[head] = v;
    total += v ?? 0;
  }
  const budget = l.budget_minor === null ? null : Number(l.budget_minor);
  return {
    id: l.id, label: l.label, sub: l.sub, changeKey: l.change_key, budgetMinor: budget, heads, days: l.days,
    currency: l.currency, totalMinor: total, overBudget: budget !== null && total > budget,
  };
}

/* ── the routes ─────────────────────────────────────────────────────────────── */

export function registerTailorDesk(app: FastifyInstance, workshopRoute: WorkshopRouteWrapper, storage: Storage): void {
  /* ── profile ── */

  const readMe = async (tx: OrgTx, workshop: Workshop) => {
    const [v] = await tx<{ id: string; name: string; kind: string; city: string | null; phone: string | null; email: string | null;
      about: string | null; address: string | null; tagline: string | null; speciality: string | null }[]>`
      select id, name, kind, city, phone, email, about, address, tagline, speciality from vendors where id = ${workshop.vendorId}::uuid`;
    if (v === undefined) throw new Error('impossible: the workshop context names a vendor that is not readable');
    const tags = await tx<{ kind: string; tag: string }[]>`
      select kind, tag from vendor_tags where vendor_id = ${workshop.vendorId}::uuid order by lower(tag) asc, id asc`;
    const [counts] = await tx<{ inbox: number; gallery: number; vendors: number; team: number; notes: number; proposals: number }[]>`
      select (select count(*)::int from tailor_requests where vendor_id = ${workshop.vendorId}::uuid) as inbox,
             (select count(*)::int from library_items where vendor_id = ${workshop.vendorId}::uuid and library = 'vendor_work') as gallery,
             (select count(*)::int from vendor_contacts where vendor_id = ${workshop.vendorId}::uuid) as vendors,
             (select count(*)::int from vendor_team_members where vendor_id = ${workshop.vendorId}::uuid) as team,
             (select count(*)::int from vendor_notes where vendor_id = ${workshop.vendorId}::uuid) as notes,
             (select count(*)::int from vendor_proposals where vendor_id = ${workshop.vendorId}::uuid) as proposals`;
    const clientele = await readClientele(tx, workshop.vendorId);
    // An organisation filled by the demo seed says so on every screen — the desk's too.
    const [org] = await tx<{ source: string | null }[]>`select source from orgs where id = ${workshop.orgId}::uuid`;
    return {
      demo: org?.source === 'demo',
      workshop: { id: v.id, name: v.name, kind: v.kind, city: v.city, phone: v.phone, email: v.email, about: v.about,
        address: v.address, tagline: v.tagline, speciality: v.speciality },
      categories: tags.filter((t) => t.kind === 'category').map((t) => t.tag),
      services: tags.filter((t) => t.kind === 'service').map((t) => t.tag),
      counts: { ...counts, clientele: (clientele['fromCostumeAI'] as unknown[]).length + (clientele['private'] as unknown[]).length },
      statuses: await statusCounts(tx, workshop.vendorId),
    };
  };

  app.get('/v1/tailor/me', workshopRoute(async ({ tx, workshop }) => readMe(tx, workshop)));

  const ME_FIELDS: readonly Field[] = [
    { key: 'city', column: 'city', kind: 'text', max: 80 },
    { key: 'phone', column: 'phone', kind: 'text', max: 40 },
    { key: 'email', column: 'email', kind: 'email', max: 200 },
    { key: 'about', column: 'about', kind: 'text', max: 1000 },
  ];

  app.patch('/v1/tailor/me', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ME_FIELDS.map((f) => f.key));
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(ME_FIELDS, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    for (const [column, value] of read.values) {
      // Four columns, each named here; the workshop writes nothing else on its own row.
      await tx.unsafe(`update vendors set "${column}" = $1, updated_at = now() where id = $2::uuid`, [value, workshop.vendorId] as never[]);
    }
    return readMe(tx, workshop);
  }));

  app.get('/v1/tailor/tags', workshopRoute(async ({ tx, workshop }) => {
    const me = await readMe(tx, workshop);
    return { categories: me.categories, services: me.services };
  }));

  /** Replace this workshop's categories and services. A tag that stays keeps whoever added it. */
  app.put('/v1/tailor/tags', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['categories', 'services']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const wanted: { kind: 'category' | 'service'; tag: string }[] = [];
    for (const [key, kind] of [['categories', 'category'], ['services', 'service']] as const) {
      const raw = body[key];
      if (!Array.isArray(raw) || raw.length > 40) return reply.code(400).send({ error: `${key} must be a list of up to 40` });
      for (const t of raw) {
        if (typeof t !== 'string' || t.trim() === '' || t.trim().length > 40) return reply.code(400).send({ error: `each of ${key} is 1 to 40 characters` });
        if (!wanted.some((w) => w.kind === kind && w.tag.toLowerCase() === t.trim().toLowerCase())) wanted.push({ kind, tag: t.trim() });
      }
    }
    const current = await tx<{ id: string; kind: string; tag: string }[]>`
      select id, kind, tag from vendor_tags where vendor_id = ${workshop.vendorId}::uuid`;
    const gone = current.filter((c) => !wanted.some((w) => w.kind === c.kind && w.tag.toLowerCase() === c.tag.toLowerCase()));
    if (gone.length > 0) await tx`delete from vendor_tags where id = any(${gone.map((g) => g.id)}::uuid[]) and vendor_id = ${workshop.vendorId}::uuid`;
    for (const w of wanted) {
      if (current.some((c) => c.kind === w.kind && c.tag.toLowerCase() === w.tag.toLowerCase())) continue;
      await tx`
        insert into vendor_tags (org_id, vendor_id, kind, tag, created_by, created_by_vendor)
        values (${workshop.orgId}::uuid, ${workshop.vendorId}::uuid, ${w.kind}, ${w.tag}, null, true)`;
    }
    const me = await readMe(tx, workshop);
    return { categories: me.categories, services: me.services };
  }));

  /* ── requests ── */

  app.get('/v1/tailor/inbox', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const q = (request.query ?? {}) as Record<string, unknown>;
    const params: unknown[] = [workshop.vendorId];
    const clauses = ['r.vendor_id = $1::uuid'];
    if (q['status'] !== undefined) {
      if (typeof q['status'] !== 'string' || !(REQUEST_STATUSES as readonly string[]).includes(q['status'])) {
        return reply.code(400).send({ error: `status must be one of ${REQUEST_STATUSES.join(', ')}` });
      }
      params.push(q['status']); clauses.push(`r.status = $${params.length}`);
    }
    if (q['projectId'] !== undefined) {
      if (typeof q['projectId'] !== 'string' || !UUID.test(q['projectId'])) return reply.code(400).send({ error: 'projectId must be a uuid' });
      params.push(q['projectId']); clauses.push(`r.project_id = $${params.length}::uuid`);
    }
    return { requests: await readCards(tx, clauses.join(' and '), params), counts: await statusCounts(tx, workshop.vendorId) };
  }));

  app.get('/v1/tailor/requests/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    // Another workshop's request is a 404, exactly like one that does not exist.
    if ((await myRequest(tx, workshop.vendorId, id)) === undefined) return reply.code(404).send({ error: 'request not found' });
    const detail = await readDetail(tx, storage, id, null);
    if (detail === null) return reply.code(404).send({ error: 'request not found' });
    /* The measurements this workshop was sent (Update 5, Prompt 14f): each
       character's newest card and what it replaced — what was SENT, never the
       record as it stands now. Additive: the detail's own shape is unchanged. */
    return { ...detail, measurements: await readChains(tx, id) };
  }));

  app.patch('/v1/tailor/requests/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['status']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const status = body['status'];
    if (typeof status !== 'string' || !(REQUEST_STATUSES as readonly string[]).includes(status)) {
      return reply.code(400).send({ error: `status must be one of ${REQUEST_STATUSES.join(', ')}` });
    }
    const updated = await tx<{ id: string }[]>`
      update tailor_requests set status = ${status}, updated_at = now()
      where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid returning id`;
    if (updated.length === 0) return reply.code(404).send({ error: 'request not found' });
    const [card] = await readCards(tx, 'r.id = $1::uuid', [id]);
    return { request: card };
  }));

  /**
   * "+ Add a job manually": a job this workshop records itself, for one of the
   * productions that work with it here — a request is production-scoped, and
   * work for anyone else is not this organisation's to store.
   */
  app.post('/v1/tailor/requests', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['projectId', 'subject', 'note', 'dueOn', 'quantity', 'budgetMinor', 'currency']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const production = await productionField(tx, workshop.vendorId, body['projectId']);
    if ('error' in production) return reply.code(production.status).send({ error: production.error });
    if (production.projectId === null) return reply.code(400).send({ error: 'Choose the production this job is for.' });
    const read = readFields([
      { key: 'subject', column: 'subject', kind: 'text', max: 200, required: true },
      { key: 'note', column: 'note', kind: 'text', max: MAX_BODY },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
      { key: 'quantity', column: 'quantity', kind: 'int', min: 1, max: 100_000 },
      { key: 'budgetMinor', column: 'budget_minor', kind: 'int', min: 0, max: 1e12 },
      { key: 'currency', column: 'currency', kind: 'text', max: 3 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const v = read.values;
    const budget = v.get('budget_minor') ?? null;
    const currency = v.get('currency') ?? null;
    if ((budget === null) !== (currency === null) || (typeof currency === 'string' && !CURRENCY.test(currency))) {
      return reply.code(400).send({ error: 'A budget is an amount and its currency, both or neither.' });
    }
    const subject = String(v.get('subject'));
    const note = typeof v.get('note') === 'string' ? String(v.get('note')) : null;
    try {
      const requestId = await writeRequest(tx, {
        orgId: workshop.orgId, projectId: production.projectId, vendorId: workshop.vendorId, kind: 'manual', subject, note,
        dueOn: typeof v.get('due_on') === 'string' ? String(v.get('due_on')) : null,
        quantity: typeof v.get('quantity') === 'number' ? Number(v.get('quantity')) : null,
        budget: typeof budget === 'number' && typeof currency === 'string' ? { minor: budget, currency } : null,
        author: { kind: 'workshop', vendorId: workshop.vendorId }, items: [],
        message: `Job added manually: ${subject}${note === null ? '' : `\n${note}`}`,
      });
      return reply.code(201).send({ requestId });
    } catch (error) {
      if (error instanceof MessageTooLong) return reply.code(400).send({ error: error.message });
      throw error;
    }
  }));

  /**
   * A reply. It moves a new request to "in progress" unless the reply sets the
   * status itself. `galleryItemIds` attaches up to four of the workshop's own
   * gallery photos (preview25's "from gallery:"): each is copied into the
   * request's production — storage keys are named by production — so the file
   * on the message reads exactly like an uploaded one.
   */
  app.post('/v1/tailor/requests/:id/messages', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['body', 'files', 'status', 'galleryItemIds']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const mine = await myRequest(tx, workshop.vendorId, id);
    if (mine === undefined) return reply.code(404).send({ error: 'request not found' });
    const text = typeof body['body'] === 'string' ? body['body'].trim() : '';
    const files = await readAttachments(tx, storage, workshop.orgId, mine.project_id, body['files']);
    if ('error' in files) return reply.code(files.status).send({ error: files.error });
    const fromGallery: NewFile[] = [];
    if (body['galleryItemIds'] !== undefined) {
      const raw = body['galleryItemIds'];
      if (!Array.isArray(raw) || raw.length > 4 || !raw.every((x) => typeof x === 'string' && UUID.test(x))) {
        return reply.code(400).send({ error: 'galleryItemIds must be up to four of your gallery pieces' });
      }
      const ids = [...new Set(raw as string[])];
      const pieces = await tx<{ id: string; title: string; storage_key: string; sha256: string; media_type: string; byte_size: number }[]>`
        select id, title, storage_key, sha256, media_type, byte_size from library_items
        where id = any(${ids}::uuid[]) and vendor_id = ${workshop.vendorId}::uuid and library = 'vendor_work'
          and storage_key is not null
        order by title asc, id asc`;
      if (pieces.length !== ids.length) return reply.code(404).send({ error: 'a gallery piece is not yours, or has no photo' });
      for (const p of pieces) {
        const key = storageKeyFor(workshop.orgId, mine.project_id, p.sha256);
        if (key !== p.storage_key && (await storage.head(key)) === null) {
          await storage.put(key, await storage.get(p.storage_key), p.media_type);
        }
        const ext = p.media_type === 'image/jpeg' ? 'jpg' : p.media_type.split('/')[1] ?? 'img';
        fromGallery.push({ storageKey: key, sha256: p.sha256, mediaType: p.media_type, byteSize: p.byte_size,
          fileName: `${p.title.replace(/[^A-Za-z0-9 ._-]/g, '_').slice(0, 180)}.${ext}` });
      }
    }
    const allFiles = [...files.files, ...fromGallery];
    if (allFiles.length > MAX_FILES) return reply.code(400).send({ error: `a message carries up to ${MAX_FILES} files` });
    if (text === '' && allFiles.length === 0) return reply.code(400).send({ error: 'Write a reply or attach a file.' });
    const status = body['status'];
    if (status !== undefined && (typeof status !== 'string' || !(REQUEST_STATUSES as readonly string[]).includes(status))) {
      return reply.code(400).send({ error: `status must be one of ${REQUEST_STATUSES.join(', ')}` });
    }
    try {
      await writeMessage(tx, { orgId: workshop.orgId, requestId: id, author: { kind: 'workshop', vendorId: workshop.vendorId },
        body: text === '' ? 'Files attached.' : text, files: allFiles });
    } catch (error) {
      if (error instanceof MessageTooLong) return reply.code(400).send({ error: error.message });
      throw error;
    }
    const next = typeof status === 'string' ? status : mine.status === 'new' ? 'in_progress' : null;
    if (next !== null) await tx`update tailor_requests set status = ${next} where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    return reply.code(201).send(await readDetail(tx, storage, id, null));
  }));

  /** A file on a request sent to this workshop, as an attachment only — never opened inline. */
  app.get('/v1/tailor/files/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'file id must be a uuid' });
    const [f] = await tx<{ storage_key: string; media_type: string; file_name: string }[]>`
      select f.storage_key, f.media_type, f.file_name from tailor_request_files f
      join tailor_request_messages m on m.id = f.message_id
      join tailor_requests r on r.id = m.request_id
      where f.id = ${id}::uuid and r.vendor_id = ${workshop.vendorId}::uuid`;
    if (f === undefined) return reply.code(404).send({ error: 'file not found' });
    const bytes = await storage.get(f.storage_key);
    reply.header('content-type', f.media_type);
    reply.header('content-disposition', `attachment; filename="${f.file_name.replace(/[^A-Za-z0-9 ._-]/g, '_')}"`);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.code(200).send(Buffer.from(bytes));
  }));

  /**
   * Where an upload goes. A reply's file goes with its request's production; a
   * gallery photo with the newest production that works with this workshop
   * (any of them would do — storage keys are named by a production — and this
   * query's own order picks one). The production is returned, and the attach
   * names it back, so the two cannot disagree.
   */
  app.post('/v1/tailor/uploads', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['sha256', 'requestId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const sha = body['sha256'];
    if (typeof sha !== 'string' || !SHA256.test(sha.toLowerCase())) return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
    let projectId: string | null = null;
    if (body['requestId'] !== undefined) {
      const rid = body['requestId'];
      if (typeof rid !== 'string' || !UUID.test(rid)) return reply.code(400).send({ error: 'requestId must be a uuid' });
      projectId = (await myRequest(tx, workshop.vendorId, rid))?.project_id ?? null;
      if (projectId === null) return reply.code(404).send({ error: 'request not found' });
    } else {
      const [newest] = await tx<{ project_id: string }[]>`
        select project_id from tailor_requests where vendor_id = ${workshop.vendorId}::uuid and created_by_vendor = false
        order by created_at desc, id desc limit 1`;
      if (newest === undefined) return reply.code(409).send({ error: 'A photo can be added once a production has sent you a request.' });
      projectId = newest.project_id;
    }
    return { ...storage.presignUpload(workshop.orgId, projectId, sha.toLowerCase()), projectId };
  }));

  /* ── productions ── */

  app.get('/v1/tailor/productions', workshopRoute(async ({ tx, workshop }) => ({ productions: await myProductions(tx, workshop.vendorId) })));

  /** One production's scenes and characters, for a note or a link — only a production that came to this workshop. */
  app.get('/v1/tailor/productions/:id/breakdown', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'production id must be a uuid' });
    if (!(await isMyProduction(tx, workshop.vendorId, id))) return reply.code(404).send({ error: 'production not found' });
    const b = await productionBreakdown(tx, id);
    return {
      scenes: b.scenes.map((s) => ({ key: s.key, number: s.number, slug: s.slug, headingCorrection: s.headingCorrection, characterIds: s.characterIds })),
      characters: b.characters.map((c) => ({ id: c.id, name: c.name, performer: c.performer })),
    };
  }));

  /* ── gallery: its own catalogue (library_items, vendor_work) ── */

  const GALLERY_KEYS = [...WORK.fields.map((f) => f.key), 'sha256', 'mediaType', 'projectId'];

  /** In the member catalogue's shape (GET /v1/vendors/:id/catalogue), so one screen and one print read both. */
  const readGallery = async (tx: OrgTx, workshop: Workshop) => {
    const products = (await listItems(tx, WORK, workshop.vendorId, '')).map((r) => cataloguePiece(r, storage));
    const tags = await tx<{ kind: string; tag: string }[]>`
      select kind, tag from vendor_tags where vendor_id = ${workshop.vendorId}::uuid order by lower(tag) asc, id asc`;
    const [v] = await tx<{ name: string; city: string | null; address: string | null; phone: string | null; email: string | null }[]>`
      select name, city, address, phone, email from vendors where id = ${workshop.vendorId}::uuid`;
    if (v === undefined) throw new Error('impossible: the workshop context names a vendor that is not readable');
    return {
      vendor: { id: workshop.vendorId, name: v.name, city: v.city, address: v.address, phone: v.phone, email: v.email },
      products, productCount: products.length,
      categories: tags.filter((t) => t.kind === 'category').map((t) => ({
        tag: t.tag,
        count: products.filter((p) => typeof p['category'] === 'string' && (p['category'] as string).toLowerCase() === t.tag.toLowerCase()).length,
      })),
      services: tags.filter((t) => t.kind === 'service').map((t) => t.tag),
    };
  };

  const refusalOf = (error: unknown): string | null => {
    const e = error as { code?: string; constraint_name?: string } | null;
    if (e?.code !== '23514' || e.constraint_name === undefined) return null;
    return WORK.refusals?.[e.constraint_name] ?? null;
  };

  app.get('/v1/tailor/gallery', workshopRoute(async ({ tx, workshop }) => readGallery(tx, workshop)));

  app.post('/v1/tailor/gallery', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, GALLERY_KEYS);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(WORK.fields, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const refused = WORK.check?.(read.values, body['sha256'] !== undefined) ?? null;
    if (refused !== null) return reply.code(400).send({ error: refused });
    const columns = ['org_id', 'vendor_id', 'library', 'created_by_vendor'];
    const values: unknown[] = [workshop.orgId, workshop.vendorId, 'vendor_work', true];
    for (const [column, value] of read.values) { columns.push(column); values.push(value); }
    if (body['sha256'] !== undefined) {
      const production = await productionField(tx, workshop.vendorId, body['projectId']);
      if ('error' in production) return reply.code(production.status).send({ error: production.error });
      const attached = await attachImage(tx, storage, workshop.orgId, production.projectId, body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      columns.push('storage_key', 'sha256', 'media_type', 'byte_size');
      values.push(attached.image.storageKey, attached.image.sha256, attached.image.mediaType, attached.image.byteSize);
    }
    try {
      const rows = await tx.savepoint((sp) => sp.unsafe<{ id: string }[]>(
        `insert into library_items (${columns.map((c) => `"${c}"`).join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
        values as never[]));
      if (rows[0] === undefined) throw new Error('impossible: the gallery insert returned no row');
    } catch (error) {
      const sentence = refusalOf(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
    return reply.code(201).send(await readGallery(tx, workshop));
  }));

  app.patch('/v1/tailor/gallery/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'piece id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, WORK.fields.map((f) => f.key));
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(WORK.fields, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const sets = [...read.values.keys()].map((c, i) => `"${c}" = $${i + 3}`);
    try {
      const rows = await tx.savepoint((sp) => sp.unsafe<{ id: string }[]>(
        `update library_items set ${sets.join(', ')}, updated_at = now()
         where id = $1::uuid and vendor_id = $2::uuid and library = 'vendor_work' returning id`,
        [id, workshop.vendorId, ...read.values.values()] as never[]));
      if (rows.length === 0) return reply.code(404).send({ error: 'piece not found' });
    } catch (error) {
      const sentence = refusalOf(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
    return readGallery(tx, workshop);
  }));

  app.delete('/v1/tailor/gallery/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'piece id must be a uuid' });
    const rows = await tx<{ id: string }[]>`
      delete from library_items where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid and library = 'vendor_work' returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'piece not found' });
    return readGallery(tx, workshop);
  }));

  /* ── clientele ── */

  app.get('/v1/tailor/clientele', workshopRoute(async ({ tx, workshop }) => readClientele(tx, workshop.vendorId)));

  app.post('/v1/tailor/clientele/link', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['projectId', 'characterId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const production = await productionField(tx, workshop.vendorId, body['projectId']);
    if ('error' in production) return reply.code(production.status).send({ error: production.error });
    if (production.projectId === null) return reply.code(400).send({ error: 'Choose a production first.' });
    const characterId = body['characterId'];
    if (typeof characterId !== 'string' || !UUID.test(characterId)) return reply.code(400).send({ error: 'characterId must be a uuid' });
    const cast = await productionCharacters(tx, production.projectId);
    if (!cast.some((c) => c.id === characterId)) return reply.code(404).send({ error: 'that character is not in this production' });
    const rows = await tx<{ id: string }[]>`
      insert into vendor_linked_characters (org_id, vendor_id, project_id, character_id)
      values (${workshop.orgId}::uuid, ${workshop.vendorId}::uuid, ${production.projectId}::uuid, ${characterId}::uuid)
      on conflict (vendor_id, character_id) do nothing returning id`;
    if (rows.length === 0) return reply.code(409).send({ error: 'That character is already in your clientele.' });
    return reply.code(201).send(await readClientele(tx, workshop.vendorId));
  }));

  app.delete('/v1/tailor/clientele/link/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'link id must be a uuid' });
    const rows = await tx<{ id: string }[]>`
      delete from vendor_linked_characters where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'link not found' });
    return readClientele(tx, workshop.vendorId);
  }));

  /* ── the workshop's own lists: private clients, contacts, team ── */

  app.get('/v1/tailor/private-clients', workshopRoute(async ({ tx, workshop }) => ({
    items: (await readClientele(tx, workshop.vendorId))['private'],
  })));

  /** Who the workshop buys from and sells to; `?relation=` narrows to one. */
  app.get('/v1/tailor/contacts', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const relation = (request.query as { relation?: string }).relation;
    if (relation !== undefined && relation !== 'buy_from' && relation !== 'sell_to') {
      return reply.code(400).send({ error: 'relation must be buy_from or sell_to' });
    }
    return {
      items: await tx<{ id: string; name: string; relation: string; items: string | null; phone: string | null; city: string | null }[]>`
        select id, name, relation, items, phone, city from vendor_contacts
        where vendor_id = ${workshop.vendorId}::uuid ${relation === undefined ? tx`` : tx`and relation = ${relation}`}
        order by lower(name) asc, id asc`,
    };
  }));

  for (const [path, spec] of [['private-clients', PRIVATE_CLIENTS], ['contacts', CONTACTS]] as const) {
    app.post(`/v1/tailor/${path}`, workshopRoute(async ({ tx, workshop, request, reply }) => {
      const made = await insertOwn(tx, workshop, spec, (request.body ?? {}) as Record<string, unknown>);
      if ('error' in made) return reply.code(made.status).send({ error: made.error });
      return reply.code(201).send({ id: made.id });
    }));
    app.delete(`/v1/tailor/${path}/:id`, workshopRoute(async ({ tx, workshop, request, reply }) => {
      const id = (request.params as { id: string }).id;
      if (!UUID.test(id)) return reply.code(400).send({ error: `${spec.noun} id must be a uuid` });
      const rows = await tx.unsafe<{ id: string }[]>(
        `delete from "${spec.table}" where id = $1::uuid and vendor_id = $2::uuid returning id`, [id, workshop.vendorId]);
      if (rows.length === 0) return reply.code(404).send({ error: `${spec.noun} not found` });
      return { deleted: id };
    }));
  }

  /** The team, each with how many notes are assigned to them and up to three titles. */
  app.get('/v1/tailor/team', workshopRoute(async ({ tx, workshop }) => {
    const team = await tx<{ id: string; name: string; skill: string | null; phone: string | null }[]>`
      select id, name, skill, phone from vendor_team_members where vendor_id = ${workshop.vendorId}::uuid
      order by lower(name) asc, id asc`;
    const notes = await tx<{ id: string; title: string | null; assignee_id: string }[]>`
      select id, title, assignee_id from vendor_notes
      where vendor_id = ${workshop.vendorId}::uuid and assignee_id is not null
      order by updated_at desc, id desc`;
    return {
      items: team.map((m) => {
        const mine = notes.filter((n) => n.assignee_id === m.id);
        return { ...m, notesAssigned: mine.length, notes: mine.slice(0, 3).map((n) => ({ id: n.id, title: n.title ?? 'Untitled note' })) };
      }),
    };
  }));

  app.post('/v1/tailor/team', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const made = await insertOwn(tx, workshop, TEAM, (request.body ?? {}) as Record<string, unknown>);
    if ('error' in made) return reply.code(made.status).send({ error: made.error });
    return reply.code(201).send({ id: made.id });
  }));

  app.delete('/v1/tailor/team/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'team member id must be a uuid' });
    // Their notes stay, unassigned (0116's key sets assignee_id to NULL).
    const rows = await tx<{ id: string }[]>`
      delete from vendor_team_members where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'team member not found' });
    return { deleted: id };
  }));

  /* ── notepad ── */

  /** A note's tags, checked: a production of this workshop's, a scene and a character of that production, its own karigar. */
  const noteTags = async (tx: OrgTx, workshop: Workshop, body: Record<string, unknown>) => {
    const out = new Map<string, unknown>();
    if ('projectId' in body) {
      const production = await productionField(tx, workshop.vendorId, body['projectId']);
      if ('error' in production) return production;
      out.set('project_id', production.projectId);
    }
    const projectId = (out.get('project_id') as string | null | undefined) ?? null;
    for (const [key, column] of [['sceneKey', 'scene_key'], ['characterId', 'character_id']] as const) {
      if (!(key in body)) continue;
      const raw = body[key];
      if (raw === null || raw === '') { out.set(column, null); continue; }
      if (projectId === null) return bad(`${key} needs the production it belongs to`);
      if (typeof raw !== 'string') return bad(`${key} must be text`);
      const b = await productionBreakdown(tx, projectId);
      if (key === 'sceneKey' && (!SCENE_KEY.test(raw) || !b.scenes.some((s) => s.key === raw))) return { status: 404, error: 'that scene is not in this production' };
      if (key === 'characterId' && !b.characters.some((c) => c.id === raw)) return { status: 404, error: 'that character is not in this production' };
      out.set(column, raw);
    }
    if ('assigneeId' in body) {
      const raw = body['assigneeId'];
      if (raw === null || raw === '') out.set('assignee_id', null);
      else {
        if (typeof raw !== 'string' || !UUID.test(raw)) return bad('assigneeId must be a uuid');
        const [m] = await tx<{ id: string }[]>`select id from vendor_team_members where id = ${raw}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
        if (m === undefined) return { status: 404, error: 'that person is not on your team' };
        out.set('assignee_id', raw);
      }
    }
    for (const [key, column, max] of [['title', 'title', 200], ['body', 'body', 20_000]] as const) {
      if (!(key in body)) continue;
      const raw = body[key];
      if (raw === null || (typeof raw === 'string' && raw.trim() === '')) { out.set(column, null); continue; }
      if (typeof raw !== 'string' || raw.trim().length > max) return bad(`${key} must be text of up to ${max} characters`);
      out.set(column, key === 'title' ? raw.trim() : raw);
    }
    return { values: out };
  };

  const NOTE_KEYS = ['title', 'body', 'projectId', 'sceneKey', 'characterId', 'assigneeId'];

  app.get('/v1/tailor/notes', workshopRoute(async ({ tx, workshop }) => ({
    notes: (await tx.unsafe<NoteRow[]>(`${NOTE_SELECT} where n.vendor_id = $1::uuid order by n.updated_at desc, n.id desc`,
      [workshop.vendorId])).map(toNote),
  })));

  app.post('/v1/tailor/notes', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, NOTE_KEYS);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const tags = await noteTags(tx, workshop, body);
    if ('error' in tags) return reply.code(tags.status).send({ error: tags.error });
    const columns = ['org_id', 'vendor_id', ...tags.values.keys()];
    const values = [workshop.orgId, workshop.vendorId, ...tags.values.values()];
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into vendor_notes (${columns.map((c) => `"${c}"`).join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      values as never[]);
    if (row === undefined) throw new Error('impossible: the note insert returned no row');
    const note = await readNote(tx, workshop.vendorId, row.id);
    return reply.code(201).send({ note: note === undefined ? null : toNote(note) });
  }));

  app.patch('/v1/tailor/notes/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'note id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, NOTE_KEYS);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const note = await readNote(tx, workshop.vendorId, id);
    if (note === undefined) return reply.code(404).send({ error: 'note not found' });
    if (note.locked_at !== null) return reply.code(409).send({ error: 'This note is locked. Unlock it to change it.' });
    // A scene or a character is checked against the production the note will have after this change.
    const withProject = 'projectId' in body ? body : { ...body, ...(note.project_id === null ? {} : { projectId: note.project_id }) };
    const tags = await noteTags(tx, workshop, withProject);
    if ('error' in tags) return reply.code(tags.status).send({ error: tags.error });
    if (!('projectId' in body)) tags.values.delete('project_id');
    if (tags.values.size > 0) {
      const sets = [...tags.values.keys()].map((c, i) => `"${c}" = $${i + 3}`);
      await tx.unsafe(`update vendor_notes set ${sets.join(', ')}, updated_at = now() where id = $1::uuid and vendor_id = $2::uuid`,
        [id, workshop.vendorId, ...tags.values.values()] as never[]);
    }
    const after = await readNote(tx, workshop.vendorId, id);
    return { note: after === undefined ? null : toNote(after) };
  }));

  app.delete('/v1/tailor/notes/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'note id must be a uuid' });
    const note = await readNote(tx, workshop.vendorId, id);
    if (note === undefined) return reply.code(404).send({ error: 'note not found' });
    if (note.locked_at !== null) return reply.code(409).send({ error: 'This note is locked. Unlock it before deleting it.' });
    await tx`delete from vendor_notes where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    return { deleted: id };
  }));

  for (const [action, lock] of [['lock', true], ['unlock', false]] as const) {
    app.post(`/v1/tailor/notes/:id/${action}`, workshopRoute(async ({ tx, workshop, request, reply }) => {
      const id = (request.params as { id: string }).id;
      if (!UUID.test(id)) return reply.code(400).send({ error: 'note id must be a uuid' });
      const note = await readNote(tx, workshop.vendorId, id);
      if (note === undefined) return reply.code(404).send({ error: 'note not found' });
      if (lock && note.title === null && note.body === null) return reply.code(400).send({ error: 'A locked note is a document: give it a title or write something first.' });
      await tx`
        update vendor_notes set locked_at = ${lock ? new Date() : null}, updated_at = now()
        where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
      const after = await readNote(tx, workshop.vendorId, id);
      return { note: after === undefined ? null : toNote(after) };
    }));
  }

  /* ── proposals ── */

  app.get('/v1/tailor/proposals', workshopRoute(async ({ tx, workshop }) => ({ proposals: await readProposals(tx, storage, workshop.vendorId, null) })));

  app.get('/v1/tailor/proposals/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'proposal id must be a uuid' });
    const [p] = await readProposals(tx, storage, workshop.vendorId, id);
    if (p === undefined) return reply.code(404).send({ error: 'proposal not found' });
    return { proposal: p };
  }));

  const PROPOSAL_KEYS = ['title', 'clientName', 'projectId', 'deliveryDays', 'terms', 'lines', 'currency', 'refs'];
  const PROPOSAL_FIELDS: readonly Field[] = [
    { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
    { key: 'clientName', column: 'client_name', kind: 'text', max: 120, required: true },
    { key: 'deliveryDays', column: 'delivery_days', kind: 'int', min: 1, max: 3650, required: true },
    { key: 'terms', column: 'terms', kind: 'text', max: 2000 },
  ];

  app.post('/v1/tailor/proposals', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, PROPOSAL_KEYS);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(PROPOSAL_FIELDS, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const production = await productionField(tx, workshop.vendorId, body['projectId']);
    if ('error' in production) return reply.code(production.status).send({ error: production.error });
    const parts = await proposalParts(tx, workshop.vendorId, body);
    if ('error' in parts) return reply.code(parts.status).send({ error: parts.error });
    const columns = ['org_id', 'vendor_id', 'status', 'project_id', ...read.values.keys()];
    const values = [workshop.orgId, workshop.vendorId, 'draft', production.projectId, ...read.values.values()];
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into vendor_proposals (${columns.map((c) => `"${c}"`).join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      values as never[]);
    if (row === undefined) throw new Error('impossible: the proposal insert returned no row');
    await writeProposalParts(tx, workshop, row.id, parts);
    const [p] = await readProposals(tx, storage, workshop.vendorId, row.id);
    return reply.code(201).send({ proposal: p ?? null });
  }));

  app.patch('/v1/tailor/proposals/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'proposal id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, PROPOSAL_KEYS);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const [current] = await tx<{ status: string }[]>`select status from vendor_proposals where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    if (current === undefined) return reply.code(404).send({ error: 'proposal not found' });
    if (current.status === 'sent') return reply.code(409).send({ error: 'This proposal has been sent. Start a new one to change it.' });
    const read = readFields(PROPOSAL_FIELDS, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const sets = new Map(read.values);
    if ('projectId' in body) {
      const production = await productionField(tx, workshop.vendorId, body['projectId']);
      if ('error' in production) return reply.code(production.status).send({ error: production.error });
      sets.set('project_id', production.projectId);
    }
    const parts = await proposalParts(tx, workshop.vendorId, body);
    if ('error' in parts) return reply.code(parts.status).send({ error: parts.error });
    if (sets.size > 0) {
      await tx.unsafe(`update vendor_proposals set ${[...sets.keys()].map((c, i) => `"${c}" = $${i + 3}`).join(', ')}, updated_at = now()
        where id = $1::uuid and vendor_id = $2::uuid`, [id, workshop.vendorId, ...sets.values()] as never[]);
    }
    await writeProposalParts(tx, workshop, id, parts);
    const [p] = await readProposals(tx, storage, workshop.vendorId, id);
    return { proposal: p ?? null };
  }));

  app.delete('/v1/tailor/proposals/:id', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'proposal id must be a uuid' });
    const rows = await tx<{ id: string }[]>`
      delete from vendor_proposals where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid and status = 'draft' returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'No draft proposal with that id — a sent proposal stays.' });
    return { deleted: id };
  }));

  /**
   * "Send to <client>": the lines and the total, as a message on the newest open
   * request a member sent from that production (this query's own order), or as
   * a proposal request of its own. A proposal for somebody outside this organisation is
   * not sent here — its PDF is how it reaches them.
   */
  app.post('/v1/tailor/proposals/:id/send', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'proposal id must be a uuid' });
    const [p] = await readProposals(tx, storage, workshop.vendorId, id);
    if (p === undefined) return reply.code(404).send({ error: 'proposal not found' });
    if (p['status'] === 'sent') return reply.code(409).send({ error: 'This proposal has already been sent.' });
    const projectId = p['projectId'] as string | null;
    if (projectId === null) {
      return reply.code(400).send({ error: 'Choose the production this proposal is for. For a client outside it, download the PDF instead.' });
    }
    const lines = p['lines'] as { style: string; quantity: number; rateMinor: number; currency: string; amountMinor: number }[];
    const total = p['total'] as { minor: number; currency: string } | null;
    if (lines.length === 0 || total === null) return reply.code(400).send({ error: 'A proposal needs at least one style, all in one currency.' });
    const text = [
      `Proposal: ${String(p['title'])} — for ${String(p['clientName'])}, delivery in ${String(p['deliveryDays'])} days`,
      ...lines.map((l) => `${l.style}: ${l.quantity} × ${money(l.rateMinor, l.currency)} = ${money(l.amountMinor, l.currency)}`),
      `Total: ${money(total.minor, total.currency)}`,
      ...(p['terms'] === null ? [] : [`Terms: ${String(p['terms'])}`]),
    ].join('\n');
    // A request a member sent — never one of the workshop's own manual jobs, which nobody else reads as a reply.
    const [open] = await tx<{ id: string }[]>`
      select id from tailor_requests
      where vendor_id = ${workshop.vendorId}::uuid and project_id = ${projectId}::uuid and status <> 'done'
        and created_by_vendor = false
      order by updated_at desc, id desc limit 1`;
    let requestId: string;
    try {
      if (open !== undefined) {
        await writeMessage(tx, { orgId: workshop.orgId, requestId: open.id, author: { kind: 'workshop', vendorId: workshop.vendorId }, body: text, files: [] });
        requestId = open.id;
      } else {
        requestId = await writeRequest(tx, {
          orgId: workshop.orgId, projectId, vendorId: workshop.vendorId, kind: 'proposal', subject: `Proposal — ${String(p['title'])}`,
          budget: total, author: { kind: 'workshop', vendorId: workshop.vendorId }, items: [], message: text,
        });
      }
    } catch (error) {
      if (error instanceof MessageTooLong) return reply.code(400).send({ error: error.message });
      throw error;
    }
    await tx`
      update vendor_proposals set status = 'sent', sent_at = now(), request_id = ${requestId}::uuid, updated_at = now()
      where id = ${id}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    const [after] = await readProposals(tx, storage, workshop.vendorId, id);
    return { proposal: after ?? null, requestId };
  }));

  /* ── cost breakup ── */

  /** The sheet as saved, or — before it is — the rows the request suggests, unsaved. */
  const readCosting = async (tx: OrgTx, workshop: Workshop, requestId: string) => {
    const mine = await myRequest(tx, workshop.vendorId, requestId);
    if (mine === undefined) return null;
    const [sheet] = await tx<{ id: string }[]>`
      select id from vendor_cost_sheets where request_id = ${requestId}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    const budgetLines = await tx<{ total: string; currency: string; garments: number; character_name: string | null; change_key: string | null }[]>`
      select (b.garments * b.per_garment_minor)::text as total, b.currency, b.garments, c.canonical_name as character_name, b.change_key
      from tailor_budget_lines b left join characters c on c.id = b.character_id
      where b.request_id = ${requestId}::uuid order by c.canonical_name asc nulls last, b.id asc`;
    let lines: Record<string, unknown>[];
    let saved = false;
    if (sheet !== undefined) {
      saved = true;
      lines = (await tx<CostLineRow[]>`
        select * from vendor_cost_lines where sheet_id = ${sheet.id}::uuid and vendor_id = ${workshop.vendorId}::uuid
        order by sort_order asc, id asc`).map(toCostLine);
    } else {
      // One row per costume garment where the request's costumes have garment lists, else one per
      // budget line, else one "Style 1" to rename. Nothing here is a figure: every cost cell is empty.
      const detail = await readDetail(tx, storage, requestId, null);
      const garments = (detail?.items ?? []).flatMap((i) => (i.costume === undefined ? [] : i.costume.garments.map((g) => ({
        label: g, sub: i.costume?.label ?? null, changeKey: i.costume?.changeKey ?? null,
      }))));
      const currency = mine.currency ?? budgetLines[0]?.currency ?? 'INR';
      const blank = (label: string, sub: string | null, changeKey: string | null, budgetMinor: number | null) => ({
        id: null, label, sub, changeKey, budgetMinor, heads: Object.fromEntries(COST_HEADS.map(([h]) => [h, null])),
        days: null, currency, totalMinor: 0, overBudget: false,
      });
      lines = garments.length > 0
        ? garments.map((g) => blank(g.label, g.sub, g.changeKey, null))
        : budgetLines.length > 0
          // Named by what the line is, never by where it sits; a character the script no longer has is said so.
          ? budgetLines.map((b) => blank(`${b.character_name ?? 'A character no longer in the script'} — ${b.garments} garments`,
            null, b.change_key, Number(b.total)))
          : [blank('Style 1', null, null, null)];
    }
    const designerBudget = mine.budget_minor !== null && mine.currency !== null
      ? { minor: Number(mine.budget_minor), currency: mine.currency }
      : budgetLines.length > 0 && new Set(budgetLines.map((b) => b.currency)).size === 1 && budgetLines[0] !== undefined
        ? { minor: budgetLines.reduce((n, b) => n + Number(b.total), 0), currency: budgetLines[0].currency } : null;
    const yourCost = lines.reduce((n, l) => n + Number(l['totalMinor'] ?? 0), 0);
    return {
      request: { id: mine.id, subject: mine.subject, status: mine.status },
      saved, lines,
      kpis: {
        designerBudget, yourCostMinor: yourCost,
        marginMinor: designerBudget === null ? null : designerBudget.minor - yourCost,
        styles: lines.length,
      },
    };
  };

  app.get('/v1/tailor/cost-sheets/:requestId', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { requestId: string }).requestId;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const costing = await readCosting(tx, workshop, id);
    if (costing === null) return reply.code(404).send({ error: 'request not found' });
    return costing;
  }));

  /** Save the whole sheet. Saves take turns per request, so two at once cannot leave every line twice. */
  app.put('/v1/tailor/cost-sheets/:requestId', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { requestId: string }).requestId;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    if ((await myRequest(tx, workshop.vendorId, id)) === undefined) return reply.code(404).send({ error: 'request not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['currency', 'lines']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const currency = body['currency'];
    if (typeof currency !== 'string' || !CURRENCY.test(currency)) return reply.code(400).send({ error: 'currency must be a three-letter code, like INR' });
    const raw = body['lines'];
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 200) return reply.code(400).send({ error: 'lines must be a list of 1 to 200' });
    const lines: { label: string; sub: string | null; changeKey: string | null; budget: number | null; heads: Record<Head, number | null>; days: number | null }[] = [];
    const whole = (v: unknown, max: number): number | null | undefined =>
      v === null || v === undefined ? null : typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : undefined;
    for (const [i, l] of raw.entries()) {
      const r = (l ?? {}) as Record<string, unknown>;
      const at = `line ${i + 1}`;
      const label = typeof r['label'] === 'string' ? r['label'].trim() : '';
      if (label === '' || label.length > 200) return reply.code(400).send({ error: `${at}: a style, up to 200 characters` });
      const sub = typeof r['sub'] === 'string' && r['sub'].trim() !== '' ? r['sub'].trim().slice(0, 200) : null;
      const changeKey = typeof r['changeKey'] === 'string' && r['changeKey'] !== '' ? r['changeKey'] : null;
      if (changeKey !== null && !CHANGE_KEY.test(changeKey)) return reply.code(400).send({ error: `${at}: changeKey must be a derived costume key` });
      const budget = whole(r['budgetMinor'], 1e12);
      const days = whole(r['days'], 3650);
      if (budget === undefined || days === undefined) return reply.code(400).send({ error: `${at}: budget and days are whole numbers, 0 or more` });
      const headsRaw = (r['heads'] ?? {}) as Record<string, unknown>;
      const heads = {} as Record<Head, number | null>;
      for (const [head, name] of COST_HEADS) {
        const v = whole(headsRaw[head], 1e12);
        if (v === undefined) return reply.code(400).send({ error: `${at}: ${name} must be a whole number of minor units, 0 or more` });
        heads[head] = v;
      }
      lines.push({ label, sub, changeKey, budget, heads, days });
    }
    await tx`select pg_advisory_xact_lock(hashtextextended(${`tailor_cost_sheet:${id}`}, 0))`;
    const [sheet] = await tx<{ id: string }[]>`
      insert into vendor_cost_sheets (org_id, vendor_id, request_id)
      values (${workshop.orgId}::uuid, ${workshop.vendorId}::uuid, ${id}::uuid)
      on conflict (request_id) do update set updated_at = now()
      returning id`;
    if (sheet === undefined) throw new Error('impossible: the sheet upsert returned no row');
    await tx`delete from vendor_cost_lines where sheet_id = ${sheet.id}::uuid and vendor_id = ${workshop.vendorId}::uuid`;
    for (const [i, l] of lines.entries()) {
      await tx`
        insert into vendor_cost_lines (org_id, vendor_id, sheet_id, label, sub, change_key, budget_minor, master_minor,
          stitching_minor, finishing_minor, embroidery_minor, raw_material_minor, pattern_minor, packaging_minor,
          wastage_minor, transport_minor, other_minor, days, currency, sort_order)
        values (${workshop.orgId}::uuid, ${workshop.vendorId}::uuid, ${sheet.id}::uuid, ${l.label}, ${l.sub}, ${l.changeKey},
          ${l.budget}, ${l.heads.master}, ${l.heads.stitching}, ${l.heads.finishing}, ${l.heads.embroidery},
          ${l.heads.raw_material}, ${l.heads.pattern}, ${l.heads.packaging}, ${l.heads.wastage}, ${l.heads.transport},
          ${l.heads.other}, ${l.days}, ${currency}, ${i})`;
    }
    return readCosting(tx, workshop, id);
  }));

  /** "Share summary with designer": one sentence with the count and the total. The breakup itself is never sent. */
  app.post('/v1/tailor/cost-sheets/:requestId/share', workshopRoute(async ({ tx, workshop, request, reply }) => {
    const id = (request.params as { requestId: string }).requestId;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const costing = await readCosting(tx, workshop, id);
    if (costing === null) return reply.code(404).send({ error: 'request not found' });
    if (!costing.saved) return reply.code(409).send({ error: 'Save the cost sheet before sharing its summary.' });
    const currencies = [...new Set(costing.lines.map((l) => String(l['currency'])))];
    if (currencies.length !== 1 || currencies[0] === undefined) return reply.code(400).send({ error: 'Every line must be in one currency to share a total.' });
    const n = costing.lines.length;
    const text = `Costing done for ${n} style${n === 1 ? '' : 's'} — total ${money(costing.kpis.yourCostMinor, currencies[0])}. Detailed breakup available on request.`;
    const messageId = await writeMessage(tx, { orgId: workshop.orgId, requestId: id, author: { kind: 'workshop', vendorId: workshop.vendorId }, body: text, files: [] });
    return reply.code(201).send({ messageId, body: text });
  }));

  /* ── glossary, read-only ── */

  app.get('/v1/tailor/glossary', workshopRoute(async ({ tx }) => ({
    measurements: await tx<{ name: string; code: string; description: string | null; category: string | null }[]>`
      select p.name, p.code, p.description, c.name as category
      from pom_definitions p left join measurement_categories c on c.id = p.category_id
      order by c.name asc nulls last, p.name asc, p.id asc`,
  })));
}
