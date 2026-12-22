/**
 * WHAT EACH PROFILE TAB DID BEFORE THE TEACHER'S DESIGN, KEPT UNDER IT.
 *
 * His eight tabs replace the profile's look; they do not replace what it
 * could do. Each of these is the tab's earlier content, unchanged — the body
 * view and size charts under Measurements, the profile's notes and the
 * scenes under Identity, the hairstyle references and generator under Hair &
 * Makeup, the film and scene palettes under Colour Palettes, and the shared
 * scenes and style pairing under Co-stars — so nothing that worked is lost.
 */
import Link from 'next/link';

import { ActorContact, CoStarCards, HairMakeup, Palettes, ProfileForm, type CoStar } from '../CharacterProfile';
import { CharacterLooks } from '../CharacterProfileFrame';
import { CastingPanel } from '../CastingPanel';
import { CoStars } from '../CoStars';
import { StylePairing } from '../StylePairing';
import { SharedCharts } from '../SharedCharts';
import { BodySizes } from '../body/BodySizes';
import { CharacterBody, type CopiedFrom } from '../body/CharacterBody';
import type { Session } from '../../lib/api';
import { loadBodySizes } from '../../lib/body-sizes';
import { numbersOf } from '../../lib/body-view';
import { recordsMeasurement } from '../../lib/measured';
import type { ExportScene } from '../../lib/breakdown-export';
import { loadCharacterPage } from '../../lib/character-page';
import { hrefFor, printsAnySceneNumber, sceneLabel } from '../../lib/entities';
import { headingLabel, shownIntExt, shownTime } from '../../lib/heading-correction';
import { HeadingWithMark } from '../CorrectedMark';
import { apiFetch, readSession } from '../../lib/proxy';

function Kept({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section className="pc-kept" style={{ marginTop: 18 }} data-testid="pc-kept">
      <div className="pc-lab" style={{ margin: '0 0 10px' }}>{title}</div>
      <div className="pc-kept-body">{children}</div>
    </section>
  );
}

export async function KeptIdentity({ id }: { id: string }): Promise<React.ReactElement | null> {
  const page = await loadCharacterPage(id, true);
  if (page.state !== 'ready') return null;
  const { character, profile, actors, breakdown } = page;
  return (
    <Kept title="The profile’s notes, the actor’s contact, and the scenes">
      <div className="dhome__stack">
        {/* The character's looks, each its review's picture or the look sketch — never initials. */}
        <CharacterLooks character={character} />
        <ProfileForm characterId={character.id} profile={profile} />
        {actors.map((a) => <ActorContact key={a.id} actor={a} />)}
        <section className="tprof__panel" data-testid="identity-scenes">
          <h3 className="tprof__panel-title">Production and scenes</h3>
          <p>{character.projectTitle}</p>
          {breakdown.kind !== 'ready' ? (
            <p className="tprof__muted" data-testid="identity-no-breakdown">
              {breakdown.kind === 'ambiguous' ? 'This character appears in more than one script; open Scene Studio for the breakdown.'
                : breakdown.kind === 'failed' ? 'The breakdown could not be read.' : 'No breakdown yet.'}
            </p>
          ) : (() => {
            const mine = breakdown.value.scenes.filter((s) => character.appearances.some((a) => a.sceneId === s.id));
            const tally = (pick: (s: (typeof mine)[number]) => string | null): [string, number][] => {
              const out = new Map<string, number>();
              for (const s of mine) { const k = pick(s) ?? 'Not given'; out.set(k, (out.get(k) ?? 0) + 1); }
              return [...out.entries()].sort((x, y) => y[1] - x[1]);
            };
            return (
              <>
                <p className="tprof__muted" data-testid="identity-types">
                  {/* Counted as the frames show them: a heading a person corrected counts as corrected, and says so. */}
                  {tally((s) => shownIntExt(s).value).map(([k, n]) => `${k} ${n}`).join(' · ')} — {tally((s) => shownTime(s).value).map(([k, n]) => `${k} ${n}`).join(' · ')}
                  {mine.some((s) => (s.headingCorrection ?? null) !== null)
                    ? ` (${mine.filter((s) => (s.headingCorrection ?? null) !== null).length} corrected by hand)`
                    : ''}
                </p>
                <ul data-testid="identity-scene-list">
                  {mine.map((s) => <li key={s.key} data-scene={s.key}><Link href={hrefFor('scene', s.key)}>{sceneLabel(s, printsAnySceneNumber(breakdown.value.scenes))}</Link> <HeadingWithMark scene={s} empty="" /></li>)}
                </ul>
              </>
            );
          })()}
        </section>
      </div>
    </Kept>
  );
}

/** Where the sizes came from, when they were copied from an actor. A failed read leaves the line out. */
async function readCopiedFrom(session: Session, characterId: string): Promise<CopiedFrom | null> {
  try {
    const r = await apiFetch<{ copiedFrom: CopiedFrom | null }>(session, `/v1/characters/${encodeURIComponent(characterId)}/performer?projectId=${session.projectId}`);
    return r.ok ? r.body.copiedFrom : null;
  } catch {
    return null;
  }
}

export async function KeptMeasurements({ id }: { id: string }): Promise<React.ReactElement | null> {
  const page = await loadCharacterPage(id);
  if (page.state !== 'ready') return null;
  const { character, profile, session } = page;
  const [copiedFrom, sizes] = await Promise.all([
    readCopiedFrom(session, character.id),
    loadBodySizes(session, character.projectId, character.id, numbersOf(character.measurements)),
  ]);
  return (
    <Kept title="The actor’s saved sizes, the body, the size charts, and charts the actor shared">
      {/* Who plays them, and the one-click copy of their saved sizes — the "copy their saved sizes here" his Overview names. */}
      <CastingPanel characterId={character.id} characterName={character.canonicalName} measured={recordsMeasurement(character.measurements)} />
      <MeasurementCategories />
      <SharedCharts characterId={character.id} />
      {/* Keyed on the saved version: a save in the table above refreshes the page and the form starts from it. Its
          panel is the readings only: the body is the card's at the top of the tab, once (figure={false}). */}
      <CharacterBody key={character.measurements?.updatedAt ?? 'unmeasured'} characterId={character.id} initial={character.measurements}
        gender={profile?.gender ?? null} copiedFrom={copiedFrom} figure={false} />
      {sizes.state === 'ready'
        ? <BodySizes charts={sizes.charts} fits={sizes.fits} />
        : <p className="tsend__error" role="alert" data-testid="body-sizes-unreadable">The production’s size charts could not be read, so no size is shown.</p>}
    </Kept>
  );
}

export function KeptHairMakeup({ id }: { id: string }): React.ReactElement {
  return <Kept title="Hairstyle references and the hairstyle generator"><HairMakeup characterId={id} /></Kept>;
}

export async function KeptPalettes({ id }: { id: string }): Promise<React.ReactElement | null> {
  const page = await loadCharacterPage(id, true);
  if (page.state !== 'ready') return null;
  const { character, breakdown } = page;
  return (
    <Kept title="Film, scene and personal palettes">
      <Palettes characterId={character.id} scenes={breakdown.kind !== 'ready' ? [] : breakdown.value.scenes
        .filter((s) => character.appearances.some((a) => a.sceneId === s.id))
        .map((s) => ({ key: s.key, label: `${sceneLabel(s, printsAnySceneNumber(breakdown.value.scenes))} ${headingLabel(s)}` }))} />
    </Kept>
  );
}

export async function KeptCoStars({ id }: { id: string }): Promise<React.ReactElement | null> {
  const page = await loadCharacterPage(id, true);
  if (page.state !== 'ready') return null;
  const { character, breakdown } = page;
  const coStars = await coStarsOf(page.session, character.canonicalName, breakdown.kind === 'ready' ? breakdown.value.scenes : []);
  return (
    <Kept title="The scenes they share, and how their palettes pair">
      <CoStars character={character.canonicalName} source={breakdown.kind === 'ready' ? { kind: 'ready', breakdown: breakdown.value } : breakdown.kind === 'failed' ? { kind: 'failed' } : { kind: 'no-script' }} />
      <CoStarCards coStars={coStars} />
      <StylePairing character={{ id: character.id, name: character.canonicalName }}
        coStars={coStars.flatMap((c) => (c.id === null ? [] : [{ id: c.id, name: c.name, shared: c.shared }]))} />
    </Kept>
  );
}

/** Who shares a scene, by the parser's cast lists; each matched to a roster id by its printed name. */
async function coStarsOf(session: Session, name: string, scenes: ExportScene[]): Promise<CoStar[]> {
  const shared = new Map<string, { key: string; label: string }[]>();
  /* `scenes` is the whole breakdown (or none), so the script-level flag is read from it. */
  const numbered = printsAnySceneNumber(scenes);
  for (const s of scenes) {
    if (!s.cast.some((c) => c.name === name)) continue;
    for (const c of s.cast) {
      if (c.name === name) continue;
      shared.set(c.name, [...(shared.get(c.name) ?? []), { key: s.key, label: `${sceneLabel(s, numbered)} ${headingLabel(s)}` }]);
    }
  }
  let ids = new Map<string, string>();
  try {
    const r = await apiFetch<{ characters?: { id: string; canonicalName: string }[] }>(session, `/v1/projects/${session.projectId}/characters`);
    if (r.ok) ids = new Map((r.body.characters ?? []).map((c) => [c.canonicalName, c.id]));
  } catch { /* cards without ids cannot open a profile; they still show */ }
  return [...shared.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([n, list]) => ({ id: ids.get(n) ?? null, name: n, shared: list }));
}

/** The studio's measurement categories, as chips to the measurement library (the tab's earlier head). */
async function MeasurementCategories(): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  try {
    const r = await apiFetch<{ categories?: { id: string; name: string }[] }>(session, '/v1/measurement-categories');
    const list = r.ok ? r.body.categories ?? [] : [];
    if (list.length === 0) return null;
    return (
      <div className="tlib__chips" aria-label="Measurement categories" data-testid="measurement-category-chips">
        {list.map((c) => <Link key={c.id} className="tlib__chip" href="/measurements/specs">{c.name}</Link>)}
      </div>
    );
  } catch {
    return null;
  }
}
