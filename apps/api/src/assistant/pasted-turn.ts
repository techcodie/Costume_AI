/**
 * A PASTED LINK, AS A QUESTION ROUTE USES IT (0248; pasted-link.ts reads the page). Both question routes —
 * /v1/assistant/chat and /v1/sites/:siteId/messages — call `take` before answering and `keep` after saving:
 *
 *   - the first http(s) link in the question is read (one page, by the server) and becomes one more thing to quote,
 *     searched first, cited "Page: <its title>" with its address; the library is asked the question WITHOUT the
 *     address, whose letters would otherwise be searched as words;
 *   - in a saved chat the page is kept with the chat (0248 assistant_chat_links), so the chat's later questions are
 *     answered from it too, as a file added to the chat is; the newest five pages a chat;
 *   - a link alone, with no question beside it, is answered by one line: that the page was read and may be asked
 *     about, or why it could not be;
 *   - a page that could not be read is said in the reply (`link`), never left out quietly.
 *
 * Whether a website reads pasted links at all is `pastedLinksOn`, on for every website until the per-website options
 * of sir's tab 09 exist to say otherwise.
 */
import type postgres from 'postgres';

import { LoginThrottle, type ThrottleConfig } from '../auth/throttle.js';
import type { NetDeps } from '../moodboards/link-import/net.js';
import { pagePassages } from './chats.js';
import type { AssistantLinkRead, AssistantReply } from './contract.js';
import { toks, type EngineItem } from './engine.js';
import { LINK_REASONS, linkIn, readPage, type PageRead } from './pasted-link.js';

/** Pages read for pasted links, across every visitor, a minute: each one is a request to somebody's server. */
const READS_PER_MINUTE = 30;
/** A page pasted in this question is searched first; one pasted earlier in the chat, a little ahead of the library. */
const FRESH_BOOST = 1;
const KEPT_BOOST = 0.25;
/** Passages of one page searched: as many as the page's own text gives (0244 pageItem). */
const PASSAGES_MAX = 1000;

/**
 * Whether a website reads links pasted in its chat. ON for every website: the per-website options of sir's tab 09
 * are another part of this build (`optionOn(websiteId, 'pastedLinks')`), and when they are joined this is the one
 * place that asks them.
 */
export async function pastedLinksOn(_sql: postgres.Sql, _websiteId: string): Promise<boolean> {
  return true;
}

export interface ChatRef { id: string | null; owner: { user: string | null; visitor: string | null } }

export interface LinkTurn {
  /** The question as the library is asked it: without the pasted address. */
  question: string;
  /** The page read for this question, then the chat's earlier pages: things to quote, searched before the library. */
  items: EngineItem[];
  /** What became of the pasted link; null when the question had none (or the website does not read them). */
  link: AssistantLinkRead | null;
  /** A link with no question beside it: the whole reply, and nothing is searched. */
  only: AssistantReply | null;
  /** After the reply is saved: the page kept with its chat (`chatId` null: nothing to keep it in). */
  keep: (chatId: string | null) => Promise<void>;
}

export interface PastedLinks {
  take(question: string, websiteId: string, chat: ChatRef | null): Promise<LinkTurn>;
}

interface KeptLink { url: string; title: string; text: string; readAt: string }

/** A line of a page that is a heading or a label rather than a sentence: eight words at most, and no full stop. */
const HEADING = /^(?:\S+\s+){0,7}\S+$/;
const ENDS_SENTENCE = /[.!?:;…"”')\]]$/;

/**
 * A page's passages, block by block. The page reader gives a line per paragraph, heading or list item; sir's `split`
 * pairs sentences across lines, so a heading would run into the paragraph under it ("Fabric care notes Qorvelline
 * wool is…"). Each line is split on its own, and a heading or label line is left out: the page's title is already
 * the citation, and a quote that is only a heading answers nothing.
 */
export function linkPassages(text: string): string[] {
  return text.split('\n').map((line) => line.trim())
    .filter((line) => line !== '' && !(HEADING.test(line) && !ENDS_SENTENCE.test(line)))
    .flatMap((line) => pagePassages(line));
}

/** A page as a thing to quote: "Page: <title>", opening at its address. */
export function linkItem(page: { url: string; title: string; text: string }, boost: number): EngineItem | null {
  const passages = linkPassages(page.text).slice(0, PASSAGES_MAX);
  if (passages.length === 0) return null;
  return { id: null, projectId: null, title: `Page: ${page.title}`, places: ['all'], passages, pages: null, boost, from: 'link', href: page.url };
}

/** The extra things to quote with the pages first; the "only this page" choice stays as the chats made it. */
export function withLinks<T extends { items: EngineItem[]; libraryOff: boolean }>(extra: T | undefined, items: readonly EngineItem[]): { items: EngineItem[]; libraryOff: boolean } | undefined {
  if (items.length === 0) return extra;
  return { items: [...items, ...(extra?.items ?? [])], libraryOff: extra?.libraryOff ?? false };
}

export function createPastedLinks(options: {
  sql: postgres.Sql; net: NetDeps; throttle: ThrottleConfig;
  /** Tests only: the reader, and the switch. */
  read?: (url: string) => Promise<PageRead>;
  on?: (websiteId: string) => Promise<boolean>;
}): PastedLinks {
  const { sql } = options;
  const gate = new LoginThrottle(options.throttle, READS_PER_MINUTE);
  const read = options.read ?? ((url: string) => readPage(url, options.net));
  const on = options.on ?? ((websiteId: string) => pastedLinksOn(sql, websiteId));
  const noKeep = async (): Promise<void> => {};

  async function keptOf(websiteId: string, chat: ChatRef | null): Promise<KeptLink[]> {
    if (chat === null || chat.id === null) return [];
    const [row] = await sql<{ v: KeptLink[] }[]>`select app.assistant_chat_links(${chat.id}::uuid, ${websiteId}::uuid, ${chat.owner.user}::uuid, ${chat.owner.visitor}::text) as v`;
    return row?.v ?? [];
  }

  return {
    async take(question, websiteId, chat) {
      const kept = await keptOf(websiteId, chat);
      const found = linkIn(question);
      const keptItems = (except: string | null): EngineItem[] => kept.filter((k) => k.url !== except)
        .flatMap((k) => { const it = linkItem(k, KEPT_BOOST); return it === null ? [] : [it]; });
      if (found === null || !(await on(websiteId))) return { question, items: keptItems(null), link: null, only: null, keep: noKeep };

      const allowed = gate.check(null, Date.now()).ok;
      const page: PageRead = allowed ? await read(found.url) : { ok: false, url: found.url, why: 'busy' };
      const readAt = new Date().toISOString();
      const link: AssistantLinkRead = page.ok
        ? { url: page.url, title: page.title, read: 'text', reason: null, readAt }
        : { url: page.url, title: null, read: 'failed', reason: LINK_REASONS[page.why], readAt: null };
      const fresh = page.ok ? linkItem(page, FRESH_BOOST) : null;
      const items = [...(fresh === null ? [] : [fresh]), ...keptItems(page.ok ? page.url : null)];
      const keep = async (chatId: string | null): Promise<void> => {
        if (!page.ok || chatId === null || chat === null) return;
        await sql`select app.assistant_chat_link_keep(${chatId}::uuid, ${websiteId}::uuid, ${chat.owner.user}::uuid, ${chat.owner.visitor}::text,
          ${page.url}::text, ${page.title}::text, ${page.text}::text)`;
      };
      // Nothing to search with beside the address: the page is read (or not), and the person is asked what they want of it.
      const only: AssistantReply | null = toks(found.rest).length > 0 ? null : {
        kind: 'greet',
        text: page.ok ? `I have read “${page.title}”. Ask me anything about it.` : 'Paste another link, or ask your question in words.',
        passages: [], sources: [], visit: [], file: null,
      };
      return { question: found.rest === '' ? question : found.rest, items, link, only, keep };
    },
  };
}
