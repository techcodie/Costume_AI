/**
 * SIR'S CARD FLOORS, KEPT EXACTLY (app/fashion-law-app.css over app/fashion-law.css).
 *
 * Our glue file lets his glossary and comparison grids shrink below their floor on a narrow phone, and nowhere
 * else: `minmax(min(<floor>, 100%), 1fr)`. That is only true while each floor matches the one his stylesheet ends
 * on. His file declares `.fl-gls` twice at the same specificity (300px, then 280px later on), so the later one is
 * his: reading the first would put a 300px floor in our override and drop a column at some widths his own file
 * draws with one more.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const HIS = readFileSync(path.join(APP, 'fashion-law.css'), 'utf8');
const OURS = readFileSync(path.join(APP, 'fashion-law-app.css'), 'utf8');

/** Every rule outside an at-rule, in order: `[selector, declarations]`. A block inside @media is not read. */
function topLevelRules(css: string): [string, string][] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: [string, string][] = [];
  let depth = 0;
  let head = '';
  let body = '';
  let atRule = false;
  for (const ch of text) {
    if (ch === '{') {
      if (depth === 0) atRule = head.trim().startsWith('@');
      else body += ch;
      depth += 1;
      continue;
    }
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        if (!atRule) out.push([head.trim(), body]);
        head = '';
        body = '';
        atRule = false;
      } else {
        body += ch;
      }
      continue;
    }
    if (depth === 0) head += ch;
    else body += ch;
  }
  return out;
}

/** The floor of the LAST `grid-template-columns: repeat(auto-fill, minmax(<floor>…, 1fr))` a selector gets. */
function lastFloor(css: string, selector: string, floorPattern: RegExp): string | null {
  let floor: string | null = null;
  for (const [sel, decls] of topLevelRules(css)) {
    if (!sel.split(',').map((s) => s.trim()).includes(selector)) continue;
    const columns = /grid-template-columns\s*:\s*([^;]+)/.exec(decls)?.[1];
    if (columns === undefined) continue;
    floor = floorPattern.exec(columns)?.[1] ?? floor;
  }
  return floor;
}

const HIS_FLOOR = /minmax\(\s*(\d+px)\s*,/;
const OUR_FLOOR = /minmax\(\s*min\(\s*(\d+px)\s*,\s*100%\s*\)\s*,/;

describe('the Fashion Law grids keep his floors', () => {
  it('reads his file the way the cascade does: the later of two equal rules wins', () => {
    // Non-vacuity: his file really does say 300px first and 280px later for the glossary.
    const all = topLevelRules(HIS).filter(([sel]) => sel === '.fl-gls').map(([, d]) => HIS_FLOOR.exec(d)?.[1]).filter((f) => f !== undefined);
    expect(all).toEqual(['300px', '280px']);
  });

  for (const cls of ['.fl-gls', '.fl-cmp']) {
    it(`${cls}: our phone-safe track has his floor exactly`, () => {
      const his = lastFloor(HIS, cls, HIS_FLOOR);
      const ours = lastFloor(OURS, `.fl-root ${cls}`, OUR_FLOOR);
      expect(his, `his ${cls} floor`).not.toBeNull();
      expect(ours, `our .fl-root ${cls} floor`).toBe(his);
    });
  }
});
