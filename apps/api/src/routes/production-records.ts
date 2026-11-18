/**
 * A PRODUCTION'S RECORDS — Update 5, Prompt 3 (tables in 0120).
 *
 *   GET /v1/projects/:id/records/:collection
 *   PUT /v1/projects/:id/records/:collection
 *
 * Collections and their kept shapes (`apps/web/lib/project-preview.ts`):
 *   lists  team · locations · songs · merch-plan · brand-deals · glossary · planned-scenes
 *          PUT { items: Kept[], removed: clientId[] }  →  { items: Kept[] }
 *   docs   details · proposal
 *          PUT Kept  →  Kept
 *
 * ── WHY "items + removed", NEVER "the whole list replaces what is there" ──
 *
 * Two people edit a production's team at once. If a save meant "this list is
 * now the truth", the second save would delete the member the first person had
 * just added. So a save upserts the rows it carries, by their `client_id` (the
 * id the browser minted when the row was made), and deletes only the ids the
 * person removed. Rows somebody else added are untouched.
 *
 * ── THE SCREEN'S SHAPE IN, THE SCREEN'S SHAPE OUT ──
 *
 * The screens keep strings ("" for not set, rupees as typed). Each field spec
 * below converts: blank becomes NULL, rupees become paise in `*_minor`, dates
 * must be YYYY-MM-DD, a scene must be a derived key, a file or a character must
 * be readable in this organisation (a foreign key alone would accept another
 * organisation's id — FK checks do not pass through RLS). Anything that will
 * not convert is refused with the field's name and the reason, and nothing is
 * written.
 *
 * KYC documents (D12) have their own routes below: they need consent, and
 * their files open only for owners and admins (routes/files.ts).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { registerImporter, type ImportContext, type ImportResult, type KeptItem } from '../imports.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SCENE_KEY = /^(p|m|a):[0-9a-z]+$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_ITEMS = 500;

type Kind =
  | { kind: 'text'; max: number; required?: boolean }
  | { kind: 'int'; min: number; max: number }
  | { kind: 'date' }
  | { kind: 'money' }
  | { kind: 'bool' }
  | { kind: 'enum'; options: readonly string[]; required?: boolean; fallback?: string }
  | { kind: 'scene' }
  | { kind: 'https'; max: number }
  | { kind: 'email' }
  | { kind: 'file'; fileKind: 'picture' | 'audio' }
  | { kind: 'character' }
  | { kind: 'percent' }
  | { kind: 'sizes' }
  | { kind: 'textlist'; max: number; items: number };

interface Field { key: string; column: string; spec: Kind }

const DEPARTMENTS = ['Costume', 'Direction', 'Production', 'Hair & Makeup', 'Art', 'Camera', 'Other'] as const;
const MERCH_CATEGORIES = ['T-shirt', 'Hoodie', 'Jacket', 'Cap', 'Poster', 'Mug', 'Tote bag', 'Keychain', 'Other'] as const;
const MERCH_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
const PROPOSAL_SECTIONS = ['cover', 'house', 'characters', 'team', 'refs', 'tailors', 'scenes', 'budget', 'timeline'] as const;

interface ListSpec { table: string; fields: Field[]; plannedOnly?: boolean }

const t = (key: string, column: string, max: number, required = false): Field => ({ key, column, spec: { kind: 'text', max, required } });

const LISTS: Record<string, ListSpec> = {
  team: {
    table: 'project_team_members',
    fields: [
      t('name', 'name', 120, true), t('role', 'role', 120),
      { key: 'department', column: 'department', spec: { kind: 'enum', options: DEPARTMENTS } },
      t('mobile', 'mobile', 40), { key: 'email', column: 'email', spec: { kind: 'email' } }, t('city', 'city', 120),
      { key: 'from', column: 'from_on', spec: { kind: 'date' } }, { key: 'to', column: 'to_on', spec: { kind: 'date' } },
    ],
  },
  locations: {
    table: 'project_locations',
    fields: [
      t('name', 'name', 200, true), t('address', 'address', 500),
      { key: 'intExt', column: 'int_ext', spec: { kind: 'enum', options: ['INT', 'EXT', 'INT/EXT'] } },
      t('scenes', 'scenes_note', 500),
    ],
  },
  songs: {
    table: 'project_songs',
    fields: [
      t('title', 'title', 200, true), { key: 'sceneKey', column: 'scene_key', spec: { kind: 'scene' } },
      t('singer', 'singer', 120), t('choreographer', 'choreographer', 120), t('looks', 'looks_note', 1000),
      { key: 'youtube', column: 'youtube_url', spec: { kind: 'https', max: 500 } },
      { key: 'audioFileId', column: 'audio_file_id', spec: { kind: 'file', fileKind: 'audio' } }, t('audioName', 'audio_name', 255),
    ],
  },
  'merch-plan': {
    table: 'merch_plan_items',
    fields: [
      { key: 'imageFileId', column: 'image_file_id', spec: { kind: 'file', fileKind: 'picture' } },
      { key: 'category', column: 'category', spec: { kind: 'enum', options: MERCH_CATEGORIES } },
      t('forWhom', 'for_whom', 120), t('name', 'name', 200), t('colour', 'colour', 80),
      t('graphics', 'graphics', 500), t('embroidery', 'embroidery', 500),
      { key: 'sizes', column: 'sizes', spec: { kind: 'sizes' } },
      { key: 'unitBudget', column: 'unit_budget_minor', spec: { kind: 'money' } },
      { key: 'review', column: 'review', spec: { kind: 'enum', options: ['Pending', 'Finalized', 'Approved', 'Rejected'], required: true, fallback: 'Pending' } },
    ],
  },
  'brand-deals': {
    table: 'brand_deals',
    fields: [
      t('brand', 'brand', 120, true), t('product', 'product', 200),
      { key: 'characterId', column: 'character_id', spec: { kind: 'character' } },
      { key: 'sceneKey', column: 'scene_key', spec: { kind: 'scene' } }, t('dialogue', 'dialogue', 1000),
      t('dealType', 'deal_type', 80), { key: 'value', column: 'value_minor', spec: { kind: 'money' } },
      t('contact', 'contact_name', 120), t('phone', 'phone', 40), { key: 'email', column: 'email', spec: { kind: 'email' } },
      { key: 'status', column: 'status', spec: { kind: 'enum', options: ['In talks', 'Signed', 'Delivered'], required: true, fallback: 'In talks' } },
      { key: 'imageFileId', column: 'image_file_id', spec: { kind: 'file', fileKind: 'picture' } },
    ],
  },
  glossary: { table: 'project_terms', fields: [t('word', 'word', 120, true), t('meaning', 'meaning', 2000)] },
  'planned-scenes': {
    table: 'planned_scenes',
    plannedOnly: true,
    fields: [t('number', 'number_label', 20), t('title', 'title', 200, true), { key: 'characters', column: 'characters', spec: { kind: 'textlist', max: 120, items: 50 } }],
  },
};

const DETAILS: Field[] = [
  t('season', 'season', 40), { key: 'episodes', column: 'episodes', spec: { kind: 'int', min: 1, max: 10000 } },
  { key: 'runtime', column: 'runtime_minutes', spec: { kind: 'int', min: 1, max: 1440 } },
  t('language', 'language', 80), t('setting', 'setting', 200),
  { key: 'release', column: 'release_on', spec: { kind: 'date' } },
  { key: 'shootStart', column: 'shoot_start', spec: { kind: 'date' } }, { key: 'shootEnd', column: 'shoot_end', spec: { kind: 'date' } },
  t('logline', 'logline', 1000), t('producer', 'producer', 120),
  { key: 'bannerFileId', column: 'banner_file_id', spec: { kind: 'file', fileKind: 'picture' } },
  { key: 'movieBudget', column: 'movie_budget_minor', spec: { kind: 'money' } },
  { key: 'designerFee', column: 'designer_fee_minor', spec: { kind: 'money' } },
  { key: 'designerFeeExclGst', column: 'designer_fee_excl_gst', spec: { kind: 'bool' } },
  { key: 'teamFee', column: 'team_fee_minor', spec: { kind: 'money' } },
  { key: 'teamFeeExclGst', column: 'team_fee_excl_gst', spec: { kind: 'bool' } },
  { key: 'gstPercent', column: 'gst_percent', spec: { kind: 'percent' } },
  t('draft', 'draft', 4000),
];

class Refused extends Error {}

const blank = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** One field from the screen's shape to its column value. Throws Refused with a sentence. */
async function toColumn(tx: OrgTx, projectId: string, f: Field, raw: unknown): Promise<unknown> {
  const s = f.spec;
  const say = (why: string): never => { throw new Refused(`${f.key} ${why}`); };
  switch (s.kind) {
    case 'text': {
      if (blank(raw)) return s.required === true ? say('is required') : null;
      if (typeof raw !== 'string') return say('must be text');
      const v = raw.trim();
      return v.length > s.max ? say(`must be ${s.max} characters or fewer`) : v;
    }
    case 'int': {
      if (blank(raw)) return null;
      const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
      if (!Number.isInteger(n)) return say('must be a whole number');
      return n < s.min || n > s.max ? say(`must be between ${s.min} and ${s.max}`) : n;
    }
    case 'date':
      if (blank(raw)) return null;
      if (typeof raw !== 'string' || !DAY.test(raw.trim()) || Number.isNaN(Date.parse(raw.trim()))) return say('must be a date (YYYY-MM-DD)');
      return raw.trim();
    case 'money': {
      if (blank(raw)) return null;
      const n = Number(String(raw).replace(/[,\s₹]/g, ''));
      if (!Number.isFinite(n) || n < 0) return say('must be an amount of zero or more');
      return Math.round(n * 100);
    }
    case 'bool':
      return raw === true;
    case 'enum':
      if (blank(raw)) return s.required === true ? (s.fallback ?? say('is required')) : null;
      return typeof raw === 'string' && s.options.includes(raw) ? raw : say(`must be one of ${s.options.join(', ')}`);
    case 'scene':
      if (blank(raw)) return null;
      return typeof raw === 'string' && SCENE_KEY.test(raw) ? raw : say('must name a scene of the breakdown');
    case 'https':
      if (blank(raw)) return null;
      if (typeof raw !== 'string' || !/^https:\/\/\S+$/.test(raw.trim())) return say('must be an https:// link');
      return raw.trim().length > s.max ? say(`must be ${s.max} characters or fewer`) : raw.trim();
    case 'email':
      if (blank(raw)) return null;
      return typeof raw === 'string' && EMAIL.test(raw.trim()) && raw.trim().length <= 200 ? raw.trim() : say('must be an email address');
    case 'file': {
      if (blank(raw)) return null;
      if (typeof raw !== 'string' || !UUID.test(raw)) return say('must be an uploaded file');
      const [row] = await tx<{ kind: string }[]>`select kind from org_files where id = ${raw}::uuid`;
      if (row === undefined) return say('names a file that is not in this studio');
      return row.kind === s.fileKind ? raw : say(`must be a ${s.fileKind} file`);
    }
    case 'character': {
      if (blank(raw)) return null;
      if (typeof raw !== 'string' || !UUID.test(raw)) return say('must name a character');
      const [row] = await tx<{ id: string }[]>`select id from characters where id = ${raw}::uuid and project_id = ${projectId}::uuid`;
      return row === undefined ? say('names a character that is not in this production') : raw;
    }
    case 'percent': {
      if (blank(raw)) return null;
      const n = Number(String(raw).trim());
      return Number.isFinite(n) && n >= 0 && n <= 28 ? n : say('must be a GST rate between 0 and 28');
    }
    case 'sizes': {
      const out: Record<string, number> = {};
      const given = (raw ?? {}) as Record<string, unknown>;
      if (typeof given !== 'object' || Array.isArray(given)) return say('must give pieces per size');
      for (const size of MERCH_SIZES) {
        const v = given[size];
        if (blank(v)) continue;
        const n = Number(String(v).trim());
        if (!Number.isInteger(n) || n < 0) say(`for ${size} must be a whole number of pieces`);
        out[size] = n;
      }
      return out;
    }
    case 'textlist': {
      if (blank(raw)) return [];
      const list = Array.isArray(raw) ? raw : String(raw).split(',');
      const items = list.map((x) => String(x).trim()).filter((x) => x !== '');
      if (items.length > s.items) return say(`can hold up to ${s.items} names`);
      if (items.some((x) => x.length > s.max)) return say(`names must be ${s.max} characters or fewer`);
      return items;
    }
  }
}

/** One column value back to the screen's shape. */
function toKept(f: Field, v: unknown): unknown {
  switch (f.spec.kind) {
    case 'money': return v === null || v === undefined ? '' : String(Number(v) / 100);
    case 'int': case 'percent': return v === null || v === undefined ? '' : String(Number(v));
    case 'bool': return v === true;
    case 'date': return v === null || v === undefined ? '' : (v instanceof Date ? isoDay(v) : String(v).slice(0, 10));
    case 'sizes': {
      const got = (v ?? {}) as Record<string, number>;
      return Object.fromEntries(MERCH_SIZES.map((size) => [size, got[size] === undefined ? '' : String(got[size])]));
    }
    case 'textlist': return Array.isArray(v) ? v : [];
    case 'enum':
      return v ?? '';
    default: return v ?? '';
  }
}

function isoDay(d: Date): string {
  // postgres.js reads a `date` as UTC midnight; its UTC parts are the day that was stored, in any time zone.
  return d.toISOString().slice(0, 10);
}

async function readProject(tx: OrgTx, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const [row] = await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid`;
  return row !== undefined;
}

async function hasParsedScript(tx: OrgTx, projectId: string): Promise<boolean> {
  const [row] = await tx<{ n: number }[]>`
    select count(*)::int as n from scripts where project_id = ${projectId}::uuid and status in ('analyzing','ready')`;
  return (row?.n ?? 0) > 0;
}

/* ── lists ─────────────────────────────────────────────────────────────── */

async function readList(tx: OrgTx, projectId: string, collection: string): Promise<Record<string, unknown>[]> {
  const spec = LISTS[collection] as ListSpec;
  const rows = await tx.unsafe<Record<string, unknown>[]>(
    `select * from ${spec.table} where project_id = $1 order by position, created_at, id`, [projectId]);
  let managers = new Map<string, string>();
  let kyc = new Map<string, string[]>();
  if (collection === 'team') {
    managers = new Map(rows.map((r) => [r['id'] as string, r['client_id'] as string]));
    const docs = await tx<{ member_id: string; kind: string }[]>`
      select d.member_id, d.kind from team_member_documents d join project_team_members m on m.id = d.member_id
      where m.project_id = ${projectId}::uuid order by d.kind`;
    for (const d of docs) kyc.set(d.member_id, [...(kyc.get(d.member_id) ?? []), d.kind]);
  }
  return rows.map((r) => {
    const out: Record<string, unknown> = { id: r['client_id'] };
    for (const f of spec.fields) out[f.key] = toKept(f, r[f.column]);
    if (collection === 'team') {
      out['reportsToId'] = r['reports_to'] === null ? '' : (managers.get(r['reports_to'] as string) ?? '');
      out['kyc'] = kyc.get(r['id'] as string) ?? [];
    }
    out['createdBy'] = r['created_by'];
    out['createdAt'] = new Date(r['created_at'] as string).toISOString();
    return out;
  });
}

interface Prepared { clientId: string; values: Record<string, unknown>; reportsTo?: string }

async function prepare(tx: OrgTx, projectId: string, spec: ListSpec, item: KeptItem, collection: string): Promise<Prepared> {
  const values: Record<string, unknown> = {};
  for (const f of spec.fields) values[f.column] = await toColumn(tx, projectId, f, item[f.key]);
  const prepared: Prepared = { clientId: item.id, values };
  if (collection === 'team') prepared.reportsTo = typeof item['reportsToId'] === 'string' ? item['reportsToId'] : '';
  return prepared;
}

/** Upsert one row by (org, client_id); a client id that already belongs to another production is refused. */
async function upsert(tx: OrgTx, m: Membership, projectId: string, table: string, p: Prepared, position: number): Promise<'inserted' | 'updated'> {
  const row = { ...p.values, org_id: m.orgId, project_id: projectId, client_id: p.clientId, position, created_by: m.userId };
  const cols = Object.keys(row);
  const update = cols.filter((c) => !['org_id', 'project_id', 'client_id', 'created_by'].includes(c));
  const set = [...update.map((c) => `"${c}" = excluded."${c}"`), 'updated_at = now()'].join(', ');
  const params = cols.map((c) => {
    const v = (row as Record<string, unknown>)[c];
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : v;
  });
  const placeholders = cols.map((c, i) => (c === 'sizes' ? `$${i + 1}::text::jsonb` : c === 'characters' ? `$${i + 1}::text[]` : `$${i + 1}`)).join(', ');
  const got = await tx.unsafe<{ inserted: boolean }[]>(
    `insert into ${table} (${cols.map((c) => `"${c}"`).join(', ')}) values (${placeholders})
     on conflict (org_id, client_id) do update set ${set} where ${table}.project_id = excluded.project_id
     returning (xmax = 0) as inserted`, params as never[]);
  if (got.length === 0) throw new Refused(`item ${p.clientId} belongs to another production`);
  return got[0]?.inserted === true ? 'inserted' : 'updated';
}

/** Files a row owned, deleted with it (A.7): only those no other row still names. */
async function dropFiles(tx: OrgTx, storage: Storage, fileIds: string[]): Promise<void> {
  for (const id of fileIds) {
    const [f] = await tx<{ storage_key: string }[]>`delete from org_files where id = ${id}::uuid returning storage_key`;
    if (f === undefined) continue;
    const [others] = await tx<{ n: number }[]>`select count(*)::int as n from org_files where storage_key = ${f.storage_key}`;
    if ((others?.n ?? 0) === 0) await storage.delete(f.storage_key);
  }
}

async function removeRows(tx: OrgTx, storage: Storage, projectId: string, spec: ListSpec, collection: string, removed: string[]): Promise<void> {
  if (removed.length === 0) return;
  const fileColumns = spec.fields.filter((f) => f.spec.kind === 'file').map((f) => f.column);
  const rows = await tx.unsafe<Record<string, unknown>[]>(
    `select * from ${spec.table} where project_id = $1 and client_id = any($2::text[])`, [projectId, removed]);
  const files: string[] = [];
  for (const r of rows) for (const c of fileColumns) if (typeof r[c] === 'string') files.push(r[c] as string);
  if (collection === 'team') {
    const ids = rows.map((r) => r['id'] as string);
    const docs = await tx<{ file_id: string }[]>`select file_id from team_member_documents where member_id = any(${ids}::uuid[])`;
    files.push(...docs.map((d) => d.file_id));
    await tx`delete from team_member_documents where member_id = any(${ids}::uuid[])`;
  }
  await tx.unsafe(`delete from ${spec.table} where project_id = $1 and client_id = any($2::text[])`, [projectId, removed]);
  await dropFiles(tx, storage, files);
}

async function linkManagers(tx: OrgTx, projectId: string, prepared: Prepared[]): Promise<void> {
  for (const p of prepared) {
    if (p.reportsTo === undefined) continue;
    const target = p.reportsTo === '' || p.reportsTo === p.clientId ? null : p.reportsTo;
    await tx`update project_team_members m set reports_to =
               (select id from project_team_members where project_id = ${projectId}::uuid and client_id = ${target})
             where m.project_id = ${projectId}::uuid and m.client_id = ${p.clientId}`;
  }
}

async function saveList(tx: OrgTx, m: Membership, storage: Storage, projectId: string, collection: string, body: unknown): Promise<Record<string, unknown>[]> {
  const spec = LISTS[collection] as ListSpec;
  const b = (body ?? {}) as { items?: unknown; removed?: unknown };
  if (!Array.isArray(b.items)) throw new Refused('items must be a list');
  if (b.items.length > MAX_ITEMS) throw new Refused(`a list holds at most ${MAX_ITEMS} items`);
  const removed = Array.isArray(b.removed) ? b.removed.filter((x): x is string => typeof x === 'string') : [];
  const items = b.items as KeptItem[];
  const ids = new Set<string>();
  for (const item of items) {
    if (item === null || typeof item !== 'object' || typeof item.id !== 'string' || item.id.trim() === '' || item.id.length > 200) {
      throw new Refused('every item needs the id it was made with');
    }
    if (ids.has(item.id)) throw new Refused(`item ${item.id} appears twice`);
    ids.add(item.id);
  }
  if (spec.plannedOnly === true && await hasParsedScript(tx, projectId)) {
    const existing = await tx<{ client_id: string }[]>`select client_id from planned_scenes where project_id = ${projectId}::uuid`;
    const known = new Set(existing.map((r) => r.client_id));
    if (items.some((i) => !known.has(i.id))) {
      throw new Refused('this production has a parsed script — its scenes come from the script, so new planned scenes cannot be added');
    }
  }
  const prepared: Prepared[] = [];
  for (const item of items) {
    try {
      prepared.push(await prepare(tx, projectId, spec, item, collection));
    } catch (error) {
      if (error instanceof Refused) throw new Refused(`${item.id}: ${error.message}`);
      throw error;
    }
  }
  await removeRows(tx, storage, projectId, spec, collection, removed.filter((r) => !ids.has(r)));
  for (const [i, p] of prepared.entries()) await upsert(tx, m, projectId, spec.table, p, i);
  if (collection === 'team') await linkManagers(tx, projectId, prepared);
  return readList(tx, projectId, collection);
}

/* ── details ───────────────────────────────────────────────────────────── */

async function readDetails(tx: OrgTx, projectId: string): Promise<Record<string, unknown>> {
  const [row] = await tx<Record<string, unknown>[]>`select * from project_details where project_id = ${projectId}::uuid`;
  const out: Record<string, unknown> = {};
  if (row === undefined) return out;
  for (const f of DETAILS) {
    const v = toKept(f, row[f.column]);
    if (v !== '' && v !== false) out[f.key] = v;
  }
  return out;
}

async function saveDetails(tx: OrgTx, m: Membership, projectId: string, body: unknown): Promise<Record<string, unknown>> {
  const b = (body ?? {}) as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  for (const f of DETAILS) values[f.column] = await toColumn(tx, projectId, f, b[f.key]);
  if (values['shoot_start'] !== null && values['shoot_end'] !== null && String(values['shoot_end']) < String(values['shoot_start'])) {
    throw new Refused('shootEnd cannot be before shootStart');
  }
  const row = { ...values, org_id: m.orgId, project_id: projectId, created_by: m.userId };
  const cols = Object.keys(row);
  const set = cols.filter((c) => !['org_id', 'project_id', 'created_by'].includes(c)).map((c) => `"${c}" = excluded."${c}"`).join(', ');
  await tx.unsafe(
    `insert into project_details (${cols.map((c) => `"${c}"`).join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})
     on conflict (project_id) do update set ${set}, updated_at = now()`, cols.map((c) => row[c as keyof typeof row]) as never[]);
  return readDetails(tx, projectId);
}

/* ── the proposal ──────────────────────────────────────────────────────── */

async function readProposal(tx: OrgTx, projectId: string): Promise<Record<string, unknown> | null> {
  const [p] = await tx<{ id: string; intro: string | null; sections_off: string[]; status: string; sent_at: Date | null }[]>`
    select id, intro, sections_off, status, sent_at from proposals where project_id = ${projectId}::uuid`;
  if (p === undefined) return null;
  const steps = await tx<{ client_id: string; when_text: string | null; what: string | null; detail: string | null }[]>`
    select client_id, when_text, what, detail from proposal_timeline_steps where proposal_id = ${p.id}::uuid order by position, created_at, id`;
  const refs = await tx<{ moodboard_image_id: string }[]>`
    select moodboard_image_id from proposal_refs where proposal_id = ${p.id}::uuid order by position, id`;
  return {
    off: p.sections_off, intro: p.intro ?? '', refs: refs.map((r) => r.moodboard_image_id),
    timeline: steps.map((s) => ({ id: s.client_id, when: s.when_text ?? '', what: s.what ?? '', detail: s.detail ?? '' })),
    sentOn: p.sent_at === null ? '' : new Date(p.sent_at).toISOString().slice(0, 10),
    status: p.status,
  };
}

async function saveProposal(tx: OrgTx, m: Membership, projectId: string, body: unknown): Promise<Record<string, unknown> | null> {
  const b = (body ?? {}) as { off?: unknown; intro?: unknown; refs?: unknown; timeline?: unknown; sentOn?: unknown };
  const off = Array.isArray(b.off) ? b.off.filter((x): x is string => typeof x === 'string') : [];
  if (off.some((k) => !(PROPOSAL_SECTIONS as readonly string[]).includes(k))) throw new Refused(`off may name only ${PROPOSAL_SECTIONS.join(', ')}`);
  const intro = await toColumn(tx, projectId, t('intro', 'intro', 8000), b.intro);
  const sentOn = await toColumn(tx, projectId, { key: 'sentOn', column: 'sent_at', spec: { kind: 'date' } }, b.sentOn);
  const refs = Array.isArray(b.refs) ? b.refs : [];
  if (refs.some((r) => typeof r !== 'string' || !UUID.test(r))) throw new Refused('refs must be moodboard image ids');
  const timeline = Array.isArray(b.timeline) ? b.timeline as Record<string, unknown>[] : [];

  const [existing] = await tx<{ id: string; status: string }[]>`select id, status from proposals where project_id = ${projectId}::uuid`;
  const status = sentOn === null ? 'draft' : 'sent';
  const [p] = existing === undefined
    ? await tx<{ id: string }[]>`
        insert into proposals (org_id, project_id, intro, sections_off, status, sent_at, created_by)
        values (${m.orgId}, ${projectId}::uuid, ${intro as string | null}, ${off}, ${status}, ${sentOn as string | null}, ${m.userId}) returning id`
    : await tx<{ id: string }[]>`
        update proposals set intro = ${intro as string | null}, sections_off = ${off}, updated_at = now(),
          status = case when status in ('accepted','declined') then status else ${status} end,
          sent_at = case when status in ('accepted','declined') then sent_at else ${sentOn as string | null}::timestamptz end
        where id = ${existing.id}::uuid returning id`;
  const id = p?.id ?? '';

  const keepIds: string[] = [];
  for (const [i, step] of timeline.entries()) {
    const cid = typeof step['id'] === 'string' ? step['id'] : '';
    if (cid.trim() === '') throw new Refused('every timeline step needs the id it was made with');
    keepIds.push(cid);
    const when = await toColumn(tx, projectId, t('when', 'when_text', 120), step['when']);
    const what = await toColumn(tx, projectId, t('what', 'what', 200), step['what']);
    const detail = await toColumn(tx, projectId, t('detail', 'detail', 1000), step['detail']);
    await tx`insert into proposal_timeline_steps (org_id, proposal_id, client_id, position, when_text, what, detail, created_by)
             values (${m.orgId}, ${id}::uuid, ${cid}, ${i}, ${when as string | null}, ${what as string | null}, ${detail as string | null}, ${m.userId})
             on conflict (org_id, client_id) do update set position = excluded.position, when_text = excluded.when_text,
               what = excluded.what, detail = excluded.detail, updated_at = now()
             where proposal_timeline_steps.proposal_id = excluded.proposal_id`;
  }
  await tx`delete from proposal_timeline_steps where proposal_id = ${id}::uuid and not (client_id = any(${keepIds}::text[]))`;

  // A reference already picked stays even after its picture left the board, so the screen can say so;
  // only a NEW reference must be a picture on this production's boards.
  const already = new Set((await tx<{ moodboard_image_id: string }[]>`
    select moodboard_image_id from proposal_refs where proposal_id = ${id}::uuid`).map((r) => r.moodboard_image_id));
  await tx`delete from proposal_refs where proposal_id = ${id}::uuid`;
  for (const [i, ref] of (refs as string[]).entries()) {
    const [img] = already.has(ref) ? [{ id: ref }] : await tx<{ id: string }[]>`
      select i.id from moodboard_images i join moodboards b on b.id = i.moodboard_id
      where i.id = ${ref}::uuid and b.project_id = ${projectId}::uuid`;
    if (img === undefined) throw new Refused(`refs: ${ref} is not a picture on this production's boards`);
    await tx`insert into proposal_refs (org_id, proposal_id, moodboard_image_id, position, created_by)
             values (${m.orgId}, ${id}::uuid, ${ref}::uuid, ${i}, ${m.userId}) on conflict do nothing`;
  }

  // A send is remembered as it was sent, once.
  if (status === 'sent' && existing?.status !== 'sent') {
    const snapshot = await readProposal(tx, projectId);
    await tx`insert into proposal_versions (org_id, proposal_id, snapshot, sent_at, created_by)
             values (${m.orgId}, ${id}::uuid, ${JSON.stringify(snapshot)}::text::jsonb, ${sentOn as string}::timestamptz, ${m.userId})`;
  }
  return readProposal(tx, projectId);
}

/* ── importers (2d) ────────────────────────────────────────────────────── */

async function importList(ctx: ImportContext, collection: string, items: KeptItem[]): Promise<ImportResult> {
  const spec = LISTS[collection] as ListSpec;
  const projectId = ctx.projectId ?? '';
  const result: ImportResult = { imported: 0, alreadyThere: 0, refused: [] };
  const [{ n: start } = { n: 0 }] = await ctx.tx.unsafe<{ n: number }[]>(
    `select count(*)::int as n from ${spec.table} where project_id = $1`, [projectId]);
  const prepared: Prepared[] = [];
  for (const [i, item] of items.entries()) {
    try {
      const p = await prepare(ctx.tx, projectId, spec, item, collection);
      const [hit] = await ctx.tx.unsafe<{ id: string }[]>(`select id from ${spec.table} where client_id = $1`, [item.id]);
      if (hit !== undefined) { result.alreadyThere += 1; continue; }
      await ctx.tx.savepoint(async (sp) => upsert(sp as unknown as OrgTx, ctx.membership, projectId, spec.table, p, start + i));
      prepared.push(p);
      result.imported += 1;
    } catch (error) {
      const e = error as { code?: string; constraint_name?: string; message?: string };
      result.refused.push({
        clientId: item.id,
        reason: error instanceof Refused ? error.message : e.constraint_name !== undefined ? `refused by ${e.constraint_name}` : (e.message ?? 'it could not be stored'),
      });
    }
  }
  if (collection === 'team') await linkManagers(ctx.tx, projectId, prepared);
  return result;
}

const IMPORT_NAMES: Record<string, string> = {
  team: 'team', locations: 'locations', songs: 'songs', 'merch-plan': 'merch-plan',
  'brand-deals': 'brand-deals', glossary: 'glossary',
};

let importersRegistered = false;
function registerRecordImporters(): void {
  if (importersRegistered) return;
  importersRegistered = true;
  for (const [importName, collection] of Object.entries(IMPORT_NAMES)) {
    registerImporter(importName, { scope: 'project', run: (ctx, items) => importList(ctx, collection, items) });
  }
  registerImporter('details', {
    scope: 'project',
    async run(ctx, items) {
      const doc = items[0];
      if (doc === undefined) return { imported: 0, alreadyThere: 0, refused: [] };
      const [hit] = await ctx.tx`select id from project_details where project_id = ${ctx.projectId}::uuid`;
      if (hit !== undefined) return { imported: 0, alreadyThere: 1, refused: [] };
      try {
        await ctx.tx.savepoint(async (sp) => saveDetails(sp as unknown as OrgTx, ctx.membership, ctx.projectId ?? '', doc));
        return { imported: 1, alreadyThere: 0, refused: [] };
      } catch (error) {
        return { imported: 0, alreadyThere: 0, refused: [{ clientId: doc.id, reason: (error as Error).message }] };
      }
    },
  });
  registerImporter('proposal', {
    scope: 'project',
    async run(ctx, items) {
      const doc = items[0];
      if (doc === undefined) return { imported: 0, alreadyThere: 0, refused: [] };
      const [hit] = await ctx.tx`select id from proposals where project_id = ${ctx.projectId}::uuid`;
      if (hit !== undefined) return { imported: 0, alreadyThere: 1, refused: [] };
      try {
        await ctx.tx.savepoint(async (sp) => saveProposal(sp as unknown as OrgTx, ctx.membership, ctx.projectId ?? '', doc));
        return { imported: 1, alreadyThere: 0, refused: [] };
      } catch (error) {
        return { imported: 0, alreadyThere: 0, refused: [{ clientId: doc.id, reason: (error as Error).message }] };
      }
    },
  });
}

/* ── routes ────────────────────────────────────────────────────────────── */

const KYC_KINDS = ['aadhaar', 'gst', 'other'] as const;

export function registerProductionRecords(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  registerRecordImporters();

  app.get('/v1/projects/:id/records/:collection', orgRoute(async ({ tx, request, reply }) => {
    const { id, collection } = request.params as { id: string; collection: string };
    if (!(await readProject(tx, id))) return reply.code(404).send({ error: 'production not found' });
    if (collection === 'details') return readDetails(tx, id);
    if (collection === 'proposal') return { proposal: await readProposal(tx, id) };
    if (LISTS[collection] === undefined) return reply.code(404).send({ error: `no records called ${collection}` });
    const items = await readList(tx, id, collection);
    return { items, ...(collection === 'planned-scenes' ? { locked: await hasParsedScript(tx, id) } : {}) };
  }));

  app.put('/v1/projects/:id/records/:collection', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, collection } = request.params as { id: string; collection: string };
    if (!(await readProject(tx, id))) return reply.code(404).send({ error: 'production not found' });
    if (collection !== 'details' && collection !== 'proposal' && LISTS[collection] === undefined) {
      return reply.code(404).send({ error: `no records called ${collection}` });
    }
    try {
      // In a savepoint: a refused write rolls back only itself, so the answer can be a 400, not a failed commit.
      return await tx.savepoint(async (sp) => {
        const stx = sp as unknown as OrgTx;
        if (collection === 'details') return saveDetails(stx, membership, id, request.body);
        if (collection === 'proposal') return { proposal: await saveProposal(stx, membership, id, request.body) };
        return { items: await saveList(stx, membership, storage, id, collection, request.body) };
      });
    } catch (error) {
      if (error instanceof Refused) {
        const locked = error.message.includes('has a parsed script');
        return reply.code(locked ? 409 : 400).send({ error: error.message });
      }
      const e = error as { code?: string; constraint_name?: string };
      if (e.code === '23505' && e.constraint_name === 'project_terms_word_once') return reply.code(409).send({ error: 'that word is already in this production’s glossary' });
      if (e.code === '23514' && e.constraint_name === 'project_team_members_no_cycle') {
        return reply.code(400).send({ error: 'a team member cannot report to someone who reports to them' });
      }
      throw error;
    }
  }));

  /* KYC documents (D12): optional, with consent; files open only for owners and admins. */
  app.post('/v1/projects/:id/team/:memberId/documents', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, memberId } = request.params as { id: string; memberId: string };
    if (!(await readProject(tx, id))) return reply.code(404).send({ error: 'production not found' });
    const b = (request.body ?? {}) as { kind?: unknown; fileId?: unknown; consent?: unknown };
    if (typeof b.kind !== 'string' || !(KYC_KINDS as readonly string[]).includes(b.kind)) return reply.code(400).send({ error: `kind must be one of ${KYC_KINDS.join(', ')}` });
    if (b.consent !== true) return reply.code(400).send({ error: 'tick that this person agreed to share this document with the production' });
    if (typeof b.fileId !== 'string' || !UUID.test(b.fileId)) return reply.code(400).send({ error: 'fileId must be an uploaded file' });
    const [member] = await tx<{ id: string }[]>`select id from project_team_members where project_id = ${id}::uuid and client_id = ${memberId}`;
    if (member === undefined) return reply.code(404).send({ error: 'team member not found' });
    const [file] = await tx<{ kind: string }[]>`select kind from org_files where id = ${b.fileId}::uuid`;
    if (file === undefined) return reply.code(404).send({ error: 'file not found' });
    if (file.kind !== 'kyc') return reply.code(400).send({ error: 'an identity document must be uploaded as a KYC file' });
    const [old] = await tx<{ file_id: string }[]>`delete from team_member_documents where member_id = ${member.id}::uuid and kind = ${b.kind} returning file_id`;
    await tx`insert into team_member_documents (org_id, member_id, kind, file_id, consent_at, created_by)
             values (${membership.orgId}, ${member.id}::uuid, ${b.kind}, ${b.fileId}::uuid, now(), ${membership.userId})`;
    if (old !== undefined && old.file_id !== b.fileId) await dropFiles(tx, storage, [old.file_id]);
    return reply.code(201).send({ kind: b.kind });
  }));

  app.get('/v1/projects/:id/team/:memberId/documents', orgRoute(async ({ tx, request, reply }) => {
    const { id, memberId } = request.params as { id: string; memberId: string };
    if (!(await readProject(tx, id))) return reply.code(404).send({ error: 'production not found' });
    const rows = await tx<{ kind: string; file_id: string; consent_at: Date; created_by: string; created_at: Date }[]>`
      select d.kind, d.file_id, d.consent_at, d.created_by, d.created_at from team_member_documents d
      join project_team_members m on m.id = d.member_id where m.project_id = ${id}::uuid and m.client_id = ${memberId} order by d.kind`;
    return { documents: rows.map((r) => ({ kind: r.kind, fileId: r.file_id, consentAt: new Date(r.consent_at).toISOString(), createdBy: r.created_by, createdAt: new Date(r.created_at).toISOString() })) };
  }));

  app.delete('/v1/projects/:id/team/:memberId/documents/:kind', orgRoute(async ({ tx, request, reply }) => {
    const { id, memberId, kind } = request.params as { id: string; memberId: string; kind: string };
    if (!(await readProject(tx, id))) return reply.code(404).send({ error: 'production not found' });
    const [doc] = await tx<{ file_id: string }[]>`
      delete from team_member_documents d using project_team_members m
      where m.id = d.member_id and m.project_id = ${id}::uuid and m.client_id = ${memberId} and d.kind = ${kind}
      returning d.file_id`;
    if (doc === undefined) return reply.code(404).send({ error: 'document not found' });
    await dropFiles(tx, storage, [doc.file_id]);
    return reply.code(204).send(undefined);
  }));
}
