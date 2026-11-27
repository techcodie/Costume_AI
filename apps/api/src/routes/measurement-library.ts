/**
 * THE MEASUREMENT LIBRARY, AS THE TEACHER DREW IT (27 November 2026, 0142).
 *
 *   GET    /v1/measurement-library?projectId=           the production's characters, the studio's actors and
 *                                                       clients, each with measurements, size profile and set
 *                                                       count; the studio's size charts; its training video
 *   GET    /v1/measurement-library/:kind/:id/sets       one person's project measurement sets, oldest first
 *   PUT    /v1/measurement-library/:kind/:id/profile    {role, gender, groups, phone, city, groupNotes}
 *   POST   /v1/measurement-library/:kind/:id/sets       {projectLabel, movie?, scene?, from: copy | blank}
 *   PATCH  /v1/measurement-sets/:id                     {measurements?, groupNotes?, note?}
 *   DELETE /v1/measurement-sets/:id
 *   PUT    /v1/size-charts/:gender                      {rows}
 *   DELETE /v1/size-charts/:gender                      back to the design's generic chart
 *   PUT    /v1/measurement-library/video                {youtubeId | null}
 *   POST   /v1/measurement-library/people               {name, role?, phone?, city?, gender?, groups?} — an actor
 *   POST   /v1/measurement-library/client/:id/actor     the actor record a client's measurements are kept on
 *
 * A person is a character of the production, an actor, or a personal client
 * (`:kind` = character | performer | client). Their own measurements are the
 * rows the rest of the app reads — written through PUT /v1/characters/:id/
 * measurements and /v1/performers/:id/measurements, which take the library's
 * eight more measurements when named. A client's are kept on an actor record,
 * as the Measurements Library has always kept them: the first time a client
 * is measured, that record is made and linked.
 *
 * A measurement set is a project's own copy, a JSON object of the same keys
 * (heightCm, chestCm, …) in centimetres, weight in kilograms; any other key
 * is refused. The person's own measurements are never touched by a set.
 *
 * A guest's token reaches none of this; a viewer reads and does not write.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { MEASUREMENT_NUMERIC_FIELDS, NUMERIC_COLUMN, SHARED_COLUMNS, sharedFieldsOf, toDay, type SharedRow } from '../body/measurement-columns.js';
import type { Membership, OrgTx } from '../org-context.js';
import { requireProjectId } from './moodboards.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const READ_ONLY = 'Only the studio’s team changes this.';
const GROUPS = ['Body', 'Upper body', 'Arms', 'Lower body'] as const;

type Kind = 'character' | 'performer' | 'client';
const SUBJECT: Record<Kind, { column: string; table: string }> = {
  character: { column: 'character_id', table: 'characters' },
  performer: { column: 'performer_id', table: 'performers' },
  client: { column: 'personal_client_id', table: 'personal_clients' },
};
const isKind = (k: string): k is Kind => k === 'character' || k === 'performer' || k === 'client';
const writer = (m: Membership): boolean => m.role !== 'guest' && m.role !== 'viewer';

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = <T>(error: string): Result<T> => ({ ok: false, error });
const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

function words(v: unknown, what: string, max: number): Result<string | null> {
  if (v === undefined || v === null) return { ok: true, value: null };
  if (typeof v !== 'string') return fail(`${what} must be words`);
  const t = v.trim();
  if (t === '') return { ok: true, value: null };
  return t.length > max ? fail(`${what} holds up to ${max} characters`) : { ok: true, value: t };
}

/** Notes by measurement group: only the four groups, each up to 1,000 characters; an empty note is left out. */
function groupNotes(v: unknown): Result<Record<string, string>> {
  if (v === undefined || v === null) return { ok: true, value: {} };
  if (typeof v !== 'object' || Array.isArray(v)) return fail('groupNotes must be notes by group');
  const out: Record<string, string> = {};
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!(GROUPS as readonly string[]).includes(k)) return fail(`${k} is not a measurement group`);
    const w = words(raw, `The ${k.toLowerCase()} note`, 1000);
    if (!w.ok) return w;
    if (w.value !== null) out[k] = w.value;
  }
  return { ok: true, value: out };
}

/** A set's measurements: the library's own keys only, each more than 0 and under 999; an empty one is left out. */
function setMeasurements(v: unknown): Result<Record<string, number>> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail('measurements must be measurements by name');
  const out: Record<string, number> = {};
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!(MEASUREMENT_NUMERIC_FIELDS as readonly string[]).includes(k)) return fail(`${k} is not one of the library’s measurements`);
    if (raw === null || raw === undefined || raw === '') continue;
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw >= 999) return fail(`${k} must be more than 0 and under 999`);
    out[k] = Math.round(raw * 10) / 10;
  }
  return { ok: true, value: out };
}

/**
 * A size chart's rows, as the teacher's chart has them: the size, EU, UK, US
 * and IND names, then sixteen measurements — chest, waist and hips as low and
 * high, then neck or under bust, shoulder, sleeve, inseam, trouser length,
 * body length, upper thigh, lower thigh, round ankle, armhole.
 */
function chartRows(v: unknown): Result<(string | number)[][]> {
  if (!Array.isArray(v) || v.length < 1 || v.length > 12) return fail('a size chart has one to twelve rows');
  const out: (string | number)[][] = [];
  for (const row of v) {
    if (!Array.isArray(row) || row.length !== 21) return fail('each row has the size, its four names and sixteen measurements');
    const names = row.slice(0, 5);
    for (const n of names) if (typeof n !== 'string' || n.trim() === '' || n.trim().length > 8) return fail('each size name is 1 to 8 characters');
    const nums = row.slice(5);
    for (const n of nums) if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n >= 999) return fail('each chart measurement is a number of centimetres, 0 to 999');
    out.push([...names.map((n) => String(n).trim()), ...nums.map((n) => Math.round(Number(n) * 10) / 10)]);
  }
  return { ok: true, value: out };
}

const SELECT_MEASURED = [...SHARED_COLUMNS.map((c) => `m.${c}`), 'm.notes', 'm.updated_at as measured_at'].join(', ');
const SELECT_PROFILE = 'sp.role, sp.gender, sp.groups, sp.phone, sp.city, sp.group_notes';

type PersonRow = SharedRow & { id: string; name: string; performer_id?: string | null; notes: string | null; measured_at: Date | null;
  role: string | null; gender: string | null; groups: string[] | null; phone: string | null; city: string | null; group_notes: Record<string, string> | null; sets: number };

function person(kind: Kind, r: PersonRow): Record<string, unknown> {
  const measured = r.measured_at !== null;
  return {
    kind, id: r.id, name: r.name, ...(kind === 'client' ? { performerId: r.performer_id ?? null } : {}),
    measurements: measured ? { ...sharedFieldsOf(r), notes: r.notes } : null,
    measuredAt: r.measured_at === null ? null : new Date(r.measured_at).toISOString(),
    profile: { role: r.role, gender: r.gender, groups: r.groups ?? [], phone: r.phone, city: r.city, groupNotes: r.group_notes ?? {} },
    setCount: Number(r.sets),
  };
}

async function subjectExists(tx: OrgTx, kind: Kind, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const [r] = await tx.unsafe(`select 1 from ${SUBJECT[kind].table} where id = $1::uuid`, [id]);
  return r !== undefined;
}

/** The measurement row a person's own measurements are on, as numbers by key; null when never measured. */
async function ownMeasurements(tx: OrgTx, kind: Kind, id: string): Promise<Record<string, number>> {
  const cols = MEASUREMENT_NUMERIC_FIELDS.map((f) => `${NUMERIC_COLUMN[f]}::float8 as "${f}"`).join(', ');
  const rows = kind === 'character'
    ? await tx.unsafe<Record<string, number | null>[]>(`select ${cols} from character_measurements where character_id = $1::uuid`, [id])
    : kind === 'performer'
      ? await tx.unsafe<Record<string, number | null>[]>(`select ${cols} from performer_measurements where performer_id = $1::uuid`, [id])
      : await tx.unsafe<Record<string, number | null>[]>(`select ${cols} from performer_measurements pm join personal_clients pc on pc.performer_id = pm.performer_id where pc.id = $1::uuid`, [id]);
  const row = rows[0] ?? {};
  return Object.fromEntries(Object.entries(row).filter((e): e is [string, number] => typeof e[1] === 'number'));
}

export function registerMeasurementLibrary(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/measurement-library', orgRoute(async ({ tx, request, reply }) => {
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const sets = (col: string, alias: string) => `(select count(*)::int from measurement_sets s where s.${col} = ${alias}.id) as sets`;
    const characters = await tx.unsafe<PersonRow[]>(`
      select c.id, c.canonical_name as name, ${SELECT_MEASURED}, ${SELECT_PROFILE}, ${sets('character_id', 'c')}
      from characters c
      left join character_measurements m on m.character_id = c.id
      left join size_profiles sp on sp.character_id = c.id
      where c.project_id = $1::uuid
      order by c.speaking_scene_count desc, c.scene_count desc, c.canonical_name, c.id`, [projectId]);
    const performers = await tx.unsafe<PersonRow[]>(`
      select p.id, p.name, ${SELECT_MEASURED}, ${SELECT_PROFILE}, ${sets('performer_id', 'p')}
      from performers p
      left join performer_measurements m on m.performer_id = p.id
      left join size_profiles sp on sp.performer_id = p.id
      -- An actor record that holds a client's measurements is that client's card, not a second one.
      where not exists (select 1 from personal_clients pc where pc.performer_id = p.id)
      order by p.name, p.id`);
    const clients = await tx.unsafe<PersonRow[]>(`
      select pc.id, pc.name, pc.performer_id, ${SELECT_MEASURED}, ${SELECT_PROFILE}, ${sets('personal_client_id', 'pc')}
      from personal_clients pc
      left join performer_measurements m on m.performer_id = pc.performer_id
      left join size_profiles sp on sp.personal_client_id = pc.id
      order by pc.name, pc.id`);
    const charts = await tx<{ gender: string; rows: (string | number)[][] }[]>`select gender, rows from size_charts`;
    const [settings] = await tx<{ training_video_id: string | null }[]>`select training_video_id from measurement_library_settings`;
    const [project] = await tx<{ title: string }[]>`select title from projects where id = ${projectId}::uuid`;
    return {
      projectTitle: project?.title ?? null,
      people: [...characters.map((r) => person('character', r)), ...performers.map((r) => person('performer', r)), ...clients.map((r) => person('client', r))],
      charts: Object.fromEntries(charts.map((c) => [c.gender, c.rows])),
      trainingVideoId: settings?.training_video_id ?? null,
    };
  }));

  app.get('/v1/measurement-library/:kind/:id/sets', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if (!isKind(kind) || !(await subjectExists(tx, kind, id))) return reply.code(404).send({ error: 'person not found' });
    const rows = await tx.unsafe<{ id: string; project_label: string; movie: string | null; scene: string | null; measurements: Record<string, number>; group_notes: Record<string, string>; note: string | null; measured_on: Date | string | null; created_at: Date }[]>(
      `select id, project_label, movie, scene, measurements, group_notes, note, measured_on, created_at from measurement_sets where ${SUBJECT[kind].column} = $1::uuid order by created_at, id`, [id]);
    return {
      sets: rows.map((s) => ({
        id: s.id, projectLabel: s.project_label, movie: s.movie, scene: s.scene, measurements: s.measurements, groupNotes: s.group_notes,
        note: s.note, measuredOn: toDay(s.measured_on), createdAt: new Date(s.created_at).toISOString(),
      })),
    };
  }));

  app.put('/v1/measurement-library/:kind/:id/profile', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { kind, id } = request.params as { kind: string; id: string };
    if (!isKind(kind) || !(await subjectExists(tx, kind, id))) return reply.code(404).send({ error: 'person not found' });
    const b = obj(request.body);
    const role = words(b['role'], 'The role', 60);
    const phone = words(b['phone'], 'The phone', 40);
    const city = words(b['city'], 'The city', 80);
    for (const r of [role, phone, city]) if (!r.ok) return reply.code(400).send({ error: r.error });
    const gender = b['gender'] === undefined || b['gender'] === null || b['gender'] === '' ? null : b['gender'];
    if (gender !== null && gender !== 'female' && gender !== 'male') return reply.code(400).send({ error: 'gender is female, male or not set' });
    const rawGroups = b['groups'] ?? [];
    if (!Array.isArray(rawGroups) || rawGroups.length > 12 || rawGroups.some((g) => typeof g !== 'string' || g.trim() === '' || g.trim().length > 40)) {
      return reply.code(400).send({ error: 'groups is a list of up to twelve names of 1 to 40 characters' });
    }
    const groups = [...new Set((rawGroups as string[]).map((g) => g.trim()))];
    const notes = groupNotes(b['groupNotes']);
    if (!notes.ok) return reply.code(400).send({ error: notes.error });
    const col = SUBJECT[kind].column;
    await tx.unsafe(
      `insert into size_profiles (org_id, ${col}, role, gender, groups, phone, city, group_notes, created_by)
       values ($1::uuid, $2::uuid, $3, $4, $5::text[], $6, $7, $8::jsonb, $9::uuid)
       on conflict (${col}) where ${col} is not null do update set
         role = excluded.role, gender = excluded.gender, groups = excluded.groups, phone = excluded.phone, city = excluded.city,
         group_notes = excluded.group_notes, updated_at = now()`,
      [membership.orgId, id, role.ok ? role.value : null, gender as string | null, groups, phone.ok ? phone.value : null, city.ok ? city.value : null, tx.json(notes.value), membership.userId] as never[]);
    return { profile: { role: role.ok ? role.value : null, gender, groups, phone: phone.ok ? phone.value : null, city: city.ok ? city.value : null, groupNotes: notes.value } };
  }));

  app.post('/v1/measurement-library/:kind/:id/sets', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { kind, id } = request.params as { kind: string; id: string };
    if (!isKind(kind) || !(await subjectExists(tx, kind, id))) return reply.code(404).send({ error: 'person not found' });
    const b = obj(request.body);
    const project = words(b['projectLabel'], 'The project', 120);
    const movie = words(b['movie'], 'The movie', 120);
    const scene = words(b['scene'], 'The scene', 120);
    for (const r of [project, movie, scene]) if (!r.ok) return reply.code(400).send({ error: r.error });
    if (!project.ok || project.value === null) return reply.code(400).send({ error: 'Give the project a name.' });
    const from = b['from'] ?? 'copy';
    if (from !== 'copy' && from !== 'blank') return reply.code(400).send({ error: 'from is copy or blank' });
    const measurements = from === 'copy' ? await ownMeasurements(tx, kind, id) : {};
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into measurement_sets (org_id, ${SUBJECT[kind].column}, project_label, movie, scene, measurements, group_notes, measured_on, created_by)
       values ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, '{}'::jsonb, $7::date, $8::uuid) returning id`,
      [membership.orgId, id, project.value, movie.ok ? movie.value : null, scene.ok ? scene.value : null, tx.json(measurements),
        Object.keys(measurements).length > 0 ? new Date().toISOString().slice(0, 10) : null, membership.userId] as never[]);
    return reply.code(201).send({ id: row?.id, measurements });
  }));

  app.patch('/v1/measurement-sets/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [found] = UUID.test(id) ? await tx`select 1 from measurement_sets where id = ${id}::uuid` : [];
    if (found === undefined) return reply.code(404).send({ error: 'set not found' });
    const b = obj(request.body);
    if (b['measurements'] !== undefined) {
      const m = setMeasurements(b['measurements']);
      if (!m.ok) return reply.code(400).send({ error: m.error });
      await tx`update measurement_sets set measurements = ${tx.json(m.value)}, measured_on = current_date, updated_at = now() where id = ${id}::uuid`;
    }
    if (b['groupNotes'] !== undefined) {
      const g = groupNotes(b['groupNotes']);
      if (!g.ok) return reply.code(400).send({ error: g.error });
      await tx`update measurement_sets set group_notes = ${tx.json(g.value)}, updated_at = now() where id = ${id}::uuid`;
    }
    if (b['note'] !== undefined) {
      const n = words(b['note'], 'The note', 4000);
      if (!n.ok) return reply.code(400).send({ error: n.error });
      await tx`update measurement_sets set note = ${n.value}, updated_at = now() where id = ${id}::uuid`;
    }
    return { id };
  }));

  app.delete('/v1/measurement-sets/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [r] = UUID.test(id) ? await tx<{ id: string }[]>`delete from measurement_sets where id = ${id}::uuid returning id` : [];
    return r === undefined ? reply.code(404).send({ error: 'set not found' }) : reply.code(204).send(undefined);
  }));

  app.put('/v1/size-charts/:gender', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { gender } = request.params as { gender: string };
    if (gender !== 'female' && gender !== 'male') return reply.code(404).send({ error: 'a size chart is female or male' });
    const rows = chartRows(obj(request.body)['rows']);
    if (!rows.ok) return reply.code(400).send({ error: rows.error });
    await tx`insert into size_charts (org_id, gender, rows, updated_by) values (${membership.orgId}, ${gender}, ${tx.json(rows.value)}, ${membership.userId}::uuid)
      on conflict (org_id, gender) do update set rows = excluded.rows, updated_by = excluded.updated_by, updated_at = now()`;
    return { gender, rows: rows.value };
  }));

  app.delete('/v1/size-charts/:gender', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { gender } = request.params as { gender: string };
    if (gender !== 'female' && gender !== 'male') return reply.code(404).send({ error: 'a size chart is female or male' });
    await tx`delete from size_charts where gender = ${gender}`;
    return reply.code(204).send(undefined);
  }));

  app.put('/v1/measurement-library/video', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const raw = obj(request.body)['youtubeId'];
    const video = raw === null || raw === undefined || raw === '' ? null : raw;
    if (video !== null && (typeof video !== 'string' || !YOUTUBE_ID.test(video))) return reply.code(400).send({ error: 'Paste a YouTube link.' });
    await tx`insert into measurement_library_settings (org_id, training_video_id, updated_by) values (${membership.orgId}, ${video as string | null}, ${membership.userId}::uuid)
      on conflict (org_id) do update set training_video_id = excluded.training_video_id, updated_by = excluded.updated_by, updated_at = now()`;
    return { trainingVideoId: video };
  }));

  app.post('/v1/measurement-library/people', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const b = obj(request.body);
    const name = typeof b['name'] === 'string' ? b['name'].trim() : '';
    if (name === '' || name.length > 200) return reply.code(400).send({ error: 'Please enter a name' });
    const [p] = await tx<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${membership.orgId}, ${name}, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ kind: 'performer', id: p?.id });
  }));

  app.post('/v1/measurement-library/client/:id/actor', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const { id } = request.params as { id: string };
    const [c] = UUID.test(id) ? await tx<{ name: string; performer_id: string | null }[]>`select name, performer_id from personal_clients where id = ${id}::uuid` : [];
    if (c === undefined) return reply.code(404).send({ error: 'client not found' });
    if (c.performer_id !== null) return { performerId: c.performer_id };
    const [p] = await tx<{ id: string }[]>`insert into performers (org_id, name, notes, created_by)
      values (${membership.orgId}, ${c.name}, ${'Made for the client of the same name, to keep their measurements.'}, ${membership.userId}::uuid) returning id`;
    await tx`update personal_clients set performer_id = ${p?.id ?? null}::uuid, updated_at = now() where id = ${id}::uuid`;
    return reply.code(201).send({ performerId: p?.id });
  }));
}
