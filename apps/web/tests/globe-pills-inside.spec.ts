/**
 * ON A PHONE, NO PILL ON THE ABOUT GLOBE RUNS OFF ITS EDGE, WHICHEVER WAY THE GLOBE IS TURNED.
 *
 * The film-industry pills ride on a turning globe that, at 390px, is as wide as the window. A pill was centred on its
 * dot, so a dot near the rim put half its pill off the screen (the no-break sweep, 22 December: "button[about-hub-pill]
 * cut off" on / and /about at 390). components/about/globe.ts now keeps each pill wholly inside the globe's box, its
 * leader line joining it to the dot.
 *
 * Where the pills are depends on how far the globe has turned, so a single look proves nothing. The test turns the
 * globe itself, a full circle in steps, by dragging it the way a person does, and reads every visible pill after
 * each step. A hovered globe stops turning on its own, so between the drag and the read nothing moves.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

/** A point on the globe's box with no pill under it, to start a drag from: a press on a pill picks it instead. */
async function freePoint(page: Page, boxIndex: number): Promise<{ x: number; y: number }> {
  const at = await page.evaluate((i) => {
    const box = [...document.querySelectorAll('.sv-hm-gl')].filter((b) => b.querySelector('[data-testid="about-hub-pill"]') !== null)[i];
    if (box === undefined) return null;
    const r = box.getBoundingClientRect();
    for (const fy of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      for (const fx of [0.3, 0.5, 0.7, 0.2, 0.8]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        const hit = document.elementFromPoint(x, y);
        if (hit !== null && box.contains(hit) && hit.closest('[data-testid="about-hub-pill"]') === null) return { x, y };
      }
    }
    return null;
  }, boxIndex);
  if (at === null) throw new Error('no point on the globe is free of pills to drag from');
  return at;
}

/** Every pill that can be seen, with how far it runs past its own box or the window, in px (0 when inside). */
async function overruns(page: Page, boxIndex: number): Promise<{ hub: string; past: number }[]> {
  return page.evaluate((i) => {
    const box = [...document.querySelectorAll('.sv-hm-gl')].filter((b) => b.querySelector('[data-testid="about-hub-pill"]') !== null)[i];
    if (box === undefined) return [];
    const b = box.getBoundingClientRect();
    const left = Math.max(b.left, 0), right = Math.min(b.right, window.innerWidth);
    return [...box.querySelectorAll<HTMLElement>('[data-testid="about-hub-pill"]')]
      .filter((el) => Number.parseFloat(getComputedStyle(el).opacity) > 0.05)
      .map((el) => {
        const r = el.getBoundingClientRect();
        const past = Math.max(0, left - r.left, r.right - right, b.top - r.top, r.bottom - b.bottom);
        return { hub: el.getAttribute('data-hub') ?? '?', past };
      });
  }, boxIndex);
}

for (const route of ['/', '/about']) {
  test(`${route} at 390px: no globe pill runs past the globe or the window, turned a full circle`, async ({ page }) => {
    await page.goto(route);
    const pills = page.getByTestId('about-hub-pill');
    await expect(pills.first(), 'the globe drew its pills').toBeAttached();
    const boxes = await page.locator('.sv-hm-gl').filter({ has: pills }).count();
    expect(boxes, 'a globe carrying pills is on the page').toBeGreaterThan(0);

    let seen = 0;
    const bad: string[] = [];
    for (let g = 0; g < boxes; g += 1) {
      await page.locator('.sv-hm-gl').filter({ has: pills }).nth(g).scrollIntoViewIfNeeded();
      /* 40px a step turns the globe 14 degrees (globe.ts: 0.35 a pixel); 26 steps is past a full circle. */
      for (let step = 0; step < 26; step += 1) {
        const from = await freePoint(page, g);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(from.x - 40, from.y, { steps: 4 });
        await page.mouse.up();
        await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
        const now = await overruns(page, g);
        seen += now.length;
        for (const o of now) if (o.past > 1) bad.push(`globe ${g}, step ${step}: ${o.hub} runs ${o.past.toFixed(1)}px past`);
      }
    }
    /* NON-VACUITY: a read that found no visible pill would pass the check below having looked at nothing. */
    expect(seen, 'visible pills were read at every step').toBeGreaterThanOrEqual(26 * boxes);
    expect(bad, 'a pill ran past the edge of its globe or of the window').toEqual([]);
  });
}
