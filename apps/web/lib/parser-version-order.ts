/**
 * Which way a stored parser version differs from the running one.
 *
 * `isStale` on the API is an exact string compare, and rightly: ANY difference
 * means the stored breakdown is not what this parser would make. But the banner
 * used to read every difference as "older", and said scene boundaries "may have
 * improved since". After a rollback the stored version is the NEWER one — a
 * script re-parsed on the release that was rolled back — and re-parsing it
 * would read the file with the older parser. Saying "improved" there points a
 * person at a downgrade.
 *
 * So the direction is decided from the leading `major.minor.patch`, and
 * anything that does not start with one is `unknown` rather than guessed.
 * A suffix after the triplet (`0.0.1-old`) is ignored for ordering; two
 * versions with the same triplet and different suffixes are `unknown` too.
 */
export type ParserVersionOrder = 'older' | 'newer' | 'unknown';

const TRIPLET = /^(\d+)\.(\d+)\.(\d+)/;

function triplet(v: string): [number, number, number] | null {
  const m = TRIPLET.exec(v.trim());
  if (m === null) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** How `stored` relates to `current`: `older` means the running parser is the later one. */
export function parserVersionOrder(stored: string, current: string): ParserVersionOrder {
  const a = triplet(stored);
  const b = triplet(current);
  if (a === null || b === null) return 'unknown';
  for (let i = 0; i < 3; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x < y) return 'older';
    if (x > y) return 'newer';
  }
  return 'unknown';
}
