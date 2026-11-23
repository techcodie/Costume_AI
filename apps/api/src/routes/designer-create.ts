/**
 * DESIGNER HOME'S CREATE SECTION (prototype parity, Prompt 7), on 0106.
 *
 *   - reference images for an actor or a personal client (`m2m` library items)
 *   - styling saves: a 2D preview's image, garment shape and how it was laid on
 *   - a person's measurement sheet, read across productions, and shared with a
 *     workshop as a link on its Measurement Guide
 *   - tech packs: a request to make chosen designs, with a status flow
 *
 * Moodboards, measurements and the people themselves are read and written
 * through the routes that already own them; nothing here duplicates them.
 *
 * ── SENDING A TECH PACK TELLS SOMEBODY ──
 *
 * preview36 (8711–8775): "send a Tech Pack request to Admin". Sending — on
 * create, or a draft's own Send — writes a bell notification for the person
 * the pack is assigned to; with nobody assigned, for the studio's owners and
 * admins (the design's "Admin"). The response names exactly the people a row
 * was written for (`told`), so the screen's confirmation can say who was told,
 * and says so when that is nobody. "Needs you" lists the pack for the same
 * people until it is put in review (routes/needs-me.ts, `techpacks`).
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { EventBus } from '../events.js';
import { UUID, readFields, registerLibrary, unknownFields, type Field, type LibrarySpec } from '../library.js';
import { paletteFor } from '../images/palette.js';
import { notifyUsers } from '../notify.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const GARMENTS = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag'] as const;
const PRIORITIES = ['standard', 'priority', 'urgent'] as const;
/** The status flow. A pack goes forward one step, or back from review to sent. */
const NEXT: Record<string, readonly string[]> = { draft: ['sent'], sent: ['in_review'], in_review: ['done', 'sent'], done: [] };

const REF_FIELDS: readonly Field[] = [
  { key: 'title', column: 'title', kind: 'text', max: 120, required: true },
  { key: 'note', column: 'note', kind: 'text', max: 1000 },
];

export const ACTOR_REFS: LibrarySpec = {
  table: 'library_items', noun: 'reference image',
  owner: { table: 'performers', column: 'performer_id', noun: 'actor' },
  listPath: '/v1/performers/:id/references', fixed: { column: 'library', value: 'm2m' },
  fields: REF_FIELDS, order: 't.created_at desc, t.id desc', image: true, hasUpdatedAt: true,
  check: (_v, hasImage) => (hasImage ? null : 'a reference needs an image'),
};

export const CLIENT_REFS: LibrarySpec = {
  ...ACTOR_REFS,
  owner: { table: 'personal_clients', column: 'personal_client_id', noun: 'client' },
  listPath: '/v1/personal-clients/:id/references',
};

/** Deleted through the shared /v1/library-items/:id, whose fields cannot break the styling CHECK. */
export const STYLING: LibrarySpec = {
  table: 'library_items', noun: 'styling save', listPath: '/v1/styling',
  fixed: { column: 'library', value: 'styling' }, image: true, hasUpdatedAt: true, order: 't.created_at desc, t.id desc',
  fields: [
    { key: 'title', column: 'title', kind: 'text', max: 120, required: true },
    { key: 'stylingMode', column: 'styling_mode', kind: 'enum', options: ['tryon', 'print'], required: true },
    { key: 'garment', column: 'garment', kind: 'enum', options: GARMENTS, required: true },
    { key: 'colourHex', column: 'colour_hex', kind: 'hex' },
    { key: 'opacityPct', column: 'opacity_pct', kind: 'int', min: 5, max: 100 },
    { key: 'note', column: 'note', kind: 'text', max: 1000 },
  ],
  check: (v, hasImage) => {
    if (!hasImage) return 'a styling save needs its image';
    const tryon = v.get('styling_mode') === 'tryon';
    const colour = v.get('colour_hex') ?? null;
    const opacity = v.get('opacity_pct') ?? null;
    if (tryon && (colour === null || opacity === null)) return 'a try-on needs colourHex and opacityPct';
    if (!tryon && (colour !== null || opacity !== null)) return 'a print is tiled as it is — it takes no colourHex or opacityPct';
    return null;
  },
};

/* ── the measurement sheet ── */

/* 0131's ten numbers ride along (Update 5, Prompt 14b): the designer's sheet
   saves a whole profile from every field the form lists, so a number it did
   not read would go back empty and clear what was stored. */
const SHEET_COLUMNS = `height_cm, weight_kg, body_type, chest_cm, waist_cm, hips_cm, shoulder_width_cm,
  sleeve_length_cm, inseam_cm, neck_cm, arm_length_cm, thigh_cm, head_cm, upper_bust_cm, under_bust_cm,
  bicep_cm, wrist_cm, knee_cm, calf_cm, ankle_cm, back_length_cm, outseam_cm,
  shoe_size, preferred_unit, notes, updated_at`;

interface SheetRow extends Record<string, unknown> { updated_at: Date | string }

function toSheetValues(row: SheetRow | undefined): Record<string, unknown> | null {
  if (row === undefined) return null;
  const n = (k: string): number | null => (row[k] === null ? null : Number(row[k]));
  return {
    heightCm: n('height_cm'), weightKg: n('weight_kg'), bodyType: row['body_type'], chestCm: n('chest_cm'), waistCm: n('waist_cm'),
    hipsCm: n('hips_cm'), shoulderWidthCm: n('shoulder_width_cm'), sleeveLengthCm: n('sleeve_length_cm'), inseamCm: n('inseam_cm'),
    neckCm: n('neck_cm'), armLengthCm: n('arm_length_cm'), thighCm: n('thigh_cm'),
    headCm: n('head_cm'), upperBustCm: n('upper_bust_cm'), underBustCm: n('under_bust_cm'), bicepCm: n('bicep_cm'),
    wristCm: n('wrist_cm'), kneeCm: n('knee_cm'), calfCm: n('calf_cm'), ankleCm: n('ankle_cm'),
    backLengthCm: n('back_length_cm'), outseamCm: n('outseam_cm'),
    shoeSize: row['shoe_size'],
    preferredUnit: row['preferred_unit'], notes: row['notes'],
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

type Person = { kind: 'character' | 'performer'; id: string };

function personOf(query: Record<string, unknown>): Person | string {
  const c = query['character'];
  const p = query['performer'];
  if ((c === undefined) === (p === undefined)) return 'name one person: character or performer';
  const id = (c ?? p) as unknown;
  if (typeof id !== 'string' || !UUID.test(id)) return 'the person id must be a uuid';
  return { kind: c !== undefined ? 'character' : 'performer', id: id.toLowerCase() };
}

/** A person's sheet, from any production — the sheet is about the person, not the session's production. */
async function readSheet(tx: OrgTx, person: Person): Promise<Record<string, unknown> | null> {
  if (person.kind === 'character') {
    const [c] = await tx<{ name: string; project_title: string }[]>`
      select c.canonical_name as name, p.title as project_title from characters c join projects p on p.id = c.project_id
      where c.id = ${person.id}::uuid`;
    if (c === undefined) return null;
    const [m] = await tx.unsafe<SheetRow[]>(`select ${SHEET_COLUMNS} from character_measurements where character_id = $1::uuid`, [person.id]);
    return { kind: 'character', id: person.id, name: c.name, context: c.project_title, measurements: toSheetValues(m) };
  }
  const [p] = await tx<{ name: string }[]>`select name from performers where id = ${person.id}::uuid`;
  if (p === undefined) return null;
  const [m] = await tx.unsafe<SheetRow[]>(`select ${SHEET_COLUMNS} from performer_measurements where performer_id = $1::uuid`, [person.id]);
  return { kind: 'performer', id: person.id, name: p.name, context: 'Actor', measurements: toSheetValues(m) };
}

/** The path of a person's sheet. Derived here and only here; the CHECK on vendor_documents.app_path matches it. */
export function sheetPath(person: Person): string {
  return `/designer/measurements/sheet?${person.kind}=${person.id}`;
}

/* ── tech packs ── */

async function readPacks(tx: OrgTx, storage: Storage, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const packs = await tx.unsafe<Record<string, unknown>[]>(`
    select t.id, t.project_id, t.title, t.category, t.quantity, t.fabric_spec, t.target_on::text, t.notes, t.priority, t.status,
           t.assigned_to, coalesce(nullif(btrim(a.display_name), ''), a.email) as assigned_name,
           t.character_id, c.canonical_name as character_name, t.sent_at, t.created_at, t.updated_at,
           coalesce(nullif(btrim(u.display_name), ''), u.email) as created_by
    from tech_packs t
    left join users a on a.id = t.assigned_to
    left join characters c on c.id = t.character_id
    join users u on u.id = t.created_by
    where ${where} order by t.created_at desc, t.id desc`, params as never[]);
  if (packs.length === 0) return [];
  const items = await tx<{
    id: string; tech_pack_id: string; moodboard_image_id: string | null; library_item_id: string | null;
    image_key: string | null; title: string | null; board_name: string | null;
  }[]>`
    select i.id, i.tech_pack_id, i.moodboard_image_id, i.library_item_id,
           coalesce(mi.storage_key, li.storage_key) as image_key, li.title, mb.name as board_name
    from tech_pack_items i
    left join moodboard_images mi on mi.id = i.moodboard_image_id
    left join moodboards mb on mb.id = mi.moodboard_id
    left join library_items li on li.id = i.library_item_id
    where i.tech_pack_id = any(${packs.map((p) => p['id'] as string)}::uuid[])
    order by i.sort asc, i.created_at asc, i.id asc`;
  const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));
  return packs.map((p) => ({
    id: p['id'], projectId: p['project_id'], title: p['title'], category: p['category'], quantity: p['quantity'],
    fabricSpec: p['fabric_spec'], targetOn: p['target_on'], notes: p['notes'], priority: p['priority'], status: p['status'],
    assignedTo: p['assigned_to'], assignedName: p['assigned_name'], characterId: p['character_id'], characterName: p['character_name'],
    sentAt: iso(p['sent_at']), createdAt: iso(p['created_at']), updatedAt: iso(p['updated_at']), createdBy: p['created_by'],
    items: items.filter((i) => i.tech_pack_id === p['id']).map((i) => ({
      id: i.id, moodboardImageId: i.moodboard_image_id, libraryItemId: i.library_item_id,
      label: i.title ?? (i.board_name === null ? 'Moodboard image' : `From ${i.board_name}`),
      imageUrl: i.image_key === null ? null : storage.presignDownload(i.image_key).url,
    })),
  }));
}

const PACK_FIELDS: readonly Field[] = [
  { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
  { key: 'category', column: 'category', kind: 'text', max: 80 },
  { key: 'quantity', column: 'quantity', kind: 'int', min: 1, max: 100000 },
  { key: 'fabricSpec', column: 'fabric_spec', kind: 'text', max: 500 },
  { key: 'targetOn', column: 'target_on', kind: 'date' },
  { key: 'notes', column: 'notes', kind: 'text', max: 4000 },
  { key: 'priority', column: 'priority', kind: 'enum', options: PRIORITIES },
  { key: 'assignedTo', column: 'assigned_to', kind: 'ref', table: 'users', noun: 'member' },
  { key: 'characterId', column: 'character_id', kind: 'ref', table: 'characters', noun: 'character' },
];

/** Assigned to a member of THIS org (a users row alone says nothing about membership), and a character of this production. */
async function refsOk(tx: OrgTx, values: ReadonlyMap<string, unknown>, projectId: string): Promise<string | null> {
  const member = values.get('assigned_to');
  if (typeof member === 'string') {
    const [m] = await tx<{ user_id: string }[]>`select user_id from memberships where user_id = ${member}::uuid`;
    if (m === undefined) return 'that person is not a member of this organisation';
  }
  const character = values.get('character_id');
  if (typeof character === 'string') {
    const [c] = await tx<{ id: string }[]>`select id from characters where id = ${character}::uuid and project_id = ${projectId}::uuid`;
    if (c === undefined) return 'character not found in this production';
  }
  return null;
}

/** Who a send reached: the assignee, or the studio's owners and admins when nobody is assigned. */
export interface Told { audience: 'assignee' | 'admins'; people: { id: string; name: string }[] }

export interface TellOptions { events: EventBus | null; publicUrl: string }

const PRIORITY_WORD: Record<string, string> = { priority: 'priority', urgent: 'urgent' };

/**
 * Write the bell notification for a pack that has just been sent, and say who
 * it reached. The sender is never told about their own send (notifyUsers
 * leaves them out), so a pack assigned to its sender reaches nobody — and the
 * answer says so rather than claiming a delivery. A disabled owner or admin is
 * not told; an assignee was checked to be a member when they were assigned.
 */
async function tellSent(
  tx: OrgTx, m: Membership, options: TellOptions,
  pack: { id: string; title: string; assignedTo: string | null; priority: string },
): Promise<Told> {
  const audience = pack.assignedTo === null ? 'admins' : 'assignee';
  const people = pack.assignedTo === null
    ? await tx<{ id: string; name: string }[]>`
        select u.id, coalesce(nullif(btrim(u.display_name), ''), u.email) as name
        from memberships ms join users u on u.id = ms.user_id
        where ms.role in ('owner', 'admin') and ms.user_id <> ${m.userId}::uuid and not app.user_disabled(ms.user_id)
        order by lower(coalesce(nullif(btrim(u.display_name), ''), u.email)), u.id`
    : await tx<{ id: string; name: string }[]>`
        select u.id, coalesce(nullif(btrim(u.display_name), ''), u.email) as name
        from users u where u.id = ${pack.assignedTo}::uuid and u.id <> ${m.userId}::uuid`;
  const [me] = await tx<{ name: string }[]>`
    select coalesce(nullif(btrim(display_name), ''), email) as name from users where id = ${m.userId}::uuid`;
  const urgency = PRIORITY_WORD[pack.priority];
  await notifyUsers(tx, m, options.events, options.publicUrl, people.map((p) => p.id), {
    kind: 'tech-pack',
    title: audience === 'assignee' ? `Tech pack for you: ${pack.title}` : `Tech pack for the studio: ${pack.title}`,
    body: `${me?.name ?? 'A teammate'} sent it${urgency === undefined ? '' : ` (${urgency})`}.`,
    link: `/designer/tech-packs/${pack.id}/print`,
  });
  return { audience, people };
}

type ItemRef = { moodboardImageId: string } | { libraryItemId: string };

function readItemRef(raw: unknown): ItemRef | string {
  if (raw === null || typeof raw !== 'object') return 'an item must be an object';
  const r = raw as Record<string, unknown>;
  const extra = unknownFields(r, ['moodboardImageId', 'libraryItemId']);
  if (extra.length > 0) return `unknown field(s) on an item: ${extra.join(', ')}`;
  const img = r['moodboardImageId'];
  const lib = r['libraryItemId'];
  if ((img === undefined) === (lib === undefined)) return 'an item is a moodboardImageId or a libraryItemId — one of them';
  const id = img ?? lib;
  if (typeof id !== 'string' || !UUID.test(id)) return 'an item id must be a uuid';
  return img !== undefined ? { moodboardImageId: id } : { libraryItemId: id };
}

/** A moodboard image of THIS production, or a library item of this org. Read through RLS. */
async function addItem(tx: OrgTx, orgId: string, userId: string, packId: string, projectId: string, ref: ItemRef, sort: number): Promise<string | null> {
  if ('moodboardImageId' in ref) {
    const [i] = await tx<{ id: string }[]>`
      select mi.id from moodboard_images mi join moodboards b on b.id = mi.moodboard_id
      where mi.id = ${ref.moodboardImageId}::uuid and b.project_id = ${projectId}::uuid`;
    if (i === undefined) return 'moodboard image not found in this production';
  } else {
    const [l] = await tx<{ id: string }[]>`select id from library_items where id = ${ref.libraryItemId}::uuid and storage_key is not null`;
    if (l === undefined) return 'library item not found, or it has no image';
  }
  await tx`
    insert into tech_pack_items (org_id, tech_pack_id, moodboard_image_id, library_item_id, sort, created_by)
    values (${orgId}::uuid, ${packId}::uuid, ${'moodboardImageId' in ref ? ref.moodboardImageId : null},
      ${'libraryItemId' in ref ? ref.libraryItemId : null}, ${sort}, ${userId}::uuid)
    on conflict do nothing`;
  return null;
}

export function registerDesignerCreate(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, tell: TellOptions): void {
  for (const spec of [ACTOR_REFS, CLIENT_REFS, STYLING]) registerLibrary(app, orgRoute, storage, spec);

  /** This production's palette, for the styling preview's swatches. Null when none is set. */
  app.get('/v1/projects/:id/palette', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    return { palette: await paletteFor(tx, { projectId }) };
  }));

  /* ── the measurement sheet, and sharing it ── */

  app.get('/v1/measurement-sheet', orgRoute(async ({ tx, request, reply }) => {
    const person = personOf(request.query as Record<string, unknown>);
    if (typeof person === 'string') return reply.code(400).send({ error: person });
    const sheet = await readSheet(tx, person);
    if (sheet === null) return reply.code(404).send({ error: `${person.kind} not found` });
    return { sheet };
  }));

  app.post('/v1/vendors/:id/documents/measurement-sheet', orgRoute(async ({ tx, membership, request, reply }) => {
    const vendorId = (request.params as { id: string }).id;
    if (!UUID.test(vendorId)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['character', 'performer']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}`, detail: 'The link is derived from the person; it is not sent.' });
    const person = personOf(body);
    if (typeof person === 'string') return reply.code(400).send({ error: person });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const sheet = await readSheet(tx, person);
    if (sheet === null) return reply.code(404).send({ error: `${person.kind} not found` });
    const path = sheetPath(person);
    const [existing] = await tx<{ id: string }[]>`select id from vendor_documents where vendor_id = ${vendorId}::uuid and app_path = ${path}`;
    if (existing !== undefined) return { document: { id: existing.id, appPath: path }, alreadyShared: true };
    const [doc] = await tx<{ id: string }[]>`
      insert into vendor_documents (org_id, vendor_id, title, app_path, created_by)
      values (${membership.orgId}::uuid, ${vendorId}::uuid, ${`Measurements — ${String(sheet['name'])}`.slice(0, 200)}, ${path}, ${membership.userId}::uuid)
      returning id`;
    return reply.code(201).send({ document: { id: doc?.id, appPath: path }, alreadyShared: false });
  }));

  /* ── tech packs ── */

  app.get('/v1/projects/:id/tech-packs', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const packs = await readPacks(tx, storage, 't.project_id = $1::uuid', [projectId]);
    return { packs, count: packs.length };
  }));

  app.post('/v1/projects/:id/tech-packs', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...PACK_FIELDS.map((f) => f.key), 'items', 'send']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(PACK_FIELDS, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const bad = await refsOk(tx, read.values, projectId);
    if (bad !== null) return reply.code(404).send({ error: bad });
    const rawItems = body['items'] ?? [];
    if (!Array.isArray(rawItems) || rawItems.length > 50) return reply.code(400).send({ error: 'items must be a list of up to 50' });
    const refs: ItemRef[] = [];
    for (const raw of rawItems) {
      const r = readItemRef(raw);
      if (typeof r === 'string') return reply.code(400).send({ error: r });
      refs.push(r);
    }
    const send = body['send'] === true;
    const columns = ['org_id', 'project_id', 'created_by', ...read.values.keys()];
    const values: unknown[] = [membership.orgId, projectId, membership.userId, ...read.values.values()];
    if (send) { columns.push('status', 'sent_at'); values.push('sent', new Date().toISOString()); }
    const [pack] = await tx.unsafe<{ id: string }[]>(
      `insert into tech_packs (${columns.map((c) => `"${c}"`).join(', ')}) values (${values.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      values as never[]);
    if (pack === undefined) throw new Error('impossible: the tech pack insert returned no row');
    for (const [i, ref] of refs.entries()) {
      const missing = await addItem(tx, membership.orgId, membership.userId, pack.id, projectId, ref, i);
      if (missing !== null) return reply.code(404).send({ error: missing });
    }
    const [created] = await readPacks(tx, storage, 't.id = $1::uuid', [pack.id]);
    if (created === undefined) throw new Error('impossible: the tech pack just inserted could not be read');
    if (!send) return reply.code(201).send({ pack: created });
    const told = await tellSent(tx, membership, tell, {
      id: pack.id, title: created['title'] as string, assignedTo: (created['assignedTo'] as string | null) ?? null, priority: created['priority'] as string,
    });
    return reply.code(201).send({ pack: created, told });
  }));

  app.get('/v1/tech-packs/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'tech pack id must be a uuid' });
    const [pack] = await readPacks(tx, storage, 't.id = $1::uuid', [id]);
    if (pack === undefined) return reply.code(404).send({ error: 'tech pack not found' });
    const sheet = typeof pack['characterId'] === 'string' ? await readSheet(tx, { kind: 'character', id: pack['characterId'] }) : null;
    return { pack, sheet };
  }));

  app.patch('/v1/tech-packs/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'tech pack id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...PACK_FIELDS.map((f) => f.key), 'status']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([...PACK_FIELDS, { key: 'status', column: 'status', kind: 'enum', options: Object.keys(NEXT) }], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const [pack] = await tx<{ status: string; project_id: string }[]>`select status, project_id from tech_packs where id = ${id}::uuid`;
    if (pack === undefined) return reply.code(404).send({ error: 'tech pack not found' });
    const bad = await refsOk(tx, read.values, pack.project_id);
    if (bad !== null) return reply.code(404).send({ error: bad });
    const status = read.values.get('status');
    if (typeof status === 'string' && status !== pack.status) {
      if (!(NEXT[pack.status] ?? []).includes(status)) {
        return reply.code(409).send({ error: `a ${pack.status.replace('_', ' ')} pack cannot move to ${status.replace('_', ' ')}` });
      }
      if (pack.status === 'draft') read.values.set('sent_at', new Date().toISOString());
    }
    const sending = pack.status === 'draft' && status === 'sent';
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    values.push(id);
    await tx.unsafe(`update tech_packs set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    const [updated] = await readPacks(tx, storage, 't.id = $1::uuid', [id]);
    if (updated === undefined) throw new Error('impossible: the tech pack just updated could not be read');
    if (!sending) return { pack: updated };
    // A draft's own Send tells the same people a send on create does, after the update so a reassignment in this request counts.
    const told = await tellSent(tx, membership, tell, {
      id, title: updated['title'] as string, assignedTo: (updated['assignedTo'] as string | null) ?? null, priority: updated['priority'] as string,
    });
    return { pack: updated, told };
  }));

  /** Only a draft is deleted. A sent pack is a record that somebody was asked to make something. */
  app.delete('/v1/tech-packs/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'tech pack id must be a uuid' });
    const [pack] = await tx<{ status: string }[]>`select status from tech_packs where id = ${id}::uuid`;
    if (pack === undefined) return reply.code(404).send({ error: 'tech pack not found' });
    if (pack.status !== 'draft') return reply.code(409).send({ error: 'only a draft can be deleted' });
    await tx`delete from tech_packs where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  app.post('/v1/tech-packs/:id/items', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'tech pack id must be a uuid' });
    const ref = readItemRef(request.body ?? {});
    if (typeof ref === 'string') return reply.code(400).send({ error: ref });
    const [pack] = await tx<{ project_id: string; status: string }[]>`select project_id, status from tech_packs where id = ${id}::uuid`;
    if (pack === undefined) return reply.code(404).send({ error: 'tech pack not found' });
    if (pack.status !== 'draft') return reply.code(409).send({ error: 'designs are chosen while the pack is a draft' });
    const [n] = await tx<{ n: number }[]>`select count(*)::int as n from tech_pack_items where tech_pack_id = ${id}::uuid`;
    const missing = await addItem(tx, membership.orgId, membership.userId, id, pack.project_id, ref, n?.n ?? 0);
    if (missing !== null) return reply.code(404).send({ error: missing });
    const [updated] = await readPacks(tx, storage, 't.id = $1::uuid', [id]);
    return reply.code(201).send({ pack: updated });
  }));

  app.delete('/v1/tech-packs/:id/items/:itemId', orgRoute(async ({ tx, request, reply }) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    if (!UUID.test(id) || !UUID.test(itemId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const [pack] = await tx<{ status: string }[]>`select status from tech_packs where id = ${id}::uuid`;
    if (pack === undefined) return reply.code(404).send({ error: 'tech pack not found' });
    if (pack.status !== 'draft') return reply.code(409).send({ error: 'designs are chosen while the pack is a draft' });
    const gone = await tx`delete from tech_pack_items where id = ${itemId}::uuid and tech_pack_id = ${id}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'item not found on this pack' });
    return reply.code(204).send(undefined);
  }));

  /* ── Made to measure: the order of a person's pins (0135) ── */

  /**
   * GET /v1/made-to-measure/:kind/:id/order — the pins' ids in the order a
   * designer arranged them, for one character, actor or client. Ids of pins
   * deleted since are dropped (the pin is gone); a pin added since is not in
   * the list, and the screen shows it first.
   */
  app.get('/v1/made-to-measure/:kind/:id/order', orgRoute(async ({ tx, request, reply }) => {
    const person = pinPersonOf(request.params);
    if (typeof person === 'string') return reply.code(400).send({ error: person });
    const pins = await pinsOf(tx, person);
    if (pins === null) return reply.code(404).send({ error: `${PIN_PERSON[person.kind].noun} not found` });
    const current = new Set(pins);
    const saved = await savedPinOrder(tx, person);
    return { order: saved.filter((pin) => current.has(pin)) };
  }));

  /**
   * PUT /v1/made-to-measure/:kind/:id/order `{ pinIds }` — arrange the pins.
   * Ids, in order: never an index. Every id must be one of this person's own
   * pins — a 409 names the ones that are not, so a screen that is behind (a pin
   * deleted elsewhere) reloads instead of writing an order about pins that do
   * not exist. Pins left out are allowed: they read first, as new ones do.
   */
  app.put('/v1/made-to-measure/:kind/:id/order', orgRoute(async ({ tx, membership, request, reply }) => {
    const person = pinPersonOf(request.params);
    if (typeof person === 'string') return reply.code(400).send({ error: person });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = unknownFields(body, ['pinIds']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const raw = body['pinIds'];
    if (!Array.isArray(raw) || raw.some((v) => typeof v !== 'string' || !UUID.test(v))) {
      return reply.code(400).send({ error: 'pinIds must be a list of pin ids' });
    }
    const pinIds = (raw as string[]).map((v) => v.toLowerCase());
    if (pinIds.length > MAX_PINS) return reply.code(400).send({ error: `at most ${MAX_PINS} pins` });
    if (new Set(pinIds).size !== pinIds.length) return reply.code(400).send({ error: 'a pin appears twice in the order' });
    const pins = await pinsOf(tx, person);
    if (pins === null) return reply.code(404).send({ error: `${PIN_PERSON[person.kind].noun} not found` });
    const current = new Set(pins);
    const strangers = pinIds.filter((pin) => !current.has(pin));
    if (strangers.length > 0) {
      return reply.code(409).send({ error: `not this ${PIN_PERSON[person.kind].noun}'s pins — reload and arrange again`, pinIds: strangers });
    }
    const column = PIN_PERSON[person.kind].column;
    await tx.unsafe(
      `insert into m2m_pin_orders (org_id, ${column}, pin_ids, updated_by)
       values ($1::uuid, $2::uuid, $3::uuid[], $4::uuid)
       on conflict (${column}) where ${column} is not null
       do update set pin_ids = excluded.pin_ids, updated_by = excluded.updated_by, updated_at = now()`,
      [membership.orgId, person.id, pinIds, membership.userId] as never[]);
    return { order: pinIds };
  }));

}

/** Whose pins: the URL's kind names the person's table, and the column of their order. Constants only. */
const PIN_PERSON = {
  character: { column: 'character_id', noun: 'character' },
  performer: { column: 'performer_id', noun: 'actor' },
  client: { column: 'personal_client_id', noun: 'client' },
} as const;
type PinPerson = { kind: keyof typeof PIN_PERSON; id: string };
/** `m2m_pin_orders_pins_usable` holds the same ceiling. */
const MAX_PINS = 500;

function pinPersonOf(params: unknown): PinPerson | string {
  const { kind, id } = params as { kind?: string; id?: string };
  if (kind !== 'character' && kind !== 'performer' && kind !== 'client') return 'kind must be character, performer or client';
  if (id === undefined || !UUID.test(id)) return `${PIN_PERSON[kind].noun} id must be a uuid`;
  return { kind, id: id.toLowerCase() };
}

/**
 * Every pin of one person, by id — or null when the person is not visible
 * (another org's id reads exactly like one that does not exist). A character's
 * pins are the images on its moodboards (0106: a character owns no `m2m`
 * items); an actor's or a client's are their `m2m` reference images.
 */
async function pinsOf(tx: OrgTx, person: PinPerson): Promise<string[] | null> {
  if (person.kind === 'character') {
    const [c] = await tx<{ id: string }[]>`select id from characters where id = ${person.id}::uuid`;
    if (c === undefined) return null;
    const rows = await tx<{ id: string }[]>`
      select i.id from moodboard_images i join moodboards b on b.id = i.moodboard_id
      where b.character_id = ${person.id}::uuid`;
    return rows.map((r) => r.id);
  }
  if (person.kind === 'performer') {
    const [p] = await tx<{ id: string }[]>`select id from performers where id = ${person.id}::uuid`;
    if (p === undefined) return null;
    const rows = await tx<{ id: string }[]>`select id from library_items where library = 'm2m' and performer_id = ${person.id}::uuid`;
    return rows.map((r) => r.id);
  }
  const [k] = await tx<{ id: string }[]>`select id from personal_clients where id = ${person.id}::uuid`;
  if (k === undefined) return null;
  const rows = await tx<{ id: string }[]>`select id from library_items where library = 'm2m' and personal_client_id = ${person.id}::uuid`;
  return rows.map((r) => r.id);
}

async function savedPinOrder(tx: OrgTx, person: PinPerson): Promise<string[]> {
  const rows = await tx.unsafe<{ pin_ids: string[] }[]>(
    `select pin_ids from m2m_pin_orders where ${PIN_PERSON[person.kind].column} = $1::uuid`, [person.id]);
  return rows[0]?.pin_ids ?? [];
}
