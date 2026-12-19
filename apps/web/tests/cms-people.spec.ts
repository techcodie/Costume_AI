/**
 * SIR'S CMS, THE PEOPLE (0165, 0170): what an admin does on his Users page
 * and approval queue, driven from both sides — the person's own screens and
 * the admin's — and checked in the database rather than on screen alone.
 *
 *   - while sign-ups wait for approval, a new account is told so, cannot sign
 *     in, appears in his Sign-ups tab, and is let in once approved;
 *   - a person's KYC document reaches his KYC check, and the verdict is what
 *     their own Settings then says;
 *   - Add user makes the account and queues its invitation.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const PASSWORD = 'tissue silk organza 2026';
/** A one-pixel PNG: the smallest real image the KYC upload accepts. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function makeAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'People Admin' where id = ${org.userId}::uuid`);
}

async function hydrated(page: Page, state: 'roles' | 'form'): Promise<void> {
  await expect(page.locator(`[data-testid="account-form"][data-state="${state}"][data-hydrated="true"]`)).toBeVisible({ timeout: 30_000 });
}

async function signInForm(page: Page, email: string): Promise<void> {
  await page.goto('/sign-in');
  await hydrated(page, 'roles');
  await page.locator('[data-testid="account-role"][data-role="designer"]').click();
  await hydrated(page, 'form');
  await page.getByTestId('sign-in-email').pressSequentially(email);
  await page.getByTestId('sign-in-password').pressSequentially(PASSWORD);
  await page.getByTestId('sign-in-submit').click();
}

test.afterEach(async () => {
  await withOwner((sql) => sql`update platform_settings set value = 'false'::jsonb where key = 'signups.needApproval'`);
});

test('while sign-ups wait for approval, a new account is told so, waits in the queue, and signs in once approved', async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  const admin = await seedOrg('people-approver');
  await makeAdmin(admin);
  await withOwner((sql) => sql`update platform_settings set value = 'true'::jsonb where key = 'signups.needApproval'`);
  const email = `waiting-${admin.orgId.slice(0, 8)}@e2e.test`;

  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const v = await visitor.newPage();
    await v.goto('/sign-in?tab=signup');
    await hydrated(v, 'roles');
    await v.locator('[data-testid="account-role"][data-role="designer"]').click();
    await hydrated(v, 'form');
    await v.getByTestId('account-name').pressSequentially('Meera Kulkarni');
    await v.getByTestId('account-email').pressSequentially(email);
    await v.getByTestId('account-password').pressSequentially(PASSWORD);
    const first = v.getByTestId('account-answer').first();
    await first.pressSequentially('Studio Nila');
    await expect(first).toHaveValue('Studio Nila');
    await v.getByTestId('sign-up-submit').click();
    // Told it waits, in place of the form — not sent to a home it cannot open.
    await expect(v.getByTestId('sign-up-waiting')).toHaveText('Thank you. Your account is waiting for approval. We will email you when it is ready.');
    // No session was set from the waiting answer (the token cookie is lib/api.ts SESSION_COOKIE.token).
    expect((await visitor.cookies()).filter((c) => c.name === 'costume_token' && c.value !== '')).toEqual([]);

    // The right password is answered with the wait, not let in.
    await signInForm(v, email);
    await expect(v.getByTestId('sign-in-error')).toHaveText('Your account is waiting for approval. We will email you when it is ready.');

    const id = await withOwner(async (sql) => (await sql<{ id: string }[]>`select id from users where email = ${email}`)[0]?.id ?? '');
    expect(id).not.toBe('');

    // Sir's queue: the sign-up, by its own id, approved.
    await useSession(context, admin);
    await page.goto('/admin/approvals');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const row = page.locator(`[data-signup="${id}"]`);
    await expect(row).toContainText('Meera Kulkarni');
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(row).toHaveCount(0);
    expect(await withOwner(async (sql) => (await sql<{ a: string }[]>`select approval as a from users where id = ${id}::uuid`)[0]?.a ?? 'unread')).toBe('approved');

    // And now the same password lets them in, to their role's home.
    await signInForm(v, email);
    await expect(v).toHaveURL(/\/designer$/, { timeout: 30_000 });
  } finally {
    await visitor.close();
  }
});

test('a person’s KYC document reaches the queue, and the verdict is what their Settings says', async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  const admin = await seedOrg('people-kyc-admin');
  await makeAdmin(admin);
  const person = await seedOrg('people-kyc-person');
  await withOwner((sql) => sql`update users set display_name = 'Kabir Shah' where id = ${person.userId}::uuid`);

  const own = await browser.newContext();
  try {
    await useSession(own, person);
    const p = await own.newPage();
    // Sir's 7 December Settings keeps the KYC documents in its Privacy section.
    await p.goto('/settings?tab=privacy');
    await expect(p.getByTestId('settings-kyc-status')).toHaveText('Not submitted. Upload your Aadhaar and PAN card to be verified.');
    await p.getByTestId('my-kyc-aadhaar').setInputFiles({ name: 'aadhaar.png', mimeType: 'image/png', buffer: PIXEL });
    await expect(p.getByTestId('settings-kyc-status')).toHaveText('Waiting for the CostumeAI team to check your documents.');

    await useSession(context, admin);
    await page.goto('/admin/approvals');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByRole('tab', { name: /KYC check/ }).click();
    const card = page.locator(`[data-kyc="${person.userId}"]`);
    await expect(card).toContainText('Kabir Shah');
    // Only the document that was uploaded can be opened.
    await expect(card.getByTitle('Not uploaded')).toHaveCount(1);
    await card.getByRole('button', { name: 'Mark KYC verified' }).click();
    await expect(card).toHaveCount(0);

    await p.reload();
    await expect(p.getByTestId('settings-kyc-status')).toHaveText('Verified by the CostumeAI team.');
    // The audit log keeps the verdict.
    await page.goto('/admin/audit');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await page.getByTestId('cms-search-au').pressSequentially(person.userId);
    await expect(page.getByTestId('cms-table-au').locator('tbody tr')).not.toHaveCount(0);
  } finally {
    await own.close();
  }
});

test('the top bar search takes a long paste by its first 100 characters, which is all the API reads', async ({ page, context }) => {
  /* 18 December: the whole paste went into the address, and past the server's header limit it was refused (431)
     before the API saw it, so the box showed no hits as if nothing matched. */
  const admin = await seedOrg('people-long-search');
  await makeAdmin(admin);
  await useSession(context, admin);
  await page.goto('/admin/users');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  const answered = page.waitForResponse((r) => r.url().includes('/api/admin/cms/search'));
  await page.getByTestId('cms-global-search').fill('Tara Menon wears a long coat. '.repeat(700));
  const r = await answered;
  expect(r.status(), await r.text()).toBe(200);
  expect((new URL(r.url()).searchParams.get('q') ?? '').length).toBeLessThanOrEqual(100);
});

test('Add user opened before the plans are read offers every plan once they are, and starts on the first', async ({ page, context }) => {
  /* 18 December: the dialog was built at the click, so its Plan list was whatever the catalogue had answered by
     then. Opened first, it offered only "Student" for as long as it stayed open. The read is held here until the
     dialog is open, which is the order a slow line produces. */
  test.setTimeout(90_000);
  const admin = await seedOrg('people-slow-plans');
  await makeAdmin(admin);
  await useSession(context, admin);
  const catalogue = await page.request.get('/api/billing/plans');
  expect(catalogue.ok(), await catalogue.text()).toBe(true);
  const names = ((await catalogue.json()) as { plans: { name: string }[] }).plans.map((p) => p.name);
  expect(names.length).toBeGreaterThan(0);

  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/api/billing/plans', async (route) => { await held; await route.continue(); });
  await page.goto('/admin/users');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-add-users').click();
  const plan = page.locator('[data-fk="plan"]');
  await expect(plan.locator('option')).toHaveText(['Student']);
  release();
  await expect(plan.locator('option')).toHaveText([...names, 'Student']);
  await expect(plan).toHaveValue(names[0] ?? '');
  await plan.selectOption('Student');
  await expect(plan).toHaveValue('Student');
});

test('Add user makes the account and queues its invitation', async ({ page, context }) => {
  test.setTimeout(90_000);
  const admin = await seedOrg('people-adder');
  await makeAdmin(admin);
  const email = `invited-${admin.orgId.slice(0, 8)}@e2e.test`;
  await useSession(context, admin);
  await page.goto('/admin/users');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-add-users').click();
  await page.locator('[data-fk="name"]').pressSequentially('Tara Menon');
  await page.locator('[data-fk="email"]').pressSequentially(email);
  await page.locator('[data-fk="role"]').selectOption('Freelancer');
  await page.locator('[data-fk="plan"]').selectOption('Gold');
  await page.getByTestId('cms-form-save').click();

  await expect.poll(async () => withOwner(async (sql) => (await sql<{ n: string }[]>`select count(*)::text as n from users where email = ${email}`)[0]?.n)).toBe('1');
  const id = await withOwner(async (sql) => (await sql<{ id: string }[]>`select id from users where email = ${email}`)[0]?.id ?? '');
  await page.getByTestId('cms-search-users').pressSequentially(email);
  const row = page.locator(`[data-testid="cms-table-users"] tr[data-row="${id}"]`);
  await expect(row).toContainText('Tara Menon');
  await expect(row).toContainText('Freelancer');
  await expect(row).toContainText('Gold');
  const mail = await withOwner((sql) => sql<{ kind: string; subject: string }[]>`select kind, subject from mail_outbox where to_email = ${email}`);
  expect(mail).toEqual([{ kind: 'invite', subject: 'Your CostumeAI Studio account is ready' }]);
});
