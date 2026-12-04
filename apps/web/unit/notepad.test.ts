import { describe, expect, it } from 'vitest';

import { formatNote, noteFileName, noteItems, noteMarkdown, noteTitle } from '../lib/notepad';

describe('noteItems', () => {
  it('takes each line, and each sentence of a line, as typed', () => {
    expect(noteItems('Fitting with Rohan for the officer coat. Sleeve a touch long, shoulder sits well.\nWants a deeper pocket'))
      .toEqual(['Fitting with Rohan for the officer coat.', 'Sleeve a touch long, shoulder sits well.', 'Wants a deeper pocket']);
  });
  it('does not end a sentence at an abbreviation, an initial or a decimal', () => {
    expect(noteItems('Check Sc. 12 with Dr. Rao and R. Anand. Take up 1.5 cm. Then press.'))
      .toEqual(['Check Sc. 12 with Dr. Rao and R. Anand.', 'Take up 1.5 cm.', 'Then press.']);
  });
  it('takes off the list marks and boxes a person typed, never doubling them', () => {
    expect(noteItems('- wool melton\n* dye a swatch\n• call the mill\n1. confirm fur\n[ ] book fitting')).toEqual(
      ['wool melton', 'dye a swatch', 'call the mill', 'confirm fur', 'book fitting']);
  });
  it('is nothing for nothing', () => {
    expect(noteItems('  \n\n ')).toEqual([]);
  });
});

describe('noteTitle', () => {
  it('is the given title, else the first line, else his "Untitled note"', () => {
    expect(noteTitle('Fabric to-do', 'x')).toBe('Fabric to-do');
    expect(noteTitle(null, '\n  Call summary · Kavya\nmore')).toBe('Call summary · Kavya');
    expect(noteTitle('  ', '')).toBe('Untitled note');
  });
  it('cuts a long first line at 60 characters', () => {
    const t = noteTitle(null, 'x'.repeat(80));
    expect(t.length).toBeLessThanOrEqual(60);
    expect(t.endsWith('…')).toBe(true);
  });
});

describe('formatNote', () => {
  const body = 'Need wool melton for the greatcoats. Dye a test swatch.';
  it('bullets: one per sentence', () => {
    expect(formatNote('bullets', null, body)).toEqual([{ kind: 'list', items: ['Need wool melton for the greatcoats.', 'Dye a test swatch.'] }]);
  });
  it('checklist: the same items, each with a box', () => {
    expect(formatNote('checklist', null, body)).toEqual([{ kind: 'checks', items: ['Need wool melton for the greatcoats.', 'Dye a test swatch.'] }]);
  });
  it('document: the title, then the paragraphs and lists as written, the first line not repeated', () => {
    expect(formatNote('document', null, 'Call with Kavya\nCamel coats for the leads.\n\nSourcing\n- rent the extras\n- dye in house')).toEqual([
      { kind: 'title', text: 'Call with Kavya' },
      { kind: 'para', text: 'Camel coats for the leads.' },
      { kind: 'para', text: 'Sourcing' },
      { kind: 'list', items: ['rent the extras', 'dye in house'] },
    ]);
  });
  it('document with its own title keeps every line of the note', () => {
    expect(formatNote('document', 'Call summary', 'Camel coats.')).toEqual([{ kind: 'title', text: 'Call summary' }, { kind: 'para', text: 'Camel coats.' }]);
  });
  it('nothing typed is nothing shown', () => {
    expect(formatNote('bullets', 'A title', '')).toEqual([]);
  });
});

describe('noteMarkdown and noteFileName', () => {
  it('writes the blocks out as Markdown', () => {
    expect(noteMarkdown([{ kind: 'title', text: 'T' }, { kind: 'para', text: 'P' }, { kind: 'list', items: ['a', 'b'] }, { kind: 'checks', items: ['c'] }]))
      .toBe('# T\n\nP\n\n- a\n- b\n\n- [ ] c');
  });
  it('names the download from the title, safely', () => {
    expect(noteFileName('Call summary · Kavya')).toBe('Call_summary_Kavya.md');
    expect(noteFileName('../../etc/passwd')).toBe('etcpasswd.md');
    expect(noteFileName('···')).toBe('note.md');
  });
});
