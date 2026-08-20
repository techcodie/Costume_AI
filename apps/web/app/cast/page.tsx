/**
 * The roster and the mood breakdown — two read-only surfaces for data that was
 * written on every parse and reachable only with psql or a CLI.
 *
 * Same shape as every other page here: server component, real API, no fixture.
 */
import { DevBanner, DevSignIn } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { CastPage, MoodPage, type CastMember, type MoodSummary } from '../../components/CastPage';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface DraftRow { id: string; filename: string | null }

async function load(): Promise<{
  cast: CastMember[]; editable: boolean; moods: MoodSummary | null;
  filename: string | null; unreachable: boolean; hasScript: boolean;
}> {
  const empty = {
    cast: [], editable: false, moods: null, filename: null,
    unreachable: false, hasScript: false,
  };
  const session = await readSession();
  if (session === null) return empty;
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    if (!listed.ok) return empty;
    const newest = listed.body.scripts?.[0];
    if (newest === undefined) return empty;

    const [castResult, moodResult] = await Promise.all([
      apiFetch<{ cast: CastMember[]; editable: boolean }>(
        session, `/v1/scripts/${newest.id}/cast`),
      apiFetch<MoodSummary>(session, `/v1/scripts/${newest.id}/moods`),
    ]);
    return {
      cast: castResult.ok ? castResult.body.cast : [],
      editable: castResult.ok ? castResult.body.editable : false,
      moods: moodResult.ok ? moodResult.body : null,
      filename: newest.filename,
      unreachable: false,
      hasScript: true,
    };
  } catch {
    return { ...empty, unreachable: true };
  }
}

export default async function Cast(): Promise<React.ReactElement> {
  const session = await readSession();
  const { cast, editable, moods, filename, unreachable, hasScript } = await load();

  return (
    <div className="shell">
      <Sidebar active="characters" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">Cast <em>&amp; Mood</em></h1>
          <div className="page-head__crumb">
            {filename ?? (session === null ? 'NOT SIGNED IN' : 'NO SCRIPT LOADED')}
          </div>
        </header>

        {session === null ? <DevSignIn /> : null}

        {unreachable ? (
          <section className="panel panel--empty">
            <div className="panel__eyebrow">API UNREACHABLE</div>
            <h2 className="panel__headline">The cast could not be loaded</h2>
            <p>Nothing here is cached or invented. Start the API and reload.</p>
          </section>
        ) : null}

        {session !== null && !unreachable && !hasScript ? (
          <section className="panel panel--empty">
            <div className="panel__eyebrow">NO SCRIPT YET</div>
            <h2 className="panel__headline">Upload a script to see the cast</h2>
            <p>The roster comes from character cues in the screenplay.</p>
          </section>
        ) : null}

        {hasScript ? <CastPage cast={cast} editable={editable} /> : null}
        {moods !== null ? <MoodPage moods={moods} /> : null}
      </main>
    </div>
  );
}
