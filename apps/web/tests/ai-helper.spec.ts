/**
 * THE COSTUME AI HELPER, IN THE TEACHER'S CHAT CORNER (Update 5, Prompt 10b;
 * his "Ask Costume AI", 30 November 2026), in a fresh org.
 *
 * What is asserted:
 *   - it opens on his greeting and his six questions;
 *   - "How do I use this page?" is answered from that page's guide, with
 *     "Take me there", under the line naming the model (the FAKE here:
 *     playwright.config pins it);
 *   - a question the guides do not cover is not answered: it offers email or a
 *     call instead, and the offer opens Prompt 7's form in the corner — the
 *     premise (no guide holds those words) is checked, not assumed;
 *   - "What is new in the app?" is answered;
 *   - the microphone asks what the browser heard (its recogniser stood in for);
 *   - Ask, the full-page version, has no corner of its own.
 *
 * His design draws no first-visit tip (his teaser is hidden in his own
 * stylesheet), so there is none to assert, and no switch for one in Account.
 */
import { expect, test } from '@playwright/test';

import { GUIDES, PAGES, WHATS_NEW } from '../../api/src/help/guides.generated';
import { navItem } from '../lib/nav';
import { seedOrg, useSession } from './fixtures';

test('the helper answers from the guides, and says when it cannot', async ({ page, context }) => {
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

  await page.goto('/image-workspace');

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
});
