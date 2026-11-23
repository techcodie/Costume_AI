'use client';

/**
 * A CHARACTER'S LOOKS IN THE PROFILE HERO (preview36 `cp-looks`, the hero's
 * look thumbnails) — each look's picture where its review has one, and where
 * it has none the look sketch the cast portal draws (components/LookSketch.tsx,
 * D43), coloured from the look's own palette. Never initials standing in for
 * a costume.
 *
 * A sketch is never presented as a photograph: each drawing's accessible name
 * says it is a sketch, and because a 46px thumbnail cannot hold the sketch's
 * caption, the strip says it once, in words, whenever it shows any.
 */
import Link from 'next/link';

import { hrefFor } from '../lib/entities';
import type { LookSketchFacts } from '../lib/look-sketch';
import { LookSketch } from './LookSketch';
import { Monogram } from './Monogram';
import { ServerImage } from './ServerMedia';

export interface HeroLook {
  costumeId: string;
  name: string;
  /** '' when the look has no picture. */
  pictureFileId: string;
  /** Null only when the look reviews could not be read: then nothing is known to draw from. */
  sketch: LookSketchFacts | null;
}

export function CharacterLookThumbs({ characterId, looks }: { characterId: string; looks: readonly HeroLook[] }): React.ReactElement | null {
  if (looks.length === 0) return null;
  const sketches = looks.some((l) => l.pictureFileId === '' && l.sketch !== null);
  return (
    <div className="cprof__look-strip">
      <ul className="cprof__looks" aria-label="Looks" data-testid="profile-looks">
        {looks.map((l) => (
          <li key={l.costumeId} data-testid="profile-look" data-look={l.costumeId}
            data-shows={l.pictureFileId !== '' ? 'picture' : l.sketch !== null ? 'sketch' : 'unread'}>
            <Link className="cprof__look" href={hrefFor('character', characterId, { query: { costume: l.costumeId } })} title={l.name}>
              {l.pictureFileId !== '' ? <ServerImage fileId={l.pictureFileId} alt={l.name} className="cprof__look-pic" />
                : l.sketch !== null ? <LookSketch name={l.name} sketch={l.sketch} size="sm" />
                  : <Monogram name={l.name} size="sm" />}
            </Link>
          </li>
        ))}
      </ul>
      {sketches ? <span className="cprof__look-note" data-testid="profile-looks-sketch-note">Sketches from each look&rsquo;s colours, where a look has no picture yet</span> : null}
    </div>
  );
}
