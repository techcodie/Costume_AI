/**
 * "GENERATE IMAGES FROM MY NOTES" (0234), with the FAKE provider (the Playwright API runs IMAGE_PROVIDER=fake): a
 * note typed on a board becomes the prompt, one click makes two pictures in two framings, each labelled as a sample
 * with what made it, and each matched to its stored receipt by its generation id — never by its place on screen.
 *
 * The switch starts OFF (0234). This file turns it on through the owner's connection, as the platform team would in
 * /admin/settings (Feature flags), and turns it back off at the end; the last test checks the switch sentence. The
 * switch is global: this is safe because the suite runs one file at a time (playwright.config: workers 1).
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { boardByName, boardsNow, openMoodboards, png, seedBoard, uploadTo, withOwner } from './moodboard-helpers';

const FEATURE_OFF = 'This is turned off for now by the CostumeAI team — your work is safe.';

async function setSwitch(on: boolean): Promise<void> {
  await withOwner(async (sql) => { await sql`update platform_settings set value = ${sql.json(on)} where key = 'feature.aiBoardImages'`; });
}

test.describe('pictures from a board\'s notes', () => {
  test.afterAll(async () => { await setSwitch(false); });

  test('a typed note becomes the prompt; two pictures, each a labelled sample, each kept with its receipt', async ({ page, context }) => {
    await setSwitch(true);
    const org = await seedOrg('board-notes-generate');
    const boardName = 'Notes to pictures';
    const boardId = await seedBoard(org, boardName);
    await useSession(context, org);
    await openMoodboards(page);
    const imageId = await uploadTo(page, boardName, png(8, 8, [150, 60, 40]));
    const board = boardByName(page, boardName);

    // A TWO-SENTENCE NOTE, typed — more than one character, into the real field.
    const note = 'Dupatta ka border zari wala chahiye. Keep the pleats deep at the front.';
    // The tile IS the button, found by its image id — never by its place on the board.
    await board.locator(`[data-testid="moodboards-image"][data-image-id="${imageId}"]`).click();
    const detail = page.getByTestId('moodboards-detail');
    await expect(detail).toBeVisible();
    const field = detail.getByTestId('moodboards-detail-note');
    await field.fill(note);
    await field.blur();
    await expect.poll(async () => (await boardsNow(page)).find((b) => b.id === boardId)?.images.find((i) => i.id === imageId)?.note ?? null).toBe(note);
    await detail.getByTestId('moodboards-detail-close').click();

    const section = page.locator(`[data-testid="board-generations"][data-board="${boardId}"]`);
    await expect(section).toBeVisible();

    // THE PROMPT, BEFORE ANYTHING IS SPENT: the note, as typed, and the provenance line.
    await section.getByTestId('board-generate-see-prompt').click();
    const prompt = section.getByTestId('board-generate-prompt');
    await expect(prompt).toContainText(`- ${note}`);
    await expect(section.getByTestId('board-generate-prompt-summary')).toHaveText('Built from your notes — no model wrote this prompt · 1 note used');
    await expect(section.getByTestId('board-generate-service')).toHaveText('No model runs here: each picture is a labelled sample.');

    // The fake is said before the click, not only on the pictures it makes.
    await expect(section.getByTestId('board-generate-help')).toHaveText('No image service runs here, so each click makes a labelled sample — not a photograph.');
    // TWO PER CLICK, as sir's own design draws.
    await expect(section.getByTestId('board-generate-count')).toHaveValue('2');
    await section.getByTestId('board-generate').click();
    await expect(section.getByTestId('board-generate-status')).toHaveAttribute('data-state', 'done', { timeout: 60_000 });
    await expect(section.getByTestId('board-generate-status')).toHaveText('2 of 2 pictures made');

    const figures = section.getByTestId('board-generated');
    await expect(figures).toHaveCount(2);
    await expect(section.getByTestId('board-generated-count')).toHaveText('From your notes (2)');

    // MATCHED BY IDENTITY: every picture on screen has its receipt, by generation id.
    const stored = (await boardsNow(page)).find((b) => b.id === boardId)?.generated ?? [];
    expect(stored).toHaveLength(2);
    for (const g of stored) {
      const figure = section.locator(`[data-testid="board-generated"][data-generation="${g.generationId}"]`);
      await expect(figure).toHaveAttribute('data-model', 'fake-image');
      await expect(figure.getByTestId('board-generated-kind')).toHaveText('Sample picture');
      await expect(figure.getByTestId('board-generated-caption')).toContainText('no model ran');
      // A sample says nothing in it came from the notes; "chosen by the image service" belongs to a model's picture.
      await expect(figure.getByTestId('board-generated-note')).toHaveText('A sample: no model drew it, and its colours come from nothing your notes say.');
      await expect(figure).not.toContainText('chosen by the image service');
      // The alt text is the caption's own words.
      const caption = (await figure.getByTestId('board-generated-caption').textContent()) ?? '';
      expect(caption.trim().length).toBeGreaterThan(0);
      await expect(figure.getByRole('img')).toHaveAttribute('alt', caption.trim());
      expect(g.prompt).toContain(`- ${note}`);
    }
    expect(new Set(stored.map((g) => g.framing))).toEqual(new Set(['whole', 'detail']));

    // The uploads are untouched: one image, still one.
    const after = (await boardsNow(page)).find((b) => b.id === boardId);
    expect(after?.imagesTotal).toBe(1);

    // The receipts and the reference-only marks, by generation id.
    await withOwner(async (sql) => {
      for (const g of stored) {
        const [row] = await sql<{ model: string; origin: string | null }[]>`
          select g.model, r.origin from image_generations g join org_files f on f.id = g.file_id
          left join reference_only_pictures r on r.sha256 = f.sha256 where g.id = ${g.generationId}::uuid`;
        expect(row).toEqual({ model: 'fake-image', origin: 'moodboard_generated' });
      }
    });
  });

  test('with the switch off, the board says so where the button was', async ({ page, context }) => {
    await setSwitch(false);
    const org = await seedOrg('board-notes-off');
    const boardName = 'Switched off';
    const boardId = await seedBoard(org, boardName);
    await useSession(context, org);
    await openMoodboards(page);
    const section = page.locator(`[data-testid="board-generations"][data-board="${boardId}"]`);
    await expect(section.getByTestId('feature-off')).toHaveText(FEATURE_OFF);
    await expect(section.getByTestId('feature-off')).toHaveAttribute('data-feature', 'aiBoardImages');
    await expect(section.getByTestId('board-generate')).toHaveCount(0);
  });
});
