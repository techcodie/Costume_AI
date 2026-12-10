/**
 * The item a bare address reopens: the one changed last, chosen by its own `updatedAt` and never by where it sits in
 * the list the API returned (a list somebody else sorts — CLAUDE.md: address a row by identity, not position). Equal
 * times fall to the larger id, so the choice does not depend on the order either. An unreadable time is skipped.
 * Null when there is nothing. Used by /video-analysis and /designer/mou.
 */
export function latestChanged<T extends { id: string; updatedAt: string }>(items: readonly T[]): T | null {
  let best: T | null = null;
  let bestAt = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const at = Date.parse(item.updatedAt);
    if (!Number.isFinite(at)) continue;
    if (best === null || at > bestAt || (at === bestAt && item.id > best.id)) { best = item; bestAt = at; }
  }
  return best;
}
