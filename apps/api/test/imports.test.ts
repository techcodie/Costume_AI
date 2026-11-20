/**
 * UPDATE 5 · PROMPT 2d — the import bridge's route and its row helper.
 *
 * No collection has its table yet (Prompts 3–9 register the real importers),
 * so this exercises the mechanism on a probe table the test creates with the
 * same shape every target will have: org_id under the standard policy, and
 * client_id UNIQUE per org. What is pinned:
 *   - importing twice changes nothing the second time, and says so;
 *   - an item refused by a CHECK is named with that constraint, the others land;
 *   - an item with no id is refused, not dropped;
 *   - another organisation's import does not see or collide with the first's;
 *   - an unknown collection is 404; a project collection needs its production.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { importRows, registerImporter } from '../src/imports.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const ORG_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
let projectA = '';

const headers = (who: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });

registerImporter('probe-notes', {
  scope: 'org',
  run: (ctx, items) => importRows(ctx, 'import_probe', items, (item) => {
    const title = item['title'];
    if (typeof title !== 'string') return { refuse: 'it has no title' };
    return { title };
  }),
});
registerImporter('probe-project-notes', {
  scope: 'project',
  run: (ctx, items) => importRows(ctx, 'import_probe', items, (item) => ({ title: String(item['title'] ?? ''), project_id: ctx.projectId })),
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  // The shape every importer's target table has (A.7): org policy, client_id unique per org.
  await owner.unsafe(`
    create table import_probe (
      id uuid primary key default gen_random_uuid(),
      org_id uuid not null references orgs(id) on delete cascade,
      project_id uuid references projects(id) on delete cascade,
      client_id text,
      title text not null constraint import_probe_title_usable check (btrim(title) <> '' and length(title) <= 40),
      created_by uuid not null references users(id),
      unique (org_id, client_id));
    alter table import_probe enable row level security;
    alter table import_probe force row level security;
    create policy import_probe_org_isolation on import_probe for all using (org_id = app.current_org()) with check (org_id = app.current_org());
    grant select, insert, update, delete on import_probe to costume_app;`);
  for (const org of [ORG_A, ORG_B]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Import Co')`;
  for (const [who, org] of [['a', ORG_A], ['b', ORG_B]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@imports.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG_A}, 'Import Feature') returning id`;
  projectA = p?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.unsafe('drop table if exists import_probe');
  await owner?.end({ timeout: 5 });
});

const post = (who: string, org: string, collection: string, items: unknown[], query = '') =>
  app.inject({ method: 'POST', url: `/v1/imports/${collection}${query}`, headers: headers(who, org), payload: { items } });

describe('POST /v1/imports/:collection', () => {
  it('imports once; a second send changes nothing and says so', async () => {
    const items = [{ id: 'k-1', title: 'Lining swatches' }, { id: 'k-2', title: 'Button supplier' }];
    const first = await post('a', ORG_A, 'probe-notes', items);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toEqual({ imported: 2, alreadyThere: 0, refused: [] });
    const second = await post('a', ORG_A, 'probe-notes', items);
    expect(second.json()).toEqual({ imported: 0, alreadyThere: 2, refused: [] });
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from import_probe where org_id = ${ORG_A}`;
    expect(n?.n).toBe(2);
  });

  it('refuses by reason — a CHECK by its name, a missing field, a missing id — and keeps the rest', async () => {
    const r = await post('a', ORG_A, 'probe-notes', [
      { id: 'k-3', title: 'Fine' }, { id: 'k-4', title: 'x'.repeat(41) }, { id: 'k-5' }, { title: 'no id' },
    ]);
    expect(r.json()).toEqual({
      imported: 1, alreadyThere: 0,
      refused: [
        { clientId: '#4', reason: 'the item has no id it was kept under' },
        { clientId: 'k-4', reason: 'refused by import_probe_title_usable' },
        { clientId: 'k-5', reason: 'it has no title' },
      ],
    });
  });

  it("another organisation's items with the same kept ids land in its own rows", async () => {
    const r = await post('b', ORG_B, 'probe-notes', [{ id: 'k-1', title: 'Same id, other studio' }]);
    expect(r.json()).toEqual({ imported: 1, alreadyThere: 0, refused: [] });
    const [a] = await owner<{ title: string }[]>`select title from import_probe where org_id = ${ORG_A} and client_id = 'k-1'`;
    expect(a?.title).toBe('Lining swatches');
  });

  it('an unknown collection is 404; a project collection needs its production, read through RLS', async () => {
    expect((await post('a', ORG_A, 'nothing-here', [])).statusCode).toBe(404);
    const missing = await post('a', ORG_A, 'probe-project-notes', [{ id: 'p-1', title: 'x' }]);
    expect(missing.statusCode).toBe(400);
    const foreign = await post('b', ORG_B, 'probe-project-notes', [{ id: 'p-1', title: 'x' }], `?projectId=${projectA}`);
    expect(foreign.statusCode).toBe(404);
    const ok = await post('a', ORG_A, 'probe-project-notes', [{ id: 'p-1', title: 'Scene notes' }], `?projectId=${projectA}`);
    expect(ok.json()).toEqual({ imported: 1, alreadyThere: 0, refused: [] });
  });

  it('refuses a body that is not a list, and more than 500 items', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/imports/probe-notes', headers: headers('a', ORG_A), payload: { items: 'nope' } });
    expect(r.statusCode).toBe(400);
    const big = await post('a', ORG_A, 'probe-notes', Array.from({ length: 501 }, (_, i) => ({ id: `b-${i}`, title: 't' })));
    expect(big.statusCode).toBe(400);
    expect(big.json().error).toBe('send at most 500 items at a time; this was 501');
  });
});
