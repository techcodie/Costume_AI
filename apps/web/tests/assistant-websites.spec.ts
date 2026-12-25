/**
 * ONE ASSISTANT, MANY WEBSITES (0242; sir's RAG blueprint §11): the same chatbot on another website, end to end.
 *
 * A platform admin adds "Sample shop" in /admin ▸ Assistant ▸ Websites (its secret key is shown once), reads a menu
 * outline into its menus, gives it two notes of its own, and publishes it as version 1. A plain HTML page served
 * from ANOTHER ORIGIN (a server this spec starts on 127.0.0.1) carries the embed line; the chat opens there in a
 * frame, quotes Sample shop's note, and a menu link it offers takes the host page to that page of the website.
 *
 * And what must not happen: Sample shop's chat never quotes this app's library, this app's corner never quotes
 * Sample shop's; an origin not on its list is refused (no button, no answer, and the frame is not allowed there);
 * before it is published it is refused in plain words.
 *
 * The assistant's data is the platform's, shared by every spec: everything this adds is removed whatever happens.
 * Every word asked about is this run's own (uniqueWord), and every row is found by the id the server gave it.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import type { AssistantAdminState, AssistantItem, AssistantNoteInput, AssistantReply, AssistantSiteReply } from '../lib/assistant-contract';
import { addNote, adminState, assistantAdmin, restore, setWriting, uniqueWord } from './assistant-corner-helpers';
import { WEB_ORIGIN } from './ports';

const STATE = '/api/admin/cms/assistant';

/**
 * A website's pages, served from an origin of their own on 127.0.0.1: every path is a plain page naming its path,
 * carrying the embed line once `setLine` has given it one (the website's public id is known only after it is added).
 */
async function hostSite(label: string): Promise<{ server: Server; origin: string; setLine: (line: string) => void }> {
  let line = '';
  const server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>${label}</title></head><body><h1 data-page="${path}">${label} ${path}</h1>${line}</body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, origin: `http://127.0.0.1:${port}`, setLine: (l) => { line = l; } };
}

const close = (s: Server | null): Promise<void> => new Promise((resolve) => { if (s === null) resolve(); else s.close(() => resolve()); });

async function websiteState(request: APIRequestContext, id: string): Promise<AssistantAdminState> {
  const r = await request.get(`${STATE}?website=${encodeURIComponent(id)}`);
  expect(r.status(), `the website's admin state: ${await r.text()}`).toBe(200);
  return await r.json() as AssistantAdminState;
}

/** The settings as a browser on `origin` reads them, through this app's public address. */
async function settingsFrom(request: APIRequestContext, siteId: string, origin: string): Promise<{ status: number; body: { error?: string; on?: boolean } }> {
  const r = await request.get(`/api/sites/${siteId}/settings?path=/`, { headers: { origin } });
  return { status: r.status(), body: await r.json() as { error?: string; on?: boolean } };
}

/**
 * How the settings request the embed line makes from a host page ended, waited for rather than guessed: its status,
 * or `blocked` when the browser refused the page the answer (no CORS for that origin), which it reports as a failed
 * request rather than a response.
 */
function settingsAnswer(page: Page, siteId: string): Promise<number | 'blocked' | 'nothing'> {
  const ours = (url: string): boolean => url.startsWith(`${WEB_ORIGIN}/api/sites/${siteId}/settings`);
  // The wait that loses ends in a timeout later; each is caught, so neither is an unhandled rejection.
  return Promise.race([
    page.waitForResponse((r) => ours(r.url()), { timeout: 20_000 }).then((r) => r.status(), () => 'nothing' as const),
    page.waitForEvent('requestfailed', { predicate: (r) => ours(r.url()), timeout: 20_000 }).then(() => 'blocked' as const, () => 'nothing' as const),
  ]);
}

const quoted = (reply: AssistantReply): string => reply.passages.map((p) => p.text).join(' ');

test('a second website, embedded on another origin, answers from its own library alone and takes its page to the menu it offers', async ({ browser }) => {
  test.setTimeout(240_000);
  const admin = await assistantAdmin(browser, 'assistant-websites');
  const word = uniqueWord();
  const homeWord = uniqueWord();
  const name = `Sample shop ${word.slice(2, 8)}`;
  const shopNote = `The ${word} trail shoes grip on wet rock and dry in an hour.`;
  const homeNote = `The ${homeWord} cape is cut from velvet and lined with silk.`;
  let siteId = '';
  let websiteId = '';
  const shopItems: string[] = [];
  const homeItems: string[] = [];
  let listed: Server | null = null;
  let unlisted: Server | null = null;

  try {
    // This app's own library gets a note of its own, which Sample shop must never quote.
    homeItems.push((await addNote(admin, { title: `Cape ${homeWord}`, text: homeNote, places: ['all'] })).id);

    // The host pages: one origin on Sample shop's list, one that is not.
    const hosted = await hostSite('Sample shop');
    listed = hosted.server;
    const other = await hostSite('Not on the list');
    unlisted = other.server;

    // ── /admin ▸ Assistant ▸ Websites: add Sample shop ────────────────────────────────────────────────────────────
    const page = await admin.ctx.newPage();
    await page.goto('/admin/assistant?tab=sites');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await expect(page.getByTestId('cms-as-view-sites')).toBeVisible();

    const form = page.getByTestId('cms-as-site-add');
    await form.locator('[data-f="name"]').pressSequentially(name);
    await form.locator('[data-f="address"]').pressSequentially(hosted.origin);
    await form.locator('[data-f="origins"]').pressSequentially(hosted.origin);
    await expect(form.locator('[data-f="name"]')).toHaveValue(name);
    await page.getByTestId('cms-as-site-add-go').click();
    // The secret key, shown this once.
    const keyBox = page.getByTestId('cms-as-site-key');
    await expect(keyBox).toBeVisible();
    await expect(keyBox.getByTestId('cms-as-site-key-value')).toHaveText(/^site_key_[A-Za-z0-9_-]{43}$/);
    const secret = (await keyBox.getByTestId('cms-as-site-key-value').textContent() ?? '').trim();
    await keyBox.getByRole('button', { name: 'I have kept it' }).click();
    await expect(keyBox).toHaveCount(0);

    // The new website is picked for every tab.
    await expect(page.getByTestId('cms-as-website').locator('option:checked')).toHaveText(name);
    const picked = await page.getByTestId('cms-as-site-picker').getAttribute('data-site');
    websiteId = picked ?? '';
    expect(websiteId, 'the picker names no website').toMatch(/^[0-9a-f-]{36}$/);
    const fresh = await websiteState(admin.request, websiteId);
    expect(fresh.website.name).toBe(name);
    expect(fresh.website.home).toBe(false);
    expect(fresh.website.origins).toEqual([hosted.origin]);
    expect(JSON.stringify(fresh), 'the admin state carries the key').not.toContain(secret);
    siteId = fresh.website.publicId;
    expect(siteId).toMatch(/^site_[0-9a-f]{32}$/);
    // This spec checks the quoted answers; a website writes with AI by default since 0245 (assistant-answers.spec.ts).
    await setWriting(admin, false, websiteId);
    const embedLine = `<script src="${WEB_ORIGIN}/embed.js" data-site="${siteId}" async></script>`;
    await expect(page.getByTestId('cms-as-site-embed')).toHaveText(embedLine);
    hosted.setLine(embedLine);
    other.setLine(embedLine);

    // ── Its site map: a menu outline read into rows, both new and ticked, added as its menus ───────────────────────
    await page.getByTestId('cms-as-sitemap-text').fill('Shop\n  Trail shoes | /trail\n  Delivery | /delivery');
    await page.getByTestId('cms-as-sitemap-read').click();
    const rows = page.getByTestId('cms-as-sitemap-row');
    await expect(rows).toHaveCount(2);
    await expect(page.locator('[data-testid="cms-as-sitemap-row"][data-href="/trail"]').locator('[data-f="path"]')).toHaveValue('Shop › Trail shoes');
    await expect(page.locator('[data-testid="cms-as-sitemap-row"][data-href="/trail"]').locator('[data-f="on"]')).toBeChecked();
    await expect(page.locator('[data-testid="cms-as-sitemap-row"][data-href="/delivery"]')).toHaveAttribute('data-status', 'new');
    await page.getByTestId('cms-as-sitemap-import').click();
    await expect(page.getByTestId('cms-as-sitemap-result')).toHaveCount(0);
    await expect.poll(async () => (await websiteState(admin.request, websiteId)).menus.map((m) => m.href).sort()).toEqual(['/delivery', '/trail']);
    const shopState = await websiteState(admin.request, websiteId);
    const trail = shopState.menus.find((m) => m.href === '/trail');
    expect(trail?.path).toBe('Shop › Trail shoes');
    // Read again, the same outline is all unchanged: nothing new to tick (his tab 12 builds on this comparison).
    await page.getByTestId('cms-as-sitemap-read').click();
    await expect(page.locator('[data-testid="cms-as-sitemap-row"][data-status="unchanged"]')).toHaveCount(2);

    // ── Two notes of its own, in its own project ───────────────────────────────────────────────────────────────────
    const project = shopState.projects[0];
    expect(project, 'Sample shop has no project of its own').toBeDefined();
    const homeProjects = (await adminState(admin.request)).projects.map((p) => p.id);
    expect(homeProjects, 'Sample shop\'s project is this app\'s').not.toContain(project?.id);
    for (const [title, text] of [[`Trail ${word}`, shopNote], [`Delivery ${word}`, `Delivery of ${word} orders takes three days inside the city.`]] as const) {
      const r = await admin.request.post(`${STATE}/items?website=${websiteId}`, { data: { projectId: project?.id ?? '', title, text, places: ['all'] } satisfies AssistantNoteInput });
      expect(r.ok(), `adding a note to Sample shop: ${await r.text()}`).toBe(true);
      const item = await r.json() as AssistantItem;
      expect(item.status).toBe('indexed');
      shopItems.push(item.id);
    }

    // ── Not published yet: refused in plain words, and the embed line draws nothing ──────────────────────────────
    const before = await settingsFrom(admin.request, siteId, hosted.origin);
    expect(before.status).toBe(403);
    expect(before.body.error).toBe('This website\'s assistant has not been published yet.');
    const host = await admin.ctx.newPage();
    const early = settingsAnswer(host, siteId);
    await host.goto(`${hosted.origin}/`);
    expect(await early).toBe(403);
    await expect(host.locator('[data-costumeai="open"]')).toHaveCount(0);

    // ── Publish version 1 ─────────────────────────────────────────────────────────────────────────────────────────
    await page.getByTestId('cms-as-site-publish-go').click();
    await expect(page.getByTestId('cms-as-site-state')).toHaveText('Version 1 is live');
    await expect(page.locator('[data-testid="cms-as-site-version"][data-version="1"]')).toHaveCount(1);
    await expect(page.getByTestId('cms-as-site-publish-go')).toBeDisabled();

    // Who may frame its chat: this app and the listed origin, and no other.
    const framed = await admin.request.get(`/embed/${siteId}?path=/`);
    expect(framed.status()).toBe(200);
    const ancestors = (framed.headers()['content-security-policy'] ?? '').split('; ').find((d) => d.startsWith('frame-ancestors'));
    expect(ancestors).toBe(`frame-ancestors 'self' ${hosted.origin}`);

    // ── On the website's page: the button, the chat in its frame, and Sample shop's own answer ─────────────────────
    const ready = settingsAnswer(host, siteId);
    await host.goto(`${hosted.origin}/`);
    expect(await ready).toBe(200);
    const launcher = host.locator('[data-costumeai="open"]');
    await expect(launcher).toBeVisible();
    await expect(launcher).toContainText(`Ask ${name} assistant`);
    await launcher.click();
    await expect(launcher).toBeHidden();
    const chat = host.frameLocator('iframe[data-costumeai="frame"]');
    await expect(chat.getByTestId('embed-corner')).toBeVisible();
    await expect(chat.getByTestId('assistant-name')).toHaveText(`${name} assistant`);
    const input = chat.getByTestId('ai-helper-input');
    await input.pressSequentially(`Which trail shoes grip on rock ${word}?`);
    await expect(input).toHaveValue(`Which trail shoes grip on rock ${word}?`);
    await input.press('Enter');
    const reply = chat.getByTestId('assistant-reply').last();
    await expect(reply).toHaveAttribute('data-kind', 'answer');
    await expect(reply.getByTestId('assistant-passage').first()).toContainText(`The ${word} trail shoes grip on wet rock`);
    await expect(reply).not.toContainText(homeWord);

    // ── A menu it offers takes the WEBSITE's page there, not the frame ───────────────────────────────────────────
    const go = reply.getByTestId('assistant-visit-link').filter({ hasText: 'Shop › Trail shoes' });
    await expect(go).toHaveAttribute('href', `${hosted.origin}/trail`);
    await go.click();
    await expect(host).toHaveURL(`${hosted.origin}/trail`);
    await expect(host.locator('h1')).toHaveAttribute('data-page', '/trail');

    // ── Each library is its own: Sample shop never quotes this app's, this app's corner never quotes Sample shop's ──
    const fromShop = await host.evaluate(async ({ api, q }) => {
      const r = await fetch(`${api}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q }) });
      return { status: r.status, body: await r.json() as unknown };
    }, { api: `${WEB_ORIGIN}/api/sites/${siteId}`, q: `What is the ${homeWord} cape made of?` });
    expect(fromShop.status, 'a browser on the listed origin, with CORS, is answered').toBe(200);
    const shopReply = fromShop.body as AssistantSiteReply;
    expect(shopReply.version).toBe(1);
    expect(quoted(shopReply)).not.toContain(homeWord);
    expect(shopReply.kind).not.toBe('answer');

    const inApp = await admin.request.post('/api/assistant/chat', { data: { question: `Which trail shoes grip on rock ${word}?`, path: '/' } });
    expect(inApp.status()).toBe(200);
    const appReply = await inApp.json() as AssistantReply;
    expect(quoted(appReply)).not.toContain(word);
    expect(appReply.sources.map((s) => s.title).join(' ')).not.toContain(word);
    const inAppHome = await admin.request.post('/api/assistant/chat', { data: { question: `What is the ${homeWord} cape made of?`, path: '/' } });
    expect(quoted(await inAppHome.json() as AssistantReply), 'this app\'s corner still answers from its own library').toContain(homeWord);

    // ── A server with the website's key is answered; a wrong key is not ──────────────────────────────────────────
    const keyed = await admin.request.post(`/api/sites/${siteId}/messages`, {
      headers: { authorization: `Bearer ${secret}` }, data: { question: `How long does delivery of ${word} orders take?`, session: 'visitor-1' },
    });
    expect(keyed.status(), await keyed.text()).toBe(200);
    const keyedReply = await keyed.json() as AssistantSiteReply;
    expect(quoted(keyedReply)).toContain('three days');
    expect(keyedReply.session).toBe('visitor-1');
    const wrong = await admin.request.post(`/api/sites/${siteId}/messages`, {
      headers: { authorization: `Bearer site_key_${'x'.repeat(43)}` }, data: { question: 'Hello' },
    });
    expect(wrong.status()).toBe(401);

    // ── An origin not on the list: refused, no button, and the browser may not read an answer ───────────────────────
    const refused = await settingsFrom(admin.request, siteId, other.origin);
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe('This website is not on the list of websites allowed to use this assistant.');
    const stranger = await admin.ctx.newPage();
    const strangerAnswer = settingsAnswer(stranger, siteId);
    await stranger.goto(`${other.origin}/`);
    expect(await strangerAnswer, 'the browser gave an unlisted origin\'s page the answer').toBe('blocked');
    await expect(stranger.locator('[data-costumeai="open"]')).toHaveCount(0);
    const blocked = await stranger.evaluate(async (api) => {
      try {
        await fetch(`${api}/settings?path=/`);
        return 'read';
      } catch {
        return 'blocked';
      }
    }, `${WEB_ORIGIN}/api/sites/${siteId}`);
    expect(blocked, 'a page on an unlisted origin read the website\'s settings').toBe('blocked');
    const strangerFrame = await admin.request.get(`/embed/${siteId}`);
    expect(strangerFrame.headers()['content-security-policy'] ?? '').not.toContain(other.origin);
    await stranger.close();
    await host.close();
    await page.close();
  } finally {
    const problems: string[] = [];
    for (const id of shopItems) {
      const r = await admin.request.delete(`${STATE}/items/${encodeURIComponent(id)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`item ${id}`);
    }
    if (websiteId !== '') {
      const r = await admin.request.delete(`${STATE}/websites/${encodeURIComponent(websiteId)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`website ${websiteId}`);
    }
    await close(listed);
    await close(unlisted);
    await restore(admin, { itemIds: homeItems, pageIds: [] });
    expect(problems, 'what this spec added could not all be removed').toEqual([]);
  }
});

test('a website id nobody issued opens a plain line, never an empty frame', async ({ page }) => {
  await page.goto(`/embed/site_${'0'.repeat(32)}`);
  await expect(page.getByTestId('embed-refused')).toHaveText('There is no such website.');
  await page.goto('/embed/not-a-site');
  await expect(page.getByTestId('embed-refused')).toHaveText('There is no such website.');
});
