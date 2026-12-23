/**
 * SIGNING IN — Update 5, Prompt 6: accounts for the eight roles.
 *
 *   POST /v1/auth/signup     {persona, name, email, password, answers, invitation?}  → 201, a session
 *   POST /v1/auth/login      {email, password}                                        → a session
 *   POST /v1/auth/refresh    {refreshToken}                                           → a new 2-hour token
 *   POST /v1/auth/logout                                                              → the session revoked
 *   POST /v1/auth/verify     {token}            POST /v1/auth/verify/resend
 *   POST /v1/auth/forgot     {email}            → always 202, the same body
 *   POST /v1/auth/reset      {token, password}  → every session of that person revoked
 *   POST /v1/auth/password   {current, next}    → a new session (the others are revoked)
 *   GET  /v1/auth/sessions   DELETE /v1/auth/sessions/:id
 *   POST /v1/auth/demo       {persona}          → exists only with DEMO_MODE=1, 404 otherwise
 *   GET  /v1/roles           the eight roles and their questions (accounts/roles.ts)
 *
 * ── NOTHING HERE TELLS A STRANGER WHETHER AN EMAIL HAS AN ACCOUNT ──
 *
 * A login for an unknown email runs argon2 against a decoy hash, so it costs
 * what a wrong password costs, in the same queries, and answers with the same
 * body. A sign-up that collides with an existing email answers what every
 * other existence-shaped failure answers. "Forgot" always answers 202 and does
 * its work after replying. The throttle is kept.
 *
 * ── THE CONFIGURED CREDENTIAL BOOTSTRAPS THE FIRST OWNER, ONCE ──
 *
 * While no account has a password, the configured AUTH_EMAIL /
 * AUTH_PASSWORD_HASH signs in as before, and that sign-in gives its user a
 * credential from the configured hash and marks them platform admin. After
 * that the configuration is ignored, and the log says so once.
 *
 * Every database read here goes through the `app.auth_*` functions (0123):
 * the routes are reached before there is an organisation, and the tables
 * behind them are not the application role's to read.
 */
import { deviceOf } from '../cms/device.js';
import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import { checkAnswers, isPersona, OWN_ORGANISATION, organisationName, ROLES, type Persona } from '../accounts/roles.js';
import type { AuthConfig } from '../auth/boot.js';
import { hashPassword, passwords, verifyCredential } from '../auth/credential.js';
import { isCommonPassword } from '../auth/common-passwords.js';
import { mintToken, newSecret, sha256hex, splitRefresh, type SessionCache, TOKEN_TTL_SECONDS } from '../auth/session.js';
import { clientKey, type LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import { enqueueMail } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import { sendWelcomeToUser, tryWelcome } from '../marketing/welcome.js';
import { withOrgContext } from '../org-context.js';

export { TOKEN_TTL_SECONDS } from '../auth/session.js';

/** EVERY FAILED SIGN-IN SAYS EXACTLY THIS. */
export const REFUSED = { error: 'email or password is incorrect' } as const;
/** EVERY SIGN-UP THAT COULD REVEAL AN EXISTING EMAIL SAYS EXACTLY THIS. */
/** 0165: a sign-in for an account that waits for sir's approval queue — said only after the password was right. */
export const AWAITING_APPROVAL = { error: 'Your account is waiting for approval. We will email you when it is ready.' } as const;
/** 0165: the answer to a sign-up while new accounts wait for approval. No session: there is nothing to sign in to yet. */
export const SIGNUP_WAITING = { pending: true, message: 'Thank you. Your account is waiting for approval. We will email you when it is ready.' } as const;
export const SIGNUP_REFUSED = { error: 'We could not create that account — if you already have one, sign in.' } as const;
export const FORGOT_ANSWER = { ok: true, message: 'If that email has an account, a link to choose a new password is on its way.' } as const;

const LOGIN_FIELDS = new Set(['email', 'password']);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_PASSWORD = 10;

/** Is this request on a secure connection? Keyed on the transport, never on NODE_ENV (see the cookie note in app/api/login). */
export function isSecureConnection(request: FastifyRequest, trustProxy: boolean): boolean {
  if (request.protocol === 'https') return true;
  if (!trustProxy) return false;
  const raw = request.headers['x-forwarded-proto'];
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (typeof header !== 'string') return false;
  return header.split(',')[0]?.trim().toLowerCase() === 'https';
}

/** Why a new password is not accepted, or null when it is. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `Choose a password of at least ${MIN_PASSWORD} characters.`;
  if (password.length > 200) return 'Choose a password of 200 characters or fewer.';
  if (isCommonPassword(password)) return 'That password is one of the most common ones; choose another.';
  return null;
}

export interface AuthRouteOptions {
  /** The bootstrap credential, or null when none is configured. */
  config: AuthConfig | null;
  jwtSecret: string;
  /** The pool. Used only to call the `app.auth_*` functions and, once a person is known, inside their organisation's context. */
  sql: postgres.Sql;
  sessions: SessionCache;
  throttle: LoginThrottle;
  /** For sign-up, forgot, reset, verify and refresh: one bucket per source, separate from the login's. */
  accountThrottle: LoginThrottle;
  throttleConfig: ThrottleConfig;
  trustProxy: boolean;
  /** Where the web app lives, for the links in mail. */
  publicUrl: string;
  demoMode: boolean;
  log: (message: string) => void;
  now?: () => number;
}

/**
 * The production a session opens on: the person's first production role;
 * else the production they last switched to, remembered per person in
 * `user_preferences` (`context.project`, Update 5, Prompt 15g) so every
 * device opens where they left off — when it is still one of this
 * organisation's; else the organisation's first production. Exported for the
 * studio switcher (routes/studios.ts), which opens a studio the way a sign-in does.
 */
export async function openingProject(sql: postgres.Sql, userId: string, orgId: string): Promise<string> {
  const [role] = await sql<{ project_id: string }[]>`select project_id from app.auth_project_roles(${userId}::uuid, ${orgId}::uuid) limit 1`;
  if (role !== undefined) return role.project_id;
  return withOrgContext(sql, userId, orgId, async (tx) => {
    // Prompt 15g: the production this person last worked in — unless it has since been archived (Prompt 16).
    const [remembered] = await tx<{ id: string }[]>`
      select p.id from user_preferences up join projects p on p.id::text = up.value->>'projectId'
      where up.user_id = ${userId}::uuid and up.key = 'context.project' and p.archived_at is null`;
    if (remembered !== undefined) return remembered.id;
    const [p] = await tx<{ id: string }[]>`select id from projects where archived_at is null order by created_at, id limit 1`;
    return p?.id ?? '';
  });
}

interface Issued { token: string; refreshToken: string; orgId: string; projectId: string; expiresInSeconds: number; persona: string | null }

export function registerAuth(app: FastifyInstance, options: AuthRouteOptions): void {
  const now = options.now ?? (() => Date.now());
  const { sql } = options;
  let bootstrapSaid = false;

  const firstProject = (userId: string, orgId: string): Promise<string> => openingProject(sql, userId, orgId);

  /** Start a session in an organisation the person belongs to, and the token naming it. */
  async function issue(userId: string, orgId: string, request: FastifyRequest): Promise<Issued> {
    const secret = newSecret();
    const agent = request.headers['user-agent'];
    const [s] = await sql<{ id: string }[]>`select app.auth_session_start(${userId}::uuid, ${orgId}::uuid, ${secret.hash}, ${typeof agent === 'string' ? agent : null}) as id`;
    const sid = s?.id ?? '';
    const [me] = await sql<{ persona: string | null }[]>`select persona from app.auth_me(${userId}::uuid)`;
    const [m] = await sql<{ role: string | null }[]>`select app.auth_membership(${userId}::uuid, ${orgId}::uuid) as role`;
    const persona = me?.persona ?? null;
    return {
      token: mintToken({ sub: userId, sid, persona, role: m?.role ?? 'viewer' }, options.jwtSecret, Math.floor(now() / 1000)),
      refreshToken: `${sid}.${secret.token}`,
      orgId,
      projectId: await firstProject(userId, orgId),
      expiresInSeconds: TOKEN_TTL_SECONDS,
      persona,
    };
  }

  async function sendMail(userId: string, orgId: string, to: string, kind: 'verify' | 'reset' | 'invite', rendered: { subject: string; text: string; html: string }): Promise<void> {
    await withOrgContext(sql, userId, orgId, (tx) => enqueueMail(tx, { orgId, userId }, { to, kind, subject: rendered.subject, text: rendered.text, html: rendered.html }));
  }

  async function sendVerify(userId: string, orgId: string, email: string): Promise<void> {
    const t = newSecret();
    await sql`select app.auth_token_create(${userId}::uuid, 'verify', ${t.hash})`;
    const link = `${options.publicUrl}/verify?token=${encodeURIComponent(t.token)}`;
    await sendMail(userId, orgId, email, 'verify', layout({
      subject: 'Confirm your email for Costume AI',
      heading: 'Confirm your email',
      paragraphs: ['Confirm this address so your studio can invite people, publish and pay. The link works for seven days.'],
      button: { label: 'Confirm my email', href: link },
    }));
  }

  const gate = (throttle: LoginThrottle, request: FastifyRequest): { key: string | null; at: number; ok: true } | { ok: false; retryAfterSeconds: number } => {
    const at = now();
    const key = clientKey(request, options.throttleConfig);
    const g = throttle.check(key, at);
    return g.ok ? { key, at, ok: true } : g;
  };

  app.get('/v1/roles', async () => ({ roles: ROLES }));

  app.post('/v1/auth/login', async (request, reply) => {
    const g = gate(options.throttle, request);
    if (!g.ok) return reply.code(429).header('retry-after', String(g.retryAfterSeconds)).send({ error: 'too many attempts', retryAfterSeconds: g.retryAfterSeconds });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const email = typeof body['email'] === 'string' ? body['email'] : '';
    const device = deviceOf(request.headers['user-agent']);
    /* Sir's login log (0165): every attempt, failed or not, with the device and the address — written after the answer is decided. */
    const logLogin = (userId: string | null, ok: boolean): void => {
      void sql`select app.record_login(${userId}::uuid, ${ok}, ${request.ip ?? ''}, ${device})`.catch((error: unknown) => { request.log.error({ err: error }, 'a sign-in could not be logged'); });
    };
    const refuse = (userId: string | null = null) => { options.throttle.fail(g.key, g.at); logLogin(userId, false); return reply.code(401).send(REFUSED); };

    // An unknown field is refused like a wrong password — after the same work.
    const unknownFields = Object.keys(body).some((f) => !LOGIN_FIELDS.has(f));

    /* The first owner, while no account has a password: the configured credential, verified as before. */
    const [{ any } = { any: true }] = await sql<{ any: boolean }[]>`select app.auth_any_credential() as any`;
    if (!any && options.config !== null) {
      const ok = await verifyCredential(options.config, { email: body['email'], password: body['password'] });
      if (!ok || unknownFields) return refuse();
      await sql`select app.auth_bootstrap(${options.config.userId}::uuid, ${options.config.email}, ${options.config.passwordHash})`;
      options.log('The configured credential signed in the first owner and became their password; AUTH_EMAIL / AUTH_PASSWORD_HASH are ignored from now on.');
      bootstrapSaid = true;
      options.throttle.succeed(g.key, g.at);
      const issued = await issue(options.config.userId, options.config.orgId, request);
      return reply.code(200).send({ ...issued, secure: isSecureConnection(request, options.trustProxy) });
    }
    if (any && options.config !== null && !bootstrapSaid) {
      options.log('An account has a password, so the configured AUTH_EMAIL / AUTH_PASSWORD_HASH are ignored.');
      bootstrapSaid = true;
    }

    /* ONE query, then ONE argon2 verification, whichever way it fails. */
    const [row] = await sql<{ user_id: string; password_hash: string }[]>`select user_id, password_hash from app.auth_credential(${email})`;
    const ok = await passwords.verify(body['password'], row?.password_hash ?? null);
    if (!ok || unknownFields || row === undefined) return refuse(row?.user_id ?? null);
    /* Sir's approval queue (0165): a sign-up waiting for approval is told so — only to someone who knows its password. */
    const [appr] = await sql<{ approval: string | null }[]>`select app.auth_approval(${row.user_id}::uuid) as approval`;
    if (appr?.approval === 'pending') { logLogin(row.user_id, false); return reply.code(403).send(AWAITING_APPROVAL); }
    if (appr?.approval === 'rejected') return refuse(row.user_id);
    const [home] = await sql<{ org_id: string }[]>`select org_id from app.auth_home_org(${row.user_id}::uuid)`;
    if (home === undefined) return refuse(row.user_id);
    options.throttle.succeed(g.key, g.at);
    logLogin(row.user_id, true);
    const issued = await issue(row.user_id, home.org_id, request);
    return reply.code(200).send({ ...issued, secure: isSecureConnection(request, options.trustProxy) });
  });

  app.post('/v1/auth/signup', async (request, reply) => {
    const g = gate(options.accountThrottle, request);
    if (!g.ok) return reply.code(429).header('retry-after', String(g.retryAfterSeconds)).send({ error: 'too many attempts', retryAfterSeconds: g.retryAfterSeconds });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
    const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
    if (!EMAIL.test(email) || email.length > 200) return reply.code(400).send({ error: 'Enter your email address.' });
    if (name === '' || name.length > 120) return reply.code(400).send({ error: 'Enter your name (120 characters or fewer).' });
    const weak = passwordProblem(body['password']);
    if (weak !== null) return reply.code(400).send({ error: weak });

    /* A role without its own organisation joins one from an invitation, whose role it takes. */
    let persona: Persona | null = isPersona(body['persona']) ? body['persona'] : null;
    let invitationHash: string | null = null;
    if (typeof body['invitation'] === 'string' && body['invitation'] !== '') {
      invitationHash = sha256hex(body['invitation']);
      const [inv] = await sql<{ email: string; persona: string; expired: boolean; accepted: boolean }[]>`
        select email, persona, expired, accepted from app.invitation_by_token(${invitationHash})`;
      if (inv === undefined || inv.expired || inv.accepted) return reply.code(400).send({ error: 'This invitation has expired or was already used. Ask for a new one.' });
      if (inv.email.toLowerCase() !== email) return reply.code(400).send({ error: 'This invitation is for a different email address.' });
      persona = isPersona(inv.persona) ? inv.persona : persona;
    }
    if (persona === null) return reply.code(400).send({ error: 'Choose one of the eight roles.' });
    if (invitationHash === null && !OWN_ORGANISATION.includes(persona)) {
      return reply.code(400).send({ error: 'Cast, crew and directors join a production from the invitation it sends you. Open the link in that email to sign up.' });
    }
    const checked = checkAnswers(persona, body['answers']);
    if (!checked.ok) return reply.code(400).send({ error: checked.error });

    const hash = await hashPassword(body['password'] as string, randomBytes(16));
    const [made] = await sql<{ id: string | null }[]>`select app.auth_signup(${email}, ${name}, ${persona}, ${hash}, ${JSON.stringify(checked.answers)}::text::jsonb) as id`;
    const userId = made?.id ?? null;
    if (userId === null) { options.accountThrottle.fail(g.key, g.at); return reply.code(409).send(SIGNUP_REFUSED); }

    let orgId: string;
    if (invitationHash !== null) {
      const [acc] = await sql<{ org_id: string }[]>`select org_id from app.invitation_accept(${invitationHash}, ${userId}::uuid)`;
      if (acc === undefined) return reply.code(409).send(SIGNUP_REFUSED);
      orgId = acc.org_id;
      /* Sir's Registrations (0206): who sent the invitation this account was made from. */
      await sql`select app.auth_record_registration(${userId}::uuid, ${invitationHash})`;
    } else {
      const [org] = await sql<{ id: string }[]>`select app.auth_create_org(${userId}::uuid, ${organisationName(persona, checked.answers, name)}) as id`;
      orgId = org?.id ?? '';
      /* Sir's Registrations (0206): an account made on its own. */
      await sql`select app.auth_record_registration(${userId}::uuid, ${null})`;
      // A studio opens on a production of its own, which it renames; every page is a production's.
      await withOrgContext(sql, userId, orgId, (tx) => tx`insert into projects (org_id, title) values (${orgId}, 'My first production')`);
      await sendVerify(userId, orgId, email);
      /* Sir's approval queue (0165): while the platform asks for it, a new account waits and has no session yet. */
      const [held] = await sql<{ held: boolean }[]>`select app.auth_hold_for_approval(${userId}::uuid) as held`;
      if (held?.held === true) {
        options.accountThrottle.succeed(g.key, g.at);
        return reply.code(202).send(SIGNUP_WAITING);
      }
    }
    /* 0215 · sir's welcome email for people joining, when the admin has one switched on. Never costs the sign-up. */
    const newUser = userId;
    await withOrgContext(sql, newUser, orgId, (tx, m) =>
      tryWelcome(tx, options.log, (sp) => sendWelcomeToUser(sp, m, 'joining', newUser, options.publicUrl))).catch((error: unknown) => {
      options.log(`welcome email not sent: ${(error as Error).message}`);
    });
    options.accountThrottle.succeed(g.key, g.at);
    const issued = await issue(userId, orgId, request);
    return reply.code(201).send({ ...issued, secure: isSecureConnection(request, options.trustProxy) });
  });

  app.post('/v1/auth/refresh', async (request, reply) => {
    const g = gate(options.accountThrottle, request);
    if (!g.ok) return reply.code(429).send({ error: 'too many attempts', retryAfterSeconds: g.retryAfterSeconds });
    const parts = splitRefresh((request.body as { refreshToken?: unknown } | null)?.refreshToken);
    const [s] = parts === null ? [] : await sql<{ user_id: string; org_id: string }[]>`select user_id, org_id from app.auth_session_refresh(${parts.sid}::uuid, ${parts.secretHash})`;
    if (parts === null || s === undefined) { options.accountThrottle.fail(g.key, g.at); return reply.code(401).send({ error: 'unauthenticated' }); }
    const [me] = await sql<{ persona: string | null }[]>`select persona from app.auth_me(${s.user_id}::uuid)`;
    const [m] = await sql<{ role: string | null }[]>`select app.auth_membership(${s.user_id}::uuid, ${s.org_id}::uuid) as role`;
    if (m?.role === null || m === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    return {
      token: mintToken({ sub: s.user_id, sid: parts.sid, persona: me?.persona ?? null, role: m.role }, options.jwtSecret, Math.floor(now() / 1000)),
      orgId: s.org_id,
      expiresInSeconds: TOKEN_TTL_SECONDS,
    };
  });

  app.post('/v1/auth/logout', async (request, reply) => {
    const sid = request.sessionId;
    if (request.userId !== undefined && sid !== undefined) {
      await sql`select app.auth_session_revoke(${sid}::uuid, ${request.userId}::uuid)`;
      options.sessions.forget(sid);
      await sql`select app.record_account_event(${request.userId}::uuid, 'Logged out', 'info', ${request.ip ?? ''}, ${deviceOf(request.headers['user-agent'])})`;
    }
    return reply.code(204).send();
  });

  app.post('/v1/auth/verify', async (request, reply) => {
    const g = gate(options.accountThrottle, request);
    if (!g.ok) return reply.code(429).send({ error: 'too many attempts', retryAfterSeconds: g.retryAfterSeconds });
    const token = (request.body as { token?: unknown } | null)?.token;
    const [u] = typeof token !== 'string' ? [] : await sql<{ id: string | null }[]>`select app.auth_token_use('verify', ${sha256hex(token)}) as id`;
    if (u?.id == null) { options.accountThrottle.fail(g.key, g.at); return reply.code(400).send({ error: 'This link has expired or was already used. Sign in and send a new one.' }); }
    return { verified: true };
  });

  app.post('/v1/auth/verify/resend', async (request, reply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const [me] = await sql<{ email: string; verified: boolean }[]>`select email, verified from app.auth_me(${userId}::uuid)`;
    if (me === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    if (me.verified) return { sent: false, verified: true };
    const [home] = await sql<{ org_id: string }[]>`select org_id from app.auth_home_org(${userId}::uuid)`;
    if (home === undefined) return reply.code(409).send({ error: 'You are not a member of any studio yet.' });
    await sendVerify(userId, home.org_id, me.email);
    return { sent: true, verified: false };
  });

  app.post('/v1/auth/forgot', async (request, reply) => {
    const g = gate(options.accountThrottle, request);
    if (!g.ok) return reply.code(429).send({ error: 'too many attempts', retryAfterSeconds: g.retryAfterSeconds });
    const email = (request.body as { email?: unknown } | null)?.email;
    // The work happens after the answer, so the answer's timing says nothing about the email.
    void (async () => {
      if (typeof email !== 'string' || !EMAIL.test(email.trim())) return;
      const [u] = await sql<{ id: string | null }[]>`select app.auth_user_by_email(${email}) as id`;
      if (u?.id == null) return;
      const [home] = await sql<{ org_id: string }[]>`select org_id from app.auth_home_org(${u.id}::uuid)`;
      if (home === undefined) return;
      const t = newSecret();
      await sql`select app.auth_token_create(${u.id}::uuid, 'reset', ${t.hash})`;
      await sendMail(u.id, home.org_id, email.trim().toLowerCase(), 'reset', layout({
        subject: 'Choose a new password for Costume AI',
        heading: 'Choose a new password',
        paragraphs: ['Somebody asked to reset the password for this email. If it was you, the link below works for one hour. If not, ignore this mail: nothing has changed.'],
        button: { label: 'Choose a new password', href: `${options.publicUrl}/reset/${encodeURIComponent(t.token)}` },
      }));
    })().catch((error: unknown) => { request.log.error({ err: error }, 'forgot-password mail could not be queued'); });
    return reply.code(202).send(FORGOT_ANSWER);
  });

  app.post('/v1/auth/reset', async (request, reply) => {
    const g = gate(options.accountThrottle, request);
    if (!g.ok) return reply.code(429).send({ error: 'too many attempts', retryAfterSeconds: g.retryAfterSeconds });
    const body = (request.body ?? {}) as { token?: unknown; password?: unknown };
    const weak = passwordProblem(body.password);
    if (weak !== null) return reply.code(400).send({ error: weak });
    const [u] = typeof body.token !== 'string' ? [] : await sql<{ id: string | null }[]>`select app.auth_token_use('reset', ${sha256hex(body.token)}) as id`;
    if (u?.id == null) { options.accountThrottle.fail(g.key, g.at); return reply.code(400).send({ error: 'This link has expired or was already used. Ask for a new one.' }); }
    const hash = await hashPassword(body.password as string, randomBytes(16));
    // A new password ends every session of that person (0123's app.auth_set_password).
    await sql`select app.auth_set_password(${u.id}::uuid, ${hash})`;
    return { reset: true };
  });

  app.post('/v1/auth/password', async (request, reply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const body = (request.body ?? {}) as { current?: unknown; next?: unknown };
    const [me] = await sql<{ email: string }[]>`select email from app.auth_me(${userId}::uuid)`;
    const [row] = me === undefined ? [] : await sql<{ password_hash: string }[]>`select password_hash from app.auth_credential(${me.email})`;
    if (!(await passwords.verify(body.current, row?.password_hash ?? null))) return reply.code(400).send({ error: 'Your current password is not that.' });
    const weak = passwordProblem(body.next);
    if (weak !== null) return reply.code(400).send({ error: weak });
    await sql`select app.auth_set_password(${userId}::uuid, ${await hashPassword(body.next as string, randomBytes(16))})`;
    await sql`select app.record_account_event(${userId}::uuid, 'Changed password', 'info', ${request.ip ?? ''}, ${deviceOf(request.headers['user-agent'])})`;
    if (request.sessionId !== undefined) options.sessions.forget(request.sessionId);
    const orgId = request.headers['x-org-id'];
    const [home] = await sql<{ org_id: string }[]>`select org_id from app.auth_home_org(${userId}::uuid)`;
    const [inOrg] = typeof orgId === 'string' ? await sql<{ role: string | null }[]>`select app.auth_membership(${userId}::uuid, ${orgId}::uuid) as role` : [];
    const issued = await issue(userId, inOrg?.role != null && typeof orgId === 'string' ? orgId : home?.org_id ?? '', request);
    return { ...issued, secure: isSecureConnection(request, options.trustProxy) };
  });

  app.get('/v1/auth/sessions', async (request, reply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const rows = await sql<{ id: string; org_id: string; created_at: Date; last_seen_at: Date; expires_at: Date; user_agent: string | null }[]>`
      select * from app.auth_sessions_of(${userId}::uuid)`;
    return { sessions: rows.map((r) => ({ id: r.id, orgId: r.org_id, createdAt: r.created_at, lastSeenAt: r.last_seen_at, expiresAt: r.expires_at, userAgent: r.user_agent, current: r.id === request.sessionId })) };
  });

  app.delete('/v1/auth/sessions/:id', async (request, reply) => {
    const userId = request.userId;
    if (userId === undefined) return reply.code(401).send({ error: 'unauthenticated' });
    const { id } = request.params as { id: string };
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply.code(404).send({ error: 'session not found' });
    const [r] = await sql<{ ok: boolean }[]>`select app.auth_session_revoke(${id}::uuid, ${userId}::uuid) as ok`;
    if (r?.ok !== true) return reply.code(404).send({ error: 'session not found' });
    options.sessions.forget(id);
    return reply.code(204).send();
  });

  app.post('/v1/auth/demo', async (request, reply) => {
    if (!options.demoMode) return reply.code(404).send({ error: 'not found' });
    const persona = (request.body as { persona?: unknown } | null)?.persona;
    if (!isPersona(persona)) return reply.code(400).send({ error: 'Choose one of the eight roles.' });
    const [u] = await sql<{ id: string | null }[]>`select app.auth_user_by_email(${`demo-${persona}@demo.costume.test`}) as id`;
    const [home] = u?.id == null ? [] : await sql<{ org_id: string }[]>`select org_id from app.auth_home_org(${u.id}::uuid)`;
    if (u?.id == null || home === undefined) return reply.code(404).send({ error: `There is no demo ${persona} in this studio's seed.` });
    const issued = await issue(u.id, home.org_id, request);
    return { ...issued, secure: isSecureConnection(request, options.trustProxy) };
  });
}

/** The paths a request may reach with no token. Everything else is 401 without one. */
export function isPublicAuthPath(method: string, path: string): boolean {
  // Update 5, Prompt 12: the care addresses and hours, for someone who cannot sign in (read through app.public_care).
  if (method === 'GET' && path === '/v1/care/public') return true;
  if (method === 'GET' && (path === '/v1/roles' || /^\/v1\/invitations\/[A-Za-z0-9_-]+$/.test(path))) return true;
  // Update 5, Prompt 11: Razorpay's webhook has no session — its signature over the raw body is its credential —
  // and the policies are for anyone (Razorpay asks for them to be public). `:?` lets the route walk match `:doc`.
  if (method === 'POST' && path === '/v1/billing/webhooks/razorpay') return true;
  // Preview36 completion: Shiprocket's tracking updates have no session either — the studio's token in x-api-key is
  // their credential (routes/shiprocket.ts), and the route answers every refusal alike. One path segment, so the
  // route walk's `:connectionId` matches too.
  if (method === 'POST' && /^\/v1\/courier-updates\/[^/]+$/.test(path)) return true;
  if (method === 'GET' && /^\/v1\/legal\/:?[a-z]+$/.test(path)) return true;
  // 0169 · sir's CMS: the site's menus, a published page and the Consult us banners, for every visitor signed in or not.
  // `:?` lets the route walk match `:slug`.
  if (method === 'GET' && (path === '/v1/site/menus' || path === '/v1/site/banners' || /^\/v1\/site\/pages\/:?[a-z0-9-]+$/.test(path))) return true;
  // 0228 · the published words of sir's designed pages (the Home page, About us, Innovations), for every visitor.
  if (method === 'GET' && /^\/v1\/site\/words\/:?[a-z0-9-]+$/.test(path)) return true;
  // 0232 · sir's costume assistant: the chat corner's config and a question, for every visitor signed in or not.
  if ((method === 'GET' && path === '/v1/assistant/config') || (method === 'POST' && path === '/v1/assistant/chat')) return true;
  // 0245 · a reply's answer as a PDF: only an answer this server sealed is printed (assistant/answer.ts sealerFor).
  if (method === 'POST' && path === '/v1/assistant/pdf') return true;
  // 0247 · "How this chat works": the rules, as the person asking reads them (a session, if any, is verified by the route).
  if (method === 'GET' && path === '/v1/assistant/rules') return true;
  // 0243 · the human assistant's settings (her name, her lines, how she sounds): the corner reads them for every visitor.
  if (method === 'GET' && path === '/v1/human-assistant') return true;
  // 0248 · the demo page, Costume AI's and each website's: read, and a request sent (routes/assistant-share.ts).
  if (path === '/v1/assistant/demo') return method === 'GET' || method === 'POST';
  if (/^\/v1\/sites\/[^/]{1,100}\/demo$/.test(path)) return method === 'GET' || method === 'POST';
  // 0242 · a website's own assistant (routes/assistant-sites.ts): its settings, a question, who may frame it, and a
  // browser's preflight. Each answers only a website's own origins, this app, or a server with the website's key. One
  // segment of anything, as for breakdown links below: a mistyped site id is answered by the route, as an unknown one.
  // 0245 · and a reply's answer as a PDF, for the same callers. 0247 · and "How this chat works".
  if (/^\/v1\/sites\/[^/]{1,100}\/(settings|messages|frame|pdf|rules)$/.test(path)) {
    const what = path.slice(path.lastIndexOf('/') + 1);
    if (method === 'OPTIONS') return what !== 'frame';
    return (method === 'GET' && (what === 'settings' || what === 'frame' || what === 'rules')) || (method === 'POST' && (what === 'messages' || what === 'pdf'));
  }
  // 0244 · the chat corner's saved chats and a visitor's files (routes/assistant-chats.ts): each route establishes its
  // owner itself — a session it verifies, or a visitor's id — and reads and writes that owner's rows alone. `:site` is
  // `home` or a website's public id; one to three segments after it.
  if (/^\/v1\/chats\/[^/]{1,100}(\/[^/]{1,100}){0,3}$/.test(path)) return method === 'GET' || method === 'POST' || method === 'DELETE';
  // 0216 · sir's Profile cards: each page's card design, read by those same pages for every visitor.
  if (method === 'GET' && path === '/v1/site/page-cards') return true;
  // 0174 · a CMS picture's permanent address, shown on those same public pages.
  if (method === 'GET' && /^\/v1\/site\/images\/(:sha|[0-9a-f]{64})$/.test(path)) return true;
  // 0215 · sir's Marketing: an email's unsubscribe link, for whoever holds it — the token in it is the credential.
  if ((method === 'GET' || method === 'POST') && /^\/v1\/marketing\/unsubscribe\/(:token|[0-9a-f]{32})$/.test(path)) return true;
  // 0233 · a director's link to ONE breakdown version, for a director with no account: `<org id>.<secret>` is the
  // credential, and all it reaches is that version and a decision on it (routes/breakdown-approvals.ts). One segment of
  // anything, so a malformed token is answered by the route — as an unknown one is — and not by the session check.
  if (method === 'GET' && /^\/v1\/breakdown-links\/[^/]+$/.test(path)) return true;
  if (method === 'POST' && /^\/v1\/breakdown-links\/[^/]+\/(decisions|opened)$/.test(path)) return true;
  if (method !== 'POST') return false;
  return ['/v1/auth/login', '/v1/auth/signup', '/v1/auth/refresh', '/v1/auth/verify', '/v1/auth/forgot', '/v1/auth/reset', '/v1/auth/demo'].includes(path);
}
