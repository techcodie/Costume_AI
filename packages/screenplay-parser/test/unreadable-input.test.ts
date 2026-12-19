/**
 * THE PARSER NEVER PRETENDS TO READ BYTES IT CANNOT.
 *
 * Format sniffing decoded any input as UTF-8 and looked for markers in the
 * result. A Word .docx is a ZIP container: decoded, its compressed bytes
 * happened to contain a line starting `=`, so it was read as Fountain and
 * produced 0 scenes, 0 characters and one INFO warning — a successful parse
 * of nothing, which reads as "this script has no scenes". The
 * UNSUPPORTED_FORMAT code existed and was never thrown.
 *
 * Every case here is a file this parser has no reader for, and each must be
 * refused by name, whatever format the caller claims. The last block is the
 * other side: text that only LOOKS unusual is still read.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const SCRIPT = [
  'INT. HARBOUR OFFICE - NIGHT',
  '',
  'The ledger lies open.',
  '',
  '                    VESNA',
  '          Where were you?',
  '',
].join('\n');

const bytes = (...parts: (number[] | string)[]): Uint8Array =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : p)));

async function refusal(input: string | Uint8Array, format?: 'fountain' | 'text' | 'fdx'): Promise<unknown> {
  try {
    await parseScreenplay(input, format === undefined ? {} : { format });
  } catch (error) {
    return error;
  }
  return null;
}

describe('a container or binary file is refused as UNSUPPORTED_FORMAT', () => {
  it('a Word .docx (a ZIP container) — the synthetic j document itself', async () => {
    const docx = new Uint8Array(await readFile(path.join(here, 'synthetic/j-indian-short-a4/script.docx')));
    const error = await refusal(docx);
    expect(error).toMatchObject({ name: 'ParseError', code: 'UNSUPPORTED_FORMAT' });
    expect(String((error as Error).message)).toMatch(/ZIP/);
    expect(String((error as Error).message)).toMatch(/\.docx/);
  });

  it('any ZIP container, as bytes or as an already-decoded string', async () => {
    const zip = bytes('PK', [3, 4, 20, 0, 0, 0, 8, 0], 'word/document.xml');
    expect(await refusal(zip)).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
    expect(await refusal(new TextDecoder().decode(zip))).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
  });

  it('a legacy Word .doc (an OLE2 compound file)', async () => {
    const doc = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 'INT. HARBOUR OFFICE - NIGHT');
    const error = await refusal(doc);
    expect(error).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
    expect(String((error as Error).message)).toMatch(/\.doc\b/);
  });

  it('UTF-16 text, which decodes as UTF-8 to a NUL between every letter', async () => {
    const utf16 = new Uint8Array([0xff, 0xfe, ...Buffer.from(SCRIPT, 'utf16le')]);
    const error = await refusal(utf16);
    expect(error).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
    expect(String((error as Error).message)).toMatch(/UTF-16/);
  });

  it('an image, or anything else with NUL bytes in it', async () => {
    const png = bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d], 'IHDR');
    expect(await refusal(png)).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
  });

  it('whatever format the caller declares', async () => {
    const zip = bytes('PK', [3, 4, 20, 0, 0, 0, 8, 0], '#', '\n', 'INT. HARBOUR OFFICE - NIGHT');
    for (const format of ['fountain', 'text', 'fdx'] as const) {
      expect(await refusal(zip, format), format).toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
    }
  });
});

describe('text that only looks unusual is still read', () => {
  it('form feeds, tabs, a UTF-8 byte-order mark and non-Latin script', async () => {
    const text = `﻿${SCRIPT}\f\nINT. RIVER BRIDGE - DAY\n\nThe bridge.\tवेस्ना पुल पर खड़ी है।\n`;
    const result = await parseScreenplay(new TextEncoder().encode(text));
    expect(result.scenes.map((s) => s.slug)).toEqual(['INT. HARBOUR OFFICE - NIGHT', 'INT. RIVER BRIDGE - DAY']);
  });
});
