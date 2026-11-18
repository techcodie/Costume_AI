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
 * "Transcribe automatically" is disabled; and the Library and the sidebar
 * reach it.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test('a transcript is written, stamped and pasted, filed, printed, and outlives its video', async ({ page, context }) => {
  const org = await seedOrg('transcription');
  await useSession(context, org);
  // No request leaves for YouTube's thumbnails during the test.
  await page.route('https://img.youtube.com/**', (r) => r.abort());

  await page.goto('/transcription');
  await expect(page.getByTestId('vtr-no-videos')).toBeVisible();

  // A link that is not YouTube's is refused, in words.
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

  const card = (title: string) => page.getByTestId('vtr-video').filter({ hasText: title });
  await expect(card('Fitting walkthrough').getByTestId('vtr-status')).toHaveText('No transcript yet');

  // Write the walkthrough's transcript: a typed line, then a pasted transcript.
  await card('Fitting walkthrough').getByTestId('vtr-write').click();
  await expect(page.getByTestId('transcript')).toBeVisible();
  await expect(page.getByTestId('transcript-title')).toHaveValue('Fitting walkthrough');
  await expect(page.getByTestId('transcript-folder')).toHaveValue('Transcripts');
  await expect(page.getByRole('button', { name: 'Transcribe automatically' })).toBeDisabled();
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

  // The Library counts them from the server, and the sidebar reaches the page, with no Preview tag (Update 5, Prompt 5).
  await page.goto('/library');
  await expect(page.locator('[data-testid="library-folder"][data-folder="transcripts"] [data-testid="library-folder-count"]'))
    .toHaveText('2 transcripts');
  await expect(page.getByTestId('nav-transcription')).toHaveAttribute('href', '/transcription');
  await expect(page.getByTestId('sidebar-preview-transcription')).toHaveCount(0);
});
