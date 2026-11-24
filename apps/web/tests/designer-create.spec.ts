/**
 * DESIGNER HOME, PART 3 (prototype parity, Prompt 7): Moodboards across
 * productions, Made to Measure, the Measurements Library (saving to the right
 * table, sharing with a workshop), Design & Styling, and the Tech Pack Creator.
 *
 * Each test seeds its own org; rows are addressed by id; text fields are typed
 * with more than one character.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';

import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, signToken, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

// A 1x1 PNG, generated here rather than committed.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

async function people(org: Seeded): Promise<{ characterId: string; performerId: string; clientId: string; vendorId: string }> {
  return withSql(async (sql) => {
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`;
    const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${org.orgId}, 'Mara Quill', ${org.userId}::uuid) returning id`;
    const [k] = await sql<{ id: string }[]>`insert into personal_clients (org_id, name, created_by) values (${org.orgId}, 'B. Asante', ${org.userId}::uuid) returning id`;
    const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${org.orgId}, 'Needle Row', ${org.userId}::uuid) returning id`;
    return { characterId: c?.id ?? '', performerId: p?.id ?? '', clientId: k?.id ?? '', vendorId: v?.id ?? '' };
  });
}

test('moodboards: every board in every production, with its image count and production', async ({ page, context }) => {
  const org = await signedIn(page, context, 'dcr-boards');
  const ids = await withSql(async (sql) => {
    const [p2] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Second Feature') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${p2?.id ?? ''}, 'DRAGUTIN', 'Dragutin') returning id`;
    const [a] = await sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org.orgId}, ${p2?.id ?? ''}, 'character', ${c?.id ?? ''}, 'Dragutin palette', ${org.userId}::uuid) returning id`;
    for (const n of [1, 2]) {
      const sha = `${n}`.repeat(64);
      await sql`insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
        values (${org.orgId}, ${a?.id ?? ''}, ${`orgs/${org.orgId}/projects/${p2?.id ?? ''}/${sha}`}, ${sha}, 100, 'image/png', ${org.userId}::uuid)`;
    }
    return { board: a?.id ?? '' };
  });
  await page.goto('/designer/moodboards');
  await expect(page.getByTestId('designer-moodboard')).toHaveCount(1);
  // preview36's board card: the collage, the name, its pin count (and here the production and character).
  await expect(page.getByTestId(`designer-moodboard-count-${ids.board}`)).toHaveText('2 pins · Second Feature · Dragutin');
  // preview36's panel: + Create board and + Save Pin open Mood board, where boards are made and pictures pinned; the New board tile too.
  await expect(page.getByTestId('designer-moodboards-new')).toHaveAttribute('href', '/moodboards');
  await expect(page.getByTestId('designer-moodboards-save-pin')).toHaveAttribute('href', '/moodboards');
  await expect(page.getByTestId('pin-board-new-tile')).toHaveAttribute('href', '/moodboards');
  // Nothing syncs with Pinterest, and the panel does not say it does.
  await expect(page.getByTestId('designer-moodboards')).not.toContainText('Pinterest');
  // The search is the address's: a board's character finds it, and a word nobody used finds nothing, said so.
  await page.getByTestId('pin-board-search').pressSequentially('Dragutin');
  await page.getByTestId('pin-board-search').press('Enter');
  await expect(page).toHaveURL(/\/designer\/moodboards\?q=Dragutin$/);
  await expect(page.getByTestId('designer-moodboard')).toHaveCount(1);
  await page.goto('/designer/moodboards?q=velvet');
  await expect(page.getByTestId('designer-moodboard')).toHaveCount(0);
  await expect(page.getByTestId('pin-board-none')).toContainText('velvet');
});

test.describe('measurements library', () => {
  test('a character saves to character_measurements and an actor to performer_measurements', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dcr-mlib');
    const { characterId, performerId } = await people(org);
    await page.goto('/designer/measurements');
    await expect(page.getByTestId('mlib')).toHaveAttribute('data-hydrated', 'true');
    // preview36's "Measurement Profiles" card holds the people.
    await expect(page.locator('.dstudio-mlib__profiles').getByRole('heading', { level: 3 })).toHaveText('Measurement Profiles');
    await expect(page.locator(`.dstudio-mlib__profiles [data-testid="mlib-person"][data-person="character:${characterId}"]`)).toHaveCount(1);

    await page.locator(`[data-testid="mlib-person"][data-person="character:${characterId}"]`).click();
    await expect(page.getByTestId('mlib-updated')).toContainText('Never measured');
    await page.getByTestId('mlib-field-chestCm').fill('92.5');
    await page.getByTestId('mlib-field-waistCm').fill('74');
    await page.getByTestId('mlib-save').click();
    await expect(page.getByTestId('mlib-updated')).toContainText('Last updated');

    await page.locator(`[data-testid="mlib-person"][data-person="performer:${performerId}"]`).click();
    await expect(page.getByTestId('mlib-updated')).toContainText('Never measured');
    await page.getByTestId('mlib-field-hipsCm').fill('101');
    await page.getByTestId('mlib-save').click();
    await expect(page.getByTestId('mlib-updated')).toContainText('Last updated');

    const rows = await withSql(async (sql) => ({
      character: await sql<{ chest: string; waist: string }[]>`select chest_cm::text as chest, waist_cm::text as waist from character_measurements where character_id = ${characterId}`,
      performer: await sql<{ hips: string; chest: string | null }[]>`select hips_cm::text as hips, chest_cm::text as chest from performer_measurements where performer_id = ${performerId}`,
    }));
    expect(rows.character).toHaveLength(1);
    expect(Number(rows.character[0]?.chest)).toBe(92.5);
    expect(Number(rows.character[0]?.waist)).toBe(74);
    expect(rows.performer).toHaveLength(1);
    expect(Number(rows.performer[0]?.hips)).toBe(101);
    expect(rows.performer[0]?.chest).toBeNull();
  });

  test('Share with tailor puts the sheet on the workshop’s Measurement Guide; the sheet prints the stored values', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dcr-share');
    const { characterId, vendorId } = await people(org);
    await withSql((sql) => sql`insert into character_measurements (character_id, org_id, project_id, chest_cm, preferred_unit) values (${characterId}, ${org.orgId}, ${org.projectId}, 92, 'cm')`);
    await page.goto('/designer/measurements');
    await pageReady(page);
    await page.locator(`[data-testid="mlib-person"][data-person="character:${characterId}"]`).click();
    await expect(page.getByTestId('mlib-updated')).toContainText('Last updated');
    await page.getByTestId('mlib-share-vendor').selectOption(vendorId);
    await page.getByTestId('mlib-share').click();
    await expect(page.getByText('Shared with Needle Row')).toBeVisible();
    const docs = await withSql((sql) => sql<{ app_path: string }[]>`select app_path from vendor_documents where vendor_id = ${vendorId}`);
    expect(docs.map((d) => d.app_path)).toEqual([`/designer/measurements/sheet?character=${characterId}`]);

    await page.goto(`/vendors/${vendorId}/guide`);
    // Since preview25 (Update 3, Prompt 3b) the guide's study materials sit in a fold below the guide itself.
    await page.getByTestId('study-materials-fold').locator('summary').click();
    await page.getByTestId('doc-sheet').click();
    await expect(page.getByTestId('sheet-print')).toContainText('Measurements — Vesna');
    await expect(page.locator('[data-testid="sheet-print"] tr[data-field="chestCm"]')).toContainText('92');
    await expect(page.locator('[data-testid="sheet-print"] tr[data-field="waistCm"]')).toContainText('—');
    await expect(page.getByTestId('sidebar')).toHaveCount(0);
  });

  test('a personal client is linked to an actor record and then measured there', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dcr-client');
    const { performerId, clientId } = await people(org);
    await page.goto('/designer/measurements');
    await pageReady(page);
    await page.locator(`[data-testid="mlib-person"][data-person="client:${clientId}"]`).click();
    await page.getByTestId('mlib-link-select').selectOption(performerId);
    await page.getByTestId('mlib-link-save').click();
    await expect(page.getByTestId('mlib-save')).toHaveText('Save to the actor record');
    await page.getByTestId('mlib-field-neckCm').fill('38');
    await page.getByTestId('mlib-save').click();
    await expect(page.getByTestId('mlib-updated')).toContainText('Last updated');
    const [row] = await withSql((sql) => sql<{ neck: string }[]>`select neck_cm::text as neck from performer_measurements where performer_id = ${performerId}`);
    expect(Number(row?.neck)).toBe(38);
  });
});

test('made to measure: an actor’s reference image is added and listed', async ({ page, context }) => {
  const org = await signedIn(page, context, 'dcr-m2m');
  const { performerId } = await people(org);
  await page.goto('/designer/made-to-measure');
  await page.locator(`[data-testid="m2m-person"][data-person="performer:${performerId}"]`).click();
  await expect(page.getByTestId('sheet-empty')).toBeVisible();
  await expect(page.getByTestId('references-empty')).toBeVisible();
  await page.getByTestId('references-title').fill('Front, relaxed');
  await page.getByTestId('references-file').setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('reference')).toHaveCount(1);
  await expect(page.getByTestId('reference')).toContainText('Front, relaxed');
});

test('styling: the preview renders, says it is drawn from three sides and is not a 3D render, and a try-on saves', async ({ page, context }) => {
  await signedIn(page, context, 'dcr-styling');
  await page.goto('/designer/styling');
  await pageReady(page);
  await expect(page.getByTestId('styling-preview')).toContainText('Drawn from three sides');
  await expect(page.getByTestId('styling-preview')).toContainText('not a 3D render');
  await page.getByTestId('styling-upload').setInputFiles({ name: 'look.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('styling-preview-layer')).toBeVisible();
  await page.getByTestId('styling-garment').selectOption('hoodie');
  await expect(page.getByTestId('styling-preview')).toHaveAttribute('data-garment', 'hoodie');
  await page.getByTestId('styling-title').fill('Lead hoodie, oxblood');
  await page.getByTestId('styling-save').click();
  await expect(page.getByTestId('styling-item')).toHaveCount(1);
  await expect(page.getByTestId('styling-item')).toContainText('Lead hoodie, oxblood');
  await expect(page.getByTestId('styling-send')).toHaveAttribute('href', /\/designer\/tech-packs\?design=/);

  await page.getByTestId('styling-tab-print').click();
  await page.getByTestId('styling-upload').setInputFiles({ name: 'print.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('styling-title').fill('Block print tee');
  await page.getByTestId('styling-save').click();
  await expect(page.getByTestId('styling-item')).toHaveCount(2);
});

test('tech packs: a chosen design, assigned and sent; the flow moves forward; the print carries the character’s measurements', async ({ page, context }) => {
  const org = await signedIn(page, context, 'dcr-tech');
  const { characterId } = await people(org);
  await withSql(async (sql) => {
    await sql`update users set display_name = 'Ana Brook' where id = ${org.userId}::uuid`;
    await sql`insert into character_measurements (character_id, org_id, project_id, chest_cm, preferred_unit) values (${characterId}, ${org.orgId}, ${org.projectId}, 92, 'cm')`;
  });
  // A styling save to choose, made through the screen that makes them.
  await page.goto('/designer/styling');
  await pageReady(page);
  await page.getByTestId('styling-upload').setInputFiles({ name: 'look.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('styling-title').fill('Lead coat look');
  await page.getByTestId('styling-save').click();
  await page.getByTestId('styling-send').click();

  await expect(page.getByTestId('tech-packs')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.locator('[data-testid="tech-design"][aria-pressed="true"]')).toHaveCount(1);
  // preview36's head and Request Summary: its rows read what the form holds.
  await expect(page.getByTestId('tech-head').getByRole('heading', { level: 2 })).toHaveText('Tech Pack Creator');
  await page.getByTestId('tech-title').fill('Lead greatcoat');
  await page.getByTestId('tech-quantity').fill('2');
  await expect(page.getByTestId('tech-summary-line').locator('dd')).toHaveText(['1', 'Lead greatcoat', '2 pieces', 'Not set']);
  await page.getByTestId('tech-fabric').fill('Wool melton, 600gsm');
  await page.getByTestId('tech-character').selectOption(characterId);
  await page.getByTestId('tech-assign').selectOption({ label: 'Ana Brook' });
  await page.getByTestId('tech-priority-urgent').check();
  await page.getByTestId('tech-send').click();
  const row = page.getByTestId('tech-pack');
  await expect(row).toHaveCount(1);
  const id = await row.getAttribute('data-pack');
  await expect(page.getByTestId(`tech-pack-status-${id}`)).toHaveText('Sent');
  await expect(page.getByTestId(`tech-pack-delete-${id}`)).toHaveCount(0);
  await page.getByTestId(`tech-pack-next-${id}`).click();
  await expect(page.getByTestId(`tech-pack-status-${id}`)).toHaveText('In review');

  await page.getByTestId(`tech-pack-print-${id}`).click();
  await expect(page.getByTestId('tech-print')).toContainText('Tech pack — Lead greatcoat');
  await expect(page.getByTestId('tech-print')).toContainText('Ana Brook');
  await expect(page.getByTestId('tech-print')).toContainText('Designs (1)');
  await expect(page.getByTestId('tech-print-measurements')).toContainText('Measurements — Vesna');
  await expect(page.getByTestId('tech-print-measurements')).toContainText('92');
  await expect(page.getByTestId('tech-print-stamp')).toHaveCount(0);
});

/*
 * preview36 (8711–8775): "send a Tech Pack request to Admin". Send tells
 * somebody, and the confirmation says who — including when that is nobody.
 * The assignee sees it on their bell and under Needs you, in their own browser.
 */
test('tech packs: Send tells the assignee, or the studio’s admins, and the confirmation names who was told', async ({ page, context, browser }) => {
  const org = await signedIn(page, context, 'dcr-told');
  const asha = await withSql(async (sql) => {
    await sql`update users set display_name = 'Lead Designer' where id = ${org.userId}::uuid`;
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`asha-${org.orgId}@told.e2e`}, 'Asha Rao') returning id`;
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${u?.id ?? ''}, 'designer')`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${u?.id ?? ''}, ${org.orgId}, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { userId: u?.id ?? '', token: signToken(u?.id ?? '', s?.id ?? '') };
  });
  const send = async (title: string, assignee: string): Promise<void> => {
    await page.getByTestId('tech-title').fill(title);
    await page.getByTestId('tech-assign').selectOption(assignee);
    await page.getByTestId('tech-send').click();
  };

  await page.goto('/designer/tech-packs');
  await pageReady(page);
  await expect(page.getByTestId('tech-packs')).toHaveAttribute('data-hydrated', 'true');
  // Nobody assigned and no owner or admin to tell: sent, and the line says nobody was told.
  await send('Sash, dyed twice', '');
  await expect(page.getByTestId('tech-told')).toHaveText('Tech pack sent, but nobody was told: the studio has no other owner or admin. Assign it to someone.');
  await expect(page.getByTestId('tech-pack')).toHaveCount(1);

  // With an admin in the studio, an unassigned pack reaches them.
  await withSql(async (sql) => { await sql`update memberships set role = 'admin' where user_id = ${asha.userId}::uuid and org_id = ${org.orgId}::uuid`; });
  await send('Crown, repaired', '');
  await expect(page.getByTestId('tech-told')).toHaveText('Tech pack sent — the studio’s admin was told: Asha Rao.');

  // Assigned: the assignee by name.
  await send('Cape for the finale', asha.userId);
  await expect(page.getByTestId('tech-told')).toHaveText('Tech pack sent — Asha Rao was told.');
  await expect(page.getByTestId('tech-pack')).toHaveCount(3);
  const cape = await withSql(async (sql) => (await sql<{ id: string }[]>`
    select id from tech_packs where org_id = ${org.orgId}::uuid and title = 'Cape for the finale'`)[0]?.id ?? '');
  expect(cape).toMatch(/^[0-9a-f-]{36}$/);

  // In Asha's own browser. Her bell has the two sends that told her (the crown as an admin, the cape as its assignee).
  // Needs you is computed on read, so the sash sent before she was an admin waits for her too: three.
  const other = await browser.newContext();
  try {
    await useSession(other, { ...org, userId: asha.userId, token: asha.token });
    const her = await other.newPage();
    await her.goto('/home');
    await pageReady(her);
    const waiting = her.getByTestId('needs-you').locator('[data-testid="needs-source"][data-source="techpacks"]');
    await expect(waiting.getByTestId('needs-count')).toHaveText('3');
    await expect(waiting.locator(`[data-testid="needs-item"][data-item="${cape}"]`)).toContainText('A tech pack was sent to you');
    await expect(waiting.getByTestId('needs-item').filter({ hasText: 'A tech pack was sent to the studio' })).toHaveCount(2);
    await expect(her.getByTestId('bell-count')).toHaveText('2');
    await her.getByTestId('bell-button').click();
    await expect(her.getByTestId('bell-item')).toHaveCount(2);
    await expect(her.getByTestId('bell-panel')).toContainText('Tech pack for you: Cape for the finale');
    await expect(her.getByTestId('bell-panel')).toContainText('Tech pack for the studio: Crown, repaired');
  } finally {
    await other.close();
  }
});

test('at 390px nothing scrolls sideways on the Create screens', async ({ page, context }) => {
  const org = await signedIn(page, context, 'dcr-390');
  await people(org);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [route, ready] of [['/designer/moodboards', 'designer-moodboards'], ['/designer/made-to-measure', 'm2m'],
    ['/designer/measurements', 'mlib'], ['/designer/styling', 'styling'], ['/designer/tech-packs', 'tech-packs']] as const) {
    await page.goto(route);
    await expect(page.getByTestId(ready)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
