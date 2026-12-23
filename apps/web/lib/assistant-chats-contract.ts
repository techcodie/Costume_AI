/**
 * SAVED CHATS, A VISITOR'S FILES, PAGE READING AND THE LOOK (0244) — the routes as both sides see them.
 * apps/api/src/assistant/chats-contract.ts is the same file: a change to one is made to the other in the same commit.
 *
 * `:site` is `home` for this app's own chat corner, or a website's public id (`site_` and 32 hex digits) for the
 * /embed window on that website. The owner of every chat is established by the API: a signed-in member of this app
 * (its own corner only), or a visitor, who sends the random id their browser keeps in `x-assistant-visitor`; only
 * its sha256 is stored.
 *
 *   GET    /v1/chats/:site?path=<pathname>              → AssistantChatsState
 *   GET    /v1/chats/:site/:chatId                      → AssistantChat
 *   DELETE /v1/chats/:site/:chatId                      → { removed: true }   (its files with it)
 *   POST   /v1/chats/:site/files    AssistantChatFileStart → AssistantChatFileStarted (then PUT the bytes to `upload.url`)
 *   POST   /v1/chats/:site/files/:fileId/uploaded       → AssistantChatFile   (read in the background from here)
 *   GET    /v1/chats/:site/files/:fileId                → AssistantChatFile   (its progress)
 *   GET    /v1/chats/:site/files/:fileId/text           → text/plain, as a download ("Get the text")
 *
 *   for a platform admin
 *   GET    /v1/admin/cms/assistant/chat-prefs?website=  → AssistantChatPrefs
 *   PUT    /v1/admin/cms/assistant/chat-prefs?website=  AssistantChatPrefs → AssistantChatPrefs
 *
 * A question to POST /v1/assistant/chat or POST /v1/sites/:siteId/messages may carry AssistantChatAsk: `chatId`
 * (null: start a chat with this question) to save the question and its reply in that chat and search its owner's
 * files, and `page` (the visible text of the page it was asked on) to search that page first. A caller that sends
 * neither is answered exactly as before.
 */

export type AssistantChatsPer = 'page' | 'site';
export type AssistantFilesOn = 'page' | 'site';
export type AssistantAnswerFrom = 'first' | 'only';

/** The chat's look. Every key may be absent: absent is "as the chat is drawn by default", or as the website's own look. */
export interface AssistantLook {
  accent?: string;
  font?: string;
  corners?: 'none' | 'small' | 'round';
  side?: 'right' | 'left';
  theme?: 'light' | 'dark';
  /** Pick up the host website's button colour, font and roundness (true when absent); a value set above wins. */
  useSite?: boolean;
}

export interface AssistantChatPrefs {
  chatsPer: AssistantChatsPer;
  /** 1–365. */
  keepDays: number;
  filesOn: AssistantFilesOn;
  answerFrom: AssistantAnswerFrom;
  /** 1–50. */
  visitorFileMB: number;
  /** 1–100. */
  memberFileMB: number;
  look: AssistantLook;
}

export interface AssistantChatSummary { id: string; pageKey: string; title: string; createdAt: string; updatedAt: string; expiresAt: string }

export type AssistantChatFileStatus = 'waiting' | 'reading' | 'ready' | 'failed';

export interface AssistantChatFile {
  id: string;
  chatId: string;
  /** The page it was added on. */
  pageKey: string;
  name: string;
  /** 0246: 'voice', a voice note turned into words. */
  kind: 'pdf' | 'word' | 'txt' | 'voice';
  bytes: number;
  status: AssistantChatFileStatus;
  /** Why it failed, in the visitor's words; null unless failed. */
  reason: string | null;
  pagesDone: number;
  pagesTotal: number | null;
  passages: number;
  createdAt: string;
  /** 0246: a voice note's length in seconds, once known; null for every other file, and absent before 0246. */
  seconds?: number | null;
}

/** A reply as it was shown: the reply without its pictures and spoken words. */
export interface AssistantShown {
  kind: 'answer' | 'greet' | 'notfound' | 'offtopic' | 'confused';
  text: string;
  passages: { text: string; source: number }[];
  sources: { n: number; title: string; itemId: string | null; page?: number; from?: 'page' | 'link' }[];
  visit: { path: string; href: string }[];
  /**
   * 0245: 'ai' when the reply was written by AI from its sources, with its paragraphs and the sources each rests on;
   * 'extract' when it quoted the exact passages. Absent on a fixed line, and on a reply kept before 0245.
   */
  writtenBy?: 'ai' | 'extract';
  paragraphs?: { text: string; sources: number[] }[];
  /** 0247: the reply rests on members-only or staff-only material, so it is not offered for sharing. */
  restricted?: true;
}

export interface AssistantChatLine { position: number; role: 'visitor' | 'bot'; text: string; sources: AssistantShown | null; createdAt: string }

export interface AssistantChat extends AssistantChatSummary { messages: AssistantChatLine[]; files: AssistantChatFile[] }

export interface AssistantChatsState {
  /** What the corner needs of the website's choices; `maxFileMB` is this owner's (a visitor's or a member's). */
  prefs: { chatsPer: AssistantChatsPer; filesOn: AssistantFilesOn; answerFrom: AssistantAnswerFrom; maxFileMB: number; look: AssistantLook };
  /** A signed-in member's chats follow them to any device; a visitor's stay in this browser. */
  signedIn: boolean;
  /** The page key the path given comes to ('*' when the website keeps one chat). */
  pageKey: string;
  /** Newest first. */
  chats: AssistantChatSummary[];
  /** The newest chat of this page, with its lines and files; null when the page has none yet. */
  current: AssistantChat | null;
}

export interface AssistantChatFileStart {
  chatId: string | null; path: string; name: string; type: string; size: number;
  /** 0246: a voice note's length as the browser read it, in seconds, checked against the website's longest. */
  seconds?: number;
}
export interface AssistantChatFileStarted { chat: AssistantChatSummary; file: AssistantChatFile; upload: { url: string } }

export interface AssistantChatAsk {
  chatId?: string | null;
  /** A visitor's random id, for a caller that cannot send the header (a website's server). */
  visitor?: string;
  /** The visible text of the page the question was asked on, 20,000 characters at most; read for this question only. */
  page?: { text: string; title?: string };
}

/* ══ build V · voice notes (0246) ═══════════════════════════════════════════════════════════════════════════════════ */

/**
 * A website's voice-note settings (sir's tab 10): the largest note (MB, 1–25), the longest (minutes, 1–60), and who
 * may send one. GET and PUT /v1/admin/cms/assistant/voice-notes?website=<id>; his defaults are 5 MB and 10 minutes,
 * visitors off (each note costs money), members on.
 */
export interface AssistantVoicePrefs { maxMB: number; maxMinutes: number; forVisitors: boolean; forMembers: boolean }
/** What GET /v1/chats/:site adds for its owner (`voiceNotes`): whether they may send voice notes here, and the limits. */
export interface AssistantVoiceNotesFor { on: boolean; maxMB: number; maxMinutes: number }
export interface AssistantChatsVoiceState { voiceNotes: AssistantVoiceNotesFor }
