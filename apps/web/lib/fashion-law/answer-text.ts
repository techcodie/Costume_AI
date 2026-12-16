/**
 * AN ANSWER'S TEXT, AS THE PAGE DRAWS IT (sir's `fmtAns`, 16 December 2026).
 *
 * An answer is plain text (lib/fashion-law/contract.ts AskAnswer.answer): its lines are paragraphs, a line starting
 * "- " or "• " is a bullet, and consecutive bullets are one list. Inside a line, **double stars** are bold, and a
 * chapter code in square brackets ([DA-4]) is a reference the reader opens — but only for a chapter the library
 * holds; any other bracketed code stays as it was written, as in his.
 *
 * Pure: the page renders the blocks (components/fashion-law/AnswerText.tsx); escaping is React's.
 */

export type AnswerPiece =
  | { readonly t: 'text'; readonly x: string }
  | { readonly t: 'ref'; readonly code: string };

/** A run of a line: bold or not, and its words and references. */
export interface AnswerSpan { readonly bold: boolean; readonly pieces: readonly AnswerPiece[] }

export type AnswerLine = readonly AnswerSpan[];

export type AnswerBlock =
  | { readonly t: 'p'; readonly line: AnswerLine }
  | { readonly t: 'ul'; readonly items: readonly AnswerLine[] };

const BULLET = /^[-•]\s+/;
const BOLD = /\*\*(.+?)\*\*/g;
/** His chapter-code pattern: two capitals, a hyphen, then letters, digits and hyphens (DA-2a, GI-s2, CA-2ffc). */
const REF = /\[([A-Z]{2}-[0-9A-Za-z-]+)\]/g;

function references(s: string, known: (code: string) => boolean): AnswerPiece[] {
  const out: AnswerPiece[] = [];
  let at = 0;
  for (const m of s.matchAll(REF)) {
    const code = m[1] ?? '';
    const start = m.index ?? 0;
    if (!known(code)) continue;
    if (start > at) out.push({ t: 'text', x: s.slice(at, start) });
    out.push({ t: 'ref', code });
    at = start + m[0].length;
  }
  if (at < s.length) out.push({ t: 'text', x: s.slice(at) });
  return out;
}

function inline(line: string, known: (code: string) => boolean): AnswerSpan[] {
  const spans: AnswerSpan[] = [];
  let at = 0;
  for (const m of line.matchAll(BOLD)) {
    const start = m.index ?? 0;
    if (start > at) spans.push({ bold: false, pieces: references(line.slice(at, start), known) });
    spans.push({ bold: true, pieces: references(m[1] ?? '', known) });
    at = start + m[0].length;
  }
  if (at < line.length) spans.push({ bold: false, pieces: references(line.slice(at), known) });
  return spans;
}

/** The answer's paragraphs and lists, in order. `known` says whether the library holds a chapter code. */
export function answerBlocks(text: string, known: (code: string) => boolean): AnswerBlock[] {
  const out: AnswerBlock[] = [];
  let list: AnswerLine[] | null = null;
  for (const raw of text.split(/\n+/)) {
    const l = raw.trim();
    if (l === '') continue;
    if (BULLET.test(l)) {
      if (list === null) {
        list = [];
        out.push({ t: 'ul', items: list });
      }
      list.push(inline(l.replace(BULLET, ''), known));
    } else {
      list = null;
      out.push({ t: 'p', line: inline(l, known) });
    }
  }
  return out;
}

/** Every chapter an answer's text refers to, each once, in the order first referred to. */
export function referencedCodes(text: string, known: (code: string) => boolean): string[] {
  const codes: string[] = [];
  for (const m of text.matchAll(REF)) {
    const code = m[1] ?? '';
    if (known(code) && !codes.includes(code)) codes.push(code);
  }
  return codes;
}
