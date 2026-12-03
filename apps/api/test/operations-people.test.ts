/**
 * UPDATE 5 · PROMPT 5 — operations, houses, people, the cart, briefs and
 * transcripts on the server (0122), through /v1/kept.
 *
 * Pinned here:
 *   - each collection round-trips in the screen's shape (rupees as typed,
 *     a file's type and size read from the file, a marker's number as a number);
 *   - an owner's records are its own: another design, house or person cannot
 *     read them or take one over, and another organisation gets 404;
 *   - the shop is each person's own, and two people may save the same piece;
 *   - a marker number is given once per brief; removing a brief removes its
 *     markers; removing a video keeps its transcript;
 *   - every refusal names the item, the field and why;
 *   - importing kept items twice changes nothing the second time.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c5c5c5c5-c5c5-4c5c-8c5c-c5c5c5c5c5c5';
const OTHER = 'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c6c6';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = { project: '', character: '', design: '', design2: '', house: '', talent: '', talent2: '', piece: '', otherTalent: '' };
const storage = createS3Storage(TEST_STORAGE);

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const put = (who: string, path: string, payload: unknown, org = ORG) => app.inject({ method: 'PUT', url: path, headers: h(who, org), payload: payload as Record<string, unknown> });
const get = (who: string, path: string, org = ORG) => app.inject({ method: 'GET', url: path, headers: h(who, org) });
type Kept = Record<string, unknown> & { id: string };
const part = (body: unknown, name: string): Kept[] => ((body as Record<string, Kept[]>)[name] ?? []);
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

async function fileRow(org: string, user: string, kind: string, contentType: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${kind}-${randomUUID()}`);
  const sha = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const key = storageKeyFor(org, 'org', sha);
  await storage.put(key, bytes, contentType);
  return one(owner<{ id: string }[]>`
    insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${org}, ${kind}, ${key}, ${sha}, ${bytes.length}, ${contentType}, ${`${kind}.bin`}, ${user}::uuid) returning id`);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Ops Co')`;
  for (const [who, org] of [['designer', ORG], ['assistant', ORG], ['outsider', OTHER]] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email) values (${`${who}@ops.test`}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const u = users['designer'] ?? '';
  ids.project = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Monsoon Letters') returning id`);
  ids.character = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${ids.project}, 'VESNA', 'VESNA') returning id`);
  const collection = await one(owner<{ id: string }[]>`insert into merchandise_collections (org_id, project_id, name, created_by) values (${ORG}, ${ids.project}, 'Merch', ${u}) returning id`);
  const product = await one(owner<{ id: string }[]>`insert into merchandise_products (org_id, collection_id, product_type, name, pack_size, created_by) values (${ORG}, ${collection}, 'tshirt', 'Tee', 1, ${u}) returning id`);
  ids.design = await one(owner<{ id: string }[]>`insert into merchandise_designs (org_id, product_id, name, created_by) values (${ORG}, ${product}, 'Launch', ${u}) returning id`);
  ids.design2 = await one(owner<{ id: string }[]>`insert into merchandise_designs (org_id, product_id, name, created_by) values (${ORG}, ${product}, 'Encore', ${u}) returning id`);
  ids.house = await one(owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Harbour Films', ${u}) returning id`);
  ids.talent = await one(owner<{ id: string }[]>`insert into talent_profiles (org_id, name, role, created_by) values (${ORG}, 'Ira Sen', 'surface_design', ${u}) returning id`);
  ids.talent2 = await one(owner<{ id: string }[]>`insert into talent_profiles (org_id, name, role, created_by) values (${ORG}, 'Dev Rao', 'surface_design', ${u}) returning id`);
  ids.otherTalent = await one(owner<{ id: string }[]>`insert into talent_profiles (org_id, name, role, created_by) values (${OTHER}, 'Elsewhere', 'surface_design', ${users['outsider'] ?? ''}) returning id`);
  const vendor = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Kalbadevi Trims', ${u}) returning id`);
  ids.piece = await one(owner<{ id: string }[]>`insert into library_items (org_id, library, vendor_id, title, created_by) values (${ORG}, 'vendor_work', ${vendor}, 'Angrakha', ${u}) returning id`);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('paper bills and bank statements', () => {
  it('a bill round-trips in rupees, tagged to a production, a scene and a character, with its file’s type', async () => {
    const file = await fileRow(ORG, users['designer'] ?? '', 'document', 'application/pdf');
    const r = await put('designer', '/v1/kept/paper-bills', { items: { items: [{
      id: 'bill-1', kind: 'purchase', party: 'Kalbadevi Trims', reference: 'KT-118', date: '2026-11-10', amount: '1,250.50',
      category: 'Trims', payMode: 'UPI', paidBy: 'Ravi', note: '', projectId: ids.project, sceneKey: 'p:abc123', characterId: ids.character,
      fileId: file, fileName: 'kt-118.pdf',
    }] } });
    expect(r.statusCode, r.body).toBe(200);
    expect(part(r.json(), 'items')[0]).toMatchObject({ id: 'bill-1', amount: '1250.5', date: '2026-11-10', fileType: 'application/pdf', note: '', characterId: ids.character });
    const [row] = await owner<{ amount_minor: string }[]>`select amount_minor from paper_bills where client_id = 'bill-1'`;
    expect(Number(row?.amount_minor)).toBe(125050);
  });

  it('refuses a character of another organisation, and a statement that asks for more than the last four digits', async () => {
    const [theirs] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere') returning id`;
    const ch = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized) values (${OTHER}, ${theirs?.id ?? ''}, 'DRAGUTIN MILOSAVLJEVIC', 'DRAGUTIN MILOSAVLJEVIC') returning id`);
    expect((await put('designer', '/v1/kept/paper-bills', { items: { items: [{ id: 'bill-x', kind: 'sales', characterId: ch }] } })).json())
      .toEqual({ error: 'bill-x: characterId names a character that is not in this studio' });
    expect((await put('designer', '/v1/kept/bank-statements', { items: { items: [{ id: 'st-1', bank: 'Harbour Bank', last4: '123456' }] } })).json())
      .toEqual({ error: 'st-1: last4 must be the last four digits of the account, and only those' });
    const ok = await put('designer', '/v1/kept/bank-statements', { items: { items: [{ id: 'st-1', bank: 'Harbour Bank', last4: '4321', from: '2026-10-01', to: '2026-10-31' }] } });
    expect(part(ok.json(), 'items')[0]).toMatchObject({ last4: '4321', from: '2026-10-01', to: '2026-10-31', fileId: '', fileType: '' });
  });

  it('another organisation sees none of it', async () => {
    expect(part((await get('outsider', '/v1/kept/paper-bills', OTHER)).json(), 'items')).toEqual([]);
  });
});

describe('records that belong to an owner', () => {
  it('a design’s production details are that design’s alone', async () => {
    const details = { id: ids.design, printType: 'DTG', characterId: '', sceneKey: '', sizes: { S: '', M: '12', L: '8', XL: '', XXL: '' }, unitCost: '450', leadTime: '10 days', notes: '' };
    const r = await put('designer', `/v1/kept/merch-design/${ids.design}`, { details: { items: [details] } });
    expect(r.statusCode, r.body).toBe(200);
    expect(part(r.json(), 'details')[0]).toMatchObject({ id: ids.design, printType: 'DTG', unitCost: '450', sizes: { M: '12', L: '8', S: '' } });
    expect(part((await get('designer', `/v1/kept/merch-design/${ids.design2}`)).json(), 'details')).toEqual([]);
    // The first design's record cannot be taken over through the second design.
    expect((await put('designer', `/v1/kept/merch-design/${ids.design2}`, { details: { items: [{ ...details, notes: 'mine now' }] } })).json())
      .toEqual({ error: `${ids.design} belongs to another design` });
    expect((await get('outsider', `/v1/kept/merch-design/${ids.design}`, OTHER)).statusCode).toBe(404);
  });

  it('a house’s profile keeps an https site and its formats; a plain http site is refused', async () => {
    expect((await put('designer', `/v1/kept/house/${ids.house}`, { profile: { items: [{ id: ids.house, website: 'http://harbour.example' }] } })).json())
      .toEqual({ error: `${ids.house}: website must be an https:// link` });
    const r = await put('designer', `/v1/kept/house/${ids.house}`, { profile: { items: [{ id: ids.house, about: 'Period dramas.', contact: 'Meera Iyer', contactRole: 'Producer', email: 'meera@harbour.example', phone: '', website: 'https://harbour.example', formats: ['Feature film', 'Web series'] }] } });
    expect(part(r.json(), 'profile')[0]).toMatchObject({ about: 'Period dramas.', formats: ['Feature film', 'Web series'], phone: '' });
  });

  it('a person’s documents carry their file’s type and size; notes and charges are theirs alone', async () => {
    const file = await fileRow(ORG, users['designer'] ?? '', 'document', 'application/pdf');
    const r = await put('designer', `/v1/kept/talent/${ids.talent}`, {
      docs: { items: [{ id: 'doc-1', fileId: file, name: 'portfolio.pdf' }] },
      notes: { items: [{ id: ids.talent, body: 'Prefers morning fittings.' }] },
      charges: { items: [{ id: 'ch-1', service: 'Hand embroidery', unit: 'per motif', charge: '₹4,000 each' }] },
    });
    expect(r.statusCode, r.body).toBe(200);
    const d = part(r.json(), 'docs')[0];
    expect(d).toMatchObject({ id: 'doc-1', name: 'portfolio.pdf', type: 'application/pdf' });
    expect(Number(d?.['size'])).toBeGreaterThan(0);
    expect(part(r.json(), 'charges')[0]).toMatchObject({ charge: '₹4,000 each' });
    // Another person's page reads none of it; the same charge id there is that person's own row.
    const other = await put('designer', `/v1/kept/talent/${ids.talent2}`, { charges: { items: [{ id: 'ch-1', service: 'Pleating' }] } });
    expect(part(other.json(), 'charges').map((c) => c['service'])).toEqual(['Pleating']);
    expect(part((await get('designer', `/v1/kept/talent/${ids.talent}`)).json(), 'charges').map((c) => c['service'])).toEqual(['Hand embroidery']);
    expect((await get('designer', `/v1/kept/talent/${ids.otherTalent}`)).statusCode).toBe(404);
  });

  it('removing a person’s document removes its file', async () => {
    const file = await fileRow(ORG, users['designer'] ?? '', 'picture', 'image/png');
    await put('designer', `/v1/kept/talent/${ids.talent}`, { docs: { items: [{ id: 'doc-2', fileId: file, name: 'swatch.png' }] } });
    await put('designer', `/v1/kept/talent/${ids.talent}`, { docs: { items: [], removed: ['doc-2'] } });
    expect((await owner`select id from org_files where id = ${file}::uuid`).length).toBe(0);
  });
});

describe('the shop', () => {
  it('is each person’s own, and two people may save the same piece', async () => {
    const mine = await put('designer', '/v1/kept/shop', {
      saved: { items: [{ id: ids.piece, itemId: ids.piece }] }, cart: { items: [{ id: ids.piece, itemId: ids.piece, quantity: 2.5 }] },
    });
    expect(mine.statusCode, mine.body).toBe(200);
    expect(part(mine.json(), 'cart')[0]).toMatchObject({ itemId: ids.piece, quantity: 2.5 });
    expect(part((await get('assistant', '/v1/kept/shop')).json(), 'saved')).toEqual([]);
    const theirs = await put('assistant', '/v1/kept/shop', { saved: { items: [{ id: ids.piece, itemId: ids.piece }] } });
    expect(part(theirs.json(), 'saved')).toHaveLength(1);
    expect(part((await get('designer', '/v1/kept/shop')).json(), 'saved')).toHaveLength(1);
  });

  it('refuses a quantity of none, and a piece that is not in the catalogue', async () => {
    expect((await put('designer', '/v1/kept/shop', { cart: { items: [{ id: ids.piece, itemId: ids.piece, quantity: 0 }] } })).json())
      .toEqual({ error: `${ids.piece}: quantity must be more than 0 and at most 1000000` });
    const nowhere = randomUUID();
    expect((await put('designer', '/v1/kept/shop', { saved: { items: [{ id: nowhere, itemId: nowhere }] } })).json())
      .toEqual({ error: `${nowhere}: itemId names a catalogue piece that is not in this studio` });
  });
});

describe('image briefs and transcripts', () => {
  it('a brief keeps its markers by number; a number is given once per brief; removing the brief removes them', async () => {
    const r = await put('designer', '/v1/kept/image-briefs', {
      briefs: { items: [{ id: 'b-1', referenceFileId: '', referenceName: '', prompt: 'A kalidar in ivory', size: '2048', highestMarker: 3 }] },
      markers: { items: [{ id: 'm-2', briefId: 'b-1', n: 2, x: 12.5, y: 40, note: 'collar' }, { id: 'm-3', briefId: 'b-1', n: 3, x: 50, y: 50, note: '' }] },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(part(r.json(), 'briefs')[0]).toMatchObject({ highestMarker: 3, size: '2048' });
    expect(part(r.json(), 'markers').map((m) => [m['n'], m['x']])).toEqual([[2, 12.5], [3, 50]]);
    const dup = await put('designer', '/v1/kept/image-briefs', { markers: { items: [{ id: 'm-again', briefId: 'b-1', n: 2, x: 1, y: 1 }] } });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toEqual({ error: 'that marker number is already on this brief; a number is never given twice' });
    const gone = await put('designer', '/v1/kept/image-briefs', { briefs: { items: [], removed: ['b-1'] } });
    expect(part(gone.json(), 'markers')).toEqual([]);
  });

  it('a transcript outlives its video, and goes with its lines', async () => {
    const r = await put('designer', '/v1/kept/transcription', {
      videos: { items: [{ id: 'v-1', title: 'Fitting talk', url: 'https://youtu.be/AbCdEfGhIjK', fileId: '' }] },
      transcripts: { items: [{ id: 't-1', videoId: 'v-1', title: 'Fitting talk', folder: 'Transcripts' }] },
      lines: { items: [{ id: 'l-1', transcriptId: 't-1', at: '0:42', text: 'Pin the hem first.' }] },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((await put('designer', '/v1/kept/transcription', { lines: { items: [{ id: 'l-2', transcriptId: 't-1', at: '42', text: 'x' }] } })).json())
      .toEqual({ error: 'l-2: at must be a time as the player shows it, like 0:42 or 1:02:09' });
    const kept = await put('designer', '/v1/kept/transcription', { videos: { items: [], removed: ['v-1'] } });
    expect(part(kept.json(), 'transcripts')[0]).toMatchObject({ id: 't-1', videoId: '' });
    expect(part(kept.json(), 'lines')).toHaveLength(1);
    const gone = await put('designer', '/v1/kept/transcription', { transcripts: { items: [], removed: ['t-1'] } });
    expect(part(gone.json(), 'lines')).toEqual([]);
  });

  // Audio transcriptions: an uploaded recording is a transcript's media as a video is; its type comes back so the page can tell them apart.
  it('an uploaded recording is a transcript’s media, read back as audio; a picture is refused', async () => {
    const audio = await fileRow(ORG, users['designer'] ?? '', 'audio', 'audio/mpeg');
    const r = await put('designer', '/v1/kept/transcription', {
      videos: { items: [{ id: 'v-audio', title: 'Fitting call', url: '', fileId: audio }] },
      transcripts: { items: [{ id: 't-audio', videoId: 'v-audio', title: 'Fitting call', folder: 'Transcripts' }] },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(part(r.json(), 'videos').find((v) => v.id === 'v-audio')).toMatchObject({ fileId: audio, fileType: 'audio/mpeg' });
    expect(await owner`select file_id from transcript_videos where client_id = 'v-audio'`).toEqual([{ file_id: audio }]);
    const picture = await fileRow(ORG, users['designer'] ?? '', 'picture', 'image/png');
    const refused = await put('designer', '/v1/kept/transcription', { videos: { items: [{ id: 'v-pic', title: 'Still', url: '', fileId: picture }] } });
    expect(refused.statusCode).toBe(400);
    expect(await owner`select id from transcript_videos where client_id = 'v-pic'`).toEqual([]);
  });
});

describe('importing what a browser kept', () => {
  it('a person’s charges import under the person they name; the second import changes nothing', async () => {
    const post = (items: unknown[]) => app.inject({ method: 'POST', url: '/v1/imports/talent-charges', headers: h('designer'), payload: { items } });
    const items = [{ id: 'imp-ch', talentId: ids.talent2, service: 'Dyeing', unit: 'per metre', charge: '₹90' }];
    expect((await post(items)).json()).toEqual({ imported: 1, alreadyThere: 0, refused: [] });
    expect((await post(items)).json()).toEqual({ imported: 0, alreadyThere: 1, refused: [] });
    expect((await post([{ id: 'imp-ch2', talentId: ids.otherTalent, service: 'x' }])).json())
      .toEqual({ imported: 0, alreadyThere: 0, refused: [{ clientId: 'imp-ch2', reason: 'talentId names a person that is not in this studio' }] });
  });

  it('a shop cart imports as the importing person’s own', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/imports/shop-cart', headers: h('assistant'), payload: { items: [{ id: ids.piece, itemId: ids.piece, quantity: 1 }] } });
    expect(r.json()).toEqual({ imported: 1, alreadyThere: 0, refused: [] });
    expect(part((await get('assistant', '/v1/kept/shop')).json(), 'cart')).toHaveLength(1);
  });
});
