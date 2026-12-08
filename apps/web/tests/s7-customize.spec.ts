/**
 * SIR'S 7 DECEMBER "DESIGN CUSTOMIZATIONS AND STYLING" (0180; components/customize/CustomizeStudio.tsx).
 *
 * The products are seeded as the CMS keeps them (published "Design customization" designs); the platform's table is
 * shared by every studio, so a card is found by its product's id (data-product), never by its place in the grid, and
 * the seeded products are deleted at the end. What the page writes is read back from the database in this test: the
 * heart's saved product, the saved design and its items, the deletion. Every text field gets more than one character.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/**
 * `text[]`'s type oid. These inserts are the first query on a fresh connection,
 * before postgres.js has read the server's array types, so an untyped
 * `sql.array` is sent as "S,M,L" and refused as a malformed array literal.
 */
const TEXT_ARRAY = 1009;

test('Design customizations and styling: the shop, the heart, the studio, a saved design', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('s7-customize');
  await useSession(context, org);
  const tag = randomUUID().slice(0, 8);
  const ids = await withOwner(async (sql) => {
    const [tee] = await sql<{ id: string }[]>`
      insert into cms_designs (title, category, price_rupees, status, description, sizes, customise_with, fabrics, min_pieces)
      values (${`Mesh football tee ${tag}`}, 'Design customization', 2290, 'Published', 'Breathable mesh jersey with a sporty fit',
        ${sql.array(['S', 'M', 'L', 'XL', 'XXL'], TEXT_ARRAY)}, ${sql.array(['Print', 'Embroidery', 'Text', 'Colours', 'Fabric'], TEXT_ARRAY)},
        ${sql.array(['Cotton jersey', 'Wool melton'], TEXT_ARRAY)}, 1) returning id`;
    const [polo] = await sql<{ id: string }[]>`
      insert into cms_designs (title, category, price_rupees, status, sizes, customise_with)
      values (${`Contrast-trim polo ${tag}`}, 'Design customization', 2390, 'Published', ${sql.array(['S', 'M', 'L'], TEXT_ARRAY)}, ${sql.array(['Print', 'Colours'], TEXT_ARRAY)}) returning id`;
    const [vesna] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'VESNA', 9) returning id`;
    return { tee: tee?.id ?? '', polo: polo?.id ?? '', vesna: vesna?.id ?? '' };
  });

  try {
    await page.goto('/designer/styling');
    await pageReady(page);
    await expect(page.getByTestId('dcs-page')).toBeVisible();

    // His card, on the CMS's row: price per piece, sizes, the five ways to customise.
    const tee = page.locator(`[data-testid="dcs-card"][data-product="${ids.tee}"]`);
    await expect(tee).toBeVisible();
    await expect(tee.getByTestId('dcs-price')).toHaveText('₹2,290');
    await expect(tee.getByTestId('dcs-sizes')).toHaveText('S M L XL XXL');
    await expect(tee.locator('[data-option]')).toHaveCount(5);
    const polo = page.locator(`[data-testid="dcs-card"][data-product="${ids.polo}"]`);
    await expect(polo.locator('[data-option]')).toHaveCount(2);

    // The heart: a new folder, typed key by key, kept in My Library's saved products.
    await tee.getByTestId('dcs-heart').click();
    const fav = page.getByTestId('dcs-fav-dialog');
    await fav.getByTestId('dcs-new-folder').pressSequentially('Winter scenes', { delay: 10 });
    await fav.getByTestId('dcs-fav-save').click();
    await expect(fav).toHaveCount(0);
    await expect(tee.getByTestId('dcs-heart')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await withOwner((sql) => sql<{ folder: string }[]>`
      select folder from library_saves where org_id = ${org.orgId}::uuid and kind = 'design_product' and ref_id = ${ids.tee}::uuid`))[0]?.folder ?? null).toBe('Winter scenes');
    await page.getByTestId('dcs-tab-saved').click();
    await expect(page.getByTestId('dcs-saved-count')).toHaveText('1');
    const folder = page.locator('[data-testid="dcs-folder"][data-folder="Winter scenes"]');
    await expect(folder.locator(`[data-testid="dcs-card"][data-product="${ids.tee}"]`)).toBeVisible();

    // Make for one of the studio's productions, then into the studio.
    await page.getByTestId('dcs-tab-shop').click();
    await tee.getByTestId('dcs-make-for').selectOption(org.projectId);
    await tee.getByTestId('dcs-start').click();
    const studio = page.locator(`[data-testid="dcs-studio"][data-product="${ids.tee}"]`);
    await expect(studio).toBeVisible();
    const count = studio.getByTestId('dcs-items');
    await expect(count).toHaveText('0 front · 0 back');

    await studio.locator('[data-tool="print"]').click();
    await studio.locator('[data-pat="dots"]').click();
    await studio.locator('[data-art="star"]').click();
    await expect(count).toHaveText('1 front · 0 back');
    await studio.locator('[data-tool="text"]').click();
    await studio.getByTestId('dcs-text').pressSequentially('VESNA', { delay: 10 });
    await studio.getByTestId('dcs-add-text').click();
    await expect(count).toHaveText('2 front · 0 back');
    await studio.locator('[data-tool="color"]').click();
    await studio.locator('[data-col="#7a1d3d"]').click();
    await studio.locator('[data-tool="fabric"]').click();
    await studio.locator('[data-fab="Wool melton"]').click();
    await expect(studio.getByTestId('dcs-fabric')).toHaveText('Wool melton');
    await studio.locator('[data-tool="emb"]').click();
    await studio.locator('[data-embart="crest"]').click();
    await expect(count).toHaveText('3 front · 0 back');
    // Undo takes the last step back, exactly one.
    await page.getByTestId('dcs-undo').click();
    await expect(count).toHaveText('2 front · 0 back');
    await page.getByTestId('dcs-back-side').click();
    await studio.locator('[data-tool="print"]').click();
    await studio.locator('[data-art="leaf"]').click();
    await expect(count).toHaveText('2 front · 1 back');
    const name = page.getByTestId('dcs-name');
    await name.fill('');
    await name.pressSequentially('Captain jersey', { delay: 10 });
    await expect(name).toHaveValue('Captain jersey');

    // Save: made for a character of the production chosen on the card, with a scene.
    await page.getByTestId('dcs-save').click();
    const save = page.getByTestId('dcs-save-dialog');
    await expect(save.getByTestId('dcs-save-name')).toHaveValue('Captain jersey');
    await expect(save.getByTestId('dcs-save-project')).toHaveValue(org.projectId);
    await save.getByTestId('dcs-made-character').click();
    await save.getByTestId('dcs-save-character').selectOption(ids.vesna);
    await save.getByTestId('dcs-save-scene').pressSequentially('Sc 12, frozen lake', { delay: 10 });
    await save.getByTestId('dcs-save-confirm').click();
    await expect(save).toHaveCount(0);
    await expect(studio.getByTestId('dcs-tags')).toContainText('Character VESNA');

    const saved = async (): Promise<{ id: string; name: string; made_for: string; character_id: string | null; project_id: string | null; scene: string | null;
      garment_hex: string | null; fabric: string | null; pattern: string | null; front: number; back: number }[]> => withOwner((sql) => sql`
      select id, name, made_for, character_id, project_id, scene, garment_hex, fabric, pattern,
             jsonb_array_length(items -> 'front')::int as front, jsonb_array_length(items -> 'back')::int as back
      from design_customizations where org_id = ${org.orgId}::uuid`);
    await expect.poll(async () => (await saved()).length).toBe(1);
    const [row] = await saved();
    expect(row).toMatchObject({ name: 'Captain jersey', made_for: 'character', character_id: ids.vesna, project_id: org.projectId,
      scene: 'Sc 12, frozen lake', garment_hex: '#7a1d3d', fabric: 'Wool melton', pattern: 'dots', front: 2, back: 1 });

    // My designs: the saved design, found by its id, with who it is for.
    await page.getByTestId('dcs-back').click();
    await expect(page.getByTestId('dcs-my-count')).toHaveText('1');
    const card = page.locator(`[data-testid="dcs-design"][data-design="${row?.id ?? 'none'}"]`);
    await expect(card).toBeVisible();
    await expect(card).toContainText('For VESNA');
    await expect(card.getByTestId('dcs-ship')).toBeDisabled();

    // A product offered only with print and colours: its other tools are drawn and closed.
    await page.getByTestId('dcs-tab-shop').click();
    await polo.getByTestId('dcs-start').click();
    const narrow = page.locator(`[data-testid="dcs-studio"][data-product="${ids.polo}"]`);
    await expect(narrow).toBeVisible();
    await expect(narrow.locator('[data-tool="emb"]')).toBeDisabled();
    await expect(narrow.locator('[data-tool="text"]')).toBeDisabled();
    await expect(narrow.locator('[data-tool="fabric"]')).toBeDisabled();
    await expect(narrow.locator('[data-tool="print"]')).toBeEnabled();
    await page.getByTestId('dcs-back').click();

    // Delete: the row is gone and the tab says so.
    await page.getByTestId('dcs-tab-my').click();
    page.once('dialog', (d) => { void d.accept(); });
    await card.getByTestId('dcs-delete').click();
    await expect(page.getByTestId('dcs-my-empty')).toBeVisible();
    await expect.poll(async () => (await saved()).length).toBe(0);

    // At a phone's width nothing scrolls sideways: the shop, then the studio.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('dcs-tab-shop').click();
    await expect(tee).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the shop at 390px').toBeLessThanOrEqual(0);
    await tee.getByTestId('dcs-start').click();
    await expect(studio).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the studio at 390px').toBeLessThanOrEqual(0);
    await page.getByTestId('dcs-back').click();
    await page.setViewportSize({ width: 1440, height: 900 });

    // The try-on workspace this address drew before is one link away.
    await page.getByTestId('dcs-workspace-link').click();
    await expect(page.getByTestId('styling-tab-styling')).toBeVisible();
  } finally {
    await withOwner(async (sql) => {
      await sql`delete from library_saves where kind = 'design_product' and ref_id = any(${[ids.tee, ids.polo]}::uuid[])`;
      await sql`delete from cms_designs where id = any(${[ids.tee, ids.polo]}::uuid[])`;
    });
  }
});

test('Design customizations and styling: with nothing published, the shop says so', async ({ page, context }) => {
  const org = await seedOrg('s7-customize-empty');
  await useSession(context, org);
  await page.goto('/designer/styling');
  await pageReady(page);
  const published = await withOwner((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from cms_designs where status = 'Published' and category = 'Design customization'`);
  // The catalogue is the platform's, shared with every test running beside this one: the shop's empty state can be
  // asserted only while nothing is published, and when something is, the run says it did not check it.
  if ((published[0]?.n ?? -1) === 0) {
    await expect(page.getByTestId('dcs-shop-empty')).toBeVisible();
    await expect(page.locator('[data-testid="dcs-card"]')).toHaveCount(0);
  } else {
    const note = `the shop's empty state was NOT checked: ${published[0]?.n ?? '?'} product(s) were published by another test`;
    test.info().annotations.push({ type: 'not checked', description: note });
    console.log(`s7-customize: ${note}`);
  }
  // A fresh studio has saved nothing and designed nothing, and its tabs say so with counts read from its own rows.
  await page.getByTestId('dcs-tab-saved').click();
  await expect(page.getByTestId('dcs-saved-empty')).toBeVisible();
  await expect(page.getByTestId('dcs-saved-count')).toHaveText('0');
  await page.getByTestId('dcs-tab-my').click();
  await expect(page.getByTestId('dcs-my-empty')).toBeVisible();
  await expect(page.getByTestId('dcs-my-count')).toHaveText('0');
});
