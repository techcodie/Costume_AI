/**
 * MADE TO MEASURE AND MOODBOARDS, AS THE TEACHER DREW THEM (26 November 2026,
 * 0141).
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - a client is added on the board — name, gender, role, note, unit — and
 *     its card shows what has been taken, step by step, with the progress;
 *   - the seven steps keep what is typed: garments (the design's and the
 *     client's own), measurements typed with a decimal point, nudged, shown in
 *     inches when asked; the timeline planned back from delivery; the budget's
 *     total, advance, balance and the cap; the brief. Each is read back from
 *     the DATABASE once the screen says it is saved — "the screen shows it"
 *     and "it was kept" are two claims;
 *   - the review's headline and the measurement sheet copied for a tailor;
 *   - references: uploaded, captioned, picked from a moodboard picture tagged
 *     to the client (the same picture, not a copy), removed;
 *   - moodboards: a board made and tagged, pictures uploaded, a Pinterest pin
 *     that waits for its picture, categories, a picture customized with a
 *     numbered point and an adjusted look, the lightbox, the board removed;
 *   - a client's profile edited, and the client removed.
 *
 * Text is typed key by key (CLAUDE.md: a one-character test asserts nothing
 * about a field that loses focus). Clients, boards and pictures are found by
 * their ids; corpus names stand in for people.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

const card = (page: Page, id: string) => page.locator(`[data-testid="mtm-card"][data-client="${id}"]`);
const measure = (page: Page, part: string, k: string) => page.locator(`[data-testid="mtm-measure"][data-part="${part}"][data-k="${k}"]`);
const saved = async (page: Page): Promise<void> => { await expect(page.getByTestId('mtm-saved')).toHaveAttribute('data-state', 'saved'); };
const step = (page: Page, id: string) => page.locator(`[data-testid="mtm-step"][data-step="${id}"]`);

/** Today and n days from it, in this machine's calendar — the browser's too. */
function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Row {
  unit: string; gender: string | null; role: string | null; garments_top: string[]; custom_top: string[]; garments_bottom: string[];
  top_shoulder_cm: number | null; top_chest_cm: number | null; top_waist_cm: number | null; top_sleeve_cm: number | null; bottom_waist_cm: number | null;
  measure_on: string | null; deliver_on: string | null; budget_cap_inr: number | null; fabric_inr: number | null; labour_inr: number | null; advance_pct: number;
  fit: string | null; colour: string | null; notes: string | null;
}
const profileOf = async (clientId: string): Promise<Row | undefined> => (await withOwner((sql) => sql<Row[]>`
  select unit, gender, role, garments_top, custom_top, garments_bottom,
         top_shoulder_cm::float8 as top_shoulder_cm, top_chest_cm::float8 as top_chest_cm, top_waist_cm::float8 as top_waist_cm,
         top_sleeve_cm::float8 as top_sleeve_cm, bottom_waist_cm::float8 as bottom_waist_cm,
         measure_on::text as measure_on, deliver_on::text as deliver_on, budget_cap_inr::float8 as budget_cap_inr,
         fabric_inr::float8 as fabric_inr, labour_inr::float8 as labour_inr, advance_pct, fit, colour, notes
  from made_to_measure_profiles where client_id = ${clientId}::uuid`))[0];

test('a client is added on the board and taken through the seven steps, each kept as it is typed', async ({ page, context }) => {
  const org = await seedOrg('mtm-steps');
  await useSession(context, org);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/designer/made-to-measure');
  await pageReady(page);
  // Its own page under Design Studio, not one tab of his four-page file: no strip of the other three; its bar and its board.
  await expect(page.getByTestId('mtm-mods')).toHaveCount(0);
  // The board keeps its line; its heading repeated the page's head line, so it is left out (named once).
  await expect(page.getByTestId('mtm-board')).toContainText('Client profiles with measurements');
  await expect(page.getByTestId('mtm-board').getByRole('heading')).toHaveCount(0);
  await expect(page.getByTestId('mtm-card')).toHaveCount(0);

  await page.getByTestId('mtm-add').click();
  const modal = page.getByTestId('mtm-client-modal');
  await modal.getByTestId('mtm-client-name').pressSequentially('VESNA');
  await expect(modal.getByTestId('mtm-client-name')).toHaveValue('VESNA');
  await modal.getByTestId('mtm-gender-female').click();
  await modal.getByTestId('mtm-client-role').pressSequentially('Lead · Film');
  await modal.getByTestId('mtm-client-note').pressSequentially('Athletic build, likes structured shoulders.');
  await modal.getByTestId('mtm-client-save').click();
  await expect(modal).toHaveCount(0);

  await expect(page.getByTestId('mtm-card')).toHaveCount(1);
  const [client] = await withOwner((sql) => sql<{ id: string }[]>`select id from personal_clients where org_id = ${org.orgId}::uuid and name = 'VESNA'`);
  const id = client?.id ?? '';
  await expect(card(page, id)).toContainText('female · Lead · Film');
  await expect(card(page, id)).toContainText('Athletic build, likes structured shoulders.');
  await expect(card(page, id).getByTestId('mtm-card-progress')).toHaveText('0 / 6');
  expect(await profileOf(id)).toMatchObject({ gender: 'female', role: 'Lead · Film', unit: 'cm', advance_pct: 50 });

  // ── Top ──
  await card(page, id).click();
  await expect(page.getByTestId('mtm-client')).toHaveAttribute('data-client', id);
  await expect(step(page, 'top')).toHaveAttribute('aria-current', 'step');
  // A woman's suggestions include the design's women's garments.
  await expect(page.locator('[data-testid="mtm-garment"][data-part="top"][data-garment="Corset"]')).toBeVisible();
  await page.locator('[data-testid="mtm-garment"][data-part="top"][data-garment="Blazer"]').click();
  await expect(page.locator('[data-testid="mtm-garment"][data-part="top"][data-garment="Blazer"]')).toHaveAttribute('aria-pressed', 'true');
  const own = page.locator('[data-testid="mtm-garment-own"][data-part="top"]');
  await own.pressSequentially('Poncho');
  await own.press('Enter');
  await expect(page.locator('[data-testid="mtm-garment"][data-part="top"][data-garment="Poncho"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid="mtm-garment-remove"][data-garment="Poncho"]')).toBeVisible();

  for (const [k, typed] of [['shoulder', '46'], ['chest', '96.5'], ['waist', '80']] as const) {
    const input = measure(page, 'top', k).getByTestId('mtm-measure-input');
    await input.pressSequentially(typed);
    await expect(input).toHaveValue(typed);
    await expect(measure(page, 'top', k).getByTestId('mtm-measure-state')).toHaveText('Taken');
  }
  // Nudged from the slider's starting place: 60 + 0.5.
  await measure(page, 'top', 'sleeve').getByTestId('mtm-measure-inc').click();
  await expect(measure(page, 'top', 'sleeve').getByTestId('mtm-measure-input')).toHaveValue('60.5');
  await expect(page.locator('[data-testid="mtm-side-row"][data-part="top"][data-k="chest"] dd')).toHaveText('96.5 cm');
  await expect(page.locator('[data-line="top-chest"]')).toHaveAttribute('data-taken', 'true');
  await expect(page.locator('[data-line="top-neck"]')).toHaveAttribute('data-taken', 'false');
  await expect(step(page, 'top')).toHaveAttribute('data-done', 'true');
  await saved(page);
  await expect.poll(async () => (await profileOf(id))?.top_chest_cm).toBe(96.5);
  expect(await profileOf(id)).toMatchObject({ top_shoulder_cm: 46, top_waist_cm: 80, top_sleeve_cm: 60.5, garments_top: ['Blazer', 'Poncho'], custom_top: ['Poncho'] });

  // ── Bottom ──
  await page.getByTestId('mtm-next').click();
  await expect(step(page, 'bottom')).toHaveAttribute('aria-current', 'step');
  await page.locator('[data-testid="mtm-garment"][data-part="bottom"][data-garment="Trousers"]').click();
  await measure(page, 'bottom', 'waist').getByTestId('mtm-measure-input').pressSequentially('82');
  await expect(step(page, 'bottom')).toHaveAttribute('data-done', 'true');

  // ── Timeline: planned back from a delivery 30 days out ──
  await step(page, 'time').click();
  await page.getByTestId('mtm-plan').click();
  await expect(page.locator('[data-testid="mtm-milestone"][data-k="deliver"] input')).toHaveValue(day(30));
  await expect(page.locator('[data-testid="mtm-milestone"][data-k="measure"] input')).toHaveValue(day(0));
  await expect(page.locator('[data-testid="mtm-milestone"][data-k="fit1"] input')).toHaveValue(day(18));

  // ── Budget ──
  await step(page, 'budget').click();
  await page.getByTestId('mtm-cap').pressSequentially('25000');
  await page.locator('[data-testid="mtm-cost"][data-k="fabric"]').pressSequentially('9000');
  await page.locator('[data-testid="mtm-cost"][data-k="labour"]').pressSequentially('8000');
  await expect(page.getByTestId('mtm-total')).toHaveText('₹17,000');
  await expect(page.getByTestId('mtm-advance-amount')).toHaveText('₹8,500');
  await expect(page.getByTestId('mtm-balance')).toHaveText('₹8,500');
  await expect(page.getByTestId('mtm-flag')).toHaveText('₹8,000 within the client cap');
  await page.locator('[data-testid="mtm-cost"][data-k="other"]').pressSequentially('10000');
  await expect(page.getByTestId('mtm-flag')).toHaveText('₹2,000 over the client cap');
  await page.locator('[data-testid="mtm-cost"][data-k="other"]').fill('');
  await expect(page.getByTestId('mtm-total')).toHaveText('₹17,000');

  // ── Design brief ──
  await step(page, 'design').click();
  await page.locator('[data-testid="mtm-fit"][data-fit="relaxed"]').click();
  await page.getByTestId('mtm-colour').pressSequentially('Charcoal');
  await page.getByTestId('mtm-notes').pressSequentially('Peak lapel, lined in deep red.');
  await expect(page.getByTestId('mtm-notes')).toHaveValue('Peak lapel, lined in deep red.');

  // ── Review ──
  await step(page, 'review').click();
  await expect(page.getByTestId('mtm-review-headline')).toHaveText('Charcoal Blazer + Poncho + Trousers');
  await expect(page.getByTestId('mtm-review-total')).toHaveText('₹17,000');
  await saved(page);
  await page.getByTestId('mtm-copy').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('MADE TO MEASURE: VESNA (female) - Lead · Film');
  const sheet = await page.evaluate(() => navigator.clipboard.readText());
  expect(sheet).toContain('DESIGN: Charcoal Blazer + Poncho + Trousers');
  expect(sheet).toContain('  Chest: 96.5');
  expect(sheet).toContain('  Total: Rs 17,000 | Advance 50%');

  await expect.poll(async () => (await profileOf(id))?.colour).toBe('Charcoal');
  expect(await profileOf(id)).toMatchObject({
    garments_bottom: ['Trousers'], bottom_waist_cm: 82, measure_on: day(0), deliver_on: day(30),
    budget_cap_inr: 25000, fabric_inr: 9000, labour_inr: 8000, fit: 'relaxed', notes: 'Peak lapel, lined in deep red.',
  });

  // In inches: shown converted, kept in centimetres.
  await step(page, 'top').click();
  await page.locator('[data-testid="mtm-unit"][data-unit="in"]').click();
  await expect(measure(page, 'top', 'chest').getByTestId('mtm-measure-input')).toHaveValue('38');
  await saved(page);
  await expect.poll(async () => (await profileOf(id))?.unit).toBe('in');
  expect((await profileOf(id))?.top_chest_cm).toBe(96.5);

  // Back on the board, the card says what was taken: five of six (no references yet).
  await step(page, 'review').click();
  await page.getByTestId('mtm-finish').click();
  await expect(card(page, id).getByTestId('mtm-card-progress')).toHaveText('5 / 6');
  await expect(card(page, id).locator('[data-testid="mtm-card-row"][data-row="Top"]')).toContainText('38 in chest');
  await expect(card(page, id).locator('[data-testid="mtm-card-row"][data-row="Budget"]')).toContainText('₹17,000');
  await expect(card(page, id).locator('[data-testid="mtm-card-row"][data-row="References"]')).toHaveClass(/is-off/);
});

test('moodboards: a board is made and tagged, filled with pictures and a pin, a picture customized, and the board removed', async ({ page, context }) => {
  const org = await seedOrg('mtm-moods');
  await useSession(context, org);
  const client = (await (await page.request.post('/api/personal-clients', { data: { name: 'DRAGUTIN MILOSAVLJEVIC' } })).json()) as { item: { id: string } };
  await page.goto('/designer/moodboards?tab=reference');
  await pageReady(page);
  await expect(page.getByTestId('mtm-mods')).toHaveCount(0);
  await expect(page.getByTestId('mtm-mood-summary')).toHaveText('0 boards · 0 images · 0 from Pinterest');

  await page.getByTestId('mtm-mood-new').click();
  const form = page.getByTestId('mtm-board-modal');
  await form.getByTestId('mtm-board-name').pressSequentially('Day wear references');
  await form.getByTestId('mtm-board-project').fill('');
  await form.getByTestId('mtm-board-project').pressSequentially('Feature');
  await form.getByTestId('mtm-board-scene').pressSequentially('Scene 4 · Market');
  await form.getByTestId('mtm-board-client').selectOption(client.item.id);
  await form.getByTestId('mtm-board-save').click();

  // Created, the board opens and asks for its images.
  const detail = page.getByTestId('mtm-mood-detail');
  await expect(detail).toContainText('Day wear references');
  await expect(detail).toContainText('Scene 4 · Market');
  await expect(detail).toContainText('DRAGUTIN MILOSAVLJEVIC');
  const add = page.getByTestId('mtm-add-modal');
  await expect(add).toBeVisible();
  await add.getByTestId('mtm-add-files').setInputFiles([
    { name: 'dress.png', mimeType: 'image/png', buffer: png(200, 260, [201, 116, 58]) },
    { name: 'check.png', mimeType: 'image/png', buffer: png(200, 160, [75, 106, 143]) },
  ]);
  await expect(add.getByTestId('mtm-add-staged').locator('li')).toHaveCount(2);
  await add.getByTestId('mtm-add-cat').selectOption('fabric');
  await add.getByTestId('mtm-add-cap').pressSequentially('Blue wool check');
  await expect(add.getByTestId('mtm-add-save')).toHaveText('Add 2 images');
  await add.getByTestId('mtm-add-save').click();
  await expect(add).toHaveCount(0);
  await expect(detail.getByTestId('mtm-mood-item')).toHaveCount(2);

  // A Pinterest pin: its link and the consent are both needed; its picture can wait.
  await detail.getByTestId('mtm-mood-pin').click();
  await expect(add.getByTestId('mtm-add-save')).toBeDisabled();
  await add.getByTestId('mtm-add-link').pressSequentially('https://www.pinterest.com/pin/123/');
  await expect(add.getByTestId('mtm-add-save')).toBeDisabled();
  await add.getByTestId('mtm-add-consent').check();
  await add.getByTestId('mtm-add-cat').selectOption('print');
  await add.getByTestId('mtm-add-save').click();
  const pin = detail.locator('[data-testid="mtm-mood-item"][data-kind="pin"]');
  await expect(pin).toContainText('No picture yet');
  await pin.getByTestId('mtm-item-attach').setInputFiles({ name: 'pin.png', mimeType: 'image/png', buffer: png(180, 240, [194, 74, 106]) });
  await expect(pin.getByTestId('mtm-item-open')).toBeVisible();

  // Categories: only those present, and each narrows the pictures.
  await expect(detail.getByTestId('mtm-mood-cat')).toHaveText(['All', 'Fabric', 'Print']);
  await detail.locator('[data-testid="mtm-mood-cat"][data-cat="print"]').click();
  await expect(detail.getByTestId('mtm-mood-item')).toHaveCount(1);
  await detail.locator('[data-testid="mtm-mood-cat"][data-cat="all"]').click();
  await expect(detail.getByTestId('mtm-mood-item')).toHaveCount(3);

  // Customize the first picture: a numbered point with its note, a brighter black-and-white look, a caption.
  const [first] = await withOwner((sql) => sql<{ id: string }[]>`select id from reference_board_items where org_id = ${org.orgId}::uuid and kind = 'image' order by created_at, id limit 1`);
  const item = detail.locator(`[data-testid="mtm-mood-item"][data-item="${first?.id ?? ''}"]`);
  await item.getByTestId('mtm-item-customize').click();
  const cz = page.getByTestId('mtm-cz');
  await expect(cz.getByTestId('mtm-cz-image').locator('img')).toBeVisible();
  await cz.getByTestId('mtm-cz-image').click({ position: { x: 20, y: 30 } });
  await expect(cz.getByTestId('mtm-cz-point')).toHaveCount(1);
  await cz.getByTestId('mtm-cz-note').pressSequentially('Fitted bodice');
  await expect(cz.getByTestId('mtm-cz-note')).toHaveValue('Fitted bodice');
  const brightness = cz.locator('[data-testid="mtm-cz-look"][data-k="brightness"]');
  await brightness.focus();
  for (let i = 0; i < 20; i += 1) await brightness.press('ArrowRight');
  await expect(brightness).toHaveValue('120');
  await cz.getByTestId('mtm-cz-bw').check();
  await cz.getByTestId('mtm-cz-caption').fill('');
  await cz.getByTestId('mtm-cz-caption').pressSequentially('Burnt orange day dress');
  await cz.getByTestId('mtm-cz-done').click();
  await expect(cz).toHaveCount(0);
  await expect(item).toContainText('● 1 point');
  await expect(item).toContainText('Burnt orange day dress');
  const [kept] = await withOwner((sql) => sql<{ points: { note: string }[]; brightness: number; grayscale: boolean; caption: string | null }[]>`
    select points, brightness, grayscale, caption from reference_board_items where id = ${first?.id ?? ''}::uuid`);
  expect(kept).toMatchObject({ brightness: 120, grayscale: true, caption: 'Burnt orange day dress' });
  expect(kept?.points.map((p) => p.note)).toEqual(['Fitted bodice']);

  // The lightbox: the picture, its place in the set, its points.
  await item.getByTestId('mtm-item-open').click();
  const box = page.getByTestId('mtm-lightbox');
  await expect(box.getByTestId('mtm-lightbox-count')).toHaveText('1 / 3');
  await expect(box.getByTestId('mtm-lightbox-caption')).toHaveText('Burnt orange day dress');
  await expect(box).toContainText('Fitted bodice');
  await box.getByTestId('mtm-lightbox-next').click();
  await expect(box.getByTestId('mtm-lightbox-count')).toHaveText('2 / 3');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);

  // The list: one board, three images, one from Pinterest, one customized.
  await detail.getByTestId('mtm-mood-back').click();
  await expect(page.getByTestId('mtm-mood-summary')).toHaveText('1 board · 3 images · 1 from Pinterest');
  const boardCard = page.getByTestId('mtm-mood-card');
  await expect(boardCard.locator('[data-row="Images"] .mtm__r')).toHaveText('3');
  await expect(boardCard.locator('[data-row="Pinterest pins"] .mtm__r')).toHaveText('1');
  await expect(boardCard.locator('[data-row="Customized"] .mtm__r')).toHaveText('1');
  await expect(page.locator('[data-testid="mtm-mood-proj"][data-proj="Feature"]')).toBeVisible();

  // Removed, after asking twice.
  await boardCard.click();
  await page.getByTestId('mtm-mood-edit').click();
  await page.getByTestId('mtm-board-delete').click();
  await expect(page.getByTestId('mtm-board-delete')).toHaveText('Click again to confirm');
  await page.getByTestId('mtm-board-delete').click();
  await expect(page.getByTestId('mtm-mood-summary')).toHaveText('0 boards · 0 images · 0 from Pinterest');
});

test('references: uploaded and captioned, picked from a moodboard picture tagged to the client, and removed', async ({ page, context }) => {
  const org = await seedOrg('mtm-refs');
  await useSession(context, org);
  const client = (await (await page.request.post('/api/personal-clients', { data: { name: 'VESNA' } })).json()) as { item: { id: string } };
  const id = client.item.id;
  // What the page before this one kept for the client is still shown.
  await withOwner((sql) => sql`insert into library_items (org_id, library, personal_client_id, title, created_by) values (${org.orgId}::uuid, 'm2m', ${id}::uuid, 'Front, relaxed', ${org.userId}::uuid)`);
  // A moodboard picture tagged to the client.
  await page.goto('/designer/moodboards?tab=reference');
  await pageReady(page);
  await page.getByTestId('mtm-mood-new').click();
  await page.getByTestId('mtm-board-name').pressSequentially('Fittings');
  await page.getByTestId('mtm-board-save').click();
  const add = page.getByTestId('mtm-add-modal');
  await add.getByTestId('mtm-add-files').setInputFiles({ name: 'swatch.png', mimeType: 'image/png', buffer: png(120, 120, [107, 31, 43]) });
  await add.getByTestId('mtm-add-client').selectOption(id);
  await add.getByTestId('mtm-add-cap').pressSequentially('Burgundy swatch');
  await add.getByTestId('mtm-add-save').click();
  await expect(page.getByTestId('mtm-mood-item')).toHaveCount(1);
  const [boardItem] = await withOwner((sql) => sql<{ id: string; file_id: string }[]>`select id, file_id from reference_board_items where org_id = ${org.orgId}::uuid`);

  await page.goto('/designer/made-to-measure');
  await pageReady(page);
  await card(page, id).click();
  await step(page, 'refs').click();
  await expect(page.getByTestId('mtm-old-refs')).toContainText('Front, relaxed');
  await page.getByTestId('mtm-ref-upload').setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: png(90, 120, [60, 60, 60]) });
  await expect(page.getByTestId('mtm-ref')).toHaveCount(1);
  const caption = page.getByTestId('mtm-ref-caption');
  await caption.pressSequentially('Front view');
  await caption.press('Enter');
  await expect.poll(async () => (await withOwner((sql) => sql<{ caption: string | null }[]>`select caption from made_to_measure_refs where client_id = ${id}::uuid`))[0]?.caption).toBe('Front view');

  // From moodboards: the picture tagged to this client, added as the same picture.
  await page.getByTestId('mtm-from-boards').click();
  const picker = page.getByTestId('mtm-picker');
  await expect(picker.locator('[data-testid="mtm-picker-tab"][data-tab="tagged"]')).toHaveText('Tagged to VESNA (1)');
  const pick = picker.locator(`[data-testid="mtm-picker-item"][data-item="${boardItem?.id ?? ''}"]`);
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await picker.getByTestId('mtm-picker-done').click();
  await expect(page.getByTestId('mtm-ref')).toHaveCount(2);
  await expect(page.locator(`[data-testid="mtm-ref"][data-file="${boardItem?.file_id ?? ''}"] [data-testid="mtm-ref-caption"]`)).toHaveValue('Burgundy swatch');
  await expect(step(page, 'refs')).toHaveAttribute('data-done', 'true');

  // The lightbox, then one removed.
  await page.getByTestId('mtm-ref-open').first().click();
  await expect(page.getByTestId('mtm-lightbox-count')).toHaveText('1 / 2');
  await page.getByTestId('mtm-lightbox-close').click();
  await page.locator(`[data-testid="mtm-ref"][data-file="${boardItem?.file_id ?? ''}"] [data-testid="mtm-ref-remove"]`).click();
  await expect(page.getByTestId('mtm-ref')).toHaveCount(1);
  await page.getByTestId('mtm-back').click();
  await expect(card(page, id).locator('[data-testid="mtm-card-row"][data-row="References"]')).toContainText('1 pinned');
});

test('a client’s profile is edited — photo, name, gender, unit — and the client removed, after asking twice', async ({ page, context }) => {
  const org = await seedOrg('mtm-edit');
  await useSession(context, org);
  const client = (await (await page.request.post('/api/personal-clients', { data: { name: 'Mara Quill' } })).json()) as { item: { id: string } };
  const id = client.item.id;
  await page.goto('/designer/made-to-measure');
  await pageReady(page);
  await card(page, id).click();
  await page.getByTestId('mtm-edit').click();
  const modal = page.getByTestId('mtm-client-modal');
  await modal.getByTestId('mtm-client-photo').setInputFiles({ name: 'face.png', mimeType: 'image/png', buffer: png(64, 64, [184, 202, 222]) });
  await expect(modal.locator('.mtm__avatar img')).toBeVisible();
  await modal.getByTestId('mtm-client-name').fill('');
  await modal.getByTestId('mtm-client-name').pressSequentially('Mara Quill Rao');
  await modal.getByTestId('mtm-gender-male').click();
  await modal.getByTestId('mtm-client-unit-in').click();
  await modal.getByTestId('mtm-client-save').click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('mtm-client')).toContainText('Mara Quill Rao');
  await expect(page.locator('[data-testid="mtm-unit"][data-unit="in"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await profileOf(id)).toMatchObject({ gender: 'male', unit: 'in' });
  const [photo] = await withOwner((sql) => sql<{ photo_file_id: string | null }[]>`select photo_file_id from made_to_measure_profiles where client_id = ${id}::uuid`);
  expect(photo?.photo_file_id).toMatch(/^[0-9a-f-]{36}$/);

  await page.getByTestId('mtm-edit').click();
  await modal.getByTestId('mtm-client-remove').click();
  await expect(modal.getByTestId('mtm-client-remove')).toHaveText('Click again to confirm');
  await modal.getByTestId('mtm-client-remove').click();
  await expect(page.getByTestId('mtm-board')).toBeVisible();
  await expect(card(page, id)).toHaveCount(0);
  const [gone] = await withOwner((sql) => sql<{ n: number }[]>`select count(*)::int as n from personal_clients where id = ${id}::uuid`);
  expect(gone?.n).toBe(0);
});
