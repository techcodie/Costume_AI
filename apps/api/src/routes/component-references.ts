/**
 * THE TEACHER'S COMPONENTS ENCYCLOPEDIA ("CostumeAI Studio", 30 November
 * 2026), on 0150. His ten subjects and their types are the vocabulary in
 * ../component-taxonomy.ts; what the studio adds to them is here.
 *
 *   GET    /v1/components                    his subjects, each with the studio's picture count
 *   GET    /v1/components/:subject           a subject: its types, its pictures, my saves of it, and saves shared with me
 *   POST   /v1/components/:subject/pictures  a picture of one of his types (?projectId= is the production whose storage holds the bytes)
 *   PATCH  /v1/component-pictures/:id        caption and tags
 *   DELETE /v1/component-pictures/:id
 *   GET    /v1/component-pictures/:id/file   the picture, as a download
 *   GET    /v1/component-saves/options       what a save can name — every list real (?production= picks which)
 *   GET    /v1/component-saves               my saves
 *   PUT    /v1/component-saves               his "Save to board": save, or save again, a picture or a type
 *   DELETE /v1/component-saves/:id           unsave
 *
 * HIS SAMPLES ARE NOT HERE. His file draws made-up references (a variant word
 * before each type name, a caption and two tags picked by a hash) and offers
 * made-up productions, scenes, characters, boards and team members to save
 * them for. A picture here is one somebody uploaded; every list a save offers
 * is read from the studio's own rows.
 *
 * A SCENE IS ITS DERIVED KEY (p:/m:/a:), read off the production's newest
 * script as the breakdown stands (`loadBreakdown`, which applies the operation
 * log). The script id is a lookup handle only and is never stored — scenes
 * rows are rebuilt on every re-parse; the key survives it.
 *
 * Every write is validated whole before anything is written: orgRoute commits
 * unless the handler throws, so a refusal after a write would keep the write.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import { recordActivity } from '../activity.js';
import { headingLabelOf } from '../breakdown/heading-correction.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import { BOARD_CATEGORY, COMPONENT_SUBJECTS, isComponentType, subjectBySlug } from '../component-taxonomy.js';
import { UUID, attachImage, readFields, unknownFields, type Field } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { loadBreakdown } from '../scene-dto.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { orgMembers } from './moodboard-comments.js';

/** His six "Save for" chips, as stored. */
export const DESTINATIONS = ['project', 'scene', 'character', 'starcast', 'personal', 'reference'] as const;
type Destination = (typeof DESTINATIONS)[number];
/** The star cast as the brief bills it (0148). */
export const BILLINGS = ['Lead', 'Supporting', 'Cameo'] as const;
export const VISIBILITIES = ['me', 'team', 'selected'] as const;
/** 0150's component_saves_scene_key_shape, and 0075's vocabulary without the backfill-only `u:`. */
const SCENE_KEY = /^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$/;
const NOTE_MAX = 500;

const PICTURE_FIELDS: readonly Field[] = [
  { key: 'caption', column: 'caption', kind: 'text', max: 200 },
  { key: 'tags', column: 'tags', kind: 'list', item: 'text', itemMax: 40, maxItems: 12 },
];

const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : String(v));

interface PictureRow {
  id: string; subject: string; category: string; tab: string; type: string; caption: string | null; tags: string[];
  storage_key: string; sha256: string; media_type: string; byte_size: number;
  created_by: string; created_by_name: string | null; created_by_email: string; created_at: Date;
}

interface SaveRow {
  id: string; user_id: string; picture_id: string | null; subject: string; category: string; tab: string; type: string;
  destinations: string[]; project_id: string | null; project_title: string | null; scene_key: string | null; scene_label: string | null;
  character_id: string | null; character_name: string | null; billing: string | null;
  moodboard_id: string | null; moodboard_name: string | null; moodboard_image_id: string | null;
  note: string | null; visibility: string; members: string[]; updated_at: Date;
}

const nameOf = (displayName: string | null, email: string): string =>
  displayName !== null && displayName.trim() !== '' ? displayName.trim() : (email.split('@')[0] ?? 'member');

const SAVE_SELECT = `
  s.id, s.user_id, s.picture_id, s.subject, s.category, s.tab, s.type, s.destinations, s.project_id, p.title as project_title,
  s.scene_key, s.scene_label, s.character_id, c.canonical_name as character_name, s.billing,
  s.moodboard_id, b.name as moodboard_name, s.moodboard_image_id, s.note, s.visibility, s.members, s.updated_at`;
const SAVE_FROM = `
  component_saves s
  left join projects p on p.id = s.project_id
  left join characters c on c.id = s.character_id
  left join moodboards b on b.id = s.moodboard_id`;

function saveShape(r: SaveRow): Record<string, unknown> {
  return {
    id: r.id, pictureId: r.picture_id, subject: r.subject, category: r.category, tab: r.tab, type: r.type,
    destinations: r.destinations, projectId: r.project_id, projectTitle: r.project_title,
    sceneKey: r.scene_key, sceneLabel: r.scene_label, characterId: r.character_id, characterName: r.character_name,
    billing: r.billing, moodboardId: r.moodboard_id, moodboardName: r.moodboard_name, moodboardImageId: r.moodboard_image_id,
    note: r.note, visibility: r.visibility, members: r.members, updatedAt: iso(r.updated_at),
  };
}

/** The scenes of a production's newest parsed script, each by its derived key, with the label a person picks it by. */
async function scenesOf(tx: OrgTx, projectId: string): Promise<{
  script: { id: string; filename: string } | null; scenes: { key: string; label: string }[]; unkeyed: number;
}> {
  const [script] = await tx<{ id: string; filename: string }[]>`
    select id, filename from scripts where project_id = ${projectId}::uuid and status = 'ready'
    order by created_at desc, id desc limit 1`;
  if (script === undefined) return { script: null, scenes: [], unkeyed: 0 };
  const { scenes } = await loadBreakdown(tx, script.id);
  // Counted on the heading the label SHOWS: a corrected one is named corrected (`headingLabelOf`), a different line.
  const slugCount = new Map<string, number>();
  for (const s of scenes) slugCount.set(headingLabelOf(s), (slugCount.get(headingLabelOf(s)) ?? 0) + 1);
  const out: { key: string; label: string }[] = [];
  let unkeyed = 0;
  for (const s of scenes) {
    const key = breakdownKeyOf(s);
    // A key the column would refuse is not offered — and is COUNTED, on the interface, rather than dropped unseen.
    if (!SCENE_KEY.test(key)) { unkeyed += 1; continue; }
    // The production's own number where the script prints one; otherwise the slug, and — since a slug
    // repeats whenever the story returns to a place — the page it starts on when it does. Never a position.
    const numbered = s.displayNumber !== null && s.displayNumber !== undefined && s.displayNumber !== '' ? `Sc ${s.displayNumber} · ` : '';
    const page = numbered === '' && (slugCount.get(headingLabelOf(s)) ?? 0) > 1 && s.pageStart !== null && s.pageStart !== undefined ? ` · page ${s.pageStart}` : '';
    out.push({ key, label: `${numbered}${headingLabelOf(s)}${page}`.slice(0, 200) });
  }
  return { script, scenes: out, unkeyed };
}

/** A production of this organisation, with whether it is archived. Null when it is not one (RLS). */
async function productionOf(tx: OrgTx, id: unknown): Promise<{ id: string; title: string; archived: boolean } | null> {
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  const [p] = await tx<{ id: string; title: string; archived: boolean }[]>`
    select id, title, archived_at is not null as archived from projects where id = ${id}::uuid`;
  return p ?? null;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; status: number; error: string };
const refuse = (status: number, error: string): { ok: false; status: number; error: string } => ({ ok: false, status, error });

interface SavePlan {
  existingId: string | null;
  picture: PictureRow | null;
  path: { subject: string; category: string; tab: string; type: string };
  destinations: Destination[];
  projectId: string | null;
  scene: { key: string; label: string } | null;
  characterId: string | null;
  billing: string | null;
  board: { kind: 'existing'; id: string; projectId: string } | { kind: 'new'; name: string; projectId: string; characterId: string } | null;
  note: string | null;
  visibility: string;
  members: string[];
}

export function registerComponentReferences(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  const body = (request: { body: unknown }): Record<string, unknown> =>
    (request.body !== null && typeof request.body === 'object' && !Array.isArray(request.body) ? request.body : {}) as Record<string, unknown>;

  const pictureShape = (r: PictureRow): Record<string, unknown> => ({
    id: r.id, subject: r.subject, category: r.category, tab: r.tab, type: r.type, caption: r.caption, tags: r.tags,
    url: storage.presignDownload(r.storage_key).url, mediaType: r.media_type,
    createdBy: { id: r.created_by, name: nameOf(r.created_by_name, r.created_by_email) }, createdAt: iso(r.created_at),
  });

  const pictureRows = (tx: OrgTx, where: { subject?: string; id?: string }) => tx<PictureRow[]>`
    select cp.id, cp.subject, cp.category, cp.tab, cp.type, cp.caption, cp.tags, cp.storage_key, cp.sha256, cp.media_type, cp.byte_size,
           cp.created_by, u.display_name as created_by_name, u.email as created_by_email, cp.created_at
    from component_pictures cp join users u on u.id = cp.created_by
    where ${where.id !== undefined ? tx`cp.id = ${where.id}::uuid` : tx`cp.subject = ${where.subject ?? ''}`}
    order by cp.created_at desc, cp.id desc`;

  const mySaves = (tx: OrgTx, userId: string, subject: string | null) => tx<SaveRow[]>`
    select ${tx.unsafe(SAVE_SELECT)} from ${tx.unsafe(SAVE_FROM)}
    where s.user_id = ${userId}::uuid ${subject === null ? tx`` : tx`and s.subject = ${subject}`}
    order by s.updated_at desc, s.id desc`;

  /* ── his subjects ─────────────────────────────────────────────────────────── */

  app.get('/v1/components', orgRoute(async ({ tx, membership }) => {
    const counts = await tx<{ subject: string; n: number }[]>`select subject, count(*)::int as n from component_pictures group by subject`;
    const by = new Map(counts.map((c) => [c.subject, c.n]));
    const [{ saved } = { saved: 0 }] = await tx<{ saved: number }[]>`
      select count(*)::int as saved from component_saves where user_id = ${membership.userId}::uuid`;
    return {
      subjects: COMPONENT_SUBJECTS.map((s) => ({ slug: s.slug, name: s.name, caption: s.caption, pictures: by.get(s.slug) ?? 0 })),
      savedTotal: saved,
    };
  }));

  app.get('/v1/components/:subject', orgRoute(async ({ tx, membership, request, reply }) => {
    const subject = subjectBySlug((request.params as { subject: string }).subject);
    if (subject === null) return reply.code(404).send({ error: 'no such subject' });
    const pictures = await pictureRows(tx, { subject: subject.slug });
    const mine = await mySaves(tx, membership.userId, subject.slug);
    // Saves other people made and chose to show to the whole team, or to me by name.
    const shared = await tx<{ picture_id: string | null; category: string; tab: string; type: string; display_name: string | null; email: string }[]>`
      select s.picture_id, s.category, s.tab, s.type, u.display_name, u.email
      from component_saves s join users u on u.id = s.user_id
      where s.subject = ${subject.slug} and s.user_id <> ${membership.userId}::uuid
        and (s.visibility = 'team' or (s.visibility = 'selected' and ${membership.userId}::uuid = any(s.members)))
      order by s.updated_at desc, s.id desc`;
    const [{ saved } = { saved: 0 }] = await tx<{ saved: number }[]>`
      select count(*)::int as saved from component_saves where user_id = ${membership.userId}::uuid`;
    return {
      subject,
      pictures: pictures.map(pictureShape),
      mine: mine.map(saveShape),
      shared: shared.map((r) => ({ pictureId: r.picture_id, category: r.category, tab: r.tab, type: r.type, by: nameOf(r.display_name, r.email) })),
      savedTotal: saved,
    };
  }));

  /* ── pictures ─────────────────────────────────────────────────────────────── */

  app.post('/v1/components/:subject/pictures', orgRoute(async ({ tx, membership, request, reply }) => {
    const subject = subjectBySlug((request.params as { subject: string }).subject);
    if (subject === null) return reply.code(404).send({ error: 'no such subject' });
    const b = body(request);
    const unknown = unknownFields(b, ['category', 'tab', 'type', 'caption', 'tags', 'sha256', 'mediaType']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const [category, tab, type] = [b['category'], b['tab'], b['type']];
    if (typeof category !== 'string' || typeof tab !== 'string' || typeof type !== 'string' || !isComponentType(subject.slug, category, tab, type)) {
      return reply.code(400).send({ error: `category, tab and type must name one of the types in ${subject.name}` });
    }
    const read = readFields(PICTURE_FIELDS, b, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const projectId = (request.query as { projectId?: string }).projectId ?? null;
    const attached = await attachImage(tx, storage, membership.orgId, projectId !== null && UUID.test(projectId) ? projectId : null, b);
    if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
    // The same picture under the same type once: sending it again returns the one already there.
    const [row] = await tx<{ id: string; inserted: boolean }[]>`
      insert into component_pictures (org_id, subject, category, tab, type, caption, tags, storage_key, sha256, media_type, byte_size, created_by)
      values (${membership.orgId}::uuid, ${subject.slug}, ${category}, ${tab}, ${type},
              ${(read.values.get('caption') as string | null | undefined) ?? null}, ${(read.values.get('tags') as string[] | undefined) ?? []},
              ${attached.image.storageKey}, ${attached.image.sha256}, ${attached.image.mediaType}, ${attached.image.byteSize}, ${membership.userId}::uuid)
      on conflict (org_id, subject, category, tab, type, sha256) do update set updated_at = component_pictures.updated_at
      returning id, (xmax = 0) as inserted`;
    if (row === undefined) throw new Error('component picture insert returned no row');
    const [picture] = await pictureRows(tx, { id: row.id });
    if (picture === undefined) throw new Error('component picture vanished after insert');
    return reply.code(row.inserted ? 201 : 200).send({ picture: pictureShape(picture), created: row.inserted });
  }));

  const pictureById = async (tx: OrgTx, id: string): Promise<PictureRow | null> => {
    if (!UUID.test(id)) return null;
    const [p] = await pictureRows(tx, { id });
    return p ?? null;
  };

  app.patch('/v1/component-pictures/:id', orgRoute(async ({ tx, request, reply }) => {
    const p = await pictureById(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'picture not found' });
    const b = body(request);
    const unknown = unknownFields(b, PICTURE_FIELDS.map((f) => f.key));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field: ${unknown.join(', ')}` });
    const read = readFields(PICTURE_FIELDS, b, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'send a caption, tags, or both' });
    // readFields keys what it read by COLUMN.
    if (read.values.has('caption')) await tx`update component_pictures set caption = ${(read.values.get('caption') as string | null) ?? null}, updated_at = now() where id = ${p.id}::uuid`;
    if (read.values.has('tags')) await tx`update component_pictures set tags = ${(read.values.get('tags') as string[] | null) ?? []}, updated_at = now() where id = ${p.id}::uuid`;
    const [fresh] = await pictureRows(tx, { id: p.id });
    if (fresh === undefined) throw new Error('component picture vanished after update');
    return { picture: pictureShape(fresh) };
  }));

  app.delete('/v1/component-pictures/:id', orgRoute(async ({ tx, request, reply }) => {
    const p = await pictureById(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'picture not found' });
    // A save of an archived production cannot be removed (0133), so neither can the picture it names.
    const [held] = await tx<{ n: number }[]>`
      select count(*)::int as n from component_saves s join projects pr on pr.id = s.project_id
      where s.picture_id = ${p.id}::uuid and pr.archived_at is not null`;
    if ((held?.n ?? 0) > 0) return reply.code(409).send({ error: `${ARCHIVED_SENTENCE} A save for it names this picture.` });
    await tx`delete from component_pictures where id = ${p.id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /** The picture itself, always as a download: never inline, never sniffed. */
  app.get('/v1/component-pictures/:id/file', orgRoute(async ({ tx, request, reply }) => {
    const p = await pictureById(tx, (request.params as { id: string }).id);
    if (p === null) return reply.code(404).send({ error: 'picture not found' });
    const bytes = await storage.get(p.storage_key);
    const ext = p.media_type.split('/')[1] === 'jpeg' ? 'jpg' : (p.media_type.split('/')[1] ?? 'img');
    const name = `${p.type} ${p.caption ?? ''}`.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'picture';
    reply.header('content-type', p.media_type);
    reply.header('content-disposition', `attachment; filename="${name}.${ext}"`);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.code(200).send(Buffer.from(bytes));
  }));

  /* ── saves ────────────────────────────────────────────────────────────────── */

  app.get('/v1/component-saves/options', orgRoute(async ({ tx, membership, request, reply }) => {
    const q = request.query as { production?: string; projectId?: string };
    const productions = await tx<{ id: string; title: string; archived: boolean }[]>`
      select id, title, archived_at is not null as archived from projects order by lower(title), id`;
    const chosen = await productionOf(tx, q.production ?? q.projectId);
    if (chosen === null) return reply.code(404).send({ error: 'production not found' });
    const { script, scenes, unkeyed } = await scenesOf(tx, chosen.id);
    const characters = await tx<{ id: string; canonical_name: string }[]>`
      select id, canonical_name from characters where project_id = ${chosen.id}::uuid
      order by scene_count desc nulls last, canonical_name, id`;
    const cast = await tx<{ actor: string; character_name: string | null; billing: string }[]>`
      select actor, character_name, billing from project_star_cast where project_id = ${chosen.id}::uuid order by position, actor`;
    const boards = await tx<{ id: string; name: string; character_name: string | null }[]>`
      select b.id, b.name, c.canonical_name as character_name from moodboards b left join characters c on c.id = b.character_id
      where b.project_id = ${chosen.id}::uuid and b.subject_kind in ('character', 'costume') order by lower(b.name), b.id`;
    const members = (await orgMembers(tx)).filter((m) => m.id !== membership.userId);
    return {
      productions,
      production: chosen,
      script,
      scenes,
      // Scenes whose key this column cannot hold: not offered, and said so.
      scenesNotOffered: unkeyed,
      characters: characters.map((c) => ({ id: c.id, name: c.canonical_name })),
      billings: BILLINGS.map((billing) => ({
        billing,
        cast: cast.filter((c) => c.billing === billing).map((c) => (c.character_name === null ? c.actor : `${c.actor} as ${c.character_name}`)),
      })),
      boards: boards.map((b) => ({ id: b.id, name: b.name, characterName: b.character_name })),
      members: members.map((m) => ({ id: m.id, displayName: m.displayName })),
    };
  }));

  app.get('/v1/component-saves', orgRoute(async ({ tx, membership }) => ({
    saves: (await mySaves(tx, membership.userId, null)).map(saveShape),
  })));

  /** Reads the whole request into a plan, or a refusal. Writes nothing. */
  const planSave = async (tx: OrgTx, userId: string, b: Record<string, unknown>): Promise<Parsed<SavePlan>> => {
    const unknown = unknownFields(b, ['pictureId', 'subject', 'category', 'tab', 'type', 'destinations', 'projectId', 'scriptId', 'sceneKey',
      'characterId', 'billing', 'moodboardId', 'newBoardName', 'note', 'visibility', 'members']);
    if (unknown.length > 0) return refuse(400, `unknown field: ${unknown.join(', ')}`);

    /* What is saved: a picture, or a type nobody has a picture of yet. */
    let picture: PictureRow | null = null;
    let path: SavePlan['path'];
    if (b['pictureId'] !== undefined && b['pictureId'] !== null) {
      if (['subject', 'category', 'tab', 'type'].some((k) => b[k] !== undefined)) return refuse(400, 'send a pictureId or a type, not both');
      if (typeof b['pictureId'] !== 'string') return refuse(400, 'pictureId must be a picture id');
      picture = await pictureById(tx, b['pictureId']);
      if (picture === null) return refuse(404, 'picture not found');
      path = { subject: picture.subject, category: picture.category, tab: picture.tab, type: picture.type };
    } else {
      const [subject, category, tab, type] = [b['subject'], b['category'], b['tab'], b['type']];
      if (typeof subject !== 'string' || typeof category !== 'string' || typeof tab !== 'string' || typeof type !== 'string'
        || !isComponentType(subject, category, tab, type)) {
        return refuse(400, 'subject, category, tab and type must name one of his types');
      }
      path = { subject, category, tab, type };
    }

    /* His "Save for": at least one of his six. */
    const raw = b['destinations'];
    if (!Array.isArray(raw) || raw.length === 0) return refuse(400, 'choose where to save it: project, scene, character, starcast, personal or reference');
    const destinations: Destination[] = [];
    for (const d of raw) {
      if (typeof d !== 'string' || !(DESTINATIONS as readonly string[]).includes(d)) return refuse(400, `destinations must be among ${DESTINATIONS.join(', ')}`);
      if (!destinations.includes(d as Destination)) destinations.push(d as Destination);
    }
    const wants = (d: Destination): boolean => destinations.includes(d);

    /* The production — needed for the production, a scene, a character, a billing, or a board. */
    const board = b['moodboardId'] ?? null;
    const newBoardName = typeof b['newBoardName'] === 'string' ? b['newBoardName'].trim() : b['newBoardName'] ?? null;
    const needsProduction = wants('project') || wants('scene') || wants('character') || wants('starcast') || board !== null || newBoardName !== null;
    let production: { id: string; title: string; archived: boolean } | null = null;
    if (b['projectId'] !== undefined && b['projectId'] !== null) {
      production = await productionOf(tx, b['projectId']);
      if (production === null) return refuse(404, 'production not found');
    }
    if (needsProduction && production === null) return refuse(400, 'choose the production it is for');
    if (production !== null && production.archived) return refuse(409, ARCHIVED_SENTENCE);

    /* A scene: its key as the production's newest script's breakdown has it, never a row id. */
    let scene: SavePlan['scene'] = null;
    if (wants('scene')) {
      if (production === null) return refuse(400, 'choose the production it is for');
      const key = b['sceneKey'];
      if (typeof key !== 'string' || !SCENE_KEY.test(key)) return refuse(400, 'sceneKey must be a scene key (p:, m: or a:), never a row id');
      const offered = await scenesOf(tx, production.id);
      if (offered.script === null || (b['scriptId'] !== undefined && b['scriptId'] !== offered.script.id)) {
        return refuse(409, 'that script is no longer the production’s newest; choose the scene again');
      }
      const found = offered.scenes.find((s) => s.key === key);
      if (found === undefined) return refuse(400, 'that scene is not in the production’s script');
      scene = found;
    } else if (b['sceneKey'] !== undefined && b['sceneKey'] !== null) {
      return refuse(400, 'a scene is saved only with "scene" among the destinations');
    }

    let characterId: string | null = null;
    if (wants('character')) {
      const id = b['characterId'];
      if (typeof id !== 'string' || !UUID.test(id) || production === null) return refuse(400, 'choose the character');
      const [c] = await tx<{ id: string }[]>`select id from characters where id = ${id}::uuid and project_id = ${production.id}::uuid`;
      if (c === undefined) return refuse(400, 'that character is not in this production');
      characterId = c.id;
    } else if (b['characterId'] !== undefined && b['characterId'] !== null && newBoardName === null) {
      return refuse(400, 'a character is saved only with "character" among the destinations');
    }

    let billing: string | null = null;
    if (wants('starcast')) {
      if (typeof b['billing'] !== 'string' || !(BILLINGS as readonly string[]).includes(b['billing'])) return refuse(400, `billing must be one of ${BILLINGS.join(', ')}`);
      billing = b['billing'];
    } else if (b['billing'] !== undefined && b['billing'] !== null) {
      return refuse(400, 'a billing is saved only with "starcast" among the destinations');
    }

    /* The board: one of the production's, or a new one for the chosen character. A board holds pictures. */
    let plannedBoard: SavePlan['board'] = null;
    if (board !== null && newBoardName !== null) return refuse(400, 'choose a board or name a new one, not both');
    if (board !== null || newBoardName !== null) {
      if (picture === null) return refuse(400, 'a board holds pictures: upload one of this type first, then save it to a board');
      if (production === null) return refuse(400, 'choose the production it is for');
      if (board !== null) {
        if (typeof board !== 'string' || !UUID.test(board)) return refuse(400, 'moodboardId must be a board id');
        const [found] = await tx<{ id: string; project_id: string }[]>`
          select id, project_id from moodboards where id = ${board}::uuid and project_id = ${production.id}::uuid and subject_kind in ('character', 'costume')`;
        if (found === undefined) return refuse(400, 'that board is not one of this production’s');
        plannedBoard = { kind: 'existing', id: found.id, projectId: found.project_id };
      } else {
        if (typeof newBoardName !== 'string' || newBoardName === '' || newBoardName.length > 120) return refuse(400, 'name the new board (up to 120 characters)');
        // A board here is a character's or a costume's (0073): a new one belongs to the character chosen.
        const owner = typeof b['characterId'] === 'string' && UUID.test(b['characterId']) ? b['characterId'] : null;
        if (owner === null) return refuse(400, 'a new board belongs to a character: choose one under Character');
        const [c] = await tx<{ id: string }[]>`select id from characters where id = ${owner}::uuid and project_id = ${production.id}::uuid`;
        if (c === undefined) return refuse(400, 'that character is not in this production');
        plannedBoard = { kind: 'new', name: newBoardName, projectId: production.id, characterId: c.id };
      }
    }

    let note: string | null = null;
    if (b['note'] !== undefined && b['note'] !== null) {
      if (typeof b['note'] !== 'string') return refuse(400, 'note must be text');
      note = b['note'].trim() === '' ? null : b['note'].trim();
      if (note !== null && note.length > NOTE_MAX) return refuse(400, `note must be ${NOTE_MAX} characters or fewer`);
    }

    const visibility = b['visibility'] ?? 'me';
    if (typeof visibility !== 'string' || !(VISIBILITIES as readonly string[]).includes(visibility)) return refuse(400, `visibility must be one of ${VISIBILITIES.join(', ')}`);
    const members: string[] = [];
    if (visibility === 'selected') {
      const m = b['members'];
      if (!Array.isArray(m) || m.length === 0) return refuse(400, 'pick at least one team member');
      const known = new Set((await orgMembers(tx)).map((x) => x.id));
      for (const id of m) {
        if (typeof id !== 'string' || !known.has(id)) return refuse(400, 'every member must be someone in this studio');
        if (!members.includes(id)) members.push(id);
      }
      if (members.length > 50) return refuse(400, 'up to 50 members');
    } else if (Array.isArray(b['members']) && b['members'].length > 0) {
      return refuse(400, 'members are chosen only with visibility "selected"');
    }

    const [existing] = picture !== null
      ? await tx<{ id: string; project_id: string | null }[]>`
          select id, project_id from component_saves where user_id = ${userId}::uuid and picture_id = ${picture.id}::uuid`
      : await tx<{ id: string; project_id: string | null }[]>`
          select id, project_id from component_saves where user_id = ${userId}::uuid and picture_id is null
            and subject = ${path.subject} and category = ${path.category} and tab = ${path.tab} and type = ${path.type}`;
    // Saving again moves the save; a save of an archived production stays as it is (0133).
    if (existing?.project_id !== null && existing?.project_id !== undefined) {
      const was = await productionOf(tx, existing.project_id);
      if (was !== null && was.archived) return refuse(409, ARCHIVED_SENTENCE);
    }

    return {
      ok: true,
      value: {
        existingId: existing?.id ?? null, picture, path, destinations, projectId: production?.id ?? null, scene, characterId, billing,
        board: plannedBoard, note, visibility, members,
      },
    };
  };

  app.put('/v1/component-saves', orgRoute(async ({ tx, membership, request, reply }) => {
    const plan = await planSave(tx, membership.userId, body(request));
    if (!plan.ok) return reply.code(plan.status).send({ error: plan.error });
    const p = plan.value;

    /*
     * Every check has passed; from here on, only writes — in ONE SAVEPOINT. Two first saves of the same
     * picture (or type) by the same person at once both read "no save yet" and both insert; the second
     * meets component_saves_one_per_picture / _one_per_type. Answered as a 409 with the board and pin it
     * made rolled back with it, not a 500, and not a 409 that keeps a half-written save (orgRoute commits
     * whatever a handler that RETURNS wrote).
     */
    let id: string;
    try {
      id = await tx.savepoint(async (sp) => writeSave(sp as unknown as OrgTx, membership, request, p));
    } catch (error) {
      const e = error as { code?: string; constraint_name?: string };
      if (e.code === '23505' && (e.constraint_name === 'component_saves_one_per_picture' || e.constraint_name === 'component_saves_one_per_type')) {
        return reply.code(409).send({ error: 'it was saved at the same moment', detail: 'Another save of this by you landed first. Save again to change it.' });
      }
      throw error;
    }
    const [saved] = await tx<SaveRow[]>`select ${tx.unsafe(SAVE_SELECT)} from ${tx.unsafe(SAVE_FROM)} where s.id = ${id}::uuid`;
    if (saved === undefined) throw new Error('component save vanished after write');
    return reply.code(p.existingId === null ? 201 : 200).send({ save: saveShape(saved) });
  }));

  /** The writes of one save, as planned: the board and its pin when asked for, then the save itself. Returns the save's id. */
  const writeSave = async (tx: OrgTx, membership: { orgId: string; userId: string }, request: FastifyRequest, p: SavePlan): Promise<string> => {
    let boardId: string | null = null;
    let boardImageId: string | null = null;
    if (p.board !== null && p.picture !== null) {
      if (p.board.kind === 'new') {
        const [created] = await tx<{ id: string }[]>`
          insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
          values (${membership.orgId}::uuid, ${p.board.projectId}::uuid, 'character', ${p.board.characterId}::uuid, ${p.board.name}, ${membership.userId}::uuid)
          returning id`;
        if (created === undefined) throw new Error('moodboard insert returned no row');
        boardId = created.id;
        await recordActivity(tx, {
          orgId: membership.orgId, projectId: p.board.projectId, actorUserId: membership.userId, verb: 'created',
          entityKind: 'moodboard', entityIdentity: created.id, summary: `Created the moodboard ${p.board.name}`,
        }, request);
      } else {
        boardId = p.board.id;
      }
      // A board's pictures live under its production's prefix; the bytes are copied there once if they are not already.
      const key = storageKeyFor(membership.orgId, p.board.projectId, p.picture.sha256);
      if (key !== p.picture.storage_key && (await storage.head(key)) === null) {
        await storage.put(key, new Uint8Array(await storage.get(p.picture.storage_key)), p.picture.media_type);
      }
      const [pin] = await tx<{ id: string }[]>`
        insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, category, note, created_by)
        values (${membership.orgId}::uuid, ${boardId}::uuid, ${key}, ${p.picture.sha256}, ${p.picture.byte_size}, ${p.picture.media_type},
                ${BOARD_CATEGORY[p.path.subject] ?? 'other'}, ${p.note}, ${membership.userId}::uuid)
        on conflict (moodboard_id, storage_key) do update set moodboard_id = excluded.moodboard_id
        returning id`;
      if (pin === undefined) throw new Error('moodboard image insert returned no row');
      boardImageId = pin.id;
    }

    const cols = {
      destinations: p.destinations, project_id: p.projectId, scene_key: p.scene?.key ?? null, scene_label: p.scene?.label ?? null,
      character_id: p.characterId, billing: p.billing, moodboard_id: boardId, moodboard_image_id: boardImageId,
      note: p.note, visibility: p.visibility, members: p.members,
    };
    // A production archived between the check and the write is refused by 0133's trigger; orgRoute answers 409.
    if (p.existingId !== null) {
      // By id AND owner. A save removed in another tab since it was read updates nothing, and is made again below.
      const moved = await tx<{ id: string }[]>`update component_saves set destinations = ${cols.destinations}, project_id = ${cols.project_id}, scene_key = ${cols.scene_key},
                 scene_label = ${cols.scene_label}, character_id = ${cols.character_id}, billing = ${cols.billing},
                 moodboard_id = ${cols.moodboard_id}, moodboard_image_id = ${cols.moodboard_image_id}, note = ${cols.note},
                 visibility = ${cols.visibility}, members = ${cols.members}::uuid[], updated_at = now()
               where id = ${p.existingId}::uuid and user_id = ${membership.userId}::uuid returning id`;
      if (moved[0] !== undefined) return moved[0].id;
    }
    const [row] = await tx<{ id: string }[]>`
      insert into component_saves (org_id, user_id, picture_id, subject, category, tab, type, destinations, project_id, scene_key, scene_label,
                                   character_id, billing, moodboard_id, moodboard_image_id, note, visibility, members)
      values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${p.picture?.id ?? null}, ${p.path.subject}, ${p.path.category}, ${p.path.tab},
              ${p.path.type}, ${cols.destinations}, ${cols.project_id}, ${cols.scene_key}, ${cols.scene_label}, ${cols.character_id}, ${cols.billing},
              ${cols.moodboard_id}, ${cols.moodboard_image_id}, ${cols.note}, ${cols.visibility}, ${cols.members}::uuid[])
      returning id`;
    if (row === undefined) throw new Error('component save insert returned no row');
    return row.id;
  };

  app.delete('/v1/component-saves/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'save not found' });
    // Only your own save is yours to remove.
    const [s] = await tx<{ id: string; project_id: string | null }[]>`
      select id, project_id from component_saves where id = ${id}::uuid and user_id = ${membership.userId}::uuid`;
    if (s === undefined) return reply.code(404).send({ error: 'save not found' });
    if (s.project_id !== null) {
      const p = await productionOf(tx, s.project_id);
      if (p !== null && p.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    }
    // The picture stays on any board it was pinned to: the pin is the board's now.
    await tx`delete from component_saves where id = ${s.id}::uuid`;
    return reply.code(204).send(undefined);
  }));
}
