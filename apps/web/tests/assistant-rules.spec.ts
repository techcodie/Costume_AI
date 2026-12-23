/**
 * WHO SEES WHAT, MENU LINKS, ANSWER OPTIONS AND THE RULES PAGE (0247; the client's assistant v2, tabs 01 and 09–11),
 * end to end, where each person meets them:
 *   - an item marked "Staff only" is answered for staff in the admin's Chatbot tab and left out for a visitor and a
 *     member there; a "Signed-in members" item is answered in the corner for a signed-in member and never for a
 *     signed-out visitor; neither reaches a visitor of another website in its embed, which also carries the rules link;
 *   - two menus linked in Menu links: a question that suggests one also suggests the other in "You could also visit";
 *   - switching an answer option off changes the next reply: menu links off drops the linked menu, menu suggestions
 *     off drops "You could also visit" altogether;
 *   - "How this chat works" opens the rules, as visitors read them, at a phone's width.
 *
 * The assistant's library, menus and options are the platform's, shared by every spec: everything this adds is
 * removed and every option put back, whatever happens. Every word asked about is this run's own (uniqueWord), and
 * every row is found by the id the server gave it.
 */
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';

import type {
  AssistantItem, AssistantMenu, AssistantNoteInput, AssistantOptions, AssistantVisibility, AssistantWebsiteKeyed,
} from '../lib/assistant-contract';
import { addNote, adminState, assistantAdmin, restore, setSettings, setWriting, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { seedOrg, useSession } from './fixtures';

const STATE = '/api/admin/cms/assistant';
/** One of the About pages: open to anybody, and drawn in the frame that carries the corner. */
const PATH = '/about/innovations';

async function openCorner(page: Page): Promise<Locator> {
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  await expect(corner).toBeVisible();
  return corner;
}

/** Asks, and waits for the reply to that question: the `n`th reply in this chat, counted from one. */
async function ask(chat: Locator, question: string, n: number): Promise<Locator> {
  const input = chat.getByTestId('ai-helper-input');
  await input.pressSequentially(question);
  await expect(input).toHaveValue(question);
  await input.press('Enter');
  await expect(input).toHaveValue('');
  const replies = chat.getByTestId('assistant-reply');
  await expect(replies).toHaveCount(n);
  return replies.nth(n - 1);
}

async function adminPage(admin: AssistantAdmin, tab: string): Promise<Page> {
  const page = await admin.ctx.newPage();
  await page.goto(`/admin/assistant?tab=${tab}`);
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId(`cms-as-view-${tab}`)).toBeVisible();
  return page;
}

async function homeOptions(request: APIRequestContext): Promise<AssistantOptions> {
  const rules = (await adminState(request)).rules;
  expect(rules, 'the admin state carries no rules').toBeDefined();
  if (rules === undefined) throw new Error('unreachable');
  return rules.options;
}

async function putOptions(request: APIRequestContext, options: AssistantOptions): Promise<void> {
  const r = await request.put(`${STATE}/options`, { data: { options } });
  expect(r.status(), `the answer options: ${await r.text()}`).toBe(200);
}

async function addMenu(request: APIRequestContext, path: string, keywords: string, href: string): Promise<AssistantMenu> {
  const r = await request.post(`${STATE}/menus`, { data: { path, keywords, href } });
  expect(r.status(), `adding a menu: ${await r.text()}`).toBe(201);
  return await r.json() as AssistantMenu;
}

/** A signed-in person who is not staff: an ordinary member, in a browser of their own. */
async function memberPage(browser: Browser): Promise<Page> {
  const org = await seedOrg('assistant-rules-member');
  const ctx = await browser.newContext();
  await useSession(ctx, org);
  return ctx.newPage();
}

test('a staff-only item is answered for staff in the Chatbot tab and a members item for a signed-in member, and neither for a visitor', async ({ browser }) => {
  test.setTimeout(180_000);
  const admin = await assistantAdmin(browser, 'assistant-rules-who');
  const made = { itemIds: [] as string[], pageIds: [] as string[] };
  const staffWord = uniqueWord();
  const memberWord = uniqueWord();
  const staffTitle = `Rota ${staffWord}`;
  const memberTitle = `Fitting hours ${memberWord}`;
  const staffSentence = `The ${staffWord} rota is pinned behind the wardrobe door.`;
  const memberSentence = `The ${memberWord} fitting room opens at nine for members.`;
  try {
    await setSettings(admin, { onSite: true });
    const add = async (title: string, text: string, visibility: AssistantVisibility): Promise<AssistantItem> => {
      const item = await addNote(admin, { title, text, places: ['all'], visibility });
      made.itemIds.push(item.id);
      return item;
    };
    const staffItem = await add(staffTitle, staffSentence, 'staff');
    const memberItem = await add(memberTitle, memberSentence, 'members');
    const listed = (await adminState(admin.request)).items;
    expect(listed.find((i) => i.id === staffItem.id)?.visibility).toBe('staff');
    expect(listed.find((i) => i.id === memberItem.id)?.visibility).toBe('members');

    // ── /admin ▸ Assistant ▸ Chatbot, Customer is: Staff (internal) — the staff item is quoted, with its source ──────
    const page = await adminPage(admin, 'chat');
    const chat = page.getByTestId('cms-as-view-chat');
    const msgs = chat.getByTestId('cms-as-msgs');
    const trace = chat.getByTestId('cms-as-trace');
    const question = `What does the ${staffWord} rota say?`;
    const askHere = async (): Promise<void> => {
      const box = chat.getByLabel('Your question');
      await box.pressSequentially(question);
      await expect(box).toHaveValue(question);
      await chat.getByTestId('cms-as-send').click();
      await expect(trace.getByTestId('cms-as-trace-body')).toBeVisible();
    };
    await chat.getByTestId('cms-as-customer').selectOption('staff');
    await askHere();
    await expect(msgs.getByTestId('cms-as-answer').filter({ has: page.locator(`[data-source-item="${staffItem.id}"]`) })).toHaveCount(1);
    await expect(msgs.getByTestId('cms-as-passage').filter({ hasText: staffSentence })).toHaveCount(1);
    await expect(trace.getByTestId('cms-as-trace-who')).toContainText('staff');

    // ── The same question as a visitor, then as a member: the item is left out before the search, and the trace says so
    for (const [who, said] of [['visitor', 'a visitor'], ['member', 'a signed-in member']] as const) {
      await chat.getByTestId('cms-as-customer').selectOption(who);
      await expect(trace.getByTestId('cms-as-trace-body')).toHaveCount(0);
      await askHere();
      await expect(trace.getByTestId('cms-as-trace-who')).toContainText(said);
      await expect(trace.getByTestId('cms-as-trace-who')).toHaveAttribute('data-hidden', /^[1-9]\d*$/);
      await expect(trace.getByTestId('cms-as-trace-who')).toContainText('left out before the search');
      await expect(msgs.locator(`[data-source-item="${staffItem.id}"]`)).toHaveCount(0);
      await expect(msgs).not.toContainText(staffSentence);
    }

    // ── The corner, signed in as an ordinary member: the members item is answered, the staff item is not ───────────
    const member = await memberPage(browser);
    try {
      const corner = await openCorner(member);
      const forMember = await ask(corner, `When does the ${memberWord} fitting room open?`, 1);
      await expect(forMember).toHaveAttribute('data-kind', 'answer');
      await expect(forMember.getByTestId('assistant-passage').filter({ hasText: memberSentence })).toHaveCount(1);
      await expect(forMember.getByTestId('assistant-source').filter({ hasText: memberTitle })).toHaveCount(1);
      const staffForMember = await ask(corner, question, 2);
      await expect(staffForMember.getByTestId('assistant-source').filter({ hasText: staffTitle })).toHaveCount(0);
      await expect(corner).not.toContainText(staffSentence);
    } finally {
      await member.context().close();
    }

    // ── The corner, signed out: neither item, whatever is asked ──────────────────────────────────────────────────
    const visitorCtx = await browser.newContext();
    try {
      const visitor = await visitorCtx.newPage();
      expect(await visitorCtx.cookies(), 'this visitor is meant to be signed out').toEqual([]);
      const corner = await openCorner(visitor);
      const one = await ask(corner, `When does the ${memberWord} fitting room open?`, 1);
      const two = await ask(corner, question, 2);
      for (const reply of [one, two]) {
        await expect(reply.getByTestId('assistant-source').filter({ hasText: memberTitle })).toHaveCount(0);
        await expect(reply.getByTestId('assistant-source').filter({ hasText: staffTitle })).toHaveCount(0);
      }
      await expect(corner).not.toContainText(memberSentence);
      await expect(corner).not.toContainText(staffSentence);
    } finally {
      await visitorCtx.close();
    }
  } finally {
    await restore(admin, made);
  }
});

test('another website never uses its staff-only item for a visitor in its embed, and its rules link opens there', async ({ browser }) => {
  test.setTimeout(180_000);
  const admin = await assistantAdmin(browser, 'assistant-rules-embed');
  const word = uniqueWord();
  const staffWord = uniqueWord();
  const name = `Rules shop ${word.slice(2, 8)}`;
  const publicSentence = `The ${word} trail shoes dry in an hour.`;
  const staffSentence = `The ${staffWord} supplier discount is forty percent.`;
  const shopItems: string[] = [];
  let websiteId = '';
  try {
    const r = await admin.request.post(`${STATE}/websites`, { data: { name, address: 'http://127.0.0.1:9/', origins: [] } });
    expect(r.status(), `adding a website: ${await r.text()}`).toBe(201);
    const made = await r.json() as AssistantWebsiteKeyed;
    websiteId = made.website.id;
    const siteId = made.website.publicId;
    await setWriting(admin, false, websiteId);
    const project = (await admin.request.get(`${STATE}?website=${websiteId}`).then(async (x) => await x.json() as { projects: { id: string }[] })).projects[0];
    expect(project, 'the website has no project of its own').toBeDefined();
    for (const [title, text, visibility] of [[`Trail ${word}`, publicSentence, 'everyone'], [`Discount ${staffWord}`, staffSentence, 'staff']] as const) {
      const added = await admin.request.post(`${STATE}/items?website=${websiteId}`, {
        data: { projectId: project?.id ?? '', title, text, places: ['all'], visibility } satisfies AssistantNoteInput,
      });
      expect(added.ok(), `adding a note to the website: ${await added.text()}`).toBe(true);
      const item = await added.json() as AssistantItem;
      expect(item.status).toBe('indexed');
      shopItems.push(item.id);
    }
    const published = await admin.request.post(`${STATE}/websites/${websiteId}/publish`);
    expect(published.status(), `publishing the website: ${await published.text()}`).toBe(201);

    // In its Chatbot tab, who the customer is cannot be chosen: every visitor of another website is a visitor.
    const page = await adminPage(admin, 'chat');
    await page.getByTestId('cms-as-website').selectOption({ label: name });
    await expect(page.getByTestId('cms-as-customer-fixed')).toHaveText('A visitor');
    await expect(page.getByTestId('cms-as-customer')).toHaveCount(0);

    // ── The embed, signed out ───────────────────────────────────────────────────────────────────────────────────
    const visitorCtx = await browser.newContext();
    try {
      const visitor = await visitorCtx.newPage();
      await visitor.goto(`/embed/${siteId}?path=/`);
      const corner = visitor.getByTestId('embed-corner');
      await expect(corner).toBeVisible();
      await expect(corner.getByTestId('assistant-name')).toHaveText(`${name} assistant`);
      const staffReply = await ask(corner, `What is the ${staffWord} supplier discount?`, 1);
      await expect(staffReply.getByTestId('assistant-source').filter({ hasText: `Discount ${staffWord}` })).toHaveCount(0);
      await expect(corner).not.toContainText(staffSentence);
      const publicReply = await ask(corner, `How fast do the ${word} trail shoes dry?`, 2);
      await expect(publicReply).toHaveAttribute('data-kind', 'answer');
      await expect(publicReply.getByTestId('assistant-passage').filter({ hasText: publicSentence })).toHaveCount(1);

      // Its rules, as its visitors read them.
      await corner.getByTestId('assistant-rules-link').click();
      const rules = corner.getByTestId('assistant-rules');
      await expect(rules).toBeVisible();
      await expect(rules.getByTestId('assistant-rules-steps')).toContainText('Opens the chat.');
      await expect(rules.locator('[data-fact="who"]')).toHaveCount(1);
      await rules.getByTestId('assistant-rules-close').click();
      await expect(rules).toHaveCount(0);
      await expect(corner.getByTestId('ai-helper-input')).toBeVisible();
    } finally {
      await visitorCtx.close();
    }
  } finally {
    const problems: string[] = [];
    for (const id of shopItems) {
      const d = await admin.request.delete(`${STATE}/items/${id}`).catch(() => null);
      if (d === null || !d.ok()) problems.push(`item ${id}`);
    }
    if (websiteId !== '') {
      const d = await admin.request.delete(`${STATE}/websites/${websiteId}`).catch(() => null);
      if (d === null || !d.ok()) problems.push('the website');
    }
    await restore(admin, { itemIds: [], pageIds: [] });
    expect(problems, 'what the spec added could not all be removed').toEqual([]);
  }
});

test('a menu link puts the linked menu in "You could also visit", and switching options off changes the reply', async ({ browser }) => {
  test.setTimeout(180_000);
  const admin = await assistantAdmin(browser, 'assistant-rules-links');
  const made = { itemIds: [] as string[], pageIds: [] as string[] };
  const menuIds: string[] = [];
  const optionsBefore = await homeOptions(admin.request);
  const wordA = uniqueWord();
  const wordB = uniqueWord();
  const pathA = `Help › Fitting ${wordA}`;
  const pathB = `Help › Rooms ${wordB}`;
  const sentence = `The ${wordA} fitting takes forty minutes with the tailor.`;
  const question = `How long is the ${wordA} fitting?`;
  try {
    await setSettings(admin, { onSite: true });
    await putOptions(admin.request, { ...optionsBefore, menuSuggestions: true, menuLinks: true });
    const a = await addMenu(admin.request, pathA, wordA, '/about/innovations');
    menuIds.push(a.id);
    const b = await addMenu(admin.request, pathB, wordB, '/about/team');
    menuIds.push(b.id);
    made.itemIds.push((await addNote(admin, { title: `Fitting ${wordA}`, text: sentence, places: [a.id] })).id);

    // ── /admin ▸ Assistant ▸ Menu links: link the two, and test a question ───────────────────────────────────────
    const page = await adminPage(admin, 'links');
    const view = page.getByTestId('cms-as-view-links');
    await view.locator('[data-link-field="a"]').first().selectOption(a.id);
    await view.locator('[data-link-field="b"]').first().selectOption(b.id);
    const linkName = 'Fittings and rooms';
    await view.locator('[data-link-field="name"]').first().pressSequentially(linkName);
    await expect(view.locator('[data-link-field="name"]').first()).toHaveValue(linkName);
    await view.getByTestId('cms-as-link-add').click();
    const rules = async (): Promise<{ links: { id: string; a: string; b: string }[] }> => {
      const r = (await adminState(admin.request)).rules;
      return r ?? { links: [] };
    };
    await expect.poll(async () => (await rules()).links.filter((l) => l.a === a.id && l.b === b.id).length).toBe(1);
    const link = (await rules()).links.find((l) => l.a === a.id && l.b === b.id);
    await expect(view.locator(`[data-testid="cms-as-link"][data-link="${link?.id ?? ''}"]`).getByTestId('cms-as-link-name')).toHaveText(linkName);
    const testBox = view.getByTestId('cms-as-link-question');
    await testBox.pressSequentially(question);
    await expect(testBox).toHaveValue(question);
    await view.getByTestId('cms-as-link-run').click();
    await expect(view.getByTestId('cms-as-link-answering')).toContainText(pathA);
    await expect(view.getByTestId('cms-as-link-added')).toContainText(pathB);

    // ── The corner, signed out: the menu the answer suggests, and the one linked to it ───────────────────────────
    const visitorCtx = await browser.newContext();
    try {
      const visitor = await visitorCtx.newPage();
      const corner = await openCorner(visitor);
      const first = await ask(corner, question, 1);
      await expect(first).toHaveAttribute('data-kind', 'answer');
      await expect(first.getByTestId('assistant-passage').filter({ hasText: sentence })).toHaveCount(1);
      const visit = first.getByTestId('assistant-visit');
      await expect(visit.getByTestId('assistant-visit-link').filter({ hasText: pathA })).toHaveCount(1);
      await expect(visit.getByTestId('assistant-visit-link').filter({ hasText: pathB })).toHaveCount(1);

      // ── Answer options: menu links off. The same question still suggests A, and no longer B ───────────────────
      const options = await adminPage(admin, 'rag');
      const ragView = options.getByTestId('cms-as-view-rag');
      const flip = async (key: string): Promise<void> => {
        const sw = ragView.getByTestId(`cms-as-option-${key}`);
        await expect(sw).toHaveAttribute('data-on', 'yes');
        await sw.locator('label').click();
        await expect(sw).toHaveAttribute('data-on', 'no');
        await ragView.getByTestId('cms-as-options-save').click();
        await expect(ragView.getByTestId('cms-as-options-save')).toBeDisabled();
      };
      await flip('menuLinks');
      await expect.poll(async () => (await homeOptions(admin.request)).menuLinks).toBe(false);
      const second = await ask(corner, question, 2);
      await expect(second).toHaveAttribute('data-kind', 'answer');
      await expect(second.getByTestId('assistant-visit').getByTestId('assistant-visit-link').filter({ hasText: pathA })).toHaveCount(1);
      await expect(second.getByTestId('assistant-visit-link').filter({ hasText: pathB })).toHaveCount(0);

      // ── Menu suggestions off: no "You could also visit" at all ──────────────────────────────────────────────────
      await flip('menuSuggestions');
      await expect.poll(async () => (await homeOptions(admin.request)).menuSuggestions).toBe(false);
      const third = await ask(corner, question, 3);
      await expect(third).toHaveAttribute('data-kind', 'answer');
      await expect(third.getByTestId('assistant-passage').filter({ hasText: sentence })).toHaveCount(1);
      await expect(third.getByTestId('assistant-visit')).toHaveCount(0);
    } finally {
      await visitorCtx.close();
    }
  } finally {
    const problems: string[] = [];
    const o = await admin.request.put(`${STATE}/options`, { data: { options: optionsBefore } }).catch(() => null);
    if (o === null || !o.ok()) problems.push('the answer options');
    for (const id of menuIds) {
      const d = await admin.request.delete(`${STATE}/menus/${id}`).catch(() => null);
      if (d === null || !d.ok()) problems.push(`menu ${id}`);
    }
    await restore(admin, made);
    expect(problems, 'what the spec changed could not all be put back').toEqual([]);
  }
});

test('"How this chat works" opens the rules, as visitors read them, on a phone', async ({ browser }) => {
  test.setTimeout(120_000);
  const admin = await assistantAdmin(browser, 'assistant-rules-page');
  const made = { itemIds: [] as string[], pageIds: [] as string[] };
  try {
    await setSettings(admin, { onSite: true });
    const word = uniqueWord();
    made.itemIds.push((await addNote(admin, { title: `Phone ${word}`, text: `The ${word} note keeps the corner in assistant mode.`, places: ['all'] })).id);
    const expected = await admin.request.get(`/api/assistant/rules?path=${encodeURIComponent(PATH)}`);
    expect(expected.status(), `the rules page: ${await expected.text()}`).toBe(200);

    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const phone = await ctx.newPage();
      const corner = await openCorner(phone);
      const link = corner.getByTestId('assistant-rules-link');
      await expect(link).toHaveText('How this chat works');
      await link.click();
      const rules = corner.getByTestId('assistant-rules');
      await expect(rules).toBeVisible();
      await expect(rules.getByTestId('assistant-rules-steps')).toContainText('Opens the chat.');
      await expect(rules.locator('[data-fact="answers"]')).toHaveCount(1);
      await expect(rules.locator('[data-fact="who"]')).toHaveCount(1);
      // It fits the phone: nothing of it runs off the right edge.
      const box = await rules.boundingBox();
      expect(box, 'the rules drew no box').not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 1000)).toBeLessThanOrEqual(390);
      await rules.getByTestId('assistant-rules-close').click();
      await expect(rules).toHaveCount(0);
      await expect(corner.getByTestId('ai-helper-input')).toBeVisible();
    } finally {
      await ctx.close();
    }
  } finally {
    await restore(admin, made);
  }
});
