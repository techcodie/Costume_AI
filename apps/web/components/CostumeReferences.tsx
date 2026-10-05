/**
 * THE CHARACTER'S REFERENCE IMAGES, BESIDE THE LOOK BEING BUILT.
 *
 * A designer fills in a look — name, variation, scene, colours, fabric — and
 * the thing they are working FROM is a picture. It was two routes away, on
 * /moodboards, which means it was in another tab or in their head.
 *
 * ── IT READS THE BOARDS, IT DOES NOT HOLD IMAGES OF ITS OWN ──
 *
 * No second upload control here, deliberately. This product keeps two kinds of
 * image apart and says so: moodboard images are HUMAN UPLOADS, and
 * `costume_images` (migration 0026) are GENERATED renders carrying a prompt, a
 * cost and provenance. `app/moodboards/page.tsx` states the distinction in as
 * many words — "NOT costume_images. Every image on a board is a human upload".
 * A second uploader on this panel would blur that line within a week, and the
 * boards are already bound to a character, which is what a costume belongs to.
 *
 * It also means a Pinterest import, if one is ever built, lands on the board
 * and arrives here for free rather than needing a path of its own.
 *
 * ── WHAT IT DOES NOT CLAIM ──
 *
 * These are the CHARACTER'S references, not this look's. Nothing here is
 * attached to the costume on screen, and the heading says so rather than
 * letting proximity imply it. Pinning one to a specific look needs somewhere
 * to store that link — a migration and an API route, both of which are Ritik's
 * — so it is proposed rather than assumed. Until then, implying a link this
 * data does not have would be the placeholder-that-looks-like-data failure
 * `apps/web/README.md` rule 3 names.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import type { Moodboard } from '../lib/api';

type Phase = 'loading' | 'ready' | 'failed';

/** Bytes as a reader thinks of them. Never a bare number. */
function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CostumeReferences({ characterId, characterName }: {
  characterId: string;
  characterName: string;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [boards, setBoards] = useState<Moodboard[]>([]);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    try {
      const response = await fetch('/api/moodboards');
      /* A 500 IS NOT AN EMPTY BOARD LIST. `apiFetch` answers a failed read
         with ok:false rather than throwing, and treating that as "no
         references" is the defect unreadable-is-not-empty.spec.ts exists
         for. */
      if (!response.ok) { setPhase('failed'); return; }
      const body = await response.json() as { moodboards?: Moodboard[] };
      setBoards(body.moodboards ?? []);
      setPhase('ready');
    } catch {
      setPhase('failed');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const mine = boards.filter(
    (b) => b.subjectKind === 'character' && b.characterId === characterId,
  );
  const images = mine.flatMap((b) => b.images.map((i) => ({ image: i, board: b.name })));

  return (
    <section className="editor__refs" data-testid="costume-references">
      <div className="editor__refs-label">REFERENCE</div>

      {phase === 'loading' ? (
        <p className="editor__empty" data-testid="refs-loading">Reading the boards…</p>
      ) : null}

      {phase === 'failed' ? (
        <div className="editor__refs-failed" data-testid="refs-failed">
          <b>The boards could not be read.</b>{' '}
          This is a failed request, not a statement about {characterName}&rsquo;s references.
          <button
            type="button" className="button button--sm button--ghost"
            data-testid="refs-retry" onClick={() => { void load(); }}
          >
            Try again
          </button>
        </div>
      ) : null}

      {phase === 'ready' && images.length === 0 ? (
        <p className="editor__empty" data-testid="refs-empty">
          No reference images for {characterName} yet. Add them on a moodboard bound to
          this character and they appear here.
        </p>
      ) : null}

      {phase === 'ready' && images.length > 0 ? (
        <>
          <ul className="editor__refs-grid" data-testid="refs-grid">
            {images.map(({ image, board }) => (
              <li key={image.id} className="editor__ref" data-testid="costume-reference">
                {image.available && image.url !== null ? (
                  <img
                    className="editor__ref-img"
                    src={image.url}
                    /* The board names the subject; "image" would name nothing. */
                    alt={`Reference for ${characterName}, from the board ${board}`}
                    loading="lazy"
                  />
                ) : (
                  /* A ROW WITHOUT ITS OBJECT IS A STATE, NOT A BROKEN IMG. */
                  <span className="editor__ref-missing" data-testid="ref-missing">
                    stored, not readable
                  </span>
                )}
                <span className="editor__ref-meta" data-testid="ref-meta">
                  <b>{board}</b>
                  {' · '}{image.mediaType.replace('image/', '')}
                  {' · '}{size(image.byteSize)}
                </span>
              </li>
            ))}
          </ul>
          <p className="editor__refs-note" data-testid="refs-note">
            {characterName}&rsquo;s references, from{' '}
            <b>{mine.length}</b> board{mine.length === 1 ? '' : 's'}. These belong to the
            character, not to the look on screen — nothing here is attached to a costume yet.
          </p>
        </>
      ) : null}
    </section>
  );
}
