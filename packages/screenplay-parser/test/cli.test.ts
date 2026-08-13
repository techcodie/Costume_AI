import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/cli.js';
import { parseScreenplay } from '../src/parse.js';
import { readFile } from 'node:fs/promises';
import { explainLine } from '../src/explain.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');

describe('cli argument parsing', () => {
  it('defaults to --stats when no output flag is given', () => {
    expect(parseArgs(['a.pdf']).stats).toBe(true);
  });

  it('does not default to --stats once any view is asked for', () => {
    expect(parseArgs(['a.pdf', '--why', '12']).stats).toBe(false);
  });

  it('accepts line 0, which is a real line and a falsy number', () => {
    // `--why 0` on the first line of a document is the single most likely
    // first use of this flag, and a truthiness check would drop it.
    expect(parseArgs(['a.pdf', '--why', '0']).why).toBe(0);
  });

  it('rejects a non-numeric or negative index rather than silently using NaN', () => {
    expect(() => parseArgs(['a.pdf', '--why', 'twelve'])).toThrow(/non-negative integer/);
    expect(() => parseArgs(['a.pdf', '--explain', '-3'])).toThrow();
  });

  it('rejects an unknown header style', () => {
    expect(() => parseArgs(['a.pdf', '--force-style', 'freeform'])).toThrow(/--force-style/);
  });

  it('rejects an unknown option instead of treating it as a filename', () => {
    expect(() => parseArgs(['--sceens'])).toThrow(/unknown option/);
  });
});

describe('explainLine', () => {
  it('reports the CLASSIFICATION GATE, not a rule, for a slugline quoted in dialogue', async () => {
    // The guard that actually rejects this line is that classification put it
    // in the dialogue column, so the rules never ran on it. Reporting a rule
    // decline here would send someone to change the wrong thing.
    const bytes = await readFile(path.join(SCRIPTS, 'text-dialogue-mentions.txt'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const index = result.lines.findIndex((l) => l.text === 'INT. Stay by the car.');
    expect(index).toBeGreaterThan(-1);

    const why = explainLine(result, index);
    expect(why?.offeredToRules).toBe(false);
    expect(why?.gate).toMatch(/classified as dialogue/);
    expect(why?.decision).toBeNull();
  });

  it('names the rule that fired on a line that IS a boundary', async () => {
    const bytes = await readFile(path.join(SCRIPTS, 'text-standard.txt'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const first = result.scenes[0];
    expect(first).toBeDefined();
    const why = explainLine(result, first?.lineStart ?? 0);
    expect(why?.decision?.ruleId).toBe('slug.intext.v1');
    expect(why?.verdicts.find((v) => v.ruleId === 'slug.intext.v1')?.fired).toBe(true);
  });

  it('gives every declining rule a reason — "declined" alone is worthless', async () => {
    const bytes = await readFile(path.join(SCRIPTS, 'text-standard.txt'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const why = explainLine(result, 1);
    expect(why).not.toBeNull();
    let examined = 0;
    for (const verdict of why?.verdicts ?? []) {
      if (verdict.fired || !verdict.eligible) continue;
      examined += 1;
      expect(verdict.detail, `${verdict.ruleId} declined with no reason`).not.toBe(
        'declined, no reason recorded',
      );
      expect(verdict.detail.length).toBeGreaterThan(10);
    }
    // The loop filters, so it can assert NOTHING if every rule happens to fire
    // or be ineligible on this fixture — a change to the fixture would empty
    // the body and this test would keep passing while checking no rule at all.
    expect(examined, 'no eligible declining rule on this line; the loop asserted nothing')
      .toBeGreaterThan(0);
  });

  it('reports the non-splitter that pre-empted the rules', async () => {
    const bytes = await readFile(path.join(SCRIPTS, 'text-intercut.txt'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const index = result.lines.findIndex((l) => /^INTERCUT WITH/i.test(l.text));
    expect(index).toBeGreaterThan(-1);
    expect(explainLine(result, index)?.nonSplitter?.token).toMatch(/INTERCUT/);
  });

  it('sees margin numbers, which are unrecoverable without diagnostics', async () => {
    // Reconstruction REMOVES the number from line.text. Parsed without
    // diagnostics, --why would report "no scene number was harvested" for
    // every line that had one — confidently, and wrongly.
    const bytes = await readFile(path.join(SCRIPTS, 'pdf-shooting-script.pdf'));
    const buffer = new Uint8Array(bytes);
    const withDiag = await parseScreenplay(buffer, { diagnostics: true });
    const omitted = withDiag.lines.findIndex((l) => l.text === 'OMITTED');
    expect(omitted).toBeGreaterThan(-1);

    const verdict = explainLine(withDiag, omitted)?.verdicts.find(
      (v) => v.ruleId === 'slug.marginnumber.v1',
    );
    expect(verdict?.fired).toBe(true);

    const without = await parseScreenplay(new Uint8Array(bytes), {});
    expect(without.diagnostics).toBeUndefined();
  });
});
