/**
 * THE COSTUME AI HELPER — Update 5, Prompt 10b.
 *
 *   POST /v1/ask {message, page?, history?}
 *     → {answer, covered, goTo: {href, name} | null, model, modelLabel, provider}
 *
 * Runs `ask.reply` on Claude Haiku 5.5 with the app's own guides as the only
 * thing it may answer from: the page the person is on (its Help), every page
 * by name and path, and what is new (`help/guides.generated.ts`, generated
 * from the web app's help and navigation and `docs/whats-new.md`) — with what
 * the pages and the lines of what is new nearest the question say, as much as
 * one request can carry (`renderAskPrompt` in @costume/llm). When they do not
 * cover a question, `covered` is false and the page offers email or a call.
 *
 * Nothing asked here is kept. Every call is recorded in the spend ledger and
 * counts against the month's AI budget.
 *
 * A refusal by the AI SERVICE on a limit of its own (HTTP 413 or 429 there:
 * Groq's free plan caps a minute at 8,000 tokens) is a 503 `ai_service_limit`
 * whose message says so and when to try again; a 502 `reply_refused` is kept
 * for an answer that came back and could not be used.
 */
import type { FastifyInstance } from 'fastify';
import { ProviderUnavailableError, modelLabel, runAskReply, type AskGuide, type AskTurn, type ServiceLimit } from '@costume/llm';

import type { OrgRouteWrapper } from '../app.js';
import { aiBudgetUsed, budgetFor } from '../ai-budget.js';
import { GUIDES, PAGES, WHATS_NEW } from '../help/guides.generated.js';

export const MAX_MESSAGE = 1_000;
export const MAX_HISTORY = 6;
const PAGE_KEY = /^[a-z0-9-]{1,80}$/;

/** The guide for one page key: its Help, and its name and address when it has a page of its own. */
export function guideFor(page: string | null): AskGuide {
  const pages = PAGES.map((p) => ({ name: p.name, href: p.href, purpose: GUIDES[p.key]?.purpose ?? '' }));
  const own = page === null ? undefined : PAGES.find((p) => p.key === page);
  const help = page === null ? undefined : GUIDES[page];
  return {
    page: help === undefined || own === undefined ? null : { name: own.name, href: own.href, purpose: help.purpose, about: help.about, steps: help.steps },
    pages,
    whatsNew: WHATS_NEW,
  };
}

/**
 * The two limits a person asking needs told apart: a question too big for one
 * request (`size`, the service's 413), and an allowance used up for the minute
 * or the day (`rate`, its 429). Read from the service's own classification
 * (`ServiceLimit`, @costume/llm), which this route does not repeat.
 */
export interface AskLimit {
  kind: 'size' | 'rate';
  retryAfterSeconds: number | null;
}

export function askLimitOf(limit: ServiceLimit): AskLimit {
  return { kind: limit.kind === 'too_large' ? 'size' : 'rate', retryAfterSeconds: limit.retryAfterSeconds };
}

/**
 * What a person reads when the AI service refused on a limit of its own, before
 * any model read the question. Not "that answer could not be used": there was
 * no answer, and asking again at once would be refused the same way.
 *
 * Only what is known is said. The service's Retry-After, when it sent one, is
 * the wait; without one, no wait is promised.
 */
export function serviceLimitMessage(limit: AskLimit): string {
  if (limit.kind === 'size') {
    return 'This question, with the conversation before it, is more than the AI service takes in one go, so it was not answered. Ask it more briefly, or email our team.';
  }
  const s = limit.retryAfterSeconds;
  const when = s === null ? 'Try again later'
    : s <= 60 ? 'Try again in a minute'
      : s < 90 * 60 ? `Try again in about ${Math.ceil(s / 60)} minutes`
        : `Try again in about ${Math.round(s / 3600)} hours`;
  return `The AI service has reached its usage limit for now, so this was not answered. ${when}, or email our team.`;
}

function readHistory(raw: unknown): AskTurn[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_HISTORY) return null;
  const out: AskTurn[] = [];
  for (const t of raw) {
    const turn = t as { from?: unknown; text?: unknown };
    if ((turn.from !== 'person' && turn.from !== 'helper') || typeof turn.text !== 'string' || turn.text.trim() === '' || turn.text.length > MAX_MESSAGE) return null;
    out.push({ from: turn.from, text: turn.text });
  }
  return out;
}

export function registerAsk(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.post('/v1/ask', orgRoute(async ({ tx, request, reply, recordUsage }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'message' && k !== 'page' && k !== 'history');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const message = typeof body['message'] === 'string' ? body['message'].trim() : '';
    if (message === '' || message.length > MAX_MESSAGE) return reply.code(400).send({ error: `Ask in 1 to ${MAX_MESSAGE} characters.` });
    const rawPage = body['page'];
    if (rawPage !== undefined && rawPage !== null && (typeof rawPage !== 'string' || !PAGE_KEY.test(rawPage))) {
      return reply.code(400).send({ error: 'page must be a page key, such as image-workspace.' });
    }
    const history = readHistory(body['history']);
    if (history === null) return reply.code(400).send({ error: `history is at most ${MAX_HISTORY} turns, each from the person or the helper, in 1 to ${MAX_MESSAGE} characters.` });

    const budget = await budgetFor(tx);
    if (budget.used) return reply.code(429).send({ error: 'ai_budget_used', message: aiBudgetUsed(budget), renewsOn: budget.renewsOn });

    const guide = guideFor(typeof rawPage === 'string' ? rawPage : null);
    let outcome;
    try {
      outcome = await runAskReply(message, history, guide);
    } catch (error) {
      if (error instanceof ProviderUnavailableError) {
        return reply.code(503).send({
          error: 'ask_unavailable',
          message: 'The Costume AI helper is not switched on for this studio yet. You can still email our team or ask for a call.',
          detail: error.message,
        });
      }
      throw error;
    }
    const { call } = outcome;
    if (call.inputTokens + call.outputTokens > 0) {
      await recordUsage({ kind: 'ask', inputTokens: call.inputTokens, outputTokens: call.outputTokens, costUsd: call.costUsd });
    }
    if (outcome.kind === 'refused' && call.limit !== undefined) {
      const limit = askLimitOf(call.limit);
      if (limit.retryAfterSeconds !== null) reply.header('retry-after', String(limit.retryAfterSeconds));
      return reply.code(503).send({ error: 'ai_service_limit', limit: limit.kind, retryAfterSeconds: limit.retryAfterSeconds, message: serviceLimitMessage(limit) });
    }
    if (outcome.kind === 'refused') {
      return reply.code(502).send({
        error: 'reply_refused',
        message: 'That answer could not be used. Ask again, or email our team.',
        problems: outcome.problems,
      });
    }
    const goTo = outcome.value.goTo === null ? null : PAGES.find((p) => p.href === outcome.value.goTo) ?? null;
    return {
      answer: outcome.value.answer,
      covered: outcome.value.covered,
      goTo: goTo === null ? null : { href: goTo.href, name: goTo.name },
      model: call.model,
      modelLabel: modelLabel(call.model),
      provider: call.provider,
    };
  }));
}
