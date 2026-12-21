/**
 * THE TWO CAPABILITIES (Update 5, Prompt 10): what they send, and what they
 * refuse.
 *
 * The request is checked against a stubbed `fetch`, because no key is in the
 * test environment and none should be: the assertions are about the shape this
 * code puts on the wire — the version header, `output_config`, the effort —
 * and about what it does with each kind of answer, including the billed ones
 * with nothing usable in them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ASK_REPLY, RESEARCH_ANSWER, askReplySchema, checkAskReply, checkResearchAnswer, modelLabel,
  renderAskPrompt, renderResearchQuestion, researchAnswerSchema, runAskReply, runResearchAnswer,
  type AskGuide, type ResearchSourceInput,
} from '../src/capabilities.js';
import { STRUCTURED_API_VERSION, completeJsonAnthropic } from '../src/providers/anthropic.js';
import { videoAnalysisSchema, videoGarmentsSchema, videoScriptSchema, videoSpeakersSchema } from '../src/video-analysis.js';

const SOURCES: ResearchSourceInput[] = [
  { label: 'S1', kind: 'Glossary', title: 'Khadi', text: 'Hand-spun, hand-woven cotton.' },
  { label: 'S2', kind: 'Knowledge base', title: 'Ageing cotton for screen', text: 'Tea dye, then sand the seams.' },
];

const GUIDE: AskGuide = {
  page: { name: 'Image workspace', href: '/image-workspace', purpose: 'Briefs for an image.', about: 'A reference, markers and words.', steps: ['Pick a picture.', 'Drop markers.', 'Describe it.'] },
  pages: [
    { name: 'Image workspace', href: '/image-workspace', purpose: 'Briefs for an image.' },
    { name: 'Video transcription', href: '/transcription', purpose: 'Transcripts of videos, line by line.' },
  ],
  whatsNew: '## November 2026\n- Research answers cite your own library.',
};

/**
 * Every keyword the structured-output documentation (2026-11-22) says is NOT
 * supported. A schema carrying one is a 400 on every call, which no fake would
 * ever show.
 */
const UNSUPPORTED = ['minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'oneOf', 'not', 'maxItems'];

function walk(node: unknown, path: string, found: string[]): void {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n, i) => walk(n, `${path}[${i}]`, found)); return; }
  const o = node as Record<string, unknown>;
  for (const k of UNSUPPORTED) if (k in o) found.push(`${path}.${k}`);
  if ('minItems' in o && o['minItems'] !== 0 && o['minItems'] !== 1) found.push(`${path}.minItems=${String(o['minItems'])}`);
  if (o['type'] === 'object') {
    if (o['additionalProperties'] !== false) found.push(`${path} is not closed (additionalProperties)`);
    const keys = Object.keys((o['properties'] ?? {}) as object).sort();
    const required = [...((o['required'] ?? []) as string[])].sort();
    if (JSON.stringify(keys) !== JSON.stringify(required)) found.push(`${path} does not require every property`);
  }
  for (const [k, v] of Object.entries(o)) walk(v, `${path}.${k}`, found);
}

describe('the schemas use only what structured output accepts', () => {
  it.each([
    ['research_answer', researchAnswerSchema(['S1', 'S2'])],
    ['ask_reply', askReplySchema()],
    // Sir's Video Analysis (test/video-analysis.test.ts holds the rest of its checks).
    ['video_analysis', videoAnalysisSchema()],
    ['video_speakers', videoSpeakersSchema()],
    ['video_script', videoScriptSchema()],
    ['video_garments', videoGarmentsSchema(['F1', 'F2'])],
  ])('%s', (_name, schema) => {
    const found: string[] = [];
    walk(schema, '$', found);
    expect(found).toEqual([]);
  });

  it('offers only the labels of the sources given as citable values', () => {
    const schema = researchAnswerSchema(['S1', 'S2']) as { properties: { paragraphs: { items: { properties: { sources: { items: { enum: string[] } } } } } } };
    expect(schema.properties.paragraphs.items.properties.sources.items.enum).toEqual(['S1', 'S2']);
  });
});

describe('checkResearchAnswer', () => {
  it('accepts paragraphs whose every citation is a source given, reading a label in any case', () => {
    const r = checkResearchAnswer({ paragraphs: [{ text: 'Khadi is hand-spun.', sources: ['s1', 'S1'] }], unanswerable: false }, ['S1', 'S2']);
    expect(r).toEqual({ ok: true, value: { paragraphs: [{ text: 'Khadi is hand-spun.', sources: ['S1'] }], unanswerable: false } });
  });

  it('REFUSES an answer citing a source that was not given — the whole answer, not just the chip', () => {
    const r = checkResearchAnswer({ paragraphs: [{ text: 'True.', sources: ['S1'] }, { text: 'Invented.', sources: ['S9'] }], unanswerable: false }, ['S1', 'S2']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems).toEqual(['paragraph 2 cites S9, which is not one of the sources given']);
  });

  it('REFUSES a paragraph that cites nothing', () => {
    const r = checkResearchAnswer({ paragraphs: [{ text: 'Unsupported.', sources: [] }], unanswerable: false }, ['S1']);
    expect(r.ok).toBe(false);
  });

  it('REFUSES an answer that says the library does not answer and answers anyway', () => {
    const r = checkResearchAnswer({ paragraphs: [{ text: 'Khadi.', sources: ['S1'] }], unanswerable: true }, ['S1']);
    expect(r.ok).toBe(false);
  });

  it('accepts "unanswerable" with no paragraphs', () => {
    expect(checkResearchAnswer({ paragraphs: [], unanswerable: true }, ['S1'])).toEqual({ ok: true, value: { paragraphs: [], unanswerable: true } });
  });
});

describe('checkAskReply', () => {
  const hrefs = new Set(['/image-workspace', '/transcription']);

  it('keeps a page the guide lists', () => {
    expect(checkAskReply({ answer: 'Open Video transcription.', covered: true, goTo: '/transcription' }, hrefs))
      .toEqual({ ok: true, value: { answer: 'Open Video transcription.', covered: true, goTo: '/transcription' }, droppedGoTo: null });
  });

  it('DROPS a page the guide does not list, and says which, keeping the words', () => {
    expect(checkAskReply({ answer: 'Open the rocket page.', covered: true, goTo: '/rockets' }, hrefs))
      .toEqual({ ok: true, value: { answer: 'Open the rocket page.', covered: true, goTo: null }, droppedGoTo: '/rockets' });
  });

  it('REFUSES an empty answer', () => {
    expect(checkAskReply({ answer: ' ', covered: true, goTo: '' }, hrefs).ok).toBe(false);
  });
});

describe('modelLabel', () => {
  it('names the model a person reads, a dated snapshot as its model, and the fake as nothing', () => {
    expect(modelLabel('claude-sonnet-5-5')).toBe('Claude Sonnet 5.5');
    expect(modelLabel('claude-haiku-5-5-20261101')).toBe('Claude Haiku 5.5');
    expect(modelLabel('fake')).toBe('the FAKE provider (no model ran)');
  });
});

describe('completeJsonAnthropic on the wire (fetch stubbed, a test key)', () => {
  const env = { ...process.env };
  let calls: { url: string; init: RequestInit }[] = [];
  const answer = (body: unknown, status = 200): void => {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }));
  };
  beforeEach(() => {
    calls = [];
    process.env['LLM_PROVIDER'] = 'anthropic';
    process.env['ANTHROPIC_API_KEY'] = 'test-key-not-real-0000';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...env };
  });

  it('sends output_config.format and effort with the documented version header, and reads the text block', async () => {
    answer({
      model: 'claude-sonnet-5-5', stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ paragraphs: [{ text: 'Khadi is hand-spun.', sources: ['S1'] }], unanswerable: false }) }],
      usage: { input_tokens: 1_000, output_tokens: 200 },
    });
    const outcome = await runResearchAnswer('What is khadi?', SOURCES);
    expect(calls).toHaveLength(1);
    const sent = calls[0];
    if (sent === undefined) throw new Error('no request was sent');
    expect(sent.url).toBe('https://api.anthropic.com/v1/messages');
    const headers = sent.init.headers as Record<string, string>;
    expect(headers['anthropic-version']).toBe(STRUCTURED_API_VERSION);
    expect(STRUCTURED_API_VERSION).toBe('2026-10-21');
    const body = JSON.parse(String(sent.init.body)) as Record<string, unknown>;
    expect(body['model']).toBe(RESEARCH_ANSWER.model);
    expect(body['max_tokens']).toBe(RESEARCH_ANSWER.maxOutputTokens);
    expect(body['output_config']).toEqual({ format: { type: 'json_schema', schema: researchAnswerSchema(['S1', 'S2']) }, effort: 'medium' });
    expect(outcome.kind).toBe('answered');
    expect(outcome.call.costUsd).toBeCloseTo((1_000 * 2 + 200 * 10) / 1e6, 12);
    expect(outcome.call.model).toBe('claude-sonnet-5-5');
  });

  it('a refusal is a billed answer with nothing in it: refused, with its cost', async () => {
    answer({ model: 'claude-sonnet-5-5', stop_reason: 'refusal', content: [{ type: 'text', text: 'I can’t help with that.' }], usage: { input_tokens: 900, output_tokens: 20 } });
    const outcome = await runResearchAnswer('What is khadi?', SOURCES);
    expect(outcome.kind).toBe('refused');
    if (outcome.kind === 'refused') expect(outcome.problems).toEqual(['refusal']);
    expect(outcome.call.costUsd).toBeCloseTo((900 * 2 + 20 * 10) / 1e6, 12);
  });

  it('an answer citing a label outside the enum is refused, and its cost still reported', async () => {
    answer({
      model: 'claude-sonnet-5-5', stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ paragraphs: [{ text: 'Made up.', sources: ['S7'] }], unanswerable: false }) }],
      usage: { input_tokens: 10, output_tokens: 10 },
    });
    const outcome = await runResearchAnswer('What is khadi?', SOURCES);
    expect(outcome.kind).toBe('refused');
    expect(outcome.call.costUsd).not.toBeNull();
  });

  it('the helper goes to Haiku 5.5 at low effort', async () => {
    answer({ model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ answer: 'Open Video transcription.', covered: true, goTo: '/transcription' }) }], usage: { input_tokens: 3_000, output_tokens: 60 } });
    const outcome = await runAskReply('Where are transcripts?', [], GUIDE);
    const body = JSON.parse(String(calls[0]?.init.body)) as { model: string; output_config: { effort: string }; system: string };
    expect(body.model).toBe(ASK_REPLY.model);
    expect(body.output_config.effort).toBe('low');
    expect(body.system).toBe(renderAskPrompt('Where are transcripts?', [], GUIDE).system);
    expect(outcome.kind).toBe('answered');
    if (outcome.kind === 'answered') expect(outcome.value.goTo).toBe('/transcription');
  });

  it('never repeats the key in a provider error', async () => {
    answer({ error: { message: 'bad key test-key-not-real-0000' } }, 401);
    const result = await completeJsonAnthropic({
      model: 'claude-haiku-5-5', system: 's', user: 'u', schemaName: 'ask_reply', schema: askReplySchema(), maxOutputTokens: 100, effort: 'low',
    });
    expect(result.providerError).toBeDefined();
    expect(result.providerError).not.toContain('test-key-not-real-0000');
  });
});

describe('the fake (LLM_PROVIDER unset, outside production)', () => {
  const env = { ...process.env };
  beforeEach(() => { delete process.env['LLM_PROVIDER']; delete process.env['NODE_ENV']; });
  afterEach(() => { process.env = { ...env }; });

  it('cites the sources the message actually carries, says it is the fake, and costs a known zero', async () => {
    const outcome = await runResearchAnswer('What is khadi?', SOURCES);
    expect(outcome.kind).toBe('answered');
    if (outcome.kind !== 'answered') return;
    expect(outcome.call.model).toBe('fake');
    expect(outcome.call.costUsd).toBe(0);
    expect(outcome.value.paragraphs.map((p) => p.sources)).toEqual([['S1'], ['S2']]);
    expect(outcome.value.paragraphs.every((p) => p.text.startsWith('FAKE ANSWER'))).toBe(true);
  });

  it('answers a "this page" question from the page guide, and leaves an unknown subject uncovered', async () => {
    const page = await runAskReply('How do I use this page?', [], GUIDE);
    expect(page.kind === 'answered' && page.value.covered).toBe(true);
    const absent = await runAskReply('Can I hire a submarine?', [], GUIDE);
    expect(absent.kind === 'answered' && absent.value.covered).toBe(false);
  });

  it('renders every source with its label, so the fake and the model read the same message', () => {
    expect(renderResearchQuestion('Q?', SOURCES)).toContain('[S2] Knowledge base — Ageing cotton for screen');
  });
});
