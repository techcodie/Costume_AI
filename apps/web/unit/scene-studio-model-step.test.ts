/**
 * THE MOODS-AND-BRIEFS BAR, AS IT READS BEFORE AND AFTER A RUN (SceneStudio's
 * ModelStep), rendered to markup.
 *
 * On a free AI plan the scarce thing is requests — one a scene, 100 a day per
 * model — so the bar says how many a run makes before it can be pressed, and
 * what the service last said is left. A price declared 0 is said as costing
 * nothing; no price is said as not known, in words. A run the service's
 * limits stopped short says how many scenes it did not ask, and why.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ModelStep, type RunOutcome } from '../components/SceneStudio';
import type { AnalysisEstimate } from '../lib/api';

const base: AnalysisEstimate = {
  scriptId: 's', scope: 'missing', provider: 'compat', model: 'openai/gpt-oss-120b',
  missingScenes: 55, totalScenes: 55, limit: null, scenes: 55, requests: 55, tooLong: 0, allowance: null,
  inputTokens: 0, outputTokens: 0, costUsd: 0, isFake: false,
};

const render = (estimate: AnalysisEstimate, outcome: RunOutcome | null = null, limit: number | null = null): string => {
  const html = renderToStaticMarkup(createElement(ModelStep, {
    estimate, scope: 'missing', onScope: () => {}, limit, onLimit: () => {}, busy: false, error: null,
    approved: 0, total: 55, onRun: () => {}, progress: null, outcome,
  }));
  // Read as text: tags out, entities back.
  return html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
};

describe('before a run', () => {
  it('a free plan: the scenes, the requests, and that it costs nothing — never "UNKNOWN"', () => {
    const text = render(base);
    expect(text).toContain('55 scenes · 55 AI requests (one more for any answer that fails its checks) · costs nothing (its prices are set to 0)');
    expect(text).not.toMatch(/UNKNOWN/);
  });

  it('no price set: "not known", in words', () => {
    const text = render({ ...base, costUsd: null });
    expect(text).toContain('cost not known: no price is set for this model');
    expect(text).not.toMatch(/UNKNOWN/);
  });

  it("the service's own figure for today, with when, and a warning when the run needs more than is left", () => {
    const readAt = '2026-12-22T04:20:00.000Z';
    const text = render({ ...base, allowance: { model: base.model, requestsLimit: 100, requestsRemaining: 40, tokensLimit: 8_000, tokensRemaining: 730, readAt } });
    const at = new Date(readAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    expect(text).toContain(`40 of 100 requests left today on this model (as of ${at}) — this run needs more, so it will stop when they run out and keep what it wrote`);
    expect(render({ ...base, requests: 10, allowance: { model: base.model, requestsLimit: 100, requestsRemaining: 40, tokensLimit: null, tokensRemaining: null, readAt } }))
      .not.toContain('this run needs more');
  });

  it('offers the first 10 or 25 of a long scope, and says which scenes will not be sent', () => {
    const text = render({ ...base, tooLong: 2, requests: 53 });
    expect(text).toContain('all 55 this run');
    expect(text).toContain('the first 10 this run');
    expect(text).toContain('the first 25 this run');
    expect(text).toContain('2 scenes are too long for one request and will not be sent');
    expect(render({ ...base, missingScenes: 8, scenes: 8, requests: 8 })).not.toContain('the first 10 this run');
  });

  it('the fake still says it is the fake, and shows no requests', () => {
    const text = render({ ...base, provider: 'fake', model: 'fake', isFake: true, costUsd: 0 });
    expect(text).toContain('FAKE provider — no spend, and nothing written by a model');
    expect(text).not.toContain('AI request');
  });
});

describe('after a run', () => {
  it("a run stopped at the day's allowance counts what it did not ask, and why", () => {
    const said = "The free AI service's daily allowance is used up, so this was not answered and nothing was spent. Try again in about 15 minutes.";
    const text = render(base, { done: 55, total: 55, providerFailures: 0, limited: 41, tooLong: 0, limitMessage: said });
    expect(text).toContain('14 of 55 scenes analysed');
    expect(text).toContain(`41 not asked: ${said}`);
  });

  it('a run that did every scene says so, with nothing about limits', () => {
    const text = render(base, { done: 55, total: 55, providerFailures: 0, limited: 0, tooLong: 0, limitMessage: null });
    expect(text).toContain('55 of 55 scenes analysed');
    expect(text).not.toContain('not asked');
  });
});
