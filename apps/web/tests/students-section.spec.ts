/**
 * THE STUDENTS SECTION, AS PREVIEW36 DRAWS IT (23–24 November 2026).
 *
 * preview36 draws the students section for the student role alone, so these
 * sign in AS A STUDENT (persona `student`, in a studio of their own, a fresh
 * org per test) and walk it:
 *
 *   1. the landing is Assignments, and every student screen opens from the
 *      one sidebar (Learn · Library · My work) and the student's Menu bar
 *      (Assignments · Community · Chat · Fashion Laws · My Library ▾) — each
 *      page found by its own identity, each link lit where it leads;
 *   2. an assignment's card shows only saved figures; the draft typed on its
 *      screen is parsed by the screenplay parser into scenes, a scene with no
 *      printed number is labelled `#n`, and a scene's plan is saved for the
 *      class — it is there after a reload, and the card counts it;
 *   3. Community, Chat, Fashion Laws and Budgeting open under the hero, with
 *      the school the student saved and real counts; Community's chips and
 *      Fashion Laws' tabs filter by what is saved;
 *   4. axe finds nothing serious or critical on the student's screens, in the
 *      default theme and in Noir (the accessibility spec's two).
 *
 * Every element is found by a test id or a `data-*` identity, never by its
 * place on the page; collections are counted before they are read.
 */
import { AxeBuilder } from '@axe-core/playwright';
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { THEME_STORAGE_KEY } from '../lib/themes';
import { clickSideItem, OWNER_URL, pageReady, type Seeded, seedOrg, useSession } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

/** A student with a studio of their own: the seeded member made a student, with a school and programme saved. */
async function student(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withSql(async (sql) => {
    await sql`update users set persona = 'student', display_name = 'Rhea Sen' where id = ${org.userId}::uuid`;
    await sql`insert into member_profiles (org_id, user_id, school, programme) values (${org.orgId}::uuid, ${org.userId}::uuid, 'Test Institute of Design', 'BDes · Semester 5')`;
  });
  return org;
}

/** A teacher in the student's studio, who sets an assignment: returns its id. */
async function assignment(org: Seeded, due: string): Promise<string> {
  return withSql(async (sql) => {
    const [t] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`teacher-${org.orgId}@e2e.test`}, 'Prof. Tara Wynn') returning id`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${t?.id ?? ''}::uuid, 'designer')`;
    const [a] = await sql<{ id: string }[]>`insert into assignments (org_id, title, subject, marks, due_on, published_at, instructions, created_by)
      values (${org.orgId}::uuid, 'Character sheet', 'Semester 5 · Costume history', 30, ${due}, now(), 'Plan every costume change by hand.', ${t?.id ?? ''}::uuid) returning id`;
    return a?.id ?? '';
  });
}

/** "05 Dec", as the card writes a due date this year (en-GB, two-digit day, short month) — computed, never typed in. */
function dayMonth(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', thisYear ? { day: '2-digit', month: 'short' } : { day: '2-digit', month: 'short', year: 'numeric' });
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await pageReady(page);
}

test.describe('the students section, as a student sees it', () => {
  test.use({ viewport: { width: 1600, height: 1000 } });

  test('lands on Assignments, and every student screen opens from the one sidebar and the Menu bar', async ({ page, context }) => {
    const org = await student('students-walk');
    await useSession(context, org);
    await open(page, '/');
    await expect(page).toHaveURL(/\/students\/assignments$/);
    await expect(page.getByTestId('nav-student-assignments')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('assignments')).toBeVisible();

    // The sidebar: Library and My work, each to its own page, each lit there.
    const SIDEBAR: readonly (readonly [string, RegExp, string])[] = [
      ['nav-student-budgeting', /\/students\/budgeting$/, 'student-budgeting'],
      ['nav-student-patterns', /\/students\/patterns$/, 'patterns'],
      ['nav-student-prints', /\/students\/prints$/, 'study-prints'],
      ['nav-student-styles', /\/students\/styles$/, 'study-styles'],
      ['nav-student-closet', /\/students\/closet$/, 'closet'],
      ['nav-student-moodboards', /\/students\/moodboards$/, 'student-moodboards-head'],
      ['nav-me-gallery', /\/me\/gallery$/, 'me-gallery'],
    ];
    for (const [item, url, identity] of SIDEBAR) {
      await clickSideItem(page, item.replace(/^nav-/, ''));
      await expect(page, item).toHaveURL(url);
      await expect(page.getByTestId(identity), `${item} opens its page`).toBeVisible();
      await expect(page.getByTestId(item), `${item} is lit on its page`).toHaveAttribute('aria-current', 'page');
    }
    // The walk ends on My Gallery, a student's: preview36's chips — All, My work, Inspiration — and a student's field names.
    await expect(page).toHaveURL(/\/me\/gallery$/);
    await expect(page.getByTestId('student-gallery-head')).toBeVisible();
    await expect(page.getByTestId('gallery-chip')).toHaveCount(3);
    await expect(page.locator('[data-testid="gallery-chip"][data-kind="My work"]')).toContainText('My work');
    await expect(page.locator('[data-testid="gallery-field"][data-field="role"]').locator('xpath=..')).toContainText('Character or brief');

    // The Menu bar: preview36's student links, each to its page and marked there — Assignments by the sidebar,
    // which holds that page too (a page the sidebar holds is the sidebar's to mark, lib/nav.ts menuKeyFor).
    const MENU: readonly (readonly [string, RegExp, string, string])[] = [
      ['workspace-student-community', /\/students\/community$/, 'community-feed', 'workspace-student-community'],
      ['workspace-chat', /\/students\/chat$/, 'chat', 'workspace-chat'],
      // Fashion Laws is sir's Fashion Law Library (16 December 2026); the class's official sources are one link inside it.
      ['workspace-laws', /\/students\/laws$/, 'fl-app', 'workspace-laws'],
      ['workspace-assignments', /\/students\/assignments$/, 'assignments', 'nav-student-assignments'],
    ];
    for (const [link, url, identity, lit] of MENU) {
      await page.getByTestId(link).click();
      await expect(page, link).toHaveURL(url);
      await expect(page.getByTestId(identity), `${link} opens its page`).toBeVisible();
      await expect(page.getByTestId(lit), `${link}: ${lit} is current on its page`).toHaveAttribute('aria-current', 'page');
    }

    // My Library ▾ holds preview36's three for a student: Articles, Glossary, Brands.
    await page.getByTestId('menu-library').click();
    for (const entry of ['designer-entry-articles', 'menu-entry-glossary', 'designer-entry-brands']) {
      await expect(page.getByTestId(entry), entry).toBeVisible();
    }
    // The old separate rail is nowhere.
    await expect(page.locator('[data-testid^="student-nav-"]')).toHaveCount(0);

    // Scene Studio, the one Scene Studio, in the student's studio.
    await page.keyboard.press('Escape');
    await clickSideItem(page, 'student-scene');
    await expect(page).toHaveURL(/\/scene$/);
  });

  test('a card shows saved figures; the draft parses into scenes; a scene’s plan is saved for the class', async ({ page, context }) => {
    const org = await student('students-draft');
    const due = new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10);
    const id = await assignment(org, due);
    await useSession(context, org);
    await open(page, '/students/assignments');

    const card = page.locator(`[data-testid="assignment"][data-assignment="${id}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('assignment-status')).toHaveText('Not started');
    await expect(card.getByTestId('assignment-due')).toHaveText(`Due ${dayMonth(due)} · 30 marks`);
    await expect(card).toContainText('Prof. Tara Wynn · Semester 5 · Costume history');
    await expect(card.getByTestId('assignment-scenes')).toHaveText('—');
    await expect(card.getByTestId('assignment-notes')).toHaveText('0');

    await card.click();
    await expect(page).toHaveURL(new RegExp(`/students/assignments/${id}$`));
    await pageReady(page);
    // The draft starts as one empty scene heading; typed as screenplay lines, the style following the student's keys.
    const lines = page.getByTestId('draft-line');
    await expect(lines).toHaveCount(1);
    await page.locator('[data-testid="draft-line"][data-type="scene"]').pressSequentially('int. haveli courtyard - day');
    await page.keyboard.press('Enter');
    await expect(lines).toHaveCount(2);
    await page.keyboard.type('VESNA arranges marigolds.');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Vesna');
    await page.keyboard.press('Enter');
    await page.keyboard.type('The guests arrive tonight.');
    await expect(lines).toHaveCount(4);
    await expect(page.locator('[data-testid="draft-line"][data-type="character"]')).toHaveValue('Vesna');
    await expect(page.locator('[data-testid="draft-line"][data-type="dialogue"]')).toHaveValue('The guests arrive tonight.');
    await expect(page.getByTestId('draft-saved')).toHaveAttribute('data-state', 'saved');

    // Parse the scenes: the screenplay parser's scene, its speaker, and no number the draft did not print.
    await page.getByTestId('draft-parse').click();
    const scene = page.getByTestId('draft-scene');
    await expect(scene).toHaveCount(1);
    await expect(scene.getByTestId('draft-scene-label')).toHaveText('#1');
    await expect(scene).toContainText('INT. HAVELI COURTYARD - DAY');
    await expect(scene).toContainText('VESNA');
    await expect(scene.getByTestId('draft-scene-planned')).toHaveText('0/1');
    const key = await scene.getAttribute('data-scene') ?? '';
    expect(key).toMatch(/^s:[0-9a-f]{32}:\d+$/);

    // Open the scene and plan Vesna's costume.
    await scene.click();
    await expect(page.getByTestId('scene-plan-view')).toHaveAttribute('data-scene', key);
    const vesna = page.locator('[data-testid="character-plan"][data-character="VESNA"]');
    await expect(vesna).toHaveCount(1);
    await vesna.getByTestId('character-more').click();
    await expect(vesna.getByTestId('character-changes')).toHaveText('2');
    const saved = page.waitForResponse((r) => r.url().includes('/characters') && r.request().method() === 'PUT' && r.ok());
    await vesna.getByTestId('character-garments').pressSequentially('Handloom saree');
    await vesna.getByTestId('character-garments').press('Tab');
    await saved;

    // Saved for the class: a reload reads it back from the server.
    await page.reload();
    await pageReady(page);
    const again = page.locator('[data-testid="character-plan"][data-character="VESNA"]');
    await expect(again.getByTestId('character-changes')).toHaveText('2');
    await expect(again.getByTestId('character-garments')).toHaveValue('Handloom saree');

    // …and the card counts the student's own work.
    await open(page, '/students/assignments');
    await expect(card.getByTestId('assignment-status')).toHaveText('In progress');
    await expect(card.getByTestId('assignment-scenes')).toHaveText('1');
    await expect(card.getByTestId('assignment-notes')).toHaveText('1');
  });

  test('Community, Chat, Fashion Laws and Budgeting open under the hero; chips and tabs filter what is saved', async ({ page, context }) => {
    const org = await student('students-hero');
    await assignment(org, new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
    const ids = await withSql(async (sql) => {
      const [joined] = await sql<{ id: string }[]>`insert into community_groups (org_id, name, created_by) values (${org.orgId}::uuid, 'Dress history circle', ${org.userId}::uuid) returning id`;
      await sql`insert into group_members (group_id, user_id, org_id) values (${joined?.id ?? ''}::uuid, ${org.userId}::uuid, ${org.orgId}::uuid)`;
      await sql`insert into community_groups (org_id, name, created_by) values (${org.orgId}::uuid, 'Print club', ${org.userId}::uuid)`;
      const [liked] = await sql<{ id: string }[]>`insert into community_posts (org_id, group_id, kind, body, created_by) values (${org.orgId}::uuid, ${joined?.id ?? ''}::uuid, 'showcase', 'My first toile.', ${org.userId}::uuid) returning id`;
      await sql`insert into community_posts (org_id, kind, body, created_by) values (${org.orgId}::uuid, 'question', 'Which interlining?', ${org.userId}::uuid)`;
      await sql`insert into post_reactions (post_id, user_id, org_id) values (${liked?.id ?? ''}::uuid, ${org.userId}::uuid, ${org.orgId}::uuid)`;
      await sql`insert into law_articles (org_id, title, jurisdiction, topics, year, source_url, created_by) values
        (${org.orgId}::uuid, 'The Designs Act, 2000', 'india', '{ip}', 2000, 'https://www.indiacode.nic.in/', ${org.userId}::uuid),
        (${org.orgId}::uuid, 'Textile labelling rules', 'eu', '{labelling}', 2011, 'https://eur-lex.europa.eu/', ${org.userId}::uuid)`;
      return { joined: joined?.id ?? '', liked: liked?.id ?? '' };
    });
    await useSession(context, org);

    for (const [path, identity] of [['/students/community', 'community-feed'], ['/students/chat', 'chat'], ['/students/laws', 'fl-app'], ['/students/laws/sources', 'laws'], ['/students/budgeting', 'student-budgeting']] as const) {
      await open(page, path);
      await expect(page.getByTestId(identity), path).toBeVisible();
      const hero = page.getByTestId('student-hero');
      await expect(hero.getByTestId('student-hero-name'), path).toHaveText('Rhea Sen');
      await expect(hero.getByTestId('student-hero-first'), path).toHaveText('Rhea');
      await expect(hero.getByTestId('student-hero-school'), path).toHaveText('🎓 Test Institute of Design · BDes · Semester 5');
      await expect(hero.getByTestId('student-hero-assignments'), path).toHaveText('1 active assignment');
      await expect(hero, `${path}: no invented grade`).not.toContainText('GPA');
    }

    // Community: Your groups is the joined one; Hot is what was liked.
    await open(page, '/students/community');
    await expect(page.getByTestId('community-group')).toHaveCount(2);
    await page.getByTestId('community-discover-mine').click();
    await expect(page.getByTestId('community-group')).toHaveCount(1);
    await expect(page.getByTestId('community-group')).toHaveAttribute('data-group', ids.joined);
    await expect(page.getByTestId('community-post-item')).toHaveCount(2);
    await page.getByTestId('community-chip-hot').click();
    await expect(page.getByTestId('community-post-item')).toHaveCount(1);
    await expect(page.getByTestId('community-post-item')).toHaveAttribute('data-post', ids.liked);
    await expect(page.getByTestId(`likes-${ids.liked}`)).toHaveText('1');
    await expect(page.getByTestId(`post-school-${ids.liked}`)).toHaveText('Test Institute of Design · BDes · Semester 5');

    // Fashion Laws' official sources (at their own address since the library took /students/laws): preview36's tabs,
    // and a row's § is its place in the list shown.
    await open(page, '/students/laws/sources');
    await expect(page.getByTestId('law')).toHaveCount(2);
    await expect(page.getByTestId('laws-tab-india')).toContainText('1');
    await page.getByTestId('laws-tab-india').click();
    const row = page.getByTestId('law');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('The Designs Act, 2000');
    await expect(row.locator('.stulaw__num')).toHaveText('§1');
    await expect(row).toContainText('No summary yet — add one');
  });

  /* One theme since the teacher's frame (30 November 2026): an old stored theme gives way to the default (themes.spec.ts). */
  test('axe finds nothing serious or critical on the student’s screens', async ({ page, context }) => {
    const org = await student('students-axe');
    const id = await assignment(org, new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10));
    await useSession(context, org);
    for (const theme of ['prussian'] as const) {
      await open(page, '/students/assignments');
      await page.evaluate(([key, value]) => {
        if (value === 'prussian') window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
      }, [THEME_STORAGE_KEY, theme] as const);
      for (const [path, identity] of [['/students/assignments', 'assignments-grid'], [`/students/assignments/${id}`, 'draft-editor'], ['/students/community', 'community-feed'], ['/students/laws', 'fl-app'], ['/students/laws/sources', 'laws']] as const) {
        await open(page, path);
        await expect(page.getByTestId(identity), `${theme} ${path}`).toBeVisible();
        const results = await new AxeBuilder({ page }).analyze();
        const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
        expect(serious, `${theme} ${path}`).toEqual([]);
      }
    }
  });
});
