/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): PROTECT AND ENFORCE.
 *
 * His four views: the five rights compared, which protection fits three answers, his three filing roadmaps, and
 * the six steps to take when someone copies you, with the notice to draft. What is ticked and typed is the
 * person's, kept by the API (the `checks` and `letter` drafts), so it is read back from the server before a reload
 * is trusted to show it.
 *
 * Every row is found by what it is — a right's name, a step's chapter code, a roadmap step's name — never by where
 * it sits in a list.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { LAW_TEXT_MAX, type LawStateRead } from '../lib/fashion-law/contract';
import { COPIED_STEPS, RIGHTS_COMPARED, ROADMAPS } from '../lib/fashion-law/design-data';
import { pageReady, seedOrg, useSession } from './fixtures';

async function state(request: APIRequestContext): Promise<LawStateRead> {
  const r = await request.get('/api/fashion-law/state');
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as LawStateRead;
}

type View = 'cmp' | 'fit' | 'road' | 'copied';

/** Opens Protect and enforce on one of its four views. */
async function openProtect(page: Page, view: View): Promise<Locator> {
  await page.goto('/fashion-law#protect');
  return showView(page, view);
}

/** Read again from the server: a reload, never a goto to the address the page is already on. */
async function reopenProtect(page: Page, view: View): Promise<Locator> {
  await page.reload();
  return showView(page, view);
}

/** Once the tab's reads are in, the view chosen. */
async function showView(page: Page, view: View): Promise<Locator> {
  await pageReady(page);
  const tab = page.getByTestId('fl-tab-protect');
  await expect(tab.getByTestId('fl-protect-views')).toBeVisible();
  await tab.locator(`[data-testid="fl-protect-views"] button[data-view="${view}"]`).click();
  await expect(tab.getByTestId('fl-protect-view')).toHaveAttribute('data-view', view);
  return tab;
}

const right = (tab: Locator, name: string): Locator => tab.locator(`[data-testid="fl-right"][data-right="${name}"]`);
const fitRow = (tab: Locator, name: string): Locator => tab.locator(`[data-testid="fl-fit-row"][data-name="${name}"]`);
const choice = (tab: Locator, q: string, id: string): Locator => tab.locator(`[data-testid="fl-fit-question"][data-question="${q}"] button[data-choice="${id}"]`);
const copiedStep = (tab: Locator, code: string): Locator => tab.locator(`[data-testid="fl-copied-step"][data-chapter="${code}"]`);

test('Compare rights shows his five rights, each with its five rows and its chapters; a chapter opens in the reader', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-protect-cmp'));
  const tab = await openProtect(page, 'cmp');
  expect(RIGHTS_COMPARED).toHaveLength(5);
  await expect(tab.getByTestId('fl-right')).toHaveCount(5);
  for (const [name, protects, how, lasts, best, copied, codes] of RIGHTS_COMPARED) {
    const card = right(tab, name);
    await expect(card.locator('h4')).toHaveText(name);
    await expect(card.locator('dt')).toHaveText(['Protects', 'How you get it', 'Lasts', 'Best for', 'If copied']);
    await expect(card.locator('dd')).toHaveText([protects, how, lasts, best, copied]);
    await expect(card.locator('.fl-srcs button')).toHaveCount(codes.length);
    for (const code of codes) await expect(card.locator(`.fl-srcs button[data-chapter="${code}"]`)).toContainText(code);
  }

  await right(tab, 'Trade mark').locator('.fl-srcs button[data-chapter="TM-18"]').click();
  await expect(page.getByTestId('fl-reader')).toHaveAttribute('data-chapter', 'TM-18');
});

test('Which fits me changes its result when an answer changes', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-protect-fit'));
  const tab = await openProtect(page, 'fit');
  const rows = tab.getByTestId('fl-fit-row');

  // His start: a print, over fifty pieces, not shown yet.
  await expect(choice(tab, 't', 'print')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(2);
  await expect(fitRow(tab, 'Registered design')).toHaveAttribute('data-level', 'Best fit');
  await expect(fitRow(tab, 'Copyright')).toHaveAttribute('data-level', 'Always on');

  // A logo is a trade mark, not a design.
  await choice(tab, 't', 'logo').click();
  await expect(choice(tab, 't', 'logo')).toHaveAttribute('aria-pressed', 'true');
  await expect(choice(tab, 't', 'print')).toHaveAttribute('aria-pressed', 'false');
  await expect(rows).toHaveCount(2);
  await expect(fitRow(tab, 'Trade mark')).toHaveAttribute('data-level', 'Best fit');
  await expect(fitRow(tab, 'Copyright')).toHaveAttribute('data-level', 'Also useful');
  await expect(fitRow(tab, 'Registered design')).toHaveCount(0);

  // A print already shown: novelty is at risk, drawn in his amber.
  await choice(tab, 't', 'print').click();
  await choice(tab, 's', 'yes').click();
  await expect(rows).toHaveCount(3);
  await expect(fitRow(tab, 'Novelty already at risk')).toHaveAttribute('data-level', 'Careful');
  await expect(fitRow(tab, 'Novelty already at risk')).toHaveClass(/fl-warn/);
  await expect(fitRow(tab, 'Registered design')).toHaveAttribute('data-level', 'Best fit');

  // Under fifty, the design is no longer the best fit.
  await choice(tab, 'v', 'small').click();
  await expect(fitRow(tab, 'Registered design')).toHaveAttribute('data-level', 'Also useful');

  // A one-off piece, not shown: copyright and evidence may be enough.
  await choice(tab, 's', 'no').click();
  await choice(tab, 'v', 'one').click();
  await expect(rows).toHaveCount(3);
  await expect(fitRow(tab, 'One-off pieces')).toHaveAttribute('data-level', 'Optional');
  await expect(fitRow(tab, 'Novelty already at risk')).toHaveCount(0);
});

test('each filing roadmap shows its own steps, each with its chapter', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-protect-road'));
  const tab = await openProtect(page, 'road');
  expect(Object.keys(ROADMAPS)).toEqual(['des', 'cp', 'tm']);
  for (const [id, map] of Object.entries(ROADMAPS)) {
    await tab.locator(`[data-testid="fl-roadmap-choice"] button[data-roadmap="${id}"]`).click();
    await expect(tab.locator(`[data-testid="fl-roadmap-choice"] button[data-roadmap="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(tab.getByTestId('fl-roadmap')).toHaveAttribute('data-roadmap', id);
    await expect(tab.getByTestId('fl-roadmap-step')).toHaveCount(map.s.length);
    for (const [step, what, code] of map.s) {
      const li = tab.locator(`[data-testid="fl-roadmap-step"][data-step="${step}"]`);
      await expect(li.locator('b')).toHaveText(step);
      await expect(li.locator('p')).toHaveText(what);
      await expect(li.locator(`button[data-chapter="${code}"]`)).toContainText(code);
    }
  }
  await tab.locator('[data-testid="fl-roadmap-step"][data-step="Choose classes"] button[data-chapter="TM-18"]').click();
  await expect(page.getByTestId('fl-reader')).toHaveAttribute('data-chapter', 'TM-18');
});

test('ticking two copied steps moves the progress to 2 of 6, kept by chapter code, and survives a reload', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-protect-copied'));
  let tab = await openProtect(page, 'copied');
  expect(COPIED_STEPS.map(([, , code]) => code)).toEqual(['EN-1', 'EN-2', 'EN-3', 'EN-4', 'EN-5', 'EN-6']);
  const progress = tab.getByTestId('fl-copied-progress');
  await expect(progress).toHaveText('0 of 6 steps');
  await expect(tab.getByTestId('fl-copied-step')).toHaveCount(6);

  // The tick says which step it is.
  await expect(copiedStep(tab, 'EN-1').getByRole('checkbox', { name: 'Collect proof done' })).toBeVisible();
  await copiedStep(tab, 'EN-1').getByRole('checkbox').check();
  await copiedStep(tab, 'EN-4').getByRole('checkbox').check();
  await expect(progress).toHaveText('2 of 6 steps');
  await expect(copiedStep(tab, 'EN-1')).toHaveAttribute('data-done', 'true');
  await expect(copiedStep(tab, 'EN-4')).toHaveClass(/fl-dn/);
  await expect(copiedStep(tab, 'EN-2')).toHaveAttribute('data-done', 'false');

  // Kept by the API under each step's chapter code, and nothing else.
  await expect.poll(async () => (await state(page.request)).checks, { timeout: 10_000 }).toEqual({ 'EN-1': true, 'EN-4': true });

  tab = await reopenProtect(page, 'copied');
  await expect(tab.getByTestId('fl-copied-progress')).toHaveText('2 of 6 steps');
  await expect(copiedStep(tab, 'EN-1').getByRole('checkbox')).toBeChecked();
  await expect(copiedStep(tab, 'EN-4').getByRole('checkbox')).toBeChecked();
  await expect(copiedStep(tab, 'EN-2').getByRole('checkbox')).not.toBeChecked();

  // Unticking one counts down.
  await copiedStep(tab, 'EN-1').getByRole('checkbox').uncheck();
  await expect(tab.getByTestId('fl-copied-progress')).toHaveText('1 of 6 steps');
  await expect.poll(async () => (await state(page.request)).checks, { timeout: 10_000 }).toEqual({ 'EN-1': false, 'EN-4': true });
});

test('the notice, typed word by word into several fields, is kept, survives a reload, and exports as a PDF', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-protect-letter'));
  let tab = await openProtect(page, 'copied');
  let notice = tab.getByTestId('fl-notice');
  const typed = {
    me: 'Marigold Studio',
    them: 'Copycat Fashions',
    product: 'Block-print kurta',
    regno: '312345-001',
    days: '21',
  };
  // Typed a key at a time, as a person types: a field that lost its place after the first key would show it here.
  await notice.getByLabel('Your name or company', { exact: true }).pressSequentially(typed.me);
  await notice.getByLabel('Copier name or company').pressSequentially(typed.them);
  await notice.getByLabel('Your product').pressSequentially(typed.product);
  await notice.getByLabel('The right you rely on').selectOption('rd');
  await notice.getByLabel('Registration number').pressSequentially(typed.regno);
  await notice.getByLabel('You created it on').fill('2026-03-14');
  await notice.getByLabel('Days to respond').pressSequentially(typed.days);
  await expect(notice.getByLabel('Your name or company', { exact: true })).toHaveValue(typed.me);
  await expect(notice.getByLabel('Copier name or company')).toHaveValue(typed.them);
  await expect(notice.getByLabel('Your product')).toHaveValue(typed.product);
  // Each field takes at most what the API keeps of it, so nothing typed is cut after "Saved".
  for (const [label, max] of [['Copier name or company', LAW_TEXT_MAX.letter.them], ['Your product', LAW_TEXT_MAX.letter.product],
    ['Link to the copied product', LAW_TEXT_MAX.letter.url], ['Registration number', LAW_TEXT_MAX.letter.regno],
    ['Days to respond', LAW_TEXT_MAX.letter.days]] as const) {
    await expect(notice.getByLabel(label), label).toHaveAttribute('maxlength', String(max));
  }
  await expect(notice.getByLabel('Your name or company', { exact: true })).toHaveAttribute('maxlength', String(LAW_TEXT_MAX.letter.me));

  const want = { ...typed, url: '', right: 'rd', created: '2026-03-14', first: '' };
  await expect.poll(async () => (await state(page.request)).letter, { timeout: 10_000 }).toEqual(want);

  tab = await reopenProtect(page, 'copied');
  notice = tab.getByTestId('fl-notice');
  await expect(notice.getByLabel('Your name or company', { exact: true })).toHaveValue(typed.me);
  await expect(notice.getByLabel('Copier name or company')).toHaveValue(typed.them);
  await expect(notice.getByLabel('Your product')).toHaveValue(typed.product);
  await expect(notice.getByLabel('The right you rely on')).toHaveValue('rd');
  await expect(notice.getByLabel('Registration number')).toHaveValue(typed.regno);
  await expect(notice.getByLabel('You created it on')).toHaveValue('2026-03-14');
  await expect(notice.getByLabel('Days to respond')).toHaveValue(typed.days);

  // The PDF is the letter as it stands: a real PDF, carrying what was typed.
  const download = page.waitForEvent('download');
  await notice.getByTestId('fl-notice-export').locator('button[data-format="pdf"]').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^notice-of-design-infringement-block-print-kurta\.pdf$/);
  const path = await file.path();
  const bytes = await readFile(path);
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  const text = bytes.toString('latin1');
  expect(text).toContain('To: Copycat Fashions');
  expect(text).toContain(`registered design no. ${typed.regno}`);
  expect(text).toContain(`within ${typed.days} days`);
  await expect(page.getByTestId('fl-toast')).toContainText('Saved notice-of-design-infringement-block-print-kurta.pdf');
});

test('a notice saved in another tab is never overwritten: this tab says so, and loads the newer one or keeps its own', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-protect-two-tabs'));
  const tab = await openProtect(page, 'copied');
  const notice = tab.getByTestId('fl-notice');
  const me = notice.getByLabel('Your name or company', { exact: true });
  await me.pressSequentially('Marigold Studio');
  await expect.poll(async () => (await state(page.request)).letter.me).toBe('Marigold Studio');

  // Another tab saves the letter after this one read it, based on the version stored then.
  const elsewhere = async (them: string): Promise<void> => {
    const now = await state(page.request);
    const r = await page.request.put('/api/fashion-law/drafts/letter', { data: { body: { ...now.letter, them }, basedOn: now.versions.letter } });
    expect(r.status(), await r.text()).toBe(200);
  };
  await elsewhere('Copycat Fashions');
  await me.pressSequentially(' Ltd');
  const conflict = notice.getByTestId('fl-conflict');
  await expect(conflict).toHaveAttribute('data-kind', 'letter');
  await expect(conflict).toContainText('This was changed in another tab or on another device');
  expect((await state(page.request)).letter).toMatchObject({ me: 'Marigold Studio', them: 'Copycat Fashions' });

  await conflict.getByTestId('fl-conflict-load').click();
  await expect(conflict).toHaveCount(0);
  await expect(me).toHaveValue('Marigold Studio');
  await expect(notice.getByLabel('Copier name or company')).toHaveValue('Copycat Fashions');

  await elsewhere('Another Copier');
  // The Load button has the focus now, and typing into a field without it starts at its first character. The caret
  // goes to the end first, as a person clicks at the end of what they mean to add to (End does not move it on a Mac).
  await me.evaluate((e) => { if (e instanceof HTMLInputElement) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } });
  await me.pressSequentially(' Ltd');
  await expect(conflict).toBeVisible();
  await conflict.getByTestId('fl-conflict-keep').click();
  await expect(conflict).toHaveCount(0);
  // What was typed here is the whole letter as this tab holds it: its copier is the one it last read.
  await expect.poll(async () => (await state(page.request)).letter).toMatchObject({ me: 'Marigold Studio Ltd', them: 'Copycat Fashions' });
});
