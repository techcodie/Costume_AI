/**
 * PINTEREST LINK IMPORT — REMOVED, AND WHAT IS LEFT HERE.
 *
 * This route used to fetch the picture behind a pasted Pinterest link and keep a
 * copy, built in knowing conflict with Pinterest's developer guidelines. It now
 * answers 410 with one sentence (moodboards/pinterest-policy.ts has the quoted
 * rules), and `capabilities` reports `linkFetch: false` so pages hide the box.
 *
 * What stays is `saveImportedImage`, which the stock-photo import uses to store a
 * licensed picture exactly as an upload is stored: the key derived from the org,
 * the board's project and the sha256 of the bytes, never accepted.
 */
import { createHash } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { MoodboardConfig } from '../moodboards/config.js';
import type { OrgTx } from '../org-context.js';
import type { ImportDeps } from '../moodboards/link-import/import.js';
import type { ImportLimiter } from '../moodboards/link-import/limiter.js';
import { PINTEREST_NOT_COPIED } from '../moodboards/pinterest-policy.js';
import { storageKeyFor, type Storage } from '../storage.js';
import {
  IMAGE_COLUMNS, toImageShape, type ImageRow,
} from './moodboards.js';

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
  // `linkFetch` is always false now: the studio no longer brings a Pinterest picture
  // in from a link (see below). Kept as a field so a page reading it hides the box.
  app.get('/v1/moodboards/capabilities', orgRoute(async () => ({
    linkFetch: false, ...options.extraCapabilities,
  })));

  // PINTEREST LINKS ARE NO LONGER FETCHED. Reading a pin's page to take its picture
  // is the scraping Pinterest's guidelines ban, and keeping the picture is the
  // storing they ban (moodboards/pinterest-policy.ts). The route answers so that an
  // old page gets a sentence rather than a 404.
  app.post('/v1/moodboards/:id/images/from-link', orgRoute(async ({ reply }) => reply.code(410).send(PINTEREST_NOT_COPIED)));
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
