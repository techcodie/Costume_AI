/**
 * SIR'S MARKETING (14 December, 0215) — what an admin does in the CMS's
 * Marketing group reaches the people it is for, and the way out works.
 * Fresh orgs; the admin is made by SQL as cms-site.spec.ts does.
 *
 * Asserted, each where it lands:
 *   - a CSV list imported in Audiences and lists can be picked in a
 *     newsletter; sent, its one person's mail is in the outbox with their
 *     name filled in and their own unsubscribe link; that link, opened signed
 *     out, unsubscribes them, and the next campaign to the same list counts
 *     nobody;
 *   - the newsletter switch in Settings → Privacy subscribes and unsubscribes
 *     the person, as the database records it;
 *   - an email built in the email designer, block by block, is saved into
 *     Email templates, and "Use" opens a campaign with it;
 *   - a WhatsApp campaign is kept as a draft, and the screen says sending
 *     waits for a provider.
 *
 * Templates, lists and contacts are the platform's, shared by every test:
 * each test removes what it made.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  return org;
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
}

test('a newsletter to an imported list carries a working unsubscribe link', async ({ page, context, browser }) => {
  const a = await admin('cms-mk-send');
  await useSession(context, a);
  const tag = randomUUID().slice(0, 8);
  const email = `vesna-${tag}@studio.example`;
  const listName = `Fashion week ${tag}`;
  try {
    await open(page, '/admin/mkaud');
    await page.getByTestId('mk-aud-import').click();
    const dialog = page.getByTestId('mk-import-dialog');
    await dialog.locator('#mki_n').pressSequentially(listName);
    await page.getByTestId('mk-import-text').pressSequentially(`Vesna,${email},98,Pune`);
    await expect(page.getByTestId('mk-import-summary')).toContainText('1 good rows');
    await page.getByTestId('mk-import-go').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: '1 contacts imported' })).toHaveCount(1);
    const [list] = await withOwner(async (sql) => sql<{ id: string }[]>`select id from marketing_lists where name = ${listName}`);
    expect(list).toBeDefined();
    const listId = list?.id ?? '';
    await expect(page.locator(`[data-testid="mk-list"][data-list="${listId}"]`)).toContainText('1');

    await open(page, '/admin/mkemail');
    await page.getByTestId('cms-add-mkc').click();
    await page.getByTestId('mk-name').pressSequentially(`December letter ${tag}`);
    await page.getByTestId('mk-subject').pressSequentially('Hello {name}');
    await page.getByTestId('mk-html').fill('');
    await page.getByTestId('mk-html').pressSequentially('<p>Hi {name}, the December lookbook is up.</p>');
    await page.getByTestId('mk-groups-Users').click();
    await page.getByTestId('mk-sub-any').click();
    await page.getByTestId(`mk-list-${listId}`).click();
    await expect(page.getByTestId('mk-count-n')).toHaveText('1');
    await page.getByTestId('mk-send').click();
    await page.getByTestId('mk-send-confirm').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Sent to 1 people' })).toHaveCount(1);

    const mails = await withOwner(async (sql) => sql<{ subject: string; html_body: string | null }[]>`
      select subject, html_body from mail_outbox where to_email = ${email}`);
    expect(mails).toHaveLength(1);
    expect(mails[0]?.subject).toBe('Hello Vesna');
    const html = mails[0]?.html_body ?? '';
    expect(html).toContain('Hi Vesna, the December lookbook is up.');
    const token = /\/unsubscribe\?t=([0-9a-f]{32})/.exec(html)?.[1] ?? null;
    expect(token).not.toBeNull();

    const visitor = await browser.newContext();
    try {
      const vp = await visitor.newPage();
      await vp.goto(`/unsubscribe?t=${token ?? ''}`);
      await expect(vp.getByTestId('unsub')).toHaveAttribute('data-state', 'not_subscribed');
      await vp.getByTestId('unsub-go').click();
      await expect(vp.getByTestId('unsub-done')).toBeVisible();
    } finally {
      await visitor.close();
    }
    const [contact] = await withOwner(async (sql) => sql<{ out: boolean }[]>`
      select unsubscribed_at is not null as out from marketing_contacts where email = ${email}`);
    expect(contact?.out).toBe(true);

    await open(page, '/admin/mkemail');
    await page.getByTestId('cms-add-mkc').click();
    await page.getByTestId('mk-groups-Users').click();
    await page.getByTestId('mk-sub-any').click();
    await page.getByTestId(`mk-list-${listId}`).click();
    await expect(page.getByTestId('mk-count-n')).toHaveText('0');
  } finally {
    await withOwner(async (sql) => {
      await sql`delete from cms_messages where to_address = ${email}`;
      await sql`delete from mail_outbox where to_email = ${email}`;
      await sql`delete from marketing_campaigns where name = ${`December letter ${tag}`}`;
      await sql`delete from marketing_contacts where email = ${email}`;
      await sql`delete from marketing_lists where name = ${listName}`;
    });
  }
});

test('the newsletter switch in Settings subscribes and unsubscribes the person', async ({ page, context }) => {
  const m = await seedOrg('cms-mk-switch');
  await useSession(context, m);
  const [me] = await withOwner(async (sql) => sql<{ email: string }[]>`select email from users where id = ${m.userId}::uuid`);
  const email = (me?.email ?? '').toLowerCase();
  try {
    await page.goto('/settings?tab=privacy');
    const sw = page.getByTestId('settings-newsletter-switch');
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await sw.click();
    await expect(page.getByTestId('settings-newsletter-said')).toHaveText('Subscribed.');
    const state = async (): Promise<{ sub: boolean; out: boolean } | undefined> => (await withOwner(async (sql) => sql<{ sub: boolean; out: boolean }[]>`
      select subscribed_at is not null as sub, unsubscribed_at is not null as out from marketing_contacts where email = ${email}`))[0];
    expect(await state()).toEqual({ sub: true, out: false });

    await page.reload();
    await expect(page.getByTestId('settings-newsletter-switch')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('settings-newsletter-switch').click();
    await expect(page.getByTestId('settings-newsletter-said')).toHaveText('Unsubscribed. No more newsletters or offers.');
    expect(await state()).toEqual({ sub: false, out: true });
  } finally {
    await withOwner(async (sql) => { await sql`delete from marketing_contacts where email = ${email}`; });
  }
});

test('an email built with blocks is saved as a template and used in a campaign', async ({ page, context }) => {
  const a = await admin('cms-mk-design');
  await useSession(context, a);
  const name = `Lookbook letter ${randomUUID().slice(0, 8)}`;
  try {
    await open(page, '/admin/mktpl');
    await page.getByTestId('mk-tpl-design').click();
    await expect(page.getByTestId('edz-canvas')).toBeVisible();
    await expect(page.getByTestId('edz-block')).toHaveCount(0);
    await page.getByTestId('edz-add-heading').click();
    await expect(page.getByTestId('edz-block')).toHaveCount(1);
    const words = page.getByTestId('edzf-text');
    await words.fill('');
    await words.pressSequentially('December lookbook');
    await expect(words).toHaveValue('December lookbook');
    await expect(page.getByTestId('edz-block')).toContainText('December lookbook');

    await page.getByTestId('edz-save').click();
    const form = page.getByTestId('cms-form');
    await form.locator('[data-fk="name"]').fill('');
    await form.locator('[data-fk="name"]').pressSequentially(name);
    await page.getByTestId('cms-form-save').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Template saved' })).toHaveCount(1);
    const [tpl] = await withOwner(async (sql) => sql<{ id: string; html: string; blocks: number }[]>`
      select id, html, jsonb_array_length(design -> 'blocks')::int as blocks from marketing_templates where name = ${name}`);
    expect(tpl?.blocks).toBe(1);
    expect(tpl?.html).toContain('December lookbook');

    await open(page, '/admin/mktpl');
    const card = page.locator(`[data-testid="mk-tpl-card"][data-tpl="${tpl?.id ?? ''}"]`);
    await expect(card).toContainText('designed');
    await card.getByTestId('mk-tpl-use').click();
    await expect(page.getByTestId('mk-composer')).toBeVisible();
    await expect(page.getByTestId('mk-html')).toHaveValue(/December lookbook/);
  } finally {
    await withOwner(async (sql) => { await sql`delete from marketing_templates where name = ${name}`; });
  }
});

test('a WhatsApp campaign is kept as a draft, and the screen says why it cannot be sent', async ({ page, context }) => {
  const a = await admin('cms-mk-wa');
  await useSession(context, a);
  const name = `Profile reminder ${randomUUID().slice(0, 8)}`;
  try {
    await open(page, '/admin/mkwa');
    await expect(page.getByTestId('mk-wa-provider')).toContainText('Sending waits for a WhatsApp provider');
    await page.getByTestId('cms-add-mkw').click();
    await page.getByTestId('mk-wa-name').pressSequentially(name);
    await page.getByTestId('mk-wa-msg').fill('');
    await page.getByTestId('mk-wa-msg').pressSequentially('Hi {name}, your fitting is on Friday.');
    await expect(page.getByTestId('mk-wa-bubble')).toHaveText('Hi Aanya, your fitting is on Friday.');
    await expect(page.getByRole('button', { name: 'Send or schedule' })).toBeDisabled();
    await page.getByTestId('mk-wa-draft').click();
    await expect(page.getByTestId('cms-toast').filter({ hasText: 'Draft saved' })).toHaveCount(1);
    const rows = await withOwner(async (sql) => sql<{ status: string; message: string }[]>`
      select status, message from marketing_campaigns where name = ${name} and channel = 'whatsapp'`);
    expect(rows).toEqual([{ status: 'draft', message: 'Hi {name}, your fitting is on Friday.' }]);
  } finally {
    await withOwner(async (sql) => { await sql`delete from marketing_campaigns where name = ${name}`; });
  }
});
