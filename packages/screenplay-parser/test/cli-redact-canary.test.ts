/**
 * --redact AGAINST HEADINGS THAT CARRY THEIR OWN QUOTE MARKS AND QUALIFIERS.
 *
 * cli-redact-output.test.ts drives --json, --stats and --warnings-only over
 * headings with no straight double quote in them and no bracketed time
 * qualifier. Every message that quotes document text is redacted by
 * Redactor.quoted, which pairs double quotes left to right, so a heading that
 * PRINTS a double quote flipped the pairing and the quoted part of the heading
 * came out in clear. A qualifier printed after LATER or CONTINUOUS sat outside
 * the quotes altogether.
 *
 * So every view, under every heading format a user can choose, is run with
 * --redact over invented scripts whose headings carry canary words in exactly
 * those positions, in each input format the CLI reads. The same views without
 * --redact must print the canaries, or the check could pass on empty output.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { main } from '../src/cli.js';
import { renderTextToPdf } from './tools/render-pdf.js';

/** Invented words, each placed where a leak was found. None is in the preserved vocabulary. */
const CANARIES = {
  quotedName: 'ZORVANKA', // inside straight double quotes in a heading
  laterQualifier: 'QUELMIRA', // LATER (QUELMIRA WEDDING)
  firstContinuous: 'BRASKOVO', // CONTINUOUS (...) on the first scene: nothing to inherit
  inheritedContinuous: 'GRUMVELD', // CONTINUOUS (...) after a scene with a time: inherited
  keywordQuoted: 'TELPAVIC', // a quoted name in a keyword heading
};
const WORDS = Object.values(CANARIES);

const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

const SCRIPT_LINES = [
  'INT. VESNA\'S HALL - CONTINUOUS (BRASKOVO POV)',
  '',
  'Vesna hangs a wet coat on the door.',
  '',
  `${CUE}VESNA`,
  `${DIALOGUE}Nobody followed me.`,
  '',
  'EXT. "ZORVANKA" TRAM DEPOT - NIGHT',
  '',
  'Dragutin waits under a broken lamp.',
  '',
  `${CUE}DRAGUTIN`,
  `${DIALOGUE}You are late.`,
  '',
  'INT. TRAM DEPOT OFFICE - CONTINUOUS (GRUMVELD POV)',
  '',
  'Alexei watches them through the glass.',
  '',
  `${CUE}ALEXEI`,
  `${DIALOGUE}They are both late.`,
  '',
  'INT. VESNA\'S FLAT - LATER (QUELMIRA WEDDING)',
  '',
  'The table is laid for six.',
  '',
  `${CUE}VESNA`,
  `${DIALOGUE}Sit down, all of you.`,
  '',
  'SCENE 5 - INT. "TELPAVIC" STAIRWELL - NIGHT',
  '',
  'Dragutin climbs.',
  '',
  `${CUE}DRAGUTIN`,
  `${DIALOGUE}Nobody is home.`,
  '',
];
const TEXT = SCRIPT_LINES.join('\n');

const FOUNTAIN = SCRIPT_LINES.map((l) => l.trim()).join('\n');

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const FDX = [
  '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>',
  '<FinalDraft DocumentType="Script" Template="No" Version="5">',
  '<Content>',
  ...SCRIPT_LINES.filter((l) => l.trim() !== '').map((l) => {
    const t = l.trim();
    const type = /^(INT|EXT|SCENE)\b/.test(t)
      ? 'Scene Heading'
      : l.startsWith(CUE)
        ? 'Character'
        : l.startsWith(DIALOGUE)
          ? 'Dialogue'
          : 'Action';
    return `<Paragraph Type="${type}"><Text>${xml(t)}</Text></Paragraph>`;
  }),
  '</Content>',
  '</FinalDraft>',
].join('\n');

const STYLES = [null, 'intext', 'numbered', 'scene_keyword', 'custom', 'none'] as const;

let dir = '';
const files: Record<string, string> = {};

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'cli-redact-canary-'));
  files.txt = path.join(dir, 'canary.txt');
  files.fountain = path.join(dir, 'canary.fountain');
  files.fdx = path.join(dir, 'canary.fdx');
  files.pdf = path.join(dir, 'canary.pdf');
  await writeFile(files.txt, TEXT, 'utf8');
  await writeFile(files.fountain, FOUNTAIN, 'utf8');
  await writeFile(files.fdx, FDX, 'utf8');
  await renderTextToPdf(TEXT, files.pdf);
});

afterAll(async () => {
  if (dir !== '') await rm(dir, { recursive: true, force: true });
});

async function run(args: string[]): Promise<{ code: number; out: string }> {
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

const found = (output: string): string[] => {
  const upper = output.toUpperCase();
  return WORDS.filter((w) => upper.includes(w));
};

/** Every view the CLI has, for one file under one chosen style. */
async function views(file: string, style: string | null): Promise<string[][]> {
  const force = style === null ? [] : ['--force-style', style];
  const plain = JSON.parse((await run(['--json', ...force, file])).out) as {
    scenes: unknown[];
    lines: { index: number; text: string }[];
  };
  const out: string[][] = [
    ['--stats'], ['--scenes'], ['--profile'], ['--json'], ['--classify'], ['--dump-lines'], ['--warnings-only'],
  ];
  for (let n = 0; n < plain.scenes.length; n += 1) out.push(['--explain', String(n)], ['--report', String(n)]);
  // --why on every line that carries a canary, and on the line after it.
  for (const l of plain.lines) {
    if (found(l.text).length === 0) continue;
    out.push(['--why', String(l.index)], ['--why', String(l.index + 1)], ['--report', '0', '--why', String(l.index)]);
  }
  return out.map((v) => [...v, ...force, file]);
}

describe.each(['txt', 'fountain', 'fdx', 'pdf'])('%s', (format) => {
  it('without --redact the views print every canary (so the check below can fail)', async () => {
    const file = files[format] ?? '';
    let all = '';
    for (const args of await views(file, null)) all += (await run(args)).out;
    // The first-scene CONTINUOUS qualifier is in the warning; the others in
    // the slugs and lines. All five must reach some view unredacted.
    expect(found(all).sort()).toEqual([...WORDS].sort());
  });

  it.each(STYLES.map((s) => [s ?? 'detected']))('--redact under style %s leaks no canary from any view', async (label) => {
    const style = label === 'detected' ? null : label;
    const file = files[format] ?? '';
    const leaks: string[] = [];
    let ran = 0;
    for (const args of await views(file, style)) {
      const { out } = await run([...args, '--redact']);
      ran += 1;
      const hit = found(out);
      if (hit.length > 0) leaks.push(`${args.slice(0, -1).join(' ')} -> ${hit.join(',')}`);
    }
    expect(ran).toBeGreaterThan(7);
    expect(leaks).toEqual([]);
  });
});

describe('Redactor.quoted when a producer did not neutralise a quote mark', () => {
  it('an odd number of marks destroys everything after the first, rather than pairing them wrongly', async () => {
    const { parseScreenplay } = await import('../src/parse.js');
    const { buildRedactor } = await import('../src/redact.js');
    const red = buildRedactor(await parseScreenplay(TEXT));
    const raw = 'Scene "EXT. "ZORVANKA TRAM DEPOT - NIGHT" has no printed scene number.';
    // Non-vacuity: paired left to right, the canary sits between marks 2 and 3 — outside every pair.
    expect(raw.replace(/"([^"]*)"/g, '""')).toContain('ZORVANKA');
    const out = red.quoted(raw);
    expect(out.startsWith('Scene "')).toBe(true);
    expect(out).not.toContain('ZORVANKA');
  });
});
