/**
 * THE TEACHER'S NOTEPAD (0153): a person's own notes.
 *
 *   GET    /v1/notes?q=&production=<id>|none&scope=mine|team|all   the notes this person may read, pinned first, newest first
 *
 * The filter is `production`, not `projectId`: the web's proxy (lib/forward.ts
 * catchAll) stamps every request with the session's `projectId`, and a filter
 * under that name would quietly narrow every list to the current production.
 *   GET    /v1/notes/:id
 *   POST   /v1/notes            {title?, body?, projectId?, pinned?, shared?}
 *   PATCH  /v1/notes/:id        the same fields, any of them — the author only
 *   DELETE /v1/notes/:id        the author only
 *
 * WHO READS A NOTE. Its author, always; every member of the studio when the
 * author has shared it with the team. Applied here, on every read — RLS keeps
 * a note inside its studio, as it keeps every row. Only the author changes or
 * removes one: a shared note is shared to read.
 *
 * A note is kept exactly as typed (its body is never trimmed); it says
 * something — a title, or a body that is more than spaces. A note filed under
 * an archived production is read-only (0133's trigger; app.ts answers 409).
 *
 * Not the tailor desk's notes (routes/tailor-desk.ts): a workshop's own pad,
 * read by its own desk — a different owner and audience.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TITLE_MAX = 200;
const BODY_MAX = 20000;
/** A search of the notes is a phrase, not a document. */
const NEEDLE_MAX = 200;
const FIELDS = ['title', 'body', 'projectId', 'pinned', 'shared'];
/*
 * NUL cannot be stored in Postgres text at all (22021, which would be a 500), and the other C0 controls are not
 * anything a person typed; tab and the newlines are. A body pasted from somewhere with one in it is refused with
 * a sentence, never half-kept.
 */
const RE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

interface NoteRow {
  id: string; user_id: string; project_id: string | null; project_title: string | null; title: string | null; body: string;
  pinned: boolean; shared: boolean; author: string; created_at: Date; updated_at: Date;
}

export interface Note {
  id: string; title: string | null; body: string; projectId: string | null; projectTitle: string | null;
  pinned: boolean; shared: boolean; mine: boolean; author: string; createdAt: string; updatedAt: string;
}

function toNote(r: NoteRow, me: string): Note {
  return {
    id: r.id, title: r.title, body: r.body, projectId: r.project_id, projectTitle: r.project_title, pinned: r.pinned, shared: r.shared,
    mine: r.user_id === me, author: r.author, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
  };
}

/** The fields a body may set, checked; `undefined` means "not sent". */
type Patch = { title?: string | null; body?: string; projectId?: string | null; pinned?: boolean; shared?: boolean };

export function parsePatch(raw: unknown): { ok: true; patch: Patch } | { ok: false; error: string } {
  if (raw !== undefined && raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
    return { ok: false, error: 'Send the note as {title, body, projectId, pinned, shared}.' };
  }
  const b = (raw ?? {}) as Record<string, unknown>;
  // A misspelt field is refused, not ignored: `{titel: …}` must not save a note with no title and say nothing.
  const unknown = Object.keys(b).filter((k) => !FIELDS.includes(k));
  if (unknown.length > 0) return { ok: false, error: `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.sort().join(', ')}` };
  const patch: Patch = {};
  if ('title' in b) {
    const t = b['title'];
    if (t === null || (typeof t === 'string' && t.trim() === '')) patch.title = null;
    else if (typeof t === 'string' && t.trim().length <= TITLE_MAX) {
      if (RE_CONTROL.test(t) || /[\r\n]/.test(t.trim())) return { ok: false, error: 'A title is one line of text.' };
      patch.title = t.trim();
    } else return { ok: false, error: `A title is at most ${TITLE_MAX} characters.` };
  }
  if ('body' in b) {
    const t = b['body'];
    if (typeof t !== 'string' || t.length > BODY_MAX) return { ok: false, error: `A note is at most ${BODY_MAX.toLocaleString('en-IN')} characters.` };
    if (RE_CONTROL.test(t)) return { ok: false, error: 'The note has a character in it that is not text (pasted from another program, perhaps). Remove it and save again.' };
    patch.body = t;
  }
  if ('projectId' in b) {
    const p = b['projectId'];
    if (p === null || p === '') patch.projectId = null;
    else if (typeof p === 'string' && UUID.test(p)) patch.projectId = p;
    else return { ok: false, error: 'projectId must be a production’s id, or null.' };
  }
  for (const k of ['pinned', 'shared'] as const) {
    if (k in b) {
      if (typeof b[k] !== 'boolean') return { ok: false, error: `${k} is true or false.` };
      patch[k] = b[k] as boolean;
    }
  }
  return { ok: true, patch };
}

async function productionExists(tx: OrgTx, id: string): Promise<boolean> {
  return (await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid`).length === 1;
}

async function readOne(tx: OrgTx, id: string, me: string): Promise<NoteRow | undefined> {
  const [row] = await tx<NoteRow[]>`
    select n.id, n.user_id, n.project_id, p.title as project_title, n.title, n.body, n.pinned, n.shared,
           coalesce(u.display_name, u.email) as author, n.created_at, n.updated_at
    from notepad_notes n join users u on u.id = n.user_id left join projects p on p.id = n.project_id
    where n.id = ${id}::uuid and (n.user_id = ${me}::uuid or n.shared)`;
  return row;
}

export function registerNotes(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/notes', orgRoute(async ({ tx, membership, request, reply }) => {
    // Each value is read as what it is: a repeated parameter arrives as a list, which is refused, not called .trim() on.
    const q = (request.query ?? {}) as { q?: unknown; production?: unknown; scope?: unknown };
    const scope = q.scope ?? 'all';
    if (scope !== 'all' && scope !== 'mine' && scope !== 'team') return reply.code(400).send({ error: 'scope is mine, team or all' });
    if (q.production !== undefined && (typeof q.production !== 'string' || (q.production !== 'none' && !UUID.test(q.production)))) {
      return reply.code(400).send({ error: 'production must be a production’s id, or none' });
    }
    const projectId = typeof q.production === 'string' ? q.production : null;
    if (q.q !== undefined && (typeof q.q !== 'string' || q.q.length > NEEDLE_MAX)) {
      return reply.code(400).send({ error: `Search the notes with up to ${NEEDLE_MAX} characters.` });
    }
    const needle = (q.q ?? '').trim().toLowerCase();
    const me = membership.userId;
    const rows = await tx<NoteRow[]>`
      select n.id, n.user_id, n.project_id, p.title as project_title, n.title, n.body, n.pinned, n.shared,
             coalesce(u.display_name, u.email) as author, n.created_at, n.updated_at
      from notepad_notes n join users u on u.id = n.user_id left join projects p on p.id = n.project_id
      where (n.user_id = ${me}::uuid or n.shared)
        and (${scope} = 'all' or (${scope} = 'mine' and n.user_id = ${me}::uuid) or (${scope} = 'team' and n.shared))
        and (${projectId}::text is null or (${projectId}::text = 'none' and n.project_id is null) or n.project_id::text = ${projectId}::text)
        and (${needle} = '' or position(${needle} in lower(coalesce(n.title, '') || ' ' || n.body)) > 0)
      order by n.pinned desc, n.updated_at desc, n.id
      limit 500`;
    return { notes: rows.map((r) => toNote(r, me)) };
  }));

  app.get('/v1/notes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such note.' });
    const row = await readOne(tx, id, membership.userId);
    return row === undefined ? reply.code(404).send({ error: 'There is no such note.' }) : { note: toNote(row, membership.userId) };
  }));

  app.post('/v1/notes', orgRoute(async ({ tx, membership, request, reply }) => {
    const parsed = parsePatch(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const p = parsed.patch;
    const title = p.title ?? null;
    const body = p.body ?? '';
    if (title === null && body.trim() === '') return reply.code(400).send({ error: 'Write a title or something in the note.' });
    const projectId = p.projectId ?? null;
    if (projectId !== null && !(await productionExists(tx, projectId))) return reply.code(400).send({ error: 'That production is not in this studio.' });
    const [row] = await tx<{ id: string }[]>`
      insert into notepad_notes (org_id, user_id, project_id, title, body, pinned, shared)
      values (${membership.orgId}, ${membership.userId}, ${projectId}, ${title}, ${body}, ${p.pinned ?? false}, ${p.shared ?? false})
      returning id`;
    if (row === undefined) throw new Error('impossible: an insert with returning gave no row');
    const made = await readOne(tx, row.id, membership.userId);
    if (made === undefined) throw new Error('impossible: the note just written cannot be read by its author');
    return reply.code(201).send({ note: toNote(made, membership.userId) });
  }));

  app.patch('/v1/notes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such note.' });
    const parsed = parsePatch(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const now = await readOne(tx, id, membership.userId);
    if (now === undefined) return reply.code(404).send({ error: 'There is no such note.' });
    if (now.user_id !== membership.userId) return reply.code(403).send({ error: 'Only the person who wrote a note can change it.' });
    const p = parsed.patch;
    const title = p.title !== undefined ? p.title : now.title;
    const body = p.body !== undefined ? p.body : now.body;
    if (title === null && body.trim() === '') return reply.code(400).send({ error: 'Write a title or something in the note.' });
    const projectId = p.projectId !== undefined ? p.projectId : now.project_id;
    if (p.projectId !== undefined && projectId !== null && !(await productionExists(tx, projectId))) {
      return reply.code(400).send({ error: 'That production is not in this studio.' });
    }
    await tx`update notepad_notes set title = ${title}, body = ${body}, project_id = ${projectId},
        pinned = ${p.pinned ?? now.pinned}, shared = ${p.shared ?? now.shared}, updated_at = now()
      where id = ${id}::uuid`;
    const after = await readOne(tx, id, membership.userId);
    if (after === undefined) throw new Error('impossible: the note just changed cannot be read by its author');
    return { note: toNote(after, membership.userId) };
  }));

  app.delete('/v1/notes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such note.' });
    const now = await readOne(tx, id, membership.userId);
    if (now === undefined) return reply.code(404).send({ error: 'There is no such note.' });
    if (now.user_id !== membership.userId) return reply.code(403).send({ error: 'Only the person who wrote a note can remove it.' });
    await tx`delete from notepad_notes where id = ${id}::uuid`;
    return { deleted: id };
  }));
}
