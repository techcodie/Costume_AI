/**
 * SIR'S VIDEO ANALYSIS (Content Studio › Video Analysis, his 7 December file), with the FAKE provider.
 *
 * What is asserted: his module switch and six steps; a YouTube link is kept by its id and anything else is
 * refused in words; the transcript's counts are the numbers its text gives (words said, lines, length from the
 * times, pace, words a minute) and say they are counted; a model's analysis, speaker estimate and script are
 * written under the provider's name, the estimate BESIDE the speakers the labels name and never in their place;
 * garments mentioned are counted and garments seen on screen say they are not read; a script is written, revised
 * and edited, and says so; a changed transcript marks the analysis stale; everything is saved, reopened by its id
 * from the address and from the studio's list, and deleted. A transcript from Video transcription is brought in
 * by its link and by the step's own list, and nothing is written until Save. The old Coming soon address opens
 * the page, and the side menu reaches it.
 *
 * Rows are found by their identity (data-analysis, data-speaker, data-word, data-transcript), never by position.
 */
import { expect, test, type Page } from '@playwright/test';

import { clickSideItem, pageReady, seedOrg, useSession } from './fixtures';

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

/** Types a transcript a line at a time, every character a keystroke. */
async function typeLines(page: Page, lines: string[]): Promise<void> {
  const box = page.getByTestId('va-transcript');
  await box.click();
  for (const [i, line] of lines.entries()) {
    if (i > 0) await page.keyboard.press('Enter');
    await box.pressSequentially(line);
  }
}

/** Adds a line at the very end of a text area, every character a keystroke (the caret is put at the end first, not by a platform key). */
async function typeAtEnd(page: Page, testid: string, line: string): Promise<void> {
  const box = page.getByTestId(testid);
  await box.focus();
  await box.evaluate((el) => { const t = el as HTMLTextAreaElement; t.setSelectionRange(t.value.length, t.value.length); });
  await page.keyboard.press('Enter');
  await page.keyboard.type(line);
}

const step = (page: Page, key: string) => page.getByTestId(`va-step-${key}`);

test('the six steps with the FAKE provider: counted beside the model’s, saved, reopened and deleted', async ({ page, context }) => {
  const org = await seedOrg('video-analysis');
  await useSession(context, org);
  // Nothing leaves for YouTube during the test.
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.abort());
  await page.route('https://img.youtube.com/**', (r) => r.abort());

  await page.goto('/video-analysis');
  await pageReady(page);
  const root = page.getByTestId('va-page');
  await expect(root).toHaveAttribute('data-step', 'src');
  // His module switch: three modules, each its own address; this one is current.
  await expect(page.getByTestId('va-mod-scene')).toHaveAttribute('href', '/scene-research');
  await expect(page.getByTestId('va-mod-design')).toHaveAttribute('href', '/scene-research?mod=design');
  await expect(page.getByTestId('va-mod-video')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-testid^="va-step-"]')).toHaveText(['1Video', '2Transcript', '3Analysis', '4Speakers', '5Garments', '6Script']);
  await expect(page.getByTestId('va-saved-none')).toBeVisible();
  await expect(page.getByTestId('va-state')).toHaveText('Nothing to save yet');
  await expect(page.getByTestId('va-save')).toBeDisabled();

  // The steps that read a transcript say so before there is one.
  await step(page, 'an').click();
  await expect(page.getByTestId('va-need-transcript')).toBeVisible();
  await step(page, 'src').click();

  // 1 · Video: a link that is not YouTube's is refused in words; a YouTube link is kept by its id.
  await page.getByTestId('va-title').pressSequentially('Fitting walkthrough');
  await expect(page.getByTestId('va-title')).toHaveValue('Fitting walkthrough');
  await page.getByTestId('va-kind-youtube').click();
  await page.getByTestId('va-link').pressSequentially('https://example.com/clip');
  await page.getByTestId('va-add-link').click();
  await expect(page.getByTestId('va-link-bad')).toHaveText('That does not look like a YouTube link.');
  await page.getByTestId('va-link').fill('');
  await page.getByTestId('va-link').pressSequentially('https://youtu.be/dQw4w9WgXcQ');
  await page.getByTestId('va-add-link').click();
  await expect(page.getByTestId('va-youtube')).toHaveAttribute('data-video', 'dQw4w9WgXcQ');
  await expect(page.getByTestId('va-source-kind')).toHaveText('YouTube');
  await expect(page.getByTestId('va-state')).toHaveText('Not saved');

  // 2 · Transcript: what is counted is the numbers the text gives.
  await page.getByTestId('va-next-tr').click();
  await expect(root).toHaveAttribute('data-step', 'tr');
  await expect(page).toHaveURL(/[?&]step=tr/);
  await typeLines(page, [
    '[00:02] VESNA: The wool coat is too heavy.',
    '[00:09] DRAGUTIN MILOSAVLJEVIC: Try the linen jacket.',
    '[01:04] VESNA: Fine, and boots.',
  ]);
  const glance = page.getByTestId('va-glance');
  await expect(glance).toContainText('Counted from your text, no AI.');
  // 6 + 4 + 3 words SAID: the times and the labels are not words.
  await expect(page.getByTestId('va-words')).toHaveText('13');
  await expect(page.getByTestId('va-lines')).toHaveText('3');
  await expect(page.getByTestId('va-length')).toHaveText('1:04');
  // 13 words over 64 seconds.
  await expect(page.getByTestId('va-pace')).toHaveText('12 wpm');
  await expect(page.getByTestId('va-per-minute')).toHaveAttribute('aria-label', 'Words said in each minute: 10, 3');

  await page.getByTestId('va-save').click();
  await expect(page.getByTestId('va-state')).toHaveText('Saved');
  await expect(root).toHaveAttribute('data-id', /^[0-9a-f-]{36}$/);
  const id = (await root.getAttribute('data-id')) ?? '';
  await expect(page).toHaveURL(new RegExp(`[?&]id=${id}`));

  // 3 · Analysis: the model's, under the provider's name; the quick read beside it is counted.
  await step(page, 'an').click();
  await expect(page.getByTestId('va-analysis-none')).toBeVisible();
  await page.getByTestId('va-run-an').click();
  await expect(page.getByTestId('va-summary')).toHaveText('FAKE ANALYSIS, no model ran: a transcript of 3 lines.');
  await expect(page.getByTestId('va-analysis-by')).toContainText('Written by the FAKE provider (no model ran) on ');
  await expect(page.getByTestId('va-analysis-by')).toHaveAttribute('data-provider', 'fake');
  await expect(page.getByTestId('va-analysis-by')).toHaveAttribute('data-stale', 'false');
  await expect(page.getByTestId('va-quick')).toContainText('Counted from your text: 13 words, 3 lines, 2 named speakers.');

  // 4 · Speakers: the labels' counts, and the model's estimate beside them.
  await step(page, 'spk').click();
  const label = (name: string) => page.locator(`[data-testid="va-label"][data-speaker="${name}"]`);
  await expect(page.getByTestId('va-label')).toHaveCount(2);
  await expect(label('VESNA').getByTestId('va-label-turns-n')).toHaveText('2');
  await expect(label('VESNA').getByTestId('va-label-words')).toHaveText('9');
  await expect(label('DRAGUTIN MILOSAVLJEVIC').getByTestId('va-label-turns-n')).toHaveText('1');
  await expect(label('DRAGUTIN MILOSAVLJEVIC').getByTestId('va-label-words')).toHaveText('4');
  await expect(page.getByTestId('va-label-count')).toHaveText('2');
  await expect(page.getByTestId('va-label-turns')).toHaveText('3');
  await expect(page.getByTestId('va-label-most')).toHaveText('VESNA');
  await expect(page.getByTestId('va-estimate-none')).toBeVisible();
  await page.getByTestId('va-run-spk').click();
  await expect(page.getByTestId('va-estimate-count')).toHaveText('2');
  await expect(page.getByTestId('va-estimate-confidence')).toHaveText('low');
  await expect(page.locator('[data-testid="va-estimated"][data-speaker="VESNA"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="va-estimated"][data-speaker="DRAGUTIN MILOSAVLJEVIC"]')).toHaveCount(1);
  await expect(page.getByTestId('va-estimate-by')).toHaveAttribute('data-provider', 'fake');
  // The estimate sits beside the labels and never replaces them.
  await expect(page.getByTestId('va-label')).toHaveCount(2);
  await expect(page.getByTestId('va-labels')).toContainText('Counted from your text, no AI.');

  // 5 · Garments: mentioned, counted by word; seen on screen, not read, and it says so.
  await step(page, 'gar').click();
  await expect(page.getByTestId('va-garment')).toHaveCount(5);
  for (const word of ['coat', 'jacket', 'boots', 'wool', 'linen']) {
    await expect(page.locator(`[data-testid="va-garment"][data-word="${word}"]`).getByTestId('va-garment-n')).toHaveText('1');
  }
  await expect(page.getByTestId('va-garments-total')).toHaveText('5 different garment words, 5 mentions.');
  await expect(page.getByTestId('va-garments-seen')).toContainText('Not available yet.');

  // 6 · Script: a format and remarks, written from all three inputs; the run saves them first.
  await step(page, 'scr').click();
  await page.locator('[data-testid="va-format"][data-format="Song"]').click();
  await expect(page.locator('[data-testid="va-format"][data-format="Song"]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('va-remarks').pressSequentially('Darker, with costume notes');
  await expect(page.getByTestId('va-remarks')).toHaveValue('Darker, with costume notes');
  for (const input of ['transcript', 'analysis', 'speakers']) {
    await expect(page.locator(`[data-testid="va-use"][data-input="${input}"]`)).toBeChecked();
  }
  await expect(page.getByTestId('va-state')).toHaveText('Not saved');
  await page.getByTestId('va-write').click();
  const script = page.getByTestId('va-script');
  await expect(script).toHaveValue(/^FAKE SCRIPT, no model ran\.\nFormat: Song\nRemarks: Darker, with costume notes\nWritten new\.\nTranscript lines read: 3\./);
  await expect(page.getByTestId('va-script-by')).toContainText('as a Song, from the transcript, the analysis and the speaker estimate.');
  await expect(page.getByTestId('va-script-by')).toHaveAttribute('data-edited', 'false');
  await expect(page.getByTestId('va-state')).toHaveText('Saved');

  await page.getByTestId('va-revise').click();
  await expect(script).toHaveValue(/Revised from the current script\./);
  await expect(page.getByTestId('va-script-by')).toContainText('revising the script before it');

  // Edited by hand: it is the person's in part now, and says so once saved.
  await typeAtEnd(page, 'va-script', 'Our own closing line.');
  await page.getByTestId('va-save').click();
  await expect(page.getByTestId('va-state')).toHaveText('Saved');
  await expect(page.getByTestId('va-script-by')).toHaveAttribute('data-edited', 'true');
  await expect(page.getByTestId('va-script-by')).toContainText('Edited since.');

  // The page's own words make no claim that a model builds what the parser owns.
  const text = await root.innerText();
  expect(FORBIDDEN.flatMap((p) => (p.test(text) ? [String(p).slice(0, 40)] : []))).toEqual([]);

  // A changed transcript: the analysis says it read an older one.
  await step(page, 'tr').click();
  await typeAtEnd(page, 'va-transcript', '[01:10] VESNA: Done.');
  await page.getByTestId('va-save').click();
  await expect(page.getByTestId('va-state')).toHaveText('Saved');
  await step(page, 'an').click();
  await expect(page.getByTestId('va-analysis-by')).toHaveAttribute('data-stale', 'true');
  await expect(page.getByTestId('va-analysis-by-stale')).toBeVisible();

  // Reopened from the address, at the step it names.
  await page.goto(`/video-analysis?id=${id}&step=scr`);
  await pageReady(page);
  await expect(root).toHaveAttribute('data-id', id);
  await expect(page.getByTestId('va-current')).toHaveText('Fitting walkthrough');
  await expect(script).toHaveValue(/Our own closing line\.$/);
  await expect(page.locator('[data-testid="va-format"][data-format="Song"]')).toHaveAttribute('aria-pressed', 'true');

  // Listed in the studio, opened from the list after a new one is started.
  await page.getByTestId('va-new').click();
  await expect(root).toHaveAttribute('data-id', '');
  await expect(page.getByTestId('va-current')).toHaveText('New analysis, not saved yet');
  const row = page.locator(`[data-testid="va-saved"][data-analysis="${id}"]`);
  await expect(row).toContainText('Fitting walkthrough');
  await expect(row).toContainText('Script');
  await row.getByTestId('va-open').click();
  await expect(root).toHaveAttribute('data-id', id);
  await expect(page.getByTestId('va-title')).toHaveValue('Fitting walkthrough');
  await expect(page.getByTestId('va-youtube')).toHaveAttribute('data-video', 'dQw4w9WgXcQ');

  // Deleted, after a second word.
  await page.getByTestId('va-delete').click();
  await page.getByTestId('va-delete-yes').click();
  await expect(page.getByTestId('va-notice')).toHaveText('Deleted “Fitting walkthrough”.');
  await expect(root).toHaveAttribute('data-id', '');
  await expect(page.getByTestId('va-saved')).toHaveCount(0);
  await expect(page.getByTestId('va-saved-none')).toBeVisible();
  const after = await (await page.request.get(`/api/video-analyses/${id}`)).status();
  expect(after).toBe(404);
});

test('a transcript from Video transcription is brought in by its link and by the step’s list, and nothing is written until Save', async ({ page, context }) => {
  const org = await seedOrg('video-analysis-import');
  await useSession(context, org);
  await page.route('https://img.youtube.com/**', (r) => r.abort());
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.abort());

  // A transcript written in Video transcription, saved for the team.
  await page.goto('/transcription');
  await pageReady(page);
  await page.getByTestId('vtr-link').pressSequentially('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByTestId('vtr-title').pressSequentially('Hem check');
  await page.getByTestId('vtr-add').click();
  await expect(page.getByTestId('vtr-video')).toHaveCount(1);
  await page.getByTestId('vtr-write').click();
  await expect(page.getByTestId('transcript')).toBeVisible();
  await expect(page.getByTestId('transcript')).toHaveAttribute('data-transcript', /.+/);
  const transcriptId = (await page.getByTestId('transcript').getAttribute('data-transcript')) ?? '';
  await page.getByTestId('transcript-paste').pressSequentially('0:05\nVESNA: The coat again.\n0:12 DRAGUTIN MILOSAVLJEVIC: The scarf too.');
  await page.getByTestId('transcript-paste-add').click();
  await expect(page.getByTestId('transcript-line')).toHaveCount(2);
  await expect.poll(async () => {
    const body = await (await page.request.get('/api/kept/transcription')).json() as { lines?: unknown[] };
    return body.lines?.length;
  }).toBe(2);

  // The list links it too, by its id.
  await page.goto('/transcription?tab=transcripts');
  await expect(page.locator(`[data-testid="vtr-transcript"][data-transcript="${transcriptId}"] [data-testid="vtr-analyse"]`))
    .toHaveAttribute('href', `/video-analysis?transcript=${encodeURIComponent(transcriptId)}`);

  // From the transcript itself.
  await page.goto(`/transcription?transcript=${encodeURIComponent(transcriptId)}`);
  await page.getByTestId('transcript-analyse').click();
  await expect(page).toHaveURL(/\/video-analysis\?transcript=/);
  await pageReady(page);
  const root = page.getByTestId('va-page');
  const expected = '[0:05] VESNA: The coat again.\n[0:12] DRAGUTIN MILOSAVLJEVIC: The scarf too.';
  await expect(page.getByTestId('va-transcript')).toHaveValue(expected);
  await expect(root).toHaveAttribute('data-step', 'tr');
  await expect(page.getByTestId('va-notice')).toHaveText('Brought in from Video transcription: “Hem check”, 2 lines. Save to keep it here.');
  await expect(page.getByTestId('va-lines')).toHaveText('2');
  await expect(page.getByTestId('va-length')).toHaveText('0:12');
  // Brought in, not written: the studio has no saved analysis until Save.
  await expect(root).toHaveAttribute('data-id', '');
  await expect(page.getByTestId('va-state')).toHaveText('Not saved');
  const none = await (await page.request.get('/api/video-analyses')).json() as { analyses: unknown[] };
  expect(none.analyses).toEqual([]);

  // The step's own list brings the same transcript into a new analysis.
  page.once('dialog', (d) => { void d.accept(); });
  await page.getByTestId('va-new').click();
  await expect(root).toHaveAttribute('data-step', 'src');
  await step(page, 'tr').click();
  await expect(page.getByTestId('va-transcript')).toHaveValue('');
  await page.getByTestId('va-from-transcription').click();
  await page.locator(`[data-testid="va-source"][data-transcript="${transcriptId}"]`).getByTestId('va-source-use').click();
  await expect(page.getByTestId('va-transcript')).toHaveValue(expected);
  await step(page, 'src').click();
  await expect(page.getByTestId('va-title')).toHaveValue('Hem check');

  await page.getByTestId('va-save').click();
  await expect(page.getByTestId('va-state')).toHaveText('Saved');
  await expect(root).toHaveAttribute('data-id', /^[0-9a-f-]{36}$/);
  const id = (await root.getAttribute('data-id')) ?? '';
  const saved = await (await page.request.get('/api/video-analyses')).json() as { analyses: { id: string; hasTranscript: boolean; title: string | null }[] };
  expect(saved.analyses.map((a) => [a.id, a.hasTranscript, a.title])).toEqual([[id, true, 'Hem check']]);
});

test('the old Coming soon address opens the page, the side menu reaches it, and a caption file and an unknown id are handled', async ({ page, context }) => {
  const org = await seedOrg('video-analysis-reach');
  await useSession(context, org);

  await page.goto('/soon/video-analysis');
  await expect(page).toHaveURL(/\/video-analysis$/);
  await pageReady(page);
  await expect(page.getByTestId('va-page')).toBeVisible();

  await page.goto('/designer');
  await pageReady(page);
  await clickSideItem(page, 'video-analysis');
  await expect(page).toHaveURL(/\/video-analysis$/);
  await pageReady(page);
  await expect(page.getByTestId('va-page')).toHaveAttribute('data-step', 'src');

  // A caption file becomes timed lines.
  await page.getByTestId('va-step-tr').click();
  const srt = '1\n00:00:03,000 --> 00:00:05,000\n<i>VESNA:</i> The coat is heavy.\n\n2\n00:01:10,500 --> 00:01:12,000\nTry the\nlinen one.\n';
  await page.getByTestId('va-import-file').setInputFiles({ name: 'fitting.srt', mimeType: 'text/plain', buffer: Buffer.from(srt) });
  await expect(page.getByTestId('va-transcript')).toHaveValue('[00:00:03] VESNA: The coat is heavy.\n[00:01:10] Try the linen one.');
  await expect(page.getByTestId('va-length')).toHaveText('1:10');

  // An id this studio does not have opens a new analysis and says so.
  await page.goto('/video-analysis?id=00000000-0000-4000-8000-000000000000');
  await pageReady(page);
  await expect(page.getByTestId('va-notice')).toHaveText('That analysis is not in this studio. A new one is open.');
  await expect(page.getByTestId('va-page')).toHaveAttribute('data-id', '');
});
