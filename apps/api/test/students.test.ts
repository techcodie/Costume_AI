/**
 * THE STUDENTS WORKSPACE (prototype parity, Prompt 9) — drafts visible only to
 * their author, submit → grade → feedback, community counts, laws, chat
 * unread counts and access, prints shared to the class. A second org shows scope.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c5c5c5c5-c5c5-4c5c-8c5c-c5c5c5c5c5c5';
const OTHER = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
const storage = createS3Storage(TEST_STORAGE);

let app: FastifyInstance;
let owner: postgres.Sql;
let teacher = '';
let student = '';
let third = '';
let outsider = '';
let projectId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload: unknown, headers: Record<string, string>) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const mk = async (email: string, name: string) => (await owner<{ id: string }[]>`insert into users (email, display_name) values (${email}, ${name}) returning id`)[0]?.id ?? '';
  teacher = await mk('t@s.test', 'Tara Wynn'); student = await mk('s@s.test', 'Sol Reyes'); third = await mk('x@s.test', 'Ivo Marsh');
  for (const u of [teacher, student, third]) await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${u}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  outsider = (await owner<{ id: string }[]>`insert into users (email) values ('o@x.test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('assignments', () => {
  let draftId = '';
  let liveId = '';
  let submissionId = '';
  it('a draft is invisible to another member, by list and by id', async () => {
    const d = await call('POST', '/v1/assignments', { title: 'Draft brief', subject: 'History of dress' }, as(teacher));
    expect(d.statusCode, d.body).toBe(201);
    draftId = d.json().assignment.id as string;
    expect(d.json().assignment).toMatchObject({ publishedAt: null, isAuthor: true });
    expect((await call('GET', '/v1/assignments', undefined, as(student))).json().count).toBe(0);
    expect((await call('GET', `/v1/assignments/${draftId}`, undefined, as(student))).statusCode).toBe(404);
    expect((await call('PUT', `/v1/assignments/${draftId}/submission`, { status: 'in_progress' }, as(student))).statusCode).toBe(404);
    expect((await call('GET', '/v1/assignments', undefined, as(teacher))).json().count).toBe(1);
  });

  it('submit a file → the author grades → the feedback reaches the student, and Instructor Feedback lists both sides', async () => {
    const l = await call('POST', '/v1/assignments', { title: 'Silhouette study', marks: 20, dueOn: '2999-01-01', publish: true }, as(teacher));
    liveId = l.json().assignment.id as string;
    expect((await call('PUT', `/v1/assignments/${liveId}/submission`, { status: 'submitted' }, as(student))).statusCode).toBe(400);
    const bytes = Buffer.from('%PDF-1.4 study');
    const sha = createHash('sha256').update(bytes).digest('hex');
    await storage.put(storageKeyFor(ORG, projectId, sha), new Uint8Array(bytes), 'application/pdf');
    const s = await call('PUT', `/v1/assignments/${liveId}/submission?projectId=${projectId}`,
      { status: 'submitted', sha256: sha, mediaType: 'application/pdf', fileName: 'study.pdf' }, as(student));
    expect(s.statusCode, s.body).toBe(200);
    submissionId = s.json().submission.id as string;
    expect(s.json().submission).toMatchObject({ status: 'submitted', file: { name: 'study.pdf' } });
    expect((await call('GET', '/v1/feedback', undefined, as(teacher))).json().toGrade).toHaveLength(1);
    expect((await call('POST', `/v1/submissions/${submissionId}/grade`, { grade: 'A' }, as(third))).statusCode).toBe(404);
    const g = await call('POST', `/v1/submissions/${submissionId}/grade`, { grade: '18/20', feedback: 'Clear research; tighten the hem notes.' }, as(teacher));
    expect(g.json().submission).toMatchObject({ status: 'graded', grade: '18/20', gradedBy: 'Tara Wynn' });
    const mine = (await call('GET', `/v1/assignments/${liveId}`, undefined, as(student))).json();
    expect(mine.assignment.mySubmission).toMatchObject({ grade: '18/20', feedback: 'Clear research; tighten the hem notes.' });
    expect(mine.submissions).toBeNull();
    expect((await call('GET', '/v1/feedback', undefined, as(student))).json().received[0]).toMatchObject({ assignmentTitle: 'Silhouette study', grade: '18/20' });
    expect((await call('PUT', `/v1/assignments/${liveId}/submission`, { status: 'in_progress' }, as(student))).statusCode).toBe(409);
  });

  it('only a draft is deleted, by its author; another org sees nothing', async () => {
    expect((await call('DELETE', `/v1/assignments/${liveId}`, undefined, as(teacher))).statusCode).toBe(409);
    expect((await call('DELETE', `/v1/assignments/${draftId}`, undefined, as(student))).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/assignments/${draftId}`, undefined, as(teacher))).statusCode).toBe(204);
    expect((await call('GET', '/v1/assignments', undefined, as(outsider, OTHER))).json().count).toBe(0);
  });
});

describe('community', () => {
  it('groups count members; a post in a group needs membership; likes toggle once per person', async () => {
    const g = await call('POST', '/v1/community/groups', { name: 'Tailoring circle' }, as(teacher));
    const groupId = g.json().id as string;
    expect((await call('POST', '/v1/community/groups', { name: ' tailoring circle ' }, as(student))).statusCode).toBe(409);
    expect((await call('POST', '/v1/community/posts', { kind: 'question', body: 'Which interlining?', groupId }, as(student))).statusCode).toBe(403);
    await call('POST', `/v1/community/groups/${groupId}/join`, undefined, as(student));
    const groups = (await call('GET', '/v1/community/groups', undefined, as(student))).json().groups as { id: string; members: number; joined: boolean }[];
    expect(groups.find((x) => x.id === groupId)).toMatchObject({ members: 2, joined: true });
    const p = await call('POST', '/v1/community/posts', { kind: 'question', body: 'Which interlining?', groupId }, as(student));
    const postId = p.json().id as string;
    await call('POST', `/v1/community/posts/${postId}/comments`, { body: 'Horsehair canvas.' }, as(teacher));
    expect((await call('POST', `/v1/community/posts/${postId}/react`, undefined, as(teacher))).json()).toEqual({ liked: true, likes: 1 });
    expect((await call('POST', `/v1/community/posts/${postId}/react`, undefined, as(third))).json()).toEqual({ liked: true, likes: 2 });
    expect((await call('POST', `/v1/community/posts/${postId}/react`, undefined, as(teacher))).json()).toEqual({ liked: false, likes: 1 });
    const feed = (await call('GET', '/v1/community/posts?kind=question', undefined, as(student))).json().posts as { id: string; likes: number; comments: unknown[] }[];
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ id: postId, likes: 1 });
    expect(feed[0]?.comments).toHaveLength(1);
    expect((await call('GET', '/v1/community/posts?kind=showcase', undefined, as(student))).json().posts).toHaveLength(0);
  });
});

describe('fashion laws', () => {
  it('an https source is required; topics are a closed set; no summary stays null', async () => {
    expect((await call('POST', '/v1/laws', { title: 'X', jurisdiction: 'india', sourceUrl: 'http://x.org' }, as(teacher))).statusCode).toBe(400);
    expect((await call('POST', '/v1/laws', { title: 'X', jurisdiction: 'india', sourceUrl: 'https://x.org', topics: ['fashion'] }, as(teacher))).statusCode).toBe(400);
    const r = await call('POST', '/v1/laws', { title: 'The Designs Act', jurisdiction: 'india', year: 2000, topics: ['ip'], sourceUrl: 'https://www.indiacode.nic.in/' }, as(teacher));
    expect(r.statusCode, r.body).toBe(201);
    const laws = (await call('GET', '/v1/laws', undefined, as(student))).json().laws as { summary: string | null; topics: string[] }[];
    expect(laws).toHaveLength(1);
    expect(laws[0]).toMatchObject({ summary: null, topics: ['ip'] });
  });
});

describe('chat', () => {
  it('a direct thread is one per pair, unreadable by a third member; unread drops when read', async () => {
    const a = await call('POST', '/v1/chat/direct', { userId: student }, as(teacher));
    const again = await call('POST', '/v1/chat/direct', { userId: teacher }, as(student));
    expect(again.json().id).toBe(a.json().id);
    const id = a.json().id as string;
    await call('POST', `/v1/chat/threads/${id}/messages`, { body: 'Fittings moved to Thursday.' }, as(teacher));
    await call('POST', `/v1/chat/threads/${id}/messages`, { body: 'Bring the toile.' }, as(teacher));
    expect((await call('GET', `/v1/chat/threads/${id}/messages`, undefined, as(third))).statusCode).toBe(404);
    const unread = () => call('GET', '/v1/chat/threads', undefined, as(student)).then((r) => (r.json().threads as { id: string; unread: number }[]).find((t) => t.id === id)?.unread);
    expect(await unread()).toBe(2);
    expect((await call('GET', '/v1/students/overview', undefined, as(student))).json().unread).toBe(2);
    await call('POST', `/v1/chat/threads/${id}/read`, undefined, as(student));
    expect(await unread()).toBe(0);
    // The sender's own messages never count as unread for them.
    expect((await call('GET', '/v1/chat/threads', undefined, as(teacher))).json().threads.find((t: { id: string }) => t.id === id).unread).toBe(0);
  });
});

describe('prints shared to the class', () => {
  it('private until shared; sharing is the author’s', async () => {
    const r = await call('POST', '/v1/my/prints', { title: 'Ikat sample', technique: 'Resist dye', era: '19th century' }, as(student));
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().item.id as string;
    expect((await call('GET', '/v1/my/prints', undefined, as(teacher))).json().count).toBe(0);
    expect((await call('GET', '/v1/class/prints', undefined, as(teacher))).json().items).toHaveLength(0);
    expect((await call('POST', `/v1/my/items/${id}/share`, {}, as(teacher))).statusCode).toBe(404);
    expect((await call('POST', `/v1/my/items/${id}/share`, {}, as(student))).json()).toEqual({ shared: true });
    expect((await call('GET', '/v1/class/prints', undefined, as(teacher))).json().items[0]).toMatchObject({ title: 'Ikat sample', createdBy: 'Sol Reyes' });
  });

  it('school and programme are saved per member and show on the overview', async () => {
    await call('PUT', '/v1/me/profile', { school: 'Northgate School of Design', programme: 'BDes Fashion' }, as(student));
    expect((await call('GET', '/v1/students/overview', undefined, as(student))).json()).toMatchObject({ school: 'Northgate School of Design', programme: 'BDes Fashion' });
    expect((await call('GET', '/v1/students/overview', undefined, as(teacher))).json()).toMatchObject({ school: null, programme: null });
  });
});
