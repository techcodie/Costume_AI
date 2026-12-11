/**
 * A STUDENT'S REGISTRATION WITH THEIR STUDIO, AND ITS APPROVAL (0191) — sir's
 * 10 December "Register as Student", end to end in the browser:
 *
 *   - a student fills the four steps, naming their teacher, and sends it; the
 *     teacher finds it waiting and approves it; the student reads it approved;
 *   - under 18, the form will not go on without a guardian, and the owner who
 *     declines must say why; the student reads the reason, corrects it and it
 *     goes back for approval;
 *   - a classmate sees no registration and cannot open anyone's ID file.
 *   - a student who joined a class through its link signs out and in, lands
 *     in their own studio, and switches back to the class from the account
 *     menu (the studio switcher, found by studio id).
 *
 * Every row is found by its registration id (`data-registration`), never by
 * position, and every first read of client-rendered content is an
 * auto-retrying expect. Typed fields get whole words, key by key: a field that
 * loses focus after one character passes a one-character test.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, signToken, useSession, type Seeded } from './fixtures';
import { E2E_PASSWORD_HASH } from './e2e-identity';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
const PDF = Buffer.from('%PDF-1.4\n% an admission letter\n');
const REFERENCE = /^CAI-S-[0-9A-F]{8}$/;

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

/** The student: seedOrg's member (a designer), with a name. */
async function student(context: BrowserContext, label: string, name: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  await withSql((sql) => sql`update users set display_name = ${name} where id = ${org.userId}::uuid`);
  return org;
}

/** Another member of the same studio, with a real session behind the token, in their own browser context. */
async function member(browser: Browser, org: Seeded, name: string, role: 'owner' | 'designer'): Promise<{ page: Page; context: BrowserContext; userId: string }> {
  const userId = randomUUID();
  const sessionId = await withSql(async (sql) => {
    await sql`insert into users (id, email, display_name) values (${userId}, ${`m-${userId}@e2e.test`}, ${name})`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${userId}, ${role})`;
    const [s] = await sql<{ id: string }[]>`
      insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}, ${org.orgId}, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return s?.id ?? '';
  });
  const context = await browser.newContext();
  await useSession(context, { ...org, userId, token: signToken(userId, sessionId) });
  return { page: await context.newPage(), context, userId };
}

async function registrationOf(studentId: string): Promise<{ id: string; status: string; decided_by: string | null; decline_reason: string | null; guardian_name: string | null } | undefined> {
  return withSql(async (sql) => (await sql<{ id: string; status: string; decided_by: string | null; decline_reason: string | null; guardian_name: string | null }[]>`
    select id::text, status, decided_by::text, decline_reason, guardian_name from student_registrations where student_id = ${studentId}::uuid`)[0]);
}

async function next(page: Page, toStep: number): Promise<void> {
  await page.getByTestId('streg-next').click();
  await expect(page.getByTestId('streg-form')).toHaveAttribute('data-step', String(toStep));
}

/** Steps one and two, the same for every student here; the mentor is chosen by the name on the option. */
async function profileAndWork(page: Page, mentor: string | null): Promise<void> {
  await expect(page.getByTestId('streg-form')).toHaveAttribute('data-step', '0');
  const portfolio = page.getByTestId('streg-portfolio');
  await portfolio.pressSequentially('https://example.com/sketchbook');
  await expect(portfolio).toHaveValue('https://example.com/sketchbook');
  await next(page, 1);
  const institute = page.getByTestId('streg-institute');
  await institute.pressSequentially('Institute of Costume Arts');
  await expect(institute).toHaveValue('Institute of Costume Arts');
  const course = page.getByTestId('streg-course');
  await course.pressSequentially('BDes Costume Design');
  await expect(course).toHaveValue('BDes Costume Design');
  await page.getByTestId('streg-year').selectOption('2nd');
  if (mentor !== null) await page.getByTestId('streg-mentor').selectOption({ label: mentor });
  await page.locator('[data-testid="streg-interests-chip"][data-option="Period costume"]').click();
  await page.locator('[data-testid="streg-interests-chip"][data-option="Textiles"]').click();
  await expect(page.locator('[data-testid="streg-interests-chip"][aria-pressed="true"]')).toHaveCount(2);
  await page.locator('[data-testid="streg-goals-chip"][data-option="Build a portfolio"]').click();
  await next(page, 2);
}

async function sendIt(page: Page): Promise<void> {
  await page.getByTestId('streg-confirm-accurate').check();
  await page.getByTestId('streg-agree-contact').check();
  await page.getByTestId('streg-send').click();
}

test('a student names their teacher and sends it; the teacher approves; the student reads it approved', async ({ page, context, browser }) => {
  const org = await student(context, 'streg-approve', 'Mira Okafor');
  const teacher = await member(browser, org, 'Asha Teacher', 'designer');
  try {
    await page.goto('/students');
    const panel = page.getByTestId('students-registration');
    await expect(panel).toHaveAttribute('data-status', 'none');
    await page.getByTestId('students-registration-open').click();
    await expect(page).toHaveURL(/\/students\/register$/);

    await expect(page.getByTestId('streg-account-name')).toHaveText('Mira Okafor');
    await profileAndWork(page, 'Asha Teacher');
    // Nothing goes on without the file and the age question.
    await page.getByTestId('streg-next').click();
    await expect(page.getByTestId('streg-error')).toContainText('Student ID or admission letter is required.');
    await page.getByTestId('streg-file').setInputFiles({ name: 'student-card.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByTestId('streg-file-note')).toContainText('Attached: student-card.png');
    await page.getByTestId('streg-adult-yes').check();
    await next(page, 3);

    const work = page.locator('[data-testid="streg-review"][data-section="Work profile"]');
    await expect(work).toContainText('Institute of Costume Arts');
    await expect(work).toContainText('Asha Teacher');
    await expect(work).toContainText('Period costume, Textiles');
    await sendIt(page);

    const receipt = page.getByTestId('streg-receipt');
    await expect(receipt).toHaveAttribute('data-status', 'pending');
    await expect(page.getByTestId('streg-reference')).toHaveText(REFERENCE);
    await expect(receipt).toContainText('Asha Teacher (your teacher)');
    const row = await registrationOf(org.userId);
    expect(row?.status).toBe('pending');
    const id = row?.id ?? '';
    expect(id).not.toBe('');

    // The teacher: one waiting on the dashboard, then the queue, by the registration's own id.
    await teacher.page.goto('/students');
    await expect(teacher.page.getByTestId('students-registrations-for-you')).toHaveAttribute('data-waiting', '1');
    await teacher.page.goto('/students/registrations');
    const card = teacher.page.locator(`[data-testid="streg-queue-row"][data-registration="${id}"]`);
    await expect(card).toHaveAttribute('data-status', 'pending');
    await expect(card).toContainText('Mira Okafor');
    await expect(card).toContainText('student-card.png');
    await card.getByTestId('streg-approve').click();
    await expect(teacher.page.getByTestId('streg-queue-empty')).toBeVisible();
    await teacher.page.locator('[data-testid="streg-filter"][data-filter="approved"]').click();
    await expect(teacher.page.locator(`[data-testid="streg-queue-row"][data-registration="${id}"]`)).toHaveAttribute('data-status', 'approved');

    const decided = await registrationOf(org.userId);
    expect(decided).toMatchObject({ id, status: 'approved', decided_by: teacher.userId, decline_reason: null });

    await page.goto('/students/register');
    await expect(page.getByTestId('streg-receipt')).toHaveAttribute('data-status', 'approved');
    await expect(page.getByTestId('streg-receipt')).toContainText('Approved by Asha Teacher');
    await page.goto('/students');
    await expect(page.getByTestId('students-registration')).toHaveAttribute('data-status', 'approved');
  } finally {
    await teacher.context.close();
  }
});

test('under 18 needs a guardian; the owner declines with a reason; the student corrects it and it goes back', async ({ page, context, browser }) => {
  const org = await student(context, 'streg-minor', 'Leo Brandt');
  const owner = await member(browser, org, 'Ravi Owner', 'owner');
  try {
    await page.goto('/students/register');
    await profileAndWork(page, null);
    await page.getByTestId('streg-file').setInputFiles({ name: 'admission-letter.pdf', mimeType: 'application/pdf', buffer: PDF });
    await page.getByTestId('streg-adult-no').check();
    await expect(page.getByTestId('streg-guardian')).toBeVisible();
    await page.getByTestId('streg-next').click();
    await expect(page.getByTestId('streg-error')).toContainText('Your guardian’s full name is required.');
    await expect(page.getByTestId('streg-error')).toContainText('Give your guardian’s e-mail or phone.');
    const guardian = page.getByTestId('streg-guardian-name');
    await guardian.pressSequentially('Greta Brandt');
    await expect(guardian).toHaveValue('Greta Brandt');
    const phone = page.getByTestId('streg-guardian-phone');
    await phone.pressSequentially('+91 98200 12345');
    await expect(phone).toHaveValue('+91 98200 12345');
    await page.getByTestId('streg-guardian-consent').check();
    await next(page, 3);
    await expect(page.locator('[data-testid="streg-review"][data-section="Verification"]')).toContainText('Greta Brandt');
    await sendIt(page);
    await expect(page.getByTestId('streg-receipt')).toHaveAttribute('data-status', 'pending');
    await expect(page.getByTestId('streg-receipt')).toContainText('Ravi Owner (the studio’s owner)');
    const id = (await registrationOf(org.userId))?.id ?? '';
    expect(id).not.toBe('');

    // The owner declines, and must say why.
    await owner.page.goto('/students/registrations');
    const card = owner.page.locator(`[data-testid="streg-queue-row"][data-registration="${id}"]`);
    await expect(card.getByTestId('streg-queue-guardian')).toContainText('Greta Brandt');
    await card.getByTestId('streg-decline').click();
    await card.getByTestId('streg-decline-send').click();
    await expect(card.getByTestId('streg-queue-note')).toContainText('Say why it is declined');
    const reason = 'Please attach the admission letter, not the fee receipt.';
    const box = card.getByTestId('streg-decline-reason-input');
    await box.pressSequentially(reason);
    await expect(box).toHaveValue(reason);
    await card.getByTestId('streg-decline-send').click();
    await expect(owner.page.getByTestId('streg-queue-empty')).toBeVisible();
    expect(await registrationOf(org.userId)).toMatchObject({ status: 'declined', decided_by: owner.userId, decline_reason: reason });

    // The student reads the reason, corrects it, and it is waiting again.
    await page.goto('/students');
    await expect(page.getByTestId('students-registration')).toHaveAttribute('data-status', 'declined');
    await expect(page.getByTestId('students-registration-reason')).toHaveText(reason);
    await page.goto('/students/register');
    await expect(page.getByTestId('streg-receipt')).toHaveAttribute('data-status', 'declined');
    await expect(page.getByTestId('streg-decline-reason')).toHaveText(reason);
    await page.getByTestId('streg-edit').click();
    await expect(page.getByTestId('streg-form')).toHaveAttribute('data-step', '0');
    await next(page, 1);
    await next(page, 2);
    await expect(page.getByTestId('streg-file-note')).toContainText('Kept from before: admission-letter.pdf');
    await page.getByTestId('streg-file').setInputFiles({ name: 'admission-letter-2.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% the letter itself\n') });
    await page.getByTestId('streg-guardian-consent').check();
    await next(page, 3);
    await sendIt(page);
    await expect(page.getByTestId('streg-receipt')).toHaveAttribute('data-status', 'pending');
    expect(await registrationOf(org.userId)).toMatchObject({ id, status: 'pending', decided_by: null, decline_reason: null, guardian_name: 'Greta Brandt' });
  } finally {
    await owner.context.close();
  }
});

test('a classmate sees no registration and cannot open anybody’s ID file', async ({ page, context, browser }) => {
  const org = await student(context, 'streg-classmate', 'Nia Calder');
  const teacher = await member(browser, org, 'Asha Teacher', 'designer');
  const classmate = await member(browser, org, 'Sam Classmate', 'designer');
  try {
    await page.goto('/students/register');
    await profileAndWork(page, 'Asha Teacher');
    await page.getByTestId('streg-file').setInputFiles({ name: 'student-card.png', mimeType: 'image/png', buffer: PNG });
    await page.getByTestId('streg-adult-yes').check();
    await next(page, 3);
    await sendIt(page);
    await expect(page.getByTestId('streg-receipt')).toHaveAttribute('data-status', 'pending');
    const id = (await registrationOf(org.userId))?.id ?? '';
    expect(id).not.toBe('');

    await classmate.page.goto('/students');
    await expect(classmate.page.getByTestId('students-registration')).toHaveAttribute('data-status', 'none');
    await expect(classmate.page.getByTestId('students-registrations-for-you')).toHaveCount(0);
    await classmate.page.goto('/students/registrations');
    await expect(classmate.page.getByTestId('streg-queue-empty')).toBeVisible();
    const refused = await classmate.page.evaluate(async (rid) => (await fetch(`/api/students/registrations/${rid}/id-file`)).status, id);
    expect(refused).toBe(404);

    // The teacher it names can open it: a short-lived link, and the opening is recorded.
    await teacher.page.goto('/students/registrations');
    const card = teacher.page.locator(`[data-testid="streg-queue-row"][data-registration="${id}"]`);
    await card.getByTestId('streg-queue-id-file').click();
    await expect(card.getByTestId('streg-queue-id-file-link')).toHaveAttribute('href', /^https?:\/\//);
    const audited = await withSql(async (sql) => (await sql<{ n: number }[]>`
      select count(*)::int as n from audit_events where org_id = ${org.orgId}::uuid and action = 'student.id_file.url' and target_id::text = ${id}`)[0]?.n ?? -1);
    expect(audited).toBe(1);
  } finally {
    await teacher.context.close();
    await classmate.context.close();
  }
});

/** A student account with a studio of its own (what signing up makes), and a session there, in its own context. */
async function ownStudioStudent(browser: Browser, name: string, persona: 'student' | 'designer' = 'student'): Promise<{ page: Page; context: BrowserContext; userId: string }> {
  const userId = randomUUID();
  const orgId = randomUUID();
  const { sessionId, projectId } = await withSql(async (sql) => {
    await sql`insert into orgs (id, org_id, name) values (${orgId}, ${orgId}, ${`${name}'s own`})`;
    await sql`insert into users (id, email, display_name, persona) values (${userId}, ${`s-${userId}@e2e.test`}, ${name}, ${persona})`;
    await sql`insert into memberships (org_id, user_id, role) values (${orgId}, ${userId}, 'owner')`;
    // Signing up makes "My first production" too; a session names a production, so this does as well.
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${orgId}, 'My first production') returning id`;
    const [s] = await sql<{ id: string }[]>`
      insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}, ${orgId}, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { sessionId: s?.id ?? '', projectId: p?.id ?? '' };
  });
  const context = await browser.newContext();
  await useSession(context, { orgId, userId, projectId, token: signToken(userId, sessionId) });
  return { page: await context.newPage(), context, userId };
}

test('a teacher makes a class link; a student from their own studio joins and registers with that studio’s teachers', async ({ page, context, browser }) => {
  // The teacher: seedOrg's member, a designer — the people who teach in a studio make its link.
  const org = await seedOrg('streg-class');
  await useSession(context, org);
  await withSql((sql) => sql`update users set display_name = 'Asha Teacher' where id = ${org.userId}::uuid`);
  const student = await ownStudioStudent(browser, 'Nia Calder');
  const designer = await ownStudioStudent(browser, 'Dee Signer', 'designer');
  const outsider = await browser.newContext();
  try {
    await page.goto('/students/registrations');
    const panel = page.getByTestId('streg-link');
    await expect(panel).toHaveAttribute('data-state', 'none');
    await page.getByTestId('streg-link-make').click();
    await expect(panel).toHaveAttribute('data-state', 'live');
    const field = page.getByTestId('streg-link-url');
    await expect(field).toHaveValue(/\/students\/join\/[A-Za-z0-9_-]{43}$/);
    const path = new URL(await field.inputValue()).pathname;

    // Signed out: no studio is named, and both ways in come back to the link.
    const signedOut = await outsider.newPage();
    await signedOut.goto(path);
    await expect(signedOut.getByTestId('join-signed-out')).toBeVisible();
    await expect(signedOut.getByTestId('join-sign-up')).toHaveAttribute('href', `/sign-up/student?next=${encodeURIComponent(path)}`);
    await expect(signedOut.getByTestId('join-sign-in')).toHaveAttribute('href', `/sign-in?next=${encodeURIComponent(path)}`);
    await expect(signedOut.getByTestId('account-page')).not.toContainText('streg-class');

    // An account made for another role is told so, and joins nothing.
    await designer.page.goto(path);
    await expect(designer.page.getByTestId('join-not-student')).toBeVisible();

    // The student: sees the studio, joins, and lands on the registration with the studio's teacher to name.
    await student.page.goto(path);
    await expect(student.page.getByTestId('join-open')).toContainText('streg-class');
    await expect(student.page.getByTestId('join-class')).toHaveAttribute('data-hydrated', 'true');
    await student.page.getByTestId('join-submit').click();
    await expect(student.page).toHaveURL(/\/students\/register$/);
    await expect(student.page.getByTestId('streg-form')).toHaveAttribute('data-step', '0');
    await student.page.getByTestId('streg-next').click();
    await expect(student.page.getByTestId('streg-mentor').locator('option', { hasText: 'Asha Teacher' })).toHaveCount(1);
    const role = await withSql(async (sql) => (await sql<{ role: string }[]>`
      select role from memberships where org_id = ${org.orgId}::uuid and user_id = ${student.userId}::uuid`)[0]?.role ?? null);
    expect(role).toBe('viewer');
    expect(await withSql(async (sql) => (await sql<{ role: string }[]>`
      select role from memberships where org_id = ${org.orgId}::uuid and user_id = ${designer.userId}::uuid`).length)).toBe(0);

    // A new link stops the old one: opened again, the old one says so.
    await page.getByTestId('streg-link-regenerate').click();
    await expect(field).not.toHaveValue(new RegExp(`${path}$`));
    await student.page.goto(path);
    await expect(student.page.getByTestId('join-closed')).toHaveAttribute('data-state', 'revoked');

    // Thirty-one days on, the live one says it has expired.
    const fresh = new URL(await field.inputValue()).pathname;
    await withSql((sql) => sql`update student_join_links set created_at = now() - interval '31 days', expires_at = now() - interval '1 day'
      where org_id = ${org.orgId}::uuid and revoked_at is null`);
    await student.page.goto(fresh);
    await expect(student.page.getByTestId('join-closed')).toHaveAttribute('data-state', 'expired');
  } finally {
    await student.context.close();
    await designer.context.close();
    await outsider.close();
  }
});

const PASSWORD = 'e2e-sign-in-password';

/** A cookie of this browser's session, as the account proxy set it. */
async function cookie(page: Page, name: 'costume_org'): Promise<string> {
  return (await page.context().cookies()).find((c) => c.name === name)?.value ?? '';
}

test('a student who joined a class signs out and in, lands in their own studio, and switches back to the class from the account menu', async ({ page, context, browser }) => {
  // The class: seedOrg's studio, its member a designer — who teaches there and makes the link.
  const org = await seedOrg('streg-switch');
  await useSession(context, org);
  await withSql((sql) => sql`update users set display_name = 'Asha Teacher' where id = ${org.userId}::uuid`);
  const student = await ownStudioStudent(browser, 'Nia Calder');
  try {
    const own = await cookie(student.page, 'costume_org');
    expect(own).not.toBe('');
    expect(own).not.toBe(org.orgId);

    await page.goto('/students/registrations');
    await page.getByTestId('streg-link-make').click();
    const field = page.getByTestId('streg-link-url');
    await expect(field).toHaveValue(/\/students\/join\/[A-Za-z0-9_-]{43}$/);
    const path = new URL(await field.inputValue()).pathname;

    await student.page.goto(path);
    await expect(student.page.getByTestId('join-class')).toHaveAttribute('data-hydrated', 'true');
    await student.page.getByTestId('join-submit').click();
    await expect(student.page).toHaveURL(/\/students\/register$/);
    await expect.poll(() => cookie(student.page, 'costume_org')).toBe(org.orgId);

    // A password to sign in with, as signing up gives one.
    const email = await withSql(async (sql) => {
      await sql`insert into user_credentials (user_id, password_hash) values (${student.userId}::uuid, ${E2E_PASSWORD_HASH})`;
      const [u] = await sql<{ email: string }[]>`update users set email_verified_at = now() where id = ${student.userId}::uuid returning email`;
      return u?.email ?? '';
    });

    // Out, and in again: a sign-in opens on the person's own studio (owner first), not the class. The side menu's
    // Sign out is a plain element, so the frame is waited for to hydrate (its buttons are disabled until then).
    await expect(student.page.getByTestId('studio-register')).toBeEnabled({ timeout: 30_000 });
    await student.page.getByTestId('sidebar-sign-out').click();
    await expect(student.page).toHaveURL(/\/sign-in/);
    await expect(student.page.locator('[data-testid="account-form"][data-state="roles"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
    await student.page.locator('[data-testid="account-role"][data-role="student"]').click();
    await expect(student.page.locator('[data-testid="account-form"][data-state="form"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
    await student.page.getByTestId('sign-in-email').pressSequentially(email);
    await student.page.getByTestId('sign-in-password').pressSequentially(PASSWORD);
    await student.page.getByTestId('sign-in-submit').click();
    await expect(student.page).toHaveURL(/\/students\/assignments$/, { timeout: 30_000 });
    await expect.poll(() => cookie(student.page, 'costume_org')).toBe(own);

    // The account menu lists both studios, by id, with their own marked as the one they are in.
    await student.page.getByTestId('studio-register').click();
    const switcher = student.page.getByTestId('studio-switcher');
    await expect(switcher.getByTestId('studio-switch-option')).toHaveCount(2);
    await expect(switcher.locator(`[data-studio="${own}"]`)).toHaveAttribute('aria-current', 'true');
    const toClass = switcher.locator(`[data-studio="${org.orgId}"]`);
    await expect(toClass).toContainText('streg-switch');
    await expect(toClass).toBeEnabled();

    // Choosing the class reloads the page in it: the old document is gone, and the session cookie names the class.
    await student.page.evaluate(() => { document.documentElement.setAttribute('data-before-switch', ''); });
    await toClass.click();
    await expect(student.page.locator('html[data-before-switch]')).toHaveCount(0, { timeout: 30_000 });
    await expect(student.page).toHaveURL(/\/students\/assignments$/);
    await expect.poll(() => cookie(student.page, 'costume_org')).toBe(org.orgId);
    await student.page.getByTestId('studio-register').click();
    await expect(student.page.getByTestId('studio-switcher').locator(`[data-studio="${org.orgId}"]`)).toHaveAttribute('aria-current', 'true');

    // And the pages are the class's: its registration names the class's teacher.
    await student.page.goto('/students/register');
    await expect(student.page.getByTestId('streg-form')).toHaveAttribute('data-step', '0');
    await student.page.getByTestId('streg-next').click();
    await expect(student.page.getByTestId('streg-mentor').locator('option', { hasText: 'Asha Teacher' })).toHaveCount(1);
  } finally {
    await student.context.close();
  }
});
