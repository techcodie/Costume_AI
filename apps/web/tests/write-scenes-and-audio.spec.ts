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

/** A new sheet, its text typed key by key; returns its id. */
async function newSheet(page: Page, title: string, text: string): Promise<string> {
  const before = await sheetIds(page);
  await page.getByTestId('ws-new').click();
  await expect(page.getByTestId('ws-scene')).toHaveCount(before.length + 1);
  const id = (await sheetIds(page)).find((x) => !before.includes(x)) ?? '';
  expect(id, 'the new sheet has no id').not.toBe('');
  await page.getByTestId('ws-title').pressSequentially(title);
  await page.getByTestId('ws-paper').pressSequentially(text);
  return id;
}
const sheetIds = async (page: Page): Promise<string[]> =>
  page.getByTestId('ws-scene').evaluateAll((els) => els.map((e) => e.getAttribute('data-scene') ?? ''));
const sheet = (page: Page, id: string) => page.locator(`[data-testid="ws-scene"][data-scene="${id}"]`);

const sceneRows = (projectId: string) => withOwner((sql) => sql<{ id: string; int_ext: string | null; location: string | null; time_of_day: string | null }[]>`
  select id, int_ext, location, time_of_day from written_scenes where project_id = ${projectId}::uuid order by order_key`);
const bodyOf = async (id: string): Promise<string | null> => (await withOwner((sql) => sql<{ body: string | null }[]>`select body from written_scenes where id = ${id}::uuid`))[0]?.body ?? null;

test('scenes written here go to Scene Studio as a draft the parser reads: its scenes, its characters', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('write-scenes');
  await useSession(context, org);
  await page.goto('/write-scenes');
  await pageReady(page);
  await expect(page.getByTestId('ws-empty')).toBeVisible();

  const war = 'INT. WAR ROOM - NIGHT\n\nVESNA studies the map.\n\nVESNA (V.O.)\nThe line will not hold.';
  const corridor = 'EXT. CORRIDOR\n\nRain on the glass.\n\nDRAGUTIN MILOSAVLJEVIC\nAgain.';
  const warId = await newSheet(page, 'War room', war);
  await expect.poll(() => bodyOf(warId), { timeout: 15_000 }).toBe(war);
  await expect(page.getByTestId('ws-save')).toHaveAttribute('data-state', 'saved');
  // The panel is the parser's reading of the sheet.
  await expect(page.getByTestId('ws-n-characters')).toHaveText('1');
  await expect(page.getByTestId('ws-place')).toHaveText(['INT. WAR ROOM - NIGHT']);

  const corridorId = await newSheet(page, 'Corridor', corridor);
  await expect.poll(() => bodyOf(corridorId), { timeout: 15_000 }).toBe(corridor);

  // Moved by identity: the corridor first.
  await sheet(page, corridorId).getByTestId('ws-up').click();
  await expect.poll(async () => (await sceneRows(org.projectId)).map((s) => s.id)).toEqual([corridorId, warId]);
  await page.getByTestId('ws-panel-export').click();
  // The file follows the move (a retrying match, not a one-shot read).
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
  expect(await withOwner((sql) => sql`select scene_ids from written_scene_sends where script_id = ${scriptId}::uuid`)).toEqual([{ scene_ids: [corridorId, warId] }]);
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

test('a sheet with no scene heading is named, and nothing is sent until it has one', async ({ page, context }) => {
  const org = await seedOrg('write-scenes-problem');
  await useSession(context, org);
  await page.goto('/write-scenes');
  await pageReady(page);
  const id = await newSheet(page, 'Loose words', 'Who is there?');
  await expect.poll(() => bodyOf(id), { timeout: 15_000 }).toBe('Who is there?');
  await page.getByTestId('ws-panel-export').click();
  await expect(page.locator(`[data-testid="ws-problem"][data-scene="${id}"]`)).toHaveText('Sheet 1: it has no scene heading — start a line with INT. or EXT.');
  await expect(page.getByTestId('ws-send-button')).toBeDisabled();

  // A research link is kept in the sheet's notes.
  await page.getByTestId('ws-link').pressSequentially('https://youtu.be/abc123');
  await page.getByTestId('ws-link').press('Enter');
  await expect.poll(async () => (await withOwner((sql) => sql<{ notes: string | null }[]>`select notes from written_scenes where id = ${id}::uuid`))[0]?.notes ?? '', { timeout: 15_000 }).toContain('https://youtu.be/abc123');

  // A guide answer is kept in the sheet's notes.
  await page.getByTestId('ws-panel-ask').click();
  await page.getByTestId('ws-own').pressSequentially('police at night');
  await page.getByTestId('ws-own').press('Enter');
  await page.getByTestId('ws-keep').click();
  await expect.poll(async () => (await withOwner((sql) => sql<{ notes: string | null }[]>`select notes from written_scenes where id = ${id}::uuid`))[0]?.notes ?? '', { timeout: 15_000 }).toContain('Police');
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
    await page.locator(`[data-testid="vtr-video"][data-video="${item}"]`).click();
    const player = page.getByTestId('transcript-player');
    await expect(player).toBeAttached();
    expect(await player.evaluate((el) => el.tagName)).toBe('AUDIO');

    // The same job as a video's: two one-minute parts, a line every twenty seconds.
    await page.getByTestId('transcript-auto').click();
    await expect(page.getByTestId('transcript-line')).toHaveCount(6, { timeout: 60_000 });
    await expect(page.getByTestId('transcript-line-time')).toHaveText(['0:00', '0:20', '0:40', '1:00', '1:20', '1:40']);
    await expect(page.getByTestId('transcript-provenance')).toHaveText(/^Transcribed by the FAKE transcriber \(no speech service ran\) on /);

    // As a document, and asked about: the answer is lines of the transcript, never a sentence made up about them.
    await page.getByTestId('aud-document').click();
    await expect(page.getByTestId('aud-page')).toHaveCount(1);
    await page.getByTestId('aud-ask').pressSequentially('helicopter');
    await page.getByTestId('aud-ask').press('Enter');
    await expect(page.getByTestId('aud-answers')).toContainText('No line has those words.');

    await page.getByTestId('aud-export').click();
    await page.getByTestId('transcript-print').click();
    await expect(page.getByTestId('transcript-print-line')).toHaveCount(6);
    await expect(page.getByTestId('transcript-print')).toContainText('Uploaded recording');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
