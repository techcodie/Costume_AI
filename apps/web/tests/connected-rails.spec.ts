/**
 * ══ EVERY HUB SHOWS WHAT IS CONNECTED TO IT, WITH REAL COUNTS (Update 5, Prompt 15b) ══
 *
 * A fresh organisation is seeded with one of each record, linked the way the
 * app links them. Then the walk goes hub to hub BY CLICKING rail chips only —
 * production → character → actor → back to the character → costume → its
 * specification → the moodboard → the tailor request → the workshop. A chip
 * that is missing fails the walk where it was needed.
 *
 * Counts are asserted against the seed (what this test wrote), never against
 * the page's own arithmetic. Records are addressed by `data-identity`, never
 * by their names, which a script repeats.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession } from './fixtures';
import { FP, seedHubs } from './hub-seed';

/** The rail's section, by key; its count read only after the rail has rendered (a one-shot read is never the first touch). */
async function expectCount(page: Page, key: string, count: string): Promise<void> {
  const section = page.getByTestId('connected').locator(`[data-section="${key}"]`);
  await expect(section).toHaveAttribute('data-state', 'ok');
  await expect(section.getByTestId(`conn-${key}-count`)).toHaveText(count);
}

/** Click the chip for one record in one section, by identity. */
async function clickChip(page: Page, key: string, identity: string): Promise<void> {
  await page.getByTestId('connected').locator(`[data-section="${key}"] [data-identity="${identity}"]`).click();
}

test('the eight hubs, walked by their rails alone', async ({ page, context }) => {
  const org = await seedOrg('rails');
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(context, org);
  /* The costume is made through the API, as the editor makes it: its config is
     normalised there and its scene key derived from the scene it starts in. */
  const made = await page.request.post(`/api/characters/${s.vesna}/costumes`, { data: { name: 'Wedding', sceneId: s.scenes[1] } });
  expect(made.status(), await made.text()).toBe(201);
  const costume = (await made.json() as { id: string }).id;

  // 1 · Production
  await page.goto(`/projects/${org.projectId}`);
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', 'production');
  await expectCount(page, 'characters', '2');
  await expectCount(page, 'scenes', '2');
  await expectCount(page, 'costumes', '1');
  await expectCount(page, 'measured', '0 of 2');
  await expectCount(page, 'tailor-requests', '1');
  await expect(page.getByTestId('connected').locator('[data-section="research"] .conn__none')).toHaveText('None yet');
  // Scenes are chips into Scene Studio by key.
  await expect(page.getByTestId('connected').locator(`[data-section="scenes"] [data-identity="p:${FP(0)}"]`))
    .toHaveAttribute('href', `/scenes/p%3A${FP(0)}?script=${s.script}`);
  await clickChip(page, 'characters', s.vesna);

  // 2 · Character
  await expect(page).toHaveURL(new RegExp(`/characters/${s.vesna}$`));
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', 'character');
  await expectCount(page, 'scenes', '2');
  await expectCount(page, 'co-stars', '1');
  await expectCount(page, 'production', '1');
  await clickChip(page, 'actor', s.performer);

  // 3 · Actor
  await expect(page).toHaveURL(new RegExp(`/actors/${s.performer}$`));
  await expect(page.getByTestId('actor-page')).toBeVisible();
  await expectCount(page, 'characters', '1');
  await clickChip(page, 'characters', s.vesna);
  await expect(page).toHaveURL(new RegExp(`/characters/${s.vesna}$`));
  await clickChip(page, 'costumes', costume);

  // 4 · Costume (its sheet)
  await expect(page).toHaveURL(new RegExp(`/characters/${s.vesna}/costumes/${costume}/sheet$`));
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', 'costume');
  await expectCount(page, 'tailor-requests', '1');
  await clickChip(page, 'specifications', s.spec);

  // 5 · Specification
  await expect(page).toHaveURL(new RegExp(`/measurements/specs/${s.spec}$`));
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', 'specification');
  await clickChip(page, 'character', s.vesna);
  await clickChip(page, 'moodboard', s.board);

  // 6 · Moodboard
  await expect(page).toHaveURL(new RegExp(`/moodboards\\?board=${s.board}$`));
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', 'moodboard');
  await expect(page.locator(`[data-testid="moodboards-board"][data-board="${s.board}"]`)).toHaveAttribute('data-open', 'true');
  await clickChip(page, 'characters', s.vesna);
  await clickChip(page, 'tailor-requests', s.request);

  // 7 · Tailor request
  await expect(page).toHaveURL(new RegExp(`/tailor-requests/${s.request}$`));
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', 'tailor-request');
  await expect(page.getByTestId('connected').locator('[data-section="characters"] [data-identity]'))
    .toHaveAttribute('href', `/characters/${s.vesna}/fit-card`);
  await clickChip(page, 'workshop', s.vendor);

  // 8 · Workshop
  await expect(page).toHaveURL(new RegExp(`/vendors/${s.vendor}$`));
  await expect(page.getByTestId('connected')).toHaveAttribute('data-hub', 'vendor');
  await expectCount(page, 'tailor-requests', '1');
  await expectCount(page, 'productions', '1');
});

test('the actor page is reached from the families board, by clicking', async ({ page, context }) => {
  const org = await seedOrg('rails-actor');
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(context, org);
  await page.goto('/measurements/families');
  await page.locator(`[data-testid="actor-row"][data-performer="${s.performer}"]`).getByTestId('actor-open').click();
  await expect(page).toHaveURL(new RegExp(`/actors/${s.performer}$`));
  await expect(page.getByTestId('actor-plays').locator(`[data-identity="${s.vesna}"]`)).toBeVisible();
});

test('a character of another production offers the switch, never "not found"', async ({ page, context }) => {
  const org = await seedOrg('rails-elsewhere');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let other = '';
  let character = '';
  try {
    other = (await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'The Other Film') returning id`)[0]?.id ?? '';
    character = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${other}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await useSession(context, org);
  await page.goto(`/characters/${character}`);
  await expect(page.getByTestId('record-elsewhere')).toHaveAttribute('data-project', other);
  await page.getByTestId('record-elsewhere-switch').click();
  await expect(page.getByTestId('character-name')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}$`));
});

test('a costume stored with the default empty config still opens its sheet', async ({ page, context }) => {
  const org = await seedOrg('rails-empty-config');
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let character = '';
  let costume = '';
  try {
    character = (await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
    costume = (await sql<{ id: string }[]>`insert into costumes (org_id, project_id, character_id, name)
      values (${org.orgId}, ${org.projectId}, ${character}, 'Bare') returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
  await useSession(context, org);
  await page.goto(`/characters/${character}/costumes/${costume}/sheet`);
  await expect(page.getByTestId('costume-sheet')).toBeVisible();
});
