/**
 * SIR'S 10 DECEMBER CONSULT US (0190): Ask us more books a consulting call that the database holds, the design
 * wizard's answers and script PDF reach the admin team, Prepare multiple scripts and Implement AI services send
 * their own answers, and his CMS sets the call hours.
 *
 * Every write is read back from the database by its id. A slot is addressed by its date and time, never by its
 * place in the row. Text is typed key by key (more than one character), so a field that lost focus on its first
 * keystroke would fail here. Character names are the corpus placeholders.
 *
 * Serial: call hours are one platform setting, and a test here changes them and puts them back; the bookings
 * are on days no other spec books.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { WEB_BASE, pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

test.describe.configure({ mode: 'serial' });

const DEFAULT_HOURS = { days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '18:00', breakFrom: '13:00', breakTo: '14:00' };
const QUERY = 'A period drama with a large cast. We need a costume plan and a budget range.';

async function asPlatformAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${org.userId}::uuid`);
}

async function type(page: Page, testid: string, text: string): Promise<void> {
  await page.getByTestId(testid).click();
  await page.getByTestId(testid).pressSequentially(text);
}

/** A day `ahead` days from today in India, moved past a Sunday (his default hours are Monday to Saturday). */
function bookableDay(ahead: number): string {
  const d = new Date(Date.now() + 330 * 60_000 + ahead * 86_400_000);
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Pick `day` on the calendar inside `scope`, then a free half hour on it. Answers the half hour, by its time. */
async function pickSlot(scope: Locator, day: string): Promise<string> {
  await expect(scope.getByTestId('consult-cal')).toBeVisible();
  // The calendar opens on this month, all its days drawn with it; a day in the next month is one "Next month" away.
  const cell = scope.locator(`[data-testid="consult-day"][data-date="${day}"]`);
  if (await cell.count() === 0) await scope.getByRole('button', { name: 'Next month' }).click();
  await expect(cell).toHaveAttribute('data-open', 'true');
  await cell.click();
  const free = scope.locator('[data-testid="consult-slot"][data-free="true"]');
  await expect(free).not.toHaveCount(0);
  // Any free half hour serves; from here on it is addressed by its time, never by its place in the row.
  const time = await free.first().getAttribute('data-time') ?? '';
  expect(time).toMatch(/^\d{2}:(00|30)$/);
  const slot = scope.locator(`[data-testid="consult-slot"][data-time="${time}"]`);
  await slot.click();
  await expect(slot).toHaveAttribute('aria-pressed', 'true');
  return time;
}

/** Fill sir's "Tell us what you need" with a name, a phone and a query. */
async function fillAsk(page: Page, name: string): Promise<void> {
  await type(page, 'consult-ask-name', name);
  await type(page, 'consult-ask-phone-input', '+91 98200 12345');
  await type(page, 'consult-ask-house', 'Placeholder Pictures');
  await type(page, 'consult-ask-query', QUERY);
}

test('signed out, each of his pages says what it is and asks the visitor to sign in', async ({ page }) => {
  for (const key of ['design', 'scripts', 'ai', 'ask']) {
    await page.goto(`/consult/${key}`);
    await expect(page.getByTestId('consult-signed-out')).toHaveAttribute('data-service', key);
  }
});

test('Ask us more: a half hour is booked and held, read back under Your queries, then cancelled and freed', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('consult-ask');
  await useSession(context, org);
  await page.goto('/consult/ask');
  await pageReady(page);
  await expect(page.getByTestId('consult-ask-steps').locator('.cu-st')).toHaveCount(5);
  await expect(page.getByTestId('consult-ask-steps')).toContainText('You get an email confirming the slot.');
  await expect(page.getByTestId('consult-queries-none')).toBeVisible();

  // Nothing filled: his one sentence, and nothing written.
  await page.getByTestId('consult-ask-name').fill('');
  await page.getByTestId('consult-ask-book').click();
  await expect(page.getByTestId('consult-ask-problem')).toHaveText('Please add your name, a valid email, a phone number, a short query, a date and time.');
  expect(await withOwner((sql) => sql`select 1 from call_requests where org_id = ${org.orgId}::uuid`)).toHaveLength(0);

  await page.locator('[data-testid="consult-topic"][data-topic="AI services"]').click();
  await fillAsk(page, 'Vesna Placeholder');
  await expect(page.getByTestId('consult-ask-count')).toHaveText(`${QUERY.length} / 600`);
  await page.locator('[data-testid="consult-mode"][data-mode="Phone call"]').click();
  await page.locator('[data-testid="consult-length"][data-minutes="45"]').click();
  const day = bookableDay(9);
  const time = await pickSlot(page.getByTestId('consult-ask'), day);
  await page.getByTestId('consult-ask-book').click();
  const done = page.getByTestId('consult-ask-done');
  await expect(done).toBeVisible();
  const id = await done.getAttribute('data-call') ?? '';
  expect(id).toMatch(/^[0-9a-f-]{36}$/);

  // The row: the slot in India time, held for a whole number of half hours (45 minutes hold an hour).
  const [row] = await withOwner((sql) => sql<{ at: string; held: number; minutes: number; mode: string; topic: string; house: string; status: string; cancelled: boolean }[]>`
    select to_char(slot_start at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as at, extract(epoch from slot_end - slot_start)::int / 60 as held,
      minutes, mode, topic, house, status, cancelled_at is not null as cancelled
    from call_requests where id = ${id}::uuid`);
  expect(row).toEqual({ at: `${day} ${time}`, held: 60, minutes: 45, mode: 'Phone call', topic: 'AI services', house: 'Placeholder Pictures', status: 'new', cancelled: false });
  // The team's mail and the booker's, with the calendar file.
  const mails = await withOwner((sql) => sql<{ subject: string }[]>`
    select subject from mail_outbox where to_email = (select email from users where id = ${org.userId}::uuid) and subject = 'Your CostumeAI consulting call'`);
  expect(mails).toHaveLength(1);

  // Your queries: this call, by its id, on his steps; the half hour now reads as taken.
  const mine = page.locator(`[data-testid="consult-query"][data-call="${id}"]`);
  await expect(mine).toHaveAttribute('data-state', 'requested');
  await expect(mine.getByTestId('consult-query-steps')).toHaveAttribute('data-at', '0');
  await page.getByTestId('consult-ask-again').click();
  await pickSlotDay(page, day);
  await expect(page.locator(`[data-testid="consult-slot"][data-time="${time}"]`)).toHaveAttribute('data-free', 'false');

  // Cancelled: the row says so and the half hour is free again.
  await mine.getByTestId('consult-query-cancel').click();
  await expect(page.getByTestId('consult-ask-said')).toHaveText('Query cancelled');
  await expect(mine).toHaveAttribute('data-state', 'cancelled');
  await expect(mine.getByTestId('consult-query-cancel')).toHaveCount(0);
  const [after] = await withOwner((sql) => sql<{ status: string; cancelled: boolean }[]>`
    select status, cancelled_at is not null as cancelled from call_requests where id = ${id}::uuid`);
  expect(after).toEqual({ status: 'closed', cancelled: true });
  await expect(page.locator(`[data-testid="consult-slot"][data-time="${time}"]`)).toHaveAttribute('data-free', 'true');
});

/** Open `day` again after a booking (the form starts over with no day chosen). */
async function pickSlotDay(page: Page, day: string): Promise<void> {
  const cell = page.locator(`[data-testid="consult-day"][data-date="${day}"]`);
  if (await cell.count() === 0) await page.getByRole('button', { name: 'Next month' }).click();
  await cell.click();
  await expect(page.getByTestId('consult-slots')).toBeVisible();
}

test('two people cannot hold one half hour: a time taken between reading and booking is refused, and the page says so', async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('consult-race-a');
  await useSession(context, org);
  await page.goto('/consult/ask');
  await pageReady(page);
  await fillAsk(page, 'Dragutin Placeholder');
  const day = bookableDay(11);
  const time = await pickSlot(page.getByTestId('consult-ask'), day);

  // Another studio books the same half hour while this page still shows it free.
  const other = await seedOrg('consult-race-b');
  const second = await browser.newContext();
  try {
    await useSession(second, other);
    const r = await second.request.post(`${WEB_BASE}/api/consult/bookings`, {
      data: { topic: 'Something else', role: 'Producer', mode: 'Video call', minutes: 30, date: day, time, name: 'Other Studio',
        email: `other-${other.orgId}@e2e.test`, phone: '+91 98200 54321', query: 'Another studio wants the same half hour.', page: '/consult/ask' },
    });
    expect(r.status(), await r.text()).toBe(201);
  } finally {
    await second.close();
  }

  await page.getByTestId('consult-ask-book').click();
  await expect(page.getByTestId('consult-ask-problem')).toHaveText('That time has just been taken. Pick another.');
  expect(await withOwner((sql) => sql`select 1 from call_requests where org_id = ${org.orgId}::uuid`)).toHaveLength(0);
  const held = await withOwner((sql) => sql<{ org: string }[]>`
    select org_id::text as org from call_requests
    where to_char(slot_start at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') = ${`${day} ${time}`} and cancelled_at is null and status <> 'closed'`);
  expect(held).toEqual([{ org: other.orgId }]);
  // Read again: the half hour is no longer offered.
  await expect(page.locator(`[data-testid="consult-slot"][data-time="${time}"]`)).toHaveAttribute('data-free', 'false');
});

test('Design a movie project: the wizard’s answers and script PDF reach the request, its call is booked against it, and the CMS opens the script', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('consult-design');
  await useSession(context, org);
  await page.goto('/consult/design');
  await pageReady(page);
  await expect(page.getByTestId('consult-design-tab')).toHaveCount(7);
  await expect(page.getByTestId('consult-design-step')).toHaveText('Step 1 of 7 · About');

  await type(page, 'consult-design-title', 'Working Title A');
  await page.getByTestId('consult-design-pdf').setInputFiles({
    name: 'script-a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n'),
  });
  await expect(page.getByTestId('consult-design-upload')).toContainText('script-a.pdf');

  await page.locator('[data-testid="consult-design-tab"][data-tab="1"]').click();
  const castRow = page.getByTestId('consult-cast-row');
  await expect(castRow).toHaveCount(1);
  const rowId = await castRow.getAttribute('data-row') ?? '';
  await page.locator(`[data-testid="consult-cast-row"][data-row="${rowId}"] [data-testid="consult-cast-name"]`).pressSequentially('VESNA');
  await expect(page.locator(`[data-testid="consult-cast-row"][data-row="${rowId}"] [data-testid="consult-cast-name"]`)).toHaveValue('VESNA');

  await page.locator('[data-testid="consult-design-tab"][data-tab="4"]').click();
  await page.locator('[data-testid="consult-scope"][data-scope="make"]').click();

  await page.locator('[data-testid="consult-design-tab"][data-tab="5"]').click();
  await type(page, 'consult-design-name', 'Vesna Placeholder');
  await type(page, 'consult-design-phone', '+91 98200 67890');

  await page.locator('[data-testid="consult-design-tab"][data-tab="6"]').click();
  await pickSlot(page.getByTestId('consult-design-call'), bookableDay(13));
  await page.getByTestId('consult-design-book').click();
  const sent = page.getByTestId('consult-design-sent');
  await expect(page.getByTestId('consult-design-booked')).toBeVisible();
  const requestId = await sent.getAttribute('data-request') ?? '';
  const callId = await page.getByTestId('consult-design-booked').getAttribute('data-call') ?? '';

  const [req] = await withOwner((sql) => sql<{ service: string; production_name: string; message: string | null; has_script: boolean; details: { cast?: { name: string; role: string }[]; scope?: string } }[]>`
    select service, production_name, message, script_file_id is not null as has_script, details from consult_requests where id = ${requestId}::uuid`);
  expect(req).toMatchObject({ service: 'design', production_name: 'Working Title A', message: null, has_script: true });
  expect(req?.details.cast?.map((c) => c.name)).toEqual(['VESNA']);
  expect(req?.details.scope).toBe('make');
  const [call] = await withOwner((sql) => sql<{ request: string | null; query: string | null; topic: string }[]>`
    select consult_request_id::text as request, query, topic from call_requests where id = ${callId}::uuid`);
  expect(call).toEqual({ request: requestId, query: null, topic: 'Costume design for a movie' });
  // One lead, from the request: the call booked against it is not a second.
  const leads = await withOwner((sql) => sql<{ kind: string }[]>`
    select origin_kind as kind from cms_leads where origin_id in (${requestId}::uuid, ${callId}::uuid)`);
  expect(leads).toEqual([{ kind: 'consult_request' }]);

  // His CMS: the answers in words, and the script from a one-minute link, the opening audited.
  await asPlatformAdmin(org);
  await page.goto('/admin/consult');
  const queued = page.locator(`[data-testid="cms-table-cs"] tr[data-row="${requestId}"]`);
  await expect(queued).toContainText('Working Title A');
  await queued.click();
  await expect(page.getByTestId('consult-answers')).toContainText('VESNA');
  await expect(page.locator('[data-testid="consult-answers"] [data-answer="scope"]')).toContainText('Design and manufacture');
  // A PDF in headless Chromium downloads rather than displays, so the new tab never "loads" the address; the
  // request it makes for the one-minute link is what proves the link was opened.
  const fetched = context.waitForEvent('request', (r) => /X-Amz-Expires=60/.test(r.url()));
  const opened = context.waitForEvent('page');
  await page.getByTestId('consult-open-script').click();
  const tab = await opened;
  expect((await fetched).url()).toContain('X-Amz-Expires=60');
  await tab.close();
  const audit = await withOwner((sql) => sql`select 1 from admin_audit where action = 'consult.script.open' and target_id = ${requestId}`);
  expect(audit).toHaveLength(1);
});

test('Prepare multiple scripts and Implement AI services: their own answers are what the request keeps', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('consult-scripts');
  await useSession(context, org);
  await page.goto('/consult/scripts');
  await pageReady(page);
  await expect(page.getByTestId('consult-stage')).toHaveCount(6);
  await page.getByTestId('consult-scripts-send').click();
  await expect(page.getByTestId('consult-scripts-problem')).toHaveText('Name your script first');

  await type(page, 'consult-scripts-name', 'Working Title B');
  await page.locator('[data-testid="consult-stage"][data-stage="chars"]').click();
  await type(page, 'consult-scripts-text', 'VESNA, a seamstress who wants out; DRAGUTIN MILOSAVLJEVIC, her uncle.');
  await expect(page.getByTestId('consult-stages-ready')).toContainText('2 of 6 stages ready');
  await page.locator('[data-testid="consult-scripts-count"]', { hasText: '30 script ideas' }).click();
  await type(page, 'consult-scripts-reply-name', 'Vesna Placeholder');
  await page.getByTestId('consult-scripts-send').click();
  const sent = page.getByTestId('consult-scripts-sent');
  await expect(sent).toBeVisible();
  const scriptsId = await sent.getAttribute('data-request') ?? '';
  const [scripts] = await withOwner((sql) => sql<{ service: string; production_name: string; details: Record<string, unknown> }[]>`
    select service, production_name, details from consult_requests where id = ${scriptsId}::uuid`);
  expect(scripts).toMatchObject({ service: 'scripts', production_name: 'Working Title B',
    details: { characterNotes: 'VESNA, a seamstress who wants out; DRAGUTIN MILOSAVLJEVIC, her uncle.', ideas: '30' } });

  await page.goto('/consult/ai');
  await pageReady(page);
  await expect(page.getByTestId('consult-dossier')).toHaveCount(6);
  await expect(page.getByTestId('consult-ai-send')).toHaveText('Select at least one service');
  await expect(page.locator('[data-testid="consult-dossier"][data-service="scene_research"] [data-testid="consult-dossier-live"]')).toHaveAttribute('href', '/scene-research');
  for (const key of ['design_map', 'admin_dashboards']) {
    await page.locator(`[data-testid="consult-dossier"][data-service="${key}"] [data-testid="consult-dossier-add"]`).click();
    await expect(page.locator(`[data-testid="consult-dossier"][data-service="${key}"]`)).toHaveAttribute('data-added', 'true');
  }
  await page.locator('[data-testid="consult-dossier"][data-service="design_map"] [data-testid="consult-dossier-how"]').click();
  await expect(page.getByTestId('consult-dossier-steps')).toHaveAttribute('data-service', 'design_map');
  await expect(page.getByTestId('consult-ai-send')).toHaveText('Request implementation (2)');
  await type(page, 'consult-ai-name', 'Vesna Placeholder');
  await page.getByTestId('consult-ai-send').click();
  const aiSent = page.getByTestId('consult-ai-sent');
  await expect(aiSent).toBeVisible();
  const aiId = await aiSent.getAttribute('data-request') ?? '';
  const [ai] = await withOwner((sql) => sql<{ service: string; details: { implement?: string[] } }[]>`
    select service, details from consult_requests where id = ${aiId}::uuid`);
  expect(ai?.service).toBe('ai');
  expect([...(ai?.details.implement ?? [])].sort()).toEqual(['admin_dashboards', 'design_map']);
});

test('his CMS sets the call hours: Saturday closed in the CMS is a closed day on the calendar', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('consult-hours');
  await useSession(context, org);
  await asPlatformAdmin(org);
  try {
    await page.goto('/admin/consult');
    const card = page.getByTestId('consult-hours');
    await expect(card).toBeVisible();
    const saturday = card.locator('[data-testid="consult-hours-day"][data-day="6"]');
    await expect(saturday).toHaveAttribute('aria-pressed', 'true');
    await saturday.click();
    await expect(saturday).toHaveAttribute('aria-pressed', 'false');
    await card.getByTestId('consult-hours-save').click();
    await expect.poll(async () => (await withOwner((sql) => sql<{ v: { days: number[] } }[]>`
      select value as v from platform_settings where key = 'consult.callHours'`))[0]?.v.days ?? null).toEqual([1, 2, 3, 4, 5]);

    await page.goto('/consult/ask');
    await pageReady(page);
    await expect(page.getByTestId('consult-cal')).toBeVisible();
    // The Saturday on or after a week from now: drawn closed (it may sit in next month's page).
    const d = new Date(Date.now() + 330 * 60_000 + 7 * 86_400_000);
    d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
    const sat = d.toISOString().slice(0, 10);
    const cell = page.locator(`[data-testid="consult-day"][data-date="${sat}"]`);
    if (await cell.count() === 0) await page.getByRole('button', { name: 'Next month' }).click();
    await expect(cell).toHaveAttribute('data-open', 'false');
    await expect(page.getByTestId('consult-ask')).toContainText('Mon to Fri');
  } finally {
    await withOwner((sql) => sql`update platform_settings set value = ${sql.json(DEFAULT_HOURS)} where key = 'consult.callHours'`);
  }
});
