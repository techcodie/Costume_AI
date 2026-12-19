/**
 * THE CHAT CORNER FOR A STUDIO'S MEMBER, in a fresh org: the teacher's "Ask Costume AI" (Update 5, Prompt 10b; his
 * corner, 30 November 2026), which is sir's assistant while it is switched on AND its library has something to quote
 * (19 December 2026), and the app's helper over the guides otherwise — off, or on with an empty library, as a fresh
 * database starts. The switch and the library are the platform's, so each test sets what it needs as a platform admin
 * and puts it back (assistant-corner-helpers.ts).
 *
 * Switched off — the helper, as it was:
 *   - it opens on his greeting and his six questions;
 *   - "How do I use this page?" is answered from that page's guide, with "Take me there", under the line naming
 *     the model (the FAKE here: playwright.config pins it);
 *   - a question the guides do not cover is not answered: it offers email or a call instead, and the offer opens
 *     Prompt 7's form in the corner — the premise (no guide holds those words) is checked, not assumed;
 *   - "What is new in the app?" is answered;
 *   - the microphone asks what the browser heard (its recogniser stood in for);
 *   - Ask, the full-page version, has no corner of its own.
 *
 * Switched on, with a note in the library — sir's assistant (a visitor's view of it is assistant-chat.spec.ts):
 *   - the corner opens on the opening line and quick questions an admin set for the page, not his six chips, and
 *     no helper's answer, with its model's name, is drawn;
 *   - the microphone asks the assistant what the browser heard;
 *   - Ask still has no corner.
 *
 * His design draws no first-visit tip (his teaser is hidden in his own stylesheet), so there is none to assert,
 * and no switch for one in Account.
 */
import { expect, test, type Page } from '@playwright/test';

import { GUIDES, PAGES, WHATS_NEW } from '../../api/src/help/guides.generated';
import { navItem } from '../lib/nav';
import { addNote, addPage, assistantAdmin, restore, setSettings, uniqueWord } from './assistant-corner-helpers';
import { seedOrg, useSession } from './fixtures';

/** The browser's recogniser, stood in for: it hears "how do I use this page". */
async function fakeRecognition(page: Page): Promise<void> {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      interimResults = true;
      onresult: ((e: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start(): void {
        setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'how do I use this page' }]] }); this.onend?.(); }, 30);
      }
      stop(): void { this.onend?.(); }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
  });
}

test('switched off, the helper answers from the guides, and says when it cannot', async ({ page, context, browser }) => {
  const admin = await assistantAdmin(browser, 'helper-off-admin');
  try {
    await setSettings(admin, { onSite: false });
    const workspace = navItem('image-workspace');
    expect(workspace?.href).toBe('/image-workspace');
    const org = await seedOrg('helper');
    await useSession(context, org);
    await fakeRecognition(page);

    await page.goto('/image-workspace');
    await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'helper');

    // His corner: his greeting and his six questions.
    await page.getByTestId('ai-helper-toggle').click();
    const panel = page.getByTestId('ai-helper');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('ai-helper-hello')).toContainText('How can I help you today?');
    await expect(panel.getByTestId('ai-helper-chip')).toHaveText(['Pricing & credits', 'Image generation', 'Closet & looks', 'Team & storage', 'Find a tailor', 'Book a demo']);

    const turn = (asked: string) => panel.getByTestId('ask-turn').filter({ has: page.locator('.sv-me', { hasText: asked }) });
    const ask = async (q: string): Promise<void> => {
      await page.getByTestId('ai-helper-input').pressSequentially(q);
      await page.getByTestId('ai-helper-input').press('Enter');
    };

    // How do I use this page? — from this page's guide, with a way there and the model named.
    await ask('How do I use this page?');
    const here = turn('How do I use this page?');
    await expect(here.getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');
    await expect(here.getByTestId('ask-answer')).toContainText(GUIDES['image-workspace']?.purpose ?? 'missing guide');
    await expect(here.getByTestId('ask-go')).toHaveAttribute('href', '/image-workspace');
    await expect(here.getByTestId('ask-by')).toHaveText('Answered by the FAKE provider (no model ran) from the app’s guides');

    // A question the guides do not cover: no answer, and the team offered.
    const everything = JSON.stringify({ GUIDES, PAGES, WHATS_NEW }).toLowerCase();
    for (const w of ['hovercraft', 'charter']) expect(everything, `a guide mentions "${w}"`).not.toContain(w);
    await ask('Can I charter a hovercraft?');
    const absent = turn('Can I charter a hovercraft?');
    await expect(absent.getByTestId('ask-answer')).toHaveAttribute('data-covered', 'no');
    await expect(absent.getByTestId('ask-go')).toHaveCount(0);
    await expect(absent.getByTestId('ask-none')).toBeVisible();
    await absent.getByTestId('ask-offer-email').click();
    await expect(panel.getByTestId('ask-email-form')).toBeVisible();
    await expect(panel.getByTestId('ask-email-contact')).toHaveValue(`helper-${org.orgId}@e2e.test`);

    // What is new.
    await ask('What is new in the app?');
    await expect(turn('What is new in the app?').getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');

    // The microphone asks what was heard.
    await page.getByTestId('ai-helper-mic').click();
    await expect(turn('how do I use this page').getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');

    // Ask is the same conversation at full size, without a floating button of its own.
    await page.goto('/ask');
    await expect(page.getByTestId('ask')).toBeVisible();
    await expect(page.getByTestId('ai-helper-toggle')).toHaveCount(0);
  } finally {
    await restore(admin, { itemIds: [], pageIds: [] });
  }
});

test('switched on, a member’s corner is sir’s assistant: the page’s opening and quick questions, and the mic asks it', async ({ page, context, browser }) => {
  const admin = await assistantAdmin(browser, 'helper-on-admin');
  const made = { itemIds: [] as string[], pageIds: [] as string[] };
  try {
    await setSettings(admin, { onSite: true });
    // On is not enough: the corner is the assistant only while the library has something to quote.
    const note = await addNote(admin, { title: `Corner note ${uniqueWord()}`, text: `${uniqueWord()} ${uniqueWord()} is a note for the member's corner.`, places: ['all'] });
    made.itemIds.push(note.id);
    const opening = `You are in the Image workspace, ${uniqueWord()}. Ask me how a reference picture is used.`;
    const quick = ['How is a reference picture used?', 'Where do my pictures go?'];
    const set = await addPage(admin, { name: 'Image workspace', match: '/image-workspace', menuId: null, opening, quick });
    made.pageIds.push(set.id);
    const org = await seedOrg('helper-assistant');
    await useSession(context, org);
    await fakeRecognition(page);

    await page.goto('/image-workspace');
    await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
    await page.getByTestId('ai-helper-toggle').click();
    const panel = page.getByTestId('ai-helper');
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('assistant-opening')).toHaveAttribute('data-page', set.id);
    await expect(panel.getByTestId('assistant-opening')).toHaveText(opening);
    await expect(panel.getByTestId('assistant-quick')).toHaveText(quick);
    await expect(panel.getByTestId('ai-helper-chip')).toHaveCount(0);

    // The microphone asks the assistant: what was heard is the question, and the reply is the assistant's.
    await page.getByTestId('ai-helper-mic').click();
    await expect(panel.getByTestId('assistant-asked')).toHaveText(['how do I use this page']);
    await expect(panel.getByTestId('assistant-reply')).toHaveCount(1);
    await expect(panel.getByTestId('ask-turn')).toHaveCount(0);
    await expect(panel.getByTestId('ask-by')).toHaveCount(0);

    await page.goto('/ask');
    await expect(page.getByTestId('ask')).toBeVisible();
    await expect(page.getByTestId('ai-helper-toggle')).toHaveCount(0);
  } finally {
    await restore(admin, made);
  }
});
