'use client';

/**
 * Sir's 7 December Community header on the Designer directory (/graphic-designers):
 * the same head the Discussion room draws, with "Designer directory" chosen.
 * Its own `sv-own` box, so his reset rules reach only the head and not the
 * directory under it.
 */
import { CommunityHead, usePresence } from './CommunityHead';

export function CommunityDirectoryHead(): React.ReactElement {
  const presence = usePresence();
  return (
    <div className="sv-sup sv-cup sv-own s7-head" data-testid="s7-directory-head">
      <CommunityHead view="dir" presence={presence} />
    </div>
  );
}
