/**
 * UPDATE 5 · PROMPT 10a — research answers from the team's own library, and
 * the monthly AI budget.
 *
 * Pinned here:
 *   - the search finds every kind of record the page searched in the browser,
 *     plus each production's glossary, best first, and a person's research
 *     notes stay their own;
 *   - another organisation finds none of it (only the starter terms, which are
 *     everyone's);
 *   - an answer cites only the sources it was given, and every citation
 *     resolves to one of them; one citing anything else is refused whole, and
 *     its spend is still recorded;
 *   - a question nothing matches is answered "not in your library" WITHOUT a
 *     call, and spends nothing;
 *   - the month's cap stops a call with the renewal date, and only a platform
 *     administrator can set or read caps.
 *
 * The model is the FAKE (`LLM_PROVIDER` is unset and NODE_ENV is not
 * production), which answers from the sources in the message it is sent.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { setFakeJsonPlan } from '@costume/llm';

import { buildServer } from '../src/app.js';
import { NO_WORDS } from '../src/routes/research.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { PER_MINUTE, SAID, startFakeCompat, useCompat, type FakeCompat } from './fake-compat.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c6c6';
const OTHER = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c7c7';

let compat: FakeCompat;
let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let projectId = '';

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const get = (who: string, path: string, org = ORG) => app.inject({ method: 'GET', url: path, headers: h(who, org) });
const post = (who: string, path: string, payload: unknown, org = ORG) => app.inject({ method: 'POST', url: path, headers: h(who, org), payload: payload as Record<string, unknown> });
const putJson = (who: string, path: string, payload: unknown, org = ORG) => app.inject({ method: 'PUT', url: path, headers: h(who, org), payload: payload as Record<string, unknown> });

interface Source { kind: string; id: string; title: string; excerpt: string; href: string; hits: number; label?: string }
const search = async (who: string, q: string, org = ORG): Promise<{ words: string[]; sources: Source[] }> => {
  const r = await get(who, `/v1/research/search?q=${encodeURIComponent(q)}`, org);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as { words: string[]; sources: Source[] };
};
const researchSpend = async (): Promise<number> => {
  const [row] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'research'`;
  return row?.n ?? 0;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${org === ORG ? 'Research Co' : 'Elsewhere Co'})`;
  for (const [who, org, role] of [['designer', ORG, 'designer'], ['assistant', ORG, 'designer'], ['outsider', OTHER, 'designer'], ['platform', ORG, 'owner']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@research.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  await owner`update users set is_platform_admin = true where id = ${users['platform'] ?? ''}::uuid`;

  const by = users['designer'] ?? '';
  const [folder] = await owner<{ id: string }[]>`insert into kb_folders (org_id, client_id, name, created_by) values (${ORG}, 'f-fabric', 'Fabric', ${by}) returning id`;
  await owner`insert into kb_articles (org_id, folder_id, client_id, title, body, tags, created_by)
    values (${ORG}, ${folder?.id ?? ''}, 'a-khadi', 'Khadi, aged for the screen', 'Tea dye the khadi, then sand the seams so it reads worn on camera.', '{fabric,ageing}', ${by})`;
  await owner`insert into glossary_terms (org_id, client_id, term, definition, created_by) values (${ORG}, 't-khes', 'Khes', 'A woven cotton wrap, close kin to khadi.', ${by})`;
  await owner`insert into saved_articles (org_id, title, url, note, created_by) values (${ORG}, 'Khadi mills of Gujarat', 'https://example.org/khadi-mills', 'Where to buy bolts.', ${by})`;
  await owner`insert into research_notes (org_id, title, body, created_by) values (${ORG}, 'Designer khadi note', 'Khadi shrinks on the first wash.', ${by})`;
  await owner`insert into research_notes (org_id, title, body, created_by) values (${ORG}, 'Assistant khadi note', 'Private to the assistant.', ${users['assistant'] ?? ''})`;
  await owner`insert into inspiration_items (org_id, client_id, url, caption, category, platform, created_by) values (${ORG}, 'i-1', 'https://example.org/reel', 'Khadi kurta on a railway platform', 'Period', 'Instagram', ${by})`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Monsoon Film') returning id`;
  projectId = p?.id ?? '';
  await owner`insert into project_terms (org_id, project_id, client_id, word, meaning, created_by) values (${ORG}, ${projectId}, 'pt-1', 'Bapu khadi', 'The washed khadi the lead wears.', ${by})`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
  compat = await startFakeCompat();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
  await compat.close();
});

afterEach(() => { setFakeJsonPlan(null); });

describe('the server search', () => {
  it('finds every kind of record the team keeps, and the starter term, with links to where each lives', async () => {
    const { words, sources } = await search('designer', 'How is khadi aged for screen?');
    expect(words).toEqual(['khadi', 'aged', 'screen']);
    expect(sources.length).toBeGreaterThan(0);
    const byKind = new Map(sources.map((s) => [s.kind, s]));
    expect([...byKind.keys()].sort()).toEqual(['Glossary', 'Inspiration', 'Knowledge base', 'Production glossary', 'Research note', 'Saved link']);
    const ids = sources.map((s) => s.id);
    expect(ids).toContain('g:s:khadi');
    expect(ids).toContain('g:o:t-khes');
    expect(ids).toContain('kb:a-khadi');
    expect(ids).toContain(`term:${projectId}:pt-1`);
    expect(sources.find((s) => s.id === 'kb:a-khadi')?.href).toBe('/designer/articles?folder=f-fabric&article=a-khadi');
    expect(sources.find((s) => s.id === `term:${projectId}:pt-1`)?.href).toBe(`/projects/${projectId}/glossary`);
    expect(sources.find((s) => s.kind === 'Saved link')?.href).toBe('https://example.org/khadi-mills');
  });

  it('puts the record holding more of the words first', async () => {
    const { sources } = await search('designer', 'How is khadi aged for screen?');
    const first = sources[0];
    expect(first?.id).toBe('kb:a-khadi');
    expect(first?.hits).toBe(3);
  });

  it('keeps a research note its author’s own', async () => {
    const mine = (await search('designer', 'khadi note')).sources.filter((s) => s.kind === 'Research note').map((s) => s.title);
    expect(mine).toEqual(['Designer khadi note']);
    const theirs = (await search('assistant', 'khadi note')).sources.filter((s) => s.kind === 'Research note').map((s) => s.title);
    expect(theirs).toEqual(['Assistant khadi note']);
  });

  it('another organisation finds none of it — only the starter terms, which are everyone’s', async () => {
    const { sources } = await search('outsider', 'khadi', OTHER);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((s) => s.id.startsWith('g:s:'))).toBe(true);
  });

  it('a question of common words only finds nothing, and the answer route says why', async () => {
    expect((await search('designer', 'what about this')).words).toEqual([]);
    const r = await post('designer', '/v1/research/answer', { question: 'what about this' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: NO_WORDS });
  });

  it('serves the 43 starter terms, each with its own key', async () => {
    const r = await get('designer', '/v1/knowledge/starter-terms');
    const body = r.json() as { terms: { key: string }[]; categories: string[] };
    expect(body.terms).toHaveLength(43);
    expect(new Set(body.terms.map((t) => t.key)).size).toBe(43);
    expect(body.categories).toContain('Fabrics');
  });
});

describe('an answer from the library', () => {
  it('cites only the sources it was given, every citation resolving, and is recorded as spend', async () => {
    const before = await researchSpend();
    const r = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?' });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { unanswerable: boolean; paragraphs: { text: string; sources: string[] }[]; sources: Source[]; model: string; modelLabel: string; provider: string };
    expect(body.unanswerable).toBe(false);
    expect(body.paragraphs.length).toBeGreaterThan(0);
    expect(body.sources.length).toBeGreaterThan(0);
    expect(body.sources.length).toBeLessThanOrEqual(12);
    const labels = new Set(body.sources.map((s) => s.label));
    const cited = body.paragraphs.flatMap((p) => p.sources);
    expect(cited.length).toBeGreaterThan(0);
    expect(cited.every((c) => labels.has(c))).toBe(true);
    expect(body.sources[0]).toMatchObject({ label: 'S1', id: 'kb:a-khadi' });
    expect(body).toMatchObject({ model: 'fake', modelLabel: 'the FAKE provider (no model ran)', provider: 'fake' });
    expect(await researchSpend()).toBe(before + 1);
  });

  it('writes from the chosen sources only, and refuses one that is not found, by name', async () => {
    const r = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?', sourceIds: ['g:o:t-khes'] });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { sources: Source[] }).sources.map((s) => s.id)).toEqual(['g:o:t-khes']);
    const missing = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?', sourceIds: ['kb:nowhere'] });
    expect(missing.statusCode).toBe(400);
    expect((missing.json() as { error: string }).error).toContain('kb:nowhere');
  });

  it('says the library does not answer a question nothing matches, without a call, and spends nothing', async () => {
    const before = await researchSpend();
    const r = await post('designer', '/v1/research/answer', { question: 'zeppelin propeller tolerances' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ question: 'zeppelin propeller tolerances', unanswerable: true, paragraphs: [], sources: [], model: null, modelLabel: null, provider: null });
    expect(await researchSpend()).toBe(before);
  });

  it('REFUSES an answer citing a source it was not given — none of it shown — and still records what it cost', async () => {
    setFakeJsonPlan({ draws: [{ citeLabel: 'S9' }] });
    const before = await researchSpend();
    const r = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?' });
    expect(r.statusCode).toBe(502);
    expect(r.json()).toMatchObject({ error: 'answer_refused', message: 'The answer cited something that is not in your library, so none of it is shown.' });
    expect(r.body).not.toContain('FAKE ANSWER');
    expect(await researchSpend()).toBe(before + 1);
  });

  it("the free AI service's minute used up is a 429 saying when to try — not a refused answer — and nothing is spent", async () => {
    const undo = useCompat(compat);
    try {
      compat.replies.push(PER_MINUTE());
      const before = await researchSpend();
      const r = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?' });
      expect(r.statusCode, r.body).toBe(429);
      expect(r.json()).toEqual({ error: 'ai_service_limit', limit: 'per_minute', message: SAID.perMinute, retryAfterSeconds: 52.35 });
      expect(compat.seen).toHaveLength(1);
      expect(compat.seen[0]?.['max_tokens']).toBe(2_000);
      expect(await researchSpend()).toBe(before);
    } finally {
      undo();
    }
  });

  it('shows "unanswerable" when the model says the sources do not answer', async () => {
    setFakeJsonPlan({ draws: [{ unanswerable: true }] });
    const r = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ unanswerable: true, paragraphs: [] });
  });
});

describe('the monthly AI budget', () => {
  it('only a platform administrator sets or reads caps', async () => {
    const set = await putJson('designer', `/v1/admin/ai-budgets/${ORG}`, { capUsd: 0 });
    expect(set.statusCode).toBe(403);
    // Prompt 16: the console refuses anyone else first, in one sentence.
    expect(set.json()).toEqual({ error: 'The platform console is for the platform’s administrators.' });
    expect((await get('designer', '/v1/admin/ai-budgets')).statusCode).toBe(403);
  });

  it('a cap of nothing stops the next answer, with the date it renews', async () => {
    const before = await researchSpend();
    expect((await putJson('platform', `/v1/admin/ai-budgets/${ORG}`, { capUsd: 0, reason: 'Testing the cap' })).statusCode).toBe(200);
    const r = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?' });
    expect(r.statusCode).toBe(429);
    const body = r.json() as { error: string; message: string; renewsOn: string };
    expect(body.error).toBe('ai_budget_used');
    expect(body.message).toMatch(/^This month’s research budget is used — it renews on 1 [A-Z][a-z]+ \d{4}\.$/);
    expect(body.renewsOn).toMatch(/^\d{4}-\d{2}-01$/);
    expect(await researchSpend()).toBe(before);
    const budget = (await get('designer', '/v1/ai-budget')).json() as { capUsd: number; capIsDefault: boolean; used: boolean };
    expect(budget).toMatchObject({ capUsd: 0, capIsDefault: false, used: true });
  });

  it('the overview names every organisation, with the default cap where none was set', async () => {
    const r = await get('platform', '/v1/admin/ai-budgets');
    expect(r.statusCode, r.body).toBe(200);
    const orgs = (r.json() as { orgs: { orgId: string; capUsd: number; capIsDefault: boolean; spentUsd: number }[] }).orgs;
    expect(orgs.find((o) => o.orgId === ORG)).toMatchObject({ capUsd: 0, capIsDefault: false });
    expect(orgs.find((o) => o.orgId === OTHER)).toMatchObject({ capUsd: 10, capIsDefault: true, spentUsd: 0 });
  });

  it('a cap back at ten lets answers through again; a cap to the half-cent is refused', async () => {
    expect((await putJson('platform', `/v1/admin/ai-budgets/${ORG}`, { capUsd: 10.1, reason: 'Testing the cap' })).statusCode).toBe(200);
    expect((await putJson('platform', `/v1/admin/ai-budgets/${ORG}`, { capUsd: 10.005, reason: 'Testing the cap' })).statusCode).toBe(400);
    const r = await post('designer', '/v1/research/answer', { question: 'How is khadi aged for screen?' });
    expect(r.statusCode, r.body).toBe(200);
  });
});
