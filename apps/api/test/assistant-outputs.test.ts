/**
 * ANSWERS WRITTEN FROM THE SOURCES, THEIR PDF, AND "WHAT DID SOMEONE DO?" — THROUGH THE ROUTES (0245).
 *
 *   /v1/admin/cms/assistant/outputs   the website's switch, long answers and letterhead: read, saved, refused
 *   /v1/assistant/chat                with the switch on, written by AI from the library (the fake provider); off, quoted
 *   /v1/assistant/pdf                 only an answer this server sealed is printed
 *   /v1/activity-log/ask              a member's work, counted by code, for a member of the organisation only
 *
 * The fake provider writes every answer here: no model runs and nothing is spent. The names are placeholders.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { AssistantAdminState, AssistantConfig, AssistantOutputs, AssistantOutputsInput, AssistantReply, AssistantWritten } from '../src/assistant/contract.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';
const STUDIO = 'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b6b6';
const BASE = '/v1/admin/cms/assistant';
const WORD = 'zephyrquill';

let app: FastifyInstance;
let owner: postgres.Sql;
const who: Record<'boss' | 'member' | 'vesnaK' | 'vesnaP', { id: string; org: string }> = {
  boss: { id: '', org: HOME }, member: { id: '', org: STUDIO }, vesnaK: { id: '', org: STUDIO }, vesnaP: { id: '', org: STUDIO },
};
type Method = 'GET' | 'POST' | 'PUT';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org },
  ...(payload === undefined ? {} : { payload }),
});
const ask = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/v1/assistant/chat', payload });
type Reply = AssistantReply & AssistantWritten;

const outputs = async (): Promise<AssistantOutputs> => {
  const r = await as('boss', 'GET', `${BASE}/outputs`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as AssistantOutputs;
};
const save = async (change: Partial<AssistantOutputsInput>) => {
  const o = await outputs();
  const input: AssistantOutputsInput = { aiAnswers: o.aiAnswers, longAs: o.longAs, longPages: o.longPages, capUsd: o.capUsd, letterhead: o.letterhead, ...change };
  return as('boss', 'PUT', `${BASE}/outputs`, input as unknown as Record<string, unknown>);
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Example Studio')`;
  const people: [keyof typeof who, string, boolean][] = [['boss', 'Person boss', true], ['member', 'Dragutin Milosavljevic', false],
    ['vesnaK', 'Vesna Kovac', false], ['vesnaP', 'Vesna Petrovic', false]];
  for (const [k, name, admin] of people) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@outputs.test`}, ${name}, ${admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, 'designer')`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
  const s = (await as('boss', 'GET', BASE)).json() as AssistantAdminState;
  const project = s.projects[0];
  if (project === undefined) throw new Error('0232 seeds a project');
  for (const [title, text] of [['Deposit rules', `The ${WORD} deposit is returned on inspection.`], ['Care guide', `A ${WORD} coat is dry cleaned only.`]]) {
    const r = await as('boss', 'POST', `${BASE}/items`, { projectId: project.id, title, text, places: ['all'] });
    expect(r.statusCode, r.body).toBe(201);
  }
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('a website\'s answers and letterhead, as the admin sets them', () => {
  it('starts with AI on, long answers asked, and a letterhead with nothing invented on it', async () => {
    const o = await outputs();
    expect(o).toMatchObject({ aiAnswers: true, longAs: 'ask', longPages: 20, capUsd: 10, capReached: false, month: { calls: 0 } });
    expect(o.letterhead).toEqual({ company: '', tagline: '', address: '', web: '', accent: '', paper: 'A4', pageNumbers: true, sourcesTable: true,
      footer: 'Prepared by {bot} from your library.', signOff: '', confidential: '' });
  });

  it('refuses a bad field with words a person reads, and nobody but an admin may read it', async () => {
    const bad = await save({ letterhead: { ...(await outputs()).letterhead, accent: 'navy' } });
    expect(bad.statusCode, bad.body).toBe(400);
    expect((bad.json() as { error: string }).error).toMatch(/colour|color|#/i);
    expect((await as('member', 'GET', `${BASE}/outputs`)).statusCode).toBe(403);
  });
});

describe('with "Write answers with AI" on', () => {
  it('the corner says so, and an answer is written from the library with its sources and a sealed PDF', async () => {
    const config = (await app.inject({ method: 'GET', url: '/v1/assistant/config?path=/' })).json() as AssistantConfig;
    expect(config.writes).toBe(true);
    const r = await ask({ question: `When is the ${WORD} deposit returned?`, path: '/' });
    expect(r.statusCode, r.body).toBe(200);
    const a = r.json() as Reply;
    expect(a.kind).toBe('answer');
    expect(a.writtenBy).toBe('ai');
    expect(a.paragraphs?.length).toBeGreaterThan(0);
    expect(a.paragraphs?.[0]?.text).toMatch(/^FAKE ANSWER, no model ran\./);
    expect(a.sources.map((s) => s.title)).toContain('Deposit rules');
    // A caller reading only `passages` still reads the answer.
    expect(a.passages.map((p) => p.text)).toEqual(a.paragraphs?.map((p) => p.text));
    expect(a.pdf?.letterhead).toBe(false);
  });

  it('a follow-up is sent with the turns before it', async () => {
    const r = await ask({ question: 'and the coat?', path: '/', history: [{ from: 'person', text: `Tell me about the ${WORD} coat` }, { from: 'bot', text: 'It is dry cleaned.' }] });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Reply).sources.map((s) => s.title)).toContain('Care guide');
  });

  it('prints the answer it sealed on the website\'s letterhead, and refuses one it did not', async () => {
    expect((await save({ letterhead: { ...(await outputs()).letterhead, company: 'Example Studio', accent: '#1b3a5c', confidential: 'For the team only.' } })).statusCode).toBe(200);
    const a = (await ask({ question: `When is the ${WORD} deposit returned?`, path: '/' })).json() as Reply;
    expect(a.pdf?.letterhead).toBe(true);
    const pdf = await app.inject({ method: 'POST', url: '/v1/assistant/pdf', payload: { doc: a.pdf?.doc, seal: a.pdf?.seal } });
    expect(pdf.statusCode, pdf.body.slice(0, 200)).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const forged = await app.inject({ method: 'POST', url: '/v1/assistant/pdf', payload: { doc: a.pdf?.doc, seal: 'AAAA' } });
    expect(forged.statusCode).toBe(400);
  });

  it('counts no fake answer against the website\'s month', async () => {
    const o = await outputs();
    // Every answer above was the fake's, which bills nothing and is never a receipt.
    expect(o.month).toMatchObject({ spentUsd: 0, calls: 0, unpriced: 0 });
  });
});

describe('with it off', () => {
  it('the corner says the answers are quoted, and they are the library\'s own words', async () => {
    expect((await save({ aiAnswers: false })).statusCode).toBe(200);
    const config = (await app.inject({ method: 'GET', url: '/v1/assistant/config?path=/' })).json() as AssistantConfig;
    expect(config.writes).toBe(false);
    const a = (await ask({ question: `When is the ${WORD} deposit returned?`, path: '/' })).json() as Reply;
    expect(a.writtenBy).toBe('extract');
    expect(a.paragraphs).toBeUndefined();
    expect(a.passages.map((p) => p.text).join(' ')).toContain(`The ${WORD} deposit is returned on inspection.`);
    expect((await save({ aiAnswers: true })).statusCode).toBe(200);
  });
});

describe('"what did someone do?"', () => {
  beforeAll(async () => {
    const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'Example Feature') returning id`;
    const project = p?.id ?? '';
    for (const [verb, at] of [['updated', '1 hour'], ['updated', '2 hours'], ['created', '3 hours'], ['created', '20 days']] as const) {
      await owner`insert into activity_events (org_id, project_id, actor_user_id, verb, entity_kind, entity_identity, summary, created_at)
        values (${STUDIO}, ${project}::uuid, ${who.vesnaK.id}::uuid, ${verb}, 'production', ${project}, ${`${verb} the production`}, now() - ${at}::interval)`;
    }
  });

  it('counts a member\'s work in the last 7 days when no period is named, newest first, by code', async () => {
    const r = await as('member', 'POST', '/v1/activity-log/ask', { question: 'What did Vesna Kovac do?' });
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as { kind: string; person: { id: string }; period: { assumed: boolean; words: string }; total: number; counts: { verb: string; n: number }[]; latest: { at: string }[] };
    expect(b.kind).toBe('person');
    expect(b.person.id).toBe(who.vesnaK.id);
    expect(b.period).toMatchObject({ assumed: true, words: 'the last 7 days' });
    expect(b.total).toBe(3);
    expect(b.counts).toEqual([{ verb: 'updated', kind: 'production', n: 2 }, { verb: 'created', kind: 'production', n: 1 }]);
    expect(b.latest).toHaveLength(3);
    const times = b.latest.map((x) => Date.parse(x.at));
    expect(times.length).toBeGreaterThan(1);
    for (let i = 1; i < times.length; i += 1) expect(times[i - 1] ?? -1).toBeGreaterThanOrEqual(times[i] ?? Number.MAX_SAFE_INTEGER);
  });

  it('asks back when two members share the name, and answers the one chosen by id', async () => {
    const which = (await as('member', 'POST', '/v1/activity-log/ask', { question: 'What did Vesna do this month?' })).json() as { kind: string; people: { id: string }[] };
    expect(which.kind).toBe('which');
    expect(which.people.map((p) => p.id).sort()).toEqual([who.vesnaK.id, who.vesnaP.id].sort());
    const chosen = (await as('member', 'POST', '/v1/activity-log/ask', { question: 'What did Vesna do this month?', personId: who.vesnaP.id })).json() as { kind: string; total: number };
    expect(chosen).toMatchObject({ kind: 'person', total: 0 });
  });

  it('is not one of these without a member named, and nobody outside the organisation reaches it', async () => {
    expect((await as('member', 'POST', '/v1/activity-log/ask', { question: 'How do I rent a costume?' })).json()).toEqual({ kind: 'none' });
    // Another organisation's members are not this one's.
    expect((await as('boss', 'POST', '/v1/activity-log/ask', { question: 'What did Vesna Kovac do?' })).json()).toEqual({ kind: 'none' });
    expect((await as('boss', 'POST', '/v1/activity-log/ask', { question: 'What did Vesna do?', personId: who.vesnaK.id })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/v1/activity-log/ask', payload: { question: 'What did Vesna Kovac do?' } })).statusCode).toBe(401);
  });
});
