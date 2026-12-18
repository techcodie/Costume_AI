/**
 * WHO SEES WHAT — preview36 completion (23 November 2026).
 *
 * preview36 gives every kind of user Discussion room, Articles & knowledge,
 * Video transcription and Image workspace (design 17720, 18154). The app gives
 * each role what it can actually use (lib/role-nav.ts):
 *
 *   - a GUEST (cast, crew, a director, a production house invited to a
 *     production) is shown only pages a guest's token can use, and every one of
 *     them opens without a refusal — this opens each link and listens for any
 *     403 from the app's own API on the way;
 *   - a guest uses Customer care: the strip's button, and both forms send;
 *   - a role with a studio of its own has the four, and each opens.
 *
 * Links are read from the sidebar and matched to the role table by nav key;
 * nothing is matched by position. Text fields are typed key by key.
 */
import { createHash } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { EVERY_ROLE_TOOLS, sidebarFor } from '../lib/role-nav';
import { STUDIO_SIDE } from '../lib/studio';
import { toStudioGroups } from '../lib/studio-roles';
import { pageReady, seedOrg, type Seeded } from './fixtures';
import { browserFor, guestOf, memberOf } from './journeys/people';
import { withOwner } from './moodboard-helpers';

/** The API's sentence for a guest outside the allowlist (apps/api/src/auth/guests.ts GUEST_REFUSED). */
const GUEST_REFUSED = 'This part of the studio is not open to your role on this production.';
/** The keys a sidebar draws for this account, from lib/role-nav.ts — never a copy. */
const drawnFor = (persona: string, membershipRole: string): string[] =>
  sidebarFor(persona, membershipRole).flatMap((g) => g.items.map((i) => i.key)).sort();

async function character(org: Seeded): Promise<string> {
  return withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
    values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`)[0]?.id ?? '');
}

/** The sidebar's links, by nav key, once all of them are drawn. */
async function sidebarLinks(page: Page, expected: number): Promise<{ key: string; href: string }[]> {
  const links = page.locator('[data-testid="sidebar"] a[data-testid^="nav-"]');
  await expect(links).toHaveCount(expected);
  return links.evaluateAll((els) => els.map((e) => ({ key: (e.getAttribute('data-testid') ?? '').replace(/^nav-/, ''), href: e.getAttribute('href') ?? '' })));
}

/** Opens each link and fails on a refusal: an outage panel, the guest sentence, a lost session, or a 403 from /api. */
async function eachOpens(page: Page, links: { key: string; href: string }[]): Promise<void> {
  const refused: string[] = [];
  page.on('response', (r) => { if (r.status() === 403 && new URL(r.url()).pathname.startsWith('/api/')) refused.push(`${r.request().method()} ${new URL(r.url()).pathname}`); });
  for (const { key, href } of links) {
    const response = await page.goto(href);
    expect(response?.status(), `${key}: ${href} answers`).toBe(200);
    await pageReady(page);
    await expect(page.locator('main#main'), `${key} rendered nothing`).not.toBeEmpty();
    await expect(page.getByTestId('api-unreachable'), `${key}: ${href} is refused, drawn as an outage`).toHaveCount(0);
    await expect(page.getByTestId('no-session'), `${key}: ${href} lost the session`).toHaveCount(0);
    await expect(page.locator('body'), `${key}: ${href} shows the guest refusal`).not.toContainText(GUEST_REFUSED);
  }
  expect(refused, 'a page a guest was offered asked the API for something it refused').toEqual([]);
}

test.describe('a guest is offered only what a guest can use', () => {
  test.describe.configure({ timeout: 180_000 });
  for (const [persona, role] of [['cast', 'cast'], ['crew', 'crew'], ['director', 'director'], ['production', 'production_house']] as const) {
    test(`a ${persona} guest: every sidebar link opens, and nothing the API refuses is offered`, async ({ browser }) => {
      const org = await seedOrg(`guest-${persona}`);
      const who = await guestOf(org, { name: `Guest ${persona}`, persona, role, characterId: role === 'cast' ? await character(org) : null });
      const expected = drawnFor(persona, 'guest');
      expect(expected, 'a guest with nothing to open').toContain('discussion');
      const { page, close } = await browserFor(browser, who);
      try {
        await page.goto('/home');
        await pageReady(page);
        const links = await sidebarLinks(page, expected.length);
        expect(links.map((l) => l.key).sort()).toEqual(expected);
        // The studio's own pages the design lists for these roles are not offered to a guest.
        for (const studio of ['projects', 'scene', 'characters', 'sizes', 'transcription', 'image-workspace', 'dh-articles']) {
          await expect(page.getByTestId(`nav-${studio}`), `${studio} offered to a ${persona} guest`).toHaveCount(0);
        }
        // A guest starts no production: New Project opened a form that could not save (the UI sweep, 9 December 2026).
        await expect(page.getByTestId('sidebar-new-project'), `New Project offered to a ${persona} guest`).toHaveCount(0);
        await eachOpens(page, links);
      } finally { await close(); }
    });
  }

  test('a guest’s Discussion room shows their production and offers no new group', async ({ browser }) => {
    const org = await seedOrg('guest-room');
    const other = await withOwner(async (sql) => (await sql<{ id: string }[]>`
      insert into projects (org_id, title) values (${org.orgId}::uuid, 'Not Theirs') returning id`)[0]?.id ?? '');
    const who = await guestOf(org, { name: 'Guest Room', persona: 'crew', role: 'crew' });
    const { page, close } = await browserFor(browser, who);
    try {
      // A production they are not on is never the room shown, whatever the address asks for.
      await page.goto(`/discussion?project=${other}&view=groups`);
      await pageReady(page);
      await expect(page.getByTestId('discussion')).toBeVisible();
      await expect(page.getByTestId('breadcrumbs')).not.toContainText('Not Theirs');
      await expect(page.getByTestId('room-no-groups')).toBeVisible();
      await expect(page.getByTestId('room-new')).toHaveCount(0);
    } finally { await close(); }
  });

  /* Before the deploy, 23 November 2026: the room told a guest to "switch production in the bar above", which a guest's bar does not offer. */
  test('a guest’s Discussion room says how a guest reaches another production — not by the bar', async ({ browser }) => {
    const org = await seedOrg('guest-room-words');
    const who = await guestOf(org, { name: 'Guest Words', persona: 'crew', role: 'crew' });
    const { page, close } = await browserFor(browser, who);
    try {
      // On one production: nothing to switch to, and nothing offered.
      await page.goto('/discussion?view=groups');
      await pageReady(page);
      const notice = page.getByTestId('room-connected');
      await expect(notice).toContainText('These are the groups for');
      await expect(notice).not.toContainText('bar above');
      await expect(page.getByTestId('room-productions')).toHaveCount(0);

      // On two: the row of their productions is above, and the notice points to it.
      const second = await withOwner(async (sql) => {
        const id = (await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}::uuid, 'Second Production') returning id`)[0]?.id ?? '';
        await sql`insert into project_members (org_id, project_id, user_id, role) values (${org.orgId}::uuid, ${id}::uuid, ${who.userId}::uuid, 'crew')`;
        return id;
      });
      await page.goto('/discussion?view=groups');
      await pageReady(page);
      await expect(page.getByTestId('room-production')).toHaveCount(2);
      await expect(page.locator(`[data-testid="room-production"][data-project="${second}"]`)).toBeVisible();
      await expect(notice).toContainText('choose another of your productions above');
      await expect(notice).not.toContainText('bar above');
    } finally { await close(); }

    // A member of the studio still switches production in the bar, and is told so.
    const member = await browserFor(browser, org);
    try {
      await member.page.goto('/discussion?view=groups');
      await pageReady(member.page);
      await expect(member.page.getByTestId('room-connected')).toContainText('switch production in the bar above');
    } finally { await member.close(); }
  });

  test('a guest sends Customer care both ways, from Support and the page', async ({ browser }) => {
    const org = await seedOrg('guest-care');
    const who = await guestOf(org, { name: 'Guest Care', persona: 'director', role: 'director' });
    const { page, close } = await browserFor(browser, who);
    const refused: string[] = [];
    page.on('response', (r) => { if (r.status() === 403 && new URL(r.url()).pathname.startsWith('/api/')) refused.push(new URL(r.url()).pathname); });
    try {
      await page.goto('/care');
      await pageReady(page);
      // Support is theirs too; My Library is the studio's and is not offered.
      await expect(page.getByTestId('care-strip-care')).toBeVisible();
      await expect(page.getByTestId('menu-library')).toHaveCount(0);
      await page.getByTestId('ask-email-subject').pressSequentially('Fitting day');
      await page.getByTestId('ask-email-message').pressSequentially('Which day is the fitting?');
      await page.getByTestId('ask-email-write').click();
      await expect(page.getByTestId('ask-email-sent')).toBeVisible();
      const kept = await withOwner(async (sql) => (await sql<{ n: number }[]>`
        select count(*)::int as n from care_messages where user_id = ${who.userId}::uuid and org_id = ${org.orgId}::uuid and subject = 'Fitting day'`)[0]?.n ?? 0);
      expect(kept).toBe(1);

      await page.getByTestId('care-strip-care').click();
      await expect(page.getByTestId('support-panel')).toBeVisible();
      await expect(page.getByTestId('support-panel')).not.toContainText(GUEST_REFUSED);
      await expect(page.getByTestId('care-training')).toBeVisible();
      await expect(page.getByTestId('care-training')).not.toContainText(GUEST_REFUSED);
      // The mail's state and the training videos were read, not refused.
      await expect(page.getByTestId('ask-email-sent')).toContainText(/Sent|Sending|not set up/);
      expect(refused, 'Customer care asked the API for something it refused a guest').toEqual([]);
    } finally { await close(); }
  });
});

test('a role with a studio of its own has the four every role gets, and each opens', async ({ browser }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('own-studio-tools');
  const who = await memberOf(org, { name: 'House Owner', persona: 'production', role: 'designer' });
  const { page, close } = await browserFor(browser, who);
  try {
    await page.goto('/home');
    await pageReady(page);
    const expected = drawnFor('production', 'designer');
    const links = await sidebarLinks(page, expected.length);
    const tools = links.filter((l) => (EVERY_ROLE_TOOLS as readonly string[]).includes(l.key));
    expect(tools.map((l) => l.key).sort()).toEqual([...EVERY_ROLE_TOOLS].sort());
    await eachOpens(page, tools);
  } finally { await close(); }
});

/*
 * A REFUSAL IS NOT AN OUTAGE (before the deploy, 23 November 2026). A production's own pages are the
 * costume team's, and the API refuses a guest there (403). Drawn as "Cannot reach the breakdown service",
 * that told a production house to start an API that was running; it is now said as what it is, with the
 * way to the production that is theirs — the house's portal.
 */
test('a production house that opens a production’s own pages is told they are not open to it, and led to its portal', async ({ browser }) => {
  const org = await seedOrg('guest-project-page');
  const who = await guestOf(org, { name: 'Guest House', persona: 'production', role: 'production_house' });
  const { page, close } = await browserFor(browser, who);
  try {
    for (const path of [`/projects/${org.projectId}`, `/projects/${org.projectId}/cast`]) {
      await page.goto(path);
      await pageReady(page);
      await expect(page.getByTestId('project-no-access'), `${path} does not say it is not open`).toBeVisible();
      await expect(page.getByTestId('api-unreachable'), `${path} draws the refusal as an outage`).toHaveCount(0);
      await expect(page.getByTestId('project-no-access-way')).toHaveAttribute('href', `/portal/house/${org.projectId}`);
    }
    await page.getByTestId('project-no-access-way').click();
    await expect(page).toHaveURL(new RegExp(`/portal/house/${org.projectId}$`));
    await expect(page.getByTestId('house-tab-looks')).toBeVisible();
  } finally { await close(); }
});

test('a guest who opens one of the studio\'s own pages by its address is told it is not open to them, never shown an outage', async ({ browser }) => {
  const org = await seedOrg('guest-studio-page');
  const who = await guestOf(org, { name: 'Guest House', persona: 'production', role: 'production_house' });
  const { page, close } = await browserFor(browser, who);
  try {
    // Four of the 12 December sweep's: each drew "API UNREACHABLE" for a house that typed its address.
    // The studio's list of productions and its New project share the key of a production's own page, which a
    // guest does open (it answers with the way to the portal), so they are marked the studio's on the page itself.
    for (const path of ['/notes', '/call-sheets', '/characters', '/budget', '/plans', '/account/billing', '/projects', '/projects/new']) {
      await page.goto(path);
      await pageReady(page);
      await expect(page.getByTestId('guest-not-open'), `${path} does not say it is not open`).toBeVisible();
      await expect(page.getByTestId('api-unreachable'), `${path} draws the refusal as an outage`).toHaveCount(0);
      // Nor does the page's own crumb say its refused read "could not be read" above the panel that says why.
      await expect(page.locator('main'), `${path} still reports a failed read`).not.toContainText(/could not be read/i);
    }
    // Its way out is home, which for a house is its portal.
    await page.getByTestId('guest-not-open-way').click();
    await expect(page).toHaveURL(/\/portal\/house/);
    // A page a guest does reach is untouched.
    await page.goto('/discussion');
    await pageReady(page);
    await expect(page.getByTestId('guest-not-open')).toHaveCount(0);
  } finally { await close(); }
  // The studio's own member opens the same page as ever.
  const { page: own, close: closeOwn } = await browserFor(browser, org);
  try {
    await own.goto('/notes');
    await pageReady(own);
    await expect(own.getByTestId('notepad-text')).toBeVisible();
    await expect(own.getByTestId('guest-not-open')).toHaveCount(0);
  } finally { await closeOwn(); }
});

/*
 * THE TRANSCRIPT'S PRINT PAGE (the 18 December large-data crawl). A house that typed its address read "The
 * transcripts could not be read; refresh to try again": its two reads were refused, and refreshing never prints it.
 * It now says the page is not open to it, as /transcription does; and with no transcript chosen, the studio's own
 * member is told what to do rather than "No such transcript."
 */
test('the transcript print page tells a guest it is not open to them, and a member with no transcript chosen what to do', async ({ browser }) => {
  const org = await seedOrg('guest-transcript-print');
  const who = await guestOf(org, { name: 'Guest House', persona: 'production', role: 'production_house' });
  const { page, close } = await browserFor(browser, who);
  try {
    await page.goto('/transcription/print?transcript=anything');
    await expect(page.getByTestId('print-not-open')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/could not be read/i);
  } finally { await close(); }
  const { page: own, close: closeOwn } = await browserFor(browser, org);
  try {
    await own.goto('/transcription/print');
    await expect(own.getByTestId('transcript-print-none')).toBeVisible();
    await expect(own.getByTestId('print-not-open')).toHaveCount(0);
  } finally { await closeOwn(); }
});

/*
 * A LOOK WAITING FOR A GUEST OPENS ON ITS PRODUCTION'S LOOK REVIEWS (the guest sweep, 12 December 2026). The chip
 * in Needs you opened the costume's printed sheet, which is the studio's: a production house following it from its
 * own Home read "Could not load this character." It now opens the production's look reviews at that look, where the
 * house gives its approval. Addressed by the review's and the costume's identities, never by text.
 */
test('a look waiting for a production house opens on its production\'s look reviews, never the studio\'s costume sheet', async ({ browser }) => {
  const org = await seedOrg('guest-look-chip');
  const { costume, review } = await withOwner(async (sql) => {
    const vesna = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
    const c = (await sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${vesna}::uuid, 'Travel coat') returning id`)[0]?.id ?? '';
    const sha = createHash('sha256').update(`guest-look-${org.orgId}`).digest('hex');
    const file = (await sql<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${org.orgId}::uuid, 'picture', ${`orgs/${org.orgId}/org/${sha}`}, ${sha}, 10, 'image/png', 'coat.png', ${org.userId}::uuid) returning id`)[0]?.id ?? '';
    const r = (await sql<{ id: string }[]>`insert into look_reviews (org_id, costume_id, picture_file_id, created_by)
      values (${org.orgId}::uuid, ${c}::uuid, ${file}::uuid, ${org.userId}::uuid) returning id`)[0]?.id ?? '';
    return { costume: c, review: r };
  });
  expect(costume).not.toBe('');
  expect(review).not.toBe('');
  const who = await guestOf(org, { name: 'Guest Approver', persona: 'production', role: 'production_house' });
  const { page, close } = await browserFor(browser, who);
  try {
    await page.goto('/home');
    const item = page.getByTestId('needs-you').locator(`[data-testid="needs-source"][data-source="looks"] [data-item="${review}"]`);
    const chip = item.getByTestId('needs-chip');
    const opens = `/portal/looks/${org.projectId}?look=${costume}`;
    await expect(chip).toHaveAttribute('href', opens);
    await chip.click();
    await expect(page).toHaveURL((u) => `${u.pathname}${u.search}` === opens);
    await expect(page.locator(`[data-testid="lrv-look"][data-look="${costume}"]`)).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('main')).not.toContainText('Could not load this character');
  } finally { await close(); }
});

/*
 * A GUEST'S GROUP PAGE IS ITS SIDE MENU'S CARD (the UI sweep, 9 December 2026). A production house invited to a
 * studio has two subjects in its side menu's My Space, and the card's title opened a page listing the designer's
 * fourteen tools, each one refused. The page now holds the account's own subjects, and a group of his the account
 * has nothing in is not a page. The subjects are read from the role table (lib/role-nav.ts), never a copy.
 */
test('a production guest’s My Space page holds its side menu’s subjects, and none of the studio’s', async ({ browser }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('guest-hub');
  const who = await guestOf(org, { name: 'Guest Hub', persona: 'production', role: 'production_house' });
  const groups = toStudioGroups(sidebarFor('production', 'guest'));
  const mine = (groups.find((g) => g.slug === 'my-space')?.items ?? []).map((i) => i.key).sort();
  expect(mine, 'the role table gives this guest nothing in My Space').not.toEqual([]);
  const empty = STUDIO_SIDE.filter((s) => s.hub !== false && !groups.some((g) => g.slug === s.slug && g.items.length > 0)).map((s) => s.slug);
  expect(empty, 'every group of his has something for this guest, so there is nothing to refuse').not.toEqual([]);
  const { page, close } = await browserFor(browser, who);
  try {
    await page.goto('/studio/my-space');
    await pageReady(page);
    await expect(page.getByTestId('studio-hub-my-space')).toBeVisible();
    const cards = page.locator('[data-testid="studio-hub-my-space"] a[data-testid^="studio-card-"]');
    await expect(cards).toHaveCount(mine.length);
    const links = await cards.evaluateAll((els) => els.map((e) => ({ key: (e.getAttribute('data-testid') ?? '').replace(/^studio-card-/, ''), href: e.getAttribute('href') ?? '' })));
    expect(links.map((l) => l.key).sort()).toEqual(mine);
    await expect(page.getByTestId('studio-card-projects'), 'the studio’s Projects offered to a guest').toHaveCount(0);
    // The kinds of production to start one with: a guest starts none.
    await expect(page.getByTestId('studio-content-types')).toHaveCount(0);
    for (const slug of empty) {
      const r = await page.goto(`/studio/${slug}`);
      expect(r?.status(), `/studio/${slug}, where this guest has nothing, is drawn as a page`).toBe(404);
      // …and the 404 says what it means, with the way back, rather than "This page could not be found".
      await expect(page.getByTestId('studio-group-not-open')).toBeVisible();
      await expect(page.getByTestId('studio-group-not-open').getByRole('link', { name: 'Go to My Space' })).toHaveAttribute('href', '/studio/my-space');
    }
    await eachOpens(page, links);
  } finally { await close(); }
});
