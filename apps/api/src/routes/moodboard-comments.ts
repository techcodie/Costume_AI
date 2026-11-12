/**
 * TEAM COMMENTS ON MOODBOARD REFERENCES (migration 0088).
 *
 * Threads on an image, a pin, a point, or an AI version; replies, edits,
 * deletes, resolve and reopen; @mentions stored as `@[user:<uuid>]`; unread
 * counts per person. Several people in one organisation, never across one:
 * every route that names a thread or a comment by id also takes `?projectId=`
 * and answers 404 when it does not match, the same as everywhere else here.
 *
 * Roles come from the membership: owner, admin and designer may write; a
 * viewer may only read. An owner or admin may delete anybody's comment; only
 * the author may edit one.
 *
 * No email or push notification exists. Nothing here sends anything anywhere.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership, OrgTx } from '../org-context.js';
import { UUID, requireProjectId, resolveBoardInProject } from './moodboards.js';
import { resolveViews, type ResolvedViews } from './moodboard-studio.js';

export const MAX_COMMENT_BODY = 4000;
const MENTION = /@\[user:([0-9a-f-]{36})\]/gi;
const VIEWER_REFUSAL = 'Viewers can read comments but not post';

interface Member { id: string; displayName: string; role: string }

/** Display name, or the part of the email before the @. Never the email itself. */
export async function orgMembers(tx: OrgTx): Promise<Member[]> {
  const rows = await tx<{ id: string; display_name: string | null; email: string; role: string }[]>`
    select u.id, u.display_name, u.email, m.role
    from memberships m join users u on u.id = m.user_id
    order by coalesce(nullif(btrim(u.display_name), ''), split_part(u.email, '@', 1)), u.id`;
  return rows.map((r) => ({
    id: r.id,
    displayName: r.display_name !== null && r.display_name.trim() !== '' ? r.display_name.trim() : (r.email.split('@')[0] ?? 'member'),
    role: r.role,
  }));
}

function canWrite(membership: Membership): boolean {
  return membership.role !== 'viewer';
}

/** A body is 1 to 4,000 characters after trimming, and mentions only members. */
async function readBody(tx: OrgTx, raw: unknown): Promise<{ ok: true; body: string } | { ok: false; error: string }> {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { ok: false, error: `A comment needs 1 to ${MAX_COMMENT_BODY} characters; this one is empty.` };
  }
  const body = raw.trim();
  if (body.length > MAX_COMMENT_BODY) {
    return { ok: false, error: `A comment holds at most ${MAX_COMMENT_BODY} characters; this one has ${body.length}.` };
  }
  const mentioned = [...body.matchAll(MENTION)].map((m) => (m[1] ?? '').toLowerCase());
  if (mentioned.length > 0) {
    const members = new Set((await orgMembers(tx)).map((m) => m.id.toLowerCase()));
    if (mentioned.some((id) => !members.has(id))) {
      return { ok: false, error: 'A mention names somebody who is not a member of this organisation.' };
    }
  }
  return { ok: true, body };
}

interface ThreadRow {
  id: string; moodboard_image_id: string; anchor_kind: string; annotation_id: string | null;
  pin_label_snapshot: string | null; point_x: string | null; point_y: string | null; edit_id: string | null;
  status: string; resolved_by: string | null; resolved_at: Date | null; created_by: string; created_at: Date;
}

interface CommentRow {
  id: string; thread_id: string; author_id: string; body: string; created_at: Date;
  edited_at: Date | null; deleted_at: Date | null;
}

const THREAD_COLUMNS = `id, moodboard_image_id, anchor_kind, annotation_id, pin_label_snapshot, point_x, point_y,
  edit_id, status, resolved_by, resolved_at, created_by, created_at`;

/** Every thread on the image pair, shaped for the screen, with counts for `me`. */
async function loadThreads(
  tx: OrgTx, views: ResolvedViews, me: string, status: 'open' | 'resolved' | 'all',
): Promise<{ threads: unknown[]; openCount: number; resolvedCount: number; unreadCount: number }> {
  const imageIds = [views.front.id, ...(views.back === null ? [] : [views.back.id])];
  const all = await tx<ThreadRow[]>`
    select ${tx.unsafe(THREAD_COLUMNS)} from moodboard_comment_threads
    where moodboard_image_id = any(${imageIds}::uuid[]) order by created_at, id`;
  const threadIds = all.map((t) => t.id);
  const comments = threadIds.length === 0 ? [] : await tx<CommentRow[]>`
    select id, thread_id, author_id, body, created_at, edited_at, deleted_at from moodboard_comments
    where thread_id = any(${threadIds}::uuid[]) order by created_at, id`;
  const reads = await tx<{ moodboard_image_id: string; last_read_at: Date }[]>`
    select moodboard_image_id, last_read_at from moodboard_comment_reads
    where user_id = ${me}::uuid and moodboard_image_id = any(${imageIds}::uuid[])`;
  const readAt = new Map(reads.map((r) => [r.moodboard_image_id, r.last_read_at.getTime()]));
  const pins = await tx<{ id: string; moodboard_image_id: string; label: string; x: string; y: string }[]>`
    select id, moodboard_image_id, label, x, y from moodboard_image_annotations
    where moodboard_image_id = any(${imageIds}::uuid[]) order by created_at, id`;
  const pinNumber = new Map<string, number>();
  for (const imageId of imageIds) pins.filter((p) => p.moodboard_image_id === imageId).forEach((p, i) => pinNumber.set(p.id, i + 1));
  const edits = await tx<{ id: string; seq: number }[]>`
    select id, seq from moodboard_image_edits where moodboard_image_id = any(${imageIds}::uuid[])`;
  const editSeq = new Map(edits.map((e) => [e.id, e.seq]));
  const names = new Map((await orgMembers(tx)).map((m) => [m.id, m.displayName]));
  const nameOf = (id: string): string => names.get(id) ?? 'Former member';
  const sideOf = (imageId: string): string => (views.back === null ? 'single' : imageId === views.front.id ? 'front' : 'back');

  let unreadCount = 0;
  const shaped = all.map((t) => {
    const own = comments.filter((c) => c.thread_id === t.id);
    const since = readAt.get(t.moodboard_image_id) ?? Number.NEGATIVE_INFINITY;
    const unread = own.filter((c) => c.deleted_at === null && c.author_id !== me && c.created_at.getTime() > since).length;
    unreadCount += unread;
    const pin = t.annotation_id === null ? undefined : pins.find((p) => p.id === t.annotation_id);
    const anchor = t.anchor_kind === 'pin'
      ? (pin === undefined
        ? { kind: 'pin', removed: true, snapshot: t.pin_label_snapshot }
        : { kind: 'pin', removed: false, annotationId: pin.id, pinNumber: pinNumber.get(pin.id) ?? null, label: pin.label, x: Number(pin.x), y: Number(pin.y), snapshot: t.pin_label_snapshot })
      : t.anchor_kind === 'point'
        ? { kind: 'point', x: Number(t.point_x), y: Number(t.point_y) }
        : t.anchor_kind === 'edit'
          ? {
            kind: 'edit', editId: t.edit_id, seq: t.edit_id === null ? null : editSeq.get(t.edit_id) ?? null,
            x: t.point_x === null ? null : Number(t.point_x), y: t.point_y === null ? null : Number(t.point_y),
          }
          : { kind: 'image' };
    return {
      id: t.id,
      imageId: t.moodboard_image_id,
      view: sideOf(t.moodboard_image_id),
      anchor,
      status: t.status,
      resolvedBy: t.resolved_by,
      resolvedByName: t.resolved_by === null ? null : nameOf(t.resolved_by),
      resolvedAt: t.resolved_at?.toISOString() ?? null,
      createdBy: t.created_by,
      createdAt: t.created_at.toISOString(),
      unread,
      comments: own.map((c) => (c.deleted_at !== null
        ? { id: c.id, authorId: c.author_id, authorName: nameOf(c.author_id), deleted: true, createdAt: c.created_at.toISOString() }
        : {
          id: c.id, authorId: c.author_id, authorName: nameOf(c.author_id), deleted: false, body: c.body,
          createdAt: c.created_at.toISOString(), editedAt: c.edited_at?.toISOString() ?? null,
        })),
    };
  });
  return {
    threads: status === 'all' ? shaped : shaped.filter((t) => t.status === status),
    openCount: all.filter((t) => t.status === 'open').length,
    resolvedCount: all.filter((t) => t.status === 'resolved').length,
    unreadCount,
  };
}

/** A thread reached by id, inside the caller's project — or null (404). */
async function threadInProject(tx: OrgTx, threadId: string, projectId: string): Promise<{ id: string; moodboard_image_id: string } | null> {
  const [row] = await tx<{ id: string; moodboard_image_id: string }[]>`
    select id, moodboard_image_id from moodboard_comment_threads
    where id = ${threadId}::uuid and project_id = ${projectId}::uuid`;
  return row ?? null;
}

export function registerMoodboardComments(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** Shared preamble for routes on an image: ids, project, the pair. */
  const pairFor = async (tx: OrgTx, request: FastifyRequest) => {
    const { id: boardId, imageId } = request.params as { id: string; imageId: string };
    if (!UUID.test(boardId) || !UUID.test(imageId)) return { ok: false, status: 400, body: { error: 'ids must be uuids' } } as const;
    const projectId = requireProjectId(request);
    if (projectId === null) return { ok: false, status: 400, body: { error: 'projectId query parameter is required and must be a uuid' } } as const;
    const board = await resolveBoardInProject(tx, boardId, projectId);
    if (board === null) return { ok: false, status: 404, body: { error: 'image not found on this moodboard' } } as const;
    const views = await resolveViews(tx, boardId, imageId);
    if (views === null) return { ok: false, status: 404, body: { error: 'image not found on this moodboard' } } as const;
    return { ok: true, imageId, projectId: board.project_id, views } as const;
  };

  /* ── the organisation's members, for @mentions — never an email address ── */
  app.get('/v1/org/members', orgRoute(async ({ tx }) => orgMembers(tx)));

  /* ── threads on an image and its back view ── */
  app.get('/v1/moodboards/:id/images/:imageId/threads', orgRoute(async ({ tx, membership, request, reply }) => {
    const pair = await pairFor(tx, request);
    if (!pair.ok) return reply.code(pair.status).send(pair.body);
    const raw = (request.query as { status?: string }).status ?? 'all';
    if (raw !== 'open' && raw !== 'resolved' && raw !== 'all') {
      return reply.code(400).send({ error: "status must be open, resolved or all" });
    }
    return {
      ...(await loadThreads(tx, pair.views, membership.userId, raw)),
      me: { id: membership.userId, role: membership.role, canWrite: canWrite(membership) },
    };
  }));

  /* ── start a thread ── */
  app.post('/v1/moodboards/:id/images/:imageId/threads', orgRoute(async ({ tx, membership, request, reply }) => {
    const pair = await pairFor(tx, request);
    if (!pair.ok) return reply.code(pair.status).send(pair.body);
    if (!canWrite(membership)) return reply.code(403).send({ error: VIEWER_REFUSAL });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'anchor' && k !== 'body');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const anchor = body['anchor'] as Record<string, unknown> | undefined;
    if (typeof anchor !== 'object' || anchor === null) return reply.code(400).send({ error: 'anchor is required' });

    const point = (needed: boolean): { x: number | null; y: number | null } | 'invalid' => {
      const { x, y } = anchor as { x?: unknown; y?: unknown };
      if (x === undefined && y === undefined && !needed) return { x: null, y: null };
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return 'invalid';
      return { x, y };
    };

    let row: { kind: string; annotationId: string | null; snapshot: string | null; x: number | null; y: number | null; editId: string | null };
    if (anchor['kind'] === 'image') {
      row = { kind: 'image', annotationId: null, snapshot: null, x: null, y: null, editId: null };
    } else if (anchor['kind'] === 'pin') {
      const annotationId = anchor['annotationId'];
      if (typeof annotationId !== 'string' || !UUID.test(annotationId)) return reply.code(400).send({ error: 'anchor.annotationId must be a uuid' });
      const [pin] = await tx<{ label: string }[]>`
        select label from moodboard_image_annotations where id = ${annotationId}::uuid and moodboard_image_id = ${pair.imageId}::uuid`;
      if (pin === undefined) return reply.code(400).send({ error: 'that pin is not on this image' });
      row = { kind: 'pin', annotationId, snapshot: pin.label, x: null, y: null, editId: null };
    } else if (anchor['kind'] === 'point') {
      const p = point(true);
      if (p === 'invalid') return reply.code(400).send({ error: 'a point needs x and y, each from 0 to 1' });
      row = { kind: 'point', annotationId: null, snapshot: null, ...p, editId: null };
    } else if (anchor['kind'] === 'edit') {
      const editId = anchor['editId'];
      if (typeof editId !== 'string' || !UUID.test(editId)) return reply.code(400).send({ error: 'anchor.editId must be a uuid' });
      const [edit] = await tx<{ id: string }[]>`
        select id from moodboard_image_edits where id = ${editId}::uuid and moodboard_image_id = ${pair.imageId}::uuid`;
      if (edit === undefined) return reply.code(400).send({ error: 'that version is not a version of this image' });
      const p = point(false);
      if (p === 'invalid') return reply.code(400).send({ error: 'a point on a version needs x and y together, each from 0 to 1' });
      row = { kind: 'edit', annotationId: null, snapshot: null, ...p, editId };
    } else {
      return reply.code(400).send({ error: "anchor.kind must be 'image', 'pin', 'point' or 'edit'" });
    }

    const text = await readBody(tx, body['body']);
    if (!text.ok) return reply.code(400).send({ error: text.error });
    const [thread] = await tx<{ id: string }[]>`
      insert into moodboard_comment_threads (org_id, project_id, moodboard_image_id, anchor_kind, annotation_id,
        pin_label_snapshot, point_x, point_y, edit_id, created_by)
      values (${membership.orgId}::uuid, ${pair.projectId}::uuid, ${pair.imageId}::uuid, ${row.kind}, ${row.annotationId}::uuid,
        ${row.snapshot}, ${row.x}, ${row.y}, ${row.editId}::uuid, ${membership.userId}::uuid)
      returning id`;
    if (thread === undefined) throw new Error('thread insert returned no row');
    await tx`
      insert into moodboard_comments (org_id, thread_id, author_id, body)
      values (${membership.orgId}::uuid, ${thread.id}::uuid, ${membership.userId}::uuid, ${text.body})`;
    const { threads } = await loadThreads(tx, pair.views, membership.userId, 'all');
    return reply.code(201).send((threads as { id: string }[]).find((t) => t.id === thread.id));
  }));

  /* ── mark the comments of an image (and its back view) read ── */
  app.post('/v1/moodboards/:id/images/:imageId/threads/read', orgRoute(async ({ tx, membership, request, reply }) => {
    const pair = await pairFor(tx, request);
    if (!pair.ok) return reply.code(pair.status).send(pair.body);
    for (const imageId of [pair.views.front.id, ...(pair.views.back === null ? [] : [pair.views.back.id])]) {
      await tx`
        insert into moodboard_comment_reads (org_id, user_id, moodboard_image_id, last_read_at)
        values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${imageId}::uuid, now())
        on conflict (user_id, moodboard_image_id) do update set last_read_at = excluded.last_read_at`;
    }
    return reply.code(204).send(undefined);
  }));

  /* ── what deleting an image takes with it, counted from the records ── */
  app.get('/v1/moodboards/:id/images/:imageId/delete-impact', orgRoute(async ({ tx, request, reply }) => {
    const pair = await pairFor(tx, request);
    if (!pair.ok) return reply.code(pair.status).send(pair.body);
    // Deleting a FRONT takes its back with it; deleting a back takes only itself.
    const ids = pair.imageId === pair.views.front.id && pair.views.back !== null
      ? [pair.views.front.id, pair.views.back.id] : [pair.imageId];
    const [counts] = await tx<{ pins: number; versions: number; threads: number }[]>`
      select
        (select count(*)::int from moodboard_image_annotations where moodboard_image_id = any(${ids}::uuid[])) as pins,
        (select count(*)::int from moodboard_image_edits where moodboard_image_id = any(${ids}::uuid[])) as versions,
        (select count(*)::int from moodboard_comment_threads where moodboard_image_id = any(${ids}::uuid[])) as threads`;
    return {
      pins: counts?.pins ?? 0,
      versions: counts?.versions ?? 0,
      threads: counts?.threads ?? 0,
      backView: ids.length === 2,
    };
  }));

  /* ── reply ── */
  app.post('/v1/moodboard-threads/:threadId/comments', orgRoute(async ({ tx, membership, request, reply }) => {
    const { threadId } = request.params as { threadId: string };
    if (!UUID.test(threadId)) return reply.code(400).send({ error: 'thread id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const thread = await threadInProject(tx, threadId, projectId);
    if (thread === null) return reply.code(404).send({ error: 'thread not found' });
    if (!canWrite(membership)) return reply.code(403).send({ error: VIEWER_REFUSAL });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'body');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const text = await readBody(tx, body['body']);
    if (!text.ok) return reply.code(400).send({ error: text.error });
    const [row] = await tx<CommentRow[]>`
      insert into moodboard_comments (org_id, thread_id, author_id, body)
      values (${membership.orgId}::uuid, ${threadId}::uuid, ${membership.userId}::uuid, ${text.body})
      returning id, thread_id, author_id, body, created_at, edited_at, deleted_at`;
    await tx`update moodboard_comment_threads set updated_at = now() where id = ${threadId}::uuid`;
    if (row === undefined) throw new Error('comment insert returned no row');
    return reply.code(201).send({ id: row.id, threadId, authorId: row.author_id, body: row.body, createdAt: row.created_at.toISOString() });
  }));

  /* ── resolve and reopen ── */
  for (const action of ['resolve', 'reopen'] as const) {
    app.post(`/v1/moodboard-threads/:threadId/${action}`, orgRoute(async ({ tx, membership, request, reply }) => {
      const { threadId } = request.params as { threadId: string };
      if (!UUID.test(threadId)) return reply.code(400).send({ error: 'thread id must be a uuid' });
      const projectId = requireProjectId(request);
      if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
      if (await threadInProject(tx, threadId, projectId) === null) return reply.code(404).send({ error: 'thread not found' });
      if (!canWrite(membership)) return reply.code(403).send({ error: 'Viewers can read comments but not resolve or reopen them' });
      if (action === 'resolve') {
        await tx`update moodboard_comment_threads set status = 'resolved', resolved_by = ${membership.userId}::uuid,
                   resolved_at = now(), updated_at = now() where id = ${threadId}::uuid`;
      } else {
        await tx`update moodboard_comment_threads set status = 'open', resolved_by = null, resolved_at = null,
                   updated_at = now() where id = ${threadId}::uuid`;
      }
      return reply.code(200).send({ id: threadId, status: action === 'resolve' ? 'resolved' : 'open' });
    }));
  }

  /** A comment reached by id, inside the caller's project. */
  const commentInProject = async (tx: OrgTx, commentId: string, projectId: string) => {
    const [row] = await tx<{ id: string; author_id: string; deleted_at: Date | null }[]>`
      select c.id, c.author_id, c.deleted_at from moodboard_comments c
      join moodboard_comment_threads t on t.id = c.thread_id
      where c.id = ${commentId}::uuid and t.project_id = ${projectId}::uuid`;
    return row ?? null;
  };

  /* ── edit your own comment ── */
  app.patch('/v1/moodboard-comments/:commentId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { commentId } = request.params as { commentId: string };
    if (!UUID.test(commentId)) return reply.code(400).send({ error: 'comment id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const comment = await commentInProject(tx, commentId, projectId);
    if (comment === null) return reply.code(404).send({ error: 'comment not found' });
    if (comment.author_id !== membership.userId) return reply.code(403).send({ error: 'Only the author can edit a comment' });
    if (comment.deleted_at !== null) return reply.code(409).send({ error: 'comment_deleted', detail: 'A removed comment cannot be edited.' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'body');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const text = await readBody(tx, body['body']);
    if (!text.ok) return reply.code(400).send({ error: text.error });
    await tx`update moodboard_comments set body = ${text.body}, edited_at = now() where id = ${commentId}::uuid`;
    return reply.code(200).send({ id: commentId, body: text.body });
  }));

  /* ── delete: the author, or an owner or admin. The words go; the place stays. ── */
  app.delete('/v1/moodboard-comments/:commentId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { commentId } = request.params as { commentId: string };
    if (!UUID.test(commentId)) return reply.code(400).send({ error: 'comment id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    const comment = await commentInProject(tx, commentId, projectId);
    if (comment === null) return reply.code(404).send({ error: 'comment not found' });
    const allowed = comment.author_id === membership.userId || membership.role === 'owner' || membership.role === 'admin';
    if (!allowed) return reply.code(403).send({ error: "Only the author, an owner or an admin can delete a comment" });
    if (comment.deleted_at === null) {
      await tx`update moodboard_comments set body = '', deleted_at = now() where id = ${commentId}::uuid`;
    }
    return reply.code(204).send(undefined);
  }));
}

/**
 * Open threads and unread comments per image for the board list — ONE query
 * for the whole project, not one per image.
 */
export async function commentStats(
  tx: OrgTx, projectId: string, userId: string,
): Promise<Map<string, { openThreads: number; unreadComments: number }>> {
  const rows = await tx<{ moodboard_image_id: string; open_threads: number; unread: number }[]>`
    select t.moodboard_image_id,
           count(distinct t.id) filter (where t.status = 'open')::int as open_threads,
           count(c.id) filter (
             where c.deleted_at is null and c.author_id <> ${userId}::uuid
               and c.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
           )::int as unread
    from moodboard_comment_threads t
    left join moodboard_comments c on c.thread_id = t.id
    left join moodboard_comment_reads r on r.moodboard_image_id = t.moodboard_image_id and r.user_id = ${userId}::uuid
    where t.project_id = ${projectId}::uuid
    group by t.moodboard_image_id`;
  return new Map(rows.map((r) => [r.moodboard_image_id, { openThreads: r.open_threads, unreadComments: r.unread }]));
}
