'use client';

/**
 * His Glossary tab (#glossary, his `glossV`): his terms, found by a search and by their first letter, each with the
 * chapter that explains it.
 *
 *   Read more       opens the chapter in the reader, with the term and its meaning at the head (openChapter).
 *   Ask about this  opens the Law library with his question about the term in the box and the chapter tagged
 *                   (goTo('lib', an 'ask' hand-off), his `askterm`).
 *
 * The terms are his data (LAW_GLOSSARY), not page words; the search and the letter chosen are the page's.
 */
import { useState } from 'react';

import { LAW_CATEGORIES, LAW_GLOSSARY } from '../../lib/fashion-law/design-data';
import { W, useWordOf } from '../site/Words';
import { useLawShell } from './FashionLawApp';
import { useLibrary } from './LawProvider';
import { LawTabSection } from './LawTabSection';

/** His letters: the first letter of every term, each once, A to Z. */
const LETTERS = [...new Set(LAW_GLOSSARY.map(([term]) => term.charAt(0).toUpperCase()))].sort();

/** His question about a term, as it lands in the Law library's box. */
const termQuestion =(term: string): string => `What does "${term}" mean for a fashion brand, and why does it matter?`;

export function GlossaryTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="gloss" testId="fl-tab-glossary" active={active} needs="library" heading={
      <section className="fl-hero fl-sm">
        <p className="fl-eb"><W s="fashion-law.glossary">[Glossary]</W></p>
        <h1><W s="fashion-law.glossary">Copyright and design, in plain words.</W></h1>
        <p className="fl-lead">{LAW_GLOSSARY.length} <W s="fashion-law.glossary">terms. Open one to read the chapter behind it.</W></p>
      </section>
    }>
      <Glossary />
    </LawTabSection>
  );
}

function Glossary(): React.ReactElement {
  const word = useWordOf();
  const library = useLibrary();
  const shell = useLawShell();
  const [query, setQuery] = useState('');
  const [letter, setLetter] = useState('');
  const needle = query.trim().toLowerCase();
  // His filter: the letter chosen, and the search found in the term or its meaning.
  const terms = LAW_GLOSSARY.filter(([term, meaning]) => (letter === '' || term.charAt(0).toUpperCase() === letter)
    && (needle === '' || `${term} ${meaning}`.toLowerCase().includes(needle)));

  const ask = (term: string, code: string): void => {
    const chapter = library.chapter(code);
    if (chapter === undefined) return;
    shell.goTo('lib', { to: 'lib', kind: 'ask', book: chapter.book.id, tag: code, question: termQuestion(term) });
  };

  return (
    <>
      <div className="fl-gsr">
        <input id="fl-gq" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" data-testid="fl-glossary-search"
          placeholder={word('fashion-law.glossary', 'Search terms…')} aria-label={word('fashion-law.glossary', 'Search glossary')} />
      </div>
      <div className="fl-lets" data-testid="fl-glossary-letters">
        <button data-w-view type="button" className={letter === '' ? 'fl-on' : ''} aria-pressed={letter === ''} data-letter="" onClick={() => setLetter('')}>
          <W s="fashion-law.glossary">All</W>
        </button>
        {LETTERS.map((l) => (
          <button data-w-view key={l} type="button" className={letter === l ? 'fl-on' : ''} aria-pressed={letter === l} data-letter={l} onClick={() => setLetter(l)}>{l}</button>
        ))}
      </div>
      {terms.length === 0 ? <p className="fl-hint" data-testid="fl-glossary-none"><W s="fashion-law.glossary">No terms match.</W></p> : (
        <div className="fl-gls" data-testid="fl-glossary-terms">
          {terms.map(([term, meaning, code]) => {
            const chapter = library.chapter(code);
            const category = chapter === undefined ? undefined : LAW_CATEGORIES.find((c) => c.id === chapter.book.cat);
            return (
              <article key={term} className="fl-glc" data-testid="fl-term" data-term={term} data-chapter={code}>
                <h4>{term}</h4>
                <hr />
                {chapter === undefined ? null : (
                  <>
                    <p className="fl-gm"><b><W s="fashion-law.glossary.card">Related chapter</W></b> {code} · {chapter.title}</p>
                    <p className="fl-gm">
                      {category === undefined ? null : <span className="fl-ptag" style={{ '--fl-h': String(category.hue) } as React.CSSProperties}>{category.name}</span>}
                      <span>{chapter.book.name}</span>
                    </p>
                  </>
                )}
                <p className="fl-gd">{meaning}</p>
                {chapter === undefined ? null : (
                  <div className="fl-gb">
                    <button data-w-view type="button" className="fl-pill" data-testid="fl-term-read" onClick={() => shell.openChapter(code, term)}>
                      <W s="fashion-law.glossary.card">Read more</W>
                    </button>
                    <button type="button" className="fl-lk" data-testid="fl-term-ask" onClick={() => ask(term, code)}>
                      <W s="fashion-law.glossary.card">Ask about this</W>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
