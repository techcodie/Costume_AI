'use client';

/**
 * An answer's text as sir's page draws it (`fmtAns`): paragraphs and lists, **bold**, and each [CODE] the library
 * holds as a small button that opens that chapter in the reader. Anything else is drawn as written. For the Law
 * library's thread, and for any tab that shows a kept answer.
 *
 * The blocks, spans and pieces are keyed by their place: they are the answer's own fixed text, drawn in its order,
 * never reordered or edited, and the same words can recur in one answer, so nothing else names them.
 */
import { useMemo } from 'react';

import { answerBlocks, type AnswerLine } from '../../lib/fashion-law/answer-text';
import { useLawShell } from './FashionLawApp';
import { useLawLibrary } from './LawProvider';

function Line({ line, open }: { line: AnswerLine; open: (code: string) => void }): React.ReactElement {
  return (
    <>
      {line.map((span, i) => {
        const pieces = span.pieces.map((p, j) => (p.t === 'ref'
          ? <button key={j} type="button" className="fl-ref" data-testid="fl-ref" data-code={p.code} onClick={() => open(p.code)}>{p.code}</button>
          : <span key={j}>{p.x}</span>));
        return span.bold ? <b key={i}>{pieces}</b> : <span key={i}>{pieces}</span>;
      })}
    </>
  );
}

export function AnswerText({ text }: { text: string }): React.ReactElement {
  const library = useLawLibrary();
  const { openChapter } = useLawShell();
  const blocks = useMemo(() => {
    const known = (code: string): boolean => library.status === 'ready' && library.value.chapter(code) !== undefined;
    return answerBlocks(text, known);
  }, [text, library]);
  return (
    <>
      {blocks.map((b, i) => (b.t === 'p'
        ? <p key={i}><Line line={b.line} open={openChapter} /></p>
        : <ul key={i}>{b.items.map((item, j) => <li key={j}><Line line={item} open={openChapter} /></li>)}</ul>))}
    </>
  );
}
