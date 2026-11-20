/**
 * preview36 PHASE 6: A FREELANCER'S PROFILE — HIRE, MESSAGES, DOCUMENTS &
 * NOTES, CHARGES.
 *
 * What is asserted: Hire records a real job on the production chosen, read
 * back from the database with its talent, production and budget, and says it
 * sent nothing; a message is kept in this browser and the panel says the
 * person does not receive it, offering their real email; a document, the
 * notes and a charge (typed key by key, keyed by id) are saved for the team —
 * a second browser context reads them (Update 5, Prompt 5).
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('hire records a real job; messages, documents, notes and charges are kept and say so', async ({ page, context, browser }) => {
  const org = await seedOrg('talent-x');
  await useSession(context, org);
  const talent = await withOwner(async (sql) => {
    const [t] = await sql<{ id: string }[]>`
      insert into talent_profiles (org_id, name, role, email, phone, created_by)
      values (${org.orgId}, 'Wren Hollis', 'surface_design', 'wren@prints.example', '+91 98200 11223', ${org.userId}::uuid) returning id`;
    return t?.id ?? '';
  });

  await page.goto(`/graphic-designers/${talent}`);
  await expect(page.getByTestId('talent-profile')).toBeVisible();

  // Hire: a real job, on the production chosen.
  await expect(page.getByTestId('talent-hire-project')).toHaveValue(org.projectId);
  await page.getByTestId('talent-hire-brief').pressSequentially('Ikat motifs for the wedding sequence');
  await page.getByTestId('talent-hire-budget').pressSequentially('₹60,000');
  await page.getByTestId('talent-hire-date').fill('2026-12-12');
  await page.getByTestId('talent-hire-save').click();
  await expect(page.getByTestId('talent-hire-brief')).toHaveValue('');
  const jobs = await withOwner((sql) => sql<{ title: string; status: string; project_id: string; budget_note: string; brief: string }[]>`
    select title, status, project_id::text, budget_note, brief from talent_jobs where talent_id = ${talent}::uuid`);
  expect(jobs).toEqual([{
    title: 'Ikat motifs for the wedding sequence', status: 'in_progress', project_id: org.projectId, budget_note: '₹60,000',
    brief: 'Ikat motifs for the wedding sequence\n\nNeeded by 2026-12-12.',
  }]);

  // Messages: sent to their email, with where each mail is (Update 5, Prompt 7), their answer to your inbox.
  await page.getByTestId('talent-message-text').pressSequentially('Can you send swatches by Friday?');
  await page.getByTestId('talent-message-send').click();
  await expect(page.getByTestId('talent-message')).toHaveCount(1);
  await expect(page.getByTestId('talent-message').getByTestId('mail-state')).toHaveAttribute('data-status', /queued|sending|sent/);
  await expect(page.getByTestId('talent-message-note')).toContainText('Sent to wren@prints.example; their answer comes back to your own inbox.');
  await expect(page.getByTestId('talent-message-note').getByRole('link', { name: 'wren@prints.example' })).toHaveAttribute('href', 'mailto:wren@prints.example');

  // Documents, notes and a charge.
  await page.getByTestId('talent-doc-add').setInputFiles({ name: 'rate-card.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% Motif: 4,000 each\n%%EOF\n') });
  await expect(page.getByTestId('talent-doc')).toHaveCount(1);
  await page.getByTestId('talent-notes').pressSequentially('Quick on revisions; prefers briefs by email.');
  await page.getByTestId('talent-charge-add').click();
  await expect(page.getByTestId('talent-charge')).toHaveCount(1);
  await page.getByTestId('talent-charge-service').pressSequentially('Repeat print');
  await page.getByTestId('talent-charge-amount').pressSequentially('₹4,000');
  await expect(page.getByTestId('talent-charge-service')).toHaveValue('Repeat print');
  // Saved for the team (Update 5, Prompt 5): wait for the server to hold the last keystroke, not for a timer.
  await expect.poll(async () => {
    const body = await (await page.request.get(`/api/kept/talent/${talent}`)).json() as { charges?: { charge: string }[]; notes?: { body: string }[] };
    return [body.charges?.[0]?.charge, body.notes?.[0]?.body];
  }).toEqual(['₹4,000', 'Quick on revisions; prefers briefs by email.']);

  await page.reload();
  await expect(page.getByTestId('talent-message')).toContainText('Can you send swatches by Friday?');
  await expect(page.getByTestId('talent-doc')).toContainText('rate-card.pdf');
  await expect(page.getByTestId('talent-notes')).toHaveValue('Quick on revisions; prefers briefs by email.');
  await expect(page.getByTestId('talent-charge-service')).toHaveValue('Repeat print');
  await expect(page.getByTestId('talent-charge-amount')).toHaveValue('₹4,000');

  // A second browser context reads the documents, notes, charges and the message: all of it is the team's now.
  const other = await browser.newContext();
  try {
    await useSession(other, org);
    const elsewhere = await other.newPage();
    await elsewhere.goto(`/graphic-designers/${talent}`);
    await expect(elsewhere.getByTestId('talent-doc')).toContainText('rate-card.pdf');
    await expect(elsewhere.getByTestId('talent-notes')).toHaveValue('Quick on revisions; prefers briefs by email.');
    await expect(elsewhere.getByTestId('talent-charge-amount')).toHaveValue('₹4,000');
    await expect(elsewhere.getByTestId('talent-message')).toContainText('Can you send swatches by Friday?');
  } finally {
    await other.close();
  }
});
