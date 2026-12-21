/**
 * The admin analytics heat map ("Who uses what") is readable at every depth: the figure on each cell passes 4.5:1
 * against the cell, for every share from 0 to 100%. His white figures failed on every cell they were drawn on.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { heatCell } from '../components/cms/pages/Analytics';

const CMS_CSS = readFileSync(join(__dirname, '../app/cms.css'), 'utf8');
const INK = /--cms-ink:(#[0-9a-f]{6})/i.exec(CMS_CSS)?.[1] ?? 'missing';

function channels(colour: string): [number, number, number] {
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(colour);
  if (rgb !== null) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour);
  if (hex !== null) return [parseInt(hex[1] ?? '', 16), parseInt(hex[2] ?? '', 16), parseInt(hex[3] ?? '', 16)];
  throw new Error(`not a colour this test reads: ${colour}`);
}

function luminance(colour: string): number {
  const lin = (c: number): number => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = channels(colour);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('the admin heat map', () => {
  it('reads his ink from his stylesheet', () => {
    expect(INK).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('every share from 0 to 100% has a figure at 4.5:1 or better on its cell', () => {
    const checked: string[] = [];
    for (let i = 0; i <= 100; i += 1) {
      const { background, color } = heatCell(i / 100);
      const ink = color === 'var(--cms-ink)' ? INK : color;
      const ratio = contrast(ink, background);
      checked.push(`${i}%`);
      expect(ratio, `${i}%: ${ink} on ${background} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
    expect(checked).toHaveLength(101);
  });

  it('still deepens with the share, so the map still reads as a map', () => {
    expect(luminance(heatCell(1).background)).toBeLessThan(luminance(heatCell(0.5).background));
    expect(luminance(heatCell(0.5).background)).toBeLessThan(luminance(heatCell(0).background));
  });
});
