/**
 * THE SERVICE'S OWN LIMITS: WHICH ONE IT WAS, AND THE LINE A PERSON READS.
 *
 * The bodies below are in the shape the free plan answered with on 22 Dec —
 * the figures are the ones it gave then — with the organisation id replaced.
 * What matters about each: the kind it is read as, the wait it carries, and a
 * message that names no organisation, no upgrade link, and no figure the
 * service did not state.
 *
 * The estimator is held against counts the service itself made the same day:
 * it must never come in UNDER one of them, because under is a refusal.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';
import { parseScreenplay } from '@costume/screenplay-parser';

import {
  charsForTokens, classifyServiceLimit, COMPAT_IMAGES_PER_REQUEST, COMPAT_REQUEST_TOKEN_BUDGET, estimateRequestTokens, imagesPerRequestFor, lastAllowance, noteDailyLimit,
  observeAllowance, readDuration, REQUEST_FRAME_TOKENS, requestTokenBudgetFor, resetServiceLimits, serviceLimitMessage,
  serviceLimitStatus, standingDailyLimit, waitWords,
} from '../src/service-limits.js';
import { PROMPT_VERSION, renderScene, systemPrompt } from '../src/prompt.js';
import { openAiStrictJsonSchema } from '../src/schema.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.join(HERE, '..', '..', 'screenplay-parser', 'test', 'corpus', 'scripts');

afterEach(() => { resetServiceLimits(); });

const ORG = 'org_TESTONLY0000000000000000';
const body = (message: string): string => JSON.stringify({ error: { message, type: 'tokens', code: 'rate_limit_exceeded' } });

const TOO_LARGE = body(`Request too large for model \`openai/gpt-oss-20b\` in organization \`${ORG}\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Requested 9134, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing`);
const PER_MINUTE = body(`Rate limit reached for model \`openai/gpt-oss-20b\` in organization \`${ORG}\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7508, Requested 7472. Please try again in 52.35s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing`);
const PER_DAY = body(`Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`${ORG}\` service tier \`on_demand\` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 14m24s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing`);

/** Nothing the service said about the account reaches the words a person reads. */
function clean(message: string): void {
  expect(message).not.toContain('org_');
  expect(message).not.toMatch(/upgrade|https?:|console\.|Dev Tier|gpt-oss/i);
}

describe('which limit the service refused for', () => {
  it('a 413 is too large: the ceiling and the count are kept, and waiting is not offered', () => {
    const limit = classifyServiceLimit(413, TOO_LARGE, null, true);
    expect(limit).toEqual({ kind: 'too_large', retryAfterSeconds: null, limitTokens: 8_000, requestedTokens: 9_134, notSent: false, free: true });
    if (limit === null) return;
    const said = serviceLimitMessage(limit);
    expect(said).toBe('This is too long for the free AI service to read in one request (it takes about 8,000 tokens a request; this was about 9,134). Nothing was spent. Make it shorter and try again.');
    clean(said);
    expect(serviceLimitStatus(limit)).toBe(413);
  });

  it("a 429 on tokens per minute is this minute's, with the service's own wait rounded up", () => {
    const limit = classifyServiceLimit(429, PER_MINUTE, '53', true);
    expect(limit).toMatchObject({ kind: 'per_minute', retryAfterSeconds: 52.35, limitTokens: 8_000, requestedTokens: 7_472 });
    if (limit === null) return;
    const said = serviceLimitMessage(limit);
    expect(said).toBe("The free AI service's allowance for this minute is used up, so this was not answered and nothing was spent. Try again in 53 seconds.");
    clean(said);
    expect(serviceLimitStatus(limit)).toBe(429);
  });

  it("a 429 on requests per day is today's, and says when in minutes", () => {
    const limit = classifyServiceLimit(429, PER_DAY, '864', true);
    expect(limit).toMatchObject({ kind: 'per_day', retryAfterSeconds: 864, limitTokens: null });
    if (limit === null) return;
    const said = serviceLimitMessage(limit);
    expect(said).toBe("The free AI service's daily allowance is used up, so this was not answered and nothing was spent. Try again in about 15 minutes.");
    clean(said);
  });

  it('a plan not declared free is "the AI service" — "free" is said only when both prices are 0', () => {
    const limit = classifyServiceLimit(429, PER_DAY, null, false);
    expect(limit === null ? '' : serviceLimitMessage(limit)).toMatch(/^The AI service's daily allowance is used up/);
  });

  it('a 429 that names no period is read by how long it asks for; a missing wait is "later", never a figure', () => {
    expect(classifyServiceLimit(429, '{"error":"slow down"}', '600')?.kind).toBe('per_day');
    expect(classifyServiceLimit(429, 'slow down', '30')?.kind).toBe('per_minute');
    const unsaid = classifyServiceLimit(429, 'too many requests per day', null);
    expect(unsaid === null ? '' : serviceLimitMessage(unsaid)).toMatch(/Try again later\.$/);
  });

  it('anything but 413 and 429 is not a limit', () => {
    for (const status of [200, 400, 401, 500, 503]) expect(classifyServiceLimit(status, PER_DAY, '60')).toBeNull();
  });
});

describe('the words for a wait', () => {
  it('reads the service\'s durations', () => {
    expect(readDuration('Please try again in 52.35s.')).toBeCloseTo(52.35, 6);
    expect(readDuration('Please try again in 14m24s.')).toBe(864);
    expect(readDuration('try again in 1h2m3.5s')).toBeCloseTo(3_723.5, 6);
    expect(readDuration('try again in 350ms')).toBeCloseTo(0.35, 6);
    expect(readDuration('no time here')).toBeNull();
  });

  it('rounds up, so nobody is sent back early', () => {
    expect(waitWords(0.35)).toBe('in 1 second');
    expect(waitWords(52.35)).toBe('in 53 seconds');
    expect(waitWords(864)).toBe('in about 15 minutes');
    expect(waitWords(3 * 3600 + 1)).toBe('in about 4 hours');
    expect(waitWords(null)).toBe('later');
  });
});

describe("today's allowance, remembered per model", () => {
  it('a per-day refusal stands for that model until the time the service gave, as one that sent nothing', () => {
    const now = 1_000_000;
    noteDailyLimit('openai/gpt-oss-120b', 864, now);
    expect(standingDailyLimit('openai/gpt-oss-20b', true, now)).toBeNull();
    expect(standingDailyLimit('openai/gpt-oss-120b', true, now + 4_000)).toMatchObject({ kind: 'per_day', notSent: true, retryAfterSeconds: 860 });
    expect(standingDailyLimit('openai/gpt-oss-120b', true, now + 864_000)).toBeNull();
  });

  it('a per-day refusal with no time stands for a minute, so a missing figure cannot shut a model off', () => {
    noteDailyLimit('m', null, 0);
    expect(standingDailyLimit('m', false, 59_000)).not.toBeNull();
    expect(standingDailyLimit('m', false, 60_000)).toBeNull();
  });

  it("the service's own remaining figures are kept with the time they were read, and nothing is invented", () => {
    expect(lastAllowance('openai/gpt-oss-120b')).toBeNull();
    observeAllowance('openai/gpt-oss-120b', new Headers({
      'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '98',
      'x-ratelimit-limit-tokens': '8000', 'x-ratelimit-remaining-tokens': '6766',
    }), new Date('2026-12-22T04:00:00Z'));
    expect(lastAllowance('openai/gpt-oss-120b')).toEqual({
      model: 'openai/gpt-oss-120b', requestsLimit: 100, requestsRemaining: 98, tokensLimit: 8_000, tokensRemaining: 6_766,
      readAt: '2026-12-22T04:00:00.000Z',
    });
    observeAllowance('other', new Headers({ 'content-type': 'application/json' }));
    expect(lastAllowance('other')).toBeNull();
  });
});

describe('the token estimate, against counts the service made', () => {
  it('a mood/brief request for the largest corpus scene: never under the 2,273 the service counted', async () => {
    const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-a4-long-scenes.pdf')));
    const parsed = await parseScreenplay(bytes, { format: 'pdf' });
    const largest = [...parsed.scenes].sort((a, b) => b.body.length - a.body.length)[0];
    expect(largest).toBeDefined();
    if (largest === undefined) return;
    // As measured: the scene with no cue list, rendered the way that request was.
    const user = renderScene({ slug: largest.slug, body: largest.body, speakingCharacters: [], timeOfDay: largest.timeOfDay, pageCount: 1 });
    const estimate = estimateRequestTokens(systemPrompt(PROMPT_VERSION), JSON.stringify(openAiStrictJsonSchema(false)), user) + REQUEST_FRAME_TOKENS;
    expect(estimate).toBeGreaterThanOrEqual(2_273);
    expect(estimate).toBeLessThan(2_273 * 1.5);
  });

  it('English screenplay text: never under the 9,791 the service counted for six copies of a corpus script', async () => {
    const text = (await readFile(path.join(CORPUS, 'text-realistic-density.txt'), 'utf8')).repeat(6);
    expect(text.length).toBe(50_094);
    // The 413 said "Requested 9792" with max_tokens 1: the prompt was 9,791.
    const estimate = estimateRequestTokens(text) + REQUEST_FRAME_TOKENS;
    expect(estimate).toBeGreaterThanOrEqual(9_791);
    expect(estimate).toBeLessThan(9_791 * 1.6);
  });

  it('Hindi in Devanagari: never under the 21,698 counted for 45,936 Devanagari and 11,865 other characters', () => {
    const text = 'क'.repeat(45_936) + 'a'.repeat(11_865);
    expect(estimateRequestTokens(text) + REQUEST_FRAME_TOKENS).toBeGreaterThanOrEqual(21_698);
  });

  it('a cut to a budget is shorter for a text that costs more a character', () => {
    expect(charsForTokens(1_000)).toBe(3_500);
    expect(charsForTokens(0)).toBe(0);
    const hindi = 'नीला शाम और कमीज़ पजामा '.repeat(400);
    const cut = charsForTokens(1_000, hindi);
    expect(cut).toBeLessThan(3_500);
    expect(estimateRequestTokens(hindi.slice(0, cut))).toBeLessThanOrEqual(1_000);
  });
});

describe('the request budget', () => {
  it('is 7,000 on the compatible service by default, a figure when set, none when told so — and absent elsewhere', () => {
    expect(COMPAT_REQUEST_TOKEN_BUDGET).toBe(7_000);
    expect(requestTokenBudgetFor('compat', {})).toBe(7_000);
    expect(requestTokenBudgetFor('compat', { LLM_REQUEST_TOKEN_BUDGET: '28000' })).toBe(28_000);
    expect(requestTokenBudgetFor('compat', { LLM_REQUEST_TOKEN_BUDGET: 'none' })).toBeNull();
    expect(requestTokenBudgetFor('compat', { LLM_REQUEST_TOKEN_BUDGET: 'lots' })).toBe(7_000);
    expect(requestTokenBudgetFor('anthropic', { LLM_REQUEST_TOKEN_BUDGET: '1000' })).toBeNull();
    expect(requestTokenBudgetFor('fake', {})).toBeNull();
  });
});

describe('the pictures one request may carry', () => {
  it('is 3 on the compatible service by default (its vision model refused more), a figure when set, none when told so — and absent elsewhere', () => {
    expect(COMPAT_IMAGES_PER_REQUEST).toBe(3);
    expect(imagesPerRequestFor('compat', {})).toBe(3);
    expect(imagesPerRequestFor('compat', { LLM_VISION_MAX_IMAGES: '5' })).toBe(5);
    expect(imagesPerRequestFor('compat', { LLM_VISION_MAX_IMAGES: 'none' })).toBeNull();
    expect(imagesPerRequestFor('compat', { LLM_VISION_MAX_IMAGES: '0' })).toBe(3);
    expect(imagesPerRequestFor('compat', { LLM_VISION_MAX_IMAGES: 'many' })).toBe(3);
    expect(imagesPerRequestFor('anthropic', { LLM_VISION_MAX_IMAGES: '1' })).toBeNull();
    expect(imagesPerRequestFor('fake', {})).toBeNull();
  });
});
