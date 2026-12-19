/**
 * A SAMPLE PICTURE THAT SAYS SO IN ITS OWN PIXELS.
 *
 * The fake image provider exists to drive the plumbing — a click, a receipt,
 * a stored file, a picture on the board — without a key and without spend.
 * Its old pictures were flat squares of colour, and a flat square on a mood
 * board looks like a broken picture or, worse, like a colour somebody chose.
 * This one is banded, takes its colour from the prompt's digest (so two
 * prompts give two pictures and the same prompt gives the same bytes), and
 * carries the word SAMPLE across its middle on a plain panel, so a screenshot
 * of it can never be mistaken for something an image service drew.
 *
 * Zero dependencies: the letters are a 5 × 7 table for the six letters the
 * word needs, scaled up, and the PNG is written by `png.ts`.
 */
import { createHash } from 'node:crypto';

import { writePng } from './png.js';

/** The six letters SAMPLE needs, 5 wide and 7 high; '#' is ink. */
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  S: ['.###.', '#...#', '#....', '.###.', '....#', '#...#', '.###.'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
};

export const SAMPLE_WORD = 'SAMPLE';

const INK: readonly [number, number, number] = [17, 17, 17];
const PANEL: readonly [number, number, number] = [255, 255, 255];

/** Where the word sits on a picture of `px`: the cell size, the panel and the first letter's corner. */
export function sampleLayout(px: number): { cell: number; panel: { x0: number; y0: number; x1: number; y1: number }; x: number; y: number } {
  // 6 letters × 5 cells + 5 gaps = 35 cells across, on about 80% of the width.
  const cell = Math.max(1, Math.floor((px * 0.8) / 35));
  const width = 35 * cell;
  const height = 7 * cell;
  const x = Math.floor((px - width) / 2);
  const y = Math.floor((px - height) / 2);
  const pad = 2 * cell;
  return { cell, panel: { x0: x - pad, y0: y - pad, x1: x + width + pad, y1: y + height + pad }, x, y };
}

/** Whether a pixel is ink in the word, by the glyph table — the test reads the decoded picture against this. */
export function isSampleInk(px: number, x: number, y: number): boolean {
  const { cell, x: left, y: top } = sampleLayout(px);
  const cx = Math.floor((x - left) / cell);
  const cy = Math.floor((y - top) / cell);
  if (x < left || y < top || cy < 0 || cy >= 7 || cx < 0 || cx >= 35) return false;
  const letter = Math.floor(cx / 6);
  const col = cx % 6;
  if (col === 5) return false; // the gap between letters
  const glyph = GLYPHS[SAMPLE_WORD[letter] ?? ''];
  return glyph?.[cy]?.[col] === '#';
}

/** The base colour for a prompt: the digest's first three bytes, lifted so the bands stay mid-toned. */
export function sampleColour(prompt: string): [number, number, number] {
  const d = createHash('sha256').update(prompt).digest();
  const lift = (b: number | undefined): number => 64 + Math.floor((b ?? 0) * 0.6);
  return [lift(d[0]), lift(d[1]), lift(d[2])];
}

/**
 * A `px` × `px` PNG for `prompt`: diagonal bands of the prompt's colour and a
 * darker shade of it, with SAMPLE in dark ink on a plain panel across the
 * middle. Deterministic: the same prompt and size give the same bytes.
 */
export function samplePng(prompt: string, px = 1024): Uint8Array {
  const [r, g, b] = sampleColour(prompt);
  const dark: [number, number, number] = [Math.floor(r * 0.78), Math.floor(g * 0.78), Math.floor(b * 0.78)];
  const band = Math.max(8, Math.floor(px / 16));
  const { panel } = sampleLayout(px);
  const data = new Uint8Array(px * px * 4);
  for (let y = 0; y < px; y += 1) {
    for (let x = 0; x < px; x += 1) {
      const at = (y * px + x) * 4;
      let c: readonly [number, number, number];
      if (x >= panel.x0 && x < panel.x1 && y >= panel.y0 && y < panel.y1) c = isSampleInk(px, x, y) ? INK : PANEL;
      else c = Math.floor((x + y) / band) % 2 === 0 ? [r, g, b] : dark;
      data[at] = c[0]; data[at + 1] = c[1]; data[at + 2] = c[2]; data[at + 3] = 255;
    }
  }
  return writePng({ width: px, height: px, data });
}
