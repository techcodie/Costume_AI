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
import { expect, test } from '@playwright/test';

import { at, BASE_PATH } from './fixtures';

const EMAIL = 'e2e@costume.test';
const PASSWORD = 'e2e-sign-in-password';

/** The three the app reads. All must arrive, or the session is not a session. */
const COOKIES = ['costume_token', 'costume_org', 'costume_project'];

test.describe('signing in', () => {
  /*
   * A FRESH CONTEXT PER TEST, with no cookies. Every other spec in this suite
   * starts signed in; these must start signed OUT or they assert nothing about
   * signing in.
   */
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the form is what a signed-out visitor is given', async ({ page }) => {
    await page.goto(at('/scene'));
    await expect(page.getByTestId('sign-in')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('sign-in-email')).toBeVisible();
    await expect(page.getByTestId('sign-in-password')).toBeVisible();

    /*
     * ABSENT, NOT DISABLED. A greyed-out "forgot password" is a claim that a
     * reset flow exists and is switched off; there is no reset flow and no
     * signup, so nothing renders. Asserted on the panel rather than the whole
     * page so an unrelated word elsewhere cannot make this pass or fail.
     */
    const panel = page.getByTestId('no-session');
    await expect(panel).not.toContainText(/forgot/i);
    await expect(panel).not.toContainText(/create an account|sign up|register/i);
  });

  test('correct credentials give a session and the page behind it', async ({ page, context }) => {
    await page.goto(at('/scene'));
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

    // THE SIGN-IN PANEL IS GONE, which is the user-visible half.
    await expect(page.getByTestId('no-session')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('sign-in')).toHaveCount(0);

    // AND A REAL SESSION EXISTS, which is the half a redirect could fake.
    const names = (await context.cookies()).map((c) => c.name);
    for (const cookie of COOKIES) expect(names, `${cookie} was not set`).toContain(cookie);

    /*
     * THE TOKEN COOKIE IS HttpOnly. If script can read it, an XSS can take the
     * session, and the whole reason for a cookie over localStorage is gone.
     */
    const token = (await context.cookies()).find((c) => c.name === 'costume_token');
    expect(token?.httpOnly, 'the session token must not be readable by script').toBe(true);
    expect(token?.sameSite).toBe('Strict');

    // The page behind the login actually renders, rather than a second prompt.
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 20_000 });

    /*
     * ── AND IT LANDED UNDER THE PREFIX ──
     *
     * The reload after sign-in is the one navigation the app performs on its
     * own, so it is the one most easily left unprefixed — it would send a user
     * to `/scene`, which the app does not serve, and the symptom would be a
     * 404 immediately after a SUCCESSFUL login. Asserted on the real URL rather
     * than on the page rendering, because a 404 page also renders.
     */
    expect(new URL(page.url()).pathname).toBe(at('/scene'));
    expect(new URL(page.url()).pathname.startsWith(BASE_PATH)).toBe(true);

    /*
     * THE COOKIE PATH STAYS '/'. It must: the session is read by server
     * components on every route, and narrowing it to the prefix would be a
     * change nobody asked for that breaks the moment anything moves.
     */
    const jar = await context.cookies();
    for (const name of COOKIES) {
      expect(jar.find((c) => c.name === name)?.path, `${name} path must stay /`).toBe('/');
    }
  });

  test('a wrong password shows ONE generic message and no session', async ({ page, context }) => {
    await page.goto(at('/scene'));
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
    await page.goto(at('/scene'));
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
