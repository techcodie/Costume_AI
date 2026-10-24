/**
 * The one credential: what it accepts, what it refuses, and what it never says.
 */
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readAuthConfig, verifyIdentity, AuthMisconfigured } from '../src/auth/boot.js';
import { hashPassword, looksLikeArgon2id, ARGON2_MEMORY_KIB } from '../src/auth/credential.js';
import { clientKey, readTrustedProxyHops, LoginThrottle, GLOBAL_PER_MINUTE, FREE_ATTEMPTS } from '../src/auth/throttle.js';
import { isSecureConnection, TOKEN_TTL_SECONDS } from '../src/routes/auth.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '33330000-aaaa-4aaa-8aaa-aaaa00003333';
const PROJECT = '44440000-bbbb-4bbb-8bbb-bbbb00004444';
const EMAIL = 'Operator@Costume.Test';
const PASSWORD = 'a password long enough to be real';

let app: FastifyInstance;
let userId = '';
let hash = '';
/*
 * THE INJECTED CLOCK STARTS AT REAL TIME, and that is not cosmetic.
 *
 * A fixed date in the past mints tokens whose `exp` is already behind the
 * verifier's real `Date.now()`, so every one of them is born expired and the
 * end-to-end assertion fails for a reason that has nothing to do with the
 * login. The clock is injectable so BACKOFF can be driven without sleeping,
 * not so time can be fictional.
 */
let clock = Date.now();

const login = (payload: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url: '/v1/auth/login', payload: payload as never, headers });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Solo')`;
    const [u] = await owner<{ id: string }[]>`
      insert into users (email) values (${'operator@costume.test'}) returning id`;
    userId = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}, 'owner')`;
    await owner`insert into projects (id, org_id, title) values (${PROJECT}, ${ORG}, 'Solo Feature')`;
  } finally {
    await owner.end({ timeout: 5 });
  }

  hash = await hashPassword(PASSWORD, randomBytes(16));
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
    auth: { email: EMAIL, passwordHash: hash, userId, orgId: ORG, projectId: PROJECT },
    throttle: { trustedProxyHops: 1 },
    now: () => clock,
  });
}, 180_000);

afterAll(async () => { await app?.close(); });

/*
 * PAST THE GLOBAL WINDOW BEFORE EACH TEST.
 *
 * The cap is 10 attempts a minute across the whole endpoint, and it is
 * deliberately not per-test — a frozen clock means one 60-second window for
 * the entire file, and the later tests 429 on a limit the earlier ones used
 * up. Advancing is what a minute passing looks like.
 */
beforeEach(() => { clock += 61_000; });

describe('signing in', () => {
  it('accepts the credential and mints a token for the configured identity', async () => {
    const response = await login({ email: 'operator@costume.test', password: PASSWORD });
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as {
      token: string; orgId: string; projectId: string; expiresInSeconds: number;
    };
    expect(body.orgId).toBe(ORG);
    expect(body.projectId).toBe(PROJECT);
    expect(body.expiresInSeconds).toBe(TOKEN_TTL_SECONDS);

    // THE TOKEN IS THE ONE THE API ITSELF ACCEPTS — end to end, not by shape.
    const used = await app.inject({
      method: 'GET', url: `/v1/projects/${PROJECT}/scripts`,
      headers: { authorization: `Bearer ${body.token}`, 'x-org-id': ORG },
    });
    expect(used.statusCode, used.body).toBe(200);
  }, 60_000);

  it('is two hours, because expiry is the only revocation there is', async () => {
    const response = await login({ email: 'operator@costume.test', password: PASSWORD });
    const { token } = response.json() as { token: string };
    const claims = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as { exp: number; iat: number; sub: string };
    expect(claims.exp - claims.iat).toBe(2 * 60 * 60);
    expect(claims.sub).toBe(userId);
  }, 60_000);

  it('normalises case and surrounding space on the email, on both sides', async () => {
    const response = await login({ email: '  OPERATOR@costume.TEST  ', password: PASSWORD });
    expect(response.statusCode, response.body).toBe(200);
  }, 60_000);
});

describe('refusing, indistinguishably', () => {
  /*
   * ── THE PROPERTY THAT MATTERS MOST ON THIS ENDPOINT ──
   *
   * With one credential the EMAIL is the higher-value half: an attacker who
   * learns the address has halved the problem. So a wrong email and a wrong
   * password must be the same event from outside — same status, same body, and
   * same work done, since argon2id dominates the timing by orders of magnitude
   * and skipping it on an email miss would answer in microseconds.
   */
  it('answers a wrong email and a wrong password identically', async () => {
    const wrongPassword = await login({ email: 'operator@costume.test', password: 'wrong' });
    const wrongEmail = await login({ email: 'someone@else.test', password: PASSWORD });
    const bothWrong = await login({ email: 'someone@else.test', password: 'wrong' });

    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongEmail.statusCode).toBe(wrongPassword.statusCode);
    expect(bothWrong.statusCode).toBe(wrongPassword.statusCode);
    expect(wrongEmail.body).toBe(wrongPassword.body);
    expect(bothWrong.body).toBe(wrongPassword.body);
    // One body, and it names neither which field nor which half was wrong.
    expect(wrongPassword.json()).toEqual({ error: 'email or password is incorrect' });
  }, 60_000);

  it('runs the hash even when the email does not match', async () => {
    /*
     * TIMING, MEASURED AS A RATIO rather than against a threshold — an absolute
     * millisecond bound is a benchmark of the machine, not a property of the
     * code. argon2id at m=19456 takes tens of milliseconds; a skipped hash
     * takes microseconds. If the two differ by more than 4x, the work is not
     * being done on both paths.
     */
    const time = async (payload: unknown): Promise<number> => {
      const started = process.hrtime.bigint();
      await login(payload);
      return Number(process.hrtime.bigint() - started) / 1e6;
    };
    // Warm first — the first argon2 call pays for the wasm instantiation.
    await time({ email: 'operator@costume.test', password: 'warm' });

    const missPassword = await time({ email: 'operator@costume.test', password: 'wrong' });
    const missEmail = await time({ email: 'nobody@else.test', password: 'wrong' });

    const ratio = Math.max(missPassword, missEmail) / Math.max(1, Math.min(missPassword, missEmail));
    expect(
      ratio,
      `email-miss ${missEmail.toFixed(1)}ms vs password-miss ${missPassword.toFixed(1)}ms — `
      + 'the hash is being skipped on one path',
    ).toBeLessThan(4);
  }, 60_000);

  it('refuses an unknown field with the same body, not a helpful one', async () => {
    const response = await login({ email: 'operator@costume.test', password: PASSWORD, role: 'admin' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'email or password is incorrect' });
  }, 60_000);

  it('refuses a missing or wrongly-typed body without saying which', async () => {
    for (const payload of [{}, { email: 1, password: 2 }, { email: null }]) {
      const response = await login(payload);
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'email or password is incorrect' });
    }
  }, 60_000);
});

describe('the throttle', () => {
  /*
   * NO LOCKOUT. With one credential a lockout is permanent denial of service
   * on the only account, triggerable by anyone. So this asserts the OPPOSITE
   * of the usual property: that the door reopens.
   */
  it('backs off after repeated failures and then lets the right password through', () => {
    const throttle = new LoginThrottle({ trustedProxyHops: 0 });
    let t = 0;
    for (let i = 0; i < FREE_ATTEMPTS; i += 1) {
      expect(throttle.check('1.2.3.4', t).ok, `attempt ${i + 1} must be free`).toBe(true);
      throttle.fail('1.2.3.4', t);
    }
    throttle.fail('1.2.3.4', t);
    const blocked = throttle.check('1.2.3.4', t);
    expect(blocked.ok).toBe(false);

    // IT REOPENS. Nothing here is permanent.
    t += 10 * 60 * 1000;
    expect(throttle.check('1.2.3.4', t).ok).toBe(true);
  });

  it('holds the global cap whoever is asking, so a per-IP miss cannot remove it', () => {
    const throttle = new LoginThrottle({ trustedProxyHops: undefined });
    let allowed = 0;
    for (let i = 0; i < GLOBAL_PER_MINUTE * 3; i += 1) {
      if (throttle.check(null, 0).ok) allowed += 1;
    }
    expect(allowed).toBe(GLOBAL_PER_MINUTE);
  });

  it('one source cannot lock out another', () => {
    const throttle = new LoginThrottle({ trustedProxyHops: 0 });
    for (let i = 0; i < 20; i += 1) throttle.fail('attacker', 0);
    expect(throttle.check('attacker', 0).ok).toBe(false);
    expect(throttle.check('someone-else', 0).ok, 'a second source must be unaffected').toBe(true);
  });
});

describe('the throttle key behind a proxy', () => {
  const req = (headers: Record<string, string>, remote = '10.0.0.1') =>
    ({ headers, socket: { remoteAddress: remote } }) as never;

  it('keys on the socket when nothing is in front', () => {
    expect(clientKey(req({}), { trustedProxyHops: 0 })).toBe('10.0.0.1');
  });

  /*
   * COUNTED FROM THE RIGHT. The rightmost entry was appended by the proxy
   * nearest us; everything further left was supplied by the caller. Counting
   * from the LEFT is the classic version of this bug, and the left end is
   * exactly what an attacker writes.
   */
  it('takes the entry the trusted proxy observed, never the one the caller wrote', () => {
    const forged = { 'x-forwarded-for': '9.9.9.9, 203.0.113.5' };
    expect(clientKey(req(forged), { trustedProxyHops: 1 })).toBe('203.0.113.5');
  });

  it('a caller cannot mint a fresh bucket per request by padding the header', () => {
    const seen = new Set<string | null>();
    for (const forged of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) {
      seen.add(clientKey(req({ 'x-forwarded-for': `${forged}, 203.0.113.5` }), { trustedProxyHops: 1 }));
    }
    expect(seen.size, 'every forged prefix must land in the SAME bucket').toBe(1);
    expect([...seen]).toEqual(['203.0.113.5']);
  });

  /*
   * UNCONFIGURED IS NOT ZERO. Defaulting to "nothing in front" behind a proxy
   * puts the whole internet in one bucket; defaulting to "one in front" with
   * nothing in front lets a caller choose its own bucket with a header. Both
   * are silent, so neither is guessed.
   */
  it('refuses to guess when the proxy setting is absent, and falls back to the cap', () => {
    expect(clientKey(req({ 'x-forwarded-for': '1.2.3.4' }), { trustedProxyHops: undefined })).toBeNull();
    expect(new LoginThrottle({ trustedProxyHops: undefined }).mode).toBe('global-only');
    expect(new LoginThrottle({ trustedProxyHops: 0 }).mode).toBe('per-ip');
  });

  it('reads the setting strictly, and absent is absent rather than 0', () => {
    expect(readTrustedProxyHops({}).hops).toBeUndefined();
    expect(readTrustedProxyHops({ TRUSTED_PROXY_HOPS: '' }).hops).toBeUndefined();
    expect(readTrustedProxyHops({ TRUSTED_PROXY_HOPS: '0' }).hops).toBe(0);
    expect(readTrustedProxyHops({ TRUSTED_PROXY_HOPS: '2' }).hops).toBe(2);
    expect(readTrustedProxyHops({ TRUSTED_PROXY_HOPS: 'yes' }).invalid).toBe(true);
    expect(readTrustedProxyHops({ TRUSTED_PROXY_HOPS: '-1' }).invalid).toBe(true);
  });
});

/**
 * ── THE BUG THIS FILE EXISTS TO STOP COMING BACK ──
 *
 * `TRUSTED_PROXY_HOPS` was 0 in development, which reads as "nothing is in
 * front of us" and was false: the web app proxies /api/login to this process,
 * so the socket peer is always the Next.js server. Measured end to end through
 * the real stack, two different clients produced the SAME bucket key:
 *
 *   hops=0  socket=127.0.0.1  xff=203.0.113.11  => BUCKET KEY=127.0.0.1
 *   hops=0  socket=127.0.0.1  xff=203.0.113.22  => BUCKET KEY=127.0.0.1
 *
 * The per-IP limit was silently a second global cap. Reading the code did not
 * show it; driving it did.
 */
describe('two clients behind the web app get two buckets', () => {
  const viaWebApp = (clientXff: string) => ({
    // What the API actually sees: the socket is the Next.js server, every time.
    headers: { 'x-forwarded-for': clientXff },
    socket: { remoteAddress: '127.0.0.1' },
  }) as never;

  it('COLLAPSES at hops=0 — the measured defect, pinned', () => {
    const a = clientKey(viaWebApp('203.0.113.11'), { trustedProxyHops: 0 });
    const b = clientKey(viaWebApp('203.0.113.22'), { trustedProxyHops: 0 });
    expect(a).toBe('127.0.0.1');
    expect(a, 'hops=0 behind the web app puts every client in one bucket').toBe(b);
  });

  it('separates at hops=1, which is what the web app topology needs', () => {
    const a = clientKey(viaWebApp('203.0.113.11'), { trustedProxyHops: 1 });
    const b = clientKey(viaWebApp('203.0.113.22'), { trustedProxyHops: 1 });
    expect(a).toBe('203.0.113.11');
    expect(b).toBe('203.0.113.22');
    expect(a).not.toBe(b);
  });

  /*
   * TOO HIGH IS NOT SAFE EITHER, and this is the half that surprised. With a
   * chain long enough, an over-large hop count walks LEFT into the part the
   * CLIENT writes, so an attacker picks their own bucket by varying a prefix.
   */
  it('reads an attacker-controlled entry when hops is too high', () => {
    const forged = viaWebApp('1.2.3.4, 203.0.113.11');
    expect(clientKey(forged, { trustedProxyHops: 1 })).toBe('203.0.113.11');
    expect(
      clientKey(forged, { trustedProxyHops: 2 }),
      'one hop too many and the key is whatever the caller typed',
    ).toBe('1.2.3.4');
  });

  /*
   * AND THE GLOBAL CAP IS THE FLOOR UNDER BOTH MISTAKES. Measured: 18 attempts
   * with a fresh forged prefix each time gave 7 x 401 then 11 x 429.
   */
  it('still caps the endpoint when the per-IP key is defeated entirely', () => {
    const throttle = new LoginThrottle({ trustedProxyHops: 2 });
    let allowed = 0;
    for (let i = 0; i < 40; i += 1) {
      if (throttle.check(`attacker-picked-${i}`, 0).ok) allowed += 1;
    }
    expect(allowed, 'a fresh bucket per request must still hit the global cap')
      .toBe(GLOBAL_PER_MINUTE);
  });
});

describe('with no credential configured', () => {
  let bare: FastifyInstance;

  beforeAll(async () => {
    bare = await buildServer({
      databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
      throttle: { trustedProxyHops: 1 },
    });
  }, 120_000);

  afterAll(async () => { await bare?.close(); });

  const attempt = (payload: unknown) => bare.inject({
    method: 'POST', url: '/v1/auth/login', payload: payload as never,
    headers: { 'x-forwarded-for': `10.9.9.${Math.floor(Math.random() * 200) + 1}` },
  });

  /*
   * REGISTERED, NOT 404. The route used to exist only when a credential did,
   * which made the route table an environment-dependent thing and left the
   * visible sign-in form pointing at nothing.
   */
  it('still answers, rather than 404ing', async () => {
    const response = await attempt({ email: 'a@b.c', password: 'x' });
    expect(response.statusCode).not.toBe(404);
    expect(response.statusCode).toBe(401);
  }, 60_000);

  it('refuses with the SAME body as a wrong password — never "not configured"', async () => {
    const response = await attempt({ email: 'a@b.c', password: 'x' });
    expect(response.json()).toEqual({ error: 'email or password is incorrect' });
    expect(response.body).not.toMatch(/configur/i);
    expect(response.body).not.toMatch(/AUTH_/);
  }, 60_000);

  it('never mints a token', async () => {
    const response = await attempt({ email: 'a@b.c', password: 'x' });
    expect(response.body).not.toMatch(/token/);
  }, 60_000);
});

describe('the Secure cookie flag', () => {
  const req = (protocol: string, headers: Record<string, string> = {}) =>
    ({ protocol, headers }) as never;

  /*
   * ── THE IMPOSSIBILITY, ASSERTED ACROSS EVERY NODE_ENV ──
   *
   * The first version keyed this on `NODE_ENV !== 'production'`, which is a
   * proxy: NODE_ENV is a fact about the BUILD and Secure is a claim about the
   * TRANSPORT. Where they disagree — an unset variable on a real box, a
   * staging deploy, a container default — the session cookie ships without
   * Secure and nothing says so.
   *
   * So the property is not "production gets Secure". It is "HTTPS ALWAYS gets
   * Secure", and the loop over NODE_ENV is what makes that a property rather
   * than a coincidence of the environment the test happened to run in.
   */
  it('is set for an HTTPS request whatever NODE_ENV says', () => {
    const saved = process.env['NODE_ENV'];
    try {
      for (const env of ['production', 'development', 'test', undefined]) {
        if (env === undefined) delete process.env['NODE_ENV'];
        else process.env['NODE_ENV'] = env;

        expect(
          isSecureConnection(req('https'), false),
          `direct TLS must be Secure under NODE_ENV=${String(env)}`,
        ).toBe(true);
        expect(
          isSecureConnection(req('http', { 'x-forwarded-proto': 'https' }), true),
          `terminated TLS must be Secure under NODE_ENV=${String(env)}`,
        ).toBe(true);
      }
    } finally {
      if (saved === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = saved;
    }
  });

  it('is NOT set on plain http, so a dev cookie is not silently dropped', () => {
    expect(isSecureConnection(req('http'), false)).toBe(false);
    expect(isSecureConnection(req('http'), true)).toBe(false);
  });

  it('ignores x-forwarded-proto from a proxy it was not told to trust', () => {
    expect(
      isSecureConnection(req('http', { 'x-forwarded-proto': 'https' }), false),
      'an untrusted header must not be able to claim the connection is secure',
    ).toBe(false);
  });

  it('reads the client end of the proto chain, not the nearest hop', () => {
    expect(isSecureConnection(req('http', { 'x-forwarded-proto': 'https, http' }), true)).toBe(true);
    expect(isSecureConnection(req('http', { 'x-forwarded-proto': 'http, https' }), true)).toBe(false);
  });
});

describe('the boot guards', () => {
  it('throws under production when the credential is absent', () => {
    expect(() => readAuthConfig({ NODE_ENV: 'production' }))
      .toThrow(AuthMisconfigured);
  });

  it('returns null outside production when nothing is set — the shim is still allowed', () => {
    expect(readAuthConfig({ NODE_ENV: 'development' })).toBeNull();
  });

  it('throws on a HALF-configured credential, production or not', () => {
    expect(() => readAuthConfig({ NODE_ENV: 'development', AUTH_EMAIL: 'a@b.c' }))
      .toThrow(/half-configured/i);
  });

  it('refuses a hash that is not argon2id at the configured cost', () => {
    const base = {
      NODE_ENV: 'production',
      AUTH_EMAIL: 'a@b.c',
      AUTH_USER_ID: '00000000-0000-4000-8000-000000000001',
      AUTH_ORG_ID: '00000000-0000-4000-8000-000000000002',
      AUTH_PROJECT_ID: '00000000-0000-4000-8000-000000000003',
    };
    expect(() => readAuthConfig({ ...base, AUTH_PASSWORD_HASH: 'not-a-hash' }))
      .toThrow(/argon2id/);
    // Right algorithm, too cheap — the case a copied-from-elsewhere hash hits.
    expect(() => readAuthConfig({
      ...base, AUTH_PASSWORD_HASH: '$argon2id$v=19$m=4096,t=1,p=1$abc$def',
    })).toThrow(/argon2id/);
    expect(looksLikeArgon2id(`$argon2id$v=19$m=${ARGON2_MEMORY_KIB},t=2,p=1$abc$def`)).toBe(true);
  });

  it('accepts a complete, correctly-hashed configuration', () => {
    const config = readAuthConfig({
      NODE_ENV: 'production',
      AUTH_EMAIL: 'a@b.c',
      AUTH_PASSWORD_HASH: hash,
      AUTH_USER_ID: userId,
      AUTH_ORG_ID: ORG,
      AUTH_PROJECT_ID: PROJECT,
    });
    expect(config?.orgId).toBe(ORG);
  });

  /*
   * ── THE IDENTITY IS CHECKED AGAINST THE DATABASE, ONCE, AT BOOT ──
   *
   * Without this a typo mints a perfectly valid JWT for an identity that
   * resolves to nothing, and every request then 403s from `withOrgContext`
   * with a message about membership — which reads as a broken authorisation
   * layer rather than a mistyped variable.
   */
  it('accepts an identity that exists', async () => {
    await expect(verifyIdentity(
      { email: 'a@b.c', passwordHash: hash, userId, orgId: ORG, projectId: PROJECT },
      OWNER_URL,
    )).resolves.toBeUndefined();
  }, 60_000);

  it('names which of the four is wrong, rather than failing later and vaguely', async () => {
    const good = { email: 'a@b.c', passwordHash: hash, userId, orgId: ORG, projectId: PROJECT };
    const absent = '00000000-0000-4000-8000-0000000000ff';

    await expect(verifyIdentity({ ...good, userId: absent }, OWNER_URL))
      .rejects.toThrow(/AUTH_USER_ID names no user/);
    await expect(verifyIdentity({ ...good, orgId: absent }, OWNER_URL))
      .rejects.toThrow(/AUTH_ORG_ID names no organisation/);
    await expect(verifyIdentity({ ...good, projectId: absent }, OWNER_URL))
      .rejects.toThrow(/AUTH_PROJECT_ID names no project/);
  }, 60_000);
});
