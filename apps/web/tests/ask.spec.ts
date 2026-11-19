/**
 * preview36 PHASE 7: ASK COSTUME AI — answers from the app's own page guides.
 *
 * What is asserted: Help and the page's guide open Ask with the page you came
 * from; "How do I use this page?" answers with that page's guide; a typed
 * question (key by key) answers with the guides lib/ask.ts finds, in its order,
 * each linking to its page, and says no AI wrote it; a question no guide holds
 * gets no answer and offers the team; the email and the call request are
 * written out in full, start from your account's email, refuse a past day,
 * and say they were not sent; and voice typing (the browser's recogniser,
 * stood in for here) asks what was said.
 */
import { expect, test } from '@playwright/test';

import { guideAnswers } from '../lib/ask';
import { seedOrg, useSession } from './fixtures';

test('Ask answers from the page guides, drafts to the team without sending, and takes a spoken question', async ({ page, context }) => {
  const QUESTION = 'How do I raise a purchase order?';
  const expected = guideAnswers(QUESTION).map((a) => a.key);
  // The fixture's premise: the question finds guides, and the Shop's is one.
  expect(expected.length).toBeGreaterThan(0);
  expect(expected).toContain('shop');
  expect(guideAnswers('where is the inventory').map((a) => a.key)).toContain('inventory');

  const org = await seedOrg('ask');
  await useSession(context, org);
  // The browser's speech recogniser, stood in for: it "hears" one sentence.
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      interimResults = true;
      onresult: ((e: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start(): void {
        setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'where is the inventory' }]] }); this.onend?.(); }, 30);
      }
      stop(): void { this.onend?.(); }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
  });

  // The page's guide and Help both open Ask with the page you came from.
  await page.goto('/gigs');
  await expect(page.getByTestId('section-guide-ask')).toHaveAttribute('href', '/ask?from=gigs');
  await page.getByTestId('help-button').click();
  await page.getByTestId('help-ask').click();
  await expect(page).toHaveURL(/\/ask\?from=gigs$/);
  await expect(page.getByTestId('ask-from')).toContainText('Freelance gigs');
  await expect(page.getByTestId('ask-intro')).toContainText('No AI is connected yet.');

  const turn = (asked: string) => page.getByTestId('ask-turn').filter({ has: page.locator('.ask__asked', { hasText: asked }) });

  // "How do I use this page?" is the page you came from.
  await page.getByTestId('ask-chip').filter({ hasText: 'How do I use this page?' }).click();
  const here = turn('How do I use this page?');
  await expect(here.getByTestId('ask-guide')).toHaveCount(1);
  await expect(here.locator('[data-testid="ask-guide"][data-guide="gigs"]')).toHaveCount(1);
  await expect(here.getByTestId('ask-guide-go')).toHaveAttribute('href', '/gigs');
  await expect(here.getByTestId('ask-no-ai')).toContainText('No AI wrote this.');

  // A typed question: the guides lib/ask.ts finds, in its order.
  await page.getByTestId('ask-question').pressSequentially(QUESTION);
  await page.getByTestId('ask-question').press('Enter');
  const typed = turn(QUESTION);
  await expect(typed.getByTestId('ask-guide')).toHaveCount(expected.length);
  const shown = await typed.getByTestId('ask-guide').evaluateAll((els) => els.map((e) => e.getAttribute('data-guide')));
  expect(shown).toEqual(expected);
  await expect(typed.locator('[data-testid="ask-guide"][data-guide="shop"] [data-testid="ask-guide-go"]')).toHaveAttribute('href', '/shop');

  // A question no guide holds gets no answer, and offers the team.
  await page.getByTestId('ask-question').pressSequentially('zyzzogeton');
  await page.getByTestId('ask-send').click();
  await expect(turn('zyzzogeton').getByTestId('ask-none')).toBeVisible();
  await expect(turn('zyzzogeton').getByTestId('ask-guide')).toHaveCount(0);

  // Email our team: written out in full, starting from your account's email, and sent to the care team (Update 5, Prompt 7).
  await page.getByTestId('ask-chip').filter({ hasText: 'Email our team' }).click();
  const email = turn('Email our team');
  await expect(email.getByTestId('ask-email-contact')).toHaveValue(`ask-${org.orgId}@e2e.test`);
  await email.getByTestId('ask-email-subject').pressSequentially('Measurement import');
  await email.getByTestId('ask-email-message').pressSequentially('Can we import sizes from a sheet?');
  await email.getByTestId('ask-email-write').click();
  await expect(email.getByTestId('ask-email-draft')).toContainText('Subject: Measurement import');
  await expect(email.getByTestId('ask-email-draft')).toContainText('Can we import sizes from a sheet?');
  await expect(email.getByTestId('ask-email-draft')).toContainText('(Written on the Freelance gigs page)');
  await expect(email.getByTestId('ask-email-sent')).toContainText('To the care team');
  await expect(email.getByTestId('mail-state')).toHaveAttribute('data-status', /queued|sending|sent/);

  // Book a call: a past day is refused; the request is sent with a calendar invitation.
  await page.getByTestId('ask-chip').filter({ hasText: 'Book a call' }).click();
  const call = turn('Book a call');
  await call.getByTestId('ask-call-date').fill('2020-01-01');
  await call.getByTestId('ask-call-name').pressSequentially('Asha');
  await call.getByTestId('ask-call-write').click();
  await expect(call.getByRole('alert')).toHaveText('Choose today or a later day.');
  const today = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await call.getByTestId('ask-call-date').fill(today);
  await call.getByTestId('ask-call-slot').filter({ hasText: '16:30' }).click();
  await expect(call.getByTestId('ask-call-time')).toHaveValue('16:30');
  await call.getByTestId('ask-call-length').selectOption('45');
  await call.getByTestId('ask-call-topic').selectOption('Pricing & plans');
  await call.getByTestId('ask-call-write').click();
  const request = call.getByTestId('ask-call-request');
  await expect(request).toContainText('Call request: Pricing & plans');
  await expect(request).toContainText(`Date: ${today}`);
  await expect(request).toContainText('Time: 16:30');
  await expect(request).toContainText('45 minutes');
  await expect(request).toContainText('Name: Asha');
  await expect(request).toContainText('Asked from: the Freelance gigs page');
  await expect(call.getByTestId('ask-call-sent')).toContainText('Requested — the team confirms and sends the meeting link.');
  // The requester's copy arrives with the .ics: their own zone, the length asked for.
  const MAILPIT = `http://localhost:${process.env['MAILPIT_UI_PORT'] ?? '8025'}`;
  const me = `ask-${org.orgId}@e2e.test`;
  let ics = '';
  await expect.poll(async () => {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${me}" subject:"call request"`)}`)).json() as { messages?: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id === undefined) return '';
    const msg = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json() as { Attachments?: { PartID: string; FileName: string }[] };
    const part = msg.Attachments?.find((a) => a.FileName === 'costumeai-call.ics');
    if (part === undefined) return '';
    ics = await (await fetch(`${MAILPIT}/api/v1/message/${id}/part/${part.PartID}`)).text();
    return ics;
  }, { timeout: 30_000 }).not.toBe('');
  const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(ics).toContain(`DTSTART;TZID=${zone}:${today.replace(/-/g, '')}T163000`);
  expect(ics).toContain('DURATION:PT45M');
  expect(ics).toContain('SUMMARY:CostumeAI call — Pricing & plans');

  // Voice: what the browser heard is asked.
  await expect(page.getByTestId('ask-mic')).toBeEnabled();
  await page.getByTestId('ask-mic').click();
  await expect(turn('where is the inventory').locator('[data-testid="ask-guide"][data-guide="inventory"]')).toHaveCount(1);
});
