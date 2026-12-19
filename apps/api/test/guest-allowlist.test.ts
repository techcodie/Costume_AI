/**
 * GUESTS ARE CONFINED (D32) — every route, walked. Update 5, Prompt 6.
 *
 * A person invited to a production is a GUEST of its organisation. Their
 * token reaches the allowlist (src/auth/guests.ts) and nothing else. This
 * walks Fastify's own route table — what got registered, not what somebody
 * remembers writing — with a guest's token:
 *
 *   - the routes a guest may reach are EXACTLY the list below, so a route
 *     added under an allowlisted prefix still needs a decision here;
 *   - every other route answers 403 with the one sentence.
 *
 * A route added later without a decision fails one of the two, by name.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { GUEST_REFUSED, guestMayReach } from '../src/auth/guests.js';
import { isPublicAuthPath } from '../src/routes/auth.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a';
const ANY = '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b';

/* Every route a guest's token may reach. A new one under an allowlisted prefix is a decision: add it here, or move it. */
const GUEST_ROUTES = [
  // Prompt 16 adds the banner (GET /v1/announcement, POST /v1/announcement/dismiss) and GET /v1/features.
  // preview36 completion adds Customer care (/v1/care, its two requests, the training videos), the state of
  // a mail the guest sent (/v1/mail/:id/status), the productions they are on (/v1/portal/productions) and
  // the studio they are in (/v1/orgs/current, which the demo banner asks on every page).
  // 0177 · sir's 7 December room: a guest in a room asks, replies to, likes and answers its queries and mutes it —
  // only in the rooms they are in (groupFor), and a guest shares none of the studio's mood boards.
  'DELETE /v1/auth/sessions/:id',
  'DELETE /v1/discussion/groups/:id',
  'DELETE /v1/discussion/groups/:id/mute',
  'DELETE /v1/discussion/queries/:id/like',
  'DELETE /v1/portal/me/gallery/:id',
  'GET /v1/announcement',
  'GET /v1/auth/sessions',
  'GET /v1/care',
  // 0152: the calls the guest asked for, with the team's answer — their own only.
  'GET /v1/care/calls/mine',
  'GET /v1/care/training-videos',
  'GET /v1/care/training-videos/:id/url',
  'GET /v1/discussion/groups/:id/messages',
  'GET /v1/discussion/groups/:id/queries',
  'GET /v1/discussion/projects/:projectId',
  'GET /v1/events',
  'GET /v1/features',
  'GET /v1/files/:id/url',
  'GET /v1/invitations/:token',
  'GET /v1/look-reviews/projects/:projectId',
  'GET /v1/mail/:id/status',
  'GET /v1/me',
  // Update 5, Prompt 15d: what is waiting for a guest — a house's proposal (J.2); their own productions only.
  'GET /v1/me/kyc', // 0165 · sir's CMS: the person's own place, phone and KYC, and a page they opened
  'GET /v1/me/place', // 0165 · sir's CMS: the person's own place, phone and KYC, and a page they opened
  'GET /v1/me/studios', // 0191 · the studio switcher: the person's own memberships, so a guest can switch away too
  'GET /v1/needs-me',
  'GET /v1/notifications',
  'GET /v1/notifications/prefs',
  'GET /v1/notifications/unread',
  'GET /v1/orgs/current',
  // 0233 · the breakdown sent to the director for approval: only a version the guest is director, producer or recipient of.
  'GET /v1/portal/breakdown-approvals',
  'GET /v1/portal/breakdown-approvals/:id',
  'GET /v1/portal/cast',
  'GET /v1/portal/cast/:projectId',
  'GET /v1/portal/cast/:projectId/scenes/:sceneKey',
  'GET /v1/portal/house',
  // preview36 completion: one production as its house reads it (routes/portal-house.ts) — only the house it linked.
  'GET /v1/portal/house/:projectId',
  'GET /v1/portal/house/:projectId/breakdown',
  'GET /v1/portal/house/:projectId/characters/:characterId',
  'GET /v1/portal/house/:projectId/proposal', // the proposal as it was sent: the mail's link opens it
  'GET /v1/portal/house/:projectId/scenes/:sceneKey',
  'GET /v1/portal/house/:projectId/script',
  'GET /v1/portal/house/:projectId/team',
  'GET /v1/portal/me/boards',
  'GET /v1/portal/me/gallery',
  'GET /v1/portal/me/measurements',
  'GET /v1/portal/productions',
  'GET /v1/portal/reviews',
  'GET /v1/reference-consent', // 0227 · the consent form on a guest's own mood boards: the person's own row only
  'GET /v1/roles',
  // 0191 · a class join link, opened by the person holding it: only a student account joins through it.
  'GET /v1/students/invites/:token',
  'PATCH /v1/discussion/groups/:id',
  'PATCH /v1/discussion/queries/:id',
  'POST /v1/announcement/dismiss',
  'POST /v1/auth/demo',
  'POST /v1/auth/forgot',
  'POST /v1/auth/login',
  'POST /v1/auth/logout',
  'POST /v1/auth/password',
  'POST /v1/auth/refresh',
  'POST /v1/auth/reset',
  'POST /v1/auth/signup',
  'POST /v1/auth/verify',
  'POST /v1/auth/verify/resend',
  'POST /v1/care/calls',
  'POST /v1/care/messages',
  'POST /v1/discussion/groups/:id/messages',
  'POST /v1/discussion/groups/:id/queries',
  'POST /v1/discussion/groups/:id/read',
  'POST /v1/discussion/messages/:id/comments',
  'POST /v1/discussion/messages/:id/decisions',
  'POST /v1/discussion/projects/:projectId/groups',
  'POST /v1/discussion/queries/:id/replies',
  'POST /v1/events/page', // 0165 · sir's CMS: the person's own place, phone and KYC, and a page they opened
  'POST /v1/files/confirm',
  'POST /v1/files/presign',
  'POST /v1/files/urls', // 10 Dec: many addresses at once, each re-checked by guestMaySee like GET /v1/files/:id/url
  'POST /v1/invitations/:token/accept',
  'POST /v1/look-reviews/costumes/:costumeId/rounds',
  'POST /v1/me/kyc', // 0165 · sir's CMS: the person's own place, phone and KYC, and a page they opened
  'POST /v1/me/studios/:orgId/switch',
  'POST /v1/notifications/look-note',
  'POST /v1/notifications/read',
  'POST /v1/portal/breakdown-approvals/:id/decisions', // 0233 · the director's decision on a version sent to them
  'POST /v1/portal/house/proposals/:projectId',
  'POST /v1/portal/house/proposals/:projectId/downloaded', // 0200 · the house saved or printed the sent proposal
  'POST /v1/portal/me/boards',
  'POST /v1/portal/me/boards/:id/images',
  'POST /v1/portal/me/gallery',
  'POST /v1/portal/me/measurements/:id/share',
  'POST /v1/reference-consent', // 0227 · the consent form on a guest's own mood boards: the person's own row only
  'POST /v1/students/invites/:token/accept',
  'PUT /v1/discussion/groups/:id/mute',
  'PUT /v1/discussion/queries/:id/like',
  'PUT /v1/look-reviews/costumes/:costumeId/picture',
  'PUT /v1/me/place', // 0165 · sir's CMS: the person's own place, phone and KYC, and a page they opened
  'PUT /v1/notifications/prefs',
  'PUT /v1/portal/me/measurements',
];

let app: FastifyInstance;
let guestToken = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Guest House')`;
    const [g] = await owner<{ id: string }[]>`insert into users (email, persona) values ('guest@walk.test', 'cast') returning id`;
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${g?.id ?? ''}, 'guest')`;
    app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
    await app.ready();
    guestToken = app.jwt.sign({ sub: g?.id ?? '' });
  } finally {
    await owner.end({ timeout: 5 });
  }
}, 120_000);

afterAll(async () => { await app?.close(); });

/** A workshop's desk and the health check are outside a member's world; their own tests cover them. */
/** …and so is Prompt 16's /healthz, the monitor's: no session, states only. */
const outside = (url: string): boolean => url === '/health' || url === '/healthz' || url === '/v1/tailor' || url.startsWith('/v1/tailor/');

describe('a guest’s token, on every registered route', () => {
  it('has a route table to walk — an empty one would pass vacuously', () => {
    expect(app.registeredRoutes.length).toBeGreaterThan(200);
  });

  it('reaches exactly the allowlisted routes', () => {
    const reachable = app.registeredRoutes
      .filter((r) => !outside(r.url) && guestMayReach(r.url))
      .map((r) => `${r.method} ${r.url}`);
    expect([...new Set(reachable)].sort()).toEqual(GUEST_ROUTES);
  });

  it('is refused, with the one sentence, everywhere else', async () => {
    const refused: string[] = [];
    const wrong: string[] = [];
    for (const r of app.registeredRoutes) {
      if (outside(r.url) || guestMayReach(r.url) || isPublicAuthPath(r.method, r.url)) continue;
      const url = r.url.replace(/:[A-Za-z]+/g, ANY).replace(/\*/g, 'x');
      const res = await app.inject({
        method: r.method as 'GET', url,
        headers: { authorization: `Bearer ${guestToken}`, 'x-org-id': ORG },
        ...(r.method === 'GET' || r.method === 'DELETE' ? {} : { payload: {} }),
      });
      if (res.statusCode === 403 && (res.json() as { error?: string }).error === GUEST_REFUSED) refused.push(`${r.method} ${r.url}`);
      else wrong.push(`${r.method} ${r.url} → ${res.statusCode}`);
    }
    expect(wrong, 'these answered a guest with something other than the refusal').toEqual([]);
    expect(refused.length).toBeGreaterThan(200);
  });
});
