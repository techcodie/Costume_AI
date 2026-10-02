/**
 * The one-page production summary.
 *
 * Server component, like Scene Studio: it reads the session, asks the REAL API,
 * and renders. No fixture, no fallback, no dev seed.
 *
 * THE AI DOES NOT COUNT THE SCRIPT — design/README.md, claim 3. Nothing on this
 * page comes from a model except the block that says so.
 *
 * ── WHICH SCRIPT, AND WHY THAT IS NOT "THE NEWEST" ──
 *
 * It was the newest draft, silently, and five pages did that independently. The
 * script now comes from `?script=<id>` with newest as the fallback, and the
 * SAME picker Scene Studio uses sits at the top. Two components answering
 * "which script am I looking at" is how the header once said 1 and the contact
 * sheet showed 85.
 */
import { DevBanner } from '../../components/DevBanner';
import { NoSession } from '../../components/StatePanels';
import { Sidebar } from '../../components/Sidebar';
import { SummaryPage } from '../../components/SummaryPage';
import { DraftNav } from '../../components/DraftNav';
import { NoBreakdown, type BreakdownGap } from '../../components/NoBreakdown';
import { apiFetch, readSession } from '../../lib/proxy';
import type { ProductionSummary } from '../../lib/api';
import type { Draft } from '../../components/DraftPicker';

export const dynamic = 'force-dynamic';

interface Loaded {
  summary: ProductionSummary | null;
  drafts: Draft[];
  currentId: string | null;
  /** Null when the summary loaded. Otherwise which of the three gaps it is. */
  gap: BreakdownGap | null;
  detail: string | null;
}

async function load(wanted: string | undefined): Promise<Loaded> {
  const empty: Loaded = {
    summary: null, drafts: [], currentId: null, gap: 'no-scripts', detail: null,
  };
  const session = await readSession();
  if (session === null) return empty;

  try {
    const listed = await apiFetch<{ scripts: Draft[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A FAILED LIST IS NOT AN EMPTY PROJECT.
    if (!listed.ok) return { ...empty, gap: 'failed', detail: 'The draft list could not be read.' };

    const drafts = listed.body.scripts ?? [];
    if (drafts.length === 0) return { ...empty, drafts, gap: 'no-scripts' };

    // The requested script, or the newest. An id that names nothing falls back
    // rather than 404ing the whole page — a stale link should still be useful.
    const current = drafts.find((d) => d.id === wanted) ?? drafts[0];
    if (current === undefined) return { ...empty, drafts, gap: 'no-scripts' };

    const got = await apiFetch<{ summary: ProductionSummary }>(
      session, `/v1/scripts/${current.id}/summary`,
    );
    if (!got.ok) {
      /*
       * THE DISTINCTION THIS PAGE DID NOT MAKE.
       *
       * 404 means this draft has no breakdown — a real, actionable state, and
       * the other drafts may well have one. Anything else is a FAILED REQUEST,
       * and rendering it as "no script loaded" is how a 500 from a missing
       * migration read as "your scripts are gone".
       */
      return {
        summary: null,
        drafts,
        currentId: current.id,
        gap: got.status === 404 ? 'draft-not-analysed' : 'failed',
        detail: got.status === 404 ? null : `The summary request returned ${got.status}.`,
      };
    }
    return { summary: got.body.summary, drafts, currentId: current.id, gap: null, detail: null };
  } catch (error) {
    return {
      ...empty,
      gap: 'failed',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

export default async function Summary(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { summary, drafts, currentId, gap, detail } = await load(wanted);

  return (
    <div className="shell">
      <Sidebar active="reports" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Production <em>Summary</em>
          </h1>
          <div className="page-head__crumb">
            {/*
              THE CRUMB MUST NOT CONTRADICT THE PANEL BELOW IT.
              `drafts` is empty both when there are none and when the read
              FAILED, so this said "NO SCRIPT YET" directly above a panel
              reading "This is a failed request, not a statement about your
              scripts". `gap === 'failed'` is the state the loader already
              carries; the crumb just never asked.
            */}
            {summary?.filename
              ?? (session === null ? 'NOT SIGNED IN'
                : gap === 'failed' ? 'COULD NOT BE READ'
                  : drafts.length === 0 ? 'NO SCRIPT YET'
                    : `${drafts.length} script${drafts.length === 1 ? '' : 's'} in this project`)}
          </div>
        </header>

        {session === null ? <NoSession /> : null}

        {/* THE PICKER FIRST — before any empty state, so switching away from an
            unanalysed draft is possible without leaving the page. */}
        {drafts.length > 0 ? <DraftNav drafts={drafts} currentId={currentId} /> : null}

        {gap !== null && session !== null ? (
          <NoBreakdown gap={gap} draftCount={drafts.length} detail={detail} />
        ) : null}

        {summary !== null ? <SummaryPage summary={summary} /> : null}
      </main>
    </div>
  );
}
