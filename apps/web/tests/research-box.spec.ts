/**
 * THE RESEARCH BOX (sir's 30 November file), every button doing its job —
 * driven from the top bar's box to the Research page, and read back from the
 * database where a button keeps something.
 *
 *   - Attach reads a Word document's text and lists a picture as having none;
 *     the Research page cites the document's passage first.
 *   - A YouTube link brings the video's title (oEmbed, faked) and the lines of
 *     the transcript the studio keeps for it, as a cited source; with none, the
 *     page offers to start one on Video transcription, holding the link.
 *   - Web sources searches the web (Brave Search, faked) and says so; a saved
 *     answer keeps a web page by its title and link, never its text.
 *   - Search books searches the studio's shelf and cites a book by its page;
 *     a book is added and removed on the Research page, its file with it.
 *   - Dictate types what the browser's recogniser heard, and says so when the
 *     browser has none.
 *   - The outputs: a real .docx; Image hands the question to the Image
 *     workspace as its prompt.
 */
import { expect, test, type Page } from '@playwright/test';

import { docxBytes } from '../lib/docx';
import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

const VIDEO = 'abcDEF12345';

/** A PDF of these pages, each a line of Helvetica text — small enough to write by hand, with a real text layer. */
function tinyPdf(pages: readonly string[]): Buffer {
  const objects: string[] = [];
  const n = pages.length;
  const font = 3 + 2 * n;
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`);
  pages.forEach((text, i) => {
    const stream = `BT /F1 12 Tf 72 720 Td (${text.replace(/[()\\]/g, '')}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${4 + 2 * i} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const word = (paragraphs: readonly string[]): Buffer => Buffer.from(docxBytes(paragraphs.map((text) => ({ text }))));
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function seedTranscript(org: Seeded): Promise<void> {
  await withOwner(async (sql) => {
    const [v] = await sql<{ id: string }[]>`insert into transcript_videos (org_id, client_id, title, video_url, created_by)
      values (${org.orgId}::uuid, 'v-tudor', 'Tudor video', ${`https://www.youtube.com/watch?v=${VIDEO}`}, ${org.userId}::uuid) returning id`;
    const [t] = await sql<{ id: string }[]>`insert into transcripts (org_id, client_id, video_id, title, created_by)
      values (${org.orgId}::uuid, 't-tudor', ${v?.id ?? ''}::uuid, 'Tudor talk', ${org.userId}::uuid) returning id`;
    for (const [i, line] of ['Welcome to the archive.', 'The queen wore a cartwheel ruff of starched lawn.'].entries()) {
      await sql`insert into transcript_lines (org_id, client_id, position, transcript_id, text, created_by)
        values (${org.orgId}::uuid, ${`l-${i}`}, ${i}, ${t?.id ?? ''}::uuid, ${line}, ${org.userId}::uuid)`;
    }
  });
}

async function openBox(page: Page): Promise<void> {
  await page.goto('/designer');
  await pageReady(page);
  await page.getByTestId('workspace-ai-research').click();
  await expect(page.getByTestId('research-composer')).toBeVisible();
}

const point = (page: Page, prefix: string) => page.locator(`[data-testid="research-point"][data-source^="${prefix}"]`);

test('the box hands its question, its files, a video, the books and the web to the Research page, which cites them', async ({ page, context }) => {
  test.setTimeout(150_000);
  const org = await seedOrg('research-box');
  await useSession(context, org);
  await seedTranscript(org);
  await openBox(page);

  await page.getByTestId('research-box-question').pressSequentially('cartwheel ruff');
  await page.getByTestId('research-attach-input').setInputFiles([
    { name: 'Queen notes.docx', mimeType: DOCX, buffer: word(['Scene twelve: the queen wears a cartwheel ruff.', 'Lace budget: modest.']) },
    { name: 'swatch.png', mimeType: 'image/png', buffer: png(20, 20, [180, 40, 60]) },
  ]);
  const files = page.getByTestId('research-box-file');
  await expect(files).toHaveCount(2);
  await expect(page.locator('[data-testid="research-box-file"][data-state="text"]')).toContainText('Queen notes.docx — read');
  await expect(page.locator('[data-testid="research-box-file"][data-state="no_text"]')).toContainText('swatch.png — no text to read');
  await expect(page.getByTestId('research-attach')).toContainText('2 of 4 attached');

  await page.getByTestId('research-yt-focus').click();
  await expect(page.getByTestId('research-yt-link')).toBeFocused();
  await page.getByTestId('research-yt-link').pressSequentially(`https://youtu.be/${VIDEO}`);
  await page.getByTestId('research-yt-add').click();
  await expect(page.getByTestId('research-yt-card')).toContainText('Dressing the Tudor court · Costume Archive — its transcript (2 lines) will be searched');

  await page.getByTestId('research-box-web').click();
  await expect(page.getByTestId('research-box-web')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('research-box-web')).toContainText('On · Brave Search');
  await page.getByTestId('research-box-books').click();
  await expect(page.getByTestId('research-box-books')).toContainText('No books yet · on');
  await page.getByTestId('research-out-word').click();
  await expect(page.getByTestId('research-out-word')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('research-composer-run').click();

  await expect(page).toHaveURL(/\/research\?q=cartwheel\+ruff&att=[0-9a-f-]+%2C[0-9a-f-]+&yt=.+&books=1&web=1&out=word$/);
  // What was attached, as its reading came out.
  await expect(page.getByTestId('research-attachment')).toHaveCount(2);
  await expect(page.locator('[data-testid="research-attachment"][data-state="no_text"]')).toContainText('swatch — no text to read (a picture or a scan)');
  // The video and its kept transcript; the web, by its provider; no books on the shelf yet, said so.
  await expect(page.getByTestId('research-yt-transcripts')).toContainText('Tudor talk, 2 lines');
  await expect(page.getByTestId('research-web-found')).toContainText('2 pages found on the web by Brave Search');
  await expect(page.getByTestId('research-books-none')).toBeVisible();
  // The attachment first, then the transcript, then the web — each a cited source with its own kind.
  await expect(point(page, 'att:')).toHaveCount(1);
  await expect(point(page, 'yt:')).toHaveCount(1);
  await expect(point(page, 'web:')).toHaveCount(2);
  await expect(page.getByTestId('research-point').first()).toHaveAttribute('data-source', /^att:/);
  await expect(point(page, 'web:').first().getByRole('link')).toHaveAttribute('href', 'https://example.org/web/ruffs');
  await expect(page.getByTestId('research-no-ai')).toContainText('Found in the files you attached, your transcript of the video and the web');
  await expect(page.getByTestId('research-out-asked')).toHaveAttribute('data-out', 'word');
  await expect(page.getByTestId('research-docx')).toHaveAttribute('data-asked', 'true');

  // The answer is written from them, the attachment first — and not called "your sources", since some are the web's.
  await page.getByTestId('research-write').click();
  await expect(page.getByTestId('research-answer-by')).toHaveText('Written by the FAKE provider (no model ran) from 4 sources');
  await expect(page.getByTestId('research-answer-source').first()).toHaveAttribute('data-source', /^att:/);

  // A real Word document.
  const download = page.waitForEvent('download');
  await page.getByTestId('research-docx').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('costume-ai-research.docx');
  const bytes = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks as Buffer[]));
  expect(bytes.subarray(0, 2).toString('latin1')).toBe('PK');
  expect(bytes.includes(Buffer.from('word/document.xml'))).toBe(true);
  expect(bytes.includes(Buffer.from('cartwheel ruff'))).toBe(true);

  // Saved, a web page keeps its title and link and never its text.
  await page.getByTestId('research-tag-toggle').click();
  await page.locator(`[data-testid="research-tray-entry"][data-place="project:${org.projectId}"]`).click();
  await page.getByTestId('research-save').click();
  await expect(page.getByTestId('research-saved')).toContainText('tagged to 1 place');
  const [saved] = await withOwner((sql) => sql<{ body: string }[]>`select body from kb_articles where org_id = ${org.orgId}::uuid and title = 'cartwheel ruff'`);
  expect(saved?.body).toContain('Web — Farthingales explained (https://example.org/web/farthingale)');
  expect(saved?.body).not.toContain('A hooped underskirt that held the skirt from the hips.');
  expect(saved?.body).toContain('Attachment — Queen notes, part 1: Scene twelve: the queen wears a cartwheel ruff.');
});

test('the shelf: a book is added, searched by its page, opened at it, and removed with its file', async ({ page, context }) => {
  const org = await seedOrg('research-shelf');
  await useSession(context, org);
  await page.goto('/research');
  await pageReady(page);
  await expect(page.getByTestId('research-shelf-empty')).toBeVisible();
  await page.getByTestId('research-book-add').setInputFiles({
    name: 'Tudor Costume.pdf', mimeType: 'application/pdf',
    buffer: tinyPdf(['Chapter one: the ruff was starched linen worn at the neck by the court.', 'Chapter two: the farthingale held the skirt out from the hips.']),
  });
  const book = page.getByTestId('research-book');
  await expect(book).toHaveCount(1);
  await expect(book).toHaveAttribute('data-state', 'text');
  await expect(book).toContainText('Tudor Costume 2 passages, by page');
  await expect(page.getByTestId('research-books-toggle')).toHaveText('📖 Books · 1');
  const docId = await book.getAttribute('data-document') ?? '';
  expect(docId).not.toBe('');

  await page.getByTestId('research-question').pressSequentially('farthingale hips');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-result')).toBeVisible();
  await expect(point(page, 'book:')).toHaveCount(0);
  await page.getByTestId('research-books-toggle').click();
  await expect(point(page, 'book:')).toHaveCount(1);
  const link = point(page, 'book:').getByRole('link');
  await expect(link).toHaveText('Tudor Costume, p. 2');
  await expect(link).toHaveAttribute('href', `/research/documents/${docId}?page=2`);
  // Opened, it is the stored file at the cited page.
  const opened = await page.request.get(`/research/documents/${docId}?page=2`, { maxRedirects: 0 });
  expect([302, 307]).toContain(opened.status());
  expect(opened.headers()['location']).toMatch(/#page=2$/);

  const [kept] = await withOwner((sql) => sql<{ file_id: string }[]>`select file_id from research_documents where id = ${docId}::uuid`);
  await page.getByTestId('research-book-remove').click();
  await expect(page.getByTestId('research-shelf-empty')).toBeVisible();
  const left = await withOwner((sql) => sql<{ docs: number; files: number }[]>`
    select (select count(*)::int from research_documents where org_id = ${org.orgId}::uuid) as docs,
           (select count(*)::int from org_files where id = ${kept?.file_id ?? ''}::uuid) as files`);
  expect(left).toEqual([{ docs: 0, files: 0 }]);
});

test('Dictate types what the browser heard, and says so when the browser cannot listen', async ({ page, context }) => {
  const org = await seedOrg('research-dictate');
  await useSession(context, org);
  // A recogniser that hears one phrase, standing in for the browser's own.
  await page.addInitScript(() => {
    class Heard {
      lang = ''; interimResults = false;
      onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null;
      start(): void { setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'Mughal court dress' }]] }); this.onend?.(); }, 50); }
      stop(): void { this.onend?.(); }
    }
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = Heard;
  });
  await openBox(page);
  await page.getByTestId('research-dictate').click();
  await expect(page.getByTestId('research-box-question')).toHaveValue('Mughal court dress');
  await expect(page.getByTestId('research-dictate')).toHaveAttribute('aria-pressed', 'false');

  const other = await context.newPage();
  await other.addInitScript(() => {
    // A browser with no recogniser: both names defined as nothing.
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, name, { value: undefined, configurable: true, writable: true });
  });
  await openBox(other);
  await other.getByTestId('research-dictate').click();
  await expect(other.getByTestId('research-box-note')).toHaveText('Voice typing is not available in this browser.');
  await other.close();
});

test('a video with no kept transcript is offered to Video transcription; Image hands the question to the Image workspace', async ({ page, context }) => {
  const org = await seedOrg('research-yt-image');
  await useSession(context, org);
  await withOwner((sql) => sql`insert into kb_folders (org_id, client_id, name, created_by) values (${org.orgId}::uuid, 'f-1', 'Fabric', ${org.userId}::uuid)`);
  await withOwner(async (sql) => {
    const [f] = await sql<{ id: string }[]>`select id from kb_folders where org_id = ${org.orgId}::uuid and client_id = 'f-1'`;
    await sql`insert into kb_articles (org_id, folder_id, client_id, title, body, created_by)
      values (${org.orgId}::uuid, ${f?.id ?? ''}::uuid, 'a-1', 'Mughal court dress', 'Jama and patka, in fine muslin.', ${org.userId}::uuid)`;
  });
  await page.goto(`/research?q=${encodeURIComponent('Mughal court dress')}&yt=${encodeURIComponent('https://www.youtube.com/watch?v=zzzzzzzzzzz')}&out=image`);
  await pageReady(page);
  await expect(page.getByTestId('research-youtube')).toContainText('Dressing the Tudor court');
  await expect(page.getByTestId('research-yt-start')).toHaveAttribute('href', `/transcription?link=${encodeURIComponent('https://www.youtube.com/watch?v=zzzzzzzzzzz')}`);
  await expect(page.getByTestId('research-out-asked')).toHaveAttribute('data-out', 'image');
  await page.getByTestId('research-image').click();
  await expect(page).toHaveURL(/\/image-workspace\?prompt=Mughal(\+|%20)court(\+|%20)dress$/);
  await expect(page.getByTestId('iws-prompt')).toHaveValue('Mughal court dress');
});
