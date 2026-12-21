/**
 * THE OPENAI-COMPATIBLE ADAPTER, AGAINST A LOCAL STAND-IN.
 *
 * No key exists here and none should: every request goes to a node:http server
 * on port 0 that records what it was sent and answers what each test tells it
 * to. So the assertions are about what this code PUTS ON THE WIRE and what it
 * DOES with each kind of answer — the json_schema request, the one json_object
 * retry, a schema miss refused, a 429 backed off, the key kept out of every
 * error, and a cost that is null until somebody declares a price.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { checkJsonSchema, UncheckableSchema } from '../src/json-schema-check.js';
import {
  COMPAT_ENV, VisionUnavailableError, compatProvider, compatSummary, completeJsonCompat, readCompatConfig, retryAfterSeconds,
} from '../src/providers/compat.js';
import { completeJson } from '../src/providers/openai.js';
import { ProviderUnavailableError, defaultProviderName } from '../src/provider.js';
import { throttlesSoFar } from '../src/pacing.js';
import { ASK_REPLY, askReplySchema, researchAnswerSchema, runAskReply, runResearchAnswer, type AskGuide } from '../src/capabilities.js';
import { framesPerRequest, runVideoAnalysis, runVideoGarments, videoGarmentsSchema } from '../src/video-analysis.js';
import { structuredModelFor, structuredProviderFor } from '../src/structured.js';
import { RESEARCH_ANSWER } from '../src/capabilities.js';
import { resetServiceLimits, type ServiceLimit } from '../src/service-limits.js';

/** Synthetic, and long enough for `redactSecrets` to treat it as a secret. */
const KEY = 'compat-test-key-NOT-REAL-7f3a9c2e5b81';

interface Seen { path: string; headers: IncomingMessage['headers']; body: Record<string, unknown> }
type Reply = { status: number; body: unknown; headers?: Record<string, string>; delayMs?: number };

let server: Server;
let base = '';
let seen: Seen[] = [];
let replies: Reply[] = [];
/** How many requests the stand-in held at once, at most: the breakdown must send one at a time. */
let inFlight = 0;
let mostInFlight = 0;

const chat = (content: unknown, extra: Record<string, unknown> = {}): Reply => ({
  status: 200,
  body: {
    id: 'chatcmpl-test', object: 'chat.completion', model: 'llama-3.3-70b-versatile',
    choices: [{ index: 0, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1_000, completion_tokens: 200, total_tokens: 1_200 },
    ...extra,
  },
});

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c: Buffer) => { raw += c.toString('utf8'); });
    req.on('end', () => {
      seen.push({ path: req.url ?? '', headers: req.headers, body: raw === '' ? {} : JSON.parse(raw) as Record<string, unknown> });
      const next = replies.shift() ?? { status: 500, body: { error: { message: 'the stand-in has no reply queued' } } };
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      setTimeout(() => {
        inFlight -= 1;
        res.writeHead(next.status, { 'content-type': 'application/json', ...(next.headers ?? {}) });
        res.end(JSON.stringify(next.body));
      }, next.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/openai/v1`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const ENV = { ...process.env };
beforeEach(() => {
  seen = [];
  replies = [];
  mostInFlight = 0;
  process.env['LLM_PROVIDER'] = 'compat';
  process.env['LLM_BASE_URL'] = base;
  process.env['LLM_MODEL'] = 'llama-3.3-70b-versatile';
  process.env['LLM_API_KEY'] = KEY;
  process.env['COMPAT_MIN_INTERVAL_MS'] = '0';
  delete process.env['LLM_VISION_MODEL'];
  delete process.env['LLM_PRICE_INPUT_PER_MTOK'];
  delete process.env['LLM_PRICE_OUTPUT_PER_MTOK'];
});
afterEach(() => { process.env = { ...ENV }; resetServiceLimits(); });

const ASK_ANSWER = { answer: 'Open Video transcription.', covered: true, goTo: '/transcription' };
const ask = () => completeJsonCompat({ system: 'sys', user: 'u', schemaName: 'ask_reply', schema: askReplySchema(), maxOutputTokens: 500 });

describe('configuration', () => {
  it('is selected by LLM_PROVIDER=compat', () => {
    expect(defaultProviderName({ LLM_PROVIDER: 'compat' } as NodeJS.ProcessEnv)).toBe('compat');
    expect(structuredProviderFor('compat')).toBe('compat');
    expect(structuredProviderFor('openai')).toBe('anthropic');
    expect(structuredModelFor(RESEARCH_ANSWER)).toBe('llama-3.3-70b-versatile');
  });

  it('a missing variable is a loud error that names it — and never prints the key', () => {
    for (const name of [COMPAT_ENV.baseUrl, COMPAT_ENV.model, COMPAT_ENV.key]) {
      const env = { LLM_BASE_URL: base, LLM_MODEL: 'm', LLM_API_KEY: KEY, [name]: '' } as NodeJS.ProcessEnv;
      let caught: unknown;
      try { readCompatConfig(env); } catch (e) { caught = e; }
      expect(caught).toBeInstanceOf(ProviderUnavailableError);
      const message = (caught as Error).message;
      expect(message).toContain(name);
      expect(message).not.toContain(KEY);
    }
  });

  it('half a price is refused, a non-number is refused, and both at 0 declare a free tier', () => {
    const env = { LLM_BASE_URL: base, LLM_MODEL: 'm', LLM_API_KEY: KEY };
    expect(() => readCompatConfig({ ...env, LLM_PRICE_INPUT_PER_MTOK: '0.5' } as NodeJS.ProcessEnv)).toThrow(/LLM_PRICE_OUTPUT_PER_MTOK is not set/);
    expect(() => readCompatConfig({ ...env, LLM_PRICE_INPUT_PER_MTOK: 'free', LLM_PRICE_OUTPUT_PER_MTOK: '0' } as NodeJS.ProcessEnv)).toThrow(/LLM_PRICE_INPUT_PER_MTOK is not a number/);
    expect(readCompatConfig({ ...env, LLM_PRICE_INPUT_PER_MTOK: '0', LLM_PRICE_OUTPUT_PER_MTOK: '0' } as NodeJS.ProcessEnv).price).toEqual({ input: 0, output: 0 });
    expect(readCompatConfig(env as NodeJS.ProcessEnv).price).toBeNull();
  });

  it('the summary for a settings screen carries names and the host, never the key or the whole address', () => {
    const summary = compatSummary({ LLM_BASE_URL: 'https://api.groq.com/openai/v1?x=1', LLM_MODEL: 'llama-3.3-70b-versatile', LLM_API_KEY: KEY } as NodeJS.ProcessEnv);
    expect(summary).toEqual({ configured: true, missing: [], model: 'llama-3.3-70b-versatile', visionModel: null, host: 'api.groq.com', priced: false });
    expect(JSON.stringify(summary)).not.toContain(KEY);
    expect(compatSummary({} as NodeJS.ProcessEnv).missing).toEqual(['LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY']);
  });
});

describe('one structured call on the wire', () => {
  it('posts json_schema with strict false to <base>/chat/completions, with the key as a bearer token', async () => {
    replies.push(chat(ASK_ANSWER));
    const r = await ask();
    expect(seen).toHaveLength(1);
    const sent = seen[0];
    if (sent === undefined) throw new Error('no request reached the stand-in');
    expect(sent.path).toBe('/openai/v1/chat/completions');
    expect(sent.headers['authorization']).toBe(`Bearer ${KEY}`);
    expect(sent.body).toMatchObject({
      model: 'llama-3.3-70b-versatile', max_tokens: 500, temperature: 0,
      messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'u' }],
      response_format: { type: 'json_schema', json_schema: { name: 'ask_reply', schema: askReplySchema(), strict: false } },
    });
    expect(r).toMatchObject({ json: ASK_ANSWER, provider: 'compat', model: 'llama-3.3-70b-versatile', inputTokens: 1_000, outputTokens: 200 });
    expect(r.providerError).toBeUndefined();
  });

  it('a 400 that refuses response_format is asked ONCE more as json_object, with the schema in the system prompt', async () => {
    replies.push({ status: 400, body: { error: { message: "response_format 'json_schema' is not supported by this model" } } });
    replies.push(chat(ASK_ANSWER));
    const r = await ask();
    expect(seen).toHaveLength(2);
    const retry = seen[1]?.body as { response_format?: unknown; messages?: { role: string; content: string }[] };
    expect(retry.response_format).toEqual({ type: 'json_object' });
    const system = retry.messages?.[0]?.content ?? '';
    expect(system.startsWith('sys\n')).toBe(true);
    expect(system).toContain(JSON.stringify(askReplySchema()));
    expect(system).toContain('JSON');
    expect(r.json).toEqual(ASK_ANSWER);
  });

  it('a 400 about something else is NOT retried in a looser mode', async () => {
    replies.push({ status: 400, body: { error: { message: 'max_tokens is too large' } } });
    const r = await ask();
    expect(seen).toHaveLength(1);
    expect(r.json).toBeNull();
    expect(r.providerError).toMatch(/^400: .*max_tokens is too large/);
  });

  it('a json_object answer that misses the schema is a providerError — billed, and never accepted', async () => {
    replies.push({ status: 400, body: { error: { message: 'json_schema not supported' } } });
    replies.push(chat({ answer: 'Open Video transcription.', covered: 'yes' }));
    const r = await ask();
    expect(r.json).toBeNull();
    expect(r.providerError).toContain('does not follow the ask_reply schema');
    expect(r.providerError).toContain('$.covered: expected boolean, got string');
    expect(r.providerError).toContain('missing required property "goTo"');
    expect(r.inputTokens).toBe(1_000);
  });

  it('an answer that is not JSON is a providerError; a ```json fence around one is only layout', async () => {
    replies.push(chat('Sure! Here is your answer: covered.'));
    expect((await ask()).providerError).toBe('the answer was not JSON');
    replies.push(chat(`\`\`\`json\n${JSON.stringify(ASK_ANSWER)}\n\`\`\``));
    expect((await ask()).json).toEqual(ASK_ANSWER);
  });

  it('a cut-off answer reads as max_tokens and a refusal as refusal, both still billed', async () => {
    replies.push(chat('{"answer": "Open', {
      choices: [{ index: 0, message: { role: 'assistant', content: '{"answer": "Open' }, finish_reason: 'length' }],
    }));
    const cut = await ask();
    expect(cut.providerError).toBe('max_tokens');
    expect(cut.outputTokens).toBe(200);
    replies.push(chat('', {
      choices: [{ index: 0, message: { role: 'assistant', content: null, refusal: 'I cannot help with that.' }, finish_reason: 'stop' }],
    }));
    const refused = await ask();
    expect(refused.providerError).toBe('refusal');
    expect(refused.inputTokens).toBe(1_000);
  });

  it('a 429 backs off on the shared ladder and is counted, then the answer is read', async () => {
    const before = throttlesSoFar('compat');
    replies.push({ status: 429, body: { error: { message: 'Rate limit reached' } }, headers: { 'retry-after': '0' } });
    replies.push(chat(ASK_ANSWER));
    const r = await ask();
    expect(seen).toHaveLength(2);
    expect(throttlesSoFar('compat')).toBe(before + 1);
    expect(r.json).toEqual(ASK_ANSWER);
  }, 10_000);

  /*
   * The service's own limits (Groq's free plan, 22 December 2026): a request
   * over the minute's tokens is a 413, and a minute or a day used up is a 429.
   * Neither is an answer, so each is said as a limit (`limit`, service-limits.ts),
   * which the helper turns into words about waiting rather than "that answer
   * could not be used".
   */
  /** Ask's patience: ten seconds of waiting in all, and no one wait longer. */
  const TEN_SECONDS = { waits: 4, maxWaitSeconds: 10, totalWaitSeconds: 10 };

  it('a 413 — one request over what the service takes — is a size limit, and is not asked again', async () => {
    replies.push({ status: 413, body: { error: { message: 'Request too large for model on tokens per minute (TPM): Limit 8000, Requested 11692', type: 'tokens', code: 'rate_limit_exceeded' } } });
    const r = await ask();
    expect(seen).toHaveLength(1);
    expect(r.json).toBeNull();
    expect(r.providerError).toBe('This is too long for the AI service to read in one request (it takes about 8,000 tokens a request; this was about 11,692). Nothing was spent. Make it shorter and try again.');
    expect(r.limit).toEqual({ kind: 'too_large', retryAfterSeconds: null, limitTokens: 8_000, requestedTokens: 11_692, notSent: false, free: false });
    expect(r.inputTokens + r.outputTokens).toBe(0);
  });

  it('a 429 whose wait is past the call\'s patience gives up at once, as a rate limit with the service\'s wait', async () => {
    replies.push({ status: 429, body: { error: { message: 'Rate limit reached on requests per day (RPD)' } }, headers: { 'retry-after': '863' } });
    const started = Date.now();
    const r = await completeJsonCompat({ system: 'sys', user: 'u', schemaName: 'ask_reply', schema: askReplySchema(), maxOutputTokens: 500, patience: TEN_SECONDS });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(seen).toHaveLength(1);
    expect(r.limit).toEqual({ kind: 'per_day', retryAfterSeconds: 863, limitTokens: null, requestedTokens: null, notSent: false, free: false });
    expect(r.providerError).toBe("The AI service's daily allowance is used up, so this was not answered and nothing was spent. Try again in about 15 minutes.");
  });

  it('a 5xx past the patience gives up too, and is NOT called a limit', async () => {
    replies.push({ status: 503, body: { error: { message: 'over capacity' } }, headers: { 'retry-after': '60' } });
    const r = await completeJsonCompat({ system: 'sys', user: 'u', schemaName: 'ask_reply', schema: askReplySchema(), maxOutputTokens: 500, patience: TEN_SECONDS });
    expect(seen).toHaveLength(1);
    expect(r.limit).toBeUndefined();
    expect(r.providerError).toMatch(/^service error, gave up after 1 attempt: 503: /);
  });

  it('the helper is patient for ten seconds at most, so a person is told rather than kept waiting', async () => {
    expect(ASK_REPLY.patience).toEqual(TEN_SECONDS);
    replies.push({ status: 429, body: { error: { message: 'Rate limit reached on tokens per minute (TPM)' } }, headers: { 'retry-after': '42' } });
    const outcome = await runAskReply('Where are transcripts?', [], { page: null, pages: [{ name: 'Video transcription', href: '/transcription', purpose: 'Transcripts.' }], whatsNew: '' });
    expect(seen).toHaveLength(1);
    expect(outcome.kind).toBe('refused');
    expect(outcome.call.limit).toEqual({ kind: 'per_minute', retryAfterSeconds: 42, limitTokens: null, requestedTokens: null, notSent: false, free: false });
  });

  it('Retry-After is read as seconds or as a date, and nothing else', () => {
    expect(retryAfterSeconds('2.4')).toBe(3);
    expect(retryAfterSeconds('0')).toBe(0);
    expect(retryAfterSeconds(new Date(90_000).toUTCString(), 30_000)).toBe(60);
    expect(retryAfterSeconds('soon')).toBeNull();
    expect(retryAfterSeconds(null)).toBeNull();
    expect(retryAfterSeconds('-5')).toBeNull();
  });

  it('the key never appears in an error, even when the service echoes it', async () => {
    replies.push({ status: 401, body: { error: { message: `Invalid API Key: ${KEY}` } } });
    const r = await ask();
    expect(seen).toHaveLength(1);
    expect(r.providerError).toMatch(/^401: /);
    expect(r.providerError).not.toContain(KEY);
    expect(r.providerError).toContain(`****${KEY.slice(-4)}`);
  });

  it('cost is NULL with no price set — never 0 — and computed once a price is declared', async () => {
    replies.push(chat(ASK_ANSWER));
    expect((await ask()).costUsd).toBeNull();
    process.env['LLM_PRICE_INPUT_PER_MTOK'] = '0.59';
    process.env['LLM_PRICE_OUTPUT_PER_MTOK'] = '0.79';
    replies.push(chat(ASK_ANSWER));
    expect((await ask()).costUsd).toBeCloseTo((1_000 * 0.59 + 200 * 0.79) / 1e6, 12);
    process.env['LLM_PRICE_INPUT_PER_MTOK'] = '0';
    process.env['LLM_PRICE_OUTPUT_PER_MTOK'] = '0';
    replies.push(chat(ASK_ANSWER));
    expect((await ask()).costUsd).toBe(0);
  });

  it('pictures need LLM_VISION_MODEL: without it nothing is sent; with it they go as data URLs to that model', async () => {
    const images = [{ label: 'F1', mediaType: 'image/png' as const, base64: 'iVBORw0KGgo=' }];
    await expect(completeJsonCompat({ system: 's', user: 'u', schemaName: 'video_garments', schema: videoGarmentsSchema(['F1']), maxOutputTokens: 100, images }))
      .rejects.toBeInstanceOf(VisionUnavailableError);
    expect(seen).toHaveLength(0);

    process.env['LLM_VISION_MODEL'] = 'meta-llama/llama-4-scout-17b-16e-instruct';
    replies.push(chat({ frames: [{ label: 'F1', garments: [] }] }));
    await completeJsonCompat({ system: 's', user: 'u', schemaName: 'video_garments', schema: videoGarmentsSchema(['F1']), maxOutputTokens: 100, images });
    const body = seen[0]?.body as { model: string; messages: { content: unknown }[] };
    expect(body.model).toBe('meta-llama/llama-4-scout-17b-16e-instruct');
    expect(body.messages[1]?.content).toEqual([
      { type: 'text', text: 'Picture F1:' },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } },
      { type: 'text', text: 'u' },
    ]);
  });
});

describe('LLM_PROVIDER=compat switches every structured feature', () => {
  const GUIDE: AskGuide = { page: null, pages: [{ name: 'Video transcription', href: '/transcription', purpose: 'Transcripts.' }], whatsNew: '' };

  it('research answers go to the compatible service and carry the model id the response named', async () => {
    replies.push(chat({ paragraphs: [{ text: 'Khadi is hand-spun.', sources: ['S1'] }], unanswerable: false }, { model: 'gemini-2.5-flash' }));
    const outcome = await runResearchAnswer('What is khadi?', [{ label: 'S1', kind: 'Glossary', title: 'Khadi', text: 'Hand-spun cotton.' }]);
    expect(seen).toHaveLength(1);
    expect((seen[0]?.body as { response_format: { json_schema: { schema: unknown } } }).response_format.json_schema.schema).toEqual(researchAnswerSchema(['S1']));
    expect(outcome.kind).toBe('answered');
    expect(outcome.call).toMatchObject({ provider: 'compat', model: 'gemini-2.5-flash' });
  });

  it("the capability's own check still refuses a citation to a source that was not given", async () => {
    replies.push({ status: 400, body: { error: { message: 'response_format unsupported' } } });
    replies.push(chat({ paragraphs: [{ text: 'Made up.', sources: ['S9'] }], unanswerable: false }));
    const outcome = await runResearchAnswer('What is khadi?', [{ label: 'S1', kind: 'Glossary', title: 'Khadi', text: 'Hand-spun cotton.' }]);
    expect(outcome.kind).toBe('refused');
    if (outcome.kind === 'refused') expect(outcome.problems.join(' ')).toContain('S9');
  });

  it('the helper and video analysis go there too', async () => {
    replies.push(chat(ASK_ANSWER));
    const reply = await runAskReply('Where are transcripts?', [], GUIDE);
    expect(reply.kind).toBe('answered');
    replies.push(chat({
      summary: 'A talk.', tone: 'calm', form: 'interview', audience: 'adults',
      themes: [], structure: [], moments: [], costume: [],
    }));
    const analysis = await runVideoAnalysis('[0:01] Hello.');
    expect(analysis.kind).toBe('answered');
    expect(analysis.call.provider).toBe('compat');
    expect(seen).toHaveLength(2);
  });

  it('video garments: frames go to the vision model and come back by label', async () => {
    process.env['LLM_VISION_MODEL'] = 'gemini-2.5-flash';
    replies.push(chat({ frames: [
      { label: 'F2', garments: [{ category: 'Outerwear', type: 'trench coat', colour: 'camel', pattern: '', fabric: 'gabardine' }] },
      { label: 'F1', garments: [] },
    ] }, { model: 'gemini-2.5-flash' }));
    const outcome = await runVideoGarments([
      { label: 'F1', atMs: 12_000, mediaType: 'image/jpeg', base64: 'AAAA' },
      { label: 'F2', atMs: 63_000, mediaType: 'image/jpeg', base64: 'BBBB' },
    ]);
    expect(outcome.kind).toBe('answered');
    if (outcome.kind !== 'answered') return;
    expect(outcome.value.frames.find((f) => f.label === 'F2')?.garments).toEqual([
      { category: 'Outerwear', type: 'trench coat', colour: 'camel', pattern: null, fabric: 'gabardine' },
    ]);
    const user = (seen[0]?.body as { messages: { content: { type: string; text?: string }[] }[] }).messages[1]?.content ?? [];
    expect(user.filter((p) => p.type === 'image_url')).toHaveLength(2);
    expect(user.at(-1)?.text).toContain('F2: taken at 1:03');
  });

  it('completeJson (looks, span splits, garment choices) is answered by the compatible service and says so', async () => {
    replies.push(chat({ oneOutfit: true, changes: [], confidence: 0.8 }));
    const r = await completeJson({
      model: 'gpt-5-nano', system: 's', user: 'u', schemaName: 'span_split', maxOutputTokens: 300,
      schema: {
        type: 'object', additionalProperties: false, required: ['oneOutfit', 'changes', 'confidence'],
        properties: { oneOutfit: { type: 'boolean' }, changes: { type: 'array', items: { type: 'object' } }, confidence: { type: 'number' } },
      },
    });
    expect((seen[0]?.body as { model: string }).model).toBe('llama-3.3-70b-versatile');
    expect(r).toMatchObject({ provider: 'compat', model: 'llama-3.3-70b-versatile', costUsd: null });
  });
});

describe('the breakdown (Scene Studio) on the compatible service', () => {
  const SCENE = { slug: 'INT. WAR ROOM - NIGHT', body: 'VESNA studies the map.', speakingCharacters: [], timeOfDay: 'NIGHT', pageCount: 1 };

  it('asks for the costume_breakdown schema, reports the model it sent, and leaves cost unknown with no price', async () => {
    const valid = {
      present_characters: [], background_count: 0, setting_type: 'Indoor Briefing Room', weather: '', continuity_notes: [],
      costume_brief: 'VESNA in a pressed field uniform, sleeves rolled.', mood_tag: 'tense', mood_label: 'Tense', mood_confidence: 0.7, garments: [],
    };
    // Twice: should the first fail a content check, the one repair finds an answer too, not an empty queue.
    replies.push(chat(valid), chat(valid));
    const result = await compatProvider.extract([SCENE], { promptVersion: 'v6', batchSize: 1 });
    expect(seen).toHaveLength(1);
    const body = seen[0]?.body as { response_format: { json_schema: { name: string; strict: boolean } }; max_tokens: number };
    expect(body.response_format.json_schema).toMatchObject({ name: 'costume_breakdown', strict: false });
    expect(typeof body.max_tokens).toBe('number');
    expect(result.costUsd).toBeNull();
    expect(result.data[0]).toMatchObject({ ok: true, attempts: 1, model: 'llama-3.3-70b-versatile', escalated: false });
  });

  it('refuses to start with no key rather than returning empty results', async () => {
    delete process.env['LLM_API_KEY'];
    await expect(compatProvider.extract([SCENE], { promptVersion: 'v6' })).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(seen).toHaveLength(0);
  });
});

describe("the service's own limits (a free plan: 8,000 tokens a minute, 100 requests a day per model)", () => {
  const ORG = 'org_TESTONLY0000000000000000';
  const limited = (status: 413 | 429, message: string, retryAfter?: string): Reply => ({
    status, body: { error: { message, type: 'tokens', code: 'rate_limit_exceeded' } }, ...(retryAfter === undefined ? {} : { headers: { 'retry-after': retryAfter } }),
  });
  const PER_DAY = (model: string) => limited(429, `Rate limit reached for model \`${model}\` in organization \`${ORG}\` service tier \`on_demand\` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 14m24s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing`, '864');
  const PER_MINUTE = limited(429, `Rate limit reached for model \`llama-3.3-70b-versatile\` in organization \`${ORG}\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7508, Requested 7472. Please try again in 52.35s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing`, '53');
  const TOO_LARGE = limited(413, `Request too large for model \`llama-3.3-70b-versatile\` in organization \`${ORG}\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Requested 9134, please reduce your message size and try again.`);
  const free = () => { process.env['LLM_PRICE_INPUT_PER_MTOK'] = '0'; process.env['LLM_PRICE_OUTPUT_PER_MTOK'] = '0'; };

  it('a 413 is returned at once, never retried, as a limit with nothing spent and words that name no account', async () => {
    free();
    replies.push(TOO_LARGE, chat(ASK_ANSWER));
    const r = await ask();
    expect(seen).toHaveLength(1);
    expect(r.limit).toMatchObject({ kind: 'too_large', limitTokens: 8_000, requestedTokens: 9_134, free: true });
    expect(r.costUsd).toBe(0);
    expect(r.providerError).toBe('This is too long for the free AI service to read in one request (it takes about 8,000 tokens a request; this was about 9,134). Nothing was spent. Make it shorter and try again.');
  });

  it("a minute's limit longer than a person should wait is said at once, not waited out", async () => {
    replies.push(PER_MINUTE, chat(ASK_ANSWER));
    const started = Date.now();
    const r = await ask();
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(seen).toHaveLength(1);
    expect(r.limit?.kind).toBe('per_minute');
    expect(r.providerError).toBe("The AI service's allowance for this minute is used up, so this was not answered and nothing was spent. Try again in 53 seconds.");
    expect(r.providerError).not.toContain('org_');
  });

  it("a person's request waits out the service's short minutes, more than once, within half a minute in all", async () => {
    const short = (s: string) => limited(429, `Rate limit reached for model \`llama-3.3-70b-versatile\` in organization \`${ORG}\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7900, Requested 3000. Please try again in ${s}.`, '1');
    replies.push(short('1s'), short('1.2s'), chat(ASK_ANSWER));
    const r = await ask();
    expect(seen).toHaveLength(3);
    expect(r.json).toEqual(ASK_ANSWER);
    expect(r.limit).toBeUndefined();
  }, 15_000);

  it("a day's limit is said at once, and the next request to that model is not sent until the service's time", async () => {
    replies.push(PER_DAY('llama-3.3-70b-versatile'));
    const first = await ask();
    expect(first.limit).toMatchObject({ kind: 'per_day', retryAfterSeconds: 864, notSent: false });
    expect(first.providerError).toMatch(/daily allowance is used up.*Try again in about 15 minutes\.$/);
    replies.push(chat(ASK_ANSWER));
    const second = await ask();
    expect(seen).toHaveLength(1);
    expect(second.limit).toMatchObject({ kind: 'per_day', notSent: true });
    expect(second.costUsd).toBe(0);
  });

  it('reasoning effort is sent as low to gpt-oss — which otherwise spends a small budget thinking — and to nothing else', async () => {
    replies.push(chat(ASK_ANSWER));
    await ask();
    expect(seen[0]?.body['reasoning_effort']).toBeUndefined();
    process.env['LLM_MODEL'] = 'openai/gpt-oss-120b';
    replies.push(chat(ASK_ANSWER), chat(ASK_ANSWER));
    await ask();
    expect(seen[1]?.body['reasoning_effort']).toBe('low');
    process.env['LLM_REASONING_EFFORT'] = 'medium';
    await ask();
    expect(seen[2]?.body['reasoning_effort']).toBe('medium');
  });

  describe('the breakdown', () => {
    const scene = (i: number, body = 'VESNA studies the map.') => ({ slug: `INT. WAR ROOM - NIGHT ${i}`, body, speakingCharacters: [], timeOfDay: 'NIGHT', pageCount: 1 });
    const valid = {
      present_characters: [], background_count: 0, setting_type: 'Indoor Briefing Room', weather: '', continuity_notes: [],
      costume_brief: 'VESNA in a pressed field uniform, sleeves rolled.', mood_tag: 'tense', mood_label: 'Tense', mood_confidence: 0.7, garments: [],
    };
    /** The compatible adapter returns the batch runner's result, which carries the limits by scene. */
    const limitsOf = (r: object): Map<number, ServiceLimit> | undefined =>
      'serviceLimits' in r && r.serviceLimits instanceof Map ? r.serviceLimits as Map<number, ServiceLimit> : undefined;

    it('sends scenes ONE AT A TIME, never all at once', async () => {
      for (let i = 0; i < 4; i += 1) replies.push({ ...chat(valid), delayMs: 40 });
      const result = await compatProvider.extract([0, 1, 2, 3].map((i) => scene(i)), { promptVersion: 'v6', batchSize: 1 });
      expect(seen).toHaveLength(4);
      expect(mostInFlight).toBe(1);
      expect(result.data.every((d) => d?.ok === true)).toBe(true);
    });

    it("a day's limit part-way stops the run: what was answered is kept, the rest is counted and not sent", async () => {
      free();
      replies.push(chat(valid), PER_DAY('llama-3.3-70b-versatile'), chat(valid), chat(valid));
      const result = await compatProvider.extract([0, 1, 2, 3].map((i) => scene(i)), { promptVersion: 'v6', batchSize: 1 });
      expect(seen).toHaveLength(2);
      expect(result.data.filter((d) => d?.ok === true)).toHaveLength(1);
      const limits = [...(limitsOf(result)?.values() ?? [])];
      expect(limits).toHaveLength(3);
      expect(limits.every((l) => l.kind === 'per_day')).toBe(true);
      expect(limits.filter((l) => l.notSent)).toHaveLength(2);
    });

    it('a scene too long for one request is not sent, and comes back as a limit the run can count', async () => {
      const long = 'VESNA crosses the yard in the rain, coat open, and stops at the gate. '.repeat(430);
      const result = await compatProvider.extract([scene(0, long)], { promptVersion: 'v6', batchSize: 1 });
      expect(seen).toHaveLength(0);
      const limit = limitsOf(result)?.get(0);
      expect(limit).toMatchObject({ kind: 'too_large', notSent: true, limitTokens: 7_000 });
      expect(result.data[0]?.ok).toBe(false);
      expect(result.data[0]?.ok === false ? result.data[0].errors[0] : '').toMatch(/^This is too long for the AI service to read in one request \(it takes about 7,000 tokens a request; this was about [\d,]+\)\. Nothing was spent\./);
    });
  });

  it('video garments: eight frames go in groups that fit, three pictures at most, and come back as one answer in the order given', async () => {
    process.env['LLM_VISION_MODEL'] = 'gemini-2.5-flash';
    const frames = Array.from({ length: 8 }, (_, i) => ({ label: `F${i + 1}`, atMs: i * 10_000, mediaType: 'image/jpeg' as const, base64: 'AAAA' }));
    // The token budget alone would put five in a request; the vision model refused more than three.
    const per = 3;
    const groups = Math.ceil(8 / per);
    for (let g = 0; g < groups; g += 1) {
      const labels = frames.slice(g * per, (g + 1) * per).map((f) => f.label).reverse();
      replies.push(chat({ frames: labels.map((label) => ({ label, garments: [] })) }, { model: 'gemini-2.5-flash' }));
    }
    const outcome = await runVideoGarments(frames);
    expect(groups).toBeGreaterThanOrEqual(2);
    expect(seen).toHaveLength(groups);
    expect(outcome.requests).toBe(groups);
    expect(outcome.kind).toBe('answered');
    if (outcome.kind !== 'answered') return;
    expect(outcome.value.frames.map((f) => f.label)).toEqual(frames.map((f) => f.label));
    expect(outcome.call.inputTokens).toBe(1_000 * groups);
    const pictures = seen.map((s) => ((s.body as { messages: { content: { type: string }[] }[] }).messages[1]?.content ?? []).filter((p) => p.type === 'image_url').length);
    expect(pictures).toEqual([3, 3, 2]);
  });

  it('video garments: LLM_VISION_MAX_IMAGES lets a model that takes more have more, and `none` leaves only the token budget', async () => {
    process.env['LLM_VISION_MODEL'] = 'gemini-2.5-flash';
    process.env['LLM_VISION_MAX_IMAGES'] = 'none';
    const frames = Array.from({ length: 8 }, (_, i) => ({ label: `F${i + 1}`, atMs: i * 10_000, mediaType: 'image/jpeg' as const, base64: 'AAAA' }));
    const per = framesPerRequest(7_000);
    const groups = Math.ceil(8 / per);
    for (let g = 0; g < groups; g += 1) {
      const labels = frames.slice(g * per, (g + 1) * per).map((f) => f.label);
      replies.push(chat({ frames: labels.map((label) => ({ label, garments: [] })) }, { model: 'gemini-2.5-flash' }));
    }
    const outcome = await runVideoGarments(frames);
    expect(per).toBeGreaterThan(3);
    expect(outcome.kind).toBe('answered');
    expect(outcome.requests).toBe(groups);
    expect(seen).toHaveLength(groups);
  });
});

describe('checkJsonSchema, the subset the schemas use', () => {
  const schema = researchAnswerSchema(['S1', 'S2']);

  it('accepts an answer that fits and lists every miss of one that does not', () => {
    expect(checkJsonSchema({ paragraphs: [{ text: 'x', sources: ['S1'] }], unanswerable: false }, schema)).toEqual([]);
    expect(checkJsonSchema({ paragraphs: [{ text: 'x', sources: [], extra: 1 }], unanswerable: 'no' }, schema)).toEqual([
      '$.paragraphs[0].sources: 0 items, at least 1 required',
      '$.paragraphs[0]: unexpected property "extra"',
      '$.unanswerable: expected boolean, got string',
    ]);
    expect(checkJsonSchema({ paragraphs: [{ text: 'x', sources: ['S7'] }], unanswerable: false }, schema)[0]).toContain('"S7" is not one of');
  });

  it('reads null unions and integers as the dialects write them', () => {
    expect(checkJsonSchema(null, { type: ['string', 'null'] })).toEqual([]);
    expect(checkJsonSchema(3.5, { type: 'integer' })).toEqual(['$: expected integer, got number']);
    expect(checkJsonSchema(3, { type: 'number' })).toEqual([]);
  });

  it('THROWS on a keyword it cannot enforce, rather than passing everything', () => {
    expect(() => checkJsonSchema('x', { oneOf: [{ type: 'string' }] })).toThrow(UncheckableSchema);
  });
});
