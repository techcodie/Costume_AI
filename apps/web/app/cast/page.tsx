/**
 * The roster and the mood breakdown — two read-only surfaces for data that was
 * written on every parse and reachable only with psql or a CLI.
 *
 * Same shape as every other page here: server component, real API, no fixture.
 */
import { NoSession } from '../../components/StatePanels';
import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { CastPage, MoodPage, type CastMember, type MoodSummary } from '../../components/CastPage';
import { DraftNav } from '../../components/DraftNav';
import type { Draft } from '../../components/DraftPicker';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface DraftRow { id: string; filename: string | null }

async function load(wanted: string | undefined): Promise<{
  cast: CastMember[]; editable: boolean; moods: MoodSummary | null;
  filename: string | null; unreachable: boolean; hasScript: boolean;
  drafts: Draft[]; currentId: string | null;
}> {
  const empty = {
    cast: [], editable: false, moods: null, filename: null,
    unreachable: false, hasScript: false, drafts: [] as Draft[], currentId: null,
  };
  const session = await readSession();
  if (session === null) return empty;
  try {
    const listed = await apiFetch<{ scripts: Draft[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A 500 IS NOT AN EMPTY LIST — see lib/proxy.ts `unreadable`.
    if (!listed.ok) return { ...empty, unreachable: unreadable(listed) };
    const drafts = listed.body.scripts ?? [];
    // `?script=` first, newest as the fallback — five pages picked newest
    // independently, so a choice on one silently reverted on the next.
    const newest = listed.body.scripts?.find((d) => d.id === wanted)
      ?? listed.body.scripts?.[0];
    if (newest === undefined) return { ...empty, drafts };

    const [castResult, moodResult] = await Promise.all([
      apiFetch<{ cast: CastMember[]; editable: boolean }>(
        session, `/v1/scripts/${newest.id}/cast?projectId=${session.projectId}`),
      apiFetch<MoodSummary>(session, `/v1/scripts/${newest.id}/moods?projectId=${session.projectId}`),
    ]);
    return {
      cast: castResult.ok ? castResult.body.cast : [],
      editable: castResult.ok ? castResult.body.editable : false,
      moods: moodResult.ok ? moodResult.body : null,
      filename: newest.filename,
      unreachable: false,
      hasScript: true,
      drafts,
      currentId: newest.id,
    };
  } catch {
    return { ...empty, unreachable: true };
  }
}

/* Cast & Mood left the sidebar for this tab strip (Update 2, Prompt 2b). */
const CHARACTER_TABS = [
  { key: 'characters', label: 'Characters', href: '/characters' },
  { key: 'cast', label: 'Cast & Mood', href: '/cast' },
] as const;

export default async function Cast(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { cast, editable, moods, filename, unreachable, hasScript, drafts, currentId } =
    await load(wanted);

  return (
    <PageShell
      /*
        `cast`, not `characters`. This page is Cast & Mood; passing the
        neighbouring key meant Cast & Mood could never highlight and clicking it
        lit the item above instead.
      */
      active="cast"
      title={<>Cast <em>&amp; Mood</em></>}
      crumb={filename ?? (session === null ? 'Not signed in' : 'No script loaded')}
    >
      <SectionTabs tabs={CHARACTER_TABS} active="cast" label="Characters" testid="characters-tab" />
      {session === null ? <NoSession /> : null}

      {unreachable ? (
        <section className="panel panel--empty" data-testid="api-unreachable">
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

      {drafts.length > 0 ? <DraftNav drafts={drafts} currentId={currentId} /> : null}

      {hasScript ? <CastPage cast={cast} editable={editable} /> : null}
      {moods !== null ? <MoodPage moods={moods} /> : null}
    </PageShell>
  );
}
