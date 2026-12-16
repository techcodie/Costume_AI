'use client';

/**
 * An answer's words as sir's thread draws them (his `fmtAns`): a line starting "- " or "• " is a bullet, any other
 * line a paragraph, **bold** is bold, and a chapter code in square brackets ([DA-4]) is a button that opens that
 * chapter. A code the library does not hold stays as it was written, brackets and all, as in his.
 *
 * The words are never markup: React writes them as text, so an answer cannot draw anything but words and buttons.
 * Plain props, so any tab that shows an answer (the Law library's thread, Saved) draws it the same way.
 */
import { Fragment } from 'react';

/** His pattern for a chapter code in an answer: two capitals, a hyphen, then the rest of the code (DA-2d, OV-3b). */
const CODE = /\[([A-Z]{2}-[0-9A-Za-z-]+)\]/g;
const BOLD = /\*\*(.+?)\*\*/g;
const BULLET = /^[-•]\s+/;

type Block = { readonly kind: 'p'; readonly line: string } | { readonly kind: 'ul'; readonly items: readonly string[] };

/** His lines: blank lines dropped, runs of bullets gathered into one list. */
function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.trim();
    if (line === '') continue;
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, '');
      const last = out[out.length - 1];
      if (last !== undefined && last.kind === 'ul') out[out.length - 1] = { kind: 'ul', items: [...last.items, item] };
      else out.push({ kind: 'ul', items: [item] });
    } else {
      out.push({ kind: 'p', line });
    }
  }
  return out;
}

export interface AnswerTextProps {
  /** The answer as the API wrote it: plain text, "- " bullets, **bold**, [CODE] references. */
  readonly text: string;
  /** True for a code the library holds: only those become buttons. */
  readonly isChapter: (code: string) => boolean;
  /** Opens the chapter (useLawShell().openChapter). */
  readonly onChapter: (code: string) => void;
}

export function AnswerText({ text, isChapter, onChapter }: AnswerTextProps): React.ReactElement {
  /* The words of one run, with each known [CODE] as a button. Keys are offsets into words that never change. */
  const refs = (s: string, at: string): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    let last = 0;
    for (const m of s.matchAll(CODE)) {
      const code = m[1] ?? '';
      const start = m.index;
      if (!isChapter(code)) continue;
      if (start > last) out.push(<Fragment key={`${at}t${last}`}>{s.slice(last, start)}</Fragment>);
      out.push(<button key={`${at}c${start}`} type="button" className="fl-ref" data-chapter={code} onClick={() => onChapter(code)}>{code}</button>);
      last = start + m[0].length;
    }
    if (last < s.length) out.push(<Fragment key={`${at}t${last}`}>{s.slice(last)}</Fragment>);
    return out;
  };

  /* His order: **bold** first, then the codes, inside and outside the bold alike. */
  const inline = (s: string, at: string): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    let last = 0;
    for (const m of s.matchAll(BOLD)) {
      const start = m.index;
      if (start > last) out.push(...refs(s.slice(last, start), `${at}.${last}`));
      out.push(<b key={`${at}b${start}`}>{refs(m[1] ?? '', `${at}.${start}b`)}</b>);
      last = start + m[0].length;
    }
    if (last < s.length) out.push(...refs(s.slice(last), `${at}.${last}`));
    return out;
  };

  return (
    <>
      {blocksOf(text).map((b, i) => (b.kind === 'p'
        ? <p key={`p${i}`}>{inline(b.line, `p${i}`)}</p>
        : <ul key={`u${i}`}>{b.items.map((item, j) => <li key={`u${i}.${j}`}>{inline(item, `u${i}.${j}`)}</li>)}</ul>))}
    </>
  );
}
