/**
 * A TAILOR'S OWN ACCOUNT OPENS ITS WORKSHOP'S DESK (D34) — preview36
 * completion, 23 November 2026. Migration 0137.
 *
 *   GET  /v1/me/workshop-desks               the desks this account keeps, across studios
 *   POST /v1/me/workshop-desks               {token} keep the desk a studio's link opens — once, a tailor's account only
 *   POST /v1/me/workshop-desks/:linkId/open  a desk token for a desk this account keeps: the link's own token
 *   GET  /v1/me/workshop-requests            what designers have sent each desk this account keeps
 *
 * ── THE LINKING STEP, DECIDED ──
 *
 * D34: "a tailor account is a workshop: the Tailor Desk, with email sign-in;
 * the link-based desk stays". The step that joins an account to a studio's
 * workshop is the studio's own link: a tailor signed in to their account opens
 * the link once and keeps the desk (tailor/desk-claims.ts says why a name
 * cannot be that step). The link keeps working as it always has.
 *
 * Member routes, outside orgRoute because a tailor's desks are in OTHER
 * studios than the one their account is in: the signed-in person comes from
 * the token (app.ts sets `request.userId`), a workshop's own token is refused
 * here as everywhere outside /v1/tailor/*, and a guest's token is refused by
 * the allowlist. Keeping a desk takes a link's secret, so it runs behind its
 * own throttle with the login's configuration, as /v1/tailor/enter does, and
 * every wrong link gets the same answer that route gives.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { clientKey, type LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import { WORKSHOP_TOKEN_TTL_SECONDS, parseLinkToken, type Workshop } from '../tailor/desk-context.js';
import type { ClaimResult, KeptDesk } from '../tailor/desk-claims.js';
import type { RequestCard } from '../tailor/requests.js';
import { isSecureConnection } from './auth.js';
import { LINK_REFUSED, mintWorkshopToken } from './tailor-enter.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const NOT_A_TAILOR = { error: 'A workshop desk is kept on a tailor’s own account.' } as const;
export const KEPT_ELSEWHERE = { error: 'This desk is already kept on another account. Ask the production for a link of your own.' } as const;
export const NO_SUCH_DESK = { error: 'No desk kept on your account has that address.' } as const;

export interface WorkshopAccountOptions {
  claim: (userId: string, orgId: string, secret: string) => Promise<ClaimResult>;
  desks: (userId: string) => Promise<KeptDesk[]>;
  touch: (desk: Workshop) => Promise<void>;
  requests: (desk: Workshop) => Promise<RequestCard[]>;
  persona: (userId: string) => Promise<string | null>;
  jwtSecret: string;
  throttle: LoginThrottle;
  throttleConfig: ThrottleConfig;
  trustProxy: boolean;
  now?: () => number;
}

const signedIn = (request: FastifyRequest, reply: FastifyReply): string | null => {
  if (request.userId === undefined) { void reply.code(401).send({ error: 'unauthenticated' }); return null; }
  return request.userId;
};

const workshopOf = (d: KeptDesk): Workshop => ({ orgId: d.orgId, vendorId: d.vendorId, linkId: d.linkId });

export function registerWorkshopAccount(app: FastifyInstance, options: WorkshopAccountOptions): void {
  const now = options.now ?? (() => Date.now());

  app.get('/v1/me/workshop-desks', async (request, reply) => {
    const userId = signedIn(request, reply);
    if (userId === null) return reply;
    const desks = await options.desks(userId);
    return { desks: desks.map((d) => ({ linkId: d.linkId, studio: d.orgName, workshop: d.workshop, keptSince: d.claimedAt })) };
  });

  app.post('/v1/me/workshop-desks', async (request, reply) => {
    const userId = signedIn(request, reply);
    if (userId === null) return reply;
    const at = now();
    const key = clientKey(request, options.throttleConfig);
    const gate = options.throttle.check(key, at);
    if (!gate.ok) {
      return reply.code(429).header('retry-after', String(gate.retryAfterSeconds))
        .send({ error: 'too many attempts', retryAfterSeconds: gate.retryAfterSeconds });
    }
    // Who may keep a desk is decided before the link is looked at, so no other account can test links here.
    if ((await options.persona(userId)) !== 'tailor') return reply.code(403).send(NOT_A_TAILOR);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const parsed = Object.keys(body).every((k) => k === 'token') ? parseLinkToken(body['token']) : null;
    const result = parsed === null ? null : await options.claim(userId, parsed.orgId, parsed.secret);
    if (result === null || (!result.ok && result.reason === 'link')) {
      options.throttle.fail(key, at);
      return reply.code(401).send(LINK_REFUSED);
    }
    if (!result.ok) return reply.code(409).send(KEPT_ELSEWHERE);
    options.throttle.succeed(key, at);
    return reply.code(201).send({ linkId: result.desk.linkId, workshop: result.desk.workshop });
  });

  app.post('/v1/me/workshop-desks/:linkId/open', async (request, reply) => {
    const userId = signedIn(request, reply);
    if (userId === null) return reply;
    const { linkId } = request.params as { linkId: string };
    // Only a desk this account keeps, as the definer function reads them: a live link of an active workshop.
    const desk = UUID.test(linkId) ? (await options.desks(userId)).find((d) => d.linkId === linkId) : undefined;
    if (desk === undefined) return reply.code(404).send(NO_SUCH_DESK);
    await options.touch(workshopOf(desk));
    const at = Math.floor(now() / 1000);
    return {
      // The same token the link gives: the desk checks this link is live on every request.
      token: mintWorkshopToken({ sub: `vendor:${desk.linkId}`, kind: 'vendor', orgId: desk.orgId, vendorId: desk.vendorId, linkId: desk.linkId }, options.jwtSecret, at),
      workshop: desk.workshop, studio: desk.orgName, expiresInSeconds: WORKSHOP_TOKEN_TTL_SECONDS,
      secure: isSecureConnection(request, options.trustProxy),
    };
  });

  app.get('/v1/me/workshop-requests', async (request, reply) => {
    const userId = signedIn(request, reply);
    if (userId === null) return reply;
    const out: { linkId: string; studio: string; workshop: string; requests: RequestCard[]; unreadable: boolean }[] = [];
    for (const d of await options.desks(userId)) {
      // A desk whose read fails is said, never drawn as an empty inbox.
      try {
        out.push({ linkId: d.linkId, studio: d.orgName, workshop: d.workshop, requests: await options.requests(workshopOf(d)), unreadable: false });
      } catch {
        out.push({ linkId: d.linkId, studio: d.orgName, workshop: d.workshop, requests: [], unreadable: true });
      }
    }
    return { desks: out };
  });
}
