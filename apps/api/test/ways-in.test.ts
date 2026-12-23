/**
 * THE WAYS IN ARE EXACTLY THESE. ASSERTED FROM THE ROUTE TABLE, NOT FROM MEMORY.
 *
 * ── UPDATE 5, PROMPT 6 CHANGED THE PREMISE, AND THIS FILE SAYS SO ──
 *
 * This file was `no-signup.test.ts`: one configured credential and no route
 * that could create a user. Accounts for the eight roles (Prompt 6) add
 * sign-up and invitations ON PURPOSE, so the guard now names the exact set of
 * routes that may bring a person or a tenant into existence. A route added
 * beyond it still goes red here, by name — the guard keeps its job; only its
 * list of the intended ways in changed. The original header follows.
 *
 *
 * ── WHY THIS IS A TEST ──
 *
 * "No route creates a user or an organisation" was established by reading the
 * code, and a fact established by reading is a fact about the afternoon it was
 * read. It is also the premise the whole authentication model rests on: one
 * credential, in configuration, for an identity the seed created. A route that
 * could create a second user would not break any existing test — every one of
 * them would still pass — while quietly making the credential one of several
 * ways in.
 *
 * So it is checked against Fastify's own route table, which is the thing that
 * actually decides what is reachable. Not a grep over source: a grep sees what
 * somebody wrote, and the table sees what got registered.
 *
 * ── AND IT HAS BEEN SEEN FAILING ──
 *
 * A throwaway `POST /v1/users` was added, this file went red naming it, and it
 * was removed. The failure is recorded in the PR body.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { isPublicAuthPath } from '../src/routes/auth.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

let app: FastifyInstance;
let routes: { method: string; url: string }[] = [];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();

  /*
   * THE ROUTE TABLE AS FASTIFY HAS IT — AND THE TREE IS REASSEMBLED, NOT
   * FLATTENED.
   *
   * ── THE HOLE THIS CLOSES ──
   *
   * `printRoutes` renders a TREE, and a nested route's line carries only its
   * own segment:
   *
   *     ├── /v1/settings (GET, HEAD)
   *     │   └── /org (PATCH)
   *
   * The first version of this stripped the tree characters and kept the rest,
   * so that second line became the url `/org` and the parent prefix was lost.
   * `/v1/orgs/invite` would have become `/invite`, which
   * `CREATES_AN_IDENTITY` does not match — and `invites?` is IN that regex, so
   * an invitation endpoint is precisely what it was written to catch. The
   * guard read as absolute and had a hole exactly where a signup would most
   * plausibly be added: under a prefix.
   *
   * So the depth of each line is taken from where its branch marker sits — the
   * renderer indents four characters per level — and the segments are
   * reassembled down a stack. `asserts the reassembly` below proves it
   * produces full paths rather than leaves, because a parser that silently
   * went back to flattening would make every assertion in this file weaker
   * than it reads while all of them still passed.
   */
  const MARKER = /[├└]── /;
  const stack: string[] = [];
  routes = app.printRoutes({ commonPrefix: false })
    .split('\n')
    .flatMap((line) => {
      const at = line.search(MARKER);
      if (at < 0) return [];
      const depth = Math.floor(at / 4);
      const rest = line.slice(at + 4);
      const m = /^(\S*)\s*\(([^)]+)\)\s*$/.exec(rest);
      /* A branch with no methods is a prefix node: record it and descend. */
      if (m === null) {
        stack[depth] = rest.trim();
        stack.length = depth + 1;
        return [];
      }
      stack[depth] = m[1] ?? '';
      stack.length = depth + 1;
      const url = stack.join('');
      return (m[2] ?? '').split(',').map((method) => ({ method: method.trim(), url }));
    });
}, 120_000);

afterAll(async () => { await app?.close(); });

/**
 * Anything whose path suggests it brings a user or a tenant into existence.
 * `houses?` since sir's CMS (0170): there a studio is a "production house",
 * and his Add production house makes one — a scan that knew only "orgs" would
 * not have seen it.
 */
const CREATES_AN_IDENTITY = /(^|\/)(users?|accounts?|signup|sign-up|register|registration|invitations?|invites?|orgs?|organisations?|organizations?|tenants?|memberships?|houses?)(\/|$)/i;

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);

describe('the ways in are exactly these', () => {
  it('has a route table to inspect — an empty one would pass vacuously', () => {
    expect(routes.length, 'no routes were parsed; the table shape has drifted').toBeGreaterThan(20);
    // A known route, so the parse is proved to produce real entries.
    expect(routes.some((r) => r.method === 'GET' && r.url === '/health')).toBe(true);
  });

  /**
   * ── ONE PATH IS EXEMPT, AND THE EXEMPTION IS ASSERTED RATHER THAN LISTED ──
   *
   * `PATCH /v1/settings/org` renames the organisation the caller is already in.
   * It matched the guard because the guard reads the PATH, and the path ends in
   * a noun this file is suspicious of — the same shape-versus-meaning failure
   * CLAUDE.md records for the claim scanner, which fired on an honest denial
   * because it matched the words rather than the sentence.
   *
   * A rename cannot bring a tenant into existence. But "it cannot" is a fact
   * about an afternoon somebody read the code, which is the thing this whole
   * file exists to replace — so it is CHECKED, from the route table, right
   * here: the exempt path must carry NO creating method. Add
   * `POST /v1/settings/org` and this goes red naming it.
   *
   * The deviation is deliberately NOT an allow-list entry that merely skips.
   * `rls.test.ts` draws the same distinction for its three read-only tables:
   * an allow-list gets appended to by whoever is unblocking themselves, and an
   * assertion has to be argued with.
   *
   * `settings-org-rename.test.ts` carries the other half — that the rename
   * leaves the number of organisations unchanged, which is the claim this
   * exemption rests on and the one a route table cannot make.
   */
  const RENAME_ONLY = '/v1/settings/org';
  const CREATING_METHODS = new Set(['POST', 'PUT']);

  it('the one exempt path carries no creating method', () => {
    const onRename = routes.filter((r) => r.url.endsWith(RENAME_ONLY));
    expect(
      onRename.length,
      'the exempt path is not registered at all — this exemption is now stale '
      + 'and should be deleted rather than left standing',
    ).toBeGreaterThan(0);
    const creating = onRename
      .filter((r) => CREATING_METHODS.has(r.method))
      .map((r) => `${r.method} ${r.url}`);
    expect(
      creating,
      'the rename path gained a creating method, so it is no longer only a '
      + 'rename and the exemption below does not hold',
    ).toEqual([]);
  });

  /**
   * THE GUARD ON THE GUARD. Every assertion in this file is a claim about urls,
   * so a parse that produced leaves instead of full paths would weaken all of
   * them at once while leaving them green.
   */
  it('asserts the reassembly — nested routes come back as full paths', () => {
    const urls = routes.map((r) => r.url);
    expect(urls, 'a nested route was flattened to its last segment')
      .toContain('/v1/settings/org');
    expect(urls, 'a two-level path was flattened').toContain('/v1/orgs/current');
    expect(
      urls.filter((u) => u === '/org'),
      'a bare leaf is in the table, so the tree was not reassembled',
    ).toEqual([]);
    expect(
      urls.every((u) => u.startsWith('/')),
      'every url should be absolute',
    ).toBe(true);
  });

  /*
   * THE INTENDED WAYS IN (Prompt 6), each for a reason:
   *   POST  /v1/auth/signup                 a person, and for five roles their organisation
   *   POST  /v1/projects/:id/invitations    an invitation (not yet a person)
   *   POST  /v1/invitations/:token/accept   a membership, as a guest, for the invited email only
   *   PATCH /v1/me/account                  matched by the word "account"; it renames and re-answers, creates nothing
   *   PUT   /v1/admin/orgs/:orgId/plan      (Update 5, Prompt 11) matched by "orgs"; a platform administrator
   *   POST  /v1/admin/orgs/:orgId/trial       changes an existing organisation's plan, trial or limits, through
   *   PUT   /v1/admin/orgs/:orgId/limits      0128's SECURITY DEFINER functions; none creates a person or a tenant
   *   POST  /v1/admin/orgs/:orgId/read-only   (Update 5, Prompt 16b) imposes or lifts read-only on an existing organisation
   *   POST  /v1/org/export                    (Prompt 16, matched by "org": the studio's control room, all on the
   *   POST  /v1/org/closure                    caller's own organisation) an export, a closure, a member's role,
   *   PUT   /v1/org/people/:userId/role         a new link for an invitation that already exists, the owner offering
   *   POST  /v1/org/invitations/:id/resend      the studio to an existing member and that member accepting (a role
   *   POST  /v1/org/ownership                   change between two people who are already members), and the printed
   *   POST  /v1/org/ownership/accept            name. None creates a person, a membership or a tenant.
   *   PUT   /v1/org/branding
   *   POST  /v1/admin/cms/users             (sir's CMS, 0170) Add user and Add production house: THE TWO THAT CREATE.
   *   POST  /v1/admin/cms/houses              Each makes a person and their studio, for a platform administrator
   *                                           whose role holds the Users module only (app.require_cms), audited,
   *                                           and the person chooses their own password from an emailed link.
   *   PATCH /v1/admin/cms/users/:id         (sir's CMS, 0165/0170) an existing person's details, their account
   *   POST  /v1/admin/cms/users/:id/suspend   suspended or reactivated, a reset link for it, the same for many
   *   POST  /v1/admin/cms/users/:id/activate  at once; an existing house's verification, and read-only on it.
   *   POST  /v1/admin/cms/users/:id/password-link  None creates a person, a membership or a tenant.
   *   POST  /v1/admin/cms/users/bulk
   *   PATCH /v1/admin/cms/houses/:id
   *   POST  /v1/admin/cms/houses/:id/suspend
   *   POST  /v1/admin/cms/houses/:id/activate
   *   POST  /v1/portal/house/proposals/:projectId  matched by "house": a guest's answer to a proposal; creates nothing
   *   POST  /v1/portal/house/proposals/:projectId/downloaded  (0200) matched by "house": the house saved or printed the
   *                                           sent proposal, a count on it; creates nothing
   *   PUT   /v1/students/registration       (0191, sir's 10 December "Register as Student") matched by "registration":
   *                                           the caller's own record of their studies in the studio they are ALREADY
   *                                           a member of, waiting for a teacher's approval. It creates no person, no
   *                                           membership and no tenant; approving it changes none of those either.
   *   POST  /v1/students/invites            (0191) matched by "invites": a studio's class join link, made by its
   *   POST  /v1/students/invites/regenerate   owners, admins and designers (never a student account), one live
   *                                           at a time, 30 days at most. A link, not yet a person.
   *   POST  /v1/students/invites/:token/accept  A MEMBERSHIP, as a viewer, for a signed-in STUDENT account only
   *                                           (0191's app.student_join): the least role that reaches the Students
   *                                           workspace. A guest of the studio becomes a viewer; no other role
   *                                           changes. It creates no person and no tenant.
   */
  const WAYS_IN = [
    'PATCH /v1/admin/cms/houses/:id',
    'PATCH /v1/admin/cms/users/:id',
    'PATCH /v1/me/account',
    'POST /v1/admin/cms/houses',
    'POST /v1/admin/cms/houses/:id/activate',
    'POST /v1/admin/cms/houses/:id/suspend',
    'POST /v1/admin/cms/users',
    'POST /v1/admin/cms/users/:id/activate',
    'POST /v1/admin/cms/users/:id/password-link',
    'POST /v1/admin/cms/users/:id/suspend',
    'POST /v1/admin/cms/users/bulk',
    'POST /v1/admin/orgs/:orgId/read-only',
    'POST /v1/admin/orgs/:orgId/trial',
    'POST /v1/auth/signup',
    'POST /v1/invitations/:token/accept',
    'POST /v1/org/closure',
    'POST /v1/org/export',
    'POST /v1/org/invitations/:id/resend',
    'POST /v1/org/ownership',
    'POST /v1/org/ownership/accept',
    'POST /v1/portal/house/proposals/:projectId',
    'POST /v1/portal/house/proposals/:projectId/downloaded',
    'POST /v1/projects/:id/invitations',
    'POST /v1/students/invites',
    'POST /v1/students/invites/:token/accept',
    'POST /v1/students/invites/regenerate',
    'PUT /v1/admin/orgs/:orgId/limits',
    'PUT /v1/admin/orgs/:orgId/plan',
    'PUT /v1/org/branding',
    'PUT /v1/org/people/:userId/role',
    'PUT /v1/students/registration',
  ];

  it('registers exactly the intended endpoints that could create a user or an organisation', () => {
    const found = routes
      .filter((r) => WRITE_METHODS.has(r.method))
      .filter((r) => CREATES_AN_IDENTITY.test(r.url))
      /* Exempt by the test above, which checks the reason rather than trusting it. */
      .filter((r) => !(r.method === 'PATCH' && r.url.endsWith(RENAME_ONLY)))
      .map((r) => `${r.method} ${r.url}`)
      .sort();

    expect(
      found,
      'a route that can create an identity beyond the intended ones is another '
      + 'way in, and no other test would notice',
    ).toEqual(WAYS_IN);
  });

  /*
   * THE READ SIDE IS ALLOWED and is named here so the guard above is not
   * mistaken for a ban on the whole noun. `GET /v1/orgs/current` tells a
   * signed-in caller which org they are in; it creates nothing.
   */
  it('still allows reading the current organisation', () => {
    expect(routes.some((r) => r.method === 'GET' && r.url.includes('orgs'))).toBe(true);
  });

  /*
   * ── THE LOGIN EXISTS IN EVERY ENVIRONMENT ──
   *
   * This server is built with NO credential, and the route is still here. It
   * used to be registered only when one was configured, so an unconfigured
   * server 404'd — obscurity that buys nothing, because the web app serves a
   * visible sign-in form, and costs something real: a route table that differs
   * by environment is the same environment-as-proxy shape that was removed
   * from the Secure flag, and it points a visible form at an endpoint that is
   * not there.
   */
  it('registers the login even with no credential configured', () => {
    const login = routes.filter((r) => r.url === '/v1/auth/login');
    expect(login.map((r) => r.method)).toContain('POST');
  });

  it('exposes exactly the account writes without a token, and says them in one line', () => {
    /*
     * The set of endpoints reachable without a token is the set an attacker
     * starts from, and it should be possible to say what it is in one line.
     */
    const unauthenticated = routes
      .filter((r) => WRITE_METHODS.has(r.method) && isPublicAuthPath(r.method, r.url))
      .map((r) => r.url).sort();
    // Razorpay's webhook (Update 5, Prompt 11) is a write that is not an account's: its signature over
    // the raw body is its credential, and an unsigned delivery is refused with 400 (payments.test.ts).
    // Shiprocket's tracking updates (preview36 completion) are the other: the studio's token in x-api-key is
    // their credential, and every refusal answers alike (shiprocket.test.ts). Neither creates a person or a tenant.
    // 0215 · the unsubscribe link in a marketing email: its 32-hex token is its credential, and all it can do is
    // switch that one address's newsletter off or back on (cms-marketing.test.ts). It creates no person or tenant.
    // 0232 · sir's costume assistant: a visitor's question. It answers from the library and stores nothing — not the
    // question, not an attached file — and every visitor's questions share one rate limit (routes/assistant.ts).
    // 0233 · a director's link to one breakdown version: `<org id>.<secret>` is its credential, and all it can do is
    // record a decision on that one version, and the first time it was opened (breakdown-approvals.test.ts). It
    // creates no person or tenant.
    // 0242 · a question to a website's own assistant: answered only for the website's origins, this app's embed
    // window, or a server with its secret key; it stores nothing but the day's count (assistant-sites.test.ts).
    // 0245 · a reply's answer as a PDF, for the same callers as a question: it prints only an answer this server sealed
    // (an HMAC over the answer, keyed from the server's secret), writes nothing, and has its own rate limit
    // (assistant-outputs.test.ts refuses a forged one).
    // 0244 · a visitor's file for their own saved chat: each call establishes its owner (a verified session, or the
    // visitor's own random id, kept only as its sha256) and reaches that owner's rows alone (assistant-chats.test.ts).
    // A question that names a chat keeps it and its reply in that owner's chat; one that names none keeps nothing.
    // 0248 · a demo request from a website's demo page (Costume AI's own, or a website's under this app's /embed):
    // a name, a way to reach the person and a time, kept and made a lead in the CMS's Leads; a website's only for its
    // own origins or this app's window and only while it is open, with a limit for everyone and one per visitor
    // (assistant-share.test.ts). It creates no person or tenant, and nothing it stores can be read without a login.
    expect(unauthenticated).toEqual(['/v1/assistant/chat', '/v1/assistant/demo', '/v1/assistant/pdf', '/v1/auth/demo', '/v1/auth/forgot', '/v1/auth/login', '/v1/auth/refresh', '/v1/auth/reset', '/v1/auth/signup', '/v1/auth/verify', '/v1/billing/webhooks/razorpay', '/v1/breakdown-links/:token/decisions', '/v1/breakdown-links/:token/opened', '/v1/chats/:site/files', '/v1/chats/:site/files/:fileId/uploaded', '/v1/courier-updates/:connectionId', '/v1/marketing/unsubscribe/:token', '/v1/sites/:siteId/demo', '/v1/sites/:siteId/messages', '/v1/sites/:siteId/pdf']);
    // And the workshop's link, which is its own credential (Update 3, Prompt 4b), is the only other.
    expect(routes.some((r) => r.method === 'POST' && r.url === '/v1/tailor/enter')).toBe(true);
  });
});
