/**
 * WHO SEES WHAT, MENU LINKS AND ANSWER OPTIONS, AS RULES (0247; the client's assistant v2, tabs 01, 09, 10 and 11).
 * Pure: no database and no I/O, so every rule is tested without either. The routes read app.assistant_rules once per
 * question and pass it in (routes/assistant-rules.ts `rulesOf`).
 *
 *   visibleTo       the library items a person may be answered from. Run on the snapshot BEFORE the engine sees it,
 *                   so an item left out never scores, is never quoted, never names a source and never lifts a menu
 *                   into "You could also visit".
 *   withLinks       a lane that reads a menu also reads the menus linked to it (one step, both ways).
 *   linkedVisit     a menu offered under "You could also visit" brings the menus linked to it, right after it; still
 *                   three at most, as the contract says.
 *   applyOptions    what a website's switches take away from a question: the page's own text, a visitor's files,
 *                   the turns before it.
 *   rulesPage       "How this chat works": the admin's steps, then what the chat really does, from the real settings.
 */
import type {
  AssistantAudience, AssistantLinkTest, AssistantMenuLink, AssistantOptions, AssistantReply, AssistantRulesPage, AssistantTurn, AssistantVisibility,
} from './contract.js';
import { toks, type EngineItem, type EngineLane, type EngineMenu } from './engine.js';

/** Every option on: a website's assistant before its admin saves tab 09 (app.assistant_rules_default says the same). */
export const DEFAULT_OPTIONS: AssistantOptions = {
  pageFirst: true, menuSuggestions: true, menuLinks: true, followUps: true, visitorFiles: true, voiceNotes: true, pastedLinks: true,
};

/** What app.assistant_rules answers. `restricted`: every item of the website that is not for everyone. */
export interface RulesRead {
  websiteId: string;
  options: AssistantOptions;
  text: string;
  links: AssistantMenuLink[];
  restricted: Record<string, Exclude<AssistantVisibility, 'everyone'>>;
}

/** Who may be answered from an item: everyone; members and staff; staff alone. */
export function canSee(audience: AssistantAudience, visibility: AssistantVisibility): boolean {
  if (visibility === 'everyone') return true;
  if (visibility === 'members') return audience === 'member' || audience === 'staff';
  return audience === 'staff';
}

/** The items this person may be answered from, in their order, and how many were left out. */
export function visibleTo<T extends { id: string | null }>(items: readonly T[], restricted: RulesRead['restricted'], audience: AssistantAudience): { items: T[]; hidden: number } {
  const kept = items.filter((it) => {
    if (it.id === null) return true;
    const v = restricted[it.id];
    return v === undefined || canSee(audience, v);
  });
  return { items: kept, hidden: items.length - kept.length };
}

/** Whether a reply rests on an item that is not for everyone: then it cannot be shared. */
export function isRestricted(sources: AssistantReply['sources'], restricted: RulesRead['restricted']): boolean {
  return sources.some((s) => s.itemId !== null && restricted[s.itemId] !== undefined);
}

/** The menus linked to one menu, in the links' own order, whichever end it is. */
export function linkedTo(menuId: string, links: readonly AssistantMenuLink[]): { menuId: string; link: AssistantMenuLink }[] {
  const ordered = [...links].sort((x, y) => x.position - y.position || (x.id < y.id ? -1 : 1));
  const out: { menuId: string; link: AssistantMenuLink }[] = [];
  for (const l of ordered) {
    if (l.a === menuId) out.push({ menuId: l.b, link: l });
    else if (l.b === menuId) out.push({ menuId: l.a, link: l });
  }
  return out;
}

/**
 * A lane with the menus linked to the ones it reads (sir's "a lane that reads menu A also reads menu B"). One step: a
 * menu linked to a linked menu is not read. A lane that reads everything is returned as it is. `added`: the menus a
 * link brought in, in order.
 */
export function withLinks<L extends EngineLane>(lane: L, links: readonly AssistantMenuLink[]): { lane: L; added: string[] } {
  if (lane.everything) return { lane, added: [] };
  const added: string[] = [];
  for (const id of lane.menuIds) {
    for (const { menuId } of linkedTo(id, links)) if (!lane.menuIds.includes(menuId) && !added.includes(menuId)) added.push(menuId);
  }
  return added.length === 0 ? { lane, added } : { lane: { ...lane, menuIds: [...lane.menuIds, ...added] }, added };
}

/**
 * "You could also visit" with its links: each menu offered, then the menus linked to it that are menus here and not
 * offered yet; the first three. A link to a menu this version does not have is passed over. `added`: what links put in.
 */
export function linkedVisit<M extends { id: string }>(visit: readonly M[], links: readonly AssistantMenuLink[], menus: readonly M[], max = 3): { visit: M[]; added: M[] } {
  const out: M[] = [];
  const has = (id: string): boolean => out.some((m) => m.id === id);
  for (const m of visit) {
    if (!has(m.id)) out.push(m);
    for (const { menuId } of linkedTo(m.id, links)) {
      const linked = menus.find((x) => x.id === menuId);
      if (linked !== undefined && !has(linked.id)) out.push(linked);
    }
  }
  const shown = out.slice(0, max);
  return { visit: shown, added: shown.filter((m) => !visit.some((v) => v.id === m.id)) };
}

/**
 * The menus a question's words match, best first, ties in the menus' own order: the keyword half of sir's
 * `menusFor` (engine.ts), one point for each question word in a menu's keywords or path.
 */
export function menusMatching<M extends EngineMenu>(question: string, menus: readonly M[]): M[] {
  const qt = toks(question);
  const scored: { m: M; s: number }[] = [];
  for (const m of menus) {
    const kt = new Set(toks(`${m.keywords} ${m.path}`));
    const s = qt.filter((w) => kt.has(w)).length;
    if (s > 0) scored.push({ m, s });
  }
  // Array.prototype.sort is stable: equal scores keep the menus' order.
  return scored.sort((a, b) => b.s - a.s).map((x) => x.m);
}

/** Tab 11's "Test a question": the menus the words match, and the menus their links add, with the link's name. */
export function linkTest(question: string, menus: readonly EngineMenu[], links: readonly AssistantMenuLink[]): AssistantLinkTest {
  const answering = menusMatching(question, menus);
  const added: AssistantLinkTest['added'] = [];
  for (const m of answering) {
    for (const { menuId, link } of linkedTo(m.id, links)) {
      const linked = menus.find((x) => x.id === menuId);
      if (linked === undefined || answering.some((a) => a.id === linked.id) || added.some((a) => a.id === linked.id)) continue;
      added.push({ id: linked.id, path: linked.path, link: link.name });
    }
  }
  return { answering: answering.map((m) => ({ id: m.id, path: m.path })), added };
}

/** The extra things a question reads before the library (0244): the page's own text, and the visitor's saved files. */
export interface Extra { items: EngineItem[]; libraryOff: boolean }

/** What a website's switches take away from a question. Nothing here adds anything. */
export function applyOptions<A extends { history: AssistantTurn[]; file: unknown }>(options: AssistantOptions, a: A, extra: Extra | undefined): {
  a: A; extra: Extra | undefined;
  /** The attached file's name when "Visitors' files" is off and one came anyway: the reply says it was not read. */
  refusedFile: string | null;
} {
  let next = a;
  let refusedFile: string | null = null;
  if (!options.followUps && a.history.length > 0) next = { ...next, history: [] };
  if (!options.visitorFiles && a.file !== undefined) {
    const name = typeof a.file === 'object' && a.file !== null && typeof (a.file as { name?: unknown }).name === 'string' ? (a.file as { name: string }).name : '';
    refusedFile = name.slice(0, 200);
    next = { ...next, file: undefined };
  }
  if (extra === undefined) return { a: next, extra, refusedFile };
  // The page's own text is the item from the page (`from`); a visitor's saved file is the other kind with no item id,
  // and a voice note's words (0246, `voice`) answer to the "Voice notes" switch instead.
  const items = extra.items.filter((it) => {
    if (it.from === 'page') return options.pageFirst;
    if (it.id !== null) return true;
    return it.voice === true ? options.voiceNotes : options.visitorFiles;
  });
  // "Only this page" needs the page: without it the library is read, as when a server asks with no page.
  const libraryOff = extra.libraryOff && options.pageFirst;
  return { a: next, extra: items.length === 0 && !libraryOff ? undefined : { items, libraryOff }, refusedFile };
}

export const FILES_OFF = 'This chat does not take files, so your file was not read.';

/* ── "How this chat works" ── */

export interface RulesPageInput {
  text: string;
  options: AssistantOptions;
  audience: AssistantAudience;
  /** This app's own corner: the only place a person can be signed in. */
  home: boolean;
  restricted: RulesRead['restricted'];
  prefs: { keepDays: number; visitorFileMB: number; memberFileMB: number; answerFrom: 'first' | 'only' };
  idleSeconds: number;
  /** Answers are written by AI now: the switch is on and the month's cap is not reached. */
  writes: boolean;
  lanes: string[];
  /** 0246: who may send a voice note on this website, and how long one may be. */
  voice: { forVisitors: boolean; forMembers: boolean; maxMinutes: number };
}

/** The admin's steps, one a line, and the facts of this website's chat for the person reading, in plain words. */
export function rulesPage(r: RulesPageInput): AssistantRulesPage {
  const steps = r.text.split(/\r?\n/).map((s) => s.trim()).filter((s) => s !== '');
  const facts: AssistantRulesPage['facts'] = [];
  const add = (key: string, text: string): void => { facts.push({ key, text }); };
  const signedIn = r.home && r.audience !== 'visitor';

  add('answers', r.writes
    ? 'Answers are written by AI from our own material, and each one shows where it comes from. When AI cannot answer, the chat quotes our material word for word and says so.'
    : 'Answers quote our own material word for word, and each one shows where it comes from.');

  const kinds = Object.values(r.restricted);
  const members = kinds.filter((k) => k === 'members').length;
  const staff = kinds.filter((k) => k === 'staff').length;
  if (members + staff === 0) add('who', 'Every answer uses material that anyone may read.');
  else if (!r.home) add('who', 'On this website every question is answered as a visitor\'s: only material marked for everyone is used.');
  else if (r.audience === 'staff') add('who', 'You are signed in as staff, so answers can use members-only and staff-only material. An answer that uses it cannot be shared.');
  else if (r.audience === 'member') {
    add('who', members > 0
      ? `You are signed in, so answers can use members-only material too. An answer that uses it cannot be shared.${staff > 0 ? ' Material for our staff only is left out.' : ''}`
      : 'Some of our material is for our staff only, and the chat leaves it out.');
  } else {
    add('who', members > 0
      ? 'Some of our material is for signed-in members only, and the chat leaves it out until you sign in.'
      : 'Some of our material is for our staff only, and the chat leaves it out.');
  }

  if (!r.options.visitorFiles) add('files', 'Files cannot be attached to this chat.');
  else {
    const mb = signedIn ? r.prefs.memberFileMB : r.prefs.visitorFileMB;
    const more = r.home && !signedIn && r.prefs.memberFileMB > r.prefs.visitorFileMB ? ` (signed in, up to ${r.prefs.memberFileMB} MB)` : '';
    add('files', `You may add a PDF, a Word file (.docx) or a text file to your chat, up to ${mb} MB${more}. It is read for your chat only. Scanned pages, photos, ZIP files and videos are not read.`);
  }

  // 0246: a voice note, when tab 09's switch is on and this person is one the website takes them from.
  const voiceFor = signedIn ? r.voice.forMembers : r.voice.forVisitors;
  if (r.options.voiceNotes && voiceFor) {
    add('voice', `You can send a voice note of up to ${r.voice.maxMinutes} minute${r.voice.maxMinutes === 1 ? '' : 's'}: its words are written out and answered like a typed question.`);
  } else if (r.options.voiceNotes && r.home && !signedIn && r.voice.forMembers) add('voice', 'Signed in, you can send a voice note.');
  else add('voice', 'Voice notes are not taken in this chat.');

  // 0248: a link pasted in the chat is read, that one page only (assistant/pasted-turn.ts), when the switch is on.
  add('links', r.options.pastedLinks
    ? 'You can paste a link to a web page: the chat reads that one page for your question, and never the pages it links to.'
    : 'A link pasted in the chat is not opened.');

  add('keep', `Chats are kept for ${r.prefs.keepDays} day${r.prefs.keepDays === 1 ? '' : 's'} after the last message, then deleted with their files. ${signedIn
    ? 'Signed in, your chats follow you to any device.' : 'Your chats stay in this browser.'}`);

  if (!r.options.pageFirst) add('page', 'Answers come from our material; the page you are on is not read.');
  else if (r.prefs.answerFrom === 'only') add('page', 'Answers come only from the page you are on and the files you add.');
  else add('page', 'Answers look at the page you are on first, then at the rest of our material.');

  // The turns before a question are read only by an AI-written answer (0245); a quoted one reads the question alone.
  add('followUps', r.options.followUps && r.writes
    ? 'You can ask a follow-up, such as "and in red?": the chat reads your last few questions with it.'
    : 'Each question is answered on its own.');

  if (r.options.menuSuggestions) add('visit', 'An answer may suggest a page of the site to visit.');
  add('quiet', `If you are quiet for ${r.idleSeconds} seconds after an answer, the chat offers our team or a demo.`);
  if (r.lanes.length >= 2) add('lanes', `Pick a lane to narrow the search: ${r.lanes.join(', ')}.`);
  return { steps, facts };
}
