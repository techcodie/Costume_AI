/**
 * THE LIVE SMOKE CHECK (scripts/live-smoke.mts, scripts/live-smoke/smoke.ts; docs/live-smoke.md).
 *
 * Every run here is against a fake site served from THIS process on 127.0.0.1 (node:http), never a real one.
 * Held here:
 *
 *   - the content predicates pass on a good page and fail on its empty state, and read the markup, not scripts;
 *   - every request after the sign-in is a GET until the sign-out, and the one door refuses anything else
 *     before a byte leaves;
 *   - the credentials never reach stdout or stderr, on success or on failure, including when the server echoes
 *     them back in every escaping it could;
 *   - the markers the check reads are still rendered by the app, so a rename fails here before a deploy.
 *
 * The credentials below are invented, and every page is invented text.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import {
  Client, PLAN, ReadOnlyViolation, WRITES, adminPage, assistantConfig, moodboardsPage, projectsPage, readConfig, runSmoke,
  scenePage, scrub, sessionEnded, signInPage, type Method,
} from '../../../scripts/live-smoke/smoke';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const WEB = join(ROOT, 'apps', 'web');

const EMAIL = 'Vesna.Smoke+check@example.org';
/** Quotes, an ampersand and angle brackets: every escaping a server could echo it back in. */
const PASSWORD = 'dragutin-"november"&<3>-1991';
const TOKEN = 'fake-session-token';

/** Every spelling of a credential that must never be printed. */
function spellings(secret: string): string[] {
  const html = secret.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return [...new Set([secret, secret.toLowerCase(), encodeURIComponent(secret), JSON.stringify(secret).slice(1, -1), html])];
}
const FORBIDDEN = [...spellings(EMAIL), ...spellings(PASSWORD)];

// ── invented pages, shaped like the app's server-rendered markup ────────────

/**
 * A script carrying a card that is NOT on the page, with its quotes unescaped so it matches like markup: a
 * predicate that read scripts would count it as a stranger. (Next's own flight data escapes its quotes.)
 */
const FLIGHT = '<script>/* <article data-testid="scene-card" data-scene-id="not-a-scene"> */</script>';
const doc = (body: string): string => `<!DOCTYPE html><html><head>${FLIGHT}</head><body>${body}</body></html>`;

const SIGN_IN_GOOD = doc('<div class="signin" data-testid="account-form" data-state="roles" data-hydrated="false">'
  + '<div data-testid="signin-roles"><button type="button" data-testid="account-role" data-role="designer">Designer</button>'
  + '<button type="button" data-testid="account-role" data-role="student">Student</button></div></div>');
const SIGN_IN_EMPTY = doc('<p class="field__error" role="alert" data-testid="account-roles-unread">The studio could not be reached.</p>');

const SCENE_IDS = new Set(['s1', 's2', 's3']);
const sceneGood = (extra = ''): string => doc('<div class="scene-studio" data-testid="scene-studio" data-hydrated="false" data-phase="ready">'
  + '<span class="sheet-bar__count" data-testid="scene-count">2<!-- --> scenes<span class="sheet-bar__added" data-testid="scene-count-added">'
  + ' + <!-- -->1<!-- --> added by you</span></span>'
  + '<article class="scene-card" data-testid="scene-card" data-scene-id="s1" data-omitted="false"><h3>INT. WAR ROOM - NIGHT</h3></article>'
  + `<article class="scene-card is-added" data-testid="scene-card" data-scene-id="s3"><h3>EXT. VESNA&#x27;S YARD - DAY</h3></article>${extra}</div>`);
const SCENE_EMPTY = doc('<div class="scene-studio" data-testid="scene-studio" data-hydrated="false" data-phase="empty">'
  + '<section class="panel panel--empty" data-testid="empty"><div class="panel__eyebrow">NO SCRIPT YET</div></section></div>');

const PROJECT_IDS = new Set(['p1', 'p2']);
const projectsGood = (extra = ''): string => doc('<details data-testid="projects-manage"><section class="panel" data-testid="projects-page">'
  + '<table data-testid="projects-table"><tbody><tr data-testid="project-row" data-project="p1"><td>ALEXEI</td></tr>'
  + `<tr data-testid="project-row" data-project="p2"><td>VESNA</td></tr></tbody></table>${extra}</section></details>`);
const PROJECTS_EMPTY = doc('<section class="panel panel--empty" data-testid="api-unreachable"><div class="panel__eyebrow">API UNREACHABLE</div></section>');

const BOARD_IDS = new Set(['b1']);
const MOODBOARDS_GOOD = doc('<div class="moodboards" data-testid="moodboards-page" data-hydrated="false"><div data-testid="moodboards-grid">'
  + '<article id="board-b1" class="moodboards__board" data-testid="moodboards-board" data-board="b1"></article></div></div>');
const MOODBOARDS_EMPTY = doc('<div class="moodboards" data-testid="moodboards-page" data-hydrated="false">'
  + '<section class="panel panel--empty" data-testid="moodboards-empty"><div class="panel__eyebrow">NO BOARDS YET</div></section></div>');

const ADMIN_ROOT = doc('<div class="root own app" data-testid="cms-root" data-hydrated="false"><h1 data-testid="cms-title">Dashboard</h1></div>');
const ADMIN_REFUSED = doc('<p class="prj__note" role="alert" data-testid="admin-refused">The platform console is for the platform’s administrators.</p>');
const NO_SESSION = doc('<section class="panel panel--session" data-testid="no-session">Not signed in</section>');

const ASSISTANT = {
  on: true, bot: 'Stitch', idleSeconds: 45, contactHref: '/consult', maxFileMB: 10, lanes: [{ id: 'l1', name: 'Everything' }],
  opening: { pageId: null, name: '', text: 'Hello.', quick: [] }, messages: { greet: 'Hello.' },
};

// ── the predicates ──────────────────────────────────────────────────────────

describe('the content predicates', () => {
  it('pass the sign-in page with its role cards, and fail it when the roles could not be read', () => {
    expect(signInPage(SIGN_IN_GOOD)).toEqual({ ok: true, value: true });
    expect(signInPage(SIGN_IN_EMPTY)).toMatchObject({ ok: false, reason: expect.stringContaining('account-roles-unread') });
    expect(signInPage(doc('<div data-testid="account-form" data-state="roles"></div>'))).toMatchObject({ ok: false, reason: expect.stringContaining('no role cards') });
  });

  it('pass Scene Studio showing the asked-for script, and fail its empty state', () => {
    const expected = { ids: SCENE_IDS, count: 2 };
    expect(scenePage(sceneGood(), expected)).toEqual({ ok: true, value: true });
    expect(scenePage(SCENE_EMPTY, expected)).toMatchObject({ ok: false, reason: expect.stringContaining('empty') });
    expect(scenePage(NO_SESSION, expected)).toMatchObject({ ok: false, reason: expect.stringContaining('no-session') });
  });

  it('fail Scene Studio when its count or its cards are not the API\'s, matched by id', () => {
    expect(scenePage(sceneGood(), { ids: SCENE_IDS, count: 3 })).toMatchObject({ ok: false, reason: 'the page counts 2 scenes and the API 3' });
    expect(scenePage(sceneGood('<article data-testid="scene-card" data-scene-id="s9"></article>'), { ids: SCENE_IDS, count: 2 }))
      .toMatchObject({ ok: false, reason: '1 of the 3 scene cards are not this script\'s scenes' });
    // The flight script's card is not on the page: without `markup`, the good page itself would fail here.
    expect(sceneGood()).toContain('not-a-scene');
  });

  it('pass the projects page when its rows are exactly the API\'s productions, and fail its unreachable state', () => {
    expect(projectsPage(projectsGood(), PROJECT_IDS)).toEqual({ ok: true, value: true });
    expect(projectsPage(PROJECTS_EMPTY, PROJECT_IDS)).toMatchObject({ ok: false, reason: expect.stringContaining('api-unreachable') });
    expect(projectsPage(projectsGood(), new Set(['p1', 'p2', 'p3']))).toMatchObject({
      ok: false, reason: 'the page shows 2 productions and the API lists 3: 1 of the API\'s are not on the page, 0 on the page are not the API\'s',
    });
  });

  it('pass the mood boards page when its boards are the API\'s, and fail its empty state', () => {
    expect(moodboardsPage(MOODBOARDS_GOOD, BOARD_IDS)).toEqual({ ok: true, value: true });
    expect(moodboardsPage(MOODBOARDS_EMPTY, BOARD_IDS)).toMatchObject({ ok: false, reason: expect.stringContaining('moodboards-empty') });
  });

  it('pass /admin as the console for an administrator and as the refusal for anyone else, never the other way', () => {
    expect(adminPage(ADMIN_ROOT, true)).toEqual({ ok: true, value: true });
    expect(adminPage(ADMIN_REFUSED, false)).toEqual({ ok: true, value: true });
    expect(adminPage(ADMIN_REFUSED, true)).toMatchObject({ ok: false });
    expect(adminPage(ADMIN_ROOT, false)).toMatchObject({ ok: false });
    expect(adminPage(NO_SESSION, true)).toMatchObject({ ok: false });
  });

  it('pass the old session\'s read after the sign-out only on the API\'s refusal, never on the web\'s "no session"', () => {
    expect(sessionEnded(401, { error: 'unauthenticated' })).toEqual({ ok: true, value: true });
    expect(sessionEnded(200, { scripts: [] })).toMatchObject({ ok: false, reason: 'the old session still reads (HTTP 200): the API did not end it' });
    // The web's own answer when no token came at all: the end of the session was not checked.
    expect(sessionEnded(401, { error: 'no session' })).toMatchObject({ ok: false, reason: expect.stringContaining('not sent') });
  });

  it('pass the assistant\'s public config by its keys and shape, and fail an error answer', () => {
    expect(assistantConfig(ASSISTANT)).toEqual({ ok: true, value: true });
    expect(assistantConfig({ error: 'The assistant could not be reached. Try again.' })).toMatchObject({ ok: false });
    expect(assistantConfig({ ...ASSISTANT, lanes: [] })).toMatchObject({ ok: false, reason: 'the config has no lanes' });
  });
});

describe('the configuration', () => {
  const creds = { SMOKE_EMAIL: EMAIL, SMOKE_PASSWORD: PASSWORD };

  it('takes https, and plain http only for this machine', () => {
    expect(readConfig({ ...creds, BASE_URL: 'https://example.com' }).ok).toBe(true);
    expect(readConfig({ ...creds, BASE_URL: 'http://127.0.0.1:3000' }).ok).toBe(true);
    expect(readConfig({ ...creds, BASE_URL: 'http://localhost:3000/' }).ok).toBe(true);
    expect(readConfig({ ...creds, BASE_URL: 'http://example.com' })).toMatchObject({ ok: false, problem: expect.stringContaining('https') });
    expect(readConfig({ ...creds, BASE_URL: 'https://example.com/app' })).toMatchObject({ ok: false, problem: expect.stringContaining('origin') });
  });

  it('names what is missing and never repeats a value', () => {
    const missing = readConfig({});
    expect(missing).toMatchObject({ ok: false, problem: 'BASE_URL is not set; SMOKE_EMAIL is not set; SMOKE_PASSWORD is not set' });
    const carried = readConfig({ ...creds, BASE_URL: 'https://someone:hunter2hunter2@example.com' });
    expect(carried).toMatchObject({ ok: false, problem: 'BASE_URL must not carry a user name or password' });
    expect(JSON.stringify(carried)).not.toContain('hunter2');
  });

  it('scrubs every spelling of a credential, in any letter case', () => {
    const echoed = `${EMAIL.toLowerCase()} ${encodeURIComponent(PASSWORD)} ${JSON.stringify(PASSWORD)} ${'&quot;'}${PASSWORD.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')}`;
    const clean = scrub(echoed, [EMAIL, PASSWORD]);
    for (const s of FORBIDDEN) expect(clean).not.toContain(s);
    expect(clean).toContain('[redacted]');
  });
});

// ── a fake site, in this process ────────────────────────────────────────────

interface FakeOptions {
  admin?: boolean;
  /** The sign-in is refused, and the refusal echoes both credentials back. */
  refuseSignIn?: boolean;
  /** The sign-in is refused with a long sentence that ends in the password, so a cut to length falls inside it. */
  longRefusal?: boolean;
  /** Pages and errors echo the credentials, and the drafts read fails with the password in its error. */
  echo?: boolean;
  /** Every request is sent to this other origin with a 301. */
  moved?: string;
  /** This page sends a signed-in request back to the sign-in, as a 307 on the same site. */
  bounce?: string;
  /**
   * The sign-out answers {ok: true} and clears the cookies, but the session is not ended: what the web's logout
   * route answers when its call to the API fails (apps/web/app/api/account/[...rest]/route.ts).
   */
  keepSession?: boolean;
}
/** `session`: the request carried a session the site still honours; `carried`: it carried the token at all. */
interface Seen { method: string; path: string; session: boolean; carried: boolean }

async function fakeSite(options: FakeOptions = {}): Promise<{ url: string; seen: Seen[]; close: () => Promise<void> }> {
  const seen: Seen[] = [];
  const json = (res: ServerResponse, status: number, body: unknown, cookies: string[] = []): void => {
    if (cookies.length > 0) res.setHeader('set-cookie', cookies);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  };
  const html = (res: ServerResponse, body: string): void => { res.writeHead(200, { 'content-type': 'text/html' }).end(body); };
  const echoed = options.echo === true ? `<p>${EMAIL.replace(/&/g, '&amp;')}</p>` : '';
  /** Ended by the sign-out, as the API ends it: the same token is refused afterwards. */
  let ended = false;
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://fake');
      const carried = (req.headers.cookie ?? '').split(/;\s*/).includes(`costume_token=${TOKEN}`);
      const session = carried && !ended;
      seen.push({ method: req.method ?? '?', path: `${url.pathname}${url.search}`, session, carried });
      const route = `${req.method ?? '?'} ${url.pathname}`;
      if (options.moved !== undefined) return void res.writeHead(301, { location: `${options.moved}${url.pathname}` }).end();
      if (route === 'GET /sign-in') return html(res, SIGN_IN_GOOD);
      if (route === 'GET /api/assistant/config') return json(res, 200, ASSISTANT);
      if (route === 'POST /api/login') {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { email?: string; password?: string };
        if (options.refuseSignIn === true) return json(res, 401, { error: `no account for ${body.email ?? ''} with ${body.password ?? ''}` });
        if (options.longRefusal === true) return json(res, 401, { error: `refused: ${'.'.repeat(91)}${body.password ?? ''}` });
        if (body.email !== EMAIL || body.password !== PASSWORD) return json(res, 401, { error: 'email or password is incorrect' });
        return json(res, 200, { ok: true, persona: 'designer' }, [
          `costume_token=${TOKEN}; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200`,
          'costume_refresh=r.1; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000',
          'costume_org=o1; Path=/; HttpOnly; SameSite=Strict', 'costume_project=p1; Path=/; HttpOnly; SameSite=Strict',
        ]);
      }
      // Without a token the web answers for itself; with one the API has ended, the API's refusal passes through.
      if (!session) return route.startsWith('GET /api/') ? json(res, 401, { error: carried ? 'unauthenticated' : 'no session' }) : html(res, NO_SESSION);
      if (url.pathname === options.bounce) return void res.writeHead(307, { location: `/sign-in?next=${encodeURIComponent(url.pathname)}` }).end();
      if (route === 'POST /api/account/logout') {
        if (options.keepSession !== true) ended = true;
        return json(res, 200, { ok: true }, ['costume_token', 'costume_refresh', 'costume_org', 'costume_project']
          .map((c) => `${c}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`));
      }
      if (route === 'GET /api/drafts') {
        if (options.echo === true) return json(res, 500, { error: `failed for ${PASSWORD}` });
        return json(res, 200, { scripts: [{ id: 'd0', sceneCount: 0 }, { id: 'd1', sceneCount: 3 }] });
      }
      if (route === 'GET /api/scripts/d1/scenes') {
        return url.searchParams.get('cursor') === 'c2'
          ? json(res, 200, { scenes: [{ id: 's3', origin: 'added' }], nextCursor: null })
          : json(res, 200, { scenes: [{ id: 's1', origin: 'parsed' }, { id: 's2', origin: 'merged' }], nextCursor: 'c2' });
      }
      if (route === 'GET /scene') return html(res, url.searchParams.get('script') === 'd1' ? sceneGood(echoed) : SCENE_EMPTY);
      if (route === 'GET /api/projects') return json(res, 200, { projects: [{ id: 'p1', title: 'ALEXEI' }, { id: 'p2', title: 'VESNA' }], nextCursor: null });
      if (route === 'GET /projects') return html(res, projectsGood(echoed));
      if (route === 'GET /api/moodboards') return json(res, 200, { projectId: 'p1', moodboards: [{ id: 'b1' }], orphanedCount: 0 });
      if (route === 'GET /moodboards') return html(res, MOODBOARDS_GOOD);
      if (route === 'GET /api/admin/cms/me') {
        return options.admin === true
          ? json(res, 200, { userId: 'u1', name: EMAIL, email: EMAIL.toLowerCase(), roleKey: 'super_admin', role: 'Super admin', modules: ['Users'] })
          : json(res, 403, { error: 'The platform console is for the platform’s administrators.' });
      }
      if (route === 'GET /admin') return html(res, options.admin === true ? ADMIN_ROOT : ADMIN_REFUSED);
      return json(res, 404, { error: 'not found' });
    });
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    seen,
    close: () => new Promise<void>((resolve) => { server.close(() => resolve()); }),
  };
}

const sites: { close: () => Promise<void> }[] = [];
afterEach(async () => { await Promise.all(sites.splice(0).map((s) => s.close())); });
async function site(options: FakeOptions = {}): Promise<Awaited<ReturnType<typeof fakeSite>>> {
  const s = await fakeSite(options);
  sites.push(s);
  return s;
}

describe('read-only', () => {
  it('sends nothing but GET between the sign-in and the sign-out, and only those two POSTs at all', async () => {
    const s = await site({ admin: true });
    const run = await runSmoke({ base: new URL(s.url), email: EMAIL, password: PASSWORD });
    expect(run.lines.filter((l) => !l.startsWith('ok '))).toEqual([]);
    expect(run.lines.map((l) => l.split(' ')[1])).toEqual(PLAN.map((p) => p.name));

    const writes = s.seen.filter((r) => r.method !== 'GET');
    expect(writes.map((r) => `${r.method} ${r.path}`)).toEqual(['POST /api/login', 'POST /api/account/logout']);
    const signIn = s.seen.findIndex((r) => r.path === '/api/login');
    const signOut = s.seen.findIndex((r) => r.path === '/api/account/logout');
    const between = s.seen.slice(signIn + 1, signOut);
    // Non-vacuous: the plan's reads happened, every one a GET carrying the session.
    expect(between.length).toBeGreaterThanOrEqual(PLAN.filter((p) => p.phase === 'signed-in').length);
    expect(between.every((r) => r.method === 'GET' && r.session)).toBe(true);
    // After the sign-out, one read: the old session sent once more, to see the API refuse it.
    expect(s.seen.slice(signOut + 1).map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/drafts']);
    expect(s.seen.slice(0, signIn).every((r) => r.method === 'GET' && !r.session)).toBe(true);
  });

  it('refuses at the one door any write but those two, before a byte leaves', async () => {
    const s = await site();
    const client = new Client(new URL(s.url));
    const sneaky = (m: string): Method => m as Method;
    for (const [method, path] of [['POST', '/api/projects'], ['POST', '/api/login?x=1'], ['POST', '/api/login/../projects'],
      [sneaky('DELETE'), '/api/projects/p1'], [sneaky('PUT'), '/api/admin/cms/roles'], [sneaky('PATCH'), '/api/account/me']] as const) {
      await expect(client.send(method, path, {})).rejects.toBeInstanceOf(ReadOnlyViolation);
    }
    await expect(client.send('GET', '/api/drafts', { body: 'a GET carries none' })).rejects.toBeInstanceOf(ReadOnlyViolation);
    // A GET is not read-only by being a GET: in this app these two write (apps/web/app/admin/pages/open/route.ts makes
    // a draft page; the Pinterest callback posts to the API). Only the plan's own reads leave, matched on the address
    // as it would be sent, so `..` cannot walk a read into one of them.
    for (const path of ['/admin/pages/open?title=Home', '/api/pinterest/callback?code=c&state=s',
      '/api/drafts/../../admin/pages/open?title=Home', '/api/drafts?x=1', '/admin/pages']) {
      await expect(client.send('GET', path)).rejects.toBeInstanceOf(ReadOnlyViolation);
    }
    expect(s.seen).toEqual([]);
    expect([...WRITES.keys()]).toEqual(['/api/login', '/api/account/logout']);
  });

  it('plans GETs only, besides the sign-in and the sign-out', () => {
    for (const check of PLAN) {
      for (const request of check.requests) {
        const [method = '', path = ''] = request.split(' ');
        if (method === 'GET') continue;
        expect([method, WRITES.has(path), check.phase]).toEqual(['POST', true, check.name === 'sign-in' ? 'sign-in' : 'sign-out']);
      }
    }
  });

  it('fails a redirect without following it, naming a path on this site and only the origin of another', async () => {
    const same = await site({ admin: true, bounce: '/projects' });
    const bounced = await runSmoke({ base: new URL(same.url), email: EMAIL, password: PASSWORD });
    expect(bounced.lines).toContain('FAIL projects HTTP 307, a redirect to /sign-in');
    // Followed, it would have asked for /sign-in a second time.
    expect(same.seen.filter((r) => r.path.startsWith('/sign-in')).map((r) => r.path)).toEqual(['/sign-in']);

    const away = await site({ moved: 'https://www.example.org' });
    const moved = await runSmoke({ base: new URL(away.url), email: EMAIL, password: PASSWORD });
    expect(moved.lines).toContain('FAIL sign-in-page HTTP 301, a redirect to another site, https://www.example.org');
    expect(moved.lines).toContain('FAIL sign-in HTTP 301, a redirect to another site, https://www.example.org');
    expect(away.seen.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /sign-in', 'GET /api/assistant/config?path=%2F', 'POST /api/login']);
  });

  it('fails the sign-out when the web says ok and the old session still reads', async () => {
    const kept = await site({ admin: true, keepSession: true });
    const run = await runSmoke({ base: new URL(kept.url), email: EMAIL, password: PASSWORD });
    expect(run.lines).toContain('FAIL sign-out the old session still reads (HTTP 200): the API did not end it');
    // The one read after the sign-out is that check, and it carried the old session.
    const signOut = kept.seen.findIndex((r) => r.path === '/api/account/logout');
    expect(kept.seen.slice(signOut + 1)).toEqual([{ method: 'GET', path: '/api/drafts', session: true, carried: true }]);

    const ended = await site({ admin: true });
    const good = await runSmoke({ base: new URL(ended.url), email: EMAIL, password: PASSWORD });
    expect(good.lines.some((l) => /^ok sign-out \d+ms$/.test(l))).toBe(true);
    const out = ended.seen.findIndex((r) => r.path === '/api/account/logout');
    expect(ended.seen.slice(out + 1)).toEqual([{ method: 'GET', path: '/api/drafts', session: false, carried: true }]);
  });

  it('checks the refusal, under its own name, for an account that is not an administrator', async () => {
    const s = await site({ admin: false });
    const run = await runSmoke({ base: new URL(s.url), email: EMAIL, password: PASSWORD });
    expect(run.failed).toBe(0);
    expect(run.lines.some((l) => /^ok admin-refused \d+ms$/.test(l))).toBe(true);
    expect(run.lines.some((l) => l.startsWith('ok admin '))).toBe(false);
  });
});

// ── the credentials, through the real entry, as a separate process ──────────

const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const ENTRY = join(ROOT, 'scripts', 'live-smoke.mts');

/** The entry in a child process: its exit code, stdout and stderr. Asynchronous, so the fake site can answer it. */
function smoke(baseUrl: string): Promise<{ code: number | null; out: string; err: string }> {
  if (!existsSync(TSX)) throw new Error(`tsx is not installed at ${TSX}: run pnpm install at the repository root`);
  return new Promise((resolve, reject) => {
    const child = spawn(TSX, [ENTRY], {
      cwd: ROOT,
      // NODE_ENV is required by Next's ProcessEnv type; the smoke script never reads it.
      env: { NODE_ENV: 'test', PATH: process.env['PATH'] ?? '', HOME: process.env['HOME'] ?? '', BASE_URL: baseUrl, SMOKE_EMAIL: EMAIL, SMOKE_PASSWORD: PASSWORD },
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (c: Buffer) => { out += c.toString('utf8'); });
    child.stderr.on('data', (c: Buffer) => { err += c.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

/** Every eight-character piece of a credential: a secret cut short is still a leak, and a whole-string search misses it. */
const PIECES = [EMAIL.toLowerCase(), PASSWORD.toLowerCase()].flatMap((s) => Array.from({ length: s.length - 7 }, (_, i) => s.slice(i, i + 8)));

function leaks(text: string): string[] {
  const lower = text.toLowerCase();
  return [...FORBIDDEN.filter((s) => text.includes(s)), ...PIECES.filter((p) => lower.includes(p))];
}

describe('the credentials never reach stdout or stderr', () => {
  it('on a passing run', async () => {
    const s = await site({ admin: true });
    const r = await smoke(s.url);
    expect(r.out.trim().split('\n').map((l) => l.replace(/ \d+ms$/, ''))).toEqual(PLAN.map((p) => `ok ${p.name}`));
    expect(r.code).toBe(0);
    expect(leaks(r.out + r.err)).toEqual([]);
  }, 30_000);

  it('when the sign-in is refused and the refusal echoes them back', async () => {
    const s = await site({ refuseSignIn: true });
    const r = await smoke(s.url);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^FAIL sign-in HTTP 401: no account for \[redacted\] with \[redacted\]$/m);
    expect(r.out).toMatch(/^FAIL scene not run: the sign-in failed$/m);
    expect(leaks(r.out + r.err)).toEqual([]);
  }, 30_000);

  it('when a read fails with one in its error and pages carry them', async () => {
    const s = await site({ echo: true });
    const r = await smoke(s.url);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^FAIL api-drafts HTTP 500: failed for \[redacted\]$/m);
    expect(r.out).toMatch(/^ok sign-out \d+ms$/m);
    expect(leaks(r.out + r.err)).toEqual([]);
  }, 30_000);

  it('when an error is long enough to be cut short, and the cut falls inside the password', async () => {
    const s = await site({ longRefusal: true });
    const r = await smoke(s.url);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^FAIL sign-in HTTP 401: refused: \.{91}\[redacted\]$/m);
    expect(leaks(r.out + r.err)).toEqual([]);
  }, 30_000);

  it('when the site cannot be reached at all', async () => {
    const s = await site();
    await s.close();
    const r = await smoke(s.url);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^FAIL sign-in-page /m);
    expect(leaks(r.out + r.err)).toEqual([]);
  }, 30_000);
});

// ── the markers, where the app renders them ─────────────────────────────────

describe('the markers the check reads are still rendered by the app', () => {
  const MARKERS: [file: string, marker: string][] = [
    ['app/sign-in/page.tsx', 'data-testid="account-roles-unread"'],
    ['components/AccountForm.tsx', 'data-testid="account-form" data-state="roles"'],
    ['components/AccountForm.tsx', 'data-testid="account-role"'],
    ['components/AccountForm.tsx', 'data-role={r.key}'],
    ['components/SceneStudio.tsx', 'data-testid="scene-studio"'],
    ['components/SceneStudio.tsx', 'data-phase={phase}'],
    ['components/SceneStudio.tsx', 'data-testid="scene-count"'],
    ['components/SceneStudio.tsx', '{scenes.length - addedCount} {scenes.length - addedCount === 1 ? \'scene\' : \'scenes\'}'],
    ['components/SceneStudio.tsx', 'scenes.filter((s) => s.origin === \'added\').length'],
    ['components/SceneStudio.tsx', 'data-testid="empty"'],
    ['components/SceneCard.tsx', 'data-testid="scene-card"'],
    ['components/SceneCard.tsx', 'data-scene-id={scene.id}'],
    ['app/scene/page.tsx', 'data-testid="api-unreachable"'],
    ['app/projects/page.tsx', 'data-testid="projects-page"'],
    ['app/projects/page.tsx', 'data-testid="project-row" data-project={project.id}'],
    ['components/MoodboardsWorkspace.tsx', 'data-testid="moodboards-page"'],
    ['components/MoodboardsWorkspace.tsx', 'data-testid="moodboards-board"'],
    ['components/MoodboardsWorkspace.tsx', 'data-board={board.id}'],
    ['components/MoodboardsWorkspace.tsx', 'data-testid="moodboards-empty"'],
    ['components/cms/CmsShell.tsx', 'data-testid="cms-root"'],
    ['app/admin/layout.tsx', 'data-testid="admin-refused"'],
    ['app/admin/layout.tsx', '\'/v1/admin/cms/me\''],
    ['components/StatePanels.tsx', 'data-testid="no-session"'],
    ['components/StatePanels.tsx', 'data-testid="api-unreachable"'],
    ['lib/api.ts', 'token: \'costume_token\''],
    ['app/api/login/route.ts', '/v1/auth/login'],
    ['app/api/account/[...rest]/route.ts', 'if (action === \'logout\')'],
    ['lib/sign-out.ts', 'fetch(\'/api/account/logout\', { method: \'POST\''],
    // The sign-out's second half reads this with the old session; the web's own sentence for "no token came" is what
    // `sessionEnded` refuses as a pass, so renaming it would let an unsent session read as an ended one.
    ['app/api/drafts/route.ts', 'NextResponse.json({ error: \'no session\' }, { status: 401 })'],
  ];

  it.each(MARKERS)('%s renders %s', (file, marker) => {
    expect(readFileSync(join(WEB, file), 'utf8')).toContain(marker);
  });
});
