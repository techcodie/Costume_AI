/** A character's profile — Moodboard: this character’s board images, in masonry, through the existing moodboard read. */
import { notFound } from 'next/navigation';

import { CharacterProfileFrame } from '../../../../components/CharacterProfileFrame';
import { PageShell } from '../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { loadCharacterPage } from '../../../../lib/character-page';
import Link from 'next/link';

import { apiFetch, readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const page = await loadCharacterPage(id);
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
      <CharacterProfileFrame character={character} profile={profile} tab="moodboard">
        <CharacterBoards characterId={character.id} />
      </CharacterProfileFrame>
    </PageShell>
  );
}

interface Board { id: string; name: string; characterId: string | null; images: { id: string; url: string | null; available: boolean }[] }

async function CharacterBoards({ characterId }: { characterId: string }): Promise<React.ReactElement> {
  const session = await readSession();
  let boards: Board[] | null = null;
  if (session !== null) {
    try {
      const r = await apiFetch<{ moodboards?: Board[] }>(session, `/v1/projects/${session.projectId}/moodboards`);
      boards = r.ok ? (r.body.moodboards ?? []).filter((b) => b.characterId === characterId) : null;
    } catch { boards = null; }
  }
  const images = (boards ?? []).flatMap((b) => b.images.filter((i) => i.available && i.url !== null).map((i) => ({ ...i, board: b.name })));
  return (
    <section className="tprof__panel" data-testid="character-moodboard">
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Moodboard <span className="tprof__pill">{images.length}</span></h3>
        <Link className="button button--ghost button--sm" href="/moodboards">Open Moodboards</Link>
      </div>
      {boards === null ? <p className="tlib__error" role="alert">The boards could not be read.</p>
        : images.length === 0 ? <p className="tlib__empty" data-testid="character-moodboard-empty">No board images for this character yet.</p>
          : <div className="cprof__masonry">{images.map((i) => <img key={i.id} src={i.url ?? ''} alt={`From ${i.board}`} data-testid="character-moodboard-image" />)}</div>}
    </section>
  );
}
