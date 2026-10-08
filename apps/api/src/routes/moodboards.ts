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
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { deriveCostumes } from '../budget/costumes.js';
import { userBoundaries } from '../budget/service.js';
import { loadBreakdown } from '../scene-dto.js';
import { storageKeyFor, type Storage } from '../storage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const COSTUME_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const MAX_NAME = 120;
const MAX_NOTE = 500;

/** The closed vocabulary `moodboard_images_category_valid` enforces too
 * (0079) — checked here first so a bad request gets a 400 with a reason
 * rather than a bare 500 from the database. 'merchandise' is shared with
 * Movie Merch's own print-source picker: a reference categorised that way
 * reads as the same thing on both sides of the link. */
const CATEGORIES = [
  'costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other',
] as const;
type Category = (typeof CATEGORIES)[number];

function readCategory(raw: unknown): Category | 'invalid' {
  if (raw === undefined) return 'other';
  if (typeof raw !== 'string' || !(CATEGORIES as readonly string[]).includes(raw)) return 'invalid';
  return raw as Category;
}

/** `null` means "clear the note"; `undefined` means "not mentioned, leave
 * whatever is there alone" — a PATCH distinguishes the two, a POST (where
 * nothing is "already there") treats both the same. */
function readNote(raw: unknown): string | null | 'invalid' {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return 'invalid';
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.length > MAX_NOTE) return 'invalid';
  return trimmed;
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

interface ImageRow {
  id: string; storage_key: string; content_hash: string; byte_size: number;
  media_type: string; category: string; note: string | null; created_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/**
 * Every image on a board, WITH AVAILABILITY — a row whose object is missing
 * from storage is a real state, reported as one, never a broken <img> the
 * caller discovers by trying to render it.
 */
async function loadImages(
  tx: OrgTx, storage: Storage, boardId: string,
): Promise<{ images: unknown[]; imagesTotal: number; imagesAvailable: number }> {
  const rows = await tx<ImageRow[]>`
    select id, storage_key, content_hash, byte_size, media_type, category, note, created_at
    from moodboard_images where moodboard_id = ${boardId}::uuid order by created_at asc, id asc`;
  let imagesAvailable = 0;
  const images = await Promise.all(rows.map(async (row) => {
    const head = await storage.head(row.storage_key);
    const available = head !== null;
    if (available) imagesAvailable += 1;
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
    };
  }));
  return { images, imagesTotal: rows.length, imagesAvailable };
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

  /* ── rename ── */
  app.patch('/v1/moodboards/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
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
  app.get('/v1/projects/:id/moodboards', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const boards = await tx<BoardRow[]>`
      select id, project_id, subject_kind, character_id, script_id, costume_key, name,
             created_at, updated_at
      from moodboards where project_id = ${projectId}::uuid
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

    const out = await Promise.all(boards.map(async (row) => {
      const { images, imagesTotal, imagesAvailable } = await loadImages(tx, storage, row.id);
      const shape = toBoardShape(row);
      if (row.subject_kind === 'character') {
        return {
          ...shape,
          characterName: row.character_id === null ? null : nameById.get(row.character_id) ?? null,
          images, imagesTotal, imagesAvailable,
        };
      }
      const resolved = row.script_id !== null && row.costume_key !== null
        && (changeKeysByScript.get(row.script_id)?.has(row.costume_key) ?? false);
      return {
        ...shape,
        orphaned: !resolved,
        images, imagesTotal, imagesAvailable,
      };
    }));

    const orphanedCount = out.filter((b) => 'orphaned' in b && b.orphaned === true).length;
    return { projectId, moodboards: out, orphanedCount };
  }));

  /* ── add an image ── */
  app.post('/v1/moodboards/:id/images', orgRoute(async ({ tx, membership, request, reply }) => {
    const boardId = (request.params as { id: string }).id;
    if (!UUID.test(boardId)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
    const board = await tx<{ id: string; project_id: string }[]>`
      select id, project_id from moodboards where id = ${boardId}::uuid`;
    const found = board[0];
    if (found === undefined) return reply.code(404).send({ error: 'moodboard not found' });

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
      returning id, storage_key, content_hash, byte_size, media_type, category, note, created_at`;
    if (row === undefined) throw new Error('moodboard image insert returned no row');
    return reply.code(201).send({
      id: row.id,
      contentHash: row.content_hash,
      byteSize: row.byte_size,
      mediaType: row.media_type,
      category: row.category,
      note: row.note,
      createdAt: toIso(row.created_at),
      available: true,
      url: storage.presignDownload(row.storage_key).url,
    });
  }));

  /* ── recategorise / annotate an image ── */
  app.patch('/v1/moodboards/:id/images/:imageId', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) {
      return reply.code(400).send({ error: 'ids must be uuids' });
    }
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
      returning id, storage_key, content_hash, byte_size, media_type, category, note, created_at`;
    if (row === undefined) return reply.code(404).send({ error: 'image not found on this moodboard' });

    const head = await storage.head(row.storage_key);
    const available = head !== null;
    return reply.code(200).send({
      id: row.id,
      contentHash: row.content_hash,
      byteSize: row.byte_size,
      mediaType: row.media_type,
      category: row.category,
      note: row.note,
      createdAt: toIso(row.created_at),
      available,
      url: available ? storage.presignDownload(row.storage_key).url : null,
    });
  }));

  /* ── remove an image ── */
  app.delete('/v1/moodboards/:id/images/:imageId', orgRoute(async ({ tx, request, reply }) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) {
      return reply.code(400).send({ error: 'ids must be uuids' });
    }
    const deleted = await tx<{ id: string }[]>`
      delete from moodboard_images where id = ${imageId}::uuid and moodboard_id = ${boardId}::uuid
      returning id`;
    if (deleted[0] === undefined) return reply.code(404).send({ error: 'image not found on this moodboard' });
    return reply.code(204).send(undefined);
  }));
}
