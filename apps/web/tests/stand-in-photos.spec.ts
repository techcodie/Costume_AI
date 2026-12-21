/**
 * THE STAND-IN PHOTOGRAPHS IN ACTOR FITTING & MEASUREMENT (lib/stand-ins.ts).
 *
 * With no photograph of the actor, a specification marked woman or man stands
 * on the photograph of the closest stand-in figure, named as a stand-in; one
 * with no body kind keeps the neutral mannequin and offers the choice. The
 * projection moves the photograph by ITS OWN measured bands, not the
 * mannequin's — and every picture is where its numbers say it is.
 */
import { test, expect, type Page } from '@playwright/test';

import { STAND_IN_GEOMETRY } from '../lib/stand-in-geometry';
import { STAND_INS, standInSrc } from '../lib/stand-ins';
import { seedOrg, useSession } from './fixtures';

const GW = 40;
const GH = 56;

async function newSpec(page: Page, name: string): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
}

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const c = page.getByTestId('measurement-canvas-front');
  const b = await c.boundingBox();
  if (b === null) throw new Error('front canvas not found');
  await c.click({ position: { x: (gx / GW) * b.width, y: (gy / GH) * b.height } });
}

/** One measured girth on the specification, drawn and typed the way a person does it. */
async function addGirth(page: Page, gy: number, key: string, label: string, region: string, value: string): Promise<void> {
  await page.getByTestId('actor-mode-simulation').click();
  await page.getByTestId('arm-measure').click();
  await gridClick(page, 2, gy);
  /* Nine squares at the default 10 cm a square: the measurement is created at 90 cm, so every value typed below
     differs from it and is saved. A line drawn to exactly the typed value would make the typing a no-op. */
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, 11, gy),
  ]);
  const nm = page.getByTestId(`name-${key}`);
  await nm.fill(label);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    nm.blur(),
  ]);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    page.getByTestId(`region-${key}`).selectOption(region),
  ]);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
      && r.request().method() === 'PATCH'),
    /* No character on this specification, so the size table's base value: `value-…` is the character table's. */
    page.getByTestId(`base-${key}`).fill(value),
  ]);
}

async function chooseWoman(page: Page): Promise<void> {
  await Promise.all([
    page.waitForResponse((r) => /\/measurement-specs\/[0-9a-f-]+$/.test(r.url())
      && r.request().method() === 'PATCH' && r.ok()),
    page.getByTestId('body-sim-standin-kind-woman').click(),
  ]);
}

test.describe('stand-in photographs under the fitting', () => {
  test('no body kind keeps the mannequin; one press shows the closest woman, and another figure can be chosen', async ({ page, context }) => {
    const org = await seedOrg('standin-choose');
    await useSession(context, org);
    await newSpec(page, 'Stand-in choice');

    await page.getByTestId('actor-mode-body').click();
    const note = page.getByTestId('body-sim-standin');
    await expect(note).toHaveAttribute('data-stand-in', 'mannequin');
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-image-src', '/actor-references/stand-in-mannequin.svg');
    await expect(page.getByTestId('body-sim-standin-choose').getByRole('button')).toHaveCount(2);

    await chooseWoman(page);
    /* Nothing measured yet: the regular figure, the one nearest the standard body. */
    await expect(note).toHaveAttribute('data-stand-in', 'photo');
    await expect(page.getByTestId('body-sim-standin-name')).toHaveText('Woman · Regular stand-in');
    /* …and it does not claim to be closest to measurements that do not exist. */
    await expect(note).toContainText('the regular figure until a shoulder, chest, waist, hip or thigh is measured, not this person');
    await expect(note).not.toContainText('closest');
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-image-src', '/stand-ins/woman-regular-front.webp');
    await expect(page.getByTestId('body-sim-standin-choose').getByRole('button')).toHaveCount(4);
    await expect(page.getByTestId('body-sim-standin-woman-regular')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('body-sim-standin-woman-curvy').click();
    await expect(page.getByTestId('body-sim-standin-name')).toHaveText('Woman · Curvy stand-in');
    await expect(note).toContainText('as chosen, not this person');
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-image-src', '/stand-ins/woman-curvy-front.webp');

    /* Body Points stands on the same figure and names it the same way, in its label and its picture's name. */
    await page.getByTestId('actor-mode-points').click();
    await expect(page.getByTestId('body-point-frame').locator('img')).toHaveAttribute('src', '/stand-ins/woman-curvy-front.webp');
    await expect(page.getByTestId('body-standin-label')).toHaveText('Woman · Curvy stand-in — as chosen, not this person.');

    /* The body kind was saved: a reload keeps the woman; the pick was this screen's only, so the regular figure again. */
    await page.reload();
    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-sim-standin-name')).toHaveText('Woman · Regular stand-in');
  });

  test('the projection moves the stand-in by the picture\'s own bands, not the mannequin\'s', async ({ page, context }) => {
    const org = await seedOrg('standin-bands');
    await useSession(context, org);
    await newSpec(page, 'Stand-in bands');
    await addGirth(page, 12, 'AB', 'Chest Girth', 'chest', '100');
    await addGirth(page, 16, 'CD', 'Waist Girth', 'waist', '72');
    await addGirth(page, 20, 'EF', 'Hip Girth', 'hip', '107');

    await page.getByTestId('actor-mode-body').click();
    await chooseWoman(page);
    await expect(page.getByTestId('body-sim-standin-name')).toHaveText('Woman · Curvy stand-in');
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-image-src', '/stand-ins/woman-curvy-front.webp');

    const geometry = STAND_IN_GEOMETRY['woman-curvy']?.front;
    if (geometry === undefined) throw new Error('woman-curvy has no front geometry');
    await expect.poll(async () => {
      const raw = await page.getByTestId('body-sim-canvas').getAttribute('data-warp');
      const bands = (JSON.parse(raw ?? '{"bands":[]}') as { bands: { region: string; y: number; halfWidth: number }[] }).bands;
      return bands.map((b) => [b.region, b.y, b.halfWidth]);
    }).toEqual([
      ['chest', geometry.chest.y, geometry.chest.halfWidth],
      ['waist', geometry.waist.y, geometry.waist.halfWidth],
      ['hip', geometry.hip.y, geometry.hip.halfWidth],
    ]);
  });

  /**
   * ── EVERY PICTURE IS WHERE ITS NUMBERS SAY ──
   *
   * The geometry file is measured off the pictures. A picture replaced without
   * measuring it again would put every tape on the wrong part of the body, and
   * nothing else would notice. So each band is held against its own picture,
   * read in the browser: inside the band's edge is body, and just outside it is
   * not (the studio ground, or for a girth the skin of the arm beside the top).
   */
  test('every stand-in picture is where its measured bands say the body is', async ({ page, context }) => {
    const org = await seedOrg('standin-geometry');
    await useSession(context, org);
    await page.goto('/measurements/specs');
    const plan = STAND_INS.flatMap((s) => (['front', 'side', 'back'] as const).map((view) => {
      const bands = STAND_IN_GEOMETRY[s.id]?.[view];
      if (bands === undefined) throw new Error(`${s.id} ${view} has no geometry`);
      return { id: `${s.id}-${view}`, src: standInSrc(s, view), view, bands };
    }));
    expect(plan).toHaveLength(24);
    const report = await page.evaluate(async (items) => {
      const out: string[] = [];
      for (const item of items) {
        const blob = await (await fetch(item.src)).blob();
        const bmp = await createImageBitmap(blob);
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = c.getContext('2d');
        if (ctx === null) { out.push(`${item.id}: no 2d context`); continue; }
        ctx.drawImage(bmp, 0, 0);
        if (bmp.width !== 900 || bmp.height !== 1200) { out.push(`${item.id}: ${bmp.width}x${bmp.height}`); continue; }
        const px = (x: number, y: number): [number, number, number] => {
          const d = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
          return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
        };
        const dist = (a: [number, number, number], b: [number, number, number]): number =>
          Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const ground = px(20, 20);
        const isBody = (p: [number, number, number]): boolean => dist(p, ground) > 34;
        /* Hair is not the body (a ponytail hangs behind a profile's shoulder): dark AND colourless,
           the same rule the measuring used. */
        const isHair = (p: [number, number, number]): boolean => Math.max(...p) - Math.min(...p) < 12
          && 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] < 125;
        for (const [region, b] of Object.entries(item.bands)) {
          const y = b.y * 1200;
          const edge = b.halfWidth * 900;
          /* A profile's band has its own centre; a front or back is centred on the frame. */
          const centre = (b.cx ?? 0.5) * 900;
          for (const sign of [-1, 1]) {
            const inside = px(centre + sign * (edge - 8), y);
            const outside = px(centre + sign * (edge + 10), y);
            if (!isBody(inside)) out.push(`${item.id} ${region}: ground inside the edge on the ${sign < 0 ? 'left' : 'right'}`);
            /* Outside a girth's edge is ground or the arm; outside the shoulder,
               the thigh and any profile it is ground. The garment colour, sampled
               at the waist, must not continue past a girth's edge. */
            const garment = px(450, item.bands.waist.y * 1200);
            const isGarment = (p: [number, number, number]): boolean => dist(p, garment) < 38;
            if (item.view !== 'side' && ['chest', 'waist', 'hip'].includes(region)) {
              if (isGarment(outside)) out.push(`${item.id} ${region}: the top continues past the edge on the ${sign < 0 ? 'left' : 'right'}`);
            } else if (isBody(outside) && !isHair(outside) && region !== 'chest') {
              out.push(`${item.id} ${region}: body past the edge on the ${sign < 0 ? 'left' : 'right'}`);
            }
          }
        }
      }
      return out;
    }, plan);
    expect(report, report.join('\n')).toEqual([]);
  });
});
