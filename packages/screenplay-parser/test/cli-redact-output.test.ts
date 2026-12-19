/**
 * --redact MUST HOLD FOR EVERY OUTPUT THE CLI WRITES, NOT ONLY THE VIEWS BUILT
 * WITH A REDACTOR IN HAND.
 *
 * `--json` was written before the redactor was built and returned early, so
 * `--redact --json` printed the whole ParseResult in clear: every line, every
 * slug, every cue. `--stats` and `--warnings-only` printed the file's own name
 * (often the script's title) and every warning's message, and a warning quotes
 * the heading it is about. Those three are the outputs somebody reaches for
 * first on a script under NDA, which is exactly when --redact is on.
 *
 * The test writes an invented script to a temporary directory under an
 * invented title, runs the CLI's own entry point, and looks for the title, the
 * names and the place in what it printed. The same run without --redact must
 * contain them, or the test would pass against an output that printed nothing.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { main } from '../src/cli.js';
import { isPreservedToken } from '../src/redact.js';

/** The file's name is content too: it is usually the script's title. */
const FILE_NAME = 'KOSTANJEVICA DRAFT.txt';

/**
 * Opens on a relative time with no scene before it, so the parser warns and
 * the warning quotes the heading — the path by which a place reached --stats.
 */
const SCRIPT = [
  'INT. MILOSAVLJEVIC FLAT - LATER',
  '',
  'Rain against the shutters. VESNA counts banknotes into a biscuit tin.',
  '',
  'DRAGUTIN',
  'Leave the ledger where it was.',
  '',
  'VESNA',
  'The ledger was never yours to keep.',
  '',
  'EXT. TRAMWAY DEPOT - NIGHT',
  '',
  'DRAGUTIN waits under a broken lamp.',
  '',
  'DRAGUTIN',
  'Tell Alexei the barge leaves at four.',
  '',
].join('\n');

/** Words of the source that only the source could have supplied. */
const SECRETS = ['KOSTANJEVICA', 'MILOSAVLJEVIC', 'DRAGUTIN', 'VESNA', 'ALEXEI', 'BANKNOTES', 'SHUTTERS', 'LEDGER', 'TRAMWAY', 'BARGE'];

let dir = '';
let file = '';

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'cli-redact-'));
  file = path.join(dir, FILE_NAME);
  await writeFile(file, SCRIPT, 'utf8');
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function run(args: string[], target?: string): Promise<{ code: number; out: string }> {
  let out = '';
  const capture = (chunk: string | Uint8Array): boolean => {
    out += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
    return true;
  };
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(capture);
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(capture);
  try {
    const code = await main([...args, target ?? file]);
    return { code, out };
  } finally {
    stdout.mockRestore();
    stderr.mockRestore();
  }
}

function leaked(output: string): string[] {
  const upper = output.toUpperCase();
  return SECRETS.filter((w) => upper.includes(w));
}

describe('without --redact the same outputs DO carry the content (so the checks below can fail)', () => {
  it.each([['--json'], ['--stats'], ['--warnings-only']])('%s', async (flag) => {
    const { out } = await run([flag]);
    expect(leaked(out).length).toBeGreaterThan(0);
  });
});

describe('--redact --json', () => {
  it('prints none of the names, the place or the title', async () => {
    const { code, out } = await run(['--json', '--redact']);
    expect(code).toBe(0);
    expect(leaked(out)).toEqual([]);
  });

  it('leaks no word of the source outside the preserved vocabulary', async () => {
    const { out } = await run(['--json', '--redact']);
    const sourceWords = new Set(SCRIPT.toUpperCase().match(/\p{L}[\p{L}'.]*/gu) ?? []);
    const outWords = new Set(out.toUpperCase().match(/\p{L}[\p{L}'.]*/gu) ?? []);
    const plain = JSON.parse((await run(['--json'])).out) as Record<string, unknown>;
    // The JSON's own vocabulary: its keys and the parser's closed enumerations,
    // read off the UNREDACTED output's keys so nothing here is taken on trust.
    const keys = new Set(JSON.stringify(plain).match(/"([A-Za-z_]+)":/g)?.map((k) => k.slice(1, -2).toUpperCase()) ?? []);
    const found = [...sourceWords].filter((w) => w.length >= 3 && !isPreservedToken(w) && !keys.has(w) && outWords.has(w));
    expect(found).toEqual([]);
  });

  it('keeps the structure: the same scenes, lines, cast size and geometry', async () => {
    const plain = JSON.parse((await run(['--json'])).out) as {
      scenes: { displayNumber: string | null; characters: unknown[] }[];
      lines: { type: string; x: number | null; y: number; page: number; blankBefore: number }[];
      characters: unknown[];
    };
    const red = JSON.parse((await run(['--json', '--redact'])).out) as typeof plain;
    expect(red.scenes.length).toBe(plain.scenes.length);
    expect(red.characters.length).toBe(plain.characters.length);
    // Geometry and type exactly. Not text length: a cue becomes CHARACTER_n.
    expect(red.lines.map((l) => [l.type, l.page, l.x, l.y, l.blankBefore]))
      .toEqual(plain.lines.map((l) => [l.type, l.page, l.x, l.y, l.blankBefore]));
    expect(red.scenes.map((s) => s.characters.length)).toEqual(plain.scenes.map((s) => s.characters.length));
  });

  it('maps each cue to the same CHARACTER_n everywhere it appears', async () => {
    const red = JSON.parse((await run(['--json', '--redact'])).out) as {
      characters: { normalized: string }[];
      scenes: { characters: { cue: string }[] }[];
    };
    const roster = red.characters.map((c) => c.normalized);
    // Counts first: an empty roster, or scenes with nobody in them, would pass both checks below having checked nothing.
    expect(roster.length).toBeGreaterThan(0);
    expect(red.scenes.reduce((n, s) => n + s.characters.length, 0)).toBeGreaterThan(0);
    expect(roster.every((n) => /^CHARACTER_\d+$/.test(n))).toBe(true);
    for (const scene of red.scenes) {
      for (const c of scene.characters) expect(roster).toContain(c.cue);
    }
  });
});

describe('--redact --json on a PDF, where every line came from geometry', () => {
  it('leaks no word of the source the PDF was rendered from', async () => {
    const corpus = path.join(path.dirname(fileURLToPath(import.meta.url)), 'corpus', 'scripts');
    const source = await readFile(path.join(corpus, 'text-standard.txt'), 'utf8');
    const { code, out } = await run(['--json', '--redact'], path.join(corpus, 'pdf-shooting-script.pdf'));
    expect(code).toBe(0);
    const plain = (await run(['--json'], path.join(corpus, 'pdf-shooting-script.pdf'))).out;
    const keys = new Set(plain.match(/"([A-Za-z_]+)":/g)?.map((k) => k.slice(1, -2).toUpperCase()) ?? []);
    const outWords = new Set(out.toUpperCase().match(/\p{L}[\p{L}'.]*/gu) ?? []);
    const sourceWords = new Set(source.toUpperCase().match(/\p{L}[\p{L}'.]*/gu) ?? []);
    // Non-vacuity: the unredacted JSON does carry the source's words.
    expect([...sourceWords].filter((w) => w.length >= 4 && plain.toUpperCase().includes(w)).length).toBeGreaterThan(20);
    expect([...sourceWords].filter((w) => w.length >= 3 && !isPreservedToken(w) && !keys.has(w) && outWords.has(w)))
      .toEqual([]);
  });
});

describe('--redact on the other outputs that print a file name or a warning', () => {
  it.each([['--stats'], ['--warnings-only']])('%s prints neither the title nor a quoted heading', async (flag) => {
    const { out } = await run([flag, '--redact']);
    // The warning is still there — only its quoted content is destroyed.
    expect(out).toContain('unresolved_relative_time');
    expect(leaked(out)).toEqual([]);
  });
});

describe('--redact destroys the text of a removed watermark, which is document text too', () => {
  /*
   * watermark_detected names a sample of the runs it removed. A watermark is
   * printed on the document: a production's name, a recipient's name in an
   * "Issued to" line. pdf-watermarked carries DRAFT, CONFIDENTIAL and a
   * recipient footer that differs on every page.
   */
  const corpus = path.join(path.dirname(fileURLToPath(import.meta.url)), 'corpus', 'scripts');
  const watermarked = path.join(corpus, 'pdf-watermarked.pdf');
  const MARKS = ['CONFIDENTIAL', 'ISSUED'];
  const marks = (output: string): string[] => MARKS.filter((w) => output.toUpperCase().includes(w));

  it('without --redact the views do print the sample (so the checks below can fail)', async () => {
    for (const flag of ['--stats', '--warnings-only', '--json']) {
      const { out } = await run([flag], watermarked);
      expect(marks(out).length, flag).toBeGreaterThan(0);
    }
  });

  // --warnings-only exits 2 when there are warnings, by its contract.
  it.each([['--stats', 0], ['--warnings-only', 2], ['--json', 0]])('%s --redact keeps the warning and destroys the sample', async (flag, exit) => {
    const { code, out } = await run([flag, '--redact'], watermarked);
    expect(code).toBe(exit);
    expect(out).toContain('watermark_detected');
    expect(marks(out)).toEqual([]);
  });

  it('--why on a line that does not exist quotes the warning, redacted', async () => {
    const { out } = await run(['--why', '100000', '--redact'], watermarked);
    // Non-vacuity: this is the path that prints the warning's message.
    expect(out).toContain('watermark text run(s)');
    expect(marks(out)).toEqual([]);
  });
});

describe('--stats counts the scenes in which nobody speaks, a number --redact can show', () => {
  /*
   * A scene with no speaker is either a silent scene or a cast the parser
   * lost, and it is the count to watch on a script that may only be read
   * redacted. Each fixture's count comes from its hand-written expectation,
   * not from the parser.
   */
  const here = path.dirname(fileURLToPath(import.meta.url));
  const silentInExpectation = async (name: string): Promise<number> => {
    const expected = JSON.parse(await readFile(path.join(here, 'corpus', 'expected', `${name}.json`), 'utf8')) as {
      scenes: { characters: (string | { speaking?: boolean })[] }[];
    };
    return expected.scenes.filter((s) => !s.characters.some((c) => typeof c === 'string' || c.speaking !== false)).length;
  };

  it.each([
    ['text-montage', '.txt'],
    ['fdx-shooting-script', '.fdx'],
    ['text-int-ext-variants', '.txt'],
    ['text-dual-dialogue', '.txt'],
  ])('%s', async (name, ext) => {
    const want = await silentInExpectation(name);
    const { out } = await run(['--stats', '--redact'], path.join(here, 'corpus', 'scripts', `${name}${ext}`));
    expect(out).toMatch(new RegExp(`scenes with no speaker\\s+${want}\\n`));
  });

  it('the fixtures above are not all one answer', async () => {
    const counts = await Promise.all(['text-montage', 'fdx-shooting-script', 'text-int-ext-variants', 'text-dual-dialogue'].map(silentInExpectation));
    expect(new Set(counts).size).toBeGreaterThan(2);
  });
});

describe('--redact --json: `label` is two fields with one name', () => {
  /*
   * A margin bucket's `label` is a closed set (action, dialogue, heading ...)
   * and is kept. A revision's `label` is its header text as printed, and in a
   * Final Draft file it is the revision set's Name, which the writer typed. A
   * key-name allowlist kept both.
   */
  const corpus = path.join(path.dirname(fileURLToPath(import.meta.url)), 'corpus', 'scripts');

  it('redacts a revision label the writer typed', async () => {
    const fdx = (await readFile(path.join(corpus, 'fdx-shooting-script.fdx'), 'utf8'))
      .replace('Name="Blue Revised"', 'Name="Blue for KOSTANJEVICA"');
    expect(fdx).toContain('KOSTANJEVICA');
    const target = path.join(dir, 'revised.fdx');
    await writeFile(target, fdx, 'utf8');
    // Non-vacuity: the label reaches the JSON at all.
    expect((await run(['--json'], target)).out).toContain('KOSTANJEVICA');
    const { code, out } = await run(['--json', '--redact'], target);
    expect(code).toBe(0);
    expect(out).not.toContain('KOSTANJEVICA');
  });

  it('keeps a margin bucket label, which is the parser vocabulary', async () => {
    type Margins = { profile: { margins: { buckets: { label: string }[] } | null } };
    const pdf = path.join(corpus, 'pdf-shooting-script.pdf');
    const plain = JSON.parse((await run(['--json'], pdf)).out) as Margins;
    const red = JSON.parse((await run(['--json', '--redact'], pdf)).out) as Margins;
    const labels = plain.profile.margins?.buckets.map((b) => b.label) ?? [];
    expect(labels.length).toBeGreaterThan(2);
    expect(red.profile.margins?.buckets.map((b) => b.label)).toEqual(labels);
  });
});

describe('--redact holds for the errors the CLI prints, which name the path', () => {
  /*
   * A file system error's message carries the path it failed on, and the path
   * ends in the file's name, which is usually the script's title. So does a
   * batch run's directory. Under --redact the error keeps its code only.
   */
  const TITLE = 'KOSTANJEVICA';

  async function runRaw(args: string[]): Promise<{ code: number; out: string }> {
    let out = '';
    const capture = (chunk: string | Uint8Array): boolean => {
      out += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
      return true;
    };
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(capture);
    try {
      return { code: await main(args), out };
    } finally {
      stdout.mockRestore();
      stderr.mockRestore();
    }
  }

  it('a file that cannot be read', async () => {
    const missing = path.join(dir, `${TITLE} FINAL.pdf`);
    expect((await runRaw(['--stats', missing])).out).toContain(TITLE);
    const { code, out } = await runRaw(['--stats', '--redact', missing]);
    expect(code).toBe(1);
    expect(out).toContain('ENOENT');
    expect(out).not.toContain(TITLE);
  });

  it('a batch directory that cannot be read', async () => {
    const missing = path.join(dir, `${TITLE} EPISODES`);
    expect((await runRaw(['--batch', missing])).out).toContain(TITLE);
    const { code, out } = await runRaw(['--batch', missing, '--redact']);
    expect(code).toBe(1);
    expect(out).toContain('ENOENT');
    expect(out).not.toContain(TITLE);
  });

  it('a batch directory with no scripts in it', async () => {
    const empty = path.join(dir, `${TITLE} NOTES`);
    await mkdir(empty);
    expect((await runRaw(['--batch', empty])).out).toContain(TITLE);
    const { out } = await runRaw(['--batch', empty, '--redact']);
    expect(out).toContain('no .pdf');
    expect(out).not.toContain(TITLE);
  });
});
