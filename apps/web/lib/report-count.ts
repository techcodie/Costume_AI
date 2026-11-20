/**
 * What a Reports card says of its count. A KEY THE COUNTS DID NOT CARRY WAS
 * NOT READ — it is not zero. `?? 0` on the Reports page printed "0 exist" for
 * a count nobody read, the assertion-that-cannot-fail shape CLAUDE.md names,
 * rendered for a person instead of a test.
 */
export function reportCountText(n: number | undefined): { text: string; unread: boolean } {
  if (typeof n !== 'number') return { text: 'Could not be read', unread: true };
  return { text: `${n} ${n === 1 ? 'exists' : 'exist'}`, unread: false };
}
