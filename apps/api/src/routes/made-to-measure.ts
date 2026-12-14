/**
 * MADE TO MEASURE AND REFERENCE BOARDS, AS THE TEACHER DREW THEM (26 November
 * 2026, tables in 0141).
 *
 *   GET    /v1/made-to-measure                         every personal client, with its profile (or null) and reference count
 *   PUT    /v1/made-to-measure/:clientId               the whole profile: what the seven steps take
 *   GET    /v1/made-to-measure/:clientId/refs          the client's reference images, oldest first
 *   POST   /v1/made-to-measure/:clientId/refs          {fileId, caption?} — up to twelve; one picture once
 *   PATCH  /v1/made-to-measure/refs/:id                {caption}
 *   DELETE /v1/made-to-measure/refs/:id
 *
 *   GET    /v1/reference-boards                        every board, newest first, each with its items oldest first
 *   POST   /v1/reference-boards                        {name, projectLabel?, movie?, scene?, clientId?}
 *   PATCH  /v1/reference-boards/:id                    the same fields
 *   DELETE /v1/reference-boards/:id
 *   POST   /v1/reference-boards/:id/items              {kind: image|pin, fileId?, pinUrl?, consent?, caption?, category, tags…}
 *   PATCH  /v1/reference-board-items/:id               {caption?, category?, tags?, clientId?, points?, look?, fileId? (a pin's picture)}
 *   DELETE /v1/reference-board-items/:id
 *
 * A client is a personal client (0104): its name and note are kept there and
 * written through /v1/personal-clients; everything the seven steps add is the
 * profile here. The profile is written WHOLE: the screen holds every field and
 * sends them all, so a save never clears what it did not show, and the last
 * save is the state. Measurements are centimetres, NULL when not taken.
 *
 * Pictures are org_files of kind `picture`, uploaded first through
 * /v1/files. A picture chosen from a reference board for a client is the same
 * file, never a copy.
 *
 * A guest's token reaches none of this (auth/guests.ts); a viewer reads and
 * does not write.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import { pinEmbedUrl, pinterestLinkFollowing, shortLinkCode, type ShortLinkResolver } from '../moodboards/pinterest-url.js';
import { imageModelLabel } from './image-generations.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PIN_URL = /^https?:\/\/([a-z0-9-]+\.)*(pinterest\.[a-z.]+|pin\.it)(\/|$)/i;
const MAX_REFS = 12;

/** The design's measurements, each with its column. Top and bottom each have their own waist. */
const TOP = { shoulder: 'top_shoulder_cm', chest: 'top_chest_cm', waist: 'top_waist_cm', sleeve: 'top_sleeve_cm', neck: 'top_neck_cm', toplen: 'top_length_cm' } as const;
const BOTTOM = { waist: 'bottom_waist_cm', hip: 'bottom_hip_cm', inseam: 'bottom_inseam_cm', outseam: 'bottom_outseam_cm', thigh: 'bottom_thigh_cm', rise: 'bottom_rise_cm' } as const;
/** The design's six milestones, delivery last. */
const MILESTONES = ['measure', 'approve', 'fabric', 'fit1', 'fit2', 'deliver'] as const;
/** The design's five cost lines. */
const ITEMS = { fabric: 'fabric_inr', labour: 'labour_inr', trims: 'trims_inr', fit: 'fittings_inr', other: 'other_inr' } as const;
const FITS = ['slim', 'regular', 'relaxed', 'period'] as const;
const CATEGORIES = ['costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other'] as const;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

const writer = (m: Membership): boolean => m.role !== 'guest' && m.role !== 'viewer';
const READ_ONLY = 'Only the studio’s team changes this.';

/** Words or nothing: trimmed, empty is null, longer than `max` is refused. */
function words(v: unknown, what: string, max: number): Result<string | null> {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v !== 'string') return fail(`${what} must be words`);
  const t = v.trim();
  if (t === '') return { ok: true, value: null };
  return t.length > max ? fail(`${what} holds up to ${max} characters`) : { ok: true, value: t };
}

/** A measurement in centimetres, to a tenth, or null when not taken. */
function centimetres(v: unknown, what: string): Result<number | null> {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v >= 300) return fail(`${what} must be more than 0 and under 300 cm`);
  return { ok: true, value: Math.round(v * 10) / 10 };
}

/** Rupees, or null when not set. */
function rupees(v: unknown, what: string): Result<number | null> {
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 9_999_999_999) return fail(`${what} must be an amount of rupees, 0 or more`);
  return { ok: true, value: Math.round(n * 100) / 100 };
}

/** A calendar day, YYYY-MM-DD, that exists; or null. */
function day(v: unknown, what: string): Result<string | null> {
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  if (typeof v !== 'string' || !DAY.test(v)) return fail(`${what} must be a date, YYYY-MM-DD`);
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? fail(`${what} is not a date`) : { ok: true, value: v };
}

/** A list of garment names: each 1–30 characters, up to 40, the same name once whatever its case. */
function garments(v: unknown, what: string): Result<string[]> {
  if (v === undefined || v === null) return { ok: true, value: [] };
  if (!Array.isArray(v)) return fail(`${what} must be a list`);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const x of v) {
    if (typeof x !== 'string' || x.trim() === '' || x.trim().length > 30) return fail(`each of ${what} is a name of 1 to 30 characters`);
    const k = x.trim().toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(x.trim()); }
  }
  return out.length > 40 ? fail(`${what} holds up to 40`) : { ok: true, value: out };
}

async function pictureFile(tx: OrgTx, v: unknown, what: string): Promise<Result<string | null>> {
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  if (typeof v !== 'string' || !UUID.test(v)) return fail(`${what} must be one of this studio’s pictures`);
  const [f] = await tx<{ kind: string }[]>`select kind from org_files where id = ${v}::uuid`;
  if (f === undefined) return fail(`${what} is not one of this studio’s files`);
  return f.kind === 'picture' ? { ok: true, value: v } : fail(`${what} must be a picture`);
}

async function clientRef(tx: OrgTx, v: unknown, what: string): Promise<Result<string | null>> {
  if (v === undefined || v === null || v === '') return { ok: true, value: null };
  if (typeof v !== 'string' || !UUID.test(v)) return fail(`${what} must be one of this studio’s clients`);
  const [c] = await tx`select 1 from personal_clients where id = ${v}::uuid`;
  return c === undefined ? fail(`${what} is not one of this studio’s clients`) : { ok: true, value: v };
}

/* ── the profile ── */

interface ProfileValues {
  gender: string | null; role: string | null; photoFileId: string | null; unit: string;
  garments: { top: string[]; bottom: string[] }; custom: { top: string[]; bottom: string[] };
  measurements: { top: Record<keyof typeof TOP, number | null>; bottom: Record<keyof typeof BOTTOM, number | null> };
  timeline: Record<(typeof MILESTONES)[number], string | null>;
  budget: { cap: number | null; advancePct: number; items: Record<keyof typeof ITEMS, number | null> };
  design: { fit: string | null; fabric: string | null; colour: string | null; scene: string | null; notes: string | null };
}

const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

async function readProfile(tx: OrgTx, raw: unknown): Promise<Result<ProfileValues>> {
  const b = obj(raw);
  const gender = b['gender'] === null || b['gender'] === undefined || b['gender'] === '' ? null : b['gender'];
  if (gender !== null && gender !== 'female' && gender !== 'male') return fail('gender is female, male or not set');
  const role = words(b['role'], 'The role', 60);
  if (!role.ok) return role;
  const photo = await pictureFile(tx, b['photoFileId'], 'The photo');
  if (!photo.ok) return photo;
  const unit = b['unit'] ?? 'cm';
  if (unit !== 'cm' && unit !== 'in') return fail('unit is cm or in');
  const g = obj(b['garments']);
  const c = obj(b['custom']);
  const lists = [garments(g['top'], 'the top’s garments'), garments(g['bottom'], 'the bottom’s garments'), garments(c['top'], 'your own top garments'), garments(c['bottom'], 'your own bottom garments')];
  for (const l of lists) if (!l.ok) return l;
  const [gt, gb, ct, cb] = lists.map((l) => (l.ok ? l.value : []));
  const m = obj(b['measurements']);
  const mt = obj(m['top']);
  const mb = obj(m['bottom']);
  const top = {} as Record<keyof typeof TOP, number | null>;
  for (const k of Object.keys(TOP) as (keyof typeof TOP)[]) {
    const r = centimetres(mt[k], `The top’s ${k}`);
    if (!r.ok) return r;
    top[k] = r.value;
  }
  const bottom = {} as Record<keyof typeof BOTTOM, number | null>;
  for (const k of Object.keys(BOTTOM) as (keyof typeof BOTTOM)[]) {
    const r = centimetres(mb[k], `The bottom’s ${k}`);
    if (!r.ok) return r;
    bottom[k] = r.value;
  }
  const t = obj(b['timeline']);
  const timeline = {} as Record<(typeof MILESTONES)[number], string | null>;
  for (const k of MILESTONES) {
    const r = day(t[k], `The ${k} date`);
    if (!r.ok) return r;
    timeline[k] = r.value;
  }
  const bu = obj(b['budget']);
  const cap = rupees(bu['cap'], 'The budget cap');
  if (!cap.ok) return cap;
  const adv = bu['advancePct'] ?? 50;
  if (typeof adv !== 'number' || !Number.isInteger(adv) || adv < 0 || adv > 100) return fail('The advance is a whole percentage from 0 to 100');
  const bi = obj(bu['items']);
  const items = {} as Record<keyof typeof ITEMS, number | null>;
  for (const k of Object.keys(ITEMS) as (keyof typeof ITEMS)[]) {
    const r = rupees(bi[k], `The ${k} cost`);
    if (!r.ok) return r;
    items[k] = r.value;
  }
  const d = obj(b['design']);
  const fit = d['fit'] === null || d['fit'] === undefined || d['fit'] === '' ? null : d['fit'];
  if (fit !== null && !(FITS as readonly unknown[]).includes(fit)) return fail('fit is slim, regular, relaxed, period or not set');
  const fabric = words(d['fabric'], 'The fabric', 120);
  const colour = words(d['colour'], 'The colour', 120);
  const scene = words(d['scene'], 'The scene or occasion', 200);
  const notes = words(d['notes'], 'The design notes', 2000);
  for (const r of [fabric, colour, scene, notes]) if (!r.ok) return r;
  return {
    ok: true,
    value: {
      gender: gender as string | null, role: role.value, photoFileId: photo.value, unit,
      garments: { top: gt ?? [], bottom: gb ?? [] }, custom: { top: ct ?? [], bottom: cb ?? [] },
      measurements: { top, bottom }, timeline,
      budget: { cap: cap.value, advancePct: adv, items },
      design: { fit: fit as string | null, fabric: fabric.ok ? fabric.value : null, colour: colour.ok ? colour.value : null, scene: scene.ok ? scene.value : null, notes: notes.ok ? notes.value : null },
    },
  };
}

const PROFILE_SELECT = `p.gender, p.role, p.photo_file_id, p.unit, p.garments_top, p.garments_bottom, p.custom_top, p.custom_bottom,
  ${[...Object.values(TOP), ...Object.values(BOTTOM)].map((c) => `p.${c}::float8 as ${c}`).join(', ')},
  ${MILESTONES.map((k) => `to_char(p.${k}_on, 'YYYY-MM-DD') as ${k}_on`).join(', ')},
  p.budget_cap_inr::float8 as budget_cap_inr, p.advance_pct,
  ${Object.values(ITEMS).map((c) => `p.${c}::float8 as ${c}`).join(', ')},
  p.fit, p.fabric, p.colour, p.scene, p.notes, p.updated_at`;

type Row = Record<string, unknown>;

function profileJson(r: Row): Record<string, unknown> {
  const num = (k: string): number | null => (r[k] === null || r[k] === undefined ? null : Number(r[k]));
  const pick = <K extends string>(map: Record<K, string>): Record<K, number | null> =>
    Object.fromEntries(Object.entries(map).map(([k, c]) => [k, num(c as string)])) as Record<K, number | null>;
  return {
    gender: r['gender'] ?? null, role: r['role'] ?? null, photoFileId: r['photo_file_id'] ?? null, unit: r['unit'],
    garments: { top: r['garments_top'] ?? [], bottom: r['garments_bottom'] ?? [] },
    custom: { top: r['custom_top'] ?? [], bottom: r['custom_bottom'] ?? [] },
    measurements: { top: pick(TOP), bottom: pick(BOTTOM) },
    timeline: Object.fromEntries(MILESTONES.map((k) => [k, r[`${k}_on`] ?? null])),
    budget: { cap: num('budget_cap_inr'), advancePct: Number(r['advance_pct']), items: pick(ITEMS) },
    design: { fit: r['fit'] ?? null, fabric: r['fabric'] ?? null, colour: r['colour'] ?? null, scene: r['scene'] ?? null, notes: r['notes'] ?? null },
    updatedAt: r['updated_at'] instanceof Date ? r['updated_at'].toISOString() : String(r['updated_at']),
  };
}

/* ── reference board items ── */

interface Point { x: number; y: number; note: string }

function points(v: unknown): Result<Point[]> {
  if (!Array.isArray(v)) return fail('points must be a list');
  if (v.length > 30) return fail('a picture holds up to 30 points');
  const out: Point[] = [];
  for (const p of v) {
    const o = obj(p);
    const x = o['x'];
    const y = o['y'];
    const note = o['note'] ?? '';
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) return fail('a point is where on the picture it is, 0 to 100 across and down');
    if (typeof note !== 'string' || note.length > 120) return fail('a point’s note holds up to 120 characters');
    out.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, note: note.trim() });
  }
  return { ok: true, value: out };
}

function look(v: unknown, what: string, min: number, max: number): Result<number> {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? { ok: true, value: v } : fail(`${what} is a whole number from ${min} to ${max}`);
}

interface BoardRow {
  id: string; name: string; project_label: string | null; movie: string | null; scene: string | null; client_id: string | null; created_at: Date;
  /** 0193 · the Pinterest board it was last imported from. */
  pinterest_board_id: string | null; pinterest_board_name: string | null; pinterest_imported_at: Date | null;
}
interface ItemRow {
  id: string; board_id: string; kind: string; file_id: string | null; pin_url: string | null; caption: string | null; category: string;
  project_label: string | null; movie: string | null; scene: string | null; client_id: string | null; points: Point[];
  brightness: number; contrast: number; saturation: number; grayscale: boolean; created_at: Date;
  /** 0178 · sir's 7 December board: the pin's remark and its place in Plan your mood board. */
  remark: string | null; plan_slot: number | null;
  /** 0193 · the Pinterest pin it was imported as, or the generated picture it was saved from (and the model that drew it). */
  pinterest_pin_id?: string | null; generation_id?: string | null; generation_model?: string | null;
}

const itemJson = (i: ItemRow) => ({
  id: i.id, kind: i.kind, fileId: i.file_id, pinUrl: i.pin_url, caption: i.caption, category: i.category,
  projectLabel: i.project_label, movie: i.movie, scene: i.scene, clientId: i.client_id, points: i.points,
  look: { brightness: i.brightness, contrast: i.contrast, saturation: i.saturation, grayscale: i.grayscale },
  createdAt: new Date(i.created_at).toISOString(),
  remark: i.remark, planSlot: i.plan_slot,
  pinterestPinId: i.pinterest_pin_id ?? null, generationId: i.generation_id ?? null,
  /** 0227 · the address Pinterest's own embed draws this pin from, or null (no link, or a pin.it link only Pinterest resolves). */
  pinEmbed: i.kind === 'pin' ? pinEmbedUrl(i.pin_url) : null,
  madeBy: i.generation_model == null ? null : imageModelLabel(i.generation_model),
});

async function boardTags(tx: OrgTx, b: Record<string, unknown>, partial: boolean): Promise<Result<Partial<{ name: string; project_label: string | null; movie: string | null; scene: string | null; client_id: string | null }>>> {
  const out: Partial<{ name: string; project_label: string | null; movie: string | null; scene: string | null; client_id: string | null }> = {};
  if (!partial || b['name'] !== undefined) {
    const name = typeof b['name'] === 'string' ? b['name'].trim() : '';
    if (name === '' || name.length > 60) return fail('Name the board (60 characters or fewer).');
    out.name = name;
  }
  for (const [key, col, what] of [['projectLabel', 'project_label', 'The project'], ['movie', 'movie', 'The movie'], ['scene', 'scene', 'The scene']] as const) {
    if (partial && b[key] === undefined) continue;
    const r = words(b[key], what, 120);
    if (!r.ok) return r;
    out[col] = r.value;
  }
  if (!partial || b['clientId'] !== undefined) {
    const c = await clientRef(tx, b['clientId'], 'The character');
    if (!c.ok) return c;
    out.client_id = c.value;
  }
  return { ok: true, value: out };
}

export function registerMadeToMeasure(app: FastifyInstance, orgRoute: OrgRouteWrapper, followShortLink: ShortLinkResolver): void {
  app.get('/v1/made-to-measure', orgRoute(async ({ tx }) => {
    const rows = await tx.unsafe<Row[]>(`
      select pc.id as client_id, pc.name, pc.note, p.client_id as has_profile, ${PROFILE_SELECT},
             (select count(*)::int from made_to_measure_refs r where r.client_id = pc.id) as ref_count
      from personal_clients pc left join made_to_measure_profiles p on p.client_id = pc.id
      order by pc.created_at, pc.id`);
    return {
      clients: rows.map((r) => ({
        id: r['client_id'], name: r['name'], note: r['note'] ?? null, refCount: Number(r['ref_count']),
        profile: r['has_profile'] === null ? null : profileJson(r),
      })),
    };
  }));

  app.put('/v1/made-to-measure/:clientId', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { clientId } = request.params as { clientId: string };
    const [c] = UUID.test(clientId) ? await tx`select 1 from personal_clients where id = ${clientId}::uuid` : [];
    if (c === undefined) return reply.code(404).send({ error: 'client not found' });
    const read = await readProfile(tx, request.body);
    if (!read.ok) return reply.code(400).send({ error: read.error });
    const v = read.value;
    const t = v.measurements.top;
    const bo = v.measurements.bottom;
    const tl = v.timeline;
    const it = v.budget.items;
    await tx`
      insert into made_to_measure_profiles (org_id, client_id, gender, role, photo_file_id, unit,
        garments_top, garments_bottom, custom_top, custom_bottom,
        top_shoulder_cm, top_chest_cm, top_waist_cm, top_sleeve_cm, top_neck_cm, top_length_cm,
        bottom_waist_cm, bottom_hip_cm, bottom_inseam_cm, bottom_outseam_cm, bottom_thigh_cm, bottom_rise_cm,
        measure_on, approve_on, fabric_on, fit1_on, fit2_on, deliver_on,
        budget_cap_inr, advance_pct, fabric_inr, labour_inr, trims_inr, fittings_inr, other_inr,
        fit, fabric, colour, scene, notes, created_by)
      values (${membership.orgId}, ${clientId}::uuid, ${v.gender}, ${v.role}, ${v.photoFileId}, ${v.unit},
        ${tx.array(v.garments.top)}::text[], ${tx.array(v.garments.bottom)}::text[], ${tx.array(v.custom.top)}::text[], ${tx.array(v.custom.bottom)}::text[],
        ${t.shoulder}, ${t.chest}, ${t.waist}, ${t.sleeve}, ${t.neck}, ${t.toplen},
        ${bo.waist}, ${bo.hip}, ${bo.inseam}, ${bo.outseam}, ${bo.thigh}, ${bo.rise},
        ${tl.measure}::date, ${tl.approve}::date, ${tl.fabric}::date, ${tl.fit1}::date, ${tl.fit2}::date, ${tl.deliver}::date,
        ${v.budget.cap}, ${v.budget.advancePct}, ${it.fabric}, ${it.labour}, ${it.trims}, ${it.fit}, ${it.other},
        ${v.design.fit}, ${v.design.fabric}, ${v.design.colour}, ${v.design.scene}, ${v.design.notes}, ${membership.userId}::uuid)
      on conflict (client_id) do update set
        gender = excluded.gender, role = excluded.role, photo_file_id = excluded.photo_file_id, unit = excluded.unit,
        garments_top = excluded.garments_top, garments_bottom = excluded.garments_bottom, custom_top = excluded.custom_top, custom_bottom = excluded.custom_bottom,
        top_shoulder_cm = excluded.top_shoulder_cm, top_chest_cm = excluded.top_chest_cm, top_waist_cm = excluded.top_waist_cm,
        top_sleeve_cm = excluded.top_sleeve_cm, top_neck_cm = excluded.top_neck_cm, top_length_cm = excluded.top_length_cm,
        bottom_waist_cm = excluded.bottom_waist_cm, bottom_hip_cm = excluded.bottom_hip_cm, bottom_inseam_cm = excluded.bottom_inseam_cm,
        bottom_outseam_cm = excluded.bottom_outseam_cm, bottom_thigh_cm = excluded.bottom_thigh_cm, bottom_rise_cm = excluded.bottom_rise_cm,
        measure_on = excluded.measure_on, approve_on = excluded.approve_on, fabric_on = excluded.fabric_on,
        fit1_on = excluded.fit1_on, fit2_on = excluded.fit2_on, deliver_on = excluded.deliver_on,
        budget_cap_inr = excluded.budget_cap_inr, advance_pct = excluded.advance_pct, fabric_inr = excluded.fabric_inr,
        labour_inr = excluded.labour_inr, trims_inr = excluded.trims_inr, fittings_inr = excluded.fittings_inr, other_inr = excluded.other_inr,
        fit = excluded.fit, fabric = excluded.fabric, colour = excluded.colour, scene = excluded.scene, notes = excluded.notes,
        updated_at = now()`;
    const [row] = await tx.unsafe<Row[]>(`select ${PROFILE_SELECT} from made_to_measure_profiles p where p.client_id = $1::uuid`, [clientId]);
    return { profile: row === undefined ? null : profileJson(row) };
  }));

  app.get('/v1/made-to-measure/:clientId/refs', orgRoute(async ({ tx, request, reply }) => {
    const { clientId } = request.params as { clientId: string };
    const [c] = UUID.test(clientId) ? await tx`select 1 from personal_clients where id = ${clientId}::uuid` : [];
    if (c === undefined) return reply.code(404).send({ error: 'client not found' });
    const refs = await tx<{ id: string; file_id: string; caption: string | null; created_at: Date }[]>`
      select id, file_id, caption, created_at from made_to_measure_refs where client_id = ${clientId}::uuid order by created_at, id`;
    return { refs: refs.map((r) => ({ id: r.id, fileId: r.file_id, caption: r.caption, createdAt: new Date(r.created_at).toISOString() })) };
  }));

  app.post('/v1/made-to-measure/:clientId/refs', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { clientId } = request.params as { clientId: string };
    const [c] = UUID.test(clientId) ? await tx`select 1 from personal_clients where id = ${clientId}::uuid` : [];
    if (c === undefined) return reply.code(404).send({ error: 'client not found' });
    const b = obj(request.body);
    const file = await pictureFile(tx, b['fileId'], 'The reference');
    if (!file.ok) return reply.code(400).send({ error: file.error });
    if (file.value === null) return reply.code(400).send({ error: 'Add a picture.' });
    const caption = words(b['caption'], 'The caption', 120);
    if (!caption.ok) return reply.code(400).send({ error: caption.error });
    const [count] = await tx<{ n: number }[]>`select count(*)::int as n from made_to_measure_refs where client_id = ${clientId}::uuid`;
    if ((count?.n ?? 0) >= MAX_REFS) return reply.code(400).send({ error: `Limit of ${MAX_REFS} images reached` });
    const [r] = await tx<{ id: string }[]>`insert into made_to_measure_refs (org_id, client_id, file_id, caption, created_by)
      values (${membership.orgId}, ${clientId}::uuid, ${file.value}::uuid, ${caption.value}, ${membership.userId}::uuid)
      on conflict (client_id, file_id) do nothing returning id`;
    if (r === undefined) return reply.code(409).send({ error: 'That picture is already one of this client’s references.' });
    return reply.code(201).send({ id: r.id });
  }));

  app.patch('/v1/made-to-measure/refs/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const caption = words(obj(request.body)['caption'], 'The caption', 120);
    if (!caption.ok) return reply.code(400).send({ error: caption.error });
    const [r] = UUID.test(id) ? await tx<{ id: string }[]>`update made_to_measure_refs set caption = ${caption.value} where id = ${id}::uuid returning id` : [];
    return r === undefined ? reply.code(404).send({ error: 'reference not found' }) : { id: r.id, caption: caption.value };
  }));

  app.delete('/v1/made-to-measure/refs/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [r] = UUID.test(id) ? await tx<{ id: string }[]>`delete from made_to_measure_refs where id = ${id}::uuid returning id` : [];
    return r === undefined ? reply.code(404).send({ error: 'reference not found' }) : reply.code(204).send(undefined);
  }));

  /* ── reference boards ── */

  app.get('/v1/reference-boards', orgRoute(async ({ tx }) => {
    const boards = await tx<BoardRow[]>`select id, name, project_label, movie, scene, client_id, created_at,
      pinterest_board_id, pinterest_board_name, pinterest_imported_at from reference_boards order by created_at desc, id desc`;
    const items = boards.length === 0 ? [] : await tx<ItemRow[]>`
      select i.id, i.board_id, i.kind, i.file_id, i.pin_url, i.caption, i.category, i.project_label, i.movie, i.scene, i.client_id, i.points,
             i.brightness, i.contrast, i.saturation, i.grayscale, i.created_at, i.remark, i.plan_slot,
             i.pinterest_pin_id, i.generation_id, g.model as generation_model
      from reference_board_items i left join image_generations g on g.id = i.generation_id
      where i.board_id = any(${boards.map((b) => b.id)}::uuid[]) order by i.created_at, i.id`;
    return {
      boards: boards.map((b) => ({
        id: b.id, name: b.name, projectLabel: b.project_label, movie: b.movie, scene: b.scene, clientId: b.client_id,
        createdAt: new Date(b.created_at).toISOString(), items: items.filter((i) => i.board_id === b.id).map(itemJson),
        pinterest: b.pinterest_board_id === null || b.pinterest_board_name === null || b.pinterest_imported_at === null ? null : {
          boardId: b.pinterest_board_id, name: b.pinterest_board_name, importedAt: new Date(b.pinterest_imported_at).toISOString(),
        },
      })),
    };
  }));

  app.post('/v1/reference-boards', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const tags = await boardTags(tx, obj(request.body), false);
    if (!tags.ok) return reply.code(400).send({ error: tags.error });
    const t = tags.value;
    const [b] = await tx<{ id: string }[]>`insert into reference_boards (org_id, name, project_label, movie, scene, client_id, created_by)
      values (${membership.orgId}, ${t.name ?? ''}, ${t.project_label ?? null}, ${t.movie ?? null}, ${t.scene ?? null}, ${t.client_id ?? null}, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ id: b?.id });
  }));

  app.patch('/v1/reference-boards/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [found] = UUID.test(id) ? await tx`select 1 from reference_boards where id = ${id}::uuid` : [];
    if (found === undefined) return reply.code(404).send({ error: 'board not found' });
    const tags = await boardTags(tx, obj(request.body), true);
    if (!tags.ok) return reply.code(400).send({ error: tags.error });
    const t = tags.value;
    await tx`update reference_boards set
      name = coalesce(${t.name ?? null}, name),
      project_label = case when ${t.project_label !== undefined} then ${t.project_label ?? null} else project_label end,
      movie = case when ${t.movie !== undefined} then ${t.movie ?? null} else movie end,
      scene = case when ${t.scene !== undefined} then ${t.scene ?? null} else scene end,
      client_id = case when ${t.client_id !== undefined} then ${t.client_id ?? null}::uuid else client_id end,
      updated_at = now()
      where id = ${id}::uuid`;
    return { id };
  }));

  app.delete('/v1/reference-boards/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [b] = UUID.test(id) ? await tx<{ id: string }[]>`delete from reference_boards where id = ${id}::uuid returning id` : [];
    return b === undefined ? reply.code(404).send({ error: 'board not found' }) : reply.code(204).send(undefined);
  }));

  app.post('/v1/reference-boards/:id/items', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [board] = UUID.test(id) ? await tx`select 1 from reference_boards where id = ${id}::uuid` : [];
    if (board === undefined) return reply.code(404).send({ error: 'board not found' });
    const b = obj(request.body);
    const kind = b['kind'];
    if (kind !== 'image' && kind !== 'pin') return reply.code(400).send({ error: 'kind is image or pin' });
    const file = await pictureFile(tx, b['fileId'], 'The picture');
    if (!file.ok) return reply.code(400).send({ error: file.error });
    if (kind === 'image' && file.value === null) return reply.code(400).send({ error: 'An image needs its picture.' });
    let pinUrl: string | null = null;
    if (kind === 'pin') {
      const raw = typeof b['pinUrl'] === 'string' ? b['pinUrl'].trim() : '';
      if (!PIN_URL.test(raw) || raw.length > 500) return reply.code(400).send({ error: 'Paste a Pinterest link: https://pin.it/… or pinterest.com/pin/…' });
      if (b['consent'] !== true) return reply.code(400).send({ error: 'Say the picture belongs to its creator on Pinterest and is kept as an internal reference.' });
      // A pin.it link is kept as the pin it leads to, so Pinterest's embed can draw it; one that leads elsewhere, or
      // nowhere, is kept as pasted and said in words.
      const followed = shortLinkCode(raw) === null ? null : await pinterestLinkFollowing(raw, followShortLink);
      pinUrl = followed?.ok === true && followed.kind === 'pin' ? followed.url : raw;
    }
    const category = b['category'] ?? 'other';
    if (!(CATEGORIES as readonly unknown[]).includes(category)) return reply.code(400).send({ error: `category is one of ${CATEGORIES.join(', ')}` });
    const caption = words(b['caption'], 'The caption', 200);
    if (!caption.ok) return reply.code(400).send({ error: caption.error });
    const tags = await boardTags(tx, { name: 'x', ...b }, false);
    if (!tags.ok) return reply.code(400).send({ error: tags.error });
    const t = tags.value;
    const [row] = await tx<{ id: string }[]>`
      insert into reference_board_items (org_id, board_id, kind, file_id, pin_url, pin_consented_at, caption, category,
        project_label, movie, scene, client_id, points, brightness, contrast, saturation, grayscale, created_by)
      values (${membership.orgId}, ${id}::uuid, ${kind}, ${file.value}, ${pinUrl}, ${kind === 'pin' ? new Date() : null}, ${caption.value}, ${category as string},
        ${t.project_label ?? null}, ${t.movie ?? null}, ${t.scene ?? null}, ${t.client_id ?? null}, ${tx.json([])}, 100, 100, 100, false, ${membership.userId}::uuid)
      returning id`;
    return reply.code(201).send({ id: row?.id });
  }));

  app.patch('/v1/reference-board-items/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [it] = UUID.test(id) ? await tx<{ kind: string; file_id: string | null }[]>`select kind, file_id from reference_board_items where id = ${id}::uuid` : [];
    if (it === undefined) return reply.code(404).send({ error: 'item not found' });
    const b = obj(request.body);
    const set: Record<string, unknown> = {};
    if (b['caption'] !== undefined) {
      const r = words(b['caption'], 'The caption', 200);
      if (!r.ok) return reply.code(400).send({ error: r.error });
      set['caption'] = r.value;
    }
    if (b['category'] !== undefined) {
      if (!(CATEGORIES as readonly unknown[]).includes(b['category'])) return reply.code(400).send({ error: `category is one of ${CATEGORIES.join(', ')}` });
      set['category'] = b['category'];
    }
    const tags = await boardTags(tx, b, true);
    if (!tags.ok) return reply.code(400).send({ error: tags.error });
    Object.assign(set, tags.value);
    delete set['name'];
    if (b['points'] !== undefined) {
      const p = points(b['points']);
      if (!p.ok) return reply.code(400).send({ error: p.error });
      set['points'] = tx.json(p.value as unknown as Parameters<typeof tx.json>[0]);
    }
    if (b['look'] !== undefined) {
      const l = obj(b['look']);
      const br = look(l['brightness'], 'Brightness', 50, 150);
      const co = look(l['contrast'], 'Contrast', 50, 150);
      const sa = look(l['saturation'], 'Saturation', 0, 200);
      for (const r of [br, co, sa]) if (!r.ok) return reply.code(400).send({ error: r.error });
      if (typeof l['grayscale'] !== 'boolean') return reply.code(400).send({ error: 'grayscale is true or false' });
      Object.assign(set, { brightness: br.ok ? br.value : 100, contrast: co.ok ? co.value : 100, saturation: sa.ok ? sa.value : 100, grayscale: l['grayscale'] });
    }
    if (b['fileId'] !== undefined) {
      // A pin's picture, added on its card; an image keeps the picture it was made with.
      if (it.kind !== 'pin') return reply.code(400).send({ error: 'Only a pin’s picture is added afterwards.' });
      const f = await pictureFile(tx, b['fileId'], 'The picture');
      if (!f.ok) return reply.code(400).send({ error: f.error });
      set['file_id'] = f.value;
    }
    if (Object.keys(set).length > 0) {
      await tx`update reference_board_items set ${tx(set as Record<string, string>)}, updated_at = now() where id = ${id}::uuid`;
    }
    const [row] = await tx<ItemRow[]>`
      select id, board_id, kind, file_id, pin_url, caption, category, project_label, movie, scene, client_id, points,
             brightness, contrast, saturation, grayscale, created_at, remark, plan_slot
      from reference_board_items where id = ${id}::uuid`;
    return row === undefined ? reply.code(404).send({ error: 'item not found' }) : { item: itemJson(row) };
  }));

  app.delete('/v1/reference-board-items/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [r] = UUID.test(id) ? await tx<{ id: string }[]>`delete from reference_board_items where id = ${id}::uuid returning id` : [];
    return r === undefined ? reply.code(404).send({ error: 'item not found' }) : reply.code(204).send(undefined);
  }));
}
