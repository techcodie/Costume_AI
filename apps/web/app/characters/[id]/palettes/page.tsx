/** A character's profile — Colour Palettes: palette cards by kind with swatches; a scene palette names its scene by derived key. */
import { notFound } from 'next/navigation';

import { CharacterProfileFrame } from '../../../../components/CharacterProfileFrame';
import { PageShell } from '../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { loadCharacterPage } from '../../../../lib/character-page';
import { Palettes } from '../../../../components/CharacterProfile';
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
  void actors; void breakdown;
  return (
    <PageShell active="characters" title={<>Characters <em>Costume File</em></>} crumb={character.projectTitle} item={character.canonicalName}>
      <CharacterProfileFrame character={character} profile={profile} tab="palettes">
        <Palettes characterId={character.id} scenes={breakdown.kind !== 'ready' ? [] : breakdown.value.scenes
          .filter((s) => character.appearances.some((a) => a.sceneId === s.id))
          .map((s) => ({ key: s.key, label: `${sceneLabel(s)} ${s.slug}` }))} />
      </CharacterProfileFrame>
    </PageShell>
  );
}
