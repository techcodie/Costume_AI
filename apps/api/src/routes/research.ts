/**
 * COSTUME AI RESEARCH, AND THE MONTHLY AI BUDGET — Update 5, Prompt 10a.
 *
 *   GET  /v1/knowledge/starter-terms           the 43 starter glossary terms and their categories
 *   GET  /v1/research/search?q=                ranked sources: {kind, id, title, excerpt, href, hits}
 *   POST /v1/research/answer {question, sourceIds?}
 *   GET  /v1/ai-budget                         this month's cap, spend and renewal date
 *   GET  /v1/admin/ai-budgets                  every organisation's (platform administrators)
 *   PUT  /v1/admin/ai-budgets/:orgId {capUsd}  set one, from this month on
 *
 * ── AN ANSWER IS WRITTEN FROM THE SOURCES OR NOT AT ALL ──
 *
 * The answer takes the top twelve sources (or those the person chose from the
 * same search) and asks `research.answer` on Claude Sonnet 5.5. Its citations
 * may only be those sources' labels, and an answer citing anything else is
 * refused whole (`checkResearchAnswer`). A question nothing in the library
 * matches is answered "your library does not answer this" WITHOUT a call:
 * there is nothing to write from, and no money is spent finding that out.
 *
 * Every call is recorded in `usage_events` on its own connection — refused
 * answers too, since a refusal is billed.
 */
import type { FastifyInstance } from 'fastify';
import { ProviderUnavailableError, modelLabel, runResearchAnswer, MAX_RESEARCH_SOURCES } from '@costume/llm';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { AI_BUDGET_KINDS, DEFAULT_TEXT_CAP_USD, budgetFor, researchBudgetUsed } from '../ai-budget.js';
import { limitReply } from '../ai-limits.js';
import { STARTER_CATEGORIES, STARTER_TERMS } from '../knowledge/starter-terms.js';
import type { OrgTx } from '../org-context.js';
import { REASON_REQUIRED, readReason } from '../admin/reason.js';
import { searchLibrary, tsQueryFor, type ResearchHit } from '../research/search.js';
import { gatherSources, readOptions, type Gathered, type ResearchOptions, type SourceDeps } from '../research/sources.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUESTION = 500;

export const NO_WORDS = 'Ask with words that name something, of four letters or more: those are what the search matches. Common words such as “what” and “with” are left out.';

const shown = ({ text: _text, ...hit }: ResearchHit) => hit;

function readQuestion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const q = raw.trim();
  return q === '' || q.length > MAX_QUESTION ? null : q;
}

/** Why a refused answer is not shown, in the words a person reads. */
function refusalSentence(problems: readonly string[]): string {
  if (problems.includes('refusal')) return 'The model declined to answer this question. Nothing was written.';
  if (problems.includes('max_tokens')) return 'The answer was cut off before it finished, so none of it is shown. Ask a narrower question.';
  if (problems.some((p) => p.includes('which is not one of the sources given'))) return 'The answer cited something that is not in your library, so none of it is shown.';
  return 'The answer could not be used, so none of it is shown. Try again.';
}

/** Run a SECURITY DEFINER function in a savepoint, mapping its refusals to statuses (as public-boards.ts does). */
async function viaFunction<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '23514' ? 400 : 0;
    if (status === 0) throw error;
    return reply.code(status).send({ error: e.message ?? 'refused' });
  }
}

/** An attached document this studio does not hold, said as a person reads it. */
const ATTACHMENT_GONE = 'A file attached to this question is not in this studio’s research any more. Attach it again.';

/** The question's own sources (sources.ts), then the library's. */
async function everything(tx: OrgTx, membership: Parameters<typeof searchLibrary>[1], question: string, options: ResearchOptions, deps: SourceDeps, limit?: number): Promise<{ words: string[]; all: ResearchHit[]; gathered: Gathered }> {
  const { words, hits } = await searchLibrary(tx, membership, question, limit);
  const gathered = await gatherSources(tx, question, words, tsQueryFor(words), options, deps);
  return { words, all: [...gathered.hits, ...hits], gathered };
}

/**
 * The research box's routes (sir's 30 November file): a question may carry
 * attachments, a YouTube link, the books and the web (`sources.ts`), on the
 * search and on the answer alike, so a source chosen from one is found again
 * by the other.
 */
export function registerResearch(app: FastifyInstance, orgRoute: OrgRouteWrapper, deps: SourceDeps): void {
  app.get('/v1/knowledge/starter-terms', orgRoute(async () => ({ terms: STARTER_TERMS, categories: STARTER_CATEGORIES })));

  app.get('/v1/research/search', orgRoute(async ({ tx, membership, request, reply }) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    const question = readQuestion(query['q']);
    if (question === null) return reply.code(400).send({ error: `Ask a question of 1 to ${MAX_QUESTION} characters.` });
    const options = readOptions(query, 'query');
    if ('error' in options) return reply.code(400).send({ error: options.error });
    const { words, all, gathered } = await everything(tx, membership, question, options, deps, 100);
    if (gathered.attachments.length !== options.attachments.length) return reply.code(404).send({ error: ATTACHMENT_GONE });
    return {
      question, words, sources: all.map(shown),
      web: gathered.web, youtube: gathered.youtube, books: gathered.books, attachments: gathered.attachments,
    };
  }));

  app.post('/v1/research/answer', orgRoute(async ({ tx, membership, request, reply, recordUsage }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => !['question', 'sourceIds', 'books', 'web', 'attachments', 'youtube'].includes(k));
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const question = readQuestion(body['question']);
    if (question === null) return reply.code(400).send({ error: `Ask a question of 1 to ${MAX_QUESTION} characters.` });
    const rawIds = body['sourceIds'];
    if (rawIds !== undefined && (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_RESEARCH_SOURCES
      || !rawIds.every((id) => typeof id === 'string' && id !== '' && id.length <= 300) || new Set(rawIds).size !== rawIds.length)) {
      return reply.code(400).send({ error: `Choose 1 to ${MAX_RESEARCH_SOURCES} different sources, or none to use the best ${MAX_RESEARCH_SOURCES}.` });
    }
    const options = readOptions(body, 'body');
    if ('error' in options) return reply.code(400).send({ error: options.error });

    const budget = await budgetFor(tx);
    if (budget.used) {
      return reply.code(429).send({ error: 'ai_budget_used', message: researchBudgetUsed(budget), renewsOn: budget.renewsOn });
    }

    // The web is asked again here, not trusted from the browser: a web result is kept nowhere between the two.
    const { words, all, gathered } = await everything(tx, membership, question, options, deps);
    if (gathered.attachments.length !== options.attachments.length) return reply.code(404).send({ error: ATTACHMENT_GONE });
    // No words to match and nothing attached to read: there is nothing to search with.
    if (words.length === 0 && gathered.hits.length === 0) return reply.code(400).send({ error: NO_WORDS });
    let chosen: ResearchHit[];
    if (rawIds === undefined) {
      chosen = all.slice(0, MAX_RESEARCH_SOURCES);
    } else {
      const byId = new Map(all.map((h) => [h.id, h]));
      const missing = (rawIds as string[]).filter((id) => !byId.has(id));
      if (missing.length > 0) {
        const web = missing.some((id) => id.startsWith('web:'));
        return reply.code(400).send({
          error: web
            ? 'A web page you chose is no longer among what the web search finds for this question. Search again and choose from what it finds.'
            : `Not found in your library for this question: ${missing.join(', ')}. Search again and choose from what it finds.`,
        });
      }
      chosen = (rawIds as string[]).flatMap((id) => { const h = byId.get(id); return h === undefined ? [] : [h]; });
    }
    if (chosen.length === 0) {
      // Nothing to write from: said without a call, and nothing spent.
      return { question, unanswerable: true, paragraphs: [], sources: [], model: null, modelLabel: null, provider: null };
    }

    const labelled = chosen.map((h, i) => ({ ...h, label: `S${i + 1}` }));
    let outcome;
    try {
      outcome = await runResearchAnswer(question, labelled.map((h) => ({ label: h.label, kind: h.kind, title: h.title, text: h.text })));
    } catch (error) {
      if (error instanceof ProviderUnavailableError) {
        return reply.code(503).send({ error: 'research_unavailable', message: 'Written answers are not switched on for this studio yet. The passages above are what your library and books say, each opening where it came from.', detail: error.message });
      }
      throw error;
    }
    const { call } = outcome;
    // Recorded whenever the model was reached: a refusal and an unusable answer were billed too.
    if (call.inputTokens + call.outputTokens > 0) {
      await recordUsage({ kind: 'research', inputTokens: call.inputTokens, outputTokens: call.outputTokens, costUsd: call.costUsd });
    }
    if (outcome.kind === 'refused') {
      const limited = limitReply(call);
      if (limited !== null) return reply.code(limited.status).send(limited.body);
      return reply.code(502).send({ error: 'answer_refused', message: refusalSentence(outcome.problems), problems: outcome.problems });
    }
    return {
      question,
      unanswerable: outcome.value.unanswerable,
      paragraphs: outcome.value.paragraphs,
      sources: labelled.map(({ text: _text, ...h }) => h),
      model: call.model,
      modelLabel: modelLabel(call.model),
      provider: call.provider,
    };
  }));

  app.get('/v1/ai-budget', orgRoute(async ({ tx }) => budgetFor(tx)));

  app.get('/v1/admin/ai-budgets', orgRoute(async ({ tx, reply }) => {
    const done = await viaFunction(tx, reply, async (sp) => sp<{ org_id: string; org_name: string; cap_usd: string | null; spent_usd: string; unpriced: string }[]>`
      select * from app.ai_budgets_overview(${[...AI_BUDGET_KINDS]}::text[])`);
    if (!Array.isArray(done)) return done;
    return {
      defaultCapUsd: DEFAULT_TEXT_CAP_USD,
      orgs: done.map((r) => ({
        orgId: r.org_id,
        name: r.org_name,
        capUsd: r.cap_usd === null ? DEFAULT_TEXT_CAP_USD : Number(r.cap_usd),
        capIsDefault: r.cap_usd === null,
        spentUsd: Number(r.spent_usd),
        unpriced: Number(r.unpriced),
      })),
    };
  }));

  app.put('/v1/admin/ai-budgets/:orgId', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'There is no such organisation.' });
    // Prompt 16: a reason with every change, kept in admin_audit (0133).
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'capUsd' && k !== 'reason');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const cap = body['capUsd'];
    // "To the cent", allowing for binary fractions: 10.1 * 100 is 1009.9999999999999.
    if (typeof cap !== 'number' || !Number.isFinite(cap) || cap < 0 || cap > 100_000 || Math.abs(cap * 100 - Math.round(cap * 100)) > 1e-6) {
      return reply.code(400).send({ error: 'The cap is US dollars from 0 to 100,000, to the cent.' });
    }
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.set_org_ai_budget(${orgId}::uuid, ${cap}, ${reason})`; return 'ok'; });
    return done === 'ok' ? { orgId, capUsd: cap } : done;
  }));
}
