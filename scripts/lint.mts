/**
 * `pnpm lint` — DELIBERATELY UNIMPLEMENTED, AND IT SAYS SO BY FAILING.
 *
 * ── WHAT THIS REPLACED ──
 *
 * `lint` was `turbo run lint`, and no package in the workspace implemented a
 * `lint` script. Turbo answers that with
 *
 *     WARNING  No tasks were executed as part of this run.
 *     Tasks:    0 successful, 0 total
 *
 * and exit code 0. It had been in that state since the monorepo was
 * scaffolded — a command named after a check, running nothing, passing every
 * time.
 *
 * It never reached CI and never reached a report, which is luck rather than
 * design: the two commits that say "lint clean" mean `corpus:lint`, which is
 * real. Nothing prevented the next person from adding this one to a workflow.
 *
 * ── WHY UNIMPLEMENTED AND NOT IMPLEMENTED ──
 *
 * There is no linter here at all: no eslint, no config, no dependency. Adding
 * one properly is eslint plus typescript-eslint plus per-package config, then
 * a pass over five packages fixing whatever it flags — well over an hour, and
 * a large dependency tree added in a commit that is supposed to be about
 * honesty rather than about style rules.
 *
 * So this fails, loudly, with the reason. **An honest red beats a dishonest
 * green.** The word "lint" now cannot appear in a report meaning nothing,
 * because the command that produces it does not exit 0.
 *
 * Note what still holds the line in the meantime: `pnpm typecheck` runs `tsc`
 * across every package under strict mode, which is where most of what a linter
 * would catch here actually gets caught.
 */
import process from 'node:process';

const ESC = String.fromCharCode(27);
const red = (s: string) => `${ESC}[31m${s}${ESC}[0m`;
const dim = (s: string) => `${ESC}[2m${s}${ESC}[0m`;

process.stdout.write(red('\n  LINT IS NOT IMPLEMENTED, AND THIS IS THE HONEST ANSWER.\n\n'));
process.stdout.write(
  '  There is no linter configured in this repo — no eslint, no config, no\n'
  + '  dependency. This command used to be `turbo run lint`, which found no\n'
  + '  package implementing a `lint` script and EXITED 0. A command named after\n'
  + '  a check, running nothing, passing every time.\n\n'
  + '  Until a linter is actually wired up, this fails so the word cannot appear\n'
  + '  in a verification line meaning nothing.\n\n',
);
process.stdout.write(dim(
  '  What does run: `pnpm typecheck` (tsc, strict, every package),\n'
  + '  `pnpm test`, `pnpm test:no-skips`, `pnpm corpus`, `pnpm corpus:lint`.\n'
  + '  See docs/parser-design.md section 3.\n\n',
));

process.exit(1);
