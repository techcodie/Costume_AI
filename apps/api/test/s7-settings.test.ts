/**
 * SIR'S 7 DECEMBER SETTINGS — what the page reads and writes that is new (0181; routes/me-cms.ts, nav.ts).
 *
 * Pinned, each as an effect read back from the database:
 *   - "What should we call you?" is stored on the person's own row, and only theirs;
 *   - left out of a save it is left as it is; blank clears it; too long is refused by its sentence and writes nothing;
 *   - /v1/me carries it, for the greetings;
 *   - the Account section's "Password" row reads when the password was last set, from the credential row.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { CALL_NAME_REFUSED } from '../src/routes/me-cms.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const PASSWORD = 'bias-cut chiffon panel 7';

let app: FastifyInstance;
let owner: postgres.Sql;
interface Person { token: string; orgId: string; userId: string }
let mira: Person;
let noor: Person;

async function signUp(email: string, name: string): Promise<Person> {
  const r = await app.inject({ method: 'POST', url: '/v1/auth/signup', payload: { persona: 'designer', name, email, password: PASSWORD, answers: {} } });
  expect(r.statusCode, r.body).toBe(201);
  const body = r.json() as { token: string; orgId: string };
  const [u] = await owner<{ id: string }[]>`select id from users where email = ${email}`;
  return { token: body.token, orgId: body.orgId, userId: u?.id ?? '' };
}

const as = (p: Person) => ({ authorization: `Bearer ${p.token}`, 'x-org-id': p.orgId });
const place = { phone: '+91 98200 11223', country: 'India', state: 'Maharashtra', city: 'Pune' };
const callNameOf = async (p: Person): Promise<string | null | undefined> =>
  (await owner<{ call_name: string | null }[]>`select call_name from users where id = ${p.userId}::uuid`)[0]?.call_name;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
  mira = await signUp('mira@settings.test', 'Mira Deshpande');
  noor = await signUp('noor@settings.test', 'Noor Kazmi');
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('what should we call you', () => {
  it('is unset for a new account, and says so as null', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/me/place', headers: as(mira) });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().callName).toBeNull();
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: as(mira) })).json().callName).toBeNull();
  });

  it('is written to the person’s own row with the place, and only theirs', async () => {
    const r = await app.inject({ method: 'PUT', url: '/v1/me/place', headers: as(mira), payload: { ...place, callName: '  Mira  ' } });
    expect(r.statusCode, r.body).toBe(200);
    expect(await callNameOf(mira)).toBe('Mira');
    expect(await callNameOf(noor)).toBeNull();
    const [row] = await owner<{ city: string | null }[]>`select city from users where id = ${mira.userId}::uuid`;
    expect(row?.city).toBe('Pune');
    // The greetings read it from /v1/me.
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: as(mira) })).json().callName).toBe('Mira');
    expect((await app.inject({ method: 'GET', url: '/v1/me/place', headers: as(mira) })).json().callName).toBe('Mira');
  });

  it('left out of a save, it is left as it is', async () => {
    const r = await app.inject({ method: 'PUT', url: '/v1/me/place', headers: as(mira), payload: { ...place, city: 'Mumbai' } });
    expect(r.statusCode, r.body).toBe(200);
    expect(await callNameOf(mira)).toBe('Mira');
    const [row] = await owner<{ city: string | null }[]>`select city from users where id = ${mira.userId}::uuid`;
    expect(row?.city).toBe('Mumbai');
  });

  it('too long is refused by its sentence, and nothing of the save is written', async () => {
    const r = await app.inject({ method: 'PUT', url: '/v1/me/place', headers: as(mira), payload: { ...place, city: 'Nagpur', callName: 'M'.repeat(61) } });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: CALL_NAME_REFUSED });
    expect(await callNameOf(mira)).toBe('Mira');
    const [row] = await owner<{ city: string | null }[]>`select city from users where id = ${mira.userId}::uuid`;
    expect(row?.city).toBe('Mumbai');
  });

  it('a name that is not text is refused the same way', async () => {
    const r = await app.inject({ method: 'PUT', url: '/v1/me/place', headers: as(mira), payload: { ...place, callName: 42 } });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: CALL_NAME_REFUSED });
    expect(await callNameOf(mira)).toBe('Mira');
  });

  it('blank clears it, so the full name greets again', async () => {
    const r = await app.inject({ method: 'PUT', url: '/v1/me/place', headers: as(mira), payload: { ...place, callName: '   ' } });
    expect(r.statusCode, r.body).toBe(200);
    expect(await callNameOf(mira)).toBeNull();
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: as(mira) })).json()).toMatchObject({ callName: null, displayName: 'Mira Deshpande' });
  });
});

describe('when the password was last set', () => {
  it('is the credential row’s own time, read by the person alone', async () => {
    await owner`update user_credentials set updated_at = '2026-10-02T09:30:00Z' where user_id = ${mira.userId}::uuid`;
    const r = await app.inject({ method: 'GET', url: '/v1/me/place', headers: as(mira) });
    expect(r.statusCode, r.body).toBe(200);
    expect(new Date(r.json().passwordSetAt as string).toISOString()).toBe('2026-10-02T09:30:00.000Z');
    // Another person reads their own, never Mira's.
    const other = (await app.inject({ method: 'GET', url: '/v1/me/place', headers: as(noor) })).json();
    expect(new Date(other.passwordSetAt as string).toISOString()).not.toBe('2026-10-02T09:30:00.000Z');
  });

  it('moves when the password is changed', async () => {
    const changed = await app.inject({ method: 'POST', url: '/v1/auth/password', headers: as(noor), payload: { current: PASSWORD, next: 'a new hem line for noor 9' } });
    expect(changed.statusCode, changed.body).toBe(200);
    const fresh = changed.json() as { token: string; orgId: string };
    const [cred] = await owner<{ updated_at: Date }[]>`select updated_at from user_credentials where user_id = ${noor.userId}::uuid`;
    const r = await app.inject({ method: 'GET', url: '/v1/me/place', headers: { authorization: `Bearer ${fresh.token}`, 'x-org-id': fresh.orgId } });
    expect(r.statusCode, r.body).toBe(200);
    expect(new Date(r.json().passwordSetAt as string).toISOString()).toBe(cred?.updated_at.toISOString());
  });
});
