/**
 * "GENERATE IMAGES FROM MY NOTES" (0234), and its points a person may change first (sir, 20 December; 0239), with the
 * FAKE provider (the Playwright API runs IMAGE_PROVIDER=fake): a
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

    // THE POINTS, BEFORE ANYTHING IS SPENT: the note, as typed, as a point found by its key — and the provenance line.
    await section.getByTestId('board-generate-see-prompt').click();
    const point = section.locator(`[data-testid="prompt-point"][data-key="note:${imageId}"]`);
    await expect(point.getByTestId('prompt-point-text')).toHaveValue(note);
    await expect(point).toHaveAttribute('data-changed', 'false');
    await expect(section.getByTestId('board-generate-prompt-summary')).toHaveText('Built from your notes — no model wrote these points · 1 note used');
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
      // Nothing was changed, so nothing says it was.
      expect(g.pointsChanged).toBe(0);
      await expect(figure.getByTestId('board-generated-from')).toHaveText('From 1 note');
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

  test('a person changes one point, typing it, and the picture is drawn from it; the record says a point was changed', async ({ page, context }) => {
    await setSwitch(true);
    const org = await seedOrg('board-points-change');
    const boardName = 'Points to change';
    const boardId = await seedBoard(org, boardName);
    await useSession(context, org);
    await openMoodboards(page);
    const first = await uploadTo(page, boardName, png(8, 8, [150, 60, 40]));
    const second = await uploadTo(page, boardName, png(8, 8, [40, 60, 150]));
    const kept = 'Keep the pleats deep at the front.';
    const suggested = 'Dupatta ka border zari wala chahiye.';
    await withOwner(async (sql) => {
      await sql`update moodboard_images set note = ${kept} where id = ${first}::uuid`;
      await sql`update moodboard_images set note = ${suggested} where id = ${second}::uuid`;
    });
    await page.reload();
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');

    const section = page.locator(`[data-testid="board-generations"][data-board="${boardId}"]`);
    await section.getByTestId('board-generate-see-prompt').click();
    await expect(section.getByTestId('prompt-point')).toHaveCount(2);
    const point = section.locator(`[data-testid="prompt-point"][data-key="note:${second}"]`);
    const field = point.getByTestId('prompt-point-text');
    await expect(field).toHaveValue(suggested);

    // TYPED, a character at a time: a row keyed by its own words would lose the field after the first one.
    const mine = 'Zari border, two fingers wide, in old gold';
    await field.fill('');
    await expect(point.getByTestId('prompt-point-problem')).toHaveText('This point is empty. Write what you want, or press “Back to suggested”.');
    await expect(section.getByTestId('board-generate'), 'an emptied point is refused, not sent as the suggestion').toBeDisabled();
    await field.pressSequentially(mine);
    await expect(field).toHaveValue(mine);
    await expect(point).toHaveAttribute('data-changed', 'true');
    await expect(point.getByTestId('prompt-point-changed')).toHaveText(' · changed by you');
    await expect(section.getByTestId('board-generate-changed')).toHaveText('Uses the 1 point you changed.');

    // Back to the suggestion, and the mark goes with it; then the change again.
    await point.getByTestId('prompt-point-reset').click();
    await expect(field).toHaveValue(suggested);
    await expect(point).toHaveAttribute('data-changed', 'false');
    await expect(section.getByTestId('board-generate-changed')).toHaveCount(0);
    await field.fill('');
    await field.pressSequentially(mine);
    await expect(field).toHaveValue(mine);

    // The fixed words stay outside the points, shown rather than editable — the safety sentence among them.
    await section.getByTestId('board-generate-frame').locator('summary').click();
    await expect(section.getByTestId('board-generate-frame')).toContainText('The frame contains no person');

    await section.getByTestId('board-generate-count').selectOption('1');
    await section.getByTestId('board-generate').click();
    await expect(section.getByTestId('board-generate-status')).toHaveAttribute('data-state', 'done', { timeout: 60_000 });
    await expect(section.getByTestId('board-generated')).toHaveCount(1);

    const stored = (await boardsNow(page)).find((b) => b.id === boardId)?.generated ?? [];
    expect(stored).toHaveLength(1);
    for (const g of stored) {
      expect(g.prompt).toContain(`- ${mine}`);
      expect(g.prompt).not.toContain(suggested);
      expect(g.prompt).toContain(`- ${kept}`);
      // A person's point cannot take the fixed words out: the safety sentence is still in what was sent.
      expect(g.prompt).toContain('The frame contains no person');
      expect(g.pointsChanged).toBe(1);
      const figure = section.locator(`[data-testid="board-generated"][data-generation="${g.generationId}"]`);
      await expect(figure.getByTestId('board-generated-from')).toHaveText('From 2 notes · 1 changed by hand');
      await withOwner(async (sql) => {
        const [row] = await sql<{ points_changed: unknown }[]>`select points_changed from moodboard_generations where generation_id = ${g.generationId}::uuid`;
        expect(row?.points_changed).toEqual([{ pictureId: second, source: 'note', sourceId: second }]);
      });
    }
  });

  test('a board of sixty notes: every note is a point, the list scrolls in its own box, and the prompt fits', async ({ page, context }) => {
    await setSwitch(true);
    const org = await seedOrg('board-points-sixty');
    const boardName = 'Sixty notes';
    const boardId = await seedBoard(org, boardName);
    const ids = await withOwner(async (sql) => {
      const made: string[] = [];
      for (let i = 0; i < 60; i += 1) {
        const sha = (i + 1).toString(16).padStart(2, '0').repeat(32);
        const [row] = await sql<{ id: string }[]>`
          insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, note, created_by)
          values (${org.orgId}, ${boardId}::uuid, ${`orgs/${org.orgId}/projects/${org.projectId}/${sha}`}, ${sha}, 1000, 'image/png',
                  ${`Look ${i + 1}: a mustard silk kurta with a narrow zari edge, sleeves to the wrist, worn loose over churidar.`},
                  ${org.userId}::uuid)
          returning id`;
        made.push(row?.id ?? '');
      }
      return made;
    });
    expect(ids.filter((id) => id !== '')).toHaveLength(60);
    await useSession(context, org);
    await openMoodboards(page);

    const section = page.locator(`[data-testid="board-generations"][data-board="${boardId}"]`);
    await section.getByTestId('board-generate-see-prompt').click();
    const points = section.getByTestId('prompt-points');
    await expect(section.getByTestId('prompt-point')).toHaveCount(60);
    for (const id of [ids[0], ids[29], ids[59]]) {
      await expect(section.locator(`[data-testid="prompt-point"][data-key="note:${id ?? ''}"]`)).toHaveCount(1);
    }
    await expect(section.getByTestId('board-generate-prompt-summary')).toHaveText('Built from your notes — no model wrote these points · 60 notes used');
    // Sixty points stay in their own scrolling box rather than pushing the board off the page.
    const box = await points.boundingBox();
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(32 * 16 + 2);
    expect(await points.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

    // The last point, changed by typing, and drawn: the prompt stays within the service's limit.
    const last = section.locator(`[data-testid="prompt-point"][data-key="note:${ids[59] ?? ''}"]`);
    const field = last.getByTestId('prompt-point-text');
    await field.scrollIntoViewIfNeeded();
    await field.fill('');
    await field.pressSequentially('Look 60 in deep maroon');
    await expect(field).toHaveValue('Look 60 in deep maroon');
    await section.getByTestId('board-generate-count').selectOption('1');
    await section.getByTestId('board-generate').click();
    await expect(section.getByTestId('board-generate-status')).toHaveAttribute('data-state', 'done', { timeout: 60_000 });
    const stored = (await boardsNow(page)).find((b) => b.id === boardId)?.generated ?? [];
    expect(stored).toHaveLength(1);
    for (const g of stored) {
      expect(g.prompt).toContain('- Look 60 in deep maroon');
      expect(g.prompt.length).toBeLessThanOrEqual(8000);
      expect(g.pointsChanged).toBe(1);
      expect(g.notesUsed).toBe(60);
    }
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
