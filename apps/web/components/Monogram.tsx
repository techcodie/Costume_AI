/**
 * MONOGRAM — initials on a token colour, picked by a hash of the name.
 *
 * Where the design shows a photograph of a person or a business and nobody has
 * uploaded one, this stands in. Never a stock photograph, never a stranger's
 * face. The same name always gets the same colour, so a workshop is
 * recognisable across the library, its profile and an order.
 */
import { MONOGRAM } from '../lib/tokens';

export function initials(name: string): string {
  // A word in brackets is a note on the name, not part of it: "Kabir Sen (demo)" is KS, never "K(".
  const words = name.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w) && !/^\(.*\)$/.test(w));
  const first = words[0]?.[0] ?? '?';
  const second = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : (words[0]?.[1] ?? '');
  return `${first}${second}`.toUpperCase();
}

/** A stable small hash, so the colour is a function of the name alone. */
export function monogramIndex(name: string): number {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return h % MONOGRAM.length;
}

export function Monogram({ name, size = 'md' }: {
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'fill';
}): React.ReactElement {
  return (
    <span
      className={`monogram monogram--${size}`}
      style={{ background: `var(--monogram-${monogramIndex(name) + 1})` }}
      aria-hidden="true"
      data-testid="monogram"
    >
      {initials(name)}
    </span>
  );
}
