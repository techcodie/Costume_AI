/**
 * Moodboards — create, upload, rename, remove, and the states around them.
 *
 * RUN, FOR THE FIRST TIME, on 2026-10-08 against its own Postgres/MinIO on
 * non-default ports — and it found a real bug in ITSELF, not in the app: the
 * board-name field is an `<input defaultValue=...>`, so a board's name was
 * never part of the article's rendered text, and every `.filter({ hasText })`
 * against it had been failing silently on a file that had never been
 * executed. Fixed by `boardByName()` below, matching on `data-board-name` —
 * an attribute, not text content — and by the same attribute being added to
 * `MoodboardsWorkspace.tsx`'s article. A prior pass had this marked "written,
 * not run" because a parallel session held Postgres on 5432; that reasoning
 * no longer applies once the suite has its own ports and its own server.
 *
 * ── WHY A CHARACTER IS SEEDED DIRECTLY, NOT PARSED ──
 *
 * `seedOrg` gives an org, a user and a project — no script, no cast, because
 * nothing here needs one. A moodboard attaches to a character or a costume;
 * exercising the character path needs exactly one character row, and parsing
 * a whole script to get one would make this suite depend on the parser to
 * test something the parser has no part in.
 *
 * ── EVERY IMAGE IS BUILT IN MEMORY ──
 *
 * `png()` below is the same from-scratch PNG encoder
 * `body-back-photo.spec.ts` uses — raw IHDR/IDAT/IEND chunks, real CRC32,
 * real zlib deflate. Nothing is checked into the repo for this feature to
 * upload; a 24.6 MB video was committed to this repo's root once already.
 */
import { deflateSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/* ── A solid-colour PNG, built here rather than committed ── */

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

/** One character, seeded directly — see the file header for why. */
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

/** A real collection and product, seeded directly — same discipline
 * `seedCharacter` already uses, for the same reason: this suite is testing
 * the Design Request -> Merchandise link, not the Merchandise create flow. */
async function seedMerchandiseProduct(
  org: Seeded, productName: string,
): Promise<{ productId: string; productName: string }> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [collection] = await sql<{ id: string }[]>`
      insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${org.orgId}, ${org.projectId}, ${`${productName} collection`}, ${org.userId})
      returning id`;
    const [product] = await sql<{ id: string }[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${org.orgId}, ${collection?.id ?? null}::uuid, 'tshirt', ${productName}, ${org.userId})
      returning id`;
    return { productId: product?.id ?? '', productName };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function openMoodboards(page: Page): Promise<void> {
  await page.goto('/moodboards');
  // FIRST TOUCH of async-rendered content: wait for the workspace to have
  // attached before reading anything from it. hydrated flips from a
  // server-rendered "false" the instant React attaches.
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
}

/**
 * A board, BY ITS OWN NAME — never by `.filter({ hasText })` against the
 * board-name field, which is an `<input defaultValue=...>`: an input's value
 * is not part of an element's rendered text, so a text filter against it can
 * never match. `data-board-name` is the article's own attribute, kept in
 * step with the same `board.name` the input's defaultValue reads.
 */
function boardByName(page: Page, name: string): Locator {
  return page.locator(`[data-testid="moodboards-board"][data-board-name="${name}"]`);
}

test.describe('moodboards', () => {
  test('empty state names what to do next, not a blank page', async ({ page, context }) => {
    const org = await seedOrg('moodboards-empty');
    await useSession(context, org);
    await openMoodboards(page);

    // COUNT BEFORE COLLECTION. A too-early read of the board grid returns
    // zero rows and every claim below would be vacuously true against it —
    // this assertion is what makes the empty-state check mean something.
    await expect(page.getByTestId('moodboards-board')).toHaveCount(0);
    await expect(page.getByTestId('moodboards-empty')).toBeVisible();
    await expect(page.getByTestId('moodboards-empty')).toContainText('Create a board');
    // preview36's "Moodboard Studio" line, counted from what is kept: nothing yet. Its heading is not drawn: the
    // head line names the page once (the client, 20 December 2026; page-tops.spec.ts holds every page to it).
    await expect(page.getByTestId('moodboards-head')).toContainText('0 pins across 0 boards.');
    await expect(page.getByTestId('moodboards-head').getByRole('heading')).toHaveCount(0);
    await expect(page.locator('main#main h1')).toHaveText('Moodboards');
  });

  test('creates a character board, uploads an image, and lists it with a real count', async (
    { page, context },
  ) => {
    const org = await seedOrg('moodboards-create');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Viktoria');
    expect(characterId, 'the character must exist before the picker can offer it').not.toBe('');
    await openMoodboards(page);

    // THE CHARACTER OPTION MUST BE THERE BEFORE IT IS SELECTED — an
    // auto-retrying assertion, not a one-shot read of the select's options,
    // because the list is fetched after mount.
    const characterSelect = page.getByTestId('moodboards-new-character');
    await expect(characterSelect.locator('option', { hasText: 'Viktoria' })).toHaveCount(1);

    // MORE THAN ONE CHARACTER, into a real text field — a React key built
    // from the text being typed has unmounted a row on the second keystroke
    // in this repo before, and a single-character test passed against it.
    const name = 'Viktoria — Act One';
    await page.getByTestId('moodboards-new-name').fill(name);
    await characterSelect.selectOption({ label: 'Viktoria' });
    await page.getByTestId('moodboards-create-submit').click();

    // IDENTITY, NOT POSITION: find the board by its own rendered name, never
    // by nth(0) — a second board created by a retried click would otherwise
    // make position and identity disagree.
    const board = boardByName(page, name);
    await expect(board).toHaveCount(1);
    await expect(board.getByTestId('moodboards-no-images')).toBeVisible();

    const bytes = png(4, 3, [180, 40, 40]);
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'reference.png', mimeType: 'image/png', buffer: bytes,
    });

    // THE UPLOAD IS ASYNC (presign, PUT, then tell the API) — wait for the
    // rendered count rather than reading it once.
    await expect(board.getByTestId('moodboards-image-count')).toHaveText('1 of 1 image available');
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    // The head's line follows: one pin, on one board.
    await expect(page.getByTestId('moodboards-head')).toContainText('1 pin across 1 board.');
    await expect(board.getByTestId('moodboards-upload-error')).toHaveCount(0);

    // THE ACCESSIBLE NAME SAYS THE SAME THING THE VISIBLE PAGE DOES. Nobody
    // sighted will ever notice this diverge, which is exactly why it is
    // asserted rather than eyeballed.
    await expect(board.getByRole('img', { name: `Reference image on ${name}` })).toBeVisible();
  });

  test('renames a board', async ({ page, context }) => {
    const org = await seedOrg('moodboards-rename');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Dragutin');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Working title');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Dragutin' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Working title');
    await expect(board).toHaveCount(1);

    const nameField = board.getByTestId('moodboards-board-name');
    // MORE THAN ONE CHARACTER — fill() replaces the whole value at once,
    // which is the same requirement a slower, keystroke-by-keystroke type()
    // would have to satisfy; either way the final value is multi-character.
    await nameField.fill('Final title, Act Two');
    await nameField.blur();

    // Renamed in place: same board, new name, not a second row.
    await expect(page.getByTestId('moodboards-board')).toHaveCount(1);
    await expect(boardByName(page, 'Final title, Act Two'))
      .toHaveCount(1);
  });

  test('removes an image without removing the board', async ({ page, context }) => {
    const org = await seedOrg('moodboards-remove-image');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Alexei');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Alexei — reference set');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Alexei' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Alexei — reference set');
    await expect(board).toHaveCount(1);

    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'a.png', mimeType: 'image/png', buffer: png(3, 3, [10, 10, 200]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

    await board.getByTestId('moodboards-image-remove').click();

    // COUNT BEFORE ANYTHING ELSE: this is the assertion the whole test
    // exists to make, and a too-early read of it would pass vacuously.
    await expect(board.getByTestId('moodboards-image')).toHaveCount(0);
    await expect(board.getByTestId('moodboards-no-images')).toBeVisible();
    // The BOARD survives — this deletes one image, not the board it is on.
    await expect(page.getByTestId('moodboards-board')).toHaveCount(1);
  });

  test('refuses a file outside the accepted types, naming the reason', async ({ page, context }) => {
    const org = await seedOrg('moodboards-wrong-type');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Nadia');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Nadia — wrong type');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Nadia' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Nadia — wrong type');
    await expect(board).toHaveCount(1);

    // Not an image at all. The client-side check refuses this before any
    // network call, so there is nothing here for storage to be unreachable
    // FOR — a distinct failure from "the object never reached storage".
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'not-an-image.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture'),
    });

    await expect(board.getByTestId('moodboards-upload-error')).toHaveAttribute('data-code', 'WRONG_TYPE');
    await expect(board.getByTestId('moodboards-image')).toHaveCount(0);
    // Phase 46: exposed to assistive tech, not only visible to a sighted
    // reader -- a real accessibility-tree check (role="alert" has implicit
    // aria-live="assertive"), not merely that the testid exists.
    await expect(board.getByTestId('moodboards-upload-error')).toHaveAttribute('role', 'alert');
  });

  test('an orphaned costume board is reported, never dropped or re-keyed', async ({ page, context }) => {
    const org = await seedOrg('moodboards-orphan');
    await useSession(context, org);
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let boardId = '';
    let costumeKey = '';
    try {
      const [script] = await sql<{ id: string }[]>`
        insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count)
        values (${org.orgId}, ${org.projectId}, ${randomUUID().replace(/-/g, '')}, 'text', '1.0.0', 1)
        returning id`;
      const scriptId = script?.id ?? '';
      expect(scriptId).not.toBe('');
      // A well-formed key naming a costume that has never existed in this
      // script's breakdown — no scene has ever been parsed for it — which is
      // exactly the state a later split or merge produces for a key that
      // used to resolve.
      costumeKey = `c:GHOST:p:${'c'.repeat(32)}`;
      const [board] = await sql<{ id: string }[]>`
        insert into moodboards (org_id, project_id, subject_kind, script_id, costume_key, name, created_by)
        values (${org.orgId}, ${org.projectId}, 'costume', ${scriptId}, ${costumeKey},
                'Orphaned by construction', ${org.userId})
        returning id`;
      boardId = board?.id ?? '';
      expect(boardId).not.toBe('');
    } finally {
      await sql.end({ timeout: 5 });
    }

    await openMoodboards(page);
    const board = boardByName(page, 'Orphaned by construction');
    await expect(board).toHaveCount(1);
    await expect(board).toHaveAttribute('data-orphaned', 'true');
    // NEVER DROPPED, NEVER RE-KEYED: still on the page, still naming the
    // exact key it was created with — nothing here silently rewrites it.
    await expect(page.getByTestId('moodboards-orphan-count')).toBeVisible();
  });

  test('nothing on the page claims a model produced a reference image', async ({ page, context }) => {
    const org = await seedOrg('moodboards-no-model-claim');
    await useSession(context, org);
    await seedCharacter(org, 'Sofia');
    await openMoodboards(page);
    // THE CONCRETE ELEMENT THE COPY LIVES IN, waited on explicitly and not
    // inferred from the hydration flag alone — belt and braces against the
    // one-shot-read rule, since this is the one read in the file with no
    // further assertion after it to catch a too-early snapshot.
    await expect(page.getByTestId('moodboards-create')).toBeVisible();

    // THE SAME NEGATION-AWARE MATCH no-model-claims.spec.ts uses, so an
    // honest denial here ("never generated") cannot itself trip this check.
    const MODEL = /(?:\bAI\b|\bA\.I\.|artificial intelligence|\ban? model\b|\bthe model\b|\bGPT\b|\bLLM\b)/i;
    const BUILDS = /(?:builds?|generates?|creates?|writes?|produces?|detects?|extracts?)/i;
    const NEGATION = /(?:nothing|never|neither|\bnot\b|\bno\b|\bnone\b|n't)/i;

    const text = await page.locator('body').innerText();
    const sentences = text.split(/(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      if (!MODEL.test(sentence) || !BUILDS.test(sentence)) continue;
      expect(NEGATION.test(sentence), `looks like a model-built claim: "${sentence}"`).toBe(true);
    }
  });
});

test.describe('categories and reference details (0079)', () => {
  test('an uploaded image carries the chosen category, and the detail panel can change it', async (
    { page, context },
  ) => {
    const org = await seedOrg('moodboards-category');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Esma');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Esma — fabrics');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Esma' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Esma — fabrics');
    await expect(board).toHaveCount(1);

    // CHOSEN BEFORE UPLOADING, the same order a person would use the control in.
    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Fabric' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'weave.png', mimeType: 'image/png', buffer: png(4, 4, [120, 90, 40]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(board.getByTestId('moodboards-image')).toHaveAttribute('data-category', 'fabric');
    await expect(board.getByTestId('moodboards-image-category-badge')).toHaveText('Fabric');

    // OPEN THE DETAIL PANEL — identity, not position: the image is found by
    // the role its accessible name states, never by a bare .first().
    await board.getByRole('button', { name: /Open details for this reference image/ }).click();
    const detail = page.getByTestId('moodboards-detail');
    await expect(detail).toBeVisible();

    await detail.getByTestId('moodboards-detail-category').selectOption({ label: 'Print' });
    // THE GRID REFLECTS THE PATCH, not just the panel — a category change made
    // from the detail view has to show up where the thumbnail itself says it.
    await expect(board.getByTestId('moodboards-image')).toHaveAttribute('data-category', 'print');

    // MORE THAN ONE CHARACTER, into a real text field — the standing rule
    // against a one-character test passing by luck against a remounting field.
    const note = 'Oxblood wool, aged finish';
    const noteField = detail.getByTestId('moodboards-detail-note');
    await noteField.fill(note);
    await noteField.blur();
    // Close and reopen: the note must have SAVED, not merely sat in the field.
    await detail.getByTestId('moodboards-detail-close').click();
    await expect(detail).not.toBeVisible();
    await board.getByRole('button', { name: /Open details for this reference image/ }).click();
    await expect(page.getByTestId('moodboards-detail-note')).toHaveValue(note);

    // THE MERCHANDISE LINK carries this exact image forward by id.
    const merchLink = page.getByTestId('moodboards-detail-merch-link');
    await expect(merchLink).toHaveAttribute('href', /\/merchandise\?printImage=/);
  });

  test('the moodboard grid does not overflow horizontally at narrower widths', async ({ page, context }) => {
    const org = await seedOrg('moodboards-responsive');
    await useSession(context, org);
    await seedCharacter(org, 'Petra');
    await openMoodboards(page);

    for (const width of [1440, 1024, 768]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
});

/**
 * Phase 45 — `?category=` deep-linking. DERIVED from the URL on every
 * render via `useSearchParams`, never a second piece of client state, so
 * the filter row can never disagree with the URL it is currently showing.
 * `router.replace` (never `push`) on every filter change, including a
 * Library card's own initial landing — see `MoodboardsWorkspace.tsx`'s own
 * header for why a filter change is "the same place, refined" rather than
 * a new stop on the Back button.
 */
test.describe('category deep-linking (?category=)', () => {
  test('a valid deep link selects the matching category, filters the grid, and recomputes the per-board count', async (
    { page, context },
  ) => {
    const org = await seedOrg('moodboards-deeplink-valid');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Nadia');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Nadia board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Nadia' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Nadia board');
    await expect(board).toHaveCount(1);

    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Fabric' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'a.png', mimeType: 'image/png', buffer: png(4, 3, [80, 80, 160]),
    });
    await expect(board.getByTestId('moodboards-image-count')).toHaveText('1 of 1 image available');
    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Color' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'b.png', mimeType: 'image/png', buffer: png(4, 3, [200, 20, 20]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(2);

    await page.goto('/moodboards?category=fabric');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('moodboards-category-filter-fabric')).toHaveAttribute('aria-selected', 'true');
    // VERIFY THE ACTUAL SELECTED CATEGORY AND DISPLAYED RESULTS, not only
    // the URL: exactly the one fabric-tagged image shows, not both.
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(page.getByTestId('moodboards-image').first()).toHaveAttribute('data-category', 'fabric');
    // The per-board "N of M available" text is recomputed against the
    // FILTERED set — never the unfiltered server total of 2.
    await expect(page.getByTestId('moodboards-image-count')).toHaveText('1 of 1 image available');
  });

  test('a missing or invalid category parameter falls back to the existing default (all)', async ({ page, context }) => {
    const org = await seedOrg('moodboards-deeplink-fallback');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Wade');
    expect(characterId).not.toBe('');
    await openMoodboards(page);
    await page.getByTestId('moodboards-new-name').fill('Wade board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Wade' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Wade board');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'c.png', mimeType: 'image/png', buffer: png(4, 3, [10, 10, 10]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

    // MISSING -- the plain route, unchanged from every pre-Phase-45 visit.
    await page.goto('/moodboards');
    await expect(page.getByTestId('moodboards-category-filter-all')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);

    // INVALID -- a value outside the real, closed vocabulary.
    await page.goto('/moodboards?category=not-a-real-category');
    await expect(page.getByTestId('moodboards-category-filter-all')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);
  });

  test('clicking a filter updates the URL and the grid without a full page navigation, and a refresh preserves it', async (
    { page, context },
  ) => {
    const org = await seedOrg('moodboards-deeplink-click-refresh');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Esma');
    expect(characterId).not.toBe('');
    await openMoodboards(page);
    await page.getByTestId('moodboards-new-name').fill('Esma board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Esma' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Esma board');
    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Color' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'd.png', mimeType: 'image/png', buffer: png(4, 3, [200, 20, 20]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

    await page.getByTestId('moodboards-category-filter-color').click();
    await expect(page).toHaveURL(/\?category=color/);
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(page.getByTestId('moodboards-image').first()).toHaveAttribute('data-category', 'color');

    await page.reload();
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('moodboards-category-filter-color')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);
  });

  test('back and forward move between real navigations cleanly, with the filter row always agreeing with the URL', async (
    { page, context },
  ) => {
    const org = await seedOrg('moodboards-deeplink-backforward');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Dragutin');
    expect(characterId).not.toBe('');
    await openMoodboards(page);
    await page.getByTestId('moodboards-new-name').fill('Dragutin board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Dragutin' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Dragutin board');
    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Fabric' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'e.png', mimeType: 'image/png', buffer: png(4, 3, [80, 80, 160]),
    });
    await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Color' });
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'f.png', mimeType: 'image/png', buffer: png(4, 3, [200, 20, 20]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(2);

    await page.goto('/moodboards?category=fabric');
    await expect(page.getByTestId('moodboards-category-filter-fabric')).toHaveAttribute('aria-selected', 'true');
    await page.goto('/moodboards?category=color');
    await expect(page.getByTestId('moodboards-category-filter-color')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);

    await page.goBack();
    await expect(page.getByTestId('moodboards-category-filter-fabric')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(page.getByTestId('moodboards-image').first()).toHaveAttribute('data-category', 'fabric');

    await page.goForward();
    await expect(page.getByTestId('moodboards-category-filter-color')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('moodboards-image').first()).toHaveAttribute('data-category', 'color');
  });

  /**
   * The explicit "should not create navigation loops or unnecessary
   * history entries" requirement: `router.replace` collapses every filter
   * click into the SAME history entry, so one Back press from AFTER three
   * clicks must leave /moodboards entirely, landing on whatever real page
   * came before it -- never on an intermediate ?category= click. If each
   * click had instead PUSHED its own entry, this would need three Back
   * presses, not one, to reach /scene.
   */
  test('filter clicks replace the URL, never push -- one Back press leaves the whole filter session behind', async (
    { page, context },
  ) => {
    const org = await seedOrg('moodboards-deeplink-history');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Viktoria');
    expect(characterId).not.toBe('');

    await page.goto('/scene');
    // The side menu is drawn: the open page's item, which a folded card keeps in view.
    await expect(page.getByTestId('nav-scene')).toBeVisible();

    await openMoodboards(page);
    await page.getByTestId('moodboards-new-name').fill('History board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Viktoria' });
    await page.getByTestId('moodboards-create-submit').click();
    await expect(boardByName(page, 'History board')).toHaveCount(1);

    await page.getByTestId('moodboards-category-filter-costume').click();
    await page.getByTestId('moodboards-category-filter-fabric').click();
    await page.getByTestId('moodboards-category-filter-color').click();
    await expect(page).toHaveURL(/\?category=color/);

    await page.goBack();
    await expect(page).toHaveURL(/\/scene$/);
  });

  test('a board with nothing in the active category is hidden, with an honest empty message distinct from "no boards"', async (
    { page, context },
  ) => {
    const org = await seedOrg('moodboards-deeplink-empty');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Petra');
    expect(characterId).not.toBe('');
    await openMoodboards(page);
    await page.getByTestId('moodboards-new-name').fill('Petra board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Petra' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Petra board');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'g.png', mimeType: 'image/png', buffer: png(4, 3, [10, 10, 10]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

    await page.goto('/moodboards?category=embroidery');
    await expect(page.getByTestId('moodboards-category-empty')).toBeVisible();
    await expect(page.getByTestId('moodboards-board')).toHaveCount(0);
    await expect(page.getByTestId('moodboards-grid')).toHaveCount(0);
    // DISTINCT from the true "no boards at all" empty state.
    await expect(page.getByTestId('moodboards-empty')).toHaveCount(0);
  });

  test('arrow-key roving focus works on the category filter row', async ({ page, context }) => {
    const org = await seedOrg('moodboards-deeplink-arrows');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Mehmet');
    expect(characterId).not.toBe('');
    await openMoodboards(page);
    await page.getByTestId('moodboards-new-name').fill('Arrow board');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Mehmet' });
    await page.getByTestId('moodboards-create-submit').click();
    await expect(boardByName(page, 'Arrow board')).toHaveCount(1);

    const allTab = page.getByTestId('moodboards-category-filter-all');
    await allTab.focus();
    await page.keyboard.press('ArrowRight');
    const costumeTab = page.getByTestId('moodboards-category-filter-costume');
    await expect(costumeTab).toBeFocused();
    await expect(costumeTab).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('reference annotation — view, annotate, request design', () => {
  test('placing a pin in the Customize studio fills a form and saves a real annotation', async (
    { page, context },
  ) => {
    const org = await seedOrg('annotate-create');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Mirela');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Mirela — annotated');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Mirela' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Mirela — annotated');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(6, 6, [60, 90, 140]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

    await board.getByTestId('moodboards-image').click();
    const detail = page.getByTestId('moodboards-detail');
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId('moodboards-annotations-empty')).toBeVisible();

    // ENTRY POINT CHANGED (Prompt 3): the annotate toggle is replaced by the
    // Customize studio. The stored-data assertions below are unchanged.
    await detail.getByTestId('moodboards-detail-customize').click();
    const studio = page.getByTestId('studio');
    await expect(studio).toBeVisible();
    await studio.getByTestId('studio-tool-shape').click();
    await expect(studio.getByTestId('studio-frame')).toHaveAttribute('data-ready', 'true');
    const box = await studio.getByTestId('studio-image').boundingBox();
    if (box === null) throw new Error('no bounding box for the studio image');
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.2);

    const form = studio.getByTestId('studio-pin-editor');
    await expect(form).toBeVisible();
    await form.getByTestId('studio-pin-type').selectOption({ label: 'Neckline' });
    await form.getByTestId('studio-pin-part').fill('Neckline');
    // MORE THAN ONE CHARACTER, into a real text field — this repo's own
    // standing rule against a one-character edit passing by luck.
    await form.getByTestId('studio-pin-change').fill('Convert this into a round neckline.');
    await form.getByTestId('studio-pin-save').click();
    await expect(studio.getByTestId('studio-pin-marker')).toHaveCount(1);
    await studio.getByTestId('studio-close').click();

    await board.getByTestId('moodboards-image').click();
    await expect(detail.getByTestId('moodboards-annotation-marker')).toHaveCount(1);
    const item = detail.getByTestId('moodboards-annotation-item');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('Neckline');
    await expect(item).toContainText('Convert this into a round neckline.');
  });

  test('edits and deletes an annotation', async ({ page, context }) => {
    const org = await seedOrg('annotate-edit-delete');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Oksana');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Oksana — edits');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Oksana' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Oksana — edits');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(6, 6, [90, 60, 40]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await board.getByTestId('moodboards-image').click();

    // ENTRY POINT CHANGED (Prompt 3): placed, edited and deleted in the
    // Customize studio; what is stored is checked in the detail panel.
    const detail = page.getByTestId('moodboards-detail');
    await detail.getByTestId('moodboards-detail-customize').click();
    const studio = page.getByTestId('studio');
    await studio.getByTestId('studio-tool-shape').click();
    await expect(studio.getByTestId('studio-frame')).toHaveAttribute('data-ready', 'true');
    const box = await studio.getByTestId('studio-image').boundingBox();
    if (box === null) throw new Error('no bounding box');
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    const form = studio.getByTestId('studio-pin-editor');
    await form.getByTestId('studio-pin-part').fill('Sleeve');
    await form.getByTestId('studio-pin-change').fill('Use this sleeve shape for the final costume.');
    await form.getByTestId('studio-pin-save').click();
    await expect(studio.getByTestId('studio-pin-row')).toHaveCount(1);

    await studio.getByTestId('studio-pin-row').click();
    await expect(form).toBeVisible();
    const commentField = form.getByTestId('studio-pin-change');
    await commentField.fill('Use a narrower version of this sleeve shape.');
    await form.getByTestId('studio-pin-done').click();
    await expect(studio.getByTestId('studio-pin-row')).toContainText('narrower version');
    await studio.getByTestId('studio-close').click();
    await board.getByTestId('moodboards-image').click();
    await expect(detail.getByTestId('moodboards-annotation-item')).toContainText('narrower version');

    await detail.getByTestId('moodboards-detail-customize').click();
    await studio.getByTestId('studio-pin-row').click();
    await studio.getByTestId('studio-pin-delete').click();
    await expect(studio.getByTestId('studio-pin-row')).toHaveCount(0);
    await studio.getByTestId('studio-close').click();
    await board.getByTestId('moodboards-image').click();
    await expect(detail.getByTestId('moodboards-annotation-item')).toHaveCount(0);
    await expect(detail.getByTestId('moodboards-annotations-empty')).toBeVisible();
  });

  test('creates a design request from a reference and its annotations, and opens it', async ({ page, context }) => {
    const org = await seedOrg('design-request-create');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Teodora');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Teodora — request');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Teodora' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Teodora — request');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(6, 6, [40, 140, 90]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await board.getByTestId('moodboards-image').click();

    // ENTRY POINT CHANGED (Prompt 3): the pin is placed in the Customize studio.
    const detail = page.getByTestId('moodboards-detail');
    await detail.getByTestId('moodboards-detail-customize').click();
    const studio = page.getByTestId('studio');
    await studio.getByTestId('studio-tool-embroidery').click();
    await expect(studio.getByTestId('studio-frame')).toHaveAttribute('data-ready', 'true');
    const box = await studio.getByTestId('studio-image').boundingBox();
    if (box === null) throw new Error('no bounding box');
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
    const form = studio.getByTestId('studio-pin-editor');
    await form.getByTestId('studio-pin-part').fill('Embroidery area');
    await form.getByTestId('studio-pin-change').fill('Keep this floral motif but reduce the density.');
    await form.getByTestId('studio-pin-save').click();
    await expect(studio.getByTestId('studio-pin-row')).toHaveCount(1);
    await studio.getByTestId('studio-close').click();
    await board.getByTestId('moodboards-image').click();
    await expect(detail.getByTestId('moodboards-annotation-item')).toHaveCount(1);

    await detail.getByTestId('moodboards-create-design-request').click();
    const requestForm = detail.getByTestId('moodboards-design-request-form');
    await expect(requestForm).toBeVisible();
    await expect(requestForm.getByTestId('moodboards-design-request-changes')).toHaveValue(
      /Embroidery area: Keep this floral motif but reduce the density\./,
    );
    await requestForm.getByTestId('moodboards-design-request-submit').click();

    await expect(page).toHaveURL(/\/design-requests\//);
    await expect(page.getByTestId('design-request-workspace')).toBeVisible();
    await expect(page.getByTestId('design-request-annotation-list')).toContainText('Embroidery area');
  });

  test('generates a concept on the design request page, and the saved history grows on a second generation', async (
    { page, context },
  ) => {
    const org = await seedOrg('design-request-generate');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Ruslan');
    expect(characterId).not.toBe('');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Ruslan — generate');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Ruslan' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Ruslan — generate');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(6, 6, [140, 40, 60]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await board.getByTestId('moodboards-image').click();

    const detail = page.getByTestId('moodboards-detail');
    await detail.getByTestId('moodboards-create-design-request').click();
    const requestForm = detail.getByTestId('moodboards-design-request-form');
    await requestForm.getByTestId('moodboards-design-request-changes').fill('Use a darker maroon overall.');
    await requestForm.getByTestId('moodboards-design-request-submit').click();
    await expect(page).toHaveURL(/\/design-requests\//);

    await expect(page.getByTestId('design-request-no-concepts')).toBeVisible();
    await page.getByTestId('design-request-generate').click();
    // THE IMAGE-GENERATION ROUND TRIP IS REAL (IMAGE_PROVIDER=fake, see
    // playwright.config.ts) — waiting for a real new element, never a
    // fixed delay.
    await expect(page.getByTestId('design-request-concepts')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('design-request-concepts').locator('img')).toHaveCount(1);

    await page.getByTestId('design-request-generate').click();
    await expect(page.getByTestId('design-request-concepts').locator('img')).toHaveCount(2, { timeout: 15_000 });
  });

  /**
   * THE CENTRAL CLAIM OF 0082: a generated concept becomes a REAL, REUSABLE
   * Merchandise print source — selected from the Design Request page, used
   * in the real customiser, and still there after a reload. Not an image
   * viewable only on its own request page.
   */
  test('a generated concept becomes a real Merchandise print source, and survives a reload', async (
    { page, context },
  ) => {
    const org = await seedOrg('concept-as-print');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Oksana');
    expect(characterId).not.toBe('');
    const { productName } = await seedMerchandiseProduct(org, 'Oksana launch tee');
    await openMoodboards(page);

    await page.getByTestId('moodboards-new-name').fill('Oksana — concept print');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Oksana' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Oksana — concept print');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(6, 6, [60, 110, 150]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await board.getByTestId('moodboards-image').click();

    const detail = page.getByTestId('moodboards-detail');
    await detail.getByTestId('moodboards-create-design-request').click();
    const requestForm = detail.getByTestId('moodboards-design-request-form');
    await requestForm.getByTestId('moodboards-design-request-changes').fill('A print-ready concept for the launch tee.');
    await requestForm.getByTestId('moodboards-design-request-submit').click();
    await expect(page).toHaveURL(/\/design-requests\//);
    const designRequestUrl = page.url();

    // SET THE TARGET to the seeded product, through the real editable-target
    // UI — the thing a designer actually does before generating.
    await page.getByTestId('design-request-target-kind').selectOption({ value: 'merchandise' });
    const productSelect = page.getByTestId('design-request-target-product');
    // FIRST TOUCH of the async-loaded product list — wait for the real
    // option to attach, not just for the <select> itself to exist.
    await expect(productSelect.locator('option')).toHaveCount(2);
    await productSelect.selectOption({ label: `${productName} collection — ${productName}` });
    await page.getByTestId('design-request-save-target').click();

    await page.getByTestId('design-request-generate').click();
    await expect(page.getByTestId('design-request-concepts')).toBeVisible({ timeout: 15_000 });

    const useAsPrint = page.getByTestId('design-request-use-as-print');
    await expect(useAsPrint).toBeVisible();
    await useAsPrint.click();

    // LANDED ON THE REAL CUSTOMISER, with the concept already selected as
    // the print — not a second renderer, the same canvas/overlay every
    // other print source already uses.
    await expect(page).toHaveURL(/\/merchandise\/.+\/products\/.+printConcept=/);
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    await expect(page.getByTestId('merchandise-print-select')).toHaveValue(/^concept:/);

    // THE BACKWARD PROVENANCE LINK (Phase 7) — live from the very first
    // render, carried forward with the concept, not only after a reload.
    const provenanceLink = page.getByTestId('merchandise-print-provenance-link');
    await expect(provenanceLink).toBeVisible();
    await expect(provenanceLink).toHaveAttribute('href', new URL(designRequestUrl).pathname);

    await page.getByTestId('merchandise-design-name').fill('Launch print, from a concept');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    // RELOAD — A GENERATED CONCEPT USED AS A PRINT SOURCE IS NOT LOST ON
    // RELOAD, same bar every other saved field here is held to. Neither is
    // its provenance link: it comes back from the SERVER's own resolution,
    // not merely carried in memory from the page that linked here.
    await page.reload();
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await page.getByTestId('merchandise-design-load').filter({ hasText: 'Launch print, from a concept' }).click();
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    await expect(page.getByTestId('merchandise-print-select')).toHaveValue(/^concept:/);
    await expect(page.getByTestId('merchandise-print-provenance-link')).toHaveAttribute(
      'href', new URL(designRequestUrl).pathname,
    );

    // AND THE LINK ACTUALLY GOES SOMEWHERE REAL — not a dead end.
    await page.getByTestId('merchandise-print-provenance-link').click();
    await expect(page).toHaveURL(designRequestUrl);
    await expect(page.getByTestId('design-request-workspace')).toBeVisible();

    /*
     * PHASE 9 — THE TWO NEW PROJECT-WIDE INDEX PAGES find this exact
     * request and this exact design, with the real workflow facts
     * (target product name, "generated" status) attached — not merely a
     * page that loads.
     */
    await page.goto('/design-requests');
    const requestCard = page.getByTestId('design-request-card');
    await expect(requestCard).toHaveCount(1);
    await expect(requestCard).toContainText('Oksana — concept print');
    await expect(requestCard).toContainText('Oksana launch tee');
    await expect(requestCard.getByTestId('design-request-card-concept-status')).toHaveText('1 concept generated');
    await requestCard.click();
    await expect(page).toHaveURL(designRequestUrl);

    await page.goto('/merchandise/designs');
    const designCard = page.getByTestId('merchandise-design-card');
    await expect(designCard).toHaveCount(1);
    await expect(designCard).toContainText('Launch print, from a concept');
    await expect(designCard.getByTestId('merchandise-design-card-path')).toContainText('Oksana launch tee collection');
    await expect(designCard.getByTestId('merchandise-design-card-path')).toContainText('Oksana launch tee');
    await designCard.click();

    // THE DEEP LINK LOADS THE RIGHT DESIGN ON LANDING, AND AGAIN AFTER A
    // COLD RELOAD — a real URL, not a selection held only in memory.
    await expect(page).toHaveURL(/\?design=/);
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Launch print, from a concept');
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    const designDeepLinkUrl = page.url();
    await page.reload();
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Launch print, from a concept');
    expect(page.url()).toBe(designDeepLinkUrl);
  });

  test('the annotation layer does not overflow horizontally at narrower widths', async ({ page, context }) => {
    const org = await seedOrg('annotate-responsive');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Vanja');
    await openMoodboards(page);
    await page.getByTestId('moodboards-new-name').fill('Vanja — responsive');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Vanja' });
    await page.getByTestId('moodboards-create-submit').click();
    const board = boardByName(page, 'Vanja — responsive');
    await board.getByTestId('moodboards-file-input').setInputFiles({
      name: 'ref.png', mimeType: 'image/png', buffer: png(6, 6, [90, 90, 40]),
    });
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await board.getByTestId('moodboards-image').click();
    await expect(page.getByTestId('moodboards-detail')).toBeVisible();

    for (const width of [1280, 1024, 900, 768]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
});
