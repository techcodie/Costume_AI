/**
 * THE SCENE COSTUME SHEET — one scene, on paper.
 *
 * The prototype's Scene Studio had two tabs this answers: `table` (character ×
 * garment × vendor × cost) and `report` (an exportable scene costume report).
 * Both are one surface here, printed like its two siblings, and it reads the
 * SAME breakdown export the master sheet prints — so a scene's sheet cannot
 * disagree with that scene's row on the master.
 *
 * ── WHAT THE PROTOTYPE HAD THAT THIS DOES NOT ──
 *
 * - A scene total ("Scene 12 — Total Estimate"). A costume is made once and
 *   worn across scenes, so a scene has no cost of its own. The server's
 *   per-scene ALLOCATION is printed instead, and named as one.
 * - Design / fabric / tailoring splits. The rate card prices a costume by
 *   tier; nothing in this product splits a costume's price further.
 * - "RFQ" and "Compare". There is no quote or comparison workflow behind them.
 * - An "AI Summary" heading the report. The scene's brief is printed only where
 *   an analysis wrote one, fenced and labelled as model-written.
 * - "Share with Producer". Nothing here sends anything anywhere.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';

import { OUR_COUNT_MARK, numbersAnyScene, paperSceneNumber, sceneOriginLabel, utcDateTime } from '../../../../lib/format';
import { apiFetch, readSession, unreadable } from '../../../../lib/proxy';
import { approx } from '../../../../lib/money';
import type { BudgetResponse } from '../../../../lib/api';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../components/StatePanels';
import { CorrectedMark, HeadingWithMark } from '../../../../components/CorrectedMark';
import { scriptTimeWords, shownHeading, shownTime } from '../../../../lib/heading-correction';
import {
  GarmentList, eighthsLabel, storyDayLabel,
  type BreakdownExport, type ExportCostume, type ExportScene,
} from '../../../../lib/breakdown-export';
import { PrintButtonClient } from '../../../measurements/specs/[id]/print/PrintButtonClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'CostumeAI — Scene Costume Sheet' };

interface DraftRow { id: string; filename: string | null }

/** One live assignment, as `GET /v1/scripts/:id/vendor-assignments` reports it. */
interface AssignmentRow {
  changeKey: string;
  vendorName: string;
  vendorRetired: boolean;
  role: string;
}

interface Loaded {
  noSession: boolean;
  unreachable: boolean;
  noScript: boolean;
  data: BreakdownExport | null;
  demoOrg: boolean;
  /** Null when the read FAILED — never an empty budget. */
  budget: BudgetResponse | null;
  /** Null when the read FAILED — never "nobody is assigned". */
  assignments: AssignmentRow[] | null;
}

const NOTHING: Loaded = {
  noSession: false, unreachable: false, noScript: false, data: null, demoOrg: false,
  budget: null, assignments: null,
};

async function load(wanted: string | undefined): Promise<Loaded> {
  const session = await readSession();
  if (session === null) return { ...NOTHING, noSession: true };
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A 500 IS NOT AN EMPTY LIST — lib/proxy.ts `unreadable`.
    if (!listed.ok) return { ...NOTHING, unreachable: unreadable(listed) };
    const chosen = listed.body.scripts?.find((d) => d.id === wanted) ?? listed.body.scripts?.[0];
    if (chosen === undefined) return { ...NOTHING, noScript: true };

    const [result, org, budget, vendors] = await Promise.all([
      apiFetch<BreakdownExport>(
        session, `/v1/scripts/${chosen.id}/breakdown-export?projectId=${session.projectId}`,
      ),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
      apiFetch<BudgetResponse>(session, `/v1/scripts/${chosen.id}/budget?projectId=${session.projectId}`),
      apiFetch<{ assignments: AssignmentRow[] }>(session, `/v1/scripts/${chosen.id}/vendor-assignments`),
    ]);
    if (!result.ok) return { ...NOTHING, unreachable: unreadable(result) };
    return {
      ...NOTHING,
      data: result.body,
      demoOrg: isDemoOrg(org),
      budget: budget.ok ? budget.body : null,
      assignments: vendors.ok ? vendors.body.assignments : null,
    };
  } catch {
    return { ...NOTHING, unreachable: true };
  }
}

/** The way back, in the no-print toolbar — a print sheet renders no sidebar. */
function Back({ scriptId }: { scriptId: string | null }): React.ReactElement {
  const master = scriptId === null ? '/breakdown/print' : `/breakdown/print?script=${scriptId}`;
  return (
    <nav className="no-print bd__back">
      <Link className="link" href={master} data-testid="scene-sheet-master">← Master sheet</Link>
      {' · '}
      <Link className="link" href="/costume">Costume workspace</Link>
    </nav>
  );
}

/**
 * The scene's identifier, with every mark the master sheet gives it.
 *
 * ONE function for every place the identifier appears, because a marker is
 * worth having only when it is exhaustive: printing `(position)` in the header
 * and leaving "first worn in scene 12" unmarked teaches a reader that unmarked
 * means the production's own number.
 */
function SceneIdentifier(
  { identifier, from, numbered }: {
    identifier: string;
    from: 'printed' | 'position';
    /** Does this breakdown print a number for any scene? (`paperSceneNumber`) */
    numbered: boolean;
  },
): React.ReactElement {
  const paper = paperSceneNumber({ identifier, identifierFrom: from }, numbered);
  return (
    <>
      {paper.text}
      {paper.mark !== null ? (
        <span className="bd__from" data-testid="scene-sheet-position">{paper.mark}</span>
      ) : null}
    </>
  );
}

/** Where the costume begins, or that it begins here. */
function FirstWorn({ costume, numbered }: { costume: ExportCostume; numbered: boolean }): React.ReactElement {
  if (costume.isFirstScene) {
    return <span className="bd__from" data-testid="scene-sheet-starts-here">starts in this scene</span>;
  }
  return (
    <span className="bd__continues" data-testid="scene-sheet-continues">
      first worn in scene{' '}
      <SceneIdentifier identifier={costume.firstSceneIdentifier} from={costume.firstSceneFrom} numbered={numbered} />
    </span>
  );
}

/** Who is making, supplying or altering this costume — or that nobody is. */
function VendorCell(
  { assignments }: { assignments: AssignmentRow[] | undefined | null },
): React.ReactElement {
  if (assignments === null) {
    return <span className="bd__unset" data-testid="scene-sheet-vendor-unread">could not be read</span>;
  }
  if (assignments === undefined || assignments.length === 0) {
    return <span className="bd__unset" data-testid="scene-sheet-no-vendor">none assigned</span>;
  }
  return (
    <ul className="bd__garments">
      {assignments.map((a) => (
        <li key={`${a.vendorName}-${a.role}`} data-testid="scene-sheet-vendor">
          {a.vendorName}
          <span className="bd__from">({a.role}{a.vendorRetired ? ', retired' : ''})</span>
        </li>
      ))}
    </ul>
  );
}

/** The costume's own estimate — for the WHOLE costume, never for this scene. */
function EstimateCell(
  { costume, budget }: { costume: ExportCostume; budget: BudgetResponse | null },
): React.ReactElement {
  if (budget === null || budget.budget.status !== 'ok') {
    return <span className="bd__unset">—</span>;
  }
  const { currency } = budget.budget;
  const estimate = budget.budget.costumes.find((c) => c.costumeId === costume.key);
  if (estimate === undefined) {
    const notCosted = budget.budget.notCosted.find((c) => c.costumeId === costume.key);
    return (
      <span className="bd__unset" data-testid="scene-sheet-not-costed">
        not costed{notCosted === undefined ? '' : ` — ${notCosted.reason.replace(/_/g, ' ')}`}
      </span>
    );
  }
  return (
    <span data-testid="scene-sheet-estimate">
      {approx(estimate.total, currency)}
      <span className="bd__from">
        whole costume · worn in {estimate.sceneCount} scene{estimate.sceneCount === 1 ? '' : 's'}
      </span>
    </span>
  );
}

/**
 * THE SCENE'S BREAKDOWN ELEMENTS — every one tagged by a person.
 *
 * Only the categories tagged in THIS scene are listed. An untagged scene says
 * that it is untagged in words, because "nothing tagged here" and "nothing
 * here" send a department to different places, and a sheet printed with no
 * elements section at all would let a reader assume the second.
 */
function SceneElements(
  { scene, labels }: { scene: ExportScene; labels: ReadonlyMap<string, string> },
): React.ReactElement {
  if (scene.elements.length === 0) {
    return (
      <p className="bd__unset" data-testid="scene-sheet-no-elements">
        No breakdown elements are tagged in this scene. Props, vehicles, music and the other
        categories are tagged by people in Scene Studio — nothing detects them — so an untagged
        scene has not been tagged, which is not the same as having none.
      </p>
    );
  }
  return (
    <section className="bd__caveats" data-testid="scene-sheet-elements">
      <h2 className="bd__caveats-title">Breakdown elements — tagged by people</h2>
      <dl className="print-sheet__meta">
        {scene.elements.map((group) => (
          <Fragment key={group.category}>
            <dt data-testid="scene-sheet-element-category" data-category={group.category}>
              {labels.get(group.category) ?? group.category}
            </dt>
            <dd>
              {group.items.map((item, i) => (
                <span key={item.seq} data-testid="scene-sheet-element" data-seq={item.seq}>
                  {i > 0 ? ', ' : ''}{item.text}
                </span>
              ))}
            </dd>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}

/** Every scene of the script, as links — the sheet opened without one chosen. */
function SceneIndex({ data }: { data: BreakdownExport }): React.ReactElement {
  return (
    <section className="panel" data-testid="scene-sheet-index">
      <div className="panel__eyebrow">CHOOSE A SCENE</div>
      <h2 className="panel__headline">Which scene&apos;s costumes?</h2>
      <ul className="bd__garments">
        {data.scenes.map((s) => (
          <li key={s.key}>
            <Link
              className="link"
              href={`/breakdown/print/scene?script=${data.scriptId}&scene=${encodeURIComponent(s.key)}`}
              data-testid="scene-sheet-index-link"
              data-scene={s.key}
            >
              <SceneIdentifier identifier={s.identifier} from={s.identifierFrom} numbered={numbersAnyScene(data.scenes)} /> · <HeadingWithMark scene={s} empty="" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Sheet(
  { data, scene, demoOrg, budget, assignments }: {
    data: BreakdownExport; scene: ExportScene; demoOrg: boolean;
    budget: BudgetResponse | null; assignments: AssignmentRow[] | null;
  },
): React.ReactElement {
  const day = storyDayLabel(scene.storyDay);
  const origin = sceneOriginLabel(scene.key);
  const heading = shownHeading(scene);
  const when = shownTime(scene);

  /*
   * A COSTUME'S VENDORS ARE FOUND THROUGH ITS CHANGE, by key. Assignments are
   * stored against where the costume change begins (0064); the export names
   * the costume by its span. The budget carries both for every costume, so
   * the join is two lookups by identity and never a position in a list.
   */
  const changeOf = new Map((budget?.costumes ?? []).map((c) => [c.id, c.changeKey]));
  const vendorsOf = (costume: ExportCostume): AssignmentRow[] | null | undefined => {
    if (assignments === null || budget === null) return null;
    const changeKey = changeOf.get(costume.key);
    return changeKey === undefined ? [] : assignments.filter((a) => a.changeKey === changeKey);
  };

  const estimate = budget !== null && budget.budget.status === 'ok' ? budget.budget : null;
  const allocation = estimate?.perScene.find((p) => p.sceneKey === scene.id);

  return (
    <main className="print-sheet bd">
      <Back scriptId={data.scriptId} />
      <PrintButtonClient />

      <header className="print-sheet__header">
        <div className="print-sheet__org">{data.projectTitle}</div>
        <SamplePrintNote demo={demoOrg} />
        <h1 className="print-sheet__title" data-testid="scene-sheet-title" data-scene={scene.key}>
          Scene Costume Sheet — scene{' '}
          <SceneIdentifier identifier={scene.identifier} from={scene.identifierFrom} numbered={numbersAnyScene(data.scenes)} />
        </h1>

        <dl className="print-sheet__meta">
          <dt>Scene</dt>
          <dd data-testid="scene-sheet-slug">
            {/* A person's correction prints as the heading, marked, with the script's own heading beside it. */}
            {heading.value}
            {heading.corrected ? <> <CorrectedMark script={heading.script} full testId="scene-sheet-slug-corrected" /></> : null}
            {origin !== null ? <span className="bd__from" data-testid="scene-sheet-origin">({origin})</span> : null}
            {scene.omitted ? <span className="bd__from">OMITTED</span> : null}
          </dd>

          {when.corrected ? (
            <>
              <dt>Time of day</dt>
              <dd>
                {when.value}
                {' '}<CorrectedMark script={scriptTimeWords(scene)} full testId="scene-sheet-time-corrected" />
              </dd>
            </>
          ) : scene.timeOfDayRaw !== null ? (
            <>
              <dt>Time of day</dt>
              <dd>
                {scene.timeOfDayRaw}
                {scene.timeOfDayInherited ? <span className="bd__from">(carried forward)</span> : null}
              </dd>
            </>
          ) : null}

          <dt>Story day</dt>
          <dd data-testid="scene-sheet-day">
            {day === null ? 'no time signal' : (
              <>
                {day.day}
                <span className="bd__from" data-provenance={scene.storyDay?.provenance}>{day.provenance}</span>
              </>
            )}
          </dd>

          <dt>Page</dt>
          <dd>
            {scene.printedPageStart ?? scene.pageStart}
            {scene.pageFrom === 'physical' ? <span className="bd__from">{OUR_COUNT_MARK}</span> : null}
            <span className="bd__from">
              {eighthsLabel(scene.eighths)}{scene.eighthsSource === 'estimated' ? ', estimated' : ''}
            </span>
          </dd>

          <dt>Cast</dt>
          <dd data-testid="scene-sheet-cast">
            {scene.cast.length === 0 ? 'no speaking cast' : scene.cast.map((c) => c.name).join(', ')}
          </dd>

          <dt>Script</dt>
          <dd>{data.filename ?? 'script'}</dd>

          <dt>Generated</dt>
          <dd>{utcDateTime(data.generatedAt)}</dd>
        </dl>

        <section className="bd__caveats" data-testid="scene-sheet-caveats">
          <h2 className="bd__caveats-title">What this sheet does not carry</h2>
          <ul>
            <li>
              <strong>No cost for this scene.</strong> A costume is made once and worn in every
              scene of its span, so each estimate below is the WHOLE costume&apos;s. Adding them
              up would count a costume once for every scene it appears in.
            </li>
            <li>
              <strong>No design, fabric or tailoring split.</strong> The rate card prices a costume
              by tier, and nothing here divides that further.
            </li>
            <li>
              <strong>Cast is read from character cues.</strong> A character who appears without
              speaking is not detected.
            </li>
            <li>
              <strong>Costume numbers are ours, not the production&apos;s.</strong> They count a
              character&apos;s costume changes in document order.
            </li>
            {budget === null ? (
              <li data-testid="scene-sheet-budget-unread">
                <strong>The estimate and the vendors could not be read.</strong> Their columns are
                blank because the request failed, not because there is nothing to show.
              </li>
            ) : budget.budget.status === 'cannot_estimate' ? (
              <li data-testid="scene-sheet-no-estimate">
                <strong>No estimate: {budget.budget.reason.replace(/_/g, ' ')}.</strong>{' '}
                {budget.budget.detail}
              </li>
            ) : null}
            {assignments === null && budget !== null ? (
              <li data-testid="scene-sheet-vendors-unread">
                <strong>The vendors could not be read.</strong> That column is blank because the
                request failed, not because nobody is assigned.
              </li>
            ) : null}
          </ul>
        </section>
      </header>

      <div className="table-scroll">
        <table className="bd__table" data-testid="scene-sheet-table">
          <thead>
            <tr>
              <th scope="col">Character</th>
              <th scope="col">Costume</th>
              <th scope="col">Garments</th>
              <th scope="col">Vendor</th>
              <th scope="col">Estimate</th>
            </tr>
          </thead>
          <tbody>
            {scene.costumes.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <span className="bd__unset" data-testid="scene-sheet-no-costume">
                    no costume in this scene
                  </span>
                </td>
              </tr>
            ) : scene.costumes.map((costume) => (
              <tr key={costume.key} data-testid="scene-sheet-costume" data-costume={costume.key}>
                <th scope="row" className="bd__character">{costume.character}</th>
                <td>
                  <span className="bd__ordinal">costume {costume.ordinal} of {costume.ofTotal}</span>{' '}
                  <FirstWorn costume={costume} numbered={numbersAnyScene(data.scenes)} />
                  {costume.question !== null ? (
                    <span className="bd__ask" data-testid="scene-sheet-spans-day">
                      worn from day {costume.question.fromDay} to day {costume.question.toDay} — check
                      {costume.question.boundary === 'exposed'
                        ? ', and the day boundary itself is unconfirmed'
                        : null}
                    </span>
                  ) : null}
                </td>
                <td>
                  {/* IN FULL ON EVERY SCENE'S SHEET. The master sheet prints a
                      span's garments once and refers back; this sheet stands
                      alone, so "continues from scene 4" would send a reader to
                      a page they are not holding. */}
                  {costume.described ? (
                    <GarmentList garments={costume.garments} />
                  ) : (
                    <span className="bd__unset" data-testid="scene-sheet-undescribed">no outfit recorded</span>
                  )}
                </td>
                <td><VendorCell assignments={vendorsOf(costume)} /></td>
                <td><EstimateCell costume={costume} budget={budget} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {estimate !== null && allocation !== undefined ? (
        <p className="bd__brief" data-testid="scene-sheet-allocation">
          About <b>{approx(allocation.amount, estimate.currency)}</b> of the costume estimate is
          allocated to this scene — each costume&apos;s estimate divided across the scenes it is worn
          in. An allocation, not a cost incurred here.
        </p>
      ) : null}

      <SceneElements
        scene={scene}
        labels={new Map(data.elementCategories.map((c) => [c.key, c.label]))}
      />

      {scene.brief !== null ? (
        <section className="bd__caveats" data-testid="scene-sheet-brief">
          <h2 className="bd__caveats-title">Costume brief — written by a model</h2>
          <p className="bd__brief">{scene.brief}</p>
        </section>
      ) : !scene.analysed ? (
        <p className="bd__unset" data-testid="scene-sheet-unanalysed">
          This scene has not been analysed, so there is no costume brief — nobody asked, which is
          not the same as nothing to say.
        </p>
      ) : null}

      <footer className="print-sheet__footer">
        Costume AI · {data.filename ?? 'script'} · parser {data.parserVersion ?? 'unknown'} ·
        {' '}scene boundaries and cast are read deterministically from the script; garments and the
        brief are model-generated and marked as such; breakdown elements are tagged by people;
        estimates come from this production&apos;s rate card.
      </footer>
    </main>
  );
}

export default async function SceneCostumeSheet(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const params = await searchParams;
  const wantedScript = typeof params['script'] === 'string' ? params['script'] : undefined;
  const wantedScene = typeof params['scene'] === 'string' ? params['scene'] : undefined;
  const { data, demoOrg, unreachable, noSession, noScript, budget, assignments } = await load(wantedScript);

  if (noSession) return <NoSessionPrint what="this scene costume sheet" />;
  if (unreachable) {
    return (
      <main className="print-sheet">
        <Back scriptId={null} />
        <ApiUnreachable what="a scene sheet with nothing on it would look exactly like a scene with no costumes." />
      </main>
    );
  }
  if (noScript || data === null) {
    return (
      <main className="print-sheet">
        <p data-testid="scene-sheet-no-script">
          No script has been uploaded yet. <Link className="link" href="/scene">Scene Studio</Link>.
        </p>
      </main>
    );
  }
  if (wantedScene === undefined) {
    return (
      <main className="print-sheet">
        <Back scriptId={data.scriptId} />
        <SceneIndex data={data} />
      </main>
    );
  }
  const scene = data.scenes.find((s) => s.key === wantedScene);
  if (scene === undefined) {
    return (
      <main className="print-sheet">
        <Back scriptId={data.scriptId} />
        <section className="panel panel--error" data-testid="scene-sheet-missing">
          <div className="panel__eyebrow">SCENE NOT IN THIS SCRIPT</div>
          <h2 className="panel__headline">That scene is not in {data.filename ?? 'the chosen script'}</h2>
          <p className="panel__detail">
            The link names a scene this parse of the script does not have. Choose one from the
            master sheet, which always reads the current parse.
          </p>
        </section>
        <SceneIndex data={data} />
      </main>
    );
  }
  return (
    <Sheet data={data} scene={scene} demoOrg={demoOrg} budget={budget} assignments={assignments} />
  );
}
