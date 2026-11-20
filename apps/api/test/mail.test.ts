/**
 * UPDATE 5 · PROMPT 2b — the outbox and its worker, against a real SMTP server
 * (Mailpit, from docker-compose) and a refused one.
 *
 *   - a queued mail reaches Mailpit with its recipient, subject, Reply-To and
 *     attachment, and only then turns `sent`; the status route says "Sent";
 *   - an SMTP server that refuses (port 1) leaves the row `failed` after the
 *     fifth attempt, keeping the error; the status says "Could not send: …";
 *   - with no SMTP configured the status says it is not set up, never "Sending…";
 *   - another organisation's mail is 404.
 *
 * The worker is driven with `runOnce()` and an interval long enough that its
 * own timer never fires during the test, so nothing here waits on time.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { MailWorker } from '../src/mail/worker.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';
const SMTP_PORT = Number(process.env['MAILPIT_SMTP_PORT'] ?? '1025');
const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;
const NEVER = 3_600_000;

let owner: postgres.Sql;
let userId = '';
let otherUser = '';
const servers: FastifyInstance[] = [];

async function server(mail: { host: string; port: number } | null): Promise<FastifyInstance> {
  const app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    mail: mail === null ? null : { ...mail, from: 'CostumeAI Studio <no-reply@costumedesigner.live>', intervalMs: NEVER },
    mailBackoffSeconds: [0, 0, 0, 0],
  });
  await app.ready();
  servers.push(app);
  return app;
}
const workerOf = (app: FastifyInstance) => (app as unknown as { mailWorker: MailWorker }).mailWorker;
const headers = (app: FastifyInstance, user: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: user })}`, 'x-org-id': org });

async function queue(subject: string, extra: { attachments?: { fileId: string; filename: string }[]; replyTo?: string } = {}): Promise<string> {
  const [row] = await owner<{ id: string }[]>`
    insert into mail_outbox (org_id, to_email, reply_to, subject, text_body, attachments, kind, created_by)
    values (${ORG}, 'wardrobe@example.test', ${extra.replyTo ?? null}, ${subject}, 'The fitting moved to Thursday.',
            ${JSON.stringify(extra.attachments ?? [])}::text::jsonb, 'notify', ${userId}::uuid) returning id`;
  return row?.id ?? '';
}

interface MailpitMessage { ID: string; Subject: string; To: { Address: string }[]; ReplyTo: { Address: string }[]; Attachments: number }

async function inMailpit(subject: string): Promise<MailpitMessage[]> {
  const r = await fetch(`${MAILPIT}/api/v1/messages?limit=200`);
  if (!r.ok) throw new Error(`Mailpit is not answering at ${MAILPIT} — start it with docker compose up -d mailpit`);
  const body = await r.json() as { messages: MailpitMessage[] };
  return body.messages.filter((m) => m.Subject === subject);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Mail Co')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('mail@test') returning id`;
  userId = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('other-mail@test') returning id`;
  otherUser = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${otherUser}::uuid, 'designer')`;
}, 60_000);

afterAll(async () => {
  for (const app of servers) await app.close();
  await owner?.end({ timeout: 5 });
});

describe('the outbox worker', () => {
  it('a queued mail reaches Mailpit with its recipient, Reply-To and attachment, and only then reads Sent', async () => {
    const app = await server({ host: 'localhost', port: SMTP_PORT });
    // An attachment the worker reads from storage, as a proposal PDF will be.
    const bytes = new TextEncoder().encode(`%PDF-1.4 proposal ${randomUUID()}`);
    const sha = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
    const key = storageKeyFor(ORG, 'org', sha);
    await createS3Storage(TEST_STORAGE).put(key, bytes, 'application/pdf');
    const [file] = await owner<{ id: string }[]>`
      insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, 'document', ${key}, ${sha}, ${bytes.length}, 'application/pdf', 'proposal.pdf', ${userId}::uuid) returning id`;

    const subject = `Fitting moved ${randomUUID()}`;
    const id = await queue(subject, { replyTo: 'designer@example.test', attachments: [{ fileId: file?.id ?? '', filename: 'proposal.pdf' }] });
    const before = await app.inject({ method: 'GET', url: `/v1/mail/${id}/status`, headers: headers(app, userId, ORG) });
    expect(before.json()).toMatchObject({ status: 'queued', label: 'Sending…', sentAt: null });
    expect(await inMailpit(subject)).toHaveLength(0);

    await workerOf(app).runOnce();

    const got = await inMailpit(subject);
    expect(got).toHaveLength(1);
    expect(got[0]?.To.map((t) => t.Address)).toEqual(['wardrobe@example.test']);
    expect(got[0]?.ReplyTo.map((t) => t.Address)).toEqual(['designer@example.test']);
    expect(got[0]?.Attachments).toBe(1);
    const after = await app.inject({ method: 'GET', url: `/v1/mail/${id}/status`, headers: headers(app, userId, ORG) });
    expect(after.json()).toMatchObject({ status: 'sent', label: 'Sent', lastError: null });
    expect(after.json().sentAt).not.toBeNull();

    // Another organisation cannot read it.
    const foreign = await app.inject({ method: 'GET', url: `/v1/mail/${id}/status`, headers: headers(app, otherUser, OTHER) });
    expect(foreign.statusCode).toBe(404);
  });

  it('an SMTP server that refuses leaves the mail failed after five attempts, with the error kept', async () => {
    const app = await server({ host: '127.0.0.1', port: 1 });
    const subject = `Refused ${randomUUID()}`;
    const id = await queue(subject);
    for (let i = 1; i <= 5; i += 1) {
      await workerOf(app).runOnce();
      const [row] = await owner<{ status: string; attempts: number }[]>`select status, attempts from mail_outbox where id = ${id}::uuid`;
      expect(row?.attempts).toBe(i);
      expect(row?.status).toBe(i < 5 ? 'queued' : 'failed');
    }
    const r = await app.inject({ method: 'GET', url: `/v1/mail/${id}/status`, headers: headers(app, userId, ORG) });
    const status = r.json() as { status: string; label: string; lastError: string; sentAt: string | null };
    expect(status.status).toBe('failed');
    expect(status.sentAt).toBeNull();
    expect(status.lastError).toMatch(/ECONNREFUSED/);
    expect(status.label).toBe(`Could not send: ${status.lastError}`);
    // A sixth pass changes nothing.
    await workerOf(app).runOnce();
    const [row] = await owner<{ attempts: number }[]>`select attempts from mail_outbox where id = ${id}::uuid`;
    expect(row?.attempts).toBe(5);
    expect(await inMailpit(subject)).toHaveLength(0);
  });

  it('with no SMTP configured, a queued mail says email is not set up — never Sending…', async () => {
    const app = await server(null);
    const id = await queue(`Unconfigured ${randomUUID()}`);
    const r = await app.inject({ method: 'GET', url: `/v1/mail/${id}/status`, headers: headers(app, userId, ORG) });
    expect(r.json()).toMatchObject({ status: 'queued', label: 'Not sent — email is not set up yet' });
    expect((app as unknown as { mailWorker?: unknown }).mailWorker).toBeUndefined();
  });
});
