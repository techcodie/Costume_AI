/**
 * WRITE YOUR OWN SCENES and AUDIO TRANSCRIPTIONS (the teacher's Content Studio
 * menu; 0154, and Video transcription's desk in its audio mode).
 *
 * Written scenes go to Scene Studio THROUGH THE PARSER: the test asks the
 * parsed draft — its scenes in Scene Studio, its characters on Characters —
 * rather than trusting the page's own account. Every write is read back from
 * the rows. Lines are found by the id they carry, never by where they sit;
 * text is typed key by key. Script text is the corpus vocabulary only.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const elementIds = async (page: Page): Promise<string[]> =>
  page.getByTestId('ws-element').evaluateAll((els) => els.map((e) => e.getAttribute('data-element') ?? ''));

/** Adds a line of a kind and types into it; returns the line's own id. */
async function addLine(page: Page, kind: string, text: string, extension?: string): Promise<string> {
  const before = await elementIds(page);
  await page.locator(`[data-testid="ws-add"][data-kind="${kind}"]`).click();
  await expect(page.getByTestId('ws-element')).toHaveCount(before.length + 1);
  const id = (await elementIds(page)).find((x) => !before.includes(x)) ?? '';
  expect(id, 'the new line has no id').not.toBe('');
  const row = page.locator(`[data-testid="ws-element"][data-element="${id}"]`);
  await row.getByTestId('ws-el-text').pressSequentially(text);
  if (extension !== undefined) await row.getByTestId('ws-el-extension').selectOption(extension);
  return id;
}

/** A new scene from the list, its heading typed; returns its id. */
async function newScene(page: Page, intExt: string, place: string, time: string | null): Promise<string> {
  await page.getByTestId('ws-new').click();
  await expect(page).toHaveURL(/\/write-scenes\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split('/').pop() ?? '';
  await expect(page.getByTestId('ws-editor')).toHaveAttribute('data-scene', id);
  await page.getByTestId('ws-int-ext').selectOption(intExt);
  await page.getByTestId('ws-location').pressSequentially(place);
  if (time !== null) await page.getByTestId('ws-time').pressSequentially(time);
  return id;
}

const sceneRows = (projectId: string) => withOwner((sql) => sql<{ id: string; int_ext: string | null; location: string | null; time_of_day: string | null }[]>`
  select id, int_ext, location, time_of_day from written_scenes where project_id = ${projectId}::uuid order by order_key`);
const elementRows = (sceneId: string) => withOwner((sql) => sql<{ id: string; kind: string; text: string; extension: string | null }[]>`
  select id, kind, text, extension from written_scene_elements where scene_id = ${sceneId}::uuid order by position`);

test('scenes written here go to Scene Studio as a draft the parser reads: its scenes, its characters', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('write-scenes');
  await useSession(context, org);
  await page.goto('/write-scenes');
  await pageReady(page);
  await expect(page.getByTestId('ws-empty')).toBeVisible();

  // The first scene, by clicking: a heading, action, a cue with V.O., dialogue.
  const war = await newScene(page, 'INT', 'War room', 'Night');
  const a1 = await addLine(page, 'action', 'VESNA studies the map.');
  const c1 = await addLine(page, 'character', 'Vesna', 'V.O.');
  const d1 = await addLine(page, 'dialogue', 'The line will not hold.');
  await expect(page.getByTestId('ws-heading')).toHaveText('INT. WAR ROOM - NIGHT');
  await expect.poll(async () => elementRows(war), { timeout: 15_000 }).toEqual([
    { id: a1, kind: 'action', text: 'VESNA studies the map.', extension: null },
    { id: c1, kind: 'character', text: 'Vesna', extension: 'V.O.' },
    { id: d1, kind: 'dialogue', text: 'The line will not hold.', extension: null },
  ]);
  await expect(page.getByTestId('ws-save')).toHaveAttribute('data-state', 'saved');
  // What the file will say is the API's, read after the save.
  await expect(page.getByTestId('ws-scene-fountain')).toContainText('VESNA (V.O.)');

  // The second scene.
  await page.getByTestId('ws-back').click();
  await expect(page.getByTestId('ws-scene')).toHaveCount(1);
  const corridor = await newScene(page, 'EXT', 'Corridor', null);
  await addLine(page, 'action', 'Rain on the glass.');
  await addLine(page, 'character', 'DRAGUTIN MILOSAVLJEVIC');
  await addLine(page, 'dialogue', 'Again.');
  await expect.poll(async () => (await elementRows(corridor)).length, { timeout: 15_000 }).toBe(3);
  await expect(page.getByTestId('ws-save')).toHaveAttribute('data-state', 'saved');

  // Moved by identity: the corridor first.
  await page.getByTestId('ws-back').click();
  await expect(page.getByTestId('ws-scene')).toHaveCount(2);
  await page.locator(`[data-testid="ws-scene"][data-scene="${corridor}"]`).getByTestId('ws-up').click();
  await expect.poll(async () => (await sceneRows(org.projectId)).map((s) => s.id)).toEqual([corridor, war]);
  // The file follows the move: the corridor's heading before the war room's (a retrying match, not a one-shot read).
  await expect(page.getByTestId('ws-fountain')).toHaveText(/EXT\. CORRIDOR[\s\S]*INT\. WAR ROOM - NIGHT/);

  // Sent: the parser reads two scenes and two characters, and the send is kept.
  await page.getByTestId('ws-send-button').click();
  const result = page.getByTestId('ws-send-result');
  await expect(result).toHaveAttribute('data-result', 'sent');
  await expect(result).toContainText('the parser read 2 scenes and 2 characters');
  const scriptId = await result.getAttribute('data-script') ?? '';
  const [script] = await withOwner((sql) => sql<{ source_format: string; scene_count: number; filename: string }[]>`
    select source_format, scene_count, filename from scripts where id = ${scriptId}::uuid and project_id = ${org.projectId}::uuid`);
  expect(script).toMatchObject({ source_format: 'fountain', scene_count: 2 });
  expect(await withOwner((sql) => sql`select scene_ids from written_scene_sends where script_id = ${scriptId}::uuid`)).toEqual([{ scene_ids: [corridor, war] }]);
  await expect(page.locator(`[data-testid="ws-sent"][data-script="${scriptId}"]`)).toHaveCount(1);

  // The same file again is that draft: nothing parsed twice.
  await page.getByTestId('ws-send-button').click();
  await expect(result).toHaveAttribute('data-result', 'unchanged');
  await expect(result).toHaveAttribute('data-script', scriptId);
  expect(await withOwner((sql) => sql`select count(*)::int as n from scripts where project_id = ${org.projectId}::uuid`)).toEqual([{ n: 1 }]);

  // In Scene Studio: the parsed draft, its two scenes.
  await page.getByTestId('ws-open-draft').click();
  await expect(page).toHaveURL(new RegExp(`/scene\\?script=${scriptId}$`));
  await expect(page.getByTestId('script-crumb')).toHaveText(script?.filename ?? '');
  await expect(page.getByTestId('scene-card')).toHaveCount(2);

  // On Characters: the two the parser found — made by the parse, not by the cues typed.
  const characters = await withOwner((sql) => sql<{ id: string; canonical_name: string }[]>`
    select id, canonical_name from characters where project_id = ${org.projectId}::uuid order by canonical_name`);
  expect(characters.map((c) => c.canonical_name.toUpperCase())).toEqual(['DRAGUTIN MILOSAVLJEVIC', 'VESNA']);
  await page.goto('/characters');
  for (const c of characters) await expect(page.locator(`[data-testid="pc-character"][data-character="${c.id}"]`)).toHaveCount(1);
});

test('a scene the parser would misread is named, and nothing is sent until it is fixed', async ({ page, context }) => {
  const org = await seedOrg('write-scenes-problem');
  await useSession(context, org);
  await page.goto('/write-scenes');
  await pageReady(page);
  const s = await newScene(page, 'INT', 'War room', 'Night');
  await addLine(page, 'dialogue', 'Who is there?');
  await expect.poll(async () => (await elementRows(s)).length, { timeout: 15_000 }).toBe(1);
  await expect(page.locator('[data-testid="ws-scene-problems"] [data-testid="ws-problem"]')).toHaveText(['Scene 1: dialogue needs a character’s name above it.']);

  await page.getByTestId('ws-back').click();
  await expect(page.locator(`[data-testid="ws-problem"][data-scene="${s}"]`)).toHaveCount(1);
  await expect(page.getByTestId('ws-send-button')).toBeDisabled();
  expect(await withOwner((sql) => sql`select count(*)::int as n from written_scene_sends where project_id = ${org.projectId}::uuid`)).toEqual([{ n: 0 }]);
});

test('Audio transcriptions: a recording is uploaded, kept apart from the videos, transcribed by the same job and printed as a recording', async ({ page, context }) => {
  test.setTimeout(150_000);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'e2e-audio-'));
  try {
    const clip = path.join(dir, 'fitting-call.m4a');
    const made = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=120', '-c:a', 'aac', '-b:a', '32k', clip]);
    expect(made.status, `ffmpeg is needed to make the recording: ${made.error?.message ?? made.stderr.toString()}`).toBe(0);

    const org = await seedOrg('audio-transcriptions');
    await useSession(context, org);
    await page.goto('/transcription/audio');
    await pageReady(page);
    await expect(page.getByTestId('transcription')).toHaveAttribute('data-media', 'audio');
    await expect(page.getByTestId('vtr-link')).toHaveCount(0);
    await page.getByTestId('vtr-upload').setInputFiles({ name: 'fitting-call.m4a', mimeType: 'audio/mp4', buffer: readFileSync(clip) });
    await expect(page.getByTestId('vtr-video')).toHaveCount(1);
    const item = await page.getByTestId('vtr-video').getAttribute('data-video') ?? '';
    const [kept] = await withOwner((sql) => sql<{ kind: string }[]>`
      select f.kind from transcript_videos v join org_files f on f.id = v.file_id where v.org_id = ${org.orgId}::uuid and v.client_id = ${item}`);
    expect(kept).toEqual({ kind: 'audio' });

    // Video transcription lists its own media, not this recording.
    await page.goto('/transcription');
    await expect(page.getByTestId('vtr-no-videos')).toBeVisible();
    await expect(page.locator(`[data-testid="vtr-video"][data-video="${item}"]`)).toHaveCount(0);

    await page.goto('/transcription/audio');
    await page.locator(`[data-testid="vtr-video"][data-video="${item}"]`).getByTestId('vtr-write').click();
    await expect(page).toHaveURL(/\/transcription\/audio\?transcript=/);
    const player = page.getByTestId('transcript-player');
    await expect(player).toBeVisible();
    expect(await player.evaluate((el) => el.tagName)).toBe('AUDIO');

    // The same job as a video's: two one-minute parts, a line every twenty seconds.
    await page.getByTestId('transcript-auto').click();
    await expect(page.getByTestId('transcript-line')).toHaveCount(6, { timeout: 60_000 });
    const times = await page.getByTestId('transcript-line-at').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    expect(times).toEqual(['0:00', '0:20', '0:40', '1:00', '1:20', '1:40']);
    await expect(page.getByTestId('transcript-provenance')).toHaveText(/^Transcribed by the FAKE transcriber \(no speech service ran\) on /);

    await page.getByTestId('transcript-print').click();
    await expect(page.getByTestId('transcript-print-line')).toHaveCount(6);
    await expect(page.getByTestId('transcript-print')).toContainText('Uploaded recording');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
