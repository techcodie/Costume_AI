/**
 * SYNTHETIC-SCRIPT CHECKER — the command. The functions are in grade.mts.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/synthetic/check.mts
 *   ... check.mts a-action-thriller d-shooting-script     only these scripts
 *   ... check.mts --diffs 12                              differences shown per row (default 5)
 *   ... check.mts --json                                  everything, machine-readable
 *   ... check.mts --time                                  add the parser's own parse time (stats.parseMs)
 *   ... check.mts --strict                                exit 1 on any difference
 *
 * Exit codes: 0 every file parsed or failed as a finding; 1 a truth file is
 * malformed or a listed format is missing on disk; with --strict, 1 on any
 * difference.
 *
 * This file runs the checker UNCONDITIONALLY and exports nothing. A guard of
 * the form "run only if this file is the entry point" compares the path the
 * command was started by with the module's real path; started through a
 * symlink (a checkout under /tmp, which macOS links to /private/tmp, or one
 * reached through a symlinked directory) the two differ, and the command
 * printed nothing and exited 0 even with --strict. Keeping the
 * functions in another file leaves no condition to get wrong. Import
 * grade.mts, never this file.
 */
import { main } from './grade.mjs';

main().then(
  (code) => { process.exitCode = code; },
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  },
);
