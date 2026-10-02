/**
 * Revision history. Server component, same shape as Summary: read the session,
 * ask the REAL API, render what came back.
 *
 * No fixture, no fallback, no invented row. An unreachable API is a state with
 * a remedy; a script with no recorded parses says the record is incomplete
 * rather than showing an empty list that reads as "nothing has happened".
 */
import { DevBanner } from '../../components/DevBanner';
import { NoSession } from '../../components/StatePanels';
import { Sidebar } from '../../components/Sidebar';
import { HistoryView } from '../../components/HistoryView';
import type { DraftRow, ScriptHistory } from '../../components/HistoryPage';
import { DraftNav } from '../../components/DraftNav';
import { NoBreakdown, type BreakdownGap } from '../../components/NoBreakdown';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface Loaded {
  history: ScriptHistory | null;
  drafts: DraftRow[];
  filename: string | null;
  /** Null when it loaded. Otherwise WHICH gap — a failure is not an absence. */
  gap: BreakdownGap | null;
  detail: string | null;
}

async function load(wanted: string | undefined): Promise<Loaded> {
  const empty: Loaded = {
    history: null, drafts: [], filename: null, gap: 'no-scripts', detail: null,
  };
  const session = await readSession();
  if (session === null) return empty;
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    if (!listed.ok) return { ...empty, gap: 'failed', detail: 'The draft list could not be read.' };
    const drafts = listed.body.scripts ?? [];
    if (drafts.length === 0) return { ...empty, drafts };
    // `?script=` first, newest as the fallback. Five pages picked newest
    // independently, so a choice made on one silently reverted on the next.
    const current = drafts.find((d) => d.id === wanted) ?? drafts[0];
    if (current === undefined) return { ...empty, drafts };
    const got = await apiFetch<ScriptHistory>(session, `/v1/scripts/${current.id}/history`);
    if (!got.ok) {
      return {
        history: null, drafts, filename: current.filename,
        gap: got.status === 404 ? 'draft-not-analysed' : 'failed',
        detail: got.status === 404 ? null : `The history request returned ${got.status}.`,
      };
    }
    return { history: got.body, drafts, filename: current.filename, gap: null, detail: null };
  } catch (error) {
    return {
      ...empty, gap: 'failed',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

export default async function History(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { history, drafts, filename, gap, detail } = await load(wanted);

  return (
    <div className="shell">
      <Sidebar active="history" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Revision <em>History</em>
          </h1>
          <div className="page-head__crumb">
            {filename ?? (session === null ? 'NOT SIGNED IN' : 'NO SCRIPT LOADED')}
          </div>
        </header>

        {session === null ? <NoSession /> : null}



        {drafts.length > 0 ? <DraftNav drafts={drafts} currentId={history?.scriptId ?? null} /> : null}

        {gap !== null && session !== null ? (
          <NoBreakdown gap={gap} draftCount={drafts.length} detail={detail} />
        ) : null}

        {history !== null ? (
          <HistoryView initial={history} drafts={drafts} scriptId={history.scriptId} />
        ) : null}
      </main>
    </div>
  );
}
