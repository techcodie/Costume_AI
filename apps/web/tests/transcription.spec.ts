/**
 * preview36 PHASE 7: VIDEO TRANSCRIPTION — written, stamped or pasted, never
 * made up.
 *
 * What is asserted: a link that is not YouTube's is refused in words; a
 * YouTube link and an uploaded video are kept; a transcript is written for a
 * video, a line typed key by key, and a pasted transcript keeps its times —
 * a time on its own line belongs to the next words, as YouTube's copy has it —
 * in order; the folder is changed and everything survives a reload; the
 * printed sheet carries every line and says nobody's software wrote it; an
 * uploaded video's player stamps a line with its time; transcripts are listed
 * by folder; removing a video keeps its transcript and says so;
 * "Transcribe automatically" is disabled for a YouTube video, with D16's
 * sentence; and the Library and the sidebar reach it.
 *
 * Update 5, Prompt 10d: an uploaded video with sound is transcribed
 * automatically — a three-minute clip made here with ffmpeg (a tone over a
 * black picture), the FAKE transcriber (playwright.config pins it, with
 * one-minute parts) — its timed lines fill the transcript, and the transcript
 * and its printed sheet say what transcribed it and when.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';

/** D16's sentence, as the API's transcription route and the page both say it. */
const YOUTUBE_REFUSED = 'YouTube’s terms do not allow downloading a video to transcribe it — paste its transcript instead.';

test('a transcript is written, stamped and pasted, filed, printed, and outlives its video', async ({ page, context }) => {
  const org = await seedOrg('transcription');
  await useSession(context, org);
  // No request leaves for YouTube's thumbnails during the test.
  await page.route('https://img.youtube.com/**', (r) => r.abort());

  await page.goto('/transcription');
  await pageReady(page);
  await expect(page.getByTestId('vtr-no-videos')).toBeVisible();
  // preview36's order: the section head, the add row, then the tabs with their counts. The head keeps its line; its
  // title repeated the page's head line, so it is left out (named once).
  await expect(page.getByTestId('vtr-head')).toContainText('Add a YouTube link or upload a video');
  await expect(page.getByTestId('vtr-head').getByRole('heading')).toHaveCount(0);
  // Both are waited on first: the order read below is one-shot.
  await expect(page.getByTestId('vtr-link')).toBeAttached();
  await expect(page.getByTestId('transcription-tab-videos')).toBeAttached();
  expect(await page.evaluate(() => {
    const add = document.querySelector('[data-testid="vtr-link"]');
    const tab = document.querySelector('[data-testid="transcription-tab-videos"]');
    return add !== null && tab !== null && (add.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  }), 'the add row comes before the tabs').toBe(true);
  await expect(page.getByTestId('transcription-tab-videos-count')).toHaveText('0');
  await expect(page.getByTestId('transcription-tab-transcripts-count')).toHaveText('0');

  // A link that is not YouTube's is refused, in words. The box is disabled until the desk is ready.
  await expect(page.getByTestId('vtr-link')).toBeEnabled();
  await page.getByTestId('vtr-link').pressSequentially('https://example.com/clip');
  await page.getByTestId('vtr-add').click();
  await expect(page.getByTestId('vtr-problem')).toContainText('Paste a YouTube link');
  await page.getByTestId('vtr-link').fill('');
  await page.getByTestId('vtr-link').pressSequentially('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByTestId('vtr-title').pressSequentially('Fitting walkthrough');
  await page.getByTestId('vtr-add').click();
  await expect(page.getByTestId('vtr-video')).toHaveCount(1);
  // An ISO-BMFF header is enough for the studio's files to know it as an MP4 (Update 5, Prompt 5 uploads it).
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(12)]);
  await page.getByTestId('vtr-upload').setInputFiles({ name: 'hem-check.mp4', mimeType: 'video/mp4', buffer: mp4 });
  await expect(page.getByTestId('vtr-video')).toHaveCount(2);
  await expect(page.getByTestId('transcription-tab-videos-count')).toHaveText('2');

  const card = (title: string) => page.getByTestId('vtr-video').filter({ hasText: title });
  await expect(card('Fitting walkthrough').getByTestId('vtr-status')).toHaveText('No transcript yet');

  // Write the walkthrough's transcript: a typed line, then a pasted transcript.
  await card('Fitting walkthrough').getByTestId('vtr-write').click();
  await expect(page.getByTestId('transcript')).toBeVisible();
  await expect(page.getByTestId('transcript-title')).toHaveValue('Fitting walkthrough');
  await expect(page.getByTestId('transcript-folder')).toHaveValue('Transcripts');
  await expect(page.getByTestId('transcript-auto')).toBeDisabled();
  await expect(page.getByTestId('transcript-auto-why')).toHaveText(YOUTUBE_REFUSED);
  await page.getByTestId('transcript-add-line').click();
  await expect(page.getByTestId('transcript-line')).toHaveCount(1);
  await page.getByTestId('transcript-line-at').pressSequentially('0:05');
  await page.getByTestId('transcript-line-text').pressSequentially('Start at the shoulder seam');
  await page.getByTestId('transcript-paste').fill('0:12\nPin the hem at the ankle\n0:30 Check the collar\nNo time here');
  await page.getByTestId('transcript-paste-add').click();
  await expect(page.getByTestId('transcript-line')).toHaveCount(4);
  const lines = async (): Promise<string[][]> => page.getByTestId('transcript-line').evaluateAll((els) => els.map((e) => [
    (e.querySelector('[data-testid="transcript-line-at"]') as HTMLInputElement | null)?.value ?? 'MISSING',
    (e.querySelector('[data-testid="transcript-line-text"]') as HTMLInputElement | null)?.value ?? 'MISSING',
  ]));
  const expected = [['0:05', 'Start at the shoulder seam'], ['0:12', 'Pin the hem at the ankle'], ['0:30', 'Check the collar'], ['', 'No time here']];
  expect(await lines()).toEqual(expected);
  await page.getByTestId('transcript-folder').fill('');
  await page.getByTestId('transcript-folder').pressSequentially('Fittings');

  // Saved for the team (Update 5, Prompt 5): wait for the server to hold the last keystroke, then reload.
  await expect.poll(async () => {
    const body = await (await page.request.get('/api/kept/transcription')).json() as { transcripts?: { folder: string }[]; lines?: unknown[] };
    return [body.transcripts?.map((t) => t.folder), body.lines?.length];
  }).toEqual([['Fittings'], 4]);
  await page.reload();
  await expect(page.getByTestId('transcript-line')).toHaveCount(4);
  expect(await lines()).toEqual(expected);
  await expect(page.getByTestId('transcript-folder')).toHaveValue('Fittings');

  // Printed: every line, on the organisation's letterhead.
  await page.getByTestId('transcript-print').click();
  await expect(page.getByTestId('transcript-print')).toBeVisible();
  await expect(page.getByTestId('transcript-print-title')).toHaveText('Fitting walkthrough');
  await expect(page.getByTestId('transcript-print-line')).toHaveCount(4);
  await expect(page.getByTestId('transcript-print')).toContainText('No speech-to-text service or AI wrote it.');

  // The uploaded video: its player stamps a line with its time.
  await page.goto('/transcription');
  await expect(card('Fitting walkthrough').getByTestId('vtr-status')).toHaveText('Transcript: 4 lines');
  await card('hem-check.mp4').getByTestId('vtr-write').click();
  await expect(page.getByTestId('transcript-player')).toBeVisible();
  await page.getByTestId('transcript-stamp').click();
  await expect(page.getByTestId('transcript-line')).toHaveCount(1);
  await expect(page.getByTestId('transcript-line-at')).toHaveValue('0:00');

  // Listed by folder.
  await page.goto('/transcription?tab=transcripts');
  await expect(page.getByTestId('vtr-folder')).toHaveCount(2);
  await expect(page.locator('[data-testid="vtr-folder"][data-folder="Fittings"] [data-testid="vtr-transcript"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="vtr-folder"][data-folder="Transcripts"] [data-testid="vtr-transcript"]')).toHaveCount(1);

  // Removing a video keeps its transcript, and says so.
  await page.goto('/transcription');
  await card('Fitting walkthrough').getByTestId('vtr-remove').click();
  await expect(page.getByTestId('vtr-video')).toHaveCount(1);
  await page.goto('/transcription?tab=transcripts');
  await expect(page.getByTestId('vtr-transcript')).toHaveCount(2);
  await page.locator('[data-testid="vtr-folder"][data-folder="Fittings"] [data-testid="vtr-transcript"] a').filter({ hasText: 'Fitting walkthrough' }).click();
  await expect(page.getByTestId('transcript-no-video')).toBeVisible();
  await expect(page.getByTestId('transcript-line')).toHaveCount(4);

  // The Library counts them from the server and reaches the page. The sidebar's Video transcription opens Video
  // analysis, as sir's 10 December file wires it; its step 1 lists these transcripts and links here.
  await page.goto('/library?tab=saved');
  await expect(page.locator('[data-testid="library-folder"][data-folder="transcripts"] [data-testid="library-folder-count"]'))
    .toHaveText('2 transcripts');
  await expect(page.locator('[data-testid="library-folder"][data-folder="transcripts"]')).toHaveAttribute('href', '/transcription?tab=transcripts');
  await expect(page.getByTestId('nav-transcription')).toHaveAttribute('href', '/video-analysis');
});

test('an uploaded video is transcribed automatically: timed lines, and what wrote them', async ({ page, context }) => {
  // The clip, made here: ffmpeg is needed, as it is on the server; the test fails, saying so, without it.
  const dir = mkdtempSync(path.join(os.tmpdir(), 'e2e-transcribe-'));
  try {
    const clip = path.join(dir, 'fitting-notes.mp4');
    const made = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=180',
      '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=180', '-shortest', '-c:v', 'mpeg4', '-q:v', '31', '-c:a', 'aac', '-b:a', '32k', clip]);
    expect(made.status, `ffmpeg is needed to make the clip: ${made.error?.message ?? made.stderr.toString()}`).toBe(0);

    const org = await seedOrg('transcribe-auto');
    await useSession(context, org);
    await page.goto('/transcription');
    await pageReady(page);
    await page.getByTestId('vtr-upload').setInputFiles({ name: 'fitting-notes.mp4', mimeType: 'video/mp4', buffer: readFileSync(clip) });
    await expect(page.getByTestId('vtr-video')).toHaveCount(1);
    await page.getByTestId('vtr-write').click();
    await expect(page.getByTestId('transcript')).toBeVisible();
    await expect(page.getByTestId('transcript-empty')).toBeVisible();

    const auto = page.getByTestId('transcript-auto');
    await expect(auto).toBeEnabled();
    await auto.click();
    // Three one-minute parts, a line every twenty seconds: nine lines, timed from the start of the video.
    await expect(page.getByTestId('transcript-line')).toHaveCount(9, { timeout: 60_000 });
    const times = await page.getByTestId('transcript-line-at').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    expect(times).toEqual(['0:00', '0:20', '0:40', '1:00', '1:20', '1:40', '2:00', '2:20', '2:40']);
    await expect(page.getByTestId('transcript-provenance')).toHaveText(/^Transcribed by the FAKE transcriber \(no speech service ran\) on \d{1,2} [A-Z][a-z]{2} \d{4}\.$/);
    // It never writes over lines: the button is off now that there are some.
    await expect(auto).toBeDisabled();

    // The printed sheet says the same.
    await page.getByTestId('transcript-print').click();
    await expect(page.getByTestId('transcript-print-line')).toHaveCount(9);
    await expect(page.getByTestId('transcript-print-provenance')).toHaveText(/^Transcribed by the FAKE transcriber \(no speech service ran\) on /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preview36’s “Save transcript in folder”: a transcript started from the add row is filed where it says', async ({ page, context }) => {
  const org = await seedOrg('transcription-folder');
  await useSession(context, org);
  await page.route('https://img.youtube.com/**', (r) => r.abort());
  await page.goto('/transcription');
  await pageReady(page);
  await expect(page.getByTestId('vtr-folder-pick')).toHaveValue('Transcripts');
  await page.getByTestId('vtr-folder-pick').fill('');
  await page.getByTestId('vtr-folder-pick').pressSequentially('Costume calls');
  await expect(page.getByTestId('vtr-link')).toBeEnabled();
  await page.getByTestId('vtr-link').pressSequentially('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByTestId('vtr-title').pressSequentially('Look test');
  await page.getByTestId('vtr-add').click();
  await expect(page.getByTestId('vtr-video')).toHaveCount(1);
  await page.getByTestId('vtr-write').click();
  await expect(page.getByTestId('transcript-folder')).toHaveValue('Costume calls');
  // Kept for the team, not only on this screen: read again from the server.
  await page.reload();
  await expect(page.getByTestId('transcript-folder')).toHaveValue('Costume calls');
  await page.goto('/transcription?tab=transcripts');
  await expect(page.locator('[data-testid="vtr-folder"][data-folder="Costume calls"] [data-testid="vtr-transcript"]')).toHaveCount(1);
});


test('a YouTube link handed over from Costume AI Research waits in the add row, and nothing is added until Add video', async ({ page, context }) => {
  const org = await seedOrg('vtr-link-handover');
  await useSession(context, org);
  const link = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  await page.goto(`/transcription?link=${encodeURIComponent(link)}`);
  await pageReady(page);
  // The field is enabled once the kept transcripts have loaded: only then is "none added" a reading of them.
  await expect(page.getByTestId('vtr-link')).toBeEnabled();
  await expect(page.getByTestId('vtr-link')).toHaveValue(link);
  // Held, not added: following the link created nothing.
  await expect(page.getByTestId('vtr-video')).toHaveCount(0);
  // The audio page has no link field, so a link handed to it is not held anywhere.
  await page.goto(`/transcription/audio?link=${encodeURIComponent(link)}`);
  await pageReady(page);
  // The audio page: its head line names it, and its section head says what it holds (its title was the same name again).
  await expect(page.locator('main#main h1')).toHaveText('Audio transcriptions');
  await expect(page.getByTestId('vtr-head')).toContainText('Upload a recording');
  await expect(page.getByTestId('vtr-link')).toHaveCount(0);
});
