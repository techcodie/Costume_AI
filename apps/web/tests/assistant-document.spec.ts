/**
 * THE CHAT, SAVED AS A PDF — the corner's top-bar button (components/studio/AssistantDocument.tsx; sir's 19 December
 * call: a long answer kept).
 *
 * Signed out, on one of the About pages, with the assistant on:
 *   - the button waits for a first question;
 *   - the sheet holds every question asked, the answer quoted with its [1] and the note it came from, and the reply
 *     that found nothing in the admin's own words — counted, so a row moved or lost cannot pass;
 *   - Print / Save as PDF is the browser's own print, with the page named for the file;
 *   - on paper only the sheet shows, and Escape gives the page back with focus on the button.
 * window.print is stood in for: a headless browser has no printer, and the spec reads what the page was called
 * when it was asked to print.
 */
import { expect, test } from '@playwright/test';

import { addNote, assistantAdmin, publicConfig, restore, setSettings, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';

const PATH = '/about/innovations';
const NOTE = [uniqueWord(), uniqueWord()] as const;
const TITLE = `Document note ${NOTE[0]}`;
const SENTENCE = `${NOTE[0]} ${NOTE[1]} is the note the saved chat quotes`;
const QUESTION = `${NOTE[0]} ${NOTE[1]}`;
const ELSEWHERE = `${uniqueWord()} ${uniqueWord()}`;

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };
let bot = '';

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'assistant-document');
  await setSettings(admin, { onSite: true });
  const note = await addNote(admin, { title: TITLE, text: `${SENTENCE}.`, places: ['all'] });
  made.itemIds.push(note.id);
  bot = (await publicConfig(admin.request, PATH)).bot;
});

test.afterAll(async () => {
  if (admin !== null) await restore(admin, made);
});

test('the chat is saved as a sheet of the conversation, and only the sheet is printed', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __printed: string[] };
    w.__printed = [];
    window.print = () => { w.__printed.push(document.title); };
  });
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  const pageTitle = await page.title();
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  const save = corner.getByRole('button', { name: 'Save this chat as PDF' });
  await expect(save).toBeDisabled();

  const input = corner.getByTestId('ai-helper-input');
  for (const q of [QUESTION, ELSEWHERE]) {
    await input.pressSequentially(q);
    await expect(input).toHaveValue(q);
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(corner.getByTestId('assistant-asked').filter({ hasText: q })).toHaveCount(1);
  }
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(2);
  const other = corner.locator('[data-testid="assistant-reply"]:not([data-kind="answer"])');
  await expect(other).toHaveCount(1);
  const otherText = (await other.innerText()).trim();
  expect(otherText, 'the reply that found nothing said nothing').not.toBe('');

  await expect(save).toBeEnabled();
  await save.click();
  const sheet = page.getByTestId('assistant-doc');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('assistant-doc-print')).toBeFocused();
  await expect(sheet.getByRole('heading', { name: 'Conversation' })).toBeVisible();
  await expect(sheet).toContainText(bot);
  await expect(sheet.getByTestId('assistant-doc-page')).toContainText(PATH);
  await expect(sheet).toContainText('Answers are quoted from our library, with where each one comes from.');

  // Every row, counted: two questions, one answer, one reply that found nothing.
  const asked = sheet.getByTestId('assistant-doc-asked');
  await expect(asked).toHaveCount(2);
  await expect(asked.filter({ hasText: QUESTION })).toHaveCount(1);
  await expect(asked.filter({ hasText: ELSEWHERE })).toHaveCount(1);
  const answer = sheet.getByTestId('assistant-doc-answer');
  await expect(answer).toHaveCount(1);
  await expect(answer.locator('.asst-doc__quote')).toContainText(SENTENCE);
  await expect(answer.locator('.asst-doc__n')).toHaveText(['[1]']);
  await expect(answer.getByTestId('assistant-doc-sources')).toHaveText(`[1] ${TITLE}`);
  await expect(sheet.getByTestId('assistant-doc-said')).toHaveCount(1);
  await expect(sheet.getByTestId('assistant-doc-said')).toContainText(otherText);
  await expect(sheet.getByTestId('assistant-doc-unanswered')).toHaveCount(0);

  // The browser's own print, asked while the page is named for the file.
  // The day as the browser writes it, read in the browser: en-IN shortens September to "Sept", so no fixed pattern of
  // three-letter months is right all year.
  const day = await page.evaluate(() => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }));
  await sheet.getByTestId('assistant-doc-print').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: string[] }).__printed))
    .toEqual([`${bot} – conversation, ${day}`]);

  // On paper, the sheet and nothing else: not the page, not the corner, not the buttons.
  await page.emulateMedia({ media: 'print' });
  await expect(sheet.getByTestId('assistant-doc-sheet')).toBeVisible();
  await expect(page.getByTestId('ai-helper-root')).toBeHidden();
  await expect(sheet.getByTestId('assistant-doc-print')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // A click on the sheet's words keeps the keys inside it: Escape still closes it.
  await sheet.getByRole('heading', { name: 'Conversation' }).click();
  await expect(sheet).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(save).toBeFocused();
  await expect(page).toHaveTitle(pageTitle);
  // The conversation is where it was.
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(2);
});
