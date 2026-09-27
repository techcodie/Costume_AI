/**
 * ══ THE SHEET SHOWS THE STITCHING, NOT ONLY THE FILE THAT WAS UPLOADED ══
 *
 * The costume sheet is the page a supervisor prints and hands over. Its
 * Embroidery block showed the artwork as supplied — a flat PNG — beside the
 * settings in words. Both are the right things to print: a digitiser needs the
 * FILE, and the settings are what gets quoted.
 *
 * What was missing is the thing the studio exists to produce: how the design
 * will actually sit on the garment. A tailor reading the old sheet saw a logo
 * and a paragraph, and had to imagine the rest — which is the one job this
 * product already does for them, on a screen they were not looking at.
 *
 * ── A SIBLING SPEC, DELIBERATELY ──
 *
 * `costume-sheet.spec.ts` belongs to the change that built the sheet and is
 * being worked on in another checkout. This covers only what the frame adds,
 * so neither file has to be merged against the other.
 *
 * ── WHAT THESE ASSERTIONS ARE WORTH ──
 *
 * A canvas that exists proves nothing; a blank one is still a canvas. So the
 * claims are about PIXELS and GEOMETRY, the same three the costume file's own
 * frame is held to: INK (pixels that are neither page nor cloth), PLACEMENT
 * (left-chest is x = 0.375, so the motif sits left of centre — a centred or
 * mirrored render fails), and GARMENT (the jacket that was approved, not the
 * default t-shirt every other assertion here would accept).
 */
import { test, expect, type Page } from '@playwright/test';

import { seedOrg, useSession, expectBreakdown, fixturePath, type Seeded } from './fixtures';

async function crestBytes(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d');
    if (g === null) return '';
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 320, 320);
    g.fillStyle = '#1d3f7a'; g.beginPath(); g.arc(160, 160, 118, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d8b13a'; g.fillRect(64, 142, 192, 38);
    return c.toDataURL('image/png').split(',')[1] ?? '';
  });
  return Buffer.from(b64, 'base64');
}

interface Ink { total: number; left: number; right: number; width: number; height: number }

/** Navy on the composed frame. The garment drawing's palette is warm greys and
 * creams, so a blue-dominant pixel can only have come from the design. */
async function ink(page: Page): Promise<Ink> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-testid="sheet-design-preview"]',
    );
    if (canvas === null) return { total: 0, left: 0, right: 0, width: 0, height: 0 };
    const ctx = canvas.getContext('2d');
    if (ctx === null) return { total: 0, left: 0, right: 0, width: 0, height: 0 };
    const { width, height } = canvas;
    const d = ctx.getImageData(0, 0, width, height).data;
    let total = 0; let left = 0; let right = 0;
    for (let p = 0, i = 0; p < width * height; p += 1, i += 4) {
      const r = d[i] ?? 0; const g = d[i + 1] ?? 0; const b = d[i + 2] ?? 0; const a = d[i + 3] ?? 0;
      if (a > 128 && b > r + 30 && b > g + 20) {
        total += 1;
        if (p % width < width / 2) left += 1; else right += 1;
      }
    }
    return { total, left, right, width, height };
  });
}

async function seedSheet(
  page: Page, garmentTestId: string, placementTestId: string,
): Promise<{ characterId: string; costumeId: string }> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  const characterId = await page.evaluate(async () => {
    const r = await fetch('/api/characters');
    const b = await r.json() as { characters?: { id: string }[] } | { id: string }[];
    const list = Array.isArray(b) ? b : b.characters ?? [];
    return list[0]?.id ?? '';
  });
  const costumeId = await page.evaluate(async (cid) => {
    const r = await fetch(`/api/characters/${cid}/costumes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Winter coat' }),
    });
    return ((await r.json()) as { id?: string }).id ?? '';
  }, characterId);

  await page.goto('/embroidery');
  await expect(page.getByTestId('embroidery-studio')).toBeVisible();
  await page.getByTestId('emb-file').setInputFiles({
    name: 'crest.png', mimeType: 'image/png', buffer: await crestBytes(page),
  });
  await expect(page.getByTestId('emb-canvas')).toBeVisible();
  await page.getByTestId(garmentTestId).click();
  await page.getByTestId(placementTestId).click();
  await page.getByTestId('emb-character').selectOption(characterId);
  await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
  await page.getByTestId('emb-save').click();
  await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });

  return { characterId, costumeId };
}

test.describe('the costume sheet shows the stitching', () => {
  test('the design is drawn on its garment, where it was placed', async ({ page, context }) => {
    test.setTimeout(240_000);
    const seeded: Seeded = await seedOrg('sheet-stitching');
    await useSession(context, seeded);
    const { characterId, costumeId } = await seedSheet(page, 'emb-garment-jacket', 'emb-placement-left-chest');

    await page.goto(`/characters/${characterId}/costumes/${costumeId}/sheet`);

    const frame = page.getByTestId('sheet-design-preview');
    await expect(frame).toBeVisible({ timeout: 20_000 });

    const measured = await ink(page);
    expect(measured.width, 'the frame has no width').toBeGreaterThan(100);
    expect(measured.height, 'the frame has no height').toBeGreaterThan(100);

    await expect.poll(async () => (await ink(page)).total, {
      timeout: 20_000,
      message: 'no design pixels on the sheet — the frame is blank or garment-only',
    }).toBeGreaterThan(200);

    const placed = await ink(page);
    expect(
      placed.left,
      `left-chest design is not left of centre: ${placed.left} left vs ${placed.right} right`,
    ).toBeGreaterThan(placed.right * 3);

    await expect(frame).toHaveAttribute('data-garment', 'jacket');
    await expect(frame).toHaveAttribute('data-side', 'front');

    /* THE FILE AS SUPPLIED IS STILL THERE. A digitiser converts the artwork,
       not a picture of it on a coat, so the sheet keeps both and the stitched
       frame is an addition rather than a replacement. */
    await expect(page.getByTestId('sheet-artwork')).toBeVisible();
  });

  test('a back placement is drawn on the back of the garment', async ({ page, context }) => {
    test.setTimeout(240_000);
    const seeded: Seeded = await seedOrg('sheet-stitching-back');
    await useSession(context, seeded);
    const { characterId, costumeId } = await seedSheet(page, 'emb-garment-dress', 'emb-placement-back');

    await page.goto(`/characters/${characterId}/costumes/${costumeId}/sheet`);
    const frame = page.getByTestId('sheet-design-preview');
    await expect(frame).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await ink(page)).total, { timeout: 20_000 })
      .toBeGreaterThan(200);

    /* The surface follows the design, both which garment and which face. */
    await expect(frame).toHaveAttribute('data-garment', 'dress');
    await expect(frame).toHaveAttribute('data-side', 'back');
  });

  test('a costume with no design shows no frame, and says where one is made', async ({
    page, context,
  }) => {
    test.setTimeout(240_000);
    const seeded: Seeded = await seedOrg('sheet-stitching-none');
    await useSession(context, seeded);
    const { characterId } = await seedSheet(page, 'emb-garment-jacket', 'emb-placement-left-chest');

    const bare = await page.evaluate(async (cid) => {
      const r = await fetch(`/api/characters/${cid}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Undesigned coat' }),
      });
      return ((await r.json()) as { id?: string }).id ?? '';
    }, characterId);

    await page.goto(`/characters/${characterId}/costumes/${bare}/sheet`);
    await expect(page.getByTestId('sheet-embroidery-none')).toBeVisible();
    await expect(page.getByTestId('sheet-design-preview')).toHaveCount(0);
  });

  /**
   * A BROWSER WAITS FOR AN IMAGE BEFORE PRINTING. IT DOES NOT WAIT FOR A CANVAS.
   *
   * Nothing tells the print pipeline that a canvas is still being painted, so a
   * sheet whose design is drawn client-side prints an EMPTY FRAME if the button
   * is pressed while it is still working. It lands on the one page whose entire
   * purpose is being handed to somebody, and it is invisible on screen — by the
   * time anybody looks, the picture is there.
   *
   * ── WHY THIS DOES NOT RACE THE LOADING STATE ──
   *
   * The obvious test navigates and clicks Print as fast as it can. That was
   * written first and it PASSED WITH THE GATE REMOVED: on this machine the
   * frame finishes before the click lands, so it measured the hardware and not
   * the fix. A race fix is verified by what became IMPOSSIBLE, not by what
   * became fast.
   *
   * So this asserts the gate's actual contract instead. While anything on the
   * page reports `data-design-state="loading"`, Print must not print. The
   * element is put there deliberately rather than waited for, which removes
   * every timing question: with the gate, printing is impossible in that state;
   * without it, the click prints immediately and this fails.
   */
  test('printing is held while any frame is still drawing', async ({ page, context }) => {
    test.setTimeout(240_000);
    const seeded: Seeded = await seedOrg('sheet-stitching-print');
    await useSession(context, seeded);
    const { characterId, costumeId } = await seedSheet(page, 'emb-garment-jacket', 'emb-placement-left-chest');

    await page.addInitScript(() => {
      (window as unknown as { __prints: number }).__prints = 0;
      window.print = () => { (window as unknown as { __prints: number }).__prints += 1; };
    });
    await page.goto(`/characters/${characterId}/costumes/${costumeId}/sheet`);

    const frame = page.getByTestId('sheet-design-preview');
    await expect(frame).toBeVisible({ timeout: 20_000 });
    /* Settle first, so the only thing still "loading" is the one put there. */
    await expect.poll(async () => page.evaluate(() =>
      document.querySelector('[data-design-state]')?.getAttribute('data-design-state')),
    { timeout: 30_000 }).toBe('drawn');

    const prints = async (): Promise<number> =>
      page.evaluate(() => (window as unknown as { __prints: number }).__prints);

    /* The page prints when nothing is pending — the control still works. */
    await page.getByTestId('print-now').click();
    await expect.poll(prints, { timeout: 10_000 }).toBe(1);

    /* NOW A FRAME IS DRAWING. Deliberately, not by racing one. */
    await page.evaluate(() => {
      const pending = document.createElement('div');
      pending.setAttribute('data-design-state', 'loading');
      pending.id = 'pending-probe';
      document.body.append(pending);
    });

    await page.getByTestId('print-now').click();
    await expect(page.getByTestId('print-now')).toHaveAttribute('data-waiting', 'true');
    await expect(page.getByTestId('print-now')).toContainText('Preparing');

    /* It must STILL be 1. Without the gate this is 2 immediately. */
    await page.waitForTimeout(1200);
    expect(
      await prints(),
      'Print fired while a frame reported itself still drawing — a blank frame would have printed',
    ).toBe(1);

    /* And when the frame settles, the held print goes through by itself. */
    await page.evaluate(() => { document.querySelector('#pending-probe')?.remove(); });
    await expect.poll(prints, { timeout: 10_000 }).toBe(2);
    await expect(page.getByTestId('print-now')).toHaveAttribute('data-waiting', 'false');
  });

  test('the frame holds at every supported width', async ({ page, context }) => {
    test.setTimeout(300_000);
    const seeded: Seeded = await seedOrg('sheet-stitching-widths');
    await useSession(context, seeded);
    const { characterId, costumeId } = await seedSheet(page, 'emb-garment-jacket', 'emb-placement-left-chest');

    for (const width of [1440, 1280, 1024, 900, 768]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(`/characters/${characterId}/costumes/${costumeId}/sheet`);
      const frame = page.getByTestId('sheet-design-preview');
      await expect(frame).toBeVisible({ timeout: 20_000 });
      await expect.poll(async () => (await ink(page)).total, { timeout: 30_000 })
        .toBeGreaterThan(200);

      const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `the sheet scrolls sideways at ${width}px`).toBeLessThanOrEqual(1);

      const box = await frame.boundingBox();
      expect(box, `no frame box at ${width}px`).not.toBeNull();
      expect(box?.width ?? 0, `the frame has no width at ${width}px`).toBeGreaterThan(80);
      expect(
        (box?.x ?? 0) + (box?.width ?? 0),
        `the frame runs past the right edge at ${width}px`,
      ).toBeLessThanOrEqual(width + 1);
    }
  });
});
