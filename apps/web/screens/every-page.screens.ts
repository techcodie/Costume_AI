/**
 * EVERY PAGE, AT 1440 AND 390 PIXELS, INTO docs/screens/ — and a report of what
 * each page said (report.json): its status, its console errors, whether it
 * scrolls sideways, what it cuts off at the right edge without scrolling, and
 * what text it squeezes into a column too narrow to read (tests/cut-off.ts).
 * Pictures are taken with reduced motion, as the app shows itself to anybody who
 * asks for it: nothing mid-animation, and nothing waiting to rise into view.
 * Not a test (see playwright.screens.config.ts).
 *
 * The routes are read from the app folder itself, so a page added later is
 * photographed without anybody listing it. A route with an id is opened on a
 * row this studio holds (a production, a character, a note…); where there is no
 * such row, on an id that is nobody's, and the picture shows the page's own
 * "not found". The studio is a fresh one with the corpus script parsed for real
 * and a few rows of today's pages: no sample data from anywhere else.
 */
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { cutOffAtRight, squeezedText } from '../tests/cut-off';
import { expectBreakdown, fixturePath, seedOrg, useSession } from '../tests/fixtures';
import { withOwner } from '../tests/moodboard-helpers';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env['SCREENS_DIR'] ?? path.join(HERE, '..', '..', '..', 'docs', 'screens');
const APP = path.join(HERE, '..', 'app');
const NOWHERE = '00000000-0000-4000-8000-000000000000';

/** Every page.tsx under app/, as its route pattern ("/projects/[id]/brief"); route groups dropped. */
function routes(dir = APP, prefix = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (!statSync(full).isDirectory()) continue;
    if (prefix === '' && name === 'api') continue;
    const seg = name.startsWith('(') && name.endsWith(')') ? '' : `/${name}`;
    out.push(...routes(full, `${prefix}${seg}`));
  }
  if (readdirSync(dir).includes('page.tsx')) out.push(prefix === '' ? '/' : prefix);
  return out;
}

test('every page, at 1440 and 390', async ({ page, context }) => {
  // Reduced motion: sections that rise into view as one scrolls (the About pages) are there at once, as the app
  // shows them to anybody who asks for less motion, and nothing is caught mid-animation. A full-page picture
  // never scrolls, so without it those pages are pictures of blank space.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const org = await seedOrg('screens');
  await useSession(context, org);
  // The corpus script, parsed for real: scenes, characters, the breakdown.
  await page.goto('/scene');
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  // A few rows for the pages of the hand-over, and the ids every [param] needs.
  const ids = await withOwner(async (sql) => {
    const one = async <T extends Record<string, unknown>>(q: Promise<T[]>): Promise<T | undefined> => (await q)[0];
    const character = await one(sql<{ id: string }[]>`select id from characters where org_id = ${org.orgId} order by scene_count desc, id limit 1`);
    const script = await one(sql<{ id: string }[]>`select id from scripts where org_id = ${org.orgId} limit 1`);
    const scene = await one(sql<{ fingerprint: string }[]>`select fingerprint from scenes where org_id = ${org.orgId} order by scene_index limit 1`);
    const ch = character?.id ?? NOWHERE;
    if (character !== undefined) {
      await sql`insert into character_identity (character_id, org_id, phone, updated_by) values (${ch}::uuid, ${org.orgId}, '+91 98200 11111', ${org.userId}::uuid) on conflict do nothing`;
    }
    await sql`insert into collection_plans (project_id, org_id, budget_minor, notes, updated_by)
      values (${org.projectId}::uuid, ${org.orgId}, 180000000, 'Wool, fur and one ember accent.', ${org.userId}::uuid) on conflict do nothing`;
    await sql`insert into collection_looks (org_id, project_id, character_id, scene, description, garments, cost_minor, status, position, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, ${character === undefined ? null : ch}::uuid, 'Sc 12', 'Officer greatcoat', 3, 8600000, 'sourcing', 0, ${org.userId}::uuid)`;
    const note = await one(sql<{ id: string }[]>`insert into notepad_notes (org_id, user_id, project_id, body, format)
      values (${org.orgId}, ${org.userId}::uuid, ${org.projectId}::uuid, ${'Fitting notes\nSecond fitting. Take in the waist 2 cm.\n  - press the hem'}, 'checklist') returning id`);
    const col = await one(sql<{ id: string }[]>`insert into merchandise_collections (org_id, project_id, name, created_by) values (${org.orgId}, ${org.projectId}::uuid, 'Launch', ${org.userId}::uuid) returning id`);
    const product = await one(sql<{ id: string }[]>`insert into merchandise_products (org_id, collection_id, product_type, name, created_by) values (${org.orgId}, ${col?.id ?? NOWHERE}::uuid, 'tshirt', 'Crew tee', ${org.userId}::uuid) returning id`);
    const design = await one(sql<{ id: string }[]>`insert into merchandise_designs (org_id, product_id, name, created_by) values (${org.orgId}, ${product?.id ?? NOWHERE}::uuid, 'Frost tee', ${org.userId}::uuid) returning id`);
    await sql`insert into merch_picks (org_id, user_id, design_id) values (${org.orgId}, ${org.userId}::uuid, ${design?.id ?? NOWHERE}::uuid)`;
    const vendor = await one(sql<{ id: string }[]>`insert into vendors (org_id, name, kind, city, created_by) values (${org.orgId}, 'Silk Route Fabrics', 'fabric', 'Surat', ${org.userId}::uuid) returning id`);
    await sql`insert into library_items (org_id, library, vendor_id, title, category, price_minor, currency, created_by)
      values (${org.orgId}, 'vendor_work', ${vendor?.id ?? NOWHERE}::uuid, 'Chanderi, ivory, a metre', 'Fabric', 45000, 'INR', ${org.userId}::uuid)`;
    return { character: ch, script: script?.id ?? NOWHERE, scene: scene === undefined ? NOWHERE : `p:${scene.fingerprint}`, note: note?.id ?? NOWHERE,
      collection: col?.id ?? NOWHERE, product: product?.id ?? NOWHERE, vendor: vendor?.id ?? NOWHERE };
  });

  /** What each [param] is opened on, by the route it is in; anything else is an id that is nobody's. */
  const fill = (route: string): string => route.replace(/\[([^\]]+)\]/g, (_, name: string) => {
    if (name === 'id' && route.startsWith('/projects')) return org.projectId;
    if (name === 'projectId') return org.projectId;
    if (name === 'id' && route.startsWith('/characters')) return ids.character;
    if (name === 'id' && route.startsWith('/notes')) return ids.note;
    if (name === 'id' && route.startsWith('/vendors')) return ids.vendor;
    if (name === 'scriptId') return ids.script;
    if (name === 'collectionId') return ids.collection;
    if (name === 'productId') return ids.product;
    if (name === 'key') return ids.scene;
    if (name === 'group') return 'my-space';
    if (name === 'slug') return 'design-mapping';
    if (name === 'subject') return 'garments';
    if (name === 'service') return 'design';
    if (name === 'doc') return 'terms';
    if (name === 'persona') return 'designer';
    if (name === 'token') return 'nobodys-token';
    if (name === 'sceneKey') return ids.scene;
    return NOWHERE;
  });

  // SCREENS_ONLY narrows the pass to some routes (comma-separated patterns, as listed in report.json).
  const only = (process.env['SCREENS_ONLY'] ?? '').split(',').map((r) => r.trim()).filter((r) => r !== '');
  const list = routes().sort().filter((r) => only.length === 0 || only.includes(r));
  const report: { route: string; url: string; width: number; file: string; status: number | null; framed: boolean; sideways: number; cutOff: string[]; squeezed: string[]; errors: string[]; problem: string | null }[] = [];
  // SCREENS_WIDTHS narrows the widths (default both): `SCREENS_WIDTHS=390` for a phone-only pass.
  const widths = (process.env['SCREENS_WIDTHS'] ?? '1440,390').split(',').map(Number).filter((w) => w > 0);
  // A picture's name is its route, readably: "/projects/[id]/brief" is projects-id-brief. Where two routes read the
  // same ("/tailor-requests/[id]" and "/tailor/requests/[id]"), the second keeps its slashes as "__", so neither
  // picture is drawn over the other. "/" is index.
  const names = new Map<string, string>();
  for (const route of list) {
    const plain = route === '/' ? 'index' : route.slice(1).replace(/[[\]]/g, '').replace(/\//g, '-');
    const taken = [...names.values()].includes(plain);
    names.set(route, taken ? route.slice(1).replace(/[[\]]/g, '').replace(/\//g, '__') : plain);
  }
  for (const width of widths) {
    mkdirSync(path.join(OUT, String(width)), { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const route of list) {
      const url = fill(route);
      const name = names.get(route) ?? route;
      const errors: string[] = [];
      const onConsole = (m: { type(): string; text(): string }): void => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); };
      page.on('console', onConsole);
      let status: number | null = null;
      let problem: string | null = null;
      try {
        const r = await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
        status = r?.status() ?? null;
      } catch (e) {
        problem = `did not load: ${String(e).slice(0, 200)}`;
      }
      // Ready as the suite means it where the frame is drawn; a page without it (print, sign-in) is given its load.
      // The frame's <main> is in the server's HTML, so a loaded page without one is not framed: no need to wait 12s to learn it.
      let framed = (await page.locator('main#main').count()) > 0;
      try {
        if (!framed) throw new Error('no frame');
        await expect(page.locator('main#main[data-page-hydrated="true"]')).toBeVisible({ timeout: 12_000 });
        await expect(page.getByTestId('page-loading')).toHaveCount(0, { timeout: 12_000 });
      } catch {
        framed = false;
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
      }
      // At a desktop width the side menu settles to its full width before the picture (it animates in).
      if (width === 1440 && framed) {
        await page.waitForFunction(() => {
          const s = document.querySelector('[data-testid="sidebar"]');
          return s === null || s.getBoundingClientRect().width >= 200;
        }, undefined, { timeout: 8_000 }).catch(() => undefined);
      }
      await page.waitForTimeout(300);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      // What is cut off at the right edge without scrolling the page (tests/cut-off.ts): the first eight.
      // A measurement that could not be taken says so: an empty list here means "looked, and found none".
      const unmeasured = (e: unknown): string[] => [`not measured: ${String(e).slice(0, 120)}`];
      const cutOff = (await cutOffAtRight(page).catch(unmeasured)).slice(0, 8);
      // And what it squeezes into a column too narrow to read (the same file): the first eight.
      const squeezed = (await squeezedText(page).catch(unmeasured)).slice(0, 8);
      const text = await page.locator('body').innerText().catch(() => '');
      if (/Internal Server Error|Application error|Unhandled Runtime Error/.test(text)) problem = 'the page shows an error';
      const file = path.join(String(width), `${name}.png`);
      await page.screenshot({ path: path.join(OUT, file), fullPage: true, animations: 'disabled' }).catch((e: unknown) => { problem = `no picture: ${String(e).slice(0, 120)}`; });
      page.off('console', onConsole);
      report.push({ route, url, width, file, status, framed, sideways, cutOff, squeezed, errors, problem });
    }
  }
  // A narrowed pass writes its own report beside the full one rather than over it.
  writeFileSync(path.join(OUT, only.length === 0 && widths.length === 2 ? 'report.json' : 'report-partial.json'), `${JSON.stringify(report, null, 1)}\n`);
  // Nothing is asserted: this is a record to read, written whole even when pages are wrong.
  expect(report.length).toBe(list.length * widths.length);
});
