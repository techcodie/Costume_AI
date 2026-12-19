/**
 * UPDATE 5 · PROMPT 8 — the portals, in real browsers, one per person.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - a cast member sees exactly their production and their character's
 *     scenes (counted, then listed by key), the scene's text, and their look's
 *     picture; on the look there is NO approve button, and they can send notes;
 *   - a director approves from their own portal; the status reads Approved in
 *     the director's view, the cast member's scene, and the designer's desk;
 *     the cast member is told on their bell;
 *   - the house portal's counts equal counts read from the database here
 *     (the KPI count asserted before the values);
 *   - both portals' posters name the production's content type by its label,
 *     not "Production" (before the deploy, 23 November 2026);
 *   - a cast member's shared chart appears on the character's measurements
 *     page and is NOT copied until somebody presses Copy;
 *   - the cast member's gallery keeps a picture on the server.
 *
 * Text is typed key by key (CLAUDE.md: a one-character test asserts nothing).
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { seedOrg, signToken, useSession, type Seeded } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

interface World { org: Seeded; vesna: string; dragutin: string; gown: string; coat: string }

async function world(label: string): Promise<World> {
  const org = await seedOrg(label);
  return withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>) => (await q)[0]?.id ?? '';
    // A content type, as a production made in the app records it (0074) — the posters name it (before the deploy).
    await sql`update projects set director = 'Mira Basu', content_type = 'feature' where id = ${org.projectId}::uuid`;
    const script = await one(sql<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, status)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${randomBytes(32).toString('hex')}, 'fountain', 'test', 'ready') returning id`);
    const vesna = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna') returning id`);
    const dragutin = await one(sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}::uuid, ${org.projectId}::uuid, 'DRAGUTIN', 'Dragutin') returning id`);
    const scenes: [string, string, string[]][] = [
      ['INT. WAR ROOM - NIGHT', 'VESNA studies the map.', ['VESNA', 'DRAGUTIN']],
      ['EXT. RIVER - DAY', 'VESNA walks alone.', ['VESNA']],
      ['INT. OFFICE - DAY', 'DRAGUTIN signs a letter.', ['DRAGUTIN']],
    ];
    for (const [i, [slug, body, cues]] of scenes.entries()) {
      const scene = await one(sql<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
        values (${org.orgId}::uuid, ${org.projectId}::uuid, ${script}::uuid, ${i}, ${1000 * (i + 1)}, ${`${label}-fp-${i}`}, ${`${label}-sfp-${i}`}, 0, ${slug}, ${sql.array(['X'])}, ${body}, 'slug.intext.v1') returning id`);
      for (const cue of cues) {
        await sql`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
          values (${org.orgId}::uuid, ${scene}::uuid, ${cue === 'VESNA' ? vesna : dragutin}::uuid, ${cue}, true, true, 2)`;
      }
    }
    const gown = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name) values (${org.orgId}::uuid, ${org.projectId}::uuid, ${vesna}::uuid, 'Ball gown') returning id`);
    const coat = await one(sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name) values (${org.orgId}::uuid, ${org.projectId}::uuid, ${dragutin}::uuid, 'Greatcoat') returning id`);
    return { org, vesna, dragutin, gown, coat };
  });
}

/** A guest of the studio, on this production in `role`, with their own session. */
async function guest(w: World, name: string, persona: string, role: string, characterId: string | null): Promise<Seeded> {
  return withOwner(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name, persona) values (${`${name.toLowerCase()}-${randomBytes(4).toString('hex')}@portal.e2e`}, ${name}, ${persona}) returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${w.org.orgId}::uuid, ${userId}::uuid, 'guest')`;
    await sql`insert into project_members (org_id, project_id, user_id, role, character_id) values (${w.org.orgId}::uuid, ${w.org.projectId}::uuid, ${userId}::uuid, ${role}, ${characterId})`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${w.org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...w.org, userId, token: signToken(userId, s?.id ?? '') };
  });
}

async function as(browser: Browser, who: Seeded): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  await useSession(context, who);
  return { page: await context.newPage(), close: () => context.close() };
}

test('a cast member sees their own production and cannot approve; a director approves, and it reads Approved everywhere', async ({ page, context, browser }) => {
  const w = await world('portal-cast');
  await useSession(context, w.org);
  const actor = await guest(w, 'Ana', 'cast', 'cast', w.vesna);
  const director = await guest(w, 'Mira', 'director', 'director', null);

  // The costume team puts a picture on the gown.
  await page.goto(`/projects/${w.org.projectId}/looks?character=${w.vesna}&look=${w.gown}`);
  await page.getByTestId('lrv-upload').setInputFiles({ name: 'gown.png', mimeType: 'image/png', buffer: png(12, 16, [120, 40, 60]) });
  await expect(page.getByTestId('lrv-image')).toBeVisible();

  const a = await as(browser, actor);
  try {
    await a.page.goto('/portal/cast');
    await expect(a.page.getByTestId('nav-portal-cast')).toHaveAttribute('aria-current', 'page');
    await expect(a.page.getByTestId('portal-production')).toHaveCount(1);
    await expect(a.page.getByTestId('portal-production')).toHaveAttribute('data-project', w.org.projectId);
    await expect(a.page.getByTestId('portal-production')).toContainText('You play Vesna');
    await expect(a.page.getByTestId('portal-production-type')).toHaveText('Feature Film');
    await expect(a.page.getByTestId('portal-kpi')).toHaveCount(4);
    await expect(a.page.locator('[data-testid="portal-kpi"][data-kpi="scenes"] b')).toHaveText('2');

    await a.page.getByTestId('portal-production').click();
    await expect(a.page.getByTestId('portal-scene')).toHaveCount(2);
    await expect(a.page.getByTestId('portal-scene').evaluateAll((els) => els.map((e) => e.getAttribute('data-scene')))).resolves.toEqual(['p:portal-cast-fp-0', 'p:portal-cast-fp-1']);
    // This script prints no scene numbers: the label is our count, and says so.
    await expect(a.page.locator('[data-testid="portal-scene"][data-scene="p:portal-cast-fp-0"]')).toContainText('#1 (our count)');
    await a.page.locator('[data-testid="portal-tab"][data-tab="costars"]').click();
    await expect(a.page.getByTestId('portal-costar')).toHaveText(['Dragutin']);
    await a.page.locator('[data-testid="portal-tab"][data-tab="scenes"]').click();

    await a.page.locator('[data-testid="portal-scene"][data-scene="p:portal-cast-fp-0"]').click();
    await expect(a.page.getByTestId('portal-scene-text')).toHaveText('VESNA studies the map.');
    const mine = a.page.locator(`[data-testid="portal-scene-look"][data-look="${w.gown}"]`);
    await expect(mine.getByTestId('portal-look-status')).toHaveText('Suggested');
    await expect(mine.getByRole('img', { name: 'Ball gown' })).toBeVisible();
    await expect(a.page.locator(`[data-testid="portal-scene-look"][data-look="${w.coat}"]`)).toContainText('Dragutin');

    // On the look: notes, yes; approve, absent.
    await mine.getByRole('link', { name: 'Open the review' }).click();
    await expect(a.page.getByTestId('lrv-review')).toHaveAttribute('data-look', w.gown);
    await expect(a.page.getByTestId('lrv-as')).toHaveText('You write as Cast: your role on this production.');
    await expect(a.page.getByTestId('lrv-approve')).toHaveCount(0);
    await expect(a.page.getByTestId('lrv-upload')).toHaveCount(0);
    await a.page.getByTestId('lrv-add-marker').click();
    await a.page.locator('[data-testid="lrv-marker"][data-n="1"]').getByTestId('lrv-marker-note').pressSequentially('Tight at the waist');
    await a.page.getByTestId('lrv-keep').click();
    await expect(a.page.getByTestId('lrv-round')).toContainText('as Cast');
    await expect(a.page.getByTestId('lrv-status')).toHaveText('Changes requested');

    // The director approves from their own portal.
    const d = await as(browser, director);
    try {
      await d.page.goto('/portal/reviews');
      await expect(d.page.getByTestId('portal-production')).toHaveCount(1);
      await expect(d.page.getByTestId('portal-awaiting')).toHaveText('1 of 2 looks awaiting notes');
      await d.page.getByTestId('portal-production').click();
      await d.page.locator(`[data-testid="lrv-look"][data-look="${w.gown}"]`).click();
      await expect(d.page.getByTestId('lrv-as')).toHaveText('You write as Director: your role on this production.');
      await d.page.getByTestId('lrv-approve').click();
      await expect(d.page.getByTestId('lrv-status')).toHaveText('Approved');
      await expect(d.page.locator('[data-testid="lrv-round"][data-kind="approved"]')).toContainText('as Director');
    } finally {
      await d.close();
    }

    // Approved everywhere, and the cast member is told.
    await a.page.goto(`/portal/cast/${w.org.projectId}/scenes/${encodeURIComponent('p:portal-cast-fp-0')}`);
    await expect(a.page.locator(`[data-testid="portal-scene-look"][data-look="${w.gown}"]`).getByTestId('portal-look-status')).toHaveText('Approved');
    await expect(a.page.getByTestId('bell-count')).toHaveText('1');
    await page.reload();
    await expect(page.getByTestId('lrv-status')).toHaveText('Approved');
    // Another scene of the production, not theirs, reads absent.
    await a.page.goto(`/portal/cast/${w.org.projectId}/scenes/${encodeURIComponent('p:portal-cast-fp-2')}`);
    await expect(a.page.getByTestId('portal-unread')).toContainText('scene not found');
  } finally {
    await a.close();
  }
});

test('the house portal counts what the database holds, and decides a sent proposal', async ({ browser }) => {
  const w = await world('portal-house');
  const house = await guest(w, 'Hari', 'production', 'production_house', null);
  await withOwner((sql) => sql`insert into proposals (org_id, project_id, status, created_by, sent_at) values (${w.org.orgId}::uuid, ${w.org.projectId}::uuid, 'sent', ${w.org.userId}::uuid, now())`);
  const [db] = await withOwner((sql) => sql<{ characters: number; looks: number }[]>`
    select (select count(*)::int from characters where project_id = ${w.org.projectId}::uuid) as characters,
           (select count(*)::int from costumes where project_id = ${w.org.projectId}::uuid) as looks`);
  const h = await as(browser, house);
  try {
    await h.page.goto('/portal/house');
    await expect(h.page.getByTestId('nav-portal-house')).toHaveAttribute('aria-current', 'page');
    await expect(h.page.getByTestId('portal-kpi')).toHaveCount(4);
    const kpi = (k: string) => h.page.locator(`[data-testid="portal-kpi"][data-kpi="${k}"] b`);
    await expect(kpi('productions')).toHaveText('1');
    await expect(kpi('characters')).toHaveText(String(db?.characters));
    await expect(kpi('approved')).toHaveText(`0 of ${db?.looks}`);
    await expect(kpi('notes')).toHaveText('0');
    await expect(h.page.getByTestId('portal-production')).toHaveCount(1);
    await expect(h.page.getByTestId('portal-production-type')).toHaveText('Feature Film');
    await h.page.getByTestId('portal-production').click();
    await expect(h.page.getByTestId('portal-proposal')).toHaveAttribute('data-status', 'sent');
    await h.page.getByTestId('portal-accept').click();
    await expect(h.page.getByTestId('portal-proposal')).toHaveAttribute('data-status', 'accepted');
    const [p] = await withOwner((sql) => sql<{ status: string }[]>`select status from proposals where project_id = ${w.org.projectId}::uuid`);
    expect(p?.status).toBe('accepted');
    // The house approves a look too — on the Looks tab of its workspace (preview36 completion).
    await h.page.getByTestId('house-tab-looks').click();
    await h.page.locator(`[data-testid="lrv-look"][data-look="${w.coat}"]`).click();
    await expect(h.page.getByTestId('lrv-approve')).toBeVisible();
  } finally {
    await h.close();
  }
});

test('a shared chart is shown on the character page and copied only when Copy is pressed; the gallery keeps a picture', async ({ page, context, browser }) => {
  const w = await world('portal-chart');
  await useSession(context, w.org);
  const actor = await guest(w, 'Ana', 'cast', 'cast', w.vesna);
  const a = await as(browser, actor);
  try {
    await a.page.goto('/me/measurements');
    await a.page.getByTestId('me-make-master').click();
    const master = a.page.locator('[data-testid="me-set"][data-kind="master"]');
    await expect(master).toHaveCount(1);
    const chest = master.locator('[data-testid="me-field"][data-field="chest"]');
    await chest.pressSequentially('34.5');
    await expect(chest).toHaveValue('34.5');
    await master.getByTestId('me-save').click();
    await expect(master.getByRole('status')).toHaveText('Saved.');
    await a.page.locator(`[data-testid="me-make-project"][data-project="${w.org.projectId}"]`).click();
    const chart = a.page.locator('[data-testid="me-set"][data-kind="project"]');
    await expect(chart.locator('[data-testid="me-field"][data-field="chest"]')).toHaveValue('34.5');
    await chart.getByTestId('me-share').click();
    await expect(chart.getByTestId('me-shared')).toContainText('Shared');

    await a.page.goto('/me/gallery');
    await a.page.getByTestId('gallery-file').setInputFiles({ name: 'role.png', mimeType: 'image/png', buffer: png(8, 8, [40, 90, 120]) });
    await a.page.locator('[data-testid="gallery-field"][data-field="movie"]').pressSequentially('Monsoon Letters');
    await a.page.getByTestId('gallery-add').click();
    await expect(a.page.getByTestId('gallery-item')).toHaveCount(1);
    await a.page.reload();
    await expect(a.page.getByTestId('gallery-item')).toHaveCount(1);
    await expect(a.page.getByTestId('gallery-item').getByRole('img', { name: 'My role, Monsoon Letters' })).toBeVisible();
  } finally {
    await a.close();
  }

  await page.goto(`/characters/${w.vesna}/measurements`);
  await expect(page.getByTestId('shared-chart')).toHaveCount(1);
  await expect(page.getByTestId('shared-chart')).toContainText('Ana’s own chart, shared');
  await expect(page.locator('[data-testid="shared-chart"] dd[data-field="chest"]')).toHaveText('34.5');
  const before = await withOwner((sql) => sql`select 1 from character_measurements where character_id = ${w.vesna}::uuid`);
  expect(before).toHaveLength(0);
  await page.getByTestId('shared-chart-copy').click();
  await expect(page.getByTestId('shared-chart-note')).toContainText('Copied 1 measurement into');
  const [m] = await withOwner((sql) => sql<{ chest_cm: string }[]>`select chest_cm from character_measurements where character_id = ${w.vesna}::uuid`);
  expect(Number(m?.chest_cm)).toBe(87.6);
});
