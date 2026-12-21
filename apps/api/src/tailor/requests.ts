/**
 * TAILOR REQUESTS — everything a designer sends a workshop, in one table.
 *
 * ── EVERY SEND IS ONE REQUEST, WRITTEN ONE WAY ──
 *
 * Each tab of a workshop's profile sends something different (a guide, a
 * glossary, a moodboard pick, a pattern, a raw-material list, inventory, a
 * budget, a shipment), and each validates its own inputs in its own route. What
 * they share is written here once: the request row, its items, and its FIRST
 * MESSAGE with its attachments, all in the caller's transaction. So a request
 * with no conversation cannot exist, and a send that fails half-way leaves no
 * request behind — the transaction is the unit.
 *
 * ── A BODY THAT DOES NOT FIT IS REFUSED, NOT CUT ──
 *
 * A message holds 4,000 characters (0111). A list longer than that is not sent
 * truncated: the workshop would read a partial list as the whole one. The
 * caller gets `MessageTooLong` and says so in a 400.
 *
 * ── WHAT A CARD SAYS IS COUNTED FROM ROWS ──
 *
 * Characters are the distinct characters the items name; garments are summed
 * from budget lines; the budget is the request's own. Each is null when there
 * is nothing to count, and the page then prints nothing for it — never a 0
 * that reads as a measurement.
 */
import { headingLabelOf } from '../breakdown/heading-correction.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { productionBreakdown, type ProductionBreakdown } from './production.js';
import { capture } from '../body/snapshots.js';
import type { FastifyRequest } from 'fastify';
import { recordActivity } from '../activity.js';

export const REQUEST_KINDS = [
  'manual', 'looks', 'measurement_guide', 'glossary', 'moodboard', 'pattern',
  'raw_material', 'inventory', 'budget', 'shipment', 'proposal',
] as const;
export type RequestKind = typeof REQUEST_KINDS[number];
export const REQUEST_STATUSES = ['new', 'in_progress', 'quoted', 'done'] as const;
export type RequestStatus = typeof REQUEST_STATUSES[number];
export const ITEM_KINDS = [
  'costume', 'character', 'moodboard_image', 'costume_image', 'pattern', 'inventory_item',
  'material_request', 'budget_line', 'shipment', 'measurement_guide',
] as const;
export type ItemKind = typeof ITEM_KINDS[number];

export const MAX_SUBJECT = 200;
export const MAX_BODY = 4000;
export const MAX_FILES = 6;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const FILE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'] as const;

/** A message that does not fit in one; the caller refuses the send with this sentence. */
export class MessageTooLong extends Error {
  constructor(readonly length: number) {
    super(`the message is ${length} characters; one message holds ${MAX_BODY}. Send the list in parts.`);
    this.name = 'MessageTooLong';
  }
}

export interface NewItem {
  kind: ItemKind;
  refId?: string | null;
  changeKey?: string | null;
  sceneKey?: string | null;
  characterId?: string | null;
  caption?: string | null;
}

export interface NewFile {
  storageKey: string;
  sha256: string;
  mediaType: string;
  byteSize: number;
  fileName: string;
}

export type Author = { kind: 'member'; userId: string } | { kind: 'workshop'; vendorId: string };

/**
 * Minor units as the web prints them (apps/web/lib/money.ts `money`), so the
 * sentence in a message and the figure on the screen are the same string.
 */
export function money(minor: number, currency: string): string {
  const major = minor / 100;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency, maximumFractionDigits: 0,
    }).format(major);
  } catch {
    return `${currency} ${major.toLocaleString()}`;
  }
}

/** A subject built from names can run long; it ends in an ellipsis rather than failing the send. */
export function subjectOf(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return t.length <= MAX_SUBJECT ? t : `${t.slice(0, MAX_SUBJECT - 1)}…`;
}

/** "PT-1A2B3C4D": derived from the id on every read, like a purchase order's reference. */
export function patternCode(id: string): string {
  return `PT-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/**
 * Write a request, its items and its first message, in the caller's transaction.
 * Returns the request id. Throws `MessageTooLong` before writing anything.
 */
export async function writeRequest(tx: OrgTx, input: {
  orgId: string;
  projectId: string;
  vendorId: string;
  kind: RequestKind;
  subject: string;
  note?: string | null;
  dueOn?: string | null;
  quantity?: number | null;
  budget?: { minor: number; currency: string } | null;
  author: Author;
  items: readonly NewItem[];
  message: string;
  files?: readonly NewFile[];
  /** The request being answered, so the activity it records is announced once it commits (Update 5, Prompt 15e). */
  request?: FastifyRequest;
}): Promise<string> {
  const body = input.message.trim();
  if (body.length > MAX_BODY) throw new MessageTooLong(body.length);
  if (body === '') throw new Error('impossible: a request is never written without its first message');
  const note = input.note === undefined || input.note === null || input.note.trim() === '' ? null : input.note.trim();
  if (note !== null && note.length > MAX_BODY) throw new MessageTooLong(note.length);
  const member = input.author.kind === 'member' ? input.author.userId : null;
  const [row] = await tx<{ id: string }[]>`
    insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, note, due_on, status, quantity,
      budget_minor, currency, created_by, created_by_vendor)
    values (${input.orgId}::uuid, ${input.projectId}::uuid, ${input.vendorId}::uuid, ${input.kind},
      ${subjectOf(input.subject)}, ${note}, ${input.dueOn ?? null}, 'new', ${input.quantity ?? null},
      ${input.budget?.minor ?? null}, ${input.budget?.currency ?? null}, ${member}::uuid, ${member === null})
    returning id`;
  if (row === undefined) throw new Error('impossible: the request insert returned no row');
  for (const [i, item] of input.items.entries()) {
    await tx`
      insert into tailor_request_items (org_id, request_id, item_kind, ref_id, change_key, scene_key, character_id,
        caption, sort_order)
      values (${input.orgId}::uuid, ${row.id}::uuid, ${item.kind}, ${item.refId ?? null}::uuid, ${item.changeKey ?? null},
        ${item.sceneKey ?? null}, ${item.characterId ?? null}::uuid,
        ${item.caption === undefined || item.caption === null || item.caption.trim() === '' ? null : item.caption.trim().slice(0, 200)},
        ${i})`;
  }
  /*
   * THE MEASUREMENTS THE WORKSHOP CUTS FROM (Update 5, Prompt 14f): a snapshot
   * of every character the items name — a character item, or a costume item,
   * which carries its character — taken with the request and never later.
   * Only a member sends a character's numbers; no workshop path names one.
   */
  const characters = [...new Set(input.items.map((i) => i.characterId ?? null).filter((c): c is string => c !== null))];
  if (characters.length > 0) {
    if (input.author.kind !== 'member') {
      throw new Error('impossible: a workshop wrote a request naming a character, and only a member can send their measurements');
    }
    for (const characterId of characters) {
      await capture(tx, { orgId: input.orgId, requestId: row.id, characterId, capturedBy: input.author.userId, supersedesId: null });
    }
  }
  await writeMessage(tx, { orgId: input.orgId, requestId: row.id, author: input.author, body, files: input.files ?? [] });
  /* Update 5, Prompt 15e: "request sent", in this transaction. A workshop's own
     request has no member behind it, and the log records a person. */
  if (input.author.kind === 'member') {
    const [names] = await tx<{ vendor: string }[]>`select name as vendor from vendors where id = ${input.vendorId}::uuid`;
    await recordActivity(tx, {
      orgId: input.orgId, projectId: input.projectId, actorUserId: input.author.userId, verb: 'sent',
      entityKind: 'tailor-request', entityIdentity: row.id,
      summary: `Sent “${subjectOf(input.subject)}” to ${names?.vendor ?? 'a workshop'}`,
    }, input.request);
  }
  return row.id;
}

/** One message with its attachments. The request's `updated_at` moves with it. */
export async function writeMessage(tx: OrgTx, input: {
  orgId: string; requestId: string; author: Author; body: string; files: readonly NewFile[];
}): Promise<string> {
  const body = input.body.trim();
  if (body.length > MAX_BODY) throw new MessageTooLong(body.length);
  const [m] = await tx<{ id: string }[]>`
    insert into tailor_request_messages (org_id, request_id, body, author_user_id, author_vendor_id)
    values (${input.orgId}::uuid, ${input.requestId}::uuid, ${body},
      ${input.author.kind === 'member' ? input.author.userId : null}::uuid,
      ${input.author.kind === 'workshop' ? input.author.vendorId : null}::uuid)
    returning id`;
  if (m === undefined) throw new Error('impossible: the message insert returned no row');
  for (const f of input.files) {
    await tx`
      insert into tailor_request_files (org_id, message_id, storage_key, sha256, media_type, byte_size, file_name)
      values (${input.orgId}::uuid, ${m.id}::uuid, ${f.storageKey}, ${f.sha256}, ${f.mediaType}, ${f.byteSize},
        ${f.fileName.slice(0, 200)})`;
  }
  await tx`update tailor_requests set updated_at = now() where id = ${input.requestId}::uuid`;
  return m.id;
}

/* ── reading ────────────────────────────────────────────────────────────── */

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Admin', designer: 'Designer', viewer: 'Viewer' };

const iso = (v: Date | string | null): string | null => (v === null ? null : v instanceof Date ? v.toISOString() : String(v));

const nameOf = (display: string | null, email: string | null): string =>
  display !== null && display.trim() !== '' ? display.trim() : (email?.split('@')[0] ?? 'a member');

interface CardRow {
  id: string; project_id: string; project_title: string; content_type: string | null; house: string | null;
  vendor_id: string; vendor_name: string; kind: string; subject: string; note: string | null; status: string;
  due_on: string | null; quantity: number | null; budget_minor: string | null; currency: string | null;
  created_by_vendor: boolean; sender_display: string | null; sender_email: string | null; sender_role: string | null;
  created_at: Date | string; updated_at: Date | string; message_count: number;
  last_body: string | null; last_at: Date | string | null; last_display: string | null; last_email: string | null;
  last_vendor: string | null; item_counts: Record<string, number> | null; characters: number; garments: string | null;
}

const CARD_SELECT = `
  select r.id, r.project_id, p.title as project_title, ct.label as content_type,
         coalesce(h.name, p.production_house) as house, r.vendor_id, v.name as vendor_name,
         r.kind, r.subject, r.note, r.status, r.due_on::text, r.quantity, r.budget_minor::text, r.currency,
         r.created_by_vendor, u.display_name as sender_display, u.email as sender_email, mem.role as sender_role,
         r.created_at, r.updated_at,
         (select count(*)::int from tailor_request_messages m where m.request_id = r.id) as message_count,
         lm.body as last_body, lm.created_at as last_at, lu.display_name as last_display, lu.email as last_email,
         lv.name as last_vendor,
         (select json_object_agg(x.item_kind, x.n) from (
            select i.item_kind, count(*)::int as n from tailor_request_items i where i.request_id = r.id group by i.item_kind
          ) x) as item_counts,
         (select count(distinct cid)::int from (
            select i.character_id as cid from tailor_request_items i
              where i.request_id = r.id and i.character_id is not null
            union all
            select c.id from tailor_request_items i
              join characters c on c.project_id = r.project_id and c.normalized = split_part(i.change_key, ':', 2)
              where i.request_id = r.id and i.item_kind = 'costume'
            union all
            select b.character_id from tailor_budget_lines b where b.request_id = r.id
          ) chars) as characters,
         (select sum(b.garments)::text from tailor_budget_lines b where b.request_id = r.id) as garments
  from tailor_requests r
  join projects p on p.id = r.project_id
  join vendors v on v.id = r.vendor_id
  left join content_types ct on ct.key = p.content_type
  left join production_houses h on h.id = p.production_house_id
  left join users u on u.id = r.created_by
  left join memberships mem on mem.user_id = r.created_by
  left join lateral (
    select m.body, m.created_at, m.author_user_id, m.author_vendor_id from tailor_request_messages m
    where m.request_id = r.id order by m.created_at desc, m.id desc limit 1
  ) lm on true
  left join users lu on lu.id = lm.author_user_id
  left join vendors lv on lv.id = lm.author_vendor_id`;

export interface RequestCard {
  id: string;
  kind: string;
  subject: string;
  note: string | null;
  status: string;
  dueOn: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  project: { id: string; title: string; type: string | null; house: string | null };
  vendor: { id: string; name: string };
  sender: { kind: 'member'; name: string; role: string | null } | { kind: 'workshop'; name: string };
  characters: number | null;
  garments: number | null;
  quantity: number | null;
  budget: { minor: number; currency: string } | null;
  itemCounts: Record<string, number>;
  messageCount: number;
  lastMessage: { body: string; author: string; at: string | null } | null;
}

function toCard(r: CardRow): RequestCard {
  return {
    id: r.id, kind: r.kind, subject: r.subject, note: r.note, status: r.status, dueOn: r.due_on,
    createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
    project: { id: r.project_id, title: r.project_title, type: r.content_type, house: r.house },
    vendor: { id: r.vendor_id, name: r.vendor_name },
    sender: r.created_by_vendor
      ? { kind: 'workshop', name: r.vendor_name }
      : { kind: 'member', name: nameOf(r.sender_display, r.sender_email), role: r.sender_role === null ? null : (ROLE_LABEL[r.sender_role] ?? r.sender_role) },
    characters: r.characters === 0 ? null : r.characters,
    garments: r.garments === null ? null : Number(r.garments),
    quantity: r.quantity,
    budget: r.budget_minor === null || r.currency === null ? null : { minor: Number(r.budget_minor), currency: r.currency },
    itemCounts: r.item_counts ?? {},
    messageCount: r.message_count,
    lastMessage: r.last_body === null ? null : {
      body: r.last_body,
      author: r.last_vendor ?? nameOf(r.last_display, r.last_email),
      at: iso(r.last_at),
    },
  };
}

/** Cards matching a WHERE over `r` (the request), newest activity first. Clause and params are the caller's constants. */
export async function readCards(tx: OrgTx, where: string, params: readonly unknown[]): Promise<RequestCard[]> {
  const rows = await tx.unsafe<CardRow[]>(
    `${CARD_SELECT} ${where === '' ? '' : `where ${where}`} order by r.updated_at desc, r.id desc limit 500`,
    params as never[]);
  return rows.map(toCard);
}

/* ── one request, its items resolved and its conversation ─────────────────── */

export interface ResolvedItem {
  id: string;
  kind: string;
  sortOrder: number;
  caption: string | null;
  sceneKey: string | null;
  /** "12 · INT. WAR ROOM - DAY", or null when the item names no scene. */
  scene: string | null;
  /** True when the scene key no longer resolves in the newest breakdown. */
  sceneMissing: boolean;
  characterId: string | null;
  characterName: string | null;
  /** The row this item points at is gone. Said, not hidden. */
  missing: boolean;
  costume?: { changeKey: string; label: string; garments: string[]; described: boolean;
    estimate: { currency: string; totalMinor: number }[] };
  image?: { url: string | null; costumeImageId: string | null; title: string | null };
  pattern?: { id: string; code: string; name: string; garment: string; sizes: string | null; fileName: string };
  inventory?: { name: string; quantity: number; unit: string; note: string | null; imageUrl: string | null; dispatchedAt: string | null };
  material?: { title: string; quantity: string | null; unit: string | null; supplier: string | null; direction: string;
    spec: string | null; imageUrl: string | null };
  budget?: { garments: number; perGarmentMinor: number; currency: string; totalMinor: number };
  shipment?: { title: string; courierName: string | null; trackingRef: string | null; lengthCm: number | null; widthCm: number | null;
    heightCm: number | null; weightKg: number | null; pickupOn: string | null; pickupSlot: string | null;
    deliverAddress: string | null; status: string };
  guide?: { shot: string | null; values: number; characters: string[] };
}

export interface RequestMessage {
  id: string;
  body: string;
  createdAt: string | null;
  author: { kind: 'member'; name: string; role: string | null; mine: boolean } | { kind: 'workshop'; name: string };
  files: { id: string; fileName: string; mediaType: string; byteSize: number; url: string | null }[];
}

export interface RequestDetail {
  request: RequestCard & { scriptId: string | null };
  items: ResolvedItem[];
  messages: RequestMessage[];
}

const num = (v: string | null): number | null => (v === null ? null : Number(v));

/** The breakdown, read only when an item names a scene or a costume. */
async function breakdownIfNeeded(
  tx: OrgTx, projectId: string, rows: readonly { scene_key: string | null; item_kind: string }[], extraSceneKeys: number,
): Promise<ProductionBreakdown | null> {
  const needs = extraSceneKeys > 0 || rows.some((r) => r.scene_key !== null || r.item_kind === 'costume' || r.item_kind === 'budget_line'
    || r.item_kind === 'measurement_guide');
  return needs ? productionBreakdown(tx, projectId) : null;
}

export async function readDetail(
  tx: OrgTx, storage: Storage, id: string, viewer: { userId: string } | null,
): Promise<RequestDetail | null> {
  const [card] = await readCards(tx, 'r.id = $1::uuid', [id]);
  if (card === undefined) return null;
  const rows = await tx<{
    id: string; item_kind: string; ref_id: string | null; change_key: string | null; scene_key: string | null;
    character_id: string | null; character_name: string | null; caption: string | null; sort_order: number;
  }[]>`
    select i.id, i.item_kind, i.ref_id, i.change_key, i.scene_key, i.character_id, c.canonical_name as character_name,
           i.caption, i.sort_order
    from tailor_request_items i left join characters c on c.id = i.character_id
    where i.request_id = ${id}::uuid order by i.sort_order asc, i.id asc`;
  const refs = (kind: string): string[] => rows.filter((r) => r.item_kind === kind && r.ref_id !== null).map((r) => r.ref_id as string);

  const [moods, looks, patterns, stock, materials, lines, ships, guides] = await Promise.all([
    refs('moodboard_image').length === 0 ? [] : tx<{ id: string; storage_key: string; note: string | null; board: string }[]>`
      select mi.id, mi.storage_key, mi.note, mb.name as board from moodboard_images mi join moodboards mb on mb.id = mi.moodboard_id
      where mi.id = any(${refs('moodboard_image')}::uuid[])`,
    refs('costume_image').length === 0 ? [] : tx<{ id: string; item: string | null }[]>`
      select id, item from costume_images where id = any(${refs('costume_image')}::uuid[])`,
    refs('pattern').length === 0 ? [] : tx<{ id: string; name: string; garment: string; sizes: string | null; file_name: string }[]>`
      select id, name, garment, sizes, file_name from patterns where id = any(${refs('pattern')}::uuid[])`,
    refs('inventory_item').length === 0 ? [] : tx<{
      id: string; name: string; on_hand: string; unit: string; note: string | null; storage_key: string | null; dispatched_at: Date | string | null;
    }[]>`
      select id, name, on_hand::text, unit, note, storage_key, dispatched_at from inventory_items
      where id = any(${refs('inventory_item')}::uuid[])`,
    refs('material_request').length === 0 ? [] : tx<{
      id: string; title: string; quantity: string | null; unit: string | null; supplier_name: string | null; direction: string;
      spec: string | null; photo_key: string | null;
    }[]>`
      select r.id, r.title, r.quantity, r.unit, r.supplier_name, r.direction, r.spec,
             (select li.storage_key from library_items li where li.request_id = r.id and li.storage_key is not null
               order by li.created_at asc, li.id asc limit 1) as photo_key
      from material_requests r where r.id = any(${refs('material_request')}::uuid[])`,
    refs('budget_line').length === 0 ? [] : tx<{
      id: string; scene_key: string; character_id: string; character_name: string | null; garments: number;
      per_garment_minor: string; currency: string;
    }[]>`
      select b.id, b.scene_key, b.character_id, c.canonical_name as character_name, b.garments, b.per_garment_minor::text, b.currency
      from tailor_budget_lines b left join characters c on c.id = b.character_id
      where b.id = any(${refs('budget_line')}::uuid[])`,
    refs('shipment').length === 0 ? [] : tx<{
      id: string; title: string; courier_name: string | null; tracking_ref: string | null; length_cm: string | null;
      width_cm: string | null; height_cm: string | null; weight_kg: string | null; pickup_on: string | null;
      pickup_slot: string | null; deliver_address: string | null; status: string;
    }[]>`
      select s.id, s.title, c.name as courier_name, s.tracking_ref, s.length_cm::text, s.width_cm::text, s.height_cm::text,
             s.weight_kg::text, s.pickup_on::text, s.pickup_slot, s.deliver_address, s.status
      from shipments s left join couriers c on c.id = s.courier_id where s.id = any(${refs('shipment')}::uuid[])`,
    refs('measurement_guide').length === 0 ? [] : tx<{ id: string; scene_key: string | null; shot: string | null; values: number; characters: string[] | null }[]>`
      select g.id, g.scene_key, g.shot,
             (select count(*)::int from measurement_guide_values v where v.guide_id = g.id) as values,
             (select array_agg(distinct c.canonical_name order by c.canonical_name) from measurement_guide_values v
                join characters c on c.id = v.character_id where v.guide_id = g.id) as characters
      from measurement_guides g where g.id = any(${refs('measurement_guide')}::uuid[])`,
  ]);

  const breakdown = await breakdownIfNeeded(tx, card.project.id, rows,
    lines.length + guides.filter((g) => g.scene_key !== null).length);
  const sceneByKey = new Map((breakdown?.scenes ?? []).map((s) => [s.key, s]));
  const sceneText = (key: string | null): { scene: string | null; sceneMissing: boolean } => {
    if (key === null) return { scene: null, sceneMissing: false };
    const s = sceneByKey.get(key);
    // A corrected heading is named corrected (`headingLabelOf`): this line is read as text, with no mark beside it.
    return s === undefined ? { scene: null, sceneMissing: true } : { scene: `${s.number} · ${headingLabelOf(s)}`, sceneMissing: false };
  };
  const costumeByKey = new Map((breakdown?.costumes ?? []).map((c) => [c.changeKey, c]));
  const changeKeys = rows.filter((r) => r.item_kind === 'costume' && r.change_key !== null).map((r) => r.change_key as string);
  /* The budget plan's estimate per costume, per currency, from the same script the breakdown was read from. */
  const planScript = breakdown?.script?.id ?? null;
  const estimates = changeKeys.length === 0 || planScript === null ? [] : await tx<{
    change_key: string; currency: string; total: string;
  }[]>`
    select change_key, currency, round(sum(quantity * unit_rate_minor))::text as total
    from budget_lines where script_id = ${planScript}::uuid and change_key = any(${changeKeys}::text[])
    group by change_key, currency order by change_key, currency`;

  const url = (key: string | null): string | null => (key === null ? null : storage.presignDownload(key).url);
  const items: ResolvedItem[] = rows.map((r) => {
    const base: ResolvedItem = {
      id: r.id, kind: r.item_kind, sortOrder: r.sort_order, caption: r.caption, sceneKey: r.scene_key,
      ...sceneText(r.scene_key), characterId: r.character_id, characterName: r.character_name, missing: false,
    };
    switch (r.item_kind) {
      case 'costume': {
        const c = r.change_key === null ? undefined : costumeByKey.get(r.change_key);
        if (c === undefined) return { ...base, missing: true };
        return {
          ...base, characterId: c.characterId, characterName: c.characterName,
          costume: {
            changeKey: c.changeKey, label: c.label, garments: c.garments, described: c.described,
            estimate: estimates.filter((e) => e.change_key === c.changeKey).map((e) => ({ currency: e.currency, totalMinor: Number(e.total) })),
          },
        };
      }
      case 'moodboard_image': {
        const m = moods.find((x) => x.id === r.ref_id);
        return m === undefined ? { ...base, missing: true }
          : { ...base, image: { url: url(m.storage_key), costumeImageId: null, title: m.note ?? m.board } };
      }
      case 'costume_image': {
        const l = looks.find((x) => x.id === r.ref_id);
        return l === undefined ? { ...base, missing: true }
          : { ...base, image: { url: null, costumeImageId: l.id, title: l.item } };
      }
      case 'pattern': {
        const p = patterns.find((x) => x.id === r.ref_id);
        return p === undefined ? { ...base, missing: true }
          : { ...base, pattern: { id: p.id, code: patternCode(p.id), name: p.name, garment: p.garment, sizes: p.sizes, fileName: p.file_name } };
      }
      case 'inventory_item': {
        const s = stock.find((x) => x.id === r.ref_id);
        return s === undefined ? { ...base, missing: true } : {
          ...base,
          inventory: { name: s.name, quantity: Number(s.on_hand), unit: s.unit, note: s.note, imageUrl: url(s.storage_key), dispatchedAt: iso(s.dispatched_at) },
        };
      }
      case 'material_request': {
        const m = materials.find((x) => x.id === r.ref_id);
        return m === undefined ? { ...base, missing: true } : {
          ...base,
          material: { title: m.title, quantity: m.quantity, unit: m.unit, supplier: m.supplier_name, direction: m.direction, spec: m.spec, imageUrl: url(m.photo_key) },
        };
      }
      case 'budget_line': {
        const b = lines.find((x) => x.id === r.ref_id);
        if (b === undefined) return { ...base, missing: true };
        const per = Number(b.per_garment_minor);
        return {
          ...base, sceneKey: b.scene_key, ...sceneText(b.scene_key), characterId: b.character_id, characterName: b.character_name,
          budget: { garments: b.garments, perGarmentMinor: per, currency: b.currency, totalMinor: b.garments * per },
        };
      }
      case 'shipment': {
        const s = ships.find((x) => x.id === r.ref_id);
        return s === undefined ? { ...base, missing: true } : {
          ...base,
          shipment: {
            title: s.title, courierName: s.courier_name, trackingRef: s.tracking_ref, lengthCm: num(s.length_cm), widthCm: num(s.width_cm),
            heightCm: num(s.height_cm), weightKg: num(s.weight_kg), pickupOn: s.pickup_on, pickupSlot: s.pickup_slot,
            deliverAddress: s.deliver_address, status: s.status,
          },
        };
      }
      case 'measurement_guide': {
        const g = guides.find((x) => x.id === r.ref_id);
        return g === undefined ? { ...base, missing: true } : {
          ...base, sceneKey: g.scene_key, ...sceneText(g.scene_key),
          guide: { shot: g.shot, values: g.values, characters: g.characters ?? [] },
        };
      }
      default:
        return base;
    }
  });

  const messageRows = await tx<{
    id: string; body: string; created_at: Date | string; author_user_id: string | null; author_vendor_id: string | null;
    display_name: string | null; email: string | null; role: string | null; vendor_name: string | null;
  }[]>`
    select m.id, m.body, m.created_at, m.author_user_id, m.author_vendor_id, u.display_name, u.email, mem.role,
           v.name as vendor_name
    from tailor_request_messages m
    left join users u on u.id = m.author_user_id
    left join memberships mem on mem.user_id = m.author_user_id
    left join vendors v on v.id = m.author_vendor_id
    where m.request_id = ${id}::uuid order by m.created_at asc, m.id asc`;
  const files = messageRows.length === 0 ? [] : await tx<{
    id: string; message_id: string; storage_key: string; media_type: string; byte_size: number; file_name: string;
  }[]>`
    select id, message_id, storage_key, media_type, byte_size, file_name from tailor_request_files
    where message_id = any(${messageRows.map((m) => m.id)}::uuid[]) order by created_at asc, id asc`;
  const messages: RequestMessage[] = messageRows.map((m) => ({
    id: m.id, body: m.body, createdAt: iso(m.created_at),
    author: m.author_vendor_id !== null
      ? { kind: 'workshop', name: m.vendor_name ?? 'The workshop' }
      : {
        kind: 'member', name: nameOf(m.display_name, m.email),
        role: m.role === null ? null : (ROLE_LABEL[m.role] ?? m.role), mine: viewer !== null && m.author_user_id === viewer.userId,
      },
    files: files.filter((f) => f.message_id === m.id).map((f) => ({
      id: f.id, fileName: f.file_name, mediaType: f.media_type, byteSize: f.byte_size,
      // Images show inline from a short-lived URL; a PDF only ever downloads, through the file route.
      url: f.media_type.startsWith('image/') ? storage.presignDownload(f.storage_key).url : null,
    })),
  }));

  return { request: { ...card, scriptId: breakdown?.script?.id ?? null }, items, messages };
}
