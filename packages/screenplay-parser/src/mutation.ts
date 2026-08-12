/**
 * Mutation switches, for measuring the CORPUS rather than the parser.
 *
 * `pnpm corpus:mutate` disables one mechanism at a time and re-runs the whole
 * corpus. If nothing fails, that mechanism is untested: the corpus contains no
 * document that depends on it, and it could be deleted tomorrow with a green
 * board. A suite at 1.000 tells you nothing about what it would catch, and
 * this is how you find out.
 *
 * PRODUCTION IMPACT: none. The set is empty unless a test populates it, and
 * every check is a Set lookup on an empty Set. It lives in src/ rather than
 * test/ only because the code being mutated lives here; nothing writes to it
 * outside the mutation runner.
 */

const disabled = new Set<string>();

/** True when this mechanism is currently mutated out. */
export function isDisabled(id: string): boolean {
  return disabled.size > 0 && disabled.has(id);
}

/**
 * Run `fn` with one mechanism disabled, then restore.
 *
 * AWAITS a returned promise before restoring. A synchronous `finally` re-enables
 * the mechanism while the corpus sweep is still running, so every mutation
 * reports GUARDED-or-not for a document that was never actually mutated. The
 * first run of this harness did exactly that and reported 11 of 12 UNGUARDED,
 * which was a bug in the harness rather than a fact about the corpus.
 */
export async function withDisabled<T>(id: string, fn: () => T | Promise<T>): Promise<T> {
  disabled.add(id);
  try {
    return await fn();
  } finally {
    disabled.delete(id);
  }
}
