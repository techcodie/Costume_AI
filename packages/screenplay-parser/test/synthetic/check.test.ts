/**
 * The synthetic-script checker must be able to FAIL on each shape it claims to
 * catch. A grading function that cannot produce a difference reports "exact"
 * for everything, and the table it prints would then be believed.
 *
 * Every case here builds the wrong answer on purpose and asserts the checker
 * names it — by kind, never by position in a list.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ParseError } from '../../src/errors.js';
import { parseScreenplay } from '../../src/parse.js';
import type { ParseResult } from '../../src/types.js';
import { compare, compareRoster, furnitureCues, gradeParse, norm, readTruth, rowDiffers, type LineLike, type Truth } from './grade.mjs';

const TINY = [
  'Title: Tiny',
  '',
  'INT. TAILOR SHOP - DAY',
  '',
  'PARVATI pins the hem of a saffron kurta.',
  '',
  'PARVATI',
  'Hold still.',
  '',
].join('\n');

function truthOf(extra: Record<string, unknown> = {}): Truth {
  return readTruth(
    {
      id: 'x-test',
      kind: 'test',
      formats: ['pdf'],
      notes: '',
      scenes: [{ heading: 'INT. TAILOR SHOP - DAY', number: null, speakers: ['PARVATI'] }],
      characters: ['PARVATI'],
      ...extra,
    },
    'x-test',
  );
}

const base = (t: Truth) => ({ id: t.id, screenplay: true, file: 'script.pdf', truthScenes: t.scenes.length, expectRefusal: t.refusal });

describe('norm keeps what distinguishes a name', () => {
  it('keeps Devanagari vowel signs, so two different names stay two', () => {
    expect(norm('मीना')).not.toBe(norm('मोना'));
    expect(norm('रीना')).not.toBe(norm('रानी'));
  });

  it('treats a decomposed accent as the same letter as a precomposed one', () => {
    const decomposed = 'RENÉE';
    expect(decomposed).not.toBe('RENÉE');
    expect(norm(decomposed)).toBe(norm('RENÉE'));
  });
});

describe('compareRoster', () => {
  it('reports two truth names held by ONE parser entry as merged', () => {
    const out = compareRoster(['मीना', 'मोना'], [{ normalized: 'म न', cues: ['मीना', 'मोना'] }]);
    expect(out.merged).toHaveLength(1);
    expect(out.merged[0]?.names).toEqual(['मीना', 'मोना']);
    expect(out.missing).toEqual([]);
  });

  it('reports one truth name spread over TWO parser entries as split', () => {
    const out = compareRoster(['RENÉE'], [
      { normalized: 'RENÉE', cues: ['RENÉE'] },
      { normalized: 'RENE E', cues: ['RENÉE'] },
    ]);
    expect(out.split).toHaveLength(1);
    expect(out.split[0]?.name).toBe('RENÉE');
    expect(out.split[0]?.entries).toEqual(['RENÉE', 'RENE E']);
  });

  it('reports a name the parser lost as missing and an invented one as extra', () => {
    const out = compareRoster(['ASHA', 'BINDU'], [
      { normalized: 'ASHA', cues: ['ASHA'] },
      { normalized: 'SUPER', cues: ['SUPER'] },
    ]);
    expect(out.missing).toEqual(['BINDU']);
    expect(out.extra).toEqual(['SUPER']);
  });

  it('keys on its own norm of the printed cue, not on the parser\'s normalized field', () => {
    // An entry whose normalized form collides two names: the cues still say
    // which people are in it.
    const out = compareRoster(['ASHA'], [{ normalized: 'ANYTHING AT ALL', cues: ['Asha'] }]);
    expect(out.missing).toEqual([]);
    expect(out.extra).toEqual([]);
  });

  it('is clean on a correct roster', () => {
    const out = compareRoster(['ASHA', 'BINDU'], [
      { normalized: 'ASHA', cues: ['ASHA'] },
      { normalized: 'BINDU', cues: ['BINDU'] },
    ]);
    expect(out).toEqual({ missing: [], extra: [], merged: [], split: [] });
  });
});

describe('refusal grading', () => {
  it('counts a refusal with the expected code as exact', async () => {
    const t = truthOf({ refusal: 'SCANNED_PDF_NO_TEXT_LAYER' });
    const row = await gradeParse(t, base(t), 'pdf', () =>
      Promise.reject(new ParseError('SCANNED_PDF_NO_TEXT_LAYER', 'images only')),
    );
    expect(row.threw).not.toBeNull();
    expect(row.diffs).toEqual([]);
    expect(rowDiffers(row)).toBe(false);
  });

  it('reports a refusal with ANOTHER code as a difference', async () => {
    const t = truthOf({ refusal: 'PDF_PASSWORD_REQUIRED' });
    const row = await gradeParse(t, base(t), 'pdf', () =>
      Promise.reject(new ParseError('CORRUPT_FILE', 'broken')),
    );
    expect(row.diffs.map((d) => d.kind)).toEqual(['refusal']);
    expect(rowDiffers(row)).toBe(true);
  });

  it('reports a PARSE where a refusal was expected as one difference, not a scene-by-scene grade', async () => {
    const t = truthOf({ refusal: 'SCANNED_PDF_NO_TEXT_LAYER' });
    const row = await gradeParse(t, base(t), 'pdf', () => parseScreenplay(TINY));
    expect(row.threw).toBeNull();
    expect(row.diffs.map((d) => d.kind)).toEqual(['refusal']);
    expect(row.counts?.refusal).toBe(1);
    expect(rowDiffers(row)).toBe(true);
  });

  it('still reports an unexpected throw when no refusal is expected', async () => {
    const t = truthOf();
    const row = await gradeParse(t, base(t), 'pdf', () => Promise.reject(new ParseError('CORRUPT_FILE', 'broken')));
    expect(rowDiffers(row)).toBe(true);
  });

  it('grades a correct parse as exact, so the cases above are not vacuous', async () => {
    const t = truthOf();
    const row = await gradeParse(t, base(t), 'fountain', () => parseScreenplay(TINY));
    expect(row.parsedScenes).toBe(1);
    expect(row.counts?.matched).toBe(1);
    expect(row.diffs).toEqual([]);
    expect(rowDiffers(row)).toBe(false);
  });
});

describe('readTruth validates the new fields', () => {
  it('rejects a refusal code src/errors.ts does not define', () => {
    expect(() => truthOf({ refusal: 'NOT_A_CODE' })).toThrow(/refusal must be one of/);
  });

  it('rejects a password when there is no PDF to open with it', () => {
    expect(() => truthOf({ formats: ['txt'], password: 'secret' })).toThrow(/password is only meaningful/);
  });

  it('defaults both to null, so every existing truth reads as before', () => {
    const t = truthOf();
    expect(t.refusal).toBeNull();
    expect(t.password).toBeNull();
  });
});

describe('furnitureCues', () => {
  // A scene spanning lines 10..20, whose truth speakers are AMNA and MASTER FEBUP.
  const speakers = ['AMNA', 'MASTER FEBUP'];
  const line = (index: number, type: string, text: string): LineLike => ({ index, type, text });

  it('reports a speaker\'s cue the parser removed as page furniture, by name and line', () => {
    const lines = [line(12, 'character', 'AMNA'), line(14, 'page_furniture', 'MASTER FEBUP'), line(15, 'dialogue', 'Turn.')];
    expect(furnitureCues(lines, 10, 20, speakers)).toEqual(['MASTER FEBUP @14']);
  });

  it('reads the name under an extension and a trailing colon', () => {
    const lines = [line(11, 'page_furniture', 'AMNA (V.O.)'), line(13, 'page_furniture', 'MASTER FEBUP:')];
    expect(furnitureCues(lines, 10, 20, speakers)).toEqual(['AMNA @11', 'MASTER FEBUP @13']);
  });

  it('ignores a CONT\'D cue, real furniture, the same name read as a cue, and lines outside the scene', () => {
    const lines = [
      line(11, 'page_furniture', "AMNA (CONT'D)"),
      line(12, 'page_furniture', '2.'),
      line(13, 'character', 'MASTER FEBUP'),
      line(9, 'page_furniture', 'MASTER FEBUP'),
      line(21, 'page_furniture', 'AMNA'),
    ];
    expect(furnitureCues(lines, 10, 20, speakers)).toEqual([]);
  });
});

describe('compare grades a scene\'s speakers', () => {
  const RENEE_PRECOMPOSED = 'REN\u00C9E';
  const RENEE_DECOMPOSED = 'RENE\u0301E';
  const ACCENTED = [
    'Title: Accent',
    '',
    'INT. TAILOR SHOP - DAY',
    '',
    'Bolts of raw silk line the wall.',
    '',
    RENEE_DECOMPOSED,
    'Hold still.',
    '',
  ].join('\n');

  it('reads a cue typed as E + combining acute as the precomposed name the truth prints', async () => {
    const r = await parseScreenplay(ACCENTED);
    expect(r.scenes).toHaveLength(1);
    // Not vacuous: the parser keeps the cue exactly as typed, so only the
    // checker's own normalisation can make the two spellings agree.
    expect(r.scenes.flatMap((s) => s.characters.map((c) => c.cue))).toEqual([RENEE_DECOMPOSED]);
    const truth = truthOf({
      scenes: [{ heading: 'INT. TAILOR SHOP - DAY', number: null, speakers: [RENEE_PRECOMPOSED] }],
      characters: [RENEE_PRECOMPOSED],
    });
    const { diffs, counts } = compare(truth, r);
    expect(diffs.filter((d) => d.kind === 'speakers')).toEqual([]);
    expect(counts.speakers).toBe(0);
    expect(counts.matched).toBe(1);
  });

  it('reports a speaker whose cue line the parser classed as page furniture, naming the cue and its line', async () => {
    const r = await parseScreenplay(TINY);
    // The control: the same parse, untouched, grades clean.
    expect(compare(truthOf(), r).diffs).toEqual([]);
    // The cue line found by its type AND text — the action line above it
    // also begins with the name.
    const cueLines = r.lines.filter((l) => l.type === 'character' && l.text.trim() === 'PARVATI');
    expect(cueLines).toHaveLength(1);
    const cue = cueLines[0];
    if (cue === undefined) throw new Error('no cue line to remove');
    // The scene's cast still names PARVATI, so the set comparison alone sees
    // nothing: only the furniture check can report this.
    const lost: ParseResult = {
      ...r,
      lines: r.lines.map((l) => (l.index === cue.index ? { ...l, type: 'page_furniture' as const } : l)),
    };
    const { diffs, counts } = compare(truthOf(), lost);
    const speakers = diffs.filter((d) => d.kind === 'speakers');
    expect(speakers).toHaveLength(1);
    expect(speakers[0]?.text).toContain(`cue removed as page furniture [PARVATI @${cue.index}]`);
    expect(counts.speakers).toBe(1);
    expect(counts.matched).toBe(0);
  });
});

describe('the check.mts command', () => {
  // Spawned as a separate process: the point is what the command does when a
  // person runs it, which an import cannot show.
  const CHECK = fileURLToPath(new URL('./check.mts', import.meta.url));
  const TSX_CLI = createRequire(import.meta.url).resolve('tsx/cli');
  const UNKNOWN = 'no-such-synthetic-script';
  const run = (entry: string) =>
    spawnSync(process.execPath, [TSX_CLI, entry, UNKNOWN, '--strict'], { encoding: 'utf8', timeout: 60_000 });

  it('refuses an unknown script id with exit 1 when run by its own path', () => {
    const out = run(CHECK);
    expect(out.stderr).toContain(`no script directory with a truth.json named "${UNKNOWN}"`);
    expect(out.status).toBe(1);
  }, 90_000);

  it('runs, and refuses the same way, when started through a symlink', () => {
    // A worktree under /tmp, or any symlinked checkout, starts the command by
    // a path that is not the file's real one. A command that decides whether
    // to run by comparing the two prints nothing and exits 0 there, which
    // turns --strict into a silent pass.
    const dir = mkdtempSync(path.join(os.tmpdir(), 'synthetic-check-'));
    try {
      const link = path.join(dir, 'check.mts');
      symlinkSync(CHECK, link);
      const out = run(link);
      expect(out.stderr).toContain(`no script directory with a truth.json named "${UNKNOWN}"`);
      expect(out.status).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 90_000);
});
