/**
 * The frame's chips put small white text (10.5px and 11.5px, never "large")
 * over sir's bands, and two of those bands are pale. No axe scan reads /scene
 * (tests/accessibility.spec.ts lists the pages it scans), so the ratios are
 * computed here from the stylesheet itself: change a band or a chip so a pair
 * drops below WCAG AA 4.5:1 and this fails, naming the pair.
 *
 * Translucent backgrounds are composited over BOTH ends of each band's
 * gradient, as a browser composites them in sRGB, and the lower ratio counts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { FrameTone } from '../lib/scene-frame';
import { contrastRatio } from '../lib/style-pairing';
import { LAYOUT } from '../lib/tokens';

const APP = (file: string): string => readFileSync(fileURLToPath(new URL(`../app/${file}`, import.meta.url)), 'utf8');
const SHEET = APP('studio-ss-app.css');
/** Sir's variables (--ss-ink, --ss-ok, --ss-rd …), copied unchanged from his file. */
const VARS = new Map([...APP('studio-ss.css').matchAll(/(--ss-[\w-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]] as const));

/** Every declaration block of the sheet, filed under each selector of its list. */
function readRules(sheet: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const chunk of sheet.replace(/\/\*[\s\S]*?\*\//g, '').split('}')) {
    const open = chunk.lastIndexOf('{');
    if (open < 0) continue;
    const head = chunk.slice(0, open).split('{').pop() ?? '';
    for (const selector of head.split(',')) {
      const key = selector.trim().replace(/\s+/g, ' ');
      if (key !== '') out.set(key, [...(out.get(key) ?? []), chunk.slice(open + 1)]);
    }
  }
  return out;
}
const RULES = readRules(SHEET);

/** Every value the sheet declares for `prop` under exactly this selector. */
function declared(selector: string, prop: string): string[] {
  const pattern = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'g');
  return (RULES.get(selector) ?? []).flatMap((body) => [...body.matchAll(pattern)].map((m) => (m[1] ?? '').trim()));
}

type Rgba = readonly [number, number, number, number];

function colour(value: string): Rgba {
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref !== null) {
    const hex = VARS.get(ref[1] ?? '');
    if (hex === undefined) throw new Error(`${value} is not one of sir's variables`);
    return colour(hex);
  }
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (long !== null) return [parseInt(long[1] ?? '', 16), parseInt(long[2] ?? '', 16), parseInt(long[3] ?? '', 16), 1];
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short !== null) return [parseInt((short[1] ?? '').repeat(2), 16), parseInt((short[2] ?? '').repeat(2), 16), parseInt((short[3] ?? '').repeat(2), 16), 1];
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/i.exec(value);
  if (rgba !== null) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
  throw new Error(`a colour this test cannot read: "${value}" — teach colour() the form before trusting a pass`);
}

/** `top` laid over an opaque `under`, per channel in sRGB, rounded as an 8-bit buffer holds it. */
function over(top: Rgba, under: Rgba): Rgba {
  const mix = (i: 0 | 1 | 2): number => Math.round(top[3] * top[i] + (1 - top[3]) * under[i]);
  return [mix(0), mix(1), mix(2), 1];
}
const hex = ([r, g, b]: Rgba): string => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
const WHITE: Rgba = [255, 255, 255, 1];
const AA = 4.5;

const TRANSPARENT: Rgba = [0, 0, 0, 0];

/**
 * The background this sheet gives a selector. None declared means the band
 * shows through (the global rules give these classes no background of their
 * own over a band); a selector with no rule at all was renamed, and fails.
 */
function backgroundOf(selector: string): Rgba {
  if (!RULES.has(selector)) throw new Error(`${selector}: no rule in studio-ss-app.css — renamed? Update this test with it.`);
  const values = declared(selector, 'background');
  if (values.length > 1) throw new Error(`${selector}: ${values.length} backgrounds declared; this test reads one`);
  return values.length === 0 ? TRANSPARENT : colour(values[0] ?? '');
}

/** Both ends of a band's gradient. */
function bandEnds(selector: string): Rgba[] {
  const values = declared(selector, 'background');
  const ends = values.flatMap((v) => v.match(/#[0-9a-f]{6}\b/gi) ?? []).map(colour);
  if (ends.length !== 2) throw new Error(`${selector}: expected a two-colour gradient, read ${ends.length} colours`);
  return ends;
}

/** The four tones the frame model can emit; 'unknown' is the base rule with no data-tone override. */
const TONES: readonly FrameTone[] = ['day', 'night', 'dusk', 'unknown'];
const FRAME_BAND = (tone: FrameTone): string =>
  tone === 'unknown' ? '.ss-scene .scene-frame__pic' : `.ss-scene .scene-card[data-tone="${tone}"] .scene-frame__pic`;
const PLATE_BAND = (tone: FrameTone): string =>
  tone === 'unknown' ? '.ss-scene .panel-scene__plate' : `.ss-scene .panel-scene__plate[data-tone="${tone}"]`;

/** [what, where it sits, its own background selector, its text colour]. */
type Pair = readonly [string, 'frame' | 'plate', string, Rgba];
const OK = colour('var(--ss-ok)');
const PAIRS: readonly Pair[] = [
  ['the INT · DAY chip', 'frame', '.ss-scene .scene-frame__chip', WHITE],
  ['the ADDED chip', 'frame', '.ss-scene .scene-frame__pic .scene-card__added', WHITE],
  ['the kind chip', 'frame', '.ss-scene .scene-frame__pic .scene-card__kind', WHITE],
  ['the approved chip', 'frame', '.ss-scene .scene-frame__pic .scene-card__approved', OK],
  ['the revision mark', 'frame', '.ss-scene .scene-frame__pic .scene-card__revision', WHITE],
  ['the "+N" circle', 'frame', '.ss-scene .scene-frame__av.is-more', WHITE],
  ['the plate chip', 'plate', '.ss-scene .panel-scene__plate-chip', WHITE],
  ['the plate ADDED chip', 'plate', '.ss-scene .panel-scene__plate-chip.is-added', WHITE],
  ['the plate approved chip', 'plate', '.ss-scene .panel-scene__plate-chip.is-approved', OK],
];

describe('the frame keeps its small text readable on every band', () => {
  it('reads all four tones of both surfaces from the sheet', () => {
    // Non-vacuity: a selector renamed in the sheet must fail here, not shrink what the next test checks.
    for (const tone of TONES) {
      expect(bandEnds(FRAME_BAND(tone)), FRAME_BAND(tone)).toHaveLength(2);
      expect(bandEnds(PLATE_BAND(tone)), PLATE_BAND(tone)).toHaveLength(2);
    }
  });

  it('every chip clears 4.5:1 over both ends of every band', () => {
    const failures: string[] = [];
    let checked = 0;
    for (const [what, surface, selector, text] of PAIRS) {
      const chip = backgroundOf(selector);
      for (const tone of TONES) {
        for (const end of bandEnds(surface === 'frame' ? FRAME_BAND(tone) : PLATE_BAND(tone))) {
          const ground = over(chip, end);
          const ratio = contrastRatio(hex(over(text, ground)), hex(ground));
          checked += 1;
          if (ratio < AA) failures.push(`${what} on the ${tone} band (${hex(end)}): ${ratio.toFixed(2)}:1`);
        }
      }
    }
    expect(checked).toBe(PAIRS.length * TONES.length * 2);
    expect(failures).toEqual([]);
  });

  it('the "carried from the previous scene" arrow inside the chip is not dimmed below 4.5:1', () => {
    const opacity = declared('.ss-scene .scene-frame__pic .scene-card__inherited', 'opacity').map(Number);
    const alpha = opacity.length === 0 ? 1 : Math.min(...opacity);
    const failures: string[] = [];
    for (const tone of TONES) {
      for (const end of bandEnds(FRAME_BAND(tone))) {
        const ground = over(backgroundOf('.ss-scene .scene-frame__chip'), end);
        const ratio = contrastRatio(hex(over([255, 255, 255, alpha], ground)), hex(ground));
        if (ratio < AA) failures.push(`on the ${tone} band (${hex(end)}): ${ratio.toFixed(2)}:1`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('text set straight on sir\'s page gradient clears 4.5:1 at every stop of it', () => {
    const root = /\.ss-root\{[^}]*?background:linear-gradient\(([^)]*)\)/.exec(APP('studio-ss.css'))?.[1] ?? '';
    const stops = (root.match(/#[0-9a-f]{6}\b/gi) ?? []).map(colour);
    // Non-vacuity: his gradient has three stops; none read is a broken reading, not a pass.
    expect(stops).toHaveLength(3);
    const ON_PAGE = [
      '.ss-scene .ss-find-label', '.ss-scene .ss-find-result', '.ss-scene .ss-about-title', '.ss-scene .sheet-bar__gap-hint',
    ];
    const failures: string[] = [];
    for (const selector of ON_PAGE) {
      const values = declared(selector, 'color');
      if (values.length !== 1) throw new Error(`${selector}: expected one colour, read ${values.length}`);
      const text = colour(values[0] ?? '');
      for (const stop of stops) {
        const ratio = contrastRatio(hex(text), hex(stop));
        if (ratio < AA) failures.push(`${selector} on ${hex(stop)}: ${ratio.toFixed(2)}:1`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('every cast circle carries its white initials at 4.5:1 or better', () => {
    const circles = ['.ss-scene .scene-frame__av', ...Array.from({ length: 8 }, (_, i) => `.ss-scene .scene-frame__av.is-t${i}`)];
    const failures = circles
      .map((selector) => [selector, contrastRatio('#ffffff', hex(backgroundOf(selector)))] as const)
      .filter(([, ratio]) => ratio < AA)
      .map(([selector, ratio]) => `${selector}: ${ratio.toFixed(2)}:1`);
    expect(failures).toEqual([]);
  });
});

/* ── the contact sheet on paper (components/SceneContactSheet.tsx) ────────── */

/** One length in px, from "12px" or "6mm". Anything else is a form to teach this test first. */
function px(value: string): number {
  const m = /^(-?[\d.]+)(px|mm)$/.exec(value.trim());
  if (m === null) {
    if (value.trim() === '0') return 0;
    throw new Error(`a length this test cannot read: "${value}"`);
  }
  return m[2] === 'mm' ? (Number(m[1]) * 96) / 25.4 : Number(m[1]);
}
/** A padding or margin shorthand, as [top, right, bottom, left]. */
function sides(value: string): [number, number, number, number] {
  const v = value.trim().split(/\s+/).map(px);
  const [t = 0, r = t, b = t, l = r] = v;
  return [t, r, b, l];
}
/** The one value a selector declares for a property; none, or two that differ, fails. */
function only(selector: string, prop: string, sheet: Map<string, string[]> = RULES): string {
  const pattern = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'g');
  const values = [...new Set((sheet.get(selector) ?? []).flatMap((body) => [...body.matchAll(pattern)].map((m) => (m[1] ?? '').trim())))];
  if (values.length !== 1) throw new Error(`${selector} { ${prop} } has ${values.length} values (${values.join(' | ')}) — renamed or doubled?`);
  return values[0] ?? '';
}
/** The text of the block that opens at the first `{` after `from`, braces matched. */
function blockFrom(sheet: string, from: number): string {
  const open = sheet.indexOf('{', from);
  let depth = 0;
  for (let i = open; i < sheet.length; i += 1) {
    if (sheet[i] === '{') depth += 1;
    else if (sheet[i] === '}') { depth -= 1; if (depth === 0) return sheet.slice(open + 1, i); }
  }
  throw new Error('an unclosed block');
}
/** A4 in millimetres, landscape: sir's paper. */
const A4_LANDSCAPE = { width: 297, height: 210 } as const;

describe('the contact sheet prints every frame whole, and two rows to a page', () => {
  const GLOBALS = readRules(APP('globals.css'));
  const cell = {
    width: px(only('.strip-print__cell', 'width')),
    height: px(only('.strip-print__cell', 'height')),
    margin: sides(only('.strip-print__cell', 'margin')),
  };
  /** The page's content box, in px, for a margin in mm. */
  const content = (marginMm: number) => ({
    width: ((A4_LANDSCAPE.width - 2 * marginMm) * 96) / 25.4,
    height: ((A4_LANDSCAPE.height - 2 * marginMm) * 96) / 25.4,
  });
  const rows = (height: number): number => Math.floor(height / (cell.height + cell.margin[0] + cell.margin[2]));
  const perRow = (width: number): number => Math.floor(width / (cell.width + cell.margin[1] + cell.margin[3]));

  it('draws each frame at the strip\'s own width, as one block a page cannot split', () => {
    expect(cell.width).toBe(LAYOUT.cardWidth);
    expect(only('.strip-print__cell', 'display')).toBe('inline-block');
    expect(only('.strip-print__cell', 'vertical-align')).toBe('top');
  });

  it('is hidden on screen, and keeps its colours on paper — white chips on white paper otherwise', () => {
    const at = SHEET.indexOf('.ss-root.strip-print');
    expect(at, 'the print rule is in the sheet').toBeGreaterThan(0);
    const media = SHEET.lastIndexOf('@media print', at);
    expect(media, 'the print rule is inside @media print').toBeGreaterThan(0);
    const print = blockFrom(SHEET, media);
    expect(print).toContain('.ss-root.strip-print');
    expect(print).toMatch(/[^-]print-color-adjust:\s*exact/);
    expect(print).toMatch(/body:has\(> \.strip-print\) > :not\(\.strip-print\) \{ display: none !important; \}/);
    const screen = SHEET.slice(0, media) + SHEET.slice(media + print.length);
    expect(screen).toMatch(/(^|\n)\.strip-print \{ display: none; \}/);
  });

  it('fits five frames to a row and two rows to a page on its own A4 landscape page', () => {
    const page = only('@page scenesheet', 'size');
    expect(page).toBe('A4 landscape');
    const box = content(px(only('@page scenesheet', 'margin')) * (25.4 / 96));
    expect(perRow(box.width), `${box.width.toFixed(0)}px wide holds ${perRow(box.width)} frames`).toBeGreaterThanOrEqual(5);
    expect(rows(box.height), `${box.height.toFixed(0)}px tall holds ${rows(box.height)} rows`).toBeGreaterThanOrEqual(2);
  });

  it('still fits two rows where a browser ignores that page and prints at the app\'s own margin', () => {
    const fallback = GLOBALS.get('@page');
    expect(fallback, 'globals.css still sets a page for every print').toBeDefined();
    const box = content(px(only('@page', 'margin', GLOBALS)) * (25.4 / 96));
    expect(rows(box.height), `${box.height.toFixed(0)}px tall holds ${rows(box.height)} rows`).toBeGreaterThanOrEqual(2);
    expect(perRow(box.width)).toBeGreaterThanOrEqual(4);
  });

  it('gives a caption on paper the room the strip gives it, less the buttons paper has no use for', () => {
    // On screen: the strip's slot, less the frame's padding, the band and the row of buttons.
    const slot = /^calc\(100% - (\d+)px\)$/.exec(only('.ss-scene .strip__slot', 'height'));
    expect(slot, 'the slot is the runway less its edges').not.toBeNull();
    const frame = px(only('.ss-scene .strip__runway', 'height')) - Number(slot?.[1] ?? Number.NaN);
    const band = px(only('.ss-scene .scene-frame__pic', 'height'));
    const pad = sides(only('.ss-scene .scene-card', 'padding'));
    const actions = sides(only('.ss-scene .scene-frame .scene-card__actions', 'padding'));
    const button = sides(only('.ss-scene .scene-frame .scene-card__action', 'padding'));
    const font = /(\d+(?:\.\d+)?)px\/(\d+(?:\.\d+)?)/.exec(only('.ss-scene .scene-frame .scene-card__action', 'font'));
    expect(font, 'the button\'s font says its size and line height').not.toBeNull();
    const buttonRow = actions[0] + actions[2] + button[0] + button[2] + Number(font?.[1] ?? Number.NaN) * Number(font?.[2] ?? Number.NaN);
    const onScreen = frame - pad[0] - pad[2] - band - buttonRow;
    // On paper: the cell, less the printed frame's padding and the band.
    const printed = sides(only('.strip-print .scene-card', 'padding'));
    const onPaper = cell.height - printed[0] - printed[2] - band;
    expect(Number.isFinite(onScreen), 'every screen length was read').toBe(true);
    expect(onPaper, `a printed caption gets ${onPaper}px, the screen's ${onScreen.toFixed(1)}px`).toBeGreaterThanOrEqual(onScreen);
  });
});
