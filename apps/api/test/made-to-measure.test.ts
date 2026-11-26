/**
 * MADE TO MEASURE AND REFERENCE BOARDS AS THE TEACHER DREW THEM (26 November
 * 2026, 0141).
 *
 * Pinned here:
 *   - the board is every personal client, oldest first, with its profile or
 *     null and its reference count;
 *   - a profile is written WHOLE and read back as written: a measurement to a
 *     tenth of a centimetre, a garment named once whatever its case, a field
 *     the last save left out is empty — never a value nobody chose;
 *   - each refusal names what is wrong: a measurement out of range, a unit, a
 *     date that does not exist, the advance, the fit, a photo that is not a
 *     picture;
 *   - references: a picture once per client, up to twelve, captions;
 *   - reference boards: an image has its picture; a pin has a Pinterest link
 *     and the consent, and may get its picture later; points and the look are
 *     kept in range; removing a board removes its items; removing a client
 *     leaves the board, untagged;
 *   - a viewer reads and does not write.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd8d8d8d8-d8d8-4d8d-8d8d-d8d8d8d8d8d8';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const files: Record<string, string> = {};

const h = (who: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': ORG });
const call = (who: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const newClient = async (name: string): Promise<string> => {
  const r = await call('designer', 'POST', '/v1/personal-clients', { name });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { item: { id: string } }).item.id;
};

/** A whole profile, as the screen sends it. */
const PROFILE = {
  gender: 'male', role: 'Supporting · Period drama', photoFileId: null, unit: 'cm',
  garments: { top: ['Blazer', 'Waistcoat', 'blazer'], bottom: ['Trousers'] }, custom: { top: [], bottom: [] },
  measurements: { top: { shoulder: 46, chest: 102.04, waist: 88, sleeve: 66, neck: 40, toplen: null }, bottom: { waist: 90, hip: null, inseam: null, outseam: null, thigh: null, rise: null } },
  timeline: { measure: '2026-11-26', approve: null, fabric: null, fit1: null, fit2: null, deliver: '2026-12-26' },
  budget: { cap: 25000, advancePct: 50, items: { fabric: 9000, labour: 8000, trims: null, fit: null, other: null } },
  design: { fit: 'relaxed', fabric: 'Wool blend', colour: 'Charcoal', scene: 'Scene 14, courtroom', notes: 'Peak lapel, lined in deep red.' },
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Fitting Studio')`;
  for (const [who, role] of [['designer', 'owner'], ['viewer', 'viewer']] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@fit.test`}, ${who}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  for (const [name, kind, sha] of [['photo', 'picture', 'a'], ['swatch', 'picture', 'b'], ['sheet', 'kyc', 'c']] as const) {
    files[name] = await one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${ORG}, ${kind}, ${`orgs/${ORG}/org/${sha.repeat(64)}`}, ${sha.repeat(64)}, 10, ${kind === 'kyc' ? 'application/pdf' : 'image/png'}, ${`${name}.png`}, ${users['designer'] ?? ''}::uuid) returning id`);
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

type Client = { id: string; name: string; refCount: number; profile: (typeof PROFILE & { updatedAt: string }) | null };
const board = async (): Promise<Client[]> => (await call('designer', 'GET', '/v1/made-to-measure')).json().clients as Client[];

describe('Made to Measure: the board and a client’s profile', () => {
  let first = '';
  let second = '';

  it('the board is every personal client, oldest first, each with its profile or none yet', async () => {
    first = await newClient('VESNA');
    second = await newClient('DRAGUTIN MILOSAVLJEVIC');
    const clients = await board();
    expect(clients.map((c) => c.id)).toEqual([first, second]);
    expect(clients.every((c) => c.profile === null && c.refCount === 0)).toBe(true);
  });

  it('a profile is written whole and read back as written', async () => {
    const r = await call('designer', 'PUT', `/v1/made-to-measure/${second}`, PROFILE);
    expect(r.statusCode, r.body).toBe(200);
    const p = (await board()).find((c) => c.id === second)?.profile;
    expect(p).toMatchObject({
      gender: 'male', role: 'Supporting · Period drama', unit: 'cm',
      garments: { top: ['Blazer', 'Waistcoat'], bottom: ['Trousers'] },
      measurements: { top: { shoulder: 46, chest: 102, waist: 88, sleeve: 66, neck: 40, toplen: null }, bottom: { waist: 90, hip: null } },
      timeline: { measure: '2026-11-26', approve: null, deliver: '2026-12-26' },
      budget: { cap: 25000, advancePct: 50, items: { fabric: 9000, labour: 8000, trims: null } },
      design: { fit: 'relaxed', fabric: 'Wool blend', colour: 'Charcoal', scene: 'Scene 14, courtroom', notes: 'Peak lapel, lined in deep red.' },
    });
    // The other client is untouched.
    expect((await board()).find((c) => c.id === first)?.profile).toBeNull();
  });

  it('a field the last save left out is empty afterwards, not a value nobody chose', async () => {
    const r = await call('designer', 'PUT', `/v1/made-to-measure/${second}`, { unit: 'in', garments: { top: ['Kurta'] } });
    expect(r.statusCode, r.body).toBe(200);
    const p = (await board()).find((c) => c.id === second)?.profile;
    expect(p?.unit).toBe('in');
    expect(p?.garments).toEqual({ top: ['Kurta'], bottom: [] });
    expect(p?.measurements.top.chest).toBeNull();
    expect(p?.timeline.deliver).toBeNull();
    expect(p?.budget).toEqual({ cap: null, advancePct: 50, items: { fabric: null, labour: null, trims: null, fit: null, other: null } });
    expect(p?.design.fit).toBeNull();
    // And back.
    expect((await call('designer', 'PUT', `/v1/made-to-measure/${second}`, PROFILE)).statusCode).toBe(200);
  });

  it('each refusal names what is wrong, and writes nothing', async () => {
    const bad = async (patch: Record<string, unknown>): Promise<string> => {
      const r = await call('designer', 'PUT', `/v1/made-to-measure/${second}`, { ...PROFILE, ...patch });
      expect(r.statusCode, r.body).toBe(400);
      return (r.json() as { error: string }).error;
    };
    expect(await bad({ measurements: { top: { chest: 0 }, bottom: {} } })).toBe('The top’s chest must be more than 0 and under 300 cm');
    expect(await bad({ unit: 'mm' })).toBe('unit is cm or in');
    expect(await bad({ timeline: { deliver: '2026-02-30' } })).toBe('The deliver date is not a date');
    expect(await bad({ budget: { advancePct: 101, items: {} } })).toBe('The advance is a whole percentage from 0 to 100');
    expect(await bad({ budget: { advancePct: 50, items: { fabric: -1 } } })).toBe('The fabric cost must be an amount of rupees, 0 or more');
    expect(await bad({ design: { fit: 'Slim' } })).toBe('fit is slim, regular, relaxed, period or not set');
    expect(await bad({ gender: 'other' })).toBe('gender is female, male or not set');
    expect(await bad({ role: 'x'.repeat(61) })).toBe('The role holds up to 60 characters');
    expect(await bad({ photoFileId: files['sheet'] })).toBe('The photo must be a picture');
    expect(await bad({ garments: { top: ['x'.repeat(31)] } })).toBe('each of the top’s garments is a name of 1 to 30 characters');
    expect((await board()).find((c) => c.id === second)?.profile?.measurements.top.chest).toBe(102);
    expect((await call('designer', 'PUT', '/v1/made-to-measure/00000000-0000-4000-8000-000000000000', PROFILE)).statusCode).toBe(404);
  });

  it('a photo is one of the studio’s pictures', async () => {
    expect((await call('designer', 'PUT', `/v1/made-to-measure/${first}`, { ...PROFILE, photoFileId: files['photo'] })).statusCode).toBe(200);
    expect((await board()).find((c) => c.id === first)?.profile?.photoFileId).toBe(files['photo']);
  });

  it('references: a picture once per client, up to twelve, each with a caption or none', async () => {
    const add = (fileId: string | undefined, caption?: string) => call('designer', 'POST', `/v1/made-to-measure/${second}/refs`, { fileId, caption });
    const r = await add(files['swatch'], 'Wool check');
    expect(r.statusCode, r.body).toBe(201);
    const refId = (r.json() as { id: string }).id;
    expect((await add(files['swatch'])).json()).toEqual({ error: 'That picture is already one of this client’s references.' });
    expect((await add(files['sheet'])).json()).toEqual({ error: 'The reference must be a picture' });
    expect((await call('designer', 'PATCH', `/v1/made-to-measure/refs/${refId}`, { caption: '' })).json()).toEqual({ id: refId, caption: null });
    // Eleven more pictures fill it to twelve; a thirteenth is refused.
    for (let i = 0; i < 11; i += 1) {
      const sha = `${i.toString(16).padStart(2, '0')}${'e'.repeat(62)}`;
      const f = await one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'r.png', ${users['designer'] ?? ''}::uuid) returning id`);
      expect((await add(f)).statusCode).toBe(201);
    }
    expect((await add(files['photo'])).json()).toEqual({ error: 'Limit of 12 images reached' });
    const refs = (await call('designer', 'GET', `/v1/made-to-measure/${second}/refs`)).json().refs as { id: string; caption: string | null }[];
    expect(refs).toHaveLength(12);
    expect(refs.find((x) => x.id === refId)?.caption).toBeNull();
    expect((await board()).find((c) => c.id === second)?.refCount).toBe(12);
    expect((await call('designer', 'DELETE', `/v1/made-to-measure/refs/${refId}`)).statusCode).toBe(204);
    expect((await board()).find((c) => c.id === second)?.refCount).toBe(11);
  });

  it('a viewer reads the board and writes nothing', async () => {
    expect((await call('viewer', 'GET', '/v1/made-to-measure')).statusCode).toBe(200);
    expect((await call('viewer', 'PUT', `/v1/made-to-measure/${second}`, PROFILE)).statusCode).toBe(403);
    expect((await call('viewer', 'POST', `/v1/made-to-measure/${second}/refs`, { fileId: files['photo'] })).statusCode).toBe(403);
    expect((await call('viewer', 'POST', '/v1/reference-boards', { name: 'Mine' })).statusCode).toBe(403);
  });

  it('removing a client removes its profile and references', async () => {
    const gone = await newClient('Removed client');
    await call('designer', 'PUT', `/v1/made-to-measure/${gone}`, PROFILE);
    await call('designer', 'POST', `/v1/made-to-measure/${gone}/refs`, { fileId: files['swatch'] });
    expect((await call('designer', 'DELETE', `/v1/personal-clients/${gone}`)).statusCode).toBe(204);
    expect((await board()).map((c) => c.id)).not.toContain(gone);
    const [left] = await owner<{ n: number }[]>`select (select count(*) from made_to_measure_profiles where client_id = ${gone}::uuid)::int
      + (select count(*) from made_to_measure_refs where client_id = ${gone}::uuid)::int as n`;
    expect(left?.n).toBe(0);
  });
});

describe('reference boards', () => {
  type Item = { id: string; kind: string; fileId: string | null; pinUrl: string | null; caption: string | null; category: string; clientId: string | null; points: { x: number; y: number; note: string }[]; look: { brightness: number; contrast: number; saturation: number; grayscale: boolean } };
  type Board = { id: string; name: string; projectLabel: string | null; movie: string | null; scene: string | null; clientId: string | null; items: Item[] };
  const boards = async (): Promise<Board[]> => (await call('designer', 'GET', '/v1/reference-boards')).json().boards as Board[];
  let boardId = '';
  let client = '';

  it('a board is named and tagged in words; the newest is first', async () => {
    client = await newClient('Board client');
    expect((await call('designer', 'POST', '/v1/reference-boards', { name: ' ' })).json()).toEqual({ error: 'Name the board (60 characters or fewer).' });
    const older = (await call('designer', 'POST', '/v1/reference-boards', { name: 'Older board' })).json().id as string;
    const r = await call('designer', 'POST', '/v1/reference-boards', { name: 'Day wear references', projectLabel: 'Feature', movie: 'Act One', scene: 'Scene 4 · Market', clientId: client });
    expect(r.statusCode, r.body).toBe(201);
    boardId = (r.json() as { id: string }).id;
    const list = await boards();
    expect(list.map((b) => b.id).slice(0, 2)).toEqual([boardId, older]);
    expect(list[0]).toMatchObject({ name: 'Day wear references', projectLabel: 'Feature', movie: 'Act One', scene: 'Scene 4 · Market', clientId: client, items: [] });
    expect((await call('designer', 'PATCH', `/v1/reference-boards/${boardId}`, { movie: '' })).statusCode).toBe(200);
    expect((await boards()).find((b) => b.id === boardId)?.movie).toBeNull();
  });

  it('an image has its picture; a pin has a Pinterest link and the consent, and may get its picture later', async () => {
    const post = (body: Record<string, unknown>) => call('designer', 'POST', `/v1/reference-boards/${boardId}/items`, body);
    expect((await post({ kind: 'image', category: 'costume' })).json()).toEqual({ error: 'An image needs its picture.' });
    expect((await post({ kind: 'image', fileId: files['swatch'], category: 'Costume' })).statusCode).toBe(400);
    const image = await post({ kind: 'image', fileId: files['swatch'], category: 'fabric', caption: 'Blue wool check swatch', scene: 'Scene 4 · Market', clientId: client });
    expect(image.statusCode, image.body).toBe(201);
    expect((await post({ kind: 'pin', pinUrl: 'https://elsewhere.example/pin/1', consent: true, category: 'costume' })).json())
      .toEqual({ error: 'Paste a Pinterest link: https://pin.it/… or pinterest.com/pin/…' });
    expect((await post({ kind: 'pin', pinUrl: 'https://www.pinterest.com/pin/1/', category: 'costume' })).json())
      .toEqual({ error: 'Say the picture belongs to its creator on Pinterest and is kept as an internal reference.' });
    const pin = await post({ kind: 'pin', pinUrl: 'https://www.pinterest.com/pin/1/', consent: true, category: 'print' });
    expect(pin.statusCode, pin.body).toBe(201);
    const pinId = (pin.json() as { id: string }).id;
    const added = await call('designer', 'PATCH', `/v1/reference-board-items/${pinId}`, { fileId: files['photo'] });
    expect(added.statusCode, added.body).toBe(200);
    expect((added.json() as { item: Item }).item).toMatchObject({ kind: 'pin', fileId: files['photo'], pinUrl: 'https://www.pinterest.com/pin/1/' });
    const imageId = (image.json() as { id: string }).id;
    expect((await call('designer', 'PATCH', `/v1/reference-board-items/${imageId}`, { fileId: files['photo'] })).json()).toEqual({ error: 'Only a pin’s picture is added afterwards.' });
    const items = (await boards()).find((b) => b.id === boardId)?.items ?? [];
    expect(items.map((i) => i.id)).toEqual([imageId, pinId]);
  });

  it('points and the look are kept as set, and in range', async () => {
    const it0 = (await boards()).find((b) => b.id === boardId)?.items[0];
    const id = it0?.id ?? '';
    const r = await call('designer', 'PATCH', `/v1/reference-board-items/${id}`, {
      points: [{ x: 50, y: 28.04, note: 'Fitted bodice' }, { x: 50, y: 44, note: ' Cream sash ' }],
      look: { brightness: 110, contrast: 95, saturation: 0, grayscale: true },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { item: Item }).item).toMatchObject({
      points: [{ x: 50, y: 28, note: 'Fitted bodice' }, { x: 50, y: 44, note: 'Cream sash' }],
      look: { brightness: 110, contrast: 95, saturation: 0, grayscale: true },
    });
    expect((await call('designer', 'PATCH', `/v1/reference-board-items/${id}`, { points: [{ x: 101, y: 5, note: '' }] })).json())
      .toEqual({ error: 'a point is where on the picture it is, 0 to 100 across and down' });
    expect((await call('designer', 'PATCH', `/v1/reference-board-items/${id}`, { look: { brightness: 151, contrast: 100, saturation: 100, grayscale: false } })).json())
      .toEqual({ error: 'Brightness is a whole number from 50 to 150' });
  });

  it('removing a client leaves its board and items, untagged; removing a board removes its items', async () => {
    expect((await call('designer', 'DELETE', `/v1/personal-clients/${client}`)).statusCode).toBe(204);
    const b = (await boards()).find((x) => x.id === boardId);
    expect(b?.clientId).toBeNull();
    expect(b?.items.every((i) => i.clientId === null)).toBe(true);
    expect((await call('designer', 'DELETE', `/v1/reference-boards/${boardId}`)).statusCode).toBe(204);
    const [left] = await owner<{ n: number }[]>`select count(*)::int as n from reference_board_items where board_id = ${boardId}::uuid`;
    expect(left?.n).toBe(0);
  });
});
