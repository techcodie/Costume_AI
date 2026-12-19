/**
 * SIR'S ASSISTANT, THE ADMIN SIDE (components/cms/assistant/, design/uploads/assistant-v1-19-dec.html), walked as
 * he would walk it: /admin ▸ Site ▸ Assistant; two menus in Menus and links; two lanes in Settings, each reading
 * one of them; a note in Add data placed on one menu; then Chatbot, where the lane that reads that menu quotes the
 * note with its source and a trace, and the lane that does not never quotes it; then Bot messages, where an edit
 * shows in the preview as it is typed and is kept by Save.
 *
 * The assistant's settings and library are the platform's, shared by every test: everything this adds is removed,
 * and the message it edits is put back, whatever happens. Every name it adds carries this run's tag, and every
 * row is found by the id the server gave it.
 *
 * Every field asserted on is typed with more than one character, so a field that loses focus after a keystroke
 * cannot pass.
 */
import { expect, test, type Page } from '@playwright/test';

import type { AssistantAdminState, AssistantMessages, AssistantSettings } from '../lib/assistant-contract';
import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const STATE = '/api/admin/cms/assistant';

/** Letters only: the bot's words are runs of letters, so a digit would split this run's word in two. */
function letters(n: number): string {
  let out = '';
  for (let i = 0; i < n; i += 1) out += String.fromCharCode(97 + Math.floor(Math.random() * 26));
  return out;
}

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${org.userId}::uuid`; });
  return org;
}

async function state(page: Page): Promise<AssistantAdminState> {
  const r = await page.request.get(STATE);
  expect(r.status(), `GET ${STATE}`).toBe(200);
  return (await r.json()) as AssistantAdminState;
}

/** The id the server gave a row this test added, waited for rather than read once. */
async function idOf(page: Page, find: (s: AssistantAdminState) => string | undefined): Promise<string> {
  let id = '';
  await expect.poll(async () => { id = find(await state(page)) ?? ''; return id; }, { timeout: 15_000 }).not.toBe('');
  return id;
}

async function tab(page: Page, k: string): Promise<void> {
  await page.getByTestId('cms-assistant').locator(`[data-tab="${k}"]`).click();
  await expect(page.getByTestId(`cms-as-view-${k}`)).toBeVisible();
}

test('sir adds a note on one menu; the lane that reads it quotes it with its source, the lane that does not never does', async ({ page, context }) => {
  test.setTimeout(150_000);
  const a = await admin('cms-assistant');
  await useSession(context, a);
  const tag = letters(6);
  const word = `zq${tag}x`;
  const alphaPath = `Spec ${tag} › Alpha`;
  const betaPath = `Spec ${tag} › Beta`;
  const laneA = `Spec lane A ${tag}`;
  const laneB = `Spec lane B ${tag}`;
  const title = `Cape note ${tag}`;
  const sentence = `The ${word} cape is cut from velvet and lined with silk.`;
  const question = `What is the ${word} cape made of?`;
  const added: { menus: string[]; lanes: string[]; items: string[] } = { menus: [], lanes: [], items: [] };
  let before: { settings: AssistantSettings; messages: AssistantMessages } | null = null;

  try {
    // ── /admin ▸ Site ▸ Assistant ──────────────────────────────────────────────
    await page.goto('/admin');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const original = await state(page);
    before = { settings: original.settings, messages: original.messages };
    await page.locator('[data-grp="Site"]').click();
    await page.locator('[data-nav="assistant"]').click();
    await expect(page).toHaveURL(/\/admin\/assistant/);
    await expect(page.getByTestId('cms-title')).toHaveText('Assistant');
    await expect(page.getByTestId('cms-assistant')).toBeVisible();

    // ── 03 Menus and links: two menus, the first typed with ">" as a keyboard has it ──
    await tab(page, 'menus');
    const newMenu = page.getByTestId('cms-as-menu-new');
    const addMenu = async (path: string, keywords: string, href: string): Promise<string> => {
      await newMenu.getByLabel('New menu path').pressSequentially(path);
      await newMenu.getByLabel('New menu keywords').pressSequentially(keywords);
      await newMenu.getByLabel('New menu link').pressSequentially(href);
      await expect(newMenu.getByLabel('New menu path')).toHaveValue(path);
      await page.getByTestId('cms-as-menu-add').click();
      await expect(newMenu.getByLabel('New menu path')).toHaveValue('');
      return idOf(page, (s) => s.menus.find((m) => m.path === path.replace(' > ', ' › '))?.id);
    };
    const alpha = await addMenu(`Spec ${tag} > Alpha`, 'velvet', `/spec-${tag}/alpha`);
    added.menus.push(alpha);
    const beta = await addMenu(betaPath, 'lining', `/spec-${tag}/beta`);
    added.menus.push(beta);
    const alphaRow = page.locator(`[data-testid="cms-as-menu"][data-menu="${alpha}"]`);
    await expect(alphaRow.getByLabel('Menu path')).toHaveValue(alphaPath);

    // Editing a row keeps its focus across keystrokes and saves on its own.
    const kw = alphaRow.getByLabel('Keywords');
    await kw.click();
    await kw.press('End');
    await kw.pressSequentially(` cape ${word}`);
    await expect(kw).toHaveValue(`velvet cape ${word}`);
    await expect(alphaRow.getByTestId('cms-as-unsaved')).toBeVisible();
    await alphaRow.getByTestId('cms-as-menu-save').click();
    await expect(alphaRow.getByTestId('cms-as-unsaved')).toHaveCount(0);
    await expect.poll(async () => (await state(page)).menus.find((m) => m.id === alpha)?.keywords ?? null).toBe(`velvet cape ${word}`);

    // ── 06 Settings: lane A reads Alpha, lane B reads Beta ──────────────────────
    await tab(page, 'set');
    const addLane = async (name: string, menuId: string): Promise<string> => {
      await page.getByTestId('cms-as-lane-add').click();
      const dialog = page.getByTestId('cms-as-lane-new');
      await expect(dialog).toBeVisible();
      await dialog.getByLabel('Lane name').pressSequentially(name);
      await expect(dialog.getByLabel('Lane name')).toHaveValue(name);
      await dialog.locator(`[data-lane-menu="${menuId}"]`).check();
      await dialog.getByTestId('cms-as-lane-new-save').click();
      await expect(dialog).toHaveCount(0);
      return idOf(page, (s) => s.lanes.find((l) => l.name === name)?.id);
    };
    const la = await addLane(laneA, alpha);
    added.lanes.push(la);
    const lb = await addLane(laneB, beta);
    added.lanes.push(lb);
    const lanesNow = await state(page);
    expect(lanesNow.lanes.find((l) => l.id === la)).toMatchObject({ everything: false, menuIds: [alpha] });
    expect(lanesNow.lanes.find((l) => l.id === lb)).toMatchObject({ everything: false, menuIds: [beta] });
    await expect(page.locator(`[data-testid="cms-as-lane"][data-lane="${la}"]`).getByLabel('Lane name')).toHaveValue(laneA);

    // ── 02 Add data: a note, placed on Alpha only ──────────────────────────────
    await tab(page, 'add');
    const view = page.getByTestId('cms-as-view-add');
    await view.getByTestId('cms-as-tree').locator(`[data-place="${alpha}"]`).check();
    await expect(view.getByTestId('cms-as-psum')).toHaveText('1 place selected');
    await view.getByLabel('Title').pressSequentially(title);
    await view.getByLabel('Note text').pressSequentially(sentence);
    await expect(view.getByLabel('Title')).toHaveValue(title);
    await expect(view.getByLabel('Note text')).toHaveValue(sentence);
    await expect(view.getByTestId('cms-as-note-count')).toHaveText(`${sentence.length} / 20,000`);
    await view.getByTestId('cms-as-note-add').click();
    await expect(view.getByLabel('Note text')).toHaveValue('');
    const note = await idOf(page, (s) => s.items.find((it) => it.title === title)?.id);
    added.items.push(note);
    const item = view.locator(`[data-testid="cms-as-item"][data-item="${note}"]`);
    await expect(item).toBeVisible();
    await expect(item).toContainText('Searchable');
    await expect(item).toContainText(alphaPath);
    await expect(item).not.toContainText(betaPath);
    const stored = (await state(page)).items.find((it) => it.id === note);
    expect(stored).toMatchObject({ kind: 'note', places: [alpha], status: 'indexed', source: null });
    // With a searched item listed, the line saying members still see the help guide is gone. (Whether it showed before
    // depends on what other specs hold in the platform's library at that moment, so only its going is asserted here;
    // the rule itself is unit/cms-assistant.test.ts.)
    await expect(view.getByTestId('cms-as-unstocked')).toHaveCount(0);

    // Its detail is the text the bot can quote.
    await item.getByTestId('cms-as-item-view').click();
    const drawer = page.getByTestId('cms-as-item-drawer');
    await expect(drawer.getByTestId('cms-as-item-text')).toHaveText(sentence);
    await drawer.getByRole('button', { name: 'Close' }).click();
    await expect(drawer).toHaveCount(0);

    // ── 01 Chatbot, lane A: the note is quoted, with its source and a trace ─────
    await tab(page, 'chat');
    const chat = page.getByTestId('cms-as-view-chat');
    const msgs = chat.getByTestId('cms-as-msgs');
    const trace = chat.getByTestId('cms-as-trace');
    await chat.locator(`[data-lane="${la}"]`).click();
    await expect(chat.locator(`[data-lane="${la}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(msgs.locator('[data-line="sys"]').filter({ hasText: `Lane: ${laneA} · reads ${alphaPath}` })).toHaveCount(1);
    const ask = chat.getByLabel('Your question');
    await ask.pressSequentially(question);
    await expect(ask).toHaveValue(question);
    await chat.getByTestId('cms-as-send').click();

    const quoted = msgs.getByTestId('cms-as-answer').filter({ has: page.locator(`[data-source-item="${note}"]`) });
    await expect(quoted).toHaveCount(1);
    await expect(quoted.getByTestId('cms-as-passage').filter({ hasText: sentence })).toHaveCount(1);
    await expect(quoted.locator(`[data-source-item="${note}"]`)).toContainText(title);
    await expect(trace.getByTestId('cms-as-trace-body')).toHaveAttribute('data-kind', 'answer');
    await expect(trace.getByTestId('cms-as-trace-words')).toContainText(word);
    const used = trace.locator(`[data-testid="cms-as-trace-used"][data-item="${note}"]`);
    await expect(used).toHaveCount(1);
    await expect(used).toContainText(title);
    await expect(used).toContainText(alphaPath);
    await expect(used).toContainText(word);
    await expect(used.getByTestId('cms-as-trace-score')).toHaveText(/^\d+(\.\d)?$/);

    // ── lane B does not read Alpha: the same question never quotes the note ─────
    await chat.locator(`[data-lane="${lb}"]`).click();
    await expect(chat.locator(`[data-lane="${lb}"]`)).toHaveAttribute('aria-pressed', 'true');
    await chat.getByTestId('cms-as-newchat').click();
    await expect(msgs.getByTestId('cms-as-answer')).toHaveCount(0);
    await expect(trace.getByTestId('cms-as-trace-body')).toHaveCount(0);
    await ask.pressSequentially(question);
    await expect(ask).toHaveValue(question);
    await chat.getByTestId('cms-as-send').click();
    // The trace answers for this question before anything about it is asserted absent.
    await expect(trace.getByTestId('cms-as-trace-words')).toContainText(word);
    await expect(trace.getByTestId('cms-as-trace-body')).toContainText(laneB);
    await expect(msgs.locator(`[data-source-item="${note}"]`)).toHaveCount(0);
    await expect(trace.locator(`[data-testid="cms-as-trace-used"][data-item="${note}"]`)).toHaveCount(0);
    await expect(msgs.locator('[data-line="user"]').filter({ hasText: question })).toHaveCount(1);

    // ── 05 Bot messages: the preview follows the typing, and Save keeps it ──────
    await tab(page, 'msgs');
    const msgView = page.getByTestId('cms-as-view-msgs');
    const fileOk = msgView.getByLabel('File accepted');
    await fileOk.focus();
    await expect(msgView.getByTestId('cms-as-preview-label')).toHaveText('File accepted');
    await fileOk.fill('');
    const line = `Thanks, {bot} has your file ${tag}.`;
    await fileOk.pressSequentially(line);
    await expect(fileOk).toHaveValue(line);
    await expect(msgView.getByTestId('cms-as-preview')).toHaveText(`Thanks, ${original.settings.bot} has your file ${tag}.`);
    await expect(msgView.getByTestId('cms-as-unsaved')).toBeVisible();
    await msgView.getByTestId('cms-as-messages-save').click();
    await expect(msgView.getByTestId('cms-as-unsaved')).toHaveCount(0);
    await expect.poll(async () => (await state(page)).messages.fileOk).toBe(line);
    // Nothing else moved with it.
    const after = await state(page);
    expect({ ...after.messages, fileOk: original.messages.fileOk }).toEqual(original.messages);
    expect(after.settings).toEqual(original.settings);
  } finally {
    for (const id of added.items) await page.request.delete(`${STATE}/items/${id}`);
    for (const id of added.lanes) await page.request.delete(`${STATE}/lanes/${id}`);
    for (const id of added.menus) await page.request.delete(`${STATE}/menus/${id}`);
    if (before !== null) await page.request.put(`${STATE}/settings`, { data: before });
  }
});
