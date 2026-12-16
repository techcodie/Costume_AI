/**
 * THE STUDENTS WORKSPACE (prototype parity, Prompt 9): the hero, assignments
 * (a draft is invisible to another member; submit → grade → feedback reaches
 * the student), community, chat unread counts, the law tabs, and prints shared
 * to the class.
 *
 * Each test seeds its own org; a second member is a second browser context.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, signToken, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  await withSql((sql) => sql`update users set display_name = 'Tara Wynn' where id = ${org.userId}::uuid`);
  return org;
}

/** A second member of the same org, in their own browser context. */
async function secondMember(browser: Browser, org: Seeded, name: string): Promise<{ page: Page; context: BrowserContext; userId: string }> {
  const userId = randomUUID();
  await withSql(async (sql) => {
    await sql`insert into users (id, email, display_name) values (${userId}, ${`m-${userId}@e2e.test`}, ${name})`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${userId}, 'designer')`;
  });
  const context = await browser.newContext();
  await useSession(context, { ...org, userId, token: signToken(userId) });
  return { page: await context.newPage(), context, userId };
}

const PDF = Buffer.from('%PDF-1.4\n% study\n');

test('the hero greets the member by name and counts real assignments and boards', async ({ page, context }) => {
  await signedIn(page, context, 'stw-hero');
  await page.goto('/students');
  await expect(page.getByTestId('student-hero-name')).toHaveText('Tara Wynn');
  await expect(page.getByTestId('student-hero-assignments')).toHaveText('0 active assignments');
  await expect(page.getByTestId('student-hero-boards')).toHaveText('0 study boards');
  await expect(page.getByTestId('student-hero-school')).toHaveCount(0);
});

test('a draft is invisible to another member; published, submitted, graded — the feedback reaches the student', async ({ page, context, browser }) => {
  const org = await signedIn(page, context, 'stw-assign');
  await page.goto('/students/assignments');
  await page.getByTestId('assignments-new').click();
  await page.getByTestId('assignments-title').fill('Silhouette study');
  await page.getByTestId('assignments-subject').fill('History of dress');
  await page.getByTestId('assignments-draft').click();
  const card = page.getByTestId('assignment');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('data-state', 'draft');
  const id = await card.getAttribute('data-assignment');

  const sol = await secondMember(browser, org, 'Sol Reyes');
  try {
    await sol.page.goto('/students/assignments');
    await expect(sol.page.getByTestId('assignments-empty')).toBeVisible();
    await sol.page.goto(`/students/assignments/${id}`);
    await expect(sol.page.getByTestId('assignment-missing')).toBeVisible();

    await page.goto(`/students/assignments/${id}`);
    await page.getByTestId('assignment-publish').click();
    await expect(page.getByTestId('assignment-draft')).toHaveCount(0);

    await sol.page.goto(`/students/assignments/${id}`);
    await sol.page.getByTestId('assignment-file').setInputFiles({ name: 'study.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(sol.page.getByTestId('assignment-mine-status')).toHaveText('In progress');
    await sol.page.getByTestId('assignment-submit').click();
    await expect(sol.page.getByTestId('assignment-mine-status')).toContainText('Submitted');

    await page.goto('/students/feedback');
    await expect(page.getByTestId('feedback-to-grade')).toContainText('Sol Reyes');
    await page.goto(`/students/assignments/${id}`);
    const sub = page.locator('[data-testid="submission"][data-status="submitted"]');
    const subId = await sub.getAttribute('data-submission');
    await page.getByTestId(`grade-${subId}`).fill('18/20');
    await page.getByTestId(`feedback-${subId}`).fill('Clear research; tighten the hem notes.');
    await page.getByTestId(`grade-save-${subId}`).click();
    await expect(page.locator(`[data-submission="${subId}"]`)).toHaveAttribute('data-status', 'graded');

    await sol.page.goto(`/students/assignments/${id}`);
    await expect(sol.page.getByTestId('assignment-feedback')).toContainText('18/20');
    await expect(sol.page.getByTestId('assignment-feedback')).toContainText('tighten the hem notes');
    await sol.page.goto('/students/feedback');
    await expect(sol.page.getByTestId('feedback-received')).toContainText('Silhouette study');
  } finally {
    await sol.context.close();
  }
});

test('chat: a direct message shows as unread for the other member until they open it', async ({ page, context, browser }) => {
  const org = await signedIn(page, context, 'stw-chat');
  const sol = await secondMember(browser, org, 'Sol Reyes');
  try {
    await page.goto('/students/chat');
    await page.getByTestId('chat-direct').selectOption({ label: 'Sol Reyes' });
    await page.getByTestId('chat-text').fill('Fittings moved to Thursday.');
    await page.getByTestId('chat-send').click();
    await expect(page.getByTestId('chat-message')).toHaveCount(1);
    const threadId = await page.locator('[data-testid="chat-thread"][aria-pressed="true"]').getAttribute('data-thread');

    // Sol is a student: the unread count sits beside Chat in the student's Menu bar, as it did on the old rail.
    await withSql((sql) => sql`update users set persona = 'student' where id = ${sol.userId}::uuid`);
    await sol.page.goto('/students/chat');
    await expect(sol.page.getByTestId(`chat-unread-${threadId}`)).toHaveText('1');
    await expect(sol.page.getByTestId('workspace-chat-count')).toHaveText('1');
    await sol.page.locator(`[data-testid="chat-thread"][data-thread="${threadId}"]`).click();
    await expect(sol.page.getByTestId('chat-message')).toContainText('Fittings moved to Thursday.');
    await expect(sol.page.getByTestId(`chat-unread-${threadId}`)).toHaveCount(0);
  } finally {
    await sol.context.close();
  }
});

test('community: a group counts its members; a post takes a like and a comment', async ({ page, context }) => {
  await signedIn(page, context, 'stw-community');
  await page.goto('/students/community');
  await page.getByTestId('group-new-name').fill('Tailoring circle');
  await page.getByTestId('group-new').click();
  const group = page.getByTestId('community-group');
  await expect(group).toHaveCount(1);
  const gid = await group.getAttribute('data-group');
  await expect(page.getByTestId(`group-members-${gid}`)).toHaveText('1 member');
  // The composer waits behind one line (preview36's feed draws none).
  await page.getByTestId('community-compose').click();
  await page.getByTestId('community-body').fill('Which interlining for a frock coat?');
  await page.getByTestId('community-kind').selectOption('question');
  await page.getByTestId('community-post').click();
  const post = page.getByTestId('community-post-item');
  await expect(post).toHaveCount(1);
  const pid = await post.getAttribute('data-post');
  await page.getByTestId(`like-${pid}`).click();
  await expect(page.getByTestId(`likes-${pid}`)).toHaveText('1');
  await page.getByTestId(`comment-${pid}`).fill('Horsehair canvas.');
  await page.getByTestId(`comment-send-${pid}`).click();
  await expect(page.getByTestId(`comments-${pid}`)).toHaveText('1 comment');
  await page.getByTestId('community-chip-showcase').click();
  await expect(page.getByTestId('community-empty')).toBeVisible();
});

test('fashion laws: tabs count correctly, numbers are positions, and an unsummarised law says so', async ({ page, context }) => {
  const org = await signedIn(page, context, 'stw-laws');
  await withSql((sql) => sql`insert into law_articles (org_id, title, jurisdiction, topics, year, source_url, created_by) values
    (${org.orgId}, 'The Designs Act', 'india', '{ip}', 2000, 'https://www.indiacode.nic.in/', ${org.userId}::uuid),
    (${org.orgId}, 'Textile labelling rules', 'eu', '{labelling,sustainability}', 2011, 'https://eur-lex.europa.eu/', ${org.userId}::uuid),
    (${org.orgId}, 'Minimum wage rules', 'india', '{labor}', 1948, 'https://labour.gov.in/', ${org.userId}::uuid)`);
  // The class's own list, at its own address since sir's Fashion Law Library took /students/laws.
  await page.goto('/students/laws/sources');
  await expect(page.getByTestId('law')).toHaveCount(3);
  for (const [tab, n] of [['all', 3], ['india', 2], ['international', 1], ['ip', 1], ['labor', 1], ['sustainability', 1]] as const) {
    await expect(page.getByTestId(`laws-tab-${tab}`)).toContainText(String(n));
  }
  await page.getByTestId('laws-tab-india').click();
  await expect(page.getByTestId('law')).toHaveCount(2);
  // preview36's §n: the law's place in the list being shown, an ordered list's own count.
  await expect(page.getByTestId('law').first().locator('.stulaw__num')).toHaveText('§1');
  await expect(page.getByTestId('law').first()).toContainText('No summary yet — add one');
});

test('prints: private until shared, then on the class tab', async ({ page, context }) => {
  await signedIn(page, context, 'stw-prints');
  await page.goto('/students/prints');
  await page.getByTestId('my-prints-add').click();
  await page.getByTestId('my-prints-field-title').fill('Ikat sample');
  await page.getByTestId('my-prints-field-technique').fill('Resist dye');
  await page.getByTestId('my-prints-save').click();
  const item = page.getByTestId('my-prints-item');
  await expect(item).toHaveCount(1);
  await page.getByTestId('study-tab-class').click();
  await expect(page.getByTestId('class-empty')).toBeVisible();
  await page.getByTestId('study-tab-mine').click();
  const id = await page.getByTestId('my-prints-item').getAttribute('data-item');
  await page.getByTestId(`share-${id}`).click();
  await page.getByTestId('study-tab-class').click();
  await expect(page.getByTestId('class-item')).toContainText('Ikat sample');
});

test('at 390px nothing scrolls sideways on the Students tabs', async ({ page, context }) => {
  await signedIn(page, context, 'stw-390');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [route, ready] of [['/students/assignments', 'assignments'], ['/students/community', 'community'], ['/students/chat', 'chat'],
    ['/students/laws', 'fl-app'], ['/students/laws/sources', 'laws'], ['/students/prints', 'study-prints'], ['/students/feedback', 'feedback']] as const) {
    await page.goto(route);
    await expect(page.getByTestId(ready)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});

/* A student's side menu has three groups of their own, Learn, Library and My work, and each card's title linked to
   /studio/<group>, a page that knows only the teacher's six groups: three 404s (the UI sweep, 9 December 2026). Every
   card title that is a link opens a page, and a group of a student's own names itself without one. */
test('every card title in a student’s side menu that is a link opens a page', async ({ page, context }) => {
  const org = await seedOrg('stw-hubs');
  await withSql((sql) => sql`update users set persona = 'student' where id = ${org.userId}::uuid`);
  await useSession(context, org);
  await page.goto('/students/assignments');
  await expect(page.getByTestId('sidebar-group-learn')).toBeVisible();
  for (const own of ['learn', 'library', 'my-work']) {
    await expect(page.getByTestId(`sidebar-hub-${own}`)).not.toHaveAttribute('href', /.*/);
  }
  const linked = page.locator('a[data-testid^="sidebar-hub-"]');
  await expect(linked).not.toHaveCount(0);
  const hrefs = await linked.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  for (const href of hrefs) {
    const res = await page.request.get(href);
    expect(res.status(), href).toBe(200);
  }
});
