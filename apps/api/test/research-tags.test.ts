/**
 * UPDATE 5 · PROMPT 13a — research saved into the knowledge base and tagged
 * to the places it is about (preview36 `crSave`, table 0130).
 *
 * Pinned here:
 *   - nothing is saved without a tag, and the refusal is the HTML's sentence;
 *   - a save writes the article into the person's "Costume AI Research"
 *     folder with `research, <tags>`, and one `research_tags` row per place,
 *     each named by its identity (a page key, a production id);
 *   - the folder is found again by the id the person's preference holds —
 *     renamed, it is still the one; with a second folder of the same name, it
 *     is still the one; deleted, a new one is made and remembered;
 *   - saving the same result twice writes it once;
 *   - another organisation's production is 404, and so is a page the app
 *     does not have, and neither writes anything;
 *   - a production's tagged research is read back by its id, and another
 *     organisation reads none of it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { PICK_A_TAG, RESEARCH_FOLDER_NAME } from '../src/routes/research-tags.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3';
const OTHER = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let projectId = '';
let otherProjectId = '';

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const get = (who: string, path: string, org = ORG) => app.inject({ method: 'GET', url: path, headers: h(who, org) });
const post = (who: string, path: string, payload: unknown, org = ORG) => app.inject({ method: 'POST', url: path, headers: h(who, org), payload: payload as Record<string, unknown> });

const save = (who: string, tags: { kind: string; ref: string }[], id = randomUUID(), org = ORG) => post(who, '/v1/research/saved', {
  id, question: 'How is khadi aged for the screen?', body: 'Found in your library by the words of the question.\n\n• Knowledge base — Khadi, aged', tags,
}, org);

const counts = async (): Promise<{ articles: number; tags: number }> => {
  const [r] = await owner<{ articles: number; tags: number }[]>`
    select (select count(*)::int from kb_articles where org_id = ${ORG}) as articles,
           (select count(*)::int from research_tags where org_id = ${ORG}) as tags`;
  return r ?? { articles: -1, tags: -1 };
};
const preferredFolder = async (who: string): Promise<string | null> => {
  const [r] = await owner<{ value: { folderId?: string } }[]>`
    select value from user_preferences where user_id = ${users[who] ?? ''}::uuid and key = 'research.folder'`;
  return r?.value.folderId ?? null;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${org === ORG ? 'Tag Co' : 'Elsewhere Co'})`;
  for (const [who, org] of [['designer', ORG], ['assistant', ORG], ['outsider', OTHER]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@tags.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Monsoon Film') returning id`;
  projectId = p?.id ?? '';
  const [o] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film') returning id`;
  otherProjectId = o?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('Save & tag', () => {
  it('refuses to save without a tag, with the design’s sentence, and writes nothing', async () => {
    const before = await counts();
    const r = await save('designer', []);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: PICK_A_TAG });
    expect(await counts()).toEqual(before);
  });

  it('saves into the person’s research folder with research and each place’s name, and one row per place', async () => {
    const id = randomUUID();
    const r = await save('designer', [{ kind: 'menu', ref: 'projects' }, { kind: 'project', ref: projectId }], id);
    expect(r.statusCode, r.body).toBe(201);
    const out = r.json() as { articleId: string; folderId: string; tags: { kind: string; ref: string; label: string }[]; already: boolean };
    expect(out.articleId).toBe(id);
    expect(out.already).toBe(false);
    expect(out.tags).toEqual([
      { kind: 'menu', ref: 'projects', label: 'Projects' },
      { kind: 'project', ref: projectId, label: 'Monsoon Film' },
    ]);
    const [article] = await owner<{ title: string; tags: string[]; folder: string; folder_client_id: string }[]>`
      select a.title, a.tags, f.name as folder, f.client_id as folder_client_id from kb_articles a join kb_folders f on f.id = a.folder_id where a.client_id = ${id}`;
    expect(article?.title).toBe('How is khadi aged for the screen?');
    expect(article?.tags).toEqual(['research', 'Projects', 'Monsoon Film']);
    expect(article?.folder).toBe(RESEARCH_FOLDER_NAME);
    expect(article?.folder_client_id).toBe(out.folderId);
    expect(await preferredFolder('designer')).toBe(out.folderId);
    const rows = await owner<{ tag_kind: string; tag_ref: string; project_id: string | null }[]>`
      select t.tag_kind, t.tag_ref, t.project_id from research_tags t join kb_articles a on a.id = t.article_id
      where a.client_id = ${id} order by t.tag_kind`;
    expect(rows).toEqual([
      { tag_kind: 'menu', tag_ref: 'projects', project_id: null },
      { tag_kind: 'project', tag_ref: projectId, project_id: projectId },
    ]);
  });

  it('finds the folder again by its id — renamed, or beside another of the same name, it is still the one', async () => {
    const remembered = await preferredFolder('designer');
    expect(remembered).not.toBeNull();
    await owner`update kb_folders set name = 'Khadi research' where client_id = ${remembered ?? ''}`;
    await owner`insert into kb_folders (org_id, client_id, name, created_by) values (${ORG}, 'decoy', ${RESEARCH_FOLDER_NAME}, ${users['designer'] ?? ''})`;
    const r = await save('designer', [{ kind: 'menu', ref: 'scene' }]);
    expect(r.statusCode, r.body).toBe(201);
    expect((r.json() as { folderId: string }).folderId).toBe(remembered);
    const [decoy] = await owner<{ n: number }[]>`
      select count(*)::int as n from kb_articles a join kb_folders f on f.id = a.folder_id where f.client_id = 'decoy'`;
    expect(decoy?.n).toBe(0);
  });

  it('a person whose folder was deleted gets a new one, remembered', async () => {
    const remembered = await preferredFolder('designer');
    await owner`delete from kb_folders where client_id = ${remembered ?? ''}`;
    const r = await save('designer', [{ kind: 'project', ref: projectId }]);
    expect(r.statusCode, r.body).toBe(201);
    const made = (r.json() as { folderId: string }).folderId;
    expect(made).not.toBe(remembered);
    expect(await preferredFolder('designer')).toBe(made);
    const [f] = await owner<{ name: string }[]>`select name from kb_folders where client_id = ${made}`;
    expect(f?.name).toBe(RESEARCH_FOLDER_NAME);
  });

  it('each person’s research folder is their own', async () => {
    const r = await save('assistant', [{ kind: 'menu', ref: 'characters' }]);
    expect(r.statusCode, r.body).toBe(201);
    expect((r.json() as { folderId: string }).folderId).not.toBe(await preferredFolder('designer'));
  });

  it('saving the same result twice writes it once', async () => {
    const id = randomUUID();
    expect((await save('designer', [{ kind: 'menu', ref: 'sizes' }], id)).statusCode).toBe(201);
    const before = await counts();
    const again = await save('designer', [{ kind: 'menu', ref: 'sizes' }], id);
    expect(again.statusCode, again.body).toBe(200);
    expect((again.json() as { already: boolean; tags: unknown[] }).already).toBe(true);
    expect((again.json() as { tags: unknown[] }).tags).toEqual([{ kind: 'menu', ref: 'sizes', label: 'Sizes & Measurements' }]);
    expect(await counts()).toEqual(before);
  });

  it('another organisation’s production is not found, nor is a page the app does not have; neither writes anything', async () => {
    const before = await counts();
    const theirs = await save('designer', [{ kind: 'project', ref: otherProjectId }]);
    expect(theirs.statusCode).toBe(404);
    expect(theirs.json()).toEqual({ error: 'That production is not in this studio.' });
    const nowhere = await save('designer', [{ kind: 'menu', ref: 'no-such-page' }]);
    expect(nowhere.statusCode).toBe(404);
    expect(nowhere.json()).toEqual({ error: 'There is no page called no-such-page.' });
    expect(await counts()).toEqual(before);
  });

  it('refuses the same place twice, and a field it does not know', async () => {
    const twice = await save('designer', [{ kind: 'menu', ref: 'scene' }, { kind: 'menu', ref: 'scene' }]);
    expect(twice.statusCode).toBe(400);
    expect(twice.json()).toEqual({ error: 'each place is tagged once' });
    const extra = await post('designer', '/v1/research/saved', { id: randomUUID(), question: 'q', body: 'b', tags: [{ kind: 'menu', ref: 'scene' }], folderId: 'mine' });
    expect(extra.statusCode).toBe(400);
    expect(extra.json()).toEqual({ error: 'unknown field(s): folderId' });
  });
});

describe('reading what is tagged to a place', () => {
  it('lists the research tagged to a production, newest first, each with its folder', async () => {
    const r = await get('designer', `/v1/research/tagged?kind=project&ref=${projectId}`);
    expect(r.statusCode, r.body).toBe(200);
    const out = r.json() as { label: string; articles: { id: string; folderId: string; title: string }[] };
    expect(out.label).toBe('Monsoon Film');
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from research_tags where tag_kind = 'project' and tag_ref = ${projectId}`;
    expect(out.articles).toHaveLength(n?.n ?? -1);
    expect(out.articles.length).toBeGreaterThan(0);
    for (const a of out.articles) {
      const [row] = await owner<{ folder: string }[]>`
        select f.client_id as folder from kb_articles a join kb_folders f on f.id = a.folder_id where a.client_id = ${a.id}`;
      expect(a.folderId).toBe(row?.folder);
    }
  });

  it('lists the research tagged to a page by its key', async () => {
    const r = await get('designer', '/v1/research/tagged?kind=menu&ref=sizes');
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { label: string; articles: unknown[] }).label).toBe('Sizes & Measurements');
    expect((r.json() as { articles: unknown[] }).articles).toHaveLength(1);
  });

  it('another organisation cannot read a production’s research, and sees none on a page', async () => {
    const theirs = await get('outsider', `/v1/research/tagged?kind=project&ref=${projectId}`, OTHER);
    expect(theirs.statusCode).toBe(404);
    const page = await get('outsider', '/v1/research/tagged?kind=menu&ref=sizes', OTHER);
    expect(page.statusCode).toBe(200);
    expect((page.json() as { articles: unknown[] }).articles).toEqual([]);
  });

  it('refuses a kind it does not know', async () => {
    const r = await get('designer', '/v1/research/tagged?kind=person&ref=x');
    expect(r.statusCode).toBe(400);
  });
});
