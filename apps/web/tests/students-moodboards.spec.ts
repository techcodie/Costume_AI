/**
 * STUDY BOARDS — the Students workspace's own moodboard, end to end.
 *
 * Every test seeds its own org (a fresh org is part of what is tested) and
 * builds its images in memory with the same from-scratch PNG encoder
 * moodboards.spec.ts uses: nothing is committed for this feature to upload.
 *
 * What each describe block proves, in one line:
 *   - navigation: a student's Moodboards is the student board, not the
 *     Designer's;
 *   - boards: create, edit, search and delete, with real counts throughout;
 *   - the study view: marks, colours read from pixels, a cropped detail,
 *     note, category, removal — and that it behaves as a dialog;
 *   - ways in: file picker, drop and paste pin a file; a dropped LINK is never
 *     fetched;
 *   - the printed sheet shows the board as the student wrote it;
 *   - the two workspaces never show each other's boards;
 *   - narrow screens do not scroll sideways.
 */
import { deflateSync } from 'node:zlib';
import postgres from 'postgres';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { clickSideItem, OWNER_URL, type Seeded, seedOrg, useSession } from './fixtures';

/* ── A solid-colour PNG, built here rather than committed ── */

const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(w: number, h: number, rgb: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const TEAL: readonly [number, number, number] = [42, 111, 151]; // #2a6f97
const RUST: readonly [number, number, number] = [185, 60, 38]; // #b93c26

/* ── helpers ── */

async function signedIn(page: Page, context: Parameters<typeof useSession>[0], label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

/** FIRST TOUCH of the client component: wait for it to have hydrated. */
async function openStudyBoards(page: Page, query = ''): Promise<void> {
  await page.goto(`/students/moodboards${query}`);
  await expect(page.getByTestId('student-moodboards')).toHaveAttribute('data-hydrated', 'true');
}

/** A board BY ITS OWN NAME, read from an attribute — never by its place in
 * the strip, and never by matching text that a search could hide. */
function tileByName(page: Page, name: string): Locator {
  return page.locator(`[data-testid="student-board-tile"][data-board-name="${name}"]`);
}

async function createBoard(
  page: Page, name: string, opts: { brief?: string; keywords?: string; first?: boolean } = {},
): Promise<void> {
  if (opts.first !== true) await page.getByTestId('student-moodboards-new-board').click();
  const form = page.getByTestId('student-board-create');
  await expect(form).toBeVisible();
  await page.getByTestId('student-board-create-name').fill(name);
  if (opts.keywords !== undefined) await page.getByTestId('student-board-create-keywords').fill(opts.keywords);
  if (opts.brief !== undefined) await page.getByTestId('student-board-create-brief').fill(opts.brief);
  await page.getByTestId('student-board-create-submit').click();
  await expect(tileByName(page, name)).toHaveAttribute('aria-current', 'true');
}

async function addPin(
  page: Page, rgb: readonly [number, number, number], expectedPins: number, category?: string,
): Promise<void> {
  if (category !== undefined) await page.getByTestId('student-board-upload-category').selectOption(category);
  await page.getByTestId('student-board-file-input').setInputFiles({
    name: `pin-${rgb.join('-')}.png`, mimeType: 'image/png', buffer: png(60, 40, rgb),
  });
  await expect(page.getByTestId('student-pin')).toHaveCount(expectedPins);
}

/** Open the study view on the pin with this id, and wait until the picture has
 * loaded and the stage has taken its proportions. */
async function study(page: Page, pin: Locator): Promise<Locator> {
  await pin.click();
  const viewer = page.getByTestId('study-viewer');
  await expect(viewer).toBeVisible();
  await expect.poll(
    () => page.getByTestId('study-viewer-image').evaluate((img: HTMLImageElement) => img.naturalWidth),
    { message: 'the pin never loaded in the study view' },
  ).toBeGreaterThan(0);
  await expect(page.getByTestId('study-viewer-stage')).toHaveClass(/is-sized/);
  return viewer;
}

async function stageBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const stage = page.getByTestId('study-viewer-stage');
  await expect(stage).toBeVisible();
  const box = await stage.boundingBox();
  if (box === null || box.width === 0) throw new Error('the study stage has no size');
  return box;
}

interface ApiPin { id: string; note: string | null; annotations: { id: string; label: string; x: number; y: number }[] }
interface ApiBoard { id: string; name: string; brief: string | null; keywords: string[]; palette: string[]; sources: string | null; images: ApiPin[] }

/** What the SERVER kept — read through the same proxy the page uses. */
async function storedBoard(page: Page, name: string): Promise<ApiBoard> {
  const response = await page.request.get('/api/study-boards');
  expect(response.ok()).toBe(true);
  const body = await response.json() as { studyBoards: ApiBoard[] };
  const board = body.studyBoards.find((b) => b.name === name);
  if (board === undefined) throw new Error(`no stored board named ${name}`);
  return board;
}

async function seedCharacter(org: Seeded, canonicalName: string): Promise<void> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, ${canonicalName.toUpperCase()}, ${canonicalName})`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/* ── navigation ── */

test.describe('a student’s Moodboards is the student board', () => {
  test('a student’s sidebar opens their study boards: My work → Moodboard', async ({ page, context }) => {
    const org = await signedIn(page, context, 'study-nav');
    // preview36 draws the students section for the student role; a student's one sidebar holds Moodboard under My work.
    const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try { await sql`update users set persona = 'student' where id = ${org.userId}::uuid`; } finally { await sql.end({ timeout: 5 }); }
    await page.goto('/students');
    await clickSideItem(page, 'student-moodboards');
    await expect(page).toHaveURL(/\/students\/moodboards/);
    await expect(page.getByTestId('student-moodboards')).toBeVisible();
    await expect(page.getByTestId('nav-student-moodboards')).toHaveAttribute('aria-current', 'page');
    // A student is home here: no corner button back to a designer's workspace.
    await expect(page.getByTestId('workspace-switch-designer')).toHaveCount(0);
    // The designer's production Mood board is not in a student's sidebar.
    await expect(page.getByTestId('nav-moodboard')).toHaveCount(0);
  });

  test('a fresh org sees an honest empty state, with the create form open', async ({ page, context }) => {
    await signedIn(page, context, 'study-empty');
    await openStudyBoards(page);
    await expect(page.getByTestId('student-moodboards-empty')).toBeVisible();
    await expect(page.getByTestId('student-board-create')).toBeVisible();
    await expect(page.getByTestId('student-board-tile')).toHaveCount(0);
    await expect(page.getByTestId('student-moodboards-crumb')).toHaveText('Study boards for your coursework');
  });
});

/* ── boards ── */

test.describe('study boards', () => {
  test('creates a board with a brief and keywords, and it survives a reload', async ({ page, context }) => {
    await signedIn(page, context, 'study-create');
    await openStudyBoards(page);
    await createBoard(page, 'Bengal 1920s — silhouettes', {
      first: true,
      keywords: 'faded, opulent, monsoon light',
      brief: 'Research for a character sheet: blouse cuts, drape and jewellery.',
    });

    const tile = tileByName(page, 'Bengal 1920s — silhouettes');
    await expect(tile.getByTestId('student-board-tile-count')).toHaveText('0 pins');
    await expect(page.getByTestId('student-board-brief')).toHaveValue(
      'Research for a character sheet: blouse cuts, drape and jewellery.',
    );
    await expect(page.getByTestId('student-keyword')).toHaveCount(3);
    await expect(page.locator('[data-testid="student-keyword"][data-keyword="monsoon light"]')).toBeVisible();
    await expect(page.getByTestId('student-moodboards-status')).toContainText('Created “Bengal 1920s — silhouettes”');

    await expect(page).toHaveURL(/\?board=[0-9a-f-]{36}/);
    await page.reload();
    await expect(page.getByTestId('student-moodboards')).toHaveAttribute('data-hydrated', 'true');
    await expect(tileByName(page, 'Bengal 1920s — silhouettes')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('student-board-brief')).toHaveValue(
      'Research for a character sheet: blouse cuts, drape and jewellery.',
    );
    await expect(page.getByTestId('student-keyword')).toHaveCount(3);
  });

  test('refuses a repeated keyword before anything is sent', async ({ page, context }) => {
    await signedIn(page, context, 'study-dup-keyword');
    await openStudyBoards(page);
    await page.getByTestId('student-board-create-name').fill('Twice over');
    await page.getByTestId('student-board-create-keywords').fill('Faded, faded');
    await page.getByTestId('student-board-create-submit').click();
    await expect(page.getByTestId('student-board-create-error')).toContainText('listed twice');
    await expect(page.getByTestId('student-board-tile')).toHaveCount(0);
  });

  test('edits the name, brief, keywords, palette and sources, and every edit persists', async ({ page, context }) => {
    await signedIn(page, context, 'study-edit');
    await openStudyBoards(page);
    await createBoard(page, 'Draft name', { first: true, keywords: 'faded' });

    const name = page.getByTestId('student-board-name');
    await name.fill('Surreal editorial concept');
    await name.press('Enter');
    await expect(tileByName(page, 'Surreal editorial concept')).toBeVisible();

    const brief = page.getByTestId('student-board-brief');
    await brief.fill('Dream logic: sleeves that become wings, colour that bleeds.');
    await brief.blur();
    await expect(page.getByTestId('student-board-brief-save-state')).toHaveAttribute('data-state', 'saved');

    await page.getByTestId('student-keyword-input').fill('Art Deco');
    await page.getByTestId('student-keyword-input').press('Enter');
    await expect(page.locator('[data-testid="student-keyword"][data-keyword="Art Deco"]')).toBeVisible();
    await page.locator('[data-testid="student-keyword"][data-keyword="faded"]').getByTestId('student-keyword-remove').click();
    await expect(page.locator('[data-testid="student-keyword"][data-keyword="faded"]')).toHaveCount(0);

    await page.getByTestId('student-palette-picker').fill('#b93c26');
    await page.getByTestId('student-palette-add').click();
    await expect(page.locator('[data-testid="student-palette-swatch"][data-hex="#b93c26"]')).toBeVisible();

    const sources = page.getByTestId('student-board-sources');
    await sources.fill('Museum archive photographs; the studio library, shelf 4.');
    await sources.blur();
    await expect(page.getByTestId('student-board-sources-save-state')).toHaveAttribute('data-state', 'saved');

    const stored = await storedBoard(page, 'Surreal editorial concept');
    expect(stored.brief).toBe('Dream logic: sleeves that become wings, colour that bleeds.');
    expect(stored.keywords).toEqual(['Art Deco']);
    expect(stored.palette).toEqual(['#b93c26']);
    expect(stored.sources).toBe('Museum archive photographs; the studio library, shelf 4.');

    await page.reload();
    await expect(page.getByTestId('student-moodboards')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('student-board-name')).toHaveValue('Surreal editorial concept');
    await expect(page.locator('[data-testid="student-palette-swatch"][data-hex="#b93c26"]')).toBeVisible();
    await expect(page.getByTestId('student-board-sources')).toHaveValue('Museum archive photographs; the studio library, shelf 4.');
  });

  test('pins an image with a category, and the counts are real', async ({ page, context }) => {
    await signedIn(page, context, 'study-pin');
    await openStudyBoards(page);
    await createBoard(page, 'Textiles', { first: true });
    await addPin(page, TEAL, 1, 'fabric');

    await expect(page.locator('[data-testid="student-pin"][data-category="fabric"]')).toHaveCount(1);
    await expect(tileByName(page, 'Textiles').getByTestId('student-board-tile-count')).toHaveText('1 pin');
    await expect(page.getByTestId('student-board-pin-count')).toHaveText('1 pin');
    await expect(page.getByTestId('student-moodboards-status')).toHaveText('Pinned 1 image.');

    // THE SAME PICTURE AGAIN is one pin, and the page says so.
    await page.getByTestId('student-board-file-input').setInputFiles({
      name: 'again.png', mimeType: 'image/png', buffer: png(60, 40, TEAL),
    });
    await expect(page.getByTestId('student-moodboards-status')).toHaveText('1 image was already on this board.');
    await expect(page.getByTestId('student-pin')).toHaveCount(1);
  });

  test('a file that is not an image is refused, naming why', async ({ page, context }) => {
    await signedIn(page, context, 'study-wrong-type');
    await openStudyBoards(page);
    await createBoard(page, 'Refusals', { first: true });
    await page.getByTestId('student-board-file-input').setInputFiles({
      name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture'),
    });
    await expect(page.getByTestId('student-board-upload-error')).toContainText('not an image this board takes');
    await expect(page.getByTestId('student-board-no-pins')).toBeVisible();
  });

  test('search narrows boards and pins and says how many match', async ({ page, context }) => {
    await signedIn(page, context, 'study-search');
    await openStudyBoards(page);
    await createBoard(page, 'Weaves', { first: true });
    await addPin(page, TEAL, 1, 'fabric');
    await addPin(page, RUST, 2, 'print');

    // A note on ONE pin — found by its category, then held by its own id,
    // never by its place in the grid.
    const notedId = await page.locator('[data-testid="student-pin"][data-category="fabric"]').getAttribute('data-pin-id');
    if (notedId === null) throw new Error('a pin has no id');
    await study(page, page.locator(`[data-pin-id="${notedId}"][data-testid="student-pin"]`));
    const note = page.getByTestId('study-viewer-note');
    await note.fill('Twill weave, the diagonal is visible at arm’s length.');
    await note.blur();
    await expect(note).toHaveAttribute('data-save-state', 'saved');
    await page.getByTestId('study-viewer-close').click();

    await createBoard(page, 'Silhouettes');

    await page.getByTestId('student-moodboards-search').fill('twill');
    await expect(page.getByTestId('student-moodboards-board-count')).toHaveText('1 of 2 boards match');
    await expect(tileByName(page, 'Weaves')).toBeVisible();
    await expect(tileByName(page, 'Silhouettes')).toHaveCount(0);

    await tileByName(page, 'Weaves').click();
    await expect(page.getByTestId('student-board-pin-count')).toHaveText('1 of 2 pins match');
    await expect(page.getByTestId('student-pin')).toHaveCount(1);
    await expect(page.getByTestId('student-pin')).toHaveAttribute('data-pin-id', notedId);
  });

  test('deleting a board asks first, with the real counts, and reports what went', async ({ page, context }) => {
    await signedIn(page, context, 'study-delete');
    await openStudyBoards(page);
    await createBoard(page, 'Short lived', { first: true });
    await addPin(page, TEAL, 1, 'fabric');
    await addPin(page, RUST, 2, 'print');

    await study(page, page.locator('[data-testid="student-pin"][data-category="fabric"]'));
    await page.getByTestId('study-viewer-mode-mark').click();
    const box = await stageBox(page);
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.getByTestId('study-viewer-mark-label').fill('Hem');
    await page.getByTestId('study-viewer-mark-comment').fill('Scalloped edge, hand finished.');
    await page.getByTestId('study-viewer-mark-save').click();
    await expect(page.getByTestId('study-viewer-marker')).toHaveCount(1);
    await page.getByTestId('study-viewer-close').click();

    await page.getByTestId('student-board-delete').click();
    await expect(page.getByTestId('student-board-delete-summary')).toContainText('This removes its 2 pins and 1 study mark.');
    await page.getByTestId('student-board-delete-yes').click();
    await expect(page.getByTestId('student-moodboards-status')).toHaveText(
      'Deleted “Short lived” with 2 pins and 1 study mark.',
    );
    await expect(tileByName(page, 'Short lived')).toHaveCount(0);
    await expect(page.getByTestId('student-moodboards-empty')).toBeVisible();
  });
});

/* ── the study view ── */

test.describe('the study view', () => {
  test('a mark stays where it was placed, in the image’s own coordinates, across a reload', async ({ page, context }) => {
    await signedIn(page, context, 'study-mark');
    await openStudyBoards(page);
    await createBoard(page, 'Necklines', { first: true });
    await addPin(page, TEAL, 1);

    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-mode-mark').click();
    const box = await stageBox(page);
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await page.getByTestId('study-viewer-mark-type').selectOption('neckline');
    await page.getByTestId('study-viewer-mark-label').fill('Neckline');
    await page.getByTestId('study-viewer-mark-comment').fill('High and close — typical of the period.');
    await page.getByTestId('study-viewer-mark-save').click();
    await expect(page.getByTestId('study-viewer-marker')).toHaveCount(1);
    await expect(page.getByTestId('study-viewer-mark-item')).toContainText('High and close — typical of the period.');

    // STORED, not rendered: the point the server kept is where it was put.
    const stored = await storedBoard(page, 'Necklines');
    const mark = stored.images[0]?.annotations[0];
    expect(mark?.label).toBe('Neckline');
    expect(Math.abs((mark?.x ?? -1) - 0.3)).toBeLessThan(0.02);
    expect(Math.abs((mark?.y ?? -1) - 0.4)).toBeLessThan(0.02);

    // The pin open in the URL reopens with its mark after a reload.
    await expect(page).toHaveURL(/pin=[0-9a-f-]{36}/);
    await page.reload();
    await expect(page.getByTestId('study-viewer')).toBeVisible();
    await expect(page.locator(`[data-testid="study-viewer-marker"][data-annotation-id="${mark?.id ?? ''}"]`)).toBeVisible();
  });

  /**
   * FOUND BY DRIVING THE PAGE: while a mark was saving its form stayed
   * editable, and a click on the image only moved that mark's point — so a
   * student who started their next mark straight away typed into a form the
   * save then cleared, and lost the text. Now the saving draft is locked, a
   * click starts a NEW mark, and a save clears only the draft it sent. The
   * order the two saves land in no longer matters, so this holds on every
   * timing rather than on a lucky one.
   */
  test('a second mark started while the first is still saving is kept', async ({ page, context }) => {
    await signedIn(page, context, 'study-mark-race');
    await openStudyBoards(page);
    await createBoard(page, 'Two marks', { first: true });
    await addPin(page, TEAL, 1);

    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-mode-mark').click();
    const box = await stageBox(page);
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await page.getByTestId('study-viewer-mark-label').fill('Collar');
    await page.getByTestId('study-viewer-mark-comment').fill('Stand collar, two buttons.');
    await page.getByTestId('study-viewer-mark-save').click();
    // No wait for the first save: start the second mark straight away. The
    // stage is MEASURED AGAIN — filling the form can scroll the dialog, and a
    // click at the old coordinates lands somewhere else entirely.
    const again = await stageBox(page);
    await page.mouse.click(again.x + again.width * 0.7, again.y + again.height * 0.7);
    await page.getByTestId('study-viewer-mark-label').fill('Hem');
    await page.getByTestId('study-viewer-mark-comment').fill('Deep hem, weighted with a chain.');
    await page.getByTestId('study-viewer-mark-save').click();

    await expect(page.getByTestId('study-viewer-marker')).toHaveCount(2);
    const stored = await storedBoard(page, 'Two marks');
    expect(stored.images[0]?.annotations.map((a) => a.label).sort()).toEqual(['Collar', 'Hem']);
  });

  test('marks can be placed and moved with the keyboard alone', async ({ page, context }) => {
    await signedIn(page, context, 'study-keyboard-mark');
    await openStudyBoards(page);
    await createBoard(page, 'Keyboard only', { first: true });
    await addPin(page, RUST, 1);

    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-mode-mark').click();
    await page.getByTestId('study-viewer-stage').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('study-viewer-pending-marker')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.getByTestId('study-viewer-mark-label').fill('Cuff');
    await page.getByTestId('study-viewer-mark-comment').fill('Turned back twice; lining shows.');
    await page.getByTestId('study-viewer-mark-save').click();
    await expect(page.getByTestId('study-viewer-marker')).toHaveCount(1);

    const stored = await storedBoard(page, 'Keyboard only');
    expect(stored.images[0]?.annotations[0]?.x).toBeCloseTo(0.54, 3);
    expect(stored.images[0]?.annotations[0]?.y).toBeCloseTo(0.5, 3);
  });

  test('finds a pin’s colours from its pixels and adds one to the board’s palette', async ({ page, context }) => {
    await signedIn(page, context, 'study-colours');
    await openStudyBoards(page);
    await createBoard(page, 'Sea colours', { first: true });
    await addPin(page, TEAL, 1);

    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-find-colours').click();
    // A flat image has exactly one colour, and it is the colour it was made of.
    await expect(page.getByTestId('study-viewer-swatch')).toHaveCount(1);
    const swatch = page.locator('[data-testid="study-viewer-swatch"][data-hex="#2a6f97"]');
    await expect(swatch).toBeVisible();
    await swatch.getByTestId('study-viewer-swatch-add').click();
    await expect(swatch.getByTestId('study-viewer-swatch-add')).toHaveText('In palette');

    await page.getByTestId('study-viewer-close').click();
    await expect(page.locator('[data-testid="student-palette-swatch"][data-hex="#2a6f97"]')).toBeVisible();
    expect((await storedBoard(page, 'Sea colours')).palette).toEqual(['#2a6f97']);
  });

  test('crops a detail into a new pin on the same board', async ({ page, context }) => {
    await signedIn(page, context, 'study-crop');
    await openStudyBoards(page);
    await createBoard(page, 'Details', { first: true });
    await addPin(page, RUST, 1, 'costume');

    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-mode-crop').click();
    const box = await stageBox(page);
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId('study-viewer-crop-rect')).toBeVisible();
    await page.getByTestId('study-viewer-crop-category').selectOption('embroidery');
    await page.getByTestId('study-viewer-crop-note').fill('The cuff detail, kept on its own.');
    await page.getByTestId('study-viewer-crop-save').click();
    await expect(page.getByTestId('student-moodboards-status')).toHaveText(
      'Pinned the cropped detail as a new image on this board.',
    );

    await page.getByTestId('study-viewer-close').click();
    await expect(page.getByTestId('student-pin')).toHaveCount(2);
    await expect(page.locator('[data-testid="student-pin"][data-category="embroidery"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="student-pin"][data-category="embroidery"]').getByTestId('student-pin-note'))
      .toHaveText('The cuff detail, kept on its own.');
    await expect(tileByName(page, 'Details').getByTestId('student-board-tile-count')).toHaveText('2 pins');
  });

  test('changes a pin’s category and note, and removes it after asking', async ({ page, context }) => {
    await signedIn(page, context, 'study-pin-edit');
    await openStudyBoards(page);
    await createBoard(page, 'Edits', { first: true });
    await addPin(page, TEAL, 1);

    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-category').selectOption('silhouette');
    const note = page.getByTestId('study-viewer-note');
    await note.fill('The line from shoulder to hem is one unbroken curve.');
    await note.blur();
    await expect(note).toHaveAttribute('data-save-state', 'saved');
    await page.getByTestId('study-viewer-close').click();
    await expect(page.locator('[data-testid="student-pin"][data-category="silhouette"]')).toHaveCount(1);
    await expect(page.getByTestId('student-pin-note')).toHaveText('The line from shoulder to hem is one unbroken curve.');

    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-remove').click();
    await expect(page.getByTestId('study-viewer-remove-confirm')).toBeVisible();
    await page.getByTestId('study-viewer-remove-yes').click();
    await expect(page.getByTestId('student-moodboards-status')).toHaveText('Removed the pin.');
    await expect(page.getByTestId('student-pin')).toHaveCount(0);
    await expect(page.getByTestId('student-board-no-pins')).toBeVisible();
  });

  test('behaves as a dialog: focus moves in, Escape closes, focus returns to the pin', async ({ page, context }) => {
    await signedIn(page, context, 'study-dialog');
    await openStudyBoards(page);
    await createBoard(page, 'Focus', { first: true });
    await addPin(page, TEAL, 1);

    const pin = page.getByTestId('student-pin');
    await study(page, pin);
    await expect(page.getByTestId('study-viewer')).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Study this pin' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('study-viewer')).toHaveCount(0);
    await expect(pin).toBeFocused();
  });
});

/* ── ways a pin arrives ── */

test.describe('ways in', () => {
  test('a dropped image file is pinned', async ({ page, context }) => {
    await signedIn(page, context, 'study-drop-file');
    await openStudyBoards(page);
    await createBoard(page, 'Dropped', { first: true });

    const bytes = [...png(60, 40, RUST)];
    await page.getByTestId('student-board-pins').evaluate((zone, data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], 'dropped.png', { type: 'image/png' }));
      zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, bytes);
    await expect(page.getByTestId('student-pin')).toHaveCount(1);
  });

  test('a dropped LINK is never fetched — the student is told to save the file', async ({ page, context }) => {
    await signedIn(page, context, 'study-drop-link');
    await openStudyBoards(page);
    await createBoard(page, 'Links', { first: true });

    const outbound: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('pictures.example.org')) outbound.push(request.url());
    });
    await page.getByTestId('student-board-pins').evaluate((zone) => {
      const transfer = new DataTransfer();
      transfer.setData('text/uri-list', 'https://pictures.example.org/coat.jpg');
      zone.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    });
    await expect(page.getByTestId('student-board-upload-error')).toContainText('nothing was fetched');
    await expect(page.getByTestId('student-board-no-pins')).toBeVisible();
    expect(outbound).toEqual([]);
  });

  test('a pasted image is pinned', async ({ page, context }) => {
    await signedIn(page, context, 'study-paste');
    await openStudyBoards(page);
    await createBoard(page, 'Pasted', { first: true });

    const bytes = [...png(60, 40, TEAL)];
    await page.evaluate((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], 'pasted.png', { type: 'image/png' }));
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
    }, bytes);
    await expect(page.getByTestId('student-pin')).toHaveCount(1);
  });
});

/* ── the printed sheet ── */

test.describe('the printable study board', () => {
  test('shows the board exactly as the student wrote it', async ({ page, context }) => {
    await signedIn(page, context, 'study-present');
    await openStudyBoards(page);
    await createBoard(page, 'Hand-in board', {
      first: true,
      keywords: 'faded, opulent, monsoon light',
      brief: 'Research for a character sheet: blouse cuts, drape and jewellery.',
    });
    await addPin(page, TEAL, 1, 'fabric');
    await study(page, page.getByTestId('student-pin'));
    await page.getByTestId('study-viewer-mode-mark').click();
    const box = await stageBox(page);
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
    await page.getByTestId('study-viewer-mark-label').fill('Border');
    await page.getByTestId('study-viewer-mark-comment').fill('Woven border, two fingers wide.');
    await page.getByTestId('study-viewer-mark-save').click();
    await expect(page.getByTestId('study-viewer-marker')).toHaveCount(1);
    await page.getByTestId('study-viewer-find-colours').click();
    await page.locator('[data-testid="study-viewer-swatch"][data-hex="#2a6f97"]').getByTestId('study-viewer-swatch-add').click();
    await expect(page.locator('[data-testid="study-viewer-swatch"][data-hex="#2a6f97"]').getByTestId('study-viewer-swatch-add'))
      .toHaveText('In palette');
    await page.getByTestId('study-viewer-close').click();
    const sources = page.getByTestId('student-board-sources');
    await sources.fill('Museum archive photographs, 1921–1927.');
    await sources.blur();
    await expect(page.getByTestId('student-board-sources-save-state')).toHaveAttribute('data-state', 'saved');

    await page.getByTestId('student-board-present').click();
    await expect(page).toHaveURL(/\/students\/moodboards\/[0-9a-f-]{36}\/present/);
    await expect(page.getByTestId('study-sheet-title')).toHaveText('Hand-in board');
    await expect(page.getByTestId('study-sheet-brief')).toHaveText('Research for a character sheet: blouse cuts, drape and jewellery.');
    await expect(page.getByTestId('study-sheet-keywords').locator('li')).toHaveCount(3);
    await expect(page.locator('[data-testid="study-sheet-colour"][data-hex="#2a6f97"]')).toBeVisible();
    await expect(page.getByTestId('study-sheet-pin')).toHaveCount(1);
    await expect(page.getByTestId('study-sheet-pin')).toContainText('Woven border, two fingers wide.');
    await expect(page.getByTestId('study-sheet-sources')).toHaveText('Museum archive photographs, 1921–1927.');
    await expect(page.getByTestId('study-sheet-print')).toBeVisible();
    await expect(page.getByTestId('study-sheet-back')).toHaveAttribute('href', /\/students\/moodboards\?board=[0-9a-f-]{36}/);
  });

  test('an unwritten field says so, rather than vanishing', async ({ page, context }) => {
    await signedIn(page, context, 'study-present-empty');
    await openStudyBoards(page);
    await createBoard(page, 'Barely started', { first: true });
    await page.getByTestId('student-board-present').click();
    await expect(page.getByTestId('study-sheet-brief-unset')).toHaveText('No brief written yet.');
    await expect(page.getByTestId('study-sheet-sources-unset')).toHaveText('No sources listed yet.');
    await expect(page.getByTestId('study-sheet-pin')).toHaveCount(0);
  });
});

/* ── two workspaces, two sets of boards ── */

test.describe('the two workspaces never show each other’s boards', () => {
  test('a study board is not on the Designer’s Moodboards, and a production board is not here', async ({ page, context }) => {
    const org = await signedIn(page, context, 'study-separate');
    await seedCharacter(org, 'Vesna');

    await page.goto('/moodboards');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    await page.getByTestId('moodboards-new-name').fill('Vesna — Act One');
    await page.getByTestId('moodboards-new-character').selectOption({ label: 'Vesna' });
    await page.getByTestId('moodboards-create-submit').click();
    await expect(page.locator('[data-testid="moodboards-board"][data-board-name="Vesna — Act One"]')).toBeVisible();

    await openStudyBoards(page);
    await createBoard(page, 'Study only', { first: true });
    await expect(page.getByTestId('student-board-tile')).toHaveCount(1);
    await expect(tileByName(page, 'Vesna — Act One')).toHaveCount(0);

    await page.goto('/moodboards');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('moodboards-board')).toHaveCount(1);
    await expect(page.locator('[data-testid="moodboards-board"][data-board-name="Study only"]')).toHaveCount(0);
    // The defect the API filter prevents: a study board counted as an orphan.
    await expect(page.getByTestId('moodboards-orphan-count')).toHaveCount(0);
  });

  test('the Students home and Library count study boards from the real list', async ({ page, context }) => {
    await signedIn(page, context, 'study-counts');
    await page.goto('/students');
    await expect(page.getByTestId('students-study-boards-count')).toContainText('None yet');

    await openStudyBoards(page);
    await createBoard(page, 'Counted', { first: true });
    await addPin(page, TEAL, 1);

    await page.goto('/students');
    await expect(page.getByTestId('students-study-boards-count')).toHaveText('1 study board with 1 pin.');
    await page.goto('/students/library');
    await expect(page.getByTestId('students-library-card-study-boards')).toContainText('1 board · 1 pin');
  });
});

/* ── narrow screens ── */

test.describe('narrow screens', () => {
  test('neither the boards page nor the study view nor the sheet scrolls sideways', async ({ page, context }) => {
    await signedIn(page, context, 'study-narrow');
    await openStudyBoards(page);
    await createBoard(page, 'A board with a long enough name to wrap at phone width', {
      first: true, keywords: 'faded, opulent, monsoon light, hand embroidery',
    });
    await addPin(page, TEAL, 1);
    const boardUrl = page.url();

    for (const width of [320, 375, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(boardUrl);
      await expect(page.getByTestId('student-moodboards')).toHaveAttribute('data-hydrated', 'true');
      await expect(page.getByTestId('student-pin')).toHaveCount(1);
      const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(pageOverflow, `/students/moodboards overflows at ${width}px`).toBeLessThanOrEqual(0);

      await study(page, page.getByTestId('student-pin'));
      const viewerOverflow = await page.getByTestId('study-viewer').evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(viewerOverflow, `the study view overflows at ${width}px`).toBeLessThanOrEqual(0);
      await page.getByTestId('study-viewer-close').click();
    }

    await page.getByTestId('student-board-present').click();
    await expect(page.getByTestId('study-sheet')).toBeVisible();
    const sheetOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sheetOverflow, 'the printable sheet overflows at 768px').toBeLessThanOrEqual(0);
  });
});
