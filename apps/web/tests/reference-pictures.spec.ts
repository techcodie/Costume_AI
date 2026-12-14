/**
 * SIR'S REFERENCE PICTURES (14 Dec 2026; 0227), in the browser: the consent form, the guard around a mood board's
 * pictures, and a person's own Pinterest tab shown by Pinterest's embed.
 *
 * What a web page cannot do is not tested as if it could: no test here claims a screenshot is blocked. The guard is
 * tested for what it does do — the mark with the person's name on it, right-click and dragging refused, saving and
 * printing turned off, and the pictures blurred while the window is away or a screenshot key is pressed. The portal's
 * refusal of a reference picture is the database's (0227) and is tested through the API's real routes in
 * apps/api/test/reference-pictures.test.ts.
 *
 * Every picture is found by its id (data-image-id) and every link by its id (data-link); every write is read back
 * from the database.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { randomBytes } from 'node:crypto';

import { REFERENCE_CONSENT_VERSION, seedOrg, signToken, useSession, type Seeded } from './fixtures';
import { openMoodboards, png, seedBoard, setDisplayName, uploadTo, withOwner } from './moodboard-helpers';
import { pinitStub } from './pinterest-stub';

/** The prevented-ness of one event, dispatched on the element exactly as the browser would. */
async function prevented(target: Locator, type: 'contextmenu' | 'dragstart'): Promise<boolean> {
  return target.evaluate((el, t) => {
    const e = t === 'dragstart' ? new DragEvent(t, { bubbles: true, cancelable: true }) : new MouseEvent(t, { bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e.defaultPrevented;
  }, type);
}

async function consentsOf(org: Seeded): Promise<string[]> {
  const rows = await withOwner((sql) => sql<{ version: string }[]>`
    select version from reference_consents where org_id = ${org.orgId}::uuid and user_id = ${org.userId}::uuid order by version`);
  return rows.map((r) => r.version);
}

/** The consent read has come back when the mark carries the person's name; until then the page has not decided anything. */
async function consentRead(page: Page, name: string): Promise<void> {
  await expect(page.getByTestId('ref-guard').getByTestId('ref-mark-page')).toHaveAttribute('style', new RegExp(encodeURIComponent(name)));
}

test.describe("sir's reference pictures", () => {
  test('the consent form is asked once per person, recorded with its version, and not asked again', async ({ page, context }) => {
    const org = await seedOrg('ref-consent');
    await setDisplayName(org, 'Vesna Designer');
    await useSession(context, org);
    // useSession records the consent for every other spec; this one meets the form.
    await withOwner((sql) => sql`delete from reference_consents where user_id = ${org.userId}::uuid`);
    expect(await consentsOf(org)).toEqual([]);

    await openMoodboards(page);
    const form = page.getByTestId('ref-consent');
    await expect(form.getByRole('dialog', { name: 'Before you work with pictures here' })).toBeVisible();
    await expect(form).toContainText('cannot be published');
    await expect(form).toContainText('Do not screenshot or photograph them.');
    const accept = form.getByTestId('ref-consent-accept');
    await expect(accept).toBeDisabled();
    await form.getByTestId('ref-consent-check').check();
    await accept.click();
    await expect(form).toHaveCount(0);
    expect(await consentsOf(org)).toEqual([REFERENCE_CONSENT_VERSION]);

    // The page, the API and this suite name one version of the words.
    const said = await page.request.get('/api/reference-consent');
    expect(said.status()).toBe(200);
    expect(await said.json()).toMatchObject({ version: REFERENCE_CONSENT_VERSION, accepted: true, name: 'Vesna Designer' });

    // Opened again: the read comes back (the mark has the name) and the form is not there.
    await openMoodboards(page);
    await consentRead(page, 'Vesna Designer');
    await expect(page.getByTestId('ref-consent')).toHaveCount(0);
    expect(await consentsOf(org)).toEqual([REFERENCE_CONSENT_VERSION]);
  });

  test('a mood board picture carries the mark with the person\'s name, and cannot be right-clicked, dragged out, saved or printed', async ({ page, context }) => {
    test.setTimeout(90_000);
    const org = await seedOrg('ref-guard');
    await setDisplayName(org, 'Vesna Designer');
    await seedBoard(org, 'Guarded board');
    await useSession(context, org);
    await openMoodboards(page);
    await consentRead(page, 'Vesna Designer');
    const id = await uploadTo(page, 'Guarded board', png(40, 30, [120, 40, 40]));
    const picture = page.locator(`[data-testid="moodboards-image"][data-image-id="${id}"] img`);
    await expect(picture).toBeVisible();

    const guard = page.getByTestId('ref-guard');
    const notice = guard.getByTestId('ref-guard-notice');
    expect(await prevented(picture, 'contextmenu')).toBe(true);
    await expect(notice).toHaveText('Right-click is turned off here: these pictures are for reference only.');
    expect(await prevented(picture, 'dragstart')).toBe(true);
    // A text field keeps its own menu (paste, spelling).
    const field = guard.getByTestId('moodboards-new-name');
    await expect(field).toBeVisible();
    expect(await prevented(field, 'contextmenu')).toBe(false);

    await picture.hover();
    await page.keyboard.press('ControlOrMeta+s');
    await expect(notice).toHaveText('Saving is turned off on this page.');
    await page.keyboard.press('ControlOrMeta+p');
    await expect(notice).toHaveText('Printing is turned off on this page.');

    // Printed anyway, from the browser's menu: the pictures are left out and the sheet says so.
    await page.emulateMedia({ media: 'print' });
    await expect(picture).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await expect(picture).toBeVisible();

    // Away from the window, or a screenshot key: the pictures blur. Nothing claims the screenshot was stopped.
    await expect(guard).toHaveAttribute('data-veiled', 'false');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(guard).toHaveAttribute('data-veiled', 'true');
    await expect(picture).toHaveCSS('filter', /blur/);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(guard).toHaveAttribute('data-veiled', 'false');
    await page.keyboard.press('PrintScreen');
    await expect(guard).toHaveAttribute('data-veiled', 'true');
    await expect(notice).toHaveText('Screenshots of reference pictures are not allowed.');
    await expect(guard).toHaveAttribute('data-veiled', 'false', { timeout: 5_000 });
  });

  test('a person\'s own Pinterest tab shows a pasted pin in Pinterest\'s frame, unmarked, and only to them', async ({ page, context, browser }) => {
    test.setTimeout(90_000);
    const org = await seedOrg('ref-pinterest-own');
    await useSession(context, org);
    await pinitStub(context);
    await page.goto('/moodboards?view=pinterest');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    const links = page.getByTestId('pinterest-links');
    await expect(links.getByTestId('pinterest-links-empty')).toBeVisible();

    await links.getByTestId('pinterest-link-input').fill('Look at this https://in.pinterest.com/pin/striped-cape--4242/sent/?invite_code=abc');
    await links.getByTestId('pinterest-link-add').click();
    await expect(links.getByTestId('pinterest-link')).toHaveCount(1);
    const [kept] = await withOwner((sql) => sql<{ id: string; kind: string; url: string; reference_board_id: string | null }[]>`
      select id, kind, url, reference_board_id from pinterest_links where org_id = ${org.orgId}::uuid`);
    expect(kept).toMatchObject({ kind: 'pin', url: 'https://www.pinterest.com/pin/4242/', reference_board_id: null });

    const shown = links.locator(`[data-testid="pinterest-link"][data-link="${kept?.id ?? ''}"]`);
    await expect(shown.getByTestId('pinterest-embed-frame')).toHaveAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
    const drawn = shown.frameLocator('[data-testid="pinterest-embed-frame"]').getByTestId('pinit-stub');
    await expect(drawn).toHaveAttribute('data-pin-do', 'embedPin');
    await expect(drawn).toHaveAttribute('data-url', 'https://www.pinterest.com/pin/4242/');
    // Pinterest's rules: a pin is never covered or marked. This view carries no mark at all.
    await expect(page.getByTestId('ref-mark-page')).toHaveCount(0);
    await expect(page.getByTestId('ref-mark')).toHaveCount(0);

    // A colleague's own tab is their own: they see none of it.
    const colleague = await withOwner(async (sql) => {
      const [u] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`dragutin-${org.orgId}@e2e.test`}, 'Dragutin Milosavljevic') returning id`;
      await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${u?.id ?? ''}, 'designer')`;
      const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
        values (${u?.id ?? ''}, ${org.orgId}, ${randomBytes(32).toString('hex')}, now() + interval '1 day') returning id`;
      return { userId: u?.id ?? '', sessionId: s?.id ?? '' };
    });
    expect(colleague.userId).not.toBe('');
    const theirs = await browser.newContext();
    try {
      await useSession(theirs, { ...org, userId: colleague.userId, token: signToken(colleague.userId, colleague.sessionId) });
      const other = await theirs.newPage();
      const r = await other.request.get('/api/pinterest-links');
      expect(r.status()).toBe(200);
      expect(await r.json()).toEqual({ links: [] });
    } finally {
      await theirs.close();
    }
  });
});
