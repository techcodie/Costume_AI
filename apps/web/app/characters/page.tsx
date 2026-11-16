/**
 * The cast roster.
 *
 * Server component, reading the real API. No fixture and no fallback list — an
 * empty roster here means the project has no parsed script yet, and that state
 * says so explicitly rather than rendering an empty grid that looks like a
 * loading failure.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { Character } from '../../lib/api';
import type { Profile } from '../../lib/character-page';
import { CharacterLibrary } from '../../components/CharacterProfile';

export const dynamic = 'force-dynamic';

interface Roster {
  projectId: string;
  projectTitle: string;
  characters: Character[];
}

/** The team's profiles for the cards. A failed read leaves the cards without them — the roster is still the parser's. */
async function loadProfiles(): Promise<Profile[]> {
  const session = await readSession();
  if (session === null) return [];
  try {
    const r = await apiFetch<{ profiles?: Profile[] }>(session, `/v1/projects/${session.projectId}/character-profiles`);
    return r.ok ? r.body.profiles ?? [] : [];
  } catch {
    return [];
  }
}

async function loadRoster(): Promise<{ roster: Roster | null; unreachable: boolean }> {
  const session = await readSession();
  if (session === null) return { roster: null, unreachable: false };
  try {
    const result = await apiFetch<Roster>(session, `/v1/projects/${session.projectId}/characters`);
    // A 500 IS NOT AN EMPTY ROSTER — see lib/proxy.ts `unreadable`.
    return { roster: result.ok ? result.body : null, unreachable: unreadable(result) };
  } catch {
    // Reachability is a STATE. An empty grid would be indistinguishable from a
    // project whose script has not been uploaded yet.
    return { roster: null, unreachable: true };
  }
}

/* Cast & Mood left the sidebar for this tab strip (Update 2, Prompt 2b). */
const CHARACTER_TABS = [
  { key: 'characters', label: 'Characters', href: '/characters' },
  { key: 'cast', label: 'Cast & Mood', href: '/cast' },
] as const;

export default async function CharactersPage() {
  const session = await readSession();
  const [{ roster, unreachable }, profiles] = await Promise.all([loadRoster(), loadProfiles()]);

  return (
    <PageShell
      active="characters"
      title={<>Characters <em>Cast Roster</em></>}
      crumb={roster?.projectTitle ?? 'no project loaded'}
      action={roster !== null && roster.characters.length > 0 ? (
        <Link className="button" href="/measurements" data-testid="characters-measure-cast">
          Measure the cast
        </Link>
      ) : undefined}
    >
      <SectionTabs tabs={CHARACTER_TABS} active="characters" label="Characters" testid="characters-tab" />
      {session === null ? (
        <NoSession />
      ) : unreachable ? (
        <ApiUnreachable what="an empty roster looks exactly like a project whose script has not been uploaded." />
      ) : roster === null || roster.characters.length === 0 ? (
        <section className="panel panel--empty" data-testid="empty-roster">
          <div className="panel__eyebrow">NO CAST YET</div>
          <h2 className="panel__headline">Upload a script to build the roster</h2>
          <p className="panel__detail">
            The cast is read from the script by the parser — every character cue at the
            character margin, deterministically. Nothing here is typed in by hand, which is
            why it cannot disagree with the screenplay.
          </p>
          <p className="panel__detail panel__detail--soft">
            <Link className="link" href="/scene">Go to Scene Studio</Link> to attach one.
          </p>
        </section>
      ) : (
        <CharacterLibrary characters={roster.characters} profiles={profiles} />
      )}
    </PageShell>
  );
}
