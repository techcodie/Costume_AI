/**
 * SIR'S 10 DECEMBER VIDEO ANALYSIS (Content Studio › Video analysis), on a real video, with the FAKE provider.
 *
 * What is asserted: his eight tabs in his order, and his gate before there is an analysis; the Analyse button's
 * checklist runs only what this page does (save, count, the model's summary, the model's speaker estimate), each
 * in its real state, and his six counts are counted from what is kept, a count of none a dash; a line with a time
 * moves the real <video> there; scenes are marked by the person and filter the script; a frame is drawn from the
 * video in the browser and kept as one of the studio's pictures; a name replaces its label in every tab; a look
 * and garment tags are set by the person (typed a character at a time) and fill his plot; boards, the mood board
 * with its CSV, and the wish list with its folders keep what is done to them; deleting a frame or the analysis
 * lets its pictures go. Then a transcript from Video transcription, a YouTube video (whose frames cannot be
 * taken, and the page says so), the old addresses, and the side menu's two ways in.
 *
 * Rows are found by their identity (data-frame, data-scene, data-speaker, data-folder, data-stage, data-tile),
 * never by position. The clip is made here with ffmpeg; the test fails, saying so, without it.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { clickSideItem, pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/* tests/no-model-claims.spec.ts's patterns, as unit/video-analysis.test.ts copies them: run over the page's own text. */
const MODEL = String.raw`(?:\bAI\b|\bA\.I\.|artificial intelligence|\ban? model\b|\bthe model\b|\bGPT\b|\bLLM\b)`;
const BUILDS = String.raw`(?:builds?|generates?|creates?|writes?|produces?|detects?|extracts?|breaks? down|figures? out|works? out)`;
const OWNED = String.raw`(?:breakdown|scene[- ]by[- ]scene|scenes?|scene boundaries|scene numbers|page ranges|speaking cast|cast list|characters?)`;
const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|\bnone\b|n't)`;
const gap = (n: number): string => String.raw`(?:(?!${NEGATION})[^.]){0,${n}}`;
const FORBIDDEN: RegExp[] = [
  new RegExp(`${MODEL}${gap(80)}${BUILDS}${gap(80)}${OWNED}`, 'i'),
  new RegExp(`${OWNED}${gap(80)}(?:generated|built|created|written|produced)${gap(40)}by${gap(40)}${MODEL}`, 'i'),
];

interface Frame { id: string; fileId: string; atMs: number; speakerLabel: string | null; look: number | null; era: string | null; remark: string | null; pushedAt: string | null; garments: Record<string, unknown>[] }
interface Kept { names: { label: string; name: string }[]; scenes: { id: string; startMs: number; title: string; boardAt: string | null }[]; frames: Frame[]; folders: { id: string; name: string }[]; wish: { id: string; folderId: string; sceneId: string | null; frameId: string | null }[] }

const kept = async (page: Page, id: string): Promise<Kept> => (await (await page.request.get(`/api/video-analyses/${id}/curation`)).json() as { curation: Kept }).curation;

/** Types a transcript a line at a time, every character a keystroke. */
async function typeLines(page: Page, lines: string[]): Promise<void> {
  const box = page.getByTestId('va-transcript');
  await box.click();
  for (const [i, line] of lines.entries()) {
    if (i > 0) await page.keyboard.press('Enter');
    await box.pressSequentially(line);
  }
}

/** A minute of test picture, VP8 in WebM: a codec the test browser plays. */
function makeClip(): { buffer: Buffer; done: () => void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'e2e-va10-'));
  const clip = path.join(dir, 'fitting.webm');
  const made = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=10:duration=60',
    '-c:v', 'libvpx', '-b:v', '200k', clip]);
  expect(made.status, `ffmpeg (with libvpx) is needed to make the clip: ${made.error?.message ?? made.stderr.toString()}`).toBe(0);
  return { buffer: readFileSync(clip), done: () => rmSync(dir, { recursive: true, force: true }) };
}

const tab = (page: Page, key: string) => page.getByTestId(`va-tab-${key}`);
const line = (page: Page, n: number) => page.locator(`[data-testid="va-line"][data-line="${n}"]`);
const stage = (page: Page, key: string) => page.locator(`[data-testid="va-stage"][data-stage="${key}"]`);
const tile = (page: Page, key: string) => page.locator(`[data-testid="va-tile"][data-tile="${key}"]`);

const VESNA = 'VESNA';
const DRAGUTIN = 'DRAGUTIN MILOSAVLJEVIC';

test('his eight tabs on a real video: analyse, script, names, frames, looks, boards, mood board and wish list', async ({ page, context }) => {
  test.setTimeout(240_000);
  const org = await seedOrg('va10');
  await useSession(context, org);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const clip = makeClip();
  try {
    await page.goto('/video-analysis');
    await pageReady(page);
    const root = page.getByTestId('va-page');
    await expect(root).toHaveAttribute('data-tab', 'analyse');
    await expect(page.locator('[data-testid^="va-tab-"]')).toHaveText([
      '1Analyse', '2Script', '3Name characters', '4Costumes', '5Scene boards', '6Mood board', '7Wish list', 'How it works',
    ]);
    // His gate: the tabs after the first wait for an analysis.
    await tab(page, 'script').click();
    await expect(page.getByTestId('va-gate')).toContainText('Save the analysis in step 1 first');
    await tab(page, 'analyse').click();
    await expect(page.locator('[data-testid="va-stage"][data-state="wait"]')).toHaveCount(4);
    await expect(page.getByTestId('va-run')).toBeDisabled();

    // 1 · Analyse: a file that plays here, and a timed, labelled transcript.
    await page.getByTestId('va-title').pressSequentially('Fitting walkthrough');
    await expect(page.getByTestId('va-title')).toHaveValue('Fitting walkthrough');
    await page.getByTestId('va-file').setInputFiles({ name: 'fitting.webm', mimeType: 'video/webm', buffer: clip.buffer });
    await expect(page.getByTestId('va-source')).toHaveAttribute('data-kind', 'file');
    await expect(page.getByTestId('va-video-preview')).toBeVisible();
    await typeLines(page, [
      `[00:02] ${VESNA}: The wool coat is too heavy.`,
      `[00:09] ${DRAGUTIN}: Try the linen jacket.`,
      `[00:31] ${VESNA}: Fine, and boots.`,
      `[00:44] ${DRAGUTIN}: Done.`,
    ]);
    await page.getByTestId('va-run').click();
    for (const k of ['save', 'count', 'an', 'spk']) await expect(stage(page, k)).toHaveAttribute('data-state', 'done');
    await expect(stage(page, 'count')).toContainText('4 lines, 2 speaker labels, with times.');
    await expect(stage(page, 'an')).toContainText('Written by the FAKE provider (no model ran) on ');
    await expect(page.getByTestId('va-summary')).toHaveText('FAKE ANALYSIS, no model ran: a transcript of 4 lines.');
    await expect(page.getByTestId('va-estimate-count')).toHaveText('2');
    await expect(page.getByTestId('va-estimate-by')).toHaveAttribute('data-provider', 'fake');
    await expect(root).toHaveAttribute('data-id', /^[0-9a-f-]{36}$/);
    const id = (await root.getAttribute('data-id')) ?? '';
    // His six counts, counted from what is kept: nothing marked yet is a dash, never a 0.
    await expect(page.getByTestId('va-tile')).toHaveCount(6);
    await expect(tile(page, 'speakers')).toHaveAttribute('data-value', '2');
    await expect(tile(page, 'lines')).toHaveAttribute('data-value', '4');
    for (const k of ['characters', 'scenes', 'costumes', 'frames']) {
      await expect(tile(page, k)).toHaveAttribute('data-value', '');
      await expect(tile(page, k).locator('b')).toHaveText('—');
    }

    // 2 · Script: a line moves the video to its time.
    await page.getByTestId('va-next-script').click();
    await expect(root).toHaveAttribute('data-tab', 'script');
    await expect(page).toHaveURL(new RegExp(`[?&]id=${id}.*tab=script|tab=script.*[?&]id=${id}`));
    await expect(page.getByTestId('va-line')).toHaveCount(4);
    await expect(page.getByTestId('va-capture')).toBeEnabled();
    await line(page, 1).click();
    await expect(page.getByTestId('va-at')).toHaveText('00:00:09');
    await expect(line(page, 1)).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('va-sub')).toHaveText(`${DRAGUTIN}Try the linen jacket.`);
    await expect(page.getByTestId('va-line-of')).toHaveText('Line 2 of 4');
    await expect.poll(() => page.getByTestId('va-video').evaluate((v) => Math.round((v as HTMLVideoElement).currentTime))).toBe(9);
    await page.getByTestId('va-next').click();
    await expect(page.getByTestId('va-at')).toHaveText('00:00:31');

    // Scenes are marked by the person, where the video is.
    await expect(page.getByTestId('va-scene-filter')).toHaveCount(0);
    await line(page, 0).click();
    await expect(page.getByTestId('va-at')).toHaveText('00:00:02');
    await page.getByTestId('va-mark-scene').click();
    await expect(page.getByTestId('va-scene-filter')).toBeVisible();
    await line(page, 2).click();
    await page.getByTestId('va-mark-scene').click();
    await expect(page.getByTestId('va-scene-filter').locator('option')).toHaveText(['All scenes', '#1 Scene at 00:00:02', '#2 Scene at 00:00:31']);
    await expect(page.getByTestId('va-playing-scene')).toHaveText('#2 Scene at 00:00:31');
    const scenes = (await kept(page, id)).scenes;
    expect(scenes.map((s) => [s.startMs, s.title])).toEqual([[2000, 'Scene at 00:00:02'], [31000, 'Scene at 00:00:31']]);
    // Each scene by where it starts, never by its place in the answer.
    const s1 = scenes.find((s) => s.startMs === 2000)?.id;
    const s2 = scenes.find((s) => s.startMs === 31000)?.id;
    if (s1 === undefined || s2 === undefined) throw new Error('the two marked scenes');
    await page.getByTestId('va-scene-filter').selectOption(s2);
    await expect(page.getByTestId('va-line')).toHaveCount(2);
    await expect(page.getByTestId('va-line-count')).toHaveText('2 lines');
    await page.getByTestId('va-scene-filter').selectOption('');
    await page.getByTestId('va-search').pressSequentially('linen');
    await expect(page.getByTestId('va-line')).toHaveCount(1);
    await page.getByTestId('va-search').fill('');
    await expect(page.getByTestId('va-line')).toHaveCount(4);

    // Frames, drawn from the video in this browser and kept as the studio's pictures, each by the line's speaker.
    for (const n of [1, 2, 3]) {
      await line(page, n).click();
      await page.getByTestId('va-capture').click();
      await expect(page.getByTestId('va-capture')).toHaveText('Capture this frame');
      await expect.poll(async () => (await kept(page, id)).frames.length).toBe(n);
    }
    const frames = (await kept(page, id)).frames;
    expect(frames.map((f) => [Math.round(f.atMs / 1000), f.speakerLabel, f.look, f.garments])).toEqual([
      [9, DRAGUTIN, null, []], [31, VESNA, null, []], [44, DRAGUTIN, null, []],
    ]);
    const at = (seconds: number): Frame | undefined => frames.find((f) => Math.round(f.atMs / 1000) === seconds);
    const [f9, f31, f44] = [at(9), at(31), at(44)];
    if (f9 === undefined || f31 === undefined || f44 === undefined) throw new Error('three frames');
    expect((await page.request.get(`/api/files/${f9.fileId}/url`)).status()).toBe(200);

    // 3 · Name characters: a name replaces the label everywhere.
    await tab(page, 'names').click();
    await expect(page.getByTestId('va-name-card')).toHaveCount(2);
    await expect(page.getByTestId('va-named')).toHaveText('Named 0 of 2');
    const vesna = page.locator(`[data-testid="va-name-card"][data-speaker="${VESNA}"]`);
    await expect(vesna.getByTestId('va-name-facts')).toHaveText('2 lines, 1 frame, first heard at 00:00:02');
    await vesna.getByTestId('va-name').pressSequentially('Vesna Petrova');
    await expect(vesna.getByTestId('va-name')).toHaveValue('Vesna Petrova');
    await vesna.getByTestId('va-name').press('Enter');
    await expect(page.getByTestId('va-named')).toHaveText('Named 1 of 2');
    expect((await kept(page, id)).names).toEqual([{ label: VESNA, name: 'Vesna Petrova' }]);
    await tab(page, 'script').click();
    await expect(line(page, 0)).toContainText('Vesna Petrova');
    await expect(line(page, 1)).toContainText(DRAGUTIN);

    // 4 · Costumes: frames, then looks and garment tags set by the person.
    await tab(page, 'costumes').click();
    await expect(tile(page, 'characters')).toHaveAttribute('data-value', '2');
    await expect(tile(page, 'scenes')).toHaveAttribute('data-value', '2');
    await expect(tile(page, 'costumes')).toHaveAttribute('data-value', '');
    const dragRow = page.locator(`[data-testid="va-plot-row"][data-speaker="${DRAGUTIN}"]`);
    await expect(dragRow.locator(`[data-scene="${s1}"]`)).toHaveAttribute('data-look', '0');
    await expect(dragRow.locator(`[data-scene="${s2}"]`)).toHaveAttribute('data-look', '0');
    await page.locator(`[data-testid="va-plot-row"][data-speaker="${VESNA}"]`).click();
    await expect(page.getByTestId('va-shots')).toHaveAttribute('data-speaker', VESNA);
    await expect(page.getByTestId('va-shots')).toContainText('Screenshots · Vesna Petrova');
    await dragRow.click();
    const shot = page.locator(`[data-testid="va-shot"][data-frame="${f9.id}"]`);
    await expect(shot.locator('img')).toBeVisible();
    await shot.click();
    const drawer = page.getByTestId('va-drawer');
    await expect(drawer).toHaveAttribute('data-frame', f9.id);
    await expect(drawer).toContainText('Tagged by you. Nothing reads garments from the picture.');
    await drawer.getByTestId('va-frame-look').selectOption('1');
    await drawer.getByTestId('va-add-garment').click();
    const row = drawer.getByTestId('va-garment-row');
    await row.getByTestId('va-garment-category').selectOption('Outerwear');
    // Typed a character at a time: a row keyed on its own words would lose the field after one.
    await row.getByTestId('va-garment-type').pressSequentially('Coat');
    await row.getByTestId('va-garment-colour').pressSequentially('Navy');
    await row.getByTestId('va-garment-fabric').pressSequentially('Wool');
    await row.getByTestId('va-garment-pattern').pressSequentially('Plain');
    await expect(row.getByTestId('va-garment-type')).toHaveValue('Coat');
    await expect(row.getByTestId('va-garment-colour')).toHaveValue('Navy');
    await drawer.getByTestId('va-frame-era').pressSequentially('1970s');
    await drawer.getByTestId('va-frame-remark').pressSequentially('Worn at the cuff');
    await drawer.getByTestId('va-frame-save').click();
    await expect(drawer).toHaveCount(0);
    await expect(dragRow.locator(`[data-scene="${s1}"]`)).toHaveAttribute('data-look', '1');
    await page.locator(`[data-testid="va-shot"][data-frame="${f44.id}"]`).click();
    await drawer.getByTestId('va-frame-look').selectOption('2');
    await drawer.getByTestId('va-add-garment').click();
    await drawer.getByTestId('va-garment-type').pressSequentially('Shirt');
    await drawer.getByTestId('va-frame-save').click();
    await expect(drawer).toHaveCount(0);
    await expect(dragRow.locator(`[data-scene="${s2}"]`)).toHaveAttribute('data-look', '2');
    await expect(tile(page, 'costumes')).toHaveAttribute('data-value', '2');
    await expect(tile(page, 'changes')).toHaveAttribute('data-value', '1');
    const tagged = (await kept(page, id)).frames.find((f) => f.id === f9.id);
    expect([tagged?.look, tagged?.era, tagged?.remark, tagged?.garments]).toEqual([1, '1970s', 'Worn at the cuff',
      [{ category: 'Outerwear', type: 'Coat', colour: 'Navy', pattern: 'Plain', fabric: 'Wool' }]]);
    await expect(page.locator(`[data-testid="va-costume-card"][data-speaker="${DRAGUTIN}"]`)).toContainText('2 looks · 2 frames');

    // 5 · Scene boards: a board per marked scene, its frames, tags, remark, mood board and wish list.
    await tab(page, 'boards').click();
    await expect(page.getByTestId('va-boards-made')).toHaveText('0 of 2 boards created');
    await expect(page.getByTestId('va-scene')).toHaveAttribute('data-scene', s1);
    await expect(page.getByTestId('va-scene-facts')).toHaveText(`00:00:02 to 00:00:31 · 0:29 long · 2 speaking: Vesna Petrova, ${DRAGUTIN}`);
    await expect(page.getByTestId('va-board-none')).toBeVisible();
    await page.getByTestId('va-make-board').click();
    await expect(page.getByTestId('va-board-made')).toBeVisible();
    const snap9 = page.locator(`[data-testid="va-snap"][data-frame="${f9.id}"]`);
    await expect(page.getByTestId('va-snap')).toHaveCount(1);
    await expect(snap9.getByTestId('va-tags')).toContainText('Outerwear');
    await expect(snap9.getByTestId('va-remark-text')).toHaveText('Worn at the cuff');
    await snap9.getByTestId('va-push').click();
    await expect(snap9.getByTestId('va-pushed')).toBeVisible();
    await snap9.getByTestId('va-save-frame').click();
    await expect(snap9.getByTestId('va-frame-saved')).toHaveText('Wish list: Favourites');
    await page.getByTestId('va-save-scene').click();
    await expect(page.getByTestId('va-scene-saved')).toHaveText('Saved to Favourites');
    await page.getByTestId('va-all-boards').click();
    await expect(page.getByTestId('va-boards-made')).toHaveText('2 of 2 boards created');
    const nav2 = page.locator(`[data-testid="va-scene-nav"][data-scene="${s2}"]`);
    await expect(nav2).toHaveAttribute('aria-label', '#2 Scene at 00:00:31, board created');
    await nav2.click();
    await page.getByTestId('va-scene-title').fill('');
    await page.getByTestId('va-scene-title').pressSequentially('Fitting room');
    await page.getByTestId('va-scene-title').press('Enter');
    await expect(nav2).toHaveAttribute('aria-label', '#2 Fitting room, board created');
    // The second scene runs to the end of the video, whose length the player read.
    await expect(page.getByTestId('va-scene-facts')).toHaveText('00:00:31 to 00:01:00 · 0:29 long · 2 speaking: Vesna Petrova, ' + DRAGUTIN);
    const snap31 = page.locator(`[data-testid="va-snap"][data-frame="${f31.id}"]`);
    await snap31.getByTestId('va-tag').click();
    await drawer.getByTestId('va-add-garment').click();
    await drawer.getByTestId('va-garment-category').selectOption('Accessory');
    await drawer.getByTestId('va-garment-type').pressSequentially('Scarf');
    await drawer.getByTestId('va-garment-colour').pressSequentially('Grey');
    await drawer.getByTestId('va-frame-save').click();
    await snap31.getByTestId('va-push').click();
    await expect(snap31.getByTestId('va-pushed')).toBeVisible();
    const text = await root.innerText();
    expect(FORBIDDEN.flatMap((p) => (p.test(text) ? [String(p).slice(0, 40)] : []))).toEqual([]);

    // 6 · Mood board: a folder per scene, copied as his CSV.
    await tab(page, 'mood').click();
    await expect(page.getByTestId('va-mood-count')).toHaveText('2 frames in 2 folders');
    await expect(page.locator(`[data-testid="va-mood-folder"][data-scene="${s1}"] [data-testid="va-mood-frame"]`)).toHaveCount(1);
    await page.getByTestId('va-csv').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe([
      '"scene","timecode","character","look","tags","remark"',
      `"#1 Scene at 00:00:02","00:00:09","${DRAGUTIN}","Look 1","Navy Coat","Worn at the cuff"`,
      '"#2 Fitting room","00:00:31","Vesna Petrova","","Grey Scarf",""',
    ].join('\n'));
    await page.locator(`[data-testid="va-mood-frame"][data-frame="${f31.id}"]`).getByTestId('va-mood-remove').click();
    await expect(page.getByTestId('va-mood-count')).toHaveText('1 frame in 1 folder');

    // 7 · Wish list: his Favourites, a folder of our own, a move, a refusal and a removal.
    await tab(page, 'wish').click();
    const favourites = (await kept(page, id)).folders.find((f) => f.name === 'Favourites');
    expect(favourites).toBeDefined();
    const fav = page.locator(`[data-testid="va-folder"][data-folder="${favourites?.id ?? ''}"]`);
    await expect(fav).toContainText('1 scene · 1 frame');
    await page.getByTestId('va-new-folder').pressSequentially('Night shoots');
    await page.getByTestId('va-make-folder').click();
    await expect(page.getByTestId('va-folder')).toHaveCount(2);
    await fav.locator(`[data-testid="va-wish-frame"][data-frame="${f9.id}"]`).getByTestId('va-move').selectOption('Night shoots');
    await expect(fav).toContainText('1 scene · 0 frames');
    const night = (await kept(page, id)).folders.find((f) => f.name === 'Night shoots');
    await expect(page.locator(`[data-testid="va-folder"][data-folder="${night?.id ?? ''}"] [data-testid="va-wish-frame"][data-frame="${f9.id}"]`)).toHaveCount(1);
    await page.getByTestId('va-new-folder').pressSequentially('night shoots');
    await page.getByTestId('va-make-folder').click();
    await expect(page.getByTestId('va-problem-curate')).toHaveText('That folder already exists.');
    await fav.locator(`[data-testid="va-wish-scene"][data-scene="${s1}"]`).getByTestId('va-wish-remove').click();
    await expect(fav).toContainText('0 scenes · 0 frames');

    // Reopened from the address, on the tab it names, from what the server keeps.
    await page.goto(`/video-analysis?id=${id}&tab=costumes`);
    await pageReady(page);
    await expect(root).toHaveAttribute('data-tab', 'costumes');
    await expect(page.getByTestId('va-plot-row')).toHaveCount(2);
    await expect(page.locator(`[data-testid="va-plot-row"][data-speaker="${VESNA}"]`)).toContainText('Vesna Petrova');

    // A frame deleted lets its picture go; the analysis deleted lets the rest go.
    await page.locator(`[data-testid="va-plot-row"][data-speaker="${DRAGUTIN}"]`).click();
    await page.locator(`[data-testid="va-shot"][data-frame="${f44.id}"]`).click();
    await drawer.getByTestId('va-frame-delete').click();
    await drawer.getByTestId('va-frame-delete-yes').click();
    await expect(drawer).toHaveCount(0);
    await expect(page.locator(`[data-testid="va-shot"][data-frame="${f44.id}"]`)).toHaveCount(0);
    expect((await page.request.get(`/api/files/${f44.fileId}/url`)).status()).toBe(404);
    await page.getByTestId('va-delete').click();
    await page.getByTestId('va-delete-yes').click();
    await expect(page.getByTestId('va-notice')).toHaveText('Deleted “Fitting walkthrough”.');
    expect((await page.request.get(`/api/video-analyses/${id}`)).status()).toBe(404);
    expect((await page.request.get(`/api/files/${f9.fileId}/url`)).status()).toBe(404);
  } finally {
    clip.done();
  }
});

/*
 * HIS "FILL SAMPLE NAMES" (the 10 December file's Name characters tab). On a real video a made-up name would be an
 * invented person, so the button writes each label that is already a name as one, and leaves "SPEAKER 2" for a
 * person. In a sample-data studio it is his own button and fills his made-up names. It never writes over a name
 * somebody typed. Speakers are addressed by their labels, never by position.
 */
test('Fill names: from the labels on a real video, his sample names only in a sample-data studio, never over a typed name', async ({ page, context }) => {
  const org = await seedOrg('va10-fill');
  await useSession(context, org);
  await page.goto('/video-analysis?new=1');
  await pageReady(page);
  const made = await page.request.post('/api/video-analyses', { data: { title: 'Fill names', transcript: [
    `[00:02] ${VESNA}: The wool coat is too heavy.`,
    '[00:09] SPEAKER 2: Try the linen jacket.',
    `[00:15] ${DRAGUTIN}: Then boots.`,
  ].join('\n') } });
  expect(made.status(), await made.text()).toBe(201);
  const id = ((await made.json()) as { analysis: { id: string } }).analysis.id;
  const card = (label: string) => page.locator(`[data-testid="va-name-card"][data-speaker="${label}"]`);

  await page.goto(`/video-analysis?id=${id}&tab=names`);
  await expect(page.getByTestId('va-name-card')).toHaveCount(3);
  const fill = page.getByTestId('va-fill-names');
  await expect(fill).toHaveAttribute('data-from', 'labels');
  await expect(fill).toHaveText('Fill names from the labels');
  // A name typed first, key by key, is never written over.
  await card(DRAGUTIN).getByTestId('va-name').pressSequentially('Dragan');
  await expect(card(DRAGUTIN).getByTestId('va-name')).toHaveValue('Dragan');
  await card(DRAGUTIN).getByTestId('va-name').press('Enter');
  await expect(page.getByTestId('va-named')).toHaveText('Named 1 of 3');
  await fill.click();
  await expect(page.getByTestId('va-named')).toHaveText('Named 2 of 3');
  await expect(card(VESNA).getByTestId('va-name')).toHaveValue('Vesna');
  await expect(card(DRAGUTIN).getByTestId('va-name')).toHaveValue('Dragan');
  await expect(card('SPEAKER 2').getByTestId('va-name')).toHaveValue('');
  await expect(fill).toBeDisabled();
  expect((await kept(page, id)).names.map((n) => `${n.label}=${n.name}`).sort()).toEqual([`${DRAGUTIN}=Dragan`, `${VESNA}=Vesna`]);

  // The same studio marked as sample data: his own button, and his first made-up name for the one left.
  await withOwner(async (sql) => { await sql`update orgs set source = 'demo' where id = ${org.orgId}::uuid`; });
  await page.reload();
  await expect(fill).toHaveAttribute('data-from', 'sample');
  await expect(fill).toHaveText('Fill sample names');
  await fill.click();
  await expect(page.getByTestId('va-named')).toHaveText('Named 3 of 3');
  await expect(card('SPEAKER 2').getByTestId('va-name')).toHaveValue('Mira Kapoor');
  await expect(card(DRAGUTIN).getByTestId('va-name')).toHaveValue('Dragan');
  expect((await kept(page, id)).names.map((n) => `${n.label}=${n.name}`).sort())
    .toEqual([`${DRAGUTIN}=Dragan`, 'SPEAKER 2=Mira Kapoor', `${VESNA}=Vesna`]);
});

test('a transcript from Video transcription is brought in, and nothing is written until Save', async ({ page, context }) => {
  const org = await seedOrg('va10-import');
  await useSession(context, org);
  await page.route('https://img.youtube.com/**', (r) => r.abort());
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.abort());

  // A transcript written in Video transcription, saved for the team.
  await page.goto('/transcription');
  await pageReady(page);
  // The boxes stay disabled until the desk has read its folders; keys typed before that are dropped.
  await expect(page.getByTestId('vtr-link')).toBeEnabled();
  await page.getByTestId('vtr-link').pressSequentially('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByTestId('vtr-title').pressSequentially('Hem check');
  await page.getByTestId('vtr-add').click();
  await expect(page.getByTestId('vtr-video')).toHaveCount(1);
  await page.getByTestId('vtr-write').click();
  await expect(page.getByTestId('transcript')).toHaveAttribute('data-transcript', /.+/);
  const transcriptId = (await page.getByTestId('transcript').getAttribute('data-transcript')) ?? '';
  await page.getByTestId('transcript-paste').pressSequentially(`0:05\n${VESNA}: The coat again.\n0:12 ${DRAGUTIN}: The scarf too.`);
  await page.getByTestId('transcript-paste-add').click();
  await expect(page.getByTestId('transcript-line')).toHaveCount(2);
  await expect.poll(async () => {
    const body = await (await page.request.get('/api/kept/transcription')).json() as { lines?: unknown[] };
    return body.lines?.length;
  }).toBe(2);

  await page.goto(`/transcription?transcript=${encodeURIComponent(transcriptId)}`);
  await page.getByTestId('transcript-analyse').click();
  await expect(page).toHaveURL(/\/video-analysis\?transcript=/);
  await pageReady(page);
  const root = page.getByTestId('va-page');
  const expected = `[0:05] ${VESNA}: The coat again.\n[0:12] ${DRAGUTIN}: The scarf too.`;
  await expect(page.getByTestId('va-transcript')).toHaveValue(expected);
  await expect(root).toHaveAttribute('data-tab', 'analyse');
  await expect(page.getByTestId('va-notice')).toHaveText('Brought in from Video transcription: “Hem check”, 2 lines. Save to keep it here.');
  await expect(root).toHaveAttribute('data-id', '');
  await expect(page.getByTestId('va-state')).toHaveText('Not saved');
  const none = await (await page.request.get('/api/video-analyses')).json() as { analyses: unknown[] };
  expect(none.analyses).toEqual([]);

  // Step 1's own list brings the same transcript into a new analysis.
  page.once('dialog', (d) => { void d.accept(); });
  await page.getByTestId('va-new').click();
  await expect(page.getByTestId('va-transcript')).toHaveValue('');
  await page.getByTestId('va-from-transcription').click();
  await page.locator(`[data-testid="va-source-transcript"][data-transcript="${transcriptId}"]`).getByTestId('va-source-use').click();
  await expect(page.getByTestId('va-transcript')).toHaveValue(expected);
  await expect(page.getByTestId('va-title')).toHaveValue('Hem check');
  await page.getByTestId('va-save').click();
  await expect(page.getByTestId('va-state')).toHaveText('Saved');
  await expect(root).toHaveAttribute('data-id', /^[0-9a-f-]{36}$/);
  const id = (await root.getAttribute('data-id')) ?? '';
  const saved = await (await page.request.get('/api/video-analyses')).json() as { analyses: { id: string; hasTranscript: boolean; title: string | null }[] };
  expect(saved.analyses.map((a) => [a.id, a.hasTranscript, a.title])).toEqual([[id, true, 'Hem check']]);
  // Every analysis starts with his Favourites folder.
  await tab(page, 'wish').click();
  await expect(page.getByTestId('va-folder')).toHaveCount(1);
  await expect(page.getByTestId('va-folder')).toContainText('Favourites');
});

test('a YouTube video, a transcript without times, the old addresses and the side menu’s two ways in', async ({ page, context }) => {
  const org = await seedOrg('va10-reach');
  await useSession(context, org);
  await page.route('https://img.youtube.com/**', (r) => r.abort());
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.abort());

  await page.goto('/soon/video-analysis');
  await expect(page).toHaveURL(/\/video-analysis$/);
  await pageReady(page);
  const root = page.getByTestId('va-page');
  await expect(root).toBeVisible();

  // A link that is not YouTube's is refused in words; a YouTube link is kept by its id.
  await page.getByTestId('va-link').pressSequentially('https://example.com/clip');
  await page.getByTestId('va-add-link').click();
  await expect(page.getByTestId('va-link-bad')).toHaveText('That does not look like a YouTube link.');
  await page.getByTestId('va-link').fill('');
  await page.getByTestId('va-link').pressSequentially('https://youtu.be/dQw4w9WgXcQ');
  await page.getByTestId('va-add-link').click();
  await expect(page.getByTestId('va-source')).toHaveAttribute('data-kind', 'youtube');
  await typeLines(page, [`${VESNA}: The coat.`, 'and the boots']);
  await page.getByTestId('va-save').click();
  await expect(page.getByTestId('va-state')).toHaveText('Saved');
  await expect(root).toHaveAttribute('data-id', /^[0-9a-f-]{36}$/);
  const id = (await root.getAttribute('data-id')) ?? '';

  // Its frames cannot be taken, and the page says why; a transcript without times cannot move the video, and says so.
  await tab(page, 'script').click();
  await expect(page.getByTestId('va-youtube')).toHaveAttribute('data-video', 'dQw4w9WgXcQ');
  await expect(page.getByTestId('va-capture')).toBeDisabled();
  await expect(page.getByTestId('va-yt-frames')).toContainText('YouTube does not let a page read its pictures');
  await expect(page.getByTestId('va-untimed')).toBeVisible();
  await expect(page.getByTestId('va-line')).toHaveCount(2);
  await line(page, 1).click();
  await expect(line(page, 1)).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('va-sub')).toHaveText(`${VESNA}and the boots`);
  // No scenes are marked, so his scene filter is not offered.
  await expect(page.getByTestId('va-scene-filter')).toHaveCount(0);
  await tab(page, 'boards').click();
  await expect(page.getByTestId('va-boards-none')).toBeVisible();
  await tab(page, 'mood').click();
  await expect(page.getByTestId('va-mood-none')).toBeVisible();

  // An address from before 10 December opens where that work now lives.
  await page.goto(`/video-analysis?id=${id}&step=scr`);
  await pageReady(page);
  await expect(root).toHaveAttribute('data-tab', 'script');
  await page.goto('/video-analysis?id=00000000-0000-4000-8000-000000000000');
  await pageReady(page);
  await expect(page.getByTestId('va-notice')).toHaveText('That analysis is not in this studio. A new one is open.');
  await expect(root).toHaveAttribute('data-id', '');

  // His two ways in from the side menu: Content Studio's Video Analysis, and My Space's Video transcription.
  for (const key of ['video-analysis', 'transcription']) {
    await page.goto('/designer');
    await pageReady(page);
    await clickSideItem(page, key);
    // A bare address reopens the analysis changed last, so the page does not open on an empty form.
    await expect(page).toHaveURL(new RegExp(`/video-analysis\\?id=${id}$`));
    await pageReady(page);
    await expect(root).toHaveAttribute('data-id', id);
    await expect(root).toHaveAttribute('data-tab', 'analyse');
  }
  // "New analysis" writes a new draft's own address, so a reload keeps it new instead of reopening the saved one.
  await page.getByTestId('va-new').click();
  await expect(page).toHaveURL(/[?&]new=1(&|$)/);
  await expect(root).toHaveAttribute('data-id', '');
  await page.reload();
  await pageReady(page);
  await expect(root).toHaveAttribute('data-id', '');
  await expect(page).toHaveURL(/[?&]new=1(&|$)/);
});
