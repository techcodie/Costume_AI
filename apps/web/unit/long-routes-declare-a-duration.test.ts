/**
 * EVERY PROXY ROUTE THAT HOLDS A MODEL CALL OPEN DECLARES ITS OWN TIMEOUT.
 *
 * The browser never contacts the API directly — every call goes through a Next
 * route handler that attaches the session's credentials. That handler holds the
 * connection open for the whole upstream call, so it is the WEB host, not the
 * API host, that decides how long the work may take. Platform defaults are on
 * the order of ten seconds; a model call clears that only sometimes.
 *
 * The failure is quiet and misleading in both directions: the browser shows an
 * error, while the run CONTINUES on the API host and completes. So the user is
 * told it failed and the money is spent anyway. See docs/deploy-plan.md §1.8.
 *
 * ── WHAT THIS TEST CAN AND CANNOT PROVE ──
 *
 * It reads source. It proves the declaration is PRESENT and well-formed, which
 * is what stops it being deleted or lost in a refactor — the actual regression
 * worth guarding, since nothing else in the repo would notice.
 *
 * It does NOT prove the platform honours the value; that is a deploy-time fact
 * about the host and no local test can establish it. Route modules cannot be
 * imported here to check the export directly — `next/server` does not resolve
 * outside Next's own build under pnpm's layout — so source is the honest level
 * to assert at, and this comment is here so nobody mistakes it for more.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROUTES = path.join(HERE, '..', 'app', 'api');

/**
 * The routes whose POST runs model or image work inline, and nothing else.
 *
 * `images/prompt` is deliberately absent: its own comment says it "costs
 * nothing and generates nothing" — it composes the text a request WOULD send.
 * A timeout there would be cargo-culted rather than reasoned.
 */
const LONG_RUNNING = [
  'scripts/[id]/analyse',
  'scripts/[id]/looks',
  'scripts/[id]/images',
  // The moodboard studio's "Apply changes with AI": an image edit, inline.
  'moodboards/[id]/images/[imageId]/edits',
  // Sir's Video Analysis: its analysis, speaker estimate and script runs go through this one catch-all.
  'video-analyses/[[...rest]]',
  // Sir's 20 December natural voice: OpenAI reads a piece of an answer aloud, inline.
  'speech',
  // The voice-first corner's listening for a browser that cannot listen itself: a clip transcribed, inline.
  'speech/hear',
] as const;

describe('long-running proxy routes declare a duration', () => {
  for (const route of LONG_RUNNING) {
    test(`${route} declares maxDuration`, async () => {
      const source = readFileSync(path.join(ROUTES, route, 'route.ts'), 'utf8');
      const match = /export const maxDuration = (\d+)\s*;/.exec(source);

      expect(
        match,
        `${route}/route.ts holds a model call open but declares no maxDuration — `
        + 'the platform default will cut it off. See docs/deploy-plan.md §1.8.',
      ).not.toBeNull();

      const seconds = Number(match?.[1]);
      // Above the ~10s platform default, or it changes nothing. At or below 60,
      // which is the cap on the most restrictive tier these hosts offer — a
      // higher number would make the app undeployable there rather than slower.
      expect(seconds, `${route} declares a maxDuration that changes nothing`)
        .toBeGreaterThan(10);
      expect(seconds, `${route} declares a maxDuration above the most restrictive tier's cap`)
        .toBeLessThanOrEqual(60);
    });
  }
});
