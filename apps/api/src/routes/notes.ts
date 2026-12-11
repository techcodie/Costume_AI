/**
 * THE TEACHER'S NOTEPAD (0153; his 4 December design, 0161): a person's own notes.
 *
 *   GET    /v1/notes?q=&production=<id>|none&scope=mine|team|all   the notes this person may read, pinned first, newest first
 *
 * The filter is `production`, not `projectId`: the web's proxy (lib/forward.ts
 * catchAll) stamps every request with the session's `projectId`, and a filter
 * under that name would quietly narrow every list to the current production.
 *   GET    /v1/notes/taggable?q=   what a note can be tagged with: productions, characters, mood boards
 *   GET    /v1/notes/:id
 *   POST   /v1/notes            {title?, body?, projectId?, pinned?, shared?, format?, tags?}
 *   PATCH  /v1/notes/:id        the same fields, any of them — the author only
 *   DELETE /v1/notes/:id        the author only
 *   POST   /v1/notes/:id/files  {fileId}   attach a file the author uploaded (0201) — the author only
 *   DELETE /v1/notes/:id/files/:fileId     take it off the note; the file itself stays in the studio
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
 * HIS 4 DECEMBER NOTEPAD (0161). A note has a FORMAT, the form the page shows
 * it in: bullet points, a checklist or a document, worked out from the words
 * typed, by rules, in the page (lib/notepad.ts). Nothing here writes words;
 * the format is a choice that is kept. And a note has TAGS from the studio: a
 * production, a character or a mood board, each by its id, at most twenty,
 * each checked to be this studio's. A PATCH sends `tags` to replace them all.
 *
 * A PATCH writes only the fields it was sent: the page saves a title, the
 * words and the format as each is left, so two saves can be in flight at once,
 * and writing every column from a copy read first would let the second put
 * back what the first had just changed.
 *
 * HIS "ATTACH A FILE" (0201). A note keeps files beside its words: a picture,
 * a document, a recording. The file is uploaded the studio's way
 * (routes/files.ts) and then attached here, by its id. Only a file the note's
 * author uploaded — a shared note is read by the whole studio, and attaching
 * somebody else's file to it would show that file to people it was never
 * shown to. Never an identity document (`kyc`): those are opened one audited
 * read at a time, and a note is not that place. At most ten to a note.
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
const FIELDS = ['title', 'body', 'projectId', 'pinned', 'shared', 'format', 'tags'];
export const NOTE_FORMATS = ['bullets', 'checklist', 'document'] as const;
export type NoteFormat = (typeof NOTE_FORMATS)[number];
export const TAG_KINDS = ['project', 'character', 'moodboard'] as const;
export type TagKind = (typeof TAG_KINDS)[number];
const TAGS_MAX = 20;
/** His "Attach a file": a few, not a drive. */
const FILES_MAX = 10;
/** What a note may carry; an identity document (`kyc`) is never one of them. */
const ATTACHABLE = ['picture', 'document', 'audio', 'video'] as const;
/** One kind's search, per kind: a picker, not an index. */
const TAGGABLE_EACH = 25;
/*
 * NUL cannot be stored in Postgres text at all (22021, which would be a 500), and the other C0 controls are not
 * anything a person typed; tab and the newlines are. A body pasted from somewhere with one in it is refused with
 * a sentence, never half-kept.
 */
const RE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

interface NoteRow {
  id: string; user_id: string; project_id: string | null; project_title: string | null; title: string | null; body: string;
  pinned: boolean; shared: boolean; format: NoteFormat; author: string; created_at: Date; updated_at: Date;
}

/** A tag as the page shows it: what it is, its name now, and the line under it. */
export interface NoteTag { kind: TagKind; id: string; name: string; sub: string | null }

/** A file on a note (0201): the studio's file, by its id, with what the page needs to name it. */
export interface NoteFile { id: string; name: string; kind: string; contentType: string; byteSize: number }

export interface Note {
  id: string; title: string | null; body: string; projectId: string | null; projectTitle: string | null;
  pinned: boolean; shared: boolean; format: NoteFormat; tags: NoteTag[]; files: NoteFile[]; mine: boolean; author: string; createdAt: string; updatedAt: string;
}

function toNote(r: NoteRow, me: string, tags: NoteTag[], files: NoteFile[]): Note {
  return {
    id: r.id, title: r.title, body: r.body, projectId: r.project_id, projectTitle: r.project_title, pinned: r.pinned, shared: r.shared,
    format: r.format, tags, files, mine: r.user_id === me, author: r.author, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString(),
  };
}

/** The fields a body may set, checked; `undefined` means "not sent". */
type Patch = {
  title?: string | null; body?: string; projectId?: string | null; pinned?: boolean; shared?: boolean;
  format?: NoteFormat; tags?: { kind: TagKind; id: string }[];
};

export function parsePatch(raw: unknown): { ok: true; patch: Patch } | { ok: false; error: string } {
  if (raw !== undefined && raw !== null && (typeof raw !== 'object' || Array.isArray(raw))) {
    return { ok: false, error: 'Send the note as {title, body, projectId, pinned, shared, format, tags}.' };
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
  if ('format' in b) {
    const f = b['format'];
    if (typeof f !== 'string' || !(NOTE_FORMATS as readonly string[]).includes(f)) {
      return { ok: false, error: 'A note is shown as bullets, a checklist or a document.' };
    }
    patch.format = f as NoteFormat;
  }
  if ('tags' in b) {
    const list = b['tags'];
    if (!Array.isArray(list)) return { ok: false, error: 'tags is a list of {kind, id}.' };
    if (list.length > TAGS_MAX) return { ok: false, error: `A note takes at most ${TAGS_MAX} tags.` };
    const seen = new Set<string>();
    const tags: { kind: TagKind; id: string }[] = [];
    for (const t of list) {
      const o = (t ?? {}) as Record<string, unknown>;
      if (typeof o !== 'object' || typeof o['kind'] !== 'string' || !(TAG_KINDS as readonly string[]).includes(o['kind'])) {
        return { ok: false, error: 'A tag is a production, a character or a mood board.' };
      }
      if (typeof o['id'] !== 'string' || !UUID.test(o['id'])) return { ok: false, error: 'A tag names its production, character or mood board by id.' };
      const key = `${o['kind']}:${o['id'].toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push({ kind: o['kind'] as TagKind, id: o['id'] });
    }
    patch.tags = tags;
  }
  return { ok: true, patch };
}

async function productionExists(tx: OrgTx, id: string): Promise<boolean> {
  return (await tx<{ id: string }[]>`select id from projects where id = ${id}::uuid`).length === 1;
}

/** The first tag that is not this studio's, said as a sentence; null when every one is. */
async function foreignTag(tx: OrgTx, tags: { kind: TagKind; id: string }[]): Promise<string | null> {
  const of = (k: TagKind) => tags.filter((t) => t.kind === k).map((t) => t.id);
  const found = async (table: 'projects' | 'characters' | 'moodboards', ids: string[]): Promise<number> =>
    ids.length === 0 ? 0 : (await tx<{ n: number }[]>`select count(*)::int as n from ${tx(table)} where id = any(${ids}::uuid[])`)[0]?.n ?? 0;
  if (await found('projects', of('project')) !== of('project').length) return 'A tagged production is not in this studio.';
  if (await found('characters', of('character')) !== of('character').length) return 'A tagged character is not in this studio.';
  if (await found('moodboards', of('moodboard')) !== of('moodboard').length) return 'A tagged mood board is not in this studio.';
  return null;
}

async function writeTags(tx: OrgTx, orgId: string, noteId: string, tags: { kind: TagKind; id: string }[]): Promise<void> {
  await tx`delete from notepad_note_tags where note_id = ${noteId}::uuid`;
  for (const t of tags) {
    await tx`insert into notepad_note_tags (org_id, note_id, project_id, character_id, moodboard_id)
      values (${orgId}::uuid, ${noteId}::uuid, ${t.kind === 'project' ? t.id : null}, ${t.kind === 'character' ? t.id : null}, ${t.kind === 'moodboard' ? t.id : null})`;
  }
}

/** Every note's tags, by note, with the names they have now. */
async function tagsFor(tx: OrgTx, noteIds: string[]): Promise<Map<string, NoteTag[]>> {
  const out = new Map<string, NoteTag[]>();
  if (noteIds.length === 0) return out;
  const rows = await tx<{ note_id: string; kind: TagKind; id: string; name: string; sub: string | null }[]>`
    select t.note_id,
           case when t.project_id is not null then 'project' when t.character_id is not null then 'character' else 'moodboard' end as kind,
           coalesce(t.project_id, t.character_id, t.moodboard_id) as id,
           coalesce(p.title, c.canonical_name, m.name) as name,
           case when t.project_id is not null then null else coalesce(cp.title, mp.title) end as sub
    from notepad_note_tags t
    left join projects p on p.id = t.project_id
    left join characters c on c.id = t.character_id left join projects cp on cp.id = c.project_id
    left join moodboards m on m.id = t.moodboard_id left join projects mp on mp.id = m.project_id
    where t.note_id = any(${noteIds}::uuid[])
    -- An order of our own: a note's tags are written in one transaction, so their created_at is one time and
    -- would leave the order to random ids. Productions, then characters, then mood boards, each by name.
    order by case when t.project_id is not null then 0 when t.character_id is not null then 1 else 2 end,
             lower(coalesce(p.title, c.canonical_name, m.name)), t.id`;
  for (const r of rows) {
    const list = out.get(r.note_id) ?? [];
    list.push({ kind: r.kind, id: r.id, name: r.name, sub: r.sub });
    out.set(r.note_id, list);
  }
  return out;
}

/** Every note's files, by note, in the order they were attached. */
async function filesFor(tx: OrgTx, noteIds: string[]): Promise<Map<string, NoteFile[]>> {
  const out = new Map<string, NoteFile[]>();
  if (noteIds.length === 0) return out;
  const rows = await tx<{ note_id: string; id: string; name: string; kind: string; content_type: string; byte_size: number }[]>`
    select nf.note_id, f.id, f.original_name as name, f.kind, f.content_type, f.byte_size
    from notepad_note_files nf join org_files f on f.id = nf.file_id
    where nf.note_id = any(${noteIds}::uuid[])
    order by nf.created_at, nf.id`;
  for (const r of rows) {
    const list = out.get(r.note_id) ?? [];
    list.push({ id: r.id, name: r.name, kind: r.kind, contentType: r.content_type, byteSize: Number(r.byte_size) });
    out.set(r.note_id, list);
  }
  return out;
}

async function readOne(tx: OrgTx, id: string, me: string): Promise<NoteRow | undefined> {
  const [row] = await tx<NoteRow[]>`
    select n.id, n.user_id, n.project_id, p.title as project_title, n.title, n.body, n.pinned, n.shared, n.format,
           coalesce(u.display_name, u.email) as author, n.created_at, n.updated_at
    from notepad_notes n join users u on u.id = n.user_id left join projects p on p.id = n.project_id
    where n.id = ${id}::uuid and (n.user_id = ${me}::uuid or n.shared)`;
  return row;
}

async function oneNote(tx: OrgTx, id: string, me: string): Promise<Note | undefined> {
  const row = await readOne(tx, id, me);
  if (row === undefined) return undefined;
  return toNote(row, me, (await tagsFor(tx, [row.id])).get(row.id) ?? [], (await filesFor(tx, [row.id])).get(row.id) ?? []);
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
      select n.id, n.user_id, n.project_id, p.title as project_title, n.title, n.body, n.pinned, n.shared, n.format,
             coalesce(u.display_name, u.email) as author, n.created_at, n.updated_at
      from notepad_notes n join users u on u.id = n.user_id left join projects p on p.id = n.project_id
      where (n.user_id = ${me}::uuid or n.shared)
        and (${scope} = 'all' or (${scope} = 'mine' and n.user_id = ${me}::uuid) or (${scope} = 'team' and n.shared))
        and (${projectId}::text is null or (${projectId}::text = 'none' and n.project_id is null) or n.project_id::text = ${projectId}::text)
        and (${needle} = '' or position(${needle} in lower(coalesce(n.title, '') || ' ' || n.body)) > 0)
      order by n.pinned desc, n.updated_at desc, n.id
      limit 500`;
    const tags = await tagsFor(tx, rows.map((r) => r.id));
    const files = await filesFor(tx, rows.map((r) => r.id));
    return { notes: rows.map((r) => toNote(r, me, tags.get(r.id) ?? [], files.get(r.id) ?? [])) };
  }));

  /* What a note can be tagged with, searched by name: this studio's productions, characters and mood boards. */
  app.get('/v1/notes/taggable', orgRoute(async ({ tx, request, reply }) => {
    const q = (request.query ?? {}) as { q?: unknown };
    if (q.q !== undefined && (typeof q.q !== 'string' || q.q.length > NEEDLE_MAX)) {
      return reply.code(400).send({ error: `Search with up to ${NEEDLE_MAX} characters.` });
    }
    const needle = `%${(q.q ?? '').trim().toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const projects = await tx<{ id: string; name: string; sub: string | null }[]>`
      select p.id, p.title as name, null::text as sub from projects p
      where p.archived_at is null and lower(p.title) like ${needle}
      order by lower(p.title), p.id limit ${TAGGABLE_EACH}`;
    const characters = await tx<{ id: string; name: string; sub: string | null }[]>`
      select c.id, c.canonical_name as name, p.title as sub from characters c join projects p on p.id = c.project_id
      where p.archived_at is null and lower(c.canonical_name) like ${needle}
      order by lower(p.title), c.scene_count desc, c.canonical_name, c.id limit ${TAGGABLE_EACH}`;
    const moodboards = await tx<{ id: string; name: string; sub: string | null }[]>`
      select m.id, m.name, p.title as sub from moodboards m join projects p on p.id = m.project_id
      where p.archived_at is null and lower(m.name) like ${needle}
      order by lower(m.name), m.id limit ${TAGGABLE_EACH}`;
    return { project: projects, character: characters, moodboard: moodboards };
  }));

  app.get('/v1/notes/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such note.' });
    const note = await oneNote(tx, id, membership.userId);
    return note === undefined ? reply.code(404).send({ error: 'There is no such note.' }) : { note };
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
    const tags = p.tags ?? [];
    const foreign = await foreignTag(tx, tags);
    if (foreign !== null) return reply.code(400).send({ error: foreign });
    /* 0172 · sir's CMS can set a person's own ceiling on notes (Notepad usage, Set limit). It counts their notes in this studio. */
    const [lim] = await tx<{ limit: number | null; mine: number }[]>`
      select app.my_notes_limit() as limit, (select count(*)::int from notepad_notes where user_id = ${membership.userId}) as mine`;
    if (lim?.limit != null && lim.mine >= lim.limit) {
      return reply.code(403).send({ error: `You have reached your limit of ${lim.limit} notes. Delete a note to write a new one, or ask the CostumeAI team to raise it.` });
    }
    const [row] = await tx<{ id: string }[]>`
      insert into notepad_notes (org_id, user_id, project_id, title, body, pinned, shared, format)
      values (${membership.orgId}, ${membership.userId}, ${projectId}, ${title}, ${body}, ${p.pinned ?? false}, ${p.shared ?? false}, ${p.format ?? 'bullets'})
      returning id`;
    if (row === undefined) throw new Error('impossible: an insert with returning gave no row');
    await writeTags(tx, membership.orgId, row.id, tags);
    const made = await oneNote(tx, row.id, membership.userId);
    if (made === undefined) throw new Error('impossible: the note just written cannot be read by its author');
    return reply.code(201).send({ note: made });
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
    if (p.projectId !== undefined && p.projectId !== null && !(await productionExists(tx, p.projectId))) {
      return reply.code(400).send({ error: 'That production is not in this studio.' });
    }
    if (p.tags !== undefined) {
      const foreign = await foreignTag(tx, p.tags);
      if (foreign !== null) return reply.code(400).send({ error: foreign });
    }
    // Only the columns sent (see the header): a concurrent save of another field keeps its own.
    const set: Record<string, unknown> = {};
    if (p.title !== undefined) set['title'] = p.title;
    if (p.body !== undefined) set['body'] = p.body;
    if (p.projectId !== undefined) set['project_id'] = p.projectId;
    if (p.pinned !== undefined) set['pinned'] = p.pinned;
    if (p.shared !== undefined) set['shared'] = p.shared;
    if (p.format !== undefined) set['format'] = p.format;
    if (Object.keys(set).length > 0) {
      await tx`update notepad_notes set ${tx(set, ...Object.keys(set))}, updated_at = now() where id = ${id}::uuid`;
    } else {
      await tx`update notepad_notes set updated_at = now() where id = ${id}::uuid`;
    }
    if (p.tags !== undefined) await writeTags(tx, membership.orgId, id, p.tags);
    const after = await oneNote(tx, id, membership.userId);
    if (after === undefined) throw new Error('impossible: the note just changed cannot be read by its author');
    return { note: after };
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

  /* 0201 · his "Attach a file": a file the author uploaded, put on the note by its id. */
  app.post('/v1/notes/:id/files', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such note.' });
    const fileId = (request.body as { fileId?: unknown } | null)?.fileId;
    if (typeof fileId !== 'string' || !UUID.test(fileId)) return reply.code(400).send({ error: 'Send the file as {fileId}, the id its upload gave.' });
    const now = await readOne(tx, id, membership.userId);
    if (now === undefined) return reply.code(404).send({ error: 'There is no such note.' });
    if (now.user_id !== membership.userId) return reply.code(403).send({ error: 'Only the person who wrote a note can attach a file to it.' });
    const [file] = await tx<{ kind: string; created_by: string }[]>`select kind, created_by from org_files where id = ${fileId}::uuid`;
    if (file === undefined) return reply.code(404).send({ error: 'There is no such file in this studio.' });
    if (file.created_by !== membership.userId) return reply.code(403).send({ error: 'Attach a file you uploaded yourself; this one is somebody else’s.' });
    if (!(ATTACHABLE as readonly string[]).includes(file.kind)) {
      return reply.code(400).send({ error: 'An identity document is not attached to a note; it stays where it was uploaded.' });
    }
    const [had] = await tx<{ n: number; here: boolean }[]>`
      select count(*)::int as n, coalesce(bool_or(file_id = ${fileId}::uuid), false) as here from notepad_note_files where note_id = ${id}::uuid`;
    if (had?.here !== true) {
      if ((had?.n ?? 0) >= FILES_MAX) return reply.code(400).send({ error: `A note takes at most ${FILES_MAX} files. Remove one to attach another.` });
      await tx`insert into notepad_note_files (org_id, note_id, file_id, created_by)
        values (${membership.orgId}::uuid, ${id}::uuid, ${fileId}::uuid, ${membership.userId}::uuid) on conflict (note_id, file_id) do nothing`;
      await tx`update notepad_notes set updated_at = now() where id = ${id}::uuid`;
    }
    const after = await oneNote(tx, id, membership.userId);
    if (after === undefined) throw new Error('impossible: the note just changed cannot be read by its author');
    return { note: after };
  }));

  app.delete('/v1/notes/:id/files/:fileId', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, fileId } = request.params as { id: string; fileId: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such note.' });
    if (!UUID.test(fileId)) return reply.code(404).send({ error: 'That file is not on this note.' });
    const now = await readOne(tx, id, membership.userId);
    if (now === undefined) return reply.code(404).send({ error: 'There is no such note.' });
    if (now.user_id !== membership.userId) return reply.code(403).send({ error: 'Only the person who wrote a note can take a file off it.' });
    const gone = await tx`delete from notepad_note_files where note_id = ${id}::uuid and file_id = ${fileId}::uuid returning id`;
    if (gone.length === 0) return reply.code(404).send({ error: 'That file is not on this note.' });
    await tx`update notepad_notes set updated_at = now() where id = ${id}::uuid`;
    const after = await oneNote(tx, id, membership.userId);
    if (after === undefined) throw new Error('impossible: the note just changed cannot be read by its author');
    return { note: after };
  }));
}
