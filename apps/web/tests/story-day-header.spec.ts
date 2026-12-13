/**
 * THE STORY-DAY HEADER RENDERS IN ALL FOUR REGIMES.
 *
 * Two of the four produce no story day at all, and the header's whole purpose
 * is to be the surface that exists when the thing it describes does not. A test
 * that only covered the days-exist case would pass over exactly the regimes the
 * design was written for.
 *
 * One fixture per regime, chosen from the measured table in `docs/story-day.md`
 * §8 rather than by guessing:
 *
 *   text-standard.txt      5 days, 4 observed, 1 exposed   regime 1
 *   text-numbered.txt      1 day, no flip, nothing open    regime 2
 *   text-short-excerpt.txt 1 day, all NIGHT, 1 open        regime 3
 *   text-no-timeofday.txt  0 of 5 headings timed           regime 4
 *
 * NOTHING IS PERSISTED. The rule runs at render time over times the parse
 * already resolved; no operation is written and migration 0056 is untouched.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

const REGIMES = [
  {
    fixture: 'text-standard.txt',
    regime: 'boundaries',
    summary: /^5 days$/,
    detail: /4 from observed boundaries, 1 assumed/,
    timed: /15 of 15 timed/,
  },
  {
    fixture: 'text-numbered.txt',
    regime: 'one-day-settled',
    summary: /^1 day, assumed$/,
    detail: /nothing in the script divides it/,
    timed: /6 of 6 timed/,
  },
  {
    fixture: 'text-short-excerpt.txt',
    regime: 'one-day-exposed',
    summary: /^1 day, assumed$/,
    detail: /the script leaves 1 transition open/,
    timed: /2 of 2 timed/,
  },
  {
    fixture: 'text-no-timeofday.txt',
    regime: 'no-signal',
    summary: /^no days$/,
    detail: /too few times to divide the script/,
    timed: /0 of 5 timed/,
  },
] as const;

/**
 * A script whose headings PRINT the story day (`INT. DAY 2 <place>`) and no time of day. Invented here, so no
 * corpus file is added: three printed days, the middle one across two scenes.
 */
const PRINTED_DAYS = ['INT. DAY 1 WAITING AREA', 'INT. DAY 1 CONSULTING ROOM', 'EXT. DAY 2 CAR PARK', 'INT. DAY 2 WAITING AREA', 'EXT. DAY 4 CAR PARK']
  .map((h, i) => `${h}\n\nDEVLIN waits. CARSTAIRS does not.\n\n                      DEVLIN\n          Scene ${i + 1}, and still here.\n\n\n`)
  .join('');

test.describe('the story-day header', () => {
  test('counts the days the headings print, day one included, and assumes none', async ({ page, context }) => {
    const org = await seedOrg('story-day-printed');
    await useSession(context, org);
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', { name: 'printed-days.txt', mimeType: 'text/plain', buffer: Buffer.from(PRINTED_DAYS) });
    await expectBreakdown(page);
    await expect(page.getByTestId('scene-count')).toHaveText('5 scenes');
    const header = page.getByTestId('story-day-header');
    await expect(header).toHaveAttribute('data-regime', 'boundaries');
    await expect(page.getByTestId('story-day-summary')).toHaveText('3 days');
    await expect(page.getByTestId('story-day-detail')).toHaveText('3 from the DAY numbers in the headings');
  });

  for (const spec of REGIMES) {
    test(`renders regime ${spec.regime} on ${spec.fixture}`, async ({ page, context }) => {
      const org = await seedOrg(`story-day-${spec.regime}`);
      await useSession(context, org);

      await page.goto('/scene');
      await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
      await page.setInputFiles('[data-testid="file-input"]', fixturePath(spec.fixture));
      await expectBreakdown(page);

      const header = page.getByTestId('story-day-header');
      await expect(
        header,
        'the header must render even when there is no story day to describe',
      ).toBeVisible({ timeout: 15_000 });

      // Addressed by the regime it claims to be in, not by position.
      await expect(header).toHaveAttribute('data-regime', spec.regime);
      await expect(page.getByTestId('story-day-summary')).toHaveText(spec.summary);
      await expect(page.getByTestId('story-day-detail')).toHaveText(spec.detail);

      /*
       * THE DENOMINATOR IS PRESENT IN EVERY REGIME. It is the evidence the
       * derivation ran: a crash renders no number, and a rule that silently
       * returned nothing would have no fraction to print.
       */
      await expect(page.getByTestId('story-day-timed')).toHaveText(spec.timed);

      /*
       * AND NOTHING READS AS AN ERROR. The ambiguity in regime 3 and the
       * silence in regime 4 are facts about the screenplay. If either ever
       * acquires the warning treatment, this fails.
       */
      const warn = await header.evaluate((el) => {
        const seen: string[] = [];
        for (const node of [el, ...el.querySelectorAll('*')]) {
          seen.push((node as HTMLElement).className || '');
        }
        return seen.join(' ');
      });
      expect(warn, 'the header must not be styled as a failure').not.toMatch(/warn|error|danger/i);

      await page.getByTestId('story-day-header').screenshot({
        path: `test-results/story-day-${spec.regime}.png`,
      });
    });
  }

  /**
   * THE FOUR STRINGS MUST BE VISIBLY DIFFERENT.
   *
   * A reader has to tell "the script never said" from "the script said one day
   * throughout" without opening the file. Four regimes rendering three distinct
   * sentences would satisfy every assertion above and still fail the design.
   */
  test('the four regimes produce four distinct strings', async ({ page, context }) => {
    const seen = new Set<string>();
    for (const spec of REGIMES) {
      const org = await seedOrg(`story-day-distinct-${spec.regime}`);
      await useSession(context, org);
      await page.goto('/scene');
      await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
      await page.setInputFiles('[data-testid="file-input"]', fixturePath(spec.fixture));
      await expectBreakdown(page);
      /*
       * WAIT ON A RETRYING ASSERTION BEFORE THE ONE-SHOT READ.
       *
       * `innerText()` snapshots the DOM once and does not retry. It happens to
       * be safe here — the header renders in the same tree `expectBreakdown`
       * waits for — but "happens to be safe" is what a race looks like right up
       * until the machine is loaded. The same shape, one element further from
       * its data, is the intermittent in `characters.spec.ts:262`:
       * `allTextContents()` returned `[]` because the select's own fetch had
       * not landed.
       */
      const header = page.getByTestId('story-day-header');
      await expect(header).toBeVisible({ timeout: 15_000 });
      await expect(header, 'the header rendered without its denominator')
        .toContainText(/\d+ of \d+ timed/);
      seen.add((await header.innerText()).trim());
    }
    expect(seen.size, `four regimes produced ${seen.size} distinct strings`).toBe(4);
  });
});
