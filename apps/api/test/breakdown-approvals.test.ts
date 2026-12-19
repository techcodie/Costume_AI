/**
 * THE BREAKDOWN SENT TO THE DIRECTOR FOR APPROVAL — the routes, against a
 * database (0233).
 *
 * The journey sir asked for, end to end on the server: the costume team sends
 * the breakdown on screen as version 1; the director (a guest, invited to the
 * production) reads exactly that version and asks for changes with a comment;
 * the team sends version 2; version 1 can no longer be decided; the director
 * approves version 2. Around it, the edges that make an approval worth having:
 * a re-parse changes nothing in a sent version, a cast member on the same
 * production and another studio read "not found", the sender never decides
 * their own version, and every decision reaches the bell and the activity log.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { LINK_HELD } from '../src/routes/breakdown-approvals.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');
const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b2a1b2a1-b2a1-4b2a-8b2a-b2a1b2a1b2a1';
const NEIGHBOUR = 'b2a1b2a1-b2a1-4b2a-8b2a-0000000000ff';
const FIXTURE = 'text-standard.txt';
const COMMENT = 'Scene 2: the grey coat from scene 1, not the new one. And check the boots.';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let projectId = '';
let scriptId = '';
const versions: Record<string, string> = {};

const as = (who: string, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: Record<string, unknown>, org: string = ORG) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org },
  ...(payload === undefined ? {} : { payload }),
});

interface Summary { id: string; version: number; state: string; sceneCount: number; newer: { id: string; version: number } | null;
  decisions: { kind: string; comment: string | null; asRole: string; by: { userId: string | null; name: string }; viaLink: boolean }[];
  to: { userId: string; firstOpenedAt: string | null }[]; links: { id: string; name: string; firstOpenedAt: string | null; revokedAt: string | null }[] }
interface Preview { sceneCount: number; numbered: boolean; previous: { id: string; version: number } | null;
  changes: { added: unknown[]; removed: unknown[]; changed: { key: string; parts: string[] }[]; unchanged: number } | null }
const preview = async (who: string): Promise<{ status: number; body: Preview }> => {
  const r = await as(who, 'GET', `/v1/breakdown-approvals/preview?projectId=${projectId}&script=${scriptId}`);
  return { status: r.statusCode, body: r.json() as Preview };
};
const savedVersions = async (): Promise<number> => {
  const [row] = await owner<{ n: number }[]>`select count(*)::int as n from breakdown_approvals where project_id = ${projectId}::uuid`;
  return row?.n ?? -1;
};
interface OneVersion {
  summary: Summary; document: { schema: number; scenes: { key: string; id?: unknown }[] };
  provenance: { scenes: number } | null; changesSincePrevious: { added: unknown[]; removed: unknown[]; changed: unknown[]; unchanged: number } | null;
  previous: { id: string; version: number } | null; viewer: string; canDecide: boolean; decideRefusal: string | null;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Approval Studio')`;
  await owner`insert into orgs (id, org_id, name) values (${NEIGHBOUR}, ${NEIGHBOUR}, 'Neighbour Studio')`;
  for (const [who, role, org] of [
    ['designer', 'owner', ORG], ['lead', 'designer', ORG], ['viewer', 'viewer', ORG],
    ['director', 'guest', ORG], ['actor', 'guest', ORG], ['neighbour', 'owner', NEIGHBOUR],
  ] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@approval.test`}, ${who}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Approval Film') returning id`;
  projectId = p?.id ?? '';
  const [vesna] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`;
  await owner`insert into project_members (org_id, project_id, user_id, role) values (${ORG}, ${projectId}::uuid, ${users['director'] ?? ''}::uuid, 'director')`;
  // A member of the studio who is ALSO this production's director: the one person who could send and decide.
  await owner`insert into project_members (org_id, project_id, user_id, role) values (${ORG}, ${projectId}::uuid, ${users['lead'] ?? ''}::uuid, 'director')`;
  await owner`insert into project_members (org_id, project_id, user_id, role, character_id) values (${ORG}, ${projectId}::uuid, ${users['actor'] ?? ''}::uuid, 'cast', ${vesna?.id ?? ''}::uuid)`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, FIXTURE)));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const presigned = await as('designer', 'POST', `/v1/projects/${projectId}/uploads`, { sha256 });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url } = presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { authorization: `Bearer ${app.jwt.sign({ sub: users['designer'] ?? '' })}`, 'x-org-id': ORG, 'idempotency-key': 'approval-1' },
    payload: { sha256, filename: 'SCRIPT-A.txt' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
  const [ready] = await owner<{ status: string; scenes: number }[]>`
    select s.status, (select count(*)::int from scenes c where c.script_id = s.id) as scenes from scripts s where s.id = ${scriptId}::uuid`;
  expect(ready?.status, 'the fixture did not parse — nothing below is tested').toBe('ready');
  expect(ready?.scenes ?? 0, 'the fixture has no scenes').toBeGreaterThan(1);
  // A brief a model wrote for every scene, keyed as the analyse path keys it.
  await owner`
    insert into scene_analyses (org_id, script_id, breakdown_key, provider, model, prompt_version, parser_version, input_hash, costume_brief, cost_usd, is_current, status)
    select ${ORG}, ${scriptId}::uuid, 'p:' || s.fingerprint, 'fake', 'fake-1', 'v6', 'test', md5(s.body), 'A wet coat.', 0, true, 'ok'
    from scenes s where s.script_id = ${scriptId}::uuid`;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const read = async (who: string, id: string): Promise<OneVersion> => {
  const r = await as(who, 'GET', `/v1/portal/breakdown-approvals/${id}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as OneVersion;
};

describe('the studio sends version 1 to the director', () => {
  it('lists the production’s directors and nothing sent yet', async () => {
    const r = await as('designer', 'GET', `/v1/breakdown-approvals?projectId=${projectId}`);
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { canSend: boolean; directors: { userId: string }[]; versions: unknown[] };
    expect(body.canSend).toBe(true);
    expect(body.directors.map((d) => d.userId).sort()).toEqual([users['director'], users['lead']].sort());
    expect(body.versions).toEqual([]);
  });

  it('refuses a viewer, a script of another production, and somebody who is not a director', async () => {
    expect((await as('viewer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [users['director']] })).statusCode).toBe(403);
    expect((await as('designer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId: '00000000-0000-4000-8000-000000000000', to: [users['director']] })).statusCode).toBe(404);
    const actor = await as('designer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [users['actor']] });
    expect(actor.statusCode, actor.body).toBe(409);
    expect(actor.json().error).toBe('actor is not a director on this production.');
    expect((await as('designer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [] })).statusCode).toBe(400);
  });

  it('previews a first send — nothing to compare with — and saves nothing; a viewer may not', async () => {
    const [count] = await owner<{ n: number; numbered: boolean }[]>`
      select count(*)::int as n, coalesce(bool_or(display_number is not null), false) as numbered from scenes where script_id = ${scriptId}::uuid`;
    expect(count?.n ?? 0, 'the fixture has no scenes').toBeGreaterThan(1);
    const first = await preview('designer');
    expect(first.status).toBe(200);
    // Whether the script numbers its scenes is the whole breakdown's fact, read by the server from every scene.
    expect(first.body).toEqual({ sceneCount: count?.n, numbered: count?.numbered, previous: null, changes: null });
    expect(await savedVersions()).toBe(0);
    expect((await preview('viewer')).status).toBe(403);
    const elsewhere = await as('designer', 'GET', `/v1/breakdown-approvals/preview?projectId=${projectId}&script=00000000-0000-4000-8000-000000000000`);
    expect(elsewhere.statusCode).toBe(404);
  });

  it('freezes the breakdown by derived key, with no scene row id, and tells the director', async () => {
    const r = await as('designer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [users['director']], message: '  For Friday.  ' });
    expect(r.statusCode, r.body).toBe(201);
    const body = r.json() as { id: string; version: number };
    expect(body.version).toBe(1);
    versions['v1'] = body.id;
    const [row] = await owner<{ document: { scenes: Record<string, unknown>[] }; message: string; script_id: string }[]>`
      select document, message, script_id from breakdown_approvals where id = ${body.id}::uuid`;
    const scenes = row?.document.scenes ?? [];
    const [count] = await owner<{ n: number }[]>`select count(*)::int as n from scenes where script_id = ${scriptId}::uuid`;
    expect(scenes.length).toBe(count?.n);
    for (const s of scenes) {
      expect(String(s['key'])).toMatch(/^(p|m|a):/);
      expect(Object.keys(s)).not.toContain('id');
    }
    expect(row?.message).toBe('For Friday.');
    const [bell] = await owner<{ kind: string; link: string }[]>`select kind, link from notifications where user_id = ${users['director'] ?? ''}::uuid`;
    expect(bell).toEqual({ kind: 'breakdown-approval', link: `/breakdown/approvals/${body.id}` });
    const [activity] = await owner<{ verb: string; entity_kind: string; entity_identity: string }[]>`
      select verb, entity_kind, entity_identity from activity_events where project_id = ${projectId}::uuid and verb = 'sent'`;
    expect(activity).toEqual({ verb: 'sent', entity_kind: 'script', entity_identity: scriptId });
  });

  it('is unchanged by a re-parse and an edited brief, and its keys still name the new rows', async () => {
    const [before] = await owner<{ document: unknown }[]>`select document from breakdown_approvals where id = ${versions['v1'] ?? ''}::uuid`;
    const rowsBefore = (await owner<{ id: string }[]>`select id::text from scenes where script_id = ${scriptId}::uuid`).map((r) => r.id);
    const reparsed = await as('designer', 'PATCH', `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, {});
    expect(reparsed.statusCode, reparsed.body).toBe(200);
    const [left] = await owner<{ n: number }[]>`select count(*)::int as n from scenes where id = any(${owner.array(rowsBefore)}::uuid[])`;
    expect(left?.n, 'the re-parse did not replace the scene rows — nothing is being tested').toBe(0);
    await owner`update scene_analyses set costume_brief = 'A dry coat.' where script_id = ${scriptId}::uuid`;
    const [after] = await owner<{ document: { scenes: { key: string }[] } }[]>`select document from breakdown_approvals where id = ${versions['v1'] ?? ''}::uuid`;
    expect(after?.document).toEqual(before?.document);
    const live = new Set((await owner<{ k: string }[]>`select 'p:' || fingerprint as k from scenes where script_id = ${scriptId}::uuid`).map((r) => r.k));
    const keys = (after?.document.scenes ?? []).map((s) => s.key).filter((k) => k.startsWith('p:'));
    expect(keys.length, 'no parsed scenes in the version').toBeGreaterThan(0);
    expect(keys.filter((k) => !live.has(k)), 'a frozen key no longer names a scene after the re-parse').toEqual([]);
  });
});

describe('the next send, previewed', () => {
  it('names, by key, every scene whose brief changed since version 1, and saves nothing', async () => {
    const next = await preview('designer');
    expect(next.status).toBe(200);
    expect(next.body.previous).toEqual({ id: versions['v1'], version: 1 });
    expect(next.body.sceneCount).toBeGreaterThan(1);
    // The brief was edited on every scene after version 1 was sent; nothing was added or removed.
    expect(next.body.changes?.added).toEqual([]);
    expect(next.body.changes?.removed).toEqual([]);
    const changed = next.body.changes?.changed ?? [];
    expect(changed.length).toBe(next.body.sceneCount);
    for (const c of changed) {
      expect(c.key).toMatch(/^(p|m|a):/);
      expect(c.parts).toContain('brief');
    }
    expect(await savedVersions()).toBe(1);
  });
});

describe('who reads version 1', () => {
  it('the director reads it as the director, may decide, and the first reading is recorded', async () => {
    const one = await read('director', versions['v1'] ?? '');
    expect(one.viewer).toBe('director');
    expect(one.canDecide).toBe(true);
    expect(one.document.schema).toBe(1);
    expect(one.summary.to.map((t) => t.userId)).toEqual([users['director']]);
    expect(one.summary.to[0]?.firstOpenedAt).not.toBeNull();
    expect(one.previous).toBeNull();
    expect(one.provenance?.scenes).toBe(one.document.scenes.length);
  });

  it('a cast member on the same production, and another studio, read "not found" — as for an id that does not exist', async () => {
    const cast = await as('actor', 'GET', `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}`);
    expect(cast.statusCode).toBe(404);
    expect(cast.json().error).toBe('No breakdown version here, or not one you can open.');
    const neighbour = await as('neighbour', 'GET', `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}`, undefined, NEIGHBOUR);
    expect(neighbour.statusCode).toBe(404);
    const nowhere = await as('director', 'GET', '/v1/portal/breakdown-approvals/00000000-0000-4000-8000-000000000000');
    expect(nowhere.statusCode).toBe(404);
    expect(nowhere.json().error).toBe(cast.json().error);
    expect((await as('actor', 'POST', `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}/decisions`, { kind: 'approved' })).statusCode).toBe(404);
  });

  it('the studio reads it as the studio and may not decide', async () => {
    const one = await read('designer', versions['v1'] ?? '');
    expect(one.viewer).toBe('studio');
    expect(one.canDecide).toBe(false);
    const r = await as('designer', 'POST', `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}/decisions`, { kind: 'approved' });
    expect(r.statusCode).toBe(403);
  });

  it('waits in the director’s Needs you', async () => {
    const r = await as('director', 'GET', '/v1/needs-me');
    const items = (r.json() as { sources: { key: string; items: { id: string | null }[] }[] }).sources.find((s) => s.key === 'breakdowns')?.items ?? [];
    expect(items.map((i) => i.id)).toEqual([versions['v1']]);
  });

  it('reminds the director at most once a day, counting the send itself; a viewer may not', async () => {
    const v1 = versions['v1'] ?? '';
    const url = `/v1/breakdown-approvals/${v1}/remind?projectId=${projectId}`;
    const href = `/breakdown/approvals/${v1}`;
    const director = { userId: users['director'] ?? '', name: 'director' };
    expect((await as('viewer', 'POST', url)).statusCode).toBe(403);
    // Told by the send itself a moment ago: not yet.
    const soon = await as('designer', 'POST', url);
    expect(soon.statusCode, soon.body).toBe(200);
    expect(soon.json()).toEqual({ reminded: [], toldRecently: [director] });
    // A day on, the director is reminded, in the bell, about this version.
    const aged = await owner`update notifications set created_at = created_at - interval '25 hours'
      where user_id = ${director.userId}::uuid and link = ${href} returning id`;
    expect(aged.length, 'the send told the director nothing, so there was nothing to age').toBe(1);
    const later = await as('designer', 'POST', url);
    expect(later.statusCode, later.body).toBe(200);
    expect(later.json()).toEqual({ reminded: [director], toldRecently: [] });
    const bell = await owner<{ title: string }[]>`
      select title from notifications where user_id = ${director.userId}::uuid and link = ${href} and title like 'Reminder:%'`;
    expect(bell.map((b) => b.title)).toEqual(['Reminder: the costume breakdown for Approval Film, version 1, is waiting for your approval']);
    // And not twice in a day.
    expect((await as('designer', 'POST', url)).json()).toEqual({ reminded: [], toldRecently: [director] });
  });
});

describe('the director asks for changes, then approves version 2', () => {
  it('needs a comment to ask for changes, and keeps the whole of it', async () => {
    const bare = await as('director', 'POST', `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}/decisions`, { kind: 'changes', comment: '  ' });
    expect(bare.statusCode).toBe(400);
    const r = await as('director', 'POST', `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}/decisions`, { kind: 'changes', comment: COMMENT });
    expect(r.statusCode, r.body).toBe(201);
    const one = await read('designer', versions['v1'] ?? '');
    expect(one.summary.state).toBe('changes');
    expect(one.summary.decisions.map((d) => [d.kind, d.comment, d.asRole])).toEqual([['changes', COMMENT, 'director']]);
    const [bell] = await owner<{ title: string; body: string }[]>`
      select title, body from notifications where user_id = ${users['designer'] ?? ''}::uuid and kind = 'breakdown-approval'`;
    expect(bell?.title).toBe('director asked for changes to the costume breakdown for Approval Film, version 1');
    expect(bell?.body).toBe(COMMENT);
    const needs = await as('designer', 'GET', '/v1/needs-me');
    const items = (needs.json() as { sources: { key: string; items: { id: string | null }[] }[] }).sources.find((s) => s.key === 'breakdowns')?.items ?? [];
    expect(items.map((i) => i.id)).toEqual([versions['v1']]);
    // The team's turn now, not the director's: nothing to remind them of.
    const remind = await as('designer', 'POST', `/v1/breakdown-approvals/${versions['v1'] ?? ''}/remind?projectId=${projectId}`);
    expect(remind.statusCode).toBe(409);
    expect(remind.json().error).toBe('The director asked for changes to version 1. Send a new version with them.');
  });

  it('a version sent by a director-member cannot be decided by that same person', async () => {
    const r = await as('lead', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [users['director']] });
    expect(r.statusCode, r.body).toBe(201);
    const body = r.json() as { id: string; version: number };
    expect(body.version).toBe(2);
    versions['v2'] = body.id;
    const own = await as('lead', 'POST', `/v1/portal/breakdown-approvals/${body.id}/decisions`, { kind: 'approved' });
    expect(own.statusCode).toBe(403);
    expect(own.json().error).toBe('You sent this version, so the decision is the director’s.');
  });

  it('version 1 now names version 2 and refuses a decision', async () => {
    const one = await read('director', versions['v1'] ?? '');
    expect(one.summary.newer).toEqual({ id: versions['v2'], version: 2 });
    expect(one.canDecide).toBe(false);
    const r = await as('director', 'POST', `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}/decisions`, { kind: 'approved' });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('Version 2 has been sent since. Decide on that one.');
    const remind = await as('designer', 'POST', `/v1/breakdown-approvals/${versions['v1'] ?? ''}/remind?projectId=${projectId}`);
    expect(remind.statusCode).toBe(409);
    expect(remind.json().error).toBe('Version 2 has been sent since. Remind the director about that one.');
  });

  it('version 2 says what changed since version 1, by key', async () => {
    const two = await read('director', versions['v2'] ?? '');
    expect(two.previous).toEqual({ id: versions['v1'], version: 1 });
    expect(two.changesSincePrevious, 'no comparison with version 1').not.toBeNull();
    // The brief was edited for every scene between the two sends; nothing was added or removed.
    expect(two.changesSincePrevious?.added).toEqual([]);
    expect(two.changesSincePrevious?.removed).toEqual([]);
    expect(two.changesSincePrevious?.changed.length).toBe(two.document.scenes.length);
  });

  it('the director approves version 2, once', async () => {
    const r = await as('director', 'POST', `/v1/portal/breakdown-approvals/${versions['v2'] ?? ''}/decisions`, { kind: 'approved' });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().state).toBe('approved');
    const again = await as('director', 'POST', `/v1/portal/breakdown-approvals/${versions['v2'] ?? ''}/decisions`, { kind: 'approved' });
    expect(again.statusCode).toBe(409);
    const list = await as('designer', 'GET', `/v1/breakdown-approvals?projectId=${projectId}`);
    const states = (list.json() as { versions: Summary[] }).versions.map((v) => [v.version, v.state]);
    expect(states).toEqual([[2, 'approved'], [1, 'changes']]);
    const verbs = (await owner<{ verb: string }[]>`select verb from activity_events where project_id = ${projectId}::uuid order by created_at, id`).map((a) => a.verb);
    // Version 1 sent, the reminder (a reminder is logged as sent), changes asked, version 2 sent, approved.
    expect(verbs.filter((v) => v === 'sent' || v === 'approved' || v === 'commented')).toEqual(['sent', 'sent', 'commented', 'sent', 'approved']);
  });

  it('the director’s portal lists both versions of the production', async () => {
    const r = await as('director', 'GET', '/v1/portal/breakdown-approvals');
    expect(r.statusCode, r.body).toBe(200);
    const ids = (r.json() as { versions: Summary[] }).versions.map((v) => v.id);
    expect(ids).toEqual([versions['v2'], versions['v1']]);
    const cast = await as('actor', 'GET', '/v1/portal/breakdown-approvals');
    expect((cast.json() as { versions: Summary[] }).versions).toEqual([]);
  });
});

/*
 * A DIRECTOR WITHOUT AN ACCOUNT. The link is the whole credential, so every request below is sent with NO session,
 * and the one thing asserted throughout is reach: the version the link names, and nothing else.
 */
describe('a director without an account, by link', () => {
  let token = '';
  /** The link sent with version 4, by link alone. */
  const alone = { token: '', id: '' };
  const signedOut = (method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) =>
    app.inject({ method, url, ...(payload === undefined ? {} : { payload }) });
  const link = (t: string = token) => signedOut('GET', `/v1/breakdown-links/${t}`);
  const decide = (payload: Record<string, unknown>, t: string = token) => signedOut('POST', `/v1/breakdown-links/${t}/decisions`, payload);
  const opened = (t: string = token) => signedOut('POST', `/v1/breakdown-links/${t}/opened`);
  const openedAt = async (id: string): Promise<Date | null> => {
    const [row] = await owner<{ at: Date | null }[]>`select first_opened_at as at from breakdown_approval_links where approval_id = ${id}::uuid`;
    return row?.at ?? null;
  };

  it('is made by the costume team, for the newest version only, with a name and an address', async () => {
    const v2 = versions['v2'] ?? '';
    const url = `/v1/breakdown-approvals/${v2}/links?projectId=${projectId}`;
    const body = { name: 'Dragutin  Milosavljevic', email: 'Dragutin@Approval.TEST' };
    expect((await as('viewer', 'POST', url, body)).statusCode).toBe(403);
    expect((await as('director', 'POST', url, body)).statusCode, 'a guest reached a studio route').toBe(403);
    expect((await as('designer', 'POST', url, { name: ' ', email: 'dragutin@approval.test' })).statusCode).toBe(400);
    expect((await as('designer', 'POST', url, { name: 'Dragutin', email: 'dragutin' })).statusCode).toBe(400);
    const older = await as('designer', 'POST', `/v1/breakdown-approvals/${versions['v1'] ?? ''}/links?projectId=${projectId}`, body);
    expect(older.statusCode, older.body).toBe(409);
    const made = await as('designer', 'POST', url, body);
    expect(made.statusCode, made.body).toBe(201);
    const out = made.json() as { path: string; expiresAt: string };
    expect(out.path).toMatch(/^\/breakdown\/approvals\/link\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
    token = out.path.slice('/breakdown/approvals/link/'.length);
    const days = (Date.parse(out.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13);
    expect(days).toBeLessThanOrEqual(14);
    // Only the secret's SHA-256 is kept; the secret itself is nowhere in the table.
    const secret = token.slice(token.indexOf('.') + 1);
    const [row] = await owner<{ name: string; email: string; token_sha256: string }[]>`
      select name, email, token_sha256 from breakdown_approval_links where approval_id = ${v2}::uuid`;
    expect(row).toEqual({ name: 'Dragutin Milosavljevic', email: 'dragutin@approval.test', token_sha256: createHash('sha256').update(secret).digest('hex') });
    const [stored] = await owner<{ n: number }[]>`select count(*)::int as n from breakdown_approval_links where token_sha256 = ${secret} or name = ${secret}`;
    expect(stored?.n).toBe(0);
    // Mailed to the address, with the link in it (sent when mail is set up; queued either way).
    const mails = await owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = 'dragutin@approval.test'`;
    expect(mails.length).toBe(1);
    expect(mails[0]?.text_body ?? '').toContain(out.path);
  });

  it('opened signed out, reads that one version — and is recorded as opened when the page says so, not when it is fetched', async () => {
    const r = await link();
    expect(r.statusCode, r.body).toBe(200);
    const one = r.json() as OneVersion & { link: { name: string } };
    expect(one.viewer).toBe('link');
    expect(one.summary.id).toBe(versions['v2']);
    expect(one.link.name).toBe('Dragutin Milosavljevic');
    expect(one.canDecide).toBe(true);
    expect(one.document.scenes.length).toBe(one.summary.sceneCount);
    for (const scene of one.document.scenes) {
      expect(scene.key).toMatch(/^(p|m|a):./);
      expect(scene.id).toBeUndefined();
    }
    // A fetch is not an opening: a chat app previewing the pasted link fetches exactly this.
    expect(await openedAt(versions['v2'] ?? ''), 'a fetch of the version was recorded as the director opening it').toBeNull();
    const first = await opened();
    expect(first.statusCode, first.body).toBe(204);
    const at = await openedAt(versions['v2'] ?? '');
    expect(at, 'the opening was not recorded').not.toBeNull();
    // The first opening is the one kept.
    expect((await opened()).statusCode).toBe(204);
    expect((await openedAt(versions['v2'] ?? ''))?.getTime()).toBe(at?.getTime());
    const list = await as('designer', 'GET', `/v1/breakdown-approvals?projectId=${projectId}`);
    const v2 = (list.json() as { versions: Summary[] }).versions.find((v) => v.id === versions['v2']);
    expect(v2?.links.map((l) => [l.name, l.firstOpenedAt !== null])).toEqual([['Dragutin Milosavljevic', true]]);
  });

  it('tells its holder no account id and no address — even of a person with no display name — and of the links only its own', async () => {
    // Version 2 was sent by the lead and approved by the director. With no display name, the studio's own pages name
    // them by address; a link can be forwarded, so it names them by their part in the version instead.
    await owner`update users set display_name = null where id in (${users['lead'] ?? ''}::uuid, ${users['director'] ?? ''}::uuid)`;
    try {
      const r = await link();
      expect(r.statusCode, r.body).toBe(200);
      const one = r.json() as {
        summary: { sentBy: Record<string, unknown>; to: unknown[]; links: { name: string }[]; decisions: { by: { userId: unknown; name: string } }[] };
      };
      expect(one.summary.decisions.length, 'version 2 has no decision, so there is nothing to strip').toBeGreaterThan(0);
      expect(r.body).not.toMatch(/@approval\.test/i);
      expect(r.body).not.toMatch(/"userId":"[0-9a-f-]{36}"/);
      expect(one.summary.sentBy).toEqual({ name: 'the costume team' });
      expect(one.summary.to).toEqual([]);
      expect(one.summary.links.map((l) => l.name)).toEqual(['Dragutin Milosavljevic']);
      expect(one.summary.decisions.map((d) => [d.by.userId, d.by.name])).toContainEqual([null, 'the director']);
      // The control: the studio's own list still names them by address, so the check above can fail.
      const list = await as('designer', 'GET', `/v1/breakdown-approvals?projectId=${projectId}`);
      expect(list.body).toContain('lead@approval.test');
    } finally {
      await owner`update users set display_name = 'lead' where id = ${users['lead'] ?? ''}::uuid`;
      await owner`update users set display_name = 'director' where id = ${users['director'] ?? ''}::uuid`;
    }
  });

  it('reaches nothing else: another studio, a changed secret, a malformed token and a session route all read as nothing', async () => {
    const dot = token.indexOf('.');
    const secret = token.slice(dot + 1);
    const foreign = `${NEIGHBOUR}.${secret}`;
    const altered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
    for (const t of [foreign, altered, 'abc', `${token}.x`, secret]) {
      const r = await link(t);
      expect(r.statusCode, `${t}: ${r.body}`).toBe(404);
      expect((await decide({ kind: 'approved' }, t)).statusCode).toBe(404);
      expect((await opened(t)).statusCode).toBe(404);
    }
    // The link is not a session: it opens no studio or portal route, for this version or any other.
    for (const url of [`/v1/portal/breakdown-approvals/${versions['v2'] ?? ''}`, `/v1/portal/breakdown-approvals/${versions['v1'] ?? ''}`, '/v1/portal/breakdown-approvals', `/v1/breakdown-approvals?projectId=${projectId}`]) {
      expect((await signedOut('GET', url)).statusCode, url).toBe(401);
      const bearer = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}`, 'x-org-id': ORG } });
      expect(bearer.statusCode, `${url} with the link as a bearer token`).toBe(401);
    }
  });

  it('asks for changes with its comment whole, and the decision names the link, never a person', async () => {
    expect((await decide({ kind: 'changes' })).statusCode).toBe(400);
    const r = await decide({ kind: 'changes', comment: COMMENT });
    expect(r.statusCode, r.body).toBe(201);
    const one = (await link()).json() as OneVersion;
    expect(one.summary.state).toBe('changes');
    const last = one.summary.decisions[one.summary.decisions.length - 1];
    expect(last).toMatchObject({ kind: 'changes', comment: COMMENT, asRole: 'director', viaLink: true, by: { userId: null, name: 'Dragutin Milosavljevic' } });
    const [stored] = await owner<{ by_user: string | null; by_link: string | null }[]>`
      select by_user, by_link from breakdown_approval_decisions where approval_id = ${versions['v2'] ?? ''}::uuid order by created_at desc, id desc limit 1`;
    expect(stored?.by_user).toBeNull();
    expect(stored?.by_link).not.toBeNull();
    // The sender hears of it in the bell, as of a decision made signed in.
    const bell = await owner<{ title: string }[]>`
      select title from notifications where user_id = ${users['designer'] ?? ''}::uuid and kind = 'breakdown-approval' and title like '%through the link%'`;
    expect(bell.map((n) => n.title)).toEqual([expect.stringContaining('Dragutin Milosavljevic asked for changes')]);
  });

  it('approves, once', async () => {
    const r = await decide({ kind: 'approved' });
    expect(r.statusCode, r.body).toBe(201);
    expect((await decide({ kind: 'approved' })).statusCode).toBe(409);
    expect(((await link()).json() as OneVersion).summary.state).toBe('approved');
  });

  it('a newer version leaves the link readable and undecidable; an expired link reads as expired', async () => {
    const sent = await as('designer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [users['director']] });
    expect(sent.statusCode, sent.body).toBe(201);
    versions['v3'] = (sent.json() as { id: string }).id;
    const one = (await link()).json() as OneVersion;
    expect(one.summary.id, 'the link moved to the newer version').toBe(versions['v2']);
    expect(one.canDecide).toBe(false);
    expect(one.decideRefusal ?? '').toContain('Version 3');
    expect((await decide({ kind: 'changes', comment: COMMENT })).statusCode).toBe(409);
    // Both moved a day back, so the link is expired whatever the clock reads: created_at + 1 second alone
    // is still in the future when this runs within a second of the link being made.
    await owner`update breakdown_approval_links
      set created_at = created_at - interval '1 day', expires_at = created_at - interval '1 day' + interval '1 second'
      where approval_id = ${versions['v2'] ?? ''}::uuid`;
    expect((await link()).statusCode).toBe(410);
    expect((await decide({ kind: 'approved' })).statusCode).toBe(410);
    expect((await opened()).statusCode).toBe(410);
  });

  it('a send may go by link alone — to nobody with an account — and never to nobody at all', async () => {
    const url = `/v1/breakdown-approvals?projectId=${projectId}`;
    const nobody = await as('designer', 'POST', url, { scriptId, to: [] });
    expect(nobody.statusCode, nobody.body).toBe(400);
    const before = await savedVersions();
    const sent = await as('designer', 'POST', url, { scriptId, to: [], link: { name: 'Vesna', email: 'vesna@approval.test' } });
    expect(sent.statusCode, sent.body).toBe(201);
    const out = sent.json() as { id: string; version: number; link: { id: string; path: string } | null };
    versions['v4'] = out.id;
    alone.token = (out.link?.path ?? '').slice('/breakdown/approvals/link/'.length);
    alone.id = out.link?.id ?? '';
    expect(await savedVersions()).toBe(before + 1);
    expect(out.link?.path ?? '').toMatch(/^\/breakdown\/approvals\/link\//);
    const fresh = await signedOut('GET', `/v1/breakdown-links/${(out.link?.path ?? '').slice('/breakdown/approvals/link/'.length)}`);
    expect(fresh.statusCode, fresh.body).toBe(200);
    const one = fresh.json() as OneVersion;
    expect(one.summary.id).toBe(out.id);
    expect(one.summary.to).toEqual([]);
    expect(one.summary.links.map((l) => l.name)).toEqual(['Vesna']);
    expect(one.canDecide).toBe(true);
    // A bad link refuses the whole send: nothing is saved addressed to nobody.
    const bad = await as('designer', 'POST', url, { scriptId, to: [], link: { name: 'Vesna', email: 'vesna' } });
    expect(bad.statusCode).toBe(400);
    expect(await savedVersions()).toBe(before + 1);
  });

  it('withdrawn by the costume team, a link opens nothing — and what it decided stays on the record', async () => {
    // Fetched once above and never reported opened; deciding through it is an opening all the same.
    expect(await openedAt(versions['v4'] ?? '')).toBeNull();
    const decided = await decide({ kind: 'changes', comment: COMMENT }, alone.token);
    expect(decided.statusCode, decided.body).toBe(201);
    expect(await openedAt(versions['v4'] ?? ''), 'a decision through the link did not count as opening it').not.toBeNull();
    const url = `/v1/breakdown-approvals/${versions['v4'] ?? ''}/links/${alone.id}/withdraw?projectId=${projectId}`;
    expect((await as('viewer', 'POST', url)).statusCode).toBe(403);
    const withdrawn = await as('designer', 'POST', url);
    expect(withdrawn.statusCode, withdrawn.body).toBe(200);
    const read = await link(alone.token);
    expect(read.statusCode).toBe(410);
    expect((read.json() as { error: string }).error).toBe('The costume team has withdrawn this link. Ask them for a new one.');
    expect((await decide({ kind: 'approved' }, alone.token)).statusCode).toBe(410);
    expect((await opened(alone.token)).statusCode).toBe(410);
    expect((await as('designer', 'POST', url)).statusCode, 'withdrawn twice').toBe(404);
    const recorded = await owner<{ summary: string; verb: string }[]>`
      select summary, verb from activity_events where org_id = ${ORG}::uuid and summary like 'Withdrew the link%'`;
    expect(recorded).toEqual([{ summary: 'Withdrew the link to the costume breakdown, version 4, sent to Vesna', verb: 'updated' }]);
    const list = await as('designer', 'GET', `/v1/breakdown-approvals?projectId=${projectId}`);
    const v4 = (list.json() as { versions: Summary[] }).versions.find((v) => v.id === versions['v4']);
    expect(v4?.links.map((l) => l.revokedAt !== null)).toEqual([true]);
    expect(v4?.decisions.map((d) => [d.kind, d.viaLink])).toEqual([['changes', true]]);
    expect(v4?.state).toBe('changes');
  });
});

describe('an archived production', () => {
  it('refuses a director’s link', async () => {
    await owner`update projects set archived_at = now() where id = ${projectId}::uuid`;
    try {
      // The newest version, so the refusal is the archive's and not "a newer version has been sent".
      const r = await as('designer', 'POST', `/v1/breakdown-approvals/${versions['v4'] ?? ''}/links?projectId=${projectId}`, { name: 'Vesna', email: 'vesna@approval.test' });
      expect(r.statusCode, r.body).toBe(409);
      expect((r.json() as { error: string }).error).toBe('This production is archived — restore it to change it.');
    } finally {
      await owner`update projects set archived_at = null where id = ${projectId}::uuid`;
    }
  });

  it('refuses a new version', async () => {
    await owner`update projects set archived_at = now() where id = ${projectId}::uuid`;
    try {
      const r = await as('designer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [users['director']] });
      expect(r.statusCode, r.body).toBe(409);
    } finally {
      await owner`update projects set archived_at = null where id = ${projectId}::uuid`;
    }
  });
});

/*
 * A READ-ONLY STUDIO (closing, or held by the platform team) records no decision, signed in or through a link, and
 * says so before anyone presses. Reading goes on, an opening is still recorded, and a link can still be withdrawn:
 * that closes a way in and makes nothing new.
 */
describe('a read-only studio', () => {
  it('refuses a decision signed in and through a link, says so on both pages, and still lets a link be withdrawn', async () => {
    const v4 = versions['v4'] ?? '';
    const made = await as('designer', 'POST', `/v1/breakdown-approvals/${v4}/links?projectId=${projectId}`, { name: 'Vesna', email: 'vesna@approval.test' });
    expect(made.statusCode, made.body).toBe(201);
    const { id: linkId, path: linkAt } = made.json() as { id: string; path: string };
    const t = linkAt.slice('/breakdown/approvals/link/'.length);
    const imposed = await owner`update subscriptions set read_only_imposed_at = now() where org_id = ${ORG}::uuid returning id`;
    expect(imposed.length, 'no subscription was held, so nothing below would be read-only').toBe(1);
    try {
      const shown = await app.inject({ method: 'GET', url: `/v1/breakdown-links/${t}` });
      expect(shown.statusCode, shown.body).toBe(200);
      const one = shown.json() as OneVersion;
      expect(one.canDecide).toBe(false);
      expect(one.decideRefusal).toBe(LINK_HELD);
      const pressed = await app.inject({ method: 'POST', url: `/v1/breakdown-links/${t}/decisions`, payload: { kind: 'approved' } });
      expect(pressed.statusCode, pressed.body).toBe(402);
      expect((pressed.json() as { error: string }).error).toBe(LINK_HELD);
      // Reading goes on, and so does recording that it happened.
      expect((await app.inject({ method: 'POST', url: `/v1/breakdown-links/${t}/opened` })).statusCode).toBe(204);
      // Signed in, the director reads the refusal before pressing, and the press is refused all the same.
      const portal = await read('director', v4);
      expect(portal.canDecide).toBe(false);
      expect(portal.decideRefusal ?? '').toContain('read-only');
      const signedIn = await as('director', 'POST', `/v1/portal/breakdown-approvals/${v4}/decisions`, { kind: 'approved' });
      expect(signedIn.statusCode, signedIn.body).toBe(402);
      // Withdrawing a link makes nothing new, so a held studio may still do it.
      const withdrawn = await as('designer', 'POST', `/v1/breakdown-approvals/${v4}/links/${linkId}/withdraw?projectId=${projectId}`);
      expect(withdrawn.statusCode, withdrawn.body).toBe(200);
      const [none] = await owner<{ n: number }[]>`select count(*)::int as n from breakdown_approval_decisions where by_link = ${linkId}::uuid`;
      expect(none?.n, 'a decision was recorded in a read-only studio').toBe(0);
    } finally {
      await owner`update subscriptions set read_only_imposed_at = null where org_id = ${ORG}::uuid`;
    }
  });
});

describe('a parse that says it is not a breakdown', () => {
  it('is refused in words by the preview and by a send, and nothing is saved', async () => {
    const before = await savedVersions();
    const [kept] = await owner<{ warnings: unknown }[]>`select warnings from scripts where id = ${scriptId}::uuid`;
    expect(kept, 'the fixture script row is missing').toBeDefined();
    try {
      const fallback = JSON.stringify([{ code: 'whole_document_one_scene', severity: 'warning', message: 'placeholder' }]);
      await owner`update scripts set warnings = ${fallback}::text::jsonb where id = ${scriptId}::uuid`;
      const previewed = await as('designer', 'GET', `/v1/breakdown-approvals/preview?projectId=${projectId}&script=${scriptId}`);
      expect(previewed.statusCode, previewed.body).toBe(409);
      expect((previewed.json() as { error: string }).error).toMatch(/not a breakdown/);
      const sent = await as('designer', 'POST', `/v1/breakdown-approvals?projectId=${projectId}`, { scriptId, to: [users['director']] });
      expect(sent.statusCode, sent.body).toBe(409);
      expect(await savedVersions(), 'a refused send saved a version').toBe(before);
    } finally {
      await owner`update scripts set warnings = ${JSON.stringify(kept?.warnings ?? [])}::text::jsonb where id = ${scriptId}::uuid`;
    }
  });
});

/*
 * LAST, because it removes a person: a version whose sender has left the studio is still a version. The users policy
 * hides a person with no membership here, and an inner join would have taken the version with them — out of every
 * list and every link — with nothing anywhere saying a version had gone.
 */
describe('a sender who has left the studio', () => {
  it('leaves their version in every list, named as someone no longer here', async () => {
    await owner`delete from memberships where org_id = ${ORG}::uuid and user_id = ${users['lead'] ?? ''}::uuid`;
    const list = await as('designer', 'GET', `/v1/breakdown-approvals?projectId=${projectId}`);
    expect(list.statusCode, list.body).toBe(200);
    const now = (list.json() as { versions: (Summary & { sentBy: { name: string } })[] }).versions;
    expect(now.map((v) => v.version).sort((a, b) => a - b), 'a version vanished with its sender').toEqual([1, 2, 3, 4]);
    expect(now.find((v) => v.id === versions['v2'])?.sentBy.name).toBe('a person no longer in this studio');
    const two = await read('director', versions['v2'] ?? '');
    expect(two.summary.id).toBe(versions['v2']);
  });
});
