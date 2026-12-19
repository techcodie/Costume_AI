/**
 * THE SWEEP WAITS FOR EVERY "STILL FETCHING" PLACEHOLDER THE APP DRAWS (tests/no-break-verdict.ts BUSY_TEXT).
 *
 * The sweep measures a page once it has settled. A placeholder it does not recognise lets it measure the
 * placeholder instead of the list behind it, and whether a break is found then depends on how fast a fetch came
 * back. So every placeholder string in the app's own source is run through the rule here, and a new wording that
 * the rule would miss fails this test rather than a sweep, silently.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { isBusyText } from '../tests/no-break-verdict';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sources(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** "Loading…"/"Reading …" text in the source, as a page draws it: entities read, quotes and tags left out. */
function placeholders(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of [...sources(path.join(WEB, 'components')), ...sources(path.join(WEB, 'app'))]) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/[>'"`]((?:Loading|Reading)[^<>'"`{}\n]{0,120}?(?:…|\.\.\.|&hellip;))/g)) {
      const shown = (m[1] ?? '').replace(/&hellip;/g, '…').replace(/&rsquo;/g, '’');
      if (!found.has(shown)) found.set(shown, path.relative(WEB, file));
    }
  }
  return found;
}

describe('the sweep\'s still-fetching placeholder rule', () => {
  it('matches every placeholder the app\'s components and pages draw', () => {
    const all = placeholders();
    // Non-vacuity: the app has well over a hundred distinct wordings; finding a handful means the scan broke.
    expect(all.size).toBeGreaterThan(100);
    const missed = [...all].filter(([text]) => !isBusyText(text)).map(([text, file]) => `${text}  (${file})`);
    expect(missed, 'placeholders the sweep would measure as if they were the page').toEqual([]);
  });

  it('matches the two the review named, word for word', () => {
    expect(isBusyText('Reading your cast’s sizes…')).toBe(true);
    expect(isBusyText('Reading the groups…')).toBe(true);
    expect(isBusyText('  Loading\n the garment… ')).toBe(true);
  });

  it('leaves settled text alone', () => {
    for (const text of ['Loading bay 4', 'Reading list', 'Readings…', 'Read more…', 'Loaded 3 items', 'Nothing is loading…', '']) {
      expect(isBusyText(text), text).toBe(false);
    }
  });
});
