/**
 * The cast roster.
 *
 * Server component, reading the real API. No fixture and no fallback list — an
 * empty roster here means the project has no parsed script yet, and that state
 * says so explicitly rather than rendering an empty grid that looks like a
 * loading failure.
 */
import Link from 'next/link';

import { DevBanner } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { Character } from '../../lib/api';

export const dynamic = 'force-dynamic';

interface Roster {
  projectId: string;
  projectTitle: string;
  characters: Character[];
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

export default async function CharactersPage() {
  const session = await readSession();
  const { roster, unreachable } = await loadRoster();

  return (
    <div className="shell">
      <Sidebar active="characters" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Characters <em>Cast Roster</em>
          </h1>
          <div className="page-head__crumb">{roster?.projectTitle ?? 'no project loaded'}</div>
        </header>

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
          <>
            <div className="sheet-bar">
              <span className="sheet-bar__label">ROSTER</span>
              <span className="sheet-bar__count" data-testid="character-count">
                {roster.characters.length} characters
              </span>
              <span className="sheet-bar__rule" />
            </div>

            <div className="roster" data-testid="roster">
              {roster.characters.map((character) => (
                <Link
                  key={character.id}
                  href={`/characters/${character.id}`}
                  className="roster-card"
                  data-testid="character-card"
                >
                  <h3 className="roster-card__name">{character.canonicalName}</h3>

                  <dl className="roster-card__facts">
                    <div className="roster-card__fact">
                      <dt>Scenes</dt>
                      <dd>{character.sceneCount}</dd>
                    </div>
                    <div className="roster-card__fact">
                      <dt>Speaking</dt>
                      <dd>{character.speakingSceneCount}</dd>
                    </div>
                    <div className="roster-card__fact">
                      <dt>Costumes</dt>
                      <dd>{character.costumeCount}</dd>
                    </div>
                  </dl>

                  {/* Every printed spelling the parser saw. NOT resolved into
                      one person — that is alias resolution and it is the LLM's
                      job, so showing them merged here would claim a judgement
                      nothing has made. */}
                  {character.aliases.length > 1 ? (
                    <div className="roster-card__aliases">
                      {character.aliases.map((alias) => (
                        <span key={alias} className="roster-card__alias">{alias}</span>
                      ))}
                    </div>
                  ) : null}

                  <div
                    className={`roster-card__measure${
                      character.hasMeasurements ? ' is-recorded' : ''}`}
                    data-testid="measure-state"
                  >
                    {character.hasMeasurements ? 'measured' : 'not measured'}
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
