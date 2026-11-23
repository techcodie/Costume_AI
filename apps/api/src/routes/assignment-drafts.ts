/**
 * AN ASSIGNMENT'S DRAFT, ITS SCENES AND THE COSTUME PLAN (0139) — the
 * students section as preview36 draws it, 23–24 November 2026.
 *
 *   GET  /v1/assignments/:id/draft                     the caller's draft, scenes and plans
 *        ?student=<uuid>                               the assignment's author reads a student's
 *   PUT  /v1/assignments/:id/draft                     { lines }  save the lines as typed
 *   POST /v1/assignments/:id/draft/import              { text }  an uploaded script as lines, styled by the parser
 *   POST /v1/assignments/:id/draft/parse               parse the saved lines (the screenplay parser)
 *   PUT  /v1/assignments/:id/scenes/:key/plan          { plan }   a scene's overall costume plan
 *   PUT  /v1/assignments/:id/scenes/:key/characters    { character, changes?, garments?, idea?, added? }
 *
 * New routes only; no existing route changes shape. A draft is the student's
 * own: every read and write is scoped to the caller (or, read-only, to the
 * assignment's author), and a row the caller may not see is a 404 exactly like
 * one that does not exist. A GRADED submission is final, so its draft and plan
 * stop accepting changes, as the submission does.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID } from '../library.js';
import type { OrgTx } from '../org-context.js';
import { SCENE_KEY, importLines, parseDraft, readLines, type DraftScene } from '../students/draft.js';

const iso = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));

interface Visible { id: string; created_by: string; published_at: unknown }

/** A published assignment, or the caller's own draft — the same visibility as GET /v1/assignments/:id. */
async function visible(tx: OrgTx, id: string, userId: string): Promise<Visible | undefined> {
  const [row] = await tx<Visible[]>`
    select id, created_by, published_at from assignments
    where id = ${id}::uuid and (published_at is not null or created_by = ${userId}::uuid)`;
  return row;
}

/** Whose draft this request reads: the caller's, or — for the assignment's author, read-only — a named student's. */
function readTarget(query: unknown, row: Visible, userId: string): { ok: true; student: string } | { ok: false; status: number; error: string } {
  const named = (query as { student?: unknown }).student;
  if (named === undefined) return { ok: true, student: userId };
  if (typeof named !== 'string' || !UUID.test(named)) return { ok: false, status: 400, error: 'student must be a uuid' };
  if (row.created_by !== userId && named !== userId) return { ok: false, status: 404, error: 'draft not found' };
  return { ok: true, student: named };
}

async function graded(tx: OrgTx, assignmentId: string, student: string): Promise<boolean> {
  const [s] = await tx<{ status: string }[]>`select status from assignment_submissions where assignment_id = ${assignmentId}::uuid and student_id = ${student}::uuid`;
  return s?.status === 'graded';
}

async function readDraft(tx: OrgTx, assignmentId: string, student: string): Promise<Record<string, unknown>> {
  const [d] = await tx<{ lines: unknown; scenes: unknown; parsed_at: unknown; parser_version: string | null; updated_at: unknown }[]>`
    select lines, scenes, parsed_at, parser_version, updated_at from assignment_drafts
    where assignment_id = ${assignmentId}::uuid and student_id = ${student}::uuid`;
  const scenePlans = await tx<{ scene_key: string; plan: string | null }[]>`
    select scene_key, plan from assignment_scene_plans where assignment_id = ${assignmentId}::uuid and student_id = ${student}::uuid`;
  const characterPlans = await tx<{ scene_key: string; character: string; added: boolean; changes: number; garments: string | null; idea: string | null }[]>`
    select scene_key, character, added, changes, garments, idea from assignment_character_plans
    where assignment_id = ${assignmentId}::uuid and student_id = ${student}::uuid order by scene_key, added, character`;
  const plans: Record<string, { plan: string | null; characters: Record<string, unknown>[] }> = {};
  const at = (key: string): { plan: string | null; characters: Record<string, unknown>[] } => {
    plans[key] ??= { plan: null, characters: [] };
    return plans[key];
  };
  for (const p of scenePlans) at(p.scene_key).plan = p.plan;
  for (const c of characterPlans) {
    at(c.scene_key).characters.push({ character: c.character, added: c.added, changes: c.changes, garments: c.garments, idea: c.idea });
  }
  return {
    draft: d === undefined ? null : {
      lines: d.lines, scenes: d.scenes, parsedAt: iso(d.parsed_at), parserVersion: d.parser_version, updatedAt: iso(d.updated_at),
    },
    plans,
    locked: await graded(tx, assignmentId, student),
  };
}

/** A text field of a plan: absent leaves it, null or blank clears it, otherwise trimmed up to `max`. */
function planText(v: unknown, label: string, max: number): { ok: true; value: string | null | undefined } | { ok: false; error: string } {
  if (v === undefined) return { ok: true, value: undefined };
  if (v === null) return { ok: true, value: null };
  if (typeof v !== 'string') return { ok: false, error: `${label} must be text` };
  const t = v.trim();
  if (t.length > max) return { ok: false, error: `${label}: ${max} characters or fewer` };
  return { ok: true, value: t === '' ? null : t };
}

export function registerAssignmentDrafts(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/assignments/:id/draft', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const row = await visible(tx, id, membership.userId);
    if (row === undefined) return reply.code(404).send({ error: 'assignment not found' });
    const target = readTarget(request.query, row, membership.userId);
    if (!target.ok) return reply.code(target.status).send({ error: target.error });
    return readDraft(tx, id, target.student);
  }));

  app.put('/v1/assignments/:id/draft', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => k !== 'lines');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readLines(body['lines']);
    if (!read.ok) return reply.code(400).send({ error: read.error });
    const row = await visible(tx, id, membership.userId);
    if (row === undefined || row.published_at === null) return reply.code(404).send({ error: 'assignment not found' });
    if (await graded(tx, id, membership.userId)) return reply.code(409).send({ error: 'this submission is graded' });
    await tx`
      insert into assignment_drafts (org_id, assignment_id, student_id, lines)
      values (${membership.orgId}::uuid, ${id}::uuid, ${membership.userId}::uuid, ${tx.json(read.lines as never)})
      on conflict (assignment_id, student_id) do update set lines = excluded.lines, updated_at = now()`;
    return readDraft(tx, id, membership.userId);
  }));

  /** An uploaded .txt or .fountain script becomes the draft's lines, each styled by the parser's own reading of it. */
  app.post('/v1/assignments/:id/draft/import', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => k !== 'text');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const text = body['text'];
    if (typeof text !== 'string') return reply.code(400).send({ error: 'text must be the script as text' });
    if (text.length > 400_000) return reply.code(400).send({ error: 'a script up to 400,000 characters is accepted' });
    const row = await visible(tx, id, membership.userId);
    if (row === undefined || row.published_at === null) return reply.code(404).send({ error: 'assignment not found' });
    if (await graded(tx, id, membership.userId)) return reply.code(409).send({ error: 'this submission is graded' });
    const imported = await importLines(text);
    if (!imported.ok) return reply.code(400).send({ error: 'That file holds no script text.' });
    await tx`
      insert into assignment_drafts (org_id, assignment_id, student_id, lines)
      values (${membership.orgId}::uuid, ${id}::uuid, ${membership.userId}::uuid, ${tx.json(imported.lines as never)})
      on conflict (assignment_id, student_id) do update set lines = excluded.lines, updated_at = now()`;
    return readDraft(tx, id, membership.userId);
  }));

  /** Parse the saved draft. The first parse starts the submission ("In progress"), as preview36's does. */
  app.post('/v1/assignments/:id/draft/parse', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    const row = await visible(tx, id, membership.userId);
    if (row === undefined || row.published_at === null) return reply.code(404).send({ error: 'assignment not found' });
    if (await graded(tx, id, membership.userId)) return reply.code(409).send({ error: 'this submission is graded' });
    const [d] = await tx<{ lines: unknown }[]>`select lines from assignment_drafts where assignment_id = ${id}::uuid and student_id = ${membership.userId}::uuid`;
    const read = readLines(d?.lines ?? []);
    if (!read.ok) throw new Error(`impossible: a stored draft is not lines (${read.error})`);
    const parsed = await parseDraft(read.lines);
    if (!parsed.ok) return reply.code(400).send({ error: 'Write or upload a script first.' });
    const scenes: DraftScene[] = parsed.scenes;
    await tx`
      update assignment_drafts set scenes = ${tx.json(scenes as never)}, parsed_at = now(), parser_version = ${parsed.parserVersion}, updated_at = now()
      where assignment_id = ${id}::uuid and student_id = ${membership.userId}::uuid`;
    await tx`
      insert into assignment_submissions (org_id, assignment_id, student_id, status)
      values (${membership.orgId}::uuid, ${id}::uuid, ${membership.userId}::uuid, 'in_progress')
      on conflict (assignment_id, student_id) do nothing`;
    return readDraft(tx, id, membership.userId);
  }));

  app.put('/v1/assignments/:id/scenes/:key/plan', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, key } = request.params as { id: string; key: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    if (!SCENE_KEY.test(key)) return reply.code(400).send({ error: 'a scene key is s:<slug fingerprint>:<occurrence>' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => k !== 'plan');
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const plan = planText(body['plan'], 'plan', 4000);
    if (!plan.ok) return reply.code(400).send({ error: plan.error });
    const row = await visible(tx, id, membership.userId);
    if (row === undefined || row.published_at === null) return reply.code(404).send({ error: 'assignment not found' });
    if (await graded(tx, id, membership.userId)) return reply.code(409).send({ error: 'this submission is graded' });
    await tx`
      insert into assignment_scene_plans (org_id, assignment_id, student_id, scene_key, plan)
      values (${membership.orgId}::uuid, ${id}::uuid, ${membership.userId}::uuid, ${key}, ${plan.value ?? null})
      on conflict (assignment_id, student_id, scene_key) do update set plan = excluded.plan, updated_at = now()`;
    return { sceneKey: key, plan: plan.value ?? null };
  }));

  app.put('/v1/assignments/:id/scenes/:key/characters', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, key } = request.params as { id: string; key: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'assignment id must be a uuid' });
    if (!SCENE_KEY.test(key)) return reply.code(400).send({ error: 'a scene key is s:<slug fingerprint>:<occurrence>' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = Object.keys(body).filter((k) => !['character', 'changes', 'garments', 'idea', 'added'].includes(k));
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const character = typeof body['character'] === 'string' ? body['character'].replace(/\s+/g, ' ').trim().toUpperCase() : '';
    if (character === '' || character.length > 80) return reply.code(400).send({ error: 'name the character (up to 80 characters)' });
    const changes = body['changes'];
    if (changes !== undefined && (typeof changes !== 'number' || !Number.isInteger(changes) || changes < 0 || changes > 99)) {
      return reply.code(400).send({ error: 'changes is a whole number from 0 to 99' });
    }
    const garments = planText(body['garments'], 'garments', 500);
    if (!garments.ok) return reply.code(400).send({ error: garments.error });
    const idea = planText(body['idea'], 'idea', 2000);
    if (!idea.ok) return reply.code(400).send({ error: idea.error });
    if (body['added'] !== undefined && typeof body['added'] !== 'boolean') return reply.code(400).send({ error: 'added is true or false' });
    const row = await visible(tx, id, membership.userId);
    if (row === undefined || row.published_at === null) return reply.code(404).send({ error: 'assignment not found' });
    if (await graded(tx, id, membership.userId)) return reply.code(409).send({ error: 'this submission is graded' });
    /* An absent field leaves what is saved; `added` is set once, by the row's first write, and never flips. */
    const givenChanges = typeof changes === 'number' ? changes : null;
    const [saved] = await tx<{ character: string; added: boolean; changes: number; garments: string | null; idea: string | null }[]>`
      insert into assignment_character_plans (org_id, assignment_id, student_id, scene_key, character, added, changes, garments, idea)
      values (${membership.orgId}::uuid, ${id}::uuid, ${membership.userId}::uuid, ${key}, ${character}, ${body['added'] === true},
        ${givenChanges ?? 1}, ${garments.value ?? null}, ${idea.value ?? null})
      on conflict (assignment_id, student_id, scene_key, character) do update set
        changes = coalesce(${givenChanges}::int, assignment_character_plans.changes),
        garments = case when ${garments.value !== undefined} then ${garments.value ?? null} else assignment_character_plans.garments end,
        idea = case when ${idea.value !== undefined} then ${idea.value ?? null} else assignment_character_plans.idea end,
        updated_at = now()
      returning character, added, changes, garments, idea`;
    return { sceneKey: key, character: saved ?? null };
  }));
}
