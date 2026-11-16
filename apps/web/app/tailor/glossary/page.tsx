/**
 * The desk's GLOSSARY, from its top bar (Update 3, Prompt 4b): read-only, the
 * same `TERMS` the Students glossary shows (lib/glossary.ts) — the screenplay
 * and breakdown vocabulary a production's requests are written in. Nothing in
 * it is the workshop's or any production's data.
 */
import type { Metadata } from 'next';

import { TailorShell } from '../../../components/TailorShell';
import { TERMS } from '../../../lib/glossary';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Glossary — Tailor Desk' };

export default function DeskGlossaryPage(): React.ReactElement {
  return (
    <TailorShell tab="glossary" item="Glossary">
      {() => (
        <section className="panel" data-testid="desk-glossary">
          <div className="panel__eyebrow">REFERENCE</div>
          <p className="panel__detail">
            The words a production&rsquo;s requests use — scene headings, cues, eighths, scene numbers — as this
            product defines them.
          </p>
          <dl className="students-glossary-list" data-testid="desk-glossary-terms">
            {TERMS.map((term) => (
              <div key={term.key} className="students-glossary-term" data-term={term.key}>
                <dt>{term.word}</dt>
                <dd>{term.definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </TailorShell>
  );
}
