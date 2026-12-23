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
 *   Every admin route above takes `?website=<id>` (0242): the website whose settings, lines, menus, lanes, pages and
 *   library it reads or changes. With none it is this app's own website ("Costume AI"), as before websites existed.
 *   The websites themselves, and the public API every website uses, are at the end of this file.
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
  /** 0242 · the website this state is of, with its published versions. */
  website: AssistantWebsiteDetail;
  /** Every website, for the picker, in their order. */
  websites: AssistantWebsite[];
  /** This app's own address (PUBLIC_WEB_URL): what the embed line loads from, and the home website's address. */
  appAddress: string;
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
  /**
   * 0245: the website's "Write answers with AI" is on and its month's cap not reached, so an answer is written by AI
   * from the library, with its sources; each reply still says when it is the exact passages instead (`writtenBy`).
   * Absent from an API before 0245, read as false.
   */
  writes?: boolean;
}

/**
 * A question. `path` is the page the customer is on; `projectId` defaults to the first project. `history` (0245): the
 * turns shown before it, oldest first, at most six, so a follow-up ("and in red?") is understood; never a source.
 */
export interface AssistantAsk { question: string; laneId?: string; path?: string; projectId?: string; file?: AssistantFile; history?: AssistantTurn[] }
export interface AssistantTurn { from: 'person' | 'bot'; text: string }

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
  /** 0244: `from` 'page' marks the visible text of the page the question was asked on (itemId null, not the customer's file). 0245: `href` is where a source's item opens. 0248: `from` 'link' is a page whose link was pasted in the chat, `href` its address. */
  sources: { n: number; title: string; itemId: string | null; page?: number; href?: string; from?: 'page' | 'link' }[];
  /** Up to three menus under "You could also visit". */
  visit: { path: string; href: string }[];
  /** The attached file, when there was one: whether it could be read, and why not. */
  file: { name: string; read: 'text' | 'no_text' | 'unreadable' | 'refused'; reason: string | null } | null;
}

/* ── ANSWERS WRITTEN FROM THE SOURCES, AND LONG ONES AS A PDF (0245; sir's assistant v2, tabs 07 and 13) ─────────────
 *
 * With the website's "Write answers with AI" on, an answer is written by AI from the passages found, and
 * every paragraph names the sources it rests on (packages/llm `runAssistantAnswer`). `passages` then holds those
 * paragraphs, each pointing at its first source, so a caller that reads only `passages` still reads the answer.
 * When the model cannot be used — switched off, the month's cap reached, no AI service, or an answer it refused —
 * the reply is the exact passages, as before, and says so: `writtenBy: 'extract'`. Never a blank, never an error.
 *
 *   for anyone
 *     POST /v1/assistant/pdf              { doc, seal }  → application/pdf (the reply's own answer, on the letterhead)
 *     POST /v1/sites/:siteId/pdf          { doc, seal }  → application/pdf (the same, for a website's visitor)
 *
 *   for a platform admin
 *     GET  /v1/admin/cms/assistant/outputs?website=      → AssistantOutputs
 *     PUT  /v1/admin/cms/assistant/outputs?website=      AssistantOutputsInput → AssistantOutputs
 */

/** How a long answer is delivered: ask the visitor (Keep in chat / Get PDF), keep it in the chat, or offer the PDF. */
export type AssistantLongAs = 'ask' | 'chat' | 'pdf';

/** Beside an answer's own fields (0245). */
export interface AssistantWritten {
  /** 'ai': written from the sources by the model. 'extract': the exact passages. Absent on a fixed line. */
  writtenBy?: 'ai' | 'extract';
  /** For 'ai': the paragraphs, each with every source it rests on, by `n`. */
  paragraphs?: { text: string; sources: number[] }[];
  /** Set on a long answer: how this website delivers it. */
  long?: { as: AssistantLongAs };
  /**
   * The answer as a PDF can print it, sealed by the server; absent when it cannot be printed (a script the PDF has no
   * font for). `letterhead`: the website has set its letterhead (a company name), so the PDF is on its paper.
   */
  pdf?: { doc: string; seal: string; letterhead: boolean };
  /** The model said the library does not answer this: the not-found line, with the team's button. */
  offerTeam?: true;
}

export interface AssistantLetterhead {
  company: string; tagline: string; address: string; web: string;
  /** '' or #rrggbb. */
  accent: string;
  paper: 'A4' | 'Letter';
  pageNumbers: boolean;
  sourcesTable: boolean;
  /** {bot} is the bot's name. */
  footer: string;
  signOff: string;
  confidential: string;
}

/** A website's tab 07 card, as the admin reads it. */
export interface AssistantOutputs {
  websiteId: string;
  aiAnswers: boolean;
  longAs: AssistantLongAs;
  longPages: number;
  letterhead: AssistantLetterhead;
  capReached: boolean;
  capUsd: number;
  month: { from: string; spentUsd: number; calls: number; unpriced: number };
}
export interface AssistantOutputsInput { aiAnswers: boolean; longAs: AssistantLongAs; longPages: number; capUsd: number; letterhead: AssistantLetterhead }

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

/* ── ONE ASSISTANT, MANY WEBSITES (0242; sir's RAG blueprint §11, and his call of 22 December 2026) ──────────────────
 *
 * The same chatbot for another website: only its address and its content change. A website has its own settings,
 * lines, menus, lanes, page openings and library (every admin route above, with `?website=`). "Publish" freezes its
 * setup as version N; the public API answers from the latest version and the live library. The first website is this
 * app ("Costume AI", `home`): its own chat corner reads its LIVE rows, as before.
 *
 *   for a platform admin
 *     POST   /v1/admin/cms/assistant/websites                 AssistantWebsiteInput → AssistantWebsiteKeyed (201; the key, once)
 *     PUT    /v1/admin/cms/assistant/websites/:id             AssistantWebsiteEdit → AssistantWebsite
 *     POST   /v1/admin/cms/assistant/websites/:id/key         → AssistantWebsiteKeyed (a new key; the old one stops at once)
 *     POST   /v1/admin/cms/assistant/websites/:id/publish     → AssistantPublished (201; 409 when nothing changed)
 *     GET    /v1/admin/cms/assistant/websites/:id/versions/:n → AssistantVersion (the JSON of one version)
 *     DELETE /v1/admin/cms/assistant/websites/:id             → { removed: true } (409 for this app, or while it has items)
 *     POST   /v1/admin/cms/assistant/websites/:id/sitemap     { text } → AssistantSiteMap (read what was pasted)
 *     POST   /v1/admin/cms/assistant/websites/:id/sitemap/fetch → AssistantSiteMap (its sitemap.xml, fetched by the server)
 *     POST   /v1/admin/cms/assistant/websites/:id/menus/import { rows: AssistantSiteMapPick[] } → AssistantMenusImported
 *
 *   for a website's visitors and its own server, with no session
 *     GET     /v1/sites/:siteId/settings?path=<pathname>       → AssistantSiteSettings
 *     POST    /v1/sites/:siteId/messages  AssistantSiteAsk     → AssistantSiteReply
 *     GET     /v1/sites/:siteId/frame                          → { origins: string[] } (who may show /embed/<siteId>)
 *     OPTIONS /v1/sites/:siteId/settings, …/messages           (a browser's preflight)
 *
 *   A browser call is answered when its Origin is one of the website's origins (CORS is sent for those alone), or is
 *   this app itself (the /embed/<siteId> window). A server sends `Authorization: Bearer <secret key>` instead. The
 *   key lives on that server, never in a web page. 403 for anything else, for a paused website, and for one with
 *   nothing published yet; 429 past a visitor's questions a minute or the website's questions a day.
 *
 * The embed line, for any page of the website:
 *   <script src="<appAddress>/embed.js" data-site="<publicId>" async></script>
 */

export type AssistantWebsiteStatus = 'active' | 'paused';

/** A website the assistant serves. Its key is never sent: its last four characters, and when it was made. */
export interface AssistantWebsite {
  id: string;
  /** The embed line's `data-site`: `site_` and 32 hex digits, which say nothing about the website. */
  publicId: string;
  name: string;
  /** An origin, such as https://shop.example.com. Null for this app, whose address is `appAddress`. */
  address: string | null;
  /** The origins allowed to show the chat and call the API from a browser. Empty for this app. */
  origins: string[];
  home: boolean;
  /** `paused`: the public API refuses it at once. This app's own corner does not read it. */
  status: AssistantWebsiteStatus;
  keyHint: string | null;
  keyMadeAt: string | null;
  /** Questions the public API answers for it in one day (UTC), and how many it has today. */
  dailyLimit: number;
  usedToday: number;
  position: number;
  /** Its latest published version; null while nothing is published. */
  version: number | null;
}
export interface AssistantWebsiteVersion { version: number; publishedAt: string; digest: string; publishedBy: string | null }
export interface AssistantWebsiteDetail extends AssistantWebsite {
  /** Newest first. */
  versions: AssistantWebsiteVersion[];
  /** Its setup differs from its latest version, or nothing is published yet. */
  changed: boolean;
}

/** A new website: its name, its address, and who may show it (its address alone when none are given). */
export interface AssistantWebsiteInput { name: string; address: string; origins: string[]; contactHref?: string }
export interface AssistantWebsiteEdit { name: string; address: string | null; origins: string[]; status: AssistantWebsiteStatus; dailyLimit: number }
/** The secret key, shown this once: only its sha256 is kept. */
export interface AssistantWebsiteKeyed { website: AssistantWebsite; key: string }
export interface AssistantPublished { version: number; publishedAt: string; digest: string }

/** What a version freezes: the website's chatbot as its rows stood. A later settings group adds a key. */
export interface AssistantPublishedConfig {
  settings: AssistantSettings;
  messages: AssistantMessages;
  menus: AssistantMenu[];
  lanes: AssistantLane[];
  pages: AssistantPage[];
}
export interface AssistantVersion extends AssistantPublished { config: AssistantPublishedConfig }

/**
 * A site map read into menu rows (sir's blueprint, step 3): a sitemap.xml, a list of addresses, or a menu outline
 * ("Group › Page | /link", one a line, indented lines under a group). Only addresses on the website's own address
 * are kept. Each row is compared with the website's menus by its LINK and its PATH, never by position: `unchanged`
 * both match one menu, `changed` one of them does (a rename, or a moved link), `new` neither. `gone` are menus the
 * list does not name. Rows that look like an account, a basket, a policy or a file are suggested `skip`.
 */
export interface AssistantSiteMapRow {
  /** Its identity on this screen, minted by the server: the same link is never two rows. */
  key: string;
  path: string;
  href: string;
  keywords: string;
  suggest: 'tick' | 'skip';
  why: string | null;
  status: 'new' | 'unchanged' | 'changed';
  /** The menu it matched, for `unchanged` and `changed`. */
  menuId: string | null;
}
export interface AssistantSiteMap {
  kind: 'sitemap' | 'index' | 'addresses' | 'outline';
  rows: AssistantSiteMapRow[];
  gone: { id: string; path: string; href: string }[];
  /** Lines or addresses left out, and why (another website, not an address). */
  refused: { text: string; why: string }[];
  /** A sitemap index names other sitemaps rather than pages: their addresses, to fetch or paste next. */
  sitemaps: string[];
  /** More than 500 rows were found; the first 500 are here. */
  truncated: boolean;
  /** Where a fetched site map came from. */
  fetched?: string;
}
export interface AssistantSiteMapPick { path: string; keywords: string; href: string; laneId: string | null }
export interface AssistantMenusImported { added: number; existing: number; laned: number }

/**
 * 0243 · the human assistant (the client's assistant v2, tab 08): her name, lines, how she sounds and what she may do.
 * One row per website, and LIVE: saved in her tab, heard by that website's visitors next, with no version.
 */
export interface AssistantHumanSettings {
  name: string;
  greeting: string;
  quietLine: string;
  lang: 'en-IN' | 'en-GB' | 'en-US';
  /** '' is "Automatic (a clear, calm voice)"; else a browser voice's name. */
  voice: string;
  rate: number;
  pitch: number;
  pauseMs: number;
  patienceSeconds: number;
  mayOpen: boolean;
  mayReport: boolean;
  mayTeam: boolean;
  showText: boolean;
}

/**
 * The corner's config for a website's page, from its latest version, with links on the website's own address; and
 * the website's human assistant as she is now (0243), so the corner in its frame speaks as that website's, with the
 * version's menus she may open when asked ("take me to delivery"), each on the website's own address.
 */
export interface AssistantSiteSettings extends AssistantConfig {
  site: { id: string; name: string; address: string; version: number };
  human: AssistantHumanSettings;
  menus: { path: string; href: string }[];
}
/** A question from a website: `lane` or `laneId` picks a lane; `session` is the caller's own, given back. */
export interface AssistantSiteAsk {
  question: string;
  lane?: string;
  laneId?: string;
  session?: string;
  path?: string;
  file?: AssistantFile;
  talk?: boolean;
}
/** The in-app chat's reply, with the website's version and, when one was sent, the caller's session. */
export type AssistantSiteReply = AssistantReply & AssistantReplyMedia & { version: number; session?: string };

/* ── BUILD R · WHO SEES WHAT, MENU LINKS, ANSWER OPTIONS AND THE RULES (0247; the client's assistant v2, tabs 01, 09,
 *    10 and 11, 22 December 2026) ────────────────────────────────────────────────────────────────────────────────────
 *
 * WHO SEES WHAT. A library item is for everyone (the default), for signed-in members, or for staff only. The items a
 * person may not see are removed BEFORE the search, so they never shape an answer, a source or a suggestion. Who is
 * who comes from the server, never from the browser: in this app's own corner, signed out is a visitor, signed in a
 * member, and staff whoever the admin console lets in (a platform administrator who is not disabled). Another
 * website's visitors (the embed and the public API) are all visitors: the site API carries no identity a website's
 * server signs for a person — its key names the website, and `session` is the caller's own label — so nothing there
 * can vouch for a member. A reply that rests on a members-only or staff-only item says `restricted: true`, and the
 * corner offers no way to share it.
 *
 * MENU LINKS. Two menus of a website joined, with a name and the reason they belong together: a lane that reads one
 * reads the other, and a menu offered under "You could also visit" brings the menu linked to it (still three at most).
 *
 * ANSWER OPTIONS. What a website's assistant uses, each on or off, live. `voiceNotes` and `pastedLinks` are kept for
 * the voice notes and the pasted links built beside this; they are stored and shown, on to start.
 *
 * THE RULES. "The rules, as visitors read them" (one step a line), and under them a list the server builds from the
 * website's real settings, so it is never out of date.
 *
 *   for anyone
 *     GET  /v1/assistant/rules?path=                      → AssistantRulesPage (this app's corner, for the person asking)
 *     GET  /v1/sites/:siteId/rules                        → AssistantRulesPage (a website's corner, for a visitor)
 *
 *   for a platform admin (every route takes ?website=, as above)
 *     GET    /v1/admin/cms/assistant                      → AssistantAdminState, now with `rules` and each item's `visibility`
 *     POST   /v1/admin/cms/assistant/try                  AssistantTryAsk → AssistantTryReply (its trace says who was asking,
 *                                                           how many items were left out for them, and the menus links added)
 *     POST   /v1/admin/cms/assistant/items, …/items/file  also take `visibility`
 *     PATCH  /v1/admin/cms/assistant/items/:id/visibility { visibility } → AssistantItem
 *     PUT    /v1/admin/cms/assistant/options              { options: AssistantOptions } → AssistantRulesAdmin
 *     PUT    /v1/admin/cms/assistant/rules                { text } → AssistantRulesAdmin
 *     GET    /v1/admin/cms/assistant/rules/preview        → AssistantRulesPage (as a visitor of that website reads it)
 *     POST   /v1/admin/cms/assistant/links                AssistantMenuLinkInput → AssistantMenuLink (201)
 *     PUT    /v1/admin/cms/assistant/links/:id            AssistantMenuLinkInput → AssistantMenuLink
 *     DELETE /v1/admin/cms/assistant/links/:id            → { removed: true }
 *     POST   /v1/admin/cms/assistant/links/test           { question } → AssistantLinkTest
 */

export type AssistantVisibility = 'everyone' | 'members' | 'staff';
export const ASSISTANT_VISIBILITIES: readonly AssistantVisibility[] = ['everyone', 'members', 'staff'];
export type AssistantAudience = 'visitor' | 'member' | 'staff';
export const ASSISTANT_AUDIENCES: readonly AssistantAudience[] = ['visitor', 'member', 'staff'];

export const ASSISTANT_OPTION_KEYS = ['pageFirst', 'menuSuggestions', 'menuLinks', 'followUps', 'visitorFiles', 'voiceNotes', 'pastedLinks'] as const;
export type AssistantOptionKey = (typeof ASSISTANT_OPTION_KEYS)[number];
export type AssistantOptions = Record<AssistantOptionKey, boolean>;

export interface AssistantMenuLink { id: string; a: string; b: string; name: string; reason: string; position: number }
export interface AssistantMenuLinkInput { a: string; b: string; name: string; reason: string }

/** Tabs 09, 10 and 11 as the admin reads them. `aiAnswers` is 0245's switch, shown here and changed in its own tab. */
export interface AssistantRulesAdmin {
  websiteId: string;
  options: AssistantOptions;
  text: string;
  /** The client's own wording, to put back. */
  defaultText: string;
  aiAnswers: boolean;
  links: AssistantMenuLink[];
}

/** What "How this chat works" shows: the admin's steps, one a line, then what the chat really does, built by code. */
export interface AssistantRulesPage { steps: string[]; facts: { key: string; text: string }[] }

/** Tab 11's "Test a question": the menus the question's words match, and the menus their links add. */
export interface AssistantLinkTest { answering: { id: string; path: string }[]; added: { id: string; path: string; link: string }[] }

/** Tab 01's question, asked as a visitor, a member or staff would be answered (a visitor when none is said). */
export interface AssistantTryAsk extends AssistantAsk { customerIs?: AssistantAudience }

/* What this build adds to types declared above (TypeScript merges an interface declared twice in one module). */
export interface AssistantItem { visibility?: AssistantVisibility }
export interface AssistantNoteInput { visibility?: AssistantVisibility }
export interface AssistantFileInput { visibility?: AssistantVisibility }
export interface AssistantAdminState { rules?: AssistantRulesAdmin }
/** False when the website takes no files in its chat ("Visitors' files" off); absent before 0247, read as true. */
export interface AssistantConfig { visitorFiles?: boolean }
/** Set when the reply rests on a members-only or staff-only item: it cannot be shared. */
export interface AssistantReply { restricted?: true }
export interface AssistantTrace {
  customerIs?: AssistantAudience;
  /** Library items left out before the search for that person. */
  hidden?: number;
  /** Menus a link added: to what the lane reads, or to "You could also visit". */
  linked?: string[];
}

/* ── S · SHARE, THE DEMO PAGE AND PASTED LINKS (0248; the client's assistant v2, tabs 13 and 15, and tab 09's
 * "Web-page RAG") ──────────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Under an answer, the buttons the website's admin chose, writing the answer in the website's layout: Send to our team,
 * WhatsApp (to the team's number, or to whomever the person picks), Email (the person's own mail app, addressed to the
 * team when it has an email) and Copy. "Book a demo" opens the website's demo page: a heading, an introduction, time
 * slots and a short form whose request lands in Leads as a "Demo request", then the website's video tutorials. A link
 * pasted in the chat is read once by the server (that one page, never the pages it links to) and answered from like
 * a chat file, cited as "Page: <its title>" with the link; one that cannot be read says why.
 *
 *   for anyone
 *     GET  /v1/assistant/config                          AssistantConfig now carries `share` (AssistantShare)
 *     GET  /v1/sites/:siteId/settings                    likewise, the website's own
 *     GET  /v1/assistant/demo                            → AssistantDemoPage (Costume AI's own)
 *     POST /v1/assistant/demo     AssistantDemoRequest   → AssistantDemoBooked (201)
 *     GET  /v1/sites/:siteId/demo                        → AssistantDemoPage (the page at /embed/<siteId>/demo)
 *     POST /v1/sites/:siteId/demo AssistantDemoRequest   → AssistantDemoBooked (201)
 *     POST /v1/assistant/chat, /v1/sites/:siteId/messages  a reply may carry `link` (AssistantLinkRead)
 *
 *   for a platform admin
 *     GET    /v1/admin/cms/assistant/share?website=                 → AssistantShareAdmin
 *     PUT    /v1/admin/cms/assistant/share?website=   AssistantShareInput → AssistantShareAdmin
 *     POST   /v1/admin/cms/assistant/tutorials?website= AssistantTutorialInput → AssistantShareAdmin (201)
 *     PUT    /v1/admin/cms/assistant/tutorials/:id     AssistantTutorialInput → AssistantShareAdmin
 *     POST   /v1/admin/cms/assistant/tutorials/:id/move { direction: 'up' | 'down' } → AssistantShareAdmin
 *     DELETE /v1/admin/cms/assistant/tutorials/:id                  → AssistantShareAdmin
 *
 * Every one is LIVE, as the letterhead is: saved here, a website's visitors get it next, with nothing to publish.
 */

export const ASSISTANT_SHARE_BUTTONS = ['team', 'whatsapp', 'email', 'copy'] as const;
export type AssistantShareButton = (typeof ASSISTANT_SHARE_BUTTONS)[number];

/** What the chat corner needs to share an answer, and where "Book a demo" goes. */
export interface AssistantShare {
  /** '' when the team has none. */
  teamEmail: string;
  /** '' lets the person pick whom to send it to; else + and the digits, such as +919876543210. */
  teamWhatsapp: string;
  /** The buttons shown under an answer, in this order. */
  buttons: AssistantShareButton[];
  /** How a shared answer is written: {title} the question, {text} the answer with its sources, {link} the page. */
  layout: string;
  /** The website's demo page: a path in this app for Costume AI, else this app's /embed/<siteId>/demo address. */
  demoHref: string;
}

export interface AssistantDemoText { heading: string; intro: string; slots: string[] }

/** A video on the demo page. Its identity is `id`; `position` is only its order. `menu` '' is "No menu". */
export interface AssistantTutorial { id: string; title: string; duration: string; menu: string; url: string; description: string; position: number }
export interface AssistantTutorialInput { title: string; duration: string; menu: string; url: string; description: string }

/** The demo page as a visitor reads it. `menus`: the website's menus by path, for "What would you like to see". */
export interface AssistantDemoPage extends AssistantDemoText {
  site: { name: string; home: boolean };
  menus: string[];
  tutorials: AssistantTutorial[];
  /** Where "Back to chat" goes: the website's own address, or '/' in this app. */
  back: string;
}

/** A demo request. `contact` is an email or a WhatsApp number; `interest` '' is "Everything"; `slot` one offered. */
export interface AssistantDemoRequest { name: string; contact: string; slot: string; interest: string; note: string }
export interface AssistantDemoBooked { ok: true }

export interface AssistantShareSettings { teamEmail: string; teamWhatsapp: string; buttons: AssistantShareButton[]; layout: string }
export interface AssistantShareInput extends AssistantShareSettings { demo: AssistantDemoText }
export interface AssistantShareAdmin {
  websiteId: string;
  share: AssistantShareSettings;
  demo: AssistantDemoText;
  tutorials: AssistantTutorial[];
  /** The website's menus by path, for a tutorial's menu. */
  menus: string[];
  site: { name: string; home: boolean };
  /** Where its demo page is, to open it. */
  demoHref: string;
}

/**
 * A link pasted in the question, read by the server: `text` it was read (and is a source of this reply when it
 * answers it), `failed` with the reason in the person's words. `readAt` is when it was read.
 */
export interface AssistantLinkRead { url: string; title: string | null; read: 'text' | 'failed'; reason: string | null; readAt: string | null }

/** Beside a reply's own fields (0248). */
export interface AssistantReplyLink { link?: AssistantLinkRead }

/** 0248: the corner's config gains the website's share settings and its demo page (absent from an API before 0248). */
export interface AssistantConfig { share?: AssistantShare }

/* ══ build V · voice (0246): which voice she speaks in, per website ══════════════════════════════════════════════════ */

/** 'browser': the visitor's browser voice, which is free; 'natural': the speech service's voice, a little per answer. */
export type AssistantVoiceSource = 'browser' | 'natural';
/**
 * 0246 · her settings carry this beside 0243's fields (GET /v1/human-assistant, the website's settings `human`, and
 * her tab). A save may leave it out, which keeps it as it is.
 */
export interface AssistantHumanVoice { voiceSource: AssistantVoiceSource }
