/**
 * 3D DESIGN & STYLING: THE TRY-ON IS ON A PERSON, DRAWN FROM THREE SIDES
 * (preview36 8571–8600; a 2D figure turned to front, side and back — not a 3D
 * render, and the page says so).
 *
 * The garment used to be drawn on no body. It is now laid over the croquis's
 * own figure (`drawBody` / `BodyFigure`, reused, not edited). What is asserted
 * is read off the RENDERED body, not restated from the placement maths: the
 * drawn torso (`data-part="torso"`) and feet are measured on screen, and the
 * garment must cover the torso, start above it, hang past its middle and stop
 * short of the feet. A garment "on no body" — filling the stage — fails the
 * last of those; one hung from the wrong place fails the first.
 */
import { deflateSync } from 'node:zlib';

import { expect, test, type Locator } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession } from './fixtures';

async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  await expect(locator).toBeVisible();
  const b = await locator.boundingBox();
  if (b === null) throw new Error('no bounding box for a visible element');
  return b;
}

// A 1x1 PNG, generated here rather than committed.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

test('the garment hangs on the drawn body, follows the build, and keeps its colour and see-through', async ({ page, context }) => {
  const org = await seedOrg('styling-tryon');
  await useSession(context, org);
  await page.goto('/designer/styling?tab=workspace');
  await pageReady(page);

  const preview = page.getByTestId('styling-preview');
  await expect(preview).toHaveAttribute('data-garment', 'tshirt');
  await expect(preview).toHaveAttribute('data-build', 'woman');
  await expect(preview).toContainText('Drawn from three sides');
  await expect(preview).toContainText('not a 3D render');
  const figure = preview.getByTestId('body-mini-figure');
  await expect(figure).toHaveCount(1);
  const garment = page.getByTestId('styling-tryon-garment');

  const torso = await box(figure.locator('[data-part="torso"]'));
  const feet = await box(figure.locator('[data-part="foot-right"]'));
  const tee = await box(garment);
  expect(tee.x, 'the tee covers the torso on the left').toBeLessThan(torso.x);
  expect(tee.x + tee.width, 'and on the right').toBeGreaterThan(torso.x + torso.width);
  expect(tee.y, 'it starts above the torso, at the neck').toBeLessThan(torso.y);
  expect(tee.y + tee.height, 'it hangs past the middle of the torso').toBeGreaterThan(torso.y + torso.height / 2);
  expect(tee.y + tee.height, 'and stops short of the feet — it is on the body, not filling the stage').toBeLessThan(feet.y);

  // Another garment, still on the body.
  await page.getByTestId('styling-garment').selectOption('hoodie');
  await expect(preview).toHaveAttribute('data-garment', 'hoodie');
  const hoodieOnWoman = await box(garment);
  expect(hoodieOnWoman.x).toBeLessThan(torso.x);
  expect(hoodieOnWoman.x + hoodieOnWoman.width).toBeGreaterThan(torso.x + torso.width);

  // A man's build has wider shoulders, so the same hoodie is drawn wider on him.
  await page.getByTestId('styling-build').selectOption('man');
  await expect(preview).toHaveAttribute('data-build', 'man');
  await expect(preview).toContainText('adult man’s build');
  await expect.poll(async () => (await box(garment)).width).toBeGreaterThan(hoodieOnWoman.width);

  // A bag hangs from the hand, below the middle of the torso.
  await page.getByTestId('styling-garment').selectOption('bag');
  const manTorso = await box(figure.locator('[data-part="torso"]'));
  await expect.poll(async () => (await box(garment)).y).toBeGreaterThan(manTorso.y + manTorso.height / 2);

  // Colour and see-through work on the figure as they did flat.
  await page.getByTestId('styling-garment').selectOption('tshirt');
  await page.getByTestId('styling-upload').setInputFiles({ name: 'look.png', mimeType: 'image/png', buffer: PNG });
  const layer = page.getByTestId('styling-preview-layer');
  await expect(layer).toHaveCSS('opacity', '0.8');
  await page.getByTestId('styling-opacity').fill('40');
  await expect(layer).toHaveCSS('opacity', '0.4');
  await page.getByTestId('styling-colour').fill('#2b5c86');
  await expect(garment.locator('img')).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
  await page.getByTestId('styling-title').fill('Lead tee, indigo');
  await page.getByTestId('styling-save').click();
  await expect(page.getByTestId('styling-item')).toHaveCount(1);
  const [saved] = await (async () => {
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      return await sql<{ colour_hex: string; opacity_pct: number; garment: string }[]>`
        select colour_hex, opacity_pct, garment from library_items where org_id = ${org.orgId} and library = 'styling'`;
    } finally { await sql.end({ timeout: 5 }); }
  })();
  expect(saved).toEqual({ colour_hex: '#2b5c86', opacity_pct: 40, garment: 'tshirt' });
});

/** A 6x6 PNG of one colour, generated here rather than committed. */
function png(rgb: readonly [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    let c = 0xffffffff;
    for (const byte of body) { c ^= byte; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(6, 0); header.writeUInt32BE(6, 4); header[8] = 8; header[9] = 2;
  const row = Buffer.alloc(1 + 6 * 3);
  for (let x = 0; x < 6; x += 1) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: 6 }, () => row)))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('a mood board picture dragged onto the figure is laid on the garment', async ({ page, context }) => {
  const org = await seedOrg('styling-drag');
  await useSession(context, org);
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna')`;
  } finally { await sql.end({ timeout: 5 }); }
  // A real picture, through Mood board's own upload.
  await page.goto('/moodboards');
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
  await page.getByTestId('moodboards-new-name').fill('Vesna fabric');
  await page.getByTestId('moodboards-new-character').selectOption({ label: 'Vesna' });
  await page.getByTestId('moodboards-create-submit').click();
  const board = page.locator('[data-testid="moodboards-board"][data-board-name="Vesna fabric"]');
  await expect(board).toHaveCount(1);
  await board.getByTestId('moodboards-file-input').setInputFiles({ name: 'weave.png', mimeType: 'image/png', buffer: png([140, 40, 40]) });
  await expect(board.getByTestId('moodboards-image')).toHaveCount(1);

  /*
   * TALL ENOUGH THAT NOTHING SCROLLS DURING THE DRAG. At 720px the figure's
   * foot is below the fold, `dragTo` scrolls it into view while the mouse
   * button is held, and Chromium abandons a drag the page scrolled under — the
   * drop then never happens, whatever the screen does. Both ends are asserted
   * fully in view first, so that condition cannot come back unnoticed.
   */
  await page.setViewportSize({ width: 1280, height: 1100 });
  await page.goto('/designer/styling?tab=workspace');
  await pageReady(page);
  const pick = page.getByTestId('styling-board-image');
  const stage = page.getByTestId('styling-tryon-stage');
  await expect(pick).toHaveCount(1);
  await expect(page.getByTestId('styling-preview-layer')).toHaveCount(0);
  await expect(pick).toBeInViewport({ ratio: 1 });
  await expect(stage).toBeInViewport({ ratio: 1 });
  await pick.dragTo(stage);
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('styling-preview-layer')).toBeVisible();
});

test('3D design & styling: the figure turns to front, side and back, and the page says it is drawn from three sides', async ({ page, context }) => {
  const org = await seedOrg('styling-turn');
  await useSession(context, org);
  await page.goto('/designer/styling?tab=workspace');
  await pageReady(page);
  // preview36's label in the sidebar, and its head and line on the page.
  await expect(page.getByTestId('nav-dh-styling')).toContainText('Design customizations and styling');
  await expect(page.getByTestId('styling-head').getByRole('heading', { level: 2 })).toHaveText('3D Design & Styling Workspace');
  await expect(page.getByTestId('styling-three-sides')).toContainText('Drawn from three sides — front, side and back');
  await expect(page.getByTestId('styling-three-sides')).toContainText('not a 3D render');

  const preview = page.getByTestId('styling-preview');
  const garment = page.getByTestId('styling-tryon-garment');
  const figure = preview.getByTestId('body-mini-figure');
  await expect(preview).toHaveAttribute('data-view', 'front');
  await expect(page.getByTestId('styling-view-front')).toHaveAttribute('aria-checked', 'true');
  const frontTee = await box(garment);
  const frontSrc = await garment.locator('img').getAttribute('src');
  expect(frontSrc, 'the front template is drawn').toMatch(/^data:image\/svg\+xml;base64,/);

  // From the side: the figure in profile, the tee edge-on — narrower, as tall, and still on the body.
  await page.getByTestId('styling-view-side').click();
  await expect(preview).toHaveAttribute('data-view', 'side');
  await expect(page.getByTestId('styling-view-side')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await box(garment)).width).toBeLessThan(frontTee.width * 0.8);
  const sideTee = await box(garment);
  expect(Math.abs(sideTee.height - frontTee.height), 'edge-on, the same height').toBeLessThan(2);
  const sideTorso = await box(figure.locator('[data-part="torso"]'));
  expect(sideTee.x, 'over the profile torso, on its left').toBeLessThan(sideTorso.x + sideTorso.width);
  expect(sideTee.x + sideTee.width, 'and on its right').toBeGreaterThan(sideTorso.x);

  // From behind: the template's own back, at the front's width (the back is the front's outline).
  await page.getByTestId('styling-view-back').click();
  await expect(preview).toHaveAttribute('data-view', 'back');
  await expect.poll(async () => garment.locator('img').getAttribute('src')).not.toBe(frontSrc);
  await expect.poll(async () => Math.round((await box(garment)).width)).toBe(Math.round(frontTee.width));
});

