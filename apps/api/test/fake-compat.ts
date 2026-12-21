/**
 * A STAND-IN FOR THE OPENAI-COMPATIBLE AI SERVICE, for route tests.
 *
 * A node:http server on port 0 that records each chat completion it is sent
 * and answers from a queue the test fills: a JSON answer, or one of the
 * refusals a free plan gives (413 too large, 429 for the minute or the day),
 * in the shape the service sent them on 22 Dec with the organisation id
 * replaced. `useCompat()` points LLM_PROVIDER=compat at it, with both prices
 * at 0 as the live site declares them, and gives back a function that puts
 * the environment and the adapter's remembered limits back.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { resetServiceLimits } from '@costume/llm';

export interface CompatReply { status: number; body: unknown; headers?: Record<string, string> }

export interface FakeCompat {
  /** Requests received, in order: the parsed body of each. */
  seen: Record<string, unknown>[];
  /** Replies still to give, first first. An empty queue answers 500. */
  replies: CompatReply[];
  baseUrl: string;
  close(): Promise<void>;
}

export async function startFakeCompat(): Promise<FakeCompat> {
  const state: { seen: Record<string, unknown>[]; replies: CompatReply[] } = { seen: [], replies: [] };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c: Buffer) => { raw += c.toString('utf8'); });
    req.on('end', () => {
      state.seen.push(raw === '' ? {} : JSON.parse(raw) as Record<string, unknown>);
      const next = state.replies.shift() ?? { status: 500, body: { error: { message: 'the stand-in has no reply queued' } } };
      res.writeHead(next.status, { 'content-type': 'application/json', ...(next.headers ?? {}) });
      res.end(JSON.stringify(next.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/openai/v1`;
  return {
    get seen() { return state.seen; },
    set seen(v) { state.seen = v; },
    get replies() { return state.replies; },
    set replies(v) { state.replies = v; },
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const VARS = [
  'LLM_PROVIDER', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY', 'LLM_VISION_MODEL', 'LLM_PRICE_INPUT_PER_MTOK', 'LLM_PRICE_OUTPUT_PER_MTOK',
  'COMPAT_MIN_INTERVAL_MS', 'LLM_REQUEST_TOKEN_BUDGET', 'LLM_VISION_MAX_IMAGES',
] as const;

/** Point the structured features at the stand-in, as the live site is set (free: both prices 0). Returns the undo. */
export function useCompat(fake: FakeCompat, model = 'openai/gpt-oss-120b'): () => void {
  const saved = new Map(VARS.map((v) => [v, process.env[v]]));
  Object.assign(process.env, {
    LLM_PROVIDER: 'compat', LLM_BASE_URL: fake.baseUrl, LLM_MODEL: model,
    LLM_API_KEY: 'compat-test-key-NOT-REAL-route-tests', LLM_PRICE_INPUT_PER_MTOK: '0', LLM_PRICE_OUTPUT_PER_MTOK: '0',
    COMPAT_MIN_INTERVAL_MS: '0',
  });
  delete process.env['LLM_VISION_MODEL'];
  delete process.env['LLM_REQUEST_TOKEN_BUDGET'];
  fake.seen = [];
  fake.replies = [];
  resetServiceLimits();
  return () => {
    for (const [k, v] of saved) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    resetServiceLimits();
  };
}

export const answer = (content: unknown, model = 'openai/gpt-oss-120b'): CompatReply => ({
  status: 200,
  body: {
    id: 'chatcmpl-test', object: 'chat.completion', model,
    choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(content) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1_000, completion_tokens: 200, total_tokens: 1_200 },
  },
});

const ORG = 'org_TESTONLY0000000000000000';
const refusal = (status: 413 | 429, message: string, retryAfter: string | null): CompatReply => ({
  status, body: { error: { message, type: 'tokens', code: 'rate_limit_exceeded' } },
  ...(retryAfter === null ? {} : { headers: { 'retry-after': retryAfter } }),
});

export const PER_DAY = (model = 'openai/gpt-oss-120b'): CompatReply => refusal(429,
  `Rate limit reached for model \`${model}\` in organization \`${ORG}\` service tier \`on_demand\` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 14m24s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing`,
  '864');

export const PER_MINUTE = (model = 'openai/gpt-oss-120b'): CompatReply => refusal(429,
  `Rate limit reached for model \`${model}\` in organization \`${ORG}\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7508, Requested 7472. Please try again in 52.35s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing`,
  '53');

export const TOO_LARGE = (model = 'openai/gpt-oss-120b'): CompatReply => refusal(413,
  `Request too large for model \`${model}\` in organization \`${ORG}\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Requested 9134, please reduce your message size and try again.`,
  null);

/** The words a person reads for each, as the free plan's. */
export const SAID = {
  perDay: "The free AI service's daily allowance is used up, so this was not answered and nothing was spent. Try again in about 15 minutes.",
  perMinute: "The free AI service's allowance for this minute is used up, so this was not answered and nothing was spent. Try again in 53 seconds.",
  tooLarge: 'This is too long for the free AI service to read in one request (it takes about 8,000 tokens a request; this was about 9,134). Nothing was spent. Make it shorter and try again.',
} as const;
