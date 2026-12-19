/**
 * Team comments with REAL different people: a designer (Anna), a second
 * designer (Boris) and a viewer (Vera) in one fresh org, each in their own
 * browser context with their own session. Freshness is the 5-second poll, so
 * "B sees it" is an auto-retrying expect with a timeout longer than the poll.
 * Every composer test types at least ten characters.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import {
  addMember, boardsNow, openMoodboards, openStudio, pinsOf, placePin, png, seedBoard, setDisplayName, uploadTo,
} from './moodboard-helpers';

const POLL_WAIT = 12_000;

async function asPerson(browser: Browser, who: Seeded): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  await useSession(context, who);
  return { context, page: await context.newPage() };
}

async function team(page: Page, context: BrowserContext, label: string) {
  const anna = await seedOrg(label);
  await setDisplayName(anna, 'Anna Lead');
  const boris = await addMember(anna, 'designer', 'Boris Cutter');
  const vera = await addMember(anna, 'viewer', 'Vera Viewer');
  const boardName = `Comments ${label}`;
  const boardId = await seedBoard(anna, boardName);
  await useSession(context, anna);
  await openMoodboards(page);
  const imageId = await uploadTo(page, boardName, png(60, 80, [120, 60, 30]));
  return { anna, boris, vera, boardName, boardId, imageId };
}

async function commentOnPoint(page: Page, imageId: string, text: string): Promise<void> {
  const studio = page.getByTestId('studio');
  await studio.getByTestId('studio-tool-comment').click();
  await expect(studio.getByTestId('studio-placing-hint')).toContainText('place a comment');
  const box = await studio.locator(`[data-testid="studio-view"][data-image-id="${imageId}"]`).getByTestId('studio-image').boundingBox();
  if (box === null) throw new Error('no image box');
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
  const composer = studio.getByTestId('studio-new-comment');
  await expect(composer).toBeVisible();
  await composer.getByTestId('studio-new-comment-input').fill(text);
  await composer.getByTestId('studio-new-comment-send').click();
  await expect(studio.getByTestId('studio-new-comment')).toHaveCount(0);
}

test.describe('team comments', () => {
  test('A starts a point thread, B sees it within the poll, replies and mentions A; A sees the mention and reads it', async ({ page, context, browser }) => {
    const { boris, imageId } = await team(page, context, 'mention');
    await openStudio(page, imageId);
    await commentOnPoint(page, imageId, 'Is this collar too wide for the period?');
    await expect(page.getByTestId('studio-thread-marker')).toHaveCount(1);
    // No `C1`: a thread stores no number, so the bubble carries none, in its
    // text or in its name. A count along the list named two threads `C1`.
    await expect(page.getByTestId('studio-thread-marker')).toHaveAccessibleName('Comment by Anna Lead, open, 0 replies');
    await expect(page.getByTestId('studio-thread-marker')).toHaveText('');

    const b = await asPerson(browser, boris);
    await openStudio(b.page, imageId);
    await b.page.getByTestId('studio-tab-comments').click();
    const thread = b.page.getByTestId('studio-thread');
    await expect(thread).toHaveCount(1, { timeout: POLL_WAIT });
    await thread.getByTestId('studio-thread-anchor').click();
    const reply = thread.getByTestId('studio-reply-input');
    await reply.pressSequentially('Narrow it slightly, @Ann', { delay: 10 });
    await expect(b.page.getByTestId('studio-reply-mentions')).toBeVisible();
    await b.page.keyboard.press('Enter');
    await reply.pressSequentially('and keep the piping.', { delay: 5 });
    await b.page.keyboard.press('Control+Enter');
    await expect(thread.getByTestId('studio-comment')).toHaveCount(2);
    // Boris mentioned Anna, not himself.
    await b.page.getByTestId('studio-comments-filter-mentions').click();
    await expect(b.page.getByTestId('studio-comments-filter-mentions')).toHaveText('Mentions me (0)');

    // Anna, without reloading: the reply arrives within the poll.
    await page.getByTestId('studio-tab-comments').click();
    const annaThread = page.getByTestId('studio-thread');
    await expect(annaThread.getByTestId('studio-comment')).toHaveCount(2, { timeout: POLL_WAIT });
    await expect(annaThread.getByTestId('studio-comment-body').filter({ hasText: 'keep the piping' })).toContainText('@Anna Lead');
    await expect(annaThread.locator('.studio__mention')).toHaveText('@Anna Lead');
    await page.getByTestId('studio-comments-filter-mentions').click();
    await expect(page.getByTestId('studio-comments-filter-mentions')).toHaveText('Mentions me (1)');
    await expect(page.getByTestId('studio-thread')).toHaveCount(1);
    await b.context.close();
  });

  test('unread goes from 1 to 0 once the comments are opened', async ({ page, context, browser }) => {
    const { boris, boardName, imageId } = await team(page, context, 'unread');
    const b = await asPerson(browser, boris);
    await openStudio(b.page, imageId);
    await commentOnPoint(b.page, imageId, 'Please check the hem length here');
    await b.context.close();

    await openMoodboards(page);
    const card = page.locator(`[data-testid="moodboards-board"][data-board-name="${boardName}"]`).getByTestId('moodboards-image');
    await expect(card.getByTestId('moodboards-badge-unread')).toHaveText('1 unread');
    await page.locator(`[data-testid="moodboards-board"][data-board-name="${boardName}"]`).getByTestId('moodboards-image-customize').click();
    await page.getByTestId('studio-tab-comments').click();
    await expect(page.getByTestId('studio-comments-filter-unread')).toHaveText('Unread (1)');
    await expect(page.getByTestId('studio-comments-filter-unread')).toHaveText('Unread (0)', { timeout: POLL_WAIT });
    await page.getByTestId('studio-close').click();
    await expect(card.getByTestId('moodboards-badge-unread')).toHaveCount(0);
  });

  test('resolve and reopen; an edit shows "edited"; a delete shows "Comment removed"', async ({ page, context }) => {
    const { imageId } = await team(page, context, 'lifecycle');
    await openStudio(page, imageId);
    await commentOnPoint(page, imageId, 'First note on the sleeve head');
    const thread = page.getByTestId('studio-thread');
    await thread.getByTestId('studio-thread-resolve').click();
    await expect(page.getByTestId('studio-comments-resolved')).toHaveText('Resolved (1)');
    await expect(page.getByTestId('studio-comments-open')).toHaveText('Open (0)');
    await page.getByTestId('studio-comments-resolved').click();
    await page.getByTestId('studio-thread').getByTestId('studio-thread-reopen').click();
    await expect(page.getByTestId('studio-comments-open')).toHaveText('Open (1)');
    await page.getByTestId('studio-comments-open').click();

    await page.getByTestId('studio-comment-edit-button').click();
    const editBox = page.getByTestId('studio-comment-edit-input');
    await editBox.fill('Second thought on the sleeve head');
    await page.getByTestId('studio-comment-edit-send').click();
    await expect(page.getByTestId('studio-comment-edited')).toBeVisible();
    await expect(page.getByTestId('studio-comment-body')).toHaveText('Second thought on the sleeve head');

    await page.getByTestId('studio-comment-delete').click();
    await page.getByTestId('studio-comment-delete-yes').click();
    await expect(page.getByTestId('studio-comment')).toContainText('Comment removed');
  });

  test('a refused send keeps the text and names the limit', async ({ page, context }) => {
    const { imageId } = await team(page, context, 'limit');
    await openStudio(page, imageId);
    await page.getByTestId('studio-tab-comments').click();
    await page.getByTestId('studio-comment-start-image').click();
    const long = `Too long ${'x'.repeat(4000)}`;
    const box = page.getByTestId('studio-new-comment-input');
    await box.fill(long);
    await page.getByTestId('studio-new-comment-send').click();
    await expect(page.getByTestId('studio-new-comment-error')).toContainText('4000');
    await expect(box).toHaveValue(long);
  });

  test('the viewer sees the threads and no composer', async ({ page, context, browser }) => {
    const { vera, imageId } = await team(page, context, 'viewer');
    await openStudio(page, imageId);
    await commentOnPoint(page, imageId, 'Visible to everybody in the org');
    const v = await asPerson(browser, vera);
    await openStudio(v.page, imageId);
    await v.page.getByTestId('studio-tab-comments').click();
    await expect(v.page.getByTestId('studio-thread')).toHaveCount(1);
    await expect(v.page.getByTestId('studio-comments-read-only')).toHaveText('You can read comments but not post. Ask an owner to change your role.');
    await expect(v.page.getByTestId('studio-comment-start-image')).toHaveCount(0);
    await expect(v.page.getByTestId('studio-thread-resolve')).toHaveCount(0);
    await v.context.close();
  });

  test('a thread on a pin survives the pin moving, and says "Pin removed - <label>" after it is deleted', async ({ page, context }) => {
    const { imageId } = await team(page, context, 'pin');
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.5, 0.2, 'Collar', 'Change to bottle green');
    const [pin] = await pinsOf(page, imageId);
    await page.locator(`[data-testid="studio-pin-row"][data-annotation-id="${pin?.id}"]`).click();
    await page.getByTestId('studio-pin-comment').click();
    await page.getByTestId('studio-new-comment-input').fill('Green may read black on camera');
    await page.getByTestId('studio-new-comment-send').click();
    await expect(page.getByTestId('studio-thread-anchor')).toHaveText('Pin 1 - Collar');
    await expect(page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${pin?.id}"]`).locator('..').getByTestId('studio-pin-thread-count')).toHaveText('1');

    await page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${pin?.id}"]`).focus();
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => (await pinsOf(page, imageId))[0]?.y).toBeCloseTo((pin?.y ?? -1) + 0.01, 5);
    expect((await pinsOf(page, imageId))[0]?.id).toBe(pin?.id);
    await page.getByTestId('studio-tab-comments').click();
    await expect(page.getByTestId('studio-thread-anchor')).toHaveText('Pin 1 - Collar');

    await page.locator(`[data-testid="studio-pin-marker"][data-annotation-id="${pin?.id}"]`).focus();
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await pinsOf(page, imageId)).length).toBe(0);
    await expect(page.getByTestId('studio-thread-anchor')).toHaveText('Pin removed - Collar', { timeout: POLL_WAIT });
  });

  test('a thread on v2 shows as carried forward on a v3 made from v2, and not on one made from the original', async ({ page, context }) => {
    const { boardId, imageId } = await team(page, context, 'carried');
    await openStudio(page, imageId);
    await placePin(page, imageId, 'color', 0.5, 0.3, 'Bodice', 'Change to deep plum');
    await page.getByTestId('studio-tab-ai').click();
    await page.getByTestId('studio-apply-button').click();
    await expect(page.getByTestId('studio-apply-status')).toContainText('Done.', { timeout: 30_000 });
    const edits = async () => (await (await page.request.get(`/api/moodboards/${boardId}/images/${imageId}/edits`)).json() as { edits: { id: string; seq: number; baseEditId: string | null }[] }).edits;
    const v2 = (await edits()).find((e) => e.seq === 1);
    if (v2 === undefined) throw new Error('no v2');

    await page.locator(`[data-testid="studio-version"][data-edit-id="${v2.id}"]`).click();
    await page.getByTestId('studio-comment-version').click();
    await page.getByTestId('studio-new-comment-input').fill('The plum went too brown here');
    await page.getByTestId('studio-new-comment-send').click();
    await expect(page.getByTestId('studio-thread-anchor')).toHaveText('On v2');

    // v3 from v2 (compare is still showing v2): the open thread on v2 is carried forward.
    await expect(page.getByTestId('studio-compare')).toHaveAttribute('data-edit-id', v2.id);
    await page.getByTestId('studio-edit-again').click();
    await page.getByTestId('studio-apply-button').click();
    await expect(page.getByTestId('studio-apply-status')).toContainText('Done.', { timeout: 30_000 });
    const v3 = (await edits()).find((e) => e.seq === 2);
    expect(v3?.baseEditId).toBe(v2.id);
    await page.locator(`[data-testid="studio-version"][data-edit-id="${v3?.id}"]`).click();
    await expect(page.getByTestId('studio-carried-threads')).toContainText('Open on v2 (the version this started from)');
    await expect(page.getByTestId('studio-carried-thread')).toHaveCount(1);

    // v4 from the original: nothing carried.
    await page.getByTestId('studio-compare-close').click();
    await page.getByTestId('studio-tab-ai').click();
    await page.getByTestId('studio-start-from-front').selectOption('');
    await page.getByTestId('studio-apply-button').click();
    await expect.poll(async () => (await edits()).length).toBe(3);
    const v4 = (await edits()).find((e) => e.seq === 3);
    expect(v4?.baseEditId).toBeNull();
    await page.locator(`[data-testid="studio-version"][data-edit-id="${v4?.id}"]`).click();
    await expect(page.getByTestId('studio-compare')).toBeVisible();
    await expect(page.getByTestId('studio-carried-threads')).toHaveCount(0);
    expect((await boardsNow(page)).length).toBeGreaterThan(0);
  });
});
