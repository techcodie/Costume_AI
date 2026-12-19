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

import { utcDateTime } from '../../../lib/format';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../components/SamplePrintNote';
import { HeadingFraction, type BreakdownExport } from '../../../lib/breakdown-export';
import { BreakdownCaveats, BreakdownLegend, BreakdownTable } from '../../../components/breakdown/BreakdownSheet';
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

        <BreakdownCaveats data={data} />

        <BreakdownLegend anyStoryDay={anyStoryDay} />
      </header>

      <BreakdownTable data={data} sceneSheetFor={data.scriptId} />

      <footer className="print-sheet__footer">
        Costume AI · {data.filename ?? 'script'} · parser {data.parserVersion ?? 'unknown'} ·
        {' '}scene boundaries and cast are read deterministically from the script;
        costume notes and briefs are model-generated and marked as such
        {tagged.length > 0 ? '; breakdown elements are tagged by people' : ''}.
      </footer>
    </main>
  );
}
