/**
 * A CHARACTER'S PROFILE AS THE TEACHER'S EIGHT TABS ASK IT ("CostumeAI ·
 * Projects, Characters & Scene Studio", 2 December 2026), on 0149.
 *
 *   identity      GET/PUT  /v1/characters/:id/identity
 *   gallery       GET/POST /v1/characters/:id/gallery
 *                 PATCH/DELETE /v1/character-gallery/:id
 *                 POST /v1/character-gallery/:id/profile-photo
 *   looks         GET/POST /v1/characters/:id/looks
 *                 PATCH/DELETE /v1/character-looks/:id
 *   colours       GET/POST /v1/characters/:id/colours, DELETE /v1/characters/:id/colours/:list/:hex
 *   references    GET /v1/characters/:id/references
 *                 POST /v1/characters/:id/reference-board   (the board a new reference lands on)
 *                 PATCH /v1/moodboard-images/:id/reference  (price, tags, scenes, what changes, caption)
 *                 PUT/DELETE /v1/moodboard-images/:id/edited (the edited look beside the raw one)
 *                 POST /v1/moodboard-images/:id/markers, PATCH/DELETE /v1/moodboard-markers/:id
 *
 * Measurements, the profile's age and photo, the actor link and co-stars keep
 * their own routes. A character of an archived production is read-only here,
 * in the sentence the app uses everywhere. Nothing is accepted that the
 * screen did not send: an unknown field is refused by name.
 */
import type { FastifyInstance } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import { UUID, attachImage, readFields, unknownFields, type Field } from '../library.js';
import type { OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';

const HEX = /^#[0-9a-fA-F]{6}$/;
const t = (key: string, column: string, max: number): Field => ({ key, column, kind: 'text', max });

const IDENTITY: readonly Field[] = [
  t('fullName', 'full_name', 120), t('phone', 'phone', 40), t('whatsapp', 'whatsapp', 40),
  { key: 'email', column: 'email', kind: 'email', max: 200 }, t('agent', 'agent', 120), t('city', 'city', 120),
  t('emergencyContact', 'emergency_contact', 200), t('shippingAddress', 'shipping_address', 500),
  /* His six costume questions: three written, three with his buttons. */
  t('qSkin', 'q_skin', 500), { key: 'qLayers', column: 'q_layers', kind: 'enum', options: ['Yes', 'With breaks', 'No'] },
  { key: 'qAction', column: 'q_action', kind: 'enum', options: ['Yes', 'Maybe', 'No'] }, t('qColours', 'q_colours', 500),
  { key: 'qOwnPieces', column: 'q_own_pieces', kind: 'enum', options: ['Yes', 'No'] }, t('qHand', 'q_hand', 40),
  /* His Hair & Makeup "About the person". */
  t('hairNatural', 'hair_natural', 200), t('skinShade', 'skin_shade', 200), t('productAllergies', 'product_allergies', 500), t('hairChanges', 'hair_changes', 200),
];

const LOOK: readonly Field[] = [
  t('name', 'name', 120),
  t('scenes', 'scenes_note', 200), t('when', 'story_when', 200), t('wornWith', 'worn_with', 200),
  t('hairStyle', 'hair_style', 200), t('hairColour', 'hair_colour', 200), t('hairLength', 'hair_length', 200), t('wig', 'wig', 200), t('products', 'products', 500),
  t('makeupBase', 'makeup_base', 200), t('makeupEyes', 'makeup_eyes', 200), t('makeupLips', 'makeup_lips', 200), t('prosthetics', 'prosthetics', 500),
  t('makeupNotes', 'makeup_notes', 1000), t('continuity', 'continuity', 1000),
];

const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));

/** The character, its production, and whether that production is archived. Null when it is not this organisation's. */
async function characterOf(tx: OrgTx, id: string): Promise<{ id: string; projectId: string; archived: boolean; name: string } | null> {
  if (!UUID.test(id)) return null;
  const [r] = await tx<{ id: string; project_id: string; archived: boolean; canonical_name: string }[]>`
    select c.id, c.project_id, p.archived_at is not null as archived, c.canonical_name
    from characters c join projects p on p.id = c.project_id where c.id = ${id}::uuid`;
  return r === undefined ? null : { id: r.id, projectId: r.project_id, archived: r.archived, name: r.canonical_name };
}

/** A moodboard image on one of a character's boards, with the character. */
async function referenceOf(tx: OrgTx, imageId: string): Promise<{ id: string; characterId: string; projectId: string; archived: boolean } | null> {
  if (!UUID.test(imageId)) return null;
  const [r] = await tx<{ id: string; character_id: string | null; project_id: string; archived: boolean }[]>`
    select i.id, b.character_id, b.project_id, p.archived_at is not null as archived
    from moodboard_images i join moodboards b on b.id = i.moodboard_id join projects p on p.id = b.project_id
    where i.id = ${imageId}::uuid`;
  return r === undefined || r.character_id === null ? null : { id: r.id, characterId: r.character_id, projectId: r.project_id, archived: r.archived };
}

/**
 * Paise-exact money from rupees as typed, or null for blank; a refusal sentence otherwise. Only a number or
 * its text: `String([5])` is "5" and `Number('')` is 0, so anything else would be coerced into an amount
 * nobody typed. More than two decimal places is refused rather than rounded into a paisa nobody typed.
 */
export function minorFrom(raw: unknown, key: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return { ok: true, value: null };
  if (typeof raw !== 'number' && typeof raw !== 'string') return { ok: false, error: `${key} must be a non-negative amount in rupees` };
  const n = typeof raw === 'number' ? raw : Number(raw.trim());
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: `${key} must be a non-negative amount in rupees` };
  if (Math.round(n * 100) / 100 !== n) return { ok: false, error: `${key} has at most two decimal places (paise)` };
  const minor = Math.round(n * 100);
  if (!Number.isSafeInteger(minor)) return { ok: false, error: `${key} is too large` };
  return { ok: true, value: minor };
}

/** A position on the image, 0–1 across or down. A number only: `Number(null)`, `Number('')` and `Number([])` are 0, a pin nobody placed. */
export function axisFrom(raw: unknown, axis: 'x' | 'y'): { ok: true; value: number } | { ok: false; error: string } {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 1) return { ok: false, error: `${axis} must be a number between 0 and 1` };
  return { ok: true, value: Math.round(raw * 1e6) / 1e6 };
}

export function registerCharacterTabs(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const body = (request: { body: unknown }): Record<string, unknown> =>
    (request.body !== null && typeof request.body === 'object' ? request.body : {}) as Record<string, unknown>;
  const url = (key: string | null): string | null => (key === null ? null : storage.presignDownload(key).url);

  /* ── identity, costume questions, about the person ─────────────────────── */

  const readIdentity = async (tx: OrgTx, id: string): Promise<Record<string, unknown>> => {
    const [r] = await tx<Record<string, unknown>[]>`select * from character_identity where character_id = ${id}::uuid`;
    const out: Record<string, unknown> = { characterId: id };
    for (const f of IDENTITY) out[f.key] = (r?.[f.column] as string | null | undefined) ?? null;
    out['updatedAt'] = r === undefined ? null : iso(r['updated_at']);
    return out;
  };

  app.get('/v1/characters/:id/identity', orgRoute(async ({ tx, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    return readIdentity(tx, c.id);
  }));

  app.put('/v1/characters/:id/identity', orgRoute(async ({ tx, membership, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    if (c.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const unknown = unknownFields(b, IDENTITY.map((f) => f.key));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const read = readFields(IDENTITY, b, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    // Only what was sent changes: a screen that saves one answer never blanks the others.
    // readFields keys what it read by column.
    const cols = [...read.values.keys()];
    const vals = [...read.values.values()];
    await tx`insert into character_identity (character_id, org_id, updated_by) values (${c.id}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid)
             on conflict (character_id) do nothing`;
    if (cols.length > 0) {
      await tx.unsafe(
        `update character_identity set ${cols.map((col, i) => `"${col}" = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
         where character_id = $${cols.length + 2}`,
        [...vals, membership.userId, c.id] as never[]);
    }
    return readIdentity(tx, c.id);
  }));

  /* ── gallery ────────────────────────────────────────────────────────────── */

  const readGallery = async (tx: OrgTx, characterId: string) => {
    const rows = await tx<{ id: string; caption: string | null; storage_key: string; position: number; created_at: Date }[]>`
      select id, caption, storage_key, position, created_at from character_gallery where character_id = ${characterId}::uuid
      order by position asc, created_at asc, id asc`;
    return rows.map((r) => ({ id: r.id, caption: r.caption, url: url(r.storage_key), position: r.position, createdAt: iso(r.created_at) }));
  };

  app.get('/v1/characters/:id/gallery', orgRoute(async ({ tx, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    return { photos: await readGallery(tx, c.id) };
  }));

  app.post('/v1/characters/:id/gallery', orgRoute(async ({ tx, membership, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    if (c.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const unknown = unknownFields(b, ['sha256', 'mediaType', 'caption']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const read = readFields([t('caption', 'caption', 200)], b, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const attached = await attachImage(tx, storage, membership.orgId, c.projectId, b);
    if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
    const [{ next } = { next: 0 }] = await tx<{ next: number }[]>`
      select coalesce(max(position) + 1, 0)::int as next from character_gallery where character_id = ${c.id}::uuid`;
    const [row] = await tx<{ id: string }[]>`
      insert into character_gallery (org_id, character_id, caption, storage_key, sha256, media_type, byte_size, position, created_by)
      values (${membership.orgId}::uuid, ${c.id}::uuid, ${(read.values.get('caption') as string | null | undefined) ?? null}, ${attached.image.storageKey},
              ${attached.image.sha256}, ${attached.image.mediaType}, ${attached.image.byteSize}, ${next}, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ id: row?.id, photos: await readGallery(tx, c.id) });
  }));

  const galleryRow = async (tx: OrgTx, id: string) => {
    if (!UUID.test(id)) return null;
    const [r] = await tx<{ id: string; character_id: string; storage_key: string; sha256: string; media_type: string; byte_size: number }[]>`
      select id, character_id, storage_key, sha256, media_type, byte_size from character_gallery where id = ${id}::uuid`;
    if (r === undefined) return null;
    const c = await characterOf(tx, r.character_id);
    return c === null ? null : { ...r, character: c };
  };

  app.patch('/v1/character-gallery/:id', orgRoute(async ({ tx, request, reply }) => {
    const g = await galleryRow(tx, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'photo not found' });
    if (g.character.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const unknown = unknownFields(b, ['caption']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const read = readFields([t('caption', 'caption', 200)], b, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.has('caption')) await tx`update character_gallery set caption = ${(read.values.get('caption') as string | null) ?? null} where id = ${g.id}::uuid`;
    return { photos: await readGallery(tx, g.character.id) };
  }));

  app.delete('/v1/character-gallery/:id', orgRoute(async ({ tx, request, reply }) => {
    const g = await galleryRow(tx, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'photo not found' });
    if (g.character.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    // A look that used it keeps its notes and loses only its picture (0149, ON DELETE SET NULL).
    await tx`delete from character_gallery where id = ${g.id}::uuid`;
    return { photos: await readGallery(tx, g.character.id) };
  }));

  /** His "Use as profile photo": the profile keeps its own copy of the reference, so removing the photo later leaves it. */
  app.post('/v1/character-gallery/:id/profile-photo', orgRoute(async ({ tx, membership, request, reply }) => {
    const g = await galleryRow(tx, (request.params as { id: string }).id);
    if (g === null) return reply.code(404).send({ error: 'photo not found' });
    if (g.character.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    await tx`
      insert into character_profiles (character_id, org_id, photo_storage_key, photo_sha256, photo_media_type, photo_byte_size, updated_by)
      values (${g.character.id}::uuid, ${membership.orgId}::uuid, ${g.storage_key}, ${g.sha256}, ${g.media_type}, ${g.byte_size}, ${membership.userId}::uuid)
      on conflict (character_id) do update set photo_storage_key = excluded.photo_storage_key, photo_sha256 = excluded.photo_sha256,
        photo_media_type = excluded.photo_media_type, photo_byte_size = excluded.photo_byte_size, updated_by = excluded.updated_by, updated_at = now()`;
    return { photoUrl: url(g.storage_key) };
  }));

  /* ── hair and makeup looks ──────────────────────────────────────────────── */

  const readLooks = async (tx: OrgTx, characterId: string) => {
    const rows = await tx<Record<string, unknown>[]>`
      select l.*, g.storage_key as photo_key from character_looks l left join character_gallery g on g.id = l.gallery_id
      where l.character_id = ${characterId}::uuid order by l.position asc, l.created_at asc, l.id asc`;
    return rows.map((r) => {
      const out: Record<string, unknown> = { id: r['id'], galleryId: r['gallery_id'] ?? null, photoUrl: url((r['photo_key'] as string | null) ?? null), position: r['position'] };
      for (const f of LOOK) out[f.key] = (r[f.column] as string | null) ?? null;
      return out;
    });
  };

  const galleryFor = async (tx: OrgTx, characterId: string, raw: unknown): Promise<{ ok: true; value: string | null } | { ok: false; error: string }> => {
    if (raw === null || raw === '') return { ok: true, value: null };
    if (typeof raw !== 'string' || !UUID.test(raw)) return { ok: false, error: 'galleryId must be one of this character’s gallery photos, or null' };
    const [g] = await tx<{ id: string }[]>`select id from character_gallery where id = ${raw}::uuid and character_id = ${characterId}::uuid`;
    return g === undefined ? { ok: false, error: 'galleryId must be one of this character’s gallery photos, or null' } : { ok: true, value: g.id };
  };

  app.get('/v1/characters/:id/looks', orgRoute(async ({ tx, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    return { looks: await readLooks(tx, c.id) };
  }));

  /** Every field read and checked before anything is written: a refusal leaves nothing behind. */
  const parseLook = async (tx: OrgTx, characterId: string, b: Record<string, unknown>): Promise<{ cols: string[]; vals: unknown[] } | string> => {
    const unknown = unknownFields(b, [...LOOK.map((f) => f.key), 'galleryId']);
    if (unknown.length > 0) return `unknown field: ${unknown.join(', ')}`;
    const read = readFields(LOOK, b, 'update');
    if ('error' in read) return read.error;
    const cols = [...read.values.keys()];
    const vals: unknown[] = [...read.values.values()];
    if ('galleryId' in b) {
      const g = await galleryFor(tx, characterId, b['galleryId']);
      if (!g.ok) return g.error;
      cols.push('gallery_id'); vals.push(g.value);
    }
    return { cols, vals };
  };
  const applyLook = async (tx: OrgTx, lookId: string, p: { cols: string[]; vals: unknown[] }): Promise<void> => {
    if (p.cols.length === 0) return;
    await tx.unsafe(`update character_looks set ${p.cols.map((col, i) => `"${col}" = $${i + 1}`).join(', ')}, updated_at = now() where id = $${p.cols.length + 1}`,
      [...p.vals, lookId] as never[]);
  };

  app.post('/v1/characters/:id/looks', orgRoute(async ({ tx, membership, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    if (c.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const parsed = await parseLook(tx, c.id, body(request));
    if (typeof parsed === 'string') return reply.code(400).send({ error: parsed });
    const [{ next } = { next: 0 }] = await tx<{ next: number }[]>`
      select coalesce(max(position) + 1, 0)::int as next from character_looks where character_id = ${c.id}::uuid`;
    const [row] = await tx<{ id: string }[]>`insert into character_looks (org_id, character_id, position, created_by)
      values (${membership.orgId}::uuid, ${c.id}::uuid, ${next}, ${membership.userId}::uuid) returning id`;
    const id = row?.id ?? '';
    await applyLook(tx, id, parsed);
    return reply.code(201).send({ id, looks: await readLooks(tx, c.id) });
  }));

  const lookRow = async (tx: OrgTx, id: string) => {
    if (!UUID.test(id)) return null;
    const [r] = await tx<{ id: string; character_id: string }[]>`select id, character_id from character_looks where id = ${id}::uuid`;
    if (r === undefined) return null;
    const c = await characterOf(tx, r.character_id);
    return c === null ? null : { id: r.id, character: c };
  };

  app.patch('/v1/character-looks/:id', orgRoute(async ({ tx, request, reply }) => {
    const l = await lookRow(tx, (request.params as { id: string }).id);
    if (l === null) return reply.code(404).send({ error: 'look not found' });
    if (l.character.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const parsed = await parseLook(tx, l.character.id, body(request));
    if (typeof parsed === 'string') return reply.code(400).send({ error: parsed });
    await applyLook(tx, l.id, parsed);
    return { looks: await readLooks(tx, l.character.id) };
  }));

  app.delete('/v1/character-looks/:id', orgRoute(async ({ tx, request, reply }) => {
    const l = await lookRow(tx, (request.params as { id: string }).id);
    if (l === null) return reply.code(404).send({ error: 'look not found' });
    if (l.character.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    await tx`delete from character_looks where id = ${l.id}::uuid`;
    return { looks: await readLooks(tx, l.character.id) };
  }));

  /* ── colours that suit, colours to avoid ────────────────────────────────── */

  const readColours = async (tx: OrgTx, characterId: string): Promise<{ suit: string[]; avoid: string[] }> => {
    const rows = await tx<{ kind: 'suit' | 'avoid'; hex: string }[]>`
      select p.kind, s.hex from character_palettes p join palette_swatches s on s.palette_id = p.id
      where p.character_id = ${characterId}::uuid and p.kind in ('suit','avoid') order by s.sort asc, s.id asc`;
    return { suit: rows.filter((r) => r.kind === 'suit').map((r) => r.hex), avoid: rows.filter((r) => r.kind === 'avoid').map((r) => r.hex) };
  };

  app.get('/v1/characters/:id/colours', orgRoute(async ({ tx, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    return readColours(tx, c.id);
  }));

  app.post('/v1/characters/:id/colours', orgRoute(async ({ tx, membership, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    if (c.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const unknown = unknownFields(b, ['list', 'hex']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const list = b['list'];
    if (list !== 'suit' && list !== 'avoid') return reply.code(400).send({ error: 'list must be suit or avoid' });
    const hex = typeof b['hex'] === 'string' ? b['hex'].trim() : '';
    if (!HEX.test(hex)) return reply.code(400).send({ error: 'hex must be a colour code like #1c2330' });
    await tx`insert into character_palettes (org_id, character_id, name, kind, created_by)
             values (${membership.orgId}::uuid, ${c.id}::uuid, ${list === 'suit' ? 'Colours that suit' : 'Colours to avoid'}, ${list}, ${membership.userId}::uuid)
             on conflict (character_id, kind) where kind in ('suit','avoid') do nothing`;
    const [p] = await tx<{ id: string }[]>`select id from character_palettes where character_id = ${c.id}::uuid and kind = ${list}`;
    await tx`insert into palette_swatches (org_id, palette_id, hex, sort)
             select ${membership.orgId}::uuid, ${p?.id ?? ''}::uuid, ${hex.toLowerCase()},
                    coalesce((select max(sort) + 1 from palette_swatches where palette_id = ${p?.id ?? ''}::uuid), 0)
             on conflict (palette_id, hex) do nothing`;
    return readColours(tx, c.id);
  }));

  app.delete('/v1/characters/:id/colours/:list/:hex', orgRoute(async ({ tx, request, reply }) => {
    const params = request.params as { id: string; list: string; hex: string };
    const c = await characterOf(tx, params.id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    if (c.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    if (params.list !== 'suit' && params.list !== 'avoid') return reply.code(400).send({ error: 'list must be suit or avoid' });
    const hex = `#${params.hex.replace(/^#/, '')}`.toLowerCase();
    if (!HEX.test(hex)) return reply.code(400).send({ error: 'hex must be a colour code like 1c2330' });
    await tx`delete from palette_swatches s using character_palettes p
             where s.palette_id = p.id and p.character_id = ${c.id}::uuid and p.kind = ${params.list} and s.hex = ${hex}`;
    return readColours(tx, c.id);
  }));

  /* ── moodboard references ───────────────────────────────────────────────── */

  const readReferences = async (tx: OrgTx, characterId: string) => {
    const images = await tx<Record<string, unknown>[]>`
      select i.id, i.moodboard_id, b.name as board_name, i.storage_key, i.note, i.price_minor::text, i.tags, i.scene_label, i.change_note,
             i.edited_storage_key, i.created_at
      from moodboard_images i join moodboards b on b.id = i.moodboard_id
      where b.character_id = ${characterId}::uuid and i.back_of_image_id is null
      order by i.created_at asc, i.id asc`;
    const ids = images.map((i) => i['id'] as string);
    const pins = ids.length === 0 ? [] : await tx<Record<string, unknown>[]>`
      select id, moodboard_image_id, label, comment, x::text, y::text, scene_label, location, cost_minor::text, created_at
      from moodboard_image_annotations where moodboard_image_id = any(${ids}::uuid[]) order by created_at asc, id asc`;
    return images.map((i) => ({
      id: i['id'], boardId: i['moodboard_id'], boardName: i['board_name'], url: url(i['storage_key'] as string),
      caption: i['note'] ?? null, priceMinor: i['price_minor'] === null ? null : Number(i['price_minor']), tags: (i['tags'] as string[] | null) ?? [],
      sceneLabel: i['scene_label'] ?? null, changeNote: i['change_note'] ?? null, editedUrl: url((i['edited_storage_key'] as string | null) ?? null),
      markers: pins.filter((p) => p['moodboard_image_id'] === i['id']).map((p) => ({
        id: p['id'], x: Number(p['x']), y: Number(p['y']), note: p['label'], comment: p['comment'],
        sceneLabel: p['scene_label'] ?? null, location: p['location'] ?? null, costMinor: p['cost_minor'] === null ? null : Number(p['cost_minor']),
      })),
    }));
  };

  app.get('/v1/characters/:id/references', orgRoute(async ({ tx, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    return { references: await readReferences(tx, c.id) };
  }));

  /**
   * The board a reference added from his Moodboard tab lands on: the character's own board if it has
   * one (the oldest, so the answer does not move), or a new one named for the character.
   */
  app.post('/v1/characters/:id/reference-board', orgRoute(async ({ tx, membership, request, reply }) => {
    const c = await characterOf(tx, (request.params as { id: string }).id);
    if (c === null) return reply.code(404).send({ error: 'character not found' });
    if (c.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const [have] = await tx<{ id: string }[]>`select id from moodboards where character_id = ${c.id}::uuid order by created_at asc, id asc limit 1`;
    if (have !== undefined) return { boardId: have.id, projectId: c.projectId, created: false };
    const [made] = await tx<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${membership.orgId}::uuid, ${c.projectId}::uuid, 'character', ${c.id}::uuid, ${`${c.name} · references`.slice(0, 120)}, ${membership.userId}::uuid)
      returning id`;
    return reply.code(201).send({ boardId: made?.id, projectId: c.projectId, created: true });
  }));

  app.patch('/v1/moodboard-images/:id/reference', orgRoute(async ({ tx, request, reply }) => {
    const r = await referenceOf(tx, (request.params as { id: string }).id);
    if (r === null) return reply.code(404).send({ error: 'reference not found' });
    if (r.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const unknown = unknownFields(b, ['caption', 'price', 'tags', 'sceneLabel', 'changeNote']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const read = readFields([t('caption', 'note', 1000), t('sceneLabel', 'scene_label', 60), t('changeNote', 'change_note', 1000)], b, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const sets: [string, unknown][] = [...read.values.entries()];
    if ('price' in b) {
      const m = minorFrom(b['price'], 'price');
      if (!m.ok) return reply.code(400).send({ error: m.error });
      sets.push(['price_minor', m.value]);
    }
    if ('tags' in b) {
      const raw = b['tags'];
      const list = typeof raw === 'string' ? raw.split(',') : Array.isArray(raw) ? raw : null;
      if (list === null || list.some((x) => typeof x !== 'string')) return reply.code(400).send({ error: 'tags must be words, separated by commas' });
      const tags = [...new Set((list as string[]).map((x) => x.trim()).filter((x) => x !== ''))];
      if (tags.length > 12 || tags.some((x) => x.length > 40)) return reply.code(400).send({ error: 'tags must be up to 12 words, each up to 40 characters' });
      sets.push(['tags', tags]);
    }
    for (const [col, v] of sets) {
      if (col === 'tags') await tx`update moodboard_images set tags = ${tx.array(v as string[])}::text[] where id = ${r.id}::uuid`;
      else await tx.unsafe(`update moodboard_images set "${col}" = $1 where id = $2`, [v, r.id] as never[]);
    }
    const all = await readReferences(tx, r.characterId);
    return { reference: all.find((x) => x.id === r.id) ?? null };
  }));

  app.put('/v1/moodboard-images/:id/edited', orgRoute(async ({ tx, membership, request, reply }) => {
    const r = await referenceOf(tx, (request.params as { id: string }).id);
    if (r === null) return reply.code(404).send({ error: 'reference not found' });
    if (r.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const unknown = unknownFields(b, ['sha256', 'mediaType']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const attached = await attachImage(tx, storage, membership.orgId, r.projectId, b);
    if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
    await tx`update moodboard_images set edited_storage_key = ${attached.image.storageKey}, edited_sha256 = ${attached.image.sha256},
             edited_media_type = ${attached.image.mediaType}, edited_byte_size = ${attached.image.byteSize} where id = ${r.id}::uuid`;
    return { editedUrl: url(attached.image.storageKey) };
  }));

  app.delete('/v1/moodboard-images/:id/edited', orgRoute(async ({ tx, request, reply }) => {
    const r = await referenceOf(tx, (request.params as { id: string }).id);
    if (r === null) return reply.code(404).send({ error: 'reference not found' });
    if (r.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    await tx`update moodboard_images set edited_storage_key = null, edited_sha256 = null, edited_media_type = null, edited_byte_size = null where id = ${r.id}::uuid`;
    return { editedUrl: null };
  }));

  /**
   * His markers: dropped on the raw image, then the garment or remark, scene, location and average cost.
   * A pin here is the moodboard's own pin (it shows in the Customize studio too); his single "Garment or
   * remark" is both its part and its instruction, since a pin with either missing is refused (0081).
   */
  const MARK: readonly Field[] = [t('note', 'label', 120), t('sceneLabel', 'scene_label', 60), t('location', 'location', 120)];
  /** A marker's change, read and checked whole before anything is written. */
  const parseMark = (b: Record<string, unknown>, creating: boolean): Map<string, unknown> | string => {
    const unknown = unknownFields(b, ['note', 'sceneLabel', 'location', 'cost', 'x', 'y']);
    if (unknown.length > 0) return `unknown field: ${unknown.join(', ')}`;
    const read = readFields(MARK, b, 'update');
    if ('error' in read) return read.error;
    const out = new Map<string, unknown>();
    if (read.values.has('label') || creating) {
      const note = read.values.get('label') ?? null;
      if (note === null) return 'note is required: a marker says what it marks';
      out.set('label', note); out.set('comment', note);
    }
    if (read.values.has('scene_label')) out.set('scene_label', read.values.get('scene_label') ?? null);
    if (read.values.has('location')) out.set('location', read.values.get('location') ?? null);
    if ('cost' in b) {
      const m = minorFrom(b['cost'], 'cost');
      if (!m.ok) return m.error;
      out.set('cost_minor', m.value);
    }
    for (const axis of ['x', 'y'] as const) {
      if (!(axis in b) && !creating) continue;
      const a = axisFrom(b[axis], axis);
      if (!a.ok) return a.error;
      out.set(axis, a.value);
    }
    return out;
  };

  app.post('/v1/moodboard-images/:id/markers', orgRoute(async ({ tx, membership, request, reply }) => {
    const r = await referenceOf(tx, (request.params as { id: string }).id);
    if (r === null) return reply.code(404).send({ error: 'reference not found' });
    if (r.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const m = parseMark(body(request), true);
    if (typeof m === 'string') return reply.code(400).send({ error: m });
    const [pin] = await tx<{ id: string }[]>`
      insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, scene_label, location, cost_minor, created_by)
      values (${membership.orgId}::uuid, ${r.id}::uuid, 'garment', ${m.get('label') as string}, ${m.get('comment') as string}, ${m.get('x') as number}, ${m.get('y') as number},
              ${(m.get('scene_label') as string | null | undefined) ?? null}, ${(m.get('location') as string | null | undefined) ?? null},
              ${(m.get('cost_minor') as number | null | undefined) ?? null}, ${membership.userId}::uuid)
      returning id`;
    const all = await readReferences(tx, r.characterId);
    return reply.code(201).send({ id: pin?.id, reference: all.find((x2) => x2.id === r.id) ?? null });
  }));

  const markRow = async (tx: OrgTx, id: string) => {
    if (!UUID.test(id)) return null;
    const [p] = await tx<{ id: string; moodboard_image_id: string }[]>`select id, moodboard_image_id from moodboard_image_annotations where id = ${id}::uuid`;
    if (p === undefined) return null;
    const r = await referenceOf(tx, p.moodboard_image_id);
    return r === null ? null : { id: p.id, reference: r };
  };

  app.patch('/v1/moodboard-markers/:id', orgRoute(async ({ tx, request, reply }) => {
    const m = await markRow(tx, (request.params as { id: string }).id);
    if (m === null) return reply.code(404).send({ error: 'marker not found' });
    if (m.reference.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const change = parseMark(body(request), false);
    if (typeof change === 'string') return reply.code(400).send({ error: change });
    for (const [col, v] of change) {
      await tx.unsafe(`update moodboard_image_annotations set "${col}" = $1, updated_at = now() where id = $2`, [v, m.id] as never[]);
    }
    const all = await readReferences(tx, m.reference.characterId);
    return { reference: all.find((x) => x.id === m.reference.id) ?? null };
  }));

  app.delete('/v1/moodboard-markers/:id', orgRoute(async ({ tx, request, reply }) => {
    const m = await markRow(tx, (request.params as { id: string }).id);
    if (m === null) return reply.code(404).send({ error: 'marker not found' });
    if (m.reference.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    await tx`delete from moodboard_image_annotations where id = ${m.id}::uuid`;
    const all = await readReferences(tx, m.reference.characterId);
    return { reference: all.find((x) => x.id === m.reference.id) ?? null };
  }));

}
