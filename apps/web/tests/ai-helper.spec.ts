/**
 * THE FLOATING COSTUME AI HELPER (Update 5, Prompt 10b), in a fresh org.
 *
 * What is asserted:
 *   - it says which page you are on, greets you, and answers "How do I use
 *     this page?" from that page's guide, with "Take me there", under the line
 *     naming the model (the FAKE here: playwright.config pins it);
 *   - a question the guides do not cover is not answered: it offers email or a
 *     call instead, and the offer opens Prompt 7's form in the panel — the
 *     premise (no guide holds those words) is checked, not assumed;
 *   - "What is new in the app?" is answered;
 *   - the microphone asks what the browser heard (its recogniser stood in for);
 *   - the tip shows the first time a section is opened, and never twice: not
 *     after a reload, though another section gets its own;
 *   - turned off in the panel, tips stay off after a reload, and /account
 *     shows and changes the same switch;
 *   - Ask, the full-page version, has no floating button of its own.
 */
import { expect, test, type Page } from '@playwright/test';

import { GUIDES, PAGES, WHATS_NEW } from '../../api/src/help/guides.generated';
import { navItem } from '../lib/nav';
import { seedOrg, useSession } from './fixtures';

/** What the server has kept as seen, read the way the page reads it. */
async function seenOnServer(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const r = await fetch('/api/me/preferences/ask.seen', { cache: 'no-store' });
    const body = await r.json() as { value?: unknown };
    return Array.isArray(body.value) ? body.value as string[] : [];
  });
}

test('the helper answers from the guides, says when it cannot, and nudges once per section', async ({ page, context }) => {
  const workspace = navItem('image-workspace');
  expect(workspace?.href).toBe('/image-workspace');
  const org = await seedOrg('helper');
  await useSession(context, org);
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

  // The first visit to a section: one tip, for that section.
  await page.goto('/image-workspace');
  const root = page.getByTestId('ai-helper-root');
  await expect(root).toHaveAttribute('data-nudge', 'shown');
  await expect(page.getByTestId('ai-helper-nudge')).toHaveAttribute('data-section', 'image-workspace');
  // preview36's words for the tip, and its "Ask ✦" (the look as preview36 draws it, 24 November 2026).
  await expect(page.getByTestId('ai-helper-nudge')).toContainText('Need a hand? Ask me, or I can email / schedule a call with our team.');
  await expect(page.getByTestId('ai-helper-nudge-ask')).toHaveText('Ask ✦');
  await expect.poll(() => seenOnServer(page)).toContain('image-workspace');
  // Never twice.
  await page.reload();
  await expect(root).toHaveAttribute('data-nudge', 'seen');
  await expect(page.getByTestId('ai-helper-nudge')).toHaveCount(0);

  // The panel: where you are, and the greeting.
  await page.getByTestId('ai-helper-toggle').click();
  const panel = page.getByTestId('ai-helper');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('ai-helper-on')).toHaveText(`· You’re on: ${workspace?.name ?? ''}`);
  await expect(page.getByTestId('ai-helper-hello')).toContainText('I’m Costume AI. I can answer questions about whatever page you’re on, write an email to our team, or help you set up a call.');

  const turn = (asked: string) => panel.getByTestId('ask-turn').filter({ has: page.locator('.ask__asked', { hasText: asked }) });

  // How do I use this page? — from this page's guide, with a way there and the model named.
  await panel.getByTestId('ai-helper-chip').filter({ hasText: 'How do I use this page?' }).click();
  const here = turn('How do I use this page?');
  await expect(here.getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');
  await expect(here.getByTestId('ask-answer')).toContainText(GUIDES['image-workspace']?.purpose ?? 'missing guide');
  await expect(here.getByTestId('ask-go')).toHaveAttribute('href', '/image-workspace');
  await expect(here.getByTestId('ask-by')).toHaveText('Answered by the FAKE provider (no model ran) from the app’s guides');

  // A question the guides do not cover: no answer, and the team offered.
  const everything = JSON.stringify({ GUIDES, PAGES, WHATS_NEW }).toLowerCase();
  for (const w of ['hovercraft', 'charter']) expect(everything, `a guide mentions "${w}"`).not.toContain(w);
  await page.getByTestId('ai-helper-input').pressSequentially('Can I charter a hovercraft?');
  await page.getByTestId('ai-helper-input').press('Enter');
  const absent = turn('Can I charter a hovercraft?');
  await expect(absent.getByTestId('ask-answer')).toHaveAttribute('data-covered', 'no');
  await expect(absent.getByTestId('ask-go')).toHaveCount(0);
  await expect(absent.getByTestId('ask-none')).toBeVisible();
  await absent.getByTestId('ask-offer-email').click();
  await expect(panel.getByTestId('ask-email-form')).toBeVisible();
  await expect(panel.getByTestId('ask-email-contact')).toHaveValue(`helper-${org.orgId}@e2e.test`);

  // What is new.
  await panel.getByTestId('ai-helper-chip').filter({ hasText: 'What is new in the app?' }).click();
  await expect(turn('What is new in the app?').getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');

  // The microphone asks what was heard.
  await page.getByTestId('ai-helper-mic').click();
  await expect(turn('how do I use this page').getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');

  // Another section gets its own tip.
  await page.goto('/transcription');
  await expect(root).toHaveAttribute('data-nudge', 'shown');
  await expect(page.getByTestId('ai-helper-nudge')).toHaveAttribute('data-section', 'transcription');
  await expect.poll(() => seenOnServer(page)).toContain('transcription');

  // Tips off, from the panel: they stay off after a reload, on a section never opened.
  await page.getByTestId('ai-helper-toggle').click();
  await page.getByTestId('ai-helper-nudges').uncheck();
  await expect.poll(async () => page.evaluate(async () => {
    const r = await fetch('/api/me/preferences/ask.nudges', { cache: 'no-store' });
    return ((await r.json()) as { value?: unknown }).value;
  })).toBe(false);
  await page.goto('/library');
  await expect(root).toHaveAttribute('data-nudge', 'off');
  await expect(page.getByTestId('ai-helper-nudge')).toHaveCount(0);

  // The account shows the same switch, and turns tips back on.
  await page.goto('/account');
  const accountSwitch = page.getByTestId('account-ask-nudges');
  await expect(accountSwitch).not.toBeChecked();
  await accountSwitch.check();
  await expect.poll(async () => page.evaluate(async () => {
    const r = await fetch('/api/me/preferences/ask.nudges', { cache: 'no-store' });
    return ((await r.json()) as { value?: unknown }).value;
  })).toBe(true);
  await page.goto('/library');
  await expect(root).toHaveAttribute('data-nudge', 'shown');

  // Ask is the same conversation at full size, without a floating button of its own.
  await page.goto('/ask');
  await expect(page.getByTestId('ask')).toBeVisible();
  await expect(page.getByTestId('ai-helper-toggle')).toHaveCount(0);
});
