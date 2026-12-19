/**
 * THE ASSISTANT'S API, AS BOTH SIDES SEE IT — sir's "CostumeAI assistant · version 1" (design/uploads/
 * assistant-v1-19-dec.html, 19 December 2026). apps/web/lib/assistant-contract.ts is the same file: a change to
 * one is made to the other in the same commit.
 *
 * The assistant answers only from material an admin adds, by finding the passages that share the question's words
 * and quoting them with their source. No model writes an answer: it works with no AI key, and it never says
 * anything the library does not.
 *
 * Routes (the web app forwards /api/assistant/… to /v1/assistant/… and /api/admin/… to /v1/admin/…):
 *
 *   for anyone, signed in or not
 *     GET  /v1/assistant/config?path=<pathname>            → AssistantConfig
 *     POST /v1/assistant/chat            AssistantAsk      → AssistantReply
 *
 *   for a platform admin (sir's CMS, /admin ▸ Site ▸ Assistant)
 *     GET    /v1/admin/cms/assistant                       → AssistantAdminState
 *     PUT    /v1/admin/cms/assistant/settings  { settings: AssistantSettings, messages: AssistantMessages } → { ok: true }
 *     POST   /v1/admin/cms/assistant/try       AssistantAsk → AssistantTryReply
 *     POST   /v1/admin/cms/assistant/menus     AssistantMenuInput → AssistantMenu
 *     PUT    /v1/admin/cms/assistant/menus/:id AssistantMenuInput → AssistantMenu
 *     DELETE /v1/admin/cms/assistant/menus/:id → { removed: true }   (also taken off every item, lane and page)
 *     POST   /v1/admin/cms/assistant/lanes     AssistantLaneInput → AssistantLane
 *     PUT    /v1/admin/cms/assistant/lanes/:id AssistantLaneInput → AssistantLane
 *     DELETE /v1/admin/cms/assistant/lanes/:id → { removed: true }   (409 for the last lane)
 *     POST   /v1/admin/cms/assistant/pages     AssistantPageInput → AssistantPage
 *     PUT    /v1/admin/cms/assistant/pages/:id AssistantPageInput → AssistantPage
 *     DELETE /v1/admin/cms/assistant/pages/:id → { removed: true }   (409 for the last page)
 *     POST   /v1/admin/cms/assistant/projects  { name } → AssistantProject
 *     DELETE /v1/admin/cms/assistant/projects/:id → { removed: true } (409 while it has items, or for the last one)
 *     POST   /v1/admin/cms/assistant/items       AssistantNoteInput → AssistantItem
 *     POST   /v1/admin/cms/assistant/items/file  AssistantFileInput → AssistantItem
 *     GET    /v1/admin/cms/assistant/items/:id   → AssistantItemDetail
 *     PATCH  /v1/admin/cms/assistant/items/:id   { projectId?, places? } → AssistantItem   ("Move here")
 *     DELETE /v1/admin/cms/assistant/items/:id   → { removed: true }
 *     POST   /v1/admin/cms/assistant/import-guides → { added: number, updated: number }
 *
 * Errors are `{ error: string }` with a 4xx status, worded for the person reading them.
 */

/** Every fixed line the customer can see (sir's tab 05). `{bot}` is the bot's name, `{menu}` a menu's name. */
export const ASSISTANT_MESSAGE_KEYS = ['greet', 'notfound', 'refuse', 'visit', 'nudge', 'confused', 'team', 'demo', 'fileOk', 'fileType', 'fileSize'] as const;
export type AssistantMessageKey = (typeof ASSISTANT_MESSAGE_KEYS)[number];
export type AssistantMessages = Record<AssistantMessageKey, string>;

/** Sir's tab 06 Basics, and whether the assistant is on the site at all. */
export interface AssistantSettings {
  bot: string;
  /** Seconds of silence after an answer before the team-or-demo prompt; 3–600. */
  idleSeconds: number;
  /** Where "Talk to our team" and "Book a demo" go; `?type=team|demo` is added. A path in this app. */
  contactHref: string;
  /** The largest file a customer may attach, in MB; 1–5. */
  maxFileMB: number;
  /** Extra words, space-separated, that make a question on topic. */
  topicWords: string;
  /**
   * The admin's switch: whether the chat corner shows the assistant on the site. On is not enough on its own: the
   * corner is the assistant only while the project it answers from also has a searched item (AssistantConfig.on).
   */
  onSite: boolean;
}

/** A menu of the site the bot can link to under "You could also visit" (tab 03). `path` reads "Group › Page". */
export interface AssistantMenu { id: string; path: string; keywords: string; href: string; position: number }
export interface AssistantMenuInput { path: string; keywords: string; href: string }

/** A lane reads only its menus' material; `everything` reads it all ("Ask anything"). */
export interface AssistantLane { id: string; name: string; everything: boolean; menuIds: string[]; position: number }
export interface AssistantLaneInput { name: string; everything: boolean; menuIds: string[] }

/**
 * What the bot says first on a page (tab 04). `match` is the pathname it is for: a page whose path equals it or
 * starts with it plus "/" gets it, the longest match winning; the page whose `match` is "/" is the fallback.
 */
export interface AssistantPage { id: string; name: string; match: string; menuId: string | null; opening: string; quick: string[]; position: number }
export interface AssistantPageInput { name: string; match: string; menuId: string | null; opening: string; quick: string[] }

export interface AssistantProject { id: string; name: string; items: number }

export type AssistantItemKind = 'note' | 'pdf' | 'word' | 'txt';
/** `indexed`: its passages are searched. `no_text`: a scan, or empty. `unreadable`: text the file does not map to letters, or an old .doc. */
export type AssistantItemStatus = 'indexed' | 'no_text' | 'unreadable';
/** Where an item belongs: menu ids, or exactly ['all']. */
export type AssistantPlaces = string[];

export interface AssistantItem {
  id: string;
  projectId: string;
  title: string;
  kind: AssistantItemKind;
  places: AssistantPlaces;
  status: AssistantItemStatus;
  /** The note's or file's size in bytes. */
  bytes: number;
  /** How many passages it was cut into; 0 unless indexed. */
  passages: number;
  /** Set for an `app guide` imported from the app's own help: `guide:<page key>`. Null for everything an admin added. */
  source: string | null;
  createdAt: string;
  /**
   * For a file that was read: what was left out before it was cut — lines repeated at the top or bottom of its pages
   * (a header, a footer, a page number), and passages that repeated an earlier one word for word. Absent for a note,
   * and for a file with no text.
   */
  cleaned?: { repeatedLines: number; duplicatePassages: number };
}
export interface AssistantItemDetail extends AssistantItem { text: string }

/** A note: up to 20,000 characters. */
export interface AssistantNoteInput { projectId: string; title: string; text: string; places: AssistantPlaces }

/** A file sent as base64: .pdf, .docx or .txt read on the server, up to 5 MB before encoding. */
export interface AssistantFile { name: string; type: string; data: string }
export interface AssistantFileInput { projectId: string; places: AssistantPlaces; file: AssistantFile }

export interface AssistantAdminState {
  projects: AssistantProject[];
  menus: AssistantMenu[];
  lanes: AssistantLane[];
  pages: AssistantPage[];
  items: AssistantItem[];
  messages: AssistantMessages;
  settings: AssistantSettings;
  /**
   * The chat corner's own reading (app.assistant_snapshot, asked with no project, as the corner asks): the project it
   * answers from, the first, and whether an item there is searched. The corner is the assistant only while the switch
   * is on AND this is stocked (AssistantConfig.on); searched items in another project do not count.
   */
  corner: { projectId: string; stocked: boolean };
}

/** What the chat corner needs before the first question. Messages come with `{bot}` already filled. */
export interface AssistantConfig {
  /**
   * The corner is the assistant: the admin's switch is on AND an item is searched (indexed, with a passage) in the
   * project the corner answers from, the first (it asks with none). False while nothing there is, so a member keeps
   * the helper over the app's guides until there is something to quote, and the chat refuses a question meanwhile (403).
   */
  on: boolean;
  bot: string;
  idleSeconds: number;
  contactHref: string;
  maxFileMB: number;
  lanes: { id: string; name: string }[];
  opening: { pageId: string | null; name: string; text: string; quick: string[] };
  messages: AssistantMessages;
}

/** A question. `path` is the page the customer is on; `projectId` defaults to the first project. */
export interface AssistantAsk { question: string; laneId?: string; path?: string; projectId?: string; file?: AssistantFile }

/**
 * `answer`: passages were found. `greet`: "hi". `notfound`: on topic, nothing matched. `offtopic`: nothing matched
 * and no costume word. `confused`: the customer said they are lost — the team-or-demo prompt, at once.
 */
export type AssistantReplyKind = 'answer' | 'greet' | 'notfound' | 'offtopic' | 'confused';

export interface AssistantReply {
  kind: AssistantReplyKind;
  /** The fixed line for every kind but `answer` (with `{bot}` filled); '' for an answer. */
  text: string;
  /** The passages quoted, in order, each pointing at its source by `n`. Empty unless `answer`. */
  passages: { text: string; source: number }[];
  /**
   * Numbered from 1. `itemId` is null for the customer's own attached file. `page`, a PDF's: the page the passages
   * citing this source are on, so one PDF quoted from two pages is two sources. Absent when the source names no pages.
   */
  sources: { n: number; title: string; itemId: string | null; page?: number }[];
  /** Up to three menus under "You could also visit". */
  visit: { path: string; href: string }[];
  /** The attached file, when there was one: whether it could be read, and why not. */
  file: { name: string; read: 'text' | 'no_text' | 'unreadable' | 'refused'; reason: string | null } | null;
}

/** For the admin's Try it panel only, never the customer: how the answer was found. */
export interface AssistantTrace {
  lane: string;
  page: string | null;
  words: string[];
  matched: number;
  used: { source: number; title: string; places: string[]; hit: string[]; score: number }[];
  menus: string[];
}
export interface AssistantTryReply extends AssistantReply { trace: AssistantTrace }

/* ── VOICE, PICTURES AND THE CHAT AS A DOCUMENT (0235; apps/api/src/routes/assistant-media.ts) ─────────────────────
 *
 * Sir, on the 19 December call: answers he can hear, pictures because costume is visual, and a long answer kept as a
 * document rather than read in a small box. None of it writes an answer. What Talk says is the reply's own words;
 * the pictures are ones an admin put on a note the answer quotes; the document is the conversation as it was shown.
 *
 *   for anyone
 *     POST /v1/assistant/chat   AssistantAsk & AssistantTalkAsk → AssistantReply & AssistantReplyMedia
 *
 *   for a platform admin
 *     POST /v1/admin/cms/assistant/try  AssistantAsk → AssistantTryReply & AssistantReplyMedia (the pictures, as above)
 *     GET  /v1/admin/cms/assistant/items/:id/pictures → AssistantItemPicture[]
 *     PUT  /v1/admin/cms/assistant/items/:id/pictures { pictures: AssistantPictureInput[] } → AssistantItemPicture[]
 *          A note's only; four at most, in the order given; each one uploaded first (POST /v1/admin/cms/images, which
 *          answers its sha256). 409 for a picture that has been on a mood board or in the Image workspace (0227).
 *
 * A picture is shown at /api/cms-image/<sha256>, its permanent address (0174).
 */

/** Asked by voice (the corner's Talk): the reply also carries the words to say. */
export interface AssistantTalkAsk { talk?: boolean }

/**
 * What Talk says for a reply: an answer's passages, or the fixed line of any other kind, with no [n] marker and no
 * address read out, at most 4,096 characters (a longer one is cut at a sentence and says the rest is on the screen).
 */
export interface AssistantSpoken { text: string }

/** A picture on a note the reply quotes. Its identity is (itemId, sha256); `position` is only its order on the note. */
export interface AssistantPicture { itemId: string; sha256: string; position: number; caption: string | null }

/**
 * Beside the reply's own fields: `spoken` only when asked by voice, `pictures` only when a quoted note has some to show.
 * `picturesMissing` when the quoted notes' pictures could not be read this time: the words are the whole answer, and
 * the pictures that go with it are missing, not absent.
 */
export interface AssistantReplyMedia { spoken?: AssistantSpoken; pictures?: AssistantPicture[]; picturesMissing?: true }

/**
 * A note's picture as the admin sees it. `withheld`: the picture is on the reference-only register (0227), so a
 * customer is never shown it, and the note cannot be saved with it again.
 */
export interface AssistantItemPicture { sha256: string; position: number; caption: string | null; withheld: boolean }
export interface AssistantPictureInput { sha256: string; caption: string | null }

/** A note takes four pictures at most; a caption is one line, 200 characters at most. */
export const ASSISTANT_NOTE_PICTURES = 4;
export const ASSISTANT_CAPTION_MAX = 200;
