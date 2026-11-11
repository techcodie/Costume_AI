/**
 * A WORD OF JARGON, UNDERLINED AND EXPLAINED.
 *
 * Dotted underline; the definition appears on hover AND on keyboard focus, and
 * is the element's accessible description, so a screen reader hears what a
 * mouse user sees. The definition is `lib/glossary.ts`'s, by key — the same
 * words the Help panel and the Students glossary print.
 *
 * Renders its children unchanged if the key is unknown: a missing definition
 * must not turn into an empty tooltip that looks like a broken one.
 */
'use client';

import { useId } from 'react';

import { term } from '../lib/glossary';

export function Term({ k, children }: { k: string; children: React.ReactNode }): React.ReactElement {
  const id = useId();
  const t = term(k);
  if (t === undefined) return <>{children}</>;
  return (
    <span className="term" tabIndex={0} aria-describedby={id} data-term={t.key}>
      {children}
      <span className="term__tip" role="tooltip" id={id}>{t.definition}</span>
    </span>
  );
}
