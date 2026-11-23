/**
 * THE WORKSHOP'S WAY IN — PROPOSAL, Update 3, Prompt 4b (D8 = A). Migration 0115.
 *
 *   POST /v1/tailor/enter   { token } → a workshop token, admitted only to /v1/tailor/*
 *
 * ── THE ONE UNAUTHENTICATED PATH THAT QUERIES THE DATABASE ──
 *
 * `POST /v1/auth/login` issues no query at all, and
 * test/login-touches-no-database.test.ts keeps asserting that. That test is not
 * widened to cover this route, because this route cannot honour it: what it is
 * given is a link, a link is a row, and the only way to know a row is live is to
 * read it. What it does instead:
 *
 *  - it runs behind its own LoginThrottle, keyed exactly as the login's is;
 *  - a malformed link, an unknown one, a revoked one and a retired workshop's
 *    all get the same status and the same body;
 *  - the lookup runs inside the org policy every other query obeys, because the
 *    link names its organisation (desk-context.ts, 0115).
 */
import { createHmac } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { clientKey, type LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import { WORKSHOP_TOKEN_TTL_SECONDS, parseLinkToken, type WorkshopToken } from '../tailor/desk-context.js';
import { isSecureConnection } from './auth.js';

/** Every refusal says exactly this: a link that is wrong in any way looks like any other. */
export const LINK_REFUSED = { error: 'This link does not open a workshop desk. Ask for a new one.' } as const;

export interface TailorEnterOptions {
  /** The live link for this secret in this organisation, or null — see desk-context.ts `enterByLink`. */
  enter: (orgId: string, secret: string) => Promise<{ vendorId: string; linkId: string; vendorName: string } | null>;
  jwtSecret: string;
  throttle: LoginThrottle;
  throttleConfig: ThrottleConfig;
  trustProxy: boolean;
  now?: () => number;
}

/** An HS256 token like a member's (routes/auth.ts), carrying the workshop instead of a user. Also minted for a desk a tailor's account keeps (routes/workshop-account.ts). */
export function mintWorkshopToken(claims: Omit<WorkshopToken, 'sub'> & { sub: string }, secret: string, issuedAtSeconds: number): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    ...claims, iat: issuedAtSeconds, exp: issuedAtSeconds + WORKSHOP_TOKEN_TTL_SECONDS,
  })}`;
  return `${data}.${createHmac('sha256', secret).update(data).digest('base64url')}`;
}

export function registerTailorEnter(app: FastifyInstance, options: TailorEnterOptions): void {
  const now = options.now ?? (() => Date.now());

  app.post('/v1/tailor/enter', async (request, reply) => {
    const at = now();
    const key = clientKey(request, options.throttleConfig);
    const gate = options.throttle.check(key, at);
    if (!gate.ok) {
      return reply.code(429)
        .header('retry-after', String(gate.retryAfterSeconds))
        .send({ error: 'too many attempts', retryAfterSeconds: gate.retryAfterSeconds });
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    // An unknown field is refused with the same body as a wrong link: the reply never varies with the request.
    const parsed = Object.keys(body).every((k) => k === 'token') ? parseLinkToken(body['token']) : null;
    const found = parsed === null ? null : await options.enter(parsed.orgId, parsed.secret);
    if (parsed === null || found === null) {
      options.throttle.fail(key, at);
      return reply.code(401).send(LINK_REFUSED);
    }
    options.throttle.succeed(key, at);
    const token = mintWorkshopToken({
      sub: `vendor:${found.linkId}`, kind: 'vendor', orgId: parsed.orgId, vendorId: found.vendorId, linkId: found.linkId,
    }, options.jwtSecret, Math.floor(at / 1000));
    return reply.code(200).send({
      token, orgId: parsed.orgId, vendorId: found.vendorId, workshop: found.vendorName,
      expiresInSeconds: WORKSHOP_TOKEN_TTL_SECONDS,
      secure: isSecureConnection(request, options.trustProxy),
    });
  });
}
