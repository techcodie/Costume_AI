/**
 * ══ WHO SHARES A SCENE WITH WHOM ══
 *
 * `scene_characters` has been written on every parse since the beginning and
 * which characters appear TOGETHER has never been on a screen — a read-back of
 * data already recorded, which is the standing bias docs/reachability.md names.
 *
 * It is derived at read time from the breakdown's DERIVED SCENE KEYS and never
 * stored. `characters` carries the scar that makes that rule concrete:
 * `first_scene_id` was created in 0000 and dropped in
 * 0033_drop_stale_scene_references.sql, because a scenes ROW id does not
 * survive a re-parse.
 */
import { expect, test } from '@playwright/test';

import { expectBreakdown, fixturePath, seedOrg, useSession } from './fixtures';

test.describe('co-stars', () => {
  /*
   * ── TWO BRANCHES THIS SUITE CANNOT REACH, NAMED RATHER THAN FAKED ──
   *
   * `CoStars` distinguishes three sources: a breakdown, NO SCRIPT, and a
   * FAILED READ. The first version collapsed the last two into "no breakdown
   * parsed", which is the conflation `unreadable-is-not-empty.spec.ts` exists
   * to refuse — a production with three parsed scripts and a sick API would
   * have been told it had none. That distinction is in the component and is
   * right.
   *
   * It is not asserted here, and the reason is structural rather than an
   * omission. The breakdown is read SERVER-SIDE: the Next server calls
   * `/v1/scripts/:id/breakdown-export` itself, so `page.route` never sees the
   * request and cannot fail it. Taking the database offline — the technique
   * `unreadable-is-not-empty.spec.ts` uses — does not isolate it either,
   * because the character read fails first and the page renders
   * `ApiUnreachable` instead of the panel.
   *
   * And `no-script` is equally out of reach: a character only exists because a
   * parse created it, so a roster with characters and no script is a state
   * this suite cannot seed.
   *
   * A test that skipped on either would report success having checked nothing,
   * which is what this repo bans. So the gap is written down here and in
   * docs/prototype-scope-2026-10-05.md instead of being papered over.
   */

  test('after a parse it lists who shares scenes, counted against this character’s own total',
    async ({ page, context }) => {
      const org = await seedOrg('costars-parsed');
      await useSession(context, org);

      await page.goto('/scene');
      await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
      await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
      await expectBreakdown(page);

      await page.goto('/characters');
      const link = page.locator('a[href^="/characters/"]').first();
      await expect(link).toHaveCount(1, { timeout: 15_000 });
      await link.click();
      // The teacher's profile (2 December 2026) gives co-stars their own tab.
      await page.getByTestId('pc-profile-tab-co-stars').click();

      const panel = page.getByTestId('co-stars');
      await expect(panel).toBeVisible();
      await expect(panel).toHaveAttribute('data-state', 'ready');

      /* NON-VACUITY FIRST. Asserting over the rows without asserting there
         ARE rows is satisfied by having none — [].every(...) is true. */
      const rows = page.getByTestId('costar');
      await expect(rows, 'nobody shares a scene on a fixture where several should')
        .not.toHaveCount(0);

      /* Each row carries its denominator: "N of M", never a bare count. */
      await expect(rows.first().locator('.costars__count')).toContainText('of');
      await expect(page.getByTestId('costars-provenance'))
        .toContainText('by the parser’s cast list');
    });

  test('a character is never listed as their own co-star', async ({ page, context }) => {
    const org = await seedOrg('costars-self');
    await useSession(context, org);

    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    await page.goto('/characters');
    const link = page.locator('a[href^="/characters/"]').first();
    await expect(link).toHaveCount(1, { timeout: 15_000 });
    /* The name is read off the page rather than assumed, and matched as an
       ATTRIBUTE rather than by text — a cue recurs by design, so a character
       name is not an identity in a text match.

       Read off the profile's own heading, not the roster card: the teacher's
       card puts the avatar's initial above the name, so the card's first line
       is a letter, not a name. */
    await link.click();
    const heading = page.getByTestId('character-name');
    await expect(heading).toBeVisible();
    const name = (await heading.innerText()).trim();
    expect(name, 'no character name was read from the profile').not.toBe('');
    await page.getByTestId('pc-profile-tab-co-stars').click();

    await expect(page.getByTestId('co-stars')).toBeVisible();
    await expect(
      page.locator(`[data-testid="costar"][data-costar="${name}"]`),
      'the character is listed among their own co-stars',
    ).toHaveCount(0);
  });
});
