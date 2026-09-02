/**
 * WHAT COMMIT THIS DEV SERVER STARTED AT, AND WHEN.
 *
 * ── WHY THIS EXISTS ──
 *
 * A `next-server` ran for FOUR DAYS against a `.next` that had been deleted
 * underneath it. Every route added after it started — six of them, all of
 * `/characters` and all of `/measurements` — answered
 * `ChunkLoadError: Loading chunk app/characters/page failed`, and the browser
 * showed only the 404. Nothing on screen said the server was old. The
 * diagnosis needed process start times and file mtimes from a terminal, for a
 * fact the page could have stated.
 *
 * This is the dev-side twin of a deployed-commit endpoint: the running process
 * says which commit it is, so "my page 404s" and "your server predates the
 * page" stop looking the same.
 *
 * ── READ AT BOOT, AND THAT IS LOAD-BEARING ──
 *
 * Not from a file anyone edits, and not from a build-time constant — either
 * would go stale exactly when the server does, which is the case this is for.
 *
 * Two details make "at boot" true rather than approximately true:
 *
 *   1. `process.uptime()` for the start time, NOT `Date.now()` at module load.
 *      Next re-evaluates route modules on hot reload, so a module-load
 *      timestamp would refresh itself on every edit and read "just now" on a
 *      server that had been up for days — reporting freshness as a side effect
 *      of the thing it exists to detect.
 *
 *   2. The git read is cached on `globalThis`, which survives module
 *      re-evaluation within one process. Re-reading it would show the CURRENT
 *      HEAD on a stale server: the newest possible SHA beside the oldest
 *      possible build, which is worse than saying nothing.
 *
 * So both values describe the PROCESS, and they go stale together with it.
 */
import { execFileSync } from 'node:child_process';

export interface DevServerIdentity {
  /** Short SHA of HEAD when this process booted, or null if git could not be read. */
  sha: string | null;
  /** Branch at boot, for the common case of "wrong branch checked out". */
  branch: string | null;
  /** ISO timestamp of PROCESS start, derived from uptime. */
  startedAt: string;
}

/**
 * One slot per process. A symbol registered globally so a second copy of this
 * module — Next loads route code more than once — finds the same answer rather
 * than minting a second, later one.
 */
const SLOT = Symbol.for('costume.devServerIdentity');

function git(...args: string[]): string | null {
  try {
    /*
     * `execFileSync`, not `execSync`: no shell, so nothing here can be made to
     * interpret a string. The arguments are literals, but a dev-only surface is
     * still a surface and this costs nothing.
     */
    return execFileSync('git', args, { encoding: 'utf8', timeout: 2_000 }).trim() || null;
  } catch {
    // A checkout without git, or git not on PATH. The banner degrades to the
    // start time, which is still most of the value.
    return null;
  }
}

export function devServerIdentity(): DevServerIdentity {
  const store = globalThis as typeof globalThis & { [SLOT]?: DevServerIdentity };
  if (store[SLOT] === undefined) {
    store[SLOT] = {
      sha: git('rev-parse', '--short', 'HEAD'),
      branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    };
  }
  return store[SLOT];
}
