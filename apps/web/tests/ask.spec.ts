/**
 * ASK COSTUME AI, FULL PAGE — the same conversation as the floating helper
 * (Update 5, Prompt 10b), answered by `POST /v1/ask` from the app's guides.
 *
 * What is asserted: Help and the page's guide open Ask with the page you came
 * from; "How do I use this page?" answers from that page's guide with a link to
 * it, under the line naming the model (the FAKE here); a typed question (key by
 * key) is answered with a page to go to; a question no guide covers is not
 * answered and offers the team; the email and the call request are sent to the
 * care team, start from your account's email, and refuse a past day; and voice
 * typing (the browser's recogniser, stood in for here) asks what was said.
 */
import { expect, test } from '@playwright/test';

import { GUIDES, PAGES, WHATS_NEW } from '../../api/src/help/guides.generated';
import { openHelp, seedOrg, useSession } from './fixtures';

test('Ask answers from the app’s guides, sends to the team, and takes a spoken question', async ({ page, context }) => {
  const QUESTION = 'How do I raise a purchase order?';
  // The premise of the uncovered question: no guide holds its word.
  expect(JSON.stringify({ GUIDES, PAGES, WHATS_NEW }).toLowerCase()).not.toContain('zyzzogeton');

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
  await page.goto('/content-studio');
  await expect(page.getByTestId('section-guide-ask')).toHaveAttribute('href', /^\/ask\?from=.+/);
  // The leads board draws its own head, as sir's prototype does, so it carries no page guide: Help opens Ask from it.
  await page.goto('/gigs?tab=leads');
  await openHelp(page);
  await page.getByTestId('help-ask').click();
  await expect(page).toHaveURL(/\/ask\?from=gigs$/);
  await expect(page.getByTestId('ask-from')).toContainText('Freelance gigs');
  await expect(page.getByTestId('ask-intro')).toContainText('Answers come only from the app’s own guides');

  const turn = (asked: string) => page.getByTestId('ask-turn').filter({ has: page.locator('.ask__asked', { hasText: asked }) });

  // "How do I use this page?" is the page you came from, from its guide, with the model named.
  await page.getByTestId('ask-chip').filter({ hasText: 'How do I use this page?' }).click();
  const here = turn('How do I use this page?');
  await expect(here.getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');
  await expect(here.getByTestId('ask-answer')).toContainText(GUIDES['gigs']?.purpose ?? 'missing guide');
  await expect(here.getByTestId('ask-go')).toHaveAttribute('href', '/gigs');
  await expect(here.getByTestId('ask-by')).toHaveText('Answered by the FAKE provider (no model ran) from the app’s guides');

  // A typed question: answered, with a page to go to.
  await page.getByTestId('ask-question').pressSequentially(QUESTION);
  await page.getByTestId('ask-question').press('Enter');
  const typed = turn(QUESTION);
  await expect(typed.getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');
  await expect(typed.getByTestId('ask-go')).toHaveAttribute('href', /^\//);

  // A question no guide covers: not answered, and the team offered.
  await page.getByTestId('ask-question').pressSequentially('zyzzogeton');
  await page.getByTestId('ask-send').click();
  await expect(turn('zyzzogeton').getByTestId('ask-answer')).toHaveAttribute('data-covered', 'no');
  await expect(turn('zyzzogeton').getByTestId('ask-none')).toBeVisible();
  await expect(turn('zyzzogeton').getByTestId('ask-go')).toHaveCount(0);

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

  // Schedule a call: a past day is refused; the request is sent with a calendar invitation.
  await page.getByTestId('ask-chip').filter({ hasText: 'Schedule a call' }).click();
  const call = turn('Schedule a call');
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
  await expect(turn('where is the inventory').getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');
  await expect(turn('where is the inventory').getByTestId('ask-go')).toHaveAttribute('href', /inventory/);
});
