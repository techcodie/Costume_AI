/**
 * EVERY DECLARED TURBO TASK MUST BE IMPLEMENTED BY AT LEAST ONE PACKAGE.
 *
 * ── THE THING THIS EXISTS FOR ──
 *
 * `turbo run <task>` against a task no package implements prints
 *
 *     WARNING  No tasks were executed as part of this run.
 *     Tasks:    0 successful, 0 total
 *
 * and **exits 0**. On a terminal that is a green run. In a CI step it is a
 * green step. In a report it is a word that means nothing.
 *
 * `lint` had been in that state since the monorepo was scaffolded: declared in
 * turbo.json, in the root package.json, implemented by none of the five
 * packages, and passing every time anybody ran it.
 *
 * ── WHY A GUARD RATHER THAN JUST FIXING LINT ──
 *
 * Because the shape is easy to reproduce by accident and impossible to notice.
 * Adding a task to turbo.json is one line; implementing it in a package is a
 * separate edit in a separate file, and forgetting the second produces a
 * command that succeeds. The next one will not be `lint`, and nobody will spot
 * it either — a green is not read twice.
 *
 * ── WHAT IT DOES NOT CHECK ──
 *
 * That a task does anything USEFUL. `lint` implemented as `echo ok` would pass
 * this and deserve to fail. Stated because a guard read as covering more than
 * it does is how the last several got through: this one checks that a declared
 * task has an implementer, and nothing else.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const ESC = String.fromCharCode(27);
const red = (s: string) => `${ESC}[31m${s}${ESC}[0m`;
const dim = (s: string) => `${ESC}[2m${s}${ESC}[0m`;

interface PackageJson { name?: string; scripts?: Record<string, string> }

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

/**
 * Read the workspace globs from pnpm-workspace.yaml WITHOUT a YAML parser.
 *
 * The file is a two-line list and adding a dependency to read it would be a
 * worse trade than a five-line reader. If it ever grows a shape this cannot
 * read, the empty result fails loudly below rather than passing quietly —
 * which is the failure mode this whole file is about.
 */
function workspaceGlobs(): string[] {
  const file = path.join(ROOT, 'pnpm-workspace.yaml');
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim().replace(/^['"]|['"]$/g, ''));
}

function packageDirs(): string[] {
  const dirs: string[] = [];
  for (const glob of workspaceGlobs()) {
    // Only the `dir/*` shape is used here, which is all this workspace has.
    const base = glob.replace(/\/\*+$/, '');
    const full = path.join(ROOT, base);
    if (!existsSync(full)) continue;
    if (glob === base) { dirs.push(full); continue; }
    for (const entry of readdirSync(full, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(path.join(full, entry.name, 'package.json'))) {
        dirs.push(path.join(full, entry.name));
      }
    }
  }
  return dirs;
}

const turbo = readJson<{ tasks?: Record<string, unknown>; pipeline?: Record<string, unknown> }>(
  path.join(ROOT, 'turbo.json'),
);
const tasks = Object.keys(turbo.tasks ?? turbo.pipeline ?? {});

const dirs = packageDirs();
if (dirs.length === 0) {
  process.stdout.write(red('  found no workspace packages — this check cannot run\n'));
  process.exit(1);
}

const implementers = new Map<string, string[]>();
for (const dir of dirs) {
  const pkg = readJson<PackageJson>(path.join(dir, 'package.json'));
  for (const task of tasks) {
    if ((pkg.scripts ?? {})[task] !== undefined) {
      implementers.set(task, [...(implementers.get(task) ?? []), pkg.name ?? dir]);
    }
  }
}

let failed = false;
for (const task of tasks) {
  const who = implementers.get(task) ?? [];
  if (who.length === 0) {
    failed = true;
    process.stdout.write(red(`  ${task}: DECLARED IN turbo.json, IMPLEMENTED BY NOTHING\n`));
    process.stdout.write(red(
      `      \`turbo run ${task}\` exits 0 having executed nothing, which is `
      + 'indistinguishable from success. Implement it or remove it.\n',
    ));
  } else {
    process.stdout.write(`  ${task}: ${who.length} package${who.length === 1 ? '' : 's'}\n`);
  }
}

if (failed) {
  process.stdout.write(red('\n  EMPTY TASK CHECK FAILED\n'));
  process.exit(1);
}
process.stdout.write(dim(`\n  every one of ${tasks.length} turbo tasks has an implementer\n`));
