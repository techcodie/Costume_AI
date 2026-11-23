/**
 * AN ASSIGNMENT'S DRAFT, ITS SCENES AND THE COSTUME PLAN (0139) — the students
 * section as preview36 draws it. The draft is the student's own; "Parse the
 * scenes" is the screenplay parser, so a name in action is never a speaker;
 * a plan is keyed by the scene's slug identity and so survives a rewrite of
 * the scene's body; the author reads a student's draft and nobody else does;
 * a graded submission is final.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';
const OTHER = 'f8f8f8f8-f8f8-4f8f-8f8f-f8f8f8f8f8f8';

let app: FastifyInstance;
let owner: postgres.Sql;
let teacher = '';
let student = '';
let classmate = '';
let outsider = '';
let assignmentId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload: unknown, headers: Record<string, string>) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

/* The anonymised corpus vocabulary; DUBROV is named in action and never speaks. */
const DRAFT = [
  { type: 'scene', text: 'INT. HAVELI COURTYARD - DAY' },
  { type: 'action', text: 'VESNA arranges marigolds. DUBROV watches from the gate.' },
  { type: 'character', text: 'Vesna' },
  { type: 'dialogue', text: 'The guests arrive tonight.' },
  { type: 'scene', text: 'ext. river ghat - evening' },
  { type: 'character', text: 'DRAGUTIN MILOSAVLJEVIC' },
  { type: 'parenthetical', text: 'quietly' },
  { type: 'dialogue', text: 'Lanterns on the water.' },
];

interface Scene { key: string; number: string | null; heading: string; characters: string[] }

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Class studio')`;
  const mk = async (email: string, name: string) => (await owner<{ id: string }[]>`insert into users (email, display_name) values (${email}, ${name}) returning id`)[0]?.id ?? '';
  teacher = await mk('t@d.test', 'Tara Wynn'); student = await mk('s@d.test', 'Sol Reyes'); classmate = await mk('c@d.test', 'Ivo Marsh');
  for (const u of [teacher, student, classmate]) await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${u}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  outsider = (await owner<{ id: string }[]>`insert into users (email) values ('o@d.test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
  const a = await call('POST', '/v1/assignments', { title: 'Character sheet', marks: 30, publish: true }, as(teacher));
  assignmentId = a.json().assignment.id as string;
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe("an assignment's draft", () => {
  it('is the student’s own: saved lines read back, and nobody else’s draft is theirs', async () => {
    expect((await call('GET', `/v1/assignments/${assignmentId}/draft`, undefined, as(student))).json()).toMatchObject({ draft: null, plans: {}, locked: false });
    const saved = await call('PUT', `/v1/assignments/${assignmentId}/draft`, { lines: DRAFT }, as(student));
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json().draft.lines).toHaveLength(DRAFT.length);
    expect(saved.json().draft.scenes).toBeNull();
    expect((await call('GET', `/v1/assignments/${assignmentId}/draft`, undefined, as(classmate))).json().draft).toBeNull();
    expect((await call('GET', `/v1/assignments/${assignmentId}/draft`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });

  it('refuses a line of an unknown style and an unknown field', async () => {
    expect((await call('PUT', `/v1/assignments/${assignmentId}/draft`, { lines: [{ type: 'shot', text: 'WIDE' }] }, as(student))).statusCode).toBe(400);
    expect((await call('PUT', `/v1/assignments/${assignmentId}/draft`, { lines: [], scenes: [] }, as(student))).statusCode).toBe(400);
  });

  it('parses with the screenplay parser: two scenes, speakers only, no invented number, and the submission starts', async () => {
    const r = await call('POST', `/v1/assignments/${assignmentId}/draft/parse`, undefined, as(student));
    expect(r.statusCode, r.body).toBe(200);
    const scenes = r.json().draft.scenes as Scene[];
    expect(scenes).toHaveLength(2);
    for (const s of scenes) {
      expect(s.key).toMatch(/^s:[0-9a-f]{32}:[0-9]+$/);
      expect(s.number).toBeNull();
    }
    const courtyard = scenes.find((s) => s.heading === 'INT. HAVELI COURTYARD - DAY') as (Scene & { lines: { type: string; text: string }[] }) | undefined;
    expect(courtyard?.characters).toEqual(['VESNA']);
    // The scene drawn as a page: its lines after the heading, each styled as the parser read it.
    expect(courtyard?.lines).toEqual([
      { type: 'action', text: 'VESNA arranges marigolds. DUBROV watches from the gate.' },
      { type: 'character', text: 'VESNA' },
      { type: 'dialogue', text: 'The guests arrive tonight.' },
    ]);
    // A heading typed in lower case reaches the parser upper-cased, as the editor shows it.
    expect(scenes.find((s) => s.heading === 'EXT. RIVER GHAT - EVENING')).toBeDefined();
    // DUBROV is named in the action and says nothing: presence is never inferred (parser-design.md §7).
    expect(scenes.flatMap((s) => s.characters)).not.toContain('DUBROV');
    const mine = (await call('GET', `/v1/assignments/${assignmentId}`, undefined, as(student))).json();
    expect(mine.assignment.mySubmission).toMatchObject({ status: 'in_progress' });
  });

  it('keeps a plan with its scene when the scene’s body is rewritten, and not when its heading is', async () => {
    const before = (await call('GET', `/v1/assignments/${assignmentId}/draft`, undefined, as(student))).json().draft.scenes as Scene[];
    const courtyard = before.find((s) => s.heading === 'INT. HAVELI COURTYARD - DAY');
    const ghat = before.find((s) => s.heading === 'EXT. RIVER GHAT - EVENING');
    if (courtyard === undefined || ghat === undefined) throw new Error('the parse lost a scene');
    expect((await call('PUT', `/v1/assignments/${assignmentId}/scenes/${courtyard.key}/plan`, { plan: 'Whites and one red.' }, as(student))).statusCode).toBe(200);
    const c = await call('PUT', `/v1/assignments/${assignmentId}/scenes/${courtyard.key}/characters`, { character: 'vesna', changes: 2, garments: 'Handloom saree' }, as(student));
    expect(c.json().character).toMatchObject({ character: 'VESNA', changes: 2, garments: 'Handloom saree', idea: null, added: false });
    // An absent field leaves what is saved.
    const idea = await call('PUT', `/v1/assignments/${assignmentId}/scenes/${courtyard.key}/characters`, { character: 'VESNA', idea: 'Calm before the guests.' }, as(student));
    expect(idea.json().character).toMatchObject({ changes: 2, garments: 'Handloom saree', idea: 'Calm before the guests.' });
    await call('PUT', `/v1/assignments/${assignmentId}/scenes/${ghat.key}/plan`, { plan: 'Lantern light.' }, as(student));

    // Rewrite the courtyard's action and rename the ghat's heading, then parse again.
    const edited = DRAFT.map((l) => (l.text === 'VESNA arranges marigolds. DUBROV watches from the gate.' ? { ...l, text: 'VESNA ties a garland.' }
      : l.text === 'ext. river ghat - evening' ? { ...l, text: 'EXT. RIVER STEPS - NIGHT' } : l));
    await call('PUT', `/v1/assignments/${assignmentId}/draft`, { lines: edited }, as(student));
    const after = (await call('POST', `/v1/assignments/${assignmentId}/draft/parse`, undefined, as(student))).json();
    const scenes = after.draft.scenes as Scene[];
    expect(scenes).toHaveLength(2);
    expect(scenes.find((s) => s.heading === 'INT. HAVELI COURTYARD - DAY')?.key).toBe(courtyard.key);
    const renamed = scenes.find((s) => s.heading === 'EXT. RIVER STEPS - NIGHT');
    expect(renamed?.key).not.toBe(ghat.key);
    expect(after.plans[courtyard.key]).toMatchObject({ plan: 'Whites and one red.', characters: [{ character: 'VESNA', changes: 2 }] });
    expect(after.plans[renamed?.key ?? '']).toBeUndefined();
    // The card's counts: two scenes, one planned — the renamed scene's old plan belongs to no scene and is not counted.
    const list = (await call('GET', '/v1/assignments', undefined, as(student))).json().assignments as { id: string; myWork: unknown }[];
    expect(list.find((a) => a.id === assignmentId)?.myWork).toEqual({ scenes: 2, notes: 1 });
    const theirs = (await call('GET', '/v1/assignments', undefined, as(classmate))).json().assignments as { id: string; myWork: unknown }[];
    expect(theirs.find((a) => a.id === assignmentId)?.myWork).toEqual({ scenes: null, notes: 0 });
  });

  it('an uploaded script is styled line by line by the parser, then saved as the draft', async () => {
    const text = 'INT. DRAWING ROOM - NIGHT\n\nDUBROV enters.\n\nVESNA\n(softly)\nYou are late.\n\nCUT TO:\n';
    const r = await call('POST', `/v1/assignments/${assignmentId}/draft/import`, { text }, as(classmate));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().draft.lines).toEqual([
      { type: 'scene', text: 'INT. DRAWING ROOM - NIGHT' },
      { type: 'action', text: 'DUBROV enters.' },
      { type: 'character', text: 'VESNA' },
      { type: 'parenthetical', text: '(softly)' },
      { type: 'dialogue', text: 'You are late.' },
      { type: 'transition', text: 'CUT TO:' },
    ]);
    expect((await call('POST', `/v1/assignments/${assignmentId}/draft/import`, { text: '   ' }, as(classmate))).statusCode).toBe(400);
  });

  it('marks a character the student added, refuses a bad key and a bad count', async () => {
    const scenes = (await call('GET', `/v1/assignments/${assignmentId}/draft`, undefined, as(student))).json().draft.scenes as Scene[];
    const key = scenes[0]?.key ?? '';
    const added = await call('PUT', `/v1/assignments/${assignmentId}/scenes/${key}/characters`, { character: 'A Maid', added: true }, as(student));
    expect(added.json().character).toMatchObject({ character: 'A MAID', added: true, changes: 1 });
    expect((await call('PUT', `/v1/assignments/${assignmentId}/scenes/p:abc/plan`, { plan: 'x' }, as(student))).statusCode).toBe(400);
    expect((await call('PUT', `/v1/assignments/${assignmentId}/scenes/${key}/characters`, { character: 'VESNA', changes: 100 }, as(student))).statusCode).toBe(400);
  });

  it('the author reads a student’s draft; a classmate cannot', async () => {
    const byAuthor = await call('GET', `/v1/assignments/${assignmentId}/draft?student=${student}`, undefined, as(teacher));
    expect(byAuthor.statusCode).toBe(200);
    expect(byAuthor.json().draft.scenes).toHaveLength(2);
    expect((await call('GET', `/v1/assignments/${assignmentId}/draft?student=${student}`, undefined, as(classmate))).statusCode).toBe(404);
  });

  it('a graded submission is final: the draft and the plan refuse changes', async () => {
    // The draft is the submission: no file and no production are needed beside it.
    // A member with no draft, no file and no production has nothing to hand in (the classmate imported one above).
    expect((await call('PUT', `/v1/assignments/${assignmentId}/submission`, { status: 'submitted' }, as(teacher))).statusCode).toBe(400);
    const submitted = await call('PUT', `/v1/assignments/${assignmentId}/submission`, { status: 'submitted' }, as(student));
    expect(submitted.statusCode, submitted.body).toBe(200);
    const sub = submitted.json().submission as { id: string; status: string };
    expect(sub.status).toBe('submitted');
    expect((await call('POST', `/v1/submissions/${sub.id}/grade`, { grade: '27/30' }, as(teacher))).statusCode).toBe(200);
    const read = (await call('GET', `/v1/assignments/${assignmentId}/draft`, undefined, as(student))).json();
    expect(read.locked).toBe(true);
    expect((await call('PUT', `/v1/assignments/${assignmentId}/draft`, { lines: DRAFT }, as(student))).statusCode).toBe(409);
    expect((await call('POST', `/v1/assignments/${assignmentId}/draft/parse`, undefined, as(student))).statusCode).toBe(409);
    const key = (read.draft.scenes as Scene[])[0]?.key ?? '';
    expect((await call('PUT', `/v1/assignments/${assignmentId}/scenes/${key}/plan`, { plan: 'Late change.' }, as(student))).statusCode).toBe(409);
  });
});
