/**
 * THE STUDENTS WORKSPACE (prototype parity, Prompt 9), on 0108.
 *
 *   - the hero's figures, and a member's optional school and programme
 *   - assignments: drafts are visible only to their author; one submission
 *     per student; the author grades, and the feedback reaches the student
 *   - community: groups, posts, comments, one reaction per person
 *   - fashion laws: official sources required, summaries only when a person wrote one
 *   - chat: group, direct and assignment threads with per-person unread counts
 *   - prints and styles: the student's own, shareable to the class
 *
 * ── AUTHOR SCOPING IS THE API'S JOB ──
 *
 * RLS scopes the org. Who may see a draft, grade a submission or read a
 * direct thread is a narrower question, answered on every read and write here;
 * a row the caller may not see is a 404 exactly like one that does not exist.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, attachImage, projectIdOf, readFields, registerLibrary, unknownFields, type Field, type LibrarySpec } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';

const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));
const who = (name: string | null, email: string): string => (name !== null && name.trim() !== '' ? name.trim() : email);
const FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const;
const MAX_FILE = 25 * 1024 * 1024;
const SHA = /^[0-9a-f]{64}$/;

const STUDY_FIELDS = (extra: readonly Field[]): readonly Field[] => [
  { key: 'title', column: 'title', kind: 'text', max: 120, required: true },
  ...extra,
  { key: 'note', column: 'note', kind: 'text', max: 1000 },
  // Read back so the screen can mark a shared row; set through Share to class.
  { key: 'shared', column: 'shared', kind: 'bool' },
];

/** The student's own prints and styles. Sharing to the class is its own action. */
export const MY_PRINTS: LibrarySpec = {
  table: 'library_items', noun: 'print', listPath: '/v1/my/prints', fixed: { column: 'library', value: 'print' },
  privateToAuthor: true, image: true, hasUpdatedAt: true, order: 't.created_at desc, t.id desc',
  fields: STUDY_FIELDS([{ key: 'technique', column: 'technique', kind: 'text', max: 80 }, { key: 'era', column: 'era', kind: 'text', max: 80 }]),
};
export const MY_STYLES: LibrarySpec = {
  table: 'library_items', noun: 'style', listPath: '/v1/my/styles', fixed: { column: 'library', value: 'style' },
  privateToAuthor: true, image: true, hasUpdatedAt: true, order: 't.created_at desc, t.id desc',
  fields: STUDY_FIELDS([{ key: 'era', column: 'era', kind: 'text', max: 80 }, { key: 'region', column: 'region', kind: 'text', max: 80 }]),
};

/* ── assignments ── */

interface AssignmentRow extends Record<string, unknown> { id: string; created_by: string }

const ASSIGNMENT_SELECT = `
  select a.id, a.title, a.instructions, a.subject, a.marks, a.due_on::text, a.published_at, a.project_id, p.title as project_title,
         a.created_by, a.created_at, nullif(btrim(u.display_name), '') as author_name, u.email as author_email,
         (a.due_on is not null and a.due_on >= current_date and a.due_on <= current_date + 7) as due_soon,
         (a.due_on is not null and a.due_on < current_date) as overdue
  from assignments a join users u on u.id = a.created_by left join projects p on p.id = a.project_id`;

function toAssignment(r: AssignmentRow, mine: Record<string, unknown> | null, userId: string): Record<string, unknown> {
  return {
    id: r.id, title: r['title'], instructions: r['instructions'], subject: r['subject'], marks: r['marks'], dueOn: r['due_on'],
    publishedAt: iso(r['published_at']), projectId: r['project_id'], projectTitle: r['project_title'],
    dueSoon: r['due_soon'], overdue: r['overdue'], author: who(r['author_name'] as string | null, r['author_email'] as string),
    isAuthor: r.created_by === userId, createdAt: iso(r['created_at']), mySubmission: mine,
  };
}

interface SubmissionRow extends Record<string, unknown> { id: string; file_storage_key: string | null }

const SUBMISSION_SELECT = `
  select s.id, s.assignment_id, s.student_id, nullif(btrim(u.display_name), '') as student_name, u.email as student_email,
         s.status, s.project_id, p.title as project_title, s.file_storage_key, s.file_name, s.file_media_type,
         s.submitted_at, s.grade, s.feedback, s.graded_at, nullif(btrim(g.display_name), '') as grader_name, g.email as grader_email
  from assignment_submissions s join users u on u.id = s.student_id
  left join users g on g.id = s.graded_by left join projects p on p.id = s.project_id`;

function toSubmission(r: SubmissionRow, storage: Storage): Record<string, unknown> {
  return {
    id: r.id, assignmentId: r['assignment_id'], studentId: r['student_id'], student: who(r['student_name'] as string | null, r['student_email'] as string),
    status: r['status'], projectId: r['project_id'], projectTitle: r['project_title'],
    file: r.file_storage_key === null ? null : { name: r['file_name'], mediaType: r['file_media_type'], url: storage.presignDownload(r.file_storage_key).url },
    submittedAt: iso(r['submitted_at']), grade: r['grade'], feedback: r['feedback'], gradedAt: iso(r['graded_at']),
    gradedBy: r['grader_email'] === null ? null : who(r['grader_name'] as string | null, r['grader_email'] as string),
  };
}

/** A visible assignment: published, or the caller's own draft. */
async function visibleAssignment(tx: OrgTx, id: string, userId: string): Promise<AssignmentRow | undefined> {
  const [row] = await tx.unsafe<AssignmentRow[]>(`${ASSIGNMENT_SELECT} where a.id = $1::uuid and (a.published_at is not null or a.created_by = $2::uuid)`, [id, userId]);
  return row;
}

/* ── chat ── */

/** May this member read this thread? Group: anyone. Direct: its two. Assignment: the student and the assignment's author. Vendor: not here. */
async function canRead(tx: OrgTx, threadId: string, userId: string): Promise<boolean> {
  const [t] = await tx<{ kind: string; direct_a: string | null; direct_b: string | null; student_id: string | null; author_id: string | null }[]>`
    select t.kind, t.direct_a, t.direct_b, s.student_id, a.created_by as author_id
    from message_threads t left join assignment_submissions s on s.id = t.submission_id left join assignments a on a.id = s.assignment_id
    where t.id = ${threadId}::uuid`;
  if (t === undefined) return false;
  if (t.kind === 'group') return true;
  if (t.kind === 'direct') return t.direct_a === userId || t.direct_b === userId;
  if (t.kind === 'assignment') return t.student_id === userId || t.author_id === userId;
  return false;
}

async function readThreads(tx: OrgTx, userId: string): Promise<Record<string, unknown>[]> {
  const rows = await tx<Record<string, unknown>[]>`
    select t.id, t.kind, t.title, t.created_at,
           case when t.kind = 'direct' then coalesce(nullif(btrim(o.display_name), ''), o.email) end as other_name,
           case when t.kind = 'assignment' then a.title end as assignment_title,
           case when t.kind = 'assignment' then coalesce(nullif(btrim(st.display_name), ''), st.email) end as student_name,
           (select m.body from messages m where m.thread_id = t.id order by m.created_at desc, m.id desc limit 1) as last_body,
           (select max(m.created_at) from messages m where m.thread_id = t.id) as last_at,
           (select count(*)::int from messages m where m.thread_id = t.id and m.created_by <> ${userId}::uuid
              and m.created_at > coalesce((select r.last_read_at from message_reads r where r.thread_id = t.id and r.user_id = ${userId}::uuid), '-infinity'::timestamptz)) as unread
    from message_threads t
    left join users o on o.id = (case when t.direct_a = ${userId}::uuid then t.direct_b else t.direct_a end)
    left join assignment_submissions s on s.id = t.submission_id
    left join assignments a on a.id = s.assignment_id
    left join users st on st.id = s.student_id
    where t.kind = 'group'
       or (t.kind = 'direct' and ${userId}::uuid in (t.direct_a, t.direct_b))
       or (t.kind = 'assignment' and ${userId}::uuid in (s.student_id, a.created_by))
    order by coalesce((select max(m.created_at) from messages m where m.thread_id = t.id), t.created_at) desc, t.id desc`;
  return rows.map((r) => ({
    id: r['id'], kind: r['kind'],
    title: r['kind'] === 'group' ? r['title'] : r['kind'] === 'direct' ? r['other_name'] : `${String(r['assignment_title'])} — ${String(r['student_name'])}`,
    lastBody: r['last_body'], lastAt: iso(r['last_at']), unread: r['unread'],
  }));
}

export function registerStudents(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  for (const spec of [MY_PRINTS, MY_STYLES]) registerLibrary(app, orgRoute, storage, spec);

  /* ── the hero, and the member's profile ── */

  app.get('/v1/students/overview', orgRoute(async ({ tx, membership }) => {
    const [row] = await tx<{ display_name: string | null; email: string; school: string | null; programme: string | null; active: number; boards: number }[]>`
      select u.display_name, u.email, mp.school, mp.programme,
             (select count(*)::int from assignments a where a.published_at is not null and (a.due_on is null or a.due_on >= current_date)
                and not exists (select 1 from assignment_submissions s where s.assignment_id = a.id and s.student_id = ${membership.userId}::uuid and s.status <> 'in_progress')) as active,
             (select count(*)::int from moodboards where subject_kind = 'study') as boards
      from users u left join member_profiles mp on mp.user_id = u.id
      where u.id = ${membership.userId}::uuid`;
    if (row === undefined) throw new Error('impossible: the signed-in user is not readable');
    const threads = await readThreads(tx, membership.userId);
    return {
      displayName: row.display_name, email: row.email, school: row.school, programme: row.programme,
      activeAssignments: row.active, studyBoards: row.boards, unread: threads.reduce((n, t) => n + Number(t['unread']), 0),
    };
  }));

  app.put('/v1/me/profile', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['school', 'programme']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'school', column: 'school', kind: 'text', max: 120 }, { key: 'programme', column: 'programme', kind: 'text', max: 120 }], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const school = (read.values.get('school') ?? null) as string | null;
    const programme = (read.values.get('programme') ?? null) as string | null;
    await tx`insert into member_profiles (org_id, user_id, school, programme) values (${membership.orgId}::uuid, ${membership.userId}::uuid, ${school}, ${programme})
      on conflict (org_id, user_id) do update set school = excluded.school, programme = excluded.programme, updated_at = now()`;
    return { school, programme };
  }));

  /* ── assignments ── */

  app.get('/v1/assignments', orgRoute(async ({ tx, membership }) => {
    const rows = await tx.unsafe<AssignmentRow[]>(`${ASSIGNMENT_SELECT} where a.published_at is not null or a.created_by = $1::uuid
      order by a.due_on asc nulls last, a.created_at desc, a.id desc`, [membership.userId]);
    const subs = rows.length === 0 ? [] : await tx.unsafe<SubmissionRow[]>(`${SUBMISSION_SELECT} where s.student_id = $1::uuid and s.assignment_id = any($2::uuid[])`,
      [membership.userId, rows.map((r) => r.id)]);
    /*
     * The caller's own work on each (0139; the students section as preview36
     * draws it): how many scenes their last parse found — null before any
     * parse, never a 0 standing in for "not parsed" — and how many of THOSE
     * scenes carry a plan. A plan left behind by a renamed heading is not
     * counted: it belongs to no scene the student can open.
     */
    const work = rows.length === 0 ? [] : await tx<{ assignment_id: string; scenes: number | null; notes: number }[]>`
      select d.assignment_id,
             case when d.scenes is null then null else jsonb_array_length(d.scenes) end as scenes,
             (select count(distinct k)::int from (
                select sp.scene_key as k from assignment_scene_plans sp
                 where sp.assignment_id = d.assignment_id and sp.student_id = d.student_id and sp.plan is not null
                union
                select cp.scene_key from assignment_character_plans cp
                 where cp.assignment_id = d.assignment_id and cp.student_id = d.student_id
              ) planned
              where d.scenes is not null and planned.k in (select s->>'key' from jsonb_array_elements(d.scenes) s)) as notes
      from assignment_drafts d
      where d.student_id = ${membership.userId}::uuid and d.assignment_id = any(${rows.map((r) => r.id)}::uuid[])`;
    const assignments = rows.map((r) => {
      const mine = subs.find((s) => s['assignment_id'] === r.id);
      const w = work.find((x) => x.assignment_id === r.id);
      return {
        ...toAssignment(r, mine === undefined ? null : toSubmission(mine, storage), membership.userId),
        myWork: { scenes: w?.scenes ?? null, notes: w?.notes ?? 0 },
      };
    });
    return { assignments, count: assignments.length };
  }));

  const ASSIGNMENT_FIELDS: readonly Field[] = [
    { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
    { key: 'instructions', column: 'instructions', kind: 'text', max: 8000 },
    { key: 'subject', column: 'subject', kind: 'text', max: 80 },
    { key: 'marks', column: 'marks', kind: 'int', min: 1, max: 1000 },
    { key: 'dueOn', column: 'due_on', kind: 'date' },
    { key: 'projectId', column: 'project_id', kind: 'ref', table: 'projects', noun: 'production' },
  ];

  app.post('/v1/assignments', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...ASSIGNMENT_FIELDS.map((f) => f.key), 'publish']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(ASSIGNMENT_FIELDS, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const project = read.values.get('project_id');
    if (typeof project === 'string') {
      const [p] = await tx<{ id: string }[]>`select id from projects where id = ${project}::uuid`;
      if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    }
    const cols = ['org_id', 'created_by', ...read.values.keys()];
    const vals: unknown[] = [membership.orgId, membership.userId, ...read.values.values()];
    if (body['publish'] === true) { cols.push('published_at'); vals.push(new Date().toISOString()); }
    const [row] = await tx.unsafe<{ id: string }[]>(`insert into assignments (${cols.map((c) => `"${c}"`).join(', ')}) values (${vals.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, vals as never[]);
    const created = await visibleAssignment(tx, row?.id ?? '', membership.userId);
    if (created === undefined) throw new Error('impossible: the assignment was written and is not readable');
    return reply.code(201).send({ assignment: toAssignment(created, null, membership.userId) });
  }));

  app.get('/v1/assignments/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const row = await visibleAssignment(tx, id, membership.userId);
    if (row === undefined) return reply.code(404).send({ error: 'assignment not found' });
    const [mine] = await tx.unsafe<SubmissionRow[]>(`${SUBMISSION_SELECT} where s.assignment_id = $1::uuid and s.student_id = $2::uuid`, [id, membership.userId]);
    const all = row.created_by === membership.userId
      ? (await tx.unsafe<SubmissionRow[]>(`${SUBMISSION_SELECT} where s.assignment_id = $1::uuid order by s.submitted_at asc nulls last, s.id`, [id])).map((s) => toSubmission(s, storage))
      : null;
    return { assignment: toAssignment(row, mine === undefined ? null : toSubmission(mine, storage), membership.userId), submissions: all };
  }));

  /** The author edits and publishes; publishing cannot be undone once someone has submitted. */
  app.patch('/v1/assignments/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...ASSIGNMENT_FIELDS.map((f) => f.key), 'publish']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(ASSIGNMENT_FIELDS, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const row = await visibleAssignment(tx, id, membership.userId);
    if (row === undefined || row.created_by !== membership.userId) return reply.code(404).send({ error: 'assignment not found' });
    const values = new Map<string, unknown>(read.values);
    if (body['publish'] === true && row['published_at'] === null) values.set('published_at', new Date().toISOString());
    if (values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [c, v] of values) { vals.push(v); sets.push(`"${c}" = $${vals.length}`); }
    vals.push(id);
    await tx.unsafe(`update assignments set ${sets.join(', ')}, updated_at = now() where id = $${vals.length}::uuid`, vals as never[]);
    const updated = await visibleAssignment(tx, id, membership.userId);
    return { assignment: updated === undefined ? null : toAssignment(updated, null, membership.userId) };
  }));

  app.delete('/v1/assignments/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const row = await visibleAssignment(tx, id, membership.userId);
    if (row === undefined || row.created_by !== membership.userId) return reply.code(404).send({ error: 'assignment not found' });
    if (row['published_at'] !== null) return reply.code(409).send({ error: 'only a draft can be deleted' });
    await tx`delete from assignments where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /** The caller's own submission: start it, attach a file or a production, submit it. A graded one is final. */
  app.put('/v1/assignments/:id/submission', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['status', 'projectId', 'sha256', 'mediaType', 'fileName']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const status = body['status'] ?? 'in_progress';
    if (status !== 'in_progress' && status !== 'submitted') return reply.code(400).send({ error: 'status must be in_progress or submitted' });
    const row = await visibleAssignment(tx, id, membership.userId);
    if (row === undefined || row['published_at'] === null) return reply.code(404).send({ error: 'assignment not found' });
    const [existing] = await tx<{ id: string; status: string; project_id: string | null; file_storage_key: string | null }[]>`
      select id, status, project_id, file_storage_key from assignment_submissions where assignment_id = ${id}::uuid and student_id = ${membership.userId}::uuid`;
    if (existing?.status === 'graded') return reply.code(409).send({ error: 'this submission is graded' });
    let project = existing?.project_id ?? null;
    if (body['projectId'] !== undefined) {
      const p = body['projectId'];
      if (p !== null && (typeof p !== 'string' || !UUID.test(p))) return reply.code(400).send({ error: 'projectId must be a uuid' });
      if (typeof p === 'string') {
        const [found] = await tx<{ id: string }[]>`select id from projects where id = ${p}::uuid`;
        if (found === undefined) return reply.code(404).send({ error: 'production not found' });
      }
      project = p as string | null;
    }
    let file: { key: string; sha: string; type: string; size: number; name: string } | null = null;
    if (body['sha256'] !== undefined) {
      const sha = String(body['sha256']).toLowerCase();
      const type = body['mediaType'];
      const name = typeof body['fileName'] === 'string' ? body['fileName'].trim().slice(0, 200) : '';
      if (!SHA.test(sha)) return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
      if (typeof type !== 'string' || !(FILE_TYPES as readonly string[]).includes(type)) return reply.code(400).send({ error: 'a submission file is a PDF or an image' });
      if (name === '') return reply.code(400).send({ error: 'fileName is required with a file' });
      const projectId = projectIdOf(request.query);
      if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required to attach a file' });
      const key = storageKeyFor(membership.orgId, projectId, sha);
      const head = await storage.head(key);
      if (head === null) return reply.code(409).send({ error: 'the uploaded file is not readable yet — try again' });
      if (head.size > MAX_FILE) return reply.code(400).send({ error: `the file is ${head.size} bytes; up to ${MAX_FILE} are accepted` });
      file = { key, sha, type, size: head.size, name };
    }
    if (status === 'submitted' && project === null && file === null && (existing?.file_storage_key ?? null) === null) {
      // The draft written on the assignment's own screen is a submission too (0139; the students section as preview36 draws it).
      const [draft] = await tx<{ id: string }[]>`
        select id from assignment_drafts
        where assignment_id = ${id}::uuid and student_id = ${membership.userId}::uuid and jsonb_array_length(lines) > 0`;
      if (draft === undefined) return reply.code(400).send({ error: 'submit a file, a production or your draft' });
    }
    const submittedAt = status === 'submitted' ? new Date().toISOString() : null;
    await tx`
      insert into assignment_submissions (org_id, assignment_id, student_id, status, project_id, submitted_at,
        file_storage_key, file_sha256, file_media_type, file_byte_size, file_name)
      values (${membership.orgId}::uuid, ${id}::uuid, ${membership.userId}::uuid, ${status}, ${project}, ${submittedAt},
        ${file?.key ?? null}, ${file?.sha ?? null}, ${file?.type ?? null}, ${file?.size ?? null}, ${file?.name ?? null})
      on conflict (assignment_id, student_id) do update set status = excluded.status, project_id = excluded.project_id,
        submitted_at = excluded.submitted_at, updated_at = now(),
        file_storage_key = coalesce(excluded.file_storage_key, assignment_submissions.file_storage_key),
        file_sha256 = coalesce(excluded.file_sha256, assignment_submissions.file_sha256),
        file_media_type = coalesce(excluded.file_media_type, assignment_submissions.file_media_type),
        file_byte_size = coalesce(excluded.file_byte_size, assignment_submissions.file_byte_size),
        file_name = coalesce(excluded.file_name, assignment_submissions.file_name)`;
    const [mine] = await tx.unsafe<SubmissionRow[]>(`${SUBMISSION_SELECT} where s.assignment_id = $1::uuid and s.student_id = $2::uuid`, [id, membership.userId]);
    if (mine === undefined) throw new Error('impossible: the submission was written and is not readable');
    return { submission: toSubmission(mine, storage) };
  }));

  /** The assignment's author grades a submitted piece. The feedback is the student's to read, on their submission. */
  app.post('/v1/submissions/:id/grade', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'submission id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['grade', 'feedback']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'grade', column: 'grade', kind: 'text', max: 20, required: true }, { key: 'feedback', column: 'feedback', kind: 'text', max: 4000 }], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [s] = await tx<{ status: string; author: string }[]>`
      select s.status, a.created_by as author from assignment_submissions s join assignments a on a.id = s.assignment_id where s.id = ${id}::uuid`;
    if (s === undefined || s.author !== membership.userId) return reply.code(404).send({ error: 'submission not found' });
    if (s.status === 'in_progress') return reply.code(409).send({ error: 'it has not been submitted yet' });
    await tx`update assignment_submissions set status = 'graded', grade = ${read.values.get('grade') as string}, feedback = ${(read.values.get('feedback') ?? null) as string | null},
      graded_by = ${membership.userId}::uuid, graded_at = now(), updated_at = now() where id = ${id}::uuid`;
    const [row] = await tx.unsafe<SubmissionRow[]>(`${SUBMISSION_SELECT} where s.id = $1::uuid`, [id]);
    return { submission: row === undefined ? null : toSubmission(row, storage) };
  }));

  /** Instructor Feedback: what came back to me, and what is waiting on me to grade. */
  app.get('/v1/feedback', orgRoute(async ({ tx, membership }) => {
    const received = await tx.unsafe<(SubmissionRow & { title: string })[]>(`${SUBMISSION_SELECT.replace('select s.id,', 'select a.title, s.id,')}
      join assignments a on a.id = s.assignment_id where s.student_id = $1::uuid and s.status = 'graded' order by s.graded_at desc, s.id`, [membership.userId]);
    const waiting = await tx.unsafe<(SubmissionRow & { title: string })[]>(`${SUBMISSION_SELECT.replace('select s.id,', 'select a.title, s.id,')}
      join assignments a on a.id = s.assignment_id where a.created_by = $1::uuid and s.status = 'submitted' order by s.submitted_at asc, s.id`, [membership.userId]);
    return {
      received: received.map((r) => ({ ...toSubmission(r, storage), assignmentTitle: r.title })),
      toGrade: waiting.map((r) => ({ ...toSubmission(r, storage), assignmentTitle: r.title })),
    };
  }));

  /* ── community ── */

  app.get('/v1/community/groups', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ id: string; name: string; description: string | null; members: number; joined: boolean; posts: number }[]>`
      select g.id, g.name, g.description, (select count(*)::int from group_members m where m.group_id = g.id) as members,
             exists (select 1 from group_members m where m.group_id = g.id and m.user_id = ${membership.userId}::uuid) as joined,
             (select count(*)::int from community_posts p where p.group_id = g.id) as posts
      from community_groups g order by lower(g.name), g.id`;
    return { groups: rows };
  }));

  app.post('/v1/community/groups', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['name', 'description']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'name', column: 'name', kind: 'text', max: 80, required: true }, { key: 'description', column: 'description', kind: 'text', max: 500 }], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    try {
      const [g] = await tx.savepoint((sp) => sp<{ id: string }[]>`insert into community_groups (org_id, name, description, created_by)
        values (${membership.orgId}::uuid, ${read.values.get('name') as string}, ${(read.values.get('description') ?? null) as string | null}, ${membership.userId}::uuid) returning id`);
      await tx`insert into group_members (group_id, user_id, org_id) values (${g?.id ?? ''}::uuid, ${membership.userId}::uuid, ${membership.orgId}::uuid)`;
      return reply.code(201).send({ id: g?.id });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'a group with that name exists' });
      throw error;
    }
  }));

  app.post('/v1/community/groups/:id/join', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'group id must be a uuid' });
    const [g] = await tx<{ id: string }[]>`select id from community_groups where id = ${id}::uuid`;
    if (g === undefined) return reply.code(404).send({ error: 'group not found' });
    await tx`insert into group_members (group_id, user_id, org_id) values (${id}::uuid, ${membership.userId}::uuid, ${membership.orgId}::uuid) on conflict do nothing`;
    return { joined: true };
  }));

  app.delete('/v1/community/groups/:id/join', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'group id must be a uuid' });
    await tx`delete from group_members where group_id = ${id}::uuid and user_id = ${membership.userId}::uuid`;
    return { joined: false };
  }));

  app.get('/v1/community/posts', orgRoute(async ({ tx, membership, request, reply }) => {
    const q = request.query as { kind?: string; groupId?: string };
    if (q.kind !== undefined && !['showcase', 'question', 'discussion'].includes(q.kind)) return reply.code(400).send({ error: 'kind is showcase, question or discussion' });
    if (q.groupId !== undefined && !UUID.test(q.groupId)) return reply.code(400).send({ error: 'groupId must be a uuid' });
    const posts = await tx<Record<string, unknown>[]>`
      select p.id, p.group_id, g.name as group_name, p.kind, p.body, p.image_storage_key, p.created_at,
             coalesce(nullif(btrim(u.display_name), ''), u.email) as author, mp.school as author_school, mp.programme as author_programme,
             (select count(*)::int from post_reactions r where r.post_id = p.id) as likes,
             exists (select 1 from post_reactions r where r.post_id = p.id and r.user_id = ${membership.userId}::uuid) as liked
      from community_posts p join users u on u.id = p.created_by left join community_groups g on g.id = p.group_id
      left join member_profiles mp on mp.org_id = p.org_id and mp.user_id = p.created_by
      where (${q.kind ?? null}::text is null or p.kind = ${q.kind ?? null}) and (${q.groupId ?? null}::uuid is null or p.group_id = ${q.groupId ?? null}::uuid)
      order by p.created_at desc, p.id desc limit 100`;
    const comments = posts.length === 0 ? [] : await tx<{ id: string; post_id: string; body: string; created_at: Date | string; author: string }[]>`
      select c.id, c.post_id, c.body, c.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as author
      from post_comments c join users u on u.id = c.created_by where c.post_id = any(${posts.map((p) => p['id'] as string)}::uuid[])
      order by c.created_at asc, c.id asc`;
    return {
      posts: posts.map((p) => ({
        id: p['id'], groupId: p['group_id'], groupName: p['group_name'], kind: p['kind'], body: p['body'], author: p['author'],
        // The author's school and programme, as they wrote them in their settings (optional fields; null when unset).
        authorSchool: p['author_school'], authorProgramme: p['author_programme'],
        createdAt: iso(p['created_at']), likes: p['likes'], liked: p['liked'],
        imageUrl: p['image_storage_key'] === null ? null : storage.presignDownload(p['image_storage_key'] as string).url,
        comments: comments.filter((c) => c.post_id === p['id']).map((c) => ({ id: c.id, body: c.body, author: c.author, createdAt: iso(c.created_at) })),
      })),
    };
  }));

  app.post('/v1/community/posts', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['kind', 'body', 'groupId', 'sha256', 'mediaType']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'kind', column: 'kind', kind: 'enum', options: ['showcase', 'question', 'discussion'], required: true },
      { key: 'body', column: 'body', kind: 'text', max: 4000, required: true },
      { key: 'groupId', column: 'group_id', kind: 'ref', table: 'community_groups', noun: 'group' },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const group = read.values.get('group_id') ?? null;
    if (typeof group === 'string') {
      const [m] = await tx<{ g: string }[]>`select group_id as g from group_members where group_id = ${group}::uuid and user_id = ${membership.userId}::uuid`;
      if (m === undefined) return reply.code(403).send({ error: 'join the group to post in it' });
    }
    let image: { storageKey: string; sha256: string; mediaType: string; byteSize: number } | null = null;
    if (body['sha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      image = attached.image;
    }
    const [p] = await tx<{ id: string }[]>`
      insert into community_posts (org_id, group_id, kind, body, image_storage_key, image_sha256, image_media_type, image_byte_size, created_by)
      values (${membership.orgId}::uuid, ${group as string | null}, ${read.values.get('kind') as string}, ${read.values.get('body') as string},
        ${image?.storageKey ?? null}, ${image?.sha256 ?? null}, ${image?.mediaType ?? null}, ${image?.byteSize ?? null}, ${membership.userId}::uuid)
      returning id`;
    return reply.code(201).send({ id: p?.id });
  }));

  app.post('/v1/community/posts/:id/comments', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'post id must be a uuid' });
    const read = readFields([{ key: 'body', column: 'body', kind: 'text', max: 2000, required: true }], (request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [p] = await tx<{ id: string }[]>`select id from community_posts where id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'post not found' });
    await tx`insert into post_comments (org_id, post_id, body, created_by) values (${membership.orgId}::uuid, ${id}::uuid, ${read.values.get('body') as string}, ${membership.userId}::uuid)`;
    return reply.code(201).send({ ok: true });
  }));

  /** Like or unlike: one reaction per person per post. */
  app.post('/v1/community/posts/:id/react', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'post id must be a uuid' });
    const [p] = await tx<{ id: string }[]>`select id from community_posts where id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'post not found' });
    const gone = await tx`delete from post_reactions where post_id = ${id}::uuid and user_id = ${membership.userId}::uuid returning post_id`;
    if (gone.length === 0) await tx`insert into post_reactions (post_id, user_id, org_id) values (${id}::uuid, ${membership.userId}::uuid, ${membership.orgId}::uuid)`;
    const [n] = await tx<{ n: number }[]>`select count(*)::int as n from post_reactions where post_id = ${id}::uuid`;
    return { liked: gone.length === 0, likes: n?.n ?? 0 };
  }));

  /* ── fashion laws ── */

  const LAW_FIELDS: readonly Field[] = [
    { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
    { key: 'jurisdiction', column: 'jurisdiction', kind: 'enum', options: ['india', 'international', 'eu', 'usa', 'uk', 'france', 'other'], required: true },
    { key: 'year', column: 'year', kind: 'int', min: 1700, max: 2100 },
    { key: 'summary', column: 'summary', kind: 'text', max: 4000 },
    { key: 'sourceUrl', column: 'source_url', kind: 'https', max: 500, required: true },
  ];
  const TOPICS = ['ip', 'labor', 'trade', 'sustainability', 'labelling', 'heritage'];
  const readTopics = (raw: unknown): string[] | string => {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw) || raw.some((t) => typeof t !== 'string' || !TOPICS.includes(t))) return `topics are any of ${TOPICS.join(', ')}`;
    return [...new Set(raw as string[])];
  };

  app.get('/v1/laws', orgRoute(async ({ tx }) => {
    const rows = await tx<Record<string, unknown>[]>`
      select l.id, l.title, l.jurisdiction, l.topics, l.year, l.summary, l.source_url, l.created_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as added_by
      from law_articles l join users u on u.id = l.created_by order by l.year desc nulls last, lower(l.title), l.id`;
    return { laws: rows.map((r) => ({ id: r['id'], title: r['title'], jurisdiction: r['jurisdiction'], topics: r['topics'], year: r['year'],
      summary: r['summary'], sourceUrl: r['source_url'], addedBy: r['added_by'], createdAt: iso(r['created_at']) })) };
  }));

  app.post('/v1/laws', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...LAW_FIELDS.map((f) => f.key), 'topics']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(LAW_FIELDS, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const topics = readTopics(body['topics']);
    if (typeof topics === 'string') return reply.code(400).send({ error: topics });
    const cols = ['org_id', 'created_by', 'topics', ...read.values.keys()];
    const vals: unknown[] = [membership.orgId, membership.userId, topics, ...read.values.values()];
    const [row] = await tx.unsafe<{ id: string }[]>(`insert into law_articles (${cols.map((c) => `"${c}"`).join(', ')})
      values (${vals.map((_, i) => (i === 2 ? `$${i + 1}::text[]` : `$${i + 1}`)).join(', ')}) returning id`, vals as never[]);
    return reply.code(201).send({ id: row?.id });
  }));

  app.patch('/v1/laws/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'law id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...LAW_FIELDS.map((f) => f.key), 'topics']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(LAW_FIELDS, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const values = new Map<string, unknown>(read.values);
    if (body['topics'] !== undefined) {
      const topics = readTopics(body['topics']);
      if (typeof topics === 'string') return reply.code(400).send({ error: topics });
      values.set('topics', topics);
    }
    if (values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [c, v] of values) { vals.push(v); sets.push(`"${c}" = $${vals.length}${c === 'topics' ? '::text[]' : ''}`); }
    vals.push(id);
    const done = await tx.unsafe(`update law_articles set ${sets.join(', ')}, updated_at = now() where id = $${vals.length}::uuid returning id`, vals as never[]);
    if (done.length === 0) return reply.code(404).send({ error: 'law not found' });
    return { ok: true };
  }));

  /* ── chat ── */

  app.get('/v1/chat/threads', orgRoute(async ({ tx, membership }) => ({ threads: await readThreads(tx, membership.userId) })));

  app.post('/v1/chat/group', orgRoute(async ({ tx, membership, request, reply }) => {
    const read = readFields([{ key: 'title', column: 'title', kind: 'text', max: 120, required: true }], (request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [t] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, title, created_by) values (${membership.orgId}::uuid, 'group', ${read.values.get('title') as string}, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ id: t?.id });
  }));

  /** One direct thread per pair: found or made. */
  app.post('/v1/chat/direct', orgRoute(async ({ tx, membership, request, reply }) => {
    const other = ((request.body ?? {}) as Record<string, unknown>)['userId'];
    if (typeof other !== 'string' || !UUID.test(other) || other === membership.userId) return reply.code(400).send({ error: 'userId must be another member' });
    const [m] = await tx<{ user_id: string }[]>`select user_id from memberships where user_id = ${other}::uuid`;
    if (m === undefined) return reply.code(404).send({ error: 'member not found' });
    const [a, b] = [membership.userId, other].sort();
    const [found] = await tx<{ id: string }[]>`select id from message_threads where kind = 'direct' and direct_a = ${a ?? ''}::uuid and direct_b = ${b ?? ''}::uuid`;
    if (found !== undefined) return { id: found.id };
    const [t] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, direct_a, direct_b, created_by)
      values (${membership.orgId}::uuid, 'direct', ${a ?? ''}::uuid, ${b ?? ''}::uuid, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ id: t?.id });
  }));

  /** The feedback thread on a submission — the student and the assignment's author only. */
  app.post('/v1/submissions/:id/thread', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'submission id must be a uuid' });
    const [s] = await tx<{ student_id: string; author: string }[]>`
      select s.student_id, a.created_by as author from assignment_submissions s join assignments a on a.id = s.assignment_id where s.id = ${id}::uuid`;
    if (s === undefined || (s.student_id !== membership.userId && s.author !== membership.userId)) return reply.code(404).send({ error: 'submission not found' });
    const [found] = await tx<{ id: string }[]>`select id from message_threads where kind = 'assignment' and submission_id = ${id}::uuid`;
    if (found !== undefined) return { id: found.id };
    const [t] = await tx<{ id: string }[]>`insert into message_threads (org_id, kind, submission_id, created_by)
      values (${membership.orgId}::uuid, 'assignment', ${id}::uuid, ${membership.userId}::uuid) returning id`;
    return reply.code(201).send({ id: t?.id });
  }));

  app.get('/v1/chat/threads/:id/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'thread id must be a uuid' });
    if (!(await canRead(tx, id, membership.userId))) return reply.code(404).send({ error: 'thread not found' });
    const rows = await tx<{ id: string; body: string; created_at: Date | string; created_by: string; author: string }[]>`
      select m.id, m.body, m.created_at, m.created_by, coalesce(nullif(btrim(u.display_name), ''), u.email) as author
      from messages m join users u on u.id = m.created_by where m.thread_id = ${id}::uuid order by m.created_at asc, m.id asc`;
    return { messages: rows.map((r) => ({ id: r.id, body: r.body, author: r.author, mine: r.created_by === membership.userId, createdAt: iso(r.created_at) })) };
  }));

  app.post('/v1/chat/threads/:id/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'thread id must be a uuid' });
    const read = readFields([{ key: 'body', column: 'body', kind: 'text', max: 4000, required: true }], (request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (!(await canRead(tx, id, membership.userId))) return reply.code(404).send({ error: 'thread not found' });
    await tx`insert into messages (org_id, thread_id, body, created_by) values (${membership.orgId}::uuid, ${id}::uuid, ${read.values.get('body') as string}, ${membership.userId}::uuid)`;
    await tx`insert into message_reads (thread_id, user_id, org_id) values (${id}::uuid, ${membership.userId}::uuid, ${membership.orgId}::uuid)
      on conflict (thread_id, user_id) do update set last_read_at = now()`;
    return reply.code(201).send({ ok: true });
  }));

  app.post('/v1/chat/threads/:id/read', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'thread id must be a uuid' });
    if (!(await canRead(tx, id, membership.userId))) return reply.code(404).send({ error: 'thread not found' });
    await tx`insert into message_reads (thread_id, user_id, org_id) values (${id}::uuid, ${membership.userId}::uuid, ${membership.orgId}::uuid)
      on conflict (thread_id, user_id) do update set last_read_at = now()`;
    return { ok: true };
  }));

  /* ── share to class ── */

  app.get('/v1/class/:library', orgRoute(async ({ tx, request, reply }) => {
    const library = (request.params as { library: string }).library;
    if (library !== 'prints' && library !== 'styles') return reply.code(404).send({ error: 'not a class library' });
    const rows = await tx<{ id: string; title: string; technique: string | null; era: string | null; region: string | null; storage_key: string | null; who: string; created_at: Date | string }[]>`
      select t.id, t.title, t.technique, t.era, t.region, t.storage_key, coalesce(nullif(btrim(u.display_name), ''), u.email) as who, t.created_at
      from library_items t join users u on u.id = t.created_by
      where t.library = ${library === 'prints' ? 'print' : 'style'} and t.shared order by t.created_at desc, t.id desc`;
    return { items: rows.map((r) => ({ id: r.id, title: r.title, technique: r.technique, era: r.era, region: r.region, createdBy: r.who, createdAt: iso(r.created_at),
      imageUrl: r.storage_key === null ? null : storage.presignDownload(r.storage_key).url })) };
  }));

  app.post('/v1/my/items/:id/share', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'item id must be a uuid' });
    const shared = ((request.body ?? {}) as Record<string, unknown>)['shared'] !== false;
    const done = await tx`update library_items set shared = ${shared}, updated_at = now()
      where id = ${id}::uuid and created_by = ${membership.userId}::uuid and library in ('print', 'style') returning id`;
    if (done.length === 0) return reply.code(404).send({ error: 'item not found' });
    return { shared };
  }));
}
