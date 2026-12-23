/**
 * SAVED CHATS, A VISITOR'S FILES, THE PAGE'S OWN WORDS AND THREE SIZES (0244), as a visitor meets them.
 *
 * A website on ANOTHER ORIGIN (a server this spec starts on 127.0.0.1) has three pages and the embed line. A visitor
 * opens the chat on page two and asks about something only that page says: the answer quotes the page, not its
 * footer. They add a three-page PDF: it is read in the background, and a question about its second page quotes it,
 * page 2 named; "Get the text" gives its words back. On page three (files answer only on the page they were added on)
 * the file is not used, and page three has a chat of its own. Back on page two, and after a reload, page two's chat
 * is there with its file. The side panel and the full view hold the same conversation, the full view lists the
 * chats by page, Escape goes back to the corner, a phone gets the whole screen, and deleting the chats empties them.
 *
 * And in this app's own corner, the human assistant's panel leaves the conversation its room in every size, at
 * 1440 and at 390 wide, with every chip inside her panel.
 *
 * Screenshots go to this run's output folder (`--output`), or to CHATS_SHOTS, never into the repository. Every word asked about is this
 * run's own (uniqueWord); everything added is removed whatever happens.
 */
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test, type FrameLocator, type Locator, type Page } from '@playwright/test';

import type { AssistantAdminState, AssistantItem, AssistantWebsite } from '../lib/assistant-contract';
import type { AssistantChatPrefs } from '../lib/assistant-chats-contract';
import { addNote, assistantAdmin, restore, setSettings, setWriting, uniqueWord } from './assistant-corner-helpers';
import { WEB_ORIGIN } from './ports';
import { fakeSpeech } from './speech-fakes';

const STATE = '/api/admin/cms/assistant';

/** A PDF of these pages, each a line of Helvetica text, with a real text layer (as research-box.spec.ts makes one). */
function tinyPdf(pages: readonly string[]): Buffer {
  const objects: string[] = [];
  const n = pages.length;
  const font = 3 + 2 * n;
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`);
  pages.forEach((text, i) => {
    const stream = `BT /F1 12 Tf 72 720 Td (${text.replace(/[()\\]/g, '')}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + 2 * i} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

/* A passing test's output folder is cleared (playwright.config.ts preserveOutput), so a walk whose pictures are to be
   looked at names a folder of its own outside the repository in CHATS_SHOTS. */
const shot = async (page: Page, name: string): Promise<void> => {
  const dir = process.env['CHATS_SHOTS'];
  await page.screenshot({ path: dir === undefined || dir === '' ? test.info().outputPath(`${name}.png`) : `${dir}/${name}.png` });
};

/** The chat frame on the website's page, opened. */
async function openOn(host: Page): Promise<FrameLocator> {
  await host.locator('[data-costumeai="open"]').click();
  const chat = host.frameLocator('iframe[data-costumeai="frame"]');
  await expect(chat.getByTestId('embed-corner')).toBeVisible();
  /* The page's chats have been read: what is shown below is the page's chat, not an empty one still loading. */
  await expect(chat.getByTestId('chat-shell')).toHaveAttribute('data-chats', 'ready');
  return chat;
}

async function ask(chat: FrameLocator, question: string, replies: number): Promise<Locator> {
  await chat.getByTestId('ai-helper-input').fill(question);
  await chat.getByTestId('ai-helper-input').press('Enter');
  const all = chat.getByTestId('assistant-reply');
  await expect(all).toHaveCount(replies);
  return all.nth(replies - 1);
}

test('a visitor on another website: the page first, a PDF read page by page, a chat kept for each page, three sizes', async ({ browser }) => {
  test.setTimeout(300_000);
  const admin = await assistantAdmin(browser, 'assistant-chats-site');
  const pageWord = uniqueWord();
  const fileWord = uniqueWord();
  const libWord = uniqueWord();
  const footerWord = uniqueWord();
  let websiteId = '';
  const items: string[] = [];
  const pages: Record<string, string> = {
    '/one': `<main><h1>Welcome</h1><p>Welcome to the sample shop.</p></main>`,
    '/two': `<nav>Shop Fittings Delivery</nav><main><h1>Fittings</h1><p>Fittings for the ${pageWord} collection start at nine every morning. Bring your own shoes.</p>`
      + `<label>Name <input value="${footerWord} typed"></label></main><footer>The ${pageWord} fittings ${footerWord} footer line.</footer>`,
    '/three': `<main><h1>Delivery</h1><p>Delivery takes three days.</p></main>`,
  };
  let line = '';
  const server: Server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>Sample ${path.slice(1)}</title></head><body>${pages[path] ?? '<main>Not here</main>'}${line}</body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const host = await visitor.newPage();
  try {
    // ── the website, its library, its chat settings, published ──
    const add = await admin.request.post(`${STATE}/websites`, { data: { name: `Chats shop ${pageWord.slice(2, 8)}`, address: origin, origins: [origin] } });
    expect(add.status(), await add.text()).toBe(201);
    const website = (await add.json() as { website: AssistantWebsite }).website;
    websiteId = website.id;
    // Its replies quote the exact passages, which this spec reads (assistant-answers.spec.ts covers written ones).
    await setWriting(admin, false, websiteId);
    line = `<script src="${WEB_ORIGIN}/embed.js" data-site="${website.publicId}" async></script>`;
    const state = await (await admin.request.get(`${STATE}?website=${websiteId}`)).json() as AssistantAdminState;
    const note = await admin.request.post(`${STATE}/items?website=${websiteId}`, {
      data: { projectId: state.projects[0]?.id ?? '', title: `Gift cards ${libWord}`, text: `Our ${libWord} gift cards never expire.`, places: ['all'] },
    });
    expect(note.ok(), await note.text()).toBe(true);
    items.push((await note.json() as AssistantItem).id);
    const prefs: AssistantChatPrefs = {
      chatsPer: 'page', keepDays: 30, filesOn: 'page', answerFrom: 'first', visitorFileMB: 5, memberFileMB: 50, look: { accent: '#0f8a85', useSite: true },
    };
    const put = await admin.request.put(`${STATE}/chat-prefs?website=${websiteId}`, { data: prefs });
    expect(put.status(), await put.text()).toBe(200);
    const published = await admin.request.post(`${STATE}/websites/${websiteId}/publish`);
    expect(published.status(), await published.text()).toBe(201);

    // ── the admin's two cards read what was saved, and the preview follows a change at once ──
    const adminPage = await admin.ctx.newPage();
    await adminPage.goto('/admin/assistant?tab=sites');
    await expect(adminPage.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    await adminPage.locator(`[data-testid="cms-as-site"][data-site="${websiteId}"]`).getByTestId('cms-as-site-pick').click();
    const cards = adminPage.getByTestId('cms-as-chat-prefs');
    await expect(cards.locator('[data-f="keepDays"]')).toHaveValue('30');
    await expect(cards.locator('[data-f="filesOn-page"]')).toBeChecked();
    await expect(cards.locator('[data-f="accent"]')).toHaveValue('#0f8a85');
    await cards.locator('[data-f="side"]').selectOption('left');
    await expect(cards.getByTestId('cms-as-look-preview')).toHaveAttribute('data-side', 'left');
    await cards.getByTestId('cms-as-look-preview').scrollIntoViewIfNeeded();
    await shot(adminPage, 'admin-chats-and-look');
    await adminPage.close();

    // ── page two: the page's own words answer first; its footer and its form are not read ──
    await host.goto(`${origin}/two`);
    let chat = await openOn(host);
    const first = await ask(chat, `When do ${pageWord} fittings start?`, 1);
    await expect(first.getByTestId('assistant-quote')).toContainText('start at nine every morning');
    await expect(first).not.toContainText(footerWord);
    await expect(first.getByTestId('assistant-source')).toHaveCount(1);
    await expect(first.getByTestId('assistant-source')).toContainText('This page: Sample two');
    await expect(first.getByTestId('assistant-source')).toHaveAttribute('data-own', 'no');

    // ── a three-page PDF, read in the background; its second page answers ──
    await chat.getByTestId('assistant-file').setInputFiles({
      name: 'lookbook.pdf', mimeType: 'application/pdf',
      buffer: tinyPdf(['Lookbook cover', `The ${fileWord} lining is pressed at forty degrees`, 'Back cover notes']),
    });
    const file = chat.getByTestId('chat-file');
    await expect(file).toHaveCount(1);
    await expect(file).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
    await expect(file.getByTestId('chat-file-line')).toHaveText('Ready · 3 pages');
    const second = await ask(chat, `What is the ${fileWord} lining pressed at?`, 2);
    await expect(second.getByTestId('assistant-quote')).toContainText('pressed at forty degrees');
    const fromFile = second.locator('[data-testid="assistant-source"][data-own="yes"]');
    await expect(fromFile).toHaveCount(1);
    await expect(fromFile).toHaveAttribute('data-page', '2');
    await expect(fromFile).toContainText('lookbook.pdf');
    await expect(fromFile).toContainText('your file');
    const [download] = await Promise.all([host.waitForEvent('download'), file.getByTestId('chat-file-text').click()]);
    expect(download.suggestedFilename()).toBe('lookbook.txt');
    const words = await readFile(await download.path(), 'utf8');
    expect(words).toContain('[Page 2]');
    expect(words).toContain(`${fileWord} lining is pressed at forty degrees`);
    await shot(host, 'site-corner-page-two');

    // ── page three: its own chat, and the file is not used there ──
    await host.goto(`${origin}/three`);
    chat = await openOn(host);
    await expect(chat.getByTestId('assistant-asked')).toHaveCount(0);
    await expect(chat.getByTestId('chat-file')).toHaveCount(0);
    const third = await ask(chat, `What is the ${fileWord} lining pressed at?`, 1);
    await expect(third).not.toContainText('forty degrees');
    await expect(chat.getByTestId('assistant-asked')).toHaveCount(1);

    // ── back on page two, and after a reload: page two's chat, with its file ──
    for (const step of ['back', 'reload'] as const) {
      if (step === 'back') await host.goto(`${origin}/two`); else await host.reload();
      chat = await openOn(host);
      await expect(chat.getByTestId('assistant-asked'), `${step}: page two's questions`).toHaveCount(2);
      await expect(chat.getByTestId('assistant-reply'), `${step}: page two's replies`).toHaveCount(2);
      await expect(chat.getByTestId('chat-file')).toHaveAttribute('data-status', 'ready');
    }

    // ── the three sizes: one conversation; the full view lists the chats by page; Escape goes back ──
    const frame = host.locator('iframe[data-costumeai="frame"]');
    await chat.locator('[data-testid="chat-size"][data-size="side"]').click();
    await expect(frame).toHaveClass('f side');
    await expect.poll(async () => (await frame.boundingBox())?.width ?? 0).toBe(720);
    await expect.poll(async () => (await frame.boundingBox())?.height ?? 0).toBe(900);
    await expect(chat.getByTestId('assistant-asked')).toHaveCount(2);
    await shot(host, 'site-side-1440');
    await chat.locator('[data-testid="chat-size"][data-size="full"]').click();
    await expect(frame).toHaveClass('f full');
    await expect.poll(async () => (await frame.boundingBox())?.width ?? 0).toBe(1440);
    const list = chat.getByTestId('chat-list');
    await expect(list).toBeVisible();
    await expect(list.getByTestId('chat-group')).toHaveCount(2);
    await expect(list.locator('[data-testid="chat-group"][data-page="/two"]').getByTestId('chat-item')).toHaveCount(1);
    await expect(list.locator('[data-testid="chat-group"][data-page="/three"]').getByTestId('chat-item')).toHaveCount(1);
    await expect(chat.getByTestId('assistant-asked')).toHaveCount(2);
    await shot(host, 'site-full-1440');
    await chat.getByTestId('ai-helper-input').press('Escape');
    await expect(frame).toHaveClass('f');

    // ── a phone: the whole screen ──
    await host.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => { const b = await frame.boundingBox(); return b === null ? '' : `${b.x},${b.y},${b.width},${b.height}`; }).toBe('0,0,390,844');
    await shot(host, 'site-corner-390');
    await host.setViewportSize({ width: 1440, height: 900 });

    // ── deleting: page three's chat, then page two's, with its file ──
    await chat.locator('[data-testid="chat-size"][data-size="full"]').click();
    const three = list.locator('[data-testid="chat-group"][data-page="/three"]');
    await three.getByTestId('chat-delete').click();
    await three.getByTestId('chat-delete-sure').click();
    await expect(three).toHaveCount(0);
    const two = list.locator('[data-testid="chat-group"][data-page="/two"]');
    await two.getByTestId('chat-delete').click();
    await two.getByTestId('chat-delete-sure').click();
    await expect(list.getByTestId('chat-group')).toHaveCount(0);
    await expect(chat.getByTestId('assistant-asked')).toHaveCount(0);
    await expect(chat.getByTestId('chat-file')).toHaveCount(0);
  } finally {
    const problems: string[] = [];
    for (const id of items) {
      const r = await admin.request.delete(`${STATE}/items/${encodeURIComponent(id)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`item ${id}`);
    }
    if (websiteId !== '') {
      const r = await admin.request.delete(`${STATE}/websites/${encodeURIComponent(websiteId)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`website ${websiteId}`);
    }
    await visitor.close();
    await admin.ctx.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    expect(problems, 'what this test added could not all be removed').toEqual([]);
  }
});

test("the human assistant leaves the conversation its room in every size, at 1440 and 390 wide", async ({ browser }) => {
  test.setTimeout(180_000);
  const admin = await assistantAdmin(browser, 'assistant-chats-human');
  const made = { itemIds: [] as string[], pageIds: [] as string[] };
  const word = uniqueWord();
  try {
    await setSettings(admin, { onSite: true });
    made.itemIds.push((await addNote(admin, { title: `Sizes note ${word}`, text: `The ${word} sizes note is for the chat sizes.`, places: ['all'] })).id);
    for (const width of [1440, 390] as const) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 1440 ? 900 : 844 } });
      const page = await ctx.newPage();
      try {
        await fakeSpeech(page, true);
        await page.goto('/about/innovations');
        await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
        await page.getByTestId('ai-helper-toggle').click();
        const corner = page.getByTestId('ai-helper');
        await expect(corner).toBeVisible();
        await corner.getByTestId('assistant-choose-voice').click();
        const panel = corner.getByTestId('assistant-talk-bar');
        await expect(panel).toBeVisible();
        const sizes = width === 1440 ? (['corner', 'side', 'full'] as const) : (['corner'] as const);
        for (const size of sizes) {
          await corner.locator(`[data-testid="chat-size"][data-size="${size}"]`).click();
          await expect(page.getByTestId('chat-shell')).toHaveAttribute('data-size', size);
          const body = await corner.locator('.sv-cw-body').boundingBox();
          const bar = await panel.boundingBox();
          expect(body, 'the conversation has no box').not.toBeNull();
          expect(bar, 'her panel has no box').not.toBeNull();
          if (body === null || bar === null) continue;
          expect(body.height, `${width} ${size}: the conversation is squeezed`).toBeGreaterThanOrEqual(180);
          const chips = panel.getByTestId('assistant-human-chips').getByRole('button');
          await expect(chips).toHaveCount(6);
          for (const chip of await chips.all()) {
            const b = await chip.boundingBox();
            expect(b, 'a chip has no box').not.toBeNull();
            if (b === null) continue;
            expect(b.x + b.width, `${width} ${size}: a chip runs off her panel`).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
            expect(b.x, `${width} ${size}: a chip starts left of her panel`).toBeGreaterThanOrEqual(bar.x - 0.5);
          }
          await shot(page, `app-human-${size}-${width}`);
        }
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await restore(admin, made);
  }
});
