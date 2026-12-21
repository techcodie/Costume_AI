/**
 * ══ THE PICTURE TOUR: EVERY PAGE ON BIG DATA, PHOTOGRAPHED FOR A PERSON TO LOOK AT, WITH AN AXE READ BESIDE IT ══
 *
 * The no-break sweep (no-break-sweep.spec.ts) MEASURES: it fails on overflow, cut-off and clipped text, and it can
 * pass a page that is ugly, crowded or confusing. Nothing measures that, so this takes the pictures a person (or a
 * reviewer reading images) needs to judge it: the same big-data org, the same plan of pages per role, at a laptop
 * (1440×900) and a phone (390×844). docs/checks.md G11 asked for exactly this.
 *
 * Beside each laptop picture it runs axe (the accessibility engine Chrome's Lighthouse uses) and keeps every
 * serious or critical violation. Those are REPORTED, not failed: this is a tour for review, and its findings are
 * worked through by hand. What it does assert is that it photographed every page it planned, so a run that
 * opened nothing cannot pass as "no pictures to look at".
 *
 *   TOUR_OUT=<new folder> [TOUR_ROLES=designer,student] pnpm exec playwright test -c playwright.tour.config.ts
 *
 * TOUR_OUT is required and must be a folder outside test-results (which the next run empties). Each role gets a
 * folder of `<page>-<width>.png`, an `index.jsonl` (one line per picture: url, width, file, the page's height) and
 * `axe.jsonl` (one line per violation).
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { seedBigData, type BigData } from '../tests/big-data-seed';
import { deskFor } from '../tests/desk-session';
import { useSession } from '../tests/fixtures';
import { ROLES, planFor, type Role } from '../tests/no-break-plan';

const OUT = process.env.TOUR_OUT ?? '';
const WANTED = (process.env.TOUR_ROLES ?? 'designer,student,production-own,director,platform-admin,tailor,freelancer')
  .split(',').map((s) => s.trim()).filter((s) => s !== '');
const SIZES: readonly { width: number; height: number }[] = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
/** A picture taller than this many screens is cut there: the top of a page is what a person judges first. */
const SCREENS = 4;

test.describe.configure({ mode: 'serial' });

let big: BigData | null = null;

test.beforeAll(async ({ browser }) => {
  if (OUT === '') throw new Error('TOUR_OUT is not set: name a new folder outside test-results for the pictures');
  if (OUT.includes('test-results')) throw new Error(`TOUR_OUT is inside test-results (${OUT}): the next run would delete the pictures`);
  test.setTimeout(15 * 60_000);
  big = await seedBigData(browser);
});

async function contextFor(browser: Browser, role: Role, data: BigData): Promise<BrowserContext> {
  if (role.kind === 'visitor') return browser.newContext({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' });
  if (role.kind === 'desk') {
    const desk = await deskFor(browser, { org: data.owner, vendorId: data.workshop.vendorId, vendorName: data.workshop.vendorName });
    await desk.shop.close();
    return desk.shopContext;
  }
  const who = data.accounts[role.name];
  if (who === undefined) throw new Error(`no account was seeded for the role "${role.name}"`);
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await useSession(context, who);
  return context;
}

/** Waits with auto-retrying expects only (the repo's rule for async content), then lets late images land. */
async function settle(page: Page): Promise<void> {
  await expect(page.getByTestId('page-loading')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('main#main[data-page-hydrated="false"]')).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => page.locator('main').count(), { timeout: 15_000 }).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
}

function fileFor(url: string, width: number): string {
  const slug = url.replace(/^\//, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 90) || 'home';
  return `${slug}-${width}.png`;
}

for (const name of WANTED) {
  test(`picture tour: ${name}`, async ({ browser }) => {
    if (big === null) throw new Error('the big-data seed did not run (see beforeAll)');
    const data = big;
    const role = ROLES.find((r) => r.name === name);
    if (role === undefined) throw new Error(`TOUR_ROLES names "${name}", which no-break-plan.ts ROLES does not have`);
    const mine = planFor(data.slots).roles.find((r) => r.role.name === name);
    if (mine === undefined) throw new Error(`the plan has no role named "${name}"`);
    expect(mine.urls.length, `${name} has nothing to open`).toBeGreaterThan(0);
    test.setTimeout(mine.urls.length * SIZES.length * 45_000 + 5 * 60_000);

    const dir = path.join(OUT, name);
    mkdirSync(dir, { recursive: true });
    const context = await contextFor(browser, role, data);
    let taken = 0;
    let axeViolations = 0;
    try {
      for (const url of mine.urls) {
        for (const size of SIZES) {
          const page = await context.newPage();
          try {
            await page.setViewportSize(size);
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
            await settle(page).catch((e: unknown) => {
              appendFileSync(path.join(dir, 'index.jsonl'), `${JSON.stringify({ url, width: size.width, note: `did not settle: ${String(e).split('\n')[0] ?? ''}` })}\n`);
            });
            const height = await page.evaluate(() => document.documentElement.scrollHeight);
            const file = fileFor(url, size.width);
            await page.screenshot({
              path: path.join(dir, file), animations: 'disabled', fullPage: true,
              clip: { x: 0, y: 0, width: size.width, height: Math.min(height, size.height * SCREENS) },
            });
            taken += 1;
            appendFileSync(path.join(dir, 'index.jsonl'), `${JSON.stringify({ url, width: size.width, file, height })}\n`);
            if (size.width === 1440) {
              const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
              for (const v of axe.violations) {
                if (v.impact !== 'serious' && v.impact !== 'critical') continue;
                axeViolations += 1;
                appendFileSync(path.join(dir, 'axe.jsonl'), `${JSON.stringify({
                  url, id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
                  targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
                  // For contrast, every node with axe's own measurement (fgColor, bgColor, contrastRatio, fontSize),
                  // so a fix can be made from the numbers rather than from guessing which background a rule sits on.
                  ...(v.id === 'color-contrast' ? { contrast: v.nodes.map((n) => ({ t: n.target.join(' '), d: n.any[0]?.data as unknown })) } : {}),
                })}\n`);
              }
            }
          } catch (e) {
            appendFileSync(path.join(dir, 'index.jsonl'), `${JSON.stringify({ url, width: size.width, note: `no picture: ${String(e).split('\n')[0] ?? ''}` })}\n`);
          } finally {
            await page.close();
          }
        }
      }
    } finally {
      await context.close();
    }
    process.stdout.write(`\n  tour ${name}: ${taken} pictures of ${mine.urls.length * SIZES.length} planned, ${axeViolations} serious/critical axe violations -> ${dir}\n`);
    // Non-vacuity: every planned picture was taken. A page that could not be photographed is in index.jsonl.
    expect(taken, `${name}: pictures taken, of those planned (index.jsonl says why any is missing)`).toBe(mine.urls.length * SIZES.length);
  });
}
