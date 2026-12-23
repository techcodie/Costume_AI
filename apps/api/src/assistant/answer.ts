/**
 * ONE REPLY FROM THE CANDIDATE PASSAGES (0245; sir's assistant v2 and his call of 22 December 2026): the seam every
 * chat route calls once it has found what the library says.
 *
 *   composeReply   the candidates, ranked by the caller (the page the visitor is on first, then this page's material,
 *                  then their files, then the rest of the website), go to the model as sources S1…Sn with the last
 *                  turns of the conversation; its paragraphs come back mapped to the candidates they cite, so the
 *                  reply shows each source's title, page and link. When the model cannot be used — the website's
 *                  switch is off, its month's cap is reached, no AI service is set up, or the answer it gave was
 *                  refused — the reply is the extractive one the engine already made, marked `writtenBy: 'extract'`.
 *                  Never a blank and never an error bubble.
 *   candidatesFrom the engine's ranking (engine.ts `rank`) read as candidates: each passage with the one before and
 *                  after it from the same item, so the model reads a paragraph rather than two sentences.
 *   sealerFor      the answer as a PDF can print it, signed by the server, so the PDF route prints only what this
 *                  server said and never a text someone posts to it.
 *
 * Nothing here reaches a database or a network: the routes pass in what to call (`ComposeDeps`).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import { ProviderUnavailableError, type AssistantTurn, type CapabilityOutcome, type ResearchAnswer, type ResearchSourceInput } from '@costume/llm';

import type { AssistantLetterhead, AssistantLongAs, AssistantReply, AssistantWritten } from './contract.js';
import type { EngineItem, EngineMenu, EnginePage, RankedPassage } from './engine.js';
import { pdfText } from './pdf.js';

/** At most this many candidates go to the model: enough to answer from, few enough to answer fast. */
export const MAX_CANDIDATES = 8;
/** An answer longer than this many words, or than LONG_PARAGRAPHS paragraphs, is a long one. */
export const LONG_WORDS = 250;
export const LONG_PARAGRAPHS = 4;

export interface Candidate {
  /** Its identity for this question: the item (or the visitor's own file) and the passage it is centred on. */
  key: string;
  itemId: string | null;
  title: string;
  /** What the model is told it is: "This page", "Library", "The visitor's own file". */
  kind: string;
  /** 0244: 'page' for the visible text of the page the question was asked on. */
  from?: 'page' | 'link';
  text: string;
  /** The PDF page the passage is on; null when its item names no pages. */
  page: number | null;
  /** How many pages its document has, when it names pages: a source counts as long from the website's page count. */
  docPages: number | null;
  /** Where on the website it belongs: its first menu's link. */
  href: string | null;
}

/** app.assistant_outputs: what a website's chat reads of its tab 07 card (0245). */
export interface SiteOutputs {
  websiteId: string;
  aiAnswers: boolean;
  longAs: AssistantLongAs;
  longPages: number;
  letterhead: AssistantLetterhead;
  capReached: boolean;
}

export type Composed = AssistantReply & AssistantWritten;

/** The answer as the PDF prints it: what the reply showed, and nothing else. */
export interface PrintableAnswer {
  v: 1;
  websiteId: string;
  bot: string;
  question: string;
  at: string;
  writtenBy: 'ai' | 'extract';
  paragraphs: { text: string; sources: number[] }[];
  sources: { n: number; title: string; page?: number; href?: string }[];
}

export interface Sealer {
  seal: (answer: PrintableAnswer) => { doc: string; seal: string };
  /** The answer a doc holds, or null when its seal is not this server's. */
  open: (doc: unknown, seal: unknown) => PrintableAnswer | null;
}

/** A sealer whose key is derived from the server's own secret, labelled so it is never the key of anything else. */
export function sealerFor(secret: string): Sealer {
  const key = createHmac('sha256', secret).update('assistant-answer-pdf-v1').digest();
  const mac = (doc: string): Buffer => createHmac('sha256', key).update(doc, 'utf8').digest();
  return {
    seal: (answer) => {
      const doc = Buffer.from(JSON.stringify(answer), 'utf8').toString('base64url');
      return { doc, seal: mac(doc).toString('base64url') };
    },
    open: (doc, seal) => {
      if (typeof doc !== 'string' || typeof seal !== 'string' || doc.length > 200_000 || !/^[A-Za-z0-9_-]+$/.test(doc)) return null;
      const want = mac(doc);
      const got = Buffer.from(seal, 'base64url');
      if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
      try {
        const parsed = JSON.parse(Buffer.from(doc, 'base64url').toString('utf8')) as PrintableAnswer;
        return parsed.v === 1 ? parsed : null;
      } catch {
        return null;
      }
    },
  };
}

/** The first menu an item is placed under, as a link; none for an item in "all" places or the visitor's own file. */
function hrefOf(item: EngineItem, menus: readonly EngineMenu[]): string | null {
  for (const id of item.places) {
    if (id === 'all') continue;
    const m = menus.find((x) => x.id === id);
    if (m !== undefined && m.href.trim() !== '') return m.href;
  }
  return null;
}

/** The items with no id (the page's text, a visitor's file) are told apart by their titles, as engine.ts `numbered` does. */
const itemKey = (item: EngineItem): string => (item.id === null ? `attached:${item.title}` : `item:${item.id}`);

/**
 * THE ORDER CANDIDATES GO TO THE MODEL IN: the text of the page the visitor is on, then the material placed on this
 * page, then the visitor's own files, then the rest of the website. Each group keeps the ranking's order (best
 * first), so the closest passage of the page comes before a closer one elsewhere: the page is what they are asking about.
 */
export function inPlaceOrder(scored: readonly RankedPassage[], page: EnginePage | null): RankedPassage[] {
  const menuId = page?.menuId ?? null;
  const group = (item: EngineItem): number => {
    // 0248: a page whose link was pasted is what the person is asking about, as the page they are on is.
    if (item.from === 'page' || item.from === 'link') return 0;
    if (item.id !== null && menuId !== null && item.places.includes(menuId)) return 1;
    if (item.id === null) return 2;
    return 3;
  };
  // Array.prototype.sort is stable: inside a group the ranking's own order stays.
  return [...scored].sort((a, b) => group(a.item) - group(b.item));
}

/**
 * Candidates from one or more rankings, in the order given (the question's own first, then the follow-up's): each
 * scored passage with its neighbours from the same item, a passage already read in an earlier window skipped.
 */
export function candidatesFrom(rankings: readonly (readonly RankedPassage[])[], menus: readonly EngineMenu[], limit = MAX_CANDIDATES): Candidate[] {
  const out: Candidate[] = [];
  const read = new Map<string, Set<number>>();
  for (const ranking of rankings) {
    for (const r of ranking) {
      if (out.length >= limit) return out;
      const k = itemKey(r.item);
      const seen = read.get(k) ?? new Set<number>();
      read.set(k, seen);
      if (seen.has(r.at)) continue;
      const window = [r.at - 1, r.at, r.at + 1].filter((i) => i >= 0 && i < r.item.passages.length && !seen.has(i));
      for (const i of window) seen.add(i);
      const pages = r.item.pages ?? null;
      out.push({
        key: `${k}#${r.at}`,
        itemId: r.item.id,
        title: r.item.title,
        kind: r.item.from === 'page' ? 'This page' : r.item.from === 'link' ? 'A web page whose link the visitor pasted' : r.item.id === null ? 'The visitor\'s own file' : 'Library',
        text: window.map((i) => r.item.passages[i] ?? '').join(' ').trim(),
        page: r.page,
        docPages: pages === null || pages.length === 0 ? null : Math.max(...pages),
        href: r.item.href ?? hrefOf(r.item, menus),
        ...(r.item.from === undefined ? {} : { from: r.item.from }),
      });
    }
  }
  return out;
}

export interface ComposeInput {
  question: string;
  history: readonly AssistantTurn[];
  candidates: readonly Candidate[];
  website: { outputs: SiteOutputs; bot: string; notfound: string };
  /** The extractive reply the engine made for this question: the fallback, and the whole reply for a fixed line. */
  extract: AssistantReply;
}

export type Writer = (question: string, history: readonly AssistantTurn[], sources: readonly ResearchSourceInput[],
  options: { botName: string; language: 'auto' }) => Promise<CapabilityOutcome<ResearchAnswer>>;

export interface ComposeDeps {
  write: Writer;
  /** The cost of one written answer, after the call; null is a cost with no price on file. */
  spent: (websiteId: string, costUsd: number | null) => Promise<void>;
  sealer: Sealer;
  /** Why an answer fell back to the passages, for the log. */
  fellBack: (why: string, detail?: unknown) => void;
  now?: () => Date;
}

/** One source shown per item and page, as the extractive reply numbers them (engine.ts `numbered`). */
const sourceKey = (c: Candidate): string => `${c.itemId === null ? `attached:${c.title}` : `item:${c.itemId}`} page:${c.page ?? 'none'}`;

const words = (text: string): number => text.split(/\s+/).filter((w) => w !== '').length;

/** The reply's answer as the PDF would print it, sealed; absent when a character in it cannot be printed. */
function sealed(deps: ComposeDeps, outputs: SiteOutputs, bot: string, question: string, reply: Composed, writtenBy: 'ai' | 'extract'): AssistantWritten['pdf'] {
  const paragraphs = writtenBy === 'ai' && reply.paragraphs !== undefined
    ? reply.paragraphs
    : reply.passages.map((p) => ({ text: p.text, sources: [p.source] }));
  const all = [question, bot, ...paragraphs.map((p) => p.text), ...reply.sources.map((s) => s.title)];
  if (all.some((t) => pdfText(t) === null)) return undefined;
  const sealedAnswer = deps.sealer.seal({
    v: 1, websiteId: outputs.websiteId, bot, question, at: (deps.now?.() ?? new Date()).toISOString(), writtenBy, paragraphs,
    sources: reply.sources.map((s) => ({ n: s.n, title: s.title, ...(s.page === undefined ? {} : { page: s.page }), ...(s.href === undefined ? {} : { href: s.href }) })),
  });
  return { ...sealedAnswer, letterhead: outputs.letterhead.company.trim() !== '' };
}

/** The extractive reply, marked as such, with its PDF. A fixed line goes as it is. */
function extractive(input: ComposeInput, deps: ComposeDeps, why: string | null, detail?: unknown): Composed {
  if (why !== null) deps.fellBack(why, detail);
  const r = input.extract;
  if (r.kind !== 'answer') return r;
  const out: Composed = { ...r, writtenBy: 'extract' };
  const pdf = sealed(deps, input.website.outputs, input.website.bot, input.question, out, 'extract');
  return pdf === undefined ? out : { ...out, pdf };
}

export async function composeReply(input: ComposeInput, deps: ComposeDeps): Promise<Composed> {
  const { outputs } = input.website;
  // A greeting and "I am lost" are his fixed lines, whatever was found.
  if (input.extract.kind === 'greet' || input.extract.kind === 'confused') return input.extract;
  // Nothing found to write from: said without a call, and nothing spent.
  if (input.candidates.length === 0) return extractive(input, deps, null);
  if (!outputs.aiAnswers) return extractive(input, deps, null);
  if (outputs.capReached) return extractive(input, deps, 'the website\'s monthly AI cap is reached');

  const labelled = input.candidates.map((c, i) => ({ c, label: `S${i + 1}` }));
  let outcome: CapabilityOutcome<ResearchAnswer>;
  try {
    outcome = await deps.write(input.question, input.history,
      labelled.map(({ c, label }) => ({ label, kind: c.kind, title: c.page === null ? c.title : `${c.title}, page ${c.page}`, text: c.text })),
      { botName: input.website.bot, language: 'auto' });
  } catch (error) {
    if (error instanceof ProviderUnavailableError) return extractive(input, deps, 'no AI service is set up', error.message);
    return extractive(input, deps, 'the AI service failed', error);
  }
  const { call } = outcome;
  // A fake answer is never a receipt: the fake bills nothing and is not counted as an answer the month paid for.
  if (call.provider !== 'fake' && call.inputTokens + call.outputTokens > 0) {
    try {
      await deps.spent(outputs.websiteId, call.costUsd);
    } catch (error) {
      // A receipt that failed must not cost the visitor the answer it paid for; the log says so.
      deps.fellBack('the spend could not be recorded', error);
    }
  }
  if (outcome.kind === 'refused') return extractive(input, deps, 'the answer was refused', outcome.problems);
  if (outcome.value.unanswerable) {
    return { kind: 'notfound', text: input.website.notfound, passages: [], sources: [], visit: [], file: input.extract.file, writtenBy: 'ai', offerTeam: true };
  }

  // Sources in the order the answer first cites them, one per item and page, as the extractive reply numbers them.
  const sources: Composed['sources'] = [];
  const byKey = new Map<string, number>();
  const numberOf = (label: string): number => {
    const at = labelled.find((l) => l.label === label);
    // checkResearchAnswer refuses a label that was not sent, so every label cited is one of these.
    if (at === undefined) throw new Error(`impossible: the answer cites ${label}, which checkResearchAnswer lets through only when it was sent`);
    const c = at.c;
    const key = sourceKey(c);
    const known = byKey.get(key);
    if (known !== undefined) return known;
    const n = sources.length + 1;
    byKey.set(key, n);
    sources.push({ n, title: c.title, itemId: c.itemId, ...(c.page === null ? {} : { page: c.page }), ...(c.href === null ? {} : { href: c.href }), ...(c.from === undefined ? {} : { from: c.from }) });
    return n;
  };
  const paragraphs = outcome.value.paragraphs.map((p) => ({ text: p.text, sources: [...new Set(p.sources.map(numberOf))] }));
  const reply: Composed = {
    kind: 'answer',
    text: '',
    passages: paragraphs.map((p) => ({ text: p.text, source: p.sources[0] ?? 1 })),
    sources,
    visit: input.extract.visit,
    file: input.extract.file,
    writtenBy: 'ai',
    paragraphs,
  };
  // A cited source from a document of the website's "long" page count or more makes the answer long too.
  const cited = new Set(paragraphs.flatMap((p) => p.sources));
  const longSource = input.candidates.some((c) => c.docPages !== null && c.docPages >= outputs.longPages && cited.has(byKey.get(sourceKey(c)) ?? -1));
  const total = words(paragraphs.map((p) => p.text).join(' '));
  if (total > LONG_WORDS || paragraphs.length > LONG_PARAGRAPHS || longSource) reply.long = { as: outputs.longAs };
  const pdf = sealed(deps, outputs, input.website.bot, input.question, reply, 'ai');
  return pdf === undefined ? reply : { ...reply, pdf };
}

/** The turns a request sent, as the contract allows them: at most six, each words, each at most 4,000 characters. */
export function historyOf(raw: unknown): AssistantTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: AssistantTurn[] = [];
  for (const t of raw.slice(-6) as unknown[]) {
    if (typeof t !== 'object' || t === null) continue;
    const from = (t as { from?: unknown }).from;
    const text = (t as { text?: unknown }).text;
    if ((from === 'person' || from === 'bot') && typeof text === 'string' && text.trim() !== '') out.push({ from, text: text.slice(0, 4000) });
  }
  return out;
}
