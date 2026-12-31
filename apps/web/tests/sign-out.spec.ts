/**
 * SIGNING OUT IS ONE CLICK, FROM EVERY FRAME (13 December 2026).
 *
 * Signing in as somebody else in the same browser profile was hard: the only one-click Sign out was a small word in
 * the side menu, the page lay over it on a phone, the top bar's account button still read "Register" for a signed-in
 * person, and the admin panel had no way out at all. Each test here signs out the way a person would and then asks
 * the server: a page that needs a session says there is none.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function expectSignedOut(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto('/projects');
  await expect(page.getByTestId('no-session')).toBeVisible();
}

for (const [width, height, size] of [[1349, 768, 'a laptop'], [390, 844, 'a phone']] as const) {
  test(`on ${size}, the top bar says Account and Sign out, and Sign out ends the session`, async ({ page, context }) => {
    const org = await seedOrg(`signout-bar-${width}`);
    await useSession(context, org);
    await page.setViewportSize({ width, height });
    await page.goto('/designer');
    await pageReady(page);
    // Signed in, the account button is not "Register": its name and its word are both Account.
    await expect(page.getByTestId('studio-register')).toHaveAccessibleName('Account');
    const out = page.getByTestId('topbar-sign-out');
    await expect(out).toBeEnabled();
    // The word itself is drawn, not only an arrow with a tooltip: its box is wider than the arrow alone.
    await expect(out).toHaveText(/sign out/i);
    expect(await out.locator('.sv-ul').evaluate((e) => e.getBoundingClientRect().width)).toBeGreaterThan(20);
    await out.click();
    await expectSignedOut(page);
  });
}

test('on a phone, the side menu\'s Sign out can be tapped once the menu is open', async ({ page, context }) => {
  const org = await seedOrg('signout-drawer');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/designer');
  await pageReady(page);
  await expect(page.getByTestId('sidebar-menu')).toBeEnabled();
  await page.getByTestId('sidebar-menu').click();
  const out = page.getByTestId('sidebar-sign-out');
  await expect(out).toBeVisible();
  // Nothing lies over it: the element at its centre is the Sign out itself.
  await expect.poll(() => out.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e;
  })).toBe(true);
  await out.click();
  await expectSignedOut(page);
});

for (const [where, path, button] of [
  ['the top bar', '/designer', 'topbar-sign-out'], ['the side menu', '/designer', 'sidebar-sign-out'], ['account settings', '/account', 'account-sign-out'],
] as const) {
  test(`signing out from ${where} takes the email builder's templates and brand off this browser`, async ({ page, context }) => {
    await useSession(context, await seedOrg('signout-mail'));
    await page.goto(path);
    await pageReady(page);
    await page.evaluate(() => {
      for (const k of ['brand', 'sender', 'templates', 'layouts', 'form']) window.localStorage.setItem(`costume.mail.${k}`, '"made up"');
      window.localStorage.setItem('kept.by.others', '1');
    });
    await page.getByTestId(button).click();
    await expect(page).toHaveURL(/\/sign-in/);
    expect(await page.evaluate(() => Object.keys(window.localStorage).filter((k) => k.startsWith('costume.mail.')))).toEqual([]);
    expect(await page.evaluate(() => window.localStorage.getItem('kept.by.others'))).toBe('1');
  });
}

test('the admin panel has Sign out, and it ends the session', async ({ page, context }) => {
  const org = await seedOrg('signout-admin');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  await useSession(context, org);
  await page.goto('/admin');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  const out = page.getByTestId('cms-sign-out');
  await expect(out).toBeEnabled();
  await out.click();
  await expectSignedOut(page);
});

test('the sign-in page names the account already signed in, and signs it out in one click', async ({ page, context }) => {
  const org = await seedOrg('signout-note');
  await useSession(context, org);
  const email = await withOwner(async (sql) => {
    const [u] = await sql<{ email: string }[]>`select email from users where id = ${org.userId}::uuid`;
    return u?.email ?? '';
  });
  expect(email).toContain('@');
  await page.goto('/sign-in');
  const note = page.getByTestId('sign-in-signed-in-as');
  await expect(note).toContainText(email);
  await expect(page.getByTestId('sign-in-sign-out')).toBeEnabled();
  await page.getByTestId('sign-in-sign-out').click();
  await expect(page.locator('[data-testid="account-form"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(note).toHaveCount(0);
  await expectSignedOut(page);
});

test('signed out, the sign-in page says nothing about an open account', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.locator('[data-testid="account-form"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sign-in-signed-in-as')).toHaveCount(0);
});
