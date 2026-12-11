/**
 * A CLASS JOIN LINK (0191) — made by the studio's team, shown once, kept as a
 * hash, one live at a time, stopped or replaced; and a student account that
 * opens it joining the studio as a viewer, with a session there, while every
 * other account type, an expired link and a stopped one are refused, each
 * with its own sentence.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import {
  LINK_ALREADY_LIVE, LINK_EXPIRED, LINK_REVOKED, LINK_UNKNOWN, NO_LIVE_LINK, NOT_A_STUDENT, NOT_A_TEACHER, STUDENT_CANNOT_MAKE,
} from '../src/routes/student-invites.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const CLASS = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const HOME = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2';
const ELSEWHERE = 'e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e3e3';

let app: FastifyInstance;
let owner: postgres.Sql;
let project = '';
const who = { owner: '', teacher: '', viewer: '', studentAdmin: '', newcomer: '', member: '', guest: '', designer: '' };

const as = (sub: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'DELETE', url: string, headers: Record<string, string>) =>
  app.inject({ method, url, headers, ...(method === 'POST' ? { payload: {} } : {}) });
const sha = (v: string): string => createHash('sha256').update(v, 'utf8').digest('hex');
const roleIn = async (org: string, user: string): Promise<string | null> =>
  (await owner<{ role: string }[]>`select role from memberships where org_id = ${org} and user_id = ${user}::uuid`)[0]?.role ?? null;

let token = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const mk = async (email: string, name: string, persona: string): Promise<string> =>
    (await owner<{ id: string }[]>`insert into users (email, display_name, persona) values (${email}, ${name}, ${persona}) returning id`)[0]?.id ?? '';
  for (const [org, name] of [[CLASS, 'Class Studio'], [HOME, 'Newcomer’s Own'], [ELSEWHERE, 'Designer’s Own']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  who.owner = await mk('owner@join.test', 'Ravi Owner', 'designer');
  who.teacher = await mk('teacher@join.test', 'Tara Wynn', 'designer');
  who.viewer = await mk('viewer@join.test', 'Vik Viewer', 'designer');
  who.studentAdmin = await mk('student-admin@join.test', 'Stu Admin', 'student');
  who.newcomer = await mk('newcomer@join.test', 'Nia Calder', 'student');
  who.member = await mk('member@join.test', 'Mo Member', 'student');
  who.guest = await mk('guest@join.test', 'Gus Guest', 'student');
  who.designer = await mk('designer@join.test', 'Dee Signer', 'designer');
  const member = async (org: string, user: string, role: string): Promise<void> => {
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${user}::uuid, ${role})`;
  };
  await member(CLASS, who.owner, 'owner');
  await member(CLASS, who.teacher, 'designer');
  await member(CLASS, who.viewer, 'viewer');
  await member(CLASS, who.studentAdmin, 'admin');
  await member(CLASS, who.member, 'designer');
  await member(CLASS, who.guest, 'guest');
  await member(HOME, who.newcomer, 'owner');
  await member(ELSEWHERE, who.designer, 'owner');
  project = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${CLASS}, 'Class film') returning id`)[0]?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('making the class link', () => {
  it('a teacher makes one: the link is shown once, 30 days, and only its SHA-256 is kept', async () => {
    const r = await call('POST', '/v1/students/invites', as(who.teacher, CLASS));
    expect(r.statusCode, r.body).toBe(201);
    const b = r.json() as { token: string; url: string; link: { id: string; createdAt: string; expiresAt: string; expired: boolean; madeBy: string } };
    token = b.token;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(b.url).toBe(`https://studio.example/students/join/${token}`);
    expect(b.link.madeBy).toBe('Tara Wynn');
    expect(b.link.expired).toBe(false);
    expect(new Date(b.link.expiresAt).getTime() - new Date(b.link.createdAt).getTime()).toBe(30 * 86_400_000);
    const rows = await owner<Record<string, unknown>[]>`select * from student_join_links where org_id = ${CLASS}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.['token_hash']).toBe(sha(token));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('read back, the team sees when it ends, never the token; a second live link is refused', async () => {
    const r = await call('GET', '/v1/students/invites', as(who.owner, CLASS));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ canManage: true, link: { madeBy: 'Tara Wynn', expired: false } });
    expect(r.body).not.toContain(token);
    const again = await call('POST', '/v1/students/invites', as(who.owner, CLASS));
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe(LINK_ALREADY_LIVE);
  });

  it('a viewer cannot make or stop one, nor can an account made for a student, even an admin of the studio', async () => {
    for (const [user, sentence] of [[who.viewer, NOT_A_TEACHER], [who.studentAdmin, STUDENT_CANNOT_MAKE]] as const) {
      const read = await call('GET', '/v1/students/invites', as(user, CLASS));
      expect(read.json()).toEqual({ canManage: false, link: null });
      for (const [method, url] of [['POST', '/v1/students/invites'], ['POST', '/v1/students/invites/regenerate'], ['DELETE', '/v1/students/invites']] as const) {
        const r = await call(method, url, as(user, CLASS));
        expect(r.statusCode, `${method} ${url}`).toBe(403);
        expect(r.json().error).toBe(sentence);
      }
    }
    expect((await owner`select 1 from student_join_links where org_id = ${CLASS} and revoked_at is null`).length).toBe(1);
  });
});

describe('opening it', () => {
  it('a student account in its own studio sees which studio it is, and joins it as a viewer with a session there', async () => {
    const seen = await call('GET', `/v1/students/invites/${token}`, as(who.newcomer, HOME));
    expect(seen.statusCode, seen.body).toBe(200);
    expect(seen.json()).toMatchObject({ organisation: 'Class Studio', madeBy: 'Tara Wynn', state: 'open', student: true, alreadyMember: false, canJoin: true });

    const r = await call('POST', `/v1/students/invites/${token}/accept`, as(who.newcomer, HOME));
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json() as { token: string; refreshToken: string; orgId: string; projectId: string; persona: string; joined: boolean };
    expect(b).toMatchObject({ orgId: CLASS, projectId: project, persona: 'student', joined: true });
    expect(await roleIn(CLASS, who.newcomer)).toBe('viewer');
    expect(await roleIn(HOME, who.newcomer)).toBe('owner');

    // The session it returns is a real one in the class's studio: its registration lists that studio's teachers.
    const reg = await app.inject({ method: 'GET', url: '/v1/students/registration', headers: { authorization: `Bearer ${b.token}`, 'x-org-id': CLASS } });
    expect(reg.statusCode, reg.body).toBe(200);
    // Its owners, admins and designers who are not student accounts: never the viewer, the guest or a student member.
    expect((reg.json().teachers as { name: string }[]).map((t) => t.name)).toEqual(['Ravi Owner', 'Tara Wynn']);
    expect(reg.json().deciders).toEqual([{ id: who.owner, name: 'Ravi Owner', as: 'owner' }]);
  });

  it('opened again, it changes nothing and still opens the studio', async () => {
    const r = await call('POST', `/v1/students/invites/${token}/accept`, as(who.newcomer, HOME));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ orgId: CLASS, joined: false });
    expect(await roleIn(CLASS, who.newcomer)).toBe('viewer');
  });

  it('a student who is already a member keeps their role; a student who is a guest becomes a viewer', async () => {
    const seen = await call('GET', `/v1/students/invites/${token}`, as(who.member, CLASS));
    expect(seen.json()).toMatchObject({ alreadyMember: true, canJoin: true });
    const m = await call('POST', `/v1/students/invites/${token}/accept`, as(who.member, CLASS));
    expect(m.statusCode, m.body).toBe(200);
    expect(m.json().joined).toBe(false);
    expect(await roleIn(CLASS, who.member)).toBe('designer');

    // A guest reaches both routes (auth/guests.ts names them) from the studio they are a guest of.
    expect((await call('GET', `/v1/students/invites/${token}`, as(who.guest, CLASS))).json()).toMatchObject({ alreadyMember: false, canJoin: true });
    const g = await call('POST', `/v1/students/invites/${token}/accept`, as(who.guest, CLASS));
    expect(g.statusCode, g.body).toBe(200);
    expect(g.json().joined).toBe(true);
    expect(await roleIn(CLASS, who.guest)).toBe('viewer');
  });

  it('an account made for another role sees the studio, is told it cannot join, and joins nothing', async () => {
    const seen = await call('GET', `/v1/students/invites/${token}`, as(who.designer, ELSEWHERE));
    expect(seen.json()).toMatchObject({ organisation: 'Class Studio', state: 'open', student: false, canJoin: false });
    const r = await call('POST', `/v1/students/invites/${token}/accept`, as(who.designer, ELSEWHERE));
    expect(r.statusCode).toBe(403);
    expect(r.json().error).toBe(NOT_A_STUDENT);
    expect(await roleIn(CLASS, who.designer)).toBeNull();
  });

  it('a link nobody made is unknown; signed out, nothing is answered', async () => {
    const fake = 'x'.repeat(43);
    const seen = await call('GET', `/v1/students/invites/${fake}`, as(who.newcomer, HOME));
    expect(seen.statusCode).toBe(404);
    expect(seen.json().error).toBe(LINK_UNKNOWN);
    const r = await call('POST', `/v1/students/invites/${fake}/accept`, as(who.newcomer, HOME));
    expect(r.statusCode).toBe(404);
    expect(r.json().error).toBe(LINK_UNKNOWN);
    expect((await app.inject({ method: 'GET', url: `/v1/students/invites/${token}` })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: `/v1/students/invites/${token}/accept`, payload: {} })).statusCode).toBe(401);
  });
});

describe('replacing, stopping and running out', () => {
  let newer = '';

  it('a new link replaces the old one: the old one says it was stopped and admits nobody', async () => {
    const r = await call('POST', '/v1/students/invites/regenerate', as(who.owner, CLASS));
    expect(r.statusCode, r.body).toBe(201);
    newer = (r.json() as { token: string }).token;
    expect(newer).not.toBe(token);
    const old = await call('GET', `/v1/students/invites/${token}`, as(who.designer, ELSEWHERE));
    expect(old.json()).toMatchObject({ state: 'revoked', canJoin: false });
    const late = await owner<{ id: string }[]>`insert into users (email, display_name, persona) values ('late@join.test', 'Lee Late', 'student') returning id`;
    const lateId = late[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${lateId}::uuid, 'viewer')`;
    const refused = await call('POST', `/v1/students/invites/${token}/accept`, as(lateId, HOME));
    expect(refused.statusCode).toBe(410);
    expect(refused.json().error).toBe(LINK_REVOKED);
    expect(await roleIn(CLASS, lateId)).toBeNull();
    const rows = await owner<{ live: number; stopped_by_owner: number }[]>`
      select count(*) filter (where revoked_at is null)::int as live, count(*) filter (where revoked_by = ${who.owner}::uuid)::int as stopped_by_owner
      from student_join_links where org_id = ${CLASS}`;
    expect(rows[0]).toEqual({ live: 1, stopped_by_owner: 1 });
    expect((await call('GET', `/v1/students/invites/${newer}`, as(lateId, HOME))).json()).toMatchObject({ state: 'open', canJoin: true });
  });

  it('stopped, the studio has no live link, and stopping again says so', async () => {
    const r = await call('DELETE', '/v1/students/invites', as(who.teacher, CLASS));
    expect(r.statusCode, r.body).toBe(204);
    expect((await call('GET', '/v1/students/invites', as(who.teacher, CLASS))).json()).toEqual({ canManage: true, link: null });
    const again = await call('DELETE', '/v1/students/invites', as(who.teacher, CLASS));
    expect(again.statusCode).toBe(404);
    expect(again.json().error).toBe(NO_LIVE_LINK);
    const refused = await call('POST', `/v1/students/invites/${newer}/accept`, as(who.designer, ELSEWHERE));
    expect(refused.statusCode).toBe(410);
    expect(refused.json().error).toBe(LINK_REVOKED);
  });

  it('after 30 days it says it has expired and admits nobody; a new one can then be made', async () => {
    const made = await call('POST', '/v1/students/invites', as(who.teacher, CLASS));
    expect(made.statusCode, made.body).toBe(201);
    const t = (made.json() as { token: string }).token;
    // Thirty-one days on, by the database's clock (the one app.student_join reads).
    await owner`update student_join_links set created_at = now() - interval '31 days', expires_at = now() - interval '1 day'
      where org_id = ${CLASS} and revoked_at is null`;
    const late = await owner<{ id: string }[]>`insert into users (email, display_name, persona) values ('later@join.test', 'Lou Later', 'student') returning id`;
    const lateId = late[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${lateId}::uuid, 'viewer')`;
    expect((await call('GET', `/v1/students/invites/${t}`, as(lateId, HOME))).json()).toMatchObject({ state: 'expired', canJoin: false });
    const refused = await call('POST', `/v1/students/invites/${t}/accept`, as(lateId, HOME));
    expect(refused.statusCode).toBe(410);
    expect(refused.json().error).toBe(LINK_EXPIRED);
    expect(await roleIn(CLASS, lateId)).toBeNull();
    expect((await call('GET', '/v1/students/invites', as(who.teacher, CLASS))).json()).toMatchObject({ link: { expired: true } });
    // An expired link is not live: making one stops it and makes the next.
    const next = await call('POST', '/v1/students/invites', as(who.teacher, CLASS));
    expect(next.statusCode, next.body).toBe(201);
    const [counts] = await owner<{ live: number; all: number }[]>`
      select count(*) filter (where revoked_at is null)::int as live, count(*)::int as all from student_join_links where org_id = ${CLASS}`;
    expect(counts).toEqual({ live: 1, all: 4 });
  });
});
