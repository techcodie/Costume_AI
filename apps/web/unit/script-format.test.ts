import { describe, expect, it } from 'vitest';

import { DOCX_TYPE } from '../../api/src/research/extract';
import { DOCX_MIME } from '../lib/docx';
import { scriptFormatLabel } from '../lib/script-format';

describe('scriptFormatLabel: a script’s format, spelled one way on every surface', () => {
  it('a Word file says it is Word and that the parser read it as text', () => {
    expect(scriptFormatLabel('text', DOCX_MIME)).toBe('Word (.docx) · read as text');
  });

  it('the Word type it looks for is the one the API records for a .docx (script-source.ts recordedMime)', () => {
    expect(DOCX_MIME).toBe(DOCX_TYPE);
  });

  it('names each format the scripts table allows', () => {
    expect(['fdx', 'fountain', 'pdf', 'text'].map((f) => scriptFormatLabel(f, null)))
      .toEqual(['Final Draft', 'Fountain', 'PDF', 'Plain text']);
  });

  it('a typed text file is plain text, whatever type the browser sent or when the field is absent', () => {
    expect(scriptFormatLabel('text', 'text/plain')).toBe('Plain text');
    expect(scriptFormatLabel('text', undefined)).toBe('Plain text');
  });

  it('does not say "read as text" of a file the parser read another way', () => {
    // A row from before the API checked the bytes: the browser said Word, the parser read Fountain.
    expect(scriptFormatLabel('fountain', DOCX_MIME)).toBe('Fountain');
  });

  it('shows a format it does not know as stored, never renamed or blank', () => {
    expect(scriptFormatLabel('rtf', null)).toBe('rtf');
    expect(scriptFormatLabel('constructor', null)).toBe('constructor');
  });
});
