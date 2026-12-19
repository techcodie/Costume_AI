/**
 * THE SCREEN WALK'S OWN LOGIC, WITHOUT A BROWSER — tests/synthetic-walk.ts.
 *
 * The walk itself (tests/synthetic-scripts-ui.spec.ts) needs the whole stack.
 * What it decides before it opens a page — which rows exist, whether the
 * picker offers a format, how a name compares, what counts as a difference
 * from the truth, and the gallery it leaves — is checked here, against the
 * real synthetic folder and against folders planted for the purpose.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import {
  compareToTruth, enumerateSynthetic, galleryHtml, inventedCast, MIN_KINDS, multisetDiff, newRecord, norm,
  offeredBy, readRecords, readTruth, rowTitle, setSummary, shotFile, totals, TruthError, verdict, walkOut, writeGallery,
  writeRecord,
  type SeenScene, type SyntheticRow, type Truth,
} from '../tests/synthetic-walk';

const planted: string[] = [];
function plant(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'synthetic-walk-'));
  planted.push(dir);
  return dir;
}
afterAll(() => { for (const d of planted) rmSync(d, { recursive: true, force: true }); });

const truthJson = (id: string, extra: Record<string, unknown> = {}): string => JSON.stringify({
  id,
  kind: 'planted',
  formats: ['pdf'],
  notes: '',
  scenes: [{ heading: 'INT. ROOM - DAY', number: null, speakers: ['VESNA'] }],
  characters: ['VESNA'],
  ...extra,
});

const truth = (scenes: Truth['scenes'], extra: Partial<Truth> = {}): Truth => ({
  id: 't', kind: 'k', screenplay: true, formats: ['pdf'], scenes,
  characters: [...new Set(scenes.flatMap((s) => s.speakers))], refusal: null, password: null, ...extra,
});

const seen = (slug: string, cues: string[] = [], label = '', printed = false): SeenScene =>
  ({ slug, label, printed, cues, omitted: false });

describe('the real synthetic folder, as the walk enumerates it', () => {
  const set = enumerateSynthetic();

  it(`holds at least sir's ${MIN_KINDS} kinds, every declared file, and no malformed truth`, () => {
    expect(set.errors).toEqual([]);
    expect(set.kinds.length).toBeGreaterThanOrEqual(MIN_KINDS);
    // Every declared format is a row; a file nobody declared is a row too.
    const declared = set.rows.filter((r) => r.declared).length;
    const promised = set.kinds.reduce((n, id) => n + (set.rows.find((r) => r.id === id)?.truth?.formats.length ?? 0), 0);
    expect(declared).toBe(promised);
    expect(set.rows.filter((r) => r.problem !== null).map(rowTitle)).toEqual([]);
  });

  it('makes a row of a file the truth does not declare, marked as such', () => {
    const docx = set.rows.find((r) => r.id === 'j-indian-short-a4' && r.ext === 'docx');
    expect(docx).toBeDefined();
    expect(docx?.declared).toBe(false);
    expect(docx?.truth?.scenes.length).toBe(8);
  });

  it('names the folders that hold no script rather than passing over them', () => {
    expect(set.notScripts).toEqual(expect.arrayContaining(['gen-i-o', 'render-a-h']));
    expect(set.rows.some((r) => set.notScripts.includes(r.id))).toBe(false);
  });

  it('orders a folder fountain, fdx, pdf, txt, and titles a row by script and format', () => {
    expect(set.rows.filter((r) => r.id === 'a-action-thriller').map((r) => r.ext)).toEqual(['fountain', 'fdx', 'pdf', 'txt']);
    const first = set.rows[0];
    expect(first === undefined ? '' : rowTitle(first)).toMatch(/^[a-z0-9-]+ · script\.[a-z]+$/);
  });

  it('knows which kinds are not screenplays', () => {
    const notScreenplays = [...new Set(set.rows.filter((r) => r.truth?.screenplay === false).map((r) => r.id))];
    expect(notScreenplays).toEqual(expect.arrayContaining(['g-music-video', 'h-concert-run-of-show', 'k-stage-play']));
  });
});

describe('enumerating a planted folder', () => {
  it('reads each script file as a row, and reports a missing declared file and a bad truth as errors', () => {
    const root = plant();
    const mk = (dir: string, files: Record<string, string>): void => {
      mkdirSync(path.join(root, dir));
      for (const [name, body] of Object.entries(files)) writeFileSync(path.join(root, dir, name), body);
    };
    mk('ok', { 'truth.json': truthJson('ok', { formats: ['pdf', 'txt'] }), 'script.pdf': 'x', 'script.txt': 'x', 'script.docx': 'x' });
    mk('missing', { 'truth.json': truthJson('missing', { formats: ['fdx'] }) });
    mk('bad', { 'truth.json': truthJson('wrong-id'), 'script.pdf': 'x' });
    mk('untruthed', { 'script.fountain': 'x' });
    mk('generator', { 'make.mts': 'x' });
    const set = enumerateSynthetic(root);
    // A malformed folder's file and a declared file that is not there are rows which FAIL, so a
    // `--grep` on the folder shows it red instead of leaving it out.
    expect(set.rows.map((r) => `${r.id}.${r.ext}:${r.declared ? 'declared' : 'undeclared'}${r.problem === null ? '' : ':fails'}`)).toEqual([
      'bad.pdf:undeclared:fails', 'missing.fdx:declared:fails',
      'ok.pdf:declared', 'ok.txt:declared', 'ok.docx:undeclared', 'untruthed.fountain:undeclared',
    ]);
    expect(set.rows.find((r) => r.id === 'bad')?.problem).toMatch(/bad\/truth\.json: id must equal/);
    expect(set.rows.find((r) => r.id === 'missing')?.problem).toMatch(/lists fdx, and script\.fdx is not on disk/);
    expect(set.rows.find((r) => r.id === 'untruthed')?.truth).toBeNull();
    expect(set.kinds).toEqual(['missing', 'ok']);
    expect(set.notScripts).toEqual(['generator']);
    expect(set.errors).toHaveLength(2);
    expect(set.errors.join('\n')).toMatch(/bad\/truth\.json: id must equal/);
    expect(set.errors.join('\n')).toMatch(/missing: truth\.json lists fdx, and script\.fdx is not on disk/);
    // The gallery's view of the set: the errors, the folders passed over, the undeclared files walked.
    expect(setSummary(set)).toEqual({
      errors: set.errors, notScripts: ['generator'], undeclared: ['ok · script.docx', 'untruthed · script.fountain'],
    });
  });

  it('is an error, not an empty pass, when the folder is not there', () => {
    const set = enumerateSynthetic(path.join(plant(), 'nowhere'));
    expect(set.rows).toEqual([]);
    expect(set.errors).toHaveLength(1);
  });
});

describe('readTruth, as strict as the checker', () => {
  const read = (extra: Record<string, unknown>): Truth => readTruth(JSON.parse(truthJson('t', extra)), 't');

  it('reads a good truth, defaulting screenplay to true', () => {
    const t = read({});
    expect(t.screenplay).toBe(true);
    expect(t.scenes[0]?.omitted).toBe(false);
  });
  it('accepts a docx format, so a truth written after the Word upload is not refused', () => {
    expect(read({ formats: ['pdf', 'docx'] }).formats).toEqual(['pdf', 'docx']);
  });
  it('refuses a roster that is not the union of the speakers', () => {
    expect(() => read({ characters: ['VESNA', 'DRAGUTIN'] })).toThrow(TruthError);
  });
  it('refuses an unknown format, an unknown refusal code and a password without a pdf', () => {
    expect(() => read({ formats: ['doc'] })).toThrow(/unknown format/);
    expect(() => read({ refusal: 'NOT_A_CODE' })).toThrow(/refusal must be one of/);
    expect(() => read({ formats: ['txt'], password: 'x' })).toThrow(/password is only meaningful/);
  });
});

describe('norm, the checker’s name form', () => {
  it('keeps the Devanagari vowel sign: मीना and मोना are two people', () => {
    expect(norm('मीना')).not.toBe(norm('मोना'));
  });
  it('treats E plus a combining accent as the precomposed letter', () => {
    expect(norm('RÉNE')).toBe(norm('RÉNE'));
  });
  it('straightens a curly apostrophe, uppercases and drops punctuation', () => {
    expect(norm('d’souza (V.O.)')).toBe("D'SOUZA V O");
  });
});

describe('offeredBy, read from the picker’s accept list', () => {
  const accept = '.pdf,.fdx,.fountain,.txt';
  it('offers what the list names and nothing else', () => {
    expect(offeredBy(accept, 'pdf')).toBe(true);
    expect(offeredBy(accept, 'FOUNTAIN')).toBe(true);
    expect(offeredBy(accept, 'docx')).toBe(false);
  });
  it('understands a MIME type, a wildcard and an empty list', () => {
    expect(offeredBy('application/pdf', 'pdf')).toBe(true);
    expect(offeredBy('text/*', 'txt')).toBe(true);
    expect(offeredBy('text/*', 'pdf')).toBe(false);
    expect(offeredBy('', 'docx')).toBe(true);
  });
});

describe('the screen against the truth — recorded, never failed', () => {
  it('finds nothing when the screen is the truth', () => {
    const t = truth([
      { heading: 'INT. ROOM - DAY', number: '1', speakers: ['VESNA'], omitted: false },
      { heading: 'INT. ROOM - DAY', number: '2', speakers: [], omitted: false },
    ]);
    expect(compareToTruth(t, [seen('INT. ROOM - DAY', ['VESNA'], '1', true), seen('INT. ROOM - DAY', [], '2', true)])).toEqual([]);
  });

  it('counts a repeated heading by multiplicity, so one of two is a difference', () => {
    const t = truth([
      { heading: 'INT. ROOM - DAY', number: null, speakers: [], omitted: false },
      { heading: 'INT. ROOM - DAY', number: null, speakers: [], omitted: false },
    ]);
    const findings = compareToTruth(t, [seen('INT. ROOM - DAY')]);
    expect(findings).toContain('scene count: the truth has 2, the screen 1');
    expect(findings.join('\n')).toMatch(/headings in the truth, not on screen: INT ROOM DAY$/m);
  });

  it('reports every truth scene missing against an empty screen — the report is not vacuous', () => {
    const t = truth([
      { heading: 'INT. ROOM - DAY', number: null, speakers: ['VESNA'], omitted: false },
      { heading: 'EXT. YARD - NIGHT', number: null, speakers: ['DRAGUTIN MILOSAVLJEVIC'], omitted: false },
    ]);
    const findings = compareToTruth(t, []).join('\n');
    expect(findings).toMatch(/the truth has 2, the screen 0/);
    expect(findings).toMatch(/INT ROOM DAY \| EXT YARD NIGHT/);
    expect(findings).toMatch(/speakers in the truth, not on screen: VESNA \| DRAGUTIN MILOSAVLJEVIC/);
  });

  it('names a number the script does not print, and a blank heading', () => {
    const t = truth([{ heading: 'INT. ROOM - DAY', number: '12', speakers: [], omitted: false }]);
    const findings = compareToTruth(t, [seen('', [], '12A', true)]).join('\n');
    expect(findings).toMatch(/numbers shown that the script does not print: 12A/);
    expect(findings).toMatch(/printed numbers not shown: 12/);
    expect(findings).toMatch(/1 card with a blank heading/);
  });

  it('does not call a slug "extra" when the truth has segments with no heading', () => {
    const t = truth([{ heading: null, number: '1', speakers: [], omitted: false }], { screenplay: false });
    expect(compareToTruth(t, [seen('SEGMENT 1', [], '#1')]).join('\n')).not.toMatch(/not in the truth/);
  });
});

describe('inventedCast, for a document that is not a screenplay', () => {
  it('names what the document never names as a person, and lets a kept extension through', () => {
    expect(inventedCast(['NANI', 'MVO'], ['NANI (V.O.)', 'AUDIO', 'MVO', 'like an old record.'])).toEqual(['AUDIO', 'like an old record.']);
  });
  it('is empty when nobody is on screen', () => {
    expect(inventedCast(['NANI'], [])).toEqual([]);
  });
});

describe('multisetDiff', () => {
  it('keeps repeats on both sides', () => {
    expect(multisetDiff(['A', 'A', 'B'], ['A', 'C', 'C'])).toEqual({ missing: ['A', 'B'], extra: ['C', 'C'] });
  });
});

describe('row records and the gallery', () => {
  const row = (id: string, ext: string, screenplay: boolean): SyntheticRow => ({
    id, ext, file: `/x/${id}/script.${ext}`, declared: ext !== 'docx', problem: null,
    truth: truth([{ heading: 'INT. ROOM - DAY', number: null, speakers: [], omitted: false }], { id, screenplay }),
  });

  it('writes each row, and a page grouped by script with all three counts', () => {
    const out = plant();
    const a = { ...newRecord(row('a-one', 'pdf', true)), status: 'passed', parser: 1, screen: 1 };
    const b = { ...newRecord(row('a-one', 'docx', true)), status: 'not offered', reductions: ['the picker accepts ".pdf"'] };
    const c = {
      ...newRecord(row('b-<two>', 'txt', false)), status: 'failed', parser: 3, screen: 2,
      error: 'expected 3 scenes', findings: ['scene count: the truth has 1, the screen 2'],
      shots: [{ label: '1440 · contact sheet', file: shotFile('b-<two>', 'txt', '1440') }],
    };
    for (const r of [a, b, c]) writeRecord(r, out);
    expect(readRecords(out).records.map((r) => `${r.id}/${r.ext}`)).toEqual(['a-one/docx', 'a-one/pdf', 'b-<two>/txt']);
    const { file, rows } = writeGallery(out);
    expect(rows).toBe(3);
    const html = readFileSync(file, 'utf8');
    expect(html).toContain('<section id="a-one">');
    expect(html).toContain('not offered by the picker');
    expect(html).toContain('b-&lt;two&gt;');
    expect(html).not.toContain('b-<two>');
    expect(html).toContain('NOT a screenplay');
    expect(html).toContain('b-_two_/txt-1440.png');
    expect(html).toMatch(/<b>1<\/b> red/);
    // Within a script, the formats keep their document order: pdf before docx.
    expect(html.indexOf('script.pdf')).toBeLessThan(html.indexOf('script.docx'));
    // At a glance, in the checker's two tables, before the sections.
    const screenplays = html.indexOf('<h2>Screenplays</h2>');
    const notScreenplays = html.indexOf('<h2>Not screenplays');
    expect(screenplays).toBeGreaterThan(-1);
    expect(notScreenplays).toBeGreaterThan(screenplays);
    expect(html.indexOf('<a href="#b-&lt;two&gt;">')).toBeGreaterThan(notScreenplays);
    expect(html.indexOf('<a href="#b-&lt;two&gt;">')).toBeLessThan(html.indexOf('<section'));
    expect(html).not.toContain('<h2>No truth.json');
    // And the same records for a program, with the totals the page prints.
    const summary: unknown = JSON.parse(readFileSync(path.join(out, 'summary.json'), 'utf8'));
    expect(summary).toMatchObject({ rows: 3, red: 1, notOffered: 1, differs: 1, unreadable: 0 });
  });

  it('lives in the run\'s own output folder, so a run does not inherit the last one\'s rows', () => {
    expect(walkOut('/runs/e2e-0519')).toBe(path.join('/runs/e2e-0519', 'synthetic-walk'));
    expect(walkOut('/runs/a')).not.toBe(walkOut('/runs/b'));
  });

  it('names a record it cannot read on the page instead of throwing, and leaves it out of the rows', () => {
    const out = plant();
    writeRecord({ ...newRecord(row('a-one', 'pdf', true)), status: 'passed', parser: 1, screen: 1 }, out);
    // An older walk's record (no `shots`), and one cut short mid-write.
    writeFileSync(path.join(out, 'rows', 'old--pdf.json'), JSON.stringify({ id: 'old', ext: 'pdf', status: 'passed' }));
    writeFileSync(path.join(out, 'rows', 'cut--txt.json'), '{"id": "cut", "ext"');
    expect(readRecords(out)).toMatchObject({ unreadable: ['rows/cut--txt.json', 'rows/old--pdf.json'] });
    const { file, rows, unreadable } = writeGallery(out);
    expect([rows, unreadable]).toEqual([1, 2]);
    const html = readFileSync(file, 'utf8');
    expect(html).toMatch(/<b>2<\/b> unreadable/);
    expect(html).toContain('rows/old--pdf.json');
    expect(html).not.toContain('<section id="old">');
  });

  it('draws a not-a-screenplay row purple only when its claims are its only failures, and counts it apart', () => {
    const base = { ...newRecord(row('g-video', 'txt', false)), status: 'failed', parser: 4, screen: 4 };
    const onlyClaims = { ...base, notScreenplay: ['read as 2 speakers the document never names as a person: AUDIO | VIDEO'], otherFailures: 0 };
    const alsoBroke = {
      ...base, ext: 'pdf', otherFailures: 1, error: 'content past the right edge',
      notScreenplay: ['the page carries no warning, so it reads as a confident breakdown'],
    };
    expect([verdict(onlyClaims).css, verdict(alsoBroke).css]).toEqual(['np', 'bad']);
    expect(totals([onlyClaims, alsoBroke])).toMatchObject({ red: 1, shownAsScreenplay: 1 });
    const html = galleryHtml([onlyClaims, alsoBroke], 'now');
    expect(html).toMatch(/<b>1<\/b> red \(the page\) · <b>1<\/b> purple/);
    expect(html).toContain('<li class="np">not a screenplay, shown as one: read as 2 speakers');
    // The legend names both meanings of a failed row.
    expect(html).toMatch(/A red <b>result<\/b> means the page broke/);
    expect(html).toMatch(/A purple <b>result<\/b> is a document that is not a screenplay/);
  });

  it('puts a malformed set on the page and in summary.json, whatever rows the run walked', () => {
    const out = plant();
    writeRecord({ ...newRecord(row('a-one', 'pdf', true)), status: 'passed', parser: 1, screen: 1 }, out);
    const set = { errors: ['zz-new: truth.json: id must equal the directory name "zz-new"'], notScripts: ['gen-i-o'], undeclared: [] };
    const { file } = writeGallery(out, set);
    const html = readFileSync(file, 'utf8');
    expect(html).toMatch(/<b>1<\/b> set error/);
    expect(html).toMatch(/<p class="bad"><b>The synthetic set is malformed in 1 place<\/b>/);
    expect(html).toContain('zz-new: truth.json: id must equal');
    expect(html).toContain('Not script folders, not walked: gen-i-o');
    const summary: unknown = JSON.parse(readFileSync(path.join(out, 'summary.json'), 'utf8'));
    expect(summary).toMatchObject({ rows: 1, red: 0, setErrors: 1, set });
    // And a clean set says so, with no red block.
    expect(galleryHtml([], 'now', { set: { errors: [], notScripts: [], undeclared: [] } })).not.toContain('is malformed');
  });

  it('says plainly when nothing was recorded, rather than drawing an empty page', () => {
    expect(galleryHtml([], 'now')).toContain('No rows were recorded');
  });
});
