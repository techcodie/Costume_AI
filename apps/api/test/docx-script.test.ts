/**
 * A WORD SCRIPT IS READ AS THE TEXT A READER OF IT SEES, AND A FILE WITH NO
 * READABLE TEXT IS REFUSED, NEVER PARSED.
 *
 * Pure: no database, no storage, no network.
 *
 * The load-bearing case is a cross-format pair (docs/parser-design.md §3): the
 * same script as script.docx and as script.txt, parsed the way an upload parses
 * each, must come out the same — scene by scene in document order, and line by
 * line. A rule the conversion quietly loses (an indent, a blank line, a page
 * break) shows up as a difference here and nowhere else, because a single
 * format degrades as a whole and still looks consistent.
 *
 * The two scripts are j (mixed scene-number styles, which the parser currently
 * reads as one scene, for reasons unrelated to Word) and j2 (the same film,
 * numbered consistently). The comparison is docx against txt, not against
 * truth.json: whatever the parser makes of the text, the Word file must make
 * the same.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';

import { describe, expect, it } from 'vitest';
import { ParseError, parseScreenplay, type ParseResult } from '@costume/screenplay-parser';

import { docxXmlText } from '../src/docx-script.js';
import { mapParseError } from '../src/parse-errors.js';
import { DOCX_TYPE } from '../src/research/extract.js';
import { recordedMime, scriptSource } from '../src/script-source.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYNTHETIC = path.join(HERE, '..', '..', '..', 'packages', 'screenplay-parser', 'test', 'synthetic');
const fixture = (id: string, file: string): Uint8Array => new Uint8Array(readFileSync(path.join(SYNTHETIC, id, file)));

/** Exactly what an upload does with stored bytes: persist.ts calls scriptSource, then the parser. */
async function parseUpload(bytes: Uint8Array): Promise<ParseResult> {
  const source = scriptSource(bytes);
  return parseScreenplay(source.input, { diagnostics: false, ...source.options });
}

/** A zip of stored (uncompressed) entries, with real CRCs. */
function zipOf(entries: Record<string, string>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(content, 'utf8');
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralPart = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  const count = Object.keys(entries).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10);
  end.writeUInt32LE(centralPart.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, centralPart, end]));
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const doc = (body: string): string => `<w:document ${W}><w:body>${body}</w:body></w:document>`;
const p = (text: string, pPr = ''): string =>
  `<w:p>${pPr === '' ? '' : `<w:pPr>${pPr}</w:pPr>`}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
/** A page and margins, so the text block has a width: Letter, 1in each side, 6.5in = 65 columns. */
const LETTER = '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>';

function refusal(bytes: Uint8Array): ParseError {
  try {
    scriptSource(bytes);
  } catch (error) {
    if (error instanceof ParseError) return error;
    throw error;
  }
  throw new Error('scriptSource accepted bytes it should have refused');
}

describe('a Word script parses exactly as the same script typed as text', () => {
  for (const id of ['j-indian-short-a4', 'j2-indian-short-a4-consistent']) {
    it(`${id}: script.docx and script.txt give the same breakdown, scene by scene and line by line`, async () => {
      const docxBytes = fixture(id, 'script.docx');
      const source = scriptSource(docxBytes);
      expect(source.container).toBe('docx');
      expect(source.options).toEqual({ format: 'text' });

      const fromDocx = await parseUpload(docxBytes);
      const fromTxt = await parseUpload(fixture(id, 'script.txt'));

      // Not vacuous: there is something on both sides to compare.
      expect(fromTxt.scenes.length).toBeGreaterThan(0);
      expect(fromTxt.lines.length).toBeGreaterThan(100);
      expect(fromTxt.characters.length).toBeGreaterThan(0);

      expect(fromDocx.sourceFormat).toBe('text');
      expect(fromDocx.scenes.length).toBe(fromTxt.scenes.length);
      expect(fromDocx.pageCount).toBe(fromTxt.pageCount);

      // By ORDER, never by heading text: a heading can repeat, and matching on
      // one would pass while comparing two different scenes.
      fromTxt.scenes.forEach((want, i) => {
        const got = fromDocx.scenes[i];
        expect(got, `scene ${i + 1} missing from the Word parse`).toBeDefined();
        expect(got?.slug, `scene ${i + 1} heading`).toBe(want.slug);
        expect(got?.displayNumber, `scene ${i + 1} number`).toBe(want.displayNumber);
        expect(got?.omitted, `scene ${i + 1} omitted`).toBe(want.omitted);
        expect([got?.pageStart, got?.pageEnd], `scene ${i + 1} pages`).toEqual([want.pageStart, want.pageEnd]);
        expect(got?.eighths, `scene ${i + 1} eighths`).toBe(want.eighths);
        expect(got?.characters.map((c) => [c.cue, c.speaking]), `scene ${i + 1} speakers`)
          .toEqual(want.characters.map((c) => [c.cue, c.speaking]));
      });
      expect(fromDocx.characters.map((c) => c.normalized).sort())
        .toEqual(fromTxt.characters.map((c) => c.normalized).sort());

      // Line by line: the text, where it sits, the blank lines above it, its
      // page, and what the parser made of it.
      const shape = (r: ParseResult): string[] =>
        r.lines.map((l) => `${l.page}|${l.x}|${l.blankBefore}|${l.type}|${l.text}`);
      expect(shape(fromDocx)).toEqual(shape(fromTxt));
      expect(fromDocx.normalizedText).toBe(fromTxt.normalizedText);
    });
  }
});

describe('a file the parser cannot read is refused before it is parsed', () => {
  const SAVE_AS = 'Save it as .docx or PDF and upload again';

  it('an older Word file (.doc, an OLE2 compound file) is refused with the Save As sentence', () => {
    // The signature, then nothing but readable text. A real .doc is mostly
    // binary after it, which the not-text check would also refuse; this one is
    // not, so only the signature check can be what refuses it.
    const signature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    const text = new TextEncoder().encode('INT. HOUSE - DAY\n\nMEENU stands at the door.\n'.repeat(60));
    const doc97 = new Uint8Array(signature.length + text.length);
    doc97.set(signature);
    doc97.set(text, signature.length);
    const error = refusal(doc97);
    expect(error.code).toBe('UNSUPPORTED_FORMAT');
    const mapped = mapParseError(error);
    expect(mapped.status).toBe(415);
    expect(mapped.message).toContain(SAVE_AS);
  });

  it('random bytes are refused, not read as a script with no scenes', () => {
    // An LCG, so the bytes are the same on every run.
    const bytes = new Uint8Array(8192);
    let state = 0x2545f491;
    for (let i = 0; i < bytes.length; i += 1) {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      bytes[i] = state >>> 24;
    }
    // Not one of the signatures that has its own path.
    expect([bytes[0], bytes[1]]).not.toEqual([0x50, 0x4b]);
    expect(bytes[0]).not.toBe(0xd0);
    expect(bytes[0]).not.toBe(0x25);
    expect(refusal(bytes).code).toBe('UNSUPPORTED_FORMAT');
  });

  it('an RTF is refused: text, but control words rather than a script', () => {
    const rtf = new TextEncoder().encode('{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Courier;}}\\f0 INT. HOUSE - DAY\\par}');
    expect(refusal(rtf).code).toBe('UNSUPPORTED_FORMAT');
  });

  it('a zip that is not a Word document is refused as the wrong type, not as damaged', () => {
    const workbook = zipOf({ '[Content_Types].xml': '<Types/>', 'xl/workbook.xml': '<workbook/>' });
    expect(refusal(workbook).code).toBe('UNSUPPORTED_FORMAT');
  });

  it('a truncated .docx is refused as damaged', () => {
    const whole = fixture('j2-indian-short-a4-consistent', 'script.docx');
    const error = refusal(whole.slice(0, Math.floor(whole.length / 2)));
    expect(error.code).toBe('CORRUPT_FILE');
  });

  it('a .docx with no text in it reaches the parser and is reported empty, not refused as unreadable', async () => {
    const empty = zipOf({ 'word/document.xml': doc('<w:p/><w:p></w:p>') });
    await expect(parseUpload(empty)).rejects.toMatchObject({ code: 'EMPTY_DOCUMENT' });
  });

  it('text and PDF bytes go to the parser untouched, as before', () => {
    const txt = fixture('j2-indian-short-a4-consistent', 'script.txt');
    const pdf = fixture('j2-indian-short-a4-consistent', 'script.pdf');
    for (const bytes of [txt, pdf]) {
      const source = scriptSource(bytes);
      expect(source.input).toBe(bytes);
      expect(source.options).toEqual({});
      expect(source.container).toBeNull();
    }
  });
});

describe('the Word origin is recorded where the script row already keeps it', () => {
  it('a Word file is recorded as Word whatever the browser claimed; a false claim of Word is not recorded', () => {
    const docx = scriptSource(fixture('j2-indian-short-a4-consistent', 'script.docx'));
    const txt = scriptSource(fixture('j2-indian-short-a4-consistent', 'script.txt'));
    expect(recordedMime(docx, null)).toBe(DOCX_TYPE);
    expect(recordedMime(docx, 'application/octet-stream')).toBe(DOCX_TYPE);
    expect(recordedMime(txt, DOCX_TYPE)).toBeNull();
    expect(recordedMime(txt, 'text/plain')).toBe('text/plain');
  });
});

describe('docx to text: the rules, one at a time', () => {
  const lines = (body: string, styles: string | null = null, settings: string | null = null): string[] =>
    docxXmlText(doc(body), styles, settings).split('\n');

  it('an empty paragraph is a blank line; Word\'s default 8pt after is not, a 12pt gap is', () => {
    expect(lines(`${p('A')}<w:p/>${p('B')}`)).toEqual(['A', '', 'B']);
    const after8 = '<w:spacing w:after="160"/>';
    expect(lines(`${p('CUE', after8)}${p('dialogue', after8)}`)).toEqual(['CUE', 'dialogue']);
    expect(lines(`${p('A')}${p('B', '<w:spacing w:before="240"/>')}`)).toEqual(['A', '', 'B']);
    expect(lines(`${p('A')}${p('B', '<w:spacing w:beforeLines="100"/>')}`)).toEqual(['A', '', 'B']);
  });

  it('contextual spacing drops the gap between two paragraphs of one style', () => {
    const pPr = '<w:pStyle w:val="Dialogue"/><w:contextualSpacing/><w:spacing w:before="240"/>';
    expect(lines(`${p('one', pPr)}${p('two', pPr)}`)).toEqual(['one', 'two']);
  });

  it('an indent is leading spaces at ten columns to the inch', () => {
    expect(lines(p('MEENU', '<w:ind w:left="3168"/>'))).toEqual([`${' '.repeat(22)}MEENU`]);
    // A hanging indent sets the first line left of the rest.
    expect(lines(p('A', '<w:ind w:left="1440" w:hanging="720"/>'))).toEqual([`${' '.repeat(5)}A`]);
    // Hundredths of a character, when given, are what Word uses.
    expect(lines(p('X', '<w:ind w:left="9999" w:leftChars="1000"/>'))).toEqual([`${' '.repeat(10)}X`]);
  });

  it('a soft return is a new line at the left indent', () => {
    const body = '<w:p><w:pPr><w:ind w:left="1440" w:firstLine="720"/></w:pPr>' +
      '<w:r><w:t>first</w:t><w:br/><w:t>second</w:t><w:cr/><w:t>third</w:t></w:r></w:p>';
    expect(lines(body)).toEqual([`${' '.repeat(15)}first`, `${' '.repeat(10)}second`, `${' '.repeat(10)}third`]);
  });

  it('a tab goes to the next stop: Word\'s half-inch defaults, the paragraph\'s own stops, a right stop', () => {
    const tabbed = (pPr: string, runs: string): string =>
      `<w:p><w:pPr>${pPr}</w:pPr><w:r>${runs}</w:r></w:p>`;
    expect(lines(tabbed('', '<w:tab/><w:tab/><w:t>X</w:t>'))).toEqual([`${' '.repeat(10)}X`]);
    // settings.xml can change the default interval.
    expect(lines(tabbed('', '<w:tab/><w:t>X</w:t>'), null, '<w:settings><w:defaultTabStop w:val="1440"/></w:settings>'))
      .toEqual([`${' '.repeat(10)}X`]);
    expect(lines(tabbed('<w:tabs><w:tab w:val="left" w:pos="3168"/></w:tabs>', '<w:tab/><w:t>JOHN</w:t>')))
      .toEqual([`${' '.repeat(22)}JOHN`]);
    expect(lines(tabbed('<w:tabs><w:tab w:val="right" w:pos="8640"/></w:tabs>', '<w:tab/><w:t>CUT TO:</w:t>')))
      .toEqual([`${' '.repeat(53)}CUT TO:`]);
  });

  it('every hard page break is a form feed on the line that starts the new page', () => {
    expect(lines(`${p('one')}<w:p><w:r><w:t>two</w:t><w:br w:type="page"/><w:t>three</w:t></w:r></w:p>`))
      .toEqual(['one', 'two', '\fthree']);
    expect(lines(`${p('one')}${p('two', '<w:pageBreakBefore/>')}`)).toEqual(['one', '\ftwo']);
    const nextPage = '<w:sectPr><w:type w:val="nextPage"/></w:sectPr>';
    const continuous = '<w:sectPr><w:type w:val="continuous"/></w:sectPr>';
    // The break between two sections is decided by how the SECOND one starts.
    expect(lines(`${p('title', nextPage)}${p('body')}${nextPage}`)).toEqual(['title', '\fbody']);
    expect(lines(`${p('title', nextPage)}${p('body')}${continuous}`)).toEqual(['title', 'body']);
  });

  it('Word\'s record of where a page began is a page break, and never a second one beside a hard break', () => {
    const soft = (text: string): string => `<w:p><w:r><w:lastRenderedPageBreak/><w:t>${text}</w:t></w:r></w:p>`;
    expect(lines(`${p('page one')}${soft('page two')}`)).toEqual(['page one', '\fpage two']);
    // A hard break, then Word marking the page it started: one page.
    const hard = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    const out = lines(`${p('page one')}${hard}${soft('page two')}`);
    expect(out.join('\n').match(/\f/g)?.length).toBe(1);
    expect(out[out.length - 1]).toBe('page two');
  });

  it('capitals from formatting are capitals; hidden text and deleted text are not on the page', () => {
    const run = (rPr: string, text: string): string => `<w:r><w:rPr>${rPr}</w:rPr><w:t>${text}</w:t></w:r>`;
    expect(lines(`<w:p>${run('<w:caps/>', 'int. house - day')}</w:p>`)).toEqual(['INT. HOUSE - DAY']);
    expect(lines(`<w:p>${run('<w:caps w:val="0"/>', 'kept as typed')}</w:p>`)).toEqual(['kept as typed']);
    expect(lines(`<w:p>${run('', 'seen ')}${run('<w:vanish/>', 'hidden ')}${run('', 'again')}</w:p>`))
      .toEqual(['seen again']);
    const revised = '<w:p><w:r><w:t xml:space="preserve">ACT </w:t></w:r>' +
      '<w:del w:id="1" w:author="x"><w:r><w:delText>ONE</w:delText></w:r></w:del>' +
      '<w:ins w:id="2" w:author="x"><w:r><w:t>TWO</w:t></w:r></w:ins></w:p>';
    expect(lines(revised)).toEqual(['ACT TWO']);
  });

  it('a paragraph style carries its indent and capitals down its basedOn chain, and the default style applies', () => {
    const styles = '<w:styles>' +
      '<w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="160"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:pPr><w:ind w:left="0"/></w:pPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Indented"><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="3168"/></w:pPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Character"><w:basedOn w:val="Indented"/><w:rPr><w:caps/></w:rPr></w:style>' +
      '</w:styles>';
    expect(lines(`${p('action')}${p('meenu', '<w:pStyle w:val="Character"/>')}`, styles))
      .toEqual(['action', `${' '.repeat(22)}MEENU`]);
  });

  it('a paragraph longer than the text block wraps at a space onto rows at the left indent', () => {
    const words = 'A small room with a ceiling fan that ticks and a steel almirah by the door.';
    const out = lines(`${p(words, '<w:ind w:left="1440"/>')}${LETTER}`);
    // Letter with 1in margins is 65 columns; the paragraph starts at column 10.
    expect(out.length).toBe(2);
    for (const row of out) {
      expect(row.length).toBeLessThanOrEqual(65);
      expect(row.startsWith(' '.repeat(10))).toBe(true);
      expect(row[10]).not.toBe(' ');
    }
    expect(out.map((r) => r.trim()).join(' ')).toBe(words);
  });

  it('a centred line sits in the middle of the text block when the page is stated, and at its indent when not', () => {
    expect(lines(`${p('TITLE', '<w:jc w:val="center"/>')}${LETTER}`)).toEqual([`${' '.repeat(30)}TITLE`]);
    expect(lines(p('TITLE', '<w:jc w:val="center"/>'))).toEqual(['TITLE']);
  });

  it('a text box is read once, not once per renderer', () => {
    const box = '<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>' +
      `${p('IN THE BOX')}</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent>` +
      `${p('IN THE BOX')}</w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
    expect(lines(box).filter((l) => l === 'IN THE BOX')).toHaveLength(1);
  });
});
