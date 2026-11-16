/**
 * WHAT EACH TAB OF A WORKSHOP'S PROFILE SENDS (preview25 layers 24–25; Update 3,
 * Prompt 3b). Every send writes ONE `tailor_requests` row with its items and its
 * first message, in the same transaction as whatever it records — so a send
 * that fails half-way leaves nothing behind, and every sent thing is visible at
 * /tailor-requests (see `tailor/requests.ts`).
 *
 * Each tab validates different things, so each send is its own route:
 *
 *   Measurement Guide     POST /v1/vendors/:id/measurement-guides, then POST /v1/measurement-guides/:id/send
 *   Measurement Glossary  POST /v1/vendors/:id/glossary-sends   (snapshots pom_definitions, attaches the chart)
 *   Moodboard             POST /v1/vendors/:id/moodboard-sends  (moodboard images and rendered looks, by id)
 *   Raw Material          POST /v1/vendors/:id/raw-material-sends (to the workshop, admin or chosen members)
 *   Inventory             POST /v1/vendors/:id/inventory-sends  (dispatches everything earmarked)
 *   Budgeting             PUT  /v1/vendors/:id/budget-lines, POST /v1/vendors/:id/budget-sends
 *   Shipping              POST /v1/vendors/:id/shipments        (a shipment from the workshop)
 *
 * The production is the Working-on one: `?projectId=`, which the web proxy sets
 * from the session cookie the Working-on bar writes.
 *
 * ── NOTHING ESTIMATED, NOTHING CONVERTED ON THE WAY IN ──
 *
 * A guide value is stored as typed, with the unit the person used. The only
 * conversion is the size-chart prefill, which says it is one, and which turns
 * the performer's centimetres into the performer's own preferred unit.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, attachImage, projectIdOf, readFields, unknownFields } from '../library.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { productionBreakdown, productionCharacters } from '../tailor/production.js';
import { MessageTooLong, money, subjectOf, writeRequest, type NewFile, type NewItem } from '../tailor/requests.js';
import { BODY_REGIONS } from './measurement-specs.js';

const SCENE_KEY = /^(p|m|a):[0-9a-z]+$/;
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const CURRENCY = /^[A-Z]{3}$/;

/**
 * THE NINE BUILT-IN GARMENT TYPES AND THEIR POINTS — preview25's `GARMENT_MEAS`
 * (design line 16360), copied exactly. A constant in code, not rows seeded per
 * organisation: a per-org copy is the fresh-org trap CLAUDE.md records
 * (`seedVocabulary`). `garment_measure_types` holds only what a person added.
 */
export const GARMENT_MEAS: Readonly<Record<string, readonly string[]>> = {
  Trouser: ['Waist', 'Hip', 'Rise', 'Thigh', 'Knee', 'Bottom opening', 'Inseam', 'Outseam'],
  Jeans: ['Waist', 'Hip', 'Front rise', 'Back rise', 'Thigh', 'Knee', 'Leg opening', 'Inseam'],
  Jacket: ['Chest', 'Waist', 'Shoulder', 'Sleeve', 'Bicep', 'Cuff', 'Back length', 'Across back'],
  Shirt: ['Neck', 'Chest', 'Waist', 'Shoulder', 'Sleeve', 'Cuff', 'Length'],
  'T-shirt': ['Chest', 'Shoulder', 'Sleeve', 'Length', 'Neck width'],
  Hoodie: ['Chest', 'Shoulder', 'Sleeve', 'Length', 'Hood height', 'Cuff'],
  Blazer: ['Chest', 'Waist', 'Hip', 'Shoulder', 'Sleeve', 'Back length', 'Lapel width'],
  'Casual blazer': ['Chest', 'Waist', 'Shoulder', 'Sleeve', 'Length'],
  Tuxedo: ['Neck', 'Chest', 'Waist', 'Hip', 'Shoulder', 'Sleeve', 'Jacket length', 'Trouser waist', 'Inseam', 'Lapel style'],
};

/**
 * WHICH SIZE-CHART COLUMN A POINT IS. One mapping, in code (Update 3): a point
 * with no column here is left empty — never estimated from another.
 */
export const MEAS_MAP: Readonly<Record<string, string>> = {
  Chest: 'chest_cm', Waist: 'waist_cm', 'Trouser waist': 'waist_cm', Hip: 'hips_cm', Shoulder: 'shoulder_width_cm',
  Sleeve: 'sleeve_length_cm', Inseam: 'inseam_cm', Neck: 'neck_cm', Thigh: 'thigh_cm',
};

/** 2.54 cm to the inch, exactly (the international inch, 1959). One decimal, as the size chart is kept. */
export function inUnit(cm: number, unit: 'cm' | 'in'): string {
  return (unit === 'in' ? cm / 2.54 : cm).toFixed(1);
}

/**
 * VOLUMETRIC WEIGHT, the courier industry's divisor: L × W × H in centimetres
 * over 5,000 gives kilograms. The chargeable weight is the larger of that and
 * the box's actual weight.
 */
export function volumetricKg(lengthCm: number, widthCm: number, heightCm: number): number {
  return Math.round((lengthCm * widthCm * heightCm / 5000) * 10) / 10;
}

interface Context { vendorId: string; vendorName: string; vendorAddress: string | null; projectId: string; projectTitle: string }

/** The workshop in the path and the Working-on production in `?projectId=`, both read through RLS. */
async function contextOf(tx: OrgTx, request: FastifyRequest): Promise<Context | { status: number; error: string }> {
  const vendorId = (request.params as { id: string }).id;
  if (!UUID.test(vendorId)) return { status: 400, error: 'vendor id must be a uuid' };
  const projectId = projectIdOf(request.query);
  if (projectId === null) return { status: 400, error: 'projectId query parameter is required' };
  const [v] = await tx<{ name: string; address: string | null }[]>`select name, address from vendors where id = ${vendorId}::uuid`;
  if (v === undefined) return { status: 404, error: 'vendor not found' };
  const [p] = await tx<{ title: string }[]>`select title from projects where id = ${projectId}::uuid`;
  if (p === undefined) return { status: 404, error: 'project not found' };
  return { vendorId, vendorName: v.name, vendorAddress: v.address, projectId, projectTitle: p.title };
}

/** A send's failure that a person can act on, or rethrow. */
function tooLong(error: unknown): string | null {
  return error instanceof MessageTooLong ? error.message : null;
}

/**
 * ONE WRITER AT A TIME PER WORKSHOP AND PRODUCTION for the budget lines. A save
 * replaces every draft line; two overlapping saves under READ COMMITTED would
 * each delete only what was committed before they began and both insert, so
 * the page's autosave and its Send could leave every line twice. The lock is
 * released with the transaction.
 */
async function lockBudget(tx: OrgTx, vendorId: string, projectId: string): Promise<void> {
  await tx`select pg_advisory_xact_lock(hashtextextended(${`tailor_budget:${vendorId}:${projectId}`}, 0))`;
}

const fileNameFor = (base: string, mediaType: string): string => {
  const ext = mediaType === 'application/pdf' ? 'pdf' : mediaType.split('/')[1] ?? 'img';
  return `${base.replace(/[^A-Za-z0-9 ._-]/g, '_').slice(0, 180) || 'file'}.${ext === 'jpeg' ? 'jpg' : ext}`;
};

export function registerTailorSends(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  /* ── the production's breakdown, as the tabs read it ───────────────────── */

  app.get('/v1/projects/:id/tailor-breakdown', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    return productionBreakdown(tx, projectId);
  }));

  /* ── garment types: nine built in, and the org's own ───────────────────── */

  const garmentTypes = async (tx: OrgTx) => {
    const own = await tx<{ id: string; name: string; points: string[]; who: string | null; email: string }[]>`
      select g.id, g.name, g.points, u.display_name as who, u.email
      from garment_measure_types g left join users u on u.id = g.created_by order by lower(g.name) asc, g.id asc`;
    return [
      ...Object.entries(GARMENT_MEAS).map(([name, points]) => ({ id: null, name, points, builtin: true, createdBy: null })),
      ...own.map((g) => ({ id: g.id, name: g.name, points: g.points, builtin: false, createdBy: g.who ?? g.email })),
    ];
  };

  app.get('/v1/garment-measure-types', orgRoute(async ({ tx }) => ({ types: await garmentTypes(tx) })));

  app.post('/v1/garment-measure-types', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['name', 'points']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'name', column: 'name', kind: 'text', max: 40, required: true },
      { key: 'points', column: 'points', kind: 'list', item: 'text', itemMax: 40, maxItems: 24, required: true },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const name = read.values.get('name') as string;
    const points = read.values.get('points') as string[];
    if (points.length === 0) return reply.code(400).send({ error: 'give at least one measurement point' });
    if (Object.keys(GARMENT_MEAS).some((n) => n.toLowerCase() === name.toLowerCase())) {
      return reply.code(409).send({ error: `${name} is already one of the built-in types` });
    }
    try {
      await tx.savepoint((sp) => sp`
        insert into garment_measure_types (org_id, name, points, created_by)
        values (${membership.orgId}::uuid, ${name}, ${sp.array(points)}, ${membership.userId}::uuid)`);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: `${name} is already a type` });
      throw error;
    }
    return reply.code(201).send({ types: await garmentTypes(tx) });
  }));

  /* ── the size-chart prefill ─────────────────────────────────────────────── */

  app.get('/v1/projects/:id/measurement-prefill', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const raw = (request.query as { characterIds?: string }).characterIds ?? '';
    const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => s !== ''))];
    if (ids.length > 50 || ids.some((id) => !UUID.test(id))) return reply.code(400).send({ error: 'characterIds must be up to 50 uuids, comma-separated' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    if (ids.length === 0) return { characters: [] };
    const rows = await tx<(Record<string, string | null> & { character_id: string; performer: string | null; preferred_unit: string | null })[]>`
      select c.id as character_id, pf.name as performer, pm.preferred_unit,
             pm.chest_cm::text, pm.waist_cm::text, pm.hips_cm::text, pm.shoulder_width_cm::text,
             pm.sleeve_length_cm::text, pm.inseam_cm::text, pm.neck_cm::text, pm.thigh_cm::text
      from characters c
      left join character_performers cp on cp.character_id = c.id
      left join performers pf on pf.id = cp.performer_id
      left join performer_measurements pm on pm.performer_id = cp.performer_id
      where c.project_id = ${projectId}::uuid and c.id = any(${ids}::uuid[])`;
    return {
      characters: rows.map((r) => {
        const unit = r.preferred_unit === 'in' ? 'in' : 'cm';
        const values: Record<string, string> = {};
        for (const [point, column] of Object.entries(MEAS_MAP)) {
          const cm = r[column];
          if (cm !== null && cm !== undefined) values[point] = inUnit(Number(cm), unit);
        }
        return {
          characterId: r.character_id, performer: r.performer,
          /** Null when nobody is linked or the performer has no sizes: then nothing is prefilled. */
          unit: r.preferred_unit === null ? null : unit,
          values,
        };
      }),
    };
  }));

  /* ── measurement guides ─────────────────────────────────────────────────── */

  app.get('/v1/vendors/:id/measurement-guides', orgRoute(async ({ tx, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const rows = await tx<{
      id: string; scene_key: string | null; shot: string | null; request_id: string; sent_at: Date | string; characters: string[] | null;
    }[]>`
      select g.id, g.scene_key, g.shot, g.request_id, r.created_at as sent_at,
             (select array_agg(distinct c.canonical_name order by c.canonical_name) from measurement_guide_values v
               join characters c on c.id = v.character_id where v.guide_id = g.id) as characters
      from measurement_guides g join tailor_requests r on r.id = g.request_id
      where g.vendor_id = ${ctx.vendorId}::uuid and g.project_id = ${ctx.projectId}::uuid
      order by r.created_at desc, g.id desc`;
    return {
      guides: rows.map((g) => ({
        id: g.id, sceneKey: g.scene_key, shot: g.shot, requestId: g.request_id,
        sentAt: g.sent_at instanceof Date ? g.sent_at.toISOString() : String(g.sent_at), characters: g.characters ?? [],
      })),
    };
  }));

  /**
   * A guide as filled in: per character, per garment type, the values typed (or
   * prefilled, and saying so), and at most one image. Written unsent; the send
   * route turns it into a request.
   */
  app.post('/v1/vendors/:id/measurement-guides', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['sceneKey', 'shot', 'characters']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'shot', column: 'shot', kind: 'text', max: 80 }], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const sceneKey = body['sceneKey'] ?? null;
    if (sceneKey !== null && (typeof sceneKey !== 'string' || !SCENE_KEY.test(sceneKey))) {
      return reply.code(400).send({ error: 'sceneKey must be a derived scene key (p:, m: or a:), never a scene row id' });
    }
    const chars = body['characters'];
    if (!Array.isArray(chars) || chars.length === 0 || chars.length > 30) {
      return reply.code(400).send({ error: 'choose one to thirty characters' });
    }
    const types = new Map((await garmentTypes(tx)).map((t) => [t.name, t.points]));
    const known = new Map((await productionCharacters(tx, ctx.projectId)).map((c) => [c.id, c]));
    const parsed: { characterId: string; values: { garment: string; point: string; value: string; source: string }[];
      image: Record<string, unknown> | null }[] = [];
    for (const [i, raw] of chars.entries()) {
      if (typeof raw !== 'object' || raw === null) return reply.code(400).send({ error: `character ${i + 1} must be an object` });
      const c = raw as Record<string, unknown>;
      const characterId = c['characterId'];
      if (typeof characterId !== 'string' || !known.has(characterId)) {
        return reply.code(404).send({ error: `character ${i + 1} is not in this production` });
      }
      if (parsed.some((x) => x.characterId === characterId)) return reply.code(400).send({ error: 'a character appears twice' });
      const values = c['values'] ?? [];
      if (!Array.isArray(values) || values.length > 300) return reply.code(400).send({ error: 'values must be a list of up to 300' });
      const out: { garment: string; point: string; value: string; source: string }[] = [];
      for (const v of values) {
        const { garment, point, value, source } = (v ?? {}) as Record<string, unknown>;
        if (typeof garment !== 'string' || !types.has(garment)) return reply.code(400).send({ error: `unknown garment type: ${String(garment)}` });
        if (typeof point !== 'string' || !(types.get(garment) ?? []).includes(point)) {
          return reply.code(400).send({ error: `${String(point)} is not a point of ${garment}` });
        }
        if (typeof value !== 'string' || value.trim() === '' || value.trim().length > 20) {
          return reply.code(400).send({ error: `${garment} ${point}: a value is 1 to 20 characters, as typed` });
        }
        if (source !== 'typed' && source !== 'size_chart') return reply.code(400).send({ error: 'source must be typed or size_chart' });
        if (out.some((x) => x.garment === garment && x.point === point)) return reply.code(400).send({ error: `${garment} ${point} is given twice` });
        out.push({ garment, point, value: value.trim(), source });
      }
      const image = c['image'] ?? null;
      if (image !== null && (typeof image !== 'object')) return reply.code(400).send({ error: 'image must be an object' });
      parsed.push({ characterId, values: out, image: image as Record<string, unknown> | null });
    }
    const [g] = await tx<{ id: string }[]>`
      insert into measurement_guides (org_id, project_id, vendor_id, scene_key, shot, created_by)
      values (${membership.orgId}::uuid, ${ctx.projectId}::uuid, ${ctx.vendorId}::uuid, ${sceneKey as string | null},
        ${(read.values.get('shot') ?? null) as string | null}, ${membership.userId}::uuid) returning id`;
    if (g === undefined) throw new Error('impossible: the guide insert returned no row');
    for (const c of parsed) {
      for (const v of c.values) {
        await tx`
          insert into measurement_guide_values (org_id, guide_id, character_id, garment_type, point, value_text, source)
          values (${membership.orgId}::uuid, ${g.id}::uuid, ${c.characterId}::uuid, ${v.garment}, ${v.point}, ${v.value}, ${v.source})`;
      }
      if (c.image !== null) {
        const attached = await attachImage(tx, storage, membership.orgId, ctx.projectId, c.image);
        if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
        await tx`
          insert into measurement_guide_images (org_id, guide_id, character_id, storage_key, sha256, media_type, byte_size)
          values (${membership.orgId}::uuid, ${g.id}::uuid, ${c.characterId}::uuid, ${attached.image.storageKey},
            ${attached.image.sha256}, ${attached.image.mediaType}, ${attached.image.byteSize})`;
      }
    }
    return reply.code(201).send({ guideId: g.id });
  }));

  app.post('/v1/measurement-guides/:id/send', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'guide id must be a uuid' });
    const [g] = await tx<{ project_id: string; vendor_id: string; scene_key: string | null; shot: string | null; request_id: string | null; title: string }[]>`
      select g.project_id, g.vendor_id, g.scene_key, g.shot, g.request_id, p.title
      from measurement_guides g join projects p on p.id = g.project_id where g.id = ${id}::uuid`;
    if (g === undefined) return reply.code(404).send({ error: 'guide not found' });
    if (g.request_id !== null) return reply.code(409).send({ error: 'this guide has already been sent', requestId: g.request_id });
    const values = await tx<{ character_id: string; name: string; garment_type: string; point: string; value_text: string; source: string }[]>`
      select v.character_id, c.canonical_name as name, v.garment_type, v.point, v.value_text, v.source
      from measurement_guide_values v join characters c on c.id = v.character_id
      where v.guide_id = ${id}::uuid order by c.canonical_name asc, v.garment_type asc, v.id asc`;
    const images = await tx<{ character_id: string; name: string; storage_key: string; sha256: string; media_type: string; byte_size: number }[]>`
      select i.character_id, c.canonical_name as name, i.storage_key, i.sha256, i.media_type, i.byte_size
      from measurement_guide_images i join characters c on c.id = i.character_id where i.guide_id = ${id}::uuid
      order by c.canonical_name asc`;
    const characters = [...new Map([...values, ...images].map((v) => [v.character_id, v.name])).entries()]
      .sort((a, b) => a[1].localeCompare(b[1]));
    if (characters.length === 0) return reply.code(400).send({ error: 'the guide has no characters with values or images' });
    const breakdown = g.scene_key === null ? null : await productionBreakdown(tx, g.project_id);
    const scene = g.scene_key === null ? 'All scenes'
      : ((): string => {
        const s = breakdown?.scenes.find((x) => x.key === g.scene_key);
        return s === undefined ? 'a scene no longer in the breakdown' : `Scene ${s.number}`;
      })();
    /*
     * In the order the page lists them: garment types as the type list has
     * them, points as their garment has them. The rows' ids are random uuids,
     * so the query's order says nothing about either; a type or point no longer
     * listed goes last, by name.
     */
    const types = await garmentTypes(tx);
    const typeNames = types.map((t) => t.name);
    const rank = (list: readonly string[], x: string): number => { const i = list.indexOf(x); return i === -1 ? list.length : i; };
    const lines = characters.map(([cid, name]) => {
      const mine = values.filter((v) => v.character_id === cid);
      const garments = [...new Set(mine.map((v) => v.garment_type))]
        .sort((a, b) => rank(typeNames, a) - rank(typeNames, b) || a.localeCompare(b));
      const rows = garments.map((gt) => {
        const points = types.find((t) => t.name === gt)?.points ?? [];
        const cells = mine.filter((v) => v.garment_type === gt)
          .sort((a, b) => rank(points, a.point) - rank(points, b.point) || a.point.localeCompare(b.point));
        return `  ${gt} — ${cells.map((v) => `${v.point} ${v.value_text}${v.source === 'size_chart' ? ' (size chart)' : ''}`).join(', ')}`;
      });
      return [`${name}:`, ...(rows.length === 0 ? ['  No values; see the image.'] : rows)].join('\n');
    });
    const files: NewFile[] = images.map((i) => ({
      storageKey: i.storage_key, sha256: i.sha256, mediaType: i.media_type, byteSize: i.byte_size,
      fileName: fileNameFor(i.name, i.media_type),
    }));
    try {
      const requestId = await writeRequest(tx, {
        orgId: membership.orgId, projectId: g.project_id, vendorId: g.vendor_id, kind: 'measurement_guide',
        subject: subjectOf(`Measurement guide — ${characters.length} character${characters.length === 1 ? '' : 's'} · ${g.title}`),
        note: `${scene}${g.shot === null ? '' : ` · ${g.shot}`}`,
        author: { kind: 'member', userId: membership.userId },
        items: [
          { kind: 'measurement_guide', refId: id, sceneKey: g.scene_key },
          ...characters.map(([cid]): NewItem => ({ kind: 'character', characterId: cid, sceneKey: g.scene_key })),
        ],
        message: [`${scene}${g.shot === null ? '' : ` · ${g.shot}`}`, ...lines].join('\n'),
        files,
      });
      await tx`update measurement_guides set request_id = ${requestId}::uuid where id = ${id}::uuid`;
      return reply.code(201).send({ requestId });
    } catch (error) {
      const sentence = tooLong(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
  }));

  /* ── the measurement glossary: its chart, its rows, its sends ───────────── */

  const latestChart = async (tx: OrgTx) => {
    const [c] = await tx<{
      id: string; storage_key: string; sha256: string; media_type: string; byte_size: number; removed_at: Date | string | null;
      created_at: Date | string; who: string | null; email: string;
    }[]>`
      select m.id, m.storage_key, m.sha256, m.media_type, m.byte_size, m.removed_at, m.created_at, u.display_name as who, u.email
      from measurement_charts m left join users u on u.id = m.created_by
      order by m.created_at desc, m.id desc limit 1`;
    // The newest upload is the chart in use — unless it was removed, which means no chart.
    return c === undefined || c.removed_at !== null ? null : c;
  };

  app.get('/v1/measurement-charts/latest', orgRoute(async ({ tx }) => {
    const c = await latestChart(tx);
    return {
      chart: c === null ? null : {
        id: c.id, url: storage.presignDownload(c.storage_key).url, mediaType: c.media_type, createdBy: c.who ?? c.email,
        createdAt: c.created_at instanceof Date ? c.created_at.toISOString() : String(c.created_at),
      },
    };
  }));

  app.put('/v1/measurement-charts/latest', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['sha256', 'mediaType']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
    if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
    await tx`
      insert into measurement_charts (org_id, storage_key, sha256, media_type, byte_size, created_by)
      values (${membership.orgId}::uuid, ${attached.image.storageKey}, ${attached.image.sha256}, ${attached.image.mediaType},
        ${attached.image.byteSize}, ${membership.userId}::uuid)`;
    return reply.code(201).send({ ok: true });
  }));

  /** "Remove image": the chart in use is marked removed, kept as the record of what was sent before. */
  app.delete('/v1/measurement-charts/latest', orgRoute(async ({ tx, reply }) => {
    const c = await latestChart(tx);
    if (c === null) return reply.code(404).send({ error: 'there is no chart in use' });
    await tx`update measurement_charts set removed_at = now() where id = ${c.id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /**
   * Edit a glossary row in place. The existing library routes (GET and POST in
   * measurement-specs.ts) cannot change a description or say where a row is
   * taken; this can. The CODE is the row's identity and does not follow a rename.
   * The region is the library's own vocabulary — the same list
   * `pom_definitions_body_region_valid` allows — and null says "not set".
   */
  app.patch('/v1/pom-definitions/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'measurement id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['name', 'description', 'bodyRegion']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'name', column: 'name', kind: 'text', max: 80, required: true },
      { key: 'description', column: 'description', kind: 'text', max: 300 },
      { key: 'bodyRegion', column: 'body_region', kind: 'enum', options: [...BODY_REGIONS] },
    ], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    values.push(id);
    const rows = await tx.unsafe<{ id: string; name: string; code: string; description: string | null; bodyRegion: string | null }[]>(
      `update pom_definitions set ${sets.join(', ')} where id = $${values.length}::uuid
       returning id, name, code, description, body_region as "bodyRegion"`,
      values as never[]);
    const row = rows[0];
    if (row === undefined) return reply.code(404).send({ error: 'measurement not found' });
    return { pom: row };
  }));

  /** Remove a glossary row — refused while a measurement specification still uses it. */
  app.delete('/v1/pom-definitions/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'measurement id must be a uuid' });
    const [used] = await tx<{ n: number }[]>`select count(*)::int as n from specification_poms where pom_definition_id = ${id}::uuid`;
    if ((used?.n ?? 0) > 0) {
      return reply.code(409).send({ error: `this measurement is used by ${used?.n ?? 0} specification row${used?.n === 1 ? '' : 's'}; remove it there first` });
    }
    const rows = await tx<{ id: string }[]>`delete from pom_definitions where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'measurement not found' });
    return reply.code(204).send(undefined);
  }));

  /**
   * "Log & send": the glossary AS IT STANDS, numbered in the order the table
   * shows it, snapshotted into the request — a later edit does not rewrite what
   * was sent. The chart in use, if any, is attached.
   */
  app.post('/v1/vendors/:id/glossary-sends', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const poms = await tx<{ name: string; description: string | null }[]>`
      select p.name, p.description from pom_definitions p left join measurement_categories c on c.id = p.category_id
      order by c.name asc nulls last, p.name asc, p.id asc`;
    if (poms.length === 0) return reply.code(400).send({ error: 'the glossary has no measurements to send' });
    const lines = poms.map((p, i) => `${i + 1}. ${p.name}: ${p.description ?? 'no description recorded'}`);
    const chart = await latestChart(tx);
    const files: NewFile[] = chart === null ? [] : [{
      storageKey: chart.storage_key, sha256: chart.sha256, mediaType: chart.media_type, byteSize: chart.byte_size,
      fileName: fileNameFor('measurement-chart', chart.media_type),
    }];
    try {
      const requestId = await writeRequest(tx, {
        orgId: membership.orgId, projectId: ctx.projectId, vendorId: ctx.vendorId, kind: 'glossary',
        subject: 'Measurement glossary — how we measure', note: lines.join('\n'),
        author: { kind: 'member', userId: membership.userId }, items: [], message: lines.join('\n'), files,
      });
      return reply.code(201).send({ requestId });
    } catch (error) {
      const sentence = tooLong(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
  }));

  /* ── moodboard picks ────────────────────────────────────────────────────── */

  /** What can be picked: this production's moodboard images, and its rendered looks. */
  app.get('/v1/projects/:id/mood-picks', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const boards = await tx<{ id: string; storage_key: string; note: string | null; board: string }[]>`
      select mi.id, mi.storage_key, mi.note, mb.name as board
      from moodboard_images mi join moodboards mb on mb.id = mi.moodboard_id
      where mb.project_id = ${projectId}::uuid and mi.back_of_image_id is null
      order by mi.created_at desc, mi.id desc limit 200`;
    const looks = await tx<{ id: string; item: string | null; scope: string }[]>`
      select id, item, scope from costume_images where project_id = ${projectId}::uuid and state_name is null
      order by created_at desc, id desc limit 200`;
    return {
      moodboard: boards.map((b) => ({ id: b.id, url: storage.presignDownload(b.storage_key).url, title: b.note ?? b.board, board: b.board })),
      looks: looks.map((l) => ({ id: l.id, title: l.item ?? 'Costume plate', scope: l.scope })),
    };
  }));

  app.post('/v1/vendors/:id/moodboard-sends', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['picks']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const picks = body['picks'];
    if (!Array.isArray(picks) || picks.length === 0 || picks.length > 20) return reply.code(400).send({ error: 'lock one to twenty styles' });
    const characters = new Map((await productionCharacters(tx, ctx.projectId)).map((c) => [c.id, c.name]));
    const breakdown = await productionBreakdown(tx, ctx.projectId);
    const scenes = new Map(breakdown.scenes.map((s) => [s.key, s]));
    const items: NewItem[] = [];
    const lines: string[] = [];
    for (const [i, raw] of picks.entries()) {
      const { source, id, sceneKey, characterId, caption } = (raw ?? {}) as Record<string, unknown>;
      if (typeof id !== 'string' || !UUID.test(id)) return reply.code(400).send({ error: `pick ${i + 1}: id must be a uuid` });
      if (sceneKey !== undefined && sceneKey !== null && (typeof sceneKey !== 'string' || !SCENE_KEY.test(sceneKey))) {
        return reply.code(400).send({ error: `pick ${i + 1}: sceneKey must be a derived scene key, never a scene row id` });
      }
      if (characterId !== undefined && characterId !== null && (typeof characterId !== 'string' || !characters.has(characterId))) {
        return reply.code(404).send({ error: `pick ${i + 1}: the character is not in this production` });
      }
      if (caption !== undefined && caption !== null && (typeof caption !== 'string' || caption.length > 200)) {
        return reply.code(400).send({ error: `pick ${i + 1}: a caption is up to 200 characters` });
      }
      let title: string;
      if (source === 'moodboard') {
        const [m] = await tx<{ note: string | null; board: string }[]>`
          select mi.note, mb.name as board from moodboard_images mi join moodboards mb on mb.id = mi.moodboard_id
          where mi.id = ${id}::uuid and mb.project_id = ${ctx.projectId}::uuid`;
        if (m === undefined) return reply.code(404).send({ error: `pick ${i + 1} is not an image on this production's moodboards` });
        title = m.note ?? m.board;
        items.push({ kind: 'moodboard_image', refId: id, sceneKey: (sceneKey ?? null) as string | null,
          characterId: (characterId ?? null) as string | null, caption: (caption ?? null) as string | null });
      } else if (source === 'look') {
        const [l] = await tx<{ item: string | null }[]>`
          select item from costume_images where id = ${id}::uuid and project_id = ${ctx.projectId}::uuid`;
        if (l === undefined) return reply.code(404).send({ error: `pick ${i + 1} is not one of this production's looks` });
        title = l.item ?? 'Costume plate';
        items.push({ kind: 'costume_image', refId: id, sceneKey: (sceneKey ?? null) as string | null,
          characterId: (characterId ?? null) as string | null, caption: (caption ?? null) as string | null });
      } else {
        return reply.code(400).send({ error: `pick ${i + 1}: source must be moodboard or look` });
      }
      const s = typeof sceneKey === 'string' ? scenes.get(sceneKey) : undefined;
      const parts = [
        typeof sceneKey === 'string' ? (s === undefined ? 'a scene no longer in the breakdown' : `Scene ${s.number}`) : null,
        typeof characterId === 'string' ? (characters.get(characterId) ?? null) : null,
      ].filter((x): x is string => x !== null);
      lines.push(`${title} → ${ctx.projectTitle}${parts.length === 0 ? '' : ` · ${parts.join(' · ')}`}${typeof caption === 'string' && caption.trim() !== '' ? ` — ${caption.trim()}` : ''}`);
    }
    try {
      const requestId = await writeRequest(tx, {
        orgId: membership.orgId, projectId: ctx.projectId, vendorId: ctx.vendorId, kind: 'moodboard',
        subject: `Moodboard — ${picks.length} style${picks.length === 1 ? '' : 's'}`,
        author: { kind: 'member', userId: membership.userId }, items, message: lines.join('\n'),
      });
      return reply.code(201).send({ requestId });
    } catch (error) {
      const sentence = tooLong(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
  }));

  /* ── raw material: share the two lists ──────────────────────────────────── */

  const rawLists = async (tx: OrgTx, vendorId: string, projectId: string) => tx<{
    id: string; title: string; quantity: string | null; unit: string | null; supplier_name: string | null; direction: string;
    photo_key: string | null; photo_sha: string | null; photo_type: string | null; photo_size: number | null;
  }[]>`
    select r.id, r.title, r.quantity, r.unit, r.supplier_name, r.direction,
           ph.storage_key as photo_key, ph.sha256 as photo_sha, ph.media_type as photo_type, ph.byte_size as photo_size
    from material_requests r
    left join lateral (
      select li.storage_key, li.sha256, li.media_type, li.byte_size from library_items li
      where li.request_id = r.id and li.storage_key is not null order by li.created_at asc, li.id asc limit 1
    ) ph on true
    where r.vendor_id = ${vendorId}::uuid and r.project_id = ${projectId}::uuid and r.status <> 'cancelled'
    order by r.created_at asc, r.id asc`;

  app.post('/v1/vendors/:id/raw-material-sends', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['to', 'memberIds']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const to = body['to'];
    if (to !== 'tailor' && to !== 'admin' && to !== 'team') return reply.code(400).send({ error: 'to must be tailor, admin or team' });
    let memberIds: string[] = [];
    let memberNames: string[] = [];
    if (to === 'team') {
      const raw = body['memberIds'];
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) return reply.code(400).send({ error: 'choose one to fifty members' });
      memberIds = [...new Set(raw)] as string[];
      if (memberIds.some((m) => typeof m !== 'string' || !UUID.test(m))) return reply.code(400).send({ error: 'memberIds must be uuids' });
      const found = await tx<{ id: string; display_name: string | null; email: string }[]>`
        select u.id, u.display_name, u.email from memberships m join users u on u.id = m.user_id
        where m.user_id = any(${memberIds}::uuid[])`;
      if (found.length !== memberIds.length) return reply.code(404).send({ error: 'a chosen member is not in this organisation' });
      memberNames = memberIds.map((id) => {
        const u = found.find((f) => f.id === id);
        return u === undefined ? 'a member' : (u.display_name !== null && u.display_name.trim() !== '' ? u.display_name.trim() : (u.email.split('@')[0] ?? 'a member'));
      });
    } else if (body['memberIds'] !== undefined) {
      return reply.code(400).send({ error: 'memberIds are for a team share only' });
    }
    const rows = await rawLists(tx, ctx.vendorId, ctx.projectId);
    if (rows.length === 0) return reply.code(400).send({ error: 'both lists are empty; add a material first' });
    const line = (r: typeof rows[number]): string =>
      `${r.title}${r.quantity === null ? '' : ` ${r.quantity}`}${r.unit === null ? '' : ` ${r.unit}`}${r.supplier_name === null ? '' : ` (${r.supplier_name})`}`;
    const send = rows.filter((r) => r.direction === 'send').map(line);
    const arrange = rows.filter((r) => r.direction === 'arrange').map(line);
    const text = `We are sending: ${send.join(', ') || '—'}\nPlease arrange: ${arrange.join(', ') || '—'}`;
    try {
      if (to === 'tailor') {
        const files: NewFile[] = rows.filter((r) => r.photo_key !== null).map((r) => ({
          storageKey: r.photo_key as string, sha256: r.photo_sha as string, mediaType: r.photo_type as string,
          byteSize: r.photo_size as number, fileName: fileNameFor(r.title, r.photo_type as string),
        })).slice(0, 6);
        const requestId = await writeRequest(tx, {
          orgId: membership.orgId, projectId: ctx.projectId, vendorId: ctx.vendorId, kind: 'raw_material',
          subject: 'Raw material — sending & to arrange', author: { kind: 'member', userId: membership.userId },
          items: rows.map((r): NewItem => ({ kind: 'material_request', refId: r.id })), message: text, files,
        });
        await tx`
          insert into raw_material_shares (org_id, project_id, vendor_id, audience, member_ids, request_id, created_by)
          values (${membership.orgId}::uuid, ${ctx.projectId}::uuid, ${ctx.vendorId}::uuid, 'tailor', ${tx.array([], 2950)},
            ${requestId}::uuid, ${membership.userId}::uuid)`;
        return reply.code(201).send({ requestId });
      }
      /* Admin and team: the workshop's TEAM thread (0100), which the workshop never sees. */
      const heading = to === 'admin' ? 'Raw material list — for records' : `Raw material list — shared with ${memberNames.join(', ')}`;
      const message = `${heading}\n${text}`;
      if (message.length > 4000) throw new MessageTooLong(message.length);
      const [thread] = await tx<{ id: string }[]>`
        insert into message_threads (org_id, kind, vendor_id, created_by)
        values (${membership.orgId}::uuid, 'vendor', ${ctx.vendorId}::uuid, ${membership.userId}::uuid)
        on conflict (vendor_id) where kind = 'vendor' do update set kind = excluded.kind
        returning id`;
      if (thread === undefined) throw new Error('impossible: the thread upsert returned no row');
      const [m] = await tx<{ id: string }[]>`
        insert into messages (org_id, thread_id, body, created_by)
        values (${membership.orgId}::uuid, ${thread.id}::uuid, ${message}, ${membership.userId}::uuid) returning id`;
      if (m === undefined) throw new Error('impossible: the message insert returned no row');
      await tx`
        insert into raw_material_shares (org_id, project_id, vendor_id, audience, member_ids, message_id, created_by)
        values (${membership.orgId}::uuid, ${ctx.projectId}::uuid, ${ctx.vendorId}::uuid, ${to}, ${tx.array(memberIds, 2950)},
          ${m.id}::uuid, ${membership.userId}::uuid)`;
      return reply.code(201).send({ messageId: m.id });
    } catch (error) {
      const sentence = tooLong(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
  }));

  app.get('/v1/vendors/:id/raw-material-shares', orgRoute(async ({ tx, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const rows = await tx<{
      id: string; audience: string; member_ids: string[]; request_id: string | null; created_at: Date | string;
      who: string | null; email: string; members: string[] | null;
    }[]>`
      select s.id, s.audience, s.member_ids, s.request_id, s.created_at, u.display_name as who, u.email,
             (select array_agg(coalesce(nullif(btrim(mu.display_name), ''), split_part(mu.email, '@', 1)) order by mu.id)
                from users mu where mu.id = any(s.member_ids)) as members
      from raw_material_shares s left join users u on u.id = s.created_by
      where s.vendor_id = ${ctx.vendorId}::uuid and s.project_id = ${ctx.projectId}::uuid
      order by s.created_at desc, s.id desc limit 50`;
    return {
      shares: rows.map((s) => ({
        id: s.id, audience: s.audience, members: s.members ?? [], requestId: s.request_id, createdBy: s.who ?? s.email,
        createdAt: s.created_at instanceof Date ? s.created_at.toISOString() : String(s.created_at),
      })),
    };
  }));

  /* ── inventory: earmark, then send ──────────────────────────────────────── */

  /** "Move to sending →": earmark an item we hold for this workshop. */
  app.post('/v1/inventory/:id/dispatch', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'item id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['vendorId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const vendorId = body['vendorId'];
    if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const [item] = await tx<{ vendor_id: string | null; dispatch_vendor_id: string | null }[]>`
      select vendor_id, dispatch_vendor_id from inventory_items where id = ${id}::uuid`;
    if (item === undefined) return reply.code(404).send({ error: 'item not found' });
    if (item.vendor_id !== null || item.dispatch_vendor_id !== null) {
      return reply.code(409).send({ error: 'only an item we hold, not earmarked or sent anywhere, can be moved to sending' });
    }
    await tx`update inventory_items set dispatch_vendor_id = ${vendorId}::uuid, updated_at = now() where id = ${id}::uuid`;
    return { ok: true };
  }));

  /** "Remove" on the sending side: the earmark comes off, before it is sent. A sent item stays sent. */
  app.post('/v1/inventory/:id/undispatch', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'item id must be a uuid' });
    const rows = await tx<{ id: string }[]>`
      update inventory_items set dispatch_vendor_id = null, updated_at = now()
      where id = ${id}::uuid and dispatched_at is null and dispatch_vendor_id is not null returning id`;
    if (rows.length === 0) return reply.code(409).send({ error: 'only an earmarked item that has not been sent can be taken off the list' });
    return { ok: true };
  }));

  app.post('/v1/vendors/:id/inventory-sends', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const items = await tx<{
      id: string; name: string; on_hand: string; unit: string; storage_key: string | null; sha256: string | null;
      media_type: string | null; byte_size: number | null;
    }[]>`
      select id, name, on_hand::text, unit, storage_key, sha256, media_type, byte_size from inventory_items
      where dispatch_vendor_id = ${ctx.vendorId}::uuid and dispatched_at is null order by name asc, id asc`;
    if (items.length === 0) return reply.code(400).send({ error: 'nothing is waiting to be sent to this workshop' });
    await tx`
      update inventory_items set dispatched_at = now(), vendor_id = ${ctx.vendorId}::uuid, updated_at = now()
      where id = any(${items.map((i) => i.id)}::uuid[])`;
    const files: NewFile[] = items.filter((i) => i.storage_key !== null).slice(0, 6).map((i) => ({
      storageKey: i.storage_key as string, sha256: i.sha256 as string, mediaType: i.media_type as string,
      byteSize: i.byte_size as number, fileName: fileNameFor(i.name, i.media_type as string),
    }));
    try {
      const requestId = await writeRequest(tx, {
        orgId: membership.orgId, projectId: ctx.projectId, vendorId: ctx.vendorId, kind: 'inventory',
        subject: `Inventory dispatch — ${items.length} item${items.length === 1 ? '' : 's'}`,
        author: { kind: 'member', userId: membership.userId },
        items: items.map((i): NewItem => ({ kind: 'inventory_item', refId: i.id })),
        message: items.map((i) => `${i.name} — ${Number(i.on_hand)} ${i.unit}`).join('\n'), files,
      });
      return reply.code(201).send({ requestId });
    } catch (error) {
      const sentence = tooLong(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
  }));

  /* ── budgeting: scene by scene, character by character ──────────────────── */

  const readLines = async (tx: OrgTx, vendorId: string, projectId: string, sent: boolean) => tx<{
    id: string; scene_key: string; character_id: string; character_name: string | null; change_key: string | null;
    garments: number; per_garment_minor: string; currency: string; request_id: string | null;
  }[]>`
    select b.id, b.scene_key, b.character_id, c.canonical_name as character_name, b.change_key, b.garments,
           b.per_garment_minor::text, b.currency, b.request_id
    from tailor_budget_lines b left join characters c on c.id = b.character_id
    where b.vendor_id = ${vendorId}::uuid and b.project_id = ${projectId}::uuid
      and (b.request_id is not null) = ${sent}`;

  /**
   * Scene by scene, character by character — the tab's own sentence: scenes in
   * the breakdown's order, then the character's name. Not the rows' timestamps
   * or ids: a save re-inserts every line in ONE transaction, so the timestamps
   * tie and the ids are new on every save, and the page and the sent message
   * would list the lines in a different order each time. A scene no longer in
   * the breakdown goes last, by key.
   */
  const inScriptOrder = <L extends { scene_key: string; character_name: string | null; garments: number; per_garment_minor: string }>(
    lines: readonly L[], scenes: readonly { key: string }[],
  ): L[] => {
    const rank = new Map(scenes.map((s, i) => [s.key, i]));
    const at = (key: string): number => rank.get(key) ?? scenes.length;
    return [...lines].sort((a, b) => at(a.scene_key) - at(b.scene_key) || a.scene_key.localeCompare(b.scene_key)
      || (a.character_name ?? '').localeCompare(b.character_name ?? '')
      || a.garments - b.garments || Number(a.per_garment_minor) - Number(b.per_garment_minor));
  };

  app.get('/v1/vendors/:id/budget-lines', orgRoute(async ({ tx, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const draft = inScriptOrder(await readLines(tx, ctx.vendorId, ctx.projectId, false), (await productionBreakdown(tx, ctx.projectId)).scenes);
    const sent = await tx<{ id: string; created_at: Date | string; budget_minor: string | null; currency: string | null; garments: string | null }[]>`
      select r.id, r.created_at, r.budget_minor::text, r.currency,
             (select sum(b.garments)::text from tailor_budget_lines b where b.request_id = r.id) as garments
      from tailor_requests r where r.vendor_id = ${ctx.vendorId}::uuid and r.project_id = ${ctx.projectId}::uuid and r.kind = 'budget'
      order by r.created_at desc, r.id desc`;
    /* The production's plan currency, when it has a plan: the page offers it first. */
    const [plan] = await tx<{ currency: string }[]>`
      select bp.currency from budget_plans bp join scripts s on s.id = bp.script_id
      where s.project_id = ${ctx.projectId}::uuid order by s.created_at desc, s.id desc limit 1`;
    return {
      lines: draft.map((b) => ({
        id: b.id, sceneKey: b.scene_key, characterId: b.character_id, characterName: b.character_name, changeKey: b.change_key,
        garments: b.garments, perGarmentMinor: Number(b.per_garment_minor), currency: b.currency,
        totalMinor: b.garments * Number(b.per_garment_minor),
      })),
      planCurrency: plan?.currency ?? null,
      sent: sent.map((r) => ({
        requestId: r.id, sentAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        totalMinor: r.budget_minor === null ? null : Number(r.budget_minor), currency: r.currency,
        garments: r.garments === null ? null : Number(r.garments),
      })),
    };
  }));

  /**
   * Replace the draft lines with the COMPLETE rows on the page. A row without a
   * scene, a character, garments and a budget is not sent here: the page keeps
   * it on screen and says it is not saved yet. Sent lines are never touched.
   */
  app.put('/v1/vendors/:id/budget-lines', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['currency', 'lines']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const currency = body['currency'];
    if (typeof currency !== 'string' || !CURRENCY.test(currency)) return reply.code(400).send({ error: 'currency must be a three-letter code' });
    const raw = body['lines'];
    if (!Array.isArray(raw) || raw.length > 200) return reply.code(400).send({ error: 'lines must be a list of up to 200' });
    const characters = new Set((await productionCharacters(tx, ctx.projectId)).map((c) => c.id));
    const lines: { sceneKey: string; characterId: string; changeKey: string | null; garments: number; per: number }[] = [];
    for (const [i, l] of raw.entries()) {
      const { sceneKey, characterId, changeKey, garments, perGarmentMinor } = (l ?? {}) as Record<string, unknown>;
      const at = `line ${i + 1}`;
      if (typeof sceneKey !== 'string' || !SCENE_KEY.test(sceneKey)) return reply.code(400).send({ error: `${at}: sceneKey must be a derived scene key, never a scene row id` });
      if (typeof characterId !== 'string' || !characters.has(characterId)) return reply.code(404).send({ error: `${at}: the character is not in this production` });
      if (changeKey !== undefined && changeKey !== null && (typeof changeKey !== 'string' || !CHANGE_KEY.test(changeKey))) {
        return reply.code(400).send({ error: `${at}: changeKey must be a derived costume key` });
      }
      if (typeof garments !== 'number' || !Number.isInteger(garments) || garments < 1 || garments > 10_000) {
        return reply.code(400).send({ error: `${at}: garments must be a whole number from 1` });
      }
      if (typeof perGarmentMinor !== 'number' || !Number.isInteger(perGarmentMinor) || perGarmentMinor < 0 || perGarmentMinor > 1e12) {
        return reply.code(400).send({ error: `${at}: the budget per garment must be a whole number of minor units, 0 or more` });
      }
      lines.push({ sceneKey, characterId, changeKey: (changeKey ?? null) as string | null, garments, per: perGarmentMinor });
    }
    await lockBudget(tx, ctx.vendorId, ctx.projectId);
    await tx`delete from tailor_budget_lines where vendor_id = ${ctx.vendorId}::uuid and project_id = ${ctx.projectId}::uuid and request_id is null`;
    for (const l of lines) {
      await tx`
        insert into tailor_budget_lines (org_id, project_id, vendor_id, scene_key, character_id, change_key, garments,
          per_garment_minor, currency, created_by)
        values (${membership.orgId}::uuid, ${ctx.projectId}::uuid, ${ctx.vendorId}::uuid, ${l.sceneKey}, ${l.characterId}::uuid,
          ${l.changeKey}, ${l.garments}, ${l.per}, ${currency}, ${membership.userId}::uuid)`;
    }
    return { saved: lines.length };
  }));

  /**
   * "Send budget →": the saved lines are COPIED into the request, so what was
   * sent stays exactly as sent while the draft on the page stays editable.
   */
  app.post('/v1/vendors/:id/budget-sends', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    await lockBudget(tx, ctx.vendorId, ctx.projectId);
    const saved = await readLines(tx, ctx.vendorId, ctx.projectId, false);
    if (saved.length === 0) {
      return reply.code(400).send({ error: 'Complete at least one row (scene, character, garments, budget)' });
    }
    const currencies = [...new Set(saved.map((d) => d.currency))];
    if (currencies.length !== 1) return reply.code(400).send({ error: 'every line must be in one currency' });
    const currency = currencies[0] as string;
    const breakdown = await productionBreakdown(tx, ctx.projectId);
    const scenes = new Map(breakdown.scenes.map((s) => [s.key, s]));
    const draft = inScriptOrder(saved, breakdown.scenes);
    const total = draft.reduce((n, d) => n + d.garments * Number(d.per_garment_minor), 0);
    const garments = draft.reduce((n, d) => n + d.garments, 0);
    const text = [
      ...draft.map((d) => {
        const s = scenes.get(d.scene_key);
        const per = Number(d.per_garment_minor);
        return `${ctx.projectTitle} · ${s === undefined ? 'a scene no longer in the breakdown' : `Scene ${s.number}`} · ${d.character_name ?? 'a character'}: `
          + `${d.garments} garment${d.garments === 1 ? '' : 's'} × ${money(per, currency)} = ${money(d.garments * per, currency)}`;
      }),
      `Total: ${money(total, currency)}`,
    ].join('\n');
    const items: NewItem[] = [];
    const copies: string[] = [];
    try {
      for (const d of draft) {
        const [c] = await tx<{ id: string }[]>`
          insert into tailor_budget_lines (org_id, project_id, vendor_id, scene_key, character_id, change_key, garments,
            per_garment_minor, currency, created_by)
          values (${membership.orgId}::uuid, ${ctx.projectId}::uuid, ${ctx.vendorId}::uuid, ${d.scene_key}, ${d.character_id}::uuid,
            ${d.change_key}, ${d.garments}, ${Number(d.per_garment_minor)}, ${d.currency}, ${membership.userId}::uuid)
          returning id`;
        if (c === undefined) throw new Error('impossible: the line copy returned no row');
        copies.push(c.id);
        items.push({ kind: 'budget_line', refId: c.id, sceneKey: d.scene_key, characterId: d.character_id });
      }
      const requestId = await writeRequest(tx, {
        orgId: membership.orgId, projectId: ctx.projectId, vendorId: ctx.vendorId, kind: 'budget',
        subject: `Budget — ${draft.length} scene/character line${draft.length === 1 ? '' : 's'}`,
        budget: { minor: total, currency }, author: { kind: 'member', userId: membership.userId },
        items,
        message: text,
      });
      await tx`update tailor_budget_lines set request_id = ${requestId}::uuid where id = any(${copies}::uuid[])`;
      return reply.code(201).send({ requestId, totalMinor: total, currency, garments });
    } catch (error) {
      const sentence = tooLong(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
  }));

  /* ── shipping: a shipment from the workshop ─────────────────────────────── */

  /**
   * "Assign & generate shipping label". The pickup is the workshop's address on
   * its profile; the AWB is left empty — the courier issues one, nobody here
   * invents it — and the request says who will assign it.
   */
  app.post('/v1/vendors/:id/shipments', orgRoute(async ({ tx, membership, request, reply }) => {
    const ctx = await contextOf(tx, request);
    if ('error' in ctx) return reply.code(ctx.status).send({ error: ctx.error });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['deliverAddress', 'lengthCm', 'widthCm', 'heightCm', 'weightKg', 'courierId', 'pickupOn', 'pickupSlot']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'deliverAddress', column: 'deliver_address', kind: 'text', max: 300, required: true },
      { key: 'pickupOn', column: 'pickup_on', kind: 'date' },
      { key: 'pickupSlot', column: 'pickup_slot', kind: 'text', max: 40 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const dims: Record<string, number> = {};
    for (const [key, max] of [['lengthCm', 9999], ['widthCm', 9999], ['heightCm', 9999], ['weightKg', 9999]] as const) {
      const v = body[key];
      if (typeof v !== 'number' || !(v >= 0) || v > max) return reply.code(400).send({ error: `${key} must be a number, 0 or more` });
      dims[key] = Math.round(v * (key === 'weightKg' ? 100 : 10)) / (key === 'weightKg' ? 100 : 10);
    }
    const courierId = body['courierId'];
    if (typeof courierId !== 'string' || !UUID.test(courierId)) return reply.code(400).send({ error: 'choose a courier partner' });
    const [courier] = await tx<{ name: string }[]>`select name from couriers where id = ${courierId}::uuid`;
    if (courier === undefined) return reply.code(404).send({ error: 'courier not found' });
    const deliver = read.values.get('deliver_address') as string;
    const pickupOn = (read.values.get('pickup_on') ?? null) as string | null;
    const slot = (read.values.get('pickup_slot') ?? null) as string | null;
    const toLabel = (deliver.split('\n')[0] ?? deliver).trim().slice(0, 120);
    const [s] = await tx<{ id: string }[]>`
      insert into shipments (org_id, project_id, title, from_label, to_label, vendor_id, courier_id, status,
        length_cm, width_cm, height_cm, weight_kg, pickup_on, pickup_slot, pickup_address, deliver_address, created_by)
      values (${membership.orgId}::uuid, ${ctx.projectId}::uuid, ${subjectOf(`Pickup from ${ctx.vendorName}`)},
        ${ctx.vendorName.slice(0, 120)}, ${toLabel}, ${ctx.vendorId}::uuid, ${courierId}::uuid, 'pickup_pending',
        ${dims['lengthCm'] ?? 0}, ${dims['widthCm'] ?? 0}, ${dims['heightCm'] ?? 0}, ${dims['weightKg'] ?? 0},
        ${pickupOn}, ${slot}, ${ctx.vendorAddress}, ${deliver}, ${membership.userId}::uuid)
      returning id`;
    if (s === undefined) throw new Error('impossible: the shipment insert returned no row');
    const box = `${dims['lengthCm']}×${dims['widthCm']}×${dims['heightCm']} cm, ${dims['weightKg']} kg`;
    try {
      const requestId = await writeRequest(tx, {
        orgId: membership.orgId, projectId: ctx.projectId, vendorId: ctx.vendorId, kind: 'shipment',
        subject: `Pickup scheduled — ${courier.name}`, author: { kind: 'member', userId: membership.userId },
        items: [{ kind: 'shipment', refId: s.id }],
        message: `${courier.name} will collect on ${pickupOn ?? 'a date to be confirmed'}${slot === null ? '' : ` (${slot})`}. `
          + `Box ${box}. Deliver to: ${deliver}. The AWB is assigned by ${courier.name}.`,
      });
      return reply.code(201).send({ shipmentId: s.id, requestId });
    } catch (error) {
      const sentence = tooLong(error);
      if (sentence !== null) return reply.code(400).send({ error: sentence });
      throw error;
    }
  }));
}
