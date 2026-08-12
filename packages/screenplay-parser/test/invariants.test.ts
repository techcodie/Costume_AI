/**
 * Invariants that hold for every format.
 *
 * These are not corpus assertions — they are properties of the parser itself,
 * and they exist because the failures they catch arrive with a DEPENDENCY BUMP
 * rather than with our own code, so no amount of care in this repository
 * prevents them.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/parse.js';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'corpus', 'scripts');

/** One per format, so the invariant covers every extraction path. */
const CASES: { file: string; options?: { password?: string } }[] = [
  { file: 'fdx-standard.fdx' },
  { file: 'fountain-standard.fountain' },
  { file: 'text-standard.txt' },
  { file: 'pdf-fragmented.pdf' },
  { file: 'pdf-encrypted.pdf', options: { password: 'barents1962' } },
];

describe('parsing the same buffer repeatedly is stable', () => {
  /**
   * THE BUG THIS PINS: pdfjs takes ownership of the Uint8Array it is handed
   * and DETACHES the underlying buffer. The second parse of the same buffer
   * returned EMPTY_DOCUMENT — in production, every worker retry silently
   * returning an empty script, with no error to notice. Any library that takes
   * ownership of its input breaks this test.
   */
  for (const { file, options } of CASES) {
    it(`${file}: three parses of one buffer are identical`, async () => {
      const isBinary = file.endsWith('.pdf');
      const input: string | Uint8Array = isBinary
        ? new Uint8Array(await readFile(path.join(SCRIPTS, file)))
        : await readFile(path.join(SCRIPTS, file), 'utf8');

      const shape = async (): Promise<string> => {
        const r = await parseScreenplay(input, options ?? {});
        return JSON.stringify({
          scenes: r.scenes.map((s) => ({
            slug: s.slug,
            intExt: s.intExt,
            location: s.location,
            timeOfDay: s.timeOfDay,
            pageStart: s.pageStart,
            pageEnd: s.pageEnd,
            eighths: s.eighths,
            characters: s.characters.map((c) => `${c.normalized}:${c.speaking}:${c.physicallyPresent}`),
          })),
          pageCount: r.pageCount,
          style: r.profile.style,
          characters: r.characters,
        });
      };

      const first = await shape();
      const second = await shape();
      const third = await shape();
      expect(second).toBe(first);
      expect(third).toBe(first);
    });
  }
});
