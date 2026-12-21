/**
 * ONE CHARACTER'S COSTUME PLOT — their scenes in order, their changes across
 * the film.
 *
 * ── WHAT THIS IS FOR, AND WHY IT COMES SECOND ──
 *
 * The master sheet is the document of record and this is what it gets split
 * into in practice: a supervisor works one actor at a time, and what they need
 * is the sequence of changes rather than the scene grid. So this is a DIFFERENT
 * VIEW OF THE SAME PAYLOAD — `/v1/scripts/:id/breakdown-export`, filtered — and
 * not a second assembly. Two assemblies would be two chances to describe the
 * same garment differently, and the two documents sit side by side in a binder.
 *
 * ── COSTUME CHANGES ARE THE ROWS HERE, SCENES ARE THE DETAIL ──
 *
 * On the master sheet a costume repeats down every scene it covers and the
 * garments print once. Here it inverts: the costume is the row, and the scenes
 * it covers are listed inside it. Same facts, and the shape a fitting is
 * planned from.
 *
 * ── AND SPANNING IS STILL ONLY EVER A QUESTION ──
 *
 * A costume crossing a story day shows up as the question §5 already renders,
 * carried through the payload from `continuityQuestions`. It is NOT recomputed
 * from the days on this page, and it is never phrased as a defect: the shape
 * that could earn an assertion occurs 0 of 22 times on the corpus and 0 of 10
 * on the real scripts.
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { numbersAnyScene, paperSceneText, sceneOriginLabel, utcDateTime } from '../../../../lib/format';
import { shownLocation } from '../../../../lib/heading-correction';
import { FactWithMark } from '../../../../components/CorrectedMark';
import { apiFetch, readSession, unreadable } from '../../../../lib/proxy';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../components/SamplePrintNote';
import {
  CostumeNote, HeadingFraction, ModelGarmentsNote, eighthsLabel, garmentParts, storyDayLabel,
  type BreakdownExport, type ExportCostume, type ExportScene,
} from '../../../../lib/breakdown-export';
import { PrintButtonClient } from '../../../measurements/specs/[id]/print/PrintButtonClient';
import { NoSessionPrint } from '../../../../components/StatePanels';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'CostumeAI — Character Costume Plot' };

interface DraftRow { id: string; filename: string | null }

async function load(wanted: string | undefined): Promise<{
  data: BreakdownExport | null; unreachable: boolean; noSession: boolean; noScript: boolean;
  /** orgs.source === 'demo' — the printed plots label themselves. Absent on every early return. */
  demoOrg?: boolean;
}> {
  const session = await readSession();
  if (session === null) {
    return { data: null, unreachable: false, noSession: true, noScript: false };
  }
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A 500 IS NOT AN EMPTY LIST — lib/proxy.ts `unreadable`.
    if (!listed.ok) {
      return { data: null, unreachable: unreadable(listed), noSession: false, noScript: false };
    }
    const chosen = listed.body.scripts?.find((d) => d.id === wanted)
      ?? listed.body.scripts?.[0];
    if (chosen === undefined) {
      return { data: null, unreachable: false, noSession: false, noScript: true };
    }
    const [result, org] = await Promise.all([
      apiFetch<BreakdownExport>(
        session, `/v1/scripts/${chosen.id}/breakdown-export?projectId=${session.projectId}`,
      ),
      // orgs.source (0077): the printed breakdown says when the whole org is sample data.
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (!result.ok) {
      return { data: null, unreachable: unreadable(result), noSession: false, noScript: false };
    }
    return { data: result.body, demoOrg: isDemoOrg(org), unreachable: false, noSession: false, noScript: false };
  } catch {
    return { data: null, unreachable: true, noSession: false, noScript: false };
  }
}

/** One costume, with every scene it covers. */
interface Plot {
  costume: ExportCostume;
  scenes: ExportScene[];
}

/**
 * A character's costumes in order, each with its scenes.
 *
 * Built by walking the scenes once and grouping, rather than by asking the
 * costume for its scenes — the payload attaches costumes TO scenes, so this is
 * a regroup of facts already resolved against this parse. Asking the other way
 * round would mean resolving span references a second time, and a reference
 * that resolves differently in two places is how a span silently shortens.
 */
function plotsFor(data: BreakdownExport, character: string): Plot[] {
  const byKey = new Map<string, Plot>();
  for (const scene of data.scenes) {
    for (const costume of scene.costumes) {
      if (costume.character !== character) continue;
      const at = byKey.get(costume.key);
      if (at === undefined) byKey.set(costume.key, { costume, scenes: [scene] });
      else at.scenes.push(scene);
    }
  }
  return [...byKey.values()].sort((a, b) => a.costume.ordinal - b.costume.ordinal);
}

/** Every character with at least one costume, in order of first appearance. */
function castOf(data: BreakdownExport): string[] {
  const seen: string[] = [];
  for (const scene of data.scenes) {
    for (const costume of scene.costumes) {
      if (!seen.includes(costume.character)) seen.push(costume.character);
    }
  }
  return seen;
}

export default async function CharacterPlotPrint(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const who = typeof params['character'] === 'string' ? params['character'] : undefined;
  const { data, demoOrg = false, unreachable, noSession, noScript } = await load(wanted);

  if (noSession) return <NoSessionPrint what="this character’s costume plot" />;
  if (unreachable) {
    return (
      <main className="print-sheet">
        <p data-testid="bd-unreachable">
          The breakdown could not be read, so nothing is printed. An empty sheet and a failed
          request look identical on paper.
        </p>
      </main>
    );
  }
  if (noScript || data === null) {
    return (
      <main className="print-sheet">
        <p data-testid="bd-no-script">
          No script has been uploaded yet. <Link className="link" href="/scene">Scene Studio</Link>.
        </p>
      </main>
    );
  }

  const cast = castOf(data);

  /*
   * NO CHARACTER NAMED: an index, not a guess. Picking the first would print a
   * document headed with somebody's name that the reader did not ask for, and
   * on paper there is no back button.
   */
  if (who === undefined) {
    return (
      <main className="print-sheet bd">
        <nav className="no-print bd__back">
          <Link className="link" href="/costume">← Costume workspace</Link>
          {' · '}
          <Link className="link" href="/breakdown/print">Master sheet</Link>
        </nav>
        <header className="print-sheet__header">
          <div className="print-sheet__org">{data.projectTitle}</div>
          <SamplePrintNote demo={demoOrg} />
          <h1 className="print-sheet__title">Character Costume Plots</h1>
          <p className="bd__brief">
            One sheet per character. {cast.length} character
            {cast.length === 1 ? '' : 's'} have costumes derived.
          </p>
        </header>
        <ul className="bd__index" data-testid="bd-character-index">
          {cast.map((name) => (
            <li key={name}>
              <Link className="link" href={`/breakdown/print/character?character=${encodeURIComponent(name)}`}>
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const plots = plotsFor(data, who);
  const timed = data.headingsTimed;

  return (
    <main className="print-sheet bd">
      {/* A PRINT SHEET RENDERS NO SIDEBAR — navigation chrome would print. So
          the way back is here, in the no-print toolbar, rather than absent:
          a nav item that leads somewhere with no exit is a dead end. */}
      <nav className="no-print bd__back">
        <Link className="link" href="/costume">← Costume workspace</Link>
        {' · '}
        <Link className="link" href="/breakdown/print">Master sheet</Link>
        {' · '}
        <Link className="link" href="/breakdown/print/character">Per-character sheets</Link>
      </nav>
      <PrintButtonClient />

      <header className="print-sheet__header">
        <div className="print-sheet__org">{data.projectTitle}</div>
        <SamplePrintNote demo={demoOrg} />
        <h1 className="print-sheet__title" data-testid="bd-character-name">{who}</h1>
        <dl className="print-sheet__meta">
          <dt>Costume changes</dt>
          <dd data-testid="bd-change-count">{plots.length}</dd>
          <dt>Scenes</dt>
          <dd>{plots.reduce((t, p) => t + p.scenes.length, 0)}</dd>
          {/*
            THE SAME OBLIGATION AS THE MASTER SHEET. §8(c) is about a story day
            appearing anywhere, and days appear below. A per-character sheet is
            not exempt because it is smaller.
          */}
          <dt>Story days</dt>
          <dd data-testid="bd-story-days">
            {data.storyDayCount === null
              ? 'none — the script never stated a time'
              : `${data.storyDayCount}`}
            <HeadingFraction timed={timed} />
          </dd>
          <dt>Generated</dt>
          <dd>{utcDateTime(data.generatedAt)}</dd>
        </dl>

        <section className="bd__legend" data-testid="bd-legend">
          <span><span className="bd__attr bd__attr--script">navy<span className="bd__attr-from">(script)</span></span> the writer stated it</span>
          <span><span className="bd__attr bd__attr--chosen">oxblood<span className="bd__attr-from">(chosen)</span></span> a designer decided it</span>
          <span><span className="bd__attr bd__attr--state">bloodied<span className="bd__attr-from">(state)</span></span> a second garment was built</span>
        </section>
      </header>

      {plots.length === 0 ? (
        <p className="bd__unset" data-testid="bd-no-plots">
          No costume has been derived for this character. That is not a claim that they wear
          nothing — it means no span was derived, or nobody has asked for an outfit.
        </p>
      ) : (
        <div className="table-scroll">
        <table className="bd__table" data-testid="bd-plot-table">
          <thead>
            <tr>
              <th scope="col">Change</th>
              <th scope="col">Scenes</th>
              <th scope="col">Story days</th>
              <th scope="col">Costume</th>
            </tr>
          </thead>
          <tbody>
            {plots.map((plot) => (
              <tr key={plot.costume.key} data-testid="bd-plot-row" data-costume={plot.costume.key}>
                <th scope="row" className="bd__scene">
                  {plot.costume.ordinal} of {plot.costume.ofTotal}
                  <span className="bd__from">our numbering</span>
                </th>
                <td className="bd__cast">
                  {plot.scenes.map((s) => (
                    <span key={s.key} className="bd__scene-ref" data-testid="bd-plot-scene">
                      {paperSceneText(s, numbersAnyScene(data.scenes), ' ')}
                      {/*
                        The same marker as the master sheet, from the same
                        helper. A provenance mark that appears on one printed
                        document and not the other teaches a reader that its
                        absence means something, on both.
                      */}
                      {sceneOriginLabel(s.key) !== null ? (
                        <span className="bd__from" data-testid="bd-plot-scene-origin">
                          ({sceneOriginLabel(s.key)})
                        </span>
                      ) : null}
                      {' '}
                      <span className="bd__from">
                        <FactWithMark shown={shownLocation(s)} empty="—" testId="bd-plot-location-corrected" /> · {eighthsLabel(s.eighths)}
                      </span>
                    </span>
                  ))}
                </td>
                <td className="bd__day">
                  {/*
                    A day is never bare here either. The same words as the master
                    sheet, from the same helper, so the two documents cannot
                    describe one day two ways.
                  */}
                  {(() => {
                    const days = plot.scenes
                      .map((s) => ({ scene: s, label: storyDayLabel(s.storyDay) }))
                      .filter((d) => d.label !== null);
                    if (days.length === 0) {
                      return <span className="bd__unset" data-testid="bd-no-day">no time signal</span>;
                    }
                    const seen = new Map<string, string>();
                    for (const d of days) {
                      if (d.label === null) continue;
                      seen.set(d.label.day, d.label.provenance);
                    }
                    return [...seen].map(([day, provenance]) => (
                      <span key={day} className="bd__day-line">
                        <span data-testid="bd-day">{day}</span>
                        <span
                          className={provenance === 'observed' ? 'bd__from' : 'bd__from bd__from--soft'}
                          data-testid="bd-day-provenance"
                        >
                          {provenance}
                        </span>
                      </span>
                    ));
                  })()}
                  {plot.costume.question !== null ? (
                    <span
                      className="bd__ask"
                      data-testid="bd-spans-day"
                      data-boundary={plot.costume.question.boundary}
                    >
                      worn from day {plot.costume.question.fromDay} to day
                      {' '}{plot.costume.question.toDay} — check
                      {plot.costume.question.boundary === 'exposed'
                        ? ', and the day boundary itself is unconfirmed'
                        : null}
                    </span>
                  ) : null}
                </td>
                <td className="bd__costume-cell">
                  {!plot.costume.described ? (
                    <span className="bd__unset" data-testid="bd-undescribed">no outfit recorded</span>
                  ) : (
                    <>
                    {/* The same mark as the master sheet's: these garments were named by a model. */}
                    <ModelGarmentsNote />
                    <ul className="bd__garments">
                      {plot.costume.garments.map((garment) => {
                        const parts = garmentParts(garment);
                        return (
                          <li key={garment.item} data-testid="bd-garment">
                            <span className="bd__item">{parts.item}</span>
                            {parts.attributes.map((a) => (
                              <span
                                key={`${a.from}-${a.kind}-${a.word}`}
                                className={a.from === 'script' ? 'bd__attr bd__attr--script' : 'bd__attr bd__attr--chosen'}
                                data-testid={a.from === 'script' ? 'bd-attr-script' : 'bd-attr-chosen'}
                                data-from={a.from}
                              >
                                {' '}{a.word}<span className="bd__attr-from">({a.from})</span>
                              </span>
                            ))}
                            {parts.states.map((state) => (
                              <span className="bd__attr bd__attr--state" key={state} data-testid="bd-attr-state">
                                {' '}{state}<span className="bd__attr-from">(state)</span>
                              </span>
                            ))}
                          </li>
                        );
                      })}
                    </ul>
                    </>
                  )}
                  {/* Written by the model that named the garments, so marked on the row the same way. */}
                  {plot.costume.note !== null ? <CostumeNote note={plot.costume.note} /> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}

      <footer className="print-sheet__footer">
        Costume AI · {data.filename ?? 'script'} · change numbers are ours, in document order,
        not the production&apos;s · scene boundaries read deterministically from the script,
        costume notes model-generated.
      </footer>
    </main>
  );
}
