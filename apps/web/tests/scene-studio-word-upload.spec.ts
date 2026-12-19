/**
 * A WORD SCRIPT UPLOADED IN SCENE STUDIO BECOMES ITS BREAKDOWN; AN OLD .doc IS
 * REFUSED AND SAYS WHAT TO DO.
 *
 * The fixture is j2 (packages/screenplay-parser/test/synthetic/), a Word file
 * written by macOS textutil, a writer other than the reader under test. The
 * oracle for "the right number of scene cards" is the script's hand-written
 * truth.json, the independent statement of what the script holds — never a
 * card's text and never a heading: headings repeat, a count does not.
 *
 * What the API does with the Word file is held to the parser's own reading of
 * the same script as plain text in apps/api/test/docx-script.test.ts; this spec
 * is the part that needs a browser: the picker takes a .docx, the upload goes
 * through, the sheet shows the scenes, and both places that name a script's
 * format say Word, read as text (lib/script-format.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { CORPUS, OWNER_URL, expectBreakdown, pageReady, seedOrg, useSession } from './fixtures';

const SCRIPT = path.join(CORPUS, '..', 'synthetic', 'j2-indian-short-a4-consistent');
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const WORD_LABEL = 'Word (.docx) · read as text';

/** How many scenes the script holds, as its author wrote it down. */
function truthSceneCount(): number {
  const truth = JSON.parse(readFileSync(path.join(SCRIPT, 'truth.json'), 'utf8')) as { scenes: unknown[] };
  return truth.scenes.length;
}

async function openStudio(page: Page): Promise<void> {
  await page.goto('/scene');
  await expect(page.locator('[data-hydrated="true"]')).toBeAttached({ timeout: 15_000 });
}

test.describe('Scene Studio reads a Word script', () => {
  test('a .docx upload shows one card per scene, and the row and both format labels say it came from Word', async ({ page, context }) => {
    const org = await seedOrg('word-upload');
    await useSession(context, org);
    await openStudio(page);

    const input = page.getByTestId('file-input');
    await expect(input).toHaveAttribute('accept', /(^|,)\.docx(,|$)/);
    await input.setInputFiles(path.join(SCRIPT, 'script.docx'));
    await expectBreakdown(page);

    const scenes = truthSceneCount();
    expect(scenes, 'truth.json lists no scenes').toBeGreaterThan(0);
    await expect(page.getByTestId('scene-strip')).toHaveAttribute('data-total', String(scenes));
    await expect(page.getByTestId('scene-count')).toHaveText(`${scenes} scenes`);
    // The strip is virtualised, but eight cards sit inside its overscan alone
    // (components/SceneStrip.tsx renders at least 1 + 2 x OVERSCAN = 9 from the
    // left edge), so at any width every card is on the page.
    await expect(page.getByTestId('scene-card')).toHaveCount(scenes);
    await expect(page.getByTestId('profile-strip')).toContainText(`${WORD_LABEL} · ${scenes} scenes`);

    // The row records what was uploaded and what the parser read: Word, read as text.
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let scriptId = '';
    try {
      const rows = await sql<{ id: string; mime: string | null; source_format: string; scene_count: number | null }[]>`
        select id, mime, source_format, scene_count from scripts where project_id = ${org.projectId}::uuid`;
      expect(rows, 'one upload should make exactly one script').toHaveLength(1);
      expect(rows[0]?.mime).toBe(DOCX_TYPE);
      expect(rows[0]?.source_format).toBe('text');
      expect(rows[0]?.scene_count).toBe(scenes);
      scriptId = rows[0]?.id ?? '';
    } finally {
      await sql.end({ timeout: 5 });
    }

    // The Scripts tab names it the same way, on that script's row (found by id, never by position).
    await page.goto('/designer');
    await pageReady(page);
    await page.getByTestId('scripts-tab').click();
    const row = page.getByTestId('scripts-pane').locator(`[data-testid="scripts-script"][data-script="${scriptId}"]`);
    await expect(row.getByTestId('scripts-script-facts')).toContainText(`${WORD_LABEL} · `);
  });

  test('an older Word file (.doc) is refused with the Save As remedy, and nothing is stored', async ({ page, context }) => {
    const org = await seedOrg('word-doc-refused');
    await useSession(context, org);
    await openStudio(page);

    // The OLE2 signature every Word 97-2003 file starts with, then readable text.
    const doc97 = Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.from('INT. HOUSE - DAY\n\nSomebody stands at the door.\n'.repeat(40), 'utf8'),
    ]);
    await page.getByTestId('file-input').setInputFiles({ name: 'script.doc', mimeType: 'application/msword', buffer: doc97 });

    const panel = page.getByTestId('parse-error');
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel).toHaveAttribute('data-code', 'UNSUPPORTED_FORMAT');
    await expect(panel).toHaveAttribute('data-status', '415');
    await expect(page.getByTestId('error-server-message')).toContainText('Save it as .docx or PDF and upload again');

    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [count] = await sql<{ n: number }[]>`
        select count(*)::int as n from scripts where project_id = ${org.projectId}::uuid`;
      expect(count?.n, 'a refused file must leave no script row').toBe(0);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});
