'use client';

/**
 * A PIN'S PICTURE on sir's Pinterest mood board (PinterestBoards.tsx, MoodBoardPlan.tsx), one renderer for every place
 * a pin is drawn.
 *
 *   - A picture the studio holds: the picture, with the reference watermark beside it (0227). The mark is a sibling,
 *     not a wrapper, so sir's layout — which positions the <img> inside its own tile — is unchanged.
 *   - A pin kept as a link (0227): Pinterest's own embed where there is room (`embed`), a plain label in a small cover
 *     (`cover`). Never watermarked: Pinterest's rules forbid marking a pin.
 *   - A pin.it link or no link: said in words, never an empty frame.
 */
import { titleOf, type Pin } from '../../lib/mood-board';
import { PinterestEmbed } from '../PinterestEmbed';
import { ReferenceMark } from '../ReferencePictures';
import { ServerImage } from '../ServerMedia';

export function PinImage({ pin, mode = 'cover' }: { pin: Pin; mode?: 'cover' | 'embed' }): React.ReactElement {
  if (pin.fileId !== null) {
    return <><ServerImage fileId={pin.fileId} alt={titleOf(pin)} /><ReferenceMark /></>;
  }
  if (pin.kind === 'pin' && pin.pinEmbed !== null) {
    return mode === 'embed'
      ? <PinterestEmbed url={pin.pinEmbed} kind="pin" title={titleOf(pin)} />
      : <span className="sv-mbe" data-testid="mb-pin-on-pinterest">Pinterest pin</span>;
  }
  return <span className="sv-mbe">{pin.pinUrl === null ? 'No picture yet' : 'Pinterest pin · open it on Pinterest'}</span>;
}

/** True when this pin is drawn by Pinterest's embed rather than from a picture the studio holds. */
export const isEmbedded = (pin: Pin): boolean => pin.fileId === null && pin.kind === 'pin' && pin.pinEmbed !== null;
