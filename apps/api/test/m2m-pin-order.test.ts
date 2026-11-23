/**
 * MADE TO MEASURE: A PERSON'S PINS, ARRANGED (preview36 8441–8485, "drag to
 * reorder"; 0135).
 *
 * The order is the pins' ids, in order. These tests hold the rules that make
 * that an identity and not a position:
 *
 *   - what is saved comes back as the same ids, in the same order;
 *   - every id must be one of THIS person's pins — another person's pin, or a
 *     pin deleted meanwhile, is a 409 that names it, and nothing is written;
 *   - a pin deleted after the arranging drops out of the read (it is gone);
 *   - a character's pins are its moodboard images, an actor's or a client's
 *     their reference images, and the two never mix;
 *   - another org's person is a 404, exactly like one that does not exist.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let outsider = '';
let projectId = '';
let characterId = '';
let otherCharacterId = '';
let performerId = '';
let clientId = '';
const actorPins: string[] = [];
let clientPin = '';
const characterPins: string[] = [];
let otherCharacterPin = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'PUT', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

async function referenceFor(column: 'performer_id' | 'personal_client_id', ownerId: string, title: string): Promise<string> {
  const rows = await owner.unsafe<{ id: string }[]>(
    `insert into library_items (org_id, library, ${column}, title, created_by) values ($1, 'm2m', $2, $3, $4) returning id`,
    [ORG, ownerId, title, ana]);
  return rows[0]?.id ?? '';
}

async function boardImage(boardId: string, n: number): Promise<string> {
  const sha = `${n}`.padStart(64, 'c');
  const [img] = await owner<{ id: string }[]>`
    insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
    values (${ORG}, ${boardId}, ${`orgs/${ORG}/projects/${projectId}/${sha}`}, ${sha}, 100, 'image/png', ${ana}::uuid) returning id`;
  return img?.id ?? '';
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Pins')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@pins.test', 'Ana Brook') returning id`;
  ana = a?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [c] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  characterId = c?.id ?? '';
  const [c2] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'DRAGUTIN', 'Dragutin') returning id`;
  otherCharacterId = c2?.id ?? '';
  const [pf] = await owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Mara Quill', ${ana}::uuid) returning id`;
  performerId = pf?.id ?? '';
  const [cl] = await owner<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${ORG}, 'B. Asante', ${ana}::uuid) returning id`;
  clientId = cl?.id ?? '';
  for (const title of ['Front', 'Side', 'Back']) actorPins.push(await referenceFor('performer_id', performerId, title));
  clientPin = await referenceFor('personal_client_id', clientId, 'Fitting');
  const [board] = await owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}, 'character', ${characterId}, 'Vesna palette', ${ana}::uuid) returning id`;
  const [board2] = await owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}, 'character', ${otherCharacterId}, 'Dragutin palette', ${ana}::uuid) returning id`;
  characterPins.push(await boardImage(board?.id ?? '', 1), await boardImage(board?.id ?? '', 2));
  otherCharacterPin = await boardImage(board2?.id ?? '', 3);
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@pins.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('an actor’s pins', () => {
  it('nothing arranged reads as an empty order', async () => {
    const r = await call('GET', `/v1/made-to-measure/performer/${performerId}/order`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ order: [] });
  });

  it('an order is saved as ids and comes back the same, in the same order', async () => {
    const arranged = [actorPins[2], actorPins[0], actorPins[1]];
    expect(arranged.every((id) => typeof id === 'string' && id !== '')).toBe(true);
    const put = await call('PUT', `/v1/made-to-measure/performer/${performerId}/order`, { pinIds: arranged });
    expect(put.statusCode, put.body).toBe(200);
    const r = await call('GET', `/v1/made-to-measure/performer/${performerId}/order`);
    expect(r.json()).toEqual({ order: arranged });
    // Rearranged again: the second order replaces the first, one row per person.
    const again = [actorPins[1], actorPins[2], actorPins[0]];
    expect((await call('PUT', `/v1/made-to-measure/performer/${performerId}/order`, { pinIds: again })).statusCode).toBe(200);
    expect((await call('GET', `/v1/made-to-measure/performer/${performerId}/order`)).json()).toEqual({ order: again });
    const rows = await owner<{ n: number }[]>`select count(*)::int as n from m2m_pin_orders where performer_id = ${performerId}`;
    expect(rows[0]?.n).toBe(1);
  });

  it('another person’s pin is refused by name, and nothing is written', async () => {
    const before = (await call('GET', `/v1/made-to-measure/performer/${performerId}/order`)).json() as { order: string[] };
    const r = await call('PUT', `/v1/made-to-measure/performer/${performerId}/order`, { pinIds: [actorPins[0], clientPin] });
    expect(r.statusCode, r.body).toBe(409);
    expect((r.json() as { pinIds: string[] }).pinIds).toEqual([clientPin]);
    expect((await call('GET', `/v1/made-to-measure/performer/${performerId}/order`)).json()).toEqual(before);
  });

  it('a malformed order is a 400: a repeated pin, a non-id, an unknown field', async () => {
    const url = `/v1/made-to-measure/performer/${performerId}/order`;
    expect((await call('PUT', url, { pinIds: [actorPins[0], actorPins[0]] })).statusCode).toBe(400);
    expect((await call('PUT', url, { pinIds: ['3'] })).statusCode).toBe(400);
    expect((await call('PUT', url, { pinIds: [actorPins[0]], positions: [0] })).statusCode).toBe(400);
    expect((await call('PUT', url, {})).statusCode).toBe(400);
  });

  it('a pin deleted after the arranging drops out of the read', async () => {
    const gone = actorPins[2] ?? '';
    await owner`delete from library_items where id = ${gone}`;
    const r = (await call('GET', `/v1/made-to-measure/performer/${performerId}/order`)).json() as { order: string[] };
    expect(r.order).toHaveLength(2);
    expect(r.order).not.toContain(gone);
  });
});

describe('a character’s pins are its moodboard images', () => {
  it('its own images are arranged; another character’s image is refused', async () => {
    const url = `/v1/made-to-measure/character/${characterId}/order`;
    const arranged = [characterPins[1], characterPins[0]];
    expect((await call('PUT', url, { pinIds: arranged })).statusCode).toBe(200);
    expect((await call('GET', url)).json()).toEqual({ order: arranged });
    const r = await call('PUT', url, { pinIds: [characterPins[0], otherCharacterPin] });
    expect(r.statusCode).toBe(409);
    expect((r.json() as { pinIds: string[] }).pinIds).toEqual([otherCharacterPin]);
  });

  it('a reference image of an actor is not a character’s pin', async () => {
    const r = await call('PUT', `/v1/made-to-measure/character/${characterId}/order`, { pinIds: [actorPins[0]] });
    expect(r.statusCode).toBe(409);
  });
});

describe('scope', () => {
  it('another org’s member reads our people as missing, and cannot write their order', async () => {
    expect((await call('GET', `/v1/made-to-measure/client/${clientId}/order`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('PUT', `/v1/made-to-measure/client/${clientId}/order`, { pinIds: [clientPin] }, as(outsider, OTHER))).statusCode).toBe(404);
  });

  it('an unknown kind or a malformed id is a 400', async () => {
    expect((await call('GET', `/v1/made-to-measure/costume/${clientId}/order`)).statusCode).toBe(400);
    expect((await call('GET', '/v1/made-to-measure/client/not-an-id/order')).statusCode).toBe(400);
  });
});
