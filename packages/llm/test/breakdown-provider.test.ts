/** BREAKDOWN_PROVIDER=openai on a server whose AI text is an OpenAI-compatible service. No network. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { breakdownProviderName, defaultProviderName } from '../src/provider.js';
import { completeJson, completeJsonCostUsd, openaiProvider } from '../src/providers/openai.js';
import { resetServiceLimits } from '../src/service-limits.js';
import { completeStructured, requestTokenBudget } from '../src/structured.js';

const SPLIT = {
  LLM_PROVIDER: 'compat', LLM_BASE_URL: 'https://compat.example/v1', LLM_MODEL: 'compat-model', LLM_API_KEY: 'compat-key',
  LLM_PRICE_INPUT_PER_MTOK: '0', LLM_PRICE_OUTPUT_PER_MTOK: '0', COMPAT_MIN_INTERVAL_MS: '0',
  OPENAI_API_KEY: 'shared-key', OPENAI_MODEL: '', BREAKDOWN_PROVIDER: 'openai', BREAKDOWN_OPENAI_API_KEY: 'breakdown-key',
};
let sent: { host: string; key: string; model: unknown }[];

beforeEach(() => {
  for (const [k, v] of Object.entries(SPLIT)) vi.stubEnv(k, v);
  resetServiceLimits();
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init: { body: string; headers: Record<string, string> }) => {
    const { model } = JSON.parse(init.body) as { model: unknown };
    sent.push({ host: new URL(url).host, key: new Headers(init.headers).get('authorization') ?? '', model });
    return new Response(JSON.stringify({
      model, choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 },
    }));
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); resetServiceLimits(); });

const SCENE = { slug: 'INT. WAR ROOM - NIGHT', body: 'VESNA studies the map.', speakingCharacters: [], timeOfDay: 'NIGHT', pageCount: 1 };
const schema = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } };
const breakdownCall = () => completeJson({ model: 'gpt-6-luna', system: 's', user: 'u', schemaName: 'x', schema, maxOutputTokens: 10 });
/** Ask, research, fashion law and Video Analysis all go through this. */
const everythingElse = () => completeStructured({
  capability: { model: 'claude-x', effort: 'low', maxOutputTokens: 10, schemaName: 'x' }, system: 's', user: 'u', schema,
});

describe('BREAKDOWN_PROVIDER=openai', () => {
  it('sends the breakdown to OpenAI on its own key, priced by OpenAI’s table and not the server’s zeros', async () => {
    expect(await breakdownCall()).toMatchObject({ provider: 'openai', model: 'gpt-6-luna', costUsd: expect.closeTo(0.6, 6) });
    await openaiProvider.extract([SCENE], { promptVersion: 'v6', batchSize: 1 });
    expect(sent.length).toBeGreaterThanOrEqual(2);
    for (const call of sent) expect(call).toEqual({ host: 'api.openai.com', key: 'Bearer breakdown-key', model: 'gpt-6-luna' });
    expect(completeJsonCostUsd('gpt-6-luna', { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBeCloseTo(0.6, 6);
  });

  it('leaves every other text feature on LLM_PROVIDER, its key, its model and its request budget', async () => {
    expect(defaultProviderName()).toBe('compat');
    expect(await everythingElse()).toMatchObject({ provider: 'compat', costUsd: 0 });
    expect(sent).toEqual([{ host: 'compat.example', key: 'Bearer compat-key', model: 'compat-model' }]);
    const budget = requestTokenBudget();
    vi.stubEnv('BREAKDOWN_PROVIDER', '');
    expect(requestTokenBudget()).toBe(budget);
  });

  it('uses OPENAI_API_KEY when the breakdown has no key of its own', async () => {
    vi.stubEnv('BREAKDOWN_OPENAI_API_KEY', '');
    await breakdownCall();
    expect(sent[0]?.key).toBe('Bearer shared-key');
  });

  it.each([undefined, '', 'OpenAI ', 'gpt-6-luna', 'anthropic'])('%j is not a way to spend: the breakdown stays on LLM_PROVIDER', async (value) => {
    vi.stubEnv('BREAKDOWN_PROVIDER', value);
    expect(breakdownProviderName()).toBe('compat');
    expect(await breakdownCall()).toMatchObject({ provider: 'compat', costUsd: 0 });
    expect(sent[0]?.host).toBe('compat.example');
  });
});
