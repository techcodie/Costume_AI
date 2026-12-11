/**
 * UPDATE 5 · PROMPT 16a — the studio's control room (D57).
 *
 * Pinned:
 *   - only owners and admins reach it; a designer is refused every route;
 *   - Archive hides a production from the list the switcher and pickers read
 *     (and from the shelf, the counts and the proposal picker), keeps it
 *     readable by its id, and refuses a write to it with one sentence;
 *     Restore brings it back; the only active production cannot be archived;
 *   - removing a member needs the studio's name typed, ends their sessions in
 *     the studio at once, and their next request is refused;
 *   - invitations are listed across productions, resent with a new link
 *     (the old stops working) and revoked;
 *   - the studio is handed over only when the new owner accepts the mailed link;
 *   - storage by kind and the largest files; connections by name — never a
 *     key — with "not set up" and "turned off" told apart; the printed name.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { presenceFrom, serviceConfigured } from '../src/admin/connections.js';
import { ARCHIVED_SENTENCE, buildServer } from '../src/app.js';
import { CONTROL_REFUSED, TYPE_THE_NAME } from '../src/routes/org-console.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO = 'f5f5f5f5-f5f5-4f5f-8f5f-f5f5f5f5f5f5';
const ADMIN_HOME = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';
const NAME = 'Nila Costume House';

let app: FastifyInstance;
let owner: postgres.Sql;
const who = { owner: '', admin: '', designer: '', leaving: '', platform: '' };
let projectA = '';
let projectB = '';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>, sid?: string) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k], ...(sid === undefined ? {} : { sid }) })}`, 'x-org-id': k === 'platform' ? ADMIN_HOME : STUDIO },
  ...(payload === undefined ? {} : { payload }),
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, ${NAME}), (${ADMIN_HOME}, ${ADMIN_HOME}, 'Platform Home')`;
  for (const [k, role] of [['owner', 'owner'], ['admin', 'admin'], ['designer', 'designer'], ['leaving', 'designer']] as const) {
    who[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at) values (${`${k}@room.test`}, ${`Person ${k}`}, now()) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${STUDIO}, ${who[k]}::uuid, ${role})`;
  }
  who.platform = (await owner<{ id: string }[]>`insert into users (email, is_platform_admin) values ('platform@room.test', true) returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ADMIN_HOME}, ${who.platform}::uuid, 'owner')`;
  projectA = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'First film') returning id`)[0]?.id ?? '';
  projectB = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'Second film') returning id`)[0]?.id ?? '';
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example',
    environment: {},
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('who may use the control room', () => {
  it('a designer is refused every control-room route, with one sentence', async () => {
    for (const [method, url] of [
      ['GET', '/v1/org/overview'], ['GET', '/v1/org/people'], ['PUT', `/v1/org/people/${who.leaving}/role`], ['DELETE', `/v1/org/people/${who.leaving}`],
      ['GET', '/v1/org/invitations'], ['GET', '/v1/org/productions'], ['POST', `/v1/projects/${projectB}/archive`], ['GET', '/v1/org/storage'],
      ['GET', '/v1/org/connections'], ['GET', '/v1/org/branding'], ['PUT', '/v1/org/branding'], ['POST', '/v1/org/ownership'],
    ] as const) {
      const r = await as('designer', method, url, method === 'GET' || method === 'DELETE' ? undefined : {});
      expect(r.statusCode, `${method} ${url}`).toBe(403);
    }
    expect((await as('designer', 'GET', '/v1/org/overview')).json().error).toBe(CONTROL_REFUSED);
  });
});

describe('archiving a production', () => {
  it('hides it from the switcher’s list, the shelf, the counts and the picker, keeps it readable, and refuses writes', async () => {
    const listed = async (): Promise<string[]> => ((await as('owner', 'GET', '/v1/projects')).json() as { projects: { id: string }[] }).projects.map((p) => p.id);
    expect((await listed()).sort()).toEqual([projectA, projectB].sort());
    const a = await as('owner', 'POST', `/v1/projects/${projectB}/archive`);
    expect(a.statusCode, a.body).toBe(200);
    expect((a.json() as { firstActiveProjectId: string }).firstActiveProjectId).toBe(projectA);
    expect(await listed()).toEqual([projectA]);
    const shelf = (await as('owner', 'GET', '/v1/script-shelf')).json() as { productions: { id: string }[] };
    expect(shelf.productions.map((p) => p.id)).toEqual([projectA]);
    const picker = (await as('owner', 'GET', '/v1/proposals/picker')).json() as { productions: { id: string }[] };
    expect(picker.productions.map((p) => p.id)).toEqual([projectA]);
    const counts = (await as('owner', 'GET', `/v1/nav-counts?projectId=${projectA}`)).json() as { counts: { projects: number } };
    expect(counts.counts.projects).toBe(1);
    // Readable by its id.
    const read = await as('owner', 'GET', `/v1/projects/${projectB}/rate-card`);
    expect(read.statusCode, read.body).toBe(200);
    expect((read.json() as { projectId: string }).projectId).toBe(projectB);
    // Every write to it is refused with the one sentence: its own row, and a row in another table that names it.
    const rename = await as('owner', 'PATCH', `/v1/projects/${projectB}`, { title: 'Renamed' });
    expect(rename.statusCode).toBe(409);
    expect(rename.json()).toEqual({ error: ARCHIVED_SENTENCE });
    const invite = await as('owner', 'POST', `/v1/projects/${projectB}/invitations`, { email: 'crew@elsewhere.test', persona: 'crew', projectRole: 'crew' });
    expect(invite.statusCode).toBe(409);
    expect(invite.json()).toEqual({ error: ARCHIVED_SENTENCE });
    // Listed under Archived.
    const all = (await as('owner', 'GET', '/v1/org/productions')).json() as { productions: { id: string; archivedAt: string | null }[] };
    expect(all.productions.find((p) => p.id === projectB)?.archivedAt).not.toBeNull();
  });

  it('the only active production cannot be archived, and Restore brings the other back', async () => {
    const only = await as('owner', 'POST', `/v1/projects/${projectA}/archive`);
    expect(only.statusCode).toBe(409);
    expect((await as('admin', 'POST', `/v1/projects/${projectB}/restore`)).statusCode).toBe(200);
    expect(((await as('owner', 'GET', '/v1/projects')).json() as { projects: unknown[] }).projects).toHaveLength(2);
    expect((await as('owner', 'PATCH', `/v1/projects/${projectB}`, { title: 'Second film' })).statusCode).toBe(200);
  });
});

describe('people', () => {
  it('an owner changes a role; nobody changes their own or the owner’s', async () => {
    expect((await as('owner', 'PUT', `/v1/org/people/${who.designer}/role`, { role: 'viewer' })).statusCode).toBe(200);
    const [m] = await owner<{ role: string }[]>`select role from memberships where user_id = ${who.designer}::uuid`;
    expect(m?.role).toBe('viewer');
    expect((await as('admin', 'PUT', `/v1/org/people/${who.admin}/role`, { role: 'designer' })).statusCode).toBe(400);
    expect((await as('admin', 'PUT', `/v1/org/people/${who.owner}/role`, { role: 'designer' })).statusCode).toBe(400);
    await as('owner', 'PUT', `/v1/org/people/${who.designer}/role`, { role: 'designer' });
  });

  it('removing a member needs the studio’s name, ends their sessions here at once, and their next request is refused', async () => {
    const [s] = await owner<{ id: string }[]>`select app.auth_session_start(${who.leaving}::uuid, ${STUDIO}::uuid, ${'f'.repeat(64)}, 'test') as id`;
    const sid = s?.id ?? '';
    expect((await as('leaving', 'GET', '/v1/me', undefined, sid)).statusCode).toBe(200);
    const wrong = await as('owner', 'DELETE', `/v1/org/people/${who.leaving}?confirm=${encodeURIComponent('Nila')}`);
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error).toBe(TYPE_THE_NAME);
    const r = await as('owner', 'DELETE', `/v1/org/people/${who.leaving}?confirm=${encodeURIComponent(NAME)}`);
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { sessionsEnded: number }).sessionsEnded).toBe(1);
    const [row] = await owner<{ revoked: boolean }[]>`select revoked_at is not null as revoked from sessions where id = ${sid}::uuid`;
    expect(row?.revoked).toBe(true);
    const next = await as('leaving', 'GET', '/v1/me', undefined, sid);
    expect([401, 403]).toContain(next.statusCode);
  });
});

describe('invitations across productions', () => {
  it('lists, resends with a new link the old one no longer opens, and revokes', async () => {
    const made = await as('owner', 'POST', `/v1/projects/${projectA}/invitations`, { email: 'cast@elsewhere.test', persona: 'crew', projectRole: 'crew' });
    expect(made.statusCode, made.body).toBe(201);
    const id = (made.json() as { id: string }).id;
    const list = (await as('admin', 'GET', '/v1/org/invitations')).json() as { invitations: { id: string; production: string }[] };
    expect(list.invitations.map((i) => [i.id, i.production])).toEqual([[id, 'First film']]);
    const [before] = await owner<{ token_hash: string }[]>`select token_hash from invitations where id = ${id}::uuid`;
    const re = await as('admin', 'POST', `/v1/org/invitations/${id}/resend`);
    expect(re.statusCode, re.body).toBe(200);
    const [after] = await owner<{ token_hash: string }[]>`select token_hash from invitations where id = ${id}::uuid`;
    expect(after?.token_hash).not.toBe(before?.token_hash);
    const mails = await owner<{ n: number }[]>`select count(*)::int as n from mail_outbox where to_email = 'cast@elsewhere.test' and kind = 'invite'`;
    expect(mails[0]?.n).toBe(2);
    expect((await as('admin', 'DELETE', `/v1/org/invitations/${id}`)).statusCode).toBe(204);
    expect(((await as('admin', 'GET', '/v1/org/invitations')).json() as { invitations: unknown[] }).invitations).toEqual([]);
  });
});

describe('handing the studio over', () => {
  it('is offered by the owner with the name typed, and happens only when the new owner accepts the mailed link', async () => {
    expect((await as('admin', 'POST', '/v1/org/ownership', { userId: who.designer, confirm: NAME })).statusCode).toBe(403);
    expect((await as('owner', 'POST', '/v1/org/ownership', { userId: who.admin, confirm: 'nila' })).json().error).toBe(TYPE_THE_NAME);
    const offer = await as('owner', 'POST', '/v1/org/ownership', { userId: who.admin, confirm: NAME });
    expect(offer.statusCode, offer.body).toBe(201);
    const [roles] = await owner<{ owner: string }[]>`select (select role from memberships where user_id = ${who.owner}::uuid) as owner`;
    expect(roles?.owner).toBe('owner');
    const [mail] = await owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = 'admin@room.test' order by created_at desc limit 1`;
    const token = decodeURIComponent(/accept=([A-Za-z0-9_%-]+)/.exec(mail?.text_body ?? '')?.[1] ?? '');
    expect(token).not.toBe('');
    // Somebody else holding the link cannot use it.
    expect((await as('designer', 'POST', '/v1/org/ownership/accept', { token })).statusCode).toBe(400);
    const accepted = await as('admin', 'POST', '/v1/org/ownership/accept', { token });
    expect(accepted.statusCode, accepted.body).toBe(200);
    const after = await owner<{ user_id: string; role: string }[]>`select user_id, role from memberships where org_id = ${STUDIO} and user_id in (${who.owner}::uuid, ${who.admin}::uuid)`;
    expect(Object.fromEntries(after.map((r) => [r.user_id, r.role]))).toEqual({ [who.owner]: 'admin', [who.admin]: 'owner' });
    expect((await as('admin', 'POST', '/v1/org/ownership/accept', { token })).statusCode).toBe(400);
  });
});

describe('data, connections and branding', () => {
  it('storage by kind and the largest files come from the rows the studio holds', async () => {
    const sha = 'a'.repeat(64);
    await owner`insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${STUDIO}, ${projectA}, 'picture', ${`orgs/${STUDIO}/projects/${projectA}/${sha}`}, ${sha}, 4096, 'image/png', 'swatch.png', ${who.owner})`;
    const r = (await as('admin', 'GET', '/v1/org/storage')).json() as { files: number; totalBytes: number; byKind: { kind: string; bytes: number }[]; largest: { name: string; link: unknown; section: string | null }[] };
    expect(r.files).toBe(1);
    expect(r.totalBytes).toBe(4096);
    expect(r.byKind).toEqual([{ kind: 'Files — picture', files: 1, bytes: 4096 }]);
    // Where it is used, as a record for the registry to link — never a hand-built path.
    expect(r.largest[0]).toMatchObject({ name: 'swatch.png', link: { kind: 'production', id: projectA, parent: null }, section: null });
  });

  it('connections are named, never keyed: not set up without a key, turned off by a switch', async () => {
    const r = await as('admin', 'GET', '/v1/org/connections');
    expect(r.statusCode, r.body).toBe(200);
    const services = (r.json() as { services: { key: string; state: string; words: string }[] }).services;
    expect(services.map((s) => s.key)).toEqual(['email', 'payments', 'aiText', 'aiImages', 'transcription', 'stockPictures']);
    expect(new Set(services.map((s) => s.state))).toEqual(new Set(['not_set_up']));
    expect(services[0]?.words).toBe('Not set up yet — the platform team sets this');
    await as('platform', 'PUT', '/v1/admin/features/aiImages', { on: false, reason: 'Provider outage' });
    const off = ((await as('admin', 'GET', '/v1/org/connections')).json() as { services: { key: string; words: string }[] }).services;
    expect(off.find((s) => s.key === 'aiImages')?.words).toBe('Turned off by the platform team');
    await as('platform', 'PUT', '/v1/admin/features/aiImages', { on: true, reason: 'Provider back' });
    // A key set somewhere reads Ready, and its value is nowhere in the answer.
    const keyed = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, environment: { ANTHROPIC_API_KEY: 'sk-ant-secret-value-1234' } });
    try {
      await keyed.ready();
      const k = await keyed.inject({ method: 'GET', url: '/v1/org/connections', headers: { authorization: `Bearer ${keyed.jwt.sign({ sub: who.admin })}`, 'x-org-id': STUDIO } });
      expect((k.json() as { services: { key: string; state: string }[] }).services.find((s) => s.key === 'aiText')?.state).toBe('ready');
      expect(k.body).not.toContain('secret-value');
      expect(k.body).not.toContain('1234');
    } finally {
      await keyed.close();
    }
  });

  it('the printed name is kept, and a logo must be one of the studio’s pictures', async () => {
    expect((await as('admin', 'PUT', '/v1/org/branding', { printedName: 'Nila Costumes Pvt Ltd', logoFileId: null })).statusCode).toBe(200);
    expect((await as('admin', 'GET', '/v1/org/branding')).json()).toMatchObject({ printedName: 'Nila Costumes Pvt Ltd' });
    const sha = 'b'.repeat(64);
    const [doc] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${STUDIO}, 'document', ${`orgs/${STUDIO}/projects/org/${sha}`}, ${sha}, 10, 'application/pdf', 'terms.pdf', ${who.owner}) returning id`;
    expect((await as('admin', 'PUT', '/v1/org/branding', { printedName: null, logoFileId: doc?.id })).statusCode).toBe(400);
  });

  it('the overview counts members, productions and failed mail from the rows', async () => {
    await owner`insert into mail_outbox (org_id, to_email, subject, text_body, kind, created_by, status, last_error)
      values (${STUDIO}, 'gone@room.test', 'Bounced', 'x', 'notify', ${who.owner}, 'failed', 'mailbox unavailable')`;
    const r = await as('admin', 'GET', '/v1/org/overview');
    expect(r.statusCode, r.body).toBe(200);
    const o = r.json() as { members: number; productions: { active: number; archived: number }; needsAttention: { kind: string }[]; failedMail: { to: string }[] };
    const [c] = await owner<{ members: number }[]>`select count(*)::int as members from memberships where org_id = ${STUDIO} and role <> 'guest'`;
    expect(o.members).toBe(c?.members);
    expect(o.productions).toEqual({ active: 2, archived: 0 });
    expect(o.needsAttention.map((n) => n.kind)).toContain('failed_mail');
    expect(o.failedMail.map((m) => m.to)).toEqual(['gone@room.test']);
  });
});

describe('the control room writes the activity log (Prompt 15e), in each change’s own transaction', () => {
  it('has a row for archiving and restoring, a role changed, a member removed, an invitation resent and revoked, and the hand-over', async () => {
    const rows = await owner<{ verb: string; entity_kind: string; entity_identity: string; summary: string; project_id: string | null }[]>`
      select verb, entity_kind, entity_identity, summary, project_id from activity_events where org_id = ${STUDIO} order by created_at, id`;
    const has = (kind: string, identity: string, verb: string, summary: RegExp): boolean =>
      rows.some((r) => r.entity_kind === kind && r.entity_identity === identity && r.verb === verb && summary.test(r.summary));
    expect(has('production', projectB, 'updated', /^Archived the production Second film$/)).toBe(true);
    expect(has('production', projectB, 'updated', /^Restored the production Second film$/)).toBe(true);
    expect(has('member', who.designer, 'updated', /^Changed Person designer’s role from designer to viewer$/)).toBe(true);
    expect(has('member', who.leaving, 'deleted', /^Removed Person leaving from the studio$/)).toBe(true);
    expect(has('production', projectA, 'sent', /^Sent an invitation to First film again/)).toBe(true);
    expect(has('production', projectA, 'deleted', /^Revoked an invitation to First film$/)).toBe(true);
    expect(has('member', who.admin, 'sent', /^Offered the studio to Person admin$/)).toBe(true);
    expect(has('member', who.admin, 'approved', /^Person admin accepted the studio and is its owner; Person owner is an admin$/)).toBe(true);
    // An invitee's email never enters a log every member reads.
    expect(rows.some((r) => r.summary.includes('@'))).toBe(false);
    // The archive's row is the production's, though the production was archived when it was written.
    expect(rows.filter((r) => r.entity_identity === projectB).every((r) => r.project_id === projectB)).toBe(true);
  });

  it('the studio’s feed reads them back, and a removed member reads as removed', async () => {
    const r = await as('admin', 'GET', '/v1/activity-log?kind=member');
    expect(r.statusCode, r.body).toBe(200);
    const events = (r.json() as { events: { identity: string; removed: boolean; label: string | null }[] }).events;
    expect(events.length).toBeGreaterThanOrEqual(4);
    expect(events.find((e) => e.identity === who.leaving)?.removed).toBe(true);
    expect(events.find((e) => e.identity === who.admin)).toMatchObject({ removed: false, label: 'Person admin' });
  });
});

describe('which services are set up — free and cheap providers (read by name only)', () => {
  const none = { mail: false, razorpay: false, stock: false, freepik: false, redis: false };
  it('AI text follows LLM_PROVIDER: compat needs all three of its variables, otherwise Anthropic’s key', () => {
    const compat = { LLM_BASE_URL: 'https://api.groq.com/openai/v1', LLM_MODEL: 'llama-3.3-70b-versatile', LLM_API_KEY: 'k' };
    expect(serviceConfigured(presenceFrom({ ...compat, LLM_PROVIDER: 'compat' }, none), 'aiText')).toBe(true);
    expect(serviceConfigured(presenceFrom({ ...compat, LLM_PROVIDER: 'compat', LLM_MODEL: '' }, none), 'aiText')).toBe(false);
    // The compatible service set up, but not chosen: text still runs on Anthropic, which is not.
    expect(serviceConfigured(presenceFrom(compat, none), 'aiText')).toBe(false);
    expect(serviceConfigured(presenceFrom({ ANTHROPIC_API_KEY: 'k' }, none), 'aiText')).toBe(true);
  });

  it('AI images on Cloudflare need its account and token, and not an OpenAI key', () => {
    expect(serviceConfigured(presenceFrom({ IMAGE_PROVIDER: 'cloudflare', CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_AI_TOKEN: 't' }, none), 'aiImages')).toBe(true);
    expect(serviceConfigured(presenceFrom({ IMAGE_PROVIDER: 'cloudflare', OPENAI_API_KEY: 'k' }, none), 'aiImages')).toBe(false);
    expect(serviceConfigured(presenceFrom({ OPENAI_API_KEY: 'k' }, none), 'aiImages')).toBe(true);
  });

  it('transcription on another service needs its own model and key; the fake transcriber is never set up', () => {
    const groq = { TRANSCRIBE_BASE_URL: 'https://api.groq.com/openai/v1', TRANSCRIBE_MODEL: 'whisper-large-v3-turbo' };
    expect(serviceConfigured(presenceFrom({ ...groq, TRANSCRIBE_API_KEY: 'k' }, none), 'transcription')).toBe(true);
    expect(serviceConfigured(presenceFrom({ ...groq, OPENAI_API_KEY: 'k' }, none), 'transcription')).toBe(false);
    expect(serviceConfigured(presenceFrom({ OPENAI_API_KEY: 'k' }, none), 'transcription')).toBe(true);
    expect(serviceConfigured(presenceFrom({ TRANSCRIBE_PROVIDER: 'fake' }, none), 'transcription')).toBe(false);
  });
});
