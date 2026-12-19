/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): FILE A DESIGN, HIS SEVEN-STEP FILING DOSSIER.
 *
 * What is typed is kept (it is read back through the API and survives a reload); pictures are shrunk, uploaded and
 * found by their sha; rows are found by their row id, so a row removed above the one being typed in leaves the typing
 * where it was; the totals, the readiness bar and the route move as the dossier is typed; the dossier exports, and a
 * review request is kept with whom it went to while the packet downloads.
 *
 * Every text field is typed a whole word at a time, key by key: a field keyed by its own content passes a one-letter
 * test and loses the second letter (CLAUDE.md, the third shape).
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type APIRequestContext, type Download, type Locator, type Page } from '@playwright/test';

import { LAW_TEXT_MAX, type Dossier, type LawStateRead, type Review } from '../lib/fashion-law/contract';
import { pageReady, seedOrg, useSession } from './fixtures';

async function state(request: APIRequestContext): Promise<LawStateRead> {
  const r = await request.get('/api/fashion-law/state');
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as LawStateRead;
}

/** Another tab's save: the stored dossier with a change, based on the version stored now, as that tab's saver sends it. */
async function saveFromAnotherTab(request: APIRequestContext, change: (d: Dossier) => Dossier): Promise<void> {
  const now = await state(request);
  const r = await request.put('/api/fashion-law/drafts/dossier', { data: { body: change(now.dossier), basedOn: now.versions.dossier } });
  expect(r.status(), await r.text()).toBe(200);
}

async function openFile(page: Page, label: string): Promise<void> {
  await useSession(page.context(), await seedOrg(label));
  await page.goto('/fashion-law#file-a-design');
  await pageReady(page);
  await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'file');
  await expect(page.getByTestId('fl-file-body')).toBeVisible();
}

const stepButton = (page: Page, name: string): Locator => page.locator(`[data-testid="fl-file-step"][data-step="${name}"]`);

async function goStep(page: Page, name: string): Promise<void> {
  await stepButton(page, name).click();
  await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', name);
  await expect(stepButton(page, name)).toHaveAttribute('aria-current', 'step');
}

const ready = (page: Page): Locator => page.getByTestId('fl-file-ready');

/** A small JPEG drawn in the page: a ground colour and a white square, so two colours are two different pictures. */
async function jpeg(page: Page, ground: string): Promise<Buffer> {
  const b64 = await page.evaluate((colour) => {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 320;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.fillStyle = colour;
    g.fillRect(0, 0, 240, 320);
    g.fillStyle = '#ffffff';
    g.fillRect(60, 80, 90, 120);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1] ?? '';
  }, ground);
  return Buffer.from(b64, 'base64');
}

/** Adds one picture and returns the sha the API kept it by, from the upload's own answer. */
async function addPicture(page: Page, name: string, bytes: Buffer): Promise<string> {
  const uploaded = page.waitForResponse((r) => r.url().endsWith('/api/fashion-law/images') && r.request().method() === 'POST');
  await page.getByTestId('fl-view-file').setInputFiles({ name, mimeType: 'image/jpeg', buffer: bytes });
  const r = await uploaded;
  expect(r.status(), await r.text()).toBeLessThan(300);
  const { sha } = (await r.json()) as { sha: string };
  expect(sha).toMatch(/^[0-9a-f]{64}$/);
  return sha;
}

async function downloaded(d: Download): Promise<Buffer> {
  const path = await d.path();
  return readFile(path);
}

test.describe('File a design', () => {
  test('the matter and basics are kept as typed: the readiness bar moves, and a reload brings them back', async ({ page }) => {
    await openFile(page, 'fl-file-keep');
    // His seven steps, in his order; the matter first. A blank dossier is 20% ready (his screenshot): article and the
    // disclosure line are done before anything is typed.
    await expect(page.getByTestId('fl-file-step')).toHaveCount(7);
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Your matter');
    await expect(ready(page)).toHaveAttribute('data-percent', '20');
    await expect(ready(page)).toContainText('20% ready');

    await page.getByTestId('fl-m-name').pressSequentially('Festive marigold kurta');
    await expect(page.getByTestId('fl-m-name')).toHaveValue('Festive marigold kurta');
    await expect(page.getByTestId('fl-m-name')).toBeFocused();
    // Named but not dated: the matter check is not done yet.
    await expect(ready(page)).toHaveAttribute('data-percent', '20');
    await page.getByTestId('fl-m-date').fill('2026-12-10');
    await expect(ready(page)).toHaveAttribute('data-percent', '30');
    await page.getByTestId('fl-m-event').pressSequentially('Buyer preview in Jaipur');
    await page.getByTestId('fl-m-notes').pressSequentially('Can the border be registered on its own?');

    await page.getByTestId('fl-file-next').click();
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Basics');
    await page.getByTestId('fl-d-title').pressSequentially('Marigold block-print kurta');
    await expect(ready(page)).toHaveAttribute('data-percent', '30');
    await page.getByTestId('fl-d-applicant').pressSequentially('Marigold Studio');
    await expect(ready(page)).toHaveAttribute('data-percent', '40');
    await page.getByTestId('fl-d-article').selectOption('Printed or woven fabric');
    await page.getByTestId('fl-d-class').selectOption('05');

    // Kept: read back through the API, not from the page.
    await expect.poll(async () => {
      const d = (await state(page.request)).dossier;
      return [d.matter.name, d.matter.date, d.matter.event, d.matter.notes, d.title, d.applicant, d.article, d.cls];
    }).toEqual(['Festive marigold kurta', '2026-12-10', 'Buyer preview in Jaipur', 'Can the border be registered on its own?',
      'Marigold block-print kurta', 'Marigold Studio', 'Printed or woven fabric', '05']);
    await expect(page.getByTestId('fl-file-save')).toHaveAttribute('data-status', 'saved');

    await page.reload();
    await pageReady(page);
    await expect(page.getByTestId('fl-m-name')).toHaveValue('Festive marigold kurta');
    await expect(page.getByTestId('fl-m-date')).toHaveValue('2026-12-10');
    await expect(page.getByTestId('fl-m-notes')).toHaveValue('Can the border be registered on its own?');
    await expect(ready(page)).toHaveAttribute('data-percent', '40');
    await goStep(page, 'Basics');
    await expect(page.getByTestId('fl-d-title')).toHaveValue('Marigold block-print kurta');
    await expect(page.getByTestId('fl-d-article')).toHaveValue('Printed or woven fabric');
    await expect(page.getByTestId('fl-d-class')).toHaveValue('05');
  });

  test('pictures are added and labelled Front then Back, shown from the API, captioned and removed by identity', async ({ page }) => {
    await openFile(page, 'fl-file-views');
    await goStep(page, 'Images');
    await expect(page.getByTestId('fl-view')).toHaveCount(0);

    const front = await addPicture(page, 'front.jpg', await jpeg(page, '#c0392b'));
    await expect(page.getByTestId('fl-view')).toHaveCount(1);
    const back = await addPicture(page, 'back.jpg', await jpeg(page, '#1f4e9c'));
    expect(back).not.toBe(front);
    await expect(page.getByTestId('fl-view')).toHaveCount(2);

    const view = (sha: string): Locator => page.locator(`[data-testid="fl-view"][data-sha="${sha}"]`);
    await expect(view(front).getByTestId('fl-view-label')).toHaveValue('Front');
    await expect(view(back).getByTestId('fl-view-label')).toHaveValue('Back');
    // Shown: the picture came back from the API and was decoded.
    for (const sha of [front, back]) {
      const img = view(sha).getByTestId('fl-view-img');
      await expect(img).toHaveAttribute('src', `/api/fashion-law-image/${sha}`);
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0))).toBeGreaterThan(0);
    }

    // Front and back added: that check is done; four images are still wanted.
    await goStep(page, 'Route');
    await expect(page.locator('[data-testid="fl-check"][data-check="views"]')).toHaveAttribute('data-done', 'yes');
    await expect(page.locator('[data-testid="fl-check"][data-check="images"]')).toHaveAttribute('data-done', 'no');
    await goStep(page, 'Images');

    await view(back).getByTestId('fl-view-cap').pressSequentially('Hem border detail');
    await expect(view(back).getByTestId('fl-view-cap')).toHaveValue('Hem border detail');
    await expect(view(back).getByTestId('fl-view-cap')).toBeFocused();

    await view(front).getByTestId('fl-view-remove').click();
    await expect(page.getByTestId('fl-view')).toHaveCount(1);
    await expect(view(front)).toHaveCount(0);
    await expect(view(back).getByTestId('fl-view-label')).toHaveValue('Back');
    await expect(view(back).getByTestId('fl-view-cap')).toHaveValue('Hem border detail');

    await expect.poll(async () => (await state(page.request)).dossier.views.map((v) => [v.sha, v.label, v.cap]))
      .toEqual([[back, 'Back', 'Hem border detail']]);
  });

  test('the creation record totals live, and rows are found by their row id: removing one above keeps the typing', async ({ page }) => {
    await openFile(page, 'fl-file-rows');
    await goStep(page, 'Creation record');

    const hours = (phase: string): Locator => page.locator(`[data-testid="fl-hours"][data-phase="${phase}"]`);
    await hours('Research').pressSequentially('12');
    await expect(page.getByTestId('fl-total-hours')).toHaveText('12');
    await hours('Sketching').pressSequentially('2.5');
    await expect(page.getByTestId('fl-total-hours')).toHaveText('14.5');

    // Materials: one blank row to start.
    const mats = page.getByTestId('fl-mat');
    await expect(mats).toHaveCount(1);
    const first = await mats.getAttribute('data-row');
    if (first === null) throw new Error('a material row has no row id');
    const mat = (rid: string): Locator => page.locator(`[data-testid="fl-mat"][data-row="${rid}"]`);
    await mat(first).getByTestId('fl-mat-m').pressSequentially('Cotton cambric');
    await mat(first).getByTestId('fl-mat-c').pressSequentially('450');
    await expect(page.getByTestId('fl-total-cost')).toHaveText('₹450');

    await page.getByTestId('fl-mat-add').click();
    await expect(mats).toHaveCount(2);
    const rids = await mats.evaluateAll((els) => els.map((e) => e.getAttribute('data-row') ?? ''));
    const second = rids.find((r) => r !== first);
    if (second === undefined || second === '') throw new Error('the added row has no row id of its own');

    // Typing in the second row: a row added below and the row above removed, while the focus stays in it. The clicks
    // are dispatched, so the focus is not moved by them — only by the page, if it remounts the row.
    const typing = mat(second).getByTestId('fl-mat-m');
    await typing.pressSequentially('Silk');
    await page.getByTestId('fl-mat-add').dispatchEvent('click');
    await expect(mats).toHaveCount(3);
    await expect(typing).toBeFocused();
    await mat(first).getByTestId('fl-mat-remove').dispatchEvent('click');
    await expect(mats).toHaveCount(2);
    await expect(mat(first)).toHaveCount(0);
    await expect(typing).toBeFocused();
    await page.keyboard.type(' organza');
    await expect(typing).toHaveValue('Silk organza');
    await mat(second).getByTestId('fl-mat-c').pressSequentially('1,200');
    await expect(page.getByTestId('fl-total-cost')).toHaveText('₹1,200');

    // The evidence log, the same way.
    const log = page.getByTestId('fl-log');
    await expect(log).toHaveCount(1);
    const l1 = await log.getAttribute('data-row');
    if (l1 === null) throw new Error('a log line has no row id');
    const line = (rid: string): Locator => page.locator(`[data-testid="fl-log"][data-row="${rid}"]`);
    await line(l1).getByTestId('fl-log-d').fill('2026-11-02');
    await line(l1).getByTestId('fl-log-t').pressSequentially('First sketch saved');
    await page.getByTestId('fl-log-add').click();
    await expect(log).toHaveCount(2);
    const l2 = (await log.evaluateAll((els) => els.map((e) => e.getAttribute('data-row') ?? ''))).find((r) => r !== l1);
    if (l2 === undefined || l2 === '') throw new Error('the added line has no row id of its own');
    await line(l2).getByTestId('fl-log-d').fill('2026-11-20');
    const what = line(l2).getByTestId('fl-log-t');
    await what.pressSequentially('Sample');
    await line(l1).getByTestId('fl-log-remove').dispatchEvent('click');
    await expect(log).toHaveCount(1);
    await expect(what).toBeFocused();
    await page.keyboard.type(' approved by the buyer');
    await expect(what).toHaveValue('Sample approved by the buyer');

    await expect.poll(async () => {
      const d = (await state(page.request)).dossier;
      return { research: d.hours.Research, sketching: d.hours.Sketching, mats: d.mats.map((x) => [x.m, x.c]), log: d.log.map((x) => [x.d, x.t]) };
    }).toEqual({ research: '12', sketching: '2.5', mats: [['Silk organza', '1,200'], ['', '']], log: [['2026-11-20', 'Sample approved by the buyer']] });

    // The readiness bar moved with them: hours and materials are done, one dated line is not two.
    await goStep(page, 'Route');
    await expect(page.locator('[data-testid="fl-check"][data-check="hours"]')).toHaveAttribute('data-done', 'yes');
    await expect(page.locator('[data-testid="fl-check"][data-check="materials"]')).toHaveAttribute('data-done', 'yes');
    await expect(page.locator('[data-testid="fl-check"][data-check="evidence"]')).toHaveAttribute('data-done', 'no');
    await expect(ready(page)).toHaveAttribute('data-percent', '40');
    // Fix goes to the step that fixes it.
    await page.locator('[data-testid="fl-check"][data-check="evidence"]').getByTestId('fl-check-fix').click();
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Creation record');
  });

  test('the route step names the right levels for a design already shown, and its chapters open the reader', async ({ page }) => {
    await openFile(page, 'fl-file-route');
    await goStep(page, 'Basics');
    await page.getByTestId('fl-d-creators').pressSequentially('Asha Rao and Ravi Menon');
    await page.getByTestId('fl-d-disclosed').fill('2026-11-20');
    await page.getByTestId('fl-d-venue').pressSequentially('Instagram');
    await page.getByTestId('fl-d-volume').pressSequentially('500');
    await page.getByTestId('fl-d-logo').check();

    await goStep(page, 'Route');
    const route = (id: string): Locator => page.locator(`[data-testid="fl-route"][data-route="${id}"]`);
    await expect(page.getByTestId('fl-route')).toHaveCount(5);
    // Sir's levels for 500 pieces, shown on Instagram, carrying a logo, made by two people.
    const expected: [string, string, 'warn' | 'go'][] = [
      ['design', 'Best fit', 'warn'], ['copyright', 'Automatic', 'warn'], ['trademark', 'Best fit', 'go'],
      ['ownership', 'Do this now', 'warn'], ['abroad', 'Plan', 'go'],
    ];
    for (const [id, level, tone] of expected) {
      await expect(route(id).getByTestId('fl-route-level')).toHaveText(level);
      await expect(route(id)).toHaveAttribute('data-tone', tone);
    }
    await expect(route('design')).toContainText('You first showed this on 20 Nov 2026 (Instagram).');
    await expect(route('copyright')).toContainText('more than 50 articles');

    await route('design').locator('[data-testid="fl-route-chapter"][data-chapter="DA-4"]').click();
    await expect(page.getByTestId('fl-reader')).toHaveAttribute('data-chapter', 'DA-4');
    await page.getByTestId('fl-reader-close').click();
    await expect(page.getByTestId('fl-reader')).toHaveCount(0);

    // Not shown and a one-off: the design route reads as intact and optional.
    await goStep(page, 'Basics');
    await page.getByTestId('fl-d-disclosed').fill('');
    await page.getByTestId('fl-d-volume').fill('');
    await page.getByTestId('fl-d-volume').pressSequentially('12');
    await goStep(page, 'Route');
    await expect(route('design').getByTestId('fl-route-level')).toHaveText('Optional');
    await expect(route('design')).toHaveAttribute('data-tone', 'go');
    await expect(route('design')).toContainText('Not shown yet, so novelty is intact.');
    await expect(route('copyright')).toHaveAttribute('data-tone', 'go');
  });

  test('the dossier exports as a PDF; Send for review keeps the request and downloads the packet', async ({ page }) => {
    await openFile(page, 'fl-file-send');
    await page.getByTestId('fl-m-name').pressSequentially('Monsoon print capsule');
    await goStep(page, 'Basics');
    await page.getByTestId('fl-d-title').pressSequentially('Monsoon rain print');
    await goStep(page, 'Dossier');
    await expect(page.getByTestId('fl-dossier-preview')).toContainText('Monsoon rain print');

    const pdf = page.waitForEvent('download');
    await page.getByTestId('fl-dossier-export').locator('button[data-format="pdf"]').click();
    const file = await pdf;
    expect(file.suggestedFilename()).toBe('design-filing-dossier-monsoon-rain-print.pdf');
    expect((await downloaded(file)).subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // To the Styleit team, the recipient first chosen; the words say where it goes.
    const to = (id: string): Locator => page.locator(`[data-testid="fl-send-to"][data-recipient="${id}"]`);
    await expect(to('styleit')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fl-send-where')).toContainText('review inbox');
    await page.getByTestId('fl-send-note').pressSequentially('Please confirm the class');
    const sent = page.waitForResponse((r) => r.url().endsWith('/api/fashion-law/reviews') && r.request().method() === 'POST');
    const packet = page.waitForEvent('download');
    await page.getByTestId('fl-send-go').click();
    const answer = await sent;
    expect(answer.status(), await answer.text()).toBe(201);
    const styleit = ((await answer.json()) as { review: Review }).review;
    const sentFile = await packet;
    // His file name: the title and the line under it, cut to 48 characters.
    expect(sentFile.suggestedFilename()).toBe('review-request-monsoon-rain-print-for-styleit-te.pdf');
    expect((await downloaded(sentFile)).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(page.getByTestId('fl-toast')).toHaveText('Request saved under Saved');
    await expect(page.getByTestId('fl-send-note')).toHaveValue('');

    const kept = (await state(page.request)).reviews.find((r) => r.id === styleit.id);
    expect(kept).toMatchObject({ recipient: 'styleit', status: 'sent', matterName: 'Monsoon print capsule', title: 'Monsoon rain print', note: 'Please confirm the class' });

    // To a lawyer: nothing is sent; the packet is downloaded for the person to send.
    await to('lawyer').click();
    await expect(to('lawyer')).toHaveAttribute('aria-pressed', 'true');
    await expect(to('styleit')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('fl-send-where')).toContainText('Nothing is sent to a lawyer from here');
    const sentToLawyer = page.waitForResponse((r) => r.url().endsWith('/api/fashion-law/reviews') && r.request().method() === 'POST');
    const lawyerPacket = page.waitForEvent('download');
    await page.getByTestId('fl-send-go').click();
    const lawyerAnswer = await sentToLawyer;
    expect(lawyerAnswer.status(), await lawyerAnswer.text()).toBe(201);
    const lawyer = ((await lawyerAnswer.json()) as { review: Review }).review;
    expect((await lawyerPacket).suggestedFilename()).toBe('review-request-monsoon-rain-print-for-a-lawyer.pdf');
    const reviews = (await state(page.request)).reviews;
    expect(reviews.find((r) => r.id === lawyer.id)).toMatchObject({ recipient: 'lawyer', status: 'downloaded' });
    expect(reviews.find((r) => r.id === styleit.id)).toMatchObject({ recipient: 'styleit', status: 'sent' });
  });

  test('a review with no matter named goes to step one to name it, sending nothing', async ({ page }) => {
    await openFile(page, 'fl-file-unnamed');
    let posted = 0;
    page.on('request', (r) => { if (r.url().endsWith('/api/fashion-law/reviews') && r.method() === 'POST') posted += 1; });
    await goStep(page, 'Dossier');
    await page.getByTestId('fl-send-go').click();
    await expect(page.getByTestId('fl-toast')).toHaveText('Name your matter first.');
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Your matter');
    await expect(page.getByTestId('fl-m-name')).toBeFocused();
    expect(posted).toBe(0);

    // The API's own refusal, in its words, does the same (a stored dossier whose matter has no name).
    await page.route('**/api/fashion-law/reviews', (route) => route.fulfill({ status: 400, json: { error: 'Name your matter first.' } }));
    await page.getByTestId('fl-m-name').pressSequentially('Kalamkari jacket');
    await goStep(page, 'Dossier');
    await page.getByTestId('fl-send-go').click();
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Your matter');
    await expect(page.getByTestId('fl-toast')).toHaveText('Name your matter first.');
    await expect(page.getByTestId('fl-m-name')).toBeFocused();
    expect(posted).toBe(1);
  });

  test('the Law library’s New matter opens step one with the name ready: on a first visit, and from another step', async ({ page }) => {
    await useSession(page.context(), await seedOrg('fl-file-new-matter'));
    await page.goto('/fashion-law');
    await pageReady(page);
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'lib');
    await expect(page.getByTestId('fl-lib')).toBeVisible();

    // File a design has never been drawn: the hand-off draws it, at step one, with the name focused.
    await page.getByTestId('fl-matter-new').click();
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'file');
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Your matter');
    await expect(page.getByTestId('fl-m-name')).toBeFocused();
    // Typed straight at the keyboard, so the focus is where a person types, not only reported there.
    await page.keyboard.type('Monsoon prints');
    await expect(page.getByTestId('fl-m-name')).toHaveValue('Monsoon prints');

    // The tab is kept on another step; New matter brings it back to step one, the name focused again.
    await goStep(page, 'Dossier');
    await page.getByTestId('fl-tabbtn-lib').click();
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'lib');
    await page.getByTestId('fl-matter-new').click();
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'file');
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Your matter');
    await expect(page.getByTestId('fl-m-name')).toBeFocused();
    await expect(page.getByTestId('fl-m-name')).toHaveValue('Monsoon prints');
  });

  test('Start a new design asks first, then puts the named matter aside and clears the form', async ({ page }) => {
    await openFile(page, 'fl-file-new');
    await page.getByTestId('fl-m-name').pressSequentially('Monsoon prints');
    await page.getByTestId('fl-m-date').fill('2026-12-01');
    await goStep(page, 'Basics');
    await page.getByTestId('fl-d-title').pressSequentially('Rain drop border');
    await expect.poll(async () => (await state(page.request)).dossier.title).toBe('Rain drop border');
    const before = (await state(page.request)).dossier.matter.id;

    await goStep(page, 'Dossier');
    await page.getByTestId('fl-new').click();
    const asking = page.getByTestId('fl-new-asking');
    await expect(asking).toContainText('“Monsoon prints” is put aside');
    await expect(page.getByTestId('fl-new-confirm')).toBeFocused();
    // Keeping it changes nothing.
    await page.getByTestId('fl-new-cancel').click();
    await expect(asking).toHaveCount(0);
    await expect(page.getByTestId('fl-dossier-preview')).toContainText('Rain drop border');

    await page.getByTestId('fl-new').click();
    await page.getByTestId('fl-new-confirm').click();
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Your matter');
    await expect(page.getByTestId('fl-m-name')).toHaveValue('');
    await expect(page.getByTestId('fl-m-name')).toBeFocused();
    await expect(ready(page)).toHaveAttribute('data-percent', '20');
    await goStep(page, 'Basics');
    await expect(page.getByTestId('fl-d-title')).toHaveValue('');

    // The matter is put aside under its own id, the matter Law library shows as a chip; the dossier has a new one.
    const after = await state(page.request);
    expect(after.dossier.matter.id).not.toBe(before);
    expect(after.dossier.matter.name).toBe('');
    expect(after.dossier.title).toBe('');
    expect(after.matters.find((m) => m.id === before)).toMatchObject({ name: 'Monsoon prints', date: '2026-12-01' });

    // And a reload shows the blank dossier, not the one put aside.
    await page.reload();
    await pageReady(page);
    await expect(page.getByTestId('fl-m-name')).toHaveValue('');
  });

  test('a file that is not a picture is listed by its name only, and its chip says so; a picture is uploaded', async ({ page }) => {
    await openFile(page, 'fl-file-name-only');
    await expect(page.getByTestId('fl-m-file-hint')).toHaveText('Only pictures are uploaded. Any other file is listed by its name only, so keep the file itself.');
    const uploaded = page.waitForResponse((r) => r.url().endsWith('/api/fashion-law/images') && r.request().method() === 'POST');
    await page.getByTestId('fl-m-file').setInputFiles([
      { name: 'brief.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 a brief') },
      { name: 'swatch.jpg', mimeType: 'image/jpeg', buffer: await jpeg(page, '#2e86c1') },
    ]);
    expect((await uploaded).status()).toBeLessThan(300);
    const chips = page.getByTestId('fl-m-filechip');
    await expect(chips).toHaveCount(2);
    const pdf = page.locator('[data-testid="fl-m-filechip"][data-name-only="yes"]');
    const picture = page.locator('[data-testid="fl-m-filechip"][data-name-only="no"]');
    await expect(pdf).toHaveText(/brief\.pdf.*listed by name only, not uploaded/);
    await expect(picture).toContainText('swatch.jpg');
    await expect(picture).not.toContainText('listed by name only');
    // What is stored says the same: the PDF has no picture, the image has one.
    await expect.poll(async () => (await state(page.request)).dossier.matter.files.map((f) => [f.n, f.sha === null]).sort()).toEqual([['brief.pdf', true], ['swatch.jpg', false]]);
  });

  test('every field takes at most what the API keeps: a longer paste stops there, and that is what is stored', async ({ page }) => {
    await openFile(page, 'fl-file-limits');
    const limit = async (field: Locator, max: number): Promise<void> => { await expect(field).toHaveAttribute('maxlength', String(max)); };
    const id = (testId: string): Locator => page.getByTestId(testId);

    await limit(id('fl-m-name'), LAW_TEXT_MAX.matter.name);
    await limit(id('fl-m-event'), LAW_TEXT_MAX.matter.event);
    await limit(id('fl-m-notes'), LAW_TEXT_MAX.matter.notes);
    // A paste longer than the field takes stops at the limit: what the page shows is what the API keeps.
    await id('fl-m-notes').focus();
    await page.keyboard.insertText('n'.repeat(LAW_TEXT_MAX.matter.notes + 50));
    await expect(id('fl-m-notes')).toHaveValue('n'.repeat(LAW_TEXT_MAX.matter.notes));
    await expect.poll(async () => (await state(page.request)).dossier.matter.notes.length).toBe(LAW_TEXT_MAX.matter.notes);

    await goStep(page, 'Basics');
    for (const [testId, max] of [['fl-d-title', LAW_TEXT_MAX.dossier.title], ['fl-d-applicant', LAW_TEXT_MAX.dossier.applicant],
      ['fl-d-creators', LAW_TEXT_MAX.dossier.creators], ['fl-d-venue', LAW_TEXT_MAX.dossier.venue], ['fl-d-volume', LAW_TEXT_MAX.dossier.volume]] as const) {
      await limit(id(testId), max);
    }
    await goStep(page, 'Images');
    const sha = await addPicture(page, 'front.jpg', await jpeg(page, '#c0392b'));
    await limit(page.locator(`[data-testid="fl-view"][data-sha="${sha}"]`).getByTestId('fl-view-cap'), LAW_TEXT_MAX.caption);
    await goStep(page, 'Concept');
    await limit(id('fl-d-story'), LAW_TEXT_MAX.dossier.story);
    await limit(id('fl-d-novel'), LAW_TEXT_MAX.dossier.novel);
    await limit(id('fl-d-wearer'), LAW_TEXT_MAX.dossier.wearer);
    await goStep(page, 'Creation record');
    for (const phase of ['Research', 'Sketching', 'Patternmaking', 'Sampling', 'Print or embroidery', 'Finishing']) {
      await limit(page.locator(`[data-testid="fl-hours"][data-phase="${phase}"]`), LAW_TEXT_MAX.hours);
    }
    // One material row and one evidence line to start with, each its own row.
    await expect(id('fl-mat')).toHaveCount(1);
    for (const [testId, max] of [['fl-mat-m', LAW_TEXT_MAX.material.m], ['fl-mat-s', LAW_TEXT_MAX.material.s],
      ['fl-mat-q', LAW_TEXT_MAX.material.q], ['fl-mat-c', LAW_TEXT_MAX.material.c]] as const) {
      await limit(id(testId), max);
    }
    await expect(id('fl-log')).toHaveCount(1);
    await limit(id('fl-log-t'), LAW_TEXT_MAX.logLine);
    await limit(id('fl-d-tools'), LAW_TEXT_MAX.dossier.tools);
    await limit(id('fl-d-team'), LAW_TEXT_MAX.dossier.team);
  });

  test('Send for review and Start a new design do nothing while the latest edit is not saved, and say so', async ({ page }) => {
    await openFile(page, 'fl-file-unsaved');
    await page.getByTestId('fl-m-name').pressSequentially('Kalamkari jacket');
    await expect.poll(async () => (await state(page.request)).dossier.matter.name).toBe('Kalamkari jacket');
    let posted = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && (r.url().endsWith('/api/fashion-law/reviews') || r.url().endsWith('/api/fashion-law/dossier/new'))) posted += 1;
    });

    // The connection to the drafts drops: the next edit is not saved, and the review would carry the older dossier.
    await page.route('**/api/fashion-law/drafts/dossier', (route) => route.abort());
    await goStep(page, 'Basics');
    await page.getByTestId('fl-d-title').pressSequentially('Block-printed yoke');
    await goStep(page, 'Dossier');
    await page.getByTestId('fl-send-go').click();
    await expect(page.getByTestId('fl-toast')).toHaveText('Your latest changes are not saved yet, so nothing was sent. Check the connection and try again.');
    await page.getByTestId('fl-new').click();
    await page.getByTestId('fl-new-confirm').click();
    await expect(page.getByTestId('fl-toast')).toHaveText('Your latest changes are not saved yet, so nothing was cleared. Check the connection and try again.');
    await expect(page.getByTestId('fl-dossier-preview')).toContainText('Block-printed yoke');
    expect(posted).toBe(0);
    const kept = await state(page.request);
    expect(kept.reviews).toEqual([]);
    expect(kept.matters).toEqual([]);
    expect(kept.dossier.title).toBe('');

    // Back again: the edit is sent first, and the review carries it.
    await page.unroute('**/api/fashion-law/drafts/dossier');
    await page.getByTestId('fl-new-cancel').click();
    const sent = page.waitForResponse((r) => r.url().endsWith('/api/fashion-law/reviews') && r.request().method() === 'POST');
    await page.getByTestId('fl-send-go').click();
    const answer = await sent;
    expect(answer.status(), await answer.text()).toBe(201);
    expect(((await answer.json()) as { review: Review }).review.title).toBe('Block-printed yoke');
  });

  test('a dossier saved in another tab is never overwritten: this tab says so, then loads the newer one or keeps its own', async ({ page }) => {
    await openFile(page, 'fl-file-two-tabs');
    await goStep(page, 'Basics');
    const title = page.getByTestId('fl-d-title');
    const save = page.getByTestId('fl-file-save');
    await title.pressSequentially('Typed in tab one');
    await expect.poll(async () => (await state(page.request)).dossier.title).toBe('Typed in tab one');
    await expect(save).toHaveAttribute('data-status', 'saved');

    // Another tab saves after this one read the dossier; this one types on. Its save is refused, and said.
    await saveFromAnotherTab(page.request, (d) => ({ ...d, title: 'Typed in tab two' }));
    await title.pressSequentially(', more');
    await expect(save).toHaveAttribute('data-status', 'conflict');
    await expect(save.getByTestId('fl-conflict')).toContainText('This was changed in another tab or on another device');
    expect((await state(page.request)).dossier.title).toBe('Typed in tab two');

    // Load the newer version: the form shows the other tab's, on the same step, and it is what is stored.
    await save.getByTestId('fl-conflict-load').click();
    await expect(save).toHaveAttribute('data-status', 'saved');
    await expect(title).toHaveValue('Typed in tab two');
    await expect(page.getByTestId('fl-file-body')).toHaveAttribute('data-step', 'Basics');
    expect((await state(page.request)).dossier.title).toBe('Typed in tab two');

    // Again; this time keep what was typed here, and it lands over the other tab's.
    await saveFromAnotherTab(page.request, (d) => ({ ...d, applicant: 'Set in tab two' }));
    // The Load button has the focus now, and typing into a field without it starts at its first character. The caret
    // goes to the end first, as a person clicks at the end of what they mean to add to (End does not move it on a Mac).
    await title.evaluate((e) => { if (e instanceof HTMLInputElement) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } });
    await title.pressSequentially(' and mine');
    await expect(save).toHaveAttribute('data-status', 'conflict');
    await save.getByTestId('fl-conflict-keep').click();
    await expect(save).toHaveAttribute('data-status', 'saved');
    await expect(title).toHaveValue('Typed in tab two and mine');
    await expect.poll(async () => (await state(page.request)).dossier.title).toBe('Typed in tab two and mine');
    expect((await state(page.request)).dossier.applicant).toBe('');
  });
});
