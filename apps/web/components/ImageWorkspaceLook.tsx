'use client';

/**
 * THE IMAGE WORKSPACE, FOR A LOOK (sir's 14 Dec call: "upload a picture, put markers on it with notes, generate" as
 * THE way of working, brought into the costume workflow). Opened from a character (`/image-workspace?character=<id>`)
 * or one of their looks (`?costume=<id>`), the workspace says whose look its pictures are for, and a generated
 * picture can be attached to that look: it becomes the picture the look is reviewed on in Look review — the same
 * write as adding a picture there (PUT /api/look-reviews/costumes/<id>/picture).
 *
 * A character with several looks is asked which one. Nothing is attached to a look nobody chose.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { hrefFor } from '../lib/entities';

export interface LookFor { kind: 'costume' | 'character'; id: string }
export interface ChosenLook { costumeId: string; costumeName: string; characterId: string; characterName: string; projectId: string }

interface CharacterRead { id: string; canonicalName: string; projectId: string; costumes: { id: string; name: string; variationLabel: string | null }[] }
type Read = { state: 'reading' } | { state: 'unread'; why: string } | { state: 'read'; character: CharacterRead };

/** Look review, opened on this look. */
export const lookReviewHref = (l: ChosenLook): string =>
  hrefFor('production', l.projectId, { view: 'looks', query: { character: l.characterId, look: l.costumeId } });

const chosenOf = (c: CharacterRead, costumeId: string): ChosenLook | null => {
  const look = c.costumes.find((x) => x.id === costumeId);
  return look === undefined ? null : { costumeId: look.id, costumeName: look.name, characterId: c.id, characterName: c.canonicalName, projectId: c.projectId };
};

export function ImageWorkspaceLook({ target, chosen, onChoose }: {
  target: LookFor;
  chosen: ChosenLook | null;
  onChoose: (look: ChosenLook | null) => void;
}): React.ReactElement {
  const [read, setRead] = useState<Read>({ state: 'reading' });

  useEffect(() => {
    let live = true;
    void (async () => {
      let characterId: string | null = target.kind === 'character' ? target.id : null;
      if (target.kind === 'costume') {
        const r = await fetch(`/api/costumes/${encodeURIComponent(target.id)}`, { cache: 'no-store' }).catch(() => null);
        if (r === null || !r.ok) {
          if (live) setRead({ state: 'unread', why: r?.status === 404 ? 'That look is not in the production you are working on.' : 'The look could not be read just now. Refresh to try again.' });
          return;
        }
        characterId = ((await r.json()) as { characterId?: string }).characterId ?? null;
      }
      if (characterId === null) { if (live) setRead({ state: 'unread', why: 'The look could not be read just now. Refresh to try again.' }); return; }
      const c = await fetch(`/api/characters/${encodeURIComponent(characterId)}`, { cache: 'no-store' }).catch(() => null);
      if (c === null || !c.ok) {
        if (live) setRead({ state: 'unread', why: c?.status === 404 ? 'That character is not in the production you are working on.' : 'The character could not be read just now. Refresh to try again.' });
        return;
      }
      const character = await c.json() as CharacterRead;
      if (!live) return;
      setRead({ state: 'read', character });
      // The look it was opened from; or the character's ONLY look, which is no choice. Otherwise the person chooses.
      const only = character.costumes.length === 1 ? character.costumes.find(() => true)?.id ?? null : null;
      const pick = target.kind === 'costume' ? target.id : only;
      onChoose(pick === null ? null : chosenOf(character, pick));
    })();
    return () => { live = false; };
    // onChoose is the workspace's state setter, stable for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.kind, target.id]);

  return (
    <section className="iws__panel iws__for" aria-label="For a look" data-testid="iws-for" data-state={read.state}>
      {read.state === 'reading' ? <p className="know__hint" aria-busy="true">Reading the look…</p>
        : read.state === 'unread' ? <p className="prj__note" role="alert" data-testid="iws-for-unread">{read.why}</p>
          : (
            <>
              <h3 className="iws__title">For <span data-testid="iws-for-character">{read.character.canonicalName}</span></h3>
              {read.character.costumes.length === 0 ? (
                <p className="know__hint" data-testid="iws-for-no-looks">
                  {read.character.canonicalName} has no looks yet. Add one on <Link href={hrefFor('character', read.character.id)}>their page</Link>, then attach a picture to it here.
                </p>
              ) : (
                <label className="iws__for-pick">
                  <span>Look</span>
                  <select
                    className="phx__input"
                    value={chosen?.costumeId ?? ''}
                    onChange={(e) => onChoose(chosenOf(read.character, e.target.value))}
                    data-testid="iws-for-look"
                  >
                    <option value="" disabled>Choose a look</option>
                    {read.character.costumes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}{c.variationLabel === null || c.variationLabel === '' ? '' : ` · ${c.variationLabel}`}</option>
                    ))}
                  </select>
                </label>
              )}
              <p className="know__hint" data-testid="iws-for-line">
                {chosen === null
                  ? 'Choose the look, then attach a picture you generate to it: Look review shows it.'
                  : <>Attach a picture you generate to {chosen.costumeName}: Look review then shows it. <Link href={lookReviewHref(chosen)} data-testid="iws-for-review">Open in Look review</Link></>}
              </p>
            </>
          )}
    </section>
  );
}
