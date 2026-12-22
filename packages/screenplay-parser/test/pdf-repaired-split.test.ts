/**
 * A repaired PDF never ends with a worse split than its garbled text gave
 * (src/parse.ts). The two readings of one made-up script are written here by
 * hand and given to the parser in place of a PDF's.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PdfExtraction } from '../src/extract/pdf.js';
import type { ClassifiedLine } from '../src/types.js';

const reading = vi.hoisted((): { current: unknown } => ({ current: null }));
vi.mock('../src/extract/pdf.js', async (original) => ({
  ...await original<typeof import('../src/extract/pdf.js')>(),
  extractPdf: () => Promise.resolve(reading.current),
}));
const { parseScreenplay } = await import('../src/parse.js');

const COLUMN = { heading: 108, action: 108, cue: 252, speech: 180 };
type Row = [keyof typeof COLUMN, string];

function extraction(rows: readonly Row[]): PdfExtraction {
  const lines = rows.map(([kind, text], i): ClassifiedLine => {
    const x = COLUMN[kind];
    return {
      index: i, page: 1 + Math.floor(i / 24), y: 72 + (i % 24) * 24, x, xEnd: x + text.length * 7.2, text, rawText: text,
      fontSize: 12, isBold: false, isAllCaps: text === text.toUpperCase(), isCaseless: false, blankBefore: kind === 'speech' ? 0 : 1,
      revisionMark: false, declaredType: null, type: 'unknown', column: null, dualGroupId: null, isContinuation: false,
      confidence: 0, reason: 'pdf:extracted',
    };
  });
  return { lines, pageCount: Math.ceil(rows.length / 24), pageWidth: 612, pageHeight: 792, sceneNumbers: new Map(), marginNumbers: new Map() };
}

const scene = (heading: Row, n: number): Row[] => [
  heading, ['action', `Vesna puts folder ${n} down and waits by the door.`],
  ['cue', n % 2 === 0 ? 'VESNA' : 'ALEXEI'], ['speech', `They moved table ${n} again.`],
  ['action', `Nobody in the corridor answers for ${n} minutes.`],
];
const headings = ['INT. WAR ROOM - NIGHT', 'EXT. HARBOUR - DAY', 'INT. ARCHIVE - DAY', 'EXT. BRIDGE - NIGHT', 'INT. KITCHEN - DAY', 'INT. STAIRWELL - NIGHT'];
const script = (as: (heading: string, i: number) => Row): Row[] => headings.flatMap((h, i) => scene(as(h, i), i + 1));
const read = (today: readonly Row[], repaired: readonly Row[]): void => {
  reading.current = { ...extraction(repaired), unrepaired: extraction(today) };
};
const parse = (): ReturnType<typeof parseScreenplay> => parseScreenplay(new TextEncoder().encode('%PDF-1.7'), { format: 'pdf' });

beforeEach(() => { reading.current = null; });

describe('the split of a repaired PDF', () => {
  it('has the scenes the garbled text hid, and is no surer of them than the garbled text was', async () => {
    read(script((h, i) => ['heading', i < 3 ? h : `\u0112\u0119. ${h.slice(5)}`]), script((h) => ['heading', h]));
    const result = await parse();
    expect(result.scenes).toHaveLength(6);

    read(script((h) => ['heading', `\u0112\u0119. ${h.slice(5)}`]), script((h) => ['heading', h]));
    const hidden = await parse();
    expect(hidden.scenes).toHaveLength(6);
    // The garbled text would have had the upload ask about its headings. It still does.
    expect(hidden.profile.confidence).toBeLessThan(0.5);
  });

  it('is the garbled text\'s own when the repaired text loses one of its scenes', async () => {
    const today = script((h) => ['heading', h]);
    read(today, script((h, i) => ['heading', i === 4 ? 'She walks home along the river, slowly.' : h]));
    const result = await parse();
    expect(result.scenes).toHaveLength(6);
    expect(result.lines.map((l) => l.text)).toEqual(today.map(([, text]) => text));
    expect(result.warnings.filter((w) => w.code === 'garbled_text_left')).toHaveLength(1);
  });

  it('does not take numbered lines for scenes because the repair made them readable', async () => {
    const numbered = script((_h, i) => ['heading', `${i + 1}. A FOLDER FOR ${['VESNA', 'ALEXEI'][i % 2] ?? ''}`]);
    // The same lines in a healthy file: six scenes, by the numbered-heading rule.
    reading.current = extraction(numbered);
    expect((await parse()).scenes.map((s) => s.boundaryRuleId)).toEqual(Array(6).fill('slug.numbered.v1'));

    read(script((_h, i) => ['heading', `\u0112\u0119\u0113 ${['wa', 'so', 'ti', 'mu', 'ke', 'ra'][i] ?? ''}\u0119n.`]), numbered);
    const result = await parse();
    expect(result.scenes.map((s) => s.boundaryRuleId)).not.toContain('slug.numbered.v1');
    expect(result.scenes.length).toBeLessThanOrEqual(1);
    expect(result.lines.some((l) => l.type === 'slugline')).toBe(false);
    // Low enough that the upload still asks how this script writes its headings.
    expect(result.profile.confidence).toBeLessThan(0.5);
  });
});
