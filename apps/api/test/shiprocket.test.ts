/**
 * PREVIEW36 COMPLETION — Courier Partners' Shiprocket connection (7834–7857).
 *
 * Against a LOCAL FAKE of Shiprocket's API (test/fake-shiprocket.ts), shaped
 * from its documentation and insisting on its token. Pinned:
 *   - without SHIPROCKET_CREDENTIALS_KEY the connection is unavailable and
 *     every route refuses in words; nothing is stored;
 *   - the API user's sign-in, Shiprocket's token and the update token are
 *     never in the clear at rest (the round trip, a wrong key, a damaged
 *     value) and never in any response or log line;
 *   - connecting signs in to Shiprocket; only an owner or admin may;
 *   - a booking stores the AWB the fake returned ON THE RIGHT SHIPMENT, by
 *     id, and makes it that shipment's tracking reference — the other
 *     shipment is untouched;
 *   - every refusal from Shiprocket is kept on the booking in words and
 *     returned; an order is made once, and a retry only asks for the courier;
 *   - the pickup asks for the manifest after it; the label answers its
 *     address; tracking moves the shipment's own status by the documented
 *     codes, and to delivered only with Shiprocket's date;
 *   - tracking updates are accepted only with the studio's token, answer one
 *     refusal for every failure, and reach only the studio they arrived for.
 */
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import {
  ShiprocketConfigError, openLogin, readShiprocketConfig, sealLogin, shipmentStatusFor, updatesTokenHmac, updatesTokenMatches,
  type ShiprocketConfig,
} from '../src/couriers/shiprocket.js';
import { KEY_SHAPES } from '../src/log-redact.js';
import { SHIPROCKET_NOT_CONNECTED, SHIPROCKET_NOT_SET_UP, UPDATES_PATH, orderReference } from '../src/routes/shiprocket.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { startFakeShiprocket, type FakeShiprocket } from './fake-shiprocket.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'shiprocket-test-secret-at-least-32-characters';
const ORG_A = 'a5a5a5a5-0000-4000-8000-00000000000a';
const ORG_B = 'b5b5b5b5-0000-4000-8000-00000000000b';
const API_EMAIL = 'api-user@studio-a.test';
const API_PASSWORD = 'Velvet-Cape-Api-Password-71';
const UPDATES_TOKEN_A = 'updates-token-for-studio-a-0042';
const UPDATES_TOKEN_B = 'updates-token-for-studio-b-0099';
const RAW_KEY = randomBytes(32).toString('base64');
const PUBLIC_URL = 'https://studio.example.test';

let fake: FakeShiprocket;
let config: ShiprocketConfig;
let app: FastifyInstance;
let bare: FastifyInstance;
let owner: postgres.Sql;
const logged: string[] = [];
/** Every response body this file received, for the last tests to search. */
const answered: string[] = [];

const ids = { ownerA: '', designerA: '', ownerB: '', projectA: '', projectB: '', shipA1: '', shipA2: '', shipA3: '', shipB1: '' };

async function call(
  server: FastifyInstance, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, as: { user: string; org: string }, payload?: unknown,
): Promise<LightMyRequestResponse> {
  const res = await server.inject({
    method, url,
    headers: { authorization: `Bearer ${server.jwt.sign({ sub: as.user })}`, 'x-org-id': as.org },
    ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
  });
  answered.push(res.body);
  return res;
}
const asOwnerA = () => ({ user: ids.ownerA, org: ORG_A });
const asDesignerA = () => ({ user: ids.designerA, org: ORG_A });
const asOwnerB = () => ({ user: ids.ownerB, org: ORG_B });
const inA = (path: string) => `${path}${path.includes('?') ? '&' : '?'}projectId=${ids.projectA}`;

async function update(connectionId: string, token: string | null, body: unknown): Promise<LightMyRequestResponse> {
  const res = await app.inject({
    method: 'POST', url: `${UPDATES_PATH}/${connectionId}`,
    headers: { 'content-type': 'application/json', ...(token === null ? {} : { 'x-api-key': token }) },
    payload: JSON.stringify(body),
  });
  answered.push(res.body);
  return res;
}

const BOOKING = {
  pickupLocation: 'Workshop',
  receiver: { name: 'Stage 4 wardrobe', address: 'Stage 4, Film City Road, Goregaon East', city: 'Mumbai', state: 'Maharashtra', pincode: '400065', email: 'wardrobe@studio-a.test', phone: '98765 43210' },
  box: { lengthCm: 60, widthCm: 45, heightCm: 30, weightKg: 6 },
  declaredValue: 18000,
};

async function shipmentRow(id: string): Promise<{ tracking_ref: string | null; status: string; delivered_on: string | null; pickup_on: string | null }> {
  return owner.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${id === ids.shipB1 ? ORG_B : ORG_A}, true)`;
    const [row] = await tx<{ tracking_ref: string | null; status: string; delivered_on: string | null; pickup_on: string | null }[]>`
      select tracking_ref, status, delivered_on::text, pickup_on::text from shipments where id = ${id}::uuid`;
    if (row === undefined) throw new Error(`shipment ${id} is gone`);
    return row;
  });
}

async function bookingRow(shipmentId: string, org = ORG_A): Promise<Record<string, unknown> | null> {
  return owner.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${org}, true)`;
    const [row] = await tx<Record<string, unknown>[]>`select * from shiprocket_bookings where shipment_id = ${shipmentId}::uuid`;
    return row ?? null;
  });
}

beforeAll(async () => {
  fake = await startFakeShiprocket({ email: API_EMAIL, password: API_PASSWORD });
  const read = readShiprocketConfig({ SHIPROCKET_CREDENTIALS_KEY: RAW_KEY, SHIPROCKET_API_BASE: fake.origin });
  if (read === null) throw new Error('the test key was not read');
  config = read;

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG_A, 'Studio A'], [ORG_B, 'Studio B']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const user = async (email: string, org: string, role: string): Promise<string> => {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${email}) returning id`;
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${u?.id ?? ''}::uuid, ${role})`;
    return u?.id ?? '';
  };
  ids.ownerA = await user('owner-a@shiprocket.test', ORG_A, 'owner');
  ids.designerA = await user('designer-a@shiprocket.test', ORG_A, 'designer');
  ids.ownerB = await user('owner-b@shiprocket.test', ORG_B, 'owner');
  const seed = async (org: string, by: string): Promise<{ project: string; ship: (title: string) => Promise<string> }> => {
    const project = await owner.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${org}, true)`;
      const [p] = await tx<{ id: string }[]>`insert into projects (org_id, title) values (${org}, 'Feature') returning id`;
      return p?.id ?? '';
    });
    return {
      project,
      ship: (title) => owner.begin(async (tx) => {
        await tx`select set_config('app.current_org', ${org}, true)`;
        const [s] = await tx<{ id: string }[]>`insert into shipments (org_id, project_id, title, from_label, to_label, created_by)
          values (${org}, ${project}, ${title}, 'Workshop', 'Stage 4', ${by}::uuid) returning id`;
        return s?.id ?? '';
      }),
    };
  };
  const a = await seed(ORG_A, ids.ownerA);
  ids.projectA = a.project;
  ids.shipA1 = await a.ship('Capes to set');
  ids.shipA2 = await a.ship('Toiles to the workshop');
  ids.shipA3 = await a.ship('Hats to the trailer');
  const b = await seed(ORG_B, ids.ownerB);
  ids.projectB = b.project;
  ids.shipB1 = await b.ship('Studio B coats');

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: PUBLIC_URL,
    shiprocket: config, logger: { stream: { write: (line: string) => { logged.push(line); } } },
  });
  await app.ready();
  bare = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, shiprocket: null });
  await bare.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await bare?.close();
  await owner?.end({ timeout: 5 });
  await fake?.close();
});

describe('the server key, read by name', () => {
  it('is absent: the connection is simply unavailable', () => {
    expect(readShiprocketConfig({})).toBeNull();
    expect(readShiprocketConfig({ SHIPROCKET_CREDENTIALS_KEY: '   ' })).toBeNull();
  });

  it('is malformed: refused at start, and the message never carries the value', () => {
    const short = Buffer.from('sixteen bytes!!!').toString('base64');
    let caught: unknown;
    try { readShiprocketConfig({ SHIPROCKET_CREDENTIALS_KEY: short }); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(ShiprocketConfigError);
    expect(String((caught as Error).message)).not.toContain(short);
  });

  it('refuses a test address for Shiprocket under production', () => {
    expect(() => readShiprocketConfig({ SHIPROCKET_CREDENTIALS_KEY: RAW_KEY, SHIPROCKET_API_BASE: 'http://localhost:1', NODE_ENV: 'production' }))
      .toThrow(ShiprocketConfigError);
    expect(readShiprocketConfig({ SHIPROCKET_CREDENTIALS_KEY: RAW_KEY, NODE_ENV: 'production' })?.apiBase).toBe('https://apiv2.shiprocket.in');
  });
});

describe('secrets at rest', () => {
  it('round-trips the sign-in, and the stored value carries neither the email nor the password', () => {
    const sealed = sealLogin(config, { email: API_EMAIL, password: API_PASSWORD });
    expect(sealed).toMatch(/^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
    expect(sealed).not.toContain(API_EMAIL);
    expect(sealed).not.toContain(API_PASSWORD);
    expect(sealed).not.toContain(Buffer.from(API_PASSWORD).toString('base64'));
    expect(openLogin(config, sealed)).toEqual({ email: API_EMAIL, password: API_PASSWORD });
    // Two seals of the same sign-in differ: a fresh nonce every time.
    expect(sealLogin(config, { email: API_EMAIL, password: API_PASSWORD })).not.toBe(sealed);
  });

  it('cannot be read with another key, or once damaged', () => {
    const sealed = sealLogin(config, { email: API_EMAIL, password: API_PASSWORD });
    const other = readShiprocketConfig({ SHIPROCKET_CREDENTIALS_KEY: randomBytes(32).toString('base64') });
    if (other === null) throw new Error('no second key');
    expect(openLogin(other, sealed)).toBeNull();
    const parts = sealed.split(':');
    const damaged = [parts[0], parts[1], Buffer.from('x'.repeat(40)).toString('base64'), parts[3]].join(':');
    expect(openLogin(config, damaged)).toBeNull();
  });

  it('keeps the update token only as an HMAC, compared whole', () => {
    const kept = updatesTokenHmac(config, UPDATES_TOKEN_A);
    expect(kept).toMatch(/^[0-9a-f]{64}$/);
    expect(kept).not.toContain(UPDATES_TOKEN_A);
    expect(updatesTokenMatches(config, UPDATES_TOKEN_A, kept)).toBe(true);
    expect(updatesTokenMatches(config, `${UPDATES_TOKEN_A}x`, kept)).toBe(false);
    expect(updatesTokenMatches(config, undefined, kept)).toBe(false);
    expect(updatesTokenMatches(config, UPDATES_TOKEN_A, null)).toBe(false);
  });
});

describe('a server without the key: unavailable, in words, and nothing stored', () => {
  it('says so, and refuses to connect, to book and to take an update', async () => {
    const got = await call(bare, 'GET', '/v1/shiprocket/connection', asOwnerA());
    expect(got.statusCode).toBe(200);
    expect(got.json()).toMatchObject({ available: false, connected: false, updates: null, mayManage: true });
    const put = await call(bare, 'PUT', '/v1/shiprocket/connection', asOwnerA(), { email: API_EMAIL, password: API_PASSWORD });
    expect(put.statusCode).toBe(503);
    expect(put.json()).toEqual({ error: 'shiprocket_not_set_up', message: SHIPROCKET_NOT_SET_UP });
    const book = await call(bare, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/book`), asOwnerA(), BOOKING);
    expect(book.statusCode).toBe(503);
    const update = await bare.inject({
      method: 'POST', url: `${UPDATES_PATH}/00000000-0000-4000-8000-000000000000`,
      headers: { 'content-type': 'application/json', 'x-api-key': UPDATES_TOKEN_A }, payload: JSON.stringify({ awb: 'AWB1001' }),
    });
    answered.push(update.body);
    expect([update.statusCode, update.json()]).toEqual([401, { error: 'not accepted' }]);
    const rows = await owner<{ n: number }[]>`select count(*)::int as n from shiprocket_connections`;
    expect(rows[0]?.n).toBe(0);
    expect(fake.calls).toHaveLength(0);
  });
});

describe('connecting', () => {
  it('is not connected yet: the screen is told so, and who may connect', async () => {
    expect((await call(app, 'GET', '/v1/shiprocket/connection', asOwnerA())).json()).toMatchObject({ available: true, connected: false, mayManage: true });
    expect((await call(app, 'GET', '/v1/shiprocket/connection', asDesignerA())).json()).toMatchObject({ available: true, connected: false, mayManage: false });
    const book = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/book`), asOwnerA(), BOOKING);
    expect(book.statusCode).toBe(409);
    expect(book.json()).toEqual({ error: 'shiprocket_not_connected', message: SHIPROCKET_NOT_CONNECTED });
    expect((await call(app, 'GET', '/v1/shiprocket/pickup-locations', asOwnerA())).statusCode).toBe(409);
  });

  it('is for an owner or an admin', async () => {
    const res = await call(app, 'PUT', '/v1/shiprocket/connection', asDesignerA(), { email: API_EMAIL, password: API_PASSWORD });
    expect(res.statusCode).toBe(403);
    expect(res.json().message).toBe('Only the studio’s owner or an admin can connect or disconnect Shiprocket.');
  });

  it('signs in to Shiprocket: a wrong password is refused with Shiprocket’s words, and nothing is kept', async () => {
    const res = await call(app, 'PUT', '/v1/shiprocket/connection', asOwnerA(), { email: API_EMAIL, password: 'not-the-password-at-all' });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('Shiprocket did not accept that API user’s email and password. Shiprocket said: Invalid email and password combination');
    const rows = await owner<{ n: number }[]>`select count(*)::int as n from shiprocket_connections`;
    expect(rows[0]?.n).toBe(0);
  });

  it('connects, and keeps only encrypted values and an HMAC', async () => {
    const res = await call(app, 'PUT', '/v1/shiprocket/connection', asOwnerA(), { email: API_EMAIL, password: API_PASSWORD, updatesToken: UPDATES_TOKEN_A });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { connected: boolean; status: string; updates: { address: string; tokenSaved: boolean } };
    expect(body.connected).toBe(true);
    expect(body.status).toBe('active');
    expect(body.updates.tokenSaved).toBe(true);
    const [row] = await owner.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${ORG_A}, true)`;
      return tx<{ id: string; login_secret_enc: string; session_token_enc: string; updates_token_hmac: string }[]>`
        select id, login_secret_enc, session_token_enc, updates_token_hmac from shiprocket_connections`;
    });
    expect(body.updates.address).toBe(`${PUBLIC_URL}${UPDATES_PATH}/${row?.id ?? ''}`);
    const stored = JSON.stringify(row);
    for (const secret of [API_EMAIL, API_PASSWORD, UPDATES_TOKEN_A, ...fake.issued]) expect(stored).not.toContain(secret);
    expect(row?.login_secret_enc).toMatch(/^v1:/);
    expect(row?.session_token_enc).toMatch(/^v1:/);
    expect(row?.updates_token_hmac).toBe(updatesTokenHmac(config, UPDATES_TOKEN_A));
  });

  it('lists the pickup addresses on the account, using the token it was given', async () => {
    const before = fake.logins;
    const res = await call(app, 'GET', '/v1/shiprocket/pickup-locations', asDesignerA());
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ locations: [
      { name: 'Workshop', city: 'Mumbai', pinCode: '400065' },
      { name: 'Stage 4 store', city: 'Mumbai', pinCode: '400063' },
    ] });
    expect(fake.logins, 'a fresh token is used, not a new sign-in').toBe(before);
    expect(fake.calls.filter((c) => c.path === '/v1/external/settings/company/pickup').every((c) => c.authorised)).toBe(true);
  });

  it('signs in again ONCE when Shiprocket stops accepting the token', async () => {
    fake.expireTokens();
    const before = fake.logins;
    const res = await call(app, 'GET', '/v1/shiprocket/pickup-locations', asDesignerA());
    expect(res.statusCode).toBe(200);
    expect(fake.logins).toBe(before + 1);
  });
});

describe('booking a shipment', () => {
  it('refuses a booking Shiprocket could not take, in words, before calling it', async () => {
    const orders = fake.orders.length;
    const bad = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/book`), asDesignerA(), { ...BOOKING, receiver: { ...BOOKING.receiver, pincode: '04006' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().message).toBe('The PIN code must be six digits.');
    const thin = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/book`), asDesignerA(), { ...BOOKING, box: { ...BOOKING.box, heightCm: 0.5 } });
    expect(thin.json().message).toBe('Each side of the box is more than 0.5 cm and at most 999 cm.');
    expect(fake.orders.length).toBe(orders);
  });

  it('stores the AWB Shiprocket returned on THIS shipment, by id, and makes it the tracking reference', async () => {
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/book`), asDesignerA(), BOOKING);
    expect(res.statusCode).toBe(201);
    const order = fake.orders.at(-1);
    if (order === undefined) throw new Error('no order reached the fake');
    const awb = fake.awbs.get(order.srShipmentId);
    expect(awb, 'the fake assigned an AWB').toBeDefined();
    expect(res.json().booking).toMatchObject({ shipmentId: ids.shipA1, ordered: true, awb, courierName: 'Test Courier Surface', lastError: null });
    expect((await bookingRow(ids.shipA1))?.['awb_code']).toBe(awb);
    expect((await shipmentRow(ids.shipA1)).tracking_ref).toBe(awb);
    // The neighbours are untouched.
    expect(await bookingRow(ids.shipA2)).toBeNull();
    expect((await shipmentRow(ids.shipA2)).tracking_ref).toBeNull();
    expect((await shipmentRow(ids.shipA3)).tracking_ref).toBeNull();
    // What reached Shiprocket, by its documented names.
    expect(order.body).toMatchObject({
      order_id: orderReference(ids.shipA1), pickup_location: 'Workshop', billing_customer_name: 'Stage 4 wardrobe', billing_city: 'Mumbai',
      billing_pincode: 400065, billing_phone: 9876543210, billing_country: 'India', shipping_is_billing: true, payment_method: 'Prepaid',
      sub_total: 18000, length: 60, breadth: 45, height: 30, weight: 6,
      order_items: [{ name: 'Capes to set', units: 1, selling_price: 18000 }],
    });
    expect(String(order.body['order_id'])).toMatch(/^[0-9]{1,19}$/);
  });

  it('refuses to book the same shipment twice', async () => {
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/book`), asDesignerA(), BOOKING);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('already_booked');
  });

  it('keeps Shiprocket’s refusal of the order on the shipment, in its words, and changes nothing else', async () => {
    fake.failNext('/v1/external/orders/create/adhoc', 422, { message: 'Oops! Invalid Data.', errors: { pickup_location: ['Pickup location is not active.'] }, status_code: 422 });
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA2}/shiprocket/book`), asDesignerA(), BOOKING);
    expect(res.statusCode).toBe(422);
    expect(res.json().message).toBe('Oops! Invalid Data. Pickup location is not active.');
    expect(res.json().booking).toMatchObject({ shipmentId: ids.shipA2, ordered: false, awb: null, lastError: { step: 'book', message: 'Oops! Invalid Data. Pickup location is not active.' } });
    expect((await bookingRow(ids.shipA2))?.['last_error']).toBe('Oops! Invalid Data. Pickup location is not active.');
    expect((await shipmentRow(ids.shipA2)).tracking_ref).toBeNull();
  });

  it('keeps a courier refusal that arrives as HTTP 200, and a retry asks only for the courier', async () => {
    fake.failNext('/v1/external/courier/assign/awb', 200, { awb_assign_status: 0, response: { data: { awb_assign_error: 'Awb Assignment Failed' } } });
    const failed = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA2}/shiprocket/book`), asDesignerA(), BOOKING);
    expect(failed.statusCode).toBe(422);
    expect(failed.json().booking).toMatchObject({ ordered: true, awb: null, lastError: { step: 'book', message: 'Awb Assignment Failed' } });
    const orders = fake.orders.length;
    const retried = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA2}/shiprocket/book`), asDesignerA(), {});
    expect(retried.statusCode).toBe(201);
    expect(fake.orders.length, 'the order is not made twice').toBe(orders);
    expect(retried.json().booking).toMatchObject({ ordered: true, lastError: null });
    expect((await shipmentRow(ids.shipA2)).tracking_ref).toBe(retried.json().booking.awb);
  });

  it('refuses a shipment that is already with a courier', async () => {
    await owner.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${ORG_A}, true)`;
      await tx`update shipments set tracking_ref = 'HAND-1234' where id = ${ids.shipA3}::uuid`;
    });
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA3}/shiprocket/book`), asDesignerA(), BOOKING);
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toBe('This shipment already has a tracking reference, so a courier already has it.');
    expect(await bookingRow(ids.shipA3)).toBeNull();
  });

  it('lists this production’s bookings, by shipment id', async () => {
    const res = await call(app, 'GET', inA('/v1/shiprocket/bookings'), asDesignerA());
    const shipments = (res.json().bookings as { shipmentId: string }[]).map((b) => b.shipmentId).sort();
    expect(shipments).toEqual([ids.shipA1, ids.shipA2].sort());
  });
});

describe('pickup, label and tracking', () => {
  it('requests the pickup, then the manifest Shiprocket asks for after it', async () => {
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/pickup`), asDesignerA(), {});
    expect(res.statusCode).toBe(200);
    const order = fake.orders.find((o) => fake.awbs.get(o.srShipmentId) === res.json().booking.awb);
    expect(res.json().booking).toMatchObject({ pickupScheduledFor: '2026-11-24 12:39:54', pickupReference: `Reference No: TEST_${order?.srShipmentId ?? ''}`, lastError: null });
    expect(fake.manifests).toContain(order?.srShipmentId);
    expect((await bookingRow(ids.shipA1))?.['manifest_url']).toBe(`${fake.origin}/docs/manifest-${order?.srShipmentId ?? ''}.pdf`);
    expect((await shipmentRow(ids.shipA1)).pickup_on).toBe('2026-11-24');
  });

  it('refuses a pickup for a shipment that is not booked', async () => {
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA3}/shiprocket/pickup`), asDesignerA(), {});
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toBe('Book this shipment with Shiprocket first.');
  });

  it('makes the label and answers its address', async () => {
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/label`), asDesignerA());
    expect(res.statusCode).toBe(200);
    const awb = res.json().booking.awb as string;
    expect(res.json().url).toMatch(new RegExp(`^${fake.origin}/docs/label-\\d+-${awb}\\.pdf$`));
    expect(res.json().booking.labelUrl).toBe(res.json().url);
  });

  it('keeps a label refusal that arrives as HTTP 200, in its words', async () => {
    fake.failNext('/v1/external/courier/generate/label', 200, { label_created: 0, not_created: [], response: 'No valid shipment ids to print label' });
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA2}/shiprocket/label`), asDesignerA());
    expect(res.statusCode).toBe(422);
    expect(res.json().booking.lastError).toMatchObject({ step: 'label', message: 'No valid shipment ids to print label' });
  });

  it('tracks: the shipment is delivered on Shiprocket’s date, with its scans newest first', async () => {
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/track`), asDesignerA());
    expect(res.statusCode).toBe(200);
    expect(res.json().booking).toMatchObject({ statusCode: 7, statusLabel: 'Delivered', etd: '2026-11-26 19:28:00', lastError: null });
    expect((res.json().booking.activities as { label: string }[]).map((a) => a.label)).toEqual(['DELIVERED', 'OUT FOR DELIVERY', 'PICKED UP']);
    expect(res.json().shipment).toEqual({ id: ids.shipA1, status: 'delivered', deliveredOn: '2026-11-25' });
    const shipment = await shipmentRow(ids.shipA1);
    expect([shipment.status, shipment.delivered_on]).toEqual(['delivered', '2026-11-25']);
    const synced = (await call(app, 'GET', '/v1/shiprocket/connection', asDesignerA())).json() as { lastSyncedAt: string | null };
    expect(synced.lastSyncedAt).not.toBeNull();
  });

  it('keeps "no tracking yet" in Shiprocket’s words, and the status stays', async () => {
    const awb = (await bookingRow(ids.shipA2))?.['awb_code'] as string;
    fake.tracking.set(awb, { tracking_data: { track_status: 0, error: 'Aahh! There is no activities found in our DB. Please have some patience it will be updated soon.' } });
    const res = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA2}/shiprocket/track`), asDesignerA());
    expect(res.statusCode).toBe(422);
    expect(res.json().booking.lastError).toMatchObject({ step: 'track', message: 'Aahh! There is no activities found in our DB. Please have some patience it will be updated soon.' });
    expect((await shipmentRow(ids.shipA2)).status).toBe('pickup_pending');
    fake.tracking.delete(awb);
  });

  it('maps only the documented codes onto the shipment’s own four', () => {
    expect([7, 8, 45, 6, 18, 42, 17].map(shipmentStatusFor)).toEqual(['delivered', 'cancelled', 'cancelled', 'in_transit', 'in_transit', 'in_transit', 'in_transit']);
    expect([null, 1, 13, 9, 3, 15].map(shipmentStatusFor)).toEqual([null, null, null, null, null, null]);
  });
});

describe('tracking updates from Shiprocket', () => {
  let connA = '';
  let connB = '';
  beforeAll(async () => {
    const a = await owner.begin(async (tx) => { await tx`select set_config('app.current_org', ${ORG_A}, true)`; return tx<{ id: string }[]>`select id from shiprocket_connections`; });
    connA = a[0]?.id ?? '';
    const connected = await call(app, 'PUT', '/v1/shiprocket/connection', asOwnerB(), { email: API_EMAIL, password: API_PASSWORD, updatesToken: UPDATES_TOKEN_B });
    expect(connected.statusCode).toBe(200);
    connB = (connected.json() as { updates: { address: string } }).updates.address.split('/').at(-1) ?? '';
  });

  it('answers ONE refusal for a wrong token, no token, another studio’s token and an unknown connection', async () => {
    const awb = (await bookingRow(ids.shipA2))?.['awb_code'] as string;
    const body = { awb, shipment_status: 'IN TRANSIT', shipment_status_id: 18 };
    const answers = [
      await update(connA, 'wrong-token-entirely-123', body),
      await update(connA, null, body),
      await update(connA, UPDATES_TOKEN_B, body),
      await update('00000000-0000-4000-8000-000000000000', UPDATES_TOKEN_A, body),
      await update('not-a-uuid', UPDATES_TOKEN_A, body),
    ];
    expect(answers.map((r) => [r.statusCode, r.body])).toEqual(answers.map(() => [401, JSON.stringify({ error: 'not accepted' })]));
    expect((await shipmentRow(ids.shipA2)).status).toBe('pickup_pending');
  });

  it('applies a verified update to the booking whose AWB it names', async () => {
    const awb = (await bookingRow(ids.shipA2))?.['awb_code'] as string;
    const res = await update(connA, UPDATES_TOKEN_A, {
      awb, courier_name: 'Test Courier Surface', current_status: 'IN TRANSIT', current_status_id: 20, shipment_status: 'IN TRANSIT', shipment_status_id: 18,
      current_timestamp: '24 11 2026 11:43:52', etd: '2026-11-26 15:40:19',
      scans: [
        { date: '2026-11-24 11:59:16', status: 'X-UCI', activity: 'Manifested - Manifest uploaded', location: 'Mumbai', 'sr-status': '5', 'sr-status-label': 'MANIFEST GENERATED' },
        { date: '2026-11-24 15:32:17', status: 'X-PPOM', activity: 'In Transit - Shipment picked up', location: 'Mumbai', 'sr-status': '42', 'sr-status-label': 'PICKED UP' },
      ],
    });
    expect([res.statusCode, res.json()]).toEqual([200, { outcome: 'applied' }]);
    const booking = await bookingRow(ids.shipA2);
    expect([booking?.['status_code'], booking?.['status_label'], booking?.['etd']]).toEqual([18, 'IN TRANSIT', '2026-11-26 15:40:19']);
    expect((booking?.['activities'] as { label: string }[]).map((a) => a.label)).toEqual(['PICKED UP', 'MANIFEST GENERATED']);
    expect((await shipmentRow(ids.shipA2)).status).toBe('in_transit');
  });

  it('reaches only the studio it arrived for: studio B’s address with studio A’s AWB touches nothing', async () => {
    const awb = (await bookingRow(ids.shipA1))?.['awb_code'] as string;
    const before = await bookingRow(ids.shipA1);
    const res = await update(connB, UPDATES_TOKEN_B, { awb, shipment_status: 'CANCELED', shipment_status_id: 8 });
    expect([res.statusCode, res.json()]).toEqual([200, { outcome: 'unmatched' }]);
    expect(await bookingRow(ids.shipA1)).toEqual(before);
    expect((await shipmentRow(ids.shipA1)).status).toBe('delivered');
  });

  it('answers 200 to a verified update with no AWB, as Shiprocket asks, and applies nothing', async () => {
    const res = await update(connA, UPDATES_TOKEN_A, { current_status: 'IN TRANSIT' });
    expect([res.statusCode, res.json()]).toEqual([200, { outcome: 'ignored' }]);
  });

  it('lives at an address without the words Shiprocket asks webhooks not to use', () => {
    const address = `${PUBLIC_URL}${UPDATES_PATH}/${connA}`.toLowerCase();
    for (const word of ['shiprocket', 'kartrocket', 'sr', 'kr']) expect(address, word).not.toContain(word);
  });
});

describe('another studio', () => {
  it('cannot book, track or read a shipment of this one', async () => {
    const asB = asOwnerB();
    const book = await call(app, 'POST', `/v1/shipments/${ids.shipA3}/shiprocket/book?projectId=${ids.projectA}`, asB, BOOKING);
    expect(book.statusCode).toBe(404);
    const track = await call(app, 'POST', `/v1/shipments/${ids.shipA1}/shiprocket/track?projectId=${ids.projectA}`, asB);
    expect(track.statusCode).toBe(404);
    const list = await call(app, 'GET', `/v1/shiprocket/bookings?projectId=${ids.projectA}`, asB);
    expect(list.json()).toEqual({ bookings: [] });
    const claimed = await call(app, 'POST', `/v1/shipments/${ids.shipA3}/shiprocket/book?projectId=${ids.projectA}`, { user: ids.ownerB, org: ORG_A }, BOOKING);
    expect(claimed.statusCode).toBe(403);
  });
});

describe('disconnecting', () => {
  it('is for an owner or an admin; afterwards the bookings stay and nothing more can be asked', async () => {
    expect((await call(app, 'DELETE', '/v1/shiprocket/connection', asDesignerA())).statusCode).toBe(403);
    const res = await call(app, 'DELETE', '/v1/shiprocket/connection', asOwnerA());
    expect(res.statusCode).toBe(204);
    expect((await call(app, 'GET', '/v1/shiprocket/connection', asOwnerA())).json()).toMatchObject({ available: true, connected: false, updates: null });
    const track = await call(app, 'POST', inA(`/v1/shipments/${ids.shipA1}/shiprocket/track`), asOwnerA());
    expect(track.statusCode).toBe(409);
    expect(track.json().message).toBe(SHIPROCKET_NOT_CONNECTED);
    const list = await call(app, 'GET', inA('/v1/shiprocket/bookings'), asOwnerA());
    expect((list.json().bookings as unknown[]).length).toBe(2);
  });
});

describe('no secret leaves the server', () => {
  const secrets = (): [string, string][] => [
    ['the API password', API_PASSWORD], ['studio A’s update token', UPDATES_TOKEN_A], ['studio B’s update token', UPDATES_TOKEN_B],
    ['the server key', RAW_KEY], ...fake.issued.map((t, i): [string, string] => [`Shiprocket token ${i + 1}`, t]),
  ];

  it('collected answers and log lines to search — a search over nothing proves nothing', () => {
    expect(answered.length).toBeGreaterThan(40);
    expect(logged.length).toBeGreaterThan(40);
    expect(fake.issued.length).toBeGreaterThan(2);
  });

  it('is in no response', () => {
    const leaks = secrets().filter(([, value]) => answered.some((body) => body.includes(value))).map(([name]) => name);
    expect(leaks).toEqual([]);
  });

  it('is in no log line, and nothing in the log is shaped like a key', () => {
    const leaks = secrets().filter(([, value]) => logged.some((line) => line.includes(value))).map(([name]) => name);
    expect(leaks).toEqual([]);
    const shaped = KEY_SHAPES.filter(([, shape]) => logged.some((line) => shape.test(line))).map(([name]) => name);
    expect(shaped).toEqual([]);
  });
});
