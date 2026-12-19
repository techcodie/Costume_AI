import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseScreenplay } from '../src/parse.js';
import { buildRedactor, isPreservedToken } from '../src/redact.js';
import { renderReport } from '../src/cli.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');

async function redactedReport(name: string, scene = 1): Promise<string> {
  const bytes = await readFile(path.join(SCRIPTS, name));
  const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
  return renderReport(result, name, scene, 'explain', buildRedactor(result), true);
}

/** Alphabetic words, uppercased. */
function words(text: string): Set<string> {
  return new Set((text.toUpperCase().match(/[\p{L}][\p{L}'._/-]*/gu) ?? []).filter((w) => w.length >= 2));
}

describe('--redact', () => {
  it('leaks no word of the source outside the preserved vocabulary', async () => {
    const source = await readFile(path.join(SCRIPTS, 'text-standard.txt'), 'utf8');
    const report = await redactedReport('text-standard.txt');

    // The report's own vocabulary — field labels, rule ids, prose — is
    // document-independent, so a redacted report of UNRELATED content isolates
    // it. Anything left after subtracting it and the preserved tokens can only
    // have come from the source.
    const chrome = words(await redactedReport('text-scene-keyword.txt'));
    const inReport = words(report);
    const leaked = [...words(source)].filter(
      (w) => !isPreservedToken(w) && !chrome.has(w) && inReport.has(w),
    );
    expect(leaked).toEqual([]);
  });

  it('leaks nothing from a PDF either, where the text came from geometry', async () => {
    const source = await readFile(path.join(SCRIPTS, 'text-standard.txt'), 'utf8');
    const report = await redactedReport('pdf-shooting-script.pdf', 2);
    const chrome = words(await redactedReport('text-scene-keyword.txt'));
    const inReport = words(report);
    expect([...words(source)].filter((w) => !isPreservedToken(w) && !chrome.has(w) && inReport.has(w)))
      .toEqual([]);
  });

  it('keeps every token a rule inspects', async () => {
    const report = await redactedReport('text-continued.txt');
    for (const token of ['INT.', 'NIGHT', 'CONTINUED', '(MORE)']) {
      expect(report, `${token} was destroyed`).toContain(token);
    }
  });

  it('keeps every on-screen-text keyword a cue is demoted on, and nothing around it', async () => {
    // `demoteOnScreenTextCues` reads these keywords (ON_SCREEN_TEXT). Scrambled,
    // a redacted report shows a cue turned into a super with no visible reason.
    const bytes = await readFile(path.join(SCRIPTS, 'text-standard.txt'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const red = buildRedactor(result);
    for (const keyword of ['TITLE', 'CHYRON', 'CARD', 'CAPTION', 'INSERT', 'SIGN', 'TITLE CARD',
      'MAIN TITLES', 'END TITLES', 'END CREDITS', 'LOWER THIRD', 'ON SCREEN', 'TEXT ON SCREEN']) {
      expect(red.text(`${keyword}: Harbour office`), keyword).toBe(`${keyword}: Xxxxxxx xxxxxx`);
    }
    // A word of a kept phrase, alone in prose, is still destroyed.
    expect(red.text('She sat on the step')).toBe('Xxx xxx xx xxx xxxx');
  });

  it('keeps the geometry exactly, because most bugs are geometry bugs', async () => {
    const bytes = await readFile(path.join(SCRIPTS, 'pdf-shooting-script.pdf'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const plain = renderReport(result, 'x.pdf', 2, 'explain', buildRedactor(result), false);
    const red = renderReport(result, 'x.pdf', 2, 'explain', buildRedactor(result), true);
    // Every column/x/blankBefore figure in the plain report survives redaction.
    const numbers = (t: string) => (t.match(/\bcol \d+|\bx \d+\.\d|\bbb\d+|\bp\d+\b/g) ?? []);
    expect(numbers(red)).toEqual(numbers(plain));
  });

  it('maps each character cue to a stable CHARACTER_n', async () => {
    const report = await redactedReport('text-standard.txt', 0);
    expect(report).toMatch(/CHARACTER_\d/);
    // The same cue must not get two identities, or a roster bug is undebuggable.
    const bytes = await readFile(path.join(SCRIPTS, 'text-standard.txt'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const red = buildRedactor(result);
    const first = result.characters[0];
    expect(first).toBeDefined();
    const cue = first?.cues[0] ?? '';
    expect(cue).not.toBe('');
    expect(red.text(cue)).toMatch(/^CHARACTER_\d+$/);
    // Same cue, same identity, every time it appears.
    expect(red.text(`${cue} (V.O.)`)).toBe(`${red.text(cue)} (V.O.)`);
  });

  it('keeps a scene number real and destroys a number inside prose', async () => {
    const bytes = await readFile(path.join(SCRIPTS, 'pdf-shooting-script.pdf'));
    const result = await parseScreenplay(new Uint8Array(bytes), { diagnostics: true });
    const red = buildRedactor(result);
    expect(red.text('12A')).toBe('12A');
    expect(red.text('He counted 47 crates in 1962.')).toBe('Xx xxxxxxx 99 xxxxxx xx 9999.');
  });
});
