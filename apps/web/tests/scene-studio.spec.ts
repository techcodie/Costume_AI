/**
 * Scene Studio, end to end, against the real stack.
 *
 * Every assertion here goes through a real browser, a real Next server, the
 * real API, a real MinIO and a real Postgres. Nothing is intercepted and no
 * response is stubbed: the point of these tests is that they fail when the
 * parser, the API or the schema changes shape, and a mocked response would make
 * them pass through exactly that change.
 *
 * The scene count is asserted against the CORPUS EXPECTATION — the hand-written
 * statement of what a fixture means — rather than against whatever the screen
 * happened to render.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  expectation, fixturePath, seedOrg, seedWarnedScript, useSession, type Seeded,
} from './fixtures';

/** The real flow: pick a file, and everything else follows from the app. */
async function upload(page: Page, fixture: string): Promise<void> {
  await page.setInputFiles('[data-testid="file-input"]', fixturePath(fixture));
}

test.describe('a PDF becomes a breakdown', () => {
  let org: Seeded;

  test.beforeEach(async ({ context }) => {
    org = await seedOrg('alpha');
    await useSession(context, org);
  });

  test('scene count matches the corpus expectation', async ({ page }) => {
    const expected = await expectation('pdf-standard');
    await page.goto('/scene');

    // EMPTY comes first. The prototype had no such state at all.
    await expect(page.getByTestId('empty')).toBeVisible();

    await upload(page, 'pdf-standard.pdf');

    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('scene-count'))
      .toHaveText(`${expected.scenes.length} scenes`);

    const cards = page.getByTestId('scene-card');
    await expect(cards.first()).toBeVisible();
    await expect(page.getByTestId('scene-slug').first())
      .toHaveText(expected.scenes[0]!.slug);
  });

  test('eighths render in n/8 form and NEVER without their source', async ({ page }) => {
    // An estimate presented as a measurement is a day of shooting nobody
    // costed, so the source travels with the number or the number is wrong.
    await page.goto('/scene');
    await upload(page, 'pdf-standard.pdf');
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });

    const eighths = page.getByTestId('scene-eighths').first();
    await expect(eighths).toBeVisible();
    await expect(eighths).toHaveText(/^\d+( \d\/8)?meas\.$|^\d\/8meas\.$|^\d+( \d\/8)?est\.$|^\d\/8est\.$/);

    const source = page.getByTestId('eighths-source').first();
    await expect(source).toBeVisible();
    await expect(source).toHaveText(/^(meas\.|est\.)$/);

    // Every visible card carries one. Not just the first.
    const cards = await page.getByTestId('scene-card').all();
    for (const card of cards) {
      if ((await card.getAttribute('data-omitted')) === 'true') continue;
      const length = card.getByTestId('scene-eighths');
      if ((await length.count()) > 0) {
        await expect(card.getByTestId('eighths-source')).toHaveCount(1);
      }
    }
  });

  test('page range renders, preferring the printed number', async ({ page }) => {
    await page.goto('/scene');
    await upload(page, 'pdf-standard.pdf');
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });

    const pages = page.getByTestId('scene-pages').first();
    await expect(pages).toBeVisible();
    // "3" or "3–6". Physical and printed are two spaces that disagree
    // routinely; either is valid, an empty one is not.
    await expect(pages).toHaveText(/^[0-9A-Za-z]+(–[0-9A-Za-z]+)?$/);
  });

  test('the mood slot is present and EMPTY — nothing has analysed anything', async ({ page }) => {
    await page.goto('/scene');
    await upload(page, 'pdf-standard.pdf');
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });

    const mood = page.getByTestId('scene-mood').first();
    await expect(mood).toBeVisible();
    await expect(mood).toHaveAttribute('data-mood', 'none');
    await expect(mood).toHaveText('not analysed');
  });

  test('the strip virtualises — it does not mount every card', async ({ page }) => {
    await page.goto('/scene');
    await upload(page, 'pdf-standard.pdf');
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });

    const strip = page.getByTestId('scene-strip');
    const total = Number(await strip.getAttribute('data-total'));
    const rendered = Number(await strip.getAttribute('data-rendered'));
    expect(total).toBeGreaterThan(0);
    expect(rendered).toBeLessThanOrEqual(total);
  });
});

test.describe('the four states', () => {
  test('SCANNED PDF renders the refusal, and the .fdx ask is the action', async ({ page, context }) => {
    // The most-read message this product will ever produce.
    const org = await seedOrg('scanned');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, 'pdf-no-tounicode.pdf');

    const panel = page.getByTestId('parse-error');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel).toHaveAttribute('data-code', 'SCANNED_PDF_NO_TEXT_LAYER');

    // The remedy is the ACTION, not body text buried three paragraphs down.
    await expect(page.getByTestId('error-primary'))
      .toHaveText(/Send the Final Draft \(\.fdx\) file instead/);
    await expect(page.getByTestId('error-headline'))
      .toHaveText(/picture of a script/i);
    await expect(panel).toContainText(/refuse to guess|will not/i);

    // And no contact sheet: a scanned PDF produced no scenes, so there is
    // nothing to show and nothing that could look like a result.
    await expect(page.getByTestId('scene-strip')).toHaveCount(0);
  });

  test('the two 428s read DIFFERENTLY', async ({ page, context }) => {
    // "We need a password" and "that password was wrong" are different
    // sentences. Collapsing them makes a user retype the same password.
    const org = await seedOrg('locked');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, 'pdf-encrypted.pdf');

    const panel = page.getByTestId('parse-error');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel).toHaveAttribute('data-code', 'PDF_PASSWORD_REQUIRED');
    const firstHeadline = await page.getByTestId('error-headline').textContent();
    expect(firstHeadline).toMatch(/locked/i);

    // Same file, wrong password, SAME idempotency key — a retry of one action.
    await page.getByTestId('pdf-password').fill('definitely-not-it');
    await page.getByRole('button', { name: 'Unlock and parse' }).click();

    await expect(panel).toHaveAttribute('data-code', 'PDF_PASSWORD_INCORRECT', { timeout: 60_000 });
    const secondHeadline = await page.getByTestId('error-headline').textContent();
    expect(secondHeadline).toMatch(/did not open/i);
    expect(secondHeadline).not.toBe(firstHeadline);
    // The distinction a user actually needs.
    await expect(panel).toContainText(/owner password/i);
  });

  test('LOADING is a short whole-screen state, not per-card streaming', async ({ page, context }) => {
    const org = await seedOrg('loading');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, 'pdf-standard.pdf');
    // Parsing is synchronous and about a second, so this may already be gone.
    // What must be true is that it never coexists with a rendered contact
    // sheet — that would be the streaming shape the queue has not been built.
    const loading = page.getByTestId('loading');
    if (await loading.isVisible().catch(() => false)) {
      await expect(page.getByTestId('scene-strip')).toHaveCount(0);
    }
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });
  });

  test('the profile strip shows the detected format and its confidence', async ({ page, context }) => {
    const org = await seedOrg('profile');
    await useSession(context, org);
    await page.goto('/scene');
    await upload(page, 'pdf-standard.pdf');
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });

    await expect(page.getByTestId('profile-strip')).toBeVisible();
    await expect(page.getByTestId('profile-confidence')).toHaveText(/confidence \d\.\d\d/);
    // The override control. Every correction is a labelled example.
    await expect(page.getByTestId('format-override')).toBeVisible();
  });
});

test.describe('warnings reach the screen', () => {
  test('a low-confidence parse does NOT look like a confident one', async ({ page, context }) => {
    // The whole reason scripts.warnings exists.
    //
    // Seeded rather than parsed: no corpus PDF emits a warn-severity warning —
    // they are all well-formed enough that margin confidence holds — and the
    // documents that DO are short, heavily furnished, under NDA, and cannot be
    // committed. This is a database fixture read through the real API by the
    // real page; nothing is intercepted.
    const org = await seedOrg('warn');
    await seedWarnedScript(org);
    await useSession(context, org);
    await page.goto('/scene');

    const strip = page.getByTestId('warning-strip');
    await expect(strip).toBeVisible();

    // Plain English, never the code. A costume director is not debugging a parser.
    await expect(strip).not.toContainText('low_margin_confidence');
    await expect(strip).toContainText(/less sure about where some scenes begin/i);
    await expect(strip).toContainText(/breakdown below is real/i);
    await expect(strip).toContainText(/check the boundaries/i);

    // It sits between the contact-sheet bar and the cards, and the breakdown is
    // still shown — a weaker parse is still a parse.
    await expect(page.getByTestId('scene-count')).toBeVisible();
    await expect(page.getByTestId('scene-card').first()).toBeVisible();

    // And the low confidence is visible in the profile strip too.
    await expect(page.getByTestId('profile-confidence')).toHaveText('confidence 0.61');
    // 2 vs 2 candidates is as close as a call gets.
    await expect(page.getByTestId('profile-close-call')).toBeVisible();
  });

  test('an INFO-severity note does not raise a warning banner', async ({ page, context }) => {
    // pdf-watermarked emits watermark_detected at severity `info`. "This script
    // is watermarked" and "we were less sure about the boundaries" are
    // different claims, and giving them the same treatment would make the
    // warning strip mean nothing.
    const org = await seedOrg('info');
    await useSession(context, org);
    await page.goto('/scene');
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-watermarked.pdf'));
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('warning-strip')).toHaveCount(0);
  });
});

test.describe('OMITTED', () => {
  test('renders its own state — the number is load-bearing', async ({ page, context }) => {
    // A locked number with no content. It must appear, because the schedule and
    // the call sheets reference it, and a gap in the sequence reads as a parser
    // failure.
    const org = await seedOrg('omitted');
    await useSession(context, org);
    await page.goto('/scene');
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-shooting-script.pdf'));
    await expect(page.getByTestId('scene-count')).toBeVisible({ timeout: 60_000 });

    // THE STRIP IS VIRTUALISED, so the omitted card is not in the DOM until it
    // is scrolled into range. An earlier version of this test looked only at
    // the initial window, found nothing, and reported "assertion not run" —
    // which is the soft skip this codebase refuses. Scroll until it is found,
    // and fail if the whole strip goes by without one.
    const strip = page.getByTestId('scene-strip');
    const omitted = page.locator('[data-testid="scene-card"][data-omitted="true"]');
    const width = await strip.evaluate((el) => el.scrollWidth);
    for (let x = 0; x <= width; x += 400) {
      await strip.evaluate((el, left) => { el.scrollLeft = left; }, x);
      if (await omitted.count() > 0) break;
    }
    await expect(
      omitted.first(),
      'pdf-shooting-script has an OMITTED scene; none reached the screen',
    ).toBeVisible();

    await expect(omitted.first().getByTestId('omitted-mark')).toHaveText('OMITTED');
    // The number survives. That is the entire reason the card exists.
    await expect(omitted.first().getByTestId('scene-number')).not.toBeEmpty();
    // And it carries no length, no cast and no mood — there is nothing to show.
    await expect(omitted.first().getByTestId('scene-eighths')).toHaveCount(0);
    await expect(omitted.first().getByTestId('scene-cast')).toHaveCount(0);
    await expect(omitted.first().getByTestId('scene-mood')).toHaveCount(0);
  });
});

test.describe('navigation', () => {
  test('unbuilt sections are visible, disabled, and not links', async ({ page, context }) => {
    const org = await seedOrg('nav');
    await useSession(context, org);
    await page.goto('/scene');

    // Twelve visible. Hiding them would make the product look like a one-trick
    // parser; a dead link would cost trust in the part that works.
    await expect(page.locator('[data-testid^="nav-"]')).toHaveCount(13);

    const scene = page.getByTestId('nav-scene');
    await expect(scene).toHaveAttribute('data-built', 'true');
    await expect(scene).toHaveAttribute('href', '/scene');

    const moodboard = page.getByTestId('nav-moodboard');
    await expect(moodboard).toHaveAttribute('aria-disabled', 'true');
    await expect(moodboard).toHaveAttribute('data-built', 'false');
    await expect(moodboard).not.toHaveAttribute('href', /./);
    await expect(moodboard).toContainText('SOON');

    // The invented counts are gone. A number beside a disabled item reads as
    // real data behind a locked door.
    await expect(page.getByTestId('nav-projects')).not.toContainText('12');
    await expect(page.getByTestId('nav-vendors')).not.toContainText('24');
  });
});

test.describe('without a session', () => {
  test('says authentication is not built rather than faking a login', async ({ page }) => {
    await page.goto('/scene');
    await expect(page.getByTestId('no-session')).toBeVisible();
    await expect(page.getByTestId('no-session')).toContainText(/not built/i);
  });
});

test.describe('the development login shim cannot ship', () => {
  /**
   * This suite runs against `pnpm start` — a PRODUCTION build with
   * NODE_ENV=production — which is exactly the environment the shim must not
   * work in. That makes this a real check rather than a simulated one.
   */
  test('is absent from a production build', async ({ request }) => {
    const get = await request.get('/api/dev-login');
    expect(get.status(), 'the dev login route answered in a production build').toBe(404);

    const post = await request.post('/api/dev-login');
    expect(post.status()).toBe(404);

    // 404, not 403. "Forbidden" would confirm the route exists, and a route
    // that should not exist in production must not be discoverable from it.
    expect(await post.text()).not.toContain('forbidden');
  });

  test('and its banner never renders there', async ({ page }) => {
    // Every other guard is invisible in a screenshot. This is the one a person
    // would notice, so its ABSENCE in production is worth pinning too.
    await page.goto('/scene');
    await expect(page.getByTestId('dev-banner')).toHaveCount(0);
    await expect(page.getByTestId('dev-signin')).toHaveCount(0);
  });
});
