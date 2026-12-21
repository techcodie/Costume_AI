/**
 * THE LIVE SMOKE CHECK: a READ-ONLY content check for a deployed site (docs/live-smoke.md; entry
 * scripts/live-smoke.mts).
 *
 * After a deploy only two statuses used to be read, `/sign-in` and `/health`. A page that renders its own
 * failure answers 200 (scripts/smoke.mts says why), so a status proves nothing about content. This signs in
 * through the app's real password sign-in, reads a FIXED plan of pages and the API reads behind them, and
 * requires on each a marker that only real data produces: a `data-testid` the page renders only in its loaded
 * state, or a JSON key and shape. Where a page and an API read show the same rows, the page's rows must be the
 * API's rows, matched by id. Never by position, and never by script text.
 *
 * READ-ONLY, ENFORCED IN ONE PLACE. `Client.send` sends a GET only to one of the plan's own reads (READS), and a
 * POST only for the sign-in and the sign-out (WRITES), each matched on the whole address as it would be sent. A GET
 * is not read-only by being a GET: in this app `GET /admin/pages/open?title=…` makes a draft page. So nothing else
 * can leave, whatever a later edit to the plan asks for, until READS is edited too.
 *
 * THE CREDENTIALS are read by name, sent once in the sign-in's body, and never printed or put in a URL. Every
 * line goes out through `scrub`, which removes every spelling of them a server could echo back. A reason names
 * statuses, counts and markers only, never page text: on the live site that text is the client's work.
 */

export const USER_AGENT = 'costume-live-smoke';
/** Per request. A large script's Scene Studio is the slowest page in the plan. */
export const REQUEST_TIMEOUT_MS = 30_000;
/** The API caps a page of the scene listing at 200 (apps/web/lib/scene-listing.ts). */
const SCENE_PAGE = 200;
/** The same backstop the app keeps: 100 pages is 20,000 scenes. */
const SCENE_PAGES_MAX = 100;
/** What stands in a printed line for any spelling of a credential. */
export const REDACTED = '[redacted]';

export type Verdict<T = true> = { ok: true; value: T } | { ok: false; reason: string };
const yes: Verdict = { ok: true, value: true };
const ok = <T>(value: T): Verdict<T> => ({ ok: true, value });
const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

// ── configuration ───────────────────────────────────────────────────────────

export interface SmokeConfig {
  /** The site's origin: https, or http on this machine only. */
  readonly base: URL;
  readonly email: string;
  readonly password: string;
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * BASE_URL, SMOKE_EMAIL and SMOKE_PASSWORD, read by NAME. A problem names the variable and never repeats a
 * value: BASE_URL is refused rather than echoed when it carries a user name or a password of its own.
 */
export function readConfig(env: Readonly<Record<string, string | undefined>>): { ok: true; config: SmokeConfig } | { ok: false; problem: string } {
  const problems: string[] = [];
  const raw = (env['BASE_URL'] ?? '').trim();
  let base: URL | null = null;
  if (raw === '') {
    problems.push('BASE_URL is not set');
  } else {
    let parsed: URL | null = null;
    try { parsed = new URL(raw); } catch { problems.push('BASE_URL is not a URL'); }
    if (parsed !== null) {
      if (parsed.username !== '' || parsed.password !== '') problems.push('BASE_URL must not carry a user name or password');
      else if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && LOOPBACK.has(parsed.hostname))) {
        problems.push('BASE_URL must be https (plain http only for localhost)');
      } else if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
        problems.push('BASE_URL must be the site\'s origin alone, with no path, query or fragment');
      } else {
        base = parsed;
      }
    }
  }
  const email = env['SMOKE_EMAIL'] ?? '';
  const password = env['SMOKE_PASSWORD'] ?? '';
  if (email === '') problems.push('SMOKE_EMAIL is not set');
  if (password === '') problems.push('SMOKE_PASSWORD is not set');
  if (problems.length > 0 || base === null) return { ok: false, problem: problems.join('; ') };
  return { ok: true, config: { base, email, password } };
}

// ── scrubbing ───────────────────────────────────────────────────────────────

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every spelling of a secret a server or an error could carry back: as typed, URL- and form-encoded, inside JSON, and HTML-escaped. */
function spellings(secret: string): string[] {
  const html = secret.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return [...new Set([
    secret,
    encodeURIComponent(secret),
    new URLSearchParams({ s: secret }).toString().slice(2),
    JSON.stringify(secret).slice(1, -1),
    html,
    html.replace(/'/g, '&#x27;'),
    html.replace(/'/g, '&#39;'),
  ])].filter((s) => s !== '').sort((a, b) => b.length - a.length);
}

/** The text with every spelling of every secret replaced, in any letter case (an address is often echoed lowercased). */
export function scrub(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret === '') continue;
    for (const spelled of spellings(secret)) out = out.replace(new RegExp(escapeRegExp(spelled), 'gi'), REDACTED);
  }
  return out;
}

// ── the one door ────────────────────────────────────────────────────────────

export type Method = 'GET' | 'POST';

/** THE ONLY WRITES THIS CHECK MAY MAKE, by whole path: the sign-in a person makes, and the sign-out. */
export const WRITES: ReadonlyMap<string, string> = new Map([
  ['/api/login', 'the password sign-in (apps/web/app/api/login/route.ts)'],
  ['/api/account/logout', 'the sign-out every Sign out button makes (apps/web/lib/sign-out.ts)'],
]);

/**
 * THE ONLY READS THIS CHECK MAY MAKE, by whole address (path and query): the plan's, and nothing else. A GET is
 * not safe by being a GET. In this app `GET /admin/pages/open?title=…` makes a draft page when none matches
 * (apps/web/app/admin/pages/open/route.ts) and `GET /api/pinterest/callback` posts to the API, so the method alone
 * would let a later edit to the plan write to the live site.
 */
export const READS: readonly RegExp[] = [
  /^\/sign-in$/,
  /^\/api\/assistant\/config\?path=%2F$/,
  /^\/api\/drafts$/,
  /^\/api\/scripts\/[\w-]+\/scenes\?limit=\d+(?:&cursor=[\w.~%-]+)?$/,
  /^\/scene\?script=[\w-]+$/,
  /^\/api\/projects$/,
  /^\/projects$/,
  /^\/api\/moodboards$/,
  /^\/moodboards$/,
  /^\/api\/admin\/cms\/me$/,
  /^\/admin$/,
];

export class ReadOnlyViolation extends Error {
  constructor(method: string, path: string) {
    super(`refused ${method} ${path}: this check is read-only, and only the plan's own reads and the sign-in and sign-out may leave`);
    this.name = 'ReadOnlyViolation';
  }
}

/** An answer. `redirect` says where a 3xx pointed: a path on this site, or only the origin of another. */
export interface Reply { status: number; body: string; redirect: string | null }

const HTML = 'text/html,application/xhtml+xml';
const JSON_TYPE = 'application/json';

export class Client {
  readonly #base: URL;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  /** The session's cookies, in memory only, for this site only. */
  readonly #jar = new Map<string, string>();
  /** Every request that left, in order: method and path, never a body. */
  readonly sent: { method: Method; path: string }[] = [];

  constructor(base: URL, options: { fetch?: typeof fetch; timeoutMs?: number } = {}) {
    this.#base = base;
    // Wrapped, so the global is never called with this client as its `this`.
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.#timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  }

  hasCookie(name: string): boolean {
    return (this.#jar.get(name) ?? '') !== '';
  }

  /** Drop the session from memory. */
  forget(): void {
    this.#jar.clear();
  }

  /** A copy of the session's cookies: the sign-out sends the old session once more, to see the API refuse it. */
  cookies(): ReadonlyMap<string, string> {
    return new Map(this.#jar);
  }

  /** Put back cookies taken by `cookies()`. */
  restore(saved: ReadonlyMap<string, string>): void {
    this.#jar.clear();
    for (const [name, value] of saved) this.#jar.set(name, value);
  }

  /**
   * THE ONE DOOR. Every request this check makes comes through here, and here is where read-only is enforced:
   * a GET to one of READS, or a POST to exactly one of WRITES, matched on the address as it would be sent (so a
   * `..` cannot walk an allowed path into another). Anything else throws before a byte leaves. Redirects are never
   * followed, so the session's cookie never goes anywhere but this site.
   */
  async send(method: Method, path: string, json?: unknown): Promise<Reply> {
    if (!path.startsWith('/') || path.startsWith('//')) throw new ReadOnlyViolation(String(method), path);
    const url = new URL(path, this.#base);
    const target = `${url.pathname}${url.search}`;
    const allowed = url.origin === this.#base.origin && (method === 'GET'
      ? json === undefined && READS.some((read) => read.test(target))
      : method === 'POST' && WRITES.has(target));
    if (!allowed) throw new ReadOnlyViolation(String(method), path);

    const headers: Record<string, string> = { 'user-agent': USER_AGENT, accept: path.startsWith('/api/') ? JSON_TYPE : HTML };
    const cookie = [...this.#jar].map(([name, value]) => `${name}=${value}`).join('; ');
    if (cookie !== '') headers['cookie'] = cookie;
    if (method === 'POST') {
      headers['content-type'] = JSON_TYPE;
      headers['origin'] = this.#base.origin;
    }
    this.sent.push({ method, path });
    const response = await this.#fetch(url, {
      method,
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(this.#timeoutMs),
      ...(method === 'POST' ? { body: JSON.stringify(json ?? {}) } : {}),
    });
    const body = await response.text();
    this.#keep(response.headers.getSetCookie());
    return { status: response.status, body, redirect: this.#where(response.headers.get('location'), url) };
  }

  #where(location: string | null, from: URL): string | null {
    if (location === null) return null;
    try {
      const to = new URL(location, from);
      return to.origin === this.#base.origin ? `a redirect to ${to.pathname}` : `a redirect to another site, ${to.origin}`;
    } catch {
      return 'a redirect to an address that cannot be read';
    }
  }

  /** Set-Cookie lines into the jar; an empty value, `Max-Age=0` or a past `Expires` removes the cookie. */
  #keep(lines: readonly string[]): void {
    for (const line of lines) {
      const [pair = '', ...attributes] = line.split(';');
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attributes.some((attribute) => {
        const at = attribute.indexOf('=');
        const key = (at === -1 ? attribute : attribute.slice(0, at)).trim().toLowerCase();
        const v = at === -1 ? '' : attribute.slice(at + 1).trim();
        return (key === 'max-age' && Number(v) <= 0) || (key === 'expires' && Date.parse(v) <= Date.now());
      });
      if (value === '' || expired) this.#jar.delete(name);
      else this.#jar.set(name, value);
    }
  }
}

// ── reading markup ──────────────────────────────────────────────────────────

/** The markup a browser renders, without scripts and styles: Next's flight data lives in scripts, and a marker must be in the page. */
export function markup(html: string): string {
  return html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, ' ').replace(/<style\b[\s\S]*?<\/style\s*>/gi, ' ');
}

const decode = (s: string): string => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, '\'')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

export interface Tag { name: string; attrs: ReadonlyMap<string, string>; end: number }

/**
 * Every start tag carrying `data-testid="<testid>"`. React escapes `<`, `>` and `"` inside attribute values and
 * text, so a start tag is the stretch between the `<` before the attribute and the `>` after it, and the
 * attribute cannot be imitated by text.
 */
export function tagsWith(page: string, testid: string): Tag[] {
  const needle = `data-testid="${testid}"`;
  const out: Tag[] = [];
  for (let at = page.indexOf(needle); at !== -1; at = page.indexOf(needle, at + needle.length)) {
    const open = page.lastIndexOf('<', at);
    const close = page.indexOf('>', at);
    if (open === -1 || close === -1) continue;
    const inside = page.slice(open + 1, close);
    const name = /^[a-zA-Z][\w:-]*/.exec(inside)?.[0];
    if (name === undefined) continue;
    const attrs = new Map<string, string>();
    for (const a of inside.slice(name.length).matchAll(/([^\s"'<>/=]+)(?:="([^"]*)")?/g)) attrs.set(a[1] ?? '', decode(a[2] ?? ''));
    if (attrs.get('data-testid') !== testid) continue;
    out.push({ name: name.toLowerCase(), attrs, end: close + 1 });
  }
  return out;
}

const has = (page: string, testid: string): boolean => tagsWith(page, testid).length > 0;

/** The one element with this test id. Zero is a missing marker; two means the page is not the one this check knows. */
function only(page: string, testid: string, what: string): Verdict<Tag> {
  const found = tagsWith(page, testid);
  const [tag] = found;
  if (tag === undefined) return no(`no ${what} (${testid})`);
  if (found.length > 1) return no(`${found.length} ${what}s where there is one (${testid})`);
  return ok(tag);
}

/** The text inside an element, its own nested tags and React's `<!-- -->` text separators taken out. */
export function textOf(page: string, tag: Tag): string {
  const re = new RegExp(`<(/?)${escapeRegExp(tag.name)}\\b[^>]*>`, 'gi');
  re.lastIndex = tag.end;
  let depth = 1;
  let stop = page.length;
  for (let m = re.exec(page); m !== null; m = re.exec(page)) {
    depth += m[1] === '/' ? -1 : 1;
    if (depth === 0) { stop = m.index; break; }
  }
  return decode(page.slice(tag.end, stop).replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** The first of these empty, signed-out or unreachable states the page rendered, if any. */
function emptyState(page: string, testids: readonly string[]): string | null {
  return testids.find((t) => has(page, t)) ?? null;
}

/** Ids on the page against ids from the API: the same set, or what differs, as counts. */
function sameIds(what: string, onPage: readonly string[], fromApi: ReadonlySet<string>): Verdict {
  const shown = new Set(onPage);
  if (shown.size !== onPage.length) return no(`the page shows a ${what} twice`);
  const missing = [...fromApi].filter((id) => !shown.has(id)).length;
  const extra = [...shown].filter((id) => !fromApi.has(id)).length;
  if (missing === 0 && extra === 0) return yes;
  return no(`the page shows ${shown.size} ${what}s and the API lists ${fromApi.size}: ${missing} of the API's are not on the page, ${extra} on the page are not the API's`);
}

// ── the content predicates: pure, one per page or read ──────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** /sign-in: the role cards, which come from the API's `/v1/roles`; when that read fails the page says so instead. */
export function signInPage(html: string): Verdict {
  const page = markup(html);
  if (has(page, 'account-roles-unread')) return no('the page says the studio could not be reached (account-roles-unread)');
  if (!has(page, 'account-form')) return no('no sign-in form (account-form)');
  const roles = tagsWith(page, 'account-role').map((t) => t.attrs.get('data-role') ?? '');
  if (roles.length === 0) return no('no role cards (account-role)');
  if (roles.some((r) => r === '')) return no('a role card names no role (data-role)');
  if (new Set(roles).size !== roles.length) return no('a role card appears twice');
  return yes;
}

/** GET /api/assistant/config: the public chat corner's settings. 0232 seeds the bot and a lane, and the last lane cannot be removed. */
export function assistantConfig(json: unknown): Verdict {
  if (!isObject(json)) return no('the config is not an object');
  if (typeof json['on'] !== 'boolean') return no('the config has no `on` switch');
  if (!isId(json['bot'])) return no('the config names no bot');
  const lanes = json['lanes'];
  if (!Array.isArray(lanes) || lanes.length === 0) return no('the config has no lanes');
  if (!lanes.every((l) => isObject(l) && isId(l['id']))) return no('a lane has no id');
  if (!isObject(json['messages'])) return no('the config has no messages');
  const opening = json['opening'];
  if (!isObject(opening) || typeof opening['text'] !== 'string') return no('the config has no opening');
  return yes;
}

/** POST /api/login: `{ok: true}` and the session's cookie, which this check then carries. */
export function signInAnswer(status: number, json: unknown, hasSession: boolean): Verdict {
  if (status !== 200) return no(`HTTP ${status}${errorOf(json)}`);
  if (!isObject(json) || json['ok'] !== true) return no('the answer is not {ok: true}');
  if (!hasSession) return no('no session cookie (costume_token) was set');
  return yes;
}

/** POST /api/account/logout: `{ok: true}`, and the session's cookie cleared. Not enough on its own: see `sessionEnded`. */
export function signOutAnswer(status: number, json: unknown, hasSession: boolean): Verdict {
  if (status !== 200) return no(`HTTP ${status}${errorOf(json)}`);
  if (!isObject(json) || json['ok'] !== true) return no('the answer is not {ok: true}');
  if (hasSession) return no('the session cookie (costume_token) was not cleared');
  return yes;
}

/**
 * The OLD session, sent once more on a read after the sign-out: the API's refusal, a 401. The web's sign-out answers
 * `{ok: true}` and clears its cookies even when its call to the API failed (apps/web/app/api/account/[...rest]/
 * route.ts), so only this says the session ended. The web's own "no session" means the old one was not sent at all,
 * which checks nothing, so it is not a pass.
 */
export function sessionEnded(status: number, json: unknown): Verdict {
  if (status === 200) return no('the old session still reads (HTTP 200): the API did not end it');
  if (status !== 401) return no(`HTTP ${status}${errorOf(json)}, not a refusal of the old session`);
  if (isObject(json) && json['error'] === 'no session') return no('the old session was not sent, so its end was not checked');
  return yes;
}

/**
 * GET /api/drafts: the opening production's scripts, and one that has scenes to show. Any one with scenes will
 * do; it is asked for by id below, so nothing depends on the list's order.
 */
export function draftsRead(json: unknown): Verdict<{ id: string }> {
  if (!isObject(json) || !Array.isArray(json['scripts'])) return no('the answer has no `scripts` list');
  const scripts: unknown[] = json['scripts'];
  if (!scripts.every((s) => isObject(s) && isId(s['id']))) return no('a script has no id');
  const withScenes = scripts.find((s): s is Record<string, unknown> => isObject(s) && typeof s['sceneCount'] === 'number' && s['sceneCount'] > 0);
  if (withScenes === undefined) {
    return no(scripts.length === 0
      ? 'the opening production has no script, so Scene Studio can only show its empty state (see docs/live-smoke.md, the account)'
      : `none of the opening production's ${scripts.length} scripts has scenes`);
  }
  return ok({ id: String(withScenes['id']) });
}

/** One page of the scene listing: each scene's id and whether a person added it, and the next page's cursor. */
export interface ScenesPage { scenes: { id: string; added: boolean }[]; next: string | null }

/** One page of GET /api/scripts/<id>/scenes: `{scenes: [{id, origin}], nextCursor}`. */
export function scenesRead(json: unknown): Verdict<ScenesPage> {
  if (!isObject(json) || !Array.isArray(json['scenes'])) return no('the answer has no `scenes` list');
  const list: unknown[] = json['scenes'];
  const scenes: { id: string; added: boolean }[] = [];
  for (const s of list) {
    if (!isObject(s) || !isId(s['id'])) return no('a scene has no id');
    scenes.push({ id: s['id'], added: s['origin'] === 'added' });
  }
  const next = json['nextCursor'];
  if (next !== null && next !== undefined && !isId(next)) return no('the cursor is not a string');
  return ok({ scenes, next: isId(next) ? next : null });
}

/** What Scene Studio must show for the script asked for: its scenes' ids, and its count without the added ones. */
export interface SceneExpectation { ids: ReadonlySet<string>; count: number }

/**
 * /scene?script=<id>: the studio READY, the count above the contact sheet equal to the API's (SceneStudio.tsx
 * counts the loaded scenes less the added ones), and every card it drew one of that script's scenes, by id.
 * The strip draws a window of cards, never all, so a card count is not compared.
 */
export function scenePage(html: string, expected: SceneExpectation): Verdict {
  const page = markup(html);
  const state = emptyState(page, ['no-session', 'api-unreachable', 'empty']);
  if (state !== null) return no(`the page rendered its ${state} state`);
  const studio = only(page, 'scene-studio', 'studio');
  if (!studio.ok) return studio;
  const phase = studio.value.attrs.get('data-phase');
  if (phase !== 'ready') return no(`the studio is not ready (data-phase=${phase ?? 'none'})`);
  const counter = only(page, 'scene-count', 'scene count');
  if (!counter.ok) return counter;
  // "1 scene" or "N scenes": the page says a count of one in the singular.
  const count = /^(\d+) scenes?\b/.exec(textOf(page, counter.value))?.[1];
  if (count === undefined) return no('the scene count is not a number of scenes');
  if (Number(count) !== expected.count) return no(`the page counts ${count} scenes and the API ${expected.count}`);
  const cards = tagsWith(page, 'scene-card').map((t) => t.attrs.get('data-scene-id') ?? '');
  if (cards.length === 0) return no('no scene cards (scene-card)');
  const strangers = cards.filter((id) => !expected.ids.has(id)).length;
  if (strangers > 0) return no(`${strangers} of the ${cards.length} scene cards are not this script's scenes`);
  return yes;
}

/** GET /api/projects: every production in the organisation. A studio always has one, so an empty list is a failed read. */
export function projectsRead(json: unknown): Verdict<ReadonlySet<string>> {
  if (!isObject(json) || !Array.isArray(json['projects'])) return no('the answer has no `projects` list');
  const list: unknown[] = json['projects'];
  if (list.length === 0) return no('the organisation lists no production');
  if (!list.every((p) => isObject(p) && isId(p['id']))) return no('a production has no id');
  return ok(new Set(list.map((p) => String((p as Record<string, unknown>)['id']))));
}

/** /projects: the manage table's rows (project-row, data-project) are the API's productions, by id. */
export function projectsPage(html: string, ids: ReadonlySet<string>): Verdict {
  const page = markup(html);
  const state = emptyState(page, ['no-session', 'api-unreachable']);
  if (state !== null) return no(`the page rendered its ${state} state`);
  if (!has(page, 'projects-page')) return no('no productions panel (projects-page)');
  const rows = tagsWith(page, 'project-row').map((t) => t.attrs.get('data-project') ?? '');
  if (rows.length === 0) return no('no production rows (project-row)');
  return sameIds('production', rows, ids);
}

/** GET /api/moodboards: the opening production's boards. */
export function moodboardsRead(json: unknown): Verdict<ReadonlySet<string>> {
  if (!isObject(json) || !Array.isArray(json['moodboards'])) return no('the answer has no `moodboards` list');
  const list: unknown[] = json['moodboards'];
  if (list.length === 0) return no('the opening production has no mood board, so the page can only show its empty state (see docs/live-smoke.md, the account)');
  if (!list.every((b) => isObject(b) && isId(b['id']))) return no('a board has no id');
  return ok(new Set(list.map((b) => String((b as Record<string, unknown>)['id']))));
}

/** /moodboards: the boards drawn (moodboards-board, data-board) are the API's boards, by id. */
export function moodboardsPage(html: string, ids: ReadonlySet<string>): Verdict {
  const page = markup(html);
  const state = emptyState(page, ['no-session', 'api-unreachable', 'moodboards-empty']);
  if (state !== null) return no(`the page rendered its ${state} state`);
  if (!has(page, 'moodboards-page')) return no('no mood boards workspace (moodboards-page)');
  const boards = tagsWith(page, 'moodboards-board').map((t) => t.attrs.get('data-board') ?? '');
  if (boards.length === 0) return no('no boards (moodboards-board)');
  return sameIds('board', boards, ids);
}

/**
 * GET /api/admin/cms/me: whether this account may open /admin, as the API decides it. 200 with the admin's
 * modules, or the 403 every /v1/admin route gives anyone else (apps/api/src/app.ts). Anything else is a failure.
 */
export function adminAccess(status: number, json: unknown): Verdict<boolean> {
  if (status === 200) {
    if (!isObject(json) || !isId(json['email']) || !Array.isArray(json['modules'])) return no('the answer has no email and modules');
    return ok(true);
  }
  if (status === 403) {
    if (!isObject(json) || !isId(json['error'])) return no('a 403 without its sentence');
    return ok(false);
  }
  return no(`HTTP ${status}${errorOf(json)}`);
}

/** /admin: the console's frame for an admin (cms-root); for anyone else, its refusal (admin-refused) and no frame. */
export function adminPage(html: string, mayOpen: boolean): Verdict {
  const page = markup(html);
  if (has(page, 'no-session')) return no('the page rendered its no-session state');
  const root = has(page, 'cms-root');
  const refused = has(page, 'admin-refused');
  if (mayOpen) {
    if (refused) return no('the page refused an administrator (admin-refused)');
    if (!root) return no('no console (cms-root)');
    return yes;
  }
  if (root) return no('the console opened for an account the API refuses (cms-root)');
  if (!refused) return no('no refusal (admin-refused)');
  return yes;
}

/**
 * `: <the API's own sentence>`, when the answer carries one. WHOLE: a sentence cut short here could end inside a
 * credential the server echoed, and `scrub` only finds a whole one. Lines are shortened after scrubbing (`LINE_MAX`).
 */
function errorOf(json: unknown): string {
  if (!isObject(json) || typeof json['error'] !== 'string') return '';
  const e = json['error'].replace(/\s+/g, ' ').trim();
  return e === '' ? '' : `: ${e}`;
}

/** The longest line printed. Applied to a line already scrubbed, so a cut can never leave part of a credential. */
export const LINE_MAX = 240;

/** A line scrubbed of the credentials, THEN shortened: in that order, and the order is the point. */
export function printable(line: string, secrets: readonly string[]): string {
  const clean = scrub(line, secrets);
  return clean.length > LINE_MAX ? `${clean.slice(0, LINE_MAX - 3)}...` : clean;
}

// ── the plan ────────────────────────────────────────────────────────────────

/** `signed-in` checks need the session, so a failed sign-in stops them; the sign-out runs whenever a session exists. */
export type Phase = 'signed-out' | 'sign-in' | 'signed-in' | 'sign-out';
export interface PlannedCheck { readonly name: string; readonly phase: Phase; readonly requests: readonly string[]; readonly proves: string }

/** The fixed plan, in the order it runs. `--plan` prints it; docs/live-smoke.md explains it. */
export const PLAN: readonly PlannedCheck[] = [
  { name: 'sign-in-page', phase: 'signed-out', requests: ['GET /sign-in'], proves: 'the sign-in page drew the role cards the API lists' },
  { name: 'assistant-config', phase: 'signed-out', requests: ['GET /api/assistant/config?path=%2F'], proves: 'the public chat corner\'s settings read, signed out' },
  { name: 'sign-in', phase: 'sign-in', requests: ['POST /api/login'], proves: 'the password sign-in issued a session' },
  { name: 'api-drafts', phase: 'signed-in', requests: ['GET /api/drafts'], proves: 'the opening production lists a script with scenes' },
  { name: 'api-scenes', phase: 'signed-in', requests: ['GET /api/scripts/<id>/scenes?limit=200 (every page)'], proves: 'that script\'s scenes read' },
  { name: 'scene', phase: 'signed-in', requests: ['GET /scene?script=<id>'], proves: 'Scene Studio drew that script: its count and its scenes, by id' },
  { name: 'api-projects', phase: 'signed-in', requests: ['GET /api/projects'], proves: 'the organisation\'s productions read' },
  { name: 'projects', phase: 'signed-in', requests: ['GET /projects'], proves: 'the projects page drew exactly those productions, by id' },
  { name: 'api-moodboards', phase: 'signed-in', requests: ['GET /api/moodboards'], proves: 'the opening production\'s mood boards read' },
  { name: 'moodboards', phase: 'signed-in', requests: ['GET /moodboards'], proves: 'the mood boards page drew exactly those boards, by id' },
  { name: 'admin-access', phase: 'signed-in', requests: ['GET /api/admin/cms/me'], proves: 'the API answered whether this account may open /admin' },
  { name: 'admin', phase: 'signed-in', requests: ['GET /admin'], proves: 'an administrator gets the console; anyone else gets its refusal (then named admin-refused)' },
  { name: 'sign-out', phase: 'sign-out', requests: ['POST /api/account/logout', 'GET /api/drafts (the old session, once more)'], proves: 'the cookie was cleared, and the API refuses the old session' },
];

// ── the run ─────────────────────────────────────────────────────────────────

export interface RunOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Each line, already scrubbed. */
  write?: (line: string) => void;
}

const parse = (body: string): unknown => {
  try { return JSON.parse(body) as unknown; } catch { return undefined; }
};

/** A redirect is never followed and never a pass. The line says where it pointed. */
function notMoved(reply: Reply): Verdict<Reply> {
  if (reply.status < 300 || reply.status >= 400) return ok(reply);
  return no(`HTTP ${reply.status}, ${reply.redirect ?? 'a redirect with no address'}`);
}

/** A page's answer before its content: a 200. */
function htmlOf(reply: Reply): Verdict<string> {
  if (reply.status !== 200) return no(`HTTP ${reply.status}`);
  return ok(reply.body);
}

/** An API read's answer: a 200 that is JSON. */
function jsonOf(reply: Reply): Verdict<unknown> {
  const json = parse(reply.body);
  if (reply.status !== 200) return no(`HTTP ${reply.status}${errorOf(json)}`);
  if (json === undefined) return no('the answer is not JSON');
  return ok(json);
}

const andThen = <A, B>(v: Verdict<A>, f: (a: A) => Verdict<B>): Verdict<B> => (v.ok ? f(v.value) : v);

function reasonOf(error: unknown): string {
  if (error instanceof ReadOnlyViolation) return error.message;
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'no answer in time';
    const cause = (error as Error & { cause?: unknown }).cause;
    const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String((cause as { code: unknown }).code) : '';
    return `${error.message}${code === '' ? '' : ` (${code})`}`;
  }
  return String(error);
}

/**
 * Run the plan. One line per planned check, `ok <name> <ms>ms` or `FAIL <name> <reason>`; a check that cannot
 * run because one before it failed says so as its FAIL. The sign-out runs whenever the sign-in succeeded,
 * whatever failed between them.
 */
export async function runSmoke(config: SmokeConfig, options: RunOptions = {}): Promise<{ failed: number; lines: string[]; client: Client }> {
  const client = new Client(config.base, {
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  });
  const secrets = [config.email, config.password];
  const lines: string[] = [];
  let failed = 0;
  const emit = (line: string): void => {
    const clean = printable(line, secrets);
    lines.push(clean);
    options.write?.(clean);
  };
  const notRun = (name: string, because: string): null => {
    failed += 1;
    emit(`FAIL ${name} not run: ${because}`);
    return null;
  };
  async function check<T>(name: string, run: () => Promise<Verdict<T>>): Promise<T | null> {
    const started = performance.now();
    let verdict: Verdict<T>;
    try { verdict = await run(); } catch (error) { verdict = no(reasonOf(error)); }
    if (verdict.ok) {
      emit(`ok ${name} ${Math.round(performance.now() - started)}ms`);
      return verdict.value;
    }
    failed += 1;
    emit(`FAIL ${name} ${verdict.reason}`);
    return null;
  }
  const page = async (path: string): Promise<Verdict<string>> => andThen(notMoved(await client.send('GET', path)), htmlOf);
  const read = async (path: string): Promise<Verdict<unknown>> => andThen(notMoved(await client.send('GET', path)), jsonOf);

  await check('sign-in-page', async () => andThen(await page('/sign-in'), signInPage));
  await check('assistant-config', async () => andThen(await read('/api/assistant/config?path=%2F'), assistantConfig));
  const signedIn = await check('sign-in', async () => {
    const reply = await client.send('POST', '/api/login', { email: config.email, password: config.password });
    return andThen(notMoved(reply), (r) => signInAnswer(r.status, parse(r.body), client.hasCookie('costume_token')));
  });
  const signOut = (): Promise<true | null> => check('sign-out', async () => {
    const session = client.cookies();
    const reply = await client.send('POST', '/api/account/logout', {});
    const answered = andThen(notMoved(reply), (r) => signOutAnswer(r.status, parse(r.body), client.hasCookie('costume_token')));
    if (!answered.ok) return answered;
    // The web's answer cannot say the session ended (`sessionEnded`), so the old session is sent once more.
    client.restore(session);
    try {
      return andThen(notMoved(await client.send('GET', '/api/drafts')), (r) => sessionEnded(r.status, parse(r.body)));
    } finally {
      client.forget();
    }
  });
  if (signedIn === null) {
    for (const c of PLAN.filter((p) => p.phase === 'signed-in')) notRun(c.name, 'the sign-in failed');
    // A refused sign-in sets no cookie; one that set a cookie and then failed a check is still ended.
    if (client.hasCookie('costume_token')) await signOut();
    else notRun('sign-out', 'the sign-in failed');
    client.forget();
    return { failed, lines, client };
  }

  try {
    // Scene Studio, and the two reads behind it.
    const draft = await check('api-drafts', async () => andThen(await read('/api/drafts'), draftsRead));
    if (draft === null) {
      notRun('api-scenes', 'api-drafts failed');
      notRun('scene', 'api-drafts failed');
    } else {
      const base = `/api/scripts/${encodeURIComponent(draft.id)}/scenes?limit=${SCENE_PAGE}`;
      const scenes = await check('api-scenes', async (): Promise<Verdict<SceneExpectation>> => {
        const all: { id: string; added: boolean }[] = [];
        let cursor: string | null = null;
        for (let n = 0; n < SCENE_PAGES_MAX; n += 1) {
          const one: Verdict<ScenesPage> = andThen(await read(cursor === null ? base : `${base}&cursor=${encodeURIComponent(cursor)}`), scenesRead);
          if (!one.ok) return one;
          all.push(...one.value.scenes);
          cursor = one.value.next;
          if (cursor === null) break;
        }
        if (cursor !== null) return no(`the listing did not end within ${SCENE_PAGES_MAX} pages`);
        if (all.length === 0) return no('the script lists no scenes');
        return ok({ ids: new Set(all.map((s) => s.id)), count: all.filter((s) => !s.added).length });
      });
      if (scenes === null) notRun('scene', 'api-scenes failed');
      else await check('scene', async () => andThen(await page(`/scene?script=${encodeURIComponent(draft.id)}`), (html) => scenePage(html, scenes)));
    }

    // The projects list.
    const projects = await check('api-projects', async () => andThen(await read('/api/projects'), projectsRead));
    if (projects === null) notRun('projects', 'api-projects failed');
    else await check('projects', async () => andThen(await page('/projects'), (html) => projectsPage(html, projects)));

    // Mood boards.
    const boards = await check('api-moodboards', async () => andThen(await read('/api/moodboards'), moodboardsRead));
    if (boards === null) notRun('moodboards', 'api-moodboards failed');
    else await check('moodboards', async () => andThen(await page('/moodboards'), (html) => moodboardsPage(html, boards)));

    // /admin: the console for an administrator, its refusal for anyone else.
    const may = await check('admin-access', async () => {
      const reply = await client.send('GET', '/api/admin/cms/me');
      return andThen(notMoved(reply), (r) => adminAccess(r.status, parse(r.body)));
    });
    if (may === null) notRun('admin', 'admin-access failed');
    else await check(may ? 'admin' : 'admin-refused', async () => andThen(await page('/admin'), (html) => adminPage(html, may)));
  } finally {
    await signOut();
    client.forget();
  }
  return { failed, lines, client };
}
