/**
 * THE STUDIO SWITCHER (0191) — every studio the signed-in person belongs to,
 * and nobody else's; a session minted in one of them, which replaces the one
 * the switch came from; any other studio a 404 indistinguishable from one that
 * does not exist; and the new session sees the new studio's rows only.
 */
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { NO_PRODUCTION, NOT_YOUR_STUDIO } from '../src/routes/studios.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const CLASS = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const OWN = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2';
const OTHER = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e3e3';
const EMPTY = 'f4f4f4f4-f4f4-4f4f-8f4f-f4f4f4f4f4f4';
const GUEST_HOME = 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5';
/** Well-formed, and no studio has it. */
const NOWHERE = 'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b6b6';

let app: FastifyInstance;
let owner: postgres.Sql;
const who = { student: '', outsider: '', guest: '' };
const projects = { class: '', own: '', other: '', guestHome: '' };

const as = (sub: string, org: string, sid?: string) =>
  ({ authorization: `Bearer ${app.jwt.sign(sid === undefined ? { sub } : { sub, sid })}`, 'x-org-id': org });
const studios = (headers: Record<string, string>) => app.inject({ method: 'GET', url: '/v1/me/studios', headers });
const switchTo = (org: string, headers: Record<string, string>) =>
  app.inject({ method: 'POST', url: `/v1/me/studios/${org}/switch`, headers, payload: {} });
/** A live session row for `user` in `org`, as a sign-in leaves one. */
const signedIn = async (user: string, org: string): Promise<string> =>
  (await owner<{ id: string }[]>`select app.auth_session_start(${user}::uuid, ${org}::uuid, ${randomBytes(32).toString('hex')}, 'test') as id`)[0]?.id ?? '';

interface Switched { token: string; refreshToken: string; orgId: string; projectId: string; expiresInSeconds: number; persona: string | null; secure: boolean }

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const mk = async (email: string, name: string, persona: string): Promise<string> =>
    (await owner<{ id: string }[]>`insert into users (email, display_name, persona) values (${email}, ${name}, ${persona}) returning id`)[0]?.id ?? '';
  for (const [org, name] of [[CLASS, 'A Class Studio'], [OWN, 'Nia’s Own'], [OTHER, 'Not Hers'], [EMPTY, 'Empty Studio'], [GUEST_HOME, 'Gus’s Own']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  who.student = await mk('student@switch.test', 'Nia Calder', 'student');
  who.outsider = await mk('outsider@switch.test', 'Otto Side', 'designer');
  who.guest = await mk('guest@switch.test', 'Gus Guest', 'designer');
  const member = async (org: string, user: string, role: string): Promise<void> => {
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${user}::uuid, ${role})`;
  };
  await member(OWN, who.student, 'owner');
  await member(CLASS, who.student, 'viewer');
  await member(EMPTY, who.student, 'designer');
  await member(OTHER, who.outsider, 'owner');
  await member(CLASS, who.outsider, 'owner');
  await member(GUEST_HOME, who.guest, 'owner');
  await member(CLASS, who.guest, 'guest');
  const project = async (org: string, title: string): Promise<string> =>
    (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${org}, ${title}) returning id`)[0]?.id ?? '';
  projects.class = await project(CLASS, 'Class film');
  projects.own = await project(OWN, 'My first production');
  projects.other = await project(OTHER, 'Somebody else’s film');
  projects.guestHome = await project(GUEST_HOME, 'Gus’s film');
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the studios a person belongs to', () => {
  it('lists every one of their own memberships and nobody else’s — id, name, role and which is current, nothing more', async () => {
    const r = await studios(as(who.student, OWN));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({
      studios: [
        { orgId: CLASS, name: 'A Class Studio', role: 'viewer', current: false },
        { orgId: EMPTY, name: 'Empty Studio', role: 'designer', current: false },
        { orgId: OWN, name: 'Nia’s Own', role: 'owner', current: true },
      ],
    });
    // A studio she is not in is not named, by id or by name, even though a member of hers owns it.
    expect(r.body).not.toContain(OTHER);
    expect(r.body).not.toContain('Not Hers');
  });

  it('the function behind it answers only for the acting user, and refuses when there is none', async () => {
    await expect(owner`select * from app.my_studios()`).rejects.toThrow(/no acting user/);
    const asOutsider = await owner.begin(async (tx) => {
      await tx`select set_config('app.current_user', ${who.outsider}, true)`;
      return tx<{ org_id: string }[]>`select org_id::text from app.my_studios()`;
    });
    expect(asOutsider.map((r) => r.org_id).sort()).toEqual([CLASS, OTHER].sort());
  });

  it('the current one is the studio the request is made in', async () => {
    const r = await studios(as(who.student, CLASS));
    expect(r.statusCode, r.body).toBe(200);
    const list = (r.json() as { studios: { orgId: string; current: boolean }[] }).studios;
    expect(list.filter((s) => s.current).map((s) => s.orgId)).toEqual([CLASS]);
  });

  it('a request made in a studio they are not in is refused, so the list is never somebody else’s', async () => {
    const r = await studios(as(who.student, OTHER));
    expect(r.statusCode).toBe(403);
  });
});

describe('switching studio', () => {
  it('mints a session in a studio they belong to, opening on its production, and ends the one it came from', async () => {
    const before = await signedIn(who.student, OWN);
    const r = await switchTo(CLASS, as(who.student, OWN, before));
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as Switched;
    expect(b.orgId).toBe(CLASS);
    expect(b.projectId).toBe(projects.class);
    expect(b.persona).toBe('student');
    expect(b.secure).toBe(false);
    const [sid] = b.refreshToken.split('.');
    const rows = await owner<{ id: string; org_id: string; user_id: string; revoked_at: Date | null }[]>`
      select id, org_id, user_id, revoked_at from sessions where id in (${before}::uuid, ${sid ?? ''}::uuid)`;
    expect(rows.find((s) => s.id === sid)).toMatchObject({ org_id: CLASS, user_id: who.student, revoked_at: null });
    expect(rows.find((s) => s.id === before)?.revoked_at).not.toBeNull();

    // The new token works in the class studio, as the viewer she is there.
    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${b.token}`, 'x-org-id': CLASS } });
    expect(me.statusCode, me.body).toBe(200);
    expect(me.json()).toMatchObject({ userId: who.student, role: 'viewer', orgName: 'A Class Studio' });
    // The one it came from does not, at once.
    const stale = await app.inject({ method: 'GET', url: '/v1/me', headers: as(who.student, OWN, before) });
    expect(stale.statusCode).toBe(401);
  });

  it('keeps row-level security: the new session reads the new studio’s rows only', async () => {
    const r = await switchTo(CLASS, as(who.student, OWN));
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as Switched;
    const list = await app.inject({ method: 'GET', url: '/v1/projects', headers: { authorization: `Bearer ${b.token}`, 'x-org-id': b.orgId } });
    expect(list.statusCode, list.body).toBe(200);
    const ids = (list.json() as { projects: { id: string }[] }).projects.map((p) => p.id);
    expect(ids).toEqual([projects.class]);
    expect(list.body).not.toContain(projects.own);
    // And it is no key to a studio she is not in.
    const elsewhere = await app.inject({ method: 'GET', url: '/v1/projects', headers: { authorization: `Bearer ${b.token}`, 'x-org-id': OTHER } });
    expect(elsewhere.statusCode).toBe(403);
    expect(elsewhere.body).not.toContain(projects.other);
  });

  it('a studio they are not in answers exactly what a studio that does not exist answers, and mints nothing', async () => {
    const sessionsBefore = (await owner`select 1 from sessions where user_id = ${who.student}::uuid`).length;
    const notMine = await switchTo(OTHER, as(who.student, OWN));
    const nowhere = await switchTo(NOWHERE, as(who.student, OWN));
    const malformed = await switchTo('not-a-studio', as(who.student, OWN));
    for (const r of [notMine, nowhere, malformed]) {
      expect(r.statusCode).toBe(404);
      expect(r.json()).toEqual({ error: NOT_YOUR_STUDIO });
    }
    expect((await owner`select 1 from sessions where user_id = ${who.student}::uuid`).length).toBe(sessionsBefore);
    expect((await owner`select 1 from sessions where org_id = ${OTHER}`).length).toBe(0);
  });

  it('a studio with no open production is refused, and the person stays where they are', async () => {
    const before = await signedIn(who.student, OWN);
    const r = await switchTo(EMPTY, as(who.student, OWN, before));
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: NO_PRODUCTION });
    expect((await owner<{ revoked_at: Date | null }[]>`select revoked_at from sessions where id = ${before}::uuid`)[0]?.revoked_at).toBeNull();
    expect((await owner`select 1 from sessions where org_id = ${EMPTY}`).length).toBe(0);
  });

  it('a guest of one production can list their studios and switch back to their own', async () => {
    const list = await studios(as(who.guest, CLASS));
    expect(list.statusCode, list.body).toBe(200);
    expect((list.json() as { studios: { orgId: string; role: string }[] }).studios.map((s) => [s.orgId, s.role]))
      .toEqual([[CLASS, 'guest'], [GUEST_HOME, 'owner']]);
    const r = await switchTo(GUEST_HOME, as(who.guest, CLASS));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ orgId: GUEST_HOME, projectId: projects.guestHome });
  });

  it('signed out, neither is reachable', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/me/studios', headers: { 'x-org-id': OWN } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: `/v1/me/studios/${CLASS}/switch`, payload: {} })).statusCode).toBe(401);
  });
});
