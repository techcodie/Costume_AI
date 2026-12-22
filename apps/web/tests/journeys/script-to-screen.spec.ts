/**
 * ══ J.1 SCRIPT TO SCREEN — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation and three people, each in their own browser: the
 * designer, the workshop (its desk, Prompt 4b) and the director (a guest on
 * the production, Prompt 8). After each person's first page the walk moves
 * ONLY by clicking: the palette's action, next-step bars, the sidebar, rail
 * chips, Needs you. It never types a URL, so a missing link fails here, at the
 * step that needed it.
 *
 *   1  a production from the palette's action; its profile opens
 *   2  the script uploaded from the next step and parsed; the rail counts
 *      Scenes and Characters
 *   3  a character opened from the rail; "Measure <character>" typed key by
 *      key, the build chosen, the body drawn
 *   4  "Plan <character>'s costumes": a costume with two garments, anchored to
 *      the scene where the character's first costume change begins
 *   5  the costume's next step "Send to a workshop": the form starts with the
 *      costume chosen, and the request shows the fit card snapshot
 *   6  the workshop's desk shows the fit card; it says "Ready for the fitting."
 *      and marks the job done
 *   7  the designer's Needs you lists the delivered costume; it opens, and its
 *      next step is "Review the look"; the look's picture goes up
 *   8  the director approves from their portal; the look reads Approved on the
 *      production, the costume and the character
 *   9  the costume's next step "Record what it cost" opens its ledger; the
 *      invoice is recorded, and the production's Budget section shows it
 *
 * Not walked: step 4's "link a specification garment" — see the build log.
 *
 * Records are addressed by identity — a character's `data-identity`, a
 * costume's id, a request's id, a change key — never by a name, which a script
 * repeats, and never by a position in a list.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { deskFor, withSql } from '../desk-session';
import { clickSideItem, expectBreakdown, fixturePath, type Seeded, seedOrg, signToken, useSession } from '../fixtures';
import { png } from '../moodboard-helpers';

/** A guest of the studio on `projectId` in `role` (Prompt 8), with their own session on it. */
async function guest(org: Seeded, projectId: string, name: string, role: string): Promise<Seeded> {
  return withSql(async (sql) => {
    const [u] = await sql<{ id: string }[]>`insert into users (email, display_name, persona)
      values (${`${name.toLowerCase()}-${randomBytes(4).toString('hex')}@journey.e2e`}, ${name}, ${role}) returning id`;
    const userId = u?.id ?? '';
    await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}::uuid, ${userId}::uuid, 'guest')`;
    await sql`insert into project_members (org_id, project_id, user_id, role) values (${org.orgId}::uuid, ${projectId}::uuid, ${userId}::uuid, ${role})`;
    const [s] = await sql<{ id: string }[]>`insert into sessions (user_id, org_id, secret_hash, expires_at)
      values (${userId}::uuid, ${org.orgId}::uuid, ${randomBytes(32).toString('hex')}, now() + interval '30 days') returning id`;
    return { ...org, projectId, userId, token: signToken(userId, s?.id ?? '') };
  });
}

async function as(browser: Browser, who: Seeded): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  await useSession(context, who);
  return { page: await context.newPage(), close: () => context.close() };
}

test('J.1 script to screen: from a new production to the actual cost, by clicking', async ({ page, context, browser }) => {
  test.setTimeout(240_000);
  const org = await seedOrg('j1-script-to-screen');
  await useSession(context, org);
  // The workshop the studio works with, in its directory (Tailor Network).
  const vendorId = randomUUID();
  const vendorName = 'Needle Row Tailors';
  await withSql((sql) => sql`insert into vendors (id, org_id, name, city, phone, created_by)
    values (${vendorId}, ${org.orgId}, ${vendorName}, 'Mumbai', '+91 98200 11111', ${org.userId}::uuid)`);
  await page.goto('/projects');

  // 1 · New production, from the palette's action. Its profile opens.
  // ⌘K is answered once React has hydrated; the sidebar's menu button is enabled at that moment.
  await expect(page.getByTestId('sidebar-menu')).toBeEnabled();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByTestId('cmdk-input')).toBeFocused();
  await page.locator('[data-result="action:new-production"]').click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  // The teacher's step-by-step wizard (2 December 2026): what it is and its title, then Continue to the review.
  const wiz = page.getByTestId('pc-wizard');
  await wiz.locator('[data-testid="pcw-type"][data-type="feature"]').click();
  await wiz.getByTestId('pcw-title').pressSequentially('Harbour Lights');
  for (let step = 1; step <= 6; step += 1) {
    await wiz.getByTestId('pcw-next').click();
    await expect(wiz).toHaveAttribute('data-step', String(step));
  }
  await wiz.getByTestId('pcw-create').click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
  const production = new URL(page.url()).pathname.split('/').pop() ?? '';

  // 2 · Upload a script, from the next step; the parser parses it.
  const upload = page.locator('[data-testid="next-step"][data-step="upload-script"]');
  await expect(upload).toHaveText(/Upload a script/);
  await upload.click();
  await expect(page).toHaveURL(/\/scene$/);
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
  await page.setInputFiles('[data-testid="file-input"]', fixturePath('pdf-standard.pdf'));
  await expectBreakdown(page);

  // Back to the production by the sidebar and its list — clicks, not a URL.
  await clickSideItem(page, 'projects');
  await page.locator(`a[href="/projects/${production}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${production}$`));
  const rail = page.getByTestId('connected');
  const characters = rail.locator('[data-section="characters"]');
  await expect(characters).toHaveAttribute('data-state', 'ok');
  await expect(rail.locator('[data-section="scenes"]')).not.toHaveAttribute('data-count', '0');
  await expect(characters).not.toHaveAttribute('data-count', '0');

  // 3 · Open a character from the rail, then the next step "Measure <character>".
  const chip = characters.getByTestId('conn-characters-chip').first();
  await expect(chip).toBeVisible();
  const character = await chip.getAttribute('data-identity') ?? '';
  expect(character).toMatch(/^[0-9a-f-]{36}$/);
  await characters.locator(`[data-identity="${character}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}$`));
  const measure = page.locator('[data-testid="next-step"][data-step="measure"]');
  await expect(measure).toHaveText(/Measure /);
  await measure.click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}/measurements$`));
  await page.getByTestId('field-chestCm').pressSequentially('96');
  await page.getByTestId('field-waistCm').pressSequentially('78');
  await page.getByTestId('field-hipsCm').pressSequentially('100');
  // A parsed character has no recorded gender, so nothing is drawn until a build is chosen (D48) —
  // in the Body card at the top of the tab, the one place the body is shown. The typing above is
  // unsaved, so the choice joins it and the form's Save keeps both.
  await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'no-build');
  await page.getByTestId('pc-body').getByTestId('pc-body-show-woman').click();
  await expect(page.getByTestId('field-chestCm')).toHaveValue('96');
  await page.getByTestId('save-measurements').click();
  await expect(page.getByTestId('saved')).toBeVisible();
  await expect(page.getByTestId('body-view')).toHaveAttribute('data-state', 'drawn');

  // 4 · The next step turns to "Plan <character>'s costumes", and opens the character's costumes.
  await page.getByTestId('pc-profile-tab-overview').click();
  const plan = page.locator('[data-testid="next-step"][data-step="plan-costumes"]');
  await expect(plan).toHaveText(/Plan .*’s costumes/);
  await plan.click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}$`));

  /*
   * The costume is anchored to the scene where this character's first costume
   * change begins, so that it IS that change: requests and the ledger match a
   * costume on `c:<CUE>:<scene key>`. Which scenes begin a change comes from
   * the breakdown the request form reads (each change by its key), and the
   * first of them by the parse's own scene order, sorted here.
   */
  const breakdown = await page.request.get('/api/tailor-breakdown');
  expect(breakdown.ok(), 'the production breakdown could not be read').toBe(true);
  const changes = ((await breakdown.json()) as { costumes: { changeKey: string; characterId: string | null; sceneKeys: string[] }[] })
    .costumes.filter((c) => c.characterId === character);
  expect(changes.length, 'the breakdown derived no costume change for this character').toBeGreaterThan(0);
  const starts = await withSql((sql) => sql<{ id: string; key: string; scene_index: number }[]>`
    select s.id::text, 'p:' || s.fingerprint as key, s.scene_index from scenes s
    where s.project_id = ${production}::uuid and 'p:' || s.fingerprint in ${sql(changes.map((c) => c.sceneKeys[0] ?? ''))}
    order by s.scene_index asc, s.id asc`);
  const anchor = starts[0];
  if (anchor === undefined) throw new Error('no costume change of this character begins at a parsed scene');
  const changeKey = changes.find((c) => c.sceneKeys[0] === anchor.key)?.changeKey ?? '';
  expect(changeKey).toMatch(/^c:[^:]+:p:[0-9a-z]+$/);

  // A costume with two garments.
  await expect(page.getByTestId('no-costumes')).toBeVisible();
  await page.getByTestId('new-costume').click();
  await expect(page.getByTestId('costume-item')).toHaveCount(1);
  await page.getByTestId('costume-name').fill('');
  await page.getByTestId('costume-name').pressSequentially('Harbour coat');
  /* The editor's scene options are valued on the scene KEY a costume stores,
     not the row uuid (lib/costume-scene.ts). */
  await page.getByTestId('costume-scene').selectOption(anchor.key);
  await page.getByTestId('slot-top').pressSequentially('Linen shirt');
  await page.getByTestId('slot-bottom').pressSequentially('Wool trousers');
  await expect(page.getByTestId('costume-preview')).toContainText('Linen shirt');
  await expect(page.getByTestId('costume-preview')).toContainText('Wool trousers');
  await page.getByTestId('save-costume').click();
  await expect(page.getByTestId('costume-unsaved')).toHaveCount(0);

  // The costume's own page: its sheet, from the editor.
  await page.getByTestId('preview-sheet-link').click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}/costumes/[0-9a-f-]{36}/sheet$`));
  const costume = new URL(page.url()).pathname.split('/')[4] ?? '';
  expect(costume).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByTestId('costume-sheet')).toBeVisible();
  await expect(page.getByTestId('sheet-component-top')).toHaveText('Linen shirt');
  await expect(page.getByTestId('sheet-component-bottom')).toHaveText('Wool trousers');

  // 5 · Next step "Send to a workshop": the new request starts with this costume chosen.
  const send = page.locator('[data-testid="next-step"][data-step="send-to-workshop"]');
  await expect(send).toHaveText(/Send to a workshop/);
  await send.click();
  await expect(page).toHaveURL(/\/tailor-requests\?new=1&/);
  await expect(page.getByTestId('new-request-open')).toBeEnabled();
  await expect(page.locator(`[data-testid="new-request-costume"][data-change="${changeKey}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-testid="new-request-vendor"] option[value="${vendorId}"]`)).toBeAttached();
  await page.getByTestId('new-request-vendor').selectOption(vendorId);
  await page.getByTestId('new-request-subject').pressSequentially('Harbour coat, made to the fit card');
  await page.getByTestId('new-request-send').click();
  await expect(page).toHaveURL(/\/tailor-requests\/[0-9a-f-]{36}$/);
  const request = new URL(page.url()).pathname.split('/').pop() ?? '';
  await expect(page.getByTestId('request-view')).toHaveAttribute('data-request', request);
  await expect(page.locator('[data-testid="request-item"][data-kind="costume"]')).toHaveCount(1);
  // The fit card as sent: the character's numbers at the moment of sending.
  const sentCard = page.locator(`[data-testid="measurements-sent"][data-character="${character}"]`);
  await expect(sentCard).toHaveCount(1);
  await expect(sentCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '96.0');
  await expect(sentCard.getByTestId('measurements-sent-date')).toBeVisible();

  // 6 · As the workshop: the desk shows the fit card. "Ready for the fitting." — and the job is done.
  const desk = await deskFor(browser, { org, vendorId, vendorName });
  try {
    const card = desk.shop.locator(`[data-testid="request-card"][data-request="${request}"]`);
    await expect(card).toHaveCount(1);
    await card.click();
    await expect(desk.shop.getByTestId('request-view')).toHaveAttribute('data-request', request);
    const deskCard = desk.shop.locator(`[data-testid="measurements-sent"][data-character="${character}"]`);
    await expect(deskCard).toHaveCount(1);
    await expect(deskCard.getByTestId('fit-card-row-chestCm')).toHaveAttribute('data-cm', '96.0');
    await expect(desk.shop.getByTestId('request-view-status')).toBeEnabled();
    await desk.shop.getByTestId('quick-reply').filter({ hasText: 'Ready for the fitting.' }).click();
    await expect(desk.shop.getByTestId('reply-body')).toHaveValue('Ready for the fitting.');
    await desk.shop.getByTestId('reply-send').click();
    await expect(desk.shop.locator('[data-testid="request-message"][data-author="workshop"]')).toHaveCount(1);
    await desk.shop.getByTestId('request-view-status').selectOption('done');
    await expect(desk.shop.getByTestId('request-view-status')).toHaveValue('done');
  } finally {
    await desk.shopContext.close();
  }

  // 7 · As the designer: Needs you lists the delivered costume. Open it, then "Review the look".
  await page.getByTestId('bell-button').click();
  const delivered = page.getByTestId('needs-you-short').locator('[data-testid="needs-source"][data-source="delivered"]');
  await expect(delivered).toHaveAttribute('data-state', 'ok');
  const waiting = delivered.locator(`[data-testid="needs-item"][data-item="${costume}"]`);
  await expect(waiting).toHaveCount(1);
  await expect(waiting.getByTestId('needs-chip')).toHaveAttribute('data-state', 'linked');
  await waiting.getByTestId('needs-chip').click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}/costumes/${costume}/sheet$`));
  const review = page.locator('[data-testid="next-step"][data-step="review-look"]');
  await expect(review).toHaveText(/Review the look/);
  await review.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${production}/looks\\?`));
  await expect(page.getByTestId('lrv-review')).toHaveAttribute('data-look', costume);
  await page.getByTestId('lrv-upload').setInputFiles({ name: 'harbour-coat.png', mimeType: 'image/png', buffer: png(12, 16, [40, 60, 90]) });
  await expect(page.getByTestId('lrv-image')).toBeVisible();

  // 8 · As the director: approve, from their own portal.
  const director = await as(browser, await guest(org, production, 'Mira', 'director'));
  try {
    await director.page.goto('/portal/reviews');
    const theirs = director.page.locator(`[data-testid="portal-production"][data-project="${production}"]`);
    await expect(theirs).toHaveCount(1);
    await theirs.click();
    await director.page.locator(`[data-testid="lrv-look"][data-look="${costume}"]`).click();
    await expect(director.page.getByTestId('lrv-review')).toHaveAttribute('data-look', costume);
    await director.page.getByTestId('lrv-approve').click();
    await expect(director.page.getByTestId('lrv-status')).toHaveText('Approved');
  } finally {
    await director.close();
  }

  // The look reads Approved on the production, the costume and the character — read again by clicking.
  // The production's first page (the teacher's project view, 2 December 2026) carries its Connected panel.
  await page.getByTestId('project-tab-overview').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${production}$`));
  const onProduction = page.getByTestId('connected').locator(`[data-section="costumes"] li[data-item="${costume}"]`);
  await expect(onProduction).toContainText('Approved');
  await onProduction.getByTestId('conn-costumes-chip').click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}/costumes/${costume}/sheet$`));
  await expect(page.getByTestId('connected').locator(`[data-section="look-review"] li[data-item="${costume}"]`)).toContainText('Approved');
  await page.getByTestId('connected').locator(`[data-section="character"] [data-identity="${character}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}$`));
  const onCharacter = page.getByTestId('connected').locator(`[data-section="costumes"] li[data-item="${costume}"]`);
  await expect(onCharacter).toContainText('Approved');

  // 9 · As the designer: the costume's next step "Record what it cost" opens its ledger.
  await onCharacter.getByTestId('conn-costumes-chip').click();
  await expect(page).toHaveURL(new RegExp(`/characters/${character}/costumes/${costume}/sheet$`));
  const cost = page.locator('[data-testid="next-step"][data-step="record-cost"]');
  await expect(cost).toHaveText(/Record what it cost/);
  await cost.click();
  await expect(page).toHaveURL(/\/costume\?change=/);
  await expect(page.getByTestId('costume-detail')).toBeVisible();
  const ledger = page.getByTestId('wardrobe-ledger');
  await expect(ledger.getByTestId('wardrobe-empty')).toBeVisible();
  await ledger.getByTestId('wardrobe-amount').pressSequentially('1850000');
  await ledger.getByTestId('wardrobe-date').fill('2026-11-20');
  await ledger.getByTestId('wardrobe-payee').pressSequentially(vendorName);
  await ledger.getByTestId('wardrobe-reference').pressSequentially('NRT-2211');
  await ledger.getByTestId('wardrobe-save').click();
  await expect(ledger.getByTestId('wardrobe-row')).toHaveCount(1);
  const [spent] = await withSql((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from wardrobe_spend where change_key = ${changeKey} and amount_minor = 1850000`);
  expect(spent?.n, 'the invoice was not recorded against this costume’s change').toBe(1);

  // The production's Budget section shows the actual.
  await clickSideItem(page, 'projects');
  await page.locator(`a[href="/projects/${production}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${production}$`));
  await expect(page.getByTestId('connected').locator('[data-section="budget"]').getByTestId('conn-budget-actual-INR')).toContainText('18,500');
});
