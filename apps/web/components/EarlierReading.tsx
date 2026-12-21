/**
 * A NAME ONLY AN EARLIER READING PRINTED, SAID IN PLACE OF ITS SCENE COUNT.
 *
 * A re-read keeps every character row it does not print any more (apps/api/src/cast/in-script.ts), with the scene
 * count it had then. Drawn as "12 scenes" that count is a statement about the script as it reads now, and false. So
 * every surface that draws a roster row's scenes draws this instead for a LEFT BEHIND row — all of them, because a
 * marker on some and not others teaches a reader that an unmarked count is current.
 */
import { EARLIER_ONLY } from '../lib/api';

export function EarlierReading(): React.ReactElement {
  return (
    <span className="earlier-reading" data-testid="earlier-reading"
      title="The script as it reads now does not print this name; an earlier reading of it did.">
      {EARLIER_ONLY}
    </span>
  );
}
