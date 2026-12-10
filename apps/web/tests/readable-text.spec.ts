/**
 * TEXT A PERSON CAN READ — A BUTTON'S WORDS ARE NOT THE COLOUR OF THE BUTTON.
 *
 * 10 December: Video analysis and the Look studio drew every dark button as an empty black pill. Each page's
 * reset, `.va-root button { color: inherit }`, outranked the button's own `.va-btn { color: #fff }` (a class and a
 * tag beat a class), so the words took the page's ink on the button's own black fill. Nothing failed. The buttons
 * worked, every test that clicked them by test id passed, and only a person looking saw nothing written on them.
 * The same sweep found a print button drawn white on white (its colours were tokens defined only inside another
 * page's root) and a gold button whose white words sat at 2.99 : 1.
 *
 * So this measures what a person sees. For every piece of visible text on each page: the colour it is drawn in,
 * against the colour actually painted behind it (document.elementsFromPoint, so a card or an overlay counts), as a
 * WCAG contrast ratio. Text over a picture or a gradient is left out — its ground is not one colour, and a ratio
 * against one stop of it would be a guess. Emoji are left out: they are drawn in their own colours.
 *
 * Two floors:
 *   - no text under 1.5 : 1 — that is the same colour as its ground, which is what the black pills were;
 *   - no enabled button under 3 : 1 — the large-text floor; a button's words are what a person presses.
 *
 * Each page also has to have measured a real amount of text (CLAUDE.md: an assertion over an empty collection
 * passes having looked at nothing), and is read only once its own content is on screen.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { seedHubs } from './hub-seed';

interface Finding { ratio: number; text: string; button: boolean; el: string }

/** Runs in the page: every visible, own-text element in the viewport, measured against what is painted behind it. */
function measure(): { measured: number; findings: Finding[] } {
  const parse = (s: string): number[] | null => {
    const m = /^rgba?\(([^)]+)\)/.exec(s);
    if (m === null) return null;
    const p = (m[1] ?? '').split(/[\s,/]+/).filter((x) => x !== '').map(Number);
    return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p.length > 3 ? (p[3] ?? 1) : 1];
  };
  const lin = (c: number): number => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c: number[]): number => 0.2126 * lin(c[0] ?? 0) + 0.7152 * lin(c[1] ?? 0) + 0.0722 * lin(c[2] ?? 0);
  const over = (t: number[], b: number[]): number[] => {
    const a = t[3] ?? 1;
    return [0, 1, 2].map((i) => (t[i] ?? 0) * a + (b[i] ?? 0) * (1 - a)).concat(1);
  };
  const shown = (el: Element): boolean => {
    for (let n: Element | null = el; n !== null; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.2) return false;
    }
    return true;
  };
  const emojiOnly = /^[\p{Extended_Pictographic}️‍\s]+$/u;
  const findings: Finding[] = [];
  let measured = 0;
  for (const el of document.querySelectorAll('main *')) {
    if (el instanceof SVGElement) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join(' ').trim();
    if (own === '' || emojiOnly.test(own)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    if (!shown(el)) continue;
    const fg = parse(getComputedStyle(el).color);
    if (fg === null || (fg[3] ?? 1) === 0) continue;
    const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1);
    const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 12), 1), innerHeight - 1);
    const stack = document.elementsFromPoint(x, y);
    const at = stack.indexOf(el);
    if (at < 0) continue; // covered by something else at that point: not what a person reads there
    const layers: number[][] = [];
    let picture = false;
    for (const n of stack.slice(at)) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none' || n instanceof HTMLImageElement || n instanceof HTMLVideoElement || n instanceof HTMLCanvasElement) { picture = true; break; }
      const c = parse(cs.backgroundColor);
      if (c !== null && (c[3] ?? 0) > 0) { layers.push(c); if ((c[3] ?? 0) >= 0.99) break; }
    }
    if (picture) continue;
    let bg = [255, 255, 255, 1];
    for (let k = layers.length - 1; k >= 0; k--) bg = over(layers[k] ?? bg, bg);
    const text = over(fg, bg);
    const a = lum(text), b = lum(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    measured++;
    const control = el.closest('button, a[role="button"], [role="button"]');
    const button = control !== null && !(control instanceof HTMLButtonElement && control.disabled) && control.getAttribute('aria-disabled') !== 'true';
    if (ratio < 1.5 || (button && ratio < 3)) {
      const tag = (n: Element): string => `${n.tagName.toLowerCase()}${n.getAttribute('data-testid') !== null ? `[${n.getAttribute('data-testid') ?? ''}]` : ''}.${[...n.classList].join('.')}`;
      findings.push({ ratio: Math.round(ratio * 100) / 100, text: own.slice(0, 40), button, el: `${tag(el)} < ${el.parentElement === null ? '' : tag(el.parentElement)}` });
    }
  }
  return { measured, findings };
}

/** Measures the page from the top, a screen at a time, so the text below the fold is read too. */
async function readable(page: Page, label: string, atLeast: number): Promise<void> {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const screen = await page.evaluate(() => innerHeight);
  let measured = 0;
  const findings: Finding[] = [];
  for (let top = 0, step = 0; top < height && step < 6; top += screen - 80, step++) {
    await page.evaluate((t) => { window.scrollTo(0, t); }, top);
    const m = await page.evaluate(measure);
    measured += m.measured;
    findings.push(...m.findings);
  }
  expect(measured, `${label}: too little text was measured — the page cannot have rendered`).toBeGreaterThanOrEqual(atLeast);
  expect(findings, `${label}: text that cannot be read (contrast ratio, the words, the element)`).toEqual([]);
}

test.describe('text a person can read', () => {
  test('Video analysis, the MOU drafter, Leads, Components and About: no unreadable text, no faint button', async ({ page, context }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' }); // nothing is read mid-fade
    const org = await seedOrg('readable-text');
    await useSession(context, org);

    // The black pills: the gate's "Go to step 1" and the Save beside "Nothing to save yet".
    await page.goto('/video-analysis?new=1&tab=script');
    await pageReady(page);
    await expect(page.getByTestId('va-gate').getByRole('button')).toBeVisible();
    await readable(page, 'video analysis, script tab', 8);

    await page.goto('/video-analysis?new=1&tab=analyse');
    await pageReady(page);
    await expect(page.getByTestId('va-save')).toBeVisible();
    await readable(page, 'video analysis, analyse tab', 10);

    await page.goto('/designer/mou');
    await pageReady(page);
    await expect(page.getByTestId('mou-page')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('mou-new')).toBeVisible();
    await readable(page, 'MOU drafter', 10);

    await page.goto('/leads');
    await pageReady(page);
    await expect(page.getByTestId('leads-page')).toHaveAttribute('data-hydrated', 'true');
    await readable(page, 'leads', 5);

    await page.goto('/components');
    await pageReady(page);
    await expect(page.getByTestId('cm-category').first()).toBeVisible();
    await readable(page, 'components', 10);

    await page.goto('/about/us');
    await pageReady(page);
    await expect(page.getByTestId('about-horizon').first()).toBeAttached();
    await readable(page, 'about us', 10);
  });

  test('the Look studio: no unreadable text, no faint button', async ({ page, context }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const org = await seedOrg('readable-looks');
    const s = await seedHubs(org.orgId, org.userId, org.projectId);
    await useSession(context, org);
    await page.goto(`/scene/looks?script=${s.script}`);
    await pageReady(page);
    await expect(page.locator('[data-testid="look-studio"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('ls-explore')).toBeVisible();
    await readable(page, 'look studio', 10);
  });
});
