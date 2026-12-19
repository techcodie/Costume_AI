/**
 * "WHAT HAPPENS WITH A 200-PAGE SCRIPT?" — the upload path's one size limit, pure: no database, no network.
 *
 * A script reaches the parser with no byte limit on the way: the browser puts it straight to storage on a presigned
 * URL, and the API reads it back. The one ceiling is MAX_PAGES, passed to the parser by persist.ts. A double episode
 * or a long feature is 150-200 pages; this pins that one of 200 is read whole under the API's own options, every page
 * and every scene of it, with nothing cut short.
 *
 * And past the ceiling, the document is REFUSED with TOO_MANY_PAGES, the 413 the web already explains. The parser's
 * PDF reader stops at `maxPages` and reports `truncated: false`, so a 450-page PDF came back as a confident breakdown
 * of its first 400 pages (docs/big-files.md); a text file had no ceiling at all.
 */
import { ParseError, parseScreenplay } from '@costume/screenplay-parser';
import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';

import type { OrgTx } from '../src/org-context.js';
import { MAX_PAGES, parseWithinCeiling } from '../src/persist.js';
import { reparseScript } from '../src/reparse.js';

/** A plain-text script of `pages` pages (form feeds between them), one scene to a page, each with two speakers. */
function script(pages: number): string {
  const cast = ['VESNA', 'ALEXEI', 'DRAGUTIN MILOSAVLJEVIC'];
  const places = ['INT. WAR ROOM', 'EXT. RAILWAY PLATFORM', "INT. TAILOR'S WORKSHOP", 'EXT. RIVERBANK', 'INT. COSTUME STORE',
    'EXT. MARKET SQUARE', 'INT. TRAIN COMPARTMENT', 'INT. RADIO STATION', 'EXT. ROOFTOP', 'INT. HOTEL LOBBY', 'EXT. CEMETERY'];
  const times = ['DAY', 'NIGHT', 'MORNING', 'EVENING'];
  const out: string[] = [];
  for (let p = 1; p <= pages; p += 1) {
    const rows = p === 1 ? [] : [`${' '.repeat(60)}${p}.`, ''];
    rows.push(`${places[p % places.length] ?? ''} - ${times[p % times.length] ?? ''}`, '', 'Maps cover the table. A lamp burns low over them.', '');
    for (let k = 0; k < 6; k += 1) {
      rows.push(`${' '.repeat(22)}${cast[(p + k) % 3] ?? 'VESNA'}`, `${' '.repeat(10)}We have until morning. After that`, `${' '.repeat(10)}the trains stop running.`, '');
    }
    out.push(rows.join('\n'));
  }
  return `${out.join('\n\f')}\n`;
}

/** The same script as a PDF: Courier 12, the text's columns at 7.2 pt from a 1.5 inch margin, a page to each page. */
function scriptPdf(pages: number): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: 'LETTER', margin: 0, autoFirstPage: false });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Uint8Array>((resolve) => doc.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks)))));
  for (const page of script(pages).split('\f')) {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font('Courier').fontSize(12);
    page.replace(/^\n+/, '').split('\n').forEach((line, i) => {
      if (line.trim() === '') return;
      doc.text(line.trimStart(), 108 + (line.length - line.trimStart().length) * 7.2, 72 + i * 12, { lineBreak: false });
    });
  }
  doc.end();
  return done;
}

const refusal = async (work: Promise<unknown>): Promise<string> => {
  try {
    await work;
  } catch (error) {
    return error instanceof ParseError ? error.code : `not a ParseError: ${String(error)}`;
  }
  return 'parsed';
};

describe('the script upload path at 200 pages', () => {
  it('a 200-page script is under the page ceiling and is parsed whole, every page and scene of it', async () => {
    expect(MAX_PAGES).toBeGreaterThanOrEqual(200);
    const r = await parseScreenplay(new TextEncoder().encode(script(200)), { diagnostics: false, maxPages: MAX_PAGES });
    expect(r.pageCount).toBe(200);
    expect(r.scenes.length).toBe(200);
    expect(r.truncated).toBe(false);
    expect(new Set(r.scenes.flatMap((s) => s.characters.map((c) => c.cue)))).toEqual(new Set(['VESNA', 'ALEXEI', 'DRAGUTIN MILOSAVLJEVIC']));
  }, 60_000);

  it('a script of exactly the ceiling is read whole through the API\'s own call', async () => {
    const r = await parseWithinCeiling(new TextEncoder().encode(script(MAX_PAGES)), {});
    expect(r.pageCount).toBe(MAX_PAGES);
    expect(r.scenes.length).toBe(MAX_PAGES);
  }, 60_000);

  it('a PDF one page past the ceiling is refused with TOO_MANY_PAGES, never cut short at the ceiling', async () => {
    const pdf = await scriptPdf(MAX_PAGES + 1);
    // What the parser does on its own with the API's option: the first MAX_PAGES pages, and no sign of the rest.
    const cut = await parseScreenplay(pdf, { diagnostics: false, maxPages: MAX_PAGES });
    expect(cut.pageCount).toBe(MAX_PAGES);
    expect(await refusal(parseWithinCeiling(pdf, {}))).toBe('TOO_MANY_PAGES');
  }, 120_000);

  it('a text script one page past the ceiling is refused too', async () => {
    expect(await refusal(parseWithinCeiling(new TextEncoder().encode(script(MAX_PAGES + 1)), {}))).toBe('TOO_MANY_PAGES');
  }, 60_000);

  it('a re-parse of a stored PDF past the ceiling is refused too, before it writes anything', async () => {
    // The re-parse reads the stored bytes again. It must refuse the same file the upload and the preview refuse,
    // or the preview says "too many pages" while the re-parse itself replaces the breakdown with its first pages.
    const writes: string[] = [];
    const query = (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (/^\s*(insert|update|delete)/i.test(sql)) writes.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      return Promise.resolve(/from scripts/.test(sql) ? [{ parser_version: '0.0.0', scene_count: 1 }] : []);
    };
    const tx = Object.assign(query, { json: (v: unknown) => v }) as unknown as OrgTx;
    const pdf = await scriptPdf(MAX_PAGES + 1);
    const work = reparseScript(tx, {
      orgId: 'org', scriptId: 'script', projectId: 'project', storageKey: 'key', bytes: pdf,
      insertScenes: () => Promise.resolve(),
    });
    expect(await refusal(work)).toBe('TOO_MANY_PAGES');
    expect(writes).toEqual([]);
  }, 120_000);
});
