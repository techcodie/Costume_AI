/**
 * A WEBSITE'S CHAT, ANSWERED FROM ITS OWN LIBRARY (`assistant.answer`): research.answer's machinery with its own
 * system text and the turns before the question. Run against the fake provider: what is checked is what this code
 * sends and what it does with each kind of answer, including the ones it must refuse.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ASSISTANT_ANSWER, ASSISTANT_HISTORY_CHARS, ASSISTANT_HISTORY_ENTRIES, assistantAnswerSystem, assistantEarlier,
  planResearchRequest, renderResearchQuestion, researchAnswerSchema, runAssistantAnswer, type AssistantTurn, type ResearchSourceInput,
} from '../src/capabilities.js';
import { setFakeJsonPlan } from '../src/providers/fake-json.js';
import { estimateRequestTokens, REQUEST_FRAME_TOKENS } from '../src/service-limits.js';

const SOURCES: ResearchSourceInput[] = [
  { label: 'S1', kind: 'Size chart', title: 'Kurta sizes', text: 'Size M fits a 38 to 40 inch chest. Size L fits 41 to 43.' },
  { label: 'S2', kind: 'Note', title: 'Returns', text: 'A kurta can be returned within 7 days, unworn, with its tags.' },
];
const BOT = { botName: 'Shop helper', language: 'auto' as const };

let saved: string | undefined;
beforeEach(() => { saved = process.env['LLM_PROVIDER']; process.env['LLM_PROVIDER'] = 'fake'; });
afterEach(() => {
  setFakeJsonPlan(null);
  if (saved === undefined) delete process.env['LLM_PROVIDER']; else process.env['LLM_PROVIDER'] = saved;
});

describe('the system text', () => {
  it('names the bot, suits any website, and asks for the language of the question', () => {
    const s = assistantAnswerSystem('Shop helper', 'auto');
    expect(s).toContain('You are Shop helper');
    expect(s).toContain('Use ONLY the numbered sources');
    expect(s).toContain('Never name a label that is not in the message');
    expect(s).toContain('"unanswerable"');
    expect(s).toMatch(/Hinglish/);
    expect(s).not.toMatch(/costume|film|television/i);
  });

  it('can be held to English or Hindi', () => {
    expect(assistantAnswerSystem('Bot', 'en')).toContain('Answer in English.');
    expect(assistantAnswerSystem('Bot', 'hi')).toContain('Answer in Hindi');
    expect(assistantAnswerSystem('   ', 'auto')).toContain('You are the assistant');
  });
});

describe('the earlier turns', () => {
  it('sends only the last six entries, each cut, and says they are not a source', () => {
    const history: AssistantTurn[] = Array.from({ length: 9 }, (_, i) => ({ from: i % 2 === 0 ? 'person' : 'bot', text: `turn ${i} ${'x'.repeat(i === 8 ? 900 : 5)}` }));
    const earlier = assistantEarlier(history);
    expect(earlier).toHaveLength(ASSISTANT_HISTORY_ENTRIES);
    expect(earlier[0]).toMatch(/^Assistant: turn 3 /);
    expect(earlier[ASSISTANT_HISTORY_ENTRIES - 1]).toMatch(/^Visitor: turn 8 /);
    expect(earlier[ASSISTANT_HISTORY_ENTRIES - 1]?.length).toBeLessThanOrEqual('Visitor: '.length + ASSISTANT_HISTORY_CHARS + 1);
    const user = renderResearchQuestion('and in red?', SOURCES, 1500, earlier);
    expect(user.startsWith('Earlier in this conversation (not a source):')).toBe(true);
    expect(user.indexOf('Question: and in red?')).toBeGreaterThan(user.indexOf('turn 8'));
  });

  it('with none, the message is exactly the research one', () => {
    expect(renderResearchQuestion('What fits a 40 inch chest?', SOURCES, 1500, [])).toBe(renderResearchQuestion('What fits a 40 inch chest?', SOURCES));
  });

  it('under a free plan\'s budget the request with history still fits', () => {
    const many: ResearchSourceInput[] = Array.from({ length: 12 }, (_, i) => ({ label: `S${i + 1}`, kind: 'Page', title: `Part ${i}`, text: 'Long words here. '.repeat(200) }));
    const system = assistantAnswerSystem('Bot', 'auto');
    const earlier = assistantEarlier([{ from: 'person', text: 'q '.repeat(400) }, { from: 'bot', text: 'a '.repeat(400) }]);
    const plan = planResearchRequest('and in red?', many, 6_000, { system, maxOutputTokens: ASSISTANT_ANSWER.maxOutputTokens, earlier });
    const tokens = estimateRequestTokens(system, JSON.stringify(researchAnswerSchema(many.map((s) => s.label))), plan.user) + REQUEST_FRAME_TOKENS + plan.maxOutputTokens;
    expect(tokens).toBeLessThanOrEqual(6_000);
    for (const s of many) expect(plan.user).toContain(`[${s.label}]`);
    expect(plan.user).toContain('Earlier in this conversation');
  });
});

describe('runAssistantAnswer, on the fake provider', () => {
  it('answers from the sources sent, every paragraph citing one of them', async () => {
    const out = await runAssistantAnswer('What size fits a 40 inch chest?', [], SOURCES, BOT);
    expect(out.kind).toBe('answered');
    if (out.kind !== 'answered') return;
    expect(out.value.unanswerable).toBe(false);
    expect(out.value.paragraphs).toHaveLength(2);
    expect(out.value.paragraphs.map((p) => p.sources)).toEqual([['S1'], ['S2']]);
    expect(out.value.paragraphs[0]?.text).toContain('FAKE ANSWER, no model ran');
    expect(out.call.model).toBe('fake');
    expect(out.call.costUsd).toBe(0);
  });

  it('refuses an answer that cites a label it was not sent', async () => {
    setFakeJsonPlan({ draws: [{ citeLabel: 'S9' }] });
    const out = await runAssistantAnswer('What size fits a 40 inch chest?', [], SOURCES, BOT);
    expect(out.kind).toBe('refused');
    if (out.kind !== 'refused') return;
    expect(out.problems.some((p) => p.includes('cites S9, which is not one of the sources given'))).toBe(true);
  });

  it('passes on "the sources do not answer this"', async () => {
    setFakeJsonPlan({ draws: [{ unanswerable: true }] });
    const out = await runAssistantAnswer('Who won the cricket match?', [], SOURCES, BOT);
    expect(out.kind).toBe('answered');
    if (out.kind !== 'answered') return;
    expect(out.value).toEqual({ paragraphs: [], unanswerable: true });
  });

  it('a provider failure is a refusal that carries the provider\'s words', async () => {
    setFakeJsonPlan({ draws: [{ providerError: 'refusal' }] });
    const out = await runAssistantAnswer('What size?', [], SOURCES, BOT);
    expect(out).toMatchObject({ kind: 'refused', problems: ['refusal'] });
  });

  it('six or more sources give a long answer: one paragraph each, up to six', async () => {
    const many: ResearchSourceInput[] = Array.from({ length: 8 }, (_, i) => ({ label: `S${i + 1}`, kind: 'Page', title: `Part ${i + 1}`, text: `Part ${i + 1} says something.` }));
    const out = await runAssistantAnswer('Tell me everything', [], many, BOT);
    expect(out.kind).toBe('answered');
    if (out.kind !== 'answered') return;
    expect(out.value.paragraphs).toHaveLength(6);
  });
});
