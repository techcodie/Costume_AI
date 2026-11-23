/**
 * UPDATE 5 · PROMPT 10c — a picture drawn from an Image workspace brief.
 *
 * Pinned here, with IMAGE_PROVIDER=fake (real PNG bytes at the size asked for,
 * priced through the same function as the real call):
 *   - a brief with a reference sends the marked picture and the brief's own
 *     words — its prompt and each marker's note by number, after the sentence
 *     saying the circles are marks — and the picture is kept as an org file
 *     with a generation row, its cost, and a receipt in the spend ledger;
 *   - 1024 and 2048 are drawn at that size; 512 is drawn at 1024 and halved,
 *     so the kept file is truly 512 × 512;
 *   - 4096 is refused with its sentence, and nothing is spent;
 *   - a brief with nothing to draw, a missing or broken marked picture, and
 *     another studio's brief are each refused;
 *   - the list counts this month's generations, exactly one more each time;
 *   - a generation outlives its brief, and its picture cannot be deleted from
 *     under it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { pngSize } from '../src/images/png.js';
import { swatchPng } from '../src/images/swatch.js';
import { IMAGE_WORKSPACE_NOT_SET_UP, MARKS_ARE_NOT_COSTUME } from '../src/routes/image-generations.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1';
const OTHER = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const storage = createS3Storage(TEST_STORAGE);
const previousProvider = process.env['IMAGE_PROVIDER'];

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const generate = (brief: string, payload: unknown, who = 'designer', org = ORG) => app.inject({
  method: 'POST', url: `/v1/image-briefs/${encodeURIComponent(brief)}/generate`, headers: h(who, org), payload: payload as Record<string, unknown>,
});
const marked = (): string => (swatchPng('#123456', 64) ?? Buffer.alloc(0)).toString('base64');
const imageSpend = async (): Promise<number> => {
  const [row] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'image'`;
  return row?.n ?? 0;
};
const setSize = async (size: string) => { await owner`update image_briefs set size = ${size} where org_id = ${ORG} and client_id = 'brief-ref'`; };

interface Generated { generation: { id: string; fileId: string; size: string; model: string; modelLabel: string; prompt: string; costUsd: number | null }; generatedThisMonth: number; notice: string | null }

/** The kept picture's size, read back from storage by the file row. */
async function keptSize(fileId: string): Promise<{ width: number; height: number } | null> {
  const [f] = await owner<{ storage_key: string; content_type: string }[]>`select storage_key, content_type from org_files where id = ${fileId}::uuid`;
  if (f === undefined) return null;
  expect(f.content_type).toBe('image/png');
  return pngSize(await storage.get(f.storage_key));
}

beforeAll(async () => {
  process.env['IMAGE_PROVIDER'] = 'fake';
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Pictures Co')`;
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@pictures.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const by = users['designer'] ?? '';
  const sha = 'b'.repeat(64);
  const [ref] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'reference.png', ${by}) returning id`;
  const [brief] = await owner<{ id: string }[]>`insert into image_briefs (org_id, client_id, reference_file_id, reference_name, prompt, size, highest_marker, created_by)
    values (${ORG}, 'brief-ref', ${ref?.id ?? ''}, 'reference.png', 'An ivory bandhgala coat', '1024', 2, ${by}) returning id`;
  await owner`insert into image_brief_markers (org_id, client_id, brief_id, n, x, y, note, created_by) values
    (${ORG}, 'm-2', ${brief?.id ?? ''}, 2, 50, 50, 'Shorter hem', ${by}),
    (${ORG}, 'm-1', ${brief?.id ?? ''}, 1, 10, 10, 'Gold collar', ${by})`;
  await owner`insert into image_briefs (org_id, client_id, prompt, size, created_by) values (${ORG}, 'brief-words', 'A black achkan', '1024', ${by})`;
  await owner`insert into image_briefs (org_id, client_id, size, created_by) values (${ORG}, 'brief-empty', '1024', ${by})`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
  if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
  else process.env['IMAGE_PROVIDER'] = previousProvider;
});

describe('drawing a brief', () => {
  it('sends the marked picture with the brief’s own words, keeps the picture, and records what it cost', async () => {
    const before = await imageSpend();
    const r = await generate('brief-ref', { marked: marked() });
    expect(r.statusCode, r.body).toBe(201);
    const body = r.json() as Generated;
    expect(body.generation.prompt).toBe(`${MARKS_ARE_NOT_COSTUME} An ivory bandhgala coat [Marker 1: Gold collar] [Marker 2: Shorter hem]`);
    expect(body.generation).toMatchObject({ size: '1024', model: 'fake-image', modelLabel: 'the FAKE image provider (no model ran)' });
    expect(body.generation.costUsd).toBeGreaterThan(0);
    expect(await keptSize(body.generation.fileId)).toEqual({ width: 1024, height: 1024 });
    const [row] = await owner<{ brief_id: string | null; cost_usd: string | null; size: string }[]>`
      select brief_id, cost_usd, size from image_generations where id = ${body.generation.id}::uuid`;
    expect(row?.size).toBe('1024');
    expect(Number(row?.cost_usd)).toBeCloseTo(body.generation.costUsd ?? -1, 8);
    expect(await imageSpend()).toBe(before + 1);
  });

  it('draws 2048 at 2048, and 512 at 1024 halved — the kept file truly 512', async () => {
    await setSize('2048');
    const big = (await generate('brief-ref', { marked: marked() })).json() as Generated;
    expect(big.generation.size).toBe('2048');
    expect(await keptSize(big.generation.fileId)).toEqual({ width: 2048, height: 2048 });
    await setSize('512');
    const small = (await generate('brief-ref', { marked: marked() })).json() as Generated;
    expect(small.generation.size).toBe('512');
    expect(small.notice).toBeNull();
    expect(await keptSize(small.generation.fileId)).toEqual({ width: 512, height: 512 });
    await setSize('1024');
  });

  it('REFUSES 4096, with its sentence, and spends nothing', async () => {
    await setSize('4096');
    const before = await imageSpend();
    const r = await generate('brief-ref', { marked: marked() });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'size_not_offered', message: '4096 px · 4K is not offered by the image service yet. Choose 2048 px or smaller.' });
    expect(await imageSpend()).toBe(before);
    await setSize('1024');
  });

  it('a brief with no reference is drawn from its words alone', async () => {
    const r = await generate('brief-words', {});
    expect(r.statusCode, r.body).toBe(201);
    expect((r.json() as Generated).generation.prompt).toBe('A black achkan');
  });

  it('refuses a brief with nothing to draw, a missing or broken marked picture, and another studio’s brief', async () => {
    expect((await generate('brief-empty', {})).json()).toMatchObject({ error: 'nothing_to_draw' });
    expect((await generate('brief-ref', {})).json()).toMatchObject({ error: 'marked_picture_missing' });
    expect((await generate('brief-ref', { marked: Buffer.from('not a picture').toString('base64') })).json()).toMatchObject({ error: 'marked_picture_invalid' });
    expect((await generate('brief-ref', { marked: marked() }, 'outsider', OTHER)).statusCode).toBe(404);
  });

  it('says in a person’s words that image generation is not set up when no service is configured, and spends nothing', async () => {
    // Before the deploy, 23 November 2026: this answered with the operator's sentence ("Set IMAGE_API_KEY …").
    const vars = ['IMAGE_PROVIDER', 'IMAGE_API_KEY', 'OPENAI_API_KEY'] as const;
    const saved = Object.fromEntries(vars.map((k) => [k, process.env[k]]));
    for (const k of vars) delete process.env[k];
    try {
      const before = await imageSpend();
      const r = await generate('brief-words', {});
      expect(r.statusCode).toBe(503);
      const body = r.json() as { error: string; message: string };
      expect(body).toEqual({ error: 'image_provider_unavailable', message: IMAGE_WORKSPACE_NOT_SET_UP });
      expect(body.message).not.toMatch(/API_KEY|IMAGE_PROVIDER|\.env/);
      expect(await imageSpend()).toBe(before);
    } finally {
      for (const k of vars) {
        const was = saved[k];
        if (was === undefined) delete process.env[k];
        else process.env[k] = was;
      }
    }
  });
});

describe('the generated pictures', () => {
  it('are listed newest first, and this month’s count rises by exactly one a picture', async () => {
    const list = async () => (await app.inject({ method: 'GET', url: '/v1/image-generations', headers: h('designer') })).json() as {
      generations: { id: string; briefId: string | null; size: string }[]; generatedThisMonth: number; total: number;
    };
    const before = await list();
    expect(before.generations.length).toBe(before.total);
    expect(before.generatedThisMonth).toBe(before.total);
    const made = (await generate('brief-words', {})).json() as Generated;
    const after = await list();
    expect(after.generatedThisMonth).toBe(before.generatedThisMonth + 1);
    expect(after.generations[0]).toMatchObject({ id: made.generation.id, briefId: 'brief-words', size: '1024' });
    expect(made.generatedThisMonth).toBe(after.generatedThisMonth);
  });

  it('outlive their brief, still counted, and their picture cannot be deleted from under them', async () => {
    const made = (await generate('brief-words', {})).json() as Generated;
    await owner`delete from image_briefs where org_id = ${ORG} and client_id = 'brief-words'`;
    const [row] = await owner<{ brief_id: string | null }[]>`select brief_id from image_generations where id = ${made.generation.id}::uuid`;
    expect(row).toEqual({ brief_id: null });
    const del = await app.inject({ method: 'DELETE', url: `/v1/files/${made.generation.fileId}`, headers: h('designer') });
    expect(del.statusCode).toBe(409);
  });
});
