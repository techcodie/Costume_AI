/**
 * SIR'S CMS, MESSAGING (0166; routes/cms-messaging.ts; cms/messages.ts).
 *
 * Pinned:
 *   - an email goes into the mail outbox in the same transaction and his
 *     History shows it Queued, then Sent once the outbox says so;
 *   - WhatsApp and SMS are recorded as Failed with the sentence saying why,
 *     never as Queued — no provider is connected;
 *   - {name} becomes each person's own name;
 *   - a broadcast reaches his audience (a role) and nobody else, and writes
 *     ONE audit row for the send;
 *   - editing a template changes its text and channels, audited;
 *   - an admin whose role lacks Messaging is refused.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1';
const OTHER = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids: Record<'boss' | 'analyst' | 'tailor' | 'designer', string> = { boss: '', analyst: '', tailor: '', designer: '' };
const as = (k: 'boss' | 'analyst', method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME }, ...(payload === undefined ? {} : { payload }),
});
interface Row { id: string; ch: string; tpl: string; to: string; status: string; error: string | null; body: string }
const history = async (): Promise<Row[]> => ((await as('boss', 'GET', '/v1/admin/cms/messages')).json() as { history: Row[] }).history;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${OTHER}, ${OTHER}, 'A Workshop')`;
  for (const [k, admin, persona, phone, org] of [['boss', true, 'designer', null, HOME], ['analyst', true, 'designer', null, HOME],
    ['tailor', false, 'tailor', '+91 98200 11111', OTHER], ['designer', false, 'designer', null, OTHER]] as const) {
    ids[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, persona, phone)
      values (${`${k}@msg.test`}, ${`Person ${k}`}, ${admin}, ${persona}, ${phone}) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${ids[k]}::uuid, 'owner')`;
  }
  await owner`update users set admin_role = 'analyst' where id = ${ids.analyst}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('sending from his panel', () => {
  it('email is queued in the outbox; WhatsApp and SMS are Failed with the reason; {name} is each person’s own', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/messages', { channels: 'WhatsApp + Email + SMS', to: [ids.tailor], subject: 'Fitting', body: 'Hello {name}, your fitting is on Monday.' });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toEqual({ people: 1, queued: 1, failed: 2 });
    const outbox = await owner<{ to_email: string; text_body: string }[]>`select to_email, text_body from mail_outbox where to_email = 'tailor@msg.test'`;
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.text_body).toContain('Hello Person tailor, your fitting is on Monday.');
    const rows = (await history()).filter((m) => m.to === 'Person tailor');
    expect(rows.map((m) => [m.ch, m.status]).sort()).toEqual([['Email', 'Queued'], ['SMS', 'Failed'], ['WhatsApp', 'Failed']]);
    expect(rows.find((m) => m.ch === 'WhatsApp')?.error).toBe('WhatsApp is not connected yet. Connect a provider in Settings, Integrations.');
  });

  it('History reads the outbox: Sent once SMTP took the mail', async () => {
    await owner`update mail_outbox set status = 'sent', sent_at = now() where to_email = 'tailor@msg.test'`;
    expect((await history()).find((m) => m.to === 'Person tailor' && m.ch === 'Email')?.status).toBe('Sent');
  });

  it('a person with no phone: SMS fails saying so', async () => {
    await as('boss', 'POST', '/v1/admin/cms/messages', { channels: 'SMS', to: [ids.designer], body: 'Hi' });
    expect((await history()).find((m) => m.to === 'Person designer' && m.ch === 'SMS')?.error).toBe('This person has no phone number.');
  });

  it('a broadcast to one role reaches that role only, with one audit row for the send', async () => {
    const before = Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n);
    const r = await as('boss', 'POST', '/v1/admin/cms/messages', { channels: 'Email', audience: 'Tailor', body: 'Workshop day is Friday.' });
    expect(r.json()).toEqual({ people: 1, queued: 1, failed: 0 });
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n)).toBe(before + 1);
    const [a] = await owner<{ action: string; target_id: string }[]>`select action, target_id from admin_audit order by created_at desc, id desc limit 1`;
    expect(a).toEqual({ action: 'message.broadcast', target_id: 'Tailor' });
    expect((await history()).filter((m) => m.tpl === 'Broadcast').map((m) => m.to)).toEqual(['Person tailor']);
  });

  it('refuses an empty message and an audience nobody is in', async () => {
    expect((await as('boss', 'POST', '/v1/admin/cms/messages', { channels: 'Email', to: [ids.tailor], body: '  ' })).json()).toEqual({ error: 'Write a message first' });
    expect((await as('boss', 'POST', '/v1/admin/cms/messages', { channels: 'Email', audience: 'Director', body: 'Hi' })).json()).toEqual({ error: 'Nobody matches that audience.' });
  });

  it('an admin whose role lacks Messaging is refused', async () => {
    const r = await as('analyst', 'POST', '/v1/admin/cms/messages', { channels: 'Email', to: [ids.tailor], body: 'Hi' });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual({ error: 'Your admin role does not include Messaging.' });
  });
});

describe('his templates', () => {
  it('lists his eight; editing one changes its text and channels and is audited', async () => {
    const list = ((await as('boss', 'GET', '/v1/admin/cms/messages')).json() as { templates: { id: string; name: string; text: string; sms: boolean }[] }).templates;
    expect(list).toHaveLength(8);
    const welcome = list.find((t) => t.name === 'Welcome');
    expect(welcome?.text).toBe('Welcome to CostumeAI Studio, {name}. Your workspace is ready.');
    const r = await as('boss', 'PUT', `/v1/admin/cms/templates/${welcome?.id ?? ''}`, { text: 'Welcome aboard, {name}.', sms: true });
    expect(r.statusCode).toBe(200);
    const after = ((await as('boss', 'GET', '/v1/admin/cms/messages')).json() as { templates: { name: string; text: string; sms: boolean }[] }).templates.find((t) => t.name === 'Welcome');
    expect(after).toMatchObject({ text: 'Welcome aboard, {name}.', sms: true });
    const [a] = await owner<{ action: string }[]>`select action from admin_audit order by created_at desc, id desc limit 1`;
    expect(a?.action).toBe('template.edit');
  });
});
