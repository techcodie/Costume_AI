'use client';

/**
 * The glossary term a chapter was opened from, at the head of the reader (sir's `.term` box in `readerV`): the term
 * and what it means, so "Read more" lands on the chapter with the word that sent the reader there still in view.
 * A term that is not in his glossary draws nothing.
 */
import { LAW_GLOSSARY } from '../../lib/fashion-law/design-data';

export function ReaderTerm({ term }: { term: string }): React.ReactElement | null {
  const entry = LAW_GLOSSARY.find(([t]) => t === term);
  if (entry === undefined) return null;
  return (
    <div className="fl-term" data-testid="fl-reader-term" data-term={entry[0]}>
      <b>{entry[0]}</b>
      <p>{entry[1]}</p>
    </div>
  );
}
