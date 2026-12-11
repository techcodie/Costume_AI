/**
 * THE MASTER COSTUME BREAKDOWN — one row per scene, printable, for a binder.
 *
 * ── THE COLUMNS ARE MEASURED, NOT CONVENTIONAL ──
 *
 * An industry breakdown carries scene number, story day, INT/EXT, location,
 * time, action summary, cast, extras and costume notes. Which of those this
 * product can actually FILL was measured on both real scripts before this file
 * existed — `scripts/breakdown-fields.mts`, with the thresholds registered
 * before the first run. Three results decided the layout:
 *
 *   EXTRAS IS NOT A COLUMN. `background_count` is present on 97-99% of scenes
 *   and every one of the 194 values is 0. It would pass any fill-rate bar and
 *   carry nothing. A column of zeros does not read as "nobody asked" — it reads
 *   as "this film has no background artists", which is a false statement about
 *   a production somebody is staffing.
 *
 *   TIME IS NOT A COLUMN. 16% of one script's headings print one, 99% of the
 *   other's. A reserved Time column would stand empty five rows in six on a
 *   real production, so the time rides inside the location cell where the
 *   heading actually printed one.
 *
 *   ACTOR NAMES, SHOOTING DAYS AND FITTINGS have no source at all and are
 *   absent rather than blank. A blank header is a claim that the field exists
 *   and this scene lacks it.
 *
 *   OTHER DEPARTMENTS' CATEGORIES — props, vehicles, music and the rest — come
 *   from one source only: a person tagging them in Scene Studio. So a category
 *   gets a column when somebody tagged it somewhere in this script, and not
 *   otherwise. A Vehicles column blank on every row would tell a supervisor
 *   the film has no vehicles, when what it means is that nobody has tagged
 *   one. Every such column says `(tagged)` in its header, all of them, because
 *   a mark on some would teach a reader that the unmarked ones were detected.
 *
 * ── AND THE OBLIGATIONS THIS SURFACE DISCHARGES ──
 *
 * `docs/story-day.md` §8(c) said the heading-time fraction must appear wherever
 * a story day appears, "including exports" — and flagged its own claim as
 * VACUOUSLY TRUE, satisfied only because no export carried a story day. This is
 * the first export that does. The fraction is in the header, the provenance is
 * in every Day cell, and `breakdown-print.spec.ts` asserts both rather than
 * this comment claiming them.
 */
import type { Metadata } from 'next';
import Link from 'next/link';

import { sceneOriginLabel, utcDateTime } from '../../../lib/format';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../components/SamplePrintNote';
import {
  GarmentList, HeadingFraction, eighthsLabel, storyDayLabel,
  type BreakdownExport, type ExportCostume, type ExportElementGroup,
} from '../../../lib/breakdown-export';
import { PrintButtonClient } from '../../measurements/specs/[id]/print/PrintButtonClient';
import { NoSessionPrint } from '../../../components/StatePanels';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'CostumeAI — Master Costume Breakdown' };

interface DraftRow { id: string; filename: string | null }

async function load(wanted: string | undefined): Promise<{
  data: BreakdownExport | null;
  /** orgs.source === 'demo' — the printed sheet labels itself. Absent on every early return. */
  demoOrg?: boolean;
  unreachable: boolean;
  noSession: boolean;
  noScript: boolean;
}> {
  const session = await readSession();
  if (session === null) {
    return { data: null, unreachable: false, noSession: true, noScript: false };
  }
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A 500 IS NOT AN EMPTY LIST — lib/proxy.ts `unreadable`. On a printed
    // document the distinction matters more, not less: a sheet that prints
    // zero scenes because a request failed looks exactly like a sheet for a
    // script with no scenes, and one of them goes in a binder.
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

/** The costume cell: every garment, with who decided each attribute. */
function CostumeCell({ costumes }: { costumes: ExportCostume[] }): React.ReactElement {
  if (costumes.length === 0) {
    return <span className="bd__unset" data-testid="bd-no-costume">not described</span>;
  }
  return (
    <>
      {costumes.map((costume) => (
        <div className="bd__costume" key={costume.key} data-testid="bd-costume" data-costume={costume.key}>
          <div className="bd__costume-head">
            <span className="bd__character">{costume.character}</span>
            {/*
              A COSTUME SPANS SCENES, so its garments are printed ONCE — on the
              row where the span begins — and every later row refers back. The
              first version repeated all seventeen garments on all eight scenes
              of a span, which is not a long document, it is an unreadable one.

              The ordinal is OURS. A real breakdown's costume-change number is
              assigned by the designer and this product has no source for one;
              the caveat block says so, because a number on a sheet gets quoted
              to a department.
            */}
            <span className="bd__ordinal" data-testid="bd-ordinal">
              costume {costume.ordinal} of {costume.ofTotal}
            </span>
            {costume.question !== null ? (
              // A QUESTION, NEVER A FINDING. §5 measured the one shape that
              // could earn an assertion at 0 of 22 on the corpus and 0 of 10
              // on the real scripts. A coat worn three days running is
              // routinely correct; this says where to look, and says it in
              // words a reader can weigh rather than as a warning triangle.
              //
              // `exposed` is a SECOND uncertainty, not a louder version of the
              // first: the day boundary itself is unsettled, so a reader asked
              // "did they change?" is being asked about a day that may not
              // exist. Collapsing the two states would ask a question resting
              // on a maybe without saying so.
              <span className="bd__ask" data-testid="bd-spans-day" data-boundary={costume.question.boundary}>
                worn from day {costume.question.fromDay} to day {costume.question.toDay} — check
                {costume.question.boundary === 'exposed'
                  ? ', and the day boundary itself is unconfirmed'
                  : null}
              </span>
            ) : null}
          </div>
          {!costume.isFirstScene ? (
            <span className="bd__continues" data-testid="bd-continues">
              {/* MARKED, like the Scene cell on this same row. A spec script
                  has no scene numbers, so this reference is our own count —
                  and an unmarked "scene 12" is a number a supervisor quotes
                  to an AD who has never numbered this script. */}
              continues from scene {costume.firstSceneIdentifier}
              {costume.firstSceneFrom === 'position' ? (
                <span className="bd__from" data-testid="bd-continues-position">(our count)</span>
              ) : null}
            </span>
          ) : !costume.described ? (
            // NOT the same as an empty outfit. Nobody has asked for this
            // costume, and a blank cell would read as "wears nothing".
            <span className="bd__unset" data-testid="bd-undescribed">no outfit recorded</span>
          ) : (
            <GarmentList garments={costume.garments} />
          )}
        </div>
      ))}
    </>
  );
}

/** `Props`, `Props and Music`, `Props, Music and Vehicles`. */
function listOf(words: string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`;
}

/**
 * ONE TAGGED CATEGORY'S CELL ON ONE ROW.
 *
 * A dash where this scene has none of it: the column exists because somebody
 * tagged the category elsewhere, so the blank here means "not tagged in this
 * scene" — the caveat at the top says so in words.
 */
function ElementCell(
  { category, groups }: { category: string; groups: ExportElementGroup[] },
): React.ReactElement {
  const items = groups.find((g) => g.category === category)?.items ?? [];
  return (
    <td className="bd__elements" data-testid="bd-elements" data-category={category}>
      {items.length === 0 ? (
        <span className="bd__unset">—</span>
      ) : (
        <ul className="bd__garments">
          {/* Keyed on the log entry that applied it, never on its text. */}
          {items.map((item) => (
            <li key={item.seq} data-testid="bd-element" data-seq={item.seq}>{item.text}</li>
          ))}
        </ul>
      )}
    </td>
  );
}

export default async function MasterBreakdownPrint(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { data, demoOrg = false, unreachable, noSession, noScript } = await load(wanted);

  if (noSession) {
    return <NoSessionPrint what="the master breakdown" />;
  }
  if (unreachable) {
    return (
      <main className="print-sheet">
        <p data-testid="bd-unreachable">
          The breakdown could not be read, so nothing is printed. An empty sheet and a
          failed request look identical on paper, and only one of them should go in a
          binder.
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

  const timed = data.headingsTimed;
  const anyStoryDay = data.scenes.some((s) => s.storyDay !== null);
  const tagged = data.elementCategories;
  /** A category's label when somebody tagged it in this script, else null. */
  const taggedLabel = (key: string): string | null => tagged.find((c) => c.key === key)?.label ?? null;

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
        <h1 className="print-sheet__title">Master Costume Breakdown</h1>

        <dl className="print-sheet__meta">
          <dt>Scenes</dt>
          <dd data-testid="bd-scene-count">{data.scenes.length}</dd>

          {/*
            THE STORY-DAY COUNT NEVER APPEARS WITHOUT THE FRACTION.
            docs/story-day.md §8(c). "7 story days" teaches a designer nothing.
            "7 story days · 83 of 84 headings carried a time" teaches them
            whether to believe it, and "1 story day · 6 of 112" teaches them not
            to. The two are rendered in one cell so no layout change can
            separate them.
          */}
          <dt>Story days</dt>
          <dd data-testid="bd-story-days">
            {data.storyDayCount === null
              ? 'none — the script never stated a time'
              : `${data.storyDayCount}`}
            <HeadingFraction timed={timed} />
          </dd>

          <dt>Page count basis</dt>
          <dd>
            {data.allEighthsMeasured
              ? 'eighths measured from the document'
              : 'eighths ESTIMATED from line counts on at least one scene'}
          </dd>

          <dt>Generated</dt>
          <dd>{utcDateTime(data.generatedAt)}</dd>
        </dl>

        {/*
          WHAT THIS SHEET DOES NOT KNOW, stated at the top rather than left to
          be inferred from blanks. A gap a reader discovers by noticing an empty
          column is a gap they have already half-believed was an answer.
        */}
        <section className="bd__caveats" data-testid="bd-caveats">
          <h2 className="bd__caveats-title">What this sheet does not carry</h2>
          <ul>
            <li>
              <strong>No actor names, shooting days, fittings or budgets.</strong> Nothing in
              this product holds them; they are absent rather than blank.
            </li>
            <li>
              <strong>No extras count.</strong> The field exists and every value recorded is
              zero, so printing it would assert this production has no background artists.
              {taggedLabel('extras') !== null
                ? ` The ${taggedLabel('extras') ?? ''} (tagged) column lists what people tagged; it is not a head count.`
                : null}
            </li>
            <li>
              <strong>Cast is read from character cues.</strong> A character who appears
              without speaking is not detected, so a scene showing no cast is a scene with no
              dialogue, not necessarily an empty one.
              {taggedLabel('cast') !== null
                ? ` The ${taggedLabel('cast') ?? ''} (tagged) column lists who people added by hand.`
                : null}
            </li>
            <li>
              <strong>Costume numbers are ours, not the production&apos;s.</strong> They count
              a character&apos;s costume changes in document order. No costume-change number
              from a designer has been recorded, so do not quote these to a department.
            </li>
            {/*
              WHO PUT THE ELEMENTS THERE, in words, at the top. The `(tagged)`
              in each header says it per column; this says what a dash in one
              means, which a header cannot.
            */}
            {tagged.length > 0 ? (
              <li data-testid="bd-elements-note">
                <strong>Breakdown elements are tagged by people, not detected.</strong>{' '}
                The {listOf(tagged.map((c) => c.label))} column{tagged.length === 1 ? '' : 's'}{' '}
                hold{tagged.length === 1 ? 's' : ''} what somebody on this production highlighted in
                the script and gave a category in Scene Studio. A dash means nobody tagged one in
                that scene, not that the scene has none, and a category nobody has tagged has no
                column at all.
              </li>
            ) : (
              <li data-testid="bd-elements-none">
                <strong>No breakdown elements have been tagged.</strong> Props, vehicles, music and
                the other categories are tagged by people in Scene Studio — nothing detects them —
                so this sheet has no column for any of them yet.
              </li>
            )}
            {data.scenesNotAnalysed > 0 ? (
              <li data-testid="bd-not-analysed">
                <strong>{data.scenesNotAnalysed} of {data.scenes.length} scenes have not been
                analysed.</strong> Their costume notes are absent because nobody asked, not
                because there is nothing to say.
              </li>
            ) : null}
            {data.unresolvableSpanKeys > 0 ? (
              <li data-testid="bd-stale-spans">
                <strong>{data.unresolvableSpanKeys} costume span reference(s) no longer
                resolve</strong> against this parse, so the costume column is understated by
                that much.
              </li>
            ) : null}
          </ul>
        </section>

        {/*
          The legend is a convenience, NOT the mechanism. Every mark below also
          spells its source out in words on the row itself, because a reader
          holding page 7 of a photocopy has not got this page.
        */}
        <section className="bd__legend" data-testid="bd-legend">
          <span><span className="bd__attr bd__attr--script">navy<span className="bd__attr-from">(script)</span></span> the writer stated it</span>
          <span><span className="bd__attr bd__attr--chosen">oxblood<span className="bd__attr-from">(chosen)</span></span> a designer decided it</span>
          <span><span className="bd__attr bd__attr--state">bloodied<span className="bd__attr-from">(state)</span></span> a second garment was built</span>
          {anyStoryDay ? <span><em>assumed</em> — nothing observed this day&apos;s start</span> : null}
        </section>
      </header>

      {/* Scrolls on a narrow screen, prints in full — the print block in
          globals.css turns the overflow off, because a scroller clips on
          paper and this document only matters on paper. */}
      <div className="table-scroll">
      <table className="bd__table" data-testid="bd-table">
        <thead>
          <tr>
            <th scope="col">Scene</th>
            <th scope="col">I/E</th>
            <th scope="col">Location</th>
            <th scope="col">Story day</th>
            <th scope="col">Pages</th>
            <th scope="col">Cast</th>
            {tagged.map((c) => (
              <th scope="col" key={c.key} data-testid="bd-element-col" data-category={c.key}>
                {c.label}
                <span className="bd__from">(tagged)</span>
              </th>
            ))}
            <th scope="col">Costume</th>
          </tr>
        </thead>
        <tbody>
          {data.scenes.map((scene) => {
            const day = storyDayLabel(scene.storyDay);
            return (
              <tr key={scene.key} data-testid="bd-row" data-scene={scene.key}>
                <th scope="row" className="bd__scene">
                  {scene.identifier}
                  {/*
                    A SPEC SCRIPT PRINTS NO NUMBERS, and the row still has to be
                    addressable. Saying which it is stops a reader quoting "12"
                    to an AD who has never numbered this script.
                  */}
                  {scene.identifierFrom === 'position' ? (
                    <span className="bd__from" data-testid="bd-identifier-position">(position)</span>
                  ) : null}
                  {/*
                    WHERE THIS ROW CAME FROM, on the sheet that gets acted on.

                    The contact sheet marks a hand-added scene three ways — a
                    badge, a dashed border, "not in the script" where its length
                    would be. This sheet marked it in none, so a scene somebody
                    typed in printed identically to one the parser read out of
                    the document, and the only tell was empty columns.

                    That is this file's own `(position)` rule applied to a
                    second fact: a marker is worth having because it is
                    exhaustive, and a sheet that marks the provenance of the
                    NUMBER while silently dropping the provenance of the ROW
                    teaches a reader that unmarked means "from the script".

                    Parsed scenes stay unmarked — they are the overwhelming
                    majority and marking them would drown the exceptions.
                  */}
                  {sceneOriginLabel(scene.key) !== null ? (
                    <span className="bd__from" data-testid="bd-scene-origin">
                      ({sceneOriginLabel(scene.key)})
                    </span>
                  ) : null}
                  {scene.omitted ? <span className="bd__from">OMITTED</span> : null}
                  {/* On screen only: one scene's costumes, vendors and estimates,
                      on a sheet of their own. */}
                  <Link
                    className="no-print bd__sheet-link"
                    href={`/breakdown/print/scene?script=${data.scriptId}&scene=${encodeURIComponent(scene.key)}`}
                    data-testid="bd-scene-sheet-link"
                  >scene sheet</Link>
                </th>
                <td>{scene.intExt ?? <span className="bd__unset">—</span>}</td>
                <td className="bd__location">
                  {scene.location ?? <span className="bd__unset">—</span>}
                  {scene.timeOfDayRaw !== null ? (
                    <span className="bd__time" data-testid="bd-time">
                      {scene.timeOfDayRaw}
                      {scene.timeOfDayInherited ? (
                        <span className="bd__from">(carried forward)</span>
                      ) : null}
                    </span>
                  ) : null}
                </td>
                <td className="bd__day">
                  {day === null ? (
                    <span className="bd__unset" data-testid="bd-no-day">no time signal</span>
                  ) : (
                    <>
                      <span data-testid="bd-day">{day.day}</span>
                      {/*
                        NEVER a bare day number. §8(b): the moment "Day 3"
                        appears with nothing beside it, a costume department
                        plans against a guess.
                      */}
                      <span
                        className={scene.storyDay?.provenance === 'observed'
                          ? 'bd__from' : 'bd__from bd__from--soft'}
                        data-testid="bd-day-provenance"
                        data-provenance={scene.storyDay?.provenance}
                      >
                        {day.provenance}
                      </span>
                      {(scene.storyDay?.openTransitions ?? 0) > 0 ? (
                        <span className="bd__ask" data-testid="bd-open-transition">
                          night to night unexamined — may be more than one day
                        </span>
                      ) : null}
                    </>
                  )}
                </td>
                <td className="bd__pages">
                  {scene.printedPageStart ?? scene.pageStart}
                  {/*
                    An unlabelled "3" is indistinguishable from a printed page 3,
                    and a spec script prints none. Same failure as a bare scene
                    identifier, same fix: say which. The two disagreeing is
                    NORMAL on a revised script, so this labels rather than
                    reconciles.
                  */}
                  {scene.pageFrom === 'physical' ? (
                    <span className="bd__from" data-testid="bd-page-physical">(our count)</span>
                  ) : null}
                  <span className="bd__from">{eighthsLabel(scene.eighths)}</span>
                </td>
                <td className="bd__cast">
                  {scene.cast.length === 0 ? (
                    <span className="bd__unset" data-testid="bd-no-cast">no speaking cast</span>
                  ) : (
                    scene.cast.map((c) => c.name).join(', ')
                  )}
                </td>
                {tagged.map((c) => (
                  <ElementCell key={c.key} category={c.key} groups={scene.elements} />
                ))}
                <td className="bd__costume-cell">
                  <CostumeCell costumes={scene.costumes} />
                  {scene.brief !== null ? (
                    <p className="bd__brief" data-testid="bd-brief">{scene.brief}</p>
                  ) : !scene.analysed ? (
                    <p className="bd__unset" data-testid="bd-unanalysed">not analysed</p>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>

      <footer className="print-sheet__footer">
        Costume AI · {data.filename ?? 'script'} · parser {data.parserVersion ?? 'unknown'} ·
        {' '}scene boundaries and cast are read deterministically from the script;
        costume notes and briefs are model-generated and marked as such
        {tagged.length > 0 ? '; breakdown elements are tagged by people' : ''}.
      </footer>
    </main>
  );
}
