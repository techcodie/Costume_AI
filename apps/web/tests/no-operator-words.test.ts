/**
 * NO SCREEN TELLS A PERSON TO EDIT THE SERVER.
 *
 * Three screens said, to a costume designer, what only whoever runs the server
 * can do: "add OPENAI_API_KEY or IMAGE_API_KEY to .env and restart the API",
 * "add PINTEREST_APP_ID to .env and restart the API", "add a PEXELS_API_KEY to
 * .env". Each was found by hand, one at a time, after the screen was built.
 * The person reading it can do nothing with it; the platform console's
 * Connections and Health pages are where the operator learns what is missing.
 *
 * This reads every component and page and fails on any of those instructions
 * in what a screen renders. Comments are removed first: explaining a variable
 * to the next developer is fine; telling the person at the screen to edit it
 * is not. It proves it can see the old sentences by matching them first.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** An instruction to edit the server's configuration, as words on a screen. */
const OPERATOR = [
  /\bto \.env\b/,
  /restart the API/i,
  /\badd (?:an? )?[A-Z][A-Z0-9]*_(?:API_KEY|KEY|SECRET|TOKEN|APP_ID)\b/,
];

function sourcesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourcesUnder(full));
    else if (entry.name.endsWith('.tsx')) found.push(full);
  }
  return found;
}

/** Block comments, JSX comments and line comments removed; string contents kept. */
function withoutComments(source: string): string {
  return source
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
}

test('no component or page tells a person to edit the server', () => {
  // The guard can see what it guards against: the sentences that were on screen.
  const old = [
    'To set it up, add PINTEREST_APP_ID, PINTEREST_APP_SECRET to .env and restart the API.',
    'To set it up, add a PEXELS_API_KEY to .env and restart the API.',
    'add OPENAI_API_KEY or IMAGE_API_KEY to .env and restart the API',
  ];
  for (const sentence of old) expect(OPERATOR.some((re) => re.test(sentence)), sentence).toBe(true);

  const files = [...sourcesUnder(path.join(WEB, 'components')), ...sourcesUnder(path.join(WEB, 'app'))];
  expect(files.length, 'the walk read the components and pages').toBeGreaterThan(200);

  const offenders: string[] = [];
  for (const file of files) {
    const text = withoutComments(readFileSync(file, 'utf8'));
    for (const re of OPERATOR) {
      const m = re.exec(text);
      if (m !== null) offenders.push(`${path.relative(WEB, file)}: "${m[0]}"`);
    }
  }
  expect(offenders).toEqual([]);
});
