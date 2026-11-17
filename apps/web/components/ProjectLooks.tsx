/**
 * A PRODUCTION'S LOOK REVIEWS, READ (server): its characters and who plays
 * each, the chosen character's looks, and your name to sign a round with.
 * Each read that fails is said to be unread; none is shown as empty. The
 * reviews themselves are kept in this browser (components/LookReviewDesk.tsx).
 */
import { apiFetch, readSession } from '../lib/proxy';
import { loadActors, loadCharacters, loadLooks, type LookSummary } from '../lib/project-profile';
import { LookReviewDesk, type DeskCharacter } from './LookReviewDesk';

export async function ProjectLooks({ projectId, director, characterId, lookId }: {
  projectId: string;
  director: string | null;
  characterId: string | null;
  lookId: string | null;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <p className="prj__note" role="alert">Not signed in.</p>;
  const [characters, actors, me] = await Promise.all([
    loadCharacters(session, projectId),
    loadActors(session),
    apiFetch<{ displayName: string | null; email: string }>(session, '/v1/me').catch(() => null),
  ]);
  const playedBy = new Map<string, string>();
  if (actors.ok) for (const a of actors.value) for (const c of a.castAs) if (c.projectId === projectId) playedBy.set(c.characterId, a.name);
  const roster: DeskCharacter[] | null = characters.ok
    ? characters.value.map((c) => ({ id: c.id, name: c.canonicalName, looks: c.costumeCount, actor: playedBy.get(c.id) ?? null }))
    : null;
  const chosen = roster === null || characterId === null ? undefined : roster.find((c) => c.id === characterId);
  let looks: LookSummary[] | 'unread' | null = null;
  if (chosen !== undefined) {
    const read = await loadLooks(session, projectId, chosen.id);
    looks = read.ok ? read.value : 'unread';
  }
  const who = me?.ok === true ? (me.body.displayName ?? me.body.email) : '';
  return (
    <LookReviewDesk
      projectId={projectId}
      director={director}
      characters={roster}
      actorsUnread={!actors.ok}
      characterId={chosen?.id ?? null}
      looks={looks}
      lookId={lookId}
      me={who}
    />
  );
}
