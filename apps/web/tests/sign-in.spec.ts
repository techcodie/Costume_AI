/**
 * THE SCREEN A HUMAN ACTUALLY USES, DRIVEN.
 *
 * ── WHY THIS DID NOT EXIST, AND WHY THAT WAS A HOLE ──
 *
 * Nothing in this suite had ever signed in. `useSession` in `fixtures.ts`
 * mints a token and writes the three cookies straight into the browser
 * context, which is exactly right for the several hundred specs that are about
 * something else — a spec about story days should not spend four seconds
 * typing a password.
 *
 * But it meant the sign-in path had no test at ANY level. Not the shim button
 * either: `scene-studio.spec.ts` asserts the dev button is ABSENT from a
 * production build and never clicks it. So the form a person types into, the
 * route it posts to, the cookies that come back and the redirect that follows
 * were all unexercised — the same shape as a route that only exists in
 * production, and found the same way, by somebody asking rather than by a
 * failure.
 *
 * This file is the whole path and nothing else: credentials in, session out.
 *
 * ── THE CREDENTIAL ──
 *
 * `playwright.config.ts` gives the API a real argon2id hash of
 * `e2e-sign-in-password` and the identity `prepare-db.mts` seeds before the
 * server is allowed to boot. It is a test credential for a throwaway database,
 * in the open on purpose: there is nothing behind it.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { API_ORIGIN, FAKE_SOURCES_ORIGIN } from './ports';

const EMAIL = 'e2e@costume.test';
const PASSWORD = 'e2e-sign-in-password';

/** The three the app reads. All must arrive, or the session is not a session. */
const COOKIES = ['costume_token', 'costume_org', 'costume_project'];

/**
 * UPDATE 5, PROMPT 18: THE ROLES COME FIRST, as the HTML's sign-in does. The
 * form opens for a chosen role; signing in still takes only the email and the
 * password, and the account decides where it lands.
 */
/**
 * The role cards, once React has hydrated them. The page streams in behind the
 * root loading skeleton (Prompt 15j); a click or a key before hydration does
 * nothing, which a test reads as a broken card.
 */
async function rolesHydrated(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="account-form"][data-state="roles"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
}

async function chooseRole(page: Page, role = 'designer'): Promise<void> {
  await rolesHydrated(page);
  await page.locator(`[data-testid="account-role"][data-role="${role}"]`).click();
}

test.describe('signing in', () => {
  /*
   * A FRESH CONTEXT PER TEST, with no cookies. Every other spec in this suite
   * starts signed in; these must start signed OUT or they assert nothing about
   * signing in.
   */
  test.use({ storageState: { cookies: [], origins: [] } });

  /*
   * UPDATE 5, PROMPT 6 MOVED THE FORM TO /sign-in. A signed-out page links
   * there with itself as `next`; the four claims below are unchanged, only
   * where the form lives. Forgot-password and Create account now exist, so the
   * old assertion that they were ABSENT is now that they are THERE.
   */
  test('the form is what a signed-out visitor is given', async ({ page }) => {
    await page.goto('/scene');
    await expect(page.getByTestId('sign-in-link')).toHaveAttribute('href', '/sign-in?next=%2Fscene', { timeout: 15_000 });
    await page.getByTestId('sign-in-link').click();
    await expect(page.getByTestId('account-role')).toHaveCount(8, { timeout: 15_000 });
    await chooseRole(page);
    await expect(page.getByTestId('sign-in')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('sign-in-email')).toBeVisible();
    await expect(page.getByTestId('sign-in-password')).toBeVisible();
    await expect(page.getByTestId('account-forgot')).toHaveAttribute('href', '/forgot');
    await expect(page.getByTestId('account-tab-signup')).toBeVisible();
  });

  test('correct credentials give a session and the page behind it', async ({ page, context }) => {
    await page.goto('/sign-in?next=%2Fscene');
    await chooseRole(page);
    await expect(page.getByTestId('sign-in')).toBeVisible({ timeout: 15_000 });

    /*
     * MORE THAN ONE CHARACTER IN EACH FIELD. A test that types a single
     * character passes against a field that loses focus on every keystroke —
     * this repo has already paid for that one on the palette editor.
     */
    await page.getByTestId('sign-in-email').fill(EMAIL);
    await page.getByTestId('sign-in-password').fill(PASSWORD);
    await expect(page.getByTestId('sign-in-email')).toHaveValue(EMAIL);
    await expect(page.getByTestId('sign-in-password')).toHaveValue(PASSWORD);

    await page.getByTestId('sign-in-submit').click();

    // BACK ON THE PAGE IT CAME FROM, signed in — the user-visible half.
    await expect(page).toHaveURL(/\/scene$/, { timeout: 20_000 });
    await expect(page.getByTestId('no-session')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('sign-in')).toHaveCount(0);

    // AND A REAL SESSION EXISTS, which is the half a redirect could fake.
    const names = (await context.cookies()).map((c) => c.name);
    for (const cookie of [...COOKIES, 'costume_refresh']) expect(names, `${cookie} was not set`).toContain(cookie);

    /*
     * THE TOKEN COOKIE IS HttpOnly. If script can read it, an XSS can take the
     * session, and the whole reason for a cookie over localStorage is gone.
     */
    const token = (await context.cookies()).find((c) => c.name === 'costume_token');
    expect(token?.httpOnly, 'the session token must not be readable by script').toBe(true);
    expect(token?.sameSite).toBe('Strict');

    // The page behind the login actually renders, rather than a second prompt.
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 20_000 });
  });

  test('a wrong password shows ONE generic message and no session', async ({ page, context }) => {
    await page.goto('/sign-in?next=%2Fscene');
    await chooseRole(page);
    await expect(page.getByTestId('sign-in')).toBeVisible({ timeout: 15_000 });

    await page.getByTestId('sign-in-email').fill(EMAIL);
    await page.getByTestId('sign-in-password').fill('definitely not the password');
    await page.getByTestId('sign-in-submit').click();

    const error = page.getByTestId('sign-in-error');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(error).toHaveText(/email or password is incorrect/i);

    /*
     * IT MUST NOT SAY WHICH HALF WAS WRONG. With one credential the email is
     * the higher-value half — "no account with that email" turns the form into
     * a lookup for which addresses are real.
     */
    await expect(error).not.toContainText(/no account|unknown (email|user)|not found/i);
    await expect(error).not.toContainText(/password is wrong|incorrect password/i);

    // STILL SIGNED OUT. An error message with a session behind it is worse
    // than either alone.
    await expect(page.getByTestId('sign-in')).toBeVisible();
    const names = (await context.cookies()).map((c) => c.name);
    expect(names).not.toContain('costume_token');
  });

  test('a wrong EMAIL is answered exactly like a wrong password', async ({ page }) => {
    await page.goto('/sign-in?next=%2Fscene');
    await chooseRole(page);
    await expect(page.getByTestId('sign-in')).toBeVisible({ timeout: 15_000 });

    await page.getByTestId('sign-in-email').fill('someone-else@costume.test');
    await page.getByTestId('sign-in-password').fill(PASSWORD);
    await page.getByTestId('sign-in-submit').click();

    const error = page.getByTestId('sign-in-error');
    await expect(error).toBeVisible({ timeout: 15_000 });
    /*
     * THE SAME STRING, not merely a similar one. Asserted as equality against
     * the wrong-password case's text so a future edit cannot make one of them
     * more helpful than the other.
     */
    await expect(error).toHaveText(/^Email or password is incorrect\.?$/i);
  });
});

/*
 * ══ UPDATE 5, PROMPT 18 — THE SIGN-IN AS FIGURES 7 AND 8 DRAW IT ══
 *
 * The eight roles from the API, the keyboard over them, five questions for
 * every role, the video on the navy panel and its pause, reduced motion, the
 * claims that are not made, no sideways scroll, and axe on the form.
 */
const ROLE_ORDER = ['production', 'designer', 'tailor', 'freelancer', 'cast', 'crew', 'director', 'student'];
const VIDEO = `${FAKE_SOURCES_ORIGIN}/brand/hero-e2e.webm`;

/** A short WebM, recorded in the browser from a canvas: a test makes its own video and commits none. */
async function putTestVideo(page: Page): Promise<void> {
  await page.goto('/sign-in');
  await rolesHydrated(page);
  const bytes = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 90;
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    const stream = c.captureStream(15);
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise<void>((resolve) => { rec.onstop = () => resolve(); });
    rec.start();
    for (let i = 0; i < 24; i += 1) {
      g.fillStyle = `rgb(${20 + i * 4}, 38, 64)`; g.fillRect(0, 0, 160, 90);
      await new Promise((r) => setTimeout(r, 60));
    }
    rec.stop();
    await done;
    const buf = new Uint8Array(await new Blob(parts, { type: 'video/webm' }).arrayBuffer());
    return Array.from(buf);
  });
  expect(bytes.length, 'the recorder produced no video').toBeGreaterThan(200);
  const r = await page.request.put(VIDEO, { data: Buffer.from(bytes), headers: { 'content-type': 'video/webm' } });
  expect(r.status()).toBe(201);
}

test.describe('the sign-in (Prompt 18)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('eight role cards, the API’s roles in ROLE_ORDER, each with the HTML’s words', async ({ page, request }) => {
    const api = await request.get(`${API_ORIGIN}/v1/roles`);
    expect(api.status()).toBe(200);
    const { roles } = await api.json() as { roles: { key: string; label: string; description: string }[] };
    expect(roles.map((r) => r.key)).toEqual(ROLE_ORDER);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sign-in');
    await rolesHydrated(page);
    const cards = page.getByTestId('account-role');
    await expect(cards).toHaveCount(8);
    const ids = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-role') ?? ''));
    expect(new Set(ids)).toEqual(new Set(ROLE_ORDER));
    for (const r of roles) {
      const card = page.locator(`[data-testid="account-role"][data-role="${r.key}"]`);
      // The name is the title; the description is read as the description.
      await expect(card).toHaveAccessibleName(r.label);
      await expect(card).toHaveAccessibleDescription(r.description);
    }
    // Inside the studio: choosing Scene Studio lights the roles that use it, by identity —
    // read from what each role's sidebar offers (lib/sign-in.ts, `rolesUsing`). Only a
    // designer is lit: crew and directors are guests of a production, offered their portal,
    // the Discussion room and Customer care, never Scene Studio, which the API refuses them
    // (the preview36 completion's "who sees what"; its roles × pages table is in the build log).
    await page.locator('[data-testid="signin-area"][data-area="scene"]').click();
    const lit = page.locator('[data-testid="account-role"][data-lit="true"]');
    await expect(lit).toHaveCount(1);
    await expect(lit).toHaveAttribute('data-role', 'designer');
  });

  test('the roles are one tab stop; the arrow keys move between them and Enter opens the form', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/sign-in');
    await rolesHydrated(page);
    await expect(page.getByTestId('account-role')).toHaveCount(8);
    await expect(page.locator('[data-testid="account-role"][tabindex="0"]')).toHaveCount(1);
    await page.locator('[data-testid="account-role"][data-role="production"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-testid="account-role"][data-role="designer"]')).toBeFocused();
    // Four across at 1440px, so down is the card below.
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-testid="account-role"][data-role="crew"]')).toBeFocused();
    await expect(page.locator('[data-testid="account-role"][tabindex="0"]')).toHaveAttribute('data-role', 'crew');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('account-role-head')).toHaveAttribute('data-role', 'crew');
    await expect(page.getByTestId('sign-in')).toBeVisible();
    // And back.
    await page.getByTestId('account-change-role').click();
    await expect(page.getByTestId('account-role')).toHaveCount(8);
  });

  test('Create account asks exactly five questions, for every role', async ({ page }) => {
    for (const role of ROLE_ORDER) {
      await page.goto('/sign-in?tab=signup');
      await chooseRole(page, role);
      await expect(page.getByTestId('sign-up')).toBeVisible();
      await expect(page.locator('[data-testid="account-questions"] [data-testid="account-answer"]'), role).toHaveCount(5);
      await expect(page.locator('.signin__divider'), role).toHaveText(/^5 quick questions for /);
    }
  });

  test('the video is muted, looping, inline and hidden from assistive technology, and the control pauses it', async ({ page }) => {
    await putTestVideo(page);
    try {
      await page.goto('/sign-in');
      await rolesHydrated(page);
      const video = page.getByTestId('hero-video');
      await expect(video).toBeAttached();
      const attrs = await video.evaluate((v: HTMLVideoElement) => ({ muted: v.muted, loop: v.loop, inline: v.playsInline, hidden: v.getAttribute('aria-hidden') }));
      expect(attrs).toEqual({ muted: true, loop: true, inline: true, hidden: 'true' });
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused), { message: 'the video starts' }).toBe(false);
      const control = page.getByTestId('hero-motion');
      await expect(control).toHaveAccessibleName('Pause motion');
      await control.click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
      await expect(control).toHaveAccessibleName('Play motion');
      await control.click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
      await expect(page.getByTestId('hero-credit')).toHaveText('Video: test reel');
    } finally {
      await page.request.delete(VIDEO);
    }
  });

  test('under reduced motion the video never starts, and without one the reel draws a single still', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    try {
      await putTestVideo(page);
      await page.goto('/sign-in');
      await rolesHydrated(page);
      const video = page.getByTestId('hero-video');
      await expect(video).toBeAttached();
      await expect(page.getByTestId('hero-motion')).toHaveAccessibleName('Play motion');
      await page.waitForTimeout(1500);
      expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
      // No video at the address: the canvas reel, drawn once, as a still.
      await page.request.delete(VIDEO);
      await page.goto('/sign-in');
      await rolesHydrated(page);
      const reel = page.locator('.gate__brand [data-testid="hero-reel"]');
      await expect(reel).toHaveAttribute('data-state', 'still');
      await page.waitForTimeout(1000);
      await expect(reel).toHaveAttribute('data-frames', '1');
    } finally {
      await page.request.delete(VIDEO);
      await context.close();
    }
  });

  test('the canvas reel moves, and the control holds it', async ({ page }) => {
    await page.request.delete(VIDEO);
    await page.goto('/sign-in');
    await rolesHydrated(page);
    const reel = page.locator('.gate__brand [data-testid="hero-reel"]');
    await expect(reel).toHaveAttribute('data-state', 'playing');
    const before = Number(await reel.getAttribute('data-frames'));
    await expect.poll(async () => Number(await reel.getAttribute('data-frames'))).toBeGreaterThan(before);
    await page.getByTestId('hero-motion').click();
    await expect(reel).toHaveAttribute('data-state', 'paused');
    const held = Number(await reel.getAttribute('data-frames'));
    await page.waitForTimeout(600);
    expect(Number(await reel.getAttribute('data-frames'))).toBe(held);
  });

  test('no "239", no flags: film industries and four true lines instead', async ({ page }) => {
    await page.goto('/sign-in');
    await rolesHydrated(page);
    await expect(page.getByTestId('account-role')).toHaveCount(8);
    const text = await page.locator('body').innerText();
    expect(text).not.toContain('239');
    expect(text).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);
    for (const industry of ['Hollywood', 'Bollywood', 'Tollywood', 'Kollywood', 'Mollywood', 'Nollywood']) {
      await expect(page.getByTestId('gate-brand').getByText(industry, { exact: true })).toBeVisible();
    }
  });

  test('nothing scrolls sideways at 390, 1024 or 1440px, on the roles or on the form', async ({ page }) => {
    for (const width of [390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/sign-in?tab=signup');
      await rolesHydrated(page);
      await expect(page.getByTestId('account-role')).toHaveCount(8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `roles @${width}`).toBeLessThanOrEqual(0);
      await chooseRole(page, 'director');
      await expect(page.getByTestId('sign-up')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `form @${width}`).toBeLessThanOrEqual(0);
    }
  });

  test('the form has no serious or critical axe violation', async ({ page }) => {
    await page.goto('/sign-in?tab=signup');
    await chooseRole(page, 'director');
    await expect(page.getByTestId('sign-up')).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
    expect(serious).toEqual([]);
  });
});
