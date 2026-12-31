import { describe, expect, it } from 'vitest';

import { aiServiceLines, type AiServiceSettings } from '../lib/ai-services';

const compat = (over: Partial<NonNullable<AiServiceSettings['llm']['compat']>> = {}): AiServiceSettings => ({
  llm: {
    provider: 'compat', fake: false, shipsAs: 'anthropic', model: 'llama-3.3-70b-versatile',
    compat: { host: 'api.groq.com', model: 'llama-3.3-70b-versatile', visionModel: null, priced: false, missing: [], ...over },
  },
  images: { provider: 'cloudflare', model: '@cf/black-forest-labs/flux-1-schnell', problem: null },
  transcription: { provider: 'compat', model: 'whisper-large-v3-turbo', ready: true, problem: null },
});

describe('the AI services a settings screen names', () => {
  it('on free keys: the text model and its host, no picture reading, an undeclared price, Cloudflare pictures, another speech service', () => {
    const lines = aiServiceLines(compat());
    expect(lines.map((l) => [l.key, l.value])).toEqual([
      ['text-model', 'llama-3.3-70b-versatile'],
      ['vision', 'no'],
      ['text-price', 'not declared'],
      ['images', 'Cloudflare Workers AI · @cf/black-forest-labs/flux-1-schnell'],
      ['transcription', 'whisper-large-v3-turbo (an OpenAI-compatible service)'],
    ]);
    expect(lines.find((l) => l.key === 'text-model')?.note).toBe('An OpenAI-compatible service at api.groq.com.');
    // An unknown price is said to be unknown, never free.
    expect(lines.find((l) => l.key === 'text-price')?.note).toMatch(/cost unknown/);
    expect(lines.find((l) => l.key === 'images')?.note).toMatch(/Draws from words only/);
  });

  it('names what is missing on the server, by name', () => {
    const lines = aiServiceLines(compat({ model: null, missing: ['LLM_MODEL', 'LLM_API_KEY'] }));
    expect(lines.find((l) => l.key === 'text-model')).toMatchObject({ value: 'not set', note: 'Not set up: LLM_MODEL, LLM_API_KEY are not set on the server.' });
  });

  it('names the service the script breakdown goes to when it is another one, and says nothing when it is not', () => {
    const s = compat();
    const lines = aiServiceLines({ ...s, llm: { ...s.llm, breakdown: { provider: 'openai', model: 'gpt-6-luna' } } });
    expect(lines.find((l) => l.key === 'breakdown')).toMatchObject({ label: 'Script breakdown', value: 'OpenAI · gpt-6-luna' });
    expect(aiServiceLines({ ...s, llm: { ...s.llm, breakdown: null } }).some((l) => l.key === 'breakdown')).toBe(false);
  });

  it('on Anthropic, names no one model: each answer names its own', () => {
    const lines = aiServiceLines({ llm: { provider: 'anthropic', fake: false, shipsAs: 'anthropic', model: null, compat: null } });
    expect(lines).toEqual([{ key: 'text-model', label: 'Text model', value: 'Anthropic', note: 'Each answer names the model that wrote it.' }]);
  });
});
