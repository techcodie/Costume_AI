/**
 * SIR'S 7 DECEMBER ABOUT US: what changed on /about and /about/innovations.
 *
 * What is asserted:
 *   - Home: his icons model's three tabs, each switching the caption to its
 *     own (lib/about.ts DOT_CAPTIONS: his DCAP, worded to what the app has);
 *     his pill buttons go to the global map and to Customer care; the
 *     problems strip draws every problem with no quotation mark and no
 *     credit, and its arrows move it;
 *   - the "16 ideas" banner renders on both pages: a tag per idea, a tag
 *     puts its idea on the stage by identity, the stage's arrows step, its
 *     "Open …" goes into the studio, and Impact says nothing is measured and
 *     draws no figure;
 *   - Innovations opens with "One script in, one connected studio out", its
 *     carousel of what the studio is built to change moves by its arrows, and
 *     Services is on Innovations and no longer on /about/us;
 *   - no role-credited quotation appears on either page, and no page claims a
 *     model builds the breakdown (tests/no-model-claims.spec.ts's patterns,
 *     over the rendered text of all three About pages).
 *
 * Motion is turned down throughout, so nothing walks, scrolls or plays on its
 * own under a read: the model does not walk, the banner waits for ▶, the
 * strips and the carousel do not move unless pressed.
 */
import { expect, test, type Page } from '@playwright/test';

import { BANNER_IDEAS, CHANGES, DOT_CAPTIONS, DOT_TABS, GAPS, IMPACT_EMPTY, INNOVATIONS } from '../lib/about';
import { pageReady } from './fixtures';

/*
 * tests/no-model-claims.spec.ts's patterns (not exported there), with its refusal to cross a negation, and one
 * boundary more: a gap does not cross a line break either. This scans `innerText`, which puts every block (a
 * list item, a label, a caption) on its own line, so two separate statements are two lines whether or not the
 * first ends in a full stop. Without it, Innovations' bullet "… every pin becomes a line of the AI prompt" and
 * the next bullet "Generate the desired look, then keep it on the character’s … board" read as one claim that
 * neither makes (an image a model edits from the pins' prompt is not a breakdown).
 */
const MODEL = String.raw`(?:\bAI\b|\bA\.I\.|artificial intelligence|\ban? model\b|\bthe model\b|\bGPT\b|\bLLM\b)`;
const BUILDS = String.raw`(?:builds?|generates?|creates?|writes?|produces?|detects?|extracts?|breaks? down|figures? out|works? out)`;
const OWNED = String.raw`(?:breakdown|scene[- ]by[- ]scene|scenes?|scene boundaries|scene numbers|page ranges|speaking cast|cast list|characters?)`;
const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|\bnone\b|n't)`;
const gap = (n: number): string => String.raw`(?:(?!${NEGATION})[^.\n]){0,${n}}`;
const FORBIDDEN: RegExp[] = [
  new RegExp(`${MODEL}${gap(80)}${BUILDS}${gap(80)}${OWNED}`, 'i'),
  new RegExp(`${OWNED}${gap(80)}(?:generated|built|created|written|produced)${gap(40)}by${gap(40)}${MODEL}`, 'i'),
  /AI builds the scene-by-scene breakdown/i,
];

/* His credits, which must not reach the page: nobody said what he credited to them. */
const HIS_CREDITS = [
  'Director, feature film', 'Director, web series', 'Producer, OTT original', 'Costume designer, period drama', 'Actor, feature film',
  'Director, period drama', 'Assistant director, TV drama', 'Costume designer, music video', 'Producer, web series',
  'Costume designer, feature film', 'Costume supervisor, OTT series', 'Wardrobe head, web series', 'Production designer',
  'Master tailor, Mumbai', 'Stylist, ad films', 'Production manager', 'What directors tell us is missing', 'what working teams say',
];

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await pageReady(page);
  await expect(page.getByTestId('about-page')).toBeVisible();
}

/** The page's text once it has rendered: a one-shot read of a shell would scan nothing. */
async function renderedText(page: Page): Promise<string> {
  await expect.poll(async () => (await page.getByTestId('about-page').innerText()).trim().length, { timeout: 20_000 }).toBeGreaterThan(400);
  return page.getByTestId('about-page').innerText();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('Home: his icons model’s three tabs each switch the caption to its own', async ({ page }) => {
  await open(page, '/about');
  const tabs = page.getByTestId('about-dots-mode');
  await expect(tabs).toHaveCount(DOT_TABS.length);
  const caption = page.getByTestId('about-dots-caption');
  // It opens on today's costume world, and under less motion it does not walk on by itself.
  await expect(caption).toHaveText(DOT_CAPTIONS[0] ?? '');
  // Each tab by its own mode, not by where it sits; the last one first, so a caption that never changed cannot pass.
  for (const m of [2, 1, 0]) {
    const tab = page.locator(`[data-testid="about-dots-mode"][data-mode="${m}"]`);
    await expect(tab).toHaveText(DOT_TABS[m] ?? '');
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(caption).toHaveAttribute('data-mode', String(m));
    await expect(caption).toHaveText(DOT_CAPTIONS[m] ?? '');
  }
  await expect(page.getByTestId('about-page')).toContainText('Illustrative model. Each icon stands for a costume item, tool or set piece.');
});

test('Home: his pill buttons go to the map and to Consult us, Ask us more; the problems are statements, uncredited, and the strip moves', async ({ page }) => {
  await open(page, '/about');
  await expect(page.getByTestId('about-see-map')).toHaveAttribute('href', '#hm-globe');
  await expect(page.getByTestId('about-see-map')).toHaveText('See the global map');
  await expect(page.getByTestId('about-consult')).toHaveAttribute('href', '/consult/ask');
  await expect(page.getByTestId('about-end-consult')).toHaveAttribute('href', '/consult/ask');

  const cards = page.getByTestId('about-gap');
  await expect(cards).toHaveCount(GAPS.length);
  for (const g of GAPS) {
    const card = page.locator(`[data-testid="about-gap"][data-gap="${g.id}"]`);
    await expect(card).toContainText(g.text);
    await expect(card.locator('footer')).toHaveText(g.forWhom);
  }
  // No quotation mark is drawn on a problem card.
  await expect(page.locator('[data-testid="about-gaps"] .sv-qt-m')).toHaveCount(0);
  /*
   * The strip moves by its arrow: the card at its leading edge changes from the first problem to the second.
   * Asserted by which card leads (its id), not by scrollLeft: the strip has 4px of side padding and snaps each
   * card's start, so at rest it sits at the first card's snap point (scrollLeft 4), never at 0.
   */
  const strip = page.locator('[data-testid="about-gaps"] .sv-qt-k');
  await strip.scrollIntoViewIfNeeded();
  const leading = (): Promise<string> => strip.evaluate((el) => {
    const left = el.getBoundingClientRect().left;
    let best = '';
    let distance = Number.POSITIVE_INFINITY;
    for (const card of el.querySelectorAll<HTMLElement>('[data-testid="about-gap"]')) {
      const d = Math.abs(card.getBoundingClientRect().left - left);
      if (d < distance) { distance = d; best = card.dataset['gap'] ?? ''; }
    }
    return best;
  });
  expect(GAPS.length, 'the strip has a second problem to move to').toBeGreaterThan(1);
  await expect.poll(leading).toBe(GAPS[0]?.id ?? 'no first problem');
  await page.getByTestId('about-gaps-next').click();
  await expect.poll(leading).toBe(GAPS[1]?.id ?? 'no second problem');
});

for (const path of ['/about', '/about/innovations']) {
  test(`the 16 ideas banner on ${path}: a tag per idea, a tag chooses its idea, the arrows step, Impact draws no figure`, async ({ page }) => {
    await open(page, path);
    const banner = page.getByTestId('about-ideas-banner');
    await expect(banner).toBeVisible();
    await expect(banner.getByTestId('about-idea-count')).toHaveText(String(INNOVATIONS.length));
    await expect(banner.getByTestId('about-banner-tag')).toHaveCount(BANNER_IDEAS.length);
    const stage = banner.getByTestId('about-banner-stage');
    // Under less motion it waits for ▶.
    await expect(banner.getByTestId('about-banner-play')).toHaveAttribute('aria-label', 'Start autoplay');
    await expect(stage).toHaveAttribute('data-idea', BANNER_IDEAS[0]?.id ?? '');

    const pick = BANNER_IDEAS.find((b) => b.id === 'tr');
    expect(pick, 'the banner has the transcription idea').toBeDefined();
    await banner.locator('[data-testid="about-banner-tag"][data-idea="tr"]').click();
    await expect(stage).toHaveAttribute('data-idea', 'tr');
    await expect(banner.locator('[data-testid="about-banner-tag"][data-idea="tr"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(banner.getByTestId('about-banner-open')).toHaveAttribute('href', pick?.href ?? '');
    await expect(stage).toContainText(pick?.text ?? '');

    // The arrows step to the next idea and back, by the ideas' own order.
    const at = BANNER_IDEAS.findIndex((b) => b.id === 'tr');
    await banner.getByTestId('about-banner-next').click();
    await expect(stage).toHaveAttribute('data-idea', BANNER_IDEAS[at + 1]?.id ?? '');
    await banner.getByTestId('about-banner-prev').click();
    await expect(stage).toHaveAttribute('data-idea', 'tr');

    // Impact: every figure of his was illustrative, so it says nothing is measured, and no digit is drawn.
    await banner.locator('[data-testid="about-banner-view"][data-view="impact"]').click();
    await expect(stage).toHaveAttribute('data-view', 'impact');
    await expect(banner.getByTestId('about-banner-impact-empty')).toHaveText(IMPACT_EMPTY);
    await banner.locator('[data-testid="about-banner-impact-mode"][data-mode="designer"]').click();
    await expect(banner.locator('[data-testid="about-banner-impact-mode"][data-mode="designer"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(stage.locator('.ibx-body')).not.toContainText(/\d/);
    await expect(banner.getByTestId('about-banner-open')).toHaveAttribute('href', '/care?call=1#call');
    // And back to the ideas, where it was.
    await banner.getByTestId('about-banner-cue').click();
    await expect(stage).toHaveAttribute('data-view', 'idea');
    await expect(stage).toHaveAttribute('data-idea', 'tr');
  });
}

test('Innovations opens with “One script in, one connected studio out”, its carousel moves, and Services is here, not on /about/us', async ({ page }) => {
  await open(page, '/about/innovations');
  const top = page.getByTestId('about-built-to-change');
  await expect(top).toContainText('One script in, one connected studio out');
  await expect(page.getByTestId('about-inn-consult')).toHaveAttribute('href', '/consult/ask');
  const carousel = page.getByTestId('about-changes');
  await expect(carousel.getByTestId('about-change')).toHaveCount(CHANGES.length);
  await expect(carousel).toHaveAttribute('data-index', '0');
  await page.getByTestId('about-changes-next').click();
  await expect(carousel).toHaveAttribute('data-index', '1');
  await page.getByTestId('about-changes-prev').click();
  await page.getByTestId('about-changes-prev').click();
  await expect(carousel).toHaveAttribute('data-index', String(CHANGES.length - 1));
  // Each change names the part of the studio it is about, never a person: no credit, no quotation mark.
  for (const c of CHANGES) {
    const card = carousel.locator(`[data-testid="about-change"][data-change="${c.id}"]`);
    await expect(card.locator('footer')).toContainText(c.area);
    await expect(card.locator('blockquote')).toHaveCount(0);
  }
  // The map keeps its caption; its heading moved up into the banner above.
  await expect(page.getByTestId('about-idea-map')).toContainText('Hover or tap an idea to see what feeds it and what it feeds.');

  await expect(page.getByTestId('about-services')).toBeVisible();
  await expect(page.getByTestId('about-services-demo')).toHaveAttribute('href', '/about/demo');
  await open(page, '/about/us');
  await expect(page.getByTestId('about-faq')).toBeVisible();
  await expect(page.getByTestId('about-services')).toHaveCount(0);
});

test('no role-credited quotation, and no claim that a model builds the breakdown, on any About page', async ({ page }) => {
  let scanned = 0;
  for (const path of ['/about', '/about/innovations', '/about/us']) {
    await open(page, path);
    const text = await renderedText(page);
    scanned += 1;
    for (const credit of HIS_CREDITS) expect(text, `${path} shows his credit "${credit}"`).not.toContain(credit);
    expect(text, `${path} shows a "Sample quote"`).not.toMatch(/Sample quotes?\b/);
    for (const p of FORBIDDEN) {
      const hit = p.exec(text);
      expect(hit, `${path} claims a model builds the breakdown: ${JSON.stringify(hit?.[0] ?? '')}`).toBeNull();
    }
  }
  expect(scanned).toBe(3);
});

/* The first idea's list was one column as wide as its widest row: 248px in a 199px box on a 1366px laptop, every row
   running under the idea's picture with its name cut at the edge (the UI sweep, 9 December 2026). Every row stays
   inside its box. */
test('on a laptop the ideas banner keeps each list row inside its box', async ({ page }) => {
  await page.setViewportSize({ width: 1349, height: 800 });
  await open(page, '/about/innovations');
  const banner = page.getByTestId('about-ideas-banner');
  const rows = banner.locator('.ibx-vmain .ibx-row');
  await expect(rows.first()).toBeVisible();
  const outside = (): Promise<string[]> => banner.locator('.ibx-vmain').evaluate((box) => {
    const b = box.getBoundingClientRect();
    return Array.from(box.querySelectorAll('.ibx-row')).filter((r) => {
      const x = r.getBoundingClientRect();
      return x.left < b.left - 0.5 || x.right > b.right + 0.5;
    }).map((r) => r.textContent ?? '');
  });
  // The first idea's list is the one that ran over: the longest names among them.
  await expect(banner.getByTestId('about-banner-stage')).toHaveAttribute('data-idea', BANNER_IDEAS[0]?.id ?? '');
  await expect(rows).not.toHaveCount(0);
  await expect.poll(outside).toEqual([]);
});

/*
 * A SIGNED-OUT VISITOR IS NOT REFUSED (the UI sweep, 9 December 2026). Every public page asked whether its studio was a
 * demo one, opened the live-updates stream and re-read the bell every 30 seconds, each answered 401 — on every page,
 * for every visitor sir sends the link to. Each is waited for, then the network left to settle, so a refused request
 * that is still made is recorded before the list is read.
 */
test('a signed-out visitor’s public pages ask the server for nothing it refuses', async ({ page }) => {
  const refused: string[] = [];
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/api/') && (r.status() === 401 || r.status() === 403)) refused.push(`${r.status()} ${path}`);
  });
  for (const path of ['/about', '/about/us', '/plans']) {
    const demo = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/demo-org');
    await page.goto(path);
    await pageReady(page);
    expect((await demo).status(), `${path}: is this a demo studio`).toBe(200);
    await page.waitForLoadState('networkidle');
  }
  expect(refused).toEqual([]);
});

test('on a phone Innovations keeps its headline, its carousel and its three-step row inside the window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/about/innovations');
  await expect(page.getByTestId('about-changes').getByTestId('about-change')).toHaveCount(CHANGES.length);
  // The banner's one column took the carousel's own width, every slide side by side, and the headline, the quote
  // and ‹ › ran about 510px past the edge (the UI sweep, 9 December 2026). A missing element counts as cut off.
  await expect.poll(() => page.evaluate(() => {
    const edge = document.documentElement.clientWidth;
    return ['[data-testid="about-built-to-change"] h2', '[data-testid="about-changes"]', '[data-testid="about-changes-next"]']
      .filter((s) => { const e = document.querySelector(s); return e === null || e.getBoundingClientRect().right > edge + 1; });
  })).toEqual([]);
  // Scenes → Characters → Looks: "Characters" at 26px pushed the last card 100px past its box.
  const row = page.locator('.sv-vzx-fl').first();
  await expect(row).toBeVisible();
  await expect.poll(() => row.evaluate((r) => {
    const edge = r.getBoundingClientRect().right;
    return Array.from(r.children).filter((c) => c.getBoundingClientRect().right > edge + 1).map((c) => c.textContent);
  })).toEqual([]);
});
