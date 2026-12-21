/**
 * SIR'S 10 DECEMBER LOOK STUDIO, end to end, on a fresh org: Scene Studio's fifth view and its four steps.
 *
 * Every row is found by identity — a scene by its key, a character by its id, a look by its render id — never by
 * the text the script repeats or by where it sits. The image service is the FAKE provider (playwright.config), so
 * no key is needed and nothing is spent.
 */
import { createHash } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { FP, seedHubs, type Seed } from './hub-seed';
import { png, withOwner } from './moodboard-helpers';

const KEY0 = `p:${FP(0)}`;
const KEY1 = `p:${FP(1)}`;

/** An actor photo for VESNA, through the same two calls the cast-photo panel makes. */
async function givePhoto(page: Page, org: Seeded, characterId: string): Promise<void> {
  const bytes = png(60, 80, [205, 180, 160]);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const pre = await page.request.post('/api/uploads', { data: { sha256, projectId: org.projectId } });
  expect(pre.ok(), await pre.text()).toBe(true);
  const { url } = await pre.json() as { url: string };
  const put = await page.request.put(url, { data: bytes, headers: { 'content-type': 'image/png' } });
  expect(put.ok(), `the photo did not reach storage: ${put.status()}`).toBe(true);
  const saved = await page.request.put(`/api/character-profile/${characterId}/profile`, { data: { sha256, mediaType: 'image/png' } });
  expect(saved.ok(), await saved.text()).toBe(true);
}

async function setUp(page: Page, label: string): Promise<{ org: Seeded; s: Seed; room: string }> {
  const org = await seedOrg(label);
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(page.context(), org);
  // A designer's costume for VESNA, anchored at the first scene: the brief rows come from it.
  const made = await page.request.post(`/api/characters/${s.vesna}/costumes`, {
    data: { name: 'Harbour coat', sceneId: s.scenes[0], config: { components: { outerwear: 'Oilskin coat', top: 'Ribbed knit jumper' } } },
  });
  expect(made.status(), await made.text()).toBe(201);
  await givePhoto(page, org, s.vesna);
  const r = await page.request.post(`/api/discussion/projects/${org.projectId}/groups`, { data: { name: 'Direction room', kind: 'director', members: [] } });
  expect(r.status(), await r.text()).toBe(201);
  return { org, s, room: (await r.json() as { id: string }).id };
}

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/scene/looks${query}`);
  await pageReady(page);
  await expect(page.locator('[data-testid="look-studio"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
}

test.describe("sir's Look studio", () => {
  test('a scene to a locked prompt, a drawn look, a try-on, the folder and a real message', async ({ page }) => {
    test.setTimeout(180_000);
    const { s, room } = await setUp(page, 'look-studio');

    // The fifth tab, reached from another Scene Studio view, carries the draft.
    await page.goto(`/scene/flow?script=${s.script}`);
    await pageReady(page);
    const tab = page.locator('[data-testid="scene-tab"][data-tab="looks"]');
    await expect(tab).toHaveText(/Scene intelligence & Look studio/);
    await expect(tab).toHaveAttribute('href', `/scene/looks?script=${s.script}`);
    await tab.click();
    await expect(page.locator('[data-testid="look-studio"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });

    // Step 1: the parser's breakdown, said to be the parser's. This script prints no numbers, so the marks are ours.
    await expect(page.getByTestId('ls-breakdown-said')).toContainText('The parser read 2 scenes from rails.fountain');
    // The sentence says whose the numbers are, as the marks do: never the script's on a script that prints none.
    await expect(page.getByTestId('ls-breakdown-said')).toContainText('it prints no scene numbers, so each # is our count');
    await expect(page.getByTestId('ls-breakdown-said')).not.toContainText('scene numbers, time of day');
    await expect(page.getByTestId('ls-scene')).toHaveCount(2);
    const first = page.locator(`[data-testid="ls-scene"][data-scene="${KEY0}"]`);
    await expect(first.getByTestId('ls-scene-number')).toHaveText('#1');
    await expect(first.getByTestId('ls-scene-number')).toHaveAttribute('aria-label', 'Scene #1');
    await expect(page.getByTestId('ls-head')).toHaveText(/· 2 scenes · 3 character looks$/);
    await expect(page.getByTestId('ls-library-open')).toHaveText('▤ Prompt library · 0');

    // Step 2: a profile card per character on screen in the first scene, with the designer's own brief rows.
    await page.getByTestId('ls-explore').click();
    await expect(page.locator('[data-testid="ls-step"][data-step="costumes"]')).toHaveAttribute('aria-current', 'step');
    await expect(page.getByTestId('ls-profile')).toHaveCount(2);
    const card = page.locator(`[data-testid="ls-profile"][data-character="${s.vesna}"]`);
    await expect(card.locator('[data-testid="ls-brief-row"][data-category="outerwear"]')).toContainText('Oilskin coat');
    await expect(card.locator('[data-testid="ls-brief-row"][data-category="top"]')).toContainText('Ribbed knit jumper');

    // Build → review → edit (several characters, so a remount would lose them) → save & lock.
    await card.getByTestId('ls-create-prompt').click();
    const panel = card.getByTestId('ls-prompt-panel');
    await expect(panel).toHaveAttribute('data-prompt-state', 'review');
    const text = panel.getByTestId('ls-prompt-text');
    await expect(text).toHaveValue(/Oilskin coat/);
    await expect(text).not.toHaveValue(/vesna/i); // the prompt names no person
    await panel.getByTestId('ls-edit').click();
    await expect(panel).toHaveAttribute('data-prompt-state', 'edit');
    // The caret to the end of the words, then type there one key at a time.
    await text.evaluate((t) => { const el = t as HTMLTextAreaElement; el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
    await page.keyboard.type(' Salt-stained at the cuffs.');
    await expect(text).toHaveValue(/Oilskin coat[\s\S]* Salt-stained at the cuffs\.$/);
    await panel.getByTestId('ls-save-lock').click();
    await expect(panel).toHaveAttribute('data-prompt-state', 'locked');
    await expect(text).toHaveValue(/ Salt-stained at the cuffs\.$/);
    await expect(page.getByTestId('ls-library-open')).toHaveText('▤ Prompt library · 1');

    // The words are stored as typed, and stored locked.
    const promptId = await text.getAttribute('data-prompt');
    const stored = await withOwner((sql) => sql<{ body: string; edited: boolean; locked: boolean }[]>`
      select body, edited, locked_at is not null as locked from look_prompts where id = ${promptId ?? ''}::uuid`);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.body.endsWith(' Salt-stained at the cuffs.')).toBe(true);
    expect(stored[0]?.edited).toBe(true);
    expect(stored[0]?.locked).toBe(true);

    // The Prompt library lists it by its own id.
    await page.getByTestId('ls-library-open').click();
    await expect(page.locator(`[data-testid="ls-library-row"][data-prompt="${promptId ?? ''}"]`)).toContainText('Scene #1 · Vesna · Look 1');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('ls-library')).toHaveCount(0);

    // Generate: the FAKE image provider draws Look 1.
    await panel.getByTestId('ls-generate').click();
    await expect(panel.getByTestId('ls-look-ready')).toHaveText('✓ Look 1 ready', { timeout: 30_000 });

    // Step 3: the look, the try-on over the actor photo, the Look BOX.
    await page.locator('[data-testid="ls-step"][data-step="looks"]').click();
    const look = page.locator(`[data-testid="ls-look-card"][data-character="${s.vesna}"]`);
    await expect(look).toHaveAttribute('data-tried', 'false');
    const renderId = await look.getAttribute('data-render') ?? '';
    expect(renderId).toMatch(/^[0-9a-f-]{36}$/);
    await expect.poll(() => look.getByTestId('ls-look-image').evaluate((i) => (i as HTMLImageElement).naturalWidth), { timeout: 15_000 }).toBe(1024);
    await expect(look).toContainText('Drawn by the FAKE image provider (no model ran)');
    await look.getByTestId('ls-tryon').click();
    await expect(look).toHaveAttribute('data-tried', 'true');
    await expect(look.getByTestId('ls-box-panel')).toBeVisible();
    await expect(look.getByTestId('ls-look-tag')).toHaveText('#1 · Vesna · LOOKBOX');
    await expect.poll(() => look.getByTestId('ls-tryon-layer').evaluate((i) => (i as HTMLImageElement).naturalWidth), { timeout: 15_000 }).toBe(1024);

    // Select it and push: the Look BOX lands in the folder, grouped under its scene.
    await look.getByTestId('ls-select').click();
    await expect(page.getByTestId('ls-push')).toHaveText('Push 1 to mood board');
    await page.getByTestId('ls-push').click();
    await expect(page.locator('[data-testid="ls-step"][data-step="board"]')).toHaveAttribute('aria-current', 'step');
    await expect(page.getByTestId('ls-folder-count')).toHaveText('Mood board folder · 1 item from 1 scene');
    const group = page.locator(`[data-testid="ls-folder-group"][data-scene="${KEY0}"]`);
    await expect(group.getByTestId('ls-folder-item')).toHaveCount(1);
    await expect(group.getByTestId('ls-folder-item')).toHaveAttribute('data-variant', 'box');
    const board = await withOwner((sql) => sql<{ variant: string }[]>`select variant from look_board_items where render_id = ${renderId}::uuid`);
    expect(board.map((b) => b.variant)).toEqual(['box']);

    // Share folder: a real message into the production's real room, carrying the drawn look's own picture.
    await page.getByTestId('ls-share-folder').click();
    const share = page.getByTestId('ls-share');
    await expect(share.getByTestId('ls-share-room-name')).toHaveText('Direction room');
    await expect(share.locator(`[data-testid="ls-share-room"][data-room="${room}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(share.getByTestId('ls-share-pending').locator(`[data-render="${renderId}"]`)).toBeVisible();
    await share.getByTestId('ls-share-text').pressSequentially('Thoughts on the coat?');
    await expect(share.getByTestId('ls-share-text')).toHaveValue('Thoughts on the coat?');
    await share.getByTestId('ls-share-send').click();
    await expect(page.getByTestId('ls-toast')).toHaveText('Sent to Direction room');
    // Exactly what was sent, and nothing that answered by itself.
    await expect(share.getByTestId('ls-share-message')).toHaveCount(2);
    await expect(share.getByTestId('ls-share-pending')).toHaveCount(0);
    const sent = await withOwner((sql) => sql<{ body: string | null; file_id: string | null }[]>`
      select body, file_id from discussion_messages where group_id = ${room}::uuid order by created_at, id`);
    expect(sent).toHaveLength(2);
    const [file] = await withOwner((sql) => sql<{ file_id: string }[]>`select file_id from look_renders where id = ${renderId}::uuid`);
    expect(sent.filter((m) => m.file_id === file?.file_id).map((m) => m.body)).toEqual(['Vesna · Scene #1 · Look 1']);
    expect(sent.filter((m) => m.file_id === null).map((m) => m.body)).toEqual(['Thoughts on the coat?']);

    // A reload keeps every step: it is all stored.
    await open(page, `?script=${s.script}&step=board`);
    await expect(page.getByTestId('ls-folder-item')).toHaveCount(1);
    await expect(page.getByTestId('ls-library-open')).toHaveText('▤ Prompt library · 1');
  });

  test("a scene's own button opens the Look studio on that scene, by its key", async ({ page }) => {
    test.setTimeout(120_000);
    const { s } = await setUp(page, 'look-studio-panel');
    await page.goto(`/scene?script=${s.script}`);
    await pageReady(page);
    // Sir's third tab of the selected scene's workspace (10 December): "✦ Look studio".
    const button = page.getByTestId('scene-workspace').getByTestId('panel-look-studio');
    await expect(button).toHaveText('✦ Look studio');
    const href = await button.getAttribute('href') ?? '';
    const asked = new URL(href, 'http://x').searchParams;
    expect(asked.get('script')).toBe(s.script);
    expect(asked.get('scene')).toMatch(/^p:[0-9a-f]{32}$/);
    expect(asked.get('step')).toBe('costumes');

    // A deep link to the SECOND scene lands on it, not on the first.
    await open(page, `?script=${s.script}&scene=${encodeURIComponent(KEY1)}&step=costumes`);
    await expect(page.locator(`[data-testid="ls-scene-chip"][data-scene="${KEY1}"]`)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('ls-scene-title')).toContainText('Scene #2');
    await expect(page.getByTestId('ls-profile')).toHaveCount(1);
    await expect(page.locator(`[data-testid="ls-profile"][data-character="${s.vesna}"]`)).toBeVisible();
  });
});
