/**
 * SIR'S 7 DECEMBER LEADS — "every enquiry and opportunity on one board, from first contact to a signed job" (0185).
 *
 *   GET    /v1/pipeline                 the board: his four columns and the lost leads, each column's leads, count and
 *                                        total, and "Won this month"
 *   POST   /v1/pipeline/leads           {title, client, valueMinor?, currency?, stage?, note?, contactName?, contactPhone?, contactEmail?}
 *   PATCH  /v1/pipeline/leads/:id       any of the same; a changed stage is a move, and records when it moved
 *   DELETE /v1/pipeline/leads/:id
 *
 * Every write answers with the whole board, re-read, so the page never adds up money itself.
 *
 * ── A LEAD IS ADDRESSED BY ITS ID ──
 *
 * A move names the lead's id and the stage it goes to — never a column position or a card index (CLAUDE.md: never
 * address a row by position). Two people moving the same card at once both land; the last move is the stage.
 *
 * ── MONEY ──
 *
 * A value is minor units (paise) in a currency, or nothing. Totals are summed here, per currency, from the stored
 * rows; a lead with no value is COUNTED ("no value yet") and never added as zero. "Won this month" is the won leads
 * whose move to won falls in the current calendar month in India (Asia/Kolkata, as the rest of the studio's dates).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY = /^[A-Z]{3}$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,29}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_MINOR = 100_000_000_000_000;

/** His four columns, in his order, then lost (0185's CHECK names the same five). */
export const PIPELINE_STAGES = ['new', 'contacted', 'quoted', 'won', 'lost'] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];
const LABEL: Record<PipelineStage, string> = { new: 'New', contacted: 'Contacted', quoted: 'Quoted', won: 'Won', lost: 'Lost' };

export interface Money { currency: string; minor: number }
export interface PipelineLead {
  id: string; title: string; client: string; valueMinor: number | null; currency: string | null; stage: PipelineStage;
  stageChangedAt: string; note: string | null; contactName: string | null; contactPhone: string | null; contactEmail: string | null;
  createdAt: string; createdBy: string;
}
export interface PipelineColumn { key: PipelineStage; label: string; count: number; totals: Money[]; unvalued: number; leads: PipelineLead[] }
export interface PipelineBoard {
  columns: PipelineColumn[];
  lost: PipelineColumn;
  wonThisMonth: { month: string; count: number; totals: Money[]; unvalued: number };
  canWrite: boolean;
}

const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());

/** Per-currency totals of the valued leads, largest currency group first by name for a stable order; and the unvalued count. */
function sum(leads: readonly { valueMinor: number | null; currency: string | null }[]): { totals: Money[]; unvalued: number } {
  const by = new Map<string, number>();
  let unvalued = 0;
  for (const l of leads) {
    if (l.valueMinor === null || l.currency === null) { unvalued += 1; continue; }
    by.set(l.currency, (by.get(l.currency) ?? 0) + l.valueMinor);
  }
  return { totals: [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ currency, minor })), unvalued };
}

export async function readBoard(tx: OrgTx, m: Membership): Promise<PipelineBoard> {
  const rows = await tx<{
    id: string; title: string; client: string; value_minor: string | null; currency: string | null; stage: PipelineStage;
    stage_changed_at: Date; note: string | null; contact_name: string | null; contact_phone: string | null; contact_email: string | null;
    created_at: Date; created_by: string; won_this_month: boolean;
  }[]>`
    select l.id, l.title, l.client, l.value_minor::text, l.currency, l.stage, l.stage_changed_at, l.note, l.contact_name, l.contact_phone,
           l.contact_email, l.created_at, coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)) as created_by,
           (l.stage = 'won' and l.stage_changed_at >= (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')) as won_this_month
    from pipeline_leads l join users u on u.id = l.created_by
    order by l.stage_changed_at desc, l.id`;
  const [month] = await tx<{ label: string }[]>`select to_char(now() at time zone 'Asia/Kolkata', 'FMMonth YYYY') as label`;
  const leads = rows.map((r) => ({
    lead: {
      id: r.id, title: r.title, client: r.client, valueMinor: r.value_minor === null ? null : Number(r.value_minor), currency: r.currency,
      stage: r.stage, stageChangedAt: iso(r.stage_changed_at), note: r.note, contactName: r.contact_name, contactPhone: r.contact_phone,
      contactEmail: r.contact_email, createdAt: iso(r.created_at), createdBy: r.created_by,
    } satisfies PipelineLead,
    wonThisMonth: r.won_this_month,
  }));
  const column = (key: PipelineStage): PipelineColumn => {
    const own = leads.filter((l) => l.lead.stage === key).map((l) => l.lead);
    return { key, label: LABEL[key], count: own.length, ...sum(own), leads: own };
  };
  const won = leads.filter((l) => l.wonThisMonth).map((l) => l.lead);
  return {
    columns: (['new', 'contacted', 'quoted', 'won'] as const).map(column),
    lost: column('lost'),
    wonThisMonth: { month: month?.label ?? '', count: won.length, ...sum(won) },
    canWrite: writer(m),
  };
}

type Fields = {
  title?: string; client?: string; value?: { minor: number; currency: string } | null; stage?: PipelineStage;
  note?: string | null; contactName?: string | null; contactPhone?: string | null; contactEmail?: string | null;
};

/** Text trimmed to its words, null when blank and allowed; a sentence when it is not usable. */
function words(raw: unknown, name: string, max: number, optional: boolean): string | null | { problem: string } {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
    return optional ? null : { problem: `${name} is required` };
  }
  if (typeof raw !== 'string') return { problem: `${name} must be text` };
  const t = raw.trim();
  return t.length > max ? { problem: `${name} may be at most ${max} characters` } : t;
}

/** The body read into the fields to write, or every problem with it at once. */
function readFields(raw: unknown, creating: boolean): Fields | { problems: string[] } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { problems: ['send the lead’s fields'] };
  const b = raw as Record<string, unknown>;
  const has = (k: string): boolean => Object.prototype.hasOwnProperty.call(b, k);
  const out: Fields = {};
  const problems: string[] = [];
  for (const [key, name, max] of [['title', 'title', 120], ['client', 'client', 120]] as const) {
    if (!has(key)) { if (creating) problems.push(`${name} is required`); continue; }
    const w = words(b[key], name, max, false);
    if (w !== null && typeof w === 'object') problems.push(w.problem); else if (w !== null) out[key] = w;
  }
  if (has('valueMinor')) {
    const v = b['valueMinor'];
    if (v === null) out.value = null;
    else if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > MAX_MINOR) problems.push('valueMinor must be a whole, non-negative number of minor units (paise)');
    else {
      const c = b['currency'];
      if (typeof c !== 'string' || !CURRENCY.test(c)) problems.push('a value needs its currency, three capital letters (INR)');
      else out.value = { minor: v, currency: c };
    }
  }
  if (has('stage')) {
    const s = b['stage'];
    if (typeof s !== 'string' || !(PIPELINE_STAGES as readonly string[]).includes(s)) problems.push(`stage must be one of ${PIPELINE_STAGES.join(', ')}`);
    else out.stage = s as PipelineStage;
  }
  const optional: [keyof Fields & string, string, number][] = [['note', 'note', 2000], ['contactName', 'contact name', 120]];
  for (const [key, name, max] of optional) {
    if (!has(key)) continue;
    const w = words(b[key], name, max, true);
    if (w !== null && typeof w === 'object') problems.push(w.problem); else (out as Record<string, unknown>)[key] = w;
  }
  if (has('contactPhone')) {
    const w = words(b['contactPhone'], 'contact phone', 30, true);
    if (w !== null && typeof w === 'object') problems.push(w.problem);
    else if (w !== null && !PHONE.test(w)) problems.push('a phone number is digits, with + spaces ( ) and - (6 to 30 characters)');
    else out.contactPhone = w;
  }
  if (has('contactEmail')) {
    const w = words(b['contactEmail'], 'contact email', 254, true);
    if (w !== null && typeof w === 'object') problems.push(w.problem);
    else if (w !== null && !EMAIL.test(w)) problems.push('an email address has one @ and a domain');
    else out.contactEmail = w;
  }
  if (problems.length > 0) return { problems };
  if (!creating && Object.keys(out).length === 0) return { problems: ['nothing to change: send a stage or a field of the lead'] };
  return out;
}

export function registerPipelineLeads(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/pipeline', orgRoute(async ({ tx, membership }) => readBoard(tx, membership)));

  app.post('/v1/pipeline/leads', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team adds a lead.' });
    const f = readFields(request.body, true);
    if ('problems' in f) return reply.code(400).send({ error: f.problems.join('; '), errors: f.problems });
    const [row] = await tx<{ id: string }[]>`
      insert into pipeline_leads (org_id, title, client, value_minor, currency, stage, stage_changed_at, note, contact_name, contact_phone,
                                  contact_email, created_by)
      values (${membership.orgId}::uuid, ${f.title ?? ''}, ${f.client ?? ''}, ${f.value?.minor ?? null}, ${f.value?.currency ?? null},
              ${f.stage ?? 'new'}, now(), ${f.note ?? null}, ${f.contactName ?? null}, ${f.contactPhone ?? null}, ${f.contactEmail ?? null},
              ${membership.userId}::uuid)
      returning id`;
    const board = await readBoard(tx, membership);
    return reply.code(201).send({ id: row?.id, board });
  }));

  app.patch('/v1/pipeline/leads/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team moves a lead.' });
    const { id } = request.params as { id: string };
    const [lead] = UUID.test(id) ? await tx<{ stage: PipelineStage }[]>`select stage from pipeline_leads where id = ${id}::uuid for update` : [];
    if (lead === undefined) return reply.code(404).send({ error: 'There is no such lead on your board.' });
    const f = readFields(request.body, false);
    if ('problems' in f) return reply.code(400).send({ error: f.problems.join('; '), errors: f.problems });
    const set: Record<string, unknown> = {};
    if (f.title !== undefined) set['title'] = f.title;
    if (f.client !== undefined) set['client'] = f.client;
    if (f.value !== undefined) { set['value_minor'] = f.value?.minor ?? null; set['currency'] = f.value?.currency ?? null; }
    if (f.note !== undefined) set['note'] = f.note;
    if (f.contactName !== undefined) set['contact_name'] = f.contactName;
    if (f.contactPhone !== undefined) set['contact_phone'] = f.contactPhone;
    if (f.contactEmail !== undefined) set['contact_email'] = f.contactEmail;
    if (Object.keys(set).length > 0) await tx`update pipeline_leads set ${tx(set as Record<string, string>)}, updated_at = now() where id = ${id}::uuid`;
    // A move records when it moved; a lead "moved" to the column it is already in keeps its time.
    if (f.stage !== undefined && f.stage !== lead.stage) {
      await tx`update pipeline_leads set stage = ${f.stage}, stage_changed_at = now(), updated_at = now() where id = ${id}::uuid`;
    }
    return { id, board: await readBoard(tx, membership) };
  }));

  app.delete('/v1/pipeline/leads/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: 'Only the studio’s team removes a lead.' });
    const { id } = request.params as { id: string };
    const gone = UUID.test(id) ? await tx`delete from pipeline_leads where id = ${id}::uuid returning id` : [];
    if (gone.length === 0) return reply.code(404).send({ error: 'There is no such lead on your board.' });
    return { board: await readBoard(tx, membership) };
  }));
}
