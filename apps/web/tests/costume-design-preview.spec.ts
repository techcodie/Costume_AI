/**
 * ══ THE COSTUME FILE SHOWS THE DESIGN, NOT A SENTENCE ABOUT IT ══
 *
 * A design saved in the Embroidery Studio was stored on the costume and then
 * described on it in four words — `crest.png · Satin · 3 threads · Left chest`.
 * Everything that sentence says is true, and none of it is the picture. The one
 * artefact this product makes that a costume supervisor would actually pin to a
 * board existed only inside the tool that made it.
 *
 * The reason it was text is written into `CostumeEditor`: the artwork's "bytes
 * live in storage under a key with no download route". That was true when it
 * was written and STOPPED being true — `GET /v1/costumes/:id` now mints a
 * presigned `artworkUrl` at read time, which is what lets the studio reopen a
 * saved design at all. So the picture became possible and nothing noticed.
 *
 * ── WHAT THESE ASSERTIONS ARE WORTH ──
 *
 * A canvas that exists proves nothing: a blank one is still a canvas, and every
 * assertion about "a preview" is satisfied by an empty box. So the claims here
 * are about PIXELS and about GEOMETRY:
 *
 *   ink        the composed frame carries pixels that are neither the page nor
 *              the garment's own cloth — something was actually drawn on it.
 *   placement  those pixels sit LEFT of centre for a left-chest design. The
 *              preset is x = 0.375, so a preview that ignored the stored
 *              placement and centred the motif fails this, and so does one
 *              that drew it on the wrong side.
 *   garment    the frame is the surface the design was approved on. A jacket
 *              was chosen in the studio; a preview that always drew the
 *              default t-shirt would satisfy every other assertion here.
 *
 * Together those are falsifiable by the three ways this can plausibly be wrong.
 * `toBeVisible` alone is not.
 */
import { test, expect, type Page } from '@playwright/test';

import { seedOrg, useSession, expectBreakdown, fixturePath, type Seeded } from './fixtures';

/** A flat three-colour mark: navy disc, gold bar, white ground. The same shape
 * the studio's own suite uses — vector, flat, high contrast, which is what a
 * costume department actually sends. */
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

interface Ink {
  total: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

/**
 * Where the NAVY is on the composed frame.
 *
 * Navy is the artwork's own colour and appears nowhere in the garment drawing
 * — that palette is warm greys and creams (`CLOTH_EDGE`, `RIB`, `GROUND`), so
 * a blue-dominant pixel can only have come from the design. Counting by halves
 * is what makes the placement claim falsifiable without pinning exact pixels,
 * which would break on any harmless change to the drawing.
 */
async function ink(page: Page): Promise<Ink> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-testid="costume-design-preview"]',
    );
    if (canvas === null) return { total: 0, left: 0, right: 0, width: 0, height: 0 };
    const ctx = canvas.getContext('2d');
    if (ctx === null) return { total: 0, left: 0, right: 0, width: 0, height: 0 };
    const { width, height } = canvas;
    const d = ctx.getImageData(0, 0, width, height).data;
    let total = 0; let left = 0; let right = 0;
    for (let p = 0, i = 0; p < width * height; p += 1, i += 4) {
      const r = d[i] ?? 0; const g = d[i + 1] ?? 0; const b = d[i + 2] ?? 0; const a = d[i + 3] ?? 0;
      /* Blue clearly ahead of both other channels. The cloth is warm — red is
         always the leading channel there — so this cannot be the garment. */
      if (a > 128 && b > r + 30 && b > g + 20) {
        total += 1;
        if (p % width < width / 2) left += 1; else right += 1;
      }
    }
    return { total, left, right, width, height };
  });
}

async function seedCostumeWithDesign(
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

test.describe('the costume file shows the design it was given', () => {
  test('a saved design is drawn, on its garment, where it was placed', async ({ page, context }) => {
    test.setTimeout(240_000);
    const seeded: Seeded = await seedOrg('design-preview');
    await useSession(context, seeded);
    const { characterId } = await seedCostumeWithDesign(page, 'emb-garment-jacket', 'emb-placement-left-chest');

    await page.goto(`/characters/${characterId}`);

    const preview = page.getByTestId('costume-design-preview');
    await expect(preview).toBeVisible({ timeout: 20_000 });

    /* The frame has real size. A 0×0 canvas would satisfy every pixel count
       below by having no pixels to disagree about. */
    const measured = await ink(page);
    expect(measured.width, 'the preview canvas has no width').toBeGreaterThan(100);
    expect(measured.height, 'the preview canvas has no height').toBeGreaterThan(100);

    /* INK. Something was drawn that is not the page and not the cloth. */
    await expect.poll(async () => (await ink(page)).total, {
      timeout: 20_000,
      message: 'no design pixels on the preview — the frame is blank or garment-only',
    }).toBeGreaterThan(200);

    /* PLACEMENT. Left chest is x = 0.375, so the motif sits left of centre.
       A preview that centred it, or mirrored it, fails here. */
    const placed = await ink(page);
    expect(
      placed.left,
      `left-chest design is not left of centre: ${placed.left} left vs ${placed.right} right`,
    ).toBeGreaterThan(placed.right * 3);

    /* GARMENT. The surface is the one approved in the studio, not the default. */
    await expect(preview).toHaveAttribute('data-garment', 'jacket');
    await expect(preview).toHaveAttribute('data-side', 'front');
  });

  test('the design survives a reload, and a costume without one shows no frame', async ({
    page, context,
  }) => {
    test.setTimeout(240_000);
    const seeded: Seeded = await seedOrg('design-preview-isolation');
    await useSession(context, seeded);
    const { characterId } = await seedCostumeWithDesign(page, 'emb-garment-jacket', 'emb-placement-left-chest');

    await page.goto(`/characters/${characterId}`);
    await expect(page.getByTestId('costume-design-preview')).toBeVisible({ timeout: 20_000 });

    /* RELOAD. The picture is rebuilt from the stored design and the presigned
       URL, not from anything this page was holding. */
    await page.reload();
    await expect(page.getByTestId('costume-design-preview')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await ink(page)).total, { timeout: 20_000 })
      .toBeGreaterThan(200);

    /*
     * ISOLATION. A second costume on the SAME character has no design, so it
     * must show no frame — not the previous costume's picture, which is the
     * failure this product has already paid for once in the studio itself.
     */
    await page.evaluate(async (cid) => {
      await fetch(`/api/characters/${cid}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Summer dress' }),
      });
    }, characterId);
    await page.reload();
    await expect(page.getByTestId('costume-item')).toHaveCount(2);

    await page.getByTestId('costume-item').nth(1).click();
    await expect(page.getByTestId('costume-name')).toHaveValue('Summer dress');
    await expect(page.getByTestId('costume-design-preview')).toHaveCount(0);

    /* And going back shows it again — the frame follows the costume rather
       than being torn down for good. */
    await page.getByTestId('costume-item').nth(0).click();
    await expect(page.getByTestId('costume-name')).toHaveValue('Winter coat');
    await expect(page.getByTestId('costume-design-preview')).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await ink(page)).total, { timeout: 20_000 })
      .toBeGreaterThan(200);
  });

  /**
   * THE COSTUME FILE IS NOT IN THE PRODUCT-WIDE RESPONSIVE GUARD.
   *
   * That guard walks eleven surfaces and `/characters` is the ROSTER; the file
   * itself — `/characters/:id`, where this frame lives — is not one of them. So
   * a canvas added here is a picture at five widths that nothing measures, and
   * a canvas is exactly the element that takes a page sideways when a column
   * stops being able to shrink.
   *
   * Measured the same way the product-wide guard measures: the DOCUMENT's own
   * scroll width against its client width, which an intentional internal
   * scroller cannot inflate.
   */
  test('the frame holds at every supported width', async ({ page, context }) => {
    test.setTimeout(300_000);
    const seeded: Seeded = await seedOrg('design-preview-widths');
    await useSession(context, seeded);
    const { characterId } = await seedCostumeWithDesign(page, 'emb-garment-jacket', 'emb-placement-left-chest');

    for (const width of [1440, 1280, 1024, 900, 768]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(`/characters/${characterId}`);

      const preview = page.getByTestId('costume-design-preview');
      await expect(preview).toBeVisible({ timeout: 20_000 });
      /* The DRAWN frame, not the loading one — the picture is what has to fit,
         and waiting on the element alone would measure an empty box. */
      await expect(page.getByTestId('costume-design-caption'))
        .not.toContainText('Drawing the saved design', { timeout: 30_000 });

      const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `the costume file scrolls sideways at ${width}px`).toBeLessThanOrEqual(1);

      /* And the frame itself is inside the viewport horizontally, with a real
         size — a 0-wide canvas cannot overflow and proves nothing. */
      const box = await preview.boundingBox();
      expect(box, `no frame box at ${width}px`).not.toBeNull();
      expect(box?.width ?? 0, `the frame has no width at ${width}px`).toBeGreaterThan(80);
      expect(
        (box?.x ?? 0) + (box?.width ?? 0),
        `the frame runs past the right edge at ${width}px`,
      ).toBeLessThanOrEqual(width + 1);
    }
  });
});
