/** A character's profile — Identity & Contact: the profile fields, linked actors’ contact, the production, and the scenes this character is in with their INT/EXT and day/night counts from the breakdown. */
import { notFound } from 'next/navigation';

import { CharacterProfileFrame } from '../../../../components/CharacterProfileFrame';
import { PageShell } from '../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { loadCharacterPage } from '../../../../lib/character-page';
import { ActorContact, ProfileForm } from '../../../../components/CharacterProfile';
import Link from 'next/link';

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
      <CharacterProfileFrame character={character} profile={profile} tab="identity">
        <div className="dhome__stack">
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
                    {tally((s) => s.intExt).map(([k, n]) => `${k} ${n}`).join(' · ')} — {tally((s) => s.timeOfDay).map(([k, n]) => `${k} ${n}`).join(' · ')}
                  </p>
                  <ul data-testid="identity-scene-list">
                    {mine.map((s) => (
                      <li key={s.key} data-scene={s.key}>
                        <Link href={`/scene?scene=${encodeURIComponent(s.key)}`}>{s.identifierFrom === 'printed' ? s.identifier : `#${s.identifier}`}</Link> {s.slug}
                      </li>
                    ))}
                  </ul>
                </>
              );
            })()}
          </section>
        </div>
      </CharacterProfileFrame>
    </PageShell>
  );
}
