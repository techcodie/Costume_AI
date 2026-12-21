/**
 * THE HELPER'S PROMPT, OVER THE APP'S REAL GUIDES, FITS ONE FREE-PLAN MINUTE.
 *
 * packages/llm/test/ask-prompt.test.ts holds the bound over a synthetic guide.
 * This holds it over what the helper is actually sent — every page's own
 * guide, every page's name and path, and docs/whats-new.md as generated — at
 * the route's own limits (MAX_MESSAGE, MAX_HISTORY), because those files grow
 * with every release and the 413 of 22 December 2026 was a release growing
 * them past the cap.
 *
 * The bound is on the high estimate (`highTokenEstimate`); see that file for
 * how far over Groq's own count it ran on the day.
 */
import { describe, expect, it } from 'vitest';

import { ASK_REQUEST_TOKENS, askInputTokens, renderAskPrompt, type AskTurn } from '@costume/llm';

import { GUIDES, PAGES } from '../src/help/guides.generated.js';
import { MAX_HISTORY, MAX_MESSAGE, guideFor } from '../src/routes/ask.js';

const pad = (seed: string, n: number): string => (`${seed} `).repeat(Math.ceil(n / (seed.length + 1))).slice(0, n);
const english = (n: number): string => pad('How do I record measurements for VESNA and print the size sheet for the tailor', n);
const hindi = (n: number): string => 'कपड़ों का नाप कहाँ लिखूँ'.repeat(Math.ceil(n / 22)).slice(0, n);
const longest = (text: (n: number) => string): AskTurn[] => Array.from({ length: MAX_HISTORY }, (_, i) => ({ from: i % 2 === 0 ? 'person' : 'helper', text: `${i}${text(MAX_MESSAGE - 1)}` }));

/** Every page key the helper can be asked from, and none. */
const KEYS: (string | null)[] = [null, ...PAGES.map((p) => p.key)];

describe('every page, at the route’s limits', () => {
  it('the request limit is under the free plan’s 8,000 tokens a minute, with room for a second question', () => {
    expect(ASK_REQUEST_TOKENS).toBeLessThanOrEqual(6_000);
  });

  it.each([
    ['a short question', (): [string, AskTurn[]] => ['What does a costume supervisor do on a film?', []]],
    ['the longest question and history, in English', (): [string, AskTurn[]] => [english(MAX_MESSAGE), longest(english)]],
    ['the longest question and history, in Hindi', (): [string, AskTurn[]] => [hindi(MAX_MESSAGE), longest(hindi)]],
  ])('%s stays inside the limit from every page, and still carries the page and every path', (_case, make) => {
    const [message, history] = make();
    let checked = 0;
    for (const key of KEYS) {
      const guide = guideFor(key);
      const p = renderAskPrompt(message, history, guide);
      expect(p.estimatedTokens, `page ${key ?? '(none)'}`).toBeLessThanOrEqual(askInputTokens());
      if (key !== null && GUIDES[key] !== undefined) expect(p.system, `page ${key}`).toContain(GUIDES[key]?.purpose ?? 'missing purpose');
      for (const page of PAGES) expect(p.system).toContain(`— ${page.href}`);
      expect(p.user).toContain(message.trim());
      if (history.length > 0) expect(p.sent.historyTurns.sent, `page ${key ?? '(none)'}`).toBeGreaterThan(0);
      checked += 1;
    }
    expect(checked).toBe(PAGES.length + 1);
  });

  it('the English worst case from the biggest page still sends lines of what is new', () => {
    const biggest = [...PAGES].map((p) => p.key).filter((k) => GUIDES[k] !== undefined)
      .sort((a, b) => JSON.stringify(GUIDES[b]).length - JSON.stringify(GUIDES[a]).length)[0] ?? null;
    expect(biggest).not.toBeNull();
    const p = renderAskPrompt(english(MAX_MESSAGE), longest(english), guideFor(biggest));
    expect(p.sent.whatsNewLines.sent).toBeGreaterThan(0);
    expect(p.sent.whatsNewLines.of).toBeGreaterThan(p.sent.whatsNewLines.sent);
  });
});
