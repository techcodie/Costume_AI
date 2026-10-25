/**
 * THE SCENE COSTUME SHEET — one scene, printed from the same export as the
 * master sheet.
 *
 * Every scene and costume here is found BY ITS KEY (`data-scene`,
 * `data-costume`), never by position: a scene's slug repeats whenever a story
 * returns to a location, and a row index is a fact about how a list happened to
 * be sorted. Where a claim is "the same set", it is asserted as a count and then
 * as the set of keys, so the count cannot pass on the wrong rows.
 */
import postgres from 'postgres';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import {
  OWNER_URL, expectBreakdown, fixturePath, seedLooks, seedOrg, useSession,
} from './fixtures';
import { approx } from '../lib/money';
import type { BudgetResponse } from '../lib/api';
import type { BreakdownExport } from '../lib/breakdown-export';

/** Two garments every derived costume is described with. Anonymised. */
const ITEMS = [
  { item: 'overcoat', layer: 'outer', worn: true },
  { item: 'cotton shirt', layer: 'base', worn: true },
];

/** The rate card the priced tests run on — the same figures costume-record uses. */
async function setRates(orgId: string, projectId: string, userId: string): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, created_by
      )
      select ${orgId}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** A parsed script with every derived costume described. */
async function parsed(
  page: Page, context: BrowserContext, opts: { rates: boolean },
): Promise<{ scriptId: string }> {
  const org = await seedOrg('scene-sheet');
  await useSession(context, org);
  if (opts.rates) await setRates(org.orgId, org.projectId, org.userId);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);
  const { scriptId, count } = await seedLooks(page, org.orgId, ITEMS);
  expect(count, 'no costumes derived — the sheet would have nothing to print').toBeGreaterThan(0);
  return { scriptId };
}

/** The master sheet, waited for — every read below counts its rows. */
async function master(page: Page, scriptId: string): Promise<Locator> {
  await page.goto(`/breakdown/print?script=${scriptId}`);
  const rows = page.getByTestId('bd-row');
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  return rows;
}

/** The costume keys a master row prints, in no particular order. */
async function costumeKeysOf(row: Locator): Promise<string[]> {
  return row.getByTestId('bd-costume').evaluateAll(
    (els) => els.map((el) => el.getAttribute('data-costume') ?? ''),
  );
}

/** A master row with at least `min` costumes, by its scene key. */
async function sceneWithCostumes(rows: Locator, min: number): Promise<{ key: string; costumes: string[] }> {
  const total = await rows.count();
  expect(total, 'the master sheet has no rows').toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    const row = rows.nth(i);
    const costumes = await costumeKeysOf(row);
    if (costumes.length >= min) {
      const key = await row.getAttribute('data-scene');
      if (key !== null) return { key, costumes };
    }
  }
  throw new Error(`pdf-standard.pdf has no scene with ${String(min)}+ costumes — the claim needs one`);
}

function sheetUrl(scriptId: string, sceneKey: string): string {
  return `/breakdown/print/scene?script=${scriptId}&scene=${encodeURIComponent(sceneKey)}`;
}

async function openSheet(page: Page, scriptId: string, sceneKey: string): Promise<void> {
  await page.goto(sheetUrl(scriptId, sceneKey));
  await expect(page.getByTestId('scene-sheet-title')).toHaveAttribute('data-scene', sceneKey, { timeout: 30_000 });
}

test.describe('the scene costume sheet', () => {
  test('a scene\'s sheet prints exactly the costumes its master row prints', async ({ page, context }) => {
    const { scriptId } = await parsed(page, context, { rates: false });
    const rows = await master(page, scriptId);
    const scene = await sceneWithCostumes(rows, 1);

    /* Reached the way a reader reaches it: the master row's own link. */
    await page.locator(`[data-testid="bd-row"][data-scene="${scene.key}"]`)
      .getByTestId('bd-scene-sheet-link').click();
    await expect(page.getByTestId('scene-sheet-title')).toHaveAttribute('data-scene', scene.key, { timeout: 30_000 });

    const printed = page.getByTestId('scene-sheet-costume');
    await expect(printed).toHaveCount(scene.costumes.length);
    const keys = await printed.evaluateAll((els) => els.map((el) => el.getAttribute('data-costume') ?? ''));
    expect([...keys].sort()).toEqual([...scene.costumes].sort());
  });

  test('a costume continuing into a scene prints its garments in full there, and says where it began', async ({
    page, context,
  }) => {
    const { scriptId } = await parsed(page, context, { rates: false });
    const rows = await master(page, scriptId);
    const continuing = page.locator('[data-testid="bd-costume"]').filter({ has: page.getByTestId('bd-continues') });
    await expect(
      continuing.first(),
      'no costume continues across scenes in pdf-standard.pdf — the claim needs one',
    ).toBeVisible();
    const costumeKey = await continuing.first().getAttribute('data-costume');
    const sceneKey = await page.locator('[data-testid="bd-row"]')
      .filter({ has: page.locator(`[data-testid="bd-costume"][data-costume="${costumeKey ?? ''}"] [data-testid="bd-continues"]`) })
      .first().getAttribute('data-scene');
    expect(costumeKey, 'the continuing costume has no key').not.toBeNull();
    expect(sceneKey, 'the continuing row has no scene key').not.toBeNull();
    expect(await rows.count()).toBeGreaterThan(0);

    await openSheet(page, scriptId, sceneKey ?? '');
    const row = page.locator(`[data-testid="scene-sheet-costume"][data-costume="${costumeKey ?? ''}"]`);
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('scene-sheet-continues')).toBeVisible();
    await expect(row.getByTestId('bd-garment')).toHaveCount(ITEMS.length);
  });

  test('without a rate card there is no money on the sheet, and it says why', async ({ page, context }) => {
    const { scriptId } = await parsed(page, context, { rates: false });
    const scene = await sceneWithCostumes(await master(page, scriptId), 1);
    await openSheet(page, scriptId, scene.key);

    await expect(page.getByTestId('scene-sheet-no-estimate')).toBeVisible();
    await expect(page.getByTestId('scene-sheet-costume')).toHaveCount(scene.costumes.length);
    await expect(page.getByTestId('scene-sheet-estimate')).toHaveCount(0);
    await expect(page.getByTestId('scene-sheet-allocation')).toHaveCount(0);
  });

  test('with a rate card, each costume prints its whole-costume estimate and the scene its allocation, named as one', async ({
    page, context,
  }) => {
    const { scriptId } = await parsed(page, context, { rates: true });
    const scene = await sceneWithCostumes(await master(page, scriptId), 1);

    /* The figures the API itself computed — the sheet must print these, not its own. */
    const budget = await (await page.request.get(`/api/scripts/${scriptId}/budget`)).json() as BudgetResponse;
    if (budget.budget.status !== 'ok') throw new Error(`the seeded rate card did not price the script: ${budget.budget.reason}`);
    const exported = await (await page.request.get(`/api/scripts/${scriptId}/breakdown-export`)).json() as BreakdownExport;
    const sceneId = exported.scenes.find((s) => s.key === scene.key)?.id;
    expect(sceneId, 'the chosen scene is not in the export').toBeDefined();
    const allocation = budget.budget.perScene.find((p) => p.sceneKey === sceneId);

    await openSheet(page, scriptId, scene.key);
    await expect(page.getByTestId('scene-sheet-estimate')).toHaveCount(scene.costumes.length);
    for (const key of scene.costumes) {
      const estimate = budget.budget.costumes.find((c) => c.costumeId === key);
      expect(estimate, `the budget has no estimate for ${key}`).toBeDefined();
      const cell = page.locator(`[data-testid="scene-sheet-costume"][data-costume="${key}"]`)
        .getByTestId('scene-sheet-estimate');
      await expect(cell).toContainText(approx(estimate?.total ?? -1, budget.budget.currency));
      await expect(cell).toContainText('whole costume · worn in');
    }

    expect(allocation, 'the server allocated nothing to a scene with costed costumes').toBeDefined();
    const line = page.getByTestId('scene-sheet-allocation');
    await expect(line).toContainText(approx(allocation?.amount ?? -1, budget.budget.currency));
    await expect(line).toContainText('An allocation, not a cost incurred here.');
  });

  test('an assigned vendor prints beside its own costume and nobody else\'s', async ({ page, context }) => {
    const { scriptId } = await parsed(page, context, { rates: false });
    const scene = await sceneWithCostumes(await master(page, scriptId), 2);
    const [assigned, ...others] = scene.costumes;
    if (assigned === undefined) throw new Error('unreachable: the scene was chosen for 2+ costumes');

    const budget = await (await page.request.get(`/api/scripts/${scriptId}/budget`)).json() as BudgetResponse;
    const changeKey = budget.costumes.find((c) => c.id === assigned)?.changeKey;
    expect(changeKey, `the budget names no change for ${assigned}`).toBeDefined();

    const made = await page.request.post('/api/vendors', { data: { name: 'Northside Workshop' } });
    expect(made.status(), await made.text()).toBe(201);
    const vendorId = (await made.json() as { vendor: { id: string } }).vendor.id;
    const linked = await page.request.post(`/api/scripts/${scriptId}/vendor-assignments`, {
      data: { changeKey, vendorId, role: 'making' },
    });
    expect(linked.ok(), await linked.text()).toBe(true);

    await openSheet(page, scriptId, scene.key);
    const row = page.locator(`[data-testid="scene-sheet-costume"][data-costume="${assigned}"]`);
    await expect(row.getByTestId('scene-sheet-vendor')).toHaveText(/Northside Workshop\s*\(making\)/);
    expect(others.length, 'the other costumes are what make "nobody else\'s" a claim').toBeGreaterThan(0);
    for (const key of others) {
      const other = page.locator(`[data-testid="scene-sheet-costume"][data-costume="${key}"]`);
      await expect(other.getByTestId('scene-sheet-no-vendor')).toBeVisible();
      await expect(other.getByTestId('scene-sheet-vendor')).toHaveCount(0);
    }
  });

  test('a scene this script does not have is a panel that says so, never an empty sheet', async ({ page, context }) => {
    const { scriptId } = await parsed(page, context, { rates: false });
    const rows = await master(page, scriptId);
    const total = await rows.count();

    await page.goto(sheetUrl(scriptId, 'p:not-a-scene-of-this-script'));
    await expect(page.getByTestId('scene-sheet-missing')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('scene-sheet-table')).toHaveCount(0);
    /* And the way on: every scene, from the same export the master prints. */
    await expect(page.getByTestId('scene-sheet-index-link')).toHaveCount(total);
  });

  test('opened without a scene, it lists every scene to choose from', async ({ page, context }) => {
    const { scriptId } = await parsed(page, context, { rates: false });
    const rows = await master(page, scriptId);
    const keys = await rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-scene') ?? ''));
    expect(keys.length).toBeGreaterThan(0);

    await page.goto(`/breakdown/print/scene?script=${scriptId}`);
    const links = page.getByTestId('scene-sheet-index-link');
    await expect(links).toHaveCount(keys.length, { timeout: 30_000 });
    const listed = await links.evaluateAll((els) => els.map((el) => el.getAttribute('data-scene') ?? ''));
    expect([...listed].sort()).toEqual([...keys].sort());
  });

  test('every master row links to its own scene\'s sheet', async ({ page, context }) => {
    const { scriptId } = await parsed(page, context, { rates: false });
    const rows = await master(page, scriptId);
    const pairs = await rows.evaluateAll((els) => els.map((el) => ({
      key: el.getAttribute('data-scene') ?? '',
      href: el.querySelector('[data-testid="bd-scene-sheet-link"]')?.getAttribute('href') ?? '',
    })));
    expect(pairs.length).toBeGreaterThan(0);
    for (const { key, href } of pairs) {
      expect(href, `the row for ${key} links elsewhere`).toContain(`scene=${encodeURIComponent(key)}`);
    }
  });
});
