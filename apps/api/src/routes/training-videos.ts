/**
 * THE PLATFORM'S TRAINING VIDEOS — Update 5, Prompt 12 (D19, D39; 0129).
 *
 *   GET    /v1/care/training-videos           the published ones, in order, with their lengths (every member)
 *   GET    /v1/care/training-videos/:id/url   a 60-second address to play one (a published one; any one
 *                                             for a platform administrator)
 *   GET    /v1/admin/training-videos          every one, published or not, with its file (administrators)
 *   POST   /v1/admin/training-videos          {fileId, title, description?} — a video the administrator's
 *                                             studio uploaded (POST /v1/files/presign + confirm), measured
 *                                             with ffprobe here; it goes last, unpublished
 *   PUT    /v1/admin/training-videos/order    {ids} — every video's id once, in the order wanted
 *   PUT    /v1/admin/training-videos/:id      {title, description, published}
 *   DELETE /v1/admin/training-videos/:id      the video, and its file unless another record uses it
 *
 * ── A LENGTH IS MEASURED, NEVER TYPED ──
 *
 * No route reads a duration, and one sent is refused by name. The length is
 * what ffprobe reports for the stored file (care/ffprobe.ts), written only by
 * app.admin_add_training_video. ffprobe runs inside the request: adding a
 * training video is a platform administrator's occasional act, and the
 * measure must exist before the row does. It reads the file over a short-lived
 * address, with a 30-second ceiling, so the connection it holds is bounded.
 *
 * ── THE ADDRESS IS NEVER AN INPUT ──
 *
 * Playing a video takes the training video's id, and the storage key comes
 * from app.training_video_file — never from the request (CLAUDE.md, the
 * storage tier). An org_files id is not a training video's id, so this route
 * cannot be used to open another studio's file.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { FfprobeMissing, NotMeasurable, measureDuration } from '../care/ffprobe.js';
import type { Storage } from '../storage.js';
import { viaCareFunction } from './care-settings.js';
import { REASON_REQUIRED, readReason } from '../admin/reason.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DURATION_REFUSED = 'A training video’s length is measured from its file, never typed: send the file and its title, not durationSeconds.';
export const TITLE_REFUSED = 'Give the video a title, up to 120 characters.';
export const DESCRIPTION_REFUSED = 'The description is up to 1,000 characters.';
export const NOT_A_VIDEO = 'There is no such video in your studio’s files.';
export const ALREADY_TRAINING = 'That video is already a training video.';

/** Fields a duration could arrive under, each refused by name rather than ignored. */
const DURATION_FIELDS = ['durationSeconds', 'duration', 'duration_seconds', 'length', 'seconds'];

interface AdminRow {
  id: string; title: string; description: string | null; duration_seconds: string; position_key: string; published: boolean;
  file_id: string; original_name: string; byte_size: string; content_type: string; created_at: Date; updated_at: Date;
}

function adminVideo(r: AdminRow): Record<string, unknown> {
  return {
    id: r.id, title: r.title, description: r.description, durationSeconds: Number(r.duration_seconds), published: r.published,
    file: { id: r.file_id, name: r.original_name, byteSize: Number(r.byte_size), contentType: r.content_type },
    createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function textField(raw: unknown, max: number, required: boolean): { value: string | null } | null {
  if (raw === undefined || raw === null) return required ? null : { value: null };
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  if (v === '') return required ? null : { value: null };
  return v.length > max ? null : { value: v };
}

/** The body as an object, with fields outside `allowed` named — and any duration named first. */
function readBody(body: unknown, allowed: readonly string[]): { body: Record<string, unknown> } | { error: string } {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return { error: 'the body must be a JSON object' };
  const b = body as Record<string, unknown>;
  if (DURATION_FIELDS.some((f) => f in b)) return { error: DURATION_REFUSED };
  const unknown = Object.keys(b).filter((k) => !allowed.includes(k));
  if (unknown.length > 0) return { error: `unknown field(s): ${unknown.join(', ')}` };
  return { body: b };
}

export function registerTrainingVideos(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: { ffprobePath: string }): void {
  app.get('/v1/care/training-videos', orgRoute(async ({ tx }) => {
    // The policy shows a member published videos only (0129).
    const rows = await tx<{ id: string; title: string; description: string | null; duration_seconds: string }[]>`
      select id, title, description, duration_seconds from training_videos order by position_key, created_at, id`;
    return { videos: rows.map((r) => ({ id: r.id, title: r.title, description: r.description, durationSeconds: Number(r.duration_seconds) })) };
  }));

  app.get('/v1/care/training-videos/:id/url', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'training video not found' });
    const [f] = await tx<{ storage_key: string }[]>`select storage_key from app.training_video_file(${id}::uuid)`;
    if (f === undefined) return reply.code(404).send({ error: 'training video not found' });
    const url = storage.presignDownload(f.storage_key, 60);
    return { url: url.url, expiresInSeconds: url.expiresInSeconds };
  }));

  app.get('/v1/admin/training-videos', orgRoute(async ({ tx, reply }) => {
    const done = await viaCareFunction(tx, reply, async (sp) => sp<AdminRow[]>`select * from app.admin_training_videos()`);
    if (!Array.isArray(done)) return done;
    return { videos: done.map(adminVideo) };
  }));

  app.post('/v1/admin/training-videos', orgRoute(async ({ tx, request, reply }) => {
    const allowed = await viaCareFunction(tx, reply, async (sp) => { await sp`select app.require_care_admin()`; return 'ok' as const; });
    if (allowed !== 'ok') return allowed;
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const read = readBody(request.body ?? {}, ['fileId', 'title', 'description', 'reason']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const title = textField(read.body['title'], 120, true);
    if (title === null) return reply.code(400).send({ error: TITLE_REFUSED });
    const description = textField(read.body['description'], 1000, false);
    if (description === null) return reply.code(400).send({ error: DESCRIPTION_REFUSED });
    const fileId = read.body['fileId'];
    if (typeof fileId !== 'string' || !UUID.test(fileId)) return reply.code(400).send({ error: 'Upload the video, then add it with its file.' });
    // Under this studio's policy: another studio's file is simply not there.
    const [file] = await tx<{ kind: string; storage_key: string }[]>`select kind, storage_key from org_files where id = ${fileId}::uuid`;
    if (file === undefined || file.kind !== 'video') return reply.code(404).send({ error: NOT_A_VIDEO });
    let seconds: string;
    try {
      seconds = await measureDuration({ ffprobePath: options.ffprobePath, source: storage.presignDownload(file.storage_key, 300).url });
    } catch (error) {
      if (error instanceof FfprobeMissing) return reply.code(503).send({ error: error.message });
      if (error instanceof NotMeasurable) {
        return reply.code(400).send({ error: `This video’s length could not be measured, so it was not added (${error.detail}). Upload an MP4, WebM or MOV that plays.` });
      }
      throw error;
    }
    if (Number(seconds) > 86_400) return reply.code(400).send({ error: 'A training video is up to 24 hours long; this one is longer.' });
    let id: string | null = null;
    try {
      id = await tx.savepoint(async (sp) => {
        const [row] = await sp<{ id: string }[]>`select app.admin_add_training_video(${fileId}::uuid, ${title.value}, ${description.value}, ${seconds}::numeric, ${reason}) as id`;
        return row?.id ?? null;
      });
    } catch (error) {
      const e = error as { code?: string; constraint_name?: string; message?: string };
      if (e.code === '23505' && e.constraint_name === 'training_videos_file_once') return reply.code(409).send({ error: ALREADY_TRAINING });
      if (e.code === 'P0002') return reply.code(404).send({ error: NOT_A_VIDEO });
      if (e.code === '42501') return reply.code(403).send({ error: e.message ?? 'refused' });
      throw error;
    }
    const rows = await tx<AdminRow[]>`select * from app.admin_training_videos() where id = ${id}::uuid`;
    const row = rows[0];
    if (row === undefined) throw new Error('impossible: a training video added in this transaction is not there');
    return reply.code(201).send({ video: adminVideo(row) });
  }));

  // Static before parametric: find-my-way matches `order` here, never as an id.
  app.put('/v1/admin/training-videos/order', orgRoute(async ({ tx, request, reply }) => {
    const allowed = await viaCareFunction(tx, reply, async (sp) => { await sp`select app.require_care_admin()`; return 'ok' as const; });
    if (allowed !== 'ok') return allowed;
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const read = readBody(request.body ?? {}, ['ids', 'reason']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const ids = read.body['ids'];
    if (!Array.isArray(ids) || !ids.every((x): x is string => typeof x === 'string' && UUID.test(x))) {
      return reply.code(400).send({ error: 'Name every training video once, in the order you want them.' });
    }
    const done = await viaCareFunction(tx, reply, async (sp) => { await sp`select app.admin_order_training_videos(${ids}::uuid[], ${reason})`; return 'ok' as const; });
    if (done !== 'ok') return done;
    return { ids };
  }));

  app.put('/v1/admin/training-videos/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const allowed = await viaCareFunction(tx, reply, async (sp) => { await sp`select app.require_care_admin()`; return 'ok' as const; });
    if (allowed !== 'ok') return allowed;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such training video.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const read = readBody(request.body ?? {}, ['title', 'description', 'published', 'reason']);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const title = textField(read.body['title'], 120, true);
    if (title === null) return reply.code(400).send({ error: TITLE_REFUSED });
    const description = textField(read.body['description'], 1000, false);
    if (description === null) return reply.code(400).send({ error: DESCRIPTION_REFUSED });
    const published = read.body['published'];
    if (typeof published !== 'boolean') return reply.code(400).send({ error: 'Say whether the video is published: true or false.' });
    const done = await viaCareFunction(tx, reply, async (sp) => {
      await sp`select app.admin_update_training_video(${id}::uuid, ${title.value}, ${description.value}, ${published}, ${reason})`;
      return 'ok' as const;
    });
    if (done !== 'ok') return done;
    const rows = await tx<AdminRow[]>`select * from app.admin_training_videos() where id = ${id}::uuid`;
    const row = rows[0];
    if (row === undefined) throw new Error('impossible: a training video updated in this transaction is not there');
    return { video: adminVideo(row) };
  }));

  app.delete('/v1/admin/training-videos/:id', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    const allowed = await viaCareFunction(tx, reply, async (sp) => { await sp`select app.require_care_admin()`; return 'ok' as const; });
    if (allowed !== 'ok') return allowed;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such training video.' });
    // A DELETE carries its reason in the query (the web's proxy sends no DELETE body).
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await viaCareFunction(tx, reply, async (sp) => sp<{ storage_key: string | null; file_removed: boolean; still_named: string }[]>`
      select * from app.admin_remove_training_video(${id}::uuid, ${reason})`);
    if (!Array.isArray(done)) return done;
    const gone = done[0];
    // The object goes only when no row names it. Inside this transaction: a
    // storage failure throws and rolls the rows back, so nothing points at
    // bytes that are gone (as routes/files.ts does).
    if (gone !== undefined && gone.file_removed && gone.storage_key !== null && Number(gone.still_named) === 0) await storage.delete(gone.storage_key);
    return reply.code(204).send(undefined);
  }));
}
