/**
 * THE NOTEPAD'S FORMS, as the teacher drew them on 4 December ("Dictate or
 * write, tag anything from your studio, and get bullets or a document back"),
 * WORKED OUT FROM THE WORDS TYPED, BY RULES. Pure functions
 * (unit/notepad.test.ts): the page shows what these return and nothing else.
 *
 * His file asks a model to rewrite the note. Nothing here does: a bullet is a
 * line or a sentence the person wrote, a checklist item is the same with a
 * box, a document is the note with its first line as the title. His Table and
 * Summary need a model to write them, so they are not offered.
 */

export type NoteFormat = 'bullets' | 'checklist' | 'document';
export const NOTE_FORMATS: readonly { key: NoteFormat; label: string; short: string }[] = [
  { key: 'bullets', label: 'Bullet points', short: 'Bullets' },
  { key: 'checklist', label: 'Checklist', short: 'Checklist' },
  { key: 'document', label: 'Document', short: 'Document' },
];

/* Words that end in a full stop without ending a sentence ("Sc. 12", "Dr. Rao", "e.g. silk"). */
const NOT_AN_END = new Set(['sc', 'dr', 'mr', 'mrs', 'ms', 'st', 'no', 'vs', 'etc', 'e.g', 'i.e', 'approx', 'pp', 'ch', 'vol', 'fig']);

/**
 * The note's items: each line it has; a line holding more than one sentence
 * is split into its sentences. A sentence ends at ".", "!" or "?" followed by
 * a space and a capital or a digit, unless the word before the stop is one of
 * the abbreviations above or a single letter (an initial). List marks the
 * person typed ("-", "*", "•", "1.") are taken off, never doubled.
 */
export function noteItems(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/^\s*\[[ xX]\]\s+/, '').trim();
    if (line === '') continue;
    let start = 0;
    const re = /[.!?](?=\s+[A-Z0-9])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const before = line.slice(start, m.index);
      const word = (before.split(/\s+/).pop() ?? '').toLowerCase().replace(/^[("']+/, '');
      if (NOT_AN_END.has(word) || /^[a-z]$/i.test(word)) continue;
      const sentence = line.slice(start, m.index + 1).trim();
      if (sentence !== '') out.push(sentence);
      start = m.index + 1;
    }
    const rest = line.slice(start).trim();
    if (rest !== '') out.push(rest);
  }
  return out;
}

/** The title a note shows: the one it was given, else its first line, at most 60 characters. */
export function noteTitle(title: string | null, body: string): string {
  const own = title?.trim() ?? '';
  if (own !== '') return own;
  const first = body.split(/\r?\n/).map((l) => l.trim()).find((l) => l !== '') ?? '';
  if (first === '') return 'Untitled note';
  return first.length > 60 ? `${first.slice(0, 59).trimEnd()}…` : first;
}

/** A block of the formatted note, for the page to draw: never HTML, so nothing typed can become markup. */
export type NoteBlock =
  | { kind: 'title'; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'checks'; items: string[] };

/** The note in its chosen form. */
export function formatNote(format: NoteFormat, title: string | null, body: string): NoteBlock[] {
  if (format === 'bullets') {
    const items = noteItems(body);
    return items.length === 0 ? [] : [{ kind: 'list', items }];
  }
  if (format === 'checklist') {
    const items = noteItems(body);
    return items.length === 0 ? [] : [{ kind: 'checks', items }];
  }
  // A document: the title, then the note's paragraphs as written, a run of list lines kept as a list.
  const blocks: NoteBlock[] = [{ kind: 'title', text: noteTitle(title, body) }];
  const lines = body.split(/\r?\n/);
  // The first line became the title when no title was given: it is not repeated below it.
  if ((title?.trim() ?? '') === '') {
    const i = lines.findIndex((l) => l.trim() !== '');
    if (i >= 0) lines.splice(i, 1);
  }
  let para: string[] = [];
  let list: string[] = [];
  const flush = (): void => {
    if (para.length > 0) blocks.push({ kind: 'para', text: para.join(' ') });
    if (list.length > 0) blocks.push({ kind: 'list', items: list });
    para = [];
    list = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    const mark = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (line === '') { flush(); continue; }
    if (mark !== null) {
      if (para.length > 0) { blocks.push({ kind: 'para', text: para.join(' ') }); para = []; }
      list.push(mark[1] ?? '');
      continue;
    }
    if (list.length > 0) { blocks.push({ kind: 'list', items: list }); list = []; }
    para.push(line);
  }
  flush();
  return blocks;
}

/** The note as Markdown, for Copy and Download: the same blocks, written out. */
export function noteMarkdown(blocks: readonly NoteBlock[]): string {
  return blocks.map((b) => {
    if (b.kind === 'title') return `# ${b.text}`;
    if (b.kind === 'para') return b.text;
    if (b.kind === 'list') return b.items.map((i) => `- ${i}`).join('\n');
    return b.items.map((i) => `- [ ] ${i}`).join('\n');
  }).join('\n\n');
}

/** A download's file name from the note's title: letters, digits, spaces and dashes, spaces to underscores. */
export function noteFileName(title: string): string {
  const safe = title.replace(/[^\p{L}\p{N}\- ]+/gu, '').trim().replace(/\s+/g, '_');
  return `${safe === '' ? 'note' : safe.slice(0, 80)}.md`;
}
