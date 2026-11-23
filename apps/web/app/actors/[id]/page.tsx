/**
 * AN ACTOR'S OWN PAGE (Update 5, Prompt 15b; Appendix H, the one new hub).
 *
 * The characters they play across this organisation's productions, their
 * Body view from their saved sizes (Prompt 14), their families, and — in the
 * Connected rail, inside the organisation only — their contact details.
 *
 * Read from the directory the Families tab already reads (`GET
 * /v1/performers`), matched by the actor's id; an id the directory does not
 * hold is "not found", whether it was removed or never this studio's.
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ActorBody, type ActorSizes } from '../../../components/ActorBody';
import { ConnectedLayout } from '../../../components/ConnectedPanel';
import { EntityChip } from '../../../components/EntityChip';
import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { isUuid } from '../../../lib/entities';
import { apiFetch, readSession, unreadable } from '../../../lib/proxy';
import type { Directory } from '../../../lib/sizes';

export const dynamic = 'force-dynamic';

export default async function ActorPage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  const title = <>Ac<em>tor</em></>;
  if (session === null) return <PageShell active="sizes" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  if (!isUuid(id)) notFound();
  let directory: Directory | null = null;
  let failed = false;
  try {
    const r = await apiFetch<Directory>(session, '/v1/performers');
    failed = unreadable(r) || !r.ok;
    directory = r.ok ? r.body : null;
  } catch {
    failed = true;
  }
  if (failed || directory === null) {
    return <PageShell active="sizes" title={title} crumb="Could not be read"><ApiUnreachable what="an actor who could not be read is not an actor who is gone." /></PageShell>;
  }
  const actor = directory.performers.find((p) => p.id === id);
  if (actor === undefined) notFound();
  const sizes = actor.savedSizes as unknown as ActorSizes | null;

  return (
    <PageShell active="sizes" title={<>{actor.name}</>} crumb="An actor, across your productions" item={actor.name}>
      <ConnectedLayout kind="performer" id={actor.id}>
        <div className="actr" data-testid="actor-page" data-performer={actor.id}>
          {actor.notes === null ? null : <p className="actr__notes">{actor.notes}</p>}
          <section className="actr__block" aria-labelledby="actr-plays">
            <h2 id="actr-plays" className="actr__title">Characters they play</h2>
            {actor.castAs.length === 0 ? <p className="actr__none" data-testid="actor-not-cast">Not cast in any of your productions yet.</p> : (
              <ul className="actr__list" data-testid="actor-plays">
                {actor.castAs.map((c) => (
                  <li key={c.characterId} data-character={c.characterId}>
                    <EntityChip kind="character" identity={c.characterId} label={c.characterName} testid="actor-plays-chip" />
                    <span className="actr__detail"> in <EntityChip kind="production" identity={c.projectId} label={c.projectTitle} testid="actor-plays-production" /></span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="actr__block" id="body" aria-labelledby="actr-body">
            <h2 id="actr-body" className="actr__title">Body</h2>
            <p className="actr__hint">Drawn from their saved sizes. Edit them on <Link href="/measurements/families">Sizes &amp; Measurements → Families</Link>.</p>
            <ActorBody sizes={sizes} />
          </section>
          <section className="actr__block" aria-labelledby="actr-families">
            <h2 id="actr-families" className="actr__title">Families</h2>
            {actor.groups.length === 0 ? <p className="actr__none">Not in a family.</p> : (
              <ul className="actr__list" data-testid="actor-families">
                {actor.groups.map((g) => (
                  <li key={g.id}><EntityChip kind="family" identity={g.id} label={g.name} testid="actor-family-chip" /></li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </ConnectedLayout>
    </PageShell>
  );
}
