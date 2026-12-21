/**
 * UPDATE 5 · PROMPT 2c — live events over Server-Sent Events and Redis.
 *
 * Two clients in two organisations hold real streams on a listening server.
 * An event published to org A reaches A's client and not B's; to prove B's
 * stream is live (and not just silent), B then receives its own org's event.
 * A user-addressed event reaches only that user. A non-member is refused, and
 * a server without Redis answers 204, no stream and no error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { EventBus } from '../src/events.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const ORG_B = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2';
const REDIS_URL = `redis://localhost:${process.env['REDIS_PORT'] ?? '6379'}`;

let app: FastifyInstance;
let base = '';
let owner: postgres.Sql;
const users: Record<string, string> = {};
const open: AbortController[] = [];

const headers = (who: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const bus = () => (app as unknown as { events: EventBus }).events;

/** Open a stream and collect `event:`/`data:` pairs as they arrive. */
async function stream(who: string, org: string): Promise<{ events: { type: string; data: unknown }[] }> {
  const controller = new AbortController();
  open.push(controller);
  const r = await fetch(`${base}/v1/events`, { headers: headers(who, org), signal: controller.signal });
  expect(r.status).toBe(200);
  expect(r.headers.get('content-type')).toMatch(/^text\/event-stream/);
  const out = { events: [] as { type: string; data: unknown }[] };
  const reader = (r.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let ready: () => void = () => {};
  const connected = new Promise<void>((resolve) => { ready = resolve; });
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let cut = buffer.indexOf('\n\n');
        while (cut >= 0) {
          const block = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          if (block.startsWith(': connected')) ready();
          const type = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (type !== undefined && data !== undefined) out.events.push({ type, data: JSON.parse(data) as unknown });
          cut = buffer.indexOf('\n\n');
        }
      }
    } catch { /* aborted */ }
  })();
  // The route writes ': connected' only after its Redis subscription is made.
  await connected;
  return out;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG_A, ORG_B]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Events Co')`;
  for (const [who, org] of [['a1', ORG_A], ['a2', ORG_A], ['b1', ORG_B]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@events.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, redisUrl: REDIS_URL });
  base = await app.listen({ port: 0, host: '127.0.0.1' });
}, 60_000);

afterAll(async () => {
  for (const c of open) c.abort();
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('GET /v1/events', () => {
  it("an event published to org A reaches A's client and not B's; B still hears its own org", async () => {
    const a = await stream('a1', ORG_A);
    const b = await stream('b1', ORG_B);
    await bus().publish({ org: ORG_A }, 'discussion.message', { groupId: 'g-1' });
    await expect.poll(() => a.events.filter((e) => e.type === 'discussion.message').length).toBe(1);
    expect(a.events.find((e) => e.type === 'discussion.message')?.data).toEqual({ groupId: 'g-1' });

    await bus().publish({ org: ORG_B }, 'discussion.message', { groupId: 'g-2' });
    await expect.poll(() => b.events.filter((e) => e.type === 'discussion.message').length).toBe(1);
    // B received exactly its own event, never A's.
    expect(b.events.filter((e) => e.type === 'discussion.message').map((e) => e.data)).toEqual([{ groupId: 'g-2' }]);
    expect(a.events.filter((e) => e.type === 'discussion.message').map((e) => e.data)).toEqual([{ groupId: 'g-1' }]);
  });

  it('a user-addressed event reaches that user only, even inside the same org', async () => {
    const one = await stream('a1', ORG_A);
    const two = await stream('a2', ORG_A);
    await bus().publish({ user: users['a2'] ?? '' }, 'notification', { n: 1 });
    await expect.poll(() => two.events.filter((e) => e.type === 'notification').length).toBe(1);
    await bus().publish({ org: ORG_A }, 'marker', null);
    await expect.poll(() => one.events.filter((e) => e.type === 'marker').length).toBe(1);
    expect(one.events.filter((e) => e.type === 'notification')).toHaveLength(0);
  });

  it('a caller with no membership in the org is refused', async () => {
    const r = await fetch(`${base}/v1/events`, { headers: headers('b1', ORG_A) });
    expect(r.status).toBe(403);
  });

  it('without Redis it answers 204 with no stream, which a browser closes without an error', async () => {
    const plain = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
    await plain.ready();
    const r = await plain.inject({ method: 'GET', url: '/v1/events', headers: { authorization: `Bearer ${plain.jwt.sign({ sub: users['a1'] ?? '' })}`, 'x-org-id': ORG_A } });
    expect(r.statusCode).toBe(204);
    expect(r.body).toBe('');
    expect(r.headers['content-type']).toBeUndefined();
    // Still a signed-in route: no token is refused before the missing bus is reached.
    const anonymous = await plain.inject({ method: 'GET', url: '/v1/events', headers: { 'x-org-id': ORG_A } });
    expect(anonymous.statusCode).toBe(401);
    await plain.close();
  });
});
