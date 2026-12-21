/**
 * SIR'S 10 DECEMBER CHARACTERS AND COSTUME PIECES, HELD TO THE DATA BEHIND THEM.
 *
 *   - the Costume workspace's Production numbers: scenes and pages as the
 *     database holds them, costumes and changes as the budget's spans count
 *     them — the oracle is read beside the page, never from it
 *   - the workspace's sizes: one row per character on the cast, joined to a
 *     recorded chest BY CHARACTER ID, and no size where nothing is recorded
 *   - the open questions at the foot of Costume flow: the same split as the
 *     workspace's, and the chart above it rebuilt from the server
 *   - the Characters tab at scale: the 117-scene synthetic feature, every card
 *     a timeline the length of the whole draft, at 1440, 1024 and 390, with
 *     screenshots written to <output>/characters-at-scale/ to be looked at —
 *     the run's own folder, which a passing test's cleanup does not remove
 *
 * Identities and counts only. A cue repeats by design and a slugline repeats
 * whenever a story returns to a place, so no span of script text identifies
 * anything here.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
import { cueIdentity } from '@costume/screenplay-parser/speech';

import {
  OWNER_URL, expectBreakdown, fixturePath, seedOrg, setRates, useSession, type Seeded,
} from './fixtures';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The synthetic feature: 117 scenes, 25 speakers (its truth.json says so; the test reads the database). */
const FEATURE = path.join(
  HERE, '..', '..', '..', 'packages', 'screenplay-parser', 'test', 'synthetic', 't-feature-120-pages', 'script.pdf',
);

async function upload(page: Page, file: string, timeout = 60_000): Promise<void> {
  await page.goto('/scene');
  // Hydration first: a file set before React attaches onChange goes nowhere.
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', file);
  await expectBreakdown(page, timeout);
}

interface Stored {
  scriptId: string;
  scenes: number;
  pages: number | null;
  /** Roster key -> the project's character id. */
  characters: Map<string, string>;
}

/** What the upload wrote, read as the owner. By uniqueness: this org has one upload. */
async function stored(org: Seeded): Promise<Stored> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const scripts = await sql<{ id: string; page_count: number | null }[]>`
      select id, page_count from scripts where project_id = ${org.projectId}::uuid`;
    expect(scripts, 'one upload should make exactly one script').toHaveLength(1);
    const scriptId = scripts[0]?.id ?? '';
    const [counted] = await sql<{ n: number }[]>`
      select count(*)::int as n from scenes where script_id = ${scriptId}::uuid`;
    const rows = await sql<{ id: string; normalized: string }[]>`
      select id, normalized from characters where project_id = ${org.projectId}::uuid`;
    return {
      scriptId,
      scenes: counted?.n ?? -1,
      pages: scripts[0]?.page_count ?? null,
      characters: new Map(rows.map((r) => [r.normalized, r.id])),
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function recordChest(org: Seeded, characterId: string, chestCm: number): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into character_measurements (org_id, project_id, character_id, chest_cm)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${characterId}::uuid, ${chestCm})`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** How many questions the API raises — read beside the page, to know whether the foot folds them. */
async function questionCount(page: Page, scriptId: string): Promise<number> {
  const response = await page.request.get(`/api/scripts/${scriptId}/continuity`);
  expect(response.ok(), `the continuity questions could not be read (${response.status()})`).toBe(true);
  return ((await response.json()) as { questions: unknown[] }).questions.length;
}

/** The flow folds a long list (FlowContinuity.tsx `OPEN_UP_TO`); open it when it is folded. */
const OPEN_UP_TO = 6;
async function openFoot(page: Page, asked: number): Promise<void> {
  const fold = page.getByTestId('flow-continuity-fold');
  if (asked > OPEN_UP_TO) {
    await expect(fold).toBeVisible();
    await expect(fold).toContainText(`${asked} costumes cross a story day`);
    await expect(page.getByTestId('flow-continuity').getByTestId('continuity-question').first()).toBeHidden();
    await fold.locator('summary').click();
  } else {
    await expect(fold).toHaveCount(0);
  }
  await expect(page.getByTestId('flow-continuity').getByTestId('continuity-question')).toHaveCount(asked);
}

test.describe('the Costume workspace: production numbers and sizes', () => {
  test('every figure is the data\'s own, and a size is drawn only from a recorded chest', async ({ page, context }) => {
    const org = await seedOrg('workspace-numbers');
    await useSession(context, org);
    await upload(page, fixturePath('pdf-standard.pdf'));
    await setRates(org.orgId, org.projectId, org.userId);
    const truth = await stored(org);
    expect(truth.scenes, 'the fixture stored no scenes').toBeGreaterThan(1);

    // The cast as the API gives it, and one character to measure, chosen from the data.
    const castResponse = await page.request.get(`/api/scripts/${truth.scriptId}/cast`);
    expect(castResponse.ok(), `the cast could not be read (${castResponse.status()})`).toBe(true);
    const cast = (await castResponse.json() as { cast: { id: string | null; normalized: string }[] }).cast;
    const onRoster = cast.filter((c) => c.id !== null);
    expect(onRoster.length, 'the fixture needs two characters on the roster').toBeGreaterThan(1);
    const measured = onRoster[0];
    const unmeasured = onRoster[1];
    if (measured === undefined || measured.id === null || unmeasured === undefined) throw new Error('unreachable');
    expect(truth.characters.get(measured.normalized)).toBe(measured.id);
    await recordChest(org, measured.id, 104);

    await page.goto('/costume');
    await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 15_000 });

    /* ── production numbers ── */
    const numbers = page.getByTestId('production-numbers');
    await expect(numbers).toBeVisible();
    // Five figures, no duration and no extras: what cannot be counted is not drawn.
    await expect(numbers.locator('.costume-numbers__figure')).toHaveCount(5);
    await expect(page.getByTestId('numbers-scenes').locator('[data-value]'))
      .toHaveAttribute('data-value', String(truth.scenes));
    if (truth.pages === null) {
      await expect(page.getByTestId('numbers-pages')).toHaveAttribute('data-state', 'none');
    } else {
      await expect(page.getByTestId('numbers-pages').locator('[data-value]'))
        .toHaveAttribute('data-value', String(truth.pages));
    }

    const budgetResponse = await page.request.get(`/api/scripts/${truth.scriptId}/budget`);
    expect(budgetResponse.ok(), `the budget could not be read (${budgetResponse.status()})`).toBe(true);
    const budget = await budgetResponse.json() as {
      costumes: { character: string; lookStatus: string | null; garments: { contingent?: boolean }[] }[];
    };
    expect(budget.costumes.length, 'the fixture derived no costume').toBeGreaterThan(0);
    const per = new Map<string, number>();
    for (const c of budget.costumes) {
      const who = cueIdentity(c.character) ?? c.character;
      per.set(who, (per.get(who) ?? 0) + 1);
    }
    const changes = [...per.values()].reduce((sum, n) => sum + n - 1, 0);
    const garments = budget.costumes
      .reduce((sum, c) => sum + c.garments.filter((g) => g.contingent !== true).length, 0);
    const described = budget.costumes.filter((c) => c.lookStatus !== null).length;
    await expect(page.getByTestId('numbers-costumes').locator('[data-value]'))
      .toHaveAttribute('data-value', String(budget.costumes.length));
    await expect(page.getByTestId('numbers-changes').locator('[data-value]'))
      .toHaveAttribute('data-value', String(changes));
    // Nobody has asked is not zero garments: no figure until a costume is described.
    await expect(page.getByTestId('numbers-garments'))
      .toHaveAttribute('data-state', described === 0 ? 'none' : 'counted');
    if (described === 0) {
      await expect(page.getByTestId('numbers-garments').locator('[data-value]')).toHaveCount(0);
    } else {
      await expect(page.getByTestId('numbers-garments').locator('[data-value]'))
        .toHaveAttribute('data-value', String(garments));
    }
    // Our own numbering says so, on both of its figures.
    await expect(page.getByTestId('numbers-costumes')).toContainText('our numbering');
    await expect(page.getByTestId('numbers-changes')).toContainText('our numbering');

    /* ── sizes ── */
    const sizes = page.getByTestId('cast-sizes');
    await expect(sizes).toBeVisible();
    await expect(sizes.getByTestId('cast-size')).toHaveCount(cast.length);
    const sized = sizes.locator(`[data-testid="cast-size"][data-key="${measured.normalized}"]`);
    await expect(sized).toHaveAttribute('data-state', 'sized');
    // 104 cm is under 108: L, by the rule the block states.
    await expect(sized).toHaveAttribute('data-size', 'L');
    await expect(sizes.getByTestId('cast-sizes-rule')).toContainText('under 108');
    const bare = sizes.locator(`[data-testid="cast-size"][data-key="${unmeasured.normalized}"]`);
    await expect(bare).toHaveAttribute('data-state', 'unmeasured');
    await expect(bare).toHaveAttribute('data-size', '');
    await expect(bare).toContainText('no measurements yet');
    await expect(sizes.locator('[data-testid="cast-size"][data-state="sized"]')).toHaveCount(1);
  });
});

test.describe('Costume flow: the open questions at its foot', () => {
  test('a split there is the workspace\'s split, and the chart above is rebuilt', async ({ page, context }) => {
    const org = await seedOrg('flow-continuity');
    await useSession(context, org);
    await upload(page, fixturePath('pdf-standard.pdf'));
    const truth = await stored(org);

    await page.goto(`/scene/flow?script=${truth.scriptId}`);
    await expect(page.getByTestId('costume-flow')).toBeVisible({ timeout: 15_000 });
    const foot = page.getByTestId('flow-continuity');
    await expect(foot.getByTestId('continuity')).toHaveAttribute('data-state', 'loaded', { timeout: 15_000 });

    const asked = await questionCount(page, truth.scriptId);
    expect(asked, 'no continuity question on this fixture — nothing below is a test').toBeGreaterThan(0);
    await openFoot(page, asked);

    // NON-VACUITY: with no question every assertion below would hold of nothing.
    const split = foot.getByTestId('continuity-split');
    await expect(split.first(), 'no continuity question on this fixture — nothing below is a test')
      .toBeVisible({ timeout: 15_000 });
    const changeCount = page.getByTestId('flow-change-count');
    await expect(changeCount).toHaveText(/^\d+$/);
    const before = Number(await changeCount.innerText());

    // IDENTITY: the row is found again by the costume key that was clicked.
    const key = await split.first().getAttribute('data-costume');
    expect(key, 'the control must carry the costume it would split').toBeTruthy();
    await foot.locator(`[data-testid="continuity-split"][data-costume="${key}"]`).click();

    await expect(
      foot.locator(`[data-testid="continuity-question"]:has([data-costume="${key}"])`),
      'the split was recorded, so the question must not be asked again',
    ).toHaveCount(0, { timeout: 15_000 });
    await expect(foot.getByTestId('continuity')).toHaveAttribute('data-state', 'loaded');
    await expect(page.getByTestId('flow-continuity-error')).toHaveCount(0);
    // The chart is rebuilt from the server: one more costume after a first, one more change.
    await expect(changeCount).toHaveText(String(before + 1), { timeout: 15_000 });
  });
});

test.describe('the Characters tab at scale', () => {
  test('117 scenes and 25 speakers: one card each, every timeline the whole draft, at 1440, 1024 and 390', async ({
    page, context,
  }, testInfo) => {
    test.setTimeout(300_000);
    const shot = (name: string): string => path.join(testInfo.project.outputDir, 'characters-at-scale', name);
    const org = await seedOrg('characters-at-scale');
    await useSession(context, org);
    await page.setViewportSize({ width: 1440, height: 900 });
    await upload(page, FEATURE, 180_000);
    await setRates(org.orgId, org.projectId, org.userId);
    const truth = await stored(org);
    console.log(`characters at scale: ${truth.scenes} scenes, ${truth.characters.size} characters, ${truth.pages ?? 'no'} pages stored`);
    expect(truth.scenes, 'the feature stored too few scenes to be a test at scale').toBeGreaterThan(100);

    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let speakers = 0;
    try {
      const [row] = await sql<{ n: number }[]>`
        select count(distinct sc.character_id)::int as n
        from scene_characters sc join scenes s on s.id = sc.scene_id
        where s.script_id = ${truth.scriptId}::uuid`;
      speakers = row?.n ?? -1;
    } finally {
      await sql.end({ timeout: 5 });
    }

    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto(`/scene/character?script=${truth.scriptId}`);
      const cards = page.getByTestId('char-card');
      await expect(cards, `@${width}: one card per speaker`).toHaveCount(speakers, { timeout: 30_000 });
      const timelines = page.locator(`[data-testid="char-timeline"][data-length="${truth.scenes}"]`);
      await expect(timelines, `@${width}: every timeline is the whole draft`).toHaveCount(speakers);
      // Nothing on the page runs off to the side, however many dots a card holds.
      const sideways = await page.evaluate(() => {
        const root = document.scrollingElement;
        return root === null ? -1 : root.scrollWidth - root.clientWidth;
      });
      expect(sideways, `@${width}: the page scrolls sideways`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: shot(`characters-${width}.png`), fullPage: true });

      // The character with the most scenes, chosen from the grid's own data.
      const most = await cards.first().getAttribute('data-key');
      expect(most).toBeTruthy();
      await page.locator(`[data-testid="char-card"][data-key="${most}"]`).click();
      await expect(page.getByTestId('sides-head')).toHaveAttribute('data-key', most ?? '');
      await expect(page.getByTestId('sides-strip')).toHaveAttribute('data-length', String(truth.scenes));
      await expect(page.getByTestId('sides-strip-cell')).toHaveCount(truth.scenes);
      await page.getByTestId('sides-head').screenshot({ path: shot(`character-head-${width}.png`) });

      await page.goto('/costume');
      await expect(page.getByTestId('budget-table')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('numbers-scenes').locator('[data-value]'))
        .toHaveAttribute('data-value', String(truth.scenes));
      await expect(page.getByTestId('numbers-costumes').locator('[data-value]')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('production-numbers').screenshot({ path: shot(`numbers-${width}.png`) });
      await page.getByTestId('cast-sizes').screenshot({ path: shot(`sizes-${width}.png`) });

      await page.goto(`/scene/flow?script=${truth.scriptId}`);
      await expect(page.getByTestId('flow-continuity').getByTestId('continuity'))
        .toHaveAttribute('data-state', 'loaded', { timeout: 30_000 });
      // A long list is folded behind a line that says how many; the screenshot is what a person first sees.
      const asked = await questionCount(page, truth.scriptId);
      if (width === 1440) console.log(`characters at scale: ${asked} continuity questions at the flow's foot`);
      await page.getByTestId('flow-continuity').screenshot({ path: shot(`flow-questions-${width}.png`) });
      await openFoot(page, asked);
    }
  });
});
