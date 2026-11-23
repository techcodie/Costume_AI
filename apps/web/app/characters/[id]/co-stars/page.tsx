/** A character's profile — Co-stars: the existing co-star list, cards with a side panel (quick measurements, shared scenes, actor, full profile), and preview36's style pairing. */
import { notFound } from 'next/navigation';

import { CharacterProfileFrame } from '../../../../components/CharacterProfileFrame';
import { PageShell } from '../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { loadCharacterPage } from '../../../../lib/character-page';
import type { ExportScene } from '../../../../lib/breakdown-export';
import type { Session } from '../../../../lib/api';
import { CoStarCards, type CoStar } from '../../../../components/CharacterProfile';
import { CoStars } from '../../../../components/CoStars';
import { StylePairing } from '../../../../components/StylePairing';
import { apiFetch } from '../../../../lib/proxy';
import { sceneLabel } from '../../../../lib/entities';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const page = await loadCharacterPage(id, true);
  if (page.state === 'not-found') notFound();
  if (page.state !== 'ready') {
    return (
      <PageShell active="characters" title={<>Characters <em>Costume File</em></>} crumb={page.state === 'no-session' ? 'not signed in' : 'unreachable'}>
        {page.state === 'no-session' ? <NoSession /> : <ApiUnreachable what="this character's profile." />}
      </PageShell>
    );
  }
  const { character, profile, actors, breakdown } = page;
  void actors;
  const coStars = await coStarsOf(page.session, character.canonicalName, breakdown.kind === 'ready' ? breakdown.value.scenes : []);
  return (
    <PageShell active="characters" title={<>Characters <em>Costume File</em></>} crumb={character.projectTitle} item={character.canonicalName}>
      <CharacterProfileFrame character={character} profile={profile} tab="co-stars">
        <CoStars character={character.canonicalName} source={breakdown.kind === 'ready' ? { kind: 'ready', breakdown: breakdown.value } : breakdown.kind === 'failed' ? { kind: 'failed' } : { kind: 'no-script' }} />
        <CoStarCards coStars={coStars} />
        {/* preview36's style pairing, computed from the saved palettes — no model (components/StylePairing.tsx). */}
        <StylePairing
          character={{ id: character.id, name: character.canonicalName }}
          coStars={coStars.flatMap((c) => (c.id === null ? [] : [{ id: c.id, name: c.name, shared: c.shared }]))}
        />
      </CharacterProfileFrame>
    </PageShell>
  );
}

/** Who shares a scene, by the parser's cast lists; each matched to a roster id by its printed name. */
async function coStarsOf(session: Session, name: string, scenes: ExportScene[]): Promise<CoStar[]> {
  const shared = new Map<string, { key: string; label: string }[]>();
  for (const s of scenes) {
    if (!s.cast.some((c) => c.name === name)) continue;
    for (const c of s.cast) {
      if (c.name === name) continue;
      shared.set(c.name, [...(shared.get(c.name) ?? []), { key: s.key, label: `${sceneLabel(s)} ${s.slug}` }]);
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
