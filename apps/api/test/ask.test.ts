/**
 * UPDATE 5 · PROMPT 10b — the Costume AI helper.
 *
 * Pinned here:
 *   - "How do I use this page?" is answered from that page's guide, with a
 *     link to it, and labelled with the model (here the FAKE, which answers
 *     from the guide text it is given, as the model is told to);
 *   - a question the guides do not cover is NOT answered — `covered` is false,
 *     so the page offers email or a call — and the test proves its own premise:
 *     the question's words are in no guide;
 *   - "what is new" answers from docs/whats-new.md;
 *   - a page the guide does not list is never offered as "Take me there";
 *   - every reply is recorded as spend, and the month's budget stops the helper
 *     with the renewal date;
 *   - the AI service's own limit (a 413 or a 429 there) is said as a limit,
 *     with when to try again, and never as "that answer could not be used";
 *   - a malformed request is refused by its sentence.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { setFakeJsonPlan } from '@costume/llm';

import { buildServer } from '../src/app.js';
import { GUIDES, PAGES, WHATS_NEW } from '../src/help/guides.generated.js';
import { serviceLimitMessage } from '../src/routes/ask.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';

const ask = (payload: unknown) => app.inject({
  method: 'POST', url: '/v1/ask',
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG },
  payload: payload as Record<string, unknown>,
});
const askSpend = async (): Promise<number> => {
  const [row] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'ask'`;
  return row?.n ?? 0;
};

interface Reply { answer: string; covered: boolean; goTo: { href: string; name: string } | null; model: string; modelLabel: string; provider: string }

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Helper Co')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('helper@ask.test') returning id`;
  userId = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

afterEach(() => { setFakeJsonPlan(null); });

describe('the helper answers from the guides', () => {
  it('answers "How do I use this page?" from that page’s guide, with a link to it and the model named', async () => {
    const r = await ask({ message: 'How do I use this page?', page: 'image-workspace' });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as Reply;
    const page = PAGES.find((p) => p.key === 'image-workspace');
    expect(page).toBeDefined();
    expect(body.covered).toBe(true);
    expect(body.answer).toContain(GUIDES['image-workspace']?.purpose ?? 'missing guide');
    expect(body.goTo).toEqual({ href: page?.href, name: page?.name });
    expect(body).toMatchObject({ model: 'fake', modelLabel: 'the FAKE provider (no model ran)', provider: 'fake' });
  });

  it('does not answer what the guides do not cover — and checks that they do not', async () => {
    const words = ['hovercraft', 'charter'];
    const everything = JSON.stringify({ GUIDES, PAGES, WHATS_NEW }).toLowerCase();
    for (const w of words) expect(everything, `a guide mentions "${w}"`).not.toContain(w);
    const r = await ask({ message: 'Can I charter a hovercraft for the shoot?', page: 'image-workspace' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ covered: false, goTo: null });
  });

  it('answers "what is new" from docs/whats-new.md', async () => {
    const r = await ask({ message: 'What is new in the app?' });
    const body = r.json() as Reply;
    expect(body.covered).toBe(true);
    const first = WHATS_NEW.split('\n').find((l) => l.startsWith('- '))?.slice(2, 60) ?? 'no line';
    expect(body.answer).toContain(first);
  });

  it('never offers a page the guide does not list', async () => {
    setFakeJsonPlan({ draws: [{ reply: { answer: 'Open the rockets page.', covered: true, goTo: '/rockets' } }] });
    const r = await ask({ message: 'Where are rockets?' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ answer: 'Open the rockets page.', covered: true, goTo: null });
  });

  it('a question naming a page offers that page, its purpose sent or not', async () => {
    const r = await ask({ message: 'where is the inventory' });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Reply).goTo?.href).toMatch(/inventory/);
  });

  it('after a first answer, a question naming another page still reaches it (the earlier turns do not crowd it out)', async () => {
    const first = await ask({ message: 'How do I use this page?', page: 'gigs' });
    expect(first.statusCode, first.body).toBe(200);
    const history = [{ from: 'person', text: 'How do I use this page?' }, { from: 'helper', text: (first.json() as Reply).answer.slice(0, 1_000) }];
    const r = await ask({ message: 'How do I raise a purchase order?', page: 'gigs', history });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ covered: true, goTo: { href: '/shop' } });
  });

  it('records every reply as spend of kind ask', async () => {
    const before = await askSpend();
    await ask({ message: 'How do I use this page?', page: 'transcription' });
    expect(await askSpend()).toBe(before + 1);
  });

  it('a page key with no guide still gets an answer from the rest of the guide', async () => {
    const r = await ask({ message: 'What is new?', page: 'no-such-page' });
    expect(r.statusCode, r.body).toBe(200);
  });
});

/*
 * THE SERVICE'S OWN LIMIT, end to end: LLM_PROVIDER=compat against a local
 * stand-in that answers as Groq's free plan did on 22 December 2026.
 */
describe('when the AI service refuses on a limit of its own', () => {
  let service: Server;
  let queued: { status: number; body: unknown; headers?: Record<string, string> }[] = [];
  let asked = 0;
  const saved = { ...process.env };

  beforeAll(async () => {
    service = createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        asked += 1;
        const next = queued.shift() ?? { status: 500, body: { error: { message: 'the stand-in has no reply queued' } } };
        res.writeHead(next.status, { 'content-type': 'application/json', ...(next.headers ?? {}) });
        res.end(JSON.stringify(next.body));
      });
    });
    await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve));
  });
  afterAll(async () => { await new Promise<void>((resolve) => service.close(() => resolve())); });
  afterEach(() => { process.env = { ...saved }; queued = []; asked = 0; });

  const useStandIn = (): void => {
    Object.assign(process.env, {
      LLM_PROVIDER: 'compat',
      LLM_BASE_URL: `http://127.0.0.1:${(service.address() as AddressInfo).port}/openai/v1`,
      LLM_MODEL: 'openai/gpt-oss-120b',
      LLM_API_KEY: 'ask-test-key-NOT-REAL-0c1d2e3f4a5b',
      LLM_PRICE_INPUT_PER_MTOK: '0',
      LLM_PRICE_OUTPUT_PER_MTOK: '0',
    });
  };

  it('a minute used up (429) is a 503 that says so, and when to try again, from the service’s own wait', async () => {
    useStandIn();
    queued.push({ status: 429, body: { error: { message: 'Rate limit reached on tokens per minute (TPM)', code: 'rate_limit_exceeded' } }, headers: { 'retry-after': '42' } });
    const before = await askSpend();
    const r = await ask({ message: 'Where do I keep measurements?' });
    expect(r.statusCode, r.body).toBe(503);
    expect(r.headers['retry-after']).toBe('42');
    const body = r.json() as { error: string; limit: string; retryAfterSeconds: number | null; message: string };
    expect(body).toEqual({
      error: 'ai_service_limit', limit: 'rate', retryAfterSeconds: 42,
      message: 'The AI service has reached its usage limit for now, so this was not answered. Try again in a minute, or email our team.',
    });
    expect(asked).toBe(1);
    expect(await askSpend()).toBe(before);
  });

  it('one request over what the service takes (413) is a 503 that says so — not "that answer could not be used"', async () => {
    useStandIn();
    queued.push({ status: 413, body: { error: { message: 'Request too large for model on tokens per minute (TPM): Limit 8000, Requested 11692', code: 'rate_limit_exceeded' } } });
    const r = await ask({ message: 'What does a costume supervisor do on a film?' });
    expect(r.statusCode, r.body).toBe(503);
    expect(r.headers['retry-after']).toBeUndefined();
    const body = r.json() as { error: string; limit: string; message: string };
    expect(body.error).toBe('ai_service_limit');
    expect(body.limit).toBe('size');
    expect(body.message).toBe(serviceLimitMessage({ kind: 'size', retryAfterSeconds: null }));
    expect(body.message).not.toContain('could not be used');
    expect(asked).toBe(1);
  });

  it('an answer that came back and cannot be used is still the 502 it was', async () => {
    useStandIn();
    queued.push({ status: 200, body: { model: 'openai/gpt-oss-120b', choices: [{ message: { content: 'not json' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1_650, completion_tokens: 20 } } });
    const r = await ask({ message: 'Where do I keep measurements?' });
    expect(r.statusCode, r.body).toBe(502);
    expect((r.json() as { error: string }).error).toBe('reply_refused');
  });

  it('says only the wait it was told: a minute, minutes, hours, or no promise at all', () => {
    const rate = (retryAfterSeconds: number | null): string => serviceLimitMessage({ kind: 'rate', retryAfterSeconds });
    expect(rate(0)).toContain('Try again in a minute, or email our team.');
    expect(rate(60)).toContain('Try again in a minute,');
    expect(rate(61)).toContain('Try again in about 2 minutes,');
    expect(rate(863)).toContain('Try again in about 15 minutes,');
    expect(rate(4 * 3600)).toContain('Try again in about 4 hours,');
    expect(rate(null)).toContain('Try again later, or email our team.');
    for (const s of [null, 0, 863]) expect(rate(s)).not.toMatch(/instant|could not be used/i);
  });
});

// Last: it caps the month's budget at nothing, which stops every ask after it.
describe('what the helper refuses', () => {
  it('an empty message, a page that is not a key, and a long history, each by its sentence', async () => {
    expect((await ask({ message: ' ' })).json()).toEqual({ error: 'Ask in 1 to 1000 characters.' });
    expect((await ask({ message: 'Hi', page: '../etc' })).json()).toEqual({ error: 'page must be a page key, such as image-workspace.' });
    const history = Array.from({ length: 7 }, () => ({ from: 'person', text: 'Hello' }));
    expect((await ask({ message: 'Hi', history })).statusCode).toBe(400);
    expect((await ask({ message: 'Hi', extra: 1 })).json()).toEqual({ error: 'unknown field(s): extra' });
  });

  it('a month whose AI budget is used, with the date it renews', async () => {
    await owner`insert into org_ai_budgets (org_id, month, text_cap_usd, created_by)
      values (${ORG}, date_trunc('month', now() at time zone 'UTC')::date, 0, ${userId}::uuid)`;
    const before = await askSpend();
    const r = await ask({ message: 'How do I use this page?', page: 'image-workspace' });
    expect(r.statusCode).toBe(429);
    expect((r.json() as { message: string }).message).toMatch(/^This month’s AI budget is used — it renews on 1 [A-Z][a-z]+ \d{4}\.$/);
    expect(await askSpend()).toBe(before);
  });
});
