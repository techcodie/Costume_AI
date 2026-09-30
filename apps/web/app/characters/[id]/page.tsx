/**
 * One character: who they are in the script, what they measure, what they wear.
 *
 * The context header is the point of the top half. A costume editor with no
 * character, project and scene context around it is a form; what makes it
 * usable is knowing that this look is for VIKTORIA, in this film, in the nine
 * scenes listed underneath.
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CostumeEditor } from '../../../components/CostumeEditor';
import { DevBanner } from '../../../components/DevBanner';
import { MeasurementsForm } from '../../../components/MeasurementsForm';
import { Sidebar } from '../../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';
import type { CharacterDetail } from '../../../lib/api';

export const dynamic = 'force-dynamic';

export default async function CharacterPage(
  { params, searchParams }: {
    params: Promise<{ id: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
  },
) {
  const { id } = await params;
  /* `?costume=<id>` opens the editor on that costume — the costume sheet's
     way back. Decided in the editor against this character's own costumes. */
  const query = await searchParams;
  const linkedCostume = typeof query['costume'] === 'string' && query['costume'].trim() !== ''
    ? query['costume'].trim() : null;
  const session = await readSession();

  if (session === null) {
    return (
      <Shell crumb="not signed in">
        <NoSession />
      </Shell>
    );
  }

  let character: CharacterDetail | null = null;
  let unreachable = false;
  try {
    const result = await apiFetch<CharacterDetail>(session, `/v1/characters/${id}`);
    // 404 is a real answer — this character does not exist for this caller —
    // and it is Next's notFound, not an error panel that implies a fault.
    if (result.status === 404) notFound();
    character = result.ok ? result.body : null;
  } catch {
    unreachable = true;
  }

  if (unreachable) {
    return (
      <Shell crumb="unreachable">
        <ApiUnreachable what="a character with no measurements looks the same as one whose data failed to load." />
      </Shell>
    );
  }
  if (character === null) notFound();

  const speaking = character.appearances.filter((a) => a.speaking).length;
  const voiceOnly = character.appearances.filter((a) => !a.physicallyPresent).length;

  return (
    <Shell crumb={character.projectTitle}>
      <header className="character-head">
        <div className="character-head__main">
          <Link className="link link--back" href="/characters">← Roster</Link>
          <h2 className="character-head__name" data-testid="character-name">
            {character.canonicalName}
          </h2>
          {character.aliases.length > 1 ? (
            <div className="character-head__aliases">
              also printed as {character.aliases.filter((a) => a !== character.canonicalName).join(', ')}
            </div>
          ) : null}
        </div>

        <dl className="character-head__facts">
          <div className="character-head__fact">
            <dt>Scenes</dt>
            <dd>{character.sceneCount}</dd>
          </div>
          <div className="character-head__fact">
            <dt>Speaking</dt>
            <dd>{speaking}</dd>
          </div>
          {/* Heard, not seen — needs no costume. The single most expensive
              thing a flat scene count hides from a costume supervisor. */}
          {voiceOnly > 0 ? (
            <div className="character-head__fact">
              <dt>Voice only</dt>
              <dd data-testid="voice-only-count">{voiceOnly}</dd>
            </div>
          ) : null}
          <div className="character-head__fact">
            <dt>Costumes</dt>
            <dd>{character.costumeCount}</dd>
          </div>
        </dl>
      </header>

      <MeasurementsForm characterId={character.id} initial={character.measurements} />

      <CostumeEditor
        characterId={character.id}
        characterName={character.canonicalName}
        initial={character.costumes}
        appearances={character.appearances}
        linkedCostumeId={linkedCostume}
      />

      <section className="appearances">
        <h2 className="section__title">Appearances</h2>
        <p className="section__detail">
          Every scene this character is in, in script order. A voice-only appearance is marked:
          heard, not seen, and needing no costume.
        </p>
        <ul className="appearances__list" data-testid="appearances">
          {character.appearances.map((a) => (
            <li key={a.sceneId} className="appearances__item">
              <span className="appearances__number">
                {a.displayNumber ?? `#${a.index + 1}`}
              </span>
              <span className="appearances__slug">{a.slug}</span>
              {!a.physicallyPresent ? (
                <span className="appearances__voice" title="Voice only — needs no costume">
                  voice only
                </span>
              ) : null}
              {!a.speaking ? <span className="appearances__silent">non-speaking</span> : null}
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}

function Shell({ crumb, children }: { crumb: string; children: React.ReactNode }) {
  return (
    <div className="shell">
      <Sidebar active="characters" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Characters <em>Costume File</em>
          </h1>
          <div className="page-head__crumb">{crumb}</div>
        </header>
        {children}
      </main>
    </div>
  );
}
