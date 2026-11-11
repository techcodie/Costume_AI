/**
 * PINTEREST LINK IMPORT — the server fetches a picture a user pointed at.
 *
 * The most security-sensitive route in the moodboards feature. Every
 * protection lives in `../moodboards/link-import/` and is tested there; this
 * file validates the request, applies the switch and the per-org limit, and
 * stores the result exactly as an upload is stored: the key derived from the
 * org, the board's project and the sha256 of the bytes, never accepted.
 *
 * ── THE DECISION THIS IMPLEMENTS ──
 *
 * Requested by the project lead and approved by the owner, in knowing conflict
 * with Pinterest's developer guidelines — see docs/moodboards.md, which quotes
 * them. So every imported picture keeps its canonical Pinterest link and its
 * creator, is marked an internal reference, and the import can be switched off
 * with MOODBOARD_LINK_FETCH=off, which answers 404 here.
 *
 * ── HELD INSIDE THE TRANSACTION ──
 *
 * ponytail: the fetch runs inside the org-scoped transaction, the same shape
 * the image-generation routes already use for provider calls. It holds one
 * pooled connection for at most ~45s (three hops at 15s). Move the fetch
 * before the transaction if imports become frequent.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { MoodboardConfig } from '../moodboards/config.js';
import type { OrgTx } from '../org-context.js';
import { importFromText, type ImportDeps, type ImportFailure } from '../moodboards/link-import/import.js';
import { ImportLimiter } from '../moodboards/link-import/limiter.js';
import { defaultNetDeps } from '../moodboards/link-import/net.js';
import { recognise } from '../moodboards/link-import/recognise.js';
import { storageKeyFor, type Storage } from '../storage.js';
import {
  CATEGORIES, IMAGE_COLUMNS, MAX_NOTE, UUID, readCategory, readNote, requireProjectId,
  resolveBoardInProject, toImageShape, type ImageRow,
} from './moodboards.js';

/** Status per outcome. Every one is an expected answer, never a thrown 500. */
const STATUS: Record<ImportFailure, number> = {
  not_a_pinterest_link: 400,
  board_link_not_supported: 400,
  pin_unavailable: 422,
  no_image_found: 422,
  image_too_large: 413,
  not_an_image: 415,
  pinterest_refused: 502,
};

export interface MoodboardImportOptions {
  config: MoodboardConfig;
  /** Tests pass their own network; production uses `defaultNetDeps`. */
  importDeps?: Partial<ImportDeps>;
  limiter?: ImportLimiter;
  /** Further capabilities other features report (Pinterest connect, stock search). */
  extraCapabilities?: Record<string, unknown>;
}

export function registerMoodboardImports(
  app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: MoodboardImportOptions,
): void {
  const { config } = options;
  const limiter = options.limiter ?? new ImportLimiter();

  app.get('/v1/moodboards/capabilities', orgRoute(async () => ({
    linkFetch: config.linkFetch, ...options.extraCapabilities,
  })));

  app.post('/v1/moodboards/:id/images/from-link', orgRoute(async ({ tx, membership, request, reply }) => {
    // THE SWITCH FIRST, and as 404: with the import off, the route does not exist.
    if (!config.linkFetch) return reply.code(404).send({ error: 'not found' });

    const boardId = (request.params as { id: string }).id;
    if (!UUID.test(boardId)) return reply.code(400).send({ error: 'moodboard id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) {
      return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    }
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return reply.code(404).send({ error: 'moodboard not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const KNOWN = new Set(['text', 'confirmRights', 'category', 'note']);
    const unknown = Object.keys(body).filter((k) => !KNOWN.has(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    if (typeof body['text'] !== 'string' || body['text'].trim() === '') {
      return reply.code(400).send({ error: 'not_a_pinterest_link', detail: 'Paste a Pinterest pin or image link.' });
    }
    const text = body['text'];
    const category = readCategory(body['category']);
    if (category === 'invalid') {
      return reply.code(400).send({ error: `category must be one of ${CATEGORIES.join(', ')}` });
    }
    const note = readNote(body['note']);
    if (note === 'invalid') return reply.code(400).send({ error: `note must be 1-${MAX_NOTE} characters, or omitted` });

    // Recognised before the rights check and before the limit: a refused link
    // costs nothing and fetches nothing.
    const recognised = recognise(text);
    if (recognised.kind === 'not_a_pinterest_link' || recognised.kind === 'board') {
      const error = recognised.kind === 'board' ? 'board_link_not_supported' : 'not_a_pinterest_link';
      return reply.code(400).send({ error });
    }
    if (body['confirmRights'] !== true) {
      return reply.code(400).send({
        error: 'rights_not_confirmed',
        detail: 'Confirm the picture is an internal reference for this production before importing it.',
      });
    }

    const slot = limiter.tryStart(membership.orgId);
    if (!slot.ok) {
      return reply.code(429).send({ error: 'rate_limited', retryAfterSeconds: slot.retryAfterSeconds });
    }

    const started = Date.now();
    let result;
    try {
      result = await importFromText(text, {
        net: defaultNetDeps(config.fetchTestOrigin),
        // Host, outcome, size and time only. Never the pasted text or a full URL.
        log: (hop) => request.log.info(hop, 'moodboard link import hop'),
        ...options.importDeps,
      });
    } finally {
      slot.release();
    }
    const bytes = result.outcome === 'ok' ? result.bytes.length : 0;
    request.log.info({ outcome: result.outcome, bytes, ms: Date.now() - started }, 'moodboard link import');
    if (result.outcome !== 'ok') return reply.code(STATUS[result.outcome]).send({ error: result.outcome });

    const saved = await saveImportedImage(tx, storage, {
      orgId: membership.orgId, userId: membership.userId, boardId, projectId: board.project_id,
      bytes: result.bytes, mediaType: result.mediaType, sourceUrl: result.sourceUrl,
      title: result.title, author: result.author, category, note,
    });
    return reply.code(saved.duplicate ? 200 : 201).send(saved.duplicate ? { image: saved.image, duplicate: true } : { image: saved.image });
  }));
}

/**
 * Store an imported picture exactly as an upload is stored — the key derived
 * from the org, the board's project and the sha256 of the bytes — with its
 * Pinterest source and the member's confirmation. The same picture already on
 * the board is a duplicate, never a second row. Shared by the link import and
 * the Pinterest-connect import.
 */
export async function saveImportedImage(tx: OrgTx, storage: Storage, input: {
  orgId: string; userId: string; boardId: string; projectId: string;
  bytes: Buffer; mediaType: string; sourceUrl: string; title: string | null; author: string | null;
  category: string; note: string | null;
  /** Default: a Pinterest import, which carries the member's rights confirmation. */
  sourceKind?: 'pinterest_link' | 'stock';
  authorUrl?: string | null;
}): Promise<{ image: ReturnType<typeof toImageShape>; duplicate: boolean }> {
  const sha256 = createHash('sha256').update(input.bytes).digest('hex');
  const storageKey = storageKeyFor(input.orgId, input.projectId, sha256);
  const existing = await tx<ImageRow[]>`
    select ${tx.unsafe(IMAGE_COLUMNS)} from moodboard_images
    where moodboard_id = ${input.boardId}::uuid and storage_key = ${storageKey}`;
  if (existing[0] !== undefined) {
    const head = await storage.head(storageKey);
    return { image: toImageShape(existing[0], head !== null, storage), duplicate: true };
  }
  // A COPY into a plain Uint8Array. `storage.put` sends `bytes.slice().buffer`,
  // and on a Node Buffer `slice` is a view: the whole pooled ArrayBuffer
  // behind a small Buffer would be uploaded (found by this route's test).
  await storage.put(storageKey, new Uint8Array(input.bytes), input.mediaType);
  const kind = input.sourceKind ?? 'pinterest_link';
  // A Pinterest picture is the creator's: the member confirmed it is an
  // internal reference. A stock photo is licensed: no confirmation is asked.
  const confirmedBy = kind === 'pinterest_link' ? input.userId : null;
  const [row] = await tx<ImageRow[]>`
    insert into moodboard_images
      (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, category, note, created_by,
       source_kind, source_url, source_title, source_author, source_author_url, rights_confirmed_by, rights_confirmed_at)
    values (${input.orgId}::uuid, ${input.boardId}::uuid, ${storageKey}, ${sha256}, ${input.bytes.length},
            ${input.mediaType}, ${input.category}, ${input.note}, ${input.userId}::uuid,
            ${kind}, ${input.sourceUrl}, ${input.title}, ${input.author}, ${input.authorUrl ?? null},
            ${confirmedBy}::uuid, ${confirmedBy === null ? null : new Date()})
    returning ${tx.unsafe(IMAGE_COLUMNS)}`;
  if (row === undefined) throw new Error('moodboard image insert returned no row');
  return { image: toImageShape(row, true, storage), duplicate: false };
}
