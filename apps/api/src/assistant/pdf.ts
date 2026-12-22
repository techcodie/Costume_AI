/**
 * A LONG ANSWER ON THE WEBSITE'S LETTERHEAD (0245; sir's assistant v2, tab 07): the answer the chat showed, made into a
 * PDF on the server with pdfkit, as the GST invoice is (billing/invoice.ts).
 *
 * The page: the letterhead an admin typed (company, tagline, address and website; nothing that was left empty), the
 * question, the answer's paragraphs with their [n] marks, the sign-off, a table of the sources (title, page, link),
 * the confidential line at the end, and on every page the footer and the page number. Held: a contents page.
 *
 * pdfkit's built-in Helvetica draws the Latin-1 letters and a few more (WinAnsi). `pdfText` says whether a text can
 * be printed, turning the rupee sign into "Rs." as the invoice writes INR; an answer in Devanagari cannot be, and the
 * chat then offers Print (the browser has the fonts) rather than a PDF with empty boxes in it.
 */
import PDFDocument from 'pdfkit';

import type { AssistantLetterhead } from './contract.js';
import type { PrintableAnswer } from './answer.js';

/** What WinAnsi has beyond Latin-1, which Helvetica draws. */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

/** The text as the PDF prints it, or null when a character in it cannot be printed in Helvetica. */
export function pdfText(text: string): string | null {
  const t = text.replace(/₹\s?/g, 'Rs. ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\u2192/g, '->').replace(/\r\n?/g, '\n');
  for (const ch of t) {
    const c = ch.codePointAt(0) ?? 0;
    if (c === 10 || c === 9 || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.has(ch)) continue;
    return null;
  }
  return t;
}

/** "22 December 2026". */
function dateWords(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** The answer, on the letterhead, as PDF bytes. Every text is passed through `pdfText` by the caller's seal first. */
export async function renderAnswerPdf(a: PrintableAnswer, lh: AssistantLetterhead): Promise<Buffer> {
  const p = (t: string): string => pdfText(t) ?? '';
  const doc = new PDFDocument({
    size: lh.paper === 'Letter' ? 'LETTER' : 'A4',
    margins: { top: 56, bottom: 72, left: 56, right: 56 },
    bufferPages: true,
    info: { Title: p(a.question).slice(0, 200), Author: p(lh.company !== '' ? lh.company : a.bot), Creator: p(a.bot) },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const ended = new Promise<void>((resolve) => doc.on('end', () => resolve()));

  const accent = lh.accent === '' ? '#1f2937' : lh.accent;
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  // The letterhead: only the lines an admin typed.
  doc.rect(0, 0, doc.page.width, 6).fill(accent);
  doc.y = 40;
  if (lh.company !== '') doc.fillColor(accent).font('Helvetica-Bold').fontSize(18).text(p(lh.company), left, doc.y, { width });
  if (lh.tagline !== '') doc.fillColor('#4b5563').font('Helvetica').fontSize(10).text(p(lh.tagline), { width });
  const contact = [lh.address, lh.web].filter((x) => x !== '').map(p).join('   ·   ');
  if (contact !== '') doc.fillColor('#6b7280').font('Helvetica').fontSize(9).text(contact, { width });
  if (lh.company !== '' || lh.tagline !== '' || contact !== '') {
    doc.moveDown(0.6);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.8).strokeColor(accent).stroke();
    doc.moveDown(1);
  }

  // The question, and when and by whom it was answered.
  doc.fillColor('#6b7280').font('Helvetica-Bold').fontSize(8).text('QUESTION', { width, characterSpacing: 1 });
  doc.moveDown(0.2);
  doc.fillColor('#111827').font('Helvetica-Bold').fontSize(13).text(p(a.question), { width });
  doc.moveDown(0.3);
  doc.fillColor('#6b7280').font('Helvetica').fontSize(9).text(`Answered by ${p(a.bot)} on ${dateWords(a.at)}.`, { width });
  doc.moveDown(1);

  // The answer.
  doc.fillColor('#6b7280').font('Helvetica-Bold').fontSize(8).text('ANSWER', { width, characterSpacing: 1 });
  doc.moveDown(0.3);
  if (a.writtenBy === 'extract') {
    doc.fillColor('#6b7280').font('Helvetica-Oblique').fontSize(9).text('Quoted word for word from the library.', { width });
    doc.moveDown(0.3);
  }
  for (const para of a.paragraphs) {
    const marks = para.sources.map((n) => `[${n}]`).join('');
    doc.fillColor('#111827').font('Helvetica').fontSize(11).text(p(para.text), { width, lineGap: 2, continued: marks !== '' });
    if (marks !== '') doc.fillColor(accent).font('Helvetica-Bold').fontSize(8).text(` ${marks}`, { width });
    doc.moveDown(0.6);
  }
  if (lh.signOff !== '') {
    doc.moveDown(0.4);
    doc.fillColor('#111827').font('Helvetica').fontSize(11).text(p(lh.signOff), { width, lineGap: 2 });
  }

  // The sources: number, title, page, link.
  if (lh.sourcesTable && a.sources.length > 0) {
    doc.moveDown(1.2);
    doc.fillColor('#6b7280').font('Helvetica-Bold').fontSize(8).text('SOURCES', left, doc.y, { width, characterSpacing: 1 });
    doc.moveDown(0.4);
    const cols = [{ w: 28, h: 'No.' }, { w: width * 0.48, h: 'Title' }, { w: 44, h: 'Page' }, { w: 0, h: 'Link' }];
    const last = cols[3];
    if (last !== undefined) last.w = width - cols.slice(0, 3).reduce((s, c) => s + c.w, 0);
    const row = (cells: string[], bold: boolean): void => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      const h = Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: (cols[i]?.w ?? 40) - 6 })));
      if (doc.y + h + 6 > doc.page.height - doc.page.margins.bottom) doc.addPage();
      const y = doc.y;
      let x = left;
      cells.forEach((c, i) => {
        doc.fillColor(bold ? '#374151' : '#111827').text(c, x, y, { width: (cols[i]?.w ?? 40) - 6 });
        x += cols[i]?.w ?? 40;
      });
      doc.y = y + h + 4;
      doc.moveTo(left, doc.y - 2).lineTo(left + width, doc.y - 2).lineWidth(0.4).strokeColor('#e5e7eb').stroke();
    };
    row(cols.map((c) => c.h), true);
    for (const s of a.sources) row([String(s.n), p(s.title), s.page === undefined ? '' : String(s.page), p(s.href ?? '')], false);
    doc.x = left;
  }

  if (lh.confidential !== '') {
    doc.moveDown(1.5);
    doc.fillColor('#6b7280').font('Helvetica-Oblique').fontSize(9).text(p(lh.confidential), left, doc.y, { width });
  }

  // The footer and the page number, on every page, below the bottom margin.
  const footer = p(lh.footer.replace(/\{bot\}/g, a.bot));
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 44;
    doc.fillColor('#9ca3af').font('Helvetica').fontSize(8);
    if (footer !== '') doc.text(footer, left, y, { width: width - 80, lineBreak: false });
    if (lh.pageNumbers) doc.text(`Page ${i - range.start + 1} of ${range.count}`, left + width - 80, y, { width: 80, align: 'right', lineBreak: false });
    doc.page.margins.bottom = bottom;
  }
  doc.end();
  await ended;
  return Buffer.concat(chunks);
}
