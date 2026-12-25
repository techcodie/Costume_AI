/** What gpt-6-luna is sent: no temperature, and `none` where gpt-5 took `minimal`. No network. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { completeJson, costOf, openaiProvider } from '../src/providers/openai.js';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

/** Every request body sent, each answered with a refusal so nothing is retried. */
function listen(): Record<string, unknown>[] {
  vi.stubEnv('LLM_PROVIDER', 'openai');
  vi.stubEnv('OPENAI_API_KEY', 'test-not-a-key');
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body) as Record<string, unknown>);
    return new Response('{}', { status: 400 });
  });
  return sent;
}

const ask = (model: string, reasoningEffort?: 'low') => completeJson({
  model, system: 's', user: 'u', schemaName: 'x', schema: {}, maxOutputTokens: 10,
  ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
});

describe('gpt-6-luna', () => {
  it('is priced from the Standard table', () => {
    expect(costOf('gpt-6-luna', { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(0.60, 6);
    expect(costOf('gpt-6-luna', { inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 1_000_000 })).toBeCloseTo(0.01, 6);
  });

  it('is asked for no reasoning by default and for what a caller names; gpt-5 is unchanged', async () => {
    const sent = listen();
    await ask('gpt-6-luna');
    await ask('gpt-6-luna', 'low');
    await ask('gpt-5-nano');
    expect(sent.map((b) => b['reasoning_effort'])).toEqual(['none', 'low', 'minimal']);
    for (const body of sent) expect(body).not.toHaveProperty('temperature');
  });

  it('is accepted for the breakdown', () => {
    vi.stubEnv('OPENAI_MODEL', 'gpt-6-luna');
    expect(openaiProvider.modelFor({ promptVersion: 'test' })).toBe('gpt-6-luna');
  });

  it.each([undefined, '', '  '])('is the default when OPENAI_MODEL is %j', (value) => {
    vi.stubEnv('OPENAI_MODEL', value);
    expect(openaiProvider.modelFor({ promptVersion: 'test' })).toBe('gpt-6-luna');
  });
});
