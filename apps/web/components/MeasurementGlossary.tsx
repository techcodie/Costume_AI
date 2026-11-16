/**
 * WHERE EACH MEASUREMENT IS TAKEN — the vocabulary, read back.
 *
 * ── WHY THIS IS THE CHEAPEST REAL THING IN THE PROTOTYPE ──
 *
 * `pom_definitions` already carries a NAME, a CODE and a DESCRIPTION for every
 * point of measure, seeded per organisation, grouped by category and tagged
 * with a body region. `GET /v1/pom-definitions` already returns all of it,
 * sorted. Nothing anywhere read it back, which is this project's standing bias
 * written down in docs/reachability.md: "we are better at recording than at
 * showing".
 *
 * And the cost of not showing it is specific rather than theoretical. A
 * designer and a tailor who disagree about where "waist" is taken do not
 * discover it in a conversation; they discover it in a garment that has to be
 * remade. The glossary is the cheapest possible fix for that, because it is a
 * read of a table somebody already filled in.
 *
 * ── WHAT IT WILL NOT DO ──
 *
 * It does not invent a description for an entry that has none. A point of
 * measure somebody added without one says so, because "no description" and a
 * plausible sentence nobody wrote are different facts and only one of them is
 * safe to hand a tailor.
 *
 * It renders no count of its own beyond what it can show. The prototype's
 * Tailor Network carries "Catalogue · Past Work 28 pieces" and similar
 * invented tallies; the number here is the number of rows on screen.
 */
'use client';

import { Why } from './Why';
import { useCallback, useEffect, useState } from 'react';

type Phase = 'loading' | 'ready' | 'failed';

interface Pom {
  id: string;
  name: string;
  code: string;
  description: string | null;
  categoryName: string | null;
  bodyRegion: string | null;
}

export function MeasurementGlossary(): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [poms, setPoms] = useState<Pom[]>([]);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const response = await fetch('/api/pom-definitions');
      /* A 500 IS NOT AN EMPTY VOCABULARY. */
      if (!response.ok) { setPhase('failed'); return; }
      const body = await response.json() as { poms?: Pom[] };
      setPoms(body.poms ?? []);
      setPhase('ready');
    } catch {
      setPhase('failed');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  /* Grouped the way the endpoint already sorts — category, then name — so the
     order on screen is the order the server chose rather than a second
     opinion computed here. */
  const groups: { name: string; items: Pom[] }[] = [];
  for (const pom of poms) {
    const name = pom.categoryName ?? 'Uncategorised';
    const last = groups[groups.length - 1];
    if (last !== undefined && last.name === name) last.items.push(pom);
    else groups.push({ name, items: [pom] });
  }

  const described = poms.filter((p) => p.description !== null && p.description !== '').length;

  return (
    <section className="glossary" data-testid="measurement-glossary">
      <header className="glossary__head">
        <h2 className="glossary__title">Where each measurement is taken</h2>
        <p className="glossary__why">
          The points of measure this production uses, as somebody defined them.
        </p>
        <Why>
          A designer and a tailor who disagree about where a measurement is taken find out in a
          garment that has to be remade.
        </Why>
      </header>

      {phase === 'loading' ? (
        <p className="glossary__note" data-testid="glossary-loading">Reading the library…</p>
      ) : null}

      {phase === 'failed' ? (
        <div className="glossary__failed" data-testid="glossary-failed">
          <b>The library could not be read.</b>{' '}
          This is a failed request, not a production with no points of measure defined.
          <button
            type="button" className="button button--sm button--ghost"
            data-testid="glossary-retry" onClick={() => { void load(); }}
          >
            Try again
          </button>
        </div>
      ) : null}

      {phase === 'ready' && poms.length === 0 ? (
        <p className="glossary__note" data-testid="glossary-empty">
          No points of measure are defined yet. They are created on a specification, and
          each one added there appears here with whatever description it was given.
        </p>
      ) : null}

      {phase === 'ready' && poms.length > 0 ? (
        <>
          {groups.map((group) => (
            <div key={group.name} className="glossary__group" data-testid="glossary-group">
              <div className="glossary__group-label">{group.name}</div>
              <dl className="glossary__list">
                {group.items.map((pom) => (
                  <div key={pom.id} className="glossary__entry" data-testid="glossary-entry"
                    data-code={pom.code}>
                    <dt className="glossary__term">
                      {pom.name}
                      <span className="glossary__code">{pom.code}</span>
                      {pom.bodyRegion !== null ? (
                        <span className="glossary__region">{pom.bodyRegion}</span>
                      ) : null}
                    </dt>
                    <dd className="glossary__def">
                      {pom.description !== null && pom.description !== '' ? (
                        pom.description
                      ) : (
                        /* NOT A SENTENCE NOBODY WROTE. */
                        <span className="glossary__undescribed" data-testid="glossary-undescribed">
                          no description — whoever added this point did not say where it is taken
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
          <p className="glossary__note" data-testid="glossary-provenance">
            <b>{described}</b> of <b>{poms.length}</b> points of measure carry a description.
          </p>
          <Why>
            Every one is read from this production&rsquo;s own library; nothing here is a
            standard this tool supplies.
          </Why>
        </>
      ) : null}
    </section>
  );
}
