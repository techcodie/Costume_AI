/**
 * preview36 PHASE 7: THE IMAGE WORKSPACE — a brief, not a generated image.
 *
 * What is asserted: the library shows your glossary and reference pictures,
 * read from the server; a picture picked becomes the reference, and
 * clicks on it drop numbered markers whose numbers never change — removing
 * marker 1 leaves marker 2 as 2, the next is 3, and after a reload the next is
 * 4; notes and the prompt (typed key by key, then dictated through the
 * browser's recogniser, stood in for here) make the whole prompt; Generate is
 * disabled; a brief survives a reload and reopens whole; the marked picture
 * downloads at the reference's own size; an uploaded picture makes a second
 * brief, and removing one leaves the other; the Library counts them; and the
 * sidebar reaches the page; all of it saved for the team (Update 5, Prompt 5).
 */
import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

/** A 64 × 32 picture, made for this test. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAIAAAAt/+nTAAAATklEQVR4nO3PUQkAIBTAwBfbTCYxliH8OITBAtzm7PV1wwUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjx2AWt+UOKrtlebAAAAAElFTkSuQmCC';

test('a brief: picked picture, markers that keep their numbers, the whole prompt, kept and downloadable', async ({ page, context }) => {
  const org = await seedOrg('image-ws');
  await useSession(context, org);
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = '';
      interimResults = true;
      onresult: ((e: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start(): void {
        setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'with a gold zari collar' }]] }); this.onend?.(); }, 30);
      }
      stop(): void { this.onend?.(); }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
  });

  // A picture on a glossary term, uploaded the way a designer adds one (saved for the team since Update 5, Prompt 4).
  await page.goto('/designer/articles?tab=glossary&term=s%3Akhadi');
  await page.getByTestId('glossary-picture-add').setInputFiles({ name: 'khadi.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByTestId('glossary-picture')).toHaveCount(1);
  const fileId = await page.getByTestId('glossary-picture').getAttribute('data-picture') ?? '';
  expect(fileId).toMatch(/^[0-9a-f-]{36}$/);
  await page.goto('/image-workspace');

  // The library: the glossary's picture, by its term and file.
  await expect(page.getByTestId('iws-picture')).toHaveCount(1);
  const picture = page.locator(`[data-testid="iws-picture"][data-picture="g:s:khadi:${fileId}"]`);
  await expect(picture).toContainText('Khadi');
  await picture.click();
  const image = page.getByTestId('iws-image');
  await expect(image).toBeVisible();

  // Markers: numbered as placed, never renumbered.
  const marker = (n: number) => page.locator(`[data-testid="iws-marker"][data-n="${n}"]`);
  await image.click({ position: { x: 20, y: 20 } });
  await image.click({ position: { x: 100, y: 60 } });
  await expect(page.getByTestId('iws-pin')).toHaveCount(2);
  await expect(page.getByTestId('iws-marker')).toHaveCount(2);
  await marker(1).getByTestId('iws-marker-note').pressSequentially('Make the collar gold');
  await marker(2).getByTestId('iws-marker-note').pressSequentially('Shorter hem');
  await page.getByTestId('iws-prompt').pressSequentially('An ivory bandhgala coat');
  await page.getByTestId('iws-mic').click();
  await expect(page.getByTestId('iws-prompt')).toHaveValue('An ivory bandhgala coat with a gold zari collar');
  await expect(page.getByTestId('iws-final')).toHaveText(
    'Whole prompt An ivory bandhgala coat with a gold zari collar [Marker 1: Make the collar gold] [Marker 2: Shorter hem]',
  );

  await marker(1).getByTestId('iws-marker-remove').click();
  await expect(page.getByTestId('iws-marker')).toHaveCount(1);
  await expect(marker(2)).toHaveCount(1);
  await expect(page.locator('[data-testid="iws-pin"][data-n="2"]')).toHaveText('2');
  await page.getByTestId('iws-add-marker').click();
  await expect(marker(3)).toHaveCount(1);
  await expect(page.getByTestId('iws-final')).toHaveText('Whole prompt An ivory bandhgala coat with a gold zari collar [Marker 2: Shorter hem]');

  await expect(page.getByTestId('iws-generate')).toBeDisabled();
  await page.getByTestId('iws-size').selectOption('2048');
  await page.getByTestId('iws-save').click();
  await expect(page.getByTestId('iws-brief')).toHaveCount(1);
  await expect(page.getByTestId('iws-brief')).toContainText('An ivory bandhgala coat with a gold zari collar');
  await expect(page.getByTestId('iws-brief')).toContainText('2 markers · 2048 px');

  // Kept: it survives a reload and reopens whole; the next marker is 4.
  await page.reload();
  await expect(page.getByTestId('iws-brief')).toHaveCount(1);
  await expect(page.getByTestId('iws-image')).toHaveCount(0);
  await page.getByTestId('iws-brief-open').click();
  await expect(page.getByTestId('iws-image')).toBeVisible();
  await expect(page.getByTestId('iws-prompt')).toHaveValue('An ivory bandhgala coat with a gold zari collar');
  await expect(page.getByTestId('iws-size')).toHaveValue('2048');
  await expect(page.getByTestId('iws-marker')).toHaveCount(2);
  await expect(marker(2).getByTestId('iws-marker-note')).toHaveValue('Shorter hem');
  await expect(marker(3)).toHaveCount(1);
  await page.getByTestId('iws-add-marker').click();
  await expect(marker(4)).toHaveCount(1);
  await expect(marker(1)).toHaveCount(0);

  // The marked picture downloads at the reference's own size.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('iws-download').click()]);
  expect(download.suggestedFilename()).toBe('image-brief-marked.png');
  const bytes = readFileSync(await download.path());
  expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([64, 32]);

  // An uploaded picture makes a second brief; removing one leaves the other.
  await page.getByTestId('iws-new').click();
  await expect(page.getByTestId('iws-image')).toHaveCount(0);
  await page.getByTestId('iws-upload').setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByTestId('iws-image')).toBeVisible();
  await page.getByTestId('iws-save').click();
  await expect(page.getByTestId('iws-brief')).toHaveCount(2);
  const sketch = page.getByTestId('iws-brief').filter({ hasText: 'sketch.png' });
  await expect(sketch).toHaveCount(1);
  await sketch.getByTestId('iws-brief-remove').click();
  await expect(page.getByTestId('iws-brief')).toHaveCount(1);
  await expect(page.getByTestId('iws-brief')).toContainText('An ivory bandhgala coat');

  // The Library counts it from the server, and the sidebar reaches the page, with no Preview tag: briefs are the team's (Update 5, Prompt 5).
  await page.goto('/library');
  await expect(page.locator('[data-testid="library-folder"][data-folder="image-briefs"] [data-testid="library-folder-count"]'))
    .toHaveText('1 brief');
  await expect(page.getByTestId('nav-image-workspace')).toHaveAttribute('href', '/image-workspace');
  await expect(page.getByTestId('sidebar-preview-image-workspace')).toHaveCount(0);
});
