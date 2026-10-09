/**
 * The two project-wide index pages added in Phase 9 (P3 from the workflow
 * audit): `/design-requests` and `/merchandise/designs`.
 *
 * The full real lifecycle — Moodboard reference -> Design Request -> a
 * generated concept -> used as a Merchandise print -> saved design -> found
 * again from BOTH new index pages, with a working deep link that survives a
 * reload — is covered by extending the existing end-to-end test in
 * `moodboards.spec.ts` ("a generated concept becomes a real Merchandise
 * print source, and survives a reload"), not duplicated here.
 *
 * What's here instead: the parts that test THESE PAGES specifically — empty
 * states, filtering against real data, and responsive layout — which do not
 * need the full lifecycle re-driven through the UI every time. Design
 * requests and merchandise designs are seeded directly via SQL for this,
 * same discipline `moodboards.spec.ts`'s own `seedMerchandiseProduct` /
 * `seedCharacter` already state for themselves: this suite is testing the
 * INDEX pages, not the create flows that already have their own coverage.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

async function withDb<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

interface SeededRequest { id: string }

/** A design request, seeded directly — optionally with a reference image,
 * a merchandise target, and a generated concept. See the file header for
 * why this is seeded rather than driven through the UI here. */
async function seedDesignRequest(org: Seeded, opts: {
  changes: string;
  targetProductId?: string;
  withConcept?: boolean;
  withReference?: boolean;
}): Promise<SeededRequest> {
  return withDb(async (sql) => {
    let moodboardImageId: string | null = null;
    if (opts.withReference === true) {
      const [character] = await sql<{ id: string }[]>`
        insert into characters (org_id, project_id, normalized, canonical_name)
        values (${org.orgId}, ${org.projectId}, 'INDEXFIXTURE', 'Index Fixture') returning id`;
      const [board] = await sql<{ id: string }[]>`
        insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
        values (${org.orgId}, ${org.projectId}, 'character', ${character?.id ?? null}::uuid, 'Index fixture board', ${org.userId})
        returning id`;
      const hash = 'a1'.repeat(32);
      const [image] = await sql<{ id: string }[]>`
        insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
        values (${org.orgId}, ${board?.id ?? null}::uuid, ${`orgs/${org.orgId}/projects/${org.projectId}/${hash}`},
                ${hash}, 40000, 'image/png', ${org.userId})
        returning id`;
      moodboardImageId = image?.id ?? null;
    }

    const targetKind = opts.targetProductId !== undefined ? 'merchandise' : 'unset';
    const [request] = await sql<{ id: string }[]>`
      insert into design_requests
        (org_id, project_id, moodboard_image_id, requested_changes, target_kind, target_merchandise_product_id, created_by)
      values (${org.orgId}, ${org.projectId}, ${moodboardImageId}, ${opts.changes}, ${targetKind},
              ${opts.targetProductId ?? null}, ${org.userId})
      returning id`;
    const requestId = request?.id ?? '';

    if (opts.withConcept === true) {
      const hash = 'b2'.repeat(32);
      await sql`
        insert into design_request_concepts
          (org_id, design_request_id, storage_key, width, height, provider, model, prompt, created_by)
        values (${org.orgId}, ${requestId}::uuid,
                ${`orgs/${org.orgId}/projects/${org.projectId}/design-requests/${requestId}/${hash}.png`},
                512, 512, 'fake', 'fake-model', 'seeded concept', ${org.userId})`;
    }

    return { id: requestId };
  });
}

/** A real collection, product, and saved design, seeded directly. */
async function seedMerchandiseDesign(org: Seeded, opts: {
  collectionName: string; productName: string; designName: string; colorHex?: string;
}): Promise<{ collectionId: string; productId: string; designId: string }> {
  return withDb(async (sql) => {
    const [collection] = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${org.orgId}, ${org.projectId}, ${opts.collectionName}, ${org.userId}) returning id`;
    const [product] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${org.orgId}, ${collection?.id ?? null}::uuid, 'tshirt', ${opts.productName}, ${org.userId}) returning id`;
    const [design] = await sql<{ id: string }[]>`
      insert into merchandise_designs (org_id, product_id, name, garment_color_hex, created_by)
      values (${org.orgId}, ${product?.id ?? null}::uuid, ${opts.designName}, ${opts.colorHex ?? '#334455'}, ${org.userId})
      returning id`;
    return { collectionId: collection?.id ?? '', productId: product?.id ?? '', designId: design?.id ?? '' };
  });
}

test.describe('Design Requests — project-wide index (Phase 9)', () => {
  test('a fresh project shows an honest empty state, with a real next action', async ({ page, context }) => {
    const org = await seedOrg('design-requests-empty');
    await useSession(context, org);
    await page.goto('/design-requests');

    await expect(page.getByTestId('design-requests-empty')).toBeVisible();
    const cta = page.getByTestId('design-requests-empty-cta');
    await expect(cta).toHaveAttribute('href', '/moodboards');
    await cta.click();
    await expect(page).toHaveURL(/\/moodboards$/);
  });

  test('filters by target kind and by generated status, against real seeded data', async ({ page, context }) => {
    const org = await seedOrg('design-requests-filter');
    await useSession(context, org);
    const { productId } = await seedMerchandiseDesign(org, {
      collectionName: 'Filter rig collection', productName: 'Filter rig tee', designName: 'unused',
    });

    await seedDesignRequest(org, { changes: 'No target, not generated.' });
    await seedDesignRequest(org, { changes: 'Merchandise target, generated.', targetProductId: productId, withConcept: true });
    await seedDesignRequest(org, { changes: 'Merchandise target, not generated.', targetProductId: productId });

    await page.goto('/design-requests');
    await expect(page.getByTestId('design-requests-index')).toBeVisible();
    await expect(page.getByTestId('design-request-card')).toHaveCount(3);
    await expect(page.getByTestId('design-requests-count')).toHaveText('3 of 3');

    await page.getByTestId('design-requests-filter-merchandise').click();
    await expect(page.getByTestId('design-request-card')).toHaveCount(2);
    await expect(page.getByTestId('design-requests-filter-merchandise')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('design-requests-filter-generated').check();
    await expect(page.getByTestId('design-request-card')).toHaveCount(1);
    await expect(page.getByTestId('design-request-card')).toContainText('Merchandise target, generated.');

    await page.getByTestId('design-requests-filter-all').click();
    await expect(page.getByTestId('design-request-card')).toHaveCount(1);
    await page.getByTestId('design-requests-filter-generated').uncheck();
    await expect(page.getByTestId('design-request-card')).toHaveCount(3);
  });

  test('shows the originating reference and an orphaned target honestly', async ({ page, context }) => {
    const org = await seedOrg('design-requests-honesty');
    await useSession(context, org);
    const { productId } = await seedMerchandiseDesign(org, {
      collectionName: 'Orphan rig collection', productName: 'Orphan rig tee', designName: 'unused',
    });
    await seedDesignRequest(org, { changes: 'Has a reference.', withReference: true });
    const { id: orphanTargetRequestId } = await seedDesignRequest(org, {
      changes: 'Target will be deleted.', targetProductId: productId,
    });
    await withDb(async (sql) => {
      await sql`delete from merchandise_products where id = ${productId}::uuid`;
    });

    await page.goto('/design-requests');
    const cards = page.getByTestId('design-request-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: 'Has a reference.' })).toContainText('Index fixture board');
    const orphanCard = cards.filter({ hasText: 'Target will be deleted.' });
    await expect(orphanCard).toContainText('Target product no longer exists');
    await orphanCard.click();
    await expect(page).toHaveURL(new RegExp(`/design-requests/${orphanTargetRequestId}$`));
  });

  test('the index does not overflow horizontally at narrower widths', async ({ page, context }) => {
    const org = await seedOrg('design-requests-responsive');
    await useSession(context, org);
    await seedDesignRequest(org, { changes: 'One request, for layout only.' });
    await page.goto('/design-requests');
    await expect(page.getByTestId('design-requests-index')).toBeVisible();

    for (const width of [1440, 1024, 768]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('Saved Merchandise Designs — project-wide index (Phase 9)', () => {
  test('a fresh project shows an honest empty state, with a real next action', async ({ page, context }) => {
    const org = await seedOrg('merch-designs-empty');
    await useSession(context, org);
    await page.goto('/merchandise/designs');

    await expect(page.getByTestId('merchandise-designs-empty')).toBeVisible();
    const cta = page.getByTestId('merchandise-designs-empty-cta');
    await expect(cta).toHaveAttribute('href', '/merchandise');
    await cta.click();
    await expect(page).toHaveURL(/\/merchandise$/);
  });

  test('is reachable from the Movie Merchandise landing page', async ({ page, context }) => {
    const org = await seedOrg('merch-designs-link');
    await useSession(context, org);
    await page.goto('/merchandise');
    await page.getByTestId('merchandise-designs-link').click();
    await expect(page).toHaveURL(/\/merchandise\/designs$/);
  });

  test('lists designs across every collection and product, and searches against real data', async ({ page, context }) => {
    const org = await seedOrg('merch-designs-search');
    await useSession(context, org);
    await seedMerchandiseDesign(org, {
      collectionName: 'Launch collection', productName: 'Launch hoodie', designName: 'Opening weekend hoodie',
    });
    await seedMerchandiseDesign(org, {
      collectionName: 'Encore collection', productName: 'Encore tee', designName: 'Tour print tee',
    });

    await page.goto('/merchandise/designs');
    await expect(page.getByTestId('merchandise-designs-index')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-card')).toHaveCount(2);

    await page.getByTestId('merchandise-designs-search').fill('Launch');
    await expect(page.getByTestId('merchandise-design-card')).toHaveCount(1);
    await expect(page.getByTestId('merchandise-design-card')).toContainText('Opening weekend hoodie');
    await expect(page.getByTestId('merchandise-design-card-path')).toContainText('Launch collection');
    await expect(page.getByTestId('merchandise-design-card-path')).toContainText('Launch hoodie');

    await page.getByTestId('merchandise-designs-search').fill('tee');
    await expect(page.getByTestId('merchandise-design-card')).toHaveCount(1);
    await expect(page.getByTestId('merchandise-design-card')).toContainText('Tour print tee');

    await page.getByTestId('merchandise-designs-search').fill('');
    await expect(page.getByTestId('merchandise-design-card')).toHaveCount(2);
  });

  test('a design link survives a reload — it is a real URL, not client-only selection', async ({ page, context }) => {
    const org = await seedOrg('merch-designs-deep-link');
    await useSession(context, org);
    const { collectionId, productId, designId } = await seedMerchandiseDesign(org, {
      collectionName: 'Deep link collection', productName: 'Deep link tee', designName: 'Deep-linked design',
      colorHex: '#aa3366',
    });

    await page.goto('/merchandise/designs');
    await page.getByTestId('merchandise-design-card').click();
    await expect(page).toHaveURL(new RegExp(`/merchandise/${collectionId}/products/${productId}\\?design=${designId}`));
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Deep-linked design');

    // THE ACTUAL CLAIM: reload the exact URL, cold, same as a bookmark or a
    // link shared with someone else — not merely a client-side navigation
    // that happens to still hold the right state in memory.
    await page.reload();
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Deep-linked design');
  });

  test('the index does not overflow horizontally at narrower widths', async ({ page, context }) => {
    const org = await seedOrg('merch-designs-responsive');
    await useSession(context, org);
    await seedMerchandiseDesign(org, {
      collectionName: 'Responsive collection', productName: 'Responsive tee', designName: 'One design, for layout only',
    });
    await page.goto('/merchandise/designs');
    await expect(page.getByTestId('merchandise-designs-index')).toBeVisible();

    for (const width of [1440, 1024, 768]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
});
