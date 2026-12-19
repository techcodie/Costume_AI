/**
 * Moodboards — named collections of reference images for a character or a
 * costume. See packages/db/src/schema.ts and migration 0073 for the full
 * reasoning behind the shape; it is not repeated here.
 *
 * THIS IS NOT costume_images. Every image here is a human upload: there is no
 * provider, no model, no cost column on `moodboard_images`, so a query cannot
 * forget to filter the two apart — there is nothing on this table for it to
 * accidentally pull in. See apps/web/README.md's provenance rule.
 *
 * ── THE UPLOAD, AND WHY THE CLIENT NEVER SENDS A STORAGE KEY ──
 *
 * The browser already has a presigned-upload endpoint that needs no change:
 * `POST /v1/projects/:id/uploads` takes `{ sha256 }` and returns a URL plus
 * the key `storageKeyFor` derives from it — this route never sees the bytes.
 * `POST /v1/moodboards/:id/images` below takes `{ sha256, mediaType }`, never
 * a storage key, and re-derives the SAME key server-side from this board's
 * own org and project. Accepting a client-supplied key is exactly the defect
 * "A storage key is derived, never accepted" fixed on scripts.storageKey in
 * September; this route is built the same way from the start.
 *
 * A HEAD, not a GET: `storage.head()` confirms the object exists and reports
 * its real size without this process ever reading the pixels, matching
 * storage.ts's own claim that the API does not touch file bytes on the way
 * in. That is the full verification this table asks for — not a re-hash of
 * the whole file, which would mean fetching it.
 *
 * ── ORPHANS ──
 *
 * A costume-attached board's `costume_key` may stop resolving the moment
 * somebody splits or merges that costume — it is a derived identity, and nothing
 * pins the underlying span in place. `listForProject` below derives the
 * CURRENT costumes for every script a listed board might reference and
 * classifies each costume board as resolved or orphaned. An orphan is
 * reported, never dropped and never re-keyed — apps/api/src/breakdown/
 * orphans.ts's "collect, do not apply", applied to a second kind of stale
 * reference.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { deriveCostumes } from '../budget/costumes.js';
import { userBoundaries } from '../budget/service.js';
import { loadBreakdown } from '../scene-dto.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { MAX_PINS_PER_IMAGE } from '../moodboards/edit-prompt.js';
import { commentStats } from './moodboard-comments.js';
import { boardImageService, generatedForBoards } from './moodboard-generations.js';
import { recordActivity } from '../activity.js';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const COSTUME_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const MAX_NAME = 120;
export const MAX_NOTE = 500;

/** The closed vocabulary `moodboard_images_category_valid` enforces too
 * (0079) — checked here first so a bad request gets a 400 with a reason
 * rather than a bare 500 from the database. 'merchandise' is shared with
 * Movie Merch's own print-source picker: a reference categorised that way
 * reads as the same thing on both sides of the link. */
export const CATEGORIES = [
  'costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other',
] as const;
type Category = (typeof CATEGORIES)[number];

export function readCategory(raw: unknown): Category | 'invalid' {
  if (raw === undefined) return 'other';
  if (typeof raw !== 'string' || !(CATEGORIES as readonly string[]).includes(raw)) return 'invalid';
  return raw as Category;
}

/** `null` means "clear the note"; `undefined` means "not mentioned, leave
 * whatever is there alone" — a PATCH distinguishes the two, a POST (where
 * nothing is "already there") treats both the same. */
export function readNote(raw: unknown): string | null | 'invalid' {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return 'invalid';
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.length > MAX_NOTE) return 'invalid';
  return trimmed;
}

/** The ten-value closed vocabulary `moodboard_image_annotations_type_valid`
 * (0081) enforces too — WHAT the marker is about. A small, practical set
 * named by the brief, deliberately separate from `CATEGORIES` above: that
 * vocabulary classifies the WHOLE reference image, this one classifies ONE
 * marked point on it — a different question, not a smaller version of the
 * same one. */
const ANNOTATION_TYPES = [
  'garment', 'silhouette', 'neckline', 'sleeve', 'fabric',
  'print', 'embroidery', 'color', 'detail', 'other',
] as const;
type AnnotationType = (typeof ANNOTATION_TYPES)[number];
const MAX_LABEL = 120;
const MAX_COMMENT = 1000;

function readAnnotationType(raw: unknown): AnnotationType | 'invalid' {
  if (typeof raw !== 'string' || !(ANNOTATION_TYPES as readonly string[]).includes(raw)) return 'invalid';
  return raw as AnnotationType;
}

/** Normalised to the image: 0 is the left/top edge, 1 the right/bottom —
 * the same convention `specification_poms.anchor_ax`/`anchor_ay` already
 * documents. Rejects non-finite input explicitly rather than letting NaN or
 * Infinity reach a numeric(7,6) column and surface as an opaque 500. */
function readPoint(rawX: unknown, rawY: unknown): { x: number; y: number } | 'invalid' {
  if (typeof rawX !== 'number' || typeof rawY !== 'number') return 'invalid';
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return 'invalid';
  if (rawX < 0 || rawX > 1 || rawY < 0 || rawY > 1) return 'invalid';
  return { x: rawX, y: rawY };
}
/** Matches `moodboard_images_byte_size_sane` exactly — one number, not two
 * that can drift. Checked here too so an oversized file gets a clean 400
 * naming the reason, rather than surfacing as a raw constraint violation. */
const MAX_BYTES = 25 * 1024 * 1024;

/** The closed vocabulary `moodboard_images_media_type_valid` enforces too —
 * checked here first so a bad request gets a 400 with a reason rather than a
 * bare 500 from the database. Nothing else can be stored through this route. */
const MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

function readString(raw: unknown, max = MAX_NAME): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed.slice(0, max);
}

/** Same trust boundary `resolveSceneId` uses for scenes: a character picked in
 * the UI must actually be reachable from THIS project. */
async function resolveCharacterId(
  tx: OrgTx, raw: unknown, projectId: string,
): Promise<string | 'invalid' | 'not-found'> {
  if (typeof raw !== 'string' || !UUID.test(raw)) return 'invalid';
  const rows = await tx<{ id: string }[]>`
    select id from characters where id = ${raw}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] === undefined ? 'not-found' : raw;
}

async function resolveScriptId(
  tx: OrgTx, raw: unknown, projectId: string,
): Promise<string | 'invalid' | 'not-found'> {
  if (typeof raw !== 'string' || !UUID.test(raw)) return 'invalid';
  const rows = await tx<{ id: string }[]>`
    select id from scripts where id = ${raw}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] === undefined ? 'not-found' : raw;
}

interface BoardRow {
  id: string; project_id: string; subject_kind: string;
  character_id: string | null; script_id: string | null; costume_key: string | null;
  name: string; created_at: Date | string; updated_at: Date | string;
}

export interface ImageRow {
  id: string; storage_key: string; content_hash: string; byte_size: number;
  media_type: string; category: string; note: string | null; created_at: Date | string;
  source_kind: string; source_url: string | null; source_title: string | null; source_author: string | null;
  back_of_image_id: string | null; source_author_url: string | null;
}

/** Every column `toImageShape` reads — one list, so a new field cannot be
 * selected in one route and forgotten in another. */
export const IMAGE_COLUMNS = `id, storage_key, content_hash, byte_size, media_type, category, note, created_at,
  source_kind, source_url, source_title, source_author, back_of_image_id, source_author_url`;

/** One image as every route answers it. The source fields are additive (0085). */
export function toImageShape(row: ImageRow, available: boolean, storage: Storage): {
  id: string; contentHash: string; byteSize: number; mediaType: string; category: string;
  note: string | null; createdAt: string; available: boolean; url: string | null;
  sourceKind: string; sourceUrl: string | null; sourceTitle: string | null; sourceAuthor: string | null;
  backOfImageId: string | null; sourceAuthorUrl: string | null;
} {
  return {
    id: row.id,
    contentHash: row.content_hash,
    byteSize: row.byte_size,
    mediaType: row.media_type,
    category: row.category,
    note: row.note,
    createdAt: toIso(row.created_at),
    available,
    url: available ? storage.presignDownload(row.storage_key).url : null,
    sourceKind: row.source_kind,
    sourceUrl: row.source_url,
    sourceTitle: row.source_title,
    sourceAuthor: row.source_author,
    backOfImageId: row.back_of_image_id,
    sourceAuthorUrl: row.source_author_url,
  };
}

export interface AnnotationRow {
  id: string; moodboard_image_id: string; type: string; label: string; comment: string;
  x: string; y: string; created_at: Date | string; updated_at: Date | string;
}

export function toAnnotationShape(row: AnnotationRow): {
  id: string; moodboardImageId: string; type: string; label: string; comment: string;
  x: number; y: number; createdAt: string; updatedAt: string;
} {
  return {
    id: row.id,
    moodboardImageId: row.moodboard_image_id,
    type: row.type,
    label: row.label,
    comment: row.comment,
    // numeric(7,6) comes back as a string from postgres.js — cast once, here,
    // so every caller gets a real number rather than re-deriving this.
    x: Number(row.x),
    y: Number(row.y),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/**
 * Every image on a board, WITH AVAILABILITY — a row whose object is missing
 * from storage is a real state, reported as one, never a broken <img> the
 * caller discovers by trying to render it.
 *
 * Exported for study-boards.ts (0085): a study board's pins are the same
 * rows, so they are read by the same function, never a second copy of it.
 */
export async function loadImages(
  tx: OrgTx, storage: Storage, boardId: string,
  stats: Map<string, { openThreads: number; unreadComments: number }> = new Map(),
): Promise<{ images: unknown[]; imagesTotal: number; imagesAvailable: number; backViewCount: number }> {
  const rows = await tx<ImageRow[]>`
    select ${tx.unsafe(IMAGE_COLUMNS)}
    from moodboard_images where moodboard_id = ${boardId}::uuid order by created_at asc, id asc`;

  // ONE QUERY FOR EVERY IMAGE ON THIS BOARD, not one per image — the same
  // N+1 avoidance `changeKeysByScript` already applies one level up.
  const imageIds = rows.map((r) => r.id);
  const annotationRows = imageIds.length === 0 ? [] : await tx<AnnotationRow[]>`
    select id, moodboard_image_id, type, label, comment, x, y, created_at, updated_at
    from moodboard_image_annotations where moodboard_image_id = any(${imageIds}::uuid[])
    order by created_at asc, id asc`;
  const annotationsByImage = new Map<string, ReturnType<typeof toAnnotationShape>[]>();
  for (const row of annotationRows) {
    const shaped = toAnnotationShape(row);
    const list = annotationsByImage.get(row.moodboard_image_id);
    if (list === undefined) annotationsByImage.set(row.moodboard_image_id, [shaped]);
    else list.push(shaped);
  }

  let imagesAvailable = 0;
  const images = await Promise.all(rows.map(async (row) => {
    const head = await storage.head(row.storage_key);
    const available = head !== null;
    if (available) imagesAvailable += 1;
    return {
      ...toImageShape(row, available, storage),
      annotations: annotationsByImage.get(row.id) ?? [],
      // Additive (0088): for the card's comment badge.
      openThreads: stats.get(row.id)?.openThreads ?? 0,
      unreadComments: stats.get(row.id)?.unreadComments ?? 0,
    };
  }));
  // Every row is still counted in imagesTotal; this says how many of them are
  // folded into a front's card, so the count line can explain the difference.
  const backViewCount = rows.filter((r) => r.back_of_image_id !== null).length;
  return { images, imagesTotal: rows.length, imagesAvailable, backViewCount };
}

function toBoardShape(row: BoardRow): {
  id: string; subjectKind: string; characterId: string | null;
  scriptId: string | null; costumeKey: string | null; name: string;
  createdAt: string; updatedAt: string;
} {
  return {
    id: row.id,
    subjectKind: row.subject_kind,
    characterId: row.character_id,
    scriptId: row.script_id,
    costumeKey: row.costume_key,
    name: row.name,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/**
 * PROJECT-SCOPED (Phase 20), NOT ONLY ORG-SCOPED. Before this phase, every
 * image/annotation route below resolved its parent board by id alone,
 * trusting RLS's ORG boundary only — the identical gap Phase 10/18/19
 * already found and closed on `design-requests.ts`, `merchandise.ts`'s
 * saved designs, and `costumes.ts`. `DELETE .../images/:imageId` cascades
 * its own annotations (0081's `ON DELETE CASCADE`) — real, irreversible
 * data loss across a project boundary — and `POST .../images`/`POST
 * .../annotations` let a caller inject a reference image or an annotation
 * onto ANOTHER project's board. `projectId` is a REQUIRED query
 * parameter, the identical shape used throughout this session: none of
 * these URLs carry a project id, and there is no `Membership.projectId`
 * either. Filtered directly into the board's own lookup, so a project
 * mismatch reads IDENTICALLY to "does not exist" — the existing
 * (imageId, boardId) and (annotationId, imageId, boardId) consistency
 * checks below are UNCHANGED, since those already correctly reject a
 * mismatched pair; this only narrows WHICH board is reachable at all.
 */
export function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

/** A moodboard, scoped to the project the caller named. */
export async function resolveBoardInProject(
  tx: OrgTx, boardId: string, projectId: string,
): Promise<{ id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from moodboards where id = ${boardId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

export function registerMoodboards(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage,
): void {
  /* ── create ── */
  app.post('/v1/projects/:id/moodboards', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name']);
    if (name === null) return reply.code(400).send({ error: 'name is required' });

    const subjectKind = body['subjectKind'];
    if (subjectKind !== 'character' && subjectKind !== 'costume') {
      return reply.code(400).send({ error: "subjectKind must be 'character' or 'costume'" });
    }

    if (subjectKind === 'character') {
      if (body['scriptId'] !== undefined || body['costumeKey'] !== undefined) {
        return reply.code(400).send({
          error: 'a character board does not take scriptId or costumeKey',
        });
      }
      const characterId = await resolveCharacterId(tx, body['characterId'], projectId);
      if (characterId === 'invalid') return reply.code(400).send({ error: 'characterId must be a uuid' });
      if (characterId === 'not-found') {
        return reply.code(400).send({ error: 'characterId does not name a character in this project' });
      }
      const [row] = await tx<BoardRow[]>`
        insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
        values (${membership.orgId}::uuid, ${projectId}::uuid, 'character', ${characterId}::uuid,
                ${name}, ${membership.userId}::uuid)
        returning id, project_id, subject_kind, character_id, script_id, costume_key, name,
                  created_at, updated_at`;
      if (row === undefined) throw new Error('moodboard insert returned no row');
      // Update 5, Prompt 15e: "created", in this transaction.
      await recordActivity(tx, {
        orgId: membership.orgId, projectId, actorUserId: membership.userId, verb: 'created',
        entityKind: 'moodboard', entityIdentity: row.id, summary: `Created the moodboard ${name}`,
      }, request);
      return reply.code(201).send(toBoardShape(row));
    }

    // subjectKind === 'costume'
    if (body['characterId'] !== undefined) {
      return reply.code(400).send({ error: 'a costume board does not take characterId' });
    }
    const scriptId = await resolveScriptId(tx, body['scriptId'], projectId);
    if (scriptId === 'invalid') return reply.code(400).send({ error: 'scriptId must be a uuid' });
    if (scriptId === 'not-found') {
      return reply.code(400).send({ error: 'scriptId does not name a script in this project' });
    }
    const costumeKey = body['costumeKey'];
    if (typeof costumeKey !== 'string' || !COSTUME_KEY.test(costumeKey)) {
      /*
       * SHAPE ONLY, NOT RESOLUTION. Confirming costumeKey currently names a
       * real costume means deriving every costume for the script — the cost
       * `/budget` already pays — and a split five minutes later can undo that
       * answer regardless. Resolution is therefore a listing concern (below),
       * not a gate on creation; a board that never resolved is reported the
       * same way as one that stopped resolving.
       */
      return reply.code(400).send({
        error: 'costumeKey must be a derived key of the form c:<character>:<p|m|a>:<hash>',
      });
    }
    const [row] = await tx<BoardRow[]>`
      insert into moodboards (org_id, project_id, subject_kind, script_id, costume_key, name, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, 'costume', ${scriptId}::uuid,
              ${costumeKey}, ${name}, ${membership.userId}::uuid)
      returning id, project_id, subject_kind, character_id, script_id, costume_key, name,
                created_at, updated_at`;
    if (row === undefined) throw new Error('moodboard insert returned no row');
    return reply.code(201).send(toBoardShape(row));
  }));

  /**
   * ── rename ──
   * PROJECT-SCOPED (Phase 21), NOT ONLY ORG-SCOPED. Before this phase, this
   * route resolved the board by id alone, trusting RLS's org boundary only
   * — the identical gap Phase 20 already closed on this file's own
   * image/annotation routes, left open here (flagged P1, cosmetic write
   * only, in the Phase 20 register). Reuses the SAME `resolveBoardInProject`
   * helper Phase 20 introduced, rather than a second one.
   */
  app.patch('/v1/moodboards/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const found = await resolveBoardInProject(tx, id, projectId);
    if (found === null) return reply.code(404).send({ error: 'moodboard not found' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name']);
    if (name === null) return reply.code(400).send({ error: 'name is required' });

    const [row] = await tx<BoardRow[]>`
      update moodboards set name = ${name}, updated_at = now()
      where id = ${id}::uuid
      returning id, project_id, subject_kind, character_id, script_id, costume_key, name,
                created_at, updated_at`;
    if (row === undefined) return reply.code(404).send({ error: 'moodboard not found' });
    return reply.code(200).send(toBoardShape(row));
  }));

  /* ── list, with images and orphan resolution ── */
  app.get('/v1/projects/:id/moodboards', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    // STUDY BOARDS (0085) ARE NOT LISTED HERE. They belong to the Students
    // workspace and have their own list (study-boards.ts). Left in, a study
    // board would fall through to the costume branch below and be reported as
    // an orphaned costume: a confident falsehood about a board that never
    // named a costume at all.
    const boards = await tx<BoardRow[]>`
      select id, project_id, subject_kind, character_id, script_id, costume_key, name,
             created_at, updated_at
      from moodboards
      where project_id = ${projectId}::uuid and subject_kind in ('character', 'costume')
      order by updated_at desc, id desc`;

    const characterIds = [...new Set(boards.map((b) => b.character_id).filter((v): v is string => v !== null))];
    const characterNames = characterIds.length === 0 ? [] : await tx<{ id: string; canonical_name: string }[]>`
      select id, canonical_name from characters where id = any(${characterIds}::uuid[])`;
    const nameById = new Map(characterNames.map((c) => [c.id, c.canonical_name]));

    // ONE DERIVATION PER SCRIPT, not per board — several boards can reference
    // the same script, and re-deriving its whole costume list per board would
    // be the N+1 shape of the same mistake a page-wise breakdown apply is.
    const scriptIds = [...new Set(boards.map((b) => b.script_id).filter((v): v is string => v !== null))];
    const changeKeysByScript = new Map<string, Set<string>>();
    for (const scriptId of scriptIds) {
      const breakdown = await loadBreakdown(tx, scriptId);
      const boundaries = await userBoundaries(tx, scriptId, breakdown.scenes);
      const costumes = deriveCostumes(breakdown.scenes, boundaries);
      changeKeysByScript.set(scriptId, new Set(costumes.map((c) => c.changeKey)));
    }

    const stats = await commentStats(tx, projectId, membership.userId);
    // 0234: each board's pictures generated from its notes, for every board at once. Kept apart from `images`
    // (uploads only) and from its counts: a generated picture is never counted as an image on the board.
    const generatedByBoard = await generatedForBoards(tx, boards.map((b) => b.id));
    const out = await Promise.all(boards.map(async (row) => {
      const { images, imagesTotal, imagesAvailable, backViewCount } = await loadImages(tx, storage, row.id, stats);
      const shape = toBoardShape(row);
      const { generated, generatedTotal } = generatedByBoard.get(row.id) ?? { generated: [], generatedTotal: 0 };
      if (row.subject_kind === 'character') {
        return {
          ...shape,
          characterName: row.character_id === null ? null : nameById.get(row.character_id) ?? null,
          images, imagesTotal, imagesAvailable, backViewCount, generated, generatedTotal,
        };
      }
      const resolved = row.script_id !== null && row.costume_key !== null
        && (changeKeysByScript.get(row.script_id)?.has(row.costume_key) ?? false);
      return {
        ...shape,
        orphaned: !resolved,
        images, imagesTotal, imagesAvailable, backViewCount, generated, generatedTotal,
      };
    }));

    const orphanedCount = out.filter((b) => 'orphaned' in b && b.orphaned === true).length;
    // 0234: whether "Generate images from my notes" can draw at all, said before anybody clicks.
    return { projectId, moodboards: out, orphanedCount, imageService: boardImageService() };
  }));

  /* ── add an image ── */
  app.post('/v1/moodboards/:id/images', orgRoute(async ({ tx, membership, request, reply }) => {
    const boardId = (request.params as { id: string }).id;
    if (!UUID.test(boardId)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const found = await resolveBoardInProject(tx, boardId, projectId);
    if (found === null) return reply.code(404).send({ error: 'moodboard not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    if (typeof body['sha256'] !== 'string' || !SHA256.test(body['sha256'])) {
      return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
    }
    const sha256 = body['sha256'].toLowerCase();
    const mediaType = body['mediaType'];
    if (typeof mediaType !== 'string' || !(MEDIA_TYPES as readonly string[]).includes(mediaType)) {
      return reply.code(400).send({
        error: `mediaType must be one of ${MEDIA_TYPES.join(', ')}`,
      });
    }
    const category = readCategory(body['category']);
    if (category === 'invalid') {
      return reply.code(400).send({ error: `category must be one of ${CATEGORIES.join(', ')}` });
    }
    const note = readNote(body['note']);
    if (note === 'invalid') {
      return reply.code(400).send({ error: `note must be 1-${MAX_NOTE} characters, or omitted` });
    }
    // UNKNOWN FIELDS ARE REFUSED. `storageKey` in particular: a caller that
    // still sends one gets told the field is gone rather than being silently
    // ignored, so a stale client does not believe it named the object.
    const KNOWN = new Set(['sha256', 'mediaType', 'filename', 'category', 'note']);
    const unknown = Object.keys(body).filter((k) => !KNOWN.has(k));
    if (unknown.length > 0) {
      return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    }

    // DERIVED, NEVER ACCEPTED. See the file header.
    const storageKey = storageKeyFor(membership.orgId, found.project_id, sha256);
    const head = await storage.head(storageKey);
    if (head === null) {
      return reply.code(409).send({
        error: 'the uploaded object is not readable',
        detail: 'The upload may not have completed, the presigned URL may have expired, or the '
          + 'sha256 does not match what was actually uploaded. Request a new upload URL and try again.',
      });
    }
    if (head.size > MAX_BYTES) {
      return reply.code(400).send({
        error: 'file too large',
        detail: `The uploaded object is ${head.size} bytes; this route accepts up to ${MAX_BYTES}.`,
      });
    }

    const [row] = await tx<ImageRow[]>`
      insert into moodboard_images
        (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, category, note, created_by)
      values (${membership.orgId}::uuid, ${boardId}::uuid, ${storageKey}, ${sha256},
              ${head.size}, ${mediaType}, ${category}, ${note}, ${membership.userId}::uuid)
      on conflict (moodboard_id, storage_key) do update set moodboard_id = excluded.moodboard_id
      returning ${tx.unsafe(IMAGE_COLUMNS)}`;
    if (row === undefined) throw new Error('moodboard image insert returned no row');
    return reply.code(201).send(toImageShape(row, true, storage));
  }));

  /* ── recategorise / annotate an image ── */
  app.patch('/v1/moodboards/:id/images/:imageId', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) {
      return reply.code(400).send({ error: 'ids must be uuids' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return reply.code(404).send({ error: 'image not found on this moodboard' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const KNOWN = new Set(['category', 'note']);
    const unknown = Object.keys(body).filter((k) => !KNOWN.has(k));
    if (unknown.length > 0) {
      return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    }
    if (body['category'] === undefined && body['note'] === undefined) {
      return reply.code(400).send({ error: 'send category, note, or both' });
    }

    const category = body['category'] === undefined ? undefined : readCategory(body['category']);
    if (category === 'invalid') {
      return reply.code(400).send({ error: `category must be one of ${CATEGORIES.join(', ')}` });
    }
    // Here, UNLIKE the upload route, `null` is a real request — "clear the
    // note" — not merely "not mentioned". readNote cannot tell those apart
    // (both the absent case and the "clear it" case read as `null`), which is
    // exactly right for this route: the two are the same instruction here.
    const note = body['note'] === undefined ? undefined : readNote(body['note']);
    if (note === 'invalid') {
      return reply.code(400).send({ error: `note must be 1-${MAX_NOTE} characters, or null to clear it` });
    }

    const [row] = await tx<ImageRow[]>`
      update moodboard_images set
        category = coalesce(${category ?? null}, category),
        note = case when ${body['note'] !== undefined} then ${note ?? null} else note end
      where id = ${imageId}::uuid and moodboard_id = ${boardId}::uuid
      returning ${tx.unsafe(IMAGE_COLUMNS)}`;
    if (row === undefined) return reply.code(404).send({ error: 'image not found on this moodboard' });

    const head = await storage.head(row.storage_key);
    return reply.code(200).send(toImageShape(row, head !== null, storage));
  }));

  /* ── remove an image ── */
  app.delete('/v1/moodboards/:id/images/:imageId', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) {
      return reply.code(400).send({ error: 'ids must be uuids' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return reply.code(404).send({ error: 'image not found on this moodboard' });

    const deleted = await tx<{ id: string }[]>`
      delete from moodboard_images where id = ${imageId}::uuid and moodboard_id = ${boardId}::uuid
      returning id`;
    if (deleted[0] === undefined) return reply.code(404).send({ error: 'image not found on this moodboard' });
    return reply.code(204).send(undefined);
  }));

  /*
   * ── ANNOTATIONS: a marked point on one reference image ──
   *
   * See packages/db migration 0081. WHAT (type), WHERE (x, y, normalised to
   * the image) and WHAT SHOULD HAPPEN (comment) — all three required, none
   * inferred. `(id, imageId)` is resolved via a join back to the board in
   * every route below, the same trust boundary the image routes above
   * already draw: an annotation is reached through ITS OWN board and image,
   * never by id alone, so a request naming the wrong board 404s instead of
   * reading or writing across one.
   */

  app.post('/v1/moodboards/:id/images/:imageId/annotations', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) {
      return reply.code(400).send({ error: 'ids must be uuids' });
    }
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return reply.code(404).send({ error: 'image not found on this moodboard' });

    // FOR UPDATE: the pin cap below counts, and two adds at once must not
    // both see 29.
    const image = await tx<{ id: string }[]>`
      select id from moodboard_images where id = ${imageId}::uuid and moodboard_id = ${boardId}::uuid for update`;
    if (image[0] === undefined) return reply.code(404).send({ error: 'image not found on this moodboard' });

    // A CAP, because every pin becomes a line of one AI instruction and an
    // edit call carries them all.
    const [held] = await tx<{ n: number }[]>`
      select count(*)::int as n from moodboard_image_annotations where moodboard_image_id = ${imageId}::uuid`;
    if ((held?.n ?? 0) >= MAX_PINS_PER_IMAGE) {
      return reply.code(400).send({
        error: 'too_many_pins',
        detail: `An image holds at most ${MAX_PINS_PER_IMAGE} pins. Remove one before adding another.`,
      });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const type = readAnnotationType(body['type']);
    if (type === 'invalid') {
      return reply.code(400).send({ error: `type must be one of ${ANNOTATION_TYPES.join(', ')}` });
    }
    const label = readString(body['label'], MAX_LABEL);
    if (label === null) return reply.code(400).send({ error: 'label is required' });
    const comment = readString(body['comment'], MAX_COMMENT);
    if (comment === null) {
      return reply.code(400).send({
        error: `comment is required — an annotation with no instruction says WHERE without saying `
          + `WHAT SHOULD HAPPEN (max ${MAX_COMMENT} characters)`,
      });
    }
    const point = readPoint(body['x'], body['y']);
    if (point === 'invalid') return reply.code(400).send({ error: 'x and y must each be a number from 0 to 1' });

    const KNOWN = new Set(['type', 'label', 'comment', 'x', 'y']);
    const unknown = Object.keys(body).filter((k) => !KNOWN.has(k));
    if (unknown.length > 0) {
      return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    }

    const [row] = await tx<AnnotationRow[]>`
      insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, created_by)
      values (${membership.orgId}::uuid, ${imageId}::uuid, ${type}, ${label}, ${comment},
              ${point.x}, ${point.y}, ${membership.userId}::uuid)
      returning id, moodboard_image_id, type, label, comment, x, y, created_at, updated_at`;
    if (row === undefined) throw new Error('annotation insert returned no row');
    return reply.code(201).send(toAnnotationShape(row));
  }));

  app.patch(
    '/v1/moodboards/:id/images/:imageId/annotations/:annotationId',
    orgRoute(async ({ tx, request, reply }) => {
      const { id: boardId, imageId, annotationId } = request.params as {
        id: string; imageId: string; annotationId: string;
      };
      if (!UUID.test(boardId) || !UUID.test(imageId) || !UUID.test(annotationId)) {
        return reply.code(400).send({ error: 'ids must be uuids' });
      }
      const projectId = requireProjectId(request);
      if (projectId === null) {
        return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      }
      const board = await resolveBoardInProject(tx, boardId, projectId);
      if (board === null) return reply.code(404).send({ error: 'annotation not found on this image' });

      const body = (request.body ?? {}) as Record<string, unknown>;
      const KNOWN = new Set(['type', 'label', 'comment', 'x', 'y']);
      const unknown = Object.keys(body).filter((k) => !KNOWN.has(k));
      if (unknown.length > 0) {
        return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
      }
      if (unknown.length === 0 && Object.keys(body).length === 0) {
        return reply.code(400).send({ error: 'send at least one field to update' });
      }

      const type = body['type'] === undefined ? undefined : readAnnotationType(body['type']);
      if (type === 'invalid') {
        return reply.code(400).send({ error: `type must be one of ${ANNOTATION_TYPES.join(', ')}` });
      }
      const label = body['label'] === undefined ? undefined : readString(body['label'], MAX_LABEL);
      if (body['label'] !== undefined && label === null) {
        return reply.code(400).send({ error: 'label must not be blank' });
      }
      const comment = body['comment'] === undefined ? undefined : readString(body['comment'], MAX_COMMENT);
      if (body['comment'] !== undefined && comment === null) {
        return reply.code(400).send({ error: 'comment must not be blank' });
      }
      // x and y travel together or not at all — a point moved on only one
      // axis by a stale client would silently teleport along the other.
      const xProvided = body['x'] !== undefined;
      const yProvided = body['y'] !== undefined;
      if (xProvided !== yProvided) {
        return reply.code(400).send({ error: 'x and y must be sent together' });
      }
      const point = xProvided ? readPoint(body['x'], body['y']) : null;
      if (point === 'invalid') return reply.code(400).send({ error: 'x and y must each be a number from 0 to 1' });

      const [row] = await tx<AnnotationRow[]>`
        update moodboard_image_annotations set
          type = coalesce(${type ?? null}, type),
          label = coalesce(${label ?? null}, label),
          comment = coalesce(${comment ?? null}, comment),
          x = coalesce(${point?.x ?? null}, x),
          y = coalesce(${point?.y ?? null}, y),
          updated_at = now()
        where id = ${annotationId}::uuid and moodboard_image_id = ${imageId}::uuid
          and moodboard_image_id in (select id from moodboard_images where moodboard_id = ${boardId}::uuid)
        returning id, moodboard_image_id, type, label, comment, x, y, created_at, updated_at`;
      if (row === undefined) return reply.code(404).send({ error: 'annotation not found on this image' });
      return reply.code(200).send(toAnnotationShape(row));
    }),
  );

  app.delete(
    '/v1/moodboards/:id/images/:imageId/annotations/:annotationId',
    orgRoute(async ({ tx, request, reply }) => {
      const { id: boardId, imageId, annotationId } = request.params as {
        id: string; imageId: string; annotationId: string;
      };
      if (!UUID.test(boardId) || !UUID.test(imageId) || !UUID.test(annotationId)) {
        return reply.code(400).send({ error: 'ids must be uuids' });
      }
      const projectId = requireProjectId(request);
      if (projectId === null) {
        return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      }
      const board = await resolveBoardInProject(tx, boardId, projectId);
      if (board === null) return reply.code(404).send({ error: 'annotation not found on this image' });

      const deleted = await tx<{ id: string }[]>`
        delete from moodboard_image_annotations
        where id = ${annotationId}::uuid and moodboard_image_id = ${imageId}::uuid
          and moodboard_image_id in (select id from moodboard_images where moodboard_id = ${boardId}::uuid)
        returning id`;
      if (deleted[0] === undefined) return reply.code(404).send({ error: 'annotation not found on this image' });
      return reply.code(204).send(undefined);
    }),
  );
}
