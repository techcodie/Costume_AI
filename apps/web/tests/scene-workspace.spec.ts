/**
 * SIR'S SCENES SCREEN (10 December 2026): the selected scene's workspace.
 *
 * Select a scene, and its workspace shows each person on camera who speaks
 * there with the costume they wear HERE — by span id, never by position — the
 * money each carries with the rule that put it there, the scene's intelligence
 * tiles with the rules its risk is counted by, and the checks with their rules.
 *
 * Every expectation is read from the API this page reads (the breakdown
 * export, the budget plan), never from a constant: the fixture decides which
 * scene and which people, and the page must agree with the data about them.
 *
 * The second test is the big-data look: the 117-scene, 25-speaker synthetic
 * feature, photographed at 1440, 1024 and 390 into SS_SCENES_SHOTS (or this
 * test's own output folder when that is not set — said in the log, never
 * skipped).
 */
import path from 'node:path';

import { cueIdentity } from '@costume/screenplay-parser/speech';
import { expect, test, type Page } from '@playwright/test';

import { CHECK_RULES } from '../lib/scene-checks';
import { SHARE_RULE } from '../lib/scene-workspace';
import {
  CORPUS, RECORD_ITEMS, expectBreakdown, fixturePath, pageReady, seedLooks, seedOrg, setPalette, useSession,
} from './fixtures';

interface Costume { key: string; character: string; ordinal: number; ofTotal: number; isFirstScene: boolean; sceneCount: number }
interface ExportScene { id: string; cast: { name: string }[]; costumes: Costume[]; storyDay: { index: number } | null }
interface PlanCostume { costumeId: string; changeKey: string; character: string }

/** The roster key a page keys a person on — the parser's own cue identity, not a copy of it. */
const who = (cue: string): string => cueIdentity(cue) ?? cue;

const inr = (minor: number): string => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(minor / 100);

async function readJson<T>(page: Page, url: string): Promise<T> {
  const r = await page.request.get(url);
  expect(r.status(), `${url}: ${await r.text()}`).toBe(200);
  return await r.json() as T;
}

/** The costumes worn ON CAMERA in a scene, one per person: a voice wears nothing. */
function onCamera(scene: ExportScene): Costume[] {
  const seen = new Set(scene.cast.map((c) => who(c.name)));
  const out = new Map<string, Costume>();
  for (const c of scene.costumes) if (seen.has(who(c.character)) && !out.has(who(c.character))) out.set(who(c.character), c);
  return [...out.values()];
}

test('a selected scene: each speaking character\'s costume by span id, its money by a stated rule, its intelligence and its checks', async ({ page, context }) => {
  test.setTimeout(240_000);
  const org = await seedOrg('ss-workspace');
  await useSession(context, org);
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  // Garments for every costume, and a palette: the workspace has things to show.
  const { scriptId } = await seedLooks(page, org.orgId, RECORD_ITEMS);
  await setPalette(page);

  // The scene: two or more people on camera, one of whom is still in a costume begun earlier.
  const exported = await readJson<{ scenes: ExportScene[] }>(page, `/api/scripts/${scriptId}/breakdown-export`);
  const target = exported.scenes.find((s) => onCamera(s).length >= 2 && onCamera(s).some((c) => !c.isFirstScene));
  expect(target, 'pdf-standard has a scene with two people on camera, one continuing a costume').toBeDefined();
  if (target === undefined) return;
  const worn = onCamera(target);
  const continuing = worn.find((c) => !c.isFirstScene);
  const priced = worn.find((c) => c !== continuing) ?? worn[0];
  if (continuing === undefined || priced === undefined) throw new Error('the scene was chosen for these');

  // ₹1,000 planned on ONE costume worn here, by its change key; nothing on the others.
  expect((await page.request.put(`/api/scripts/${scriptId}/budget-plan`, { data: { currency: 'INR' } })).status()).toBe(200);
  const plan = await readJson<{ costumes: PlanCostume[] }>(page, `/api/scripts/${scriptId}/budget-plan`);
  const changeKey = plan.costumes.find((c) => c.costumeId === priced.key)?.changeKey ?? '';
  expect(changeKey, 'the priced costume is in the plan, by span id').not.toBe('');
  const line = await page.request.post(`/api/scripts/${scriptId}/budget-lines`, {
    data: { changeKey, category: 'material', description: 'Cotton', quantity: 2, unit: 'm', unitRateMinor: 50_000 },
  });
  expect(line.status(), await line.text()).toBe(201);

  await page.goto(`/scene?script=${scriptId}&scene=${target.id}`);
  await pageReady(page);
  const ws = page.getByTestId('scene-workspace');
  await expect(ws).toHaveAttribute('data-scene-id', target.id);

  // ── THE CAROUSEL: one chip and one slide per person on camera, each slide the costume by span id ──
  const carousel = page.getByTestId('ws-carousel');
  await expect(carousel).toHaveAttribute('data-count', String(worn.length));
  await expect(page.getByTestId('ws-who')).toHaveCount(worn.length);
  await expect(page.getByTestId('ws-slide-count')).toHaveText(`1 of ${worn.length}`);
  for (const c of worn) {
    await page.locator(`[data-testid="ws-who"][data-character="${who(c.character)}"]`).click();
    const slide = page.getByTestId('ws-slide');
    await expect(slide).toHaveCount(1);
    await expect(slide).toHaveAttribute('data-costume', c.key);
    await expect(page.getByTestId('ws-slide-costume')).toContainText(`· costume ${c.ordinal} of ${c.ofTotal}`);
    // The seeded garments, said to be a model's.
    await expect(slide.getByTestId('ws-garment')).toHaveCount(RECORD_ITEMS.length);
    await expect(slide.getByTestId('ws-model-garments')).toContainText('garments named by a language model');
    const money = slide.getByTestId('ws-slide-money');
    if (c.key === priced.key) {
      await expect(money).toHaveAttribute('data-kind', 'planned');
      await expect(money).toContainText(`${inr(100_000)} planned, from 1 budget plan line`);
      await expect(money).toContainText(`${inr(Math.floor(100_000 / c.sceneCount))} in this scene — ${SHARE_RULE} (${c.sceneCount}).`);
    } else {
      await expect(money).toHaveAttribute('data-kind', 'unpriced');
      await expect(money).toContainText('Not priced yet');
    }
  }
  // The arrows move to another person, and the slide is always the costume of the person whose chip is pressed.
  const first = worn[0]?.character ?? '';
  await page.locator(`[data-testid="ws-who"][data-character="${who(first)}"]`).click();
  await page.getByTestId('ws-slide-next').click();
  const pressed = page.locator('[data-testid="ws-who"][aria-pressed="true"]');
  await expect(pressed).toHaveCount(1);
  await expect(pressed).not.toHaveAttribute('data-character', who(first));
  const nowKey = await pressed.getAttribute('data-character');
  await expect(page.getByTestId('ws-slide')).toHaveAttribute('data-costume', worn.find((c) => who(c.character) === nowKey)?.key ?? 'none');

  // ── MONEY: the scene's share is "at least", because one costume here has no figure ──
  await expect(page.getByTestId('ws-tile-share')).toContainText(`≥ ${inr(Math.floor(100_000 / priced.sceneCount))}`);
  await expect(page.getByTestId('ws-share-rule')).toContainText(`Each costume's figure ${SHARE_RULE}.`);
  await expect(page.getByTestId('ws-share-rule')).toContainText('not priced, so this can only grow');

  // ── SCENE INTELLIGENCE ──
  await page.locator('[data-testid="ws-tab"][data-tab="intel"]').click();
  await expect(page.getByTestId('ws-intel-cast')).toContainText(`${worn.length} on camera`);
  // Nothing has asked a model about this scene: not analysed, which is not "declined".
  await expect(page.getByTestId('ws-intel-mood')).toHaveAttribute('data-mood', 'none');
  await expect(page.getByTestId('ws-intel-mood')).toContainText('not analysed yet');
  await expect(page.getByTestId('ws-intel-day')).toContainText(target.storyDay === null ? 'no day fixed' : `Day ${target.storyDay.index}`);
  // The risk is a count of named rules, and each hit is printed under its rule.
  await expect(page.getByTestId('ws-risk-rule')).toHaveCount(2);
  const hits = await page.getByTestId('ws-risk-hit').count();
  await expect(page.getByTestId('ws-intel-risk')).toHaveAttribute('data-score', String(hits));
  await expect(page.getByTestId('ws-palette')).toContainText('navy');
  await expect(page.getByTestId('ws-palette')).toContainText("The whole production's colours, not this scene's.");

  // ── CHECKS: each finding names its rule, and the unpriced costume is found by span id ──
  const checks = page.getByTestId('scene-checks');
  await expect(checks).toContainText('nothing here was written by a model');
  await expect(page.getByTestId('check-count')).toHaveCount(Object.keys(CHECK_RULES).length);
  const unpriced = worn.filter((c) => c.key !== priced.key);
  for (const c of unpriced) {
    const found = page.locator(`[data-testid="check"][data-rule="not-priced"][data-costume="${c.key}"]`);
    await expect(found).toHaveCount(1);
    await expect(found.getByTestId('check-rule')).toHaveText(`Rule: ${CHECK_RULES['not-priced'].rule}`);
  }
  await expect(page.locator(`[data-testid="check"][data-rule="not-priced"][data-costume="${priced.key}"]`)).toHaveCount(0);
  // The seeded looks carry an overcoat, so no night exterior here lacks an outer layer.
  await expect(page.locator('[data-testid="check"][data-rule="night-exterior-no-outer-layer"]')).toHaveCount(0);

  // ── THE BUDGET OVERVIEW, under the scene: the one priced costume, the rest counted ──
  const overview = page.getByTestId('sstudio-budget');
  await expect(overview).toHaveAttribute('data-script', scriptId);
  await page.locator('[data-testid="bo-mode"][data-mode="costumes"]').click();
  await expect(page.getByTestId('bo-slice')).toHaveCount(1);
  await expect(page.locator(`[data-testid="bo-slice"][data-key="${priced.key}"]`)).toContainText(inr(100_000));
  await expect(page.getByTestId('bo-total')).toHaveText(`≥ ${inr(100_000)}`);
  await page.locator('[data-testid="bo-mode"][data-mode="scenes"]').click();
  await expect(page.getByTestId('bo-note')).toContainText(SHARE_RULE);

  // ── A NEW COSTUME FROM HERE, and back: the split and the join land on the costume by span id ──
  await page.locator('[data-testid="ws-tab"][data-tab="brief"]').click();
  await page.locator(`[data-testid="ws-who"][data-character="${who(continuing.character)}"]`).click();
  await expect(page.getByTestId('ws-slide')).toHaveAttribute('data-costume', continuing.key);
  await page.getByTestId('ws-new-costume').click();
  await expect(page.getByTestId('ws-slide')).not.toHaveAttribute('data-costume', continuing.key, { timeout: 15_000 });
  await expect(page.getByTestId('ws-slide-costume')).toContainText(`· costume ${continuing.ordinal + 1} of ${continuing.ofTotal + 1}`);
  await expect(page.getByTestId('ws-use-costume')).toHaveText(`Use costume ${continuing.ordinal} here`);
  await page.getByTestId('ws-use-costume').click();
  await expect(page.getByTestId('ws-slide')).toHaveAttribute('data-costume', continuing.key, { timeout: 15_000 });

  // ── APPROVE, beside Prev and Next; and the second view, "Full script & breakdown" ──
  await page.getByTestId('ws-approve').click();
  await expect(page.getByTestId('ws-approved')).toBeVisible();
  await page.getByTestId('ws-open-script').click();
  await expect(page).toHaveURL(/view=script/);
  await expect(page.getByTestId('scene-panel')).toHaveAttribute('data-scene-id', target.id);
  await expect(page.getByTestId('scene-workspace')).toHaveCount(0);
  await page.getByTestId('ws-back').click();
  await expect(ws).toHaveAttribute('data-scene-id', target.id);
  await expect(page).not.toHaveURL(/view=script/);

  // Prev and Next move by scene id, in the script's order.
  const at = exported.scenes.findIndex((s) => s.id === target.id);
  const next = exported.scenes[at + 1];
  if (next !== undefined) {
    await page.getByTestId('ws-next').click();
    await expect(ws).toHaveAttribute('data-scene-id', next.id);
  }
});

test('the 117-scene feature: the Scenes screen at 1440, 1024 and 390, photographed for a look against sir\'s', async ({ page, context }, testInfo) => {
  test.setTimeout(300_000);
  const org = await seedOrg('ss-workspace-big');
  await useSession(context, org);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  const script = path.join(CORPUS, '..', 'synthetic', 't-feature-120-pages', 'script.fdx');
  await page.setInputFiles('[data-testid="file-input"]', script);
  await expectBreakdown(page, 120_000);
  await expect(page.getByTestId('scene-count')).toHaveText('117 scenes', { timeout: 60_000 });

  const { scriptId } = await seedLooks(page, org.orgId, RECORD_ITEMS);
  await setPalette(page);
  expect((await page.request.put(`/api/scripts/${scriptId}/budget-plan`, { data: { currency: 'INR' } })).status()).toBe(200);
  const plan = await readJson<{ costumes: PlanCostume[] }>(page, `/api/scripts/${scriptId}/budget-plan`);
  // A figure on every third costume, so the chart has slices, "Others" and unpriced costumes at once.
  for (const [i, c] of plan.costumes.entries()) {
    if (i % 3 !== 0) continue;
    const r = await page.request.post(`/api/scripts/${scriptId}/budget-lines`, {
      data: { changeKey: c.changeKey, category: 'material', description: 'Cloth', quantity: 1 + (i % 4), unit: 'm', unitRateMinor: 40_000 },
    });
    expect(r.status(), await r.text()).toBe(201);
  }

  // The busiest scene: the most people on camera — the carousel at its fullest.
  const exported = await readJson<{ scenes: ExportScene[] }>(page, `/api/scripts/${scriptId}/breakdown-export`);
  expect(exported.scenes.length).toBeGreaterThan(0);
  const busiest = [...exported.scenes].sort((a, b) => onCamera(b).length - onCamera(a).length)[0];
  if (busiest === undefined) throw new Error('no scene');

  const dir = process.env['SS_SCENES_SHOTS'] ?? testInfo.outputPath('shots');
  console.log(`scene workspace shots: ${dir}${process.env['SS_SCENES_SHOTS'] === undefined ? ' (SS_SCENES_SHOTS not set: this test\'s own folder)' : ''}`);
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    await page.goto(`/scene?script=${scriptId}&scene=${busiest.id}`);
    await pageReady(page);
    await expect(page.getByTestId('scene-workspace')).toHaveAttribute('data-scene-id', busiest.id);
    await expect(page.getByTestId('ws-carousel')).toHaveAttribute('data-count', String(onCamera(busiest).length));
    await expect(page.getByTestId('ws-slide-money')).not.toHaveAttribute('data-kind', 'loading');
    await expect(page.getByTestId('bo-chart').getByTestId('bo-total')).toBeVisible();
    await expect(page.getByTestId('check-count').first()).not.toHaveText(/…/);
    // Nothing on the page runs sideways, at any width.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on /scene at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(dir, `scenes-${width}-full.png`), fullPage: true });
    await page.getByTestId('scene-workspace').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(dir, `scenes-${width}-workspace.png`) });
    await page.locator('[data-testid="ws-tab"][data-tab="intel"]').click();
    await page.screenshot({ path: path.join(dir, `scenes-${width}-intel.png`) });
  }
});
