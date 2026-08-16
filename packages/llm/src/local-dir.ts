/**
 * `<repo root>/.local/` — everything this machine produces and nobody else's
 * machine should see.
 *
 * ── WHY A DIRECTORY AND NOT A LINE IN .gitignore PER FILE ──
 *
 * The spend ledger was ignored by exact name and the mood-review answers were
 * ignored by exact name, and both rules were correct. The hazard is the file
 * that does not exist yet: the next local artefact gets a different name, no
 * rule matches it, and `git add -A` takes it. That is not hypothetical — it is
 * exactly how `design/uploads/` became a hole, and a planted decoy found that
 * one only because somebody went looking.
 *
 * So the unit of protection is the DIRECTORY, ignored whole. A new artefact is
 * safe because of where it is written, not because somebody remembered to add
 * a line. Safe by construction beats safe by diligence, because diligence is
 * the thing that runs out at 2am.
 *
 * Resolved by walking up to the workspace marker rather than counting `..`
 * segments: `src/` at dev time and `dist/` after a build sit at different
 * depths, and a relative count that is right in one is silently wrong in the
 * other — it would create a stray `.local/` in the wrong place rather than
 * fail, which is the worst way for this to be wrong.
 */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MARKER = 'pnpm-workspace.yaml';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Walks up from `from` to the directory holding the workspace marker. */
export function repoRoot(from: string = HERE): string {
  let dir = path.resolve(from);
  for (;;) {
    if (existsSync(path.join(dir, MARKER))) return dir;
    const up = path.dirname(dir);
    if (up === dir) {
      throw new Error(
        `Could not locate ${MARKER} above ${from}.\n` +
          '  .local/ is resolved relative to the workspace root, so this only ' +
          'happens when the package is running from outside the monorepo.',
      );
    }
    dir = up;
  }
}

/**
 * Absolute path to `<repo root>/.local/<name>`, creating the directory.
 *
 * Callers get a path they can append to immediately. `.local/` is gitignored
 * whole, so nothing written through here can be committed by accident.
 */
export function localPath(name: string): string {
  const dir = path.join(repoRoot(), '.local');
  mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}
