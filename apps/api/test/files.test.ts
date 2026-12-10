/**
 * UPDATE 5 · PROMPT 2a — files the team owns (`org_files`, 0118).
 *
 * Real storage (the suite's MinIO bucket) and the real presign → PUT → confirm
 * sequence. What is pinned:
 *   - the happy path, for a picture and a PDF document;
 *   - confirm before the bytes arrive is 409 with its sentence;
 *   - magic bytes decide, not the claim: a PDF sent as image/png is refused;
 *   - the size claim must equal what was stored, and each kind has its cap;
 *   - `storageKey` in a request is refused by name — the key is derived;
 *   - another organisation's file is 404 on read and on delete;
 *   - a KYC URL is 403 for a designer, issued for an owner, and every issued
 *     one writes exactly one audit row;
 *   - delete keeps the object while another row names it, then removes it.
 */
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { sniffType } from '../src/routes/files.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const ORG_B = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let projectA = '';
const storage = createS3Storage(TEST_STORAGE);

const auth = (who: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(`png-${randomUUID()}`)]);
const PDF = new TextEncoder().encode(`%PDF-1.4\n% a fitting note ${randomUUID()}\n`);
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

interface Claim { kind: string; projectId?: string | null; sha256: string; byteSize: number; contentType: string; name: string }

async function presignAndPut(who: string, org: string, bytes: Uint8Array, claim: Omit<Claim, 'sha256' | 'byteSize'>): Promise<Claim> {
  const full: Claim = { ...claim, sha256: sha(bytes), byteSize: bytes.length };
  const r = await app.inject({ method: 'POST', url: '/v1/files/presign', headers: auth(who, org), payload: full });
  expect(r.statusCode, r.body).toBe(200);
  const put = await fetch(r.json().uploadUrl as string, { method: 'PUT', body: bytes.slice().buffer });
  expect(put.ok).toBe(true);
  return full;
}

async function confirm(who: string, org: string, claim: Claim) {
  return app.inject({ method: 'POST', url: '/v1/files/confirm', headers: auth(who, org), payload: claim });
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG_A, 'Files A'], [ORG_B, 'Files B']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, org, role] of [['designerA', ORG_A, 'designer'], ['ownerA', ORG_A, 'owner'], ['designerB', ORG_B, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@files.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG_A}, 'Lantern Season') returning id`;
  projectA = p?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('magic bytes', () => {
  it('names each accepted type from its first bytes, and nothing from text', () => {
    expect(sniffType(PNG, 'picture')).toBe('image/png');
    expect(sniffType(PDF, 'document')).toBe('application/pdf');
    expect(sniffType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]), 'picture')).toBe('image/jpeg');
    expect(sniffType(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '), 'picture')).toBe('image/webp');
    expect(sniffType(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3]), 'video')).toBe('video/webm');
    const ftyp = (brand: string) => new TextEncoder().encode(`\0\0\0\x18ftyp${brand}`);
    expect(sniffType(ftyp('isom'), 'video')).toBe('video/mp4');
    expect(sniffType(ftyp('qt  '), 'video')).toBe('video/quicktime');
    expect(sniffType(ftyp('M4A '), 'audio')).toBe('audio/mp4');
    expect(sniffType(new TextEncoder().encode('ID3\x04'), 'audio')).toBe('audio/mpeg');
    expect(sniffType(new TextEncoder().encode('<html><script>'), 'document')).toBeNull();
  });
});

describe('presign and confirm', () => {
  it('a picture: presign, PUT, confirm — the row carries what the server measured', async () => {
    const claim = await presignAndPut('designerA', ORG_A, PNG, { kind: 'picture', projectId: projectA, contentType: 'image/png', name: 'swatch.png' });
    const r = await confirm('designerA', ORG_A, claim);
    expect(r.statusCode, r.body).toBe(201);
    const file = r.json().file as { id: string; byteSize: number; contentType: string; kind: string; projectId: string; createdBy: string };
    expect(file).toMatchObject({ byteSize: PNG.length, contentType: 'image/png', kind: 'picture', projectId: projectA, createdBy: users['designerA'] });
    const [row] = await owner<{ storage_key: string }[]>`select storage_key from org_files where id = ${file.id}::uuid`;
    expect(row?.storage_key).toBe(storageKeyFor(ORG_A, projectA, sha(PNG)));
  });

  it('a document with no production is filed under the org', async () => {
    const claim = await presignAndPut('designerA', ORG_A, PDF, { kind: 'document', contentType: 'application/pdf', name: 'quote.pdf' });
    const r = await confirm('designerA', ORG_A, claim);
    expect(r.statusCode, r.body).toBe(201);
    const [row] = await owner<{ storage_key: string }[]>`select storage_key from org_files where id = ${(r.json().file as { id: string }).id}::uuid`;
    expect(row?.storage_key).toBe(storageKeyFor(ORG_A, 'org', sha(PDF)));
  });

  it('confirm before the bytes arrive is 409, with what to do', async () => {
    const bytes = new TextEncoder().encode(`%PDF-1.4 never uploaded ${randomUUID()}`);
    const r = await confirm('designerA', ORG_A, { kind: 'document', sha256: sha(bytes), byteSize: bytes.length, contentType: 'application/pdf', name: 'x.pdf' });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('the upload has not finished — try again');
  });

  it('the contents decide: a PDF sent as image/png is refused, and no row is written', async () => {
    const bytes = new TextEncoder().encode(`%PDF-1.4 disguised ${randomUUID()}`);
    const claim = await presignAndPut('designerA', ORG_A, bytes, { kind: 'document', contentType: 'image/png', name: 'not-a-picture.png' });
    const r = await confirm('designerA', ORG_A, claim);
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('the file was sent as image/png, but its contents are application/pdf');
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from org_files where sha256 = ${claim.sha256}`;
    expect(n?.n).toBe(0);
  });

  it('a size claim that differs from what was stored is refused', async () => {
    const bytes = new TextEncoder().encode(`%PDF-1.4 sized ${randomUUID()}`);
    const claim = await presignAndPut('designerA', ORG_A, bytes, { kind: 'document', contentType: 'application/pdf', name: 'a.pdf' });
    const r = await confirm('designerA', ORG_A, { ...claim, byteSize: claim.byteSize + 1 });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe(`the stored file is ${claim.byteSize} bytes, not the ${claim.byteSize + 1} that were claimed`);
  });

  it('each kind keeps its own cap and types', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/files/presign', headers: auth('designerA', ORG_A),
      payload: { kind: 'picture', sha256: 'a'.repeat(64), byteSize: 26 * 1024 * 1024, contentType: 'image/png', name: 'big.png' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('a picture file may be up to 25 MB; this one is 26.0 MB');
    const t = await app.inject({ method: 'POST', url: '/v1/files/presign', headers: auth('designerA', ORG_A),
      payload: { kind: 'document', sha256: 'a'.repeat(64), byteSize: 10, contentType: 'text/html', name: 'page.html' } });
    expect(t.statusCode).toBe(400);
    // A Word document (.docx) joined the document kind for the research box's Attach (sir's 30 November file); text never did.
    expect(t.json().error).toBe('a document file must be one of application/pdf, image/png, image/jpeg, application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  });

  it('storageKey in a request is refused by name, on presign and on confirm', async () => {
    for (const url of ['/v1/files/presign', '/v1/files/confirm']) {
      const r = await app.inject({ method: 'POST', url, headers: auth('designerA', ORG_A),
        payload: { kind: 'picture', storageKey: `orgs/${ORG_B}/projects/org/${'b'.repeat(64)}`, sha256: 'b'.repeat(64), byteSize: 10, contentType: 'image/png', name: 'x.png' } });
      expect(r.statusCode, url).toBe(400);
      expect(r.json().error).toMatch(/^storageKey is not accepted/);
    }
  });

  it("another org's production is 404 on presign", async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/files/presign', headers: auth('designerB', ORG_B),
      payload: { kind: 'picture', projectId: projectA, sha256: 'c'.repeat(64), byteSize: 10, contentType: 'image/png', name: 'x.png' } });
    expect(r.statusCode).toBe(404);
  });
});

describe('download URLs, KYC and the audit log', () => {
  it("a file's URL works for its org and is 404 for another", async () => {
    const [row] = await owner<{ id: string }[]>`select id from org_files where org_id = ${ORG_A} and kind = 'picture' limit 1`;
    const id = row?.id ?? '';
    const r = await app.inject({ method: 'GET', url: `/v1/files/${id}/url`, headers: auth('designerA', ORG_A) });
    expect(r.statusCode).toBe(200);
    expect(r.json().expiresInSeconds).toBe(60);
    const got = await fetch(r.json().url as string);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);
    const other = await app.inject({ method: 'GET', url: `/v1/files/${id}/url`, headers: auth('designerB', ORG_B) });
    expect(other.statusCode).toBe(404);
  });

  it('a KYC URL is refused to a designer, issued to an owner, and each issue is audited once', async () => {
    const bytes = new TextEncoder().encode(`%PDF-1.4 identity ${randomUUID()}`);
    const claim = await presignAndPut('ownerA', ORG_A, bytes, { kind: 'kyc', contentType: 'application/pdf', name: 'id.pdf' });
    const c = await confirm('ownerA', ORG_A, claim);
    expect(c.statusCode, c.body).toBe(201);
    const id = (c.json().file as { id: string }).id;
    const audited = async () => (await owner<{ n: number }[]>`
      select count(*)::int as n from audit_events where target_id = ${id} and action = 'file.kyc.url'`)[0]?.n;
    expect(await audited()).toBe(0);
    const refused = await app.inject({ method: 'GET', url: `/v1/files/${id}/url`, headers: auth('designerA', ORG_A) });
    expect(refused.statusCode).toBe(403);
    expect(await audited()).toBe(0);
    const issued = await app.inject({ method: 'GET', url: `/v1/files/${id}/url`, headers: auth('ownerA', ORG_A) });
    expect(issued.statusCode).toBe(200);
    expect(await audited()).toBe(1);
    const [who] = await owner<{ actor_user_id: string }[]>`select actor_user_id from audit_events where target_id = ${id}`;
    expect(who?.actor_user_id).toBe(users['ownerA']);
  });

  it('many at once (10 Dec): each file answered by the same rules, none dropped', async () => {
    const [row] = await owner<{ id: string }[]>`select id from org_files where org_id = ${ORG_A} and kind = 'picture' limit 1`;
    const picture = row?.id ?? '';
    const bytes = new TextEncoder().encode(`%PDF-1.4 identity ${randomUUID()}`);
    const claim = await presignAndPut('ownerA', ORG_A, bytes, { kind: 'kyc', contentType: 'application/pdf', name: 'id.pdf' });
    const kyc = ((await confirm('ownerA', ORG_A, claim)).json().file as { id: string }).id;
    const missing = randomUUID();
    const audited = async () => (await owner<{ n: number }[]>`
      select count(*)::int as n from audit_events where target_id = ${kyc} and action = 'file.kyc.url'`)[0]?.n;
    const ask = (who: string, org: string, ids: unknown) =>
      app.inject({ method: 'POST', url: '/v1/files/urls', headers: auth(who, org), payload: { ids } });

    const r = await ask('designerA', ORG_A, [picture, missing, 'not-a-file', kyc, picture]);
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { urls: Record<string, { url: string; expiresInSeconds: number }>; errors: Record<string, string> };
    expect(Object.keys(body.urls)).toEqual([picture]);
    expect(body.urls[picture]?.expiresInSeconds).toBe(60);
    const got = await fetch(body.urls[picture]?.url ?? 'http://invalid.invalid/');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);
    expect(body.errors).toEqual({
      [missing]: 'file not found',
      'not-a-file': 'file not found',
      [kyc]: 'Identity documents open only for the studio’s owners and admins.',
    });
    expect(await audited()).toBe(0);

    const asOwner = (await ask('ownerA', ORG_A, [kyc, picture])).json() as { urls: Record<string, { reusable: boolean }> };
    expect(Object.keys(asOwner.urls).sort()).toEqual([kyc, picture].sort());
    expect([asOwner.urls[kyc]?.reusable, asOwner.urls[picture]?.reusable]).toEqual([false, true]);
    expect(await audited()).toBe(1);

    const foreign = (await ask('designerB', ORG_B, [picture])).json() as { urls: Record<string, unknown>; errors: Record<string, string> };
    expect(foreign).toEqual({ urls: {}, errors: { [picture]: 'file not found' } });
  });

  it('many at once refuses a request that is not a short list of ids', async () => {
    const ask = (payload: Record<string, unknown>) =>
      app.inject({ method: 'POST', url: '/v1/files/urls', headers: auth('designerA', ORG_A), payload });
    for (const payload of [{}, { ids: [] }, { ids: 'one' }, { ids: [1, 2] }]) {
      const r = await ask(payload);
      expect(r.statusCode, JSON.stringify(payload)).toBe(400);
      expect(r.json().error).toBe('ids must be a list of file ids');
    }
    const tooMany = await ask({ ids: Array.from({ length: 101 }, () => randomUUID()) });
    expect(tooMany.statusCode).toBe(400);
    expect(tooMany.json().error).toBe('ask for up to 100 files at a time; this asked for 101');
  });
});

describe('delete', () => {
  it('keeps the object while another row names it; removes it with the last row; another org gets 404', async () => {
    const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(`shared-${randomUUID()}`)]);
    const claim = await presignAndPut('designerA', ORG_A, bytes, { kind: 'picture', projectId: projectA, contentType: 'image/png', name: 'one.png' });
    const first = (await confirm('designerA', ORG_A, claim)).json().file as { id: string };
    const second = (await confirm('designerA', ORG_A, { ...claim, name: 'two.png' })).json().file as { id: string };
    const key = storageKeyFor(ORG_A, projectA, claim.sha256);

    const foreign = await app.inject({ method: 'DELETE', url: `/v1/files/${first.id}`, headers: auth('designerB', ORG_B) });
    expect(foreign.statusCode).toBe(404);

    expect((await app.inject({ method: 'DELETE', url: `/v1/files/${first.id}`, headers: auth('designerA', ORG_A) })).statusCode).toBe(204);
    expect(await storage.head(key)).not.toBeNull();
    expect((await app.inject({ method: 'DELETE', url: `/v1/files/${second.id}`, headers: auth('designerA', ORG_A) })).statusCode).toBe(204);
    expect(await storage.head(key)).toBeNull();
  });
});
