/**
 * The Customize studio, front and back — against the real API and storage.
 *
 * Every claim about pins is checked on what the API STORED (ids, labels,
 * coordinates), never on pixels alone; positions on screen are checked
 * against the image's own box. Each test runs in a fresh org.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import {
  boardByName, boardsNow, openMoodboards, openStudio, pinsOf, placePin, png, seedBoard, uploadTo, withOwner,
} from './moodboard-helpers';

async function setup(page: Page, context: import('@playwright/test').BrowserContext, label: string, image: Buffer) {
  const org = await seedOrg(label);
  const boardName = `Studio ${label}`;
  await seedBoard(org, boardName);
  await useSession(context, org);
  await openMoodboards(page);
  const imageId = await uploadTo(page, boardName, image);
  return { org, boardName, imageId };
}

/** Marker centre vs where (x, y) of the image box is, as fractions of the box. */
async function markerOffset(page: Page, annotationId: string, imageId: string, x: number, y: number): Promise<number> {
  const studio = page.getByTestId('studio');
  const img = await studio.locator(`[data-testid="studio-view"][data-image-id="${imageId}"]`).getByTestId('studio-image').boundingBox();
  const marker = await studio.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${annotationId}"]`).boundingBox();
  if (img === null || marker === null) return Number.POSITIVE_INFINITY;
  const cx = (marker.x + marker.width / 2 - img.x) / img.width;
  const cy = (marker.y + marker.height / 2 - img.y) / img.height;
  return Math.max(Math.abs(cx - x), Math.abs(cy - y));
}

test.describe('the Customize studio', () => {
  test('three pins with multi-word text survive a reload with the same ids and stored coordinates', async ({ page, context }) => {
    const { boardName, imageId } = await setup(page, context, 'reload', png(80, 60, [120, 80, 60]));
    await boardByName(page, boardName).getByTestId('moodboards-image-customize').click();
    await expect(page).toHaveURL(new RegExp(`studio=${imageId}`));
    await expect(page.getByTestId('studio')).toBeVisible();

    await placePin(page, imageId, 'color', 0.5, 0.15, 'Collar band', 'Change to black and white stripes');
    await placePin(page, imageId, 'fabric', 0.2, 0.6, 'Left sleeve', 'Use a heavier wool twill here');
    await placePin(page, imageId, 'note', 0.8, 0.9, 'Front hem', 'Shorten by two finger widths');
    await expect(page.getByTestId('studio-pin-marker')).toHaveCount(3);

    const stored = await pinsOf(page, imageId);
    expect(stored).toHaveLength(3);
    const ids = stored.map((p) => p.id).sort();

    await page.reload();
    await expect(page.getByTestId('studio')).toBeVisible();
    await expect(page.getByTestId('studio-pin-marker')).toHaveCount(3);
    const shownIds = await page.getByTestId('studio-pin-marker').evaluateAll((els) => els.map((e) => e.getAttribute('data-annotation-id')));
    expect([...shownIds].sort()).toEqual(ids);
    const again = await pinsOf(page, imageId);
    for (const pin of stored) {
      const same = again.find((p) => p.id === pin.id);
      expect(same).toMatchObject({ label: pin.label, comment: pin.comment, x: pin.x, y: pin.y });
    }
    expect(stored.map((p) => p.label).sort()).toEqual(['Collar band', 'Front hem', 'Left sleeve']);
  });

  test('zoom and a resized window move nothing: stored coordinates unchanged, markers within 1% of their point', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'zoom', png(90, 60, [40, 90, 120]));
    await openStudio(page, imageId);
    await placePin(page, imageId, 'shape', 0.25, 0.25, 'Neckline', 'Make it a deeper scoop');
    await placePin(page, imageId, 'print', 0.75, 0.7, 'Skirt panel', 'Add a small floral repeat');
    const before = await pinsOf(page, imageId);
    expect(before).toHaveLength(2);

    await page.getByTestId('studio-zoom-in').click();
    await page.getByTestId('studio-zoom-in').click();
    await expect(page.getByTestId('studio-zoom-label')).toHaveText('156%');
    await page.setViewportSize({ width: 1100, height: 760 });
    for (const pin of before) {
      await expect.poll(() => markerOffset(page, pin.id, imageId, pin.x, pin.y)).toBeLessThanOrEqual(0.01);
    }
    expect(await pinsOf(page, imageId)).toEqual(before);
  });

  test('a letterboxed tall picture: a click at its top-left corner stores a point within 1% of (0, 0)', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'letterbox', png(30, 180, [200, 200, 40]));
    await page.setViewportSize({ width: 1400, height: 900 });
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.002, 0.002, 'Top corner', 'Check the corner is the corner');
    const [pin] = await pinsOf(page, imageId);
    expect(pin).toBeDefined();
    expect(pin?.x ?? 1).toBeLessThanOrEqual(0.01);
    expect(pin?.y ?? 1).toBeLessThanOrEqual(0.01);
  });

  test('typing a long Change never loses focus, and all of it is saved', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'typing', png(60, 60, [60, 60, 60]));
    await openStudio(page, imageId);
    await placePin(page, imageId, 'note', 0.5, 0.5, 'Pocket', 'Start');
    const [pin] = await pinsOf(page, imageId);
    await page.locator(`[data-testid="studio-pin-row"][data-annotation-id="${pin?.id}"]`).click();
    const change = page.getByTestId('studio-pin-change');
    await change.fill('');
    const text = 'Replace the patch pocket with a welt pocket and a flap';
    await change.pressSequentially(text, { delay: 15 });
    await expect(change).toBeFocused();
    await expect(change).toHaveValue(text);
    await expect(page.getByTestId('studio-save-status')).toHaveText('Saved');
    await expect.poll(async () => (await pinsOf(page, imageId))[0]?.comment).toBe(text);
  });

  test('a dragged pin and a keyboard-moved pin are both saved, and the keyboard move is announced', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'move', png(100, 100, [90, 30, 30]));
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.3, 0.3, 'Bodice', 'Change to a deep green');
    await placePin(page, imageId, 'color', 0.7, 0.7, 'Belt', 'Make the belt narrower');
    const pins = await pinsOf(page, imageId);
    const bodice = pins.find((p) => p.label === 'Bodice');
    const belt = pins.find((p) => p.label === 'Belt');
    if (bodice === undefined || belt === undefined) throw new Error('pins missing');

    const img = await page.getByTestId('studio-image').boundingBox();
    const marker = page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${bodice.id}"]`);
    const m = await marker.boundingBox();
    if (img === null || m === null) throw new Error('no boxes');
    await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
    await page.mouse.down();
    await page.mouse.move(img.x + img.width * 0.45, img.y + img.height * 0.4, { steps: 8 });
    await page.mouse.move(img.x + img.width * 0.5, img.y + img.height * 0.5, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await pinsOf(page, imageId)).find((p) => p.id === bodice.id)?.x ?? -1).toBeCloseTo(0.5, 1);

    const beltMarker = page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${belt.id}"]`);
    await beltMarker.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await expect(page.getByTestId('studio-live')).toHaveText(/Pin \d moved to 71%, 75%/);
    await expect.poll(async () => {
      const p = (await pinsOf(page, imageId)).find((q) => q.id === belt.id);
      return p === undefined ? -1 : Math.round(p.y * 100);
    }).toBe(75);
    expect(Math.round(((await pinsOf(page, imageId)).find((q) => q.id === belt.id)?.x ?? -1) * 100)).toBe(71);
  });

  test('deleting one of three pins by id keeps the other two; undo brings it back, redo removes it again', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'undo', png(70, 70, [30, 120, 30]));
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.2, 0.2, 'Collar', 'Change to navy blue');
    await placePin(page, imageId, 'fabric', 0.5, 0.5, 'Waist', 'Use corduroy here');
    await placePin(page, imageId, 'note', 0.8, 0.8, 'Hem', 'Add a deep facing');
    const pins = await pinsOf(page, imageId);
    const doomed = pins.find((p) => p.label === 'Waist');
    if (doomed === undefined) throw new Error('missing');
    const keep = pins.filter((p) => p.id !== doomed.id).map((p) => p.id).sort();

    await page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${doomed.id}"]`).focus();
    await page.keyboard.press('Delete');
    await expect(page.getByTestId('studio-pin-marker')).toHaveCount(2);
    await expect.poll(async () => (await pinsOf(page, imageId)).map((p) => p.id).sort()).toEqual(keep);

    await page.getByTestId('studio-undo').click();
    await expect(page.getByTestId('studio-pin-marker')).toHaveCount(3);
    await expect.poll(async () => (await pinsOf(page, imageId)).filter((p) => p.label === 'Waist' && p.comment === 'Use corduroy here').length).toBe(1);

    await page.getByTestId('studio-redo').click();
    await expect(page.getByTestId('studio-pin-marker')).toHaveCount(2);
    await expect.poll(async () => (await pinsOf(page, imageId)).map((p) => p.id).sort()).toEqual(keep);
  });

  test('a back view added by upload: pins on the back belong to the back, one card says Front + back, Copy to back mirrors x', async ({ page, context }) => {
    const { boardName, imageId } = await setup(page, context, 'back', png(80, 100, [150, 60, 60]));
    await openStudio(page, imageId);
    await page.getByTestId('studio-back-file').setInputFiles({ name: 'back.png', mimeType: 'image/png', buffer: png(80, 100, [60, 60, 150]) });
    await expect(page.getByTestId('studio-view')).toHaveCount(2);
    const backId = await page.locator('[data-testid="studio-view"][data-view="back"]').getAttribute('data-image-id');
    if (backId === null) throw new Error('no back view');

    await placePin(page, backId, 'embroidery', 0.4, 0.3, 'Yoke', 'Add a band of chain stitch');
    await expect.poll(async () => (await pinsOf(page, backId)).map((p) => p.label)).toEqual(['Yoke']);
    expect(await pinsOf(page, imageId)).toHaveLength(0);

    await placePin(page, imageId, 'color', 0.2, 0.4, 'Left lapel', 'Change to a contrast satin');
    const [frontPin] = await pinsOf(page, imageId);
    if (frontPin === undefined) throw new Error('no front pin');
    await page.locator(`[data-testid="studio-pin-row"][data-annotation-id="${frontPin.id}"]`).click();
    await page.getByTestId('studio-copy-across').click();
    await expect.poll(async () => (await pinsOf(page, backId)).length).toBe(2);
    const copied = (await pinsOf(page, backId)).find((p) => p.label === 'Left lapel');
    expect(copied).toBeDefined();
    expect(copied?.id).not.toBe(frontPin.id);
    expect(copied?.comment).toBe('Change to a contrast satin');
    expect(copied?.x ?? -1).toBeCloseTo(1 - frontPin.x, 5);
    expect(copied?.y ?? -1).toBeCloseTo(frontPin.y, 5);

    await page.getByTestId('studio-close').click();
    const board = boardByName(page, boardName);
    await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
    await expect(board.getByTestId('moodboards-badge-front-back')).toHaveText('Front + back');
    await expect(board.getByTestId('moodboards-image-count')).toContainText('1 of them a back view');
  });

  test('with a palette seeded, clicking a colour fills the selected pin\'s Change', async ({ page, context }) => {
    const { org, imageId } = await setup(page, context, 'palette', png(60, 60, [200, 180, 160]));
    await withOwner(async (sql) => {
      await sql`select set_config('app.current_org', ${org.orgId}, false)`;
      const [palette] = await sql<{ id: string }[]>`
        insert into palettes (org_id, project_id, name, created_by) values (${org.orgId}, ${org.projectId}, 'Act one', ${org.userId}::uuid) returning id`;
      for (const [i, word] of ['navy', 'burgundy', 'sage'].entries()) {
        await sql`insert into palette_colours (org_id, palette_id, word, hex, role, reason, sort)
                  values (${org.orgId}, ${palette?.id ?? ''}::uuid, ${word}, '#334455', 'key', 'seeded by a spec', ${i})`;
      }
    });
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.5, 0.5, 'Coat', 'Placeholder change');
    const [pin] = await pinsOf(page, imageId);
    await page.locator(`[data-testid="studio-pin-row"][data-annotation-id="${pin?.id}"]`).click();
    await page.getByTestId('studio-tab-colour').click();
    await page.locator('[data-testid="studio-palette-colour"][data-word="burgundy"]').click();
    await expect(page.getByTestId('studio-pin-change')).toHaveValue('Change to burgundy');
    await expect.poll(async () => (await pinsOf(page, imageId))[0]?.comment).toBe('Change to burgundy');
  });

  test('the Pins tab and the canvas share one selection', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'select', png(60, 60, [10, 10, 10]));
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.3, 0.3, 'Cuff', 'Turn back the cuff');
    await placePin(page, imageId, 'color', 0.6, 0.6, 'Button', 'Use horn buttons');
    const pins = await pinsOf(page, imageId);
    const [a, b] = [pins.find((p) => p.label === 'Cuff'), pins.find((p) => p.label === 'Button')];
    const row = (id: string | undefined) => page.locator(`[data-testid="studio-pin-row"][data-annotation-id="${id}"]`);
    const marker = (id: string | undefined) => page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${id}"]`);

    await row(a?.id).click();
    await expect(marker(a?.id)).toHaveAttribute('aria-pressed', 'true');
    await expect(row(a?.id)).toHaveAttribute('aria-current', 'true');
    await expect(marker(b?.id)).toHaveAttribute('aria-pressed', 'false');

    await page.keyboard.press('Escape'); // close the editor
    await marker(b?.id).click();
    await expect(row(b?.id)).toHaveAttribute('aria-current', 'true');
    await expect(marker(b?.id)).toHaveAttribute('aria-pressed', 'true');
    await expect(row(a?.id)).not.toHaveAttribute('aria-current', 'true');
  });

  test('Escape disarms a tool first and creates nothing; a second Escape closes the studio', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'escape', png(60, 60, [70, 70, 140]));
    await openStudio(page, imageId);
    await page.getByTestId('studio-tool-fabric').click();
    await expect(page.getByTestId('studio-placing-hint')).toHaveText('Click the picture to place a fabric pin · Esc to cancel');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('studio-tool-fabric')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('studio')).toBeVisible();
    expect(await pinsOf(page, imageId)).toHaveLength(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('studio')).toHaveCount(0);
    await expect(page).not.toHaveURL(/studio=/);
  });

  test('the AI request tab shows exactly the lines the API returns', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'ai', png(60, 80, [100, 100, 20]));
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.5, 0.1, 'Collar', 'Change to black and white stripes');
    await placePin(page, imageId, 'shape', 0.9, 0.5, 'Right sleeve', 'Make it a bishop sleeve');
    const boards = await boardsNow(page);
    const boardId = boards.find((b) => b.images.some((i) => i.id === imageId))?.id;
    const preview = await (await page.request.get(`/api/moodboards/${boardId}/images/${imageId}/edit-preview`)).json() as { views: { lines: string[] }[] };
    expect(preview.views[0]?.lines.length).toBe(2);
    await page.getByTestId('studio-tab-ai').click();
    await expect(page.getByTestId('studio-ai-line')).toHaveCount(2);
    await expect(page.getByTestId('studio-ai-line')).toHaveText(preview.views[0]?.lines ?? []);
  });

  test('keyboard only: place, edit, move and delete a pin', async ({ page, context }) => {
    const { imageId } = await setup(page, context, 'keyboard', png(60, 60, [140, 140, 140]));
    await openStudio(page, imageId);
    await page.getByTestId('studio-tool-note').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('studio-tool-note')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('studio-viewport').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('studio-pin-part')).toBeFocused();
    await page.keyboard.type('Shoulder seam');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Drop the seam by a thumb width');
    await page.getByTestId('studio-pin-save').focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await pinsOf(page, imageId)).length).toBe(1);
    const [pin] = await pinsOf(page, imageId);
    expect(pin).toMatchObject({ label: 'Shoulder seam', comment: 'Drop the seam by a thumb width', x: 0.5, y: 0.5 });

    const marker = page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${pin?.id}"]`);
    await marker.focus();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await pinsOf(page, imageId))[0]?.x).toBeCloseTo(0.49, 5);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('studio-pin-part')).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type(' line');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await pinsOf(page, imageId))[0]?.label).toBe('Shoulder seam line');
    await marker.focus();
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await pinsOf(page, imageId)).length).toBe(0);
  });
});
