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

import { CastingPanel } from '../../../components/CastingPanel';
import { CastInvite } from '../../../components/CastInvite';
import { CostumeEditor } from '../../../components/CostumeEditor';
import { MeasurementsForm } from '../../../components/MeasurementsForm';
import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';
import { CoStars, type CoStarSource } from '../../../components/CoStars';
import { CharacterProfileFrame } from '../../../components/CharacterProfileFrame';
import { RecordElsewhere } from '../../../components/RecordElsewhere';
import { findElsewhere, type Elsewhere } from '../../../lib/elsewhere';
import { hrefFor } from '../../../lib/entities';
import type { Profile } from '../../../lib/character-page';
import type { BreakdownExport } from '../../../lib/breakdown-export';
import type { CharacterDetail } from '../../../lib/api';
import { sceneLabel } from '../../../lib/entities';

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
  let missing = false;
  try {
    const result = await apiFetch<CharacterDetail>(session, `/v1/characters/${id}?projectId=${session.projectId}`);
    // 404 is a real answer — this character does not exist for this caller —
    // and it is Next's notFound, not an error panel that implies a fault.
    missing = result.status === 404;
    character = result.ok ? result.body : null;
  } catch {
    unreachable = true;
  }
  if (missing) {
    /* Update 5, Prompt 15b: one switch away is not "not found" — a link from
       another production's rail lands here with the way to it. */
    const where: Elsewhere | null = await findElsewhere(session, 'character', id);
    if (where === null) notFound();
    return (
      <Shell crumb={where.projectTitle} item={where.label}>
        <RecordElsewhere where={where} noun="Character" href={hrefFor('character', id)} />
      </Shell>
    );
  }

  /*
   * THE BREAKDOWN, FOR CO-STARS ONLY, AND ITS FAILURE IS NOT THE PAGE'S.
   *
   * Who shares a scene is derived from the parse at read time rather than
   * stored. If there is no script, or this read fails, the panel says that
   * rather than the page refusing — a character's measurements and costumes
   * do not depend on a breakdown existing.
   */
  let coStars: CoStarSource = { kind: 'no-script' };
  try {
    const listed = await apiFetch<{ scripts: { id: string }[] }>(
      session, `/v1/projects/${session.projectId}/scripts?limit=1`,
    );
    /* A FAILED LIST IS NOT AN EMPTY ONE. */
    if (!listed.ok) coStars = { kind: 'failed' };
    else {
      const chosen = listed.body.scripts?.[0];
      if (chosen !== undefined) {
        const exported = await apiFetch<BreakdownExport>(
          session, `/v1/scripts/${chosen.id}/breakdown-export?projectId=${session.projectId}`,
        );
        coStars = exported.ok
          ? { kind: 'ready', breakdown: exported.body }
          : { kind: 'failed' };
      }
    }
  } catch {
    coStars = { kind: 'failed' };
  }

  if (unreachable) {
    return (
      <Shell crumb="unreachable">
        <ApiUnreachable what="a character with no measurements looks the same as one whose data failed to load." />
      </Shell>
    );
  }
  if (character === null) notFound();

  // The team's profile, for the frame's hero. A failed read shows the hero without it.
  let profile: Profile | null = null;
  try {
    const p = await apiFetch<{ profile: Profile | null }>(session, `/v1/characters/${id}/profile`);
    profile = p.ok ? p.body.profile : null;
  } catch { profile = null; }

  const speaking = character.appearances.filter((a) => a.speaking).length;
  const voiceOnly = character.appearances.filter((a) => !a.physicallyPresent).length;

  return (
    <Shell crumb={character.projectTitle} item={character.canonicalName}>
      <CharacterProfileFrame character={character} profile={profile} tab="overview">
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

      <CastingPanel
        characterId={character.id}
        characterName={character.canonicalName}
        measured={character.measurements !== null}
      />
      {/* Update 5, Prompt 6; Appendix J, J.3: the actor joins their cast portal from a mailed link. */}
      <CastInvite projectId={character.projectId} characterId={character.id} characterName={character.canonicalName} />
      {/* Keyed on the saved version: when sizes are copied in from an actor the
          page refreshes, and the form must start again from the new values
          rather than keep the draft it had. */}
      <MeasurementsForm
        key={character.measurements?.updatedAt ?? 'unmeasured'}
        characterId={character.id}
        initial={character.measurements}
      />

      <CoStars character={character.canonicalName} source={coStars} />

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
                {sceneLabel(a)}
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
      </CharacterProfileFrame>
    </Shell>
  );
}

function Shell({ crumb, item, children }: { crumb: string; item?: string; children: React.ReactNode }) {
  return (
    <PageShell
      active="characters"
      title={<>Characters <em>Costume File</em></>}
      crumb={crumb}
      item={item}
    >
      {children}
    </PageShell>
  );
}
