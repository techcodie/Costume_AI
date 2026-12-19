/**
 * Family s, continued: the same authored script (script-s.ts) in six more
 * containers (and two more since). Here the words, the page breaks and the geometry are all those
 * of s-paper-letter; only the BYTES differ, as other programs write them.
 *
 *   s7-text-utf16-notepad   the text as Windows Notepad saves it under "Unicode": UTF-16LE with a byte-order mark
 *   s8-text-windows-1252    the text after Word's AutoCorrect, saved as plain text in the Windows default encoding
 *   s9-text-tab-indented    the indents typed with the Tab key, as a word processor's plain-text export keeps them
 *   s10-pdf-word-per-item   every word its own positioned text object, with no space characters between words
 *   s11-pdf-glyph-per-item  every character its own positioned text object
 *   s12-pdf-reverse-order   every page's text objects written bottom line first
 *   s15-text-utf8-bom-crlf  the text saved as "UTF-8 with BOM": EF BB BF first, CRLF line ends
 *   s16-fountain-bom-crlf   the Fountain source saved the same way
 *   s17-pdf-margin-notes    a costume note typed in the right margin beside every slugline, flattened into the page
 *   s18-pdf-margin-notes-both  the same, with a second note in the left margin
 *
 * Nothing here reads the parser. The truth is s-paper-letter's, from the
 * authored scenes; s8's headings carry the curly apostrophe AutoCorrect typed.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate, pagesToText, toFountain } from '../gen-i-o/layout.js';
import { LETTER_SCREENPLAY, textPages, writePdf, type PdfPage, type TextRun } from './lib/pdf.js';
import { checkPrinted, checkTwins, report, sceneTruth, writeTruth, type TruthFile, type TruthScene } from './lib/truth.js';
import { S_SCENES, S_TITLE } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = [
  's7-text-utf16-notepad', 's8-text-windows-1252', 's9-text-tab-indented',
  's10-pdf-word-per-item', 's11-pdf-glyph-per-item', 's12-pdf-reverse-order',
  's15-text-utf8-bom-crlf', 's16-fountain-bom-crlf', 's17-pdf-margin-notes', 's18-pdf-margin-notes-both',
];

const KIND = 'drama spec, costume-hire house (one script, more containers)';
const SHARED =
  'THE LAST FITTING, the script of s-paper-letter (gen-round2/script-s.ts): the same eight scenes, the same 55-row US ' +
  'Letter pages and the same columns. Only the bytes differ, as another program writes them, so any difference from ' +
  's-paper-letter is the container. ';

/** Word's AutoCorrect: an apostrophe between two letters becomes a right single quotation mark. */
const autoCorrect = (s: string): string => s.replace(/(?<=\p{L})'(?=\p{L})/gu, '’');

/**
 * Windows-1252, the code page Word's plain-text export and pre-2019 Notepad
 * use on an English Windows. Only the characters this text can hold are
 * mapped; anything else is an authoring error, not something to guess.
 */
const CP1252: ReadonlyMap<string, number> = new Map([['’', 0x92]]);
function encodeCp1252(s: string): Buffer {
  const bytes: number[] = [];
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x80) bytes.push(code);
    else {
      const b = CP1252.get(ch);
      if (b === undefined) throw new Error(`no Windows-1252 byte mapped for U+${code.toString(16)}`);
      bytes.push(b);
    }
  }
  return Buffer.from(bytes);
}

/** Leading spaces to tabs at 8 columns a stop, the width Notepad and a terminal draw a tab. */
function tabIndent(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const lead = line.length - line.trimStart().length;
      if (lead === 0 || line.trim() === '') return line;
      return '\t'.repeat(Math.max(1, Math.round(lead / 8))) + line.trimStart();
    })
    .join('\n');
}

/** Every word, or every non-space character, as its own run at the column it is printed in. */
function splitRuns(page: PdfPage, unit: 'word' | 'glyph'): PdfPage {
  const cw = LETTER_SCREENPLAY.charWidth;
  const pieces = (r: TextRun): TextRun[] => {
    const re = unit === 'word' ? /\S+/g : /\S/g;
    return [...r.text.matchAll(re)].map((m) => ({ ...r, x: r.x + (m.index ?? 0) * cw, text: m[0] }));
  };
  return { ...page, runs: page.runs.flatMap(pieces) };
}

export async function build(only: Set<string> | null): Promise<void> {
  const want = (id: string): boolean => only === null || only.has(id);
  const blocks = S_SCENES.flatMap((s) => s.blocks);
  const scenes = S_SCENES.map(sceneTruth);
  const letterPages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const letterText = pagesToText(letterPages);
  const letterPdfPages = textPages(letterPages, LETTER_SCREENPLAY);
  const dir = async (id: string): Promise<string> => {
    const d = path.join(ROOT, id);
    await mkdir(d, { recursive: true });
    return d;
  };
  const base: TruthFile = { id: 's-paper-letter', kind: KIND, screenplay: true, formats: [], notes: '', scenes };
  const truth = async (t: TruthFile, printed: string, summary: string, twin: boolean): Promise<void> => {
    await writeTruth(ROOT, t);
    report(t.id, [...checkPrinted(t, printed), ...(twin ? checkTwins(base, t) : [])], summary);
  };
  const crlf = (s: string): string => s.replace(/\n/g, '\r\n');

  if (want('s7-text-utf16-notepad')) {
    const d = await dir('s7-text-utf16-notepad');
    // U+FEFF encoded little-endian is the byte-order mark FF FE.
    await writeFile(path.join(d, 'script.txt'), Buffer.from(`﻿${crlf(letterText)}`, 'utf16le'));
    await truth({
      id: 's7-text-utf16-notepad', kind: KIND, screenplay: true, formats: ['txt'],
      notes: SHARED + 'The plain text of s-paper-letter as Windows Notepad writes it when "Unicode" is picked in Save As, ' +
        'which is also what Word calls "Unicode" plain text: UTF-16 LITTLE-ENDIAN, two bytes a character, opening with the ' +
        'byte-order mark FF FE, CRLF line ends. Every ASCII character is followed by a zero byte. The file is a perfectly ' +
        'ordinary .txt to the person uploading it, and its byte-order mark says exactly how to read it; the breakdown must ' +
        'be s-paper-letter\'s, or the upload refused with a reason, never an empty one.',
      scenes,
    }, letterText, `${scenes.length} scenes, UTF-16LE with BOM`, true);
  }

  if (want('s8-text-windows-1252')) {
    const d = await dir('s8-text-windows-1252');
    const typed = autoCorrect(letterText);
    if (typed.includes("'")) throw new Error('s8: an apostrophe AutoCorrect would not have curled is left in the text');
    await writeFile(path.join(d, 'script.txt'), encodeCp1252(crlf(typed)));
    const curled: TruthScene[] = scenes.map((s) => ({
      ...s,
      heading: s.heading === null ? null : autoCorrect(s.heading),
      speakers: s.speakers.map(autoCorrect),
    }));
    const changed = curled.filter((s, i) => s.heading !== scenes[i]?.heading).length;
    if (changed === 0) throw new Error('s8: no heading carries an apostrophe, so the fixture tests nothing');
    await truth({
      id: 's8-text-windows-1252', kind: KIND, screenplay: true, formats: ['txt'],
      notes: SHARED + 'Typed in Word, whose AutoCorrect turns every apostrophe between two letters into a curly one ' +
        '(U+2019), then saved as Plain Text with Word\'s default "Windows" encoding: Windows-1252, ONE byte a character, ' +
        'CRLF line ends. The curly apostrophe is the single byte 0x92, which is not valid UTF-8 on its own. It is printed ' +
        `in ${changed} scene heading(s) (INT. RHEA’S VANITY VAN - DAY), in the cue extension MASTERJI (CONT’D) and ` +
        'throughout the action. The truth is the page as printed, curly apostrophe included: a heading read with a ' +
        'replacement character in place of it is a breakdown that shows the user garbage where the script has a word.',
      scenes: curled,
    }, typed, `${scenes.length} scenes, Windows-1252 with curly apostrophes`, false);
  }

  if (want('s9-text-tab-indented')) {
    const d = await dir('s9-text-tab-indented');
    const tabbed = tabIndent(letterText);
    await writeFile(path.join(d, 'script.txt'), tabbed);
    await truth({
      id: 's9-text-tab-indented', kind: KIND, screenplay: true, formats: ['txt'],
      notes: SHARED + 'Indented with the TAB key instead of spaces, as a writer working in a word processor does, and kept ' +
        'as literal tab characters by its plain-text export: one tab per 8 columns of s-paper-letter\'s indent, rounded ' +
        '(dialogue 1 tab, parenthetical 2, character cue 3, transitions further). Action stays flush left. A reader that ' +
        'counts a tab as one column still sees four distinct indents in the right order; one that drops tabs sees none.',
      scenes,
    }, tabbed, `${scenes.length} scenes, tab indents`, true);
  }

  const pdfVariant = async (id: string, pages: PdfPage[], notes: string, summary: string): Promise<void> => {
    if (!want(id)) return;
    const d = await dir(id);
    await writePdf(pages, {}, path.join(d, 'script.pdf'));
    await truth({ id, kind: KIND, screenplay: true, formats: ['pdf'], notes: SHARED + notes, scenes }, letterText, summary, true);
  };

  await pdfVariant('s10-pdf-word-per-item', letterPdfPages.map((p) => splitRuns(p, 'word')),
    'Every WORD is drawn as its own positioned text object at the exact x it has in s-paper-letter, and the spaces ' +
    'between words are never drawn: there is no space character anywhere in the text layer. Several PDF producers write ' +
    'text this way (justified or kerned layout, some print-to-PDF drivers). On paper it is identical; a reader must ' +
    'infer the word breaks from the gaps, or `INT. RHEA\'S VANITY VAN` arrives as one word.',
    `${scenes.length} scenes, word per text object`);

  await pdfVariant('s11-pdf-glyph-per-item', letterPdfPages.map((p) => splitRuns(p, 'glyph')),
    'Every CHARACTER is drawn as its own positioned text object, Courier 12 at 7.2pt an advance, with no space ' +
    'characters drawn: the layout some design tools and print drivers export. On paper it is identical; in the text ' +
    'layer a heading is forty-odd separate one-letter items that must be put back into words and lines.',
    `${scenes.length} scenes, glyph per text object`);

  await pdfVariant('s12-pdf-reverse-order', letterPdfPages.map((p) => ({ ...p, runs: [...p.runs].reverse() })),
    'Every page\'s text objects are written in REVERSE order: the last line on the page first and, from page 2, the page number last. ' +
    'A PDF\'s content stream need not be in reading order, and some producers draw the body before the header, or the ' +
    'margins last. On paper it is identical; a reader that trusts stream order reads every page upside down.',
    `${scenes.length} scenes, reverse stream order`);

  // UTF-8's byte-order mark, EF BB BF: what Notepad writes under "UTF-8 with BOM" and
  // what many Windows editors put at the head of every UTF-8 file.
  const bomCrlf = (s: string): Buffer => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(crlf(s), 'utf8')]);
  const BOM_NOTE =
    'Saved as "UTF-8 with BOM" with Windows line ends: the three bytes EF BB BF before the first character and CRLF ' +
    'after every line. Both are ordinary in files from Windows editors; neither is text. A reader must not see the mark ' +
    'as a character, or the first line (the title, or the first heading) carries an invisible prefix, and it must not ' +
    'leave a carriage return on the end of a line. A guard for any change to how uploads are decoded: s7 and s8 ask for ' +
    'one, and this must read exactly as s-paper-letter before and after it. ';

  if (want('s15-text-utf8-bom-crlf')) {
    const d = await dir('s15-text-utf8-bom-crlf');
    await writeFile(path.join(d, 'script.txt'), bomCrlf(letterText));
    await truth({
      id: 's15-text-utf8-bom-crlf', kind: KIND, screenplay: true, formats: ['txt'],
      notes: SHARED + BOM_NOTE + 'The plain text of s-paper-letter.',
      scenes,
    }, letterText, `${scenes.length} scenes, UTF-8 with BOM, CRLF`, true);
  }

  if (want('s16-fountain-bom-crlf')) {
    const d = await dir('s16-fountain-bom-crlf');
    const fountain = toFountain(S_TITLE, blocks);
    await writeFile(path.join(d, 'script.fountain'), bomCrlf(fountain));
    await truth({
      id: 's16-fountain-bom-crlf', kind: KIND, screenplay: true, formats: ['fountain'],
      notes: SHARED + BOM_NOTE + 'The Fountain source of s-paper-letter; the mark sits in front of its title page key `Title:`.',
      scenes,
    }, fountain, `${scenes.length} scenes, Fountain, UTF-8 with BOM, CRLF`, true);
  }

  // A costume department marks up its copy: the costume change for the scene
  // typed in the margin beside each slugline, then exported with the notes
  // flattened into the page. Found by text: each slugline is one run.
  const sluglines = new Set(S_SCENES.flatMap((s) => (s.heading === null ? [] : [s.heading])));
  const annotate = (left: boolean): PdfPage[] => {
    let change = 0;
    const out = letterPdfPages.map((p) => ({
      ...p,
      runs: p.runs.flatMap((r): TextRun[] => {
        if (!sluglines.has(r.text.trim())) return [r];
        change += 1;
        const right: TextRun = { x: 530, y: r.y, text: `C${change}`, font: 'Helvetica', size: 9 };
        return left ? [{ x: 30, y: r.y, text: `look ${change}`, font: 'Helvetica', size: 9 }, r, right] : [r, right];
      }),
    }));
    const printed = S_SCENES.filter((s) => s.heading !== null).length;
    if (change !== printed) throw new Error(`margin notes: annotated ${change} sluglines of ${printed}`);
    return out;
  };
  const MARGIN_NOTE =
    'Marked up by a costume department: beside EVERY slugline, on the slugline\'s own line, the costume change for ' +
    'the scene is typed in the right margin (`C1` to `C8`, Helvetica 9pt at x 530), and the PDF is exported with the ' +
    'notes flattened into the page, as an annotation app\'s export or a print to PDF of a marked-up copy does. The ' +
    'notes are not script: the breakdown must be s-paper-letter\'s, with no character named `C3`. ';
  await pdfVariant('s17-pdf-margin-notes', annotate(false), MARGIN_NOTE, `${scenes.length} scenes, a change number beside each slugline`);
  await pdfVariant('s18-pdf-margin-notes-both', annotate(true),
    MARGIN_NOTE + 'Here a second note, `look 1` to `look 8` in lower case, sits in the left margin of the same line.',
    `${scenes.length} scenes, a note in each margin beside each slugline`);
}
