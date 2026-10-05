/**
 * `pnpm stop` — tear down THIS checkout's servers and stack, and prove they are gone.
 *
 * ── WHY THIS EXISTS ──
 *
 * Finished sessions leave things running. Five node processes from an ended
 * session were alive 29+ hours holding 3100/3101; a dozen compose stacks were
 * up at once; the machine sat at load 8-13 and one full web suite took 54.8
 * minutes against a 20-26 minute baseline. `dev.mts` kills its two direct
 * children on SIGINT, but `tsx watch` and `next dev` are GRANDCHILDREN under
 * `pnpm --filter … exec`, so the listeners survive the parent.
 *
 * ── THE GUARD IS THE OWNING WORKTREE, NOT THE PORT ──
 *
 * "Something is listening on 3100" is a proxy. It made one session defer its
 * own run for an evening because the listener was its own previous run, and
 * it would equally let a session stop a neighbour's server that happened to
 * sit on the same port. The premise is "did THIS checkout start it", so that
 * is what is tested, two ways:
 *
 *   servers     every LISTENING process whose working directory is inside this
 *               checkout, plus its node/pnpm parents inside the checkout — the
 *               `pnpm exec` → `tsx watch` → server chain. Found through
 *               `lsof -d cwd`, never by port number or by process name alone.
 *   containers  every container compose labelled with
 *               `com.docker.compose.project.working_dir` = this checkout. Compose
 *               writes that label itself, from the directory it ran in, so a
 *               stack started here with ANY `COMPOSE_PROJECT_NAME` is found and
 *               a stack started from another worktree never is — even one that
 *               reused the same project name.
 *
 * The standing rule is that you never `docker rm` a container you did not
 * start. This never decides by name; it reads the label compose wrote and
 * stops only what compose started from here.
 *
 * ── DATA IS KEPT ──
 *
 * `docker compose down` without `--volumes`: containers go, the Postgres and
 * MinIO volumes stay, and the next `pnpm dev` finds its data. Pass `--volumes`
 * to drop them too. That is the one destructive option and it is never the
 * default.
 *
 * ── AND IT VERIFIES ──
 *
 * After stopping, both enumerations run again. Anything still present is a
 * failure with the survivor named, not a "stopped" that was not checked.
 */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const ROOT = realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const DROP_VOLUMES = process.argv.includes('--volumes');

const ESC = String.fromCharCode(27);
const red = (s: string) => `${ESC}[31m${s}${ESC}[0m`;
const dim = (s: string) => `${ESC}[2m${s}${ESC}[0m`;
const bold = (s: string) => `${ESC}[1m${s}${ESC}[0m`;

function sh(command: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(command, args, { encoding: 'utf8', cwd: ROOT });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/* ── servers ─────────────────────────────────────────────────────────────── */

const inside = (cwd: string): boolean => cwd === ROOT || cwd.startsWith(`${ROOT}${path.sep}`);

/** Working directory of a process, or null when lsof cannot say (gone, or not ours to read). */
function cwdOf(pid: number): string | null {
  const out = sh('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn']).stdout;
  const line = out.split('\n').find((l) => l.startsWith('n'));
  return line === undefined ? null : line.slice(1);
}

function parentOf(pid: number): number | null {
  const out = sh('ps', ['-o', 'ppid=', '-p', String(pid)]).stdout.trim();
  const ppid = Number(out);
  return Number.isInteger(ppid) && ppid > 1 ? ppid : null;
}

function commandOf(pid: number): string {
  return sh('ps', ['-o', 'comm=', '-p', String(pid)]).stdout.trim();
}

/** Processes this script must never touch: itself and everything above it. */
function ownAncestry(): Set<number> {
  const out = new Set<number>();
  let pid: number | null = process.pid;
  while (pid !== null && !out.has(pid)) {
    out.add(pid);
    pid = parentOf(pid);
  }
  return out;
}

interface Listener { pid: number; ports: number[] }

/** Every process listening on a TCP port, with the ports it holds. */
function listeners(): Listener[] {
  // -F fields: `p<pid>` opens a process record, `n<name>` is each socket's address.
  const out = sh('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn']).stdout;
  const byPid = new Map<number, Set<number>>();
  let current: number | null = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('p')) {
      current = Number(line.slice(1));
      if (!byPid.has(current)) byPid.set(current, new Set());
    } else if (line.startsWith('n') && current !== null) {
      const port = Number(line.slice(line.lastIndexOf(':') + 1));
      if (Number.isInteger(port)) byPid.get(current)?.add(port);
    }
  }
  return [...byPid.entries()].map(([pid, ports]) => ({ pid, ports: [...ports].sort((a, b) => a - b) }));
}

/**
 * The listeners this checkout owns, and the node/pnpm chain above each one as
 * far as it stays inside the checkout. The chain stops at anything that is not
 * a node-family process — a shell, an editor — so a terminal sitting at this
 * directory is never in the set.
 */
function ownedProcesses(): { listening: Listener[]; chain: number[] } {
  const protectedPids = ownAncestry();
  const listening = listeners().filter((l) => !protectedPids.has(l.pid) && inside(cwdOf(l.pid) ?? '/'));
  const chain = new Set<number>();
  for (const l of listening) {
    let pid = parentOf(l.pid);
    while (pid !== null && !protectedPids.has(pid) && !chain.has(pid)) {
      const cwd = cwdOf(pid);
      if (cwd === null || !inside(cwd)) break;
      if (!/^(node|pnpm|tsx|npm|npx)/.test(path.basename(commandOf(pid)))) break;
      chain.add(pid);
      pid = parentOf(pid);
    }
  }
  return { listening, chain: [...chain] };
}

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

async function stopServers(): Promise<boolean> {
  const { listening, chain } = ownedProcesses();
  if (listening.length === 0) {
    process.stdout.write(`  servers     ${dim('none listening from this checkout')}\n`);
    return true;
  }
  for (const l of listening) {
    process.stdout.write(`  servers     pid ${l.pid} on ${l.ports.join(', ')}  ${dim(commandOf(l.pid))}\n`);
  }
  if (chain.length > 0) process.stdout.write(`              ${dim(`and the chain above: ${chain.join(', ')}`)}\n`);

  // Parents first, so a `tsx watch` does not restart the server it was
  // watching between the two signals.
  const targets = [...chain, ...listening.map((l) => l.pid)];
  for (const pid of targets) { try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ } }

  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline && targets.some(alive)) await new Promise((r) => setTimeout(r, 250));
  const stubborn = targets.filter(alive);
  for (const pid of stubborn) { try { process.kill(pid, 'SIGKILL'); } catch { /* raced */ } }
  if (stubborn.length > 0) {
    await new Promise((r) => setTimeout(r, 500));
    process.stdout.write(`              ${dim(`${stubborn.length} ignored SIGTERM for 10s and were killed`)}\n`);
  }

  const left = ownedProcesses().listening;
  if (left.length === 0) return true;
  for (const l of left) {
    process.stdout.write(red(`  STILL LISTENING  pid ${l.pid} on ${l.ports.join(', ')}  ${commandOf(l.pid)}\n`));
  }
  return false;
}

/* ── containers ──────────────────────────────────────────────────────────── */

const WORKING_DIR_LABEL = 'com.docker.compose.project.working_dir';

interface Container { name: string; status: string; project: string }

/** Containers compose started FROM THIS DIRECTORY, whatever they were named. */
function ownedContainers(): Container[] | null {
  const r = sh('docker', [
    'ps', '--all', '--filter', `label=${WORKING_DIR_LABEL}=${ROOT}`,
    '--format', '{{.Names}}\t{{.Status}}\t{{.Label "com.docker.compose.project"}}',
  ]);
  if (r.status !== 0) return null;
  return r.stdout.split('\n').filter((l) => l.trim() !== '').map((l) => {
    const [name = '', status = '', project = ''] = l.split('\t');
    return { name, status, project };
  });
}

function stopContainers(): boolean {
  const owned = ownedContainers();
  if (owned === null) {
    process.stdout.write(`  containers  ${dim('docker is not answering — nothing to stop, nothing checked')}\n`);
    return true;
  }
  if (owned.length === 0) {
    process.stdout.write(`  containers  ${dim('none started from this checkout')}\n`);
    return true;
  }
  for (const c of owned) process.stdout.write(`  containers  ${c.name}  ${dim(`${c.status} · project ${c.project}`)}\n`);

  // `down` by the project name compose recorded, so this reaches a stack whose
  // COMPOSE_PROJECT_NAME is no longer in the environment.
  for (const project of new Set(owned.map((c) => c.project))) {
    const args = ['compose', '-p', project, 'down', ...(DROP_VOLUMES ? ['--volumes'] : [])];
    const r = sh('docker', args);
    if (r.status !== 0) {
      process.stdout.write(red(`  docker ${args.join(' ')} failed:\n${r.stderr}\n`));
    }
  }

  const left = ownedContainers() ?? [];
  if (left.length === 0) {
    process.stdout.write(`              ${dim(DROP_VOLUMES ? 'volumes dropped' : 'volumes kept — data survives; `pnpm stop --volumes` drops them')}\n`);
    return true;
  }
  for (const c of left) process.stdout.write(red(`  STILL PRESENT  ${c.name}  ${c.status}\n`));
  return false;
}

/* ── run ─────────────────────────────────────────────────────────────────── */

process.stdout.write(`\n${bold('CostumeAI — stop')}  ${dim(ROOT)}\n\n`);
const serversGone = await stopServers();
const containersGone = stopContainers();
if (serversGone && containersGone) {
  process.stdout.write(`\n  ${bold('STOPPED')}  ${dim('— re-checked: nothing from this checkout is listening or running')}\n\n`);
  process.exit(0);
}
process.stderr.write(`\n${red('✖ something from this checkout is still running')}  ${dim('(named above)')}\n\n`);
process.exit(1);
