/**
 * THE ASSISTANT PAGE'S PURE RULES (sir's "CostumeAI assistant · version 1", design/uploads/assistant-v1-19-dec.html):
 * the places tree, the file checks, his message list and wording, and the Settings form's checks. Nothing here
 * searches: the bot's answers, its words and its scores are the server's (lib/assistant-contract.ts), and this page
 * only shows them.
 */
import { ASSISTANT_MESSAGE_KEYS, type AssistantAdminState, type AssistantWebsite, type AssistantItem, type AssistantItemKind, type AssistantItemStatus, type AssistantLane, type AssistantMenu, type AssistantMessageKey, type AssistantMessages, type AssistantPage, type AssistantPlaces, type AssistantProject, type AssistantSettings } from '../../../lib/assistant-contract';
import { fmt } from '../format';

export const PATH = '/api/admin/cms/assistant';

/**
 * A route of one website's assistant (0242): every tab reads and writes the website picked above them. The API reads
 * `?website=` where a row is made or the setup is read; a route that names an existing row by its id ignores it.
 */
export const atWebsite = (url: string, websiteId: string): string => `${url}${url.includes('?') ? '&' : '?'}website=${encodeURIComponent(websiteId)}`;

/** The line a website puts on its pages (public/embed.js): this app's address and the website's public id. */
export const embedLine = (app: string, publicId: string): string => `<script src="${app}/embed.js" data-site="${publicId}" async></script>`;

/** Where a website's own server asks it: this app's address, which forwards to the API (app/api/sites). */
export const siteApi = (app: string, publicId: string): string => `${app}/api/sites/${publicId}`;

/** Origins as typed, one a line (a comma or a space also separates them); the server checks each and lowercases it. */
export const readOrigins = (text: string): string[] => text.split(/[\s,]+/).map((x) => x.trim()).filter((x) => x !== '');

export const originsText = (origins: readonly string[]): string => origins.join('\n');

export const MB = 1024 * 1024;
/** The contract's limit for a file, before encoding. */
export const FILE_MAX_MB = 5;
/** The contract's limit for a note. */
export const NOTE_MAX = 20_000;
/** What his Add data tab takes, and what his chat lets a customer attach. */
export const LIBRARY_EXTS = ['pdf', 'doc', 'docx', 'txt'] as const;
export const CHAT_EXTS = ['pdf', 'doc', 'docx'] as const;

/** The place an item has when it answers on every menu. */
export const ALL = 'all';

export function ext(name: string): string {
  const at = name.lastIndexOf('.');
  return at < 0 ? '' : name.slice(at + 1).toLowerCase();
}

const MIME: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};

/** The browser leaves `type` empty for some files (a .docx on some systems); the name says what it is. */
export function mimeOf(name: string, type: string): string {
  return type !== '' ? type : MIME[ext(name)] ?? 'application/octet-stream';
}

/** Checked in the browser before anything is read or sent: the kind by its name, then the size. */
export function checkFile(f: { name: string; size: number }, exts: readonly string[], maxMB: number): 'ok' | 'type' | 'size' {
  if (!exts.includes(ext(f.name))) return 'type';
  if (f.size > maxMB * MB) return 'size';
  return 'ok';
}

/** His `fmt`: "900 B", "52 KB", "1.2 MB". */
export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / MB).toFixed(1)} MB`;
}

/** A data URL's payload: the base64 the contract sends. */
export function base64Of(dataUrl: string): string {
  const at = dataUrl.indexOf(',');
  return at < 0 ? dataUrl : dataUrl.slice(at + 1);
}

/** The server's order for anything it numbers, whatever order the list arrived in. */
export const byPosition = <T extends { position: number }>(a: readonly T[]): T[] => [...a].sort((x, y) => x.position - y.position);

/** "Group › Page": a ">" typed on a keyboard is read as his "›". */
export const normalisePath = (p: string): string => p.trim().replace(/\s*[>›]\s*/g, ' › ').replace(/\s+/g, ' ');

/** His tree's two levels: the group before the first "›", and the rest. A path with no "›" is its own leaf. */
export function splitPath(path: string): [string, string] {
  const parts = path.split('›');
  const top = (parts[0] ?? '').trim();
  const leaf = parts.slice(1).join('›').trim();
  return [top, leaf === '' ? path.trim() : leaf];
}

export interface MenuGroup { name: string; menus: { id: string; leaf: string }[] }

/** His `groups()`: menus gathered under their group, the groups in the order their first menu comes. */
export function menuGroups(menus: readonly AssistantMenu[]): MenuGroup[] {
  const out: MenuGroup[] = [];
  const at = new Map<string, MenuGroup>();
  for (const m of byPosition(menus)) {
    const [top, leaf] = splitPath(m.path);
    let g = at.get(top);
    if (g === undefined) {
      g = { name: top, menus: [] };
      at.set(top, g);
      out.push(g);
    }
    g.menus.push({ id: m.id, leaf });
  }
  return out;
}

/** Ticking menus on or off. Any menu ticked means the item is no longer "All places". */
export function toggleMenus(sel: AssistantPlaces, ids: readonly string[], on: boolean): AssistantPlaces {
  const base = sel.filter((x) => x !== ALL);
  if (on) return [...base, ...ids.filter((id) => !base.includes(id))];
  return base.filter((x) => !ids.includes(x));
}

export function groupState(sel: AssistantPlaces, ids: readonly string[]): 'all' | 'some' | 'none' {
  const n = ids.filter((id) => sel.includes(id)).length;
  return n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
}

/** His `psum` line. */
export function placesSummary(sel: AssistantPlaces): string {
  if (sel.includes(ALL)) return 'All places selected';
  if (sel.length === 0) return 'No place selected';
  return `${sel.length} place${sel.length === 1 ? '' : 's'} selected`;
}

/** Ticked menus that have since been removed are dropped, as his `renderAdd` does. */
export const pruneSel = (sel: AssistantPlaces, menus: readonly AssistantMenu[]): AssistantPlaces =>
  sel.filter((id) => id === ALL || menus.some((m) => m.id === id));

/** A place as a person reads it: "All places", or the menu's path; `missing` when it names no menu. */
export function placeName(id: string, menus: readonly AssistantMenu[], missing: string): string {
  if (id === ALL) return 'All places';
  return menus.find((m) => m.id === id)?.path ?? missing;
}

/** What a lane reads, for his "Lane: … · reads …" line. */
export function laneReads(lane: AssistantLane, menus: readonly AssistantMenu[]): string {
  if (lane.everything) return 'reads everything';
  const names = lane.menuIds.map((id) => placeName(id, menus, '(removed menu)'));
  return names.length === 0 ? 'reads no menu yet' : `reads ${names.join(', ')}`;
}

/** The page the chat opens on first: the fallback page ("/"), else the first the server lists. */
export function homePage(pages: readonly AssistantPage[]): AssistantPage | null {
  const sorted = byPosition(pages);
  return sorted.find((p) => p.match === '/') ?? sorted[0] ?? null;
}

/**
 * His `fill`: `{bot}` is the bot's name, `{menu}` the name of the menu the customer's page belongs to (else the
 * page's own name), as the server fills it. A preview with no page marks where that name will go.
 */
export const fill = (t: string, bot: string, menu = '‹menu name›'): string => t.replace(/\{bot\}/g, bot).replace(/\{menu\}/g, menu);

/** What `{menu}` stands for on a page, as the server reads it: the last part of its menu's path, else the page's name. */
export function menuWord(page: AssistantPage | null, menus: readonly AssistantMenu[]): string {
  if (page === null) return '';
  const m = page.menuId === null ? undefined : menus.find((x) => x.id === page.menuId);
  if (m === undefined) return page.name;
  const parts = m.path.split('›').map((x) => x.trim()).filter((x) => x !== '');
  return parts[parts.length - 1] ?? m.path.trim();
}

/** "Quick questions, one per line". */
export const quickList = (t: string): string[] => t.split(/\n+/).map((x) => x.trim()).filter((x) => x !== '');

/** His auto title for a note with none: its first forty characters. */
export const autoTitle = (t: string): string => t.slice(0, 40) + (t.length > 40 ? '…' : '');

/** His tab 05, group by group, label by label. */
export const MESSAGE_GROUPS: readonly (readonly [string, readonly (readonly [AssistantMessageKey, string])[]])[] = [
  ['Answers', [['greet', 'Reply to "hi"'], ['notfound', 'Nothing found'], ['refuse', 'Off topic'], ['visit', 'Label above the menu links']]],
  ['Team and demo', [['nudge', 'After silence'], ['confused', 'When the customer is confused, or two searches find nothing'], ['team', 'Button: team'], ['demo', 'Button: demo']]],
  ['Files', [['fileOk', 'File accepted'], ['fileType', 'Wrong file type'], ['fileSize', 'File too big']]],
];

export const MESSAGE_LABEL: Readonly<Record<AssistantMessageKey, string>> = Object.fromEntries(
  MESSAGE_GROUPS.flatMap(([, rows]) => rows.map(([k, l]) => [k, l])),
) as Record<AssistantMessageKey, string>;

/** His wording for every line, which "Reset all messages" puts back. */
export const SIRS_MESSAGES: AssistantMessages = {
  greet: 'Hi! I am {bot}. What are you working on today?',
  notfound: 'I could not find this in our material. Try other words, or ask our team.',
  refuse: 'I can only help with costumes, scenes and our products.',
  visit: 'You could also visit',
  nudge: 'Do you want to talk to our team, or see a product demo?',
  confused: 'Not sure where to start? Our team can help, or you can book a demo.',
  team: 'Talk to our team',
  demo: 'Book a demo',
  fileType: 'Only PDF or Word files can be attached.',
  fileSize: 'This file is over the size limit.',
  fileOk: 'Got your file. I will read it together with your question.',
};

export const sameMessages = (a: AssistantMessages, b: AssistantMessages): boolean => ASSISTANT_MESSAGE_KEYS.every((k) => a[k] === b[k]);

export const KIND_LABEL: Readonly<Record<AssistantItemKind, string>> = { note: 'Note', pdf: 'PDF', word: 'Word', txt: 'Text file' };

/** The library's status chip: its words and its tone. */
export const STATUS: Readonly<Record<AssistantItemStatus, readonly [string, 'g' | 'a' | 'r']>> = {
  indexed: ['Searchable', 'g'],
  no_text: ['No text found', 'a'],
  unreadable: ['Unreadable', 'r'],
};

/**
 * The admin's switch is not the whole story: the chat corner is the assistant only while the project it answers from
 * (it asks with none: the first) has an item searched. That is read from the server's `corner`, the corner's own
 * reading (app.assistant_snapshot), not worked out again here from the items, so the two cannot disagree. Until then
 * members keep the helper over the app's guides, and this line, beside "Add the app's help guides", says so, naming
 * the project: the library may hold scans, or searched items in another project, so it is not called empty. Null when
 * the switch is off, or that project has something searched. Read from the saved state, as the corner is.
 */
export function emptyLibraryLine(s: {
  settings: Pick<AssistantSettings, 'onSite'>; corner: AssistantAdminState['corner']; projects: readonly Pick<AssistantProject, 'id' | 'name'>[];
  /** The website picked (0242). Another website has no helper to fall back on: its chat simply has nothing to say. */
  website?: Pick<AssistantWebsite, 'home' | 'name'>;
}): string | null {
  if (!s.settings.onSite || s.corner.stocked) return null;
  const name = s.projects.find((p) => p.id === s.corner.projectId)?.name;
  if (s.website !== undefined && !s.website.home) {
    return `The assistant is on, but nothing in ${name ?? 'the project it answers from'} is searchable yet, so ${s.website.name}’s chat has nothing to answer from. Add data${name === undefined ? '' : ` to ${name}`}.`;
  }
  // 0232 keeps at least one project and the corner reads the first, so the name is always found; without it, still true.
  if (name === undefined) {
    return 'The assistant is on, but nothing the chat corner answers from is searchable yet, so members still see the help guide. Add data, or add the app’s help guides.';
  }
  return `The assistant is on, but nothing in ${name}, the project the chat corner answers from, is searchable yet, so members still see the help guide. `
    + `Add data to ${name}, or add the app’s help guides.`;
}

/**
 * What was left out of a file when it was read, in a sentence for the library row: its lines repeated at the top or
 * bottom of its pages, and its passages repeated word for word. Null when nothing was (or the item is a note, or was
 * never read), so the row says nothing rather than "0 left out".
 */
export function cleanedLine(cleaned: AssistantItem['cleaned']): string | null {
  if (cleaned === undefined) return null;
  const parts: string[] = [];
  const n = cleaned.repeatedLines;
  const d = cleaned.duplicatePassages;
  if (n > 0) parts.push(`${fmt(n)} line${n === 1 ? '' : 's'} repeated across pages (headers, footers, page numbers)`);
  if (d > 0) parts.push(`${fmt(d)} repeated passage${d === 1 ? '' : 's'}`);
  return parts.length === 0 ? null : `Left out ${parts.join(' and ')}.`;
}

/** The Settings form, as typed: numbers stay text until Save, so a half-typed "1" of "12" is never refused. */
export interface SettingsDraft { bot: string; idleSeconds: string; contactHref: string; maxFileMB: string; topicWords: string; onSite: boolean }

export const draftOf = (s: AssistantSettings): SettingsDraft => ({ ...s, idleSeconds: String(s.idleSeconds), maxFileMB: String(s.maxFileMB) });

/** The contract's ranges, checked before Save so the sentence is ours; the server checks them again. */
export function settingsOf(d: SettingsDraft): { value: AssistantSettings } | { error: string } {
  const bot = d.bot.trim();
  if (bot === '') return { error: 'Give the bot a name.' };
  const idle = Number(d.idleSeconds.trim());
  if (d.idleSeconds.trim() === '' || !Number.isInteger(idle) || idle < 3 || idle > 600) return { error: 'Seconds of silence must be a whole number from 3 to 600.' };
  const mb = Number(d.maxFileMB.trim());
  if (d.maxFileMB.trim() === '' || !Number.isInteger(mb) || mb < 1 || mb > FILE_MAX_MB) return { error: 'The largest customer file must be a whole number of MB from 1 to 5.' };
  const contactHref = d.contactHref.trim();
  if (!contactHref.startsWith('/')) return { error: 'The Contact us page address is a page of this site, starting with /.' };
  return { value: { bot, idleSeconds: idle, contactHref, maxFileMB: mb, topicWords: d.topicWords.trim().replace(/\s+/g, ' '), onSite: d.onSite } };
}
