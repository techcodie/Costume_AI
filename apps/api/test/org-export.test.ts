/**
 * UPDATE 5 · PROMPT 16c — export everything.
 *
 * Pinned:
 *   - owners and admins export; a designer is refused;
 *   - export works on a read-only studio (D14);
 *   - the manifest's row counts EQUAL counts read here first, table by table,
 *     and each tables/<t>.json holds exactly that many rows; every stored
 *     file the studio's rows name is in files/, and one that cannot be read is
 *     named in the manifest, not dropped;
 *   - a credential column never leaves (invitation token hashes);
 *   - the link is mailed and good for 24 hours BY THE SERVER'S CLOCK: moved
 *     past it, the download answers 410, and the next run deletes the zip.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readZip } from '../src/org/zip.js';
import { EXPORT_EXPIRED } from '../src/routes/org-data.js';
import { createS3Storage, ensureBucket } from '../src/storage.js';
import type { Manifest } from '../src/org/jobs.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'f7f7f7f7-f7f7-4f7f-8f7f-f7f7f7f7f7f7';
const OTHER = 'f8f8f8f8-f8f8-4f8f-8f8f-f8f8f8f8f8f8';
const storage = createS3Storage(TEST_STORAGE);

let app: FastifyInstance;
let owner: postgres.Sql;
let clock = Date.now();
const who = { owner: '', designer: '' };
let project = '';
let storedKey = '';
let missingKey = '';
let idFileKey = '';
let lawPictureKey = '';

const as = (k: keyof typeof who, method: 'GET' | 'POST', url: string) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k] })}`, 'x-org-id': ORG },
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Export House'), (${OTHER}, ${OTHER}, 'Somebody Else')`;
  for (const [k, role] of [['owner', 'owner'], ['designer', 'designer']] as const) {
    who[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at) values (${`${k}@export.test`}, ${`Person ${k}`}, now()) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${who[k]}::uuid, ${role})`;
  }
  project = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Exported film') returning id`)[0]?.id ?? '';
  await owner`insert into projects (org_id, title) values (${OTHER}, 'Not ours')`;
  for (const name of ['VESNA', 'DRAGUTIN MILOSAVLJEVIC']) {
    await owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${project}, ${name}, ${name})`;
  }
  // One stored file the studio's rows name, and one whose object is gone.
  const bytes = new TextEncoder().encode('a swatch, stored');
  const sha = 'c'.repeat(64);
  storedKey = `orgs/${ORG}/projects/${project}/${sha}`;
  await storage.put(storedKey, bytes, 'image/png');
  await owner`insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, ${project}, 'picture', ${storedKey}, ${sha}, ${bytes.length}, 'image/png', 'swatch.png', ${who.owner})`;
  const gone = 'd'.repeat(64);
  missingKey = `orgs/${ORG}/projects/${project}/${gone}`;
  await owner`insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, ${project}, 'document', ${missingKey}, ${gone}, 99, 'application/pdf', 'lost.pdf', ${who.owner})`;
  // A student's registration (0191): their identity document is stored, and neither it nor the row may leave.
  const student = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at) values ('student@export.test', 'Person student', now()) returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${student}::uuid, 'designer')`;
  const idSha = 'a'.repeat(64);
  idFileKey = `student-ids/${ORG}/${student}/${idSha}`;
  await storage.put(idFileKey, new TextEncoder().encode('an identity card, stored'), 'image/png');
  await owner`insert into student_registrations (org_id, student_id, institute, course, year_of_study, mentor_id, interests, goals,
      id_file_storage_key, id_file_sha256, id_file_media_type, id_file_byte_size, id_file_name, adult, status, submitted_at)
    values (${ORG}, ${student}::uuid, 'Export Institute', 'Costume design', '2nd', ${who.owner}::uuid, ${['Period costume']}, ${['Build a portfolio']},
      ${idFileKey}, ${idSha}, 'image/png', 24, 'card.png', true, 'pending', now())`;
  // And the studio's class join link (0191): a way in, kept as a hash, which does not leave either.
  await owner`insert into student_join_links (org_id, token_hash, created_by, expires_at) values (${ORG}, ${'b'.repeat(64)}, ${who.owner}, now() + interval '30 days')`;
  // A person's Fashion Law Library papers (0229): a notice they are writing and a picture of their design. Theirs alone.
  const lawSha = 'f'.repeat(64);
  lawPictureKey = `fashion-law/${ORG}/${lawSha}`;
  await storage.put(lawPictureKey, new TextEncoder().encode('a design not yet filed'), 'image/jpeg');
  await owner`insert into law_images (org_id, user_id, sha256, media_type, bytes, width, height) values (${ORG}, ${student}::uuid, ${lawSha}, 'image/jpeg', 22, 10, 10)`;
  await owner`insert into law_drafts (org_id, user_id, kind, body) values (${ORG}, ${student}::uuid, 'letter', ${JSON.stringify({ me: 'Unfiled Studio' })}::text::jsonb)`;
  await owner`insert into invitations (org_id, project_id, email, persona, project_role, token_hash, invited_by, expires_at)
    values (${ORG}, ${project}, 'crew@export.test', 'crew', 'crew', ${'e'.repeat(64)}, ${who.owner}, now() + interval '14 days')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, now: () => clock, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('export everything', () => {
  let exportId = '';
  let manifest: Manifest;
  let files: Map<string, Buffer>;
  const counted = new Map<string, number>();

  it('a designer is refused; an owner of a READ-ONLY studio may export', async () => {
    expect((await as('designer', 'POST', '/v1/org/export')).statusCode).toBe(403);
    // Read-only is a hold since 0192 (a plan that lapses lands on Starter instead): the platform team imposes one.
    await owner`update subscriptions set read_only_imposed_at = now() where org_id = ${ORG}`;
    expect((await app.inject({ method: 'POST', url: '/v1/projects', payload: { title: 'Refused' }, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who.owner })}`, 'x-org-id': ORG } })).statusCode).toBe(402);
    // Counted BEFORE the export collects anything: every table with an org_id, this studio's rows.
    const tables = await owner<{ table_name: string }[]>`
      select c.table_name from information_schema.columns c join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.column_name = 'org_id' order by 1`;
    expect(tables.length).toBeGreaterThan(150);
    for (const { table_name } of tables) {
      const [r] = await owner.unsafe<{ n: string }[]>(`select count(*)::text as n from public."${table_name}" where org_id = $1`, [ORG]);
      counted.set(table_name, Number(r?.n ?? '-1'));
    }
    const r = await as('owner', 'POST', '/v1/org/export');
    expect(r.statusCode, r.body).toBe(202);
    exportId = (r.json() as { id: string }).id;
    expect((await as('owner', 'POST', '/v1/org/export')).statusCode).toBe(409);
  });

  it('is built, stored and mailed: the manifest counts equal the counts read first', async () => {
    await app.orgJobs.runExports();
    const list = (await as('owner', 'GET', '/v1/org/exports')).json() as { exports: { id: string; status: string; linkWorks: boolean; error: string | null }[] };
    expect(list.exports).toHaveLength(1);
    expect(list.exports[0]).toMatchObject({ id: exportId, status: 'ready', linkWorks: true, error: null });
    const d = await as('owner', 'GET', `/v1/org/exports/${exportId}/download`);
    expect(d.statusCode, d.body).toBe(200);
    const res = await fetch((d.json() as { url: string }).url);
    expect(res.ok).toBe(true);
    files = await readZip(Buffer.from(await res.arrayBuffer()));
    manifest = JSON.parse(files.get('manifest.json')?.toString('utf8') ?? '{}') as Manifest;
    expect(manifest.org).toEqual({ id: ORG, name: 'Export House' });
    expect(manifest.tables.length).toBeGreaterThan(150);
    // Every manifest table, against the count read before collection; sessions is left out by name.
    const wrong: string[] = [];
    for (const t of manifest.tables) {
      // The one row that did not exist when counting: this export's own, which it carries in its 'building' state.
      const before = t.name === 'org_exports' ? (counted.get(t.name) ?? -1) + 1 : counted.get(t.name);
      const inFile = (JSON.parse(files.get(t.file)?.toString('utf8') ?? 'null') as unknown[] | null)?.length;
      if (before !== t.rows || inFile !== t.rows) wrong.push(`${t.name}: counted ${String(before)}, manifest ${t.rows}, file ${String(inFile)}`);
    }
    expect(wrong).toEqual([]);
    // No table is missing without a word: each is in the zip or named as left out.
    const named = new Set([...manifest.tables.map((t) => t.name), ...manifest.leftOut.tables]);
    expect([...counted.keys()].filter((t) => !named.has(t))).toEqual([]);
    expect(manifest.leftOut.tables).toContain('sessions');
    expect(manifest.tables.find((t) => t.name === 'characters')?.rows).toBe(2);
    expect(manifest.tables.find((t) => t.name === 'projects')?.rows).toBe(1);
    expect(manifest.tables.map((t) => t.name)).not.toContain('sessions');
    expect(manifest.rowCount).toBe(manifest.tables.reduce((n, t) => n + t.rows, 0));
    // Rows as stored, ids included; and nothing of another studio.
    const projects = JSON.parse(files.get('tables/projects.json')?.toString('utf8') ?? '[]') as { id: string; title: string }[];
    expect(projects).toEqual([expect.objectContaining({ id: project, title: 'Exported film' })]);
  });

  it('carries every stored file it can read and names the one it cannot; no credential leaves', () => {
    expect(manifest.fileCount).toBe(1);
    expect(manifest.fileBytes).toBe(new TextEncoder().encode('a swatch, stored').length);
    expect(files.get(`files/${storedKey.slice(`orgs/${ORG}/`.length)}`)?.toString('utf8')).toBe('a swatch, stored');
    expect(manifest.missingFiles).toEqual([missingKey]);
    const invitations = JSON.parse(files.get('tables/invitations.json')?.toString('utf8') ?? '[]') as Record<string, unknown>[];
    expect(invitations).toHaveLength(1);
    expect(Object.keys(invitations[0] ?? {})).not.toContain('token_hash');
    expect(manifest.leftOut.columns).toContain('invitations.token_hash');
    expect([...files.values()].some((b) => b.toString('utf8').includes('e'.repeat(64)))).toBe(false);
  });

  it('leaves each person’s Fashion Law Library papers and pictures out, and says so', () => {
    expect(counted.get('law_images')).toBe(1);
    expect(counted.get('law_drafts')).toBe(1);
    const lawTables = ['law_drafts', 'law_matters', 'law_answers', 'law_images', 'law_reviews'];
    for (const t of lawTables) {
      expect(manifest.leftOut.tables, t).toContain(t);
      expect(manifest.tables.map((x) => x.name), t).not.toContain(t);
    }
    // (law_articles, the class's list of official sources, is the studio's and goes with it.)
    expect([...files.keys()].filter((k) => k.includes('fashion-law') || lawTables.some((t) => k === `tables/${t}.json`))).toEqual([]);
    expect([...files.values()].some((b) => b.toString('utf8').includes('a design not yet filed'))).toBe(false);
    expect([...files.values()].some((b) => b.toString('utf8').includes('Unfiled Studio'))).toBe(false);
  });

  it('leaves a student’s registration and identity document out, and says so', () => {
    expect(counted.get('student_registrations')).toBe(1);
    expect(manifest.leftOut.tables).toContain('student_registrations');
    expect(counted.get('student_join_links')).toBe(1);
    expect(manifest.leftOut.tables).toContain('student_join_links');
    expect(manifest.tables.map((t) => t.name)).not.toContain('student_join_links');
    expect(manifest.tables.map((t) => t.name)).not.toContain('student_registrations');
    expect([...files.keys()].filter((k) => k.includes('student-ids') || k.includes('student_registrations'))).toEqual([]);
    expect([...files.values()].some((b) => b.toString('utf8').includes('an identity card, stored'))).toBe(false);
    expect([...files.values()].some((b) => b.toString('utf8').includes(idFileKey))).toBe(false);
  });

  it('mails the person who asked, with a link to it', async () => {
    const [m] = await owner<{ to_email: string; text_body: string }[]>`select to_email, text_body from mail_outbox where subject like 'Your export of%'`;
    expect(m?.to_email).toBe('owner@export.test');
    expect(m?.text_body).toContain(`/settings?tab=data&export=${exportId}`);
  });

  it('its link ends after 24 hours by the server’s clock, and the next run deletes the zip', async () => {
    const [row] = await owner<{ storage_key: string }[]>`select storage_key from org_exports where id = ${exportId}::uuid`;
    expect(await storage.head(row?.storage_key ?? '')).not.toBeNull();
    clock += 23 * 3_600_000;
    expect((await as('owner', 'GET', `/v1/org/exports/${exportId}/download`)).statusCode).toBe(200);
    clock += 2 * 3_600_000;
    const late = await as('owner', 'GET', `/v1/org/exports/${exportId}/download`);
    expect(late.statusCode).toBe(410);
    expect(late.json().error).toBe(EXPORT_EXPIRED);
    await app.orgJobs.runExports();
    const [after] = await owner<{ status: string; storage_key: string | null }[]>`select status, storage_key from org_exports where id = ${exportId}::uuid`;
    expect(after).toEqual({ status: 'expired', storage_key: null });
    expect(await storage.head(row?.storage_key ?? '')).toBeNull();
  });
});
