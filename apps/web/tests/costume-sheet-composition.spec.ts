/**
 * ══ THE COSTUME SHEET SHOWS THE DESIGN ON THE GARMENT ══
 *
 * The sheet used to print the artwork beside a description of where it goes.
 * A production document shows the garment with the embroidery ON it — the
 * saved garment, the saved side, the saved placement, scale and rotation —
 * composed by the same functions the studio composes with, from the same
 * stored configuration, so the sheet cannot show a design the studio would
 * not.
 *
 * Every assertion below reads the COMPOSED PICTURE, not a label: where the
 * artwork's own colours land on the garment, and how its shape sits.
 */
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

test.use({ viewport: { width: 1400, height: 1200 } });

const BLUE: [number, number, number] = [29, 63, 122];
const YELLOW: [number, number, number] = [216, 177, 58];
const RED: [number, number, number] = [178, 34, 52];

async function seedCharacter(org: Seeded, normalized: string, name: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters
        (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, ${normalized}, ${name}, 1, 1)
      returning id`;
    return c?.id ?? '';
  } finally { await sql.end({ timeout: 5 }); }
}

async function createCostume(page: Page, characterId: string, name: string): Promise<string> {
  await page.goto(`/characters/${characterId}`);
  const id = await page.evaluate(async (args) => {
    const r = await fetch(`/api/characters/${args.cid}/costumes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: args.name }),
    });
    return ((await r.json()) as { id?: string }).id ?? '';
  }, { cid: characterId, name });
  expect(id, 'the costume was not created').not.toBe('');
  return id;
}

/** A crest: a disc with a bar across it. The bar is what a rotation turns. */
async function crestBytes(page: Page, disc: string): Promise<Buffer> {
  const base64 = await page.evaluate((colour) => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d');
    if (g === null) return '';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 320, 320);
    g.fillStyle = colour;
    g.beginPath();
    g.arc(160, 160, 118, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d8b13a';
    g.fillRect(64, 142, 192, 38);
    return c.toDataURL('image/png').split(',')[1] ?? '';
  }, disc);
  return Buffer.from(base64, 'base64');
}

interface Shape {
  garment: 'jacket' | 'dress' | 'tshirt';
  placement: 'sleeve' | 'centre-chest' | 'back' | 'left-chest';
  rotation?: string;
  disc?: string;
}

/** Save a design onto a costume through the studio, opened on that costume. */
async function saveDesign(page: Page, characterId: string, costumeId: string, shape: Shape): Promise<void> {
  await page.goto(`/embroidery?character=${characterId}&costume=${costumeId}`);
  await expect(page.getByTestId('emb-costume')).toHaveValue(costumeId);
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await crestBytes(page, shape.disc ?? '#1d3f7a'),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  await page.getByTestId(`emb-garment-${shape.garment}`).click();
  await page.getByTestId('emb-style-puff').click();
  /* Rotation before the preset — the studio's own restore test's order. */
  if (shape.rotation !== undefined) await page.getByTestId('emb-rotation').fill(shape.rotation);
  await page.getByTestId(`emb-placement-${shape.placement}`).click();
  await page.getByTestId('emb-save').click();
  await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
}

const sheet = (characterId: string, costumeId: string): string =>
  `/characters/${characterId}/costumes/${costumeId}/sheet`;

async function openComposed(page: Page, characterId: string, costumeId: string): Promise<void> {
  await page.goto(sheet(characterId, costumeId));
  await expect(page.getByTestId('costume-sheet')).toBeVisible();
  await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-status', 'drawn', { timeout: 30_000 });
  /*
   * THE COMPOSED PICTURE IS A CANVAS, NOT AN <img>.
   *
   * Two branches built this component; the surviving one draws into a canvas
   * rather than publishing a data URL into an image. The claims below are
   * unchanged — the picture has real pixels, the right colours land in the
   * right places, and it changes when the garment or the side does — they are
   * simply read off the canvas, which is a more direct reading than drawing an
   * image into one first.
   */
  const pic = page.getByTestId('sheet-composition');
  await expect(pic).toBeVisible();
  await expect.poll(() => pic.evaluate((el) => (el as HTMLCanvasElement).width))
    .toBeGreaterThan(0);
}

interface Window { x0: number; y0: number; x1: number; y1: number }

/** Pixels of a colour inside a window of the composed picture (fractions of
 * its size). Read by drawing the composed image into a canvas — it is a data
 * URL, so nothing is tainted. */
async function colourPixels(page: Page, rgb: [number, number, number], win: Window): Promise<number> {
  return page.getByTestId('sheet-composition').evaluate((el, args) => {
    const img = el as HTMLCanvasElement;
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    if (g === null) return -1;
    g.drawImage(img, 0, 0);
    const x0 = Math.round(c.width * args.win.x0);
    const x1 = Math.round(c.width * args.win.x1);
    const y0 = Math.round(c.height * args.win.y0);
    const y1 = Math.round(c.height * args.win.y1);
    const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs((d[i] ?? 0) - args.rgb[0]) < 46
        && Math.abs((d[i + 1] ?? 0) - args.rgb[1]) < 46
        && Math.abs((d[i + 2] ?? 0) - args.rgb[2]) < 46) n += 1;
    }
    return n;
  }, { rgb, win });
}

/** The bounding box of a colour, as fractions — the bar's shape says which
 * way it was turned. */
async function colourBox(page: Page, rgb: [number, number, number]): Promise<{ w: number; h: number; n: number }> {
  return page.getByTestId('sheet-composition').evaluate((el, target) => {
    const img = el as HTMLCanvasElement;
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    if (g === null) return { w: 0, h: 0, n: -1 };
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let minX = c.width; let maxX = -1; let minY = c.height; let maxY = -1; let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs((d[i] ?? 0) - target[0]) < 40 && Math.abs((d[i + 1] ?? 0) - target[1]) < 40
        && Math.abs((d[i + 2] ?? 0) - target[2]) < 40) {
        const p = i / 4; const x = p % c.width; const y = Math.floor(p / c.width);
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        n += 1;
      }
    }
    return n === 0 ? { w: 0, h: 0, n: 0 } : { w: (maxX - minX + 1) / c.width, h: (maxY - minY + 1) / c.height, n };
  }, rgb);
}

const ALL: Window = { x0: 0, y0: 0, x1: 1, y1: 1 };
/* Where the studio's presets put a design — the same numbers the studio uses,
   widened into windows a stitched crest cannot escape. */
const SLEEVE: Window = { x0: 0.04, y0: 0.18, x1: 0.38, y1: 0.47 };
const CHEST: Window = { x0: 0.30, y0: 0.20, x1: 0.70, y1: 0.60 };

test.describe('the costume sheet composes the design on the garment', () => {
  let org: Seeded;
  test.beforeEach(async ({ context }) => {
    org = await seedOrg('sheet-composed');
    await useSession(context, org);
  });

  /** THE CENTRAL CLAIM: the saved garment, with the saved artwork where it was placed. */
  test('shows the saved artwork on the saved garment at the saved placement', async ({ page }) => {
    test.setTimeout(150_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'sleeve', rotation: '24' });

    await openComposed(page, a, a1);
    const composed = page.getByTestId('sheet-composition');
    await expect(composed).toHaveAttribute('data-garment', 'jacket');
    await expect(composed).toHaveAttribute('data-side', 'front');
    await expect(composed).toHaveAttribute('data-placement', 'sleeve');
    await expect(composed).toHaveAttribute('data-rotation', '24');
    /* The crest's blue is on the sleeve and nowhere near the chest. */
    expect(await colourPixels(page, BLUE, SLEEVE)).toBeGreaterThan(200);
    expect(await colourPixels(page, BLUE, CHEST)).toBe(0);
  });

  test('a different saved garment is a different garment on the sheet', async ({ page }) => {
    test.setTimeout(180_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'centre-chest' });
    await openComposed(page, a, a1);
    const asJacket = await page.getByTestId('sheet-composition').evaluate((el) => (el as HTMLCanvasElement).toDataURL());
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-garment', 'jacket');

    await saveDesign(page, a, a1, { garment: 'dress', placement: 'centre-chest' });
    await openComposed(page, a, a1);
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-garment', 'dress');
    const asDress = await page.getByTestId('sheet-composition').evaluate((el) => (el as HTMLCanvasElement).toDataURL());
    expect(asDress, 'the picture did not change with the garment').not.toBe(asJacket);
    /* Still the crest, still on the chest. */
    expect(await colourPixels(page, BLUE, CHEST)).toBeGreaterThan(200);
  });

  test('a back placement is composed on the back of the garment', async ({ page }) => {
    test.setTimeout(180_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'left-chest' });
    await openComposed(page, a, a1);
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-side', 'front');
    const front = await page.getByTestId('sheet-composition').evaluate((el) => (el as HTMLCanvasElement).toDataURL());

    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'back' });
    await openComposed(page, a, a1);
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-side', 'back');
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-placement', 'back');
    const back = await page.getByTestId('sheet-composition').evaluate((el) => (el as HTMLCanvasElement).toDataURL());
    expect(back, 'the back is the same picture as the front').not.toBe(front);
    expect(await colourPixels(page, BLUE, CHEST)).toBeGreaterThan(200);
  });

  /** The bar across the crest is horizontal; turned a quarter, it is tall. */
  test('a saved rotation turns the design on the garment', async ({ page }) => {
    test.setTimeout(180_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'centre-chest', rotation: '0' });
    await openComposed(page, a, a1);
    const flat = await colourBox(page, YELLOW);
    expect(flat.n, 'the bar was not stitched').toBeGreaterThan(100);
    expect(flat.w).toBeGreaterThan(flat.h * 1.5);

    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'centre-chest', rotation: '90' });
    await openComposed(page, a, a1);
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-rotation', '90');
    const turned = await colourBox(page, YELLOW);
    expect(turned.n).toBeGreaterThan(100);
    expect(turned.h, 'the rotation was not applied').toBeGreaterThan(turned.w * 1.5);
  });

  test('A → B → A: each sheet shows its own garment and its own artwork', async ({ page }) => {
    test.setTimeout(240_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const b = await seedCharacter(org, 'DRAGUTIN', 'Dragutin');
    const a1 = await createCostume(page, a, 'Court jacket');
    const b1 = await createCostume(page, b, 'Field shirt');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'centre-chest', disc: '#1d3f7a' });
    await saveDesign(page, b, b1, { garment: 'tshirt', placement: 'centre-chest', disc: '#b22234' });

    await openComposed(page, a, a1);
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-garment', 'jacket');
    expect(await colourPixels(page, BLUE, ALL)).toBeGreaterThan(200);
    expect(await colourPixels(page, RED, ALL)).toBe(0);

    await openComposed(page, b, b1);
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-garment', 'tshirt');
    expect(await colourPixels(page, RED, ALL)).toBeGreaterThan(200);
    expect(await colourPixels(page, BLUE, ALL)).toBe(0);

    await openComposed(page, a, a1);
    await expect(page.getByTestId('sheet-composition')).toHaveAttribute('data-garment', 'jacket');
    expect(await colourPixels(page, BLUE, ALL)).toBeGreaterThan(200);
    expect(await colourPixels(page, RED, ALL)).toBe(0);
  });

  /**
   * HONESTLY: this passes against the sheet as it was — no design, no
   * composition, the same empty note. It guards the other direction: a
   * composition must never appear for a costume with nothing on it.
   */
  test('a costume with no design has no composition, and says so', async ({ page }) => {
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Bare look');
    await page.goto(sheet(a, a1));
    await expect(page.getByTestId('sheet-embroidery-none')).toBeVisible();
    await expect(page.getByTestId('sheet-composition')).toHaveCount(0);
  });

  /**
   * A DESIGN FROM BEFORE THERE WAS A GARMENT TO SAVE — the shape the dev
   * database still holds. Composed on the T-shirt, the surface every design
   * is drawn against, and said so; never a crash, never a guess at a jacket.
   */
  test('a design saved with no garment is composed on the T-shirt, and says so', async ({ page }) => {
    test.setTimeout(150_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'centre-chest' });
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await sql`update costumes set config = jsonb_set(config, '{embroidery,garment}', 'null'::jsonb)
                where id = ${a1}::uuid`;
    } finally { await sql.end({ timeout: 5 }); }
    await openComposed(page, a, a1);
    const composed = page.getByTestId('sheet-composition');
    await expect(composed).toHaveAttribute('data-garment', 'tshirt');
    await expect(composed).toHaveAttribute('data-garment-known', 'false');
    /* THE CLAIM IS ABOUT WHAT THE READER IS TOLD, and a canvas has no text —
       the sentence is the frame's caption, beside it. Same assertion, aimed
       at the element that renders it. */
    await expect(page.getByTestId('costume-design-caption')).toContainText('no garment was saved');
    await expect(page.getByTestId('sheet-embroidery-garment')).toContainText('No garment saved');
    expect(await colourPixels(page, BLUE, CHEST)).toBeGreaterThan(200);
  });

  test('an artwork that will not download is reported, and no other costume\'s is shown', async ({ page }) => {
    test.setTimeout(150_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'centre-chest' });
    await page.route('**/costume-web-e2e/**', (route) => route.abort());
    await page.goto(sheet(a, a1));
    await expect(page.getByTestId('costume-sheet')).toBeVisible();
    /*
     * NO PICTURE, AND A NOTE SAYING WHY.
     *
     * The surviving component has no separate `artwork-failed` state name — it
     * renders the note INSTEAD of the canvas, so there is no element left to
     * carry one. The claim is unchanged and is now made about what a reader
     * actually sees: the note appears, the picture does not, and the design's
     * own settings are still on the page.
     *
     * The note is waited for FIRST. A `toHaveCount(0)` before the page settles
     * passes against a blank document.
     */
    await expect(page.getByTestId('sheet-composition-note'))
      .toContainText('could not', { timeout: 30_000 });
    await expect(page.getByTestId('sheet-composition')).toHaveCount(0);
    /* The facts are still the design's. */
    await expect(page.getByTestId('sheet-embroidery-garment')).toContainText('Jacket');
  });

  test('the composition survives print', async ({ page }) => {
    test.setTimeout(150_000);
    const a = await seedCharacter(org, 'VESNA', 'Vesna');
    const a1 = await createCostume(page, a, 'Court jacket');
    await saveDesign(page, a, a1, { garment: 'jacket', placement: 'centre-chest' });
    await openComposed(page, a, a1);
    await page.emulateMedia({ media: 'print' });
    const img = page.getByTestId('sheet-composition');
    await expect(img).toBeVisible();
    expect(await colourPixels(page, BLUE, CHEST)).toBeGreaterThan(200);
    for (const target of [page.getByTestId('costume-sheet'), page.locator('body')]) {
      expect(await target.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    }
    await page.emulateMedia({ media: 'screen' });
  });
});
