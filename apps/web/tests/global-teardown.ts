/**
 * THE API'S LOG, SWEPT FOR SECRETS ONCE THE SUITE HAS RUN — Update 5, Prompt 19.2.
 *
 * The API this suite starts writes its log to API_LOG_FILE (playwright.config.ts),
 * and everything the suite does passes through it: every sign-in, refresh,
 * upload, invitation, payment and webhook. Once the last test has finished,
 * this reads that log and fails the run if any line holds something shaped
 * like a key, a token, a password, a hash or a signed URL — the shapes are the
 * API's own (`KEY_SHAPES`, apps/api/src/log-redact.ts).
 *
 * It names the shape and the line numbers, and never prints what matched
 * (CLAUDE.md: never print a key value). A log with no request in it fails too:
 * a sweep of nothing would pass having read nothing.
 */
import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';

import { KEY_SHAPES } from '@costume/api';

import { API_LOG_FILE } from './ports';

/** Line numbers kept per shape: enough to find them, not a wall of numbers. */
const KEPT = 5;

export default async function globalTeardown(): Promise<void> {
  if (!existsSync(API_LOG_FILE)) {
    throw new Error(`The API's log was not written (${API_LOG_FILE}), so it could not be swept for secrets.`);
  }
  const found = new Map<string, number[]>();
  let lines = 0;
  let requests = 0;
  const reader = createInterface({ input: createReadStream(API_LOG_FILE, 'utf8'), crlfDelay: Infinity });
  for await (const line of reader) {
    lines += 1;
    if (line.includes('"url":"')) requests += 1;
    for (const [name, shape] of KEY_SHAPES) {
      if (!shape.test(line)) continue;
      const at = found.get(name) ?? [];
      if (at.length < KEPT) at.push(lines);
      found.set(name, at);
    }
  }
  if (requests === 0) {
    throw new Error(`The API's log (${API_LOG_FILE}) holds no request, so the sweep for secrets read nothing.`);
  }
  if (found.size > 0) {
    const named = [...found.entries()].map(([name, at]) => `  ${name}: line ${at.join(', ')}`).join('\n');
    throw new Error(
      `The API logged something shaped like a secret during this run (${API_LOG_FILE}, ${lines} lines):\n${named}\n`
      + '  Open the file at those lines to see what was written; the values are not repeated here.',
    );
  }
}
