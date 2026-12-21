/**
 * ══ EVERY PAGE SAYS ITS NAME ONCE AT ITS TOP ══
 *
 * The client, 20 December 2026: "when we open a page, one thing is repeated 4 times and takes up the whole top of the
 * page". Measured on the live site, the mood boards' top read "Mood board" (breadcrumb), "Moodboards" (head line),
 * "Boards" (a tab row), "Moodboard Studio" (a heading) and "Boards" (a second tab row), and the content began a
 * third of the way down the screen. The costume page read "Costume Workspace" in its breadcrumb and again in its head.
 *
 * This opens every page the designer reaches that needs no record of its own (tests/no-break-plan.ts, the print
 * sheets left out: they have no top) at 1440×900, reads its top (tests/page-tops-read.ts), and fails on any name
 * said in two places there (lib/page-names.ts `repeatedNames`, unit-tested in unit/page-names.test.ts, which says
 * what counts as the same name and what deliberately does not).
 *
 * ── A READ BEFORE THE PAGE HAS DRAWN WOULD PASS ──
 *
 * A heading drawn after its fetch is exactly what a too-early read misses, and a missed heading is a missed repeat:
 * the guard would go green having looked at less. So each page is settled with auto-retrying waits first (no
 * skeleton, hydrated, nothing busy), its title is waited for where it has one, and the top is then read until two
 * reads agree. A page that cannot be read is a finding, never a pass, and the run says how many pages it read and
 * how many had a title, so a run that read nothing cannot look like a run that found nothing.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

import { repeatedNames, type PageTop, type Repeat } from '../lib/page-names';
import { seedBoard } from './moodboard-helpers';
import { seedOrg, seedWarnedScript, useSession, type Seeded } from './fixtures';
import { planFor } from './no-break-plan';
import { BUSY_TEXT } from './no-break-verdict';
import { readTop, type TopRead } from './page-tops-read';

/** The print sheets are meant for paper and have no top. */
const onScreen = (u: string): boolean => !/\/print(\/|$|\?)/.test(u);

/** The designer's pages that need no seeded record. */
const PAGES: readonly string[] = (planFor({}).roles.find((r) => r.role.name === 'designer')?.urls ?? []).filter(onScreen);

/** One test per group of pages, so a red run names its pages and a slow page does not time out the rest. */
const GROUP = 20;
const groups: string[][] = [];
for (let i = 0; i < PAGES.length; i += GROUP) groups.push(PAGES.slice(i, i + GROUP));
/**
 * HANDED OVER, NOT EXCUSED: a repeat whose fix is in a file this change may not touch. Scene Studio is being rebuilt
 * by its own owners (20 December 2026); its page draws its own head and passes the shell no `named`, so the shell
 * cannot know its name, and the breadcrumb's "Scene Studio" sits over its "Scene Studio …" heading. The fix is one
 * prop on app/scene/page.tsx's PageShell: `named="Scene Studio"`. Each entry is the exact repeat expected; the run
 * prints it every time, and FAILS when it is no longer there, so the entry cannot outlive the fix.
 */
const HANDED_OVER: Readonly<Record<string, string>> = {};

/** The share of a group's pages that must name themselves in an <h1>: see the run's per-group line. */
const TITLED_SHARE = 0.8;

let org: Seeded | null = null;
let scriptId = '';

test.beforeAll(async () => {
  // A production with a script and a board, so the pages draw their content and not only their empty states.
  org = await seedOrg('page-tops');
  scriptId = (await seedWarnedScript(org)).scriptId;
  await seedBoard(org, 'Act One');
});

/** Auto-retrying waits only: the skeleton gone, React listening, nothing busy and no "Loading…" line. */
async function settle(page: Page): Promise<void> {
  await expect(page.getByTestId('page-loading'), 'the page skeleton never cleared').toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('main#main[data-page-hydrated="false"]'), 'the page never hydrated').toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('main').first(), 'the page drew no <main>').toBeVisible({ timeout: 15_000 });
  await expect(page.locator('main [aria-busy="true"]'), 'a region stayed busy').toHaveCount(0, { timeout: 20_000 });
  await expect.poll(() => page.evaluate((busy) => {
    const re = new RegExp(busy);
    return Array.from(document.querySelectorAll('main *')).filter((el) => {
      const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      return t.length <= 200 && re.test(t) && el.getClientRects().length > 0;
    }).length;
  }, BUSY_TEXT.source), { timeout: 20_000, message: 'a "Loading…" line stayed up' }).toBe(0);
}

/** The top, read until three reads in a row agree, a second apart or more: a part drawn late changes a read. */
async function steadyTop(page: Page): Promise<TopRead> {
  let last = '';
  let agreed = 0;
  let read = await readTop(page);
  await expect.poll(async () => {
    read = await readTop(page);
    const now = JSON.stringify([read.crumbs, read.title, read.heading, read.tabRows.map((r) => [r.tabs, r.selected])]);
    agreed = now === last ? agreed + 1 : 0;
    last = now;
    return agreed;
  }, { timeout: 20_000, intervals: [500], message: 'the top of the page kept changing' }).toBeGreaterThanOrEqual(2);
  return read;
}

function topOf(read: TopRead): PageTop {
  return {
    crumbs: read.crumbs.filter((c) => !c.production).map((c) => c.text),
    title: read.title,
    heading: read.heading,
    tabRows: read.tabRows.map((r) => ({ tabs: r.tabs, selected: r.selected })),
  };
}

const describeRepeat = (r: Repeat): string => `"${r.name}" in ${r.where.join(', ')}`;

/** Open each page at 1440×900, read its top, and fail on any name said twice there or any page not read. */
async function noNameTwice(browser: Browser, urls: readonly string[]): Promise<void> {
  if (org === null) throw new Error('the organisation was not seeded');
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  await useSession(context, org);
  const findings: string[] = [];
  let pagesRead = 0;
  let titled = 0;
  try {
    for (const url of urls) {
      const page = await context.newPage();
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
        await settle(page);
        const read = await steadyTop(page);
        pagesRead += 1;
        if (read.title !== null) titled += 1;
        const top = topOf(read);
        const repeats = repeatedNames(top);
        process.stdout.write(`  ${url}  crumbs [${top.crumbs.join(' › ')}]  title "${top.title ?? '—'}"  heading "${top.heading ?? '—'}"`
          + `  tabs ${top.tabRows.map((r) => `[${r.tabs.join(' | ')}${r.selected === null ? '' : ` *${r.selected}`}]`).join(' ') || '—'}`
          + `${repeats.length === 0 ? '' : `  REPEATS ${repeats.map(describeRepeat).join('; ')}`}\n`);
        const handed = HANDED_OVER[url];
        const said = repeats.map(describeRepeat);
        if (handed !== undefined) {
          if (said.includes(handed)) process.stdout.write(`  handed over, not excused: ${url} ${handed}\n`);
          else findings.push(`${url}: the handed-over repeat ${handed} is gone; take it out of HANDED_OVER`);
        }
        for (const s of said) if (s !== handed) findings.push(`${url}: ${s}`);
      } catch (e) {
        findings.push(`${url}: not read — ${String(e).split('\n')[0] ?? ''}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await context.close();
  }
  process.stdout.write(`  page-tops: ${pagesRead} of ${urls.length} pages read, ${titled} with a title\n`);
  expect(findings, `names said twice across a page's top, or pages that could not be read:\n  ${findings.join('\n  ')}\n`).toEqual([]);
  // Not vacuous: every page was read, and nearly every one named itself in an <h1> (a read before the page drew
  // would find no title, and no title means no repeat to find).
  expect(pagesRead, 'pages read').toBe(urls.length);
  expect(titled, 'pages read with a title').toBeGreaterThanOrEqual(Math.ceil(urls.length * TITLED_SHARE));
}

groups.forEach((urls, n) => {
  test(`page tops ${n + 1}/${groups.length}: no name said twice (${urls[0] ?? ''} … ${urls[urls.length - 1] ?? ''})`, async ({ browser }) => {
    test.setTimeout(urls.length * 45_000);
    await noNameTwice(browser, urls);
  });
});

/* A production's own pages and a script's: the pages a record names, which the static plan cannot reach. */
test('page tops: a production\'s and a script\'s pages say their name once', async ({ browser }) => {
  if (org === null) throw new Error('the organisation was not seeded');
  const records = (planFor({ project: org.projectId, script: scriptId }).roles.find((r) => r.role.name === 'designer')?.urls ?? [])
    .filter((u) => onScreen(u) && !PAGES.includes(u));
  expect(records.length, 'the plan opened no production or script page').toBeGreaterThan(10);
  test.setTimeout(records.length * 45_000);
  await noNameTwice(browser, records);
});

test('page tops: the plan gives the guard the pages', () => {
  // A plan that lost its pages would make every group above pass on nothing.
  expect(PAGES.length).toBeGreaterThan(100);
  for (const url of ['/moodboards', '/costume', '/measurements', '/designer', '/budget']) expect(PAGES, url).toContain(url);
});
