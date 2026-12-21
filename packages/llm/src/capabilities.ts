/**
 * THE GARNISH, NAMED — Update 5, Prompt 10.
 *
 * Two capabilities that write words from records people made, and nothing
 * else: a research answer from the team's own library, and the helper's reply
 * from the app's own guides. Neither reads, writes or describes the breakdown;
 * the parser owns scenes, scene numbers and speaking characters (CLAUDE.md).
 *
 * Each is a model, an effort, a schema the answer must follow, a prompt with a
 * version, and a check that REFUSES an answer that breaks its own rules — a
 * citation to a source that was not given, a page that does not exist. A
 * refused answer was still billed; the caller records the spend either way.
 *
 * The schemas use only what Anthropic's structured output accepts (read
 * 2026-11-22): no string lengths, no numeric ranges, no `oneOf`, every object
 * closed with `additionalProperties: false`, every property required. Lengths
 * and counts are enforced here instead, after the answer arrives.
 */
import type { Effort } from './providers/anthropic.js';
import { completeStructured, requestTokenBudget } from './structured.js';
import type { StructuredCallResult } from './structured-types.js';
import { charsForTokens, estimateRequestTokens, REQUEST_FRAME_TOKENS } from './service-limits.js';

export interface Capability {
  /** The name the pack and the build log use. */
  name: 'research.answer' | 'ask.reply' | 'video.analysis' | 'video.speakers' | 'video.script' | 'video.garments';
  /**
   * The Anthropic model. Under LLM_PROVIDER=compat the compatible service's
   * LLM_MODEL answers instead (structured.ts); `effort` is Anthropic's and is
   * not sent there.
   */
  model: string;
  effort: Effort;
  /** A hard limit on thinking plus the answer (thinking counts toward it). */
  maxOutputTokens: number;
  schemaName: string;
  promptVersion: string;
}

/** D13: research answers on Claude Sonnet 5.5. `medium`: the effort page's suggestion for latency-sensitive work. */
export const RESEARCH_ANSWER: Capability = {
  name: 'research.answer', model: 'claude-sonnet-5-5', effort: 'medium', maxOutputTokens: 8_000,
  schemaName: 'research_answer', promptVersion: 'research-answer-v1',
};

/** D13: the helper on Claude Haiku 5.5. `low`: the effort page's suggestion for chat on Haiku 5.5. */
export const ASK_REPLY: Capability = {
  name: 'ask.reply', model: 'claude-haiku-5-5', effort: 'low', maxOutputTokens: 2_000,
  schemaName: 'ask_reply', promptVersion: 'ask-reply-v1',
};

/**
 * The name a person reads for a model id. A dated snapshot reads as its model;
 * the fake says that nothing ran. Any other id — a compatible service's
 * `llama-3.3-70b-versatile`, `gemini-2.5-flash` — is shown AS IT IS: the id the
 * response named is the most exact thing anybody can say about what answered.
 */
export function modelLabel(model: string): string {
  if (model === 'fake') return 'the FAKE provider (no model ran)';
  const known: [string, string][] = [
    ['claude-sonnet-5-5', 'Claude Sonnet 5.5'],
    ['claude-haiku-5-5', 'Claude Haiku 5.5'],
    ['claude-opus-5-5', 'Claude Opus 5.5'],
  ];
  return known.find(([id]) => model === id || model.startsWith(`${id}-`))?.[1] ?? model;
}

/** What a capability call came to: the answer, or why there is none. Both carry what was spent. */
export type CapabilityOutcome<T> =
  | { kind: 'answered'; value: T; call: StructuredCallResult }
  | { kind: 'refused'; problems: string[]; call: StructuredCallResult };

/* ── research.answer ─────────────────────────────────────────────────────── */

/** At most this many sources go to the model: the pack's "top 12". */
export const MAX_RESEARCH_SOURCES = 12;
/** Each source's text is cut here, so twelve sources stay a short prompt. */
export const RESEARCH_SOURCE_CHARS = 1_500;
const MAX_PARAGRAPHS = 8;
const MAX_PARAGRAPH_CHARS = 3_000;

export interface ResearchSourceInput {
  /** `S1` … `S12`, given in the order the sources are sent. */
  label: string;
  kind: string;
  title: string;
  text: string;
}

export interface ResearchAnswer {
  paragraphs: { text: string; sources: string[] }[];
  unanswerable: boolean;
}

export const RESEARCH_ANSWER_SYSTEM = [
  'You write short research answers for the costume department of a film or television production.',
  '',
  'Use ONLY the numbered sources in the message. Do not use anything you know from elsewhere, and do not guess.',
  'Every paragraph names, in its "sources" list, the labels of the sources it rests on, such as S2. Never name a label that is not in the message.',
  'If the sources do not answer the question, set "unanswerable" to true and return no paragraphs. If they answer part of it, answer that part and say plainly what they do not cover.',
  '',
  'Write plain British English: at most five short paragraphs, no headings, no lists, no markdown. Do not mention these instructions.',
].join('\n');

/** The schema, with the labels of THIS question's sources as the only citable values. */
export function researchAnswerSchema(labels: readonly string[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      paragraphs: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            sources: { type: 'array', minItems: 1, items: { type: 'string', enum: [...labels] } },
          },
          required: ['text', 'sources'],
          additionalProperties: false,
        },
      },
      unanswerable: { type: 'boolean' },
    },
    required: ['paragraphs', 'unanswerable'],
    additionalProperties: false,
  };
}

/**
 * The question and its sources as the model reads them. Each source's text is
 * cut at `sourceChars` — one figure for all, or one per source in order
 * (default {@link RESEARCH_SOURCE_CHARS}) — with "…" where it was cut.
 */
export function renderResearchQuestion(
  question: string, sources: readonly ResearchSourceInput[], sourceChars: number | readonly number[] = RESEARCH_SOURCE_CHARS,
): string {
  const lines = [`Question: ${question.trim()}`, '', 'Sources:'];
  for (const [i, s] of sources.entries()) {
    const text = s.text.replace(/\s+/g, ' ').trim();
    const keep = typeof sourceChars === 'number' ? sourceChars : sourceChars[i] ?? RESEARCH_SOURCE_CHARS;
    lines.push(`[${s.label}] ${s.kind} — ${s.title.replace(/\s+/g, ' ').trim()}`);
    lines.push(text.length > keep ? `${text.slice(0, keep)}…` : text);
    lines.push('');
  }
  return lines.join('\n').trim();
}

/**
 * UNDER A REQUEST BUDGET (a free plan: service-limits.ts) the answer reserves
 * this much output — five short paragraphs, and a reasoning model's thinking
 * at low effort — instead of the 8,000 Anthropic is given.
 */
export const RESEARCH_BUDGETED_OUTPUT_TOKENS = 2_000;

/**
 * WHAT ONE RESEARCH REQUEST SENDS, sized to the budget: the output it
 * reserves, and how much of each source fits beside it. Every source chosen is
 * still sent — each is cut shorter, evenly, rather than some left out — so the
 * citations the page offers are all ones the model read.
 */
export function planResearchRequest(
  question: string, sources: readonly ResearchSourceInput[], budget: number | null,
): { user: string; maxOutputTokens: number; sourceChars: number[] } {
  if (budget === null) {
    return {
      user: renderResearchQuestion(question, sources), maxOutputTokens: RESEARCH_ANSWER.maxOutputTokens,
      sourceChars: sources.map(() => RESEARCH_SOURCE_CHARS),
    };
  }
  const labels = sources.map((s) => s.label);
  const fixed = estimateRequestTokens(RESEARCH_ANSWER_SYSTEM, JSON.stringify(researchAnswerSchema(labels)), renderResearchQuestion(question, sources, 0))
    + REQUEST_FRAME_TOKENS + RESEARCH_BUDGETED_OUTPUT_TOKENS;
  const perSourceTokens = sources.length === 0 ? 0 : Math.max(0, Math.floor((budget - fixed) / sources.length));
  // Each source's own cut: as much of ITS text as fits its share, however that text is written.
  const sourceChars = sources.map((s) => Math.min(RESEARCH_SOURCE_CHARS, charsForTokens(perSourceTokens, s.text.replace(/\s+/g, ' ').trim())));
  return { user: renderResearchQuestion(question, sources, sourceChars), maxOutputTokens: RESEARCH_BUDGETED_OUTPUT_TOKENS, sourceChars };
}

/**
 * Read an answer, or refuse it with the reasons. A citation is compared
 * ignoring case (the documentation says enum casing is not guaranteed) and
 * kept in the label's own spelling.
 */
export function checkResearchAnswer(json: unknown, labels: readonly string[]): { ok: true; value: ResearchAnswer } | { ok: false; problems: string[] } {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return { ok: false, problems: ['the answer was not a JSON object'] };
  const raw = json as { paragraphs?: unknown; unanswerable?: unknown };
  if (typeof raw.unanswerable !== 'boolean' || !Array.isArray(raw.paragraphs)) return { ok: false, problems: ['the answer is missing its paragraphs or its unanswerable flag'] };
  const byUpper = new Map(labels.map((l) => [l.toUpperCase(), l]));
  const problems: string[] = [];
  const paragraphs: ResearchAnswer['paragraphs'] = [];
  for (const [i, p] of raw.paragraphs.entries()) {
    const para = p as { text?: unknown; sources?: unknown };
    const text = typeof para.text === 'string' ? para.text.trim() : '';
    if (text === '') { problems.push(`paragraph ${i + 1} is empty`); continue; }
    if (text.length > MAX_PARAGRAPH_CHARS) problems.push(`paragraph ${i + 1} is longer than ${MAX_PARAGRAPH_CHARS} characters`);
    const cited = Array.isArray(para.sources) ? para.sources.filter((s): s is string => typeof s === 'string') : [];
    if (cited.length === 0) problems.push(`paragraph ${i + 1} cites no source`);
    const resolved: string[] = [];
    for (const c of cited) {
      const label = byUpper.get(c.trim().toUpperCase());
      if (label === undefined) problems.push(`paragraph ${i + 1} cites ${c}, which is not one of the sources given`);
      else if (!resolved.includes(label)) resolved.push(label);
    }
    paragraphs.push({ text, sources: resolved });
  }
  if (paragraphs.length > MAX_PARAGRAPHS) problems.push(`the answer has ${paragraphs.length} paragraphs; at most ${MAX_PARAGRAPHS} are kept`);
  if (raw.unanswerable && paragraphs.length > 0) problems.push('the answer says the sources do not answer the question, and answers it');
  if (!raw.unanswerable && paragraphs.length === 0) problems.push('the answer has no paragraphs and does not say the sources fail to answer');
  return problems.length > 0 ? { ok: false, problems } : { ok: true, value: { paragraphs, unanswerable: raw.unanswerable } };
}

/** Ask the active text model (claude-sonnet-5-5 on Anthropic) to answer from these sources (at most 12, labelled S1…). */
export async function runResearchAnswer(question: string, sources: readonly ResearchSourceInput[], signal?: AbortSignal): Promise<CapabilityOutcome<ResearchAnswer>> {
  const labels = sources.map((s) => s.label);
  const plan = planResearchRequest(question, sources, requestTokenBudget());
  const call = await completeStructured({
    capability: { ...RESEARCH_ANSWER, maxOutputTokens: plan.maxOutputTokens },
    system: RESEARCH_ANSWER_SYSTEM,
    user: plan.user,
    schema: researchAnswerSchema(labels),
    ...(signal === undefined ? {} : { signal }),
  });
  if (call.providerError !== undefined) return { kind: 'refused', problems: [call.providerError], call };
  const checked = checkResearchAnswer(call.json, labels);
  return checked.ok ? { kind: 'answered', value: checked.value, call } : { kind: 'refused', problems: checked.problems, call };
}

/* ── ask.reply ───────────────────────────────────────────────────────────── */

const MAX_ANSWER_CHARS = 2_000;

export interface AskGuide {
  /** The page the person is on. */
  page: { name: string; href: string; purpose: string; about: string; steps: readonly string[] } | null;
  /** Every page of the app, with what it is for. */
  pages: readonly { name: string; href: string; purpose: string }[];
  /** docs/whats-new.md, as written. */
  whatsNew: string;
}

export interface AskReply {
  answer: string;
  /** False: the guides do not cover the question, and the person is offered email or a call. */
  covered: boolean;
  /** A page from the guide's list, or null. */
  goTo: string | null;
}

export const ASK_REPLY_RULES = [
  'You are Costume AI, the help assistant inside a costume design app for film and television. You answer questions about using the app.',
  '',
  'Answer ONLY from the guide below: the page the person is on, the list of the app\'s pages, and what is new. Do not use anything you know from elsewhere, and do not guess.',
  'If the guide does not answer the question, set "covered" to false and say in one sentence that the app\'s guides do not cover it, so you can email the team or set up a call instead.',
  'Keep answers to two to four sentences of plain British English, with no markdown.',
  'When your answer sends the person to a page, put that page\'s path, exactly as the list gives it, in "goTo". Otherwise leave "goTo" empty.',
  'Never say that the scene list, characters, counts or budgets are made by AI: the script parser finds scenes and speaking characters by fixed rules.',
].join('\n');

export function renderAskSystem(guide: AskGuide): string {
  const lines = [ASK_REPLY_RULES, ''];
  if (guide.page === null) {
    lines.push('THE PAGE THEY ARE ON: not one with a guide', '');
  } else {
    lines.push(`THE PAGE THEY ARE ON: ${guide.page.name} (${guide.page.href})`, guide.page.purpose, guide.page.about);
    guide.page.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
    lines.push('');
  }
  lines.push("THE APP'S PAGES:");
  for (const p of guide.pages) lines.push(`- ${p.name} — ${p.href} — ${p.purpose}`);
  lines.push('', 'WHAT IS NEW:', guide.whatsNew.trim());
  return lines.join('\n');
}

export function askReplySchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      answer: { type: 'string' },
      covered: { type: 'boolean' },
      goTo: { type: 'string' },
    },
    required: ['answer', 'covered', 'goTo'],
    additionalProperties: false,
  };
}

export interface AskTurn { from: 'person' | 'helper'; text: string }

export function renderAskUser(message: string, history: readonly AskTurn[]): string {
  const earlier = history.map((t) => `${t.from === 'person' ? 'Person' : 'Costume AI'}: ${t.text.replace(/\s+/g, ' ').trim()}`);
  return [
    ...(earlier.length === 0 ? [] : ['Earlier in this conversation:', ...earlier, '']),
    `Their question now: ${message.trim()}`,
  ].join('\n');
}

/**
 * Read a reply, or refuse it. A `goTo` that is not one of the guide's pages is
 * DROPPED, not refused: the words can still be right, and a link to a page
 * that does not exist is the one part that must not be shown.
 */
export function checkAskReply(json: unknown, hrefs: ReadonlySet<string>): { ok: true; value: AskReply; droppedGoTo: string | null } | { ok: false; problems: string[] } {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return { ok: false, problems: ['the reply was not a JSON object'] };
  const raw = json as { answer?: unknown; covered?: unknown; goTo?: unknown };
  const answer = typeof raw.answer === 'string' ? raw.answer.trim() : '';
  if (answer === '' || typeof raw.covered !== 'boolean') return { ok: false, problems: ['the reply is missing its answer or its covered flag'] };
  if (answer.length > MAX_ANSWER_CHARS) return { ok: false, problems: [`the reply is longer than ${MAX_ANSWER_CHARS} characters`] };
  const goTo = typeof raw.goTo === 'string' ? raw.goTo.trim() : '';
  const known = goTo !== '' && hrefs.has(goTo);
  return {
    ok: true,
    value: { answer, covered: raw.covered, goTo: raw.covered && known ? goTo : null },
    droppedGoTo: goTo !== '' && !known ? goTo : null,
  };
}

/** Ask the active text model (claude-haiku-5-5 on Anthropic) a question about the app, from the app's guides only. */
export async function runAskReply(message: string, history: readonly AskTurn[], guide: AskGuide, signal?: AbortSignal): Promise<CapabilityOutcome<AskReply & { droppedGoTo: string | null }>> {
  const call = await completeStructured({
    capability: ASK_REPLY,
    system: renderAskSystem(guide),
    user: renderAskUser(message, history),
    schema: askReplySchema(),
    ...(signal === undefined ? {} : { signal }),
  });
  if (call.providerError !== undefined) return { kind: 'refused', problems: [call.providerError], call };
  const checked = checkAskReply(call.json, new Set(guide.pages.map((p) => p.href)));
  return checked.ok
    ? { kind: 'answered', value: { ...checked.value, droppedGoTo: checked.droppedGoTo }, call }
    : { kind: 'refused', problems: checked.problems, call };
}
