/**
 * The Students Library and Glossary (Phase 43) — a real entry point into
 * existing reference and design resources, reusing the exact reads the
 * Designer pages already make, plus a small repository-backed vocabulary
 * reference. See `app/students/library/page.tsx` and
 * `app/students/glossary/page.tsx`'s own headers for the full reasoning.
 *
 * `seedCharacter`/`png`/the PNG encoder are copied from `moodboards.spec.ts`
 * rather than shared, the same convention that file's own header already
 * explains for `seedCharacter` there.
 */
import { deflateSync } from 'node:zlib';
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import {
  OWNER_URL, seedOrg, useSession, type Seeded,
} from './fixtures';

const NARROW_VIEWPORTS = [1440, 768, 390, 320];

const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** A solid 8-bit RGB PNG, `w`×`h`, one flat colour. */
function png(w: number, h: number, rgb: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** One character, seeded directly — a moodboard attaches to a character or a
 * costume and nothing here needs a parsed script to exercise that. */
async function seedCharacter(org: Seeded, canonicalName: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const normalized = canonicalName.toUpperCase();
    const [row] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, ${normalized}, ${canonicalName})
      returning id`;
    return row?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function openLibrary(page: Page): Promise<void> {
  await page.goto('/students/library');
  await expect(page.getByTestId('students-library-page')).toHaveAttribute('data-hydrated', 'true');
}

test.describe('students library', () => {
  test('is one click from the student’s Moodboard and shows every category, honestly empty on a fresh org', async (
    { page, context },
  ) => {
    // The study library is a page beyond preview36's student sidebar; it sits where its pictures are pinned.
    const org = await seedOrg('students-library-nav');
    await useSession(context, org);
    await page.goto('/students/moodboards');
    await page.getByTestId('student-moodboards-library').click();
    await expect(page).toHaveURL(/\/students\/library/);
    await expect(page.getByTestId('students-library-page')).toBeVisible();

    const CATEGORY_LABEL: Record<string, string> = {
      costume: 'Costume', fabric: 'Fabric', color: 'Color', print: 'Print',
      embroidery: 'Embroidery', silhouette: 'Silhouette', merchandise: 'Merchandise', other: 'Other',
    };
    for (const cat of ['costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other']) {
      const card = page.getByTestId(`students-library-category-${cat}`);
      await expect(card).toBeVisible();
      await expect(card).toContainText('none yet');
      // Phase 46: asserting ONLY "none yet" here is exactly the gap that
      // let a real defect through three phases undetected -- a server
      // component importing a label map across a 'use client' boundary
      // silently rendered every title as empty text, so every card read
      // "none yet" with NO way to tell Costume from Fabric. Assert the
      // actual category word is present too.
      await expect(card).toContainText(CATEGORY_LABEL[cat] as string);
      // Phase 45: each category deep-links to its own filtered Moodboards
      // view, not the bare route every card used to point at.
      await expect(card).toHaveAttribute('href', `/moodboards?category=${cat}`);
    }

    // NO FABRICATED COUNT ANYWHERE -- a fresh org's own characters endpoint
    // genuinely returns an empty roster (not an error), so "0 characters" is
    // the honest real count here, the same distinction characters.spec.ts's
    // own "no cast yet" test already relies on. "not available" is reserved
    // for an UNREACHABLE read, which this is not.
    await expect(page.getByTestId('students-library-card-characters')).toContainText('0 characters');
  });

  /**
   * Phase 46: the real, confirmed regression for this exact defect --
   * verified via the computed ACCESSIBLE NAME (getByRole), which is what a
   * screen reader actually announces, not merely the visible text a sighted
   * reviewer would glance at. Before the fix, every one of these eight
   * links had an accessible name of literally "none yet", indistinguishable
   * from one another; getByRole('link', { name: 'none yet', exact: true })
   * matched all eight at once.
   */
  test('each category card has a distinct accessible name including its own category word', async ({
    page, context,
  }) => {
    const org = await seedOrg('students-library-accessible-names');
    await useSession(context, org);
    await openLibrary(page);

    // SCOPED to the reference-images grid specifically -- "Costume" alone
    // would also prefix-match "Costume Looks" in the Cast & Costumes
    // section below if queried page-wide.
    const grid = page.getByTestId('students-library-reference-grid');
    for (const label of ['Costume', 'Fabric', 'Color', 'Print', 'Embroidery', 'Silhouette', 'Merchandise', 'Other']) {
      await expect(grid.getByRole('link', { name: new RegExp(`^${label}\\b`) })).toHaveCount(1);
    }
    // No card's accessible name collapses to just the count.
    await expect(grid.getByRole('link', { name: 'none yet', exact: true })).toHaveCount(0);
  });

  test('every resource card links to the real tool that owns that resource', async ({ page, context }) => {
    const org = await seedOrg('students-library-links');
    await useSession(context, org);
    await openLibrary(page);

    await expect(page.getByTestId('students-library-card-characters')).toHaveAttribute('href', '/characters');
    await expect(page.getByTestId('students-library-card-measurements')).toHaveAttribute('href', '/measurements/specs');
    await expect(page.getByTestId('students-library-card-looks')).toHaveAttribute('href', '/costume');
    await expect(page.getByTestId('students-library-card-requests')).toHaveAttribute('href', '/design-requests');
    await expect(page.getByTestId('students-library-card-merchandise')).toHaveAttribute('href', '/merchandise');

    await page.getByTestId('students-library-card-characters').click();
    await expect(page).toHaveURL(/\/characters/);
    await expect(page.getByTestId('nav-characters')).toBeVisible();
  });

  /**
   * Phase 45: each category card now deep-links to its own filtered
   * Moodboards view (`?category=`) rather than the bare route every card
   * pointed at before. Verifies the actual selected category and the
   * displayed results on the far side, not only the href string.
   */
  test('a category card deep-links to its own filtered Moodboards view, selecting the right category', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-library-category-deeplink');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Nadia');
    expect(characterId).not.toBe('');

    await page.goto('/moodboards');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    await page.getByTestId('moodboards-new-name').fill('Nadia board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Nadia' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = page.locator('[data-testid="moodboards-board"][data-board-name="Nadia board"]');
    await expect(board).toHaveCount(1);
    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Fabric' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(4, 3, [80, 80, 160]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

    await openLibrary(page);
    await page.getByTestId('students-library-category-fabric').click();
    await expect(page).toHaveURL(/\/moodboards\?category=fabric/);
    await expect(page.getByTestId('moodboards-category-filter-fabric')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(page.getByTestId('moodboards-image').first()).toHaveAttribute('data-category', 'fabric');
  });

  test('shows REAL, non-fabricated counts once a character and a categorised reference exist', async (
    { page, context },
  ) => {
    const org = await seedOrg('students-library-real-data');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Dragutin');
    expect(characterId, 'character must exist before the Library reads the roster').not.toBe('');

    await page.goto('/moodboards');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    const characterSelect = page.getByTestId('moodboards-new-character');
    await expect(characterSelect.locator('option', { hasText: 'Dragutin' })).toHaveCount(1);
    await page.getByTestId('moodboards-new-name').fill('Dragutin board');
    await characterSelect.selectOption({ label: 'Dragutin' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = page.locator('[data-testid="moodboards-board"][data-board-name="Dragutin board"]');
    await expect(board).toHaveCount(1);
    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Fabric' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(4, 3, [80, 80, 160]),
    });
    await expect(board.getByTestId('moodboards-image-count')).toHaveText('1 of 1 image available');

    await openLibrary(page);
    // THE UPLOADED CATEGORY moved, and nothing else did -- proves the tally
    // is keyed on the real per-image category, not a global counter.
    await expect(page.getByTestId('students-library-category-fabric')).toContainText('1 of 1 available');
    await expect(page.getByTestId('students-library-category-costume')).toContainText('none yet');
    await expect(page.getByTestId('students-library-card-characters')).toContainText('1 character');
  });

  test('does not overflow horizontally at any tested width, including 320px', async ({ page, context }) => {
    const org = await seedOrg('students-library-responsive');
    await useSession(context, org);

    for (const width of NARROW_VIEWPORTS) {
      await page.setViewportSize({ width, height: 900 });
      await openLibrary(page);
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test('a signed-out visitor sees the honest no-session state, not an empty library', async ({ page }: { page: Page }) => {
    await page.goto('/students/library');
    await expect(page.getByTestId('no-session')).toBeVisible();
    await expect(page.getByTestId('students-library-page')).toHaveCount(0);
  });
});

test.describe('students glossary', () => {
  test('keeps its address and shows real, repository-sourced terms; a student’s My Library ▾ → Glossary has the same terms', async ({ page, context }) => {
    const org = await seedOrg('students-glossary-nav');
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try { await sql`update users set persona = 'student' where id = ${org.userId}::uuid`; } finally { await sql.end({ timeout: 5 }); }
    await useSession(context, org);
    // preview36's student reaches the glossary from the Menu bar's My Library; the product's own terms are there too.
    await page.goto('/students/assignments');
    await expect(page.getByTestId('menu-library')).toBeVisible();
    await page.getByTestId('menu-library').click();
    await page.getByTestId('menu-entry-glossary').click();
    await expect(page).toHaveURL(/\/designer\/articles\?tab=glossary/);
    await expect(page.locator('[data-testid="glossary-term"][data-term]')).not.toHaveCount(0);
    // …and the Students glossary page still renders at its address.
    await page.goto('/students/glossary');
    await expect(page).toHaveURL(/\/students\/glossary/);
    await expect(page.getByTestId('students-glossary-page')).toBeVisible();

    const terms = page.getByTestId('students-glossary-terms').locator('dt');
    await expect(terms).not.toHaveCount(0);
    await expect(page.getByTestId('students-glossary-terms')).toContainText('Scene key');
    await expect(page.getByTestId('students-glossary-terms')).toContainText('Declined mood');

    // NO PROGRESS OR COMPLETION STATE -- this is reference material, said
    // plainly on the page itself, not a lesson with something to finish.
    await expect(page.getByTestId('students-glossary-panel')).toContainText('no quiz and no completion state');
  });

  test('does not overflow horizontally at any tested width, including 320px', async ({ page, context }) => {
    const org = await seedOrg('students-glossary-responsive');
    await useSession(context, org);

    for (const width of NARROW_VIEWPORTS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/students/glossary');
      await expect(page.getByTestId('students-glossary-page')).toBeVisible();
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test('a signed-out visitor sees the honest no-session state', async ({ page }: { page: Page }) => {
    await page.goto('/students/glossary');
    await expect(page.getByTestId('no-session')).toBeVisible();
    await expect(page.getByTestId('students-glossary-page')).toHaveCount(0);
  });
});
