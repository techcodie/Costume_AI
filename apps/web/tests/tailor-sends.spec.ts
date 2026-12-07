/**
 * EVERY TAB SENDS, AND EVERY SEND IS A REQUEST (preview25; Update 3, Prompt 3b).
 *
 * One test per tab of a workshop's profile: the send lands at /tailor-requests
 * with the right kind, subject and item count, the conversation opens on the
 * first message, and the tab's own count moved where it has one. Then the
 * inbox itself: a new request, a reply with a PDF, the status and the board.
 *
 * Requests are found by their kind (`data-kind`) and rows by their ids, never
 * by position. Text fields get more than one character (CLAUDE.md: a
 * one-character test passes against a React key built from the field).
 */
import { createHash, randomUUID } from 'node:crypto';

import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, WEB_BASE, expectBreakdown, fixturePath, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

interface Setup { org: Seeded; vendorId: string }

async function setup(context: BrowserContext, label: string): Promise<Setup> {
  const org = await seedOrg(label);
  await useSession(context, org);
  const vendorId = randomUUID();
  await withSql((sql) => sql`insert into vendors (id, org_id, name, address, created_by)
    values (${vendorId}, ${org.orgId}, 'Needle Row', '4 Dock Lane, Mumbai', ${org.userId}::uuid)`);
  return { org, vendorId };
}

async function character(org: Seeded, normalized: string, name: string): Promise<string> {
  const id = randomUUID();
  await withSql((sql) => sql`insert into characters (id, org_id, project_id, normalized, canonical_name)
    values (${id}, ${org.orgId}, ${org.projectId}, ${normalized}, ${name})`);
  return id;
}

/**
 * The one request of a kind for this workshop, opened from the inbox. A send
 * writes exactly one message, so the conversation holds that and nothing else.
 */
async function openRequestOfKind(page: Page, vendorId: string, kind: string): Promise<Locator> {
  await page.goto(`/tailor-requests?vendorId=${vendorId}`);
  const card = page.locator(`[data-testid="request-card"][data-kind="${kind}"]`);
  await expect(card).toHaveCount(1);
  await card.click();
  await expect(page.getByTestId('request-view')).toBeVisible();
  const message = page.getByTestId('request-message');
  await expect(message).toHaveCount(1);
  return message;
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n% a pattern\n%%EOF\n');

test.describe('each tab sends one request', () => {
  test('Catalogue: a piece carries what it was made for, its consumption, its cost and its charge; the chips count', async ({ page, context }) => {
    const { org, vendorId } = await setup(context, 'ts-catalogue');
    await withSql((sql) => sql`insert into vendor_tags (org_id, vendor_id, kind, tag, created_by) values
      (${org.orgId}, ${vendorId}, 'category', 'Coat', ${org.userId}::uuid), (${org.orgId}, ${vendorId}, 'service', 'Stitching', ${org.userId}::uuid)`);
    await page.goto(`/vendors/${vendorId}`);
    await expect(page.getByTestId('catalogue-summary')).toHaveText('0 products · Stitching');
    await page.getByTestId('piece-add').click();
    await page.getByTestId('piece-title').fill('Frock coat');
    await page.getByTestId('piece-category').fill('Coat');
    await page.getByTestId('piece-made-for-input').fill('Movie');
    await page.getByTestId('piece-made-for-name').fill('A period feature');
    await page.getByTestId('piece-consumption-input').fill('4 m wool + 2 m lining');
    await page.getByTestId('piece-cost-input').fill('18500');
    await page.getByTestId('piece-charged-input').fill('41000');
    await page.getByTestId('piece-save').click();
    const piece = page.getByTestId('catalogue-piece');
    await expect(piece).toHaveCount(1);
    await expect(piece.getByTestId('piece-made-for')).toHaveText('Movie · A period feature');
    await expect(piece.getByTestId('piece-consumption')).toHaveText('4 m wool + 2 m lining');
    await expect(piece.getByTestId('piece-cost')).toHaveText('₹18,500');
    await expect(piece.getByTestId('piece-charged')).toHaveText('₹41,000');
    await expect(page.locator('[data-testid="catalogue-filter"][data-filter="Coat"]')).toContainText('1');
    // A charge without its currency is refused with a sentence, not a 500.
    await page.getByTestId('piece-add').click();
    await page.getByTestId('piece-title').fill('Cape');
    await page.getByTestId('piece-cost-input').fill('-5');
    await page.getByTestId('piece-save').click();
    await expect(page.getByTestId('piece-error')).toContainText('0 or more');
    // The PDF of the catalogue is a print route with the same facts.
    await page.goto(`/vendors/${vendorId}/catalogue/print`);
    await expect(page.getByTestId('catalogue-print-piece')).toHaveCount(1);
    await expect(page.getByTestId('catalogue-print')).toContainText('₹41,000');
    await expect(page.getByTestId('sidebar')).toHaveCount(0);
  });

  test('Measurement Guide: the size chart fills in and says so; a typed value is kept as typed; the guide is sent', async ({ page, context }) => {
    const { org, vendorId } = await setup(context, 'ts-guide');
    const vesna = await character(org, 'VESNA', 'Vesna');
    await character(org, 'DRAGUTIN', 'Dragutin');
    await withSql(async (sql) => {
      const [p] = await sql<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${org.orgId}, 'Ana Petrova', ${org.userId}::uuid) returning id`;
      // 91.4 cm / 2.54 = 35.98… → 36.0 in, in the performer's own unit.
      await sql`insert into performer_measurements (performer_id, org_id, chest_cm, preferred_unit, updated_by)
        values (${p?.id ?? ''}, ${org.orgId}, 91.4, 'in', ${org.userId}::uuid)`;
      await sql`insert into character_performers (character_id, performer_id, org_id, linked_by)
        values (${vesna}, ${p?.id ?? ''}, ${org.orgId}, ${org.userId}::uuid)`;
    });
    await page.goto(`/vendors/${vendorId}/guide`);
    await expect(page.getByTestId('guide')).toHaveAttribute('data-phase', 'ready');
    await page.locator(`[data-testid="guide-character"][data-character="${vesna}"]`).click();
    const card = page.locator(`[data-testid="guide-card"][data-character="${vesna}"]`);
    await card.locator('[data-testid="guide-garment"][data-garment="Jacket"]').click();
    const chest = card.locator('[data-testid="guide-value"][data-point="Chest"]');
    await expect(chest).toHaveValue('36.0 in');
    await expect(chest).toHaveAccessibleName('Chest, from the size chart');
    await card.locator('[data-testid="guide-value"][data-point="Sleeve"]').fill('25 in');
    await expect(card.locator('[data-testid="guide-value"][data-point="Sleeve"]')).toHaveAccessibleName('Sleeve');
    await page.getByTestId('guide-shot').fill('Shot 12A — wide');
    await page.getByTestId('guide-send').click();
    await expect(page.getByTestId('guide-sent')).toBeVisible();
    await expect(page.getByTestId('guide-sent-row')).toHaveCount(1);
    const message = await openRequestOfKind(page, vendorId, 'measurement_guide');
    await expect(page.getByTestId('request-view-subject')).toContainText('Measurement guide — 1 character');
    await expect(page.locator('[data-testid="request-item"][data-kind="character"]')).toHaveCount(1);
    await expect(message).toContainText('Shot 12A — wide');
    await expect(message).toContainText('Jacket — Chest 36.0 in (size chart), Sleeve 25 in');
    // Only what was opened is sent: a Shirt also has a Chest, and nobody asked for one.
    await expect(message).not.toContainText('Shirt —');
    await expect(message).not.toContainText('Trouser —');
  });

  test('Measurement Glossary: an edit made first is in what was sent', async ({ page, context }) => {
    const { org, vendorId } = await setup(context, 'ts-glossary');
    const chestId = await withSql(async (sql) => {
      const [c] = await sql<{ id: string }[]>`insert into pom_definitions (org_id, name, code, description) values (${org.orgId}, 'Chest', 'chest', null) returning id`;
      await sql`insert into pom_definitions (org_id, name, code, description) values (${org.orgId}, 'Waist', 'waist', null)`;
      return c?.id ?? '';
    });
    await page.goto(`/vendors/${vendorId}/glossary`);
    const row = page.locator(`[data-testid="glossary-row"][data-pom="${chestId}"]`);
    await row.getByTestId('glossary-how').fill('Under the arms, tape level');
    await expect(row.getByTestId('glossary-save-state')).toHaveText('Saved');
    await page.getByTestId('glossary-send').click();
    await expect(page.getByTestId('glossary-sent')).toBeVisible();
    await expect(page.getByTestId('glossary-sent-dates')).toBeVisible();
    const message = await openRequestOfKind(page, vendorId, 'glossary');
    await expect(message).toContainText('1. Chest: Under the arms, tape level');
    // A row nobody described is sent as such, not given a sentence.
    await expect(message).toContainText('2. Waist: no description recorded');
  });

  test('Moodboard: picks are locked, captioned and sent as references to their images', async ({ page, context }) => {
    const { org, vendorId } = await setup(context, 'ts-mood');
    const vesna = await character(org, 'VESNA', 'Vesna');
    /* Each image's id, by its note. */
    const ids = await withSql(async (sql) => {
      const [board] = await sql<{ id: string }[]>`
        insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
        values (${org.orgId}, ${org.projectId}, 'character', ${vesna}, 'Vesna board', ${org.userId}::uuid) returning id`;
      const out = new Map<string, string>();
      for (const note of ['Oilskin coat', 'Rain light', 'Worn leather']) {
        const hash = createHash('sha256').update(note).digest('hex');
        const [img] = await sql<{ id: string }[]>`
          insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, note, created_by)
          values (${org.orgId}, ${board?.id ?? ''}, ${`orgs/${org.orgId}/projects/${org.projectId}/${hash}`}, ${hash}, 100, 'image/png', ${note}, ${org.userId}::uuid)
          returning id`;
        out.set(note, img?.id ?? '');
      }
      return out;
    });
    const coat = ids.get('Oilskin coat') ?? '';
    await page.goto(`/vendors/${vendorId}/moodboard`);
    await expect(page.getByTestId('mood-pick')).toHaveCount(3);
    await expect(page.getByTestId('mood-lock')).toBeDisabled();
    await page.locator(`[data-pick="moodboard:${coat}"]`).click();
    await page.locator(`[data-pick="moodboard:${ids.get('Worn leather') ?? ''}"]`).click();
    await expect(page.getByTestId('mood-lock')).toHaveText('Lock 2 styles');
    await page.getByTestId('mood-lock').click();
    const coatCard = page.locator(`[data-testid="mood-caption-card"][data-pick="moodboard:${coat}"]`);
    await coatCard.getByTestId('mood-character').selectOption(vesna);
    await coatCard.getByTestId('mood-caption').fill('Weathered, not new');
    await page.getByTestId('mood-send').click();
    await expect(page.getByTestId('mood-sent')).toBeVisible();
    const message = await openRequestOfKind(page, vendorId, 'moodboard');
    await expect(page.getByTestId('request-view-subject')).toHaveText('Moodboard — 2 styles');
    await expect(page.locator('[data-testid="request-item"][data-kind="moodboard_image"]')).toHaveCount(2);
    await expect(message).toContainText('Oilskin coat → ');
    await expect(message).toContainText('Vesna — Weathered, not new');
  });

  test('Patterns Library: an attached pattern gets its code and is sent; Message opens that request', async ({ page, context }) => {
    const { vendorId } = await setup(context, 'ts-pattern');
    await page.goto(`/vendors/${vendorId}/patterns`);
    await expect(page.getByTestId('patterns-empty')).toBeVisible();
    await page.getByTestId('pattern-name').fill('Greatcoat');
    await page.getByTestId('pattern-sizes').fill('38–42');
    await page.getByTestId('pattern-file').setInputFiles({ name: 'greatcoat.pdf', mimeType: 'application/pdf', buffer: PDF });
    await page.getByTestId('pattern-attach').click();
    const row = page.getByTestId('pattern-row');
    await expect(row).toHaveCount(1);
    const code = (await row.getByTestId('pattern-code').textContent()) ?? '';
    expect(code).toMatch(/^PT-[0-9A-F]{8}$/);
    await expect(row).toContainText('38–42');
    await expect(page.getByTestId('patterns-linked-count')).toHaveText('1');
    await page.reload();
    await expect(page.getByTestId('tprof-tab-patterns-count')).toHaveText('1');
    await page.getByTestId('pattern-message').click();
    await expect(page.getByTestId('request-view-subject')).toHaveText(`Pattern ${code} — Greatcoat`);
    const message = page.getByTestId('request-message');
    await expect(message).toHaveCount(1);
    await expect(message).toContainText(`Please quote ${code} in every message about it.`);
  });

  test('Raw Material: both lists are shared with the workshop as a request, and with admin as a team note', async ({ page, context }) => {
    const { vendorId } = await setup(context, 'ts-raw');
    await page.goto(`/vendors/${vendorId}/raw-material`);
    await expect(page.getByTestId('raw')).toHaveAttribute('data-phase', 'ready');
    await page.getByTestId('raw-title').fill('Charcoal wool');
    await page.getByTestId('raw-qty').fill('12');
    await page.getByTestId('raw-unit').fill('m');
    await page.getByTestId('raw-vendor').fill('Mill Road Fabrics');
    await page.getByTestId('raw-add').click();
    await expect(page.getByTestId('raw-count-send')).toHaveText('1');
    await page.getByTestId('raw-tab-arrange').click();
    await page.getByTestId('raw-title').fill('Horsehair canvas');
    await page.getByTestId('raw-qty').fill('3');
    await page.getByTestId('raw-unit').fill('m');
    await page.getByTestId('raw-add').click();
    await expect(page.getByTestId('raw-count-arrange')).toHaveText('1');
    await page.getByTestId('raw-share-tailor').click();
    await expect(page.getByTestId('raw-shared')).toContainText('Shared with Needle Row');
    await page.getByTestId('raw-share-admin').click();
    await expect(page.getByTestId('raw-share-line')).toHaveCount(2);
    await expect(page.getByTestId('raw-shares')).toContainText('shared with admin (records)');
    await page.getByTestId('team-notes-fold').locator('summary').click();
    await expect(page.getByTestId('message')).toContainText('Raw material list — for records');
    const message = await openRequestOfKind(page, vendorId, 'raw_material');
    await expect(page.locator('[data-testid="request-item"][data-kind="material_request"]')).toHaveCount(2);
    await expect(message).toContainText('We are sending: Charcoal wool 12 m (Mill Road Fabrics)');
    await expect(message).toContainText('Please arrange: Horsehair canvas 3 m');
  });

  test('Inventory: an item for this workshop is sent once, and then says when', async ({ page, context }) => {
    const { vendorId } = await setup(context, 'ts-inventory');
    await page.goto(`/vendors/${vendorId}/inventory`);
    await page.getByTestId('inv-add').click();
    await page.getByTestId('inv-name').fill('Collar studs, brass');
    await page.getByTestId('inv-category').selectOption('trim');
    await page.getByTestId('inv-qty').fill('12');
    await page.getByTestId('inv-unit').selectOption('pc');
    await page.getByTestId('inv-list').selectOption('send');
    await page.getByTestId('inv-save').click();
    await expect(page.getByTestId('inv-count-send')).toHaveText('1');
    await expect(page.getByTestId('inv-card')).toHaveCount(1);
    await page.getByTestId('inv-send').click();
    await expect(page.getByTestId('inv-sent')).toBeVisible();
    await expect(page.getByTestId('inv-sent-badge')).toHaveCount(1);
    await expect(page.getByTestId('inv-send')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('tprof-tab-inventory-count')).toHaveText('1');
    const message = await openRequestOfKind(page, vendorId, 'inventory');
    await expect(page.getByTestId('request-view-subject')).toHaveText('Inventory dispatch — 1 item');
    await expect(message).toContainText('Collar studs, brass — 12 pc');
  });

  test('Budgeting: an incomplete budget is refused; a complete line is saved and sent with its arithmetic', async ({ page, context }) => {
    const { vendorId } = await setup(context, 'ts-budget');
    // A real breakdown, so the scene keys and characters come from the parser.
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);
    await page.goto(`/vendors/${vendorId}/budgeting`);
    await expect(page.getByTestId('budget-lines')).toHaveAttribute('data-phase', 'ready');
    const row = page.getByTestId('budget-row');
    await expect(row).toHaveCount(1);
    await row.getByTestId('budget-garments').fill('3');
    await page.getByTestId('budget-send').click();
    await expect(page.getByTestId('budget-error')).toHaveText('Complete at least one row (scene, character, garments, budget)');
    // Any scene with a character in it will do, from the breakdown the tab reads; it is then chosen by its key.
    const res = await page.request.get(`${WEB_BASE}/api/tailor-breakdown`);
    expect(res.ok()).toBe(true);
    const { scenes } = await res.json() as { scenes: { key: string; characterIds: string[] }[] };
    const scene = scenes.find((s) => s.characterIds.length > 0);
    const characterId = scene?.characterIds.find((id) => id !== '');
    expect(scene !== undefined && characterId !== undefined, 'the parsed fixture has a scene with a character in it').toBe(true);
    await row.getByTestId('budget-scene').selectOption(scene?.key ?? '');
    await row.getByTestId('budget-character').selectOption(characterId ?? '');
    await row.getByTestId('budget-garments').fill('3');
    // Leaving Garments sends a save that cannot hold the budget typed next; "Saved" waits for the one that does.
    await row.getByTestId('budget-per').fill('1500');
    // 3 × ₹1,500 = ₹4,500
    await expect(row.getByTestId('budget-total')).toHaveText('₹4,500');
    await expect(page.getByTestId('budget-save-state')).toHaveText('Saved');
    // The tab's count is drawn on the server and the rows arrive after it. Hold the rows back, so a Send
    // that does not wait for them is caught every time rather than only on a slow run (it was, once).
    await page.route('**/api/tailors/*/budget-lines', async (route) => {
      if (route.request().method() === 'GET') await new Promise((resolve) => { setTimeout(resolve, 1500); });
      await route.continue();
    });
    await page.reload();
    await expect(page.getByTestId('tprof-tab-budgeting-count')).toHaveText('1 line');
    await page.getByTestId('budget-send').click();
    await expect(page.getByTestId('budget-sent')).toBeVisible();
    // A read still held in its 1.5 s goes on first: removing the route from under it
    // fails the test with "Route is already handled" (Playwright's unrouteAll, 'wait').
    await page.unrouteAll({ behavior: 'wait' });
    await expect(page.getByTestId('budget-row').getByTestId('budget-total')).toHaveText('₹4,500');
    await expect(page.getByTestId('budget-sent-line')).toContainText('sent ₹4,500 for 3 garments');
    const message = await openRequestOfKind(page, vendorId, 'budget');
    await expect(message).toContainText('3 garments × ₹1,500 = ₹4,500');
    await expect(message).toContainText('Total: ₹4,500');
    await expect(page.locator('[data-testid="request-item"][data-kind="budget_line"]')).toHaveCount(1);
  });

  test('Shipping: the box is recorded; a courier with no rate shows none; no AWB is invented', async ({ page, context }) => {
    const { org, vendorId } = await setup(context, 'ts-ship');
    await withSql((sql) => sql`insert into couriers (org_id, name, service, usual_days, usual_cost_minor, currency, created_by) values
      (${org.orgId}, 'Swift Parcel', 'Express', '1–2 days', 25000, 'INR', ${org.userId}::uuid),
      (${org.orgId}, 'Studio runner', null, null, null, null, ${org.userId}::uuid)`);
    await page.goto(`/vendors/${vendorId}/shipping`);
    await expect(page.getByTestId('ship-pickup-address')).toHaveText('4 Dock Lane, Mumbai');
    const runner = page.locator('[data-testid="ship-courier"]', { hasText: 'Studio runner' });
    await expect(runner.getByTestId('ship-courier-rate')).toHaveText('no rate on file');
    await expect(page.locator('[data-testid="ship-courier"]', { hasText: 'Swift Parcel' }).getByTestId('ship-courier-rate')).toHaveText('₹250 usual');
    await page.getByTestId('ship-to').fill('Wardrobe truck, Gate 2');
    await page.getByTestId('ship-l').fill('60');
    await page.getByTestId('ship-w').fill('40');
    await page.getByTestId('ship-h').fill('30');
    await page.getByTestId('ship-kg').fill('6');
    // 60 × 40 × 30 / 5000 = 14.4 kg volumetric, above the 6 kg actual.
    await expect(page.getByTestId('ship-weights')).toHaveText('Volumetric weight 14.4 kg · chargeable 14.4 kg');
    await runner.click();
    await page.getByTestId('ship-create').click();
    await expect(page.getByTestId('ship-sent')).toBeVisible();
    const label = page.getByTestId('shipment-label');
    await expect(label).toHaveCount(1);
    await expect(label.getByTestId('shipment-awb')).toHaveText('AWB to be assigned by Studio runner');
    await expect(label).not.toContainText('₹');
    const shipmentId = await label.getAttribute('data-shipment');
    await page.goto(`/vendors/${vendorId}/shipping/${shipmentId ?? ''}/label`);
    await expect(page.getByTestId('label-awb')).toHaveText('AWB to be assigned by Studio runner');
    const message = await openRequestOfKind(page, vendorId, 'shipment');
    await expect(page.getByTestId('request-view-subject')).toHaveText('Pickup scheduled — Studio runner');
    await expect(message).toContainText('Box 60×40×30 cm, 6 kg');
  });
});

test.describe('the inbox', () => {
  test('a new request opens on its conversation; a reply carries a PDF that only downloads; the status moves the tiles', async ({ page, context }) => {
    const { vendorId } = await setup(context, 'ts-inbox');
    await page.goto(`/tailor-requests?vendorId=${vendorId}&new=1`);
    await expect(page.getByTestId('trq-empty')).toBeVisible();
    await page.getByTestId('new-request-subject').fill('Palace ball — full ensemble');
    await page.getByTestId('new-request-note').fill('Quote with fabric, please.');
    await page.getByTestId('new-request-budget').fill('82000');
    await page.getByTestId('new-request-send').click();
    await expect(page.getByTestId('request-view-subject')).toHaveText('Palace ball — full ensemble');
    const opening = page.getByTestId('request-message');
    await expect(opening).toHaveCount(1);
    await expect(opening).toContainText('Quote with fabric, please.');
    await page.getByTestId('reply-body').fill('Swatches attached for the gown.');
    await page.getByTestId('reply-files').setInputFiles({ name: 'swatches.pdf', mimeType: 'application/pdf', buffer: PDF });
    await page.getByTestId('reply-send').click();
    await expect(page.getByTestId('request-message')).toHaveCount(2);
    const file = page.getByTestId('message-file');
    await expect(file).toHaveText('swatches.pdf');
    const href = await file.getAttribute('href');
    const response = await page.request.get(`${WEB_BASE}${href ?? ''}`);
    expect(response.headers()['content-disposition']).toBe('attachment; filename="swatches.pdf"');
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
    await page.getByTestId('request-view-status').selectOption('quoted');
    await expect(page.getByTestId('request-view-status')).toHaveValue('quoted');
    await page.goto(`/tailor-requests?vendorId=${vendorId}`);
    await expect(page.getByTestId('trq-kpi-quoted').locator('dd')).toHaveText('1');
    await expect(page.getByTestId('trq-kpi-new').locator('dd')).toHaveText('0');
    await page.getByTestId('trq-tab-board').click();
    await expect(page.getByTestId('trq-col-quoted').getByTestId('request-card')).toHaveCount(1);
    await expect(page.getByTestId('trq-col-new').getByTestId('request-card')).toHaveCount(0);
    // My Space's card counts what is not done: one quoted request (his side menu's chips carry no figure).
    await page.goto('/studio/my-space');
    await expect(page.getByTestId('studio-count-tailor-requests')).toHaveText('1open');
  });

  test('another organisation never sees a request', async ({ page, context, browser }) => {
    const { org, vendorId } = await setup(context, 'ts-isolation');
    const requestId = await withSql(async (sql) => {
      const [r] = await sql<{ id: string }[]>`
        insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
        values (${org.orgId}, ${org.projectId}, ${vendorId}, 'manual', 'Private to this org', 'new', ${org.userId}::uuid) returning id`;
      await sql`insert into tailor_request_messages (org_id, request_id, body, author_user_id)
        values (${org.orgId}, ${r?.id ?? ''}, 'Only for us.', ${org.userId}::uuid)`;
      return r?.id ?? '';
    });
    const other = await seedOrg('ts-isolation-other');
    const theirs = await browser.newContext();
    try {
      await useSession(theirs, other);
      const p = await theirs.newPage();
      await p.goto(`/tailor-requests/${requestId}`);
      await expect(p.getByTestId('trq-missing')).toBeVisible();
      await p.goto('/tailor-requests?tab=requests');
      await expect(p.getByTestId('trq-empty')).toBeVisible();
    } finally {
      await theirs.close();
    }
    await page.goto(`/tailor-requests/${requestId}`);
    await expect(page.getByTestId('request-view-subject')).toHaveText('Private to this org');
  });
});

test('at 390px nothing scrolls sideways on the nine tabs or Tailor Requests', async ({ page, context }) => {
  const { vendorId } = await setup(context, 'ts-390');
  await page.setViewportSize({ width: 390, height: 844 });
  /* Each tab's panel, which says when it has read its rows; overflow is measured once it has. */
  const panels: Record<string, string> = {
    '': 'catalogue', '/guide': 'guide', '/glossary': 'glossary', '/moodboard': 'mood', '/patterns': 'patterns-send',
    '/raw-material': 'raw', '/inventory': 'inv', '/budgeting': 'budget-lines', '/shipping': 'ship-form',
  };
  for (const [path, panel] of Object.entries(panels)) {
    await page.goto(`/vendors/${vendorId}${path}`);
    await expect(page.getByTestId('tprof-name')).toHaveText('Needle Row');
    await expect(page.getByTestId(panel)).toHaveAttribute('data-phase', 'ready');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on /vendors/<id>${path}`).toBeLessThanOrEqual(0);
  }
  await page.goto('/tailor-requests?tab=requests');
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'ready');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal overflow on /tailor-requests').toBeLessThanOrEqual(0);
});
