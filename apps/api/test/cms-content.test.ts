/**
 * SIR'S CMS, OUR CONTENT (0167; routes/cms-content.ts).
 *
 * Pinned:
 *   - an image is stored under the key its own bytes give (`cms/<sha256>`),
 *     once however often it is uploaded, and something that only claims to be
 *     a picture is refused;
 *   - a design is uploaded, published, and only then seen by a user of
 *     another studio; a free one downloads its file and the download is
 *     COUNTED (his Downloads column is a count of downloads); a paid one is
 *     refused with the sentence that says buying is not open;
 *   - merchandise under ₹2,000 is refused with his sentence, at the API and in
 *     the database; Live merchandise is the users' catalogue and `sold` is 0
 *     until an order says otherwise;
 *   - a component a user saves is counted in his Saves column, and unsaving
 *     takes the count back;
 *   - a size chart is made, edited cell by cell, renamed, and its last copy
 *     cannot be deleted; users read the same chart;
 *   - his 22 measurement definitions are there, and a Draft one is not in the
 *     users' guide;
 *   - his card editor saves a style (and the record's own fields) in one act
 *     with one audit row; users' cards carry the style;
 *   - every write leaves exactly one audit row; the sidebar's counts equal
 *     counts read here; the top bar's search finds a design;
 *   - an admin whose role lacks Content is refused.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const STUDIO = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
const who: Record<'boss' | 'analyst' | 'designer', { id: string; org: string }> = {
  boss: { id: '', org: HOME }, analyst: { id: '', org: HOME }, designer: { id: '', org: STUDIO },
};
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org }, remoteAddress: '203.0.113.9',
  ...(payload === undefined ? {} : { payload }),
});
const n = async (q: Promise<{ n: string }[]>): Promise<number> => Number((await q)[0]?.n ?? '-1');
const audits = async (): Promise<number> => n(owner<{ n: string }[]>`select count(*)::text as n from admin_audit`);
const lastAudit = async (): Promise<{ action: string; target_kind: string; target_id: string; reason: string | null; ip: string | null }> =>
  (await owner<{ action: string; target_kind: string; target_id: string; reason: string | null; ip: string | null }[]>`
    select action, target_kind, target_id, reason, host(ip) as ip from admin_audit order by created_at desc, id desc limit 1`)[0]
  ?? { action: '', target_kind: '', target_id: '', reason: null, ip: null };

/** A real PNG: the 8-byte signature and an IHDR chunk, enough for anything that reads its first bytes. */
function png(seed: number): Buffer {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('0000000d49484452000000010000000108060000001f15c489', 'hex'), Buffer.from([seed])]);
}
const dataUrl = (b: Buffer, type = 'image/png'): string => `data:${type};base64,${b.toString('base64')}`;

interface Design { id: string; ref: string; title: string; price: number; status: string; img: string | null; imgUrl: string | null; dl: number; author: string;
  card: Record<string, unknown> | null }

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Saffron Lane Studio')`;
  for (const [k, admin] of [['boss', true], ['analyst', true], ['designer', false]] as const) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@content.test`}, ${`Person ${k}`}, ${admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, 'owner')`;
  }
  await owner`update users set admin_role = 'analyst' where id = ${who.analyst.id}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

let picture = '';

describe('images', () => {
  it('stores the bytes under the key they give, once, and records them with one audit row', async () => {
    const before = await audits();
    const bytes = png(1);
    const r = await as('boss', 'POST', '/v1/admin/cms/images', { dataUrl: dataUrl(bytes), purpose: 'design' });
    expect(r.statusCode).toBe(201);
    const body = r.json() as { sha: string; key: string; url: string };
    expect(body.key).toBe(`cms/${body.sha}`);
    expect(body.url).toContain(body.sha);
    expect(Buffer.from(await createS3Storage(TEST_STORAGE).get(body.key)).equals(bytes)).toBe(true);
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'image.upload', target_kind: 'storage', target_id: body.key, reason: null, ip: '203.0.113.9' });
    // The same picture again: the same key, no second row, no second audit.
    const again = await as('boss', 'POST', '/v1/admin/cms/images', { dataUrl: dataUrl(bytes), purpose: 'design' });
    expect(again.statusCode).toBe(200);
    expect((again.json() as { sha: string }).sha).toBe(body.sha);
    expect(await n(owner<{ n: string }[]>`select count(*)::text as n from cms_images where sha256 = ${body.sha}`)).toBe(1);
    expect(await audits()).toBe(before + 1);
    picture = body.sha;
  });

  it('refuses bytes that only claim to be a picture, and an image with no purpose', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/images', { dataUrl: dataUrl(Buffer.from('<svg onload=alert(1)>'), 'image/png'), purpose: 'design' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Upload a JPG, PNG or WebP image.' });
    expect((await as('boss', 'POST', '/v1/admin/cms/images', { dataUrl: dataUrl(png(2)) })).json()).toEqual({ error: 'Say what the image is for.' });
  });

  it('an item cannot name an image the server never stored', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Ghost', cat: 'Pattern', price: 0, status: 'Draft', image: 'f'.repeat(64) });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'That image was not uploaded. Choose it again.' });
    expect((await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Ghost', cat: 'Pattern', price: 0, status: 'Draft', image: 'cms/../orgs/x' })).statusCode).toBe(400);
  });
});

describe('the Design Studio library', () => {
  let free = '', paid = '';
  const library = async (): Promise<Design[]> => ((await as('designer', 'GET', '/v1/design-library')).json() as { designs: Design[] }).designs;
  const admin = async (): Promise<Design[]> => ((await as('boss', 'GET', '/v1/admin/cms/designs')).json() as { rows: Design[] }).rows;

  it('an uploaded design is a Draft the users do not see; its author is the admin; one audit row', async () => {
    const before = await audits();
    const r = await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Court lehenga', cat: 'Pattern', price: 0, status: 'Draft', image: picture });
    expect(r.statusCode).toBe(201);
    free = (r.json() as { id: string }).id;
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'design.upload', target_kind: 'design', target_id: free });
    const row = (await admin()).find((d) => d.id === free);
    expect(row).toMatchObject({ title: 'Court lehenga', status: 'Draft', dl: 0, author: 'Person boss', img: picture });
    expect(row?.ref).toMatch(/^DS-\d+$/);
    expect(await library()).toEqual([]);
  });

  it('refuses a design with no title, in his words', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/designs', { title: '  ', cat: 'Pattern', price: 0, status: 'Draft' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Add a title' });
  });

  it('published, the user sees it, with its picture', async () => {
    const before = await audits();
    const r = await as('boss', 'POST', '/v1/admin/cms/designs/status', { ids: [free], status: 'Published' });
    expect(r.json()).toEqual({ moved: 1 });
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'design.publish', target_id: free });
    const seen = await library();
    expect(seen.map((d) => d.id)).toEqual([free]);
    expect(seen[0]?.imgUrl).toContain(picture);
  });

  it('a free design downloads its file, and the download is counted where the admin and the user read it', async () => {
    const r = await as('designer', 'GET', `/v1/design-library/${free}/file`);
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('image/png');
    expect(r.headers['content-disposition']).toBe('attachment; filename="court-lehenga.png"');
    expect(Buffer.from(r.rawPayload).equals(png(1))).toBe(true);
    const counted = await n(owner<{ n: string }[]>`select count(*)::text as n from cms_content_events where kind = 'design_download' and design_id = ${free}`);
    expect(counted).toBe(1);
    expect((await admin()).find((d) => d.id === free)?.dl).toBe(counted);
    expect((await library()).find((d) => d.id === free)?.dl).toBe(counted);
  });

  it('a paid design is not downloaded: buying online is not open, and nothing is counted', async () => {
    paid = ((await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Greatcoat', cat: 'Tech pack', price: 4500, status: 'Published', image: picture })).json() as { id: string }).id;
    const r = await as('designer', 'GET', `/v1/design-library/${paid}/file`);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'This design is paid. Buying online is not open yet.' });
    expect(await n(owner<{ n: string }[]>`select count(*)::text as n from cms_content_events where design_id = ${paid}`)).toBe(0);
  });

  it('a draft cannot be downloaded by guessing its id', async () => {
    await as('boss', 'POST', '/v1/admin/cms/designs/status', { ids: [paid], status: 'Draft' });
    expect((await as('designer', 'GET', `/v1/design-library/${paid}/file`)).statusCode).toBe(404);
  });

  it('his bulk Move to draft moves every ticked design with one audit row', async () => {
    await as('boss', 'POST', '/v1/admin/cms/designs/status', { ids: [paid], status: 'Published' });
    const before = await audits();
    expect((await as('boss', 'POST', '/v1/admin/cms/designs/status', { ids: [free, paid], status: 'Draft' })).json()).toEqual({ moved: 2 });
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'design.unpublish', target_id: '2 designs' });
    expect(await library()).toEqual([]);
  });

  it('edits keep the picture when none is sent; delete removes it and is audited', async () => {
    await as('boss', 'PUT', `/v1/admin/cms/designs/${free}`, { title: 'Court lehenga II', cat: 'Pattern', price: 0, status: 'Published' });
    expect((await admin()).find((d) => d.id === free)).toMatchObject({ title: 'Court lehenga II', img: picture, status: 'Published' });
    const before = await audits();
    expect((await as('boss', 'DELETE', `/v1/admin/cms/designs/${paid}`)).statusCode).toBe(200);
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'design.delete', target_id: paid });
    expect((await admin()).map((d) => d.id)).toEqual([free]);
  });
});

describe('Movie Merchandise', () => {
  it('refuses a price under ₹2,000 with his sentence — and so does the database', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/merch', { name: 'Film poster', type: 'Poster', price: 1999, moq: 25, stock: 50, tpl: 'Flat mockup', status: 'Live' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Merchandise prices start at ₹2,000' });
    await expect(owner`insert into cms_merch_products (name, product_type, price_rupees, moq, template) values ('x', 'Mug', 1999, 1, 'Flat mockup')`)
      .rejects.toMatchObject({ constraint_name: 'cms_merch_products_price_floor' });
  });

  it('Live merchandise is the users’ catalogue; a Draft is not; sold stays 0 until an order says otherwise', async () => {
    const live = ((await as('boss', 'POST', '/v1/admin/cms/merch', { name: 'Film hoodie', type: 'Hoodie', price: 2100, moq: 25, stock: 50, tpl: 'Fabric.js canvas', status: 'Live' })).json() as { id: string }).id;
    await as('boss', 'POST', '/v1/admin/cms/merch', { name: 'Film cap', type: 'Cap', price: 2400, moq: 10, stock: 0, tpl: '3D mockup', status: 'Draft' });
    const seen = ((await as('designer', 'GET', '/v1/merch-catalogue')).json() as { products: { id: string; name: string; price: number; moq: number }[] }).products;
    expect(seen.map((p) => [p.name, p.price, p.moq])).toEqual([['Film hoodie', 2100, 25]]);
    const rows = ((await as('boss', 'GET', '/v1/admin/cms/merch')).json() as { rows: { id: string; sold: number; status: string }[] }).rows;
    expect(rows.find((m) => m.id === live)).toMatchObject({ sold: 0, status: 'Live' });
    const before = await audits();
    expect((await as('boss', 'POST', '/v1/admin/cms/merch/status', { ids: [live], status: 'Draft' })).json()).toEqual({ moved: 1 });
    expect(await audits()).toBe(before + 1);
    expect(((await as('designer', 'GET', '/v1/merch-catalogue')).json() as { products: unknown[] }).products).toEqual([]);
  });
});

describe('Components', () => {
  let comp = '';
  it('a published component is shown under its group, and a user’s save is counted in his Saves column', async () => {
    comp = ((await as('boss', 'POST', '/v1/admin/cms/components', { name: 'Angarkha', cat: 'Garments', era: 'Mughal', region: 'Lucknow', status: 'Published' })).json() as { id: string }).id;
    await as('boss', 'POST', '/v1/admin/cms/components', { name: 'Zardozi', cat: 'Embroideries', era: 'Mughal', region: '', status: 'Published' });
    await as('boss', 'POST', '/v1/admin/cms/components', { name: 'Achkan', cat: 'Garments', era: 'Colonial', status: 'Draft' });
    const garments = ((await as('designer', 'GET', '/v1/platform-components?group=garments')).json() as { components: { id: string; name: string; saved: boolean; saves: number }[] }).components;
    expect(garments.map((c) => c.name)).toEqual(['Angarkha']);
    const saved = await as('designer', 'PUT', `/v1/platform-components/${comp}/save`, { saved: true });
    expect(saved.json()).toEqual({ saved: true, saves: 1 });
    // Saving twice is one save.
    expect((await as('designer', 'PUT', `/v1/platform-components/${comp}/save`, { saved: true })).json()).toEqual({ saved: true, saves: 1 });
    const adminRow = ((await as('boss', 'GET', '/v1/admin/cms/components')).json() as { rows: { id: string; saves: number; region: string | null }[] }).rows;
    expect(adminRow.find((c) => c.id === comp)?.saves).toBe(1);
    expect(adminRow.find((c) => c.region === null)).toBeDefined();
    expect((await as('designer', 'PUT', `/v1/platform-components/${comp}/save`, { saved: false })).json()).toEqual({ saved: false, saves: 0 });
  });
});

describe('Size Universe', () => {
  let chart = '';
  const charts = async (): Promise<{ id: string; name: string; unit: string; note: string; cols: string[]; rows: (string | number | null)[][] }[]> =>
    ((await as('boss', 'GET', '/v1/admin/cms/size-charts')).json() as { charts: { id: string; name: string; unit: string; note: string; cols: string[]; rows: (string | number | null)[][] }[] }).charts;

  it('a new chart starts with one size whose cells are empty, never a made-up 0', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/size-charts', { name: 'Men’s tops', unit: 'cm', columns: 'Chest, Waist, Hip' });
    expect(r.statusCode).toBe(201);
    chart = (r.json() as { id: string }).id;
    expect((await charts()).find((c) => c.id === chart)).toMatchObject({ cols: ['Size', 'Chest', 'Waist', 'Hip'], rows: [['S', null, null, null]] });
    expect((await as('boss', 'POST', '/v1/admin/cms/size-charts', { name: 'men’s TOPS', unit: 'cm', columns: 'Chest' })).json()).toEqual({ error: 'Give it a new name' });
  });

  it('an edit persists whole: cells, a new column, a size, the note and the unit; users read the same chart', async () => {
    const before = await audits();
    const r = await as('boss', 'PUT', `/v1/admin/cms/size-charts/${chart}`, {
      name: 'Men’s tops', unit: 'in', note: 'Measure over light clothing.', cols: ['Size', 'Chest', 'Waist', 'Hip', 'Sleeve'],
      rows: [['S', 36, 30, 37, null], ['M', 38.5, 32, 39, 24]],
    });
    expect(r.json()).toEqual({ saved: true });
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'size_chart.edit', target_id: chart });
    const seen = ((await as('designer', 'GET', '/v1/standard-size-charts')).json() as { charts: { id: string; unit: string; note: string; rows: unknown[] }[] }).charts;
    expect(seen.find((c) => c.id === chart)).toMatchObject({ unit: 'in', note: 'Measure over light clothing.', rows: [['S', 36, 30, 37, null], ['M', 38.5, 32, 39, 24]] });
  });

  it('refuses a cell that is words and a size named twice, with one sentence', async () => {
    for (const rows of [[['S', 'big', 30, 37, null]], [['S', 36, 30, 37, null], ['s', 38, 32, 39, 24]]]) {
      const r = await as('boss', 'PUT', `/v1/admin/cms/size-charts/${chart}`, { name: 'Men’s tops', unit: 'in', note: '', cols: ['Size', 'Chest', 'Waist', 'Hip', 'Sleeve'], rows });
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ error: 'Every column and size needs its own name, and every cell a number from 0 to 999 or nothing.' });
    }
  });

  it('renamed, then the last chart is kept: his "Keep at least one chart"', async () => {
    const c = (await charts()).find((x) => x.id === chart);
    await as('boss', 'PUT', `/v1/admin/cms/size-charts/${chart}`, { name: 'Tops', unit: c?.unit, note: c?.note, cols: c?.cols, rows: c?.rows });
    expect(await lastAudit()).toMatchObject({ action: 'size_chart.rename' });
    const r = await as('boss', 'DELETE', `/v1/admin/cms/size-charts/${chart}`);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Keep at least one chart' });
    const second = ((await as('boss', 'POST', '/v1/admin/cms/size-charts', { name: 'Kidswear', unit: 'cm', columns: 'Chest, Height' })).json() as { id: string }).id;
    expect((await as('boss', 'DELETE', `/v1/admin/cms/size-charts/${second}`)).statusCode).toBe(200);
    expect((await charts()).map((x) => x.name)).toEqual(['Tops']);
  });
});

describe('the Measurements library', () => {
  it('his 22 are there; a Draft one is not in the users’ guide; a name twice is refused', async () => {
    const rows = ((await as('boss', 'GET', '/v1/admin/cms/measurements')).json() as { rows: { id: string; name: string; req: boolean; status: string }[] }).rows;
    expect(rows).toHaveLength(22);
    expect(rows.filter((m) => m.req)).toHaveLength(10);
    const before = await audits();
    const r = await as('boss', 'POST', '/v1/admin/cms/measurements', { name: 'Back length', group: 'Upper body', unit: 'cm', status: 'Draft', req: false, how: 'From the nape to the waist.' });
    expect(r.statusCode).toBe(201);
    expect(await audits()).toBe(before + 1);
    const guide = ((await as('designer', 'GET', '/v1/measure-guide')).json() as { measurements: { name: string; group: string }[] }).measurements;
    expect(guide).toHaveLength(22);
    expect(guide.map((m) => m.name)).not.toContain('Back length');
    expect(guide[0]?.group).toBe('Upper body');
    expect(guide[guide.length - 1]?.name).toBe('Foot length');
    expect((await as('boss', 'POST', '/v1/admin/cms/measurements', { name: 'waist', group: 'Upper body', unit: 'cm', status: 'Draft', req: false, how: '' })).json())
      .toEqual({ error: 'There is already a measurement called waist.' });
  });
});

describe('his card editor', () => {
  it('saves the style and the record’s fields in one act and one audit row; users’ cards carry the style', async () => {
    const id = ((await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Period gown', cat: '3D design', price: 0, status: 'Published' })).json() as { id: string }).id;
    const style = { sub: 'For the ballroom scenes', tag: 'New', badge: '', btn: 'Download', icon: 'star', accent: '#d98a1d', auto: true, hover: '#d98a1d',
      bg: '#ffffff', rad: 20, img: picture, sB: true, sP: true, sM: false, sT: true, sD: false, sBtn: true, desc: '' };
    const before = await audits();
    const r = await as('boss', 'PUT', `/v1/admin/cms/cards/ds/${id}`, { style, details: { title: 'Period gown I', cat: '3D design', price: 0, status: 'Published' } });
    expect(r.json()).toEqual({ saved: true });
    expect(await audits()).toBe(before + 1);
    expect(await lastAudit()).toMatchObject({ action: 'design.card.edit', target_kind: 'design', target_id: id });
    const seen = ((await as('designer', 'GET', '/v1/design-library')).json() as { designs: (Design & { cardImgUrl: string | null })[] }).designs.find((d) => d.id === id);
    expect(seen).toMatchObject({ title: 'Period gown I', card: style });
    expect(seen?.cardImgUrl).toContain(picture);
  });

  it('refuses a style his editor cannot make, and merchandise details under ₹2,000', async () => {
    const id = ((await as('boss', 'GET', '/v1/admin/cms/designs')).json() as { rows: Design[] }).rows[0]?.id ?? '';
    expect((await as('boss', 'PUT', `/v1/admin/cms/cards/ds/${id}`, { style: { glow: 'neon' } })).json()).toEqual({ error: 'That card style cannot be kept.' });
    const m = ((await as('boss', 'GET', '/v1/admin/cms/merch')).json() as { rows: { id: string }[] }).rows[0]?.id ?? '';
    const r = await as('boss', 'PUT', `/v1/admin/cms/cards/merch/${m}`, { style: {}, details: { name: 'Film hoodie', type: 'Hoodie', price: 500, moq: 25, stock: 50, tpl: 'Fabric.js canvas', status: 'Live' } });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Merchandise prices start at ₹2,000' });
  });

  it('another group’s kind keeps its style here and its record on its own page', async () => {
    expect((await as('boss', 'PUT', '/v1/admin/cms/cards/shop/sp-42', { style: { accent: '#3b7bdc' } })).json()).toEqual({ saved: true });
    expect(((await as('boss', 'GET', '/v1/admin/cms/cards/shop')).json() as { styles: Record<string, unknown> }).styles['sp-42']).toMatchObject({ accent: '#3b7bdc' });
    expect((await as('boss', 'PUT', '/v1/admin/cms/cards/shop/sp-42', { style: {}, details: { name: 'x' } })).json()).toEqual({ error: 'This card\'s details are saved on its own page.' });
  });
});

describe('his sidebar, his search, his roles', () => {
  it('the counts equal counts read here', async () => {
    const want = {
      designstudio: await n(owner<{ n: string }[]>`select count(*)::text as n from cms_designs`),
      merch: await n(owner<{ n: string }[]>`select count(*)::text as n from cms_merch_products`),
      components: await n(owner<{ n: string }[]>`select count(*)::text as n from cms_components`),
      measure: await n(owner<{ n: string }[]>`select count(*)::text as n from cms_measurements`),
    };
    expect(want.measure).toBe(23);
    const counts = ((await as('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> }).counts;
    expect({ designstudio: counts['designstudio'], merch: counts['merch'], components: counts['components'], measure: counts['measure'] }).toEqual(want);
  });

  it('the top bar finds a design by title and a component by name', async () => {
    const hits = ((await as('boss', 'GET', '/v1/admin/cms/search?q=gown')).json() as { hits: { kind: string; page: string; table: string; title: string }[] }).hits;
    expect(hits.filter((h) => h.kind === 'Design Studio')).toEqual([expect.objectContaining({ page: 'designstudio', table: 'ds', title: 'Period gown I' })]);
    const comps = ((await as('boss', 'GET', '/v1/admin/cms/search?q=angar')).json() as { hits: { kind: string; title: string }[] }).hits;
    expect(comps.filter((h) => h.kind === 'Components').map((h) => h.title)).toEqual(['Angarkha']);
  });

  it('an Analyst — whose role lacks Content — is refused, and nothing is written', async () => {
    const before = await audits();
    for (const [method, url] of [['GET', '/v1/admin/cms/designs'], ['POST', '/v1/admin/cms/merch'], ['GET', '/v1/admin/cms/size-charts']] as const) {
      const r = await as('analyst', method, url, method === 'POST' ? { name: 'x', type: 'Mug', price: 2500, moq: 1, stock: 0, tpl: 'Flat mockup', status: 'Draft' } : undefined);
      expect(r.statusCode).toBe(403);
      expect(r.json()).toEqual({ error: 'Your admin role does not include Content.' });
    }
    expect(await audits()).toBe(before);
  });

  it('a studio member reaches none of his panel', async () => {
    const r = await as('designer', 'GET', '/v1/admin/cms/designs');
    expect(r.statusCode).toBe(403);
  });
});
