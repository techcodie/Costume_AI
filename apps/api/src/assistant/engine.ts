/**
 * THE ASSISTANT'S ENGINE — the script of sir's "CostumeAI assistant · version 1" (design/uploads/
 * assistant-v1-19-dec.html): his `toks`, `split`, `search`, `menusFor`, `onTopic` and the checks at the top of his
 * `send`, ported rule for rule. Pure: no database and no I/O, so every rule is tested without either.
 *
 * It finds the passages that share the question's words and says which item each came from. Nothing here writes a
 * sentence of its own: an answer is passages from the library, and every other reply is one of sir's fixed lines.
 *
 * Three places differ from his file, all on purpose:
 *   - `split` keeps the text that lies between the two sentences it joins (his file concatenated the two matches,
 *     which glued "one\ntwo" into "onetwo" across a line break). The cut points are his.
 *   - a passage that comes from the same item as an earlier one cites the same source number; his demo numbered
 *     each passage on its own and listed the title twice.
 *   - a PDF's passage carries the page it is on, and a source is an item AND its page: two passages from pages 3
 *     and 47 of one PDF are two sources, "· p. 3" and "· p. 47"; two from page 3 are one.
 */
import type { AssistantMessages, AssistantReply, AssistantReplyKind, AssistantTrace } from './contract.js';

/** Sir's stop words, as his `SW` lists them. */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'what', 'which', 'how', 'are', 'you', 'does', 'about', 'from', 'use', 'should',
  'say', 'says', 'who', 'can', 'your', 'our', 'into', 'when', 'why', 'not', 'its', 'any', 'where', 'have', 'has', 'was', 'were',
  'will', 'would', 'there', 'them', 'they', 'tell', 'want', 'need', 'get', 'give', 'please', 'some', 'much', 'many', 'one', 'show',
  'see', 'like', 'know', 'make',
]);

/** Sir's `toks`: the lowercase runs of three or more letters a-z, his stop words dropped, then -ing, -ed, -es or -s cut off. */
export function toks(s: string): string[] {
  const words = s.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  return words.filter((w) => !STOP_WORDS.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, ''));
}

/** Sir's `uniq`: first occurrence kept, in order. */
export function uniq(words: readonly string[]): string[] {
  return words.filter((w, i) => words.indexOf(w) === i);
}

/**
 * Sir's `split`: a sentence is a run of anything but . ! ? and a line break, with the mark that ends it; a passage is
 * two sentences in a row. Cut ONCE, when an item is added, and stored — never at search time.
 */
export function split(text: string): string[] {
  const sentence = /[^.!?\n]+[.!?]?/g;
  const spans: { start: number; end: number }[] = [];
  for (let m = sentence.exec(text); m !== null; m = sentence.exec(text)) spans.push({ start: m.index, end: m.index + m[0].length });
  const out: string[] = [];
  for (let i = 0; i < spans.length; i += 2) {
    const first = spans[i];
    if (first === undefined) break;
    const last = spans[i + 1] ?? first;
    const passage = text.slice(first.start, last.end).replace(/\s+/g, ' ').trim();
    if (passage !== '') out.push(passage);
  }
  return out;
}

/** Sir's "confused" check in `send`: the customer says they are lost, and names none of video, scene or size. */
export function isConfused(question: string): boolean {
  return /confus|don'?t understand|not sure|i'?m lost|stuck/i.test(question) && !/video|scene|size/i.test(question);
}

/** Sir's greeting check in `send`: hi, hello, hey, namaste or good morning/evening/afternoon, and nothing else. */
export function isGreeting(question: string): boolean {
  return /^(hi|hello|hey|namaste|good (morning|evening|afternoon))\b[\s!.]*$/i.test(question);
}

export interface EngineMenu { id: string; path: string; keywords: string; href: string; position: number }
export interface EngineLane { id: string; name: string; everything: boolean; menuIds: readonly string[]; position: number }
export interface EnginePage { id: string; name: string; match: string; menuId: string | null }
export interface EngineProject { id: string; position: number }

/**
 * Something the bot can quote: a library item, or the customer's own attached file (`id` null, `projectId` null).
 * `places` is menu ids, or exactly ['all'].
 */
export interface EngineItem {
  id: string | null;
  projectId: string | null;
  title: string;
  places: readonly string[];
  passages: readonly string[];
  /**
   * A PDF's: the page each passage is on, one for one with `passages` (written with them, in one row). Absent or
   * null for an item with no pages to name — a note, a Word or text file.
   */
  pages?: readonly number[] | null;
  /**
   * 0244: added to a passage's score when it scored at all — the page the question was asked on is read first, so on
   * the same words its passage wins. Absent for the library.
   */
  boost?: number;
  /** 0244: 'page' for the visible text of the page the question was asked on; 0248: 'link' for a page whose link was pasted in the chat. */
  from?: 'page' | 'link';
  /** 0246: a voice note's words, kept with the chat. Tab 09's "Voice notes" switch governs it, not "Visitors' files". */
  voice?: true;
  /** 0248: where the source opens, for a pasted page its own address. */
  href?: string;
}

/** The page of an item's `at`-th passage, or null when the item names no pages. */
function pageOf(item: EngineItem, at: number): number | null {
  if (item.pages === undefined || item.pages === null) return null;
  const page = item.pages[at];
  // 0232 `assistant_items_pages_iff_pdf` keeps the two lists the same length: a missing page would be cited as none, or the next one's.
  if (page === undefined || item.pages.length !== item.passages.length) {
    throw new Error(`impossible: an item has ${item.passages.length} passages and ${item.pages.length} pages`);
  }
  return page;
}

/** The lowest `position`, ties by id: "the first" as sir's lists order them, chosen by the field rather than by where it sits. */
function first<T extends { id: string; position: number }>(rows: readonly T[]): T | null {
  let best: T | null = null;
  for (const r of rows) if (best === null || r.position < best.position || (r.position === best.position && r.id < best.id)) best = r;
  return best;
}

/** The lane asked for; with none asked, the first lane. Null for an id that is not a lane. */
export function laneFor<L extends EngineLane>(laneId: string | undefined, lanes: readonly L[]): L | null {
  if (laneId === undefined) return first(lanes);
  return lanes.find((l) => l.id === laneId) ?? null;
}

/** The project asked for; with none asked, the first project. Null for an id that is not a project. */
export function projectFor(projectId: string | undefined, projects: readonly EngineProject[]): EngineProject | null {
  if (projectId === undefined) return first(projects);
  return projects.find((p) => p.id === projectId) ?? null;
}

/** A pathname, without its query or fragment; anything that is not a path is the home page. */
export function pathOf(raw: string | undefined): string {
  const p = (raw ?? '/').split(/[?#]/)[0] ?? '/';
  return p.startsWith('/') ? p : '/';
}

/**
 * The page opening for a pathname (sir's tab 04): the page whose `match` equals it or is followed in it by "/", the
 * longest match winning; the page whose `match` is "/" when none does. Null when there is no such page either.
 */
export function pageFor<P extends EnginePage>(path: string | undefined, pages: readonly P[]): P | null {
  const p = pathOf(path);
  let best: P | null = null;
  for (const pg of pages) {
    if (pg.match === '/') continue;
    if ((p === pg.match || p.startsWith(`${pg.match}/`)) && (best === null || pg.match.length > best.match.length)) best = pg;
  }
  return best ?? pages.find((pg) => pg.match === '/') ?? null;
}

/** Sir's `inLane`: a lane that reads everything takes every item; otherwise an item in "all" places, or under one of its menus. */
export function inLane(item: EngineItem, lane: EngineLane): boolean {
  if (lane.everything) return true;
  if (item.places.includes('all')) return true;
  return item.places.some((m) => lane.menuIds.includes(m));
}

/** Sir's `onTopic`: does the question share a word with the menus' keywords and paths, or with his extra topic words? */
export function onTopic(words: readonly string[], menus: readonly EngineMenu[], topicWords: string): boolean {
  const tw = new Set(toks(`${menus.map((m) => `${m.keywords} ${m.path}`).join(' ')} ${topicWords}`));
  return words.some((w) => tw.has(w));
}

/** `page`: the PDF page the passage is on; null when its item names no pages. */
export interface UsedPassage { item: EngineItem; text: string; page: number | null; score: number; hit: string[] }

/**
 * Sir's `search`: each passage scores one per question word found in it or in its item's title, and half a point more
 * when its item is placed under the menu of the page the customer is on. A passage needs a score of 1; the best two
 * are kept, the second only when it scores at least 0.6 of the first. `matched` counts every passage that scored.
 */
export function search(question: string, items: readonly EngineItem[], page: EnginePage | null): { words: string[]; used: UsedPassage[]; matched: number } {
  const { words, scored } = rank(question, items, page);
  const top = scored[0]?.score ?? 0;
  // `at` stays inside: a used passage is what it always was.
  return { words, used: scored.slice(0, 2).filter((x) => x.score >= top * 0.6).map(({ at: _at, ...u }) => u), matched: scored.length };
}

/** A passage that scored, with where it sits in its item (`at`), so the passages around it can be read too (answer.ts). */
export interface RankedPassage extends UsedPassage { at: number }

/** Every passage that scores, best first, by sir's scoring above: what `search` keeps the best two of. */
export function rank(question: string, items: readonly EngineItem[], page: EnginePage | null): { words: string[]; scored: RankedPassage[] } {
  const words = uniq(toks(question));
  const scored: RankedPassage[] = [];
  for (const item of items) {
    item.passages.forEach((text, at) => {
      const kt = new Set(toks(`${text} ${item.title}`));
      const hit = words.filter((w) => kt.has(w));
      let score = hit.length;
      if (score > 0 && item.boost !== undefined) score += item.boost;
      if (score > 0 && page !== null && page.menuId !== null && item.places.includes(page.menuId)) score += 0.5;
      if (score >= 1) scored.push({ item, text, page: pageOf(item, at), score, hit, at });
    });
  }
  // Array.prototype.sort is stable, as his file relies on: equal scores keep the order the items were given in.
  scored.sort((a, b) => b.score - a.score);
  return { words, scored };
}

/**
 * Sir's `menusFor`: a menu scores one for each question word (repeats counted) in its keywords or path, and two more
 * for each passage used that came from an item placed under it. The best three, ties in the menus' own order.
 */
export function menusFor(question: string, used: readonly UsedPassage[], menus: readonly EngineMenu[]): EngineMenu[] {
  const qt = toks(question);
  const scores = new Map<string, number>();
  for (const m of menus) {
    const kt = new Set(toks(`${m.keywords} ${m.path}`));
    const s = qt.filter((w) => kt.has(w)).length;
    if (s > 0) scores.set(m.id, s);
  }
  for (const u of used) for (const id of u.item.places) if (id !== 'all') scores.set(id, (scores.get(id) ?? 0) + 2);
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => {
    const menu = menus.find((m) => m.id === id);
    // Menus and items are read in one statement and deleting a menu takes it off every item, so this cannot happen.
    if (menu === undefined) throw new Error(`impossible: a passage used is placed under menu ${id}, which is not a menu`);
    return menu;
  });
}

export interface AskInput {
  question: string;
  menus: readonly EngineMenu[];
  topicWords: string;
  lane: EngineLane;
  page: EnginePage | null;
  projectId: string;
  /** The library, newest first (his "Add" puts a new item at the top). Filtered here by project and lane. */
  library: readonly EngineItem[];
  /** The customer's own file, for this one question: searched with the library, whatever the lane. */
  attached: EngineItem | null;
  /**
   * 0244: the page's own text and the visitor's saved files, searched before the library whatever the lane; with
   * `libraryOff` ("only this page"), the library is not searched at all.
   */
  extra?: readonly EngineItem[];
  libraryOff?: boolean;
}

export interface Outcome {
  kind: AssistantReplyKind;
  words: string[];
  matched: number;
  used: UsedPassage[];
  visit: EngineMenu[];
}

/** Sir's `send`, from the question on: confused, greeting, then the search, and off topic or not found when it finds nothing. */
export function ask(input: AskInput): Outcome {
  const q = input.question.trim();
  const none = { matched: 0, used: [], visit: [] };
  if (isConfused(q)) return { kind: 'confused', words: uniq(toks(q)), ...none };
  if (isGreeting(q)) return { kind: 'greet', words: uniq(toks(q)), ...none };
  const items = [
    ...(input.attached === null ? [] : [input.attached]),
    ...(input.extra ?? []),
    ...(input.libraryOff === true ? [] : input.library.filter((it) => it.projectId === input.projectId && inLane(it, input.lane))),
  ];
  const r = search(q, items, input.page);
  if (r.used.length === 0) {
    return { kind: onTopic(r.words, input.menus, input.topicWords) ? 'notfound' : 'offtopic', words: r.words, ...none };
  }
  return { kind: 'answer', words: r.words, matched: r.matched, used: r.used, visit: menusFor(q, r.used, input.menus) };
}

/** A menu's own name: the last part of "Group › Page". */
export function menuName(path: string): string {
  const parts = path.split('›').map((s) => s.trim()).filter((s) => s !== '');
  return parts[parts.length - 1] ?? path.trim();
}

/** Sir's `fill`: {bot} is the bot's name; {menu} the name of the menu the page belongs to, else the page's own name. */
export function fill(text: string, bot: string, menu: string): string {
  return text.replace(/\{bot\}/g, bot).replace(/\{menu\}/g, menu);
}

/** What {menu} stands for on a page. */
export function menuWord(page: EnginePage | null, menus: readonly EngineMenu[]): string {
  if (page === null) return '';
  const m = page.menuId === null ? undefined : menus.find((x) => x.id === page.menuId);
  return m === undefined ? page.name : menuName(m.path);
}

/**
 * Numbered sources, by the item's id (the attached file has none and is the one item without) and the page: a passage
 * from an item and page already cited points at that number. A source with no page carries none.
 */
function numbered(used: readonly UsedPassage[]): { cited: { used: UsedPassage; source: number }[]; sources: AssistantReply['sources'] } {
  const sources: AssistantReply['sources'] = [];
  const cited: { used: UsedPassage; source: number }[] = [];
  const seen = new Map<string, number>();
  for (const u of used) {
    // The items with no id (an attached file, the page, a saved file) are told apart by their titles.
    const key = `${u.item.id === null ? `attached:${u.item.title}` : `item:${u.item.id}`} page:${u.page ?? 'none'}`;
    let at = seen.get(key);
    if (at === undefined) {
      at = sources.length + 1;
      seen.set(key, at);
      sources.push({ n: at, title: u.item.title, itemId: u.item.id, ...(u.page === null ? {} : { page: u.page }), ...(u.item.href === undefined ? {} : { href: u.item.href }),
        ...(u.item.from === undefined ? {} : { from: u.item.from }) });
    }
    cited.push({ used: u, source: at });
  }
  return { cited, sources };
}

/** The customer's reply for an outcome. `file` is what became of their attachment, when there was one. */
export function toReply(o: Outcome, messages: AssistantMessages, bot: string, menu: string, file: AssistantReply['file']): AssistantReply {
  const line: Record<Exclude<AssistantReplyKind, 'answer'>, string> = {
    greet: messages.greet, notfound: messages.notfound, offtopic: messages.refuse, confused: messages.confused,
  };
  if (o.kind !== 'answer') return { kind: o.kind, text: fill(line[o.kind], bot, menu), passages: [], sources: [], visit: [], file };
  const { cited, sources } = numbered(o.used);
  return { kind: 'answer', text: '', passages: cited.map((c) => ({ text: c.used.text, source: c.source })), sources, visit: o.visit.map((m) => ({ path: m.path, href: m.href })), file };
}

/** How the answer was found, for the admin's Try it panel (sir's trace column). Places read as names, "All places" for all. */
export function toTrace(o: Outcome, lane: EngineLane, page: EnginePage | null, menus: readonly EngineMenu[]): AssistantTrace {
  const name = (id: string): string => {
    if (id === 'all') return 'All places';
    const m = menus.find((x) => x.id === id);
    if (m === undefined) throw new Error(`impossible: an item is placed under menu ${id}, which is not a menu`);
    return m.path;
  };
  const { cited } = numbered(o.used);
  return {
    lane: lane.name,
    page: page?.name ?? null,
    words: o.words,
    matched: o.matched,
    used: cited.map(({ used: u, source }) => ({ source, title: u.item.title, places: u.item.places.map(name), hit: u.hit, score: u.score })),
    menus: o.visit.map((m) => m.path),
  };
}
