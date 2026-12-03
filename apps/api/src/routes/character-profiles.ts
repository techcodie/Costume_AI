/**
 * CHARACTER PROFILES (prototype parity, Prompt 8), on 0107.
 *
 *   - the profile the team writes: age as written, gender (nullable — "not
 *     recorded" is its own state), casting note, bio, tags, photo
 *   - colour palettes with swatches; a scene palette names its scene by a
 *     derived key only
 *   - hair & makeup references, with one chosen hairstyle per character
 *   - an actor's contact details (D4): inside the org, never on a print route
 *
 * The parser's facts — scenes, costumes, aliases — are read where they live;
 * nothing here restates them.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, attachImage, readFields, registerLibrary, unknownFields, type Field, type LibrarySpec } from '../library.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const GENDERS = ['female', 'male', 'non_binary', 'other'] as const;
const KINDS = ['film', 'scene', 'beat', 'personal'] as const;
const HEX = /^#[0-9a-fA-F]{6}$/;
const SCENE_KEY = /^(p|m|a):[0-9A-Za-z_-]+$/;

export const HAIR_MAKEUP: LibrarySpec = {
  table: 'library_items', noun: 'hair & makeup reference',
  owner: { table: 'characters', column: 'character_id', noun: 'character' },
  listPath: '/v1/characters/:id/hair-makeup', fixed: { column: 'library', value: 'hair_makeup' },
  order: 't.hm_section asc, t.created_at asc, t.id asc', image: true, hasUpdatedAt: true,
  fields: [
    { key: 'title', column: 'title', kind: 'text', max: 120, required: true },
    { key: 'section', column: 'hm_section', kind: 'enum', options: ['hair', 'eyebrows', 'nose', 'jaw', 'lips', 'eyes', 'beard'], required: true },
    { key: 'note', column: 'note', kind: 'text', max: 1000 },
    { key: 'chosen', column: 'chosen', kind: 'bool' },
  ],
  check: (v) => (v.get('chosen') === true ? 'choose a hairstyle with its Choose action, so only one is ever chosen' : null),
};

const PROFILE_FIELDS: readonly Field[] = [
  { key: 'ageText', column: 'age_text', kind: 'text', max: 40 },
  { key: 'gender', column: 'gender', kind: 'enum', options: GENDERS },
  { key: 'roleNote', column: 'role_note', kind: 'text', max: 200 },
  { key: 'bio', column: 'bio', kind: 'text', max: 2000 },
  { key: 'tags', column: 'tags', kind: 'list', item: 'text', itemMax: 40, maxItems: 10 },
];

const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));

interface ProfileRow {
  character_id: string; age_text: string | null; gender: string | null; role_note: string | null; bio: string | null;
  tags: string[]; photo_storage_key: string | null; updated_at: Date | string; updated_by_name: string | null; updated_by_email: string;
}

function toProfile(r: ProfileRow, storage: Storage): Record<string, unknown> {
  return {
    characterId: r.character_id, ageText: r.age_text, gender: r.gender, roleNote: r.role_note, bio: r.bio, tags: r.tags,
    photoUrl: r.photo_storage_key === null ? null : storage.presignDownload(r.photo_storage_key).url,
    updatedAt: iso(r.updated_at), updatedBy: r.updated_by_name ?? r.updated_by_email,
  };
}

const PROFILE_SELECT = `
  select p.character_id, p.age_text, p.gender, p.role_note, p.bio, p.tags, p.photo_storage_key, p.updated_at,
         nullif(btrim(u.display_name), '') as updated_by_name, u.email as updated_by_email
  from character_profiles p join users u on u.id = p.updated_by`;

async function characterProject(tx: OrgTx, id: string): Promise<string | null> {
  const [c] = await tx<{ project_id: string }[]>`select project_id from characters where id = ${id}::uuid`;
  return c?.project_id ?? null;
}

async function readPalettes(tx: OrgTx, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<{ id: string; name: string; kind: string; scene_key: string | null; created_at: Date | string; who: string }[]>(`
    select cp.id, cp.name, cp.kind, cp.scene_key, cp.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as who
    from character_palettes cp join users u on u.id = cp.created_by
    where ${where} order by cp.created_at asc, cp.id asc`, params as never[]);
  if (rows.length === 0) return [];
  const swatches = await tx<{ id: string; palette_id: string; hex: string }[]>`
    select id, palette_id, hex from palette_swatches where palette_id = any(${rows.map((r) => r.id)}::uuid[]) order by sort asc, id asc`;
  return rows.map((r) => ({
    id: r.id, name: r.name, kind: r.kind, sceneKey: r.scene_key, createdAt: iso(r.created_at), createdBy: r.who,
    swatches: swatches.filter((s) => s.palette_id === r.id).map((s) => ({ id: s.id, hex: s.hex })),
  }));
}

/** A palette's fields, and its swatches as a whole list (replaced, never merged). */
function readPalette(body: Record<string, unknown>, mode: 'create' | 'update'):
  { values: Map<string, unknown>; swatches: string[] | null } | { error: string } {
  const read = readFields([
    { key: 'name', column: 'name', kind: 'text', max: 80, required: true },
    { key: 'kind', column: 'kind', kind: 'enum', options: KINDS },
    { key: 'sceneKey', column: 'scene_key', kind: 'text', max: 120 },
  ], body, mode);
  if ('error' in read) return { error: read.error };
  const key = read.values.get('scene_key');
  if (typeof key === 'string' && !SCENE_KEY.test(key)) return { error: 'sceneKey must be a derived scene key (p:, m: or a:)' };
  let swatches: string[] | null = null;
  if (body['swatches'] !== undefined) {
    if (!Array.isArray(body['swatches']) || body['swatches'].length > 24) return { error: 'swatches must be a list of up to 24 colours' };
    swatches = [];
    for (const h of body['swatches']) {
      if (typeof h !== 'string' || !HEX.test(h)) return { error: 'every swatch must be a colour, #rrggbb' };
      const lower = h.toLowerCase();
      if (!swatches.includes(lower)) swatches.push(lower);
    }
  }
  return { values: read.values, swatches };
}

async function writeSwatches(tx: OrgTx, orgId: string, paletteId: string, swatches: string[]): Promise<void> {
  await tx`delete from palette_swatches where palette_id = ${paletteId}::uuid`;
  for (const [i, hex] of swatches.entries()) {
    await tx`insert into palette_swatches (org_id, palette_id, hex, sort) values (${orgId}::uuid, ${paletteId}::uuid, ${hex}, ${i})`;
  }
}

export function registerCharacterProfiles(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  registerLibrary(app, orgRoute, storage, HAIR_MAKEUP);

  /** Every profile in a production, for the library cards. Characters without one are absent — "not recorded". */
  app.get('/v1/projects/:id/character-profiles', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const rows = await tx.unsafe<ProfileRow[]>(`${PROFILE_SELECT} join characters c on c.id = p.character_id where c.project_id = $1::uuid`, [projectId]);
    return { profiles: rows.map((r) => toProfile(r, storage)) };
  }));

  app.get('/v1/characters/:id/profile', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'character id must be a uuid' });
    if ((await characterProject(tx, id)) === null) return reply.code(404).send({ error: 'character not found' });
    const [row] = await tx.unsafe<ProfileRow[]>(`${PROFILE_SELECT} where p.character_id = $1::uuid`, [id]);
    const actors = await tx<{ id: string; name: string; phone: string | null; email: string | null; agent: string | null }[]>`
      select pf.id, pf.name, pf.phone, pf.email, pf.agent from character_performers cp join performers pf on pf.id = cp.performer_id
      where cp.character_id = ${id}::uuid order by lower(pf.name), pf.id`;
    return { profile: row === undefined ? null : toProfile(row, storage), actors };
  }));

  /** The whole profile; a field sent empty is cleared. A photo is an upload's or a moodboard image's digest, or `clearPhoto`. */
  app.put('/v1/characters/:id/profile', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'character id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...PROFILE_FIELDS.map((f) => f.key), 'sha256', 'mediaType', 'clearPhoto']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(PROFILE_FIELDS, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const projectId = await characterProject(tx, id);
    if (projectId === null) return reply.code(404).send({ error: 'character not found' });
    const values = new Map<string, unknown>(read.values);
    if (body['sha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectId, body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      values.set('photo_storage_key', attached.image.storageKey); values.set('photo_sha256', attached.image.sha256);
      values.set('photo_media_type', attached.image.mediaType); values.set('photo_byte_size', attached.image.byteSize);
    } else if (body['clearPhoto'] === true) {
      for (const c of ['photo_storage_key', 'photo_sha256', 'photo_media_type', 'photo_byte_size']) values.set(c, null);
    }
    const columns = [...values.keys()];
    const params: unknown[] = [id, membership.orgId, membership.userId, ...values.values()];
    const typed = (c: string, n: number): string => (c === 'tags' ? `$${n}::text[]` : `$${n}`);
    await tx.unsafe(`
      insert into character_profiles (character_id, org_id, updated_by${columns.map((c) => `, "${c}"`).join('')})
      values ($1::uuid, $2::uuid, $3::uuid${columns.map((c, i) => `, ${typed(c, i + 4)}`).join('')})
      on conflict (character_id) do update set updated_by = excluded.updated_by, updated_at = now()
        ${columns.map((c) => `, "${c}" = excluded."${c}"`).join('')}`, params as never[]);
    const [row] = await tx.unsafe<ProfileRow[]>(`${PROFILE_SELECT} where p.character_id = $1::uuid`, [id]);
    if (row === undefined) throw new Error('impossible: the profile was written and is not readable');
    return { profile: toProfile(row, storage) };
  }));

  /* ── palettes ── */

  app.get('/v1/characters/:id/palettes', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'character id must be a uuid' });
    if ((await characterProject(tx, id)) === null) return reply.code(404).send({ error: 'character not found' });
    // The teacher's "Colours that suit" and "Colours to avoid" (0149) have their own tab and route
    // (routes/character-tabs.ts); listed here too, the earlier palette editor would draw them twice.
    const palettes = await readPalettes(tx, `cp.character_id = $1::uuid and cp.kind not in ('suit','avoid')`, [id]);
    return { palettes, count: palettes.length };
  }));

  app.post('/v1/characters/:id/palettes', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'character id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['name', 'kind', 'sceneKey', 'swatches']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readPalette(body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.has('scene_key') && read.values.get('scene_key') !== null && (read.values.get('kind') ?? 'personal') !== 'scene') {
      return reply.code(400).send({ error: 'only a scene palette names a scene' });
    }
    if ((await characterProject(tx, id)) === null) return reply.code(404).send({ error: 'character not found' });
    const cols = ['org_id', 'character_id', 'created_by', ...read.values.keys()];
    const vals = [membership.orgId, id, membership.userId, ...read.values.values()];
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into character_palettes (${cols.map((c) => `"${c}"`).join(', ')}) values (${vals.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, vals as never[]);
    if (row === undefined) throw new Error('impossible: the palette insert returned no row');
    await writeSwatches(tx, membership.orgId, row.id, read.swatches ?? []);
    const [created] = await readPalettes(tx, 'cp.id = $1::uuid', [row.id]);
    return reply.code(201).send({ palette: created });
  }));

  app.patch('/v1/character-palettes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'palette id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['name', 'kind', 'sceneKey', 'swatches']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readPalette(body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [p] = await tx<{ kind: string; scene_key: string | null }[]>`select kind, scene_key from character_palettes where id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'palette not found' });
    const kind = (read.values.get('kind') as string | undefined) ?? p.kind;
    const key = read.values.has('scene_key') ? read.values.get('scene_key') : p.scene_key;
    if (key !== null && kind !== 'scene') return reply.code(400).send({ error: 'only a scene palette names a scene' });
    if (read.values.size > 0) {
      const sets: string[] = [];
      const vals: unknown[] = [];
      for (const [c, v] of read.values) { vals.push(v); sets.push(`"${c}" = $${vals.length}`); }
      vals.push(id);
      await tx.unsafe(`update character_palettes set ${sets.join(', ')}, updated_at = now() where id = $${vals.length}::uuid`, vals as never[]);
    }
    if (read.swatches !== null) await writeSwatches(tx, membership.orgId, id, read.swatches);
    const [updated] = await readPalettes(tx, 'cp.id = $1::uuid', [id]);
    return { palette: updated };
  }));

  app.delete('/v1/character-palettes/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'palette id must be a uuid' });
    const gone = await tx`delete from character_palettes where id = ${id}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'palette not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── the chosen hairstyle: one per character, swapped in one statement pair ── */

  app.post('/v1/hair-makeup/:id/choose', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'reference id must be a uuid' });
    const [item] = await tx<{ character_id: string | null; hm_section: string | null }[]>`
      select character_id, hm_section from library_items where id = ${id}::uuid and library = 'hair_makeup'`;
    if (item === undefined || item.character_id === null) return reply.code(404).send({ error: 'reference not found' });
    if (item.hm_section !== 'hair') return reply.code(400).send({ error: 'only a hairstyle is chosen' });
    await tx`update library_items set chosen = false, updated_at = now()
      where character_id = ${item.character_id}::uuid and library = 'hair_makeup' and hm_section = 'hair' and chosen`;
    await tx`update library_items set chosen = true, updated_at = now() where id = ${id}::uuid`;
    return { ok: true, chosen: id };
  }));

  /* ── an actor's contact (D4) ── */

  const CONTACT: readonly Field[] = [
    { key: 'phone', column: 'phone', kind: 'text', max: 60 },
    { key: 'email', column: 'email', kind: 'email', max: 200 },
    { key: 'agent', column: 'agent', kind: 'text', max: 200 },
  ];

  app.get('/v1/performers/:id/contact', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'actor id must be a uuid' });
    const [p] = await tx<{ phone: string | null; email: string | null; agent: string | null }[]>`select phone, email, agent from performers where id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'actor not found' });
    return { contact: p };
  }));

  app.patch('/v1/performers/:id/contact', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'actor id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, CONTACT.map((f) => f.key));
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(CONTACT, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const [p] = await tx<{ id: string }[]>`select id from performers where id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'actor not found' });
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [c, v] of read.values) { vals.push(v); sets.push(`"${c}" = $${vals.length}`); }
    vals.push(id);
    await tx.unsafe(`update performers set ${sets.join(', ')}, updated_at = now() where id = $${vals.length}::uuid`, vals as never[]);
    const [c] = await tx<{ phone: string | null; email: string | null; agent: string | null }[]>`select phone, email, agent from performers where id = ${id}::uuid`;
    return { contact: c };
  }));
}
