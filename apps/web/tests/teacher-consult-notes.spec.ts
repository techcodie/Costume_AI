/**
 * THE TEACHER'S CONSULT US, SCHEDULE A CALL AND NOTEPAD (his 30 November
 * frame; 0152, 0153) — each write read back from the database, each change the
 * platform team makes read back where the person reads it.
 *
 * Text is typed key by key (more than one character), so a field that lost
 * focus on its first keystroke would fail here.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

import { cutOffAtRight } from './cut-off';
import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { consultMenuItem } from '../lib/consult';

async function asPlatformAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${org.userId}::uuid`);
}

async function type(page: Page, testid: string, text: string): Promise<void> {
  await page.getByTestId(testid).click();
  await page.getByTestId(testid).pressSequentially(text);
}

test('Consult us: his five services, a request sent and read back, and the team’s answer is what the person reads', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('consult-flow');
  await useSession(context, org);
  await page.goto('/consult');
  await pageReady(page);
  // His five, by key, in his menu's words.
  await expect(page.getByTestId('consult-service')).toHaveCount(5);
  for (const key of ['design', 'merchandise', 'scripts', 'ai', 'ask']) {
    await expect(page.locator(`[data-testid="consult-service"][data-service="${key}"] h3`)).toHaveText(consultMenuItem(key)?.label ?? '(missing)');
  }
  await expect(page.getByTestId('consult-mine-none')).toBeVisible();

  await page.locator('[data-testid="consult-service"][data-service="merchandise"]').click();
  await expect(page).toHaveURL(/\/consult\/merchandise$/);
  await expect(page.getByTestId('consult-form-page')).toHaveAttribute('data-service', 'merchandise');
  // A required answer left out is said before anything is sent.
  await type(page, 'consult-message', 'Totes and tees for the premiere crew.');
  await type(page, 'consult-name', 'Ira Sen');
  await page.getByTestId('consult-send').click();
  await expect(page.getByTestId('consult-problem')).toHaveText('Answer “What to make”.');
  expect(await withOwner((sql) => sql`select 1 from consult_requests where org_id = ${org.orgId}::uuid`)).toHaveLength(0);

  await type(page, 'consult-production', 'Monsoon Letters');
  await type(page, 'consult-budget', '₹4–5 lakh');
  await type(page, 'consult-q-items', 'Tote bags and tees');
  await type(page, 'consult-q-pieces', '1200');
  await type(page, 'consult-phone', '+91 22 4000 1234');
  await page.getByTestId('consult-send').click();
  const sent = page.getByTestId('consult-sent');
  await expect(sent).toBeVisible();
  const id = await sent.getAttribute('data-request') ?? '';
  const [row] = await withOwner((sql) => sql<{ service: string; production_name: string; budget: string; details: unknown; contact_name: string; contact_phone: string; status: string; mail_id: string | null; confirmation_mail_id: string | null }[]>`
    select service, production_name, budget, details, contact_name, contact_phone, status, mail_id, confirmation_mail_id from consult_requests where id = ${id}::uuid`);
  expect(row).toMatchObject({
    service: 'merchandise', production_name: 'Monsoon Letters', budget: '₹4–5 lakh', details: { items: 'Tote bags and tees', pieces: 1200 },
    contact_name: 'Ira Sen', contact_phone: '+91 22 4000 1234', status: 'new',
  });
  // The care team's mail and the copy to the person, both queued with the row.
  const mails = await withOwner((sql) => sql<{ id: string; subject: string }[]>`
    select id, subject from mail_outbox where id = any(${[row?.mail_id ?? '', row?.confirmation_mail_id ?? '']}::uuid[]) order by subject`);
  expect(mails.map((m) => m.subject)).toEqual(['Consult us — Manufacture movie merchandise', 'Your CostumeAI request — Manufacture movie merchandise']);

  // Your requests: this one, by its id, and where it has got to.
  await page.getByTestId('consult-back').click();
  const mine = page.locator(`[data-testid="consult-mine-row"][data-request="${id}"]`);
  await expect(mine).toHaveAttribute('data-status', 'new');

  // The platform team sends the next update from sir's Consult us requests page (0168); the person reads the same step.
  await asPlatformAdmin(org);
  await page.goto('/admin/consult');
  const queued = page.locator(`[data-testid="cms-table-cs"] tr[data-row="${id}"]`);
  await expect(queued).toContainText('Merchandise');
  await queued.click();
  await expect(page.getByTestId('consult-drawer')).toBeVisible();
  await expect(page.locator('[data-testid="consult-progress"] [data-step="Received"]')).toHaveAttribute('data-done', 'true');
  await expect(page.locator('[data-testid="consult-progress"] [data-step="In review"]')).toHaveAttribute('data-done', 'false');
  await page.getByTestId('consult-next').click();
  await expect(queued).toContainText('In review');
  const [moved] = await withOwner((sql) => sql<{ status: string }[]>`select status from consult_requests where id = ${id}::uuid`);
  expect(moved?.status).toBe('in_review');
  // The update went to the address the person gave, as an email (WhatsApp and SMS have no provider yet).
  const updates = await withOwner((sql) => sql<{ channel: string; status: string }[]>`
    select m.channel, m.status from cms_messages m join consult_requests r on r.contact_email = m.to_address
    where r.id = ${id}::uuid and m.template = 'Update: step moved' order by m.created_at`);
  expect(updates.map((m) => m.channel)).toEqual(['Email']);
  await page.goto('/consult');
  await expect(mine).toHaveAttribute('data-status', 'in_review');
  await expect(mine.getByTestId('consult-mine-status')).toHaveText('In review — the team is reading it');
  await expect(mine.getByTestId('consult-mine-steps')).toHaveAttribute('data-at', '1');
});

test('Schedule a call from the Support panel: his 15-minute slot, and the team’s decision read back on Customer care', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('call-flow');
  await useSession(context, org);
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('care-strip-care').click();
  await page.getByTestId('support-schedule-call').click();
  await expect(page).toHaveURL(/\/care\?call=1#call$/);
  await expect(page.getByTestId('ask-call-date')).toBeFocused();
  await expect(page.getByTestId('ask-call-length')).toHaveValue('15');
  await type(page, 'ask-call-name', 'Ira Sen');
  await page.getByTestId('ask-call-write').click();
  await expect(page.getByTestId('ask-call-sent')).toBeVisible();
  const row = page.getByTestId('care-call-row');
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute('data-state', 'requested');
  const id = await row.getAttribute('data-call') ?? '';
  const [stored] = await withOwner((sql) => sql<{ minutes: number; decision: string | null }[]>`select minutes, decision from call_requests where id = ${id}::uuid`);
  expect(stored).toEqual({ minutes: 15, decision: null });

  // Sir's Consult us requests page (0168): the call moves along his steps; Scheduled is what Customer care reads as confirmed.
  await asPlatformAdmin(org);
  await page.goto('/admin/consult');
  const call = page.locator(`[data-testid="cms-table-cs"] tr[data-row="${id}"]`);
  await expect(call).toContainText('Call booking');
  await call.click();
  for (const step of ['In review', 'Quoted', 'Scheduled']) {
    await page.getByTestId('consult-next').click();
    await expect(call).toContainText(step);
  }
  const [moved] = await withOwner((sql) => sql<{ status: string; decision: string | null }[]>`select status, decision from call_requests where id = ${id}::uuid`);
  expect(moved).toEqual({ status: 'scheduled', decision: 'confirmed' });
  await page.goto('/care');
  const mineCall = page.locator(`[data-testid="care-call-row"][data-call="${id}"]`);
  await expect(mineCall).toHaveAttribute('data-state', 'confirmed');
  await expect(mineCall.getByTestId('care-call-steps')).toHaveAttribute('data-at', '3');
});

/** Take the id of the note a save created from the server's answer: a note by identity, never by its place on the page. */
async function savedNote(page: Page, click: () => Promise<void>): Promise<string> {
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/notes'),
    click(),
  ]);
  expect(answer.status()).toBe(201);
  return ((await answer.json()) as { note: { id: string } }).note.id;
}

test('the Notepad (his 4 December design): typed and tagged from the studio, shown as a checklist, found by search and production, pinned first, printed and removed', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('notepad-flow');
  await useSession(context, org);
  const vesna = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized) values (${org.orgId}, ${org.projectId}::uuid, 'VESNA', 'VESNA') returning id`)[0]?.id ?? '');
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('studio-notepad').click();
  await expect(page).toHaveURL(/\/notes\?new=1$/);
  await expect(page.getByTestId('notepad-text')).toBeFocused();
  // Typed key by key: a field that lost focus on its first keystroke would keep one letter.
  const box = page.getByTestId('notepad-text');
  await box.pressSequentially('Fitting notes');
  await box.press('Enter');
  await box.pressSequentially('Second fitting. Take in the waist 2 cm.');
  await box.press('Enter');
  await box.pressSequentially('  - press the hem');
  await expect(page.getByTestId('notepad-preview')).toContainText('Fitting notes');
  // Tagged from the studio, from the API's own lists: the production, then its character.
  await page.getByTestId('notepad-tag-btn').click();
  await page.locator(`[data-testid="notepad-tag-option"][data-kind="project"][data-id="${org.projectId}"]`).click();
  await page.locator('[data-testid="notepad-cat"][data-kind="character"]').click();
  await page.locator(`[data-testid="notepad-tag-option"][data-kind="character"][data-id="${vesna}"]`).click();
  await expect(page.getByTestId('notepad-chip')).toHaveCount(2);
  await page.locator('[data-testid="notepad-format"][data-format="checklist"]').click();
  const first = await savedNote(page, () => page.getByTestId('notepad-send').click());
  // Sent: the side document opens on its Output, the note's own words as a checklist.
  await expect(page.getByTestId('note-editor')).toHaveAttribute('data-note', first);
  await expect(page).toHaveURL(new RegExp(`/notes\\?note=${first}$`));
  await expect(page.getByTestId('note-output').locator('li')).toHaveText(['Fitting notes', 'Second fitting.', 'Take in the waist 2 cm.', 'press the hem']);
  const [row] = await withOwner((sql) => sql<{ title: string | null; body: string; project_id: string; user_id: string; format: string }[]>`
    select title, body, project_id, user_id, format from notepad_notes where id = ${first}::uuid`);
  expect(row).toEqual({ title: null, body: 'Fitting notes\nSecond fitting. Take in the waist 2 cm.\n  - press the hem', project_id: org.projectId, user_id: org.userId, format: 'checklist' });
  expect(await withOwner((sql) => sql`select 1 from notepad_note_tags where note_id = ${first}::uuid`)).toHaveLength(2);
  // Downloaded as it reads.
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('note-download').click()]);
  expect(file.suggestedFilename()).toBe('Fitting_notes.md');
  expect(await readFile(await file.path(), 'utf8')).toBe('- [ ] Fitting notes\n- [ ] Second fitting.\n- [ ] Take in the waist 2 cm.\n- [ ] press the hem\n');

  // A second note, kept with "Save only", then pinned from its side document: it comes first.
  await page.getByTestId('note-close').click();
  await box.pressSequentially('Call the dyer about the indigo batch.');
  const second = await savedNote(page, () => page.getByTestId('notepad-save-only').click());
  const rows = page.getByTestId('note-row');
  await expect(rows).toHaveCount(2);
  await page.locator(`[data-testid="note-row"][data-note="${second}"]`).click();
  await page.getByTestId('note-tab-in').click();
  await page.getByTestId('note-pinned').check();
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-saved')).toContainText('Saved');
  await expect(rows.first()).toHaveAttribute('data-note', second);

  // Search asks the API; a production narrows it; "no production" too.
  await page.getByTestId('note-close').click();
  await page.getByTestId('notes-search').pressSequentially('indigo');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-note', second);
  await page.getByTestId('notes-search').fill('');
  await expect(rows).toHaveCount(2);
  await page.getByTestId('notes-filter-production').selectOption(org.projectId);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-note', first);
  await page.getByTestId('notes-filter-production').selectOption('none');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-note', second);
  await page.getByTestId('notes-filter-production').selectOption('');

  // At a phone's width nothing scrolls sideways, nothing in the composer is cut off at the edge (its last button,
  // "Save and open", was), and a note opens across the whole screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('notepad-send')).toBeVisible();
  await expect.poll(() => cutOffAtRight(page, '[data-testid="notepad-composer"]')).toEqual([]);
  await page.locator(`[data-testid="note-row"][data-note="${first}"]`).click();
  await expect(page.getByTestId('note-editor')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Printed: its first line as the title, and the note as typed.
  await page.getByTestId('note-print').click();
  await expect(page.getByTestId('note-print-sheet')).toHaveAttribute('data-note', first);
  await expect(page.getByTestId('note-print-title')).toHaveText('Fitting notes');
  await expect(page.getByTestId('note-print-body')).toHaveText('Fitting notes\nSecond fitting. Take in the waist 2 cm.\n  - press the hem', { useInnerText: true });
  // On a phone's screen its details fit: two columns, and a long value wraps (in four, one ran past the edge).
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(() => cutOffAtRight(page, '[data-testid="note-print-sheet"]')).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Removed, after the confirmation.
  await page.goto(`/notes?note=${second}`);
  page.once('dialog', (d) => { void d.accept(); });
  await page.getByTestId('note-delete').click();
  await expect(page.locator(`[data-testid="note-row"][data-note="${second}"]`)).toHaveCount(0);
  expect(await withOwner((sql) => sql`select 1 from notepad_notes where id = ${second}::uuid`)).toHaveLength(0);
});

/** One transparent pixel, a real PNG: the studio checks a picture's first bytes, so a name alone is not one. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('the Notepad’s "Attach a file" (0201): a picture is uploaded and kept on the note, opened from it, counted on its card, and taken off', async ({ page, context }) => {
  const org = await seedOrg('notepad-files');
  await useSession(context, org);
  const note = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into notepad_notes (org_id, user_id, title, body, format) values (${org.orgId}::uuid, ${org.userId}::uuid, 'Swatches', 'The indigo batch.', 'bullets') returning id`)[0]?.id ?? '');
  await page.goto(`/notes?note=${note}`);
  await expect(page.getByTestId('note-editor')).toHaveAttribute('data-note', note);
  await page.getByTestId('note-tab-in').click();
  await expect(page.getByTestId('note-file')).toHaveCount(0);

  const [attached] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/notes/${note}/files`),
    page.getByTestId('note-file-input').setInputFiles({ name: 'swatch.png', mimeType: 'image/png', buffer: PIXEL }),
  ]);
  expect(attached.status()).toBe(200);
  await expect(page.getByTestId('note-files-said')).toHaveText('swatch.png attached.');
  await expect(page.getByTestId('note-file')).toHaveCount(1);
  await expect(page.getByTestId('note-file-open')).toHaveText('swatch.png');
  // Read back from the rows: the studio's file, uploaded by the author, and the note's link to it.
  const [link] = await withOwner((sql) => sql<{ file_id: string; name: string; kind: string; by: string }[]>`
    select nf.file_id, f.original_name as name, f.kind, f.created_by as by
    from notepad_note_files nf join org_files f on f.id = nf.file_id where nf.note_id = ${note}::uuid`);
  expect(link).toMatchObject({ name: 'swatch.png', kind: 'picture', by: org.userId });
  await expect(page.locator(`[data-testid="note-file"][data-file="${link?.file_id ?? ''}"]`)).toHaveCount(1);
  // The card says how many.
  await expect(page.locator(`[data-testid="note-row"][data-note="${note}"]`).getByTestId('note-files-count')).toHaveText('1 file');

  // Opened: a new tab on the stored file's signed address.
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('note-file-open').click()]);
  await expect.poll(() => tab.url()).toContain('X-Amz-Signature');
  await tab.close();

  // Taken off: the note's link goes, the studio's file stays.
  const [removed] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'DELETE' && new URL(r.url()).pathname === `/api/notes/${note}/files/${link?.file_id ?? ''}`),
    page.getByTestId('note-file-remove').click(),
  ]);
  expect(removed.status()).toBe(200);
  await expect(page.getByTestId('note-file')).toHaveCount(0);
  await expect(page.getByTestId('note-files-said')).toHaveText('swatch.png taken off the note.');
  await expect(page.locator(`[data-testid="note-row"][data-note="${note}"]`).getByTestId('note-files-count')).toHaveCount(0);
  expect(await withOwner((sql) => sql`select 1 from notepad_note_files where note_id = ${note}::uuid`)).toHaveLength(0);
  expect(await withOwner((sql) => sql`select 1 from org_files where id = ${link?.file_id ?? ''}::uuid`)).toHaveLength(1);
});

/** A stand-in for the browser's speech recognition: the test says what was heard. */
interface HeardEvent { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }
interface StandIn { onresult: ((e: HeardEvent) => void) | null }

test('the Notepad’s microphone: what is heard is added to the note; a browser with no speech recognition is told so', async ({ page, context }) => {
  const org = await seedOrg('notepad-dictation');
  await useSession(context, org);
  await page.addInitScript(() => {
    class StandInRecognition {
      continuous = false; interimResults = false; lang = '';
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      start(): void { (window as unknown as { __heard: StandInRecognition }).__heard = this; }
      stop(): void { this.onend?.(); }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = StandInRecognition;
  });
  await page.goto('/notes');
  await pageReady(page);
  const mic = page.getByTestId('notepad-mic');
  await expect(mic).toBeEnabled();
  await page.getByTestId('notepad-text').pressSequentially('Fabric to-do:');
  await mic.click();
  await expect(mic).toHaveAttribute('data-listening', 'yes');
  const hear = async (isFinal: boolean, transcript: string): Promise<void> => {
    await page.evaluate(({ isFinal: f, transcript: t }) => {
      (window as unknown as { __heard: StandIn }).__heard.onresult?.({ resultIndex: 0, results: [{ isFinal: f, 0: { transcript: t } }] });
    }, { isFinal, transcript });
  };
  // Still being heard: in the preview, not yet in the note. Heard: added to the note.
  await hear(false, 'wool melton');
  await expect(page.getByTestId('notepad-partial')).toHaveText('wool melton');
  await expect(page.getByTestId('notepad-text')).toHaveValue('Fabric to-do:');
  await hear(true, 'wool melton for the greatcoats');
  await expect(page.getByTestId('notepad-text')).toHaveValue('Fabric to-do: wool melton for the greatcoats');
  await mic.click();
  await expect(mic).toHaveAttribute('data-listening', 'no');

  // A browser without speech recognition: the microphone says so and does nothing.
  const plain = await context.newPage();
  await plain.addInitScript(() => {
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, name, { value: undefined, configurable: true });
  });
  await plain.goto('/notes');
  await pageReady(plain);
  await expect(plain.getByTestId('notepad-mic')).toBeDisabled();
  await expect(plain.getByTestId('notepad-mic')).toHaveAttribute('title', 'Dictation is not available in this browser');
  await plain.close();
});

test('signed out, Consult us shows his services and how to reach the team, and the Notepad asks to sign in', async ({ page }) => {
  await page.goto('/consult');
  await expect(page.getByTestId('consult-signed-out')).toBeVisible();
  await expect(page.getByTestId('consult-service')).toHaveCount(5);
  await expect(page.getByTestId('no-session')).toBeVisible();
  await page.goto('/notes');
  await expect(page.getByTestId('no-session')).toBeVisible();
});
