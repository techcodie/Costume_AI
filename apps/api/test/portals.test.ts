/**
 * UPDATE 5 · PROMPT 8 — the portals and look reviews on the server (0125).
 *
 * Pinned here:
 *   - a cast member sees only the productions they are cast in, and inside one
 *     only the scenes their character is in; another production reads absent;
 *   - a cast member cannot approve a look (403, the sentence); a director can,
 *     the round is written AS director (chosen by nobody), and the cast member
 *     who wears it is told;
 *   - notes reach the roles they are for; a marker number is never given twice;
 *   - the house portal's counts equal the database's;
 *   - a shared chart is shown to the team and NOT copied until Copy is pressed;
 *     Copy converts inches to the team's centimetres;
 *   - a guest opens a file they uploaded or a look picture on their production,
 *     and nothing else; a guest uploads pictures only to their own space.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APPROVE_REFUSED } from '../src/routes/portals.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e8e8';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = { project: '', other: '', vesna: '', dragutin: '', gown: '', coat: '', otherCostume: '', picture: '', stranger: '' };

const h = (who: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': ORG });
const call = (who: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const file = (by: string, n: number) => {
  const sha = createHash('sha256').update(`portal-${n}`).digest('hex');
  return one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'picture', ${`orgs/${ORG}/org/${sha}`}, ${sha}, 10, 'image/png', 'p.png', ${by}::uuid) returning id`);
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Portal Studio')`;
  for (const [who, role] of [['designer', 'owner'], ['actor', 'guest'], ['costar', 'guest'], ['director', 'guest'], ['house', 'guest']] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name) values (${`${who}@portal.test`}, ${who}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  ids.project = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Monsoon Letters') returning id`);
  ids.other = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Other Film') returning id`);
  const script = await one(owner<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
    values (${ORG}, ${ids.project}::uuid, ${'a'.repeat(64)}, 'fountain', 'test', 'ready') returning id`);
  ids.vesna = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}::uuid, 'VESNA', 'Vesna') returning id`);
  ids.dragutin = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}::uuid, 'DRAGUTIN', 'Dragutin') returning id`);
  // Three scenes: Vesna with Dragutin, Vesna alone, Dragutin alone.
  const scenes: [string, string[]][] = [['INT. WAR ROOM - NIGHT', ['VESNA', 'DRAGUTIN']], ['EXT. RIVER - DAY', ['VESNA']], ['INT. OFFICE - DAY', ['DRAGUTIN']]];
  for (const [i, [slug, cues]] of scenes.entries()) {
    const scene = await one(owner<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
      values (${ORG}, ${ids.project}::uuid, ${script}::uuid, ${i}, ${1000 * (i + 1)}, ${`fp-${i}`}, ${`sfp-${i}`}, 0, ${slug}, ${owner.array(['X'])}, 'Body.', 'slug.intext.v1') returning id`);
    for (const cue of cues) {
      await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${ORG}, ${scene}::uuid, ${cue === 'VESNA' ? ids.vesna : ids.dragutin}::uuid, ${cue}, true, true, 2)`;
    }
  }
  const otherChar = await one(owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.other}::uuid, 'MILOS', 'Milos') returning id`);
  ids.gown = await one(owner<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${ids.project}::uuid, ${ids.vesna}::uuid, 'Ball gown') returning id`);
  ids.coat = await one(owner<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${ids.project}::uuid, ${ids.dragutin}::uuid, 'Greatcoat') returning id`);
  ids.otherCostume = await one(owner<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${ids.other}::uuid, ${otherChar}::uuid, 'Hat') returning id`);
  for (const [who, project, role, character] of [
    ['actor', ids.project, 'cast', ids.vesna], ['costar', ids.project, 'cast', ids.dragutin], ['director', ids.project, 'director', null], ['house', ids.project, 'production_house', null],
  ] as const) {
    await owner`insert into project_members (org_id, project_id, user_id, role, character_id) values (${ORG}, ${project}::uuid, ${users[who] ?? ''}::uuid, ${role}, ${character})`;
  }
  ids.picture = await file(users['designer'] ?? '', 1);
  ids.stranger = await file(users['designer'] ?? '', 2);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('the cast portal is the cast member’s own', () => {
  it('lists only productions they are cast in, with their scenes counted', async () => {
    const r = await call('actor', 'GET', '/v1/portal/cast');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { productions: { id: string; scenes: number; plays: { name: string }[] }[] };
    expect(body.productions.map((p) => p.id)).toEqual([ids.project]);
    expect(body.productions[0]?.scenes).toBe(2);
    expect(body.productions[0]?.plays.map((p) => p.name)).toEqual(['Vesna']);
  });

  it('inside a production: their scenes by key, the co-stars, and another production reads absent', async () => {
    const r = await call('actor', 'GET', `/v1/portal/cast/${ids.project}`);
    const body = r.json() as { scenes: { key: string; label: string }[]; coStars: { name: string }[] };
    expect(body.scenes.map((s) => s.key)).toEqual(['p:fp-0', 'p:fp-1']);
    // No printed numbers in this script: the label is our position, and says so.
    // The mark was "(position)"; it is now the one spelling every paper surface uses, "(our count)"
    // (web lib/format.ts OUR_COUNT_MARK), so a reader never meets two spellings of one fact. The fixture prints no
    // scene numbers, so the label is still our count; only the mark's spelling moved.
    expect(body.scenes.map((s) => s.label)).toEqual(['#1 (our count)', '#2 (our count)']);
    expect(body.coStars.map((c) => c.name)).toEqual(['Dragutin']);
    expect((await call('actor', 'GET', `/v1/portal/cast/${ids.other}`)).statusCode).toBe(404);
    expect((await call('actor', 'GET', `/v1/portal/cast/${ids.project}/scenes/p:fp-2`)).statusCode).toBe(404);
  });

  it('a scene they are in shows their look and the co-star’s', async () => {
    const r = await call('actor', 'GET', `/v1/portal/cast/${ids.project}/scenes/p:fp-0`);
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { mine: { costumeId: string }[]; coStars: { costumeId: string; character: string }[] };
    expect(body.mine.map((m) => m.costumeId)).toEqual([ids.gown]);
    expect(body.coStars.map((m) => [m.costumeId, m.character])).toEqual([[ids.coat, 'Dragutin']]);
  });
});

describe('look reviews', () => {
  it('a cast member cannot approve; the sentence says who can', async () => {
    const r = await call('actor', 'POST', `/v1/look-reviews/costumes/${ids.gown}/rounds`, { kind: 'approved' });
    expect(r.statusCode).toBe(403);
    expect(r.json().error).toBe(APPROVE_REFUSED);
  });

  it('a look on another production reads absent to a cast member', async () => {
    const r = await call('actor', 'POST', `/v1/look-reviews/costumes/${ids.otherCostume}/rounds`, { kind: 'notes', toRoles: ['designer'], note: 'Hm' });
    expect(r.statusCode).toBe(404);
  });

  it('notes reach the roles they are for; a marker number is never given twice', async () => {
    expect((await call('designer', 'PUT', `/v1/look-reviews/costumes/${ids.gown}/picture`, { fileId: ids.picture })).statusCode).toBe(200);
    const r = await call('director', 'POST', `/v1/look-reviews/costumes/${ids.gown}/rounds`, {
      kind: 'notes', toRoles: ['production_house'], markers: [{ n: 1, x: 40, y: 22, note: 'Lower the neckline' }],
    });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().asRole).toBe('director');
    const [n] = await owner<{ title: string }[]>`select title from notifications where user_id = ${users['house'] ?? ''}::uuid`;
    expect(n?.title).toBe('Notes on Ball gown for Vesna');
    const again = await call('director', 'POST', `/v1/look-reviews/costumes/${ids.gown}/rounds`, {
      kind: 'notes', toRoles: ['designer'], markers: [{ n: 1, x: 10, y: 10, note: 'Again' }],
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toContain('the next is 2');
  });

  it('a director approves AS director, the status follows, and the cast member who wears it is told', async () => {
    const r = await call('director', 'POST', `/v1/look-reviews/costumes/${ids.gown}/rounds`, { kind: 'approved', note: 'Lovely' });
    expect(r.statusCode, r.body).toBe(201);
    const list = await call('designer', 'GET', `/v1/look-reviews/projects/${ids.project}`);
    const gown = (list.json().reviews as { costumeId: string; status: string; rounds: { asRole: string; kind: string }[] }[]).find((x) => x.costumeId === ids.gown);
    expect(gown?.status).toBe('approved');
    expect(gown?.rounds.map((x) => [x.kind, x.asRole])).toEqual([['notes', 'director'], ['approved', 'director']]);
    const told = await owner<{ title: string }[]>`select title from notifications where user_id = ${users['actor'] ?? ''}::uuid`;
    expect(told.map((t) => t.title)).toEqual(['Approved: Ball gown for Vesna']);
    const costar = await owner`select 1 from notifications where user_id = ${users['costar'] ?? ''}::uuid`;
    expect(costar).toHaveLength(0);
  });
});

describe('the house portal', () => {
  it('its counts are the database’s', async () => {
    const r = await call('house', 'GET', '/v1/portal/house');
    expect(r.statusCode, r.body).toBe(200);
    const k = r.json().kpis as Record<string, number>;
    const [db] = await owner<{ chars: number; looks: number }[]>`
      select (select count(*)::int from characters where project_id = ${ids.project}::uuid) as chars,
             (select count(*)::int from costumes where project_id = ${ids.project}::uuid) as looks`;
    expect(k).toEqual({ productions: 1, characters: db?.chars, looks: db?.looks, looksApproved: 1, openNotes: 0 });
    expect((await call('actor', 'GET', '/v1/portal/house')).json().kpis.productions).toBe(0);
  });

  it('never shows a draft proposal: the house learns of it when it is sent (before the deploy)', async () => {
    const proposalOf = async (): Promise<(string | null)[]> => {
      const body = (await call('house', 'GET', '/v1/portal/house')).json() as { productions: { id: string; proposal: string | null }[] };
      expect(body.productions).toHaveLength(1);
      return body.productions.filter((p) => p.id === ids.project).map((p) => p.proposal);
    };
    await owner`insert into proposals (org_id, project_id, status, created_by) values (${ORG}, ${ids.project}::uuid, 'draft', ${users['designer'] ?? ''}::uuid)`;
    try {
      expect(await proposalOf()).toEqual([null]);
      await owner`update proposals set status = 'sent', sent_at = now() where project_id = ${ids.project}::uuid`;
      expect(await proposalOf()).toEqual(['sent']);
    } finally {
      await owner`delete from proposals where project_id = ${ids.project}::uuid`;
    }
  });

  it('counts the house saving or printing a sent proposal (0200); a draft, and anybody but the house, count nothing', async () => {
    await owner`insert into proposals (org_id, project_id, status, created_by) values (${ORG}, ${ids.project}::uuid, 'draft', ${users['designer'] ?? ''}::uuid)`;
    const url = `/v1/portal/house/proposals/${ids.project}/downloaded`;
    const count = async (): Promise<number> =>
      (await owner<{ n: number }[]>`select download_count as n from proposals where project_id = ${ids.project}::uuid`)[0]?.n ?? -1;
    try {
      expect((await call('house', 'POST', url)).json()).toEqual({ counted: false });
      await owner`update proposals set status = 'sent', sent_at = now() where project_id = ${ids.project}::uuid`;
      expect((await call('house', 'POST', url)).json()).toEqual({ counted: true, downloads: 1 });
      expect((await call('house', 'POST', url)).json()).toEqual({ counted: true, downloads: 2 });
      // The studio printing its own proposal, and a cast member, are not the house downloading it.
      expect((await call('designer', 'POST', url)).json()).toEqual({ counted: false });
      expect((await call('actor', 'POST', url)).json()).toEqual({ counted: false });
      expect(await count()).toBe(2);
      const listed = (await call('designer', 'GET', '/v1/proposals/list')).json() as { proposals: { projectId: string; downloads: number }[] };
      expect(listed.proposals.filter((x) => x.projectId === ids.project).map((x) => x.downloads)).toEqual([2]);
    } finally {
      await owner`delete from proposals where project_id = ${ids.project}::uuid`;
    }
  });

  it('the house reads the proposal as it was sent, never a draft, and nobody but the house reads it here', async () => {
    const [p] = await owner<{ id: string }[]>`insert into proposals (org_id, project_id, status, title, body_pages, body_saved_at, created_by)
      values (${ORG}, ${ids.project}::uuid, 'draft', 'Draft title', ${JSON.stringify(['<p>draft words</p>'])}::text::jsonb, now(), ${users['designer'] ?? ''}::uuid) returning id`;
    const url = `/v1/portal/house/${ids.project}/proposal`;
    try {
      expect((await call('house', 'GET', url)).statusCode).toBe(404);
      // Sent: the version kept at sending is what the house reads, even after the live row moves on.
      const sent = { title: 'For VESNA', body: ['<h2>The look</h2><p>Wool, worn.</p>'], watermark: 'CONFIDENTIAL', intro: '', refs: [],
        timeline: [{ id: 't1', when: 'Week 1', what: 'Fittings', detail: '' }], signingChecks: ['kept by the designer'] };
      await owner`update proposals set status = 'sent', sent_at = '2026-12-01T10:00:00Z' where id = ${p?.id ?? ''}::uuid`;
      await owner`insert into proposal_versions (org_id, proposal_id, snapshot, sent_at, created_by)
        values (${ORG}, ${p?.id ?? ''}::uuid, ${JSON.stringify(sent)}::text::jsonb, '2026-12-01T10:00:00Z', ${users['designer'] ?? ''}::uuid)`;
      await owner`update proposals set title = 'Changed after sending' where id = ${p?.id ?? ''}::uuid`;
      const r = await call('house', 'GET', url);
      expect(r.statusCode).toBe(200);
      const b = r.json() as Record<string, unknown>;
      expect(b).toMatchObject({ status: 'sent', sentOn: '2026-12-01', title: 'For VESNA', body: sent.body, watermark: 'CONFIDENTIAL', intro: null,
        timeline: [{ when: 'Week 1', what: 'Fittings', detail: '' }], images: [], refs: [], refsGone: 0 });
      expect(JSON.stringify(b)).not.toContain('kept by the designer');
      // The studio reads its own proposal through its own routes; a cast member is not the house.
      expect((await call('designer', 'GET', url)).statusCode).toBe(404);
      expect((await call('actor', 'GET', url)).statusCode).toBe(404);
    } finally {
      await owner`delete from proposal_versions where proposal_id = ${p?.id ?? ''}::uuid`;
      await owner`delete from proposals where project_id = ${ids.project}::uuid`;
    }
  });
});

describe('a shared chart', () => {
  let chart = '';
  it('is the cast member’s own until shared, and is shown read-only to the team', async () => {
    const r = await call('actor', 'PUT', '/v1/portal/me/measurements', { kind: 'project', projectId: ids.project, values: { chest: '34', waist: '26', shoe: '5' } });
    expect(r.statusCode, r.body).toBe(201);
    chart = r.json().id;
    expect((await call('designer', 'GET', `/v1/characters/${ids.vesna}/shared-charts`)).json().charts).toEqual([]);
    expect((await call('actor', 'POST', `/v1/portal/me/measurements/${chart}/share`)).statusCode).toBe(200);
    const shared = (await call('designer', 'GET', `/v1/characters/${ids.vesna}/shared-charts`)).json().charts as { id: string; values: Record<string, string> }[];
    expect(shared.map((s) => s.id)).toEqual([chart]);
    expect(shared[0]?.values['chest']).toBe('34');
  });

  it('is not copied into the team’s chart until Copy is pressed; Copy converts to centimetres', async () => {
    const before = await owner`select 1 from character_measurements where character_id = ${ids.vesna}::uuid`;
    expect(before).toHaveLength(0);
    expect((await call('actor', 'POST', `/v1/characters/${ids.vesna}/shared-charts/${chart}/copy`)).statusCode).toBe(403);
    const r = await call('designer', 'POST', `/v1/characters/${ids.vesna}/shared-charts/${chart}/copy`);
    expect(r.statusCode, r.body).toBe(200);
    const [m] = await owner<{ chest_cm: string; waist_cm: string }[]>`select chest_cm, waist_cm from character_measurements where character_id = ${ids.vesna}::uuid`;
    expect([Number(m?.chest_cm), Number(m?.waist_cm)]).toEqual([86.4, 66]);
  });

  it('a production chart is only for a production you are cast in', async () => {
    const r = await call('actor', 'PUT', '/v1/portal/me/measurements', { kind: 'project', projectId: ids.other, values: {} });
    expect(r.statusCode).toBe(400);
  });
});

describe('a guest and files', () => {
  it('opens a look picture on their production, and not a file attached to nothing of theirs', async () => {
    expect((await call('actor', 'GET', `/v1/files/${ids.picture}/url`)).statusCode).toBe(200);
    expect((await call('actor', 'GET', `/v1/files/${ids.stranger}/url`)).statusCode).toBe(404);
    expect((await call('designer', 'GET', `/v1/files/${ids.stranger}/url`)).statusCode).toBe(200);
  });

  it('asking for many at once applies the same check to each file (10 Dec)', async () => {
    const asked = await call('actor', 'POST', '/v1/files/urls', { ids: [ids.picture, ids.stranger] });
    expect(asked.statusCode, asked.body).toBe(200);
    const body = asked.json() as { urls: Record<string, unknown>; errors: Record<string, string> };
    expect(Object.keys(body.urls)).toEqual([ids.picture]);
    expect(body.errors).toEqual({ [ids.stranger]: 'file not found' });
    const team = (await call('designer', 'POST', '/v1/files/urls', { ids: [ids.stranger] })).json() as { urls: Record<string, unknown> };
    expect(Object.keys(team.urls)).toEqual([ids.stranger]);
  });

  it('opens a picture they uploaded; uploads only pictures, only to their own space', async () => {
    const mine = await file(users['actor'] ?? '', 3);
    expect((await call('actor', 'GET', `/v1/files/${mine}/url`)).statusCode).toBe(200);
    const sha = 'b'.repeat(64);
    const doc = await call('actor', 'POST', '/v1/files/presign', { kind: 'document', sha256: sha, byteSize: 10, contentType: 'application/pdf', name: 'a.pdf' });
    expect(doc.statusCode).toBe(403);
    const toProject = await call('actor', 'POST', '/v1/files/presign', { kind: 'picture', projectId: ids.project, sha256: sha, byteSize: 10, contentType: 'image/png', name: 'a.png' });
    expect(toProject.statusCode).toBe(403);
    const own = await call('actor', 'POST', '/v1/files/presign', { kind: 'picture', sha256: sha, byteSize: 10, contentType: 'image/png', name: 'a.png' });
    expect(own.statusCode, own.body).toBe(200);
  });

  it('keeps a gallery picture and a board of their own', async () => {
    const pic = await file(users['actor'] ?? '', 4);
    expect((await call('actor', 'POST', '/v1/portal/me/gallery', { fileId: pic, kind: 'My role', movie: 'Monsoon Letters', tags: ['gown'] })).statusCode).toBe(201);
    expect((await call('actor', 'POST', '/v1/portal/me/gallery', { fileId: ids.stranger, kind: 'Selfie' })).statusCode).toBe(400);
    const items = (await call('actor', 'GET', '/v1/portal/me/gallery')).json().items as { fileId: string }[];
    expect(items.map((i) => i.fileId)).toEqual([pic]);
    expect((await call('costar', 'GET', '/v1/portal/me/gallery')).json().items).toEqual([]);
    const board = (await call('actor', 'POST', '/v1/portal/me/boards', { name: 'Favourites' })).json().id as string;
    expect((await call('costar', 'POST', `/v1/portal/me/boards/${board}/images`, { fileId: pic })).statusCode).toBe(404);
    expect((await call('actor', 'POST', `/v1/portal/me/boards/${board}/images`, { fileId: pic, caption: 'Silk' })).statusCode).toBe(201);
    const boards = (await call('actor', 'GET', '/v1/portal/me/boards')).json().boards as { id: string; images: { fileId: string }[] }[];
    expect(boards.find((b) => b.id === board)?.images.map((i) => i.fileId)).toEqual([pic]);
  });
});

describe('the portals name a production by its content type', () => {
  /*
   * Before the deploy, 23 November 2026: both portals read the legacy free-text
   * `projects.format` (unread since 0074), so every production made in the app —
   * which records `content_type` and never `format` — said "Production". The
   * legacy text is set here too, to prove it is no longer what is read.
   */
  it('the house and the cast read content_type and its label, never the legacy format', async () => {
    await owner`update projects set content_type = 'series', format = 'Legacy words nobody reads' where id = ${ids.project}::uuid`;
    try {
      const house = (await call('house', 'GET', '/v1/portal/house')).json() as { productions: { id: string; contentType: string | null; contentLabel: string | null }[] };
      expect(house.productions).toHaveLength(1);
      expect(house.productions.map((p) => [p.id, p.contentType, p.contentLabel])).toEqual([[ids.project, 'series', 'Series']]);
      const cast = (await call('actor', 'GET', '/v1/portal/cast')).json() as { productions: { id: string; contentType: string | null; contentLabel: string | null }[] };
      expect(cast.productions).toHaveLength(1);
      expect(cast.productions.map((p) => [p.id, p.contentType, p.contentLabel])).toEqual([[ids.project, 'series', 'Series']]);

      // No content type set: nothing is named, whatever the legacy text says.
      await owner`update projects set content_type = null where id = ${ids.project}::uuid`;
      const unset = (await call('house', 'GET', '/v1/portal/house')).json() as { productions: { contentType: string | null; contentLabel: string | null }[] };
      expect(unset.productions.map((p) => [p.contentType, p.contentLabel])).toEqual([[null, null]]);
    } finally {
      await owner`update projects set content_type = null, format = null where id = ${ids.project}::uuid`;
    }
  });
});
