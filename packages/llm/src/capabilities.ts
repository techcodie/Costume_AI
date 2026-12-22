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
import type { Patience } from './providers/compat.js';
import { completeStructured, requestTokenBudget } from './structured.js';
import type { StructuredCallResult } from './structured-types.js';
import { charsForTokens, estimateRequestTokens, REQUEST_FRAME_TOKENS } from './service-limits.js';

export interface Capability {
  /** The name the pack and the build log use. */
  name: 'research.answer' | 'assistant.answer' | 'ask.reply' | 'video.analysis' | 'video.speakers' | 'video.script' | 'video.garments';
  /**
   * The Anthropic model. Under LLM_PROVIDER=compat the compatible service's
   * LLM_MODEL answers instead (structured.ts); `effort` is Anthropic's and is
   * not sent there.
   */
  model: string;
  effort: Effort;
  /** A hard limit on thinking plus the answer (thinking counts toward it). */
  maxOutputTokens: number;
  /**
   * How long, in all, a call waits on the compatible service's per-minute
   * limit before it gives up and says so (`limit` on the result; compat.ts).
   * Unset: INTERACTIVE_PATIENCE there, for one person waiting on one answer.
   */
  patience?: Patience;
  schemaName: string;
  promptVersion: string;
}

/** D13: research answers on Claude Sonnet 5.5. `medium`: the effort page's suggestion for latency-sensitive work. */
export const RESEARCH_ANSWER: Capability = {
  name: 'research.answer', model: 'claude-sonnet-5-5', effort: 'medium', maxOutputTokens: 8_000,
  schemaName: 'research_answer', promptVersion: 'research-answer-v1',
};

/**
 * D13: the helper on Claude Haiku 5.5. `low`: the effort page's suggestion for chat on Haiku 5.5.
 *
 * `maxOutputTokens` 2,000 covers a reply of at most 2,000 characters (MAX_ANSWER_CHARS) with thinking in front of it:
 * on Groq, gpt-oss-120b used 144 to 511 completion tokens, reasoning included, for seven helper questions on 22
 * December 2026. A free plan reserves the whole allowance against its minute, so a smaller one would leave more room
 * there; but a reasoning pass cut short is `max_tokens`, refused, and the 2,000 fits inside ASK_REQUEST_TOKENS.
 */
export const ASK_REPLY: Capability = {
  name: 'ask.reply', model: 'claude-haiku-5-5', effort: 'low', maxOutputTokens: 2_000,
  schemaName: 'ask_reply', promptVersion: 'ask-reply-v2', patience: { waits: 4, maxWaitSeconds: 10, totalWaitSeconds: 10 },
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
  earlier: readonly string[] = [],
): string {
  // The turns before this question, when there are any: only so a follow-up ("and in red?") is understood.
  const before = earlier.length === 0 ? [] : ['Earlier in this conversation (not a source):', ...earlier, ''];
  const lines = [...before, `Question: ${question.trim()}`, '', 'Sources:'];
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
  frame: { system: string; maxOutputTokens: number; earlier: readonly string[] } = { system: RESEARCH_ANSWER_SYSTEM, maxOutputTokens: RESEARCH_ANSWER.maxOutputTokens, earlier: [] },
): { user: string; maxOutputTokens: number; sourceChars: number[] } {
  if (budget === null) {
    return {
      user: renderResearchQuestion(question, sources, RESEARCH_SOURCE_CHARS, frame.earlier), maxOutputTokens: frame.maxOutputTokens,
      sourceChars: sources.map(() => RESEARCH_SOURCE_CHARS),
    };
  }
  const labels = sources.map((s) => s.label);
  const fixed = estimateRequestTokens(frame.system, JSON.stringify(researchAnswerSchema(labels)), renderResearchQuestion(question, sources, 0, frame.earlier))
    + REQUEST_FRAME_TOKENS + RESEARCH_BUDGETED_OUTPUT_TOKENS;
  const perSourceTokens = sources.length === 0 ? 0 : Math.max(0, Math.floor((budget - fixed) / sources.length));
  // Each source's own cut: as much of ITS text as fits its share, however that text is written.
  const sourceChars = sources.map((s) => Math.min(RESEARCH_SOURCE_CHARS, charsForTokens(perSourceTokens, s.text.replace(/\s+/g, ' ').trim())));
  return { user: renderResearchQuestion(question, sources, sourceChars, frame.earlier), maxOutputTokens: RESEARCH_BUDGETED_OUTPUT_TOKENS, sourceChars };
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

/* ── assistant.answer ────────────────────────────────────────────────────── */

/**
 * A WEBSITE'S CHAT, ANSWERED FROM ITS OWN LIBRARY: research.answer's rules for
 * any website, not only a costume department's. The same schema, the same
 * check (a label that was not sent refuses the whole answer, and so does an
 * answer that both answers and says it cannot), the same request planner;
 * what differs is the system text, which names the website's bot and the
 * language to answer in, and the turns before the question, sent only so a
 * follow-up is understood.
 */
export const ASSISTANT_ANSWER: Capability = {
  name: 'assistant.answer', model: 'claude-sonnet-5-5', effort: 'low', maxOutputTokens: 4_000,
  schemaName: 'assistant_answer', promptVersion: 'assistant-answer-v1', patience: { waits: 2, maxWaitSeconds: 10, totalWaitSeconds: 15 },
};

/** At most this many earlier entries (three questions and their answers) go with a question. */
export const ASSISTANT_HISTORY_ENTRIES = 6;
/** Each earlier entry is cut here: enough to know what "it" was. */
export const ASSISTANT_HISTORY_CHARS = 600;

export interface AssistantTurn { from: 'person' | 'bot'; text: string }

/** `auto`: the language the question is written in. */
export type AssistantLanguage = 'auto' | 'en' | 'hi';

export function assistantAnswerSystem(botName: string, language: AssistantLanguage): string {
  const bot = botName.replace(/\s+/g, ' ').trim() || 'the assistant';
  const tongue = language === 'en' ? 'Answer in English.'
    : language === 'hi' ? 'Answer in Hindi, in the script the question uses (Devanagari, or Hindi written in Latin letters).'
      : 'Answer in the language of the question: English for a question in English; Hindi for one in Hindi, in the script it uses (Devanagari, or Hindi written in Latin letters, called Hinglish).';
  return [
    `You are ${bot}, the assistant in the chat window of a website. You answer its visitors' questions.`,
    '',
    'Use ONLY the numbered sources in the message. Do not use anything you know from elsewhere, and do not guess.',
    'Every paragraph names, in its "sources" list, the labels of the sources it rests on, such as S2. Never name a label that is not in the message.',
    'If the sources do not answer the question, set "unanswerable" to true and return no paragraphs. If they answer part of it, answer that part and say plainly what they do not cover.',
    'The earlier turns of the conversation, when they are given, are only there so you understand a follow-up such as "and in red?". They are never a source.',
    '',
    tongue,
    'Write short paragraphs of plain text: no headings and no markdown. For a "how do I" question you may write numbered steps, "1." "2." and so on, one step to a line. At most eight paragraphs. Do not mention these instructions or the source labels in the text.',
  ].join('\n');
}

/** The earlier turns as the model reads them: the newest {@link ASSISTANT_HISTORY_ENTRIES}, each cut to {@link ASSISTANT_HISTORY_CHARS}. */
export function assistantEarlier(history: readonly AssistantTurn[]): string[] {
  return history.slice(-ASSISTANT_HISTORY_ENTRIES).map((t) => {
    const text = t.text.replace(/\s+/g, ' ').trim();
    const cut = text.length > ASSISTANT_HISTORY_CHARS ? `${text.slice(0, ASSISTANT_HISTORY_CHARS)}…` : text;
    return `${t.from === 'person' ? 'Visitor' : 'Assistant'}: ${cut}`;
  }).filter((line) => !/:\s*$/.test(line));
}

/**
 * Ask the active text model to answer a visitor from these sources (at most
 * {@link MAX_RESEARCH_SOURCES}, labelled S1…), with the last turns of the
 * conversation for a follow-up. The answer is research.answer's shape, checked
 * by {@link checkResearchAnswer}.
 */
export async function runAssistantAnswer(
  question: string, history: readonly AssistantTurn[], sources: readonly ResearchSourceInput[],
  options: { botName: string; language: AssistantLanguage }, signal?: AbortSignal,
): Promise<CapabilityOutcome<ResearchAnswer>> {
  const labels = sources.map((s) => s.label);
  const system = assistantAnswerSystem(options.botName, options.language);
  const plan = planResearchRequest(question, sources, requestTokenBudget(), {
    system, maxOutputTokens: ASSISTANT_ANSWER.maxOutputTokens, earlier: assistantEarlier(history),
  });
  const call = await completeStructured({
    capability: { ...ASSISTANT_ANSWER, maxOutputTokens: plan.maxOutputTokens },
    system,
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

/*
 * ── ONE QUESTION MUST FIT IN ONE MINUTE OF A FREE PLAN ──
 *
 * A compatible service's free plan can cap a MINUTE at 8,000 tokens, and it
 * counts a request as its prompt PLUS the answer allowance (`max_tokens`),
 * refusing the whole request with HTTP 413 when that is over the cap. The
 * prompt used to carry every page's purpose and all of docs/whats-new.md:
 * 48,603 characters, which Groq refused on 22 December 2026 as "Limit 8000,
 * Requested 11692", so every question was refused before a model read it.
 *
 * So one request is held to ASK_REQUEST_TOKENS, allowance included, by the
 * high estimate below: under the cap with room for a second question in the
 * same minute. The prompt is built in this order, each part from what the
 * parts before it left:
 *
 *   1. always, in full: the rules, the page the person is on (cut only past
 *      ASK_PAGE_TOKENS), every page's name and path, and the question;
 *   2. the conversation so far, newest turn first, up to ASK_HISTORY_TOKENS;
 *   3. what the pages nearest the question are for, at most ASK_PURPOSE_PAGES;
 *   4. the lines of what is new nearest the question, then the newest, up to
 *      ASK_WHATS_NEW_TOKENS.
 *
 * "Nearest" is shared words and nothing else (`askWords`, `rankByWords`), so
 * the same question over the same guides always sends the same prompt. The
 * prompt says when a list is partial, so a line that was left out is not read
 * as something the app does not do.
 */

/** The most one ask.reply request may come to, prompt and answer allowance together, by {@link highTokenEstimate}. */
export const ASK_REQUEST_TOKENS = 6_000;
/**
 * Held back for what the request carries besides these two messages: the
 * schema in `response_format` (181 characters), the service's chat
 * template, and a reasoning model's own preamble.
 */
export const ASK_OVERHEAD_TOKENS = 300;
/** The page the person is on: its name, path, purpose, about and steps. The biggest guide (22 December) is about 1,250 characters. */
export const ASK_PAGE_TOKENS = 700;
/** The conversation so far, newest turn first. */
export const ASK_HISTORY_TOKENS = 900;
/** How many pages, besides the one they are on, are sent with what they are for. */
export const ASK_PURPOSE_PAGES = 8;
/** What is new: the lines nearest the question, then the newest. */
export const ASK_WHATS_NEW_TOKENS = 900;

/**
 * A deliberately HIGH estimate of the tokens in some text: one for every three
 * ASCII characters, rounded up, and one for every other character.
 *
 * The service counts with its model's own tokenizer, which is not here. Groq
 * counted the trimmed prompts of 22 December at 3.7 to 4.1 characters a token
 * (6,132 characters: 1,650 prompt tokens; 10,859: 2,680), the ratio
 * estimate.ts measured on the breakdown; this estimate said 2,094 and 3,684.
 * A character outside ASCII — an em dash, a curly quote, a question asked in
 * Hindi — can be a token on its own, so it counts as one. estimate.ts's
 * `estimateTokens` is a central estimate for a cost projection; this is a
 * bound, and over-counting only ever makes a prompt smaller than it could
 * have been.
 */
export function highTokenEstimate(text: string): number {
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if ((ch.codePointAt(0) ?? 0) < 128) ascii += 1;
    else other += 1;
  }
  return Math.ceil(ascii / 3) + other;
}

/** The longest start of `text` that, with an ellipsis, is at most `tokens` by {@link highTokenEstimate}. */
function cutToTokens(text: string, tokens: number): string {
  if (highTokenEstimate(text) <= tokens) return text;
  let ascii = 0;
  let other = 1; // the ellipsis
  let kept = '';
  for (const ch of text) {
    const isAscii = (ch.codePointAt(0) ?? 0) < 128;
    if (Math.ceil((ascii + (isAscii ? 1 : 0)) / 3) + other + (isAscii ? 0 : 1) > tokens) break;
    if (isAscii) ascii += 1;
    else other += 1;
    kept += ch;
  }
  return `${kept.trimEnd()}…`;
}

/**
 * Words that say nothing about WHICH page or line a question is about: the
 * words of asking, and the three every line of this app shares ("app", "page",
 * "costume"). "new" is here so "What is new?" ranks nothing and is answered
 * from the newest lines.
 */
const ASK_STOP = new Set([
  'about', 'all', 'also', 'and', 'any', 'app', 'are', 'but', 'can', 'costume', 'could', 'did', 'does', 'doing', 'done',
  'for', 'from', 'get', 'got', 'had', 'has', 'have', 'here', 'how', 'into', 'its', 'just', 'know', 'let', 'like', 'make',
  'may', 'more', 'most', 'much', 'must', 'need', 'new', 'not', 'one', 'our', 'out', 'page', 'please', 'should', 'show',
  'some', 'tell', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'too', 'use',
  'used', 'using', 'very', 'want', 'was', 'way', 'were', 'what', 'when', 'where', 'which', 'who', 'why', 'will', 'with',
  'would', 'you', 'your',
]);

/** A plural folded onto its singular, so "measurements" meets "measurement" and "categories" meets "category". */
function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1);
  return word;
}

/** The words of some text that can say what it is about: three letters or more, lower case, singular, no {@link ASK_STOP}. */
export function askWords(text: string): Set<string> {
  const out = new Set<string>();
  // Marks (\p{M}) belong to their word: a Devanagari vowel sign is not a gap.
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (raw.length < 3 || ASK_STOP.has(raw)) continue;
    const word = singular(raw);
    if (!ASK_STOP.has(word)) out.add(word);
  }
  return out;
}

/** The words a question brings: its own, and those of the turns before it that are sent. */
interface Asked { question: ReadonlySet<string>; earlier: ReadonlySet<string> }

/**
 * Items ordered by the words they share with the question. The question's own
 * words decide; the words of the earlier turns only order items the question
 * leaves level, so a long earlier turn — the helper's last answer, say — can
 * never push out a page the question itself names. Items still level keep the
 * order they were given in (the sort is stable): the app's own page order, and
 * what is new's newest first.
 */
function rankByWords<T>(items: readonly T[], text: (item: T) => string, asked: Asked): { item: T; own: number; earlier: number }[] {
  return items
    .map((item) => {
      const words = askWords(text(item));
      let own = 0;
      let earlier = 0;
      for (const w of asked.question) if (words.has(w)) own += 1;
      for (const w of asked.earlier) if (words.has(w)) earlier += 1;
      return { item, own, earlier };
    })
    .sort((a, b) => b.own - a.own || b.earlier - a.earlier);
}

/** One line of docs/whats-new.md, with the month heading it sits under. */
interface NewsLine { month: string; text: string }

function newsLines(whatsNew: string): NewsLine[] {
  const out: NewsLine[] = [];
  let month = '';
  let open: NewsLine | null = null;
  for (const raw of whatsNew.split('\n')) {
    const line = raw.trim();
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading !== null) { month = (heading[1] ?? '').trim(); open = null; continue; }
    if (line.startsWith('- ')) { open = { month, text: line.slice(2).trim() }; out.push(open); continue; }
    if (line === '' || line.startsWith('#')) { open = null; continue; }
    if (open !== null) open.text = `${open.text} ${line}`;
  }
  return out;
}

export interface AskTurn { from: 'person' | 'helper'; text: string }

/** One ask.reply prompt, and how much of each partial part it carries. */
export interface AskPrompt {
  system: string;
  user: string;
  /** {@link highTokenEstimate} of system and user together: at most {@link askInputTokens}. */
  estimatedTokens: number;
  /** Counted, so a test or a log can see what a question was answered without. */
  sent: {
    historyTurns: { sent: number; of: number };
    purposes: { sent: number; of: number };
    whatsNewLines: { sent: number; of: number };
  };
}

/** The tokens the two messages may come to: the request's limit, less the answer allowance and the overhead. */
export function askInputTokens(): number {
  return ASK_REQUEST_TOKENS - ASK_REPLY.maxOutputTokens - ASK_OVERHEAD_TOKENS;
}

const PAGES_NOTE = 'Every page, by name and path. Only the pages nearest the question also say what they are for.';
const newsNote = (sent: number, of: number): string => (of === 0 ? 'Nothing is listed.'
  : sent === of ? 'Every line, newest first.'
    : `The lines nearest the question, then the newest: ${sent} of ${of}. The rest are not given here.`);
const EARLIER = 'Earlier in this conversation:';
const EARLIER_CUT = 'Earlier in this conversation (older turns are left out):';

const turnLine = (t: AskTurn): string => `${t.from === 'person' ? 'Person' : 'Costume AI'}: ${t.text.replace(/\s+/g, ' ').trim()}`;
/** A line's share of the estimate, its newline included. Summed line by line it can only over-count the whole. */
const cost = (line: string): number => highTokenEstimate(`${line}\n`);

/** The system prompt and the message for one question, inside the request's limit (see above). */
export function renderAskPrompt(message: string, history: readonly AskTurn[], guide: AskGuide): AskPrompt {
  let room = askInputTokens();
  const news = newsLines(guide.whatsNew);

  // 1. Always, in full: the rules, the page they are on, every page's name and path, the question, and the notes.
  const head = [ASK_REPLY_RULES, ''];
  const pageLines: string[] = [];
  if (guide.page === null) {
    pageLines.push('THE PAGE THEY ARE ON: not one with a guide');
  } else {
    const steps = guide.page.steps.map((s, i) => `${i + 1}. ${s}`);
    pageLines.push(cutToTokens([`THE PAGE THEY ARE ON: ${guide.page.name} (${guide.page.href})`, guide.page.purpose, guide.page.about, ...steps].join('\n'), ASK_PAGE_TOKENS));
  }
  const question = `Their question now: ${message.trim()}`;
  // The note on what is new is reserved at its longest: the partial form, with at least as many digits as it will have.
  for (const l of [...head, ...pageLines, '', "THE APP'S PAGES:", PAGES_NOTE, '', 'WHAT IS NEW:', newsNote(news.length, news.length + 1), question]) room -= cost(l);
  for (const p of guide.pages) room -= cost(`- ${p.name} — ${p.href}`);

  // 2. The conversation: whole turns, newest first, while they fit. The newest alone is cut to fit rather than lost.
  let historyRoom = Math.min(ASK_HISTORY_TOKENS, Math.max(0, room)) - cost(EARLIER_CUT) - cost('');
  const kept: string[] = [];
  for (const turn of [...history].reverse()) {
    const line = turnLine(turn);
    if (cost(line) <= historyRoom) { kept.unshift(line); historyRoom -= cost(line); continue; }
    if (kept.length === 0 && historyRoom > 20) kept.unshift(cutToTokens(line, historyRoom - 1));
    break;
  }
  const earlierLines = kept.length === 0 ? [] : [kept.length < history.length ? EARLIER_CUT : EARLIER, ...kept, ''];
  for (const l of earlierLines) room -= cost(l);

  const questionWords = askWords(message);
  const earlierWords = new Set<string>();
  for (const t of history.slice(history.length - kept.length)) for (const w of askWords(t.text)) if (!questionWords.has(w)) earlierWords.add(w);
  const asked: Asked = { question: questionWords, earlier: earlierWords };

  // 3. What the pages nearest the question are for.
  // The page they are on is already sent whole; it is known by its name AND its path, since a path can be shared.
  const here = guide.page;
  const others = guide.pages.filter((p) => !(here !== null && p.href === here.href && p.name === here.name) && p.purpose.trim() !== '');
  // By the page itself, not its path: two pages can share a path (a tab of another page), and only one has the purpose.
  const withPurpose = new Set<AskGuide['pages'][number]>();
  for (const { item, own, earlier } of rankByWords(others, (p) => `${p.name} ${p.href} ${p.purpose}`, asked)) {
    if ((own === 0 && earlier === 0) || withPurpose.size >= ASK_PURPOSE_PAGES) break;
    const extra = cost(`- ${item.name} — ${item.href} — ${item.purpose}`) - cost(`- ${item.name} — ${item.href}`);
    if (extra > room) continue;
    withPurpose.add(item);
    room -= extra;
  }
  const pageList = guide.pages.map((p) => (withPurpose.has(p) ? `- ${p.name} — ${p.href} — ${p.purpose}` : `- ${p.name} — ${p.href}`));

  // 4. What is new: the nearest lines, then the newest, while they fit; shown in the file's own order.
  let newsRoom = Math.min(ASK_WHATS_NEW_TOKENS, Math.max(0, room));
  const chosen = new Set<NewsLine>();
  const months = new Set<string>();
  for (const { item } of rankByWords(news, (l) => l.text, asked)) {
    const need = cost(`- ${item.text}`) + (months.has(item.month) ? 0 : cost(`## ${item.month}`));
    if (need > newsRoom) continue;
    chosen.add(item);
    months.add(item.month);
    newsRoom -= need;
  }
  const newsBody: string[] = [];
  let month: string | null = null;
  for (const l of news) {
    if (!chosen.has(l)) continue;
    if (l.month !== month && l.month !== '') newsBody.push(`## ${l.month}`);
    month = l.month;
    newsBody.push(`- ${l.text}`);
  }

  const system = [
    ...head, ...pageLines, '',
    "THE APP'S PAGES:", PAGES_NOTE, ...pageList, '',
    'WHAT IS NEW:', newsNote(chosen.size, news.length), ...newsBody,
  ].join('\n');
  const user = [...earlierLines, question].join('\n');
  return {
    system,
    user,
    estimatedTokens: highTokenEstimate(system) + highTokenEstimate(user),
    sent: {
      historyTurns: { sent: kept.length, of: history.length },
      purposes: { sent: withPurpose.size, of: others.length },
      whatsNewLines: { sent: chosen.size, of: news.length },
    },
  };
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
  const prompt = renderAskPrompt(message, history, guide);
  const call = await completeStructured({
    capability: ASK_REPLY,
    system: prompt.system,
    user: prompt.user,
    schema: askReplySchema(),
    ...(signal === undefined ? {} : { signal }),
  });
  if (call.providerError !== undefined) return { kind: 'refused', problems: [call.providerError], call };
  const checked = checkAskReply(call.json, new Set(guide.pages.map((p) => p.href)));
  return checked.ok
    ? { kind: 'answered', value: { ...checked.value, droppedGoTo: checked.droppedGoTo }, call }
    : { kind: 'refused', problems: checked.problems, call };
}
