/**
 * ANSWERS WRITTEN FROM THE LIBRARY, LONG ANSWERS AS A PDF, SHARING, AND "WHAT DID SOMEONE DO?" (0245; the client's
 * assistant v2, tabs 07 and 13, and the call of 22 December 2026), as a visitor and a member meet them.
 *
 *   - With the website writing with AI, the corner says so; an answer comes as paragraphs naming their sources,
 *     a long one ends with "Keep in chat" / "Get PDF", and the PDF is made by the server on the website's letterhead.
 *   - Copy puts the answer and its sources on the clipboard; WhatsApp opens wa.me with it; a visitor has no
 *     "Send to our team" (no team address is set), a member does, and what they send reaches the team's Customer care inbox.
 *   - With writing off, the corner says its answers are quoted, and they are.
 *   - A member asking what somebody did gets it counted from the activity log; a name two members share is asked back.
 *
 * The fake provider writes every answer here (playwright.config.ts sets it): no model runs and nothing is spent.
 * The names are placeholders written for this spec.
 */
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import type { AssistantOutputs, AssistantOutputsInput } from '../lib/assistant-contract';
import { QUOTED_LINE } from '../lib/assistant-document';
import { addNote, assistantAdmin, restore, setSettings, setWriting, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const PATH = '/about/innovations';
const WORD = uniqueWord();
/** Five notes that all answer the question: five sources, so the written answer is a long one (more than 4 paragraphs). */
const NOTES = Array.from({ length: 5 }, (_, i) => ({ title: `Answer note ${i + 1} ${uniqueWord()}`, text: `The ${WORD} rule ${uniqueWord()} keeps ${uniqueWord()} for ${i + 2} days.` }));
const QUESTION = `What does ${WORD} mean?`;
const COMPANY = `Example Studio ${uniqueWord()}`;

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };

function who(): AssistantAdmin {
  if (admin === null) throw new Error('the admin was not made in beforeAll');
  return admin;
}

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'assistant-answers');
  await setSettings(admin, { onSite: true, topicWords: `${admin.before.settings.topicWords} ${WORD}`.trim() });
  for (const n of NOTES) made.itemIds.push((await addNote(admin, { ...n, places: ['all'] })).id);
  await setWriting(admin, true);
  const r = await admin.request.get('/api/admin/cms/assistant/outputs');
  expect(r.status()).toBe(200);
  const o = await r.json() as AssistantOutputs;
  const input: AssistantOutputsInput = { aiAnswers: true, longAs: 'ask', longPages: o.longPages, capUsd: o.capUsd, letterhead: { ...o.letterhead, company: COMPANY, accent: '#1b3a5c' } };
  const saved = await admin.request.put('/api/admin/cms/assistant/outputs', { data: input });
  expect(saved.status(), await saved.text()).toBe(200);
});

test.afterAll(async () => {
  // `restore` puts the answer settings back as they were found, letterhead and switch together.
  if (admin !== null) await restore(admin, made);
});

async function openCorner(page: Page, path: string): Promise<Locator> {
  await page.goto(path);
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

async function visitor(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}

test('a visitor gets an answer written by AI from the library, keeps a long one or takes it as the website\'s PDF, and shares it', async ({ browser }) => {
  const { page, close } = await visitor(browser);
  try {
    const corner = await openCorner(page, PATH);
    await expect(corner.getByTestId('assistant-how')).toHaveAttribute('data-writes', 'yes');
    await expect(corner.getByTestId('assistant-how')).toContainText('written by AI from our library');
    await ask(corner, QUESTION);

    const reply = corner.locator('[data-testid="assistant-reply"][data-written="ai"]');
    await expect(reply).toHaveCount(1);
    await expect(reply.getByTestId('assistant-paragraph').first()).toContainText('FAKE ANSWER, no model ran.');
    await expect(reply.locator('.sv-asst-src small')).toHaveText('Written by AI from');
    for (const n of NOTES) await expect(reply.getByTestId('assistant-sources')).toContainText(n.title);
    await expect(reply.getByTestId('assistant-exact')).toHaveCount(0);

    // ── Long: the visitor chooses ─────────────────────────────────────────────────────────────────────────────────
    const long = reply.getByTestId('assistant-long');
    await expect(long).toHaveAttribute('data-as', 'ask');
    await expect(long.getByTestId('assistant-long-keep')).toBeVisible();
    // The bytes as this app's address delivers them to the browser, read on the way through.
    let delivered: { status: number; type: string; bytes: Buffer } | null = null;
    await page.route('**/api/assistant/pdf', async (route) => {
      const r = await route.fetch();
      delivered = { status: r.status(), type: r.headers()['content-type'] ?? '', bytes: await r.body() };
      await route.fulfill({ response: r });
    });
    const tab = page.context().waitForEvent('page');
    await long.getByTestId('assistant-long-pdf').click();
    await expect.poll(() => delivered?.bytes.length ?? -1, { message: 'the PDF never came back' }).toBeGreaterThan(1000);
    const got = delivered as { status: number; type: string; bytes: Buffer } | null;
    expect(got?.status).toBe(200);
    expect(got?.type).toBe('application/pdf');
    expect(got?.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    // The tab is opened by the click itself, so no blocker stops it; the PDF goes into it once made.
    await (await tab).close();
    await expect(reply.getByTestId('assistant-long')).toHaveCount(0);

    // ── Sharing ──────────────────────────────────────────────────────────────────────────────────────────────────
    const tools = reply.getByTestId('assistant-tools');
    await tools.getByTestId('assistant-copy').click();
    await expect(tools).toContainText('Copied.');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('FAKE ANSWER, no model ran.');
    expect(copied).toContain('\n\nSources:\n[1] ');
    for (const n of NOTES) expect(copied).toContain(n.title);
    const wa = await tools.getByTestId('assistant-whatsapp').getAttribute('href');
    expect(wa ?? '').toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent((wa ?? '').slice('https://wa.me/?text='.length))).toContain('FAKE ANSWER, no model ran.');
    await expect(tools.getByTestId('assistant-print')).toBeVisible();
    await expect(tools.getByTestId('assistant-pdf')).toBeVisible();
    // A visitor has no Customer care inbox to write to: the corner's own "Talk to our team" is theirs.
    await expect(tools.getByTestId('assistant-send-team')).toHaveCount(0);

    // ── Keep in chat, on the next long answer ───────────────────────────────────────────────────────────────────
    await ask(corner, QUESTION);
    const second = corner.locator('[data-testid="assistant-reply"][data-written="ai"]');
    await expect(second).toHaveCount(2);
    await second.last().getByTestId('assistant-long-keep').click();
    await expect(second.last().getByTestId('assistant-long')).toHaveCount(0);
    await expect(second.last().getByTestId('assistant-paragraph').first()).toBeVisible();
  } finally {
    await close();
  }
});

test('with writing off, the corner says its answers are quoted, and they are the library\'s own words', async ({ browser }) => {
  await setWriting(who(), false);
  const { page, close } = await visitor(browser);
  try {
    const corner = await openCorner(page, PATH);
    await expect(corner.getByTestId('assistant-how')).toHaveAttribute('data-writes', 'no');
    await expect(corner.getByTestId('assistant-how')).toHaveText(QUOTED_LINE);
    await ask(corner, QUESTION);
    const reply = corner.locator('[data-testid="assistant-reply"][data-written="extract"]');
    await expect(reply).toHaveCount(1);
    await expect(reply.getByTestId('assistant-paragraph')).toHaveCount(0);
    // Word for word from the library; the page's own text may be quoted before it (0244 reads the page first).
    await expect(reply.getByTestId('assistant-passage').filter({ hasText: `The ${WORD} rule` }).first()).toBeVisible();
    await expect(reply.locator('.sv-asst-src small')).toHaveText('Quoted from');
    await expect(reply.getByTestId('assistant-tools').getByTestId('assistant-copy')).toBeVisible();
  } finally {
    await close();
    await setWriting(who(), true);
  }
});

test('a member asks what somebody did and gets it from the activity log, and sends an answer to the team', async ({ browser }) => {
  const org = await seedOrg('assistant-answers-people');
  const ids = await withOwner(async (sql) => {
    const out: Record<'k' | 'p', string> = { k: '', p: '' };
    for (const [k, name] of [['k', 'Vesna Kovac'], ['p', 'Vesna Petrovic']] as const) {
      out[k] = (await sql<{ id: string }[]>`insert into users (email, display_name) values (${`${k}-${org.orgId}@e2e.test`}, ${name}) returning id`)[0]?.id ?? '';
      await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${out[k]}::uuid, 'designer')`;
    }
    for (const [verb, ago] of [['updated', '1 hour'], ['updated', '5 hours'], ['created', '1 day'], ['created', '9 days']] as const) {
      await sql`insert into activity_events (org_id, project_id, actor_user_id, verb, entity_kind, entity_identity, summary, created_at)
        values (${org.orgId}, ${org.projectId}::uuid, ${out.k}::uuid, ${verb}, 'production', ${org.projectId}, ${`${verb} the production`}, now() - ${ago}::interval)`;
    }
    return out;
  });
  const ctx = await browser.newContext();
  await useSession(ctx, org);
  const page = await ctx.newPage();
  try {
    const corner = await openCorner(page, '/scene');
    await ask(corner, 'What did Vesna do in the last 3 days?');
    const which = corner.getByTestId('assistant-people-which');
    await expect(which.getByTestId('assistant-people-choice')).toHaveCount(2);
    await which.locator(`[data-testid="assistant-people-choice"][data-person="${ids.k}"]`).click();
    const person = corner.locator(`[data-testid="assistant-people"][data-person="${ids.k}"]`);
    await expect(person).toBeVisible();
    await expect(person).toContainText('Vesna Kovac made 3 changes in the last 3 days.');
    await expect(person.getByTestId('assistant-people-row')).toHaveCount(3);
    await expect(person.getByTestId('assistant-people-counts')).toContainText('2 updated');

    // A whole name answers at once; no period named is the last 7 days, and the reply says so.
    await ask(corner, 'What did Vesna Kovac work on?');
    const direct = corner.locator(`[data-testid="assistant-people"][data-person="${ids.k}"]`);
    await expect(direct).toHaveCount(2);
    await expect(direct.last()).toContainText('No time was named, so this covers the last 7 days.');
    await expect(direct.last().getByTestId('assistant-people-row')).toHaveCount(3);

    // ── An answer, sent to the team's inbox ─────────────────────────────────────────────────────────────────────
    await ask(corner, QUESTION);
    const reply = corner.locator('[data-testid="assistant-reply"][data-written="ai"]');
    await expect(reply).toHaveCount(1);
    const send = reply.getByTestId('assistant-send-team');
    await send.click();
    await expect(send).toHaveAttribute('data-state', 'sent');
    const kept = await withOwner((sql) => sql<{ subject: string; body: string }[]>`
      select subject, body from care_messages where org_id = ${org.orgId}::uuid`);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.subject).toBe(`From the chat: ${QUESTION}`);
    expect(kept[0]?.body).toContain('FAKE ANSWER, no model ran.');
  } finally {
    await ctx.close();
  }
});
