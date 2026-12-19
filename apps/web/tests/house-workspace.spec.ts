/**
 * PREVIEW36 COMPLETION — one production, as its production house reads it
 * (preview36 `renderPH` → `renderPW`; components/HouseWorkspace.tsx).
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - the house a production linked opens it from its portal and reads its
 *     team, its scenes and characters, one scene, one character and its
 *     script — each counted before anything inside it is read, each scene,
 *     character and look matched by its id, never by its place or its words
 *     (a script repeats itself; CLAUDE.md's fourth shape);
 *   - what the house is not shown is absent: no team member's phone number,
 *     no money, no way to edit;
 *   - a house of ANOTHER production in the same studio opening this one's
 *     address gets the "not linked" panel and none of the workspace;
 *   - every view fits 320px without the page scrolling sideways.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { pageReady, seedOrg, signToken, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

interface World { org: Seeded; other: string; vesna: string; dragutin: string; gown: string; coat: string; keys: string[] }

async function world(label: string): Promise<World> {
  const org = await seedOrg(label);
  return withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>) => (await q)[0]?.id ?? '';
    const other = await one(sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}::uuid, 'Another Film') returning id`);
    const script = await one(sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`);
    const vesna = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`);
    const dragutin = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'DRAGUTIN', 'Dragutin') returning id`);
    // Two scenes share a heading on purpose: a scene is found by its key, never by its words.
    const scenes: [string, string, string[]][] = [
      ['INT. WAR ROOM - NIGHT', 'VESNA studies the map.', ['VESNA', 'DRAGUTIN']],
      ['EXT. RIVER - DAY', 'VESNA walks alone.', ['VESNA']],
      ['INT. WAR ROOM - NIGHT', 'DRAGUTIN signs a letter.', ['DRAGUTIN']],
    ];
    const keys: string[] = [];
    for (const [i, [slug, body, cues]] of scenes.entries()) {
      const fp = randomBytes(16).toString('hex');
      keys.push(`p:${fp}`);
      const scene = await one(sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script}::uuid, ${i}, ${1000 * (i + 1)}, ${fp}, ${`${label}-sfp-${i}`}, ${i === 2 ? 1 : 0}, ${slug}, ${sql.array(['X'])}, ${body}, 'slug.intext.v1') returning id`);
      for (const cue of cues) {
        await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
          values (${org.orgId}::uuid, ${scene}::uuid, ${cue === 'VESNA' ? vesna : dragutin}::uuid, ${cue}, true, true, 2)`;
      }
    }
    const performer = await one(sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${org.orgId}::uuid, 'Mira Kapoor', ${org.userId}::uuid) returning id`);
    await sql`insert into character_performers (character_id, performer_id, org_id, linked_by) values (${vesna}::uuid, ${performer}::uuid, ${org.orgId}::uuid, ${org.userId}::uuid)`;
    const gown = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name, scene_key, config) values
      (${org.orgId}::uuid, ${org.projectId}::uuid, ${vesna}::uuid, 'Ball gown', ${keys[0] ?? ''}, ${sql.json({ components: { top: 'Silk bodice', bottom: 'Full skirt' }, accessories: ['Gloves'] })}) returning id`);
    const coat = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name, scene_key, config) values
      (${org.orgId}::uuid, ${org.projectId}::uuid, ${dragutin}::uuid, 'Greatcoat', ${keys[0] ?? ''}, ${sql.json({ components: { outerwear: 'Wool greatcoat' } })}) returning id`);
    const lead = await one(sql<{ id: string }[]>`insert into project_team_members (org_id, project_id, client_id, position, name, role, department, mobile, email, created_by)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${`${label}-lead`}, 0, 'Asha Rao', 'Costume designer', 'Costume', '+91 90000 00001', 'asha@team.e2e', ${org.userId}::uuid) returning id`);
    await sql`insert into project_team_members (org_id, project_id, client_id, position, name, role, department, mobile, reports_to, created_by)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${`${label}-assist`}, 1, 'Dev Patil', 'Assistant designer', 'Costume', '+91 90000 00002', ${lead}::uuid, ${org.userId}::uuid)`;
    await sql`insert into proposals (org_id, project_id, status, created_by, sent_at) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'sent', ${org.userId}::uuid, now())`;
    return { org, other, vesna, dragutin, gown, coat, keys };
  });
}

/** A production house invited to `projectId`, a guest of the studio with its own session. */
async function house(w: World, name: string, projectId: string): Promise<Seeded> {
  return withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name, persona) values (${`${name.toLowerCase()}-${randomBytes(4).toString('hex')}@house.e2e`}, ${name}, 'production') returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${w.org.orgId}::uuid, ${userId}::uuid, 'guest')`;
    await sql`insert into project_members (org_id, project_id, user_id, role) values (${w.org.orgId}::uuid, ${projectId}::uuid, ${userId}::uuid, 'production_house')`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${w.org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...w.org, userId, token: signToken(userId, s?.id ?? '') };
  });
}

async function as(browser: Browser, who: Seeded, width?: number): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext(width === undefined ? {} : { viewport: { width, height: 800 } });
  await useSession(context, who);
  return { page: await context.newPage(), close: () => context.close() };
}

/** The page does not scroll sideways — read after the content it measures is on screen. */
async function noSidewaysScroll(page: Page, where: string): Promise<void> {
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll, `${where} at 320px scrolls sideways (${widths.scroll} > ${widths.client})`).toBeLessThanOrEqual(widths.client + 1);
}

test('the house a production linked reads its team, scenes, characters and script — and nothing it is not shown', async ({ browser }) => {
  const w = await world('house-ws');
  const hari = await house(w, 'Hari', w.org.projectId);
  const h = await as(browser, hari);
  try {
    const page = h.page;
    await page.goto('/portal/house');
    await pageReady(page);
    await page.locator(`[data-testid="portal-production"][data-project="${w.org.projectId}"]`).click();
    await expect(page.getByTestId('house-workspace')).toHaveAttribute('data-tab', 'team');
    await expect(page.getByTestId('house-workspace')).toHaveAttribute('data-project', w.org.projectId);
    // The tabs' counts are the database's: two in the team, three scenes, two looks, none waiting for notes.
    await expect(page.getByTestId('house-tab-team-count')).toHaveText('2');
    await expect(page.getByTestId('house-tab-breakdown-count')).toHaveText('3');
    await expect(page.getByTestId('house-tab-looks-count')).toHaveText('2');
    await expect(page.getByTestId('house-tab-review-count')).toHaveText('0');
    await expect(page.getByTestId('portal-proposal')).toHaveAttribute('data-status', 'sent');

    // Team: the tree and the cards, by member id; no phone number or email anywhere on the page.
    await expect(page.getByTestId('house-team-card')).toHaveCount(2);
    await expect(page.getByTestId('house-team-node')).toHaveCount(2);
    const lead = page.locator('[data-testid="house-team-node"][data-member="house-ws-lead"]');
    await expect(lead.locator('[data-testid="house-team-node"][data-member="house-ws-assist"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="house-team-card"][data-member="house-ws-assist"]')).toContainText('Assistant designer · Costume');
    await expect(page.getByTestId('house-body-team')).not.toContainText('90000');
    await expect(page.getByTestId('house-body-team')).not.toContainText('asha@team.e2e');
    // Read-only: no field and no button in the tab's body.
    await expect(page.getByTestId('house-body-team').locator('input, textarea, select, button')).toHaveCount(0);

    // Scenes & Characters: three scenes and two characters, counted first.
    await page.getByTestId('house-tab-breakdown').click();
    await expect(page.getByTestId('house-workspace')).toHaveAttribute('data-tab', 'breakdown');
    await expect(page.getByTestId('house-scene')).toHaveCount(3);
    await expect(page.getByTestId('house-character')).toHaveCount(2);
    const kpi = (k: string) => page.locator(`[data-testid="house-kpi"][data-kpi="${k}"] b`);
    await expect(page.getByTestId('house-kpi')).toHaveCount(4);
    await expect(kpi('scenes')).toHaveText('3');
    await expect(kpi('looks')).toHaveText('2');
    await expect(kpi('garments')).toHaveText('4');
    // No printed numbers in this script: each label is our position, and says so.
    await expect(page.locator(`[data-testid="house-scene"][data-scene="${w.keys[1]}"]`)).toContainText('#2 (our count)');
    await expect(page.locator(`[data-testid="house-character"][data-character="${w.vesna}"]`)).toContainText('Mira Kapoor');
    await expect(page.getByTestId('house-body-breakdown')).not.toContainText('₹');

    // The third scene shares the first's heading; it opens as itself.
    await page.locator(`[data-testid="house-scene"][data-scene="${w.keys[2]}"]`).click();
    await expect(page.getByTestId('house-scene-detail')).toHaveAttribute('data-scene', w.keys[2] ?? '');
    await expect(page.getByTestId('house-scene-text')).toContainText('DRAGUTIN signs a letter.');
    await expect(page.getByTestId('house-scene-character')).toHaveCount(1);
    await expect(page.locator(`[data-testid="house-scene-character"][data-character="${w.dragutin}"]`)).toHaveCount(1);

    // The first scene: both speak, and each look's garments are its own list.
    await page.goto(`/portal/house/${w.org.projectId}?tab=breakdown&scene=${encodeURIComponent(w.keys[0] ?? '')}`);
    await expect(page.getByTestId('house-scene-character')).toHaveCount(2);
    await expect(page.locator(`[data-testid="house-scene-character"][data-character="${w.vesna}"]`)).toContainText('Silk bodice');
    await page.locator(`[data-testid="house-scene-character"][data-character="${w.vesna}"]`).click();
    await expect(page.getByTestId('house-character-detail')).toHaveAttribute('data-character', w.vesna);
    await expect(page.getByTestId('house-character-scene')).toHaveCount(2);
    await expect(page.getByTestId('house-character-garments').locator('tbody tr')).toHaveCount(3);
    await expect(page.getByTestId('house-character-garments').locator(`tbody tr[data-look="${w.gown}"]`)).toHaveCount(3);

    // Script: every scene, formatted and raw, counted by key.
    await page.getByTestId('house-tab-script').click();
    await expect(page.getByTestId('house-script')).toHaveAttribute('data-mode', 'formatted');
    await expect(page.getByTestId('house-script-scene')).toHaveCount(3);
    await page.getByTestId('house-script-raw').click();
    await expect(page.getByTestId('house-script')).toHaveAttribute('data-mode', 'raw');
    await expect(page.getByTestId('house-script-text').locator('[data-scene]')).toHaveCount(3);
    await expect(page.getByTestId('house-script-text').locator(`[data-scene="${w.keys[1]}"]`)).toContainText('VESNA walks alone.');

    // Looks: the review desk the house already had, one look chosen by id.
    await page.getByTestId('house-tab-looks').click();
    await expect(page.getByTestId('lrv-look')).toHaveCount(2);
    await page.locator(`[data-testid="lrv-look"][data-look="${w.coat}"]`).click();
    await expect(page.getByTestId('lrv-approve')).toBeVisible();

    // Review: no look has a picture, so none waits for notes — the API's verdict, not a count kept here.
    await page.getByTestId('house-tab-review').click();
    await expect(page.getByTestId('hws-waiting-count')).toHaveText('0');
    // Chat: this production's Discussion room, where a guest is not offered a new group.
    await page.getByTestId('house-tab-chat').click();
    await expect(page.getByTestId('discussion')).toBeVisible();
    // Loaded first (no group yet on this production), so the absence below is read from a finished room.
    await expect(page.getByTestId('room-no-groups')).toBeVisible();
    await expect(page.getByTestId('room-new')).toHaveCount(0);
  } finally {
    await h.close();
  }
});

test('a house of another production gets the "not linked" panel, and every view fits 320px', async ({ browser }) => {
  const w = await world('house-ws-guard');
  const stranger = await house(w, 'Sona', w.other);
  const s = await as(browser, stranger);
  try {
    await s.page.goto(`/portal/house/${w.org.projectId}?tab=breakdown`);
    await expect(s.page.getByTestId('house-portal-unlinked')).toBeVisible();
    await expect(s.page.getByTestId('house-workspace')).toHaveCount(0);
    await expect(s.page.locator('body')).not.toContainText('VESNA studies the map.');
  } finally {
    await s.close();
  }

  const hari = await house(w, 'Hari', w.org.projectId);
  const h = await as(browser, hari, 320);
  try {
    const base = `/portal/house/${w.org.projectId}`;
    for (const [path, ready] of [
      [base, 'house-team-card'],
      [`${base}?tab=breakdown`, 'house-scene'],
      [`${base}?tab=breakdown&scene=${encodeURIComponent(w.keys[0] ?? '')}`, 'house-scene-text'],
      [`${base}?tab=breakdown&character=${w.vesna}`, 'house-character-garments'],
      [`${base}?tab=script`, 'house-script-scene'],
      [`${base}?tab=script&mode=raw`, 'house-script-text'],
    ] as const) {
      await h.page.goto(path);
      await expect(h.page.getByTestId(ready)).not.toHaveCount(0);
      await noSidewaysScroll(h.page, path);
    }
  } finally {
    await h.close();
  }
});

test('the house saving the sent proposal from its printed page counts as a download; the studio\'s own print does not', async ({ browser }) => {
  const w = await world('hws-download');
  const h = await house(w, 'Lantern', w.org.projectId);
  const print = `/projects/${w.org.projectId}/proposal/print`;
  const press = async (page: Page): Promise<unknown> => {
    await expect(page.getByTestId('proposal-sheet')).toBeVisible();
    // The print dialog is stubbed so it never holds the test; what is asserted is the count.
    await page.evaluate(() => { window.print = () => undefined; });
    const [r] = await Promise.all([
      page.waitForResponse((x) => x.request().method() === 'POST' && x.url().endsWith(`/api/portal/house/proposals/${w.org.projectId}/downloaded`)),
      page.getByTestId('proposal-sheet-print').click(),
    ]);
    return r.json();
  };

  // The version kept at sending: what the house reads is what it was sent, not the studio's live row.
  await withOwner(async (sql) => {
    await sql`update proposals set title = 'Changed after sending' where project_id = ${w.org.projectId}::uuid`;
    await sql`insert into proposal_versions (org_id, proposal_id, snapshot, sent_at, created_by)
      select org_id, id, ${sql.json({ title: 'For VESNA', body: ['<h2>The look</h2><p>Wool, worn at the cuffs.</p>', '<p>Second page.</p>'], watermark: null, intro: '', refs: [], timeline: [] })}, now(), created_by
      from proposals where project_id = ${w.org.projectId}::uuid`;
  });

  const theirs = await as(browser, h);
  try {
    // From the house's own workspace, as from the mail: "Open the proposal" is the printed page.
    await theirs.page.goto(`/portal/house/${w.org.projectId}`);
    await expect(theirs.page.getByTestId('portal-proposal-open')).toHaveAttribute('href', print);
    await theirs.page.goto(print);
    await expect(theirs.page.getByTestId('proposal-sheet')).toHaveAttribute('data-for', 'house');
    await expect(theirs.page.getByTestId('proposal-edited-page')).toHaveCount(2);
    await expect(theirs.page.getByTestId('proposal-edited-page').and(theirs.page.locator('[data-page="1"]'))).toContainText('Wool, worn at the cuffs.');
    expect(await press(theirs.page)).toEqual({ counted: true, downloads: 1 });
  } finally {
    await theirs.close();
  }

  const ours = await as(browser, w.org);
  try {
    await ours.page.goto(print);
    expect(await press(ours.page)).toEqual({ counted: false });
    const n = await withOwner(async (sql) => (await sql<{ n: number }[]>`select download_count as n from proposals where project_id = ${w.org.projectId}::uuid`)[0]?.n);
    expect(n).toBe(1);
    await ours.page.goto(`/designer/proposal?project=${w.org.projectId}&tab=send`);
    await pageReady(ours.page);
    const row = ours.page.locator(`[data-testid="proposal-sent-row"][data-project="${w.org.projectId}"]`);
    await expect(row.getByTestId('proposal-downloads')).toHaveText(' · downloaded once');
  } finally {
    await ours.close();
  }
});
