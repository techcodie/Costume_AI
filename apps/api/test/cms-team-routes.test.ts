/**
 * EVERY CMS ROUTE IS BEHIND A SECTION (0209's gate, 0225's routes).
 *
 * A team member reaches an admin route only if a section of theirs lists it,
 * and the list fails closed. So a page built without listing its routes is a
 * page no team member can use, and nothing errors until one tries. Pinned:
 *
 *   - every `/v1/admin/cms/<root>` route the API registers is listed under
 *     some section, except the three that are deliberately not: who you are
 *     and the sidebar's figures (every page shows both, the gate opens them
 *     for everyone) and Team management (the super admin's alone);
 *   - sir's 14 December Site and Marketing pages open for a member with the
 *     section, and stay shut for one without it. The Page designer opens from
 *     Menus and pages and from Content pages, so either section reaches it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const REFUSED = { error: 'This section is not part of your access.' };
/** Not listed on purpose: every page reads the first two, and the third is the super admin's alone. */
const UNLISTED = new Set(['cms/me', 'cms/counts', 'cms/team']);

let app: FastifyInstance;
let owner: postgres.Sql;
let boss = '';
const members = new Map<string, string>();

const as = (id: string, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: id })}`, 'x-org-id': HOME },
});

const PROFILE = {
  roleTitle: 'Site editor', mobile: '9000011301', kyc: 'pending', pan: '', aadhaar: '', line1: '', line2: '', city: '', state: '', pin: '',
  stay: '', altPhone: '', emergencyName: '', emergencyPhone: '', days: ['Mon'], from: '10:00', to: '18:00', brk: '', mode: 'Remote',
  place: 'Remote', salary: 20000, payday: '1st',
};

/** A team member with exactly these sections: invited by the super admin, then their account made from the invitation. */
async function member(name: string, sections: string[]): Promise<string> {
  const email = `${name}@routes.test`;
  const r = await as(boss, 'POST', '/v1/admin/cms/team', { email, name, profile: { ...PROFILE, sections } });
  expect([r.statusCode, (r.json() as { result?: string }).result], r.body).toEqual([201, 'invited']);
  const [u] = await owner<{ id: string; role: string | null }[]>`
    insert into users (email, display_name) values (${email}, ${name}) returning id, admin_role as role`;
  expect(u?.role).toBe('team');
  const id = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${id}, 'viewer')`;
  members.set(name, id);
  return id;
}

/** Every admin route root the API source registers: `cms/<first segment>`, or the first segment outside cms. */
function registeredCmsRoots(): string[] {
  const src = fileURLToPath(new URL('../src', import.meta.url));
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const f of readdirSync(dir)) {
      const p = path.join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.ts')) files.push(p);
    }
  };
  walk(src);
  const roots = new Set<string>();
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(/app\.(?:get|post|put|patch|delete)\(\s*'\/v1\/admin\/cms\/([a-z][a-z0-9-]*)/g)) {
      roots.add(`cms/${m[1] ?? ''}`);
    }
  }
  return [...roots].sort();
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  const [b] = await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values ('boss@routes.test', 'Boss', true) returning id`;
  boss = b?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${boss}, 'owner')`;
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('every CMS route is behind a section', () => {
  it('the API registers no CMS route that no section lists', async () => {
    const roots = registeredCmsRoots();
    // Not vacuous: the CMS has dozens of route roots. An empty scan would pass the check below having read nothing.
    expect(roots.length).toBeGreaterThan(50);
    const listed = new Set((await owner<{ route: string }[]>`select distinct route from cms_section_routes`).map((r) => r.route));
    const unreachable = roots.filter((r) => !listed.has(r) && !UNLISTED.has(r));
    expect(unreachable).toEqual([]);
    // And each deliberate exception still exists, so the list above cannot hide a renamed route.
    for (const r of UNLISTED) expect(roots).toContain(r);
  });
});

describe('sir’s 14 December Site and Marketing pages, for a team member', () => {
  it('Content pages opens its list, the designer and its pictures; without the section, none of them', async () => {
    const id = await member('pages', ['cpages']);
    expect((await as(id, 'GET', '/v1/admin/cms/content-pages')).statusCode).toBe(200);
    // A page that does not exist: let through, the route itself says so; refused, the gate says so.
    const d = await as(id, 'GET', '/v1/admin/cms/page-designer/00000000-0000-4000-8000-000000000000');
    expect(d.json()).not.toEqual(REFUSED);
    const img = await as(id, 'POST', '/v1/admin/cms/images', {});
    expect(img.json()).not.toEqual(REFUSED);
    const other = await member('other', ['orders']);
    for (const url of ['/v1/admin/cms/content-pages', '/v1/admin/cms/page-designer/00000000-0000-4000-8000-000000000000', '/v1/admin/cms/live/pages']) {
      const r = await as(other, 'GET', url);
      expect([url, r.statusCode, r.json()]).toEqual([url, 403, REFUSED]);
    }
  });

  it('Menus and pages opens the designer, and not the Content pages list', async () => {
    const id = await member('menus', ['menus']);
    const d = await as(id, 'GET', '/v1/admin/cms/page-designer/00000000-0000-4000-8000-000000000000');
    expect(d.json()).not.toEqual(REFUSED);
    const r = await as(id, 'GET', '/v1/admin/cms/content-pages');
    expect([r.statusCode, r.json()]).toEqual([403, REFUSED]);
  });

  it('Live editing opens its sitemap', async () => {
    const id = await member('live', ['live']);
    expect((await as(id, 'GET', '/v1/admin/cms/live/pages')).statusCode).toBe(200);
  });

  it('the picture upload opens for the pages that upload, and stays shut for one that does not', async () => {
    for (const s of ['pcards', 'mkwa', 'mkdesign']) {
      const id = await member(`up${s}`, [s]);
      const r = await as(id, 'POST', '/v1/admin/cms/images', {});
      expect([s, r.json()]).not.toEqual([s, REFUSED]);
    }
    const id = await member('overview', ['mkov']);
    const r = await as(id, 'POST', '/v1/admin/cms/images', {});
    expect([r.statusCode, r.json()]).toEqual([403, REFUSED]);
  });
});
