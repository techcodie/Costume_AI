/**
 * WHAT THE CHAT CORNER READS BEFORE THE FIRST QUESTION (`GET /v1/assistant/config`; contract.ts AssistantConfig),
 * from the one snapshot the route reads (app.assistant_snapshot, 0232). Pure: no database and no I/O, so the rule
 * that decides whether the corner is the assistant is tested without either.
 *
 * The corner is the assistant only while the admin's switch is on AND the library it answers from (the first
 * project's) has something to quote. A fresh database has the switch on and the library empty (0232); an empty library
 * can only answer "I could not find this in our material", so until an item there is searchable a member keeps the
 * helper over the app's guides, as before, and a visitor has no corner.
 */
import { ASSISTANT_MESSAGE_KEYS, type AssistantConfig, type AssistantLane, type AssistantMenu, type AssistantMessages, type AssistantPage, type AssistantSettings } from './contract.js';
import { fill, menuWord, pageFor } from './engine.js';

/** The part of app.assistant_snapshot the corner's config is made from. */
export interface ConfigSnapshot {
  settings: AssistantSettings;
  messages: AssistantMessages;
  menus: AssistantMenu[];
  lanes: AssistantLane[];
  pages: AssistantPage[];
  /**
   * Whether the project read has an item searched: indexed, with at least one passage. The corner asks with no
   * project, so this is the first project's library, the one it would answer from; another project's items do not count.
   */
  stocked: boolean;
}

/**
 * The snapshot's `stocked`, refusing a snapshot without one. 0232 gained `stocked` after some databases had run it,
 * and such a database still runs the earlier app.assistant_snapshot: reading the absence as "not stocked" would refuse
 * every question with "nothing in its library" while the library has material, so it is thrown on instead.
 */
export function stockedOf(v: unknown): boolean {
  const stocked = typeof v === 'object' && v !== null ? (v as { stocked?: unknown }).stocked : undefined;
  if (typeof stocked !== 'boolean') {
    throw new Error('app.assistant_snapshot gives no `stocked`: this database ran 0232 before `stocked` was added; reset it and migrate again');
  }
  return stocked;
}

/** Every fixed line with {bot} and {menu} filled, as the corner shows them. */
function filled(m: AssistantMessages, bot: string, menu: string): AssistantMessages {
  const out = { ...m };
  for (const k of ASSISTANT_MESSAGE_KEYS) out[k] = fill(m[k], bot, menu);
  return out;
}

export function configOf(s: ConfigSnapshot, path: string): AssistantConfig {
  const page = pageFor(path, s.pages);
  const bot = s.settings.bot;
  const menu = menuWord(page, s.menus);
  const messages = filled(s.messages, bot, menu);
  return {
    on: s.settings.onSite && s.stocked, bot, idleSeconds: s.settings.idleSeconds, contactHref: s.settings.contactHref, maxFileMB: s.settings.maxFileMB,
    lanes: s.lanes.map((l) => ({ id: l.id, name: l.name })),
    // No page opening matches and there is no "/" page to fall back on: his greeting, with no quick questions.
    opening: page === null
      ? { pageId: null, name: '', text: messages.greet, quick: [] }
      : { pageId: page.id, name: page.name, text: fill(page.opening, bot, menu), quick: page.quick },
    messages,
  };
}
