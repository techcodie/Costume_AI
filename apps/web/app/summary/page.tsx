/**
 * The one-page production summary.
 *
 * Server component, like Scene Studio: it reads the session, asks the REAL API,
 * and renders. No fixture, no fallback, no dev seed. If the API is down the
 * page says so.
 *
 * THE AI DOES NOT COUNT THE SCRIPT — design/README.md, claim 3. Nothing on this
 * page comes from a model except the block that says so.
 */
import { DevBanner, DevSignIn } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { SummaryPage } from '../../components/SummaryPage';
import { apiFetch, readSession } from '../../lib/proxy';
import type { ProductionSummary } from '../../lib/api';

export const dynamic = 'force-dynamic';

interface DraftRow { id: string; filename: string | null }

async function load(): Promise<{
  summary: ProductionSummary | null; drafts: DraftRow[]; unreachable: boolean;
}> {
  const session = await readSession();
  if (session === null) return { summary: null, drafts: [], unreachable: false };
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    if (!listed.ok) return { summary: null, drafts: [], unreachable: false };
    const drafts = listed.body.scripts ?? [];
    const newest = drafts[0];
    if (newest === undefined) return { summary: null, drafts, unreachable: false };
    const got = await apiFetch<{ summary: ProductionSummary }>(
      session, `/v1/scripts/${newest.id}/summary`,
    );
    if (!got.ok) return { summary: null, drafts, unreachable: false };
    return { summary: got.body.summary, drafts, unreachable: false };
  } catch {
    // Unreachable is a STATE with a remedy, never a blank page.
    return { summary: null, drafts: [], unreachable: true };
  }
}

export default async function Summary(): Promise<React.ReactElement> {
  const session = await readSession();
  const { summary, drafts, unreachable } = await load();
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
            {summary?.filename ?? (session === null ? 'NOT SIGNED IN' : 'NO SCRIPT LOADED')}
          </div>
        </header>
        {session === null ? <DevSignIn /> : null}
        {unreachable ? (
          <section className="panel panel--empty">
            <div className="panel__eyebrow">API UNREACHABLE</div>
            <h2 className="panel__headline">The summary could not be loaded</h2>
            <p>Nothing here is cached or invented. Start the API and reload.</p>
          </section>
        ) : null}
        {summary === null && session !== null && !unreachable ? (
          <section className="panel panel--empty">
            <div className="panel__eyebrow">NO SCRIPT YET</div>
            <h2 className="panel__headline">Upload a script to build the summary</h2>
            <p>
              {drafts.length === 0
                ? 'This project has no scripts.'
                : 'The newest draft has no breakdown yet.'}
            </p>
          </section>
        ) : null}
        {summary !== null ? <SummaryPage summary={summary} /> : null}
      </main>
    </div>
  );
}
