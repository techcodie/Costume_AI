/**
 * ══ EVERY BUILT SURFACE, AT EVERY SUPPORTED WIDTH ══
 *
 * ── WHY THIS IS A STANDING TEST AND NOT A QA STEP ──
 *
 * Responsiveness on this product has been verified at 1440 / 1280 / 1024 /
 * 900 / 768 repeatedly — every time BY HAND, once, for whichever surface was
 * being worked on. `no-page-scrolls-sideways.spec.ts` guards tables at one
 * width on five pages and nothing else is guarded at all. A change to the
 * shell, a rail, a grid or a canvas could take any page sideways at 768 and
 * every test would stay green.
 *
 * It has happened. The comment on `.nav` in globals.css records it: in its
 * stacked form (the shell stacks at 900px), the rail sized itself to its
 * one-row item list — 3,471px — and "took the document sideways with it".
 * Found by looking, fixed by hand, guarded by nothing. This is the guard.
 *
 * And it happened again on the first run of this file: `/measurements` was
 * 39px wider than a 900px viewport, and had never been in the table guard's
 * list. See the commit that added this test for what it was.
 *
 * ── WHAT IS MEASURED, AND WHAT DELIBERATELY IS NOT ──
 *
 *   page overflow   `documentElement.scrollWidth > clientWidth + 1`, the same
 *                   reading the table guard takes. An INTENTIONAL internal
 *                   scroller — a `.table-scroll`, a zoomed canvas in a
 *                   min-width-0 column — does not inflate the document's
 *                   scroll width; that is what the wrapper is for. So this
 *                   reads the page and cannot be tripped by a panel that
 *                   scrolls on purpose.
 *   critical UI     a SHORT list per surface of the things a person came for:
 *                   the canvas, the library, the primary action. Present with
 *                   a size, and inside the viewport HORIZONTALLY. Vertical
 *                   position is not asserted: a page scrolls down by design.
 *   the shell       the navigation landmark is present with a size at every
 *                   width — as a rail or as the stacked strip, both are fine;
 *                   absent is not.
 *
 * Not measured: pixels, screenshots, aesthetics. A screenshot is taken on
 * failure by the project config and is a diagnostic, never the assertion.
 *
 * ── ONE SEED, MANY READERS ──
 *
 * The expensive fixture — an organisation, a parsed script, a specification,
 * a costume with a saved embroidery design — is built ONCE in `beforeAll` and
 * never written to again. Every surface test then opens its own page against
 * it and only reads. That is what keeps the tests independent of each other
 * without paying for eleven script parses: the seed is fixture data, not state
 * one test left for the next.
 *
 * Each width is a fresh navigation, not a resize of the previous one. A
 * person arriving at 768 gets the 768 layout from first paint; resizing a
 * loaded page tests reflow instead, which is a different (and also real)
 * question this test does not claim to answer.
 *
 * `beforeAll` builds its own browser context because the seed needs a page —
 * the parse goes through the real upload — and `beforeAll` does not receive
 * one. Standard Playwright; the first use of it in this suite, and said so.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

import {
  expectBreakdown, fixturePath, seedOrg, setRates, useSession, type Seeded,
} from './fixtures';

const WIDTHS = [1440, 1280, 1024, 900, 768] as const;
/** The suite's height for width sweeps — `setViewportSize({ width, height: 900 })`
 * is the established form. */
const HEIGHT = 900;

interface Critical {
  /** A `data-testid`. Stable, and already what the product's own tests read. */
  id: string;
  /** What a person would call it, for the failure message. */
  label: string;
}

interface Surface {
  name: string;
  path: () => string;
  /** Readiness beyond the first critical element becoming visible, where a
   * surface has a signal of its own worth waiting on. */
  ready?: (page: Page) => Promise<void>;
  critical: readonly Critical[];
  /**
   * Put the surface into its WORKING state — a tab opened, a costume chosen —
   * after which `populated` is asserted too. Only where the resting state and
   * the working state are genuinely different layouts.
   */
  populate?: (page: Page) => Promise<void>;
  populated?: readonly Critical[];
  /** A PRINTED DOCUMENT: deliberately without the app shell, like the sheets
   * under /print. The width guard still holds — nothing sideways, everything
   * critical inside the viewport — but there is no navigation to assert. */
  document?: true;
}

/* ── the seed ─────────────────────────────────────────────────────────────── */

let seeded: Seeded;
let specId = '';
let characterId = '';
let costumeId = '';

/** A flat three-colour mark — the same artwork the embroidery suite draws, so
 * this file invents nothing about what a design looks like. */
async function crestBytes(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d');
    if (g === null) return '';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 320, 320);
    g.fillStyle = '#1d3f7a';
    g.beginPath();
    g.arc(160, 160, 118, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d8b13a';
    g.fillRect(64, 142, 192, 38);
    return c.toDataURL('image/png').split(',')[1] ?? '';
  });
  return Buffer.from(base64, 'base64');
}

async function buildSeed(browser: Browser): Promise<void> {
  seeded = await seedOrg('responsive');
  /* Rates, so the costume workspace renders its budget table rather than the
     "no rate card" state — the populated layout is the one with the wide
     table in it, which is the one worth measuring. */
  await setRates(seeded.orgId, seeded.projectId, seeded.userId);

  const context = await browser.newContext({ viewport: { width: 1440, height: HEIGHT } });
  await useSession(context, seeded);
  const page = await context.newPage();
  try {
    /* A REAL PARSE, through the real upload. Every parse-derived surface —
       scenes, cast, characters, costumes, summary, history — reads from what
       this leaves in the database. */
    await page.goto('/scene');
    await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
    await expectBreakdown(page);

    /* A specification, so the Body Designer has a body to open. */
    const spec = await page.evaluate(async () => {
      const r = await fetch('/api/measurement-specs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Responsive body', sizeLabels: ['S', 'M', 'L'], baseSizeLabel: 'M' }),
      });
      return ((await r.json()) as { id?: string }).id ?? '';
    });
    expect(spec, 'the seed could not create a specification').not.toBe('');
    specId = spec;

    /* A costume on a PARSED character, with a saved design on it, so the
       studio can be opened in its working state — canvas, garment, threads,
       preview — from persisted data alone. */
    const cast = await page.evaluate(async () => {
      const r = await fetch('/api/characters');
      const body = await r.json() as { characters?: { id: string }[] } | { id: string }[];
      const list = Array.isArray(body) ? body : body.characters ?? [];
      return list[0]?.id ?? '';
    });
    expect(cast, 'the parse produced no character to hang a costume on').not.toBe('');
    characterId = cast;
    const costume = await page.evaluate(async (cid) => {
      const r = await fetch(`/api/characters/${cid}/costumes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Responsive jacket' }),
      });
      return ((await r.json()) as { id?: string }).id ?? '';
    }, characterId);
    expect(costume, 'the seed could not create a costume').not.toBe('');
    costumeId = costume;

    await page.goto('/embroidery');
    await expect(page.getByTestId('embroidery-studio')).toBeVisible();
    await page.getByTestId('emb-file').setInputFiles({
      name: 'crest.png', mimeType: 'image/png', buffer: await crestBytes(page),
    });
    await expect(page.getByTestId('emb-canvas')).toBeVisible();
    await page.getByTestId('emb-garment-jacket').click();
    await page.getByTestId('emb-placement-left-chest').click();
    await page.getByTestId('emb-character').selectOption(characterId);
    await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
    await page.getByTestId('emb-save').click();
    await expect(page.getByTestId('emb-save-note')).toContainText('Saved', { timeout: 30_000 });
  } finally {
    await context.close();
  }
}

/* ── the surfaces ─────────────────────────────────────────────────────────── */

const SURFACES: readonly Surface[] = [
  {
    name: 'Scene Studio',
    path: () => '/scene',
    ready: async (page) => {
      await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
    },
    critical: [
      { id: 'scene-count', label: 'the scene count' },
      { id: 'scene-card', label: 'a scene card' },
      // Sir's order (10 December): the model step in the head, the selected scene, its budget and checks.
      { id: 'analyze-bar', label: 'the model step' },
      { id: 'scene-workspace', label: 'the selected scene' },
      { id: 'sstudio-budget', label: 'the budget overview' },
      { id: 'scene-checks', label: 'the checks' },
    ],
  },
  {
    name: 'Characters',
    path: () => '/characters',
    // The teacher's Characters list (2 December 2026): his cards and his count line.
    critical: [
      { id: 'pc-characters', label: 'the roster' },
      { id: 'pc-character', label: 'a character card' },
      { id: 'pc-characters-count', label: 'the character count' },
    ],
  },
  {
    name: 'Cast & Mood',
    path: () => '/cast',
    critical: [
      { id: 'cast-page', label: 'the cast page' },
      { id: 'cast-table', label: 'the cast table' },
    ],
  },
  {
    name: 'Summary',
    path: () => '/summary',
    critical: [{ id: 'summary', label: 'the summary' }],
  },
  {
    name: 'Costume Workspace',
    path: () => '/costume',
    critical: [
      { id: 'costume-workspace', label: 'the costume workspace' },
      { id: 'budget-table', label: 'the budget table' },
    ],
  },
  {
    name: 'Revision History',
    path: () => '/history',
    critical: [{ id: 'history', label: 'the history' }],
  },
  {
    name: 'Projects',
    path: () => '/projects',
    critical: [{ id: 'project-cards', label: 'the project cards' }],
  },
  {
    /* With a parsed cast the page is a CARD per character, an unmeasured one
       saying so — "0 of N measured" — not the empty panel, which is for a
       production with no cast at all. The table is one toggle away and sits
       in its own `.table-wrap` scroller, which the page-level reading
       correctly leaves alone. */
    name: 'Measurements',
    path: () => '/measurements',
    critical: [
      { id: 'sizes-cards', label: 'the character cards' },
      { id: 'measured-count', label: 'the measured count' },
    ],
  },
  {
    name: 'Specifications',
    path: () => '/measurements/specs',
    critical: [
      { id: 'spec-list', label: 'the specification list' },
      { id: 'new-spec', label: 'the new-specification action' },
    ],
  },
  {
    name: 'Body Designer',
    path: () => `/measurements/specs/${specId}`,
    critical: [{ id: 'actor-mode-points', label: 'the Body tab' }],
    populate: async (page) => {
      await page.getByTestId('actor-mode-points').click();
      await expect(page.getByTestId('body-point-canvas')).toBeVisible();
    },
    populated: [
      { id: 'body-point-canvas', label: 'the body canvas' },
      { id: 'body-point-frame', label: 'the body frame' },
      { id: 'body-point-tool-custom', label: 'the Custom Points tool' },
      { id: 'body-point-reset', label: 'Reset landmarks' },
      { id: 'body-point-save', label: 'the landmark save state' },
    ],
  },
  {
    name: 'Embroidery Studio',
    path: () => '/embroidery',
    critical: [
      { id: 'embroidery-studio', label: 'the studio' },
      { id: 'emb-garments', label: 'the garment library' },
      { id: 'emb-dropzone', label: 'the artwork dropzone' },
      { id: 'emb-save', label: 'Save design' },
    ],
    /* The working state is a different layout from the resting one: a canvas
       in the centre column, a garment preview, threads in the refine rail.
       Reached from PERSISTED data — choosing the costume restores its design —
       not from an upload made mid-test. */
    populate: async (page) => {
      await page.getByTestId('emb-character').selectOption(characterId);
      await expect.poll(async () => page.getByTestId('emb-costume').inputValue()).toBe(costumeId);
      await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    },
    populated: [
      { id: 'emb-canvas', label: 'the design canvas' },
      { id: 'emb-threads', label: 'the thread palette' },
      { id: 'emb-placement-left-chest', label: 'the Left chest placement' },
      { id: 'emb-export', label: 'Export' },
    ],
  },
  {
    /* The studio as a link opens it: already on a costume, its design and
       artwork restored — the working layout reached with no click. */
    name: 'Embroidery Studio (opened by a link)',
    path: () => `/embroidery?character=${characterId}&costume=${costumeId}`,
    ready: async (page) => {
      await expect(page.getByTestId('emb-canvas')).toBeVisible({ timeout: 20_000 });
    },
    critical: [
      { id: 'embroidery-studio', label: 'the studio' },
      { id: 'emb-canvas', label: 'the design canvas' },
      { id: 'emb-threads', label: 'the thread palette' },
      { id: 'emb-save', label: 'Save design' },
    ],
  },
  {
    name: 'Costume Sheet',
    path: () => `/characters/${characterId}/costumes/${costumeId}/sheet`,
    document: true,
    /* The composed state, not the loading note: the picture of the garment
       with the design on it is what must fit. */
    ready: async (page) => {
      await expect(page.getByTestId('sheet-composition'))
        .toHaveAttribute('data-status', 'drawn', { timeout: 30_000 });
    },
    critical: [
      { id: 'costume-sheet', label: 'the costume sheet' },
      { id: 'sheet-workflow', label: 'the production status' },
      { id: 'sheet-embroidery', label: 'the embroidery block' },
      { id: 'sheet-composition', label: 'the design on the garment' },
      { id: 'sheet-artwork', label: 'the artwork' },
      { id: 'print-now', label: 'the print action' },
    ],
  },
];

/* ── the measurements ─────────────────────────────────────────────────────── */

interface Overflow { scrollWidth: number; clientWidth: number }

async function pageOverflow(page: Page): Promise<Overflow> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

interface Frame {
  x: number;
  width: number;
  /** The element's own box, or its scroller's — see below. */
  via: 'itself' | 'its scroller';
}

/**
 * THE BOX A PERSON SEES, which is not always the element's own.
 *
 * A table inside `.table-wrap` is wider than the viewport BY DESIGN — that is
 * what the wrapper is for, and `no-page-scrolls-sideways.spec.ts` exists to
 * insist on it. Measuring the table itself against the viewport flagged the
 * sizes table at 900px as "running off the right" when the page did not move
 * an inch: the table scrolled inside its wrapper, exactly as intended. The
 * first cut of this test did that, and it was the confusion the brief warned
 * against.
 *
 * So when an element has an ancestor that scrolls horizontally on purpose, it
 * is the ANCESTOR that must sit inside the viewport — what is inside it may be
 * as wide as it likes. The walk is the same one the table guard makes.
 */
async function visibleFrame(page: Page, id: string): Promise<Frame | null> {
  return page.evaluate((testId) => {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    if (!(el instanceof HTMLElement)) return null;
    for (let a = el.parentElement; a !== null && a !== document.body; a = a.parentElement) {
      const ox = getComputedStyle(a).overflowX;
      if (ox === 'auto' || ox === 'scroll') {
        const r = a.getBoundingClientRect();
        return { x: r.x, width: r.width, via: 'its scroller' as const };
      }
    }
    const r = el.getBoundingClientRect();
    return { x: r.x, width: r.width, via: 'itself' as const };
  }, id);
}

/**
 * Present, sized, and inside the viewport across. Returns the number of
 * assertions made, so the caller can prove it was not zero.
 */
async function assertInFrame(
  page: Page, where: string, width: number, items: readonly Critical[],
): Promise<number> {
  let made = 0;
  for (const item of items) {
    const locator = page.getByTestId(item.id).first();
    await expect(locator, `${where} @${String(width)}: ${item.label} is not on the page`)
      .toBeVisible({ timeout: 15_000 });
    const own = await locator.boundingBox();
    expect(own, `${where} @${String(width)}: ${item.label} has no box`).not.toBeNull();
    if (own === null) continue;
    expect(own.width > 0 && own.height > 0, `${where} @${String(width)}: ${item.label} has no size`)
      .toBe(true);

    const frame = await visibleFrame(page, item.id);
    expect(frame, `${where} @${String(width)}: ${item.label} could not be framed`).not.toBeNull();
    if (frame === null) continue;
    const what = frame.via === 'itself' ? item.label : `${item.label} (${frame.via})`;
    expect(
      frame.x,
      `${where} @${String(width)}: ${what} starts off the LEFT of the viewport (x=${String(Math.round(frame.x))})`,
    ).toBeGreaterThanOrEqual(-1);
    expect(
      frame.x + frame.width,
      `${where} @${String(width)}: ${what} runs off the RIGHT of the viewport `
      + `(ends at ${String(Math.round(frame.x + frame.width))} of ${String(width)})`,
    ).toBeLessThanOrEqual(width + 1);
    made += 1;
  }
  return made;
}

async function assertShell(page: Page, where: string, width: number): Promise<void> {
  const nav = page.getByRole('complementary', { name: 'Sections' });
  await expect(nav, `${where} @${String(width)}: the navigation landmark is missing`).toBeVisible();
  const box = await nav.boundingBox();
  expect(box !== null && box.width > 0 && box.height > 0,
    `${where} @${String(width)}: the navigation has no size`).toBe(true);
  /* The rail must not itself be the thing that is too wide — the exact
     regression the stylesheet records. */
  expect(
    (box?.x ?? 0) + (box?.width ?? 0),
    `${where} @${String(width)}: the navigation is wider than the viewport`,
  ).toBeLessThanOrEqual(width + 1);
}

test.describe('every built surface holds at every supported width', () => {
  test.beforeAll(async ({ browser }) => { await buildSeed(browser); });

  for (const surface of SURFACES) {
    test(`${surface.name} at ${WIDTHS.join(' / ')}`, async ({ page, context }) => {
      test.setTimeout(180_000);
      await useSession(context, seeded);
      let assertions = 0;

      for (const width of WIDTHS) {
        const where = surface.name;
        await page.setViewportSize({ width, height: HEIGHT });
        await page.goto(surface.path());
        if (surface.ready !== undefined) await surface.ready(page);

        assertions += await assertInFrame(page, where, width, surface.critical);
        if (surface.document !== true) await assertShell(page, where, width);

        const rest = await pageOverflow(page);
        expect(
          rest.scrollWidth <= rest.clientWidth + 1,
          `${where} @${String(width)}: the page scrolls sideways `
          + `(${String(rest.scrollWidth)} > ${String(rest.clientWidth)}). Something is wider than the viewport.`,
        ).toBe(true);

        if (surface.populate !== undefined && surface.populated !== undefined) {
          await surface.populate(page);
          assertions += await assertInFrame(page, `${where} (working)`, width, surface.populated);
          const working = await pageOverflow(page);
          expect(
            working.scrollWidth <= working.clientWidth + 1,
            `${where} (working) @${String(width)}: the page scrolls sideways `
            + `(${String(working.scrollWidth)} > ${String(working.clientWidth)}).`,
          ).toBe(true);
        }
      }

      /* NON-VACUITY. A loop that skipped a width or an element would have
         asserted less than this and stayed green. The expected count is
         computed from the same tables the loop walked. */
      const expected = WIDTHS.length * (surface.critical.length + (surface.populated?.length ?? 0));
      expect(assertions, `${surface.name}: fewer checks ran than the surface defines`)
        .toBe(expected);
    });
  }
});
