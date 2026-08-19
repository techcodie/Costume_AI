/**
 * Revision history. Server component, same shape as Summary: read the session,
 * ask the REAL API, render what came back.
 *
 * No fixture, no fallback, no invented row. An unreachable API is a state with
 * a remedy; a script with no recorded parses says the record is incomplete
 * rather than showing an empty list that reads as "nothing has happened".
 */
import { DevBanner, DevSignIn } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { HistoryView } from '../../components/HistoryView';
import type { DraftRow, ScriptHistory } from '../../components/HistoryPage';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

async function load(): Promise<{
  history: ScriptHistory | null; drafts: DraftRow[]; unreachable: boolean;
  filename: string | null;
}> {
  const session = await readSession();
  if (session === null) {
    return { history: null, drafts: [], unreachable: false, filename: null };
  }
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    if (!listed.ok) return { history: null, drafts: [], unreachable: false, filename: null };
    const drafts = listed.body.scripts ?? [];
    const newest = drafts[0];
    if (newest === undefined) {
      return { history: null, drafts, unreachable: false, filename: null };
    }
    const got = await apiFetch<ScriptHistory>(session, `/v1/scripts/${newest.id}/history`);
    if (!got.ok) return { history: null, drafts, unreachable: false, filename: newest.filename };
    return { history: got.body, drafts, unreachable: false, filename: newest.filename };
  } catch {
    return { history: null, drafts: [], unreachable: true, filename: null };
  }
}

export default async function History(): Promise<React.ReactElement> {
  const session = await readSession();
  const { history, drafts, unreachable, filename } = await load();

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

        {session === null ? <DevSignIn /> : null}

        {unreachable ? (
          <section className="panel panel--empty">
            <div className="panel__eyebrow">API UNREACHABLE</div>
            <h2 className="panel__headline">The history could not be loaded</h2>
            <p>Nothing here is cached or invented. Start the API and reload.</p>
          </section>
        ) : null}

        {history === null && session !== null && !unreachable ? (
          <section className="panel panel--empty">
            <div className="panel__eyebrow">NO SCRIPT YET</div>
            <h2 className="panel__headline">Upload a script to start a history</h2>
            <p>
              {drafts.length === 0
                ? 'This project has no scripts.'
                : 'The newest draft has no breakdown yet.'}
            </p>
          </section>
        ) : null}

        {history !== null ? (
          <HistoryView initial={history} drafts={drafts} scriptId={history.scriptId} />
        ) : null}
      </main>
    </div>
  );
}
