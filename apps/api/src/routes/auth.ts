/**
 * POST /v1/auth/login — the only way to obtain a token.
 *
 * ── IT ISSUES NO QUERY, AND THAT IS THE POINT ──
 *
 * Every other route in this package runs inside `withOrgContext` because it
 * must. This one runs inside nothing, because it has nothing to read: the
 * credential is in configuration and so is the identity. An unauthenticated
 * endpoint that cannot reach the database cannot be an oracle for anything in
 * it — no user enumeration, no timing difference between a row that exists and
 * one that does not, no way to make it hold a pooled connection open.
 *
 * `test/login-touches-no-database.test.ts` asserts it by failing the login if
 * a single query is issued. It is a property, not a coincidence.
 *
 * ── WHAT THIS DOES NOT DO ──
 *
 * A JWT cannot be revoked. There is no session table, no refresh endpoint and
 * no deny-list, so a stolen token stays valid until it expires and nothing can
 * stop it. THE EXPIRY IS THE ENTIRE CONTAINMENT WINDOW, which is why it is two
 * hours rather than the twelve the dev shim used: long enough for an editing
 * session, short enough that a token lifted in the morning is useless by
 * lunch. The cookie's max-age is set to the same number, so a cookie never
 * outlives its token (silent 401s) and a token never outlives its cookie (a
 * live credential nobody cleared).
 */
import { createHmac } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AuthConfig } from '../auth/boot.js';
import { verifyCredential } from '../auth/credential.js';
import { clientKey, type LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';

/** Two hours. See the header — with no revocation, this IS the blast radius. */
export const TOKEN_TTL_SECONDS = 2 * 60 * 60;

/**
 * EVERY FAILURE SAYS EXACTLY THIS.
 *
 * Wrong email, wrong password, unknown field, malformed body — one status, one
 * body, one shape. Anything that varies is a probe target, and with a single
 * credential the email is the higher-value half: an endpoint that answers
 * faster or differently for an unknown address hands over the known one.
 */
export const REFUSED = { error: 'email or password is incorrect' } as const;

const ALLOWED_FIELDS = new Set(['email', 'password']);

function mintToken(userId: string, secret: string, issuedAtSeconds: number): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: userId,
    iat: issuedAtSeconds,
    exp: issuedAtSeconds + TOKEN_TTL_SECONDS,
  })}`;
  return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
}

/**
 * Is this request on a secure connection?
 *
 * ── NOT `NODE_ENV === 'production'`, DELIBERATELY ──
 *
 * That was the first version and it is a proxy for the thing that matters.
 * `NODE_ENV` is a fact about the BUILD; `Secure` is a claim about the
 * TRANSPORT. Where the two disagree — a production box with the variable
 * unset, a staging deploy, a container inheriting a default — the session
 * cookie ships without `Secure` and nothing anywhere says so.
 *
 * So this is keyed on the connection itself: TLS terminated here, or an
 * `x-forwarded-proto` of https from a proxy we were explicitly told to trust.
 * Unknown is treated as not-secure, which is the safe direction to be wrong
 * in: a `Secure` cookie sent over plain http is dropped by the browser, which
 * is a visible failure somebody fixes in a minute, while a non-secure cookie
 * over https is an invisible one that ships a session in the clear.
 */
export function isSecureConnection(request: FastifyRequest, trustProxy: boolean): boolean {
  if (request.protocol === 'https') return true;
  if (!trustProxy) return false;
  const raw = request.headers['x-forwarded-proto'];
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (typeof header !== 'string') return false;
  // The leftmost entry is what the OUTERMOST proxy saw — the client's protocol.
  return header.split(',')[0]?.trim().toLowerCase() === 'https';
}

export interface AuthRouteOptions {
  /**
   * The credential, or null when none is configured.
   *
   * ── REGISTERED IN EVERY ENVIRONMENT, INCLUDING THIS ONE ──
   *
   * The first version registered the route only when a credential existed, so
   * an unconfigured server answered 404. The obscurity that bought does not
   * exist: the web app serves a visible sign-in form, so anybody who wants to
   * know there is a login loads the page. And the cost is real — a route table
   * that differs by environment is the same environment-as-proxy shape that was
   * removed from the `Secure` flag, and it leaves a visible form pointing at an
   * endpoint that is not there.
   *
   * So it always exists, and with no credential it refuses exactly as a wrong
   * password does. NOT "the login is not configured": that sentence is a leak
   * worth preventing, because it tells an unauthenticated caller the difference
   * between a server with no credential and one whose password they have not
   * guessed. `server.ts` says which variables are unset in the BOOT LOG, where
   * a developer can see it and a caller cannot.
   */
  config: AuthConfig | null;
  jwtSecret: string;
  throttle: LoginThrottle;
  throttleConfig: ThrottleConfig;
  /**
   * Whether `x-forwarded-proto` may be believed. Same configuration that
   * decides the throttle key: if we do not know who is in front of us, we do
   * not believe anything they claim to have added.
   */
  trustProxy: boolean;
  /** Injectable so a test can drive the backoff without sleeping. */
  now?: () => number;
}

export function registerAuth(app: FastifyInstance, options: AuthRouteOptions): void {
  const now = options.now ?? (() => Date.now());

  app.post('/v1/auth/login', async (request, reply) => {
    const at = now();
    const key = clientKey(request, options.throttleConfig);

    const gate = options.throttle.check(key, at);
    if (!gate.ok) {
      /*
       * 429, and the only extra thing it carries is how long to wait. "Too
       * many attempts for this account" would confirm the account — and there
       * is exactly one.
       */
      return reply.code(429)
        .header('retry-after', String(gate.retryAfterSeconds))
        .send({ error: 'too many attempts', retryAfterSeconds: gate.retryAfterSeconds });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;

    /*
     * NO CREDENTIAL CONFIGURED — refuse as though the password were wrong, and
     * do the same WORK, because the timing is as much of a tell as the words.
     * `verifyCredential` against a config that cannot match still runs argon2id
     * once, so an unconfigured server and a wrong guess are indistinguishable
     * from outside.
     */
    if (options.config === null) {
      await verifyCredential(
        { email: '\u0000unconfigured', passwordHash: '' },
        { email: body['email'], password: body['password'] },
      );
      options.throttle.fail(key, at);
      return reply.code(401).send(REFUSED);
    }

    const unknownFields = Object.keys(body).filter((f) => !ALLOWED_FIELDS.has(f));
    if (unknownFields.length > 0) {
      /*
       * REFUSED WITH THE SAME BODY as a wrong password, unlike every other
       * route in this package. Elsewhere naming the unknown field is a
       * kindness to a developer; here it is a reply that varies with the
       * request, on the one endpoint anybody can reach.
       */
      options.throttle.fail(key, at);
      return reply.code(401).send(REFUSED);
    }

    const ok = await verifyCredential(options.config, {
      email: body['email'], password: body['password'],
    });

    if (!ok) {
      options.throttle.fail(key, at);
      return reply.code(401).send(REFUSED);
    }

    options.throttle.succeed(key, at);
    return reply.code(200).send({
      token: mintToken(options.config.userId, options.jwtSecret, Math.floor(at / 1000)),
      orgId: options.config.orgId,
      projectId: options.config.projectId,
      expiresInSeconds: TOKEN_TTL_SECONDS,
      /*
       * WHETHER THE COOKIE MAY CARRY `Secure`, decided from the connection
       * this request actually arrived on. The web tier sets the cookies but
       * does not decide this for itself — one answer, computed where the
       * transport is visible, so the two tiers cannot disagree.
       */
      secure: isSecureConnection(request, options.trustProxy),
    });
  });
}
