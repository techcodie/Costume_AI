/**
 * THE CONTEXT BAR (design 5315–5339): the production you are in, as chips —
 * House · Type · Genre · Director · Members.
 *
 * Every chip is a stored field of the production, or a count of stored rows. A
 * field nobody has filled in is LEFT OUT, never filled: a chip reading
 * "Director —" would be a placeholder that looks like data, and one reading a
 * plausible name would be worse. When nothing is known, the bar does not render.
 *
 * The design's "● Live sync" chip is not copied. Nothing here syncs live; pages
 * read on load.
 *
 * Rendered on the server by `PageShell`, from the reads it already makes.
 */
import Link from 'next/link';

export interface ContextBarFacts {
  house: string | null;
  typeLabel: string | null;
  genre: string[];
  director: string | null;
  /** Null when the count could not be read: then no chip, never a 0. */
  members: number | null;
}

export function ContextBar({ facts }: { facts: ContextBarFacts }): React.ReactElement | null {
  const chips: React.ReactNode[] = [];
  if (facts.house !== null) {
    chips.push(
      <Link key="house" href="/houses" className="ctxbar__chip is-link" data-testid="ctxbar-house">
        <span className="ctxbar__label">House</span>
        <span className="ctxbar__value">{facts.house}</span>
      </Link>,
    );
  }
  if (facts.typeLabel !== null) {
    chips.push(
      <Link key="type" href="/content" className="ctxbar__chip is-link" data-testid="ctxbar-type">
        <span className="ctxbar__label">Type</span>
        <span className="ctxbar__value">{facts.typeLabel}</span>
      </Link>,
    );
  }
  if (facts.genre.length > 0) {
    chips.push(
      <span key="genre" className="ctxbar__chip" data-testid="ctxbar-genre">
        <span className="ctxbar__label">Genre</span>
        <span className="ctxbar__value">{facts.genre.join(', ')}</span>
      </span>,
    );
  }
  if (facts.director !== null) {
    chips.push(
      <span key="director" className="ctxbar__chip" data-testid="ctxbar-director">
        <span className="ctxbar__label">Director</span>
        <span className="ctxbar__value">{facts.director}</span>
      </span>,
    );
  }
  if (facts.members !== null) {
    chips.push(
      <span key="members" className="ctxbar__chip" data-testid="ctxbar-members">
        <span className="ctxbar__label">Members</span>
        <span className="ctxbar__value ctxbar__mono">{facts.members}</span>
      </span>,
    );
  }
  if (chips.length === 0) return null;
  return (
    <div className="ctxbar" data-testid="ctxbar" aria-label="This production">
      {chips}
    </div>
  );
}
