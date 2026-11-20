/**
 * Where a screen's records could not be read, it says so — never an empty
 * list (Update 5, Prompt 3; replaces `PreviewNote` on the screens that moved
 * to the server, which said "kept in this browser").
 */
import type { PreviewState } from '../lib/use-preview-doc';

export function RecordNote({ state, what }: { state: PreviewState; what?: string }): React.ReactElement | null {
  if (state !== 'unavailable') return null;
  return (
    <p className="pvw__note is-refused" role="alert" data-testid="record-unread">
      {what === undefined ? 'This could not be read' : `${what} could not be read`} — refresh to try again.
    </p>
  );
}
