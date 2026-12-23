/**
 * SHARE, THE DEMO PAGE AND PASTED LINKS (0248; the client's assistant v2, tabs 09, 13 and 15), as people meet them.
 *
 *   - The admin sets the team's email and WhatsApp number, the buttons and the layout in /admin ▸ Assistant ▸ Share
 *     and demo; the buttons under a visitor's answer follow: Email is mailto: in the layout, WhatsApp goes to the
 *     team's number, Copy is gone when it is unticked.
 *   - A link pasted in the chat is read by the server (from the fake sources server, never the internet) and cited
 *     "Page: <title>" with its address; one that needs a sign-in says so.
 *   - On another website, the chat's team-or-demo prompt opens that website's demo page (this app's /embed/<id>/demo,
 *     in a tab of its own); the visitor books a time, and the admin finds the request in Leads.
 *   - Costume AI's demo page at phone width: the form, the slots, and tutorials filtered by menu.
 *
 * The assistant's data is the platform's, shared by every spec: what this changes is put back, and every row is found
 * by the id the server gave it. Every word asked about is this run's own (uniqueWord). Videos never load from the
 * internet: the YouTube player is answered locally, and a Vimeo tutorial is a link card.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import type { AssistantAdminState, AssistantItem, AssistantNoteInput, AssistantShareAdmin, AssistantShareInput, AssistantWebsiteKeyed } from '../lib/assistant-contract';
import { addNote, assistantAdmin, restore, setSettings, setWriting, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { withOwner } from './moodboard-helpers';
import { WEB_ORIGIN } from './ports';

const STATE = '/api/admin/cms/assistant';
const PATH = '/about/innovations';
const WORD = uniqueWord();
const NOTE = { title: `Share note ${uniqueWord()}`, text: `The ${WORD} lining is pressed with a cool iron through a cloth.` };
const QUESTION = `How is the ${WORD} lining pressed?`;

let admin: AssistantAdmin | null = null;
let shareBefore: AssistantShareInput | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };
const tutorials: string[] = [];

function who(): AssistantAdmin {
  if (admin === null) throw new Error('the admin was not made in beforeAll');
  return admin;
}

async function shareTab(request: APIRequestContext, website: string | null = null): Promise<AssistantShareAdmin> {
  const r = await request.get(`${STATE}/share${website === null ? '' : `?website=${encodeURIComponent(website)}`}`);
  expect(r.status(), `the share tab: ${await r.text()}`).toBe(200);
  return await r.json() as AssistantShareAdmin;
}
const inputOf = (a: AssistantShareAdmin): AssistantShareInput => ({ ...a.share, demo: a.demo });

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'assistant-share');
  await setSettings(admin, { onSite: true, topicWords: `${admin.before.settings.topicWords} ${WORD}`.trim() });
  // The exact passages, so the shared text is the note's own words (restore puts the answer settings back).
  await setWriting(admin, false);
  made.itemIds.push((await addNote(admin, { ...NOTE, places: ['all'] })).id);
  shareBefore = inputOf(await shareTab(admin.request));
});

test.afterAll(async () => {
  if (admin === null) return;
  const problems: string[] = [];
  for (const id of tutorials) {
    const r = await admin.request.delete(`${STATE}/tutorials/${encodeURIComponent(id)}`).catch(() => null);
    if (r === null || !r.ok()) problems.push(`tutorial ${id}`);
  }
  if (shareBefore !== null) {
    const r = await admin.request.put(`${STATE}/share`, { data: shareBefore }).catch(() => null);
    if (r === null || !r.ok()) problems.push('the share settings');
  }
  await restore(admin, made);
  expect(problems, 'what this spec changed could not all be put back').toEqual([]);
});

async function openCorner(page: Page): Promise<Locator> {
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  await expect(corner).toBeVisible();
  return corner;
}

async function ask(corner: Locator, question: string): Promise<void> {
  const input = corner.getByTestId('ai-helper-input');
  await input.pressSequentially(question);
  await expect(input).toHaveValue(question);
  await input.press('Enter');
  await expect(input).toHaveValue('');
}

test('the buttons under an answer follow the share settings the admin saved', async ({ browser }, testInfo) => {
  test.setTimeout(150_000);
  const team = `team-${WORD}@example.test`;
  const page = await who().ctx.newPage();
  await page.goto('/admin/assistant?tab=share');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  const tab = page.getByTestId('cms-as-share');
  await expect(tab).toBeVisible();
  await tab.locator('[data-share="teamEmail"]').fill('');
  await tab.locator('[data-share="teamEmail"]').pressSequentially(team);
  await expect(tab.locator('[data-share="teamEmail"]')).toHaveValue(team);
  await tab.locator('[data-share="teamWhatsapp"]').fill('');
  await tab.locator('[data-share="teamWhatsapp"]').pressSequentially('+91 98765 43210');
  await expect(tab.locator('[data-share="teamWhatsapp"]')).toHaveValue('+91 98765 43210');
  await tab.locator('[data-button="copy"]').uncheck();
  await tab.locator('[data-share="layout"]').fill('');
  await tab.locator('[data-share="layout"]').pressSequentially('Asked: {title}\n{text}\nPage: {link}');
  await expect(tab.getByTestId('cms-as-unsaved')).toBeVisible();
  await tab.getByTestId('cms-share-save').click();
  await expect(tab.getByTestId('cms-as-unsaved')).toHaveCount(0);
  // Saved as + and digits, the way wa.me wants it, and read back into the form so.
  await expect(tab.locator('[data-share="teamWhatsapp"]')).toHaveValue('+919876543210');
  await page.screenshot({ path: testInfo.outputPath('admin-share-tab.png'), fullPage: true });
  const saved = await shareTab(who().request);
  expect(saved.share).toEqual({ teamEmail: team, teamWhatsapp: '+919876543210', buttons: ['team', 'whatsapp', 'email'], layout: 'Asked: {title}\n{text}\nPage: {link}' });
  await page.close();

  const ctx = await browser.newContext();
  try {
    const visitor = await ctx.newPage();
    const corner = await openCorner(visitor);
    await ask(corner, QUESTION);
    const reply = corner.locator('[data-testid="assistant-reply"][data-kind="answer"]');
    await expect(reply).toHaveCount(1);
    const tools = reply.getByTestId('assistant-tools');
    await expect(tools.getByTestId('assistant-whatsapp')).toBeVisible();
    await expect(tools.getByTestId('assistant-copy')).toHaveCount(0);

    // Email: the visitor's own mail app, to the team, written in the layout.
    const mail = await tools.getByTestId('assistant-email').getAttribute('href') ?? '';
    expect(mail.startsWith(`mailto:${team}?subject=`)).toBe(true);
    const params = new URLSearchParams(mail.slice(mail.indexOf('?') + 1));
    expect(params.get('subject')).toBe(`From the chat: ${QUESTION}`);
    const body = params.get('body') ?? '';
    expect(body.startsWith(`Asked: ${QUESTION}\n`)).toBe(true);
    expect(body).toContain('cool iron');
    expect(body).toContain(`\nPage: ${WEB_ORIGIN}${PATH}`);

    // WhatsApp: to the team's number, in the same layout.
    const wa = await tools.getByTestId('assistant-whatsapp').getAttribute('href') ?? '';
    expect(wa.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(decodeURIComponent(wa.slice('https://wa.me/919876543210?text='.length)).startsWith(`Asked: ${QUESTION}\n`)).toBe(true);

    // Send to our team: a visitor has no Customer care inbox, so it is the team's email.
    const send = tools.getByTestId('assistant-send-team');
    await expect(send).toHaveAttribute('data-way', 'mail');
    expect((await send.getAttribute('href') ?? '').startsWith(`mailto:${team}?`)).toBe(true);
    await visitor.screenshot({ path: testInfo.outputPath('visitor-answer-tools.png') });
  } finally {
    await ctx.close();
  }
});

test('a link pasted in the chat is read by the server and cited, and one that needs a sign-in says so', async ({ browser }, testInfo) => {
  // At phone width: the corner, the citation and the sign-in line as a visitor on a phone sees them.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await ctx.newPage();
    const corner = await openCorner(page);
    await ask(corner, 'How is Qorvelline wool stored? https://pages.example/care');
    const reply = corner.locator('[data-testid="assistant-reply"][data-kind="answer"]');
    await expect(reply).toHaveCount(1);
    await expect(reply.getByTestId('assistant-link-read')).toHaveAttribute('data-read', 'text');
    await expect(reply.getByTestId('assistant-link-read')).toContainText('Fabric care notes');
    const cited = reply.getByTestId('assistant-source').filter({ hasText: 'Page: Fabric care notes' });
    await expect(cited).toHaveCount(1);
    await expect(cited).toHaveAttribute('data-own', 'no');
    await expect(cited.getByTestId('assistant-source-link')).toHaveAttribute('href', 'https://pages.example/care');
    const quoted = reply.getByTestId('assistant-passage').filter({ hasText: 'cedar blocks' });
    await expect(quoted).toHaveCount(1);
    // Quoted from its paragraph alone: the page's heading is not run into it.
    await expect(quoted).not.toContainText('Fabric care notes');
    // The page's menu and script were never read as words.
    await expect(reply).not.toContainText('tracking');

    await ask(corner, 'https://pages.example/members');
    const refused = corner.locator('[data-testid="assistant-reply"][data-kind="greet"]');
    await expect(refused).toHaveCount(1);
    await expect(refused).toContainText('Paste another link, or ask your question in words.');
    await expect(refused.getByTestId('assistant-link-read')).toHaveAttribute('data-read', 'failed');
    await expect(refused.getByTestId('assistant-link-read')).toHaveText('That page could not be read: it needs a sign-in.');
    await page.screenshot({ path: testInfo.outputPath('visitor-390-pasted-link.png') });
  } finally {
    await ctx.close();
  }
});

/** A website's pages on an origin of their own, each carrying the embed line once it is known. */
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

test('on another website, the chat\'s prompt opens its demo page, the visitor books a time, and the admin sees it in Leads', async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const word = uniqueWord();
  const name = `Demo shop ${word.slice(2, 8)}`;
  const visitorName = `Visitor ${uniqueWord()}`;
  let websiteId = '';
  let noteId = '';
  let hosted: { server: Server; origin: string; setLine: (line: string) => void } | null = null;
  const request = who().request;
  try {
    hosted = await hostSite(name);
    const added = await request.post(`${STATE}/websites`, { data: { name, address: hosted.origin, origins: [hosted.origin] } });
    expect(added.status(), await added.text()).toBe(201);
    const site = (await added.json() as AssistantWebsiteKeyed).website;
    websiteId = site.id;
    const state = await (await request.get(`${STATE}?website=${websiteId}`)).json() as AssistantAdminState;
    // A new website has one project of its own, made with it.
    expect(state.projects, 'the website has no project of its own').toHaveLength(1);
    const project = state.projects.find((p) => p.id !== '');
    const note = await request.post(`${STATE}/items?website=${websiteId}`, {
      data: { projectId: project?.id ?? '', title: `Boots ${word}`, text: `The ${word} boots are resoled in our workshop in a week.`, places: ['all'] } satisfies AssistantNoteInput,
    });
    expect(note.ok(), await note.text()).toBe(true);
    noteId = (await note.json() as AssistantItem).id;
    // Three seconds of quiet after an answer brings the team-or-demo prompt (the shortest a website may set).
    const settings = await request.put(`${STATE}/settings?website=${websiteId}`, { data: { settings: { ...state.settings, idleSeconds: 3 }, messages: state.messages } });
    expect(settings.status(), await settings.text()).toBe(200);
    await setWriting(who(), false, websiteId);
    // Its demo page: two slots, and one tutorial (a Vimeo link card).
    const share = await shareTab(request, websiteId);
    const savedShare = await request.put(`${STATE}/share?website=${websiteId}`, { data: { ...inputOf(share), demo: { heading: `See ${name} with us`, intro: 'Half an hour, on a call.', slots: ['Monday 11 am', 'Wednesday 4 pm'] } } });
    expect(savedShare.status(), await savedShare.text()).toBe(200);
    const tut = await request.post(`${STATE}/tutorials?website=${websiteId}`, { data: { title: 'Placing an order', duration: '2:40', menu: '', url: 'https://vimeo.com/123456', description: 'From the cart to the receipt.' } });
    expect(tut.status(), await tut.text()).toBe(201);
    expect((await request.post(`${STATE}/websites/${websiteId}/publish`)).status()).toBe(201);
    hosted.setLine(`<script src="${WEB_ORIGIN}/embed.js" data-site="${site.publicId}" async></script>`);

    const ctx = await browser.newContext();
    try {
      const host = await ctx.newPage();
      await host.goto(`${hosted.origin}/`);
      const launcher = host.locator('[data-costumeai="open"]');
      await expect(launcher).toBeVisible();
      await launcher.click();
      const chat = host.frameLocator('iframe[data-costumeai="frame"]');
      await expect(chat.getByTestId('embed-corner')).toBeVisible();
      const input = chat.getByTestId('ai-helper-input');
      await input.pressSequentially(`How long does resoling ${word} boots take?`);
      await expect(input).toHaveValue(`How long does resoling ${word} boots take?`);
      await input.press('Enter');
      await expect(chat.locator('[data-testid="assistant-reply"][data-kind="answer"]')).toHaveCount(1);
      const prompt = chat.locator('[data-testid="assistant-prompt"][data-why="idle"]');
      await expect(prompt).toBeVisible({ timeout: 15_000 });
      const demo = prompt.getByTestId('assistant-demo');
      await expect(demo).toHaveAttribute('href', `${WEB_ORIGIN}/embed/${site.publicId}/demo`);
      await expect(demo).toHaveAttribute('target', '_blank');

      const opened = host.waitForEvent('popup');
      await demo.click();
      const tabPage = await opened;
      await expect(tabPage).toHaveURL(`${WEB_ORIGIN}/embed/${site.publicId}/demo`);
      await expect(tabPage.getByTestId('demo-page')).toHaveAttribute('data-site', 'website');
      await expect(tabPage.getByTestId('demo-heading')).toHaveText(`See ${name} with us`);
      await expect(tabPage.getByTestId('demo-tutorial')).toHaveCount(1);
      await expect(tabPage.getByTestId('demo-tutorial-link')).toHaveAttribute('href', 'https://vimeo.com/123456');
      await expect(tabPage.getByTestId('demo-back')).toHaveAttribute('href', hosted.origin);

      await tabPage.getByTestId('demo-name').pressSequentially(visitorName);
      await expect(tabPage.getByTestId('demo-name')).toHaveValue(visitorName);
      await tabPage.getByTestId('demo-contact').pressSequentially('+44 7700 900456');
      await tabPage.getByTestId('demo-slot').selectOption('Wednesday 4 pm');
      await tabPage.getByTestId('demo-note').pressSequentially('We have four shops.');
      await tabPage.getByTestId('demo-send').click();
      await expect(tabPage.getByTestId('demo-booked')).toContainText(`Thank you, ${visitorName}.`);
      await tabPage.screenshot({ path: testInfo.outputPath('embed-demo-booked.png'), fullPage: true });
    } finally {
      await ctx.close();
    }

    // ── /admin ▸ Leads: the request, as a demo request from the demo page, saying where it came from ────────────────
    const [lead] = await withOwner((sql) => sql<{ id: string }[]>`
      select l.id from cms_leads l join assistant_demo_requests d on d.id = l.origin_id
      where l.origin_kind = 'demo_request' and d.name = ${visitorName}`);
    const leadId = lead?.id ?? '';
    expect(leadId, 'the request is not in Leads').not.toBe('');
    const page = await who().ctx.newPage();
    await page.goto('/admin/leads');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await expect(page.locator(`[data-testid="lead-pipeline"] [data-column="New"] [data-lead="${leadId}"]`)).toContainText(visitorName);
    await page.getByRole('tab', { name: /Table/ }).click();
    const row = page.locator(`[data-testid="cms-table-ld"] tr[data-row="${leadId}"]`);
    await expect(row).toContainText('Demo request');
    await row.click();
    const drawer = page.getByTestId('lead-drawer');
    await expect(drawer).toContainText('Demo page');
    await expect(drawer).toContainText(`Demo page of ${name} · Wednesday 4 pm · “We have four shops.”`);
    await expect(drawer).toContainText('+44 7700 900456');
    await page.screenshot({ path: testInfo.outputPath('admin-lead-drawer.png') });
    await page.close();
  } finally {
    const problems: string[] = [];
    // A website with items cannot be removed; its share row and tutorials go with it (ON DELETE CASCADE).
    if (noteId !== '') {
      const r = await request.delete(`${STATE}/items/${encodeURIComponent(noteId)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`item ${noteId}`);
    }
    if (websiteId !== '') {
      const r = await request.delete(`${STATE}/websites/${encodeURIComponent(websiteId)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`website ${websiteId}`);
    }
    if (hosted !== null) await new Promise<void>((resolve) => { hosted?.server.close(() => resolve()); });
    expect(problems, 'what this test added could not all be removed').toEqual([]);
  }
});

test('Costume AI\'s demo page at phone width: the slots, tutorials filtered by menu, and a request sent', async ({ browser }, testInfo) => {
  const request = who().request;
  const now = await shareTab(request);
  const saved = await request.put(`${STATE}/share`, { data: { ...inputOf(now), demo: { heading: 'Book a demo', intro: 'See Costume AI with our team.', slots: ['Monday 11 am', 'Friday 3 pm'] } } });
  expect(saved.status(), await saved.text()).toBe(200);
  const tag = WORD.slice(2, 7);
  const addTutorial = async (title: string, menu: string, url: string): Promise<string> => {
    const r = await request.post(`${STATE}/tutorials`, { data: { title, duration: '3:20', menu, url, description: 'One short walk through.' } });
    expect(r.status(), await r.text()).toBe(201);
    const id = (await r.json() as AssistantShareAdmin).tutorials.find((t) => t.title === title)?.id ?? '';
    expect(id, `the tutorial "${title}" is not in the tab`).not.toBe('');
    tutorials.push(id);
    return id;
  };
  const boardId = await addTutorial(`Building a mood board ${tag}`, 'Design Studio › Moodboards', 'https://www.youtube.com/watch?v=abcdefghijk');
  const sceneId = await addTutorial(`Reading a scene ${tag}`, 'Content Studio › Scene Studio', 'https://vimeo.com/7654321');

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    // The video player is answered here, never fetched from the internet.
    await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>video</p>' }));
    await page.goto('/demo');
    await expect(page.getByTestId('demo-page')).toHaveAttribute('data-site', 'home');
    await expect(page.getByTestId('demo-heading')).toHaveText('Book a demo');
    await expect(page.getByTestId('demo-slot').locator('option')).toHaveText(['Pick a time', 'Monday 11 am', 'Friday 3 pm']);
    // Nothing is wider than the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: testInfo.outputPath('demo-390-top.png'), fullPage: true });

    const mine = (id: string): Locator => page.locator(`[data-testid="demo-tutorial"][data-tutorial="${id}"]`);
    await expect(mine(boardId)).toHaveCount(1);
    await expect(mine(sceneId)).toHaveCount(1);
    await page.locator('[data-testid="demo-filter-group"][data-group="Content Studio"]').click();
    await expect(page.locator('[data-testid="demo-filter-group"][data-group="Content Studio"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(mine(sceneId)).toHaveCount(1);
    await expect(mine(sceneId).getByTestId('demo-tutorial-link')).toHaveAttribute('href', 'https://vimeo.com/7654321');
    await expect(mine(boardId)).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('demo-390-filtered.png'), fullPage: true });
    await page.getByTestId('demo-filter-all').click();
    await expect(mine(boardId)).toHaveCount(1);
    await expect(mine(boardId).locator('iframe')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/abcdefghijk');

    // A request without a way to reach the person is refused in words before anything is sent.
    const name = `Visitor ${uniqueWord()}`;
    await page.getByTestId('demo-name').pressSequentially(name);
    await page.getByTestId('demo-slot').selectOption('Friday 3 pm');
    await page.getByTestId('demo-send').click();
    await expect(page.getByTestId('demo-problem')).toHaveText('Type an email or a WhatsApp number, so the team can reach you.');
    await page.getByTestId('demo-contact').pressSequentially(`visitor-${WORD}@example.test`);
    await page.getByTestId('demo-interest').selectOption('Design Studio › Moodboards');
    await page.getByTestId('demo-send').click();
    await expect(page.getByTestId('demo-booked')).toContainText(`Thank you, ${name}.`);
    await page.screenshot({ path: testInfo.outputPath('demo-390-booked.png'), fullPage: true });
    const [kept] = await withOwner((sql) => sql<{ slot: string; interest: string | null; email: string | null }[]>`
      select slot, interest, email from assistant_demo_requests where name = ${name}`);
    expect(kept).toEqual({ slot: 'Friday 3 pm', interest: 'Design Studio › Moodboards', email: `visitor-${WORD}@example.test` });
  } finally {
    await ctx.close();
  }
});

test('the admin adds tutorials in the tab, moves one by its own buttons, changes one and removes them', async () => {
  const request = who().request;
  const tag = uniqueWord().slice(2, 8);
  const first = `Fitting notes ${tag}`;
  const second = `Size chart walk ${tag}`;
  const page = await who().ctx.newPage();
  await page.goto('/admin/assistant?tab=share');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  const card = page.getByTestId('cms-tutorials');
  await expect(card).toBeVisible();
  const add = card.getByTestId('cms-share-tutorial-fields-add');
  for (const [title, url, menu] of [[first, 'https://vimeo.com/1122334', ''], [second, 'https://youtu.be/abcdefghijk', 'Design Studio › Size chart']] as const) {
    await add.locator('[data-tut="title"]').pressSequentially(title);
    await expect(add.locator('[data-tut="title"]')).toHaveValue(title);
    await add.locator('[data-tut="url"]').pressSequentially(url);
    await add.locator('[data-tut="duration"]').pressSequentially('4:05');
    if (menu !== '') await add.locator('[data-tut="menu"]').selectOption(menu);
    await card.getByTestId('cms-tutorial-add').click();
    // The fields empty once it is added.
    await expect(add.locator('[data-tut="title"]')).toHaveValue('');
  }
  const idOf = async (title: string): Promise<string> => (await shareTab(request)).tutorials.find((t) => t.title === title)?.id ?? '';
  const firstId = await idOf(first);
  const secondId = await idOf(second);
  expect(firstId).not.toBe('');
  expect(secondId).not.toBe('');
  tutorials.push(firstId, secondId);
  const row = (id: string): Locator => card.locator(`[data-testid="cms-tutorial"][data-tutorial="${id}"]`);
  await expect(row(secondId)).toContainText('4:05 · Design Studio › Size chart');
  await expect(row(firstId)).toContainText('No menu');

  // Order is the thing a move changes, so it is read as the two ids' order in what the server sends back.
  const before = (await shareTab(request)).tutorials.map((t) => t.id);
  expect(before.indexOf(firstId)).toBeLessThan(before.indexOf(secondId));
  await row(secondId).getByTestId('cms-tutorial-up').click();
  await expect.poll(async () => {
    const ids = (await shareTab(request)).tutorials.map((t) => t.id);
    return ids.indexOf(secondId) !== -1 && ids.indexOf(secondId) < ids.indexOf(firstId);
  }).toBe(true);

  await row(firstId).getByTestId('cms-tutorial-edit').click();
  const edit = row(firstId).getByTestId('cms-share-tutorial-fields-edit');
  await edit.locator('[data-tut="description"]').pressSequentially('Pins, chalk and the second fitting.');
  await expect(edit.locator('[data-tut="description"]')).toHaveValue('Pins, chalk and the second fitting.');
  await row(firstId).getByTestId('cms-tutorial-save').click();
  await expect(row(firstId).getByTestId('cms-share-tutorial-fields-edit')).toHaveCount(0);
  await expect(row(firstId)).toContainText('Pins, chalk and the second fitting.');

  for (const id of [firstId, secondId]) {
    await row(id).getByTestId('cms-tutorial-remove').click();
    await page.getByTestId('cms-confirm-yes').click();
    await expect(row(id)).toHaveCount(0);
    tutorials.splice(tutorials.indexOf(id), 1);
  }
  const left = (await shareTab(request)).tutorials.map((t) => t.id);
  expect(left).not.toContain(firstId);
  expect(left).not.toContain(secondId);
  await page.close();
});
