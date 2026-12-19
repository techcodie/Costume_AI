/**
 * What `pnpm stop` does to containers, decided from one `docker ps` listing.
 *
 * Pure: no Docker, no file system, no process. `scripts/stop.mts` runs the
 * listing and the commands; this decides which commands. It is separate so
 * the decision can be tested against recorded listings without a daemon
 * (apps/web/unit/stop-plan.test.ts).
 */

export const PROJECT_LABEL = 'com.docker.compose.project';
export const WORKING_DIR_LABEL = 'com.docker.compose.project.working_dir';

/** One line per container compose made, ANYWHERE on the machine. Tab-separated, six fields. */
export const PS_FORMAT = [
  '{{.ID}}', '{{.Names}}', '{{.State}}', '{{.Status}}',
  `{{.Label "${PROJECT_LABEL}"}}`, `{{.Label "${WORKING_DIR_LABEL}"}}`,
].join('\t');

/** `docker` arguments for that listing. Stopped containers included: they belong to a project too. */
export const PS_ARGS: readonly string[] = ['ps', '--all', '--filter', `label=${PROJECT_LABEL}`, '--format', PS_FORMAT];

export interface ComposeContainer {
  id: string;
  name: string;
  /** Docker's state word: running, exited, created, paused, restarting, removing or dead. */
  state: string;
  /** Docker's human status, e.g. `Up 3 hours (healthy)`. Shown, never decided on. */
  status: string;
  project: string;
  /** The directory compose ran in, as compose wrote it. */
  workingDir: string;
}

/**
 * Parses `docker ps --format PS_FORMAT`. A line without six fields THROWS:
 * a container this cannot read is a container nobody can say is not shared,
 * and guessing is how a shared stack gets taken down.
 */
export function parseComposePs(stdout: string): ComposeContainer[] {
  const out: ComposeContainer[] = [];
  for (const line of stdout.split('\n')) {
    if (line.trim() === '') continue;
    const fields = line.split('\t');
    const [id, name, state, status, project, workingDir] = fields;
    if (fields.length !== 6 || id === undefined || name === undefined || state === undefined
      || status === undefined || project === undefined || workingDir === undefined) {
      throw new Error(`cannot read this docker ps line (expected 6 tab-separated fields, got ${fields.length}): ${line}`);
    }
    out.push({ id, name, state, status, project, workingDir });
  }
  return out;
}

export interface ProjectStop {
  project: string;
  /**
   * `down` (`docker compose -p <project> down`) removes EVERY container of the
   * project, so it is chosen only when every one of them was started here.
   * Otherwise `stop` (`docker stop`) stops this checkout's containers and
   * leaves the project, its network, its volumes and its other containers be.
   */
  action: 'down' | 'stop';
  /** This checkout's containers in the project: the only ones acted on. */
  ours: ComposeContainer[];
  /** The project's containers started from anywhere else: never touched. */
  elsewhere: ComposeContainer[];
}

/**
 * One entry per compose project holding a container started from `root`, in
 * first-seen order. "Started from here" is the working_dir label EQUAL to
 * `root`, compared whole: a sibling checkout whose path starts with this
 * one's is somebody else's.
 */
export function planStop(all: readonly ComposeContainer[], root: string): ProjectStop[] {
  const projects = new Set(all.filter((c) => c.workingDir === root).map((c) => c.project));
  return [...projects].map((project) => {
    const members = all.filter((c) => c.project === project);
    const ours = members.filter((c) => c.workingDir === root);
    const elsewhere = members.filter((c) => c.workingDir !== root);
    // A container with no project name cannot be named to `compose -p`, and
    // the empty name would gather every such container on the machine.
    const action = project !== '' && elsewhere.length === 0 ? 'down' : 'stop';
    return { project, action, ours, elsewhere };
  });
}

/** Docker states in which a container runs nothing. */
const AT_REST = new Set(['exited', 'created', 'dead']);

/**
 * This checkout's containers that are still there after stopping, matched to
 * the plan by project name: in a project taken down, any of ours still
 * present; in a project only stopped, any of ours not at rest. A
 * container of ours in a project the plan never saw (started meanwhile) is
 * named too. Containers started elsewhere are never survivors.
 */
export function survivors(plan: readonly ProjectStop[], after: readonly ComposeContainer[], root: string): ComposeContainer[] {
  const actionOf = new Map(plan.map((p) => [p.project, p.action]));
  return after.filter((c) => {
    if (c.workingDir !== root) return false;
    const action = actionOf.get(c.project);
    if (action === 'stop') return !AT_REST.has(c.state);
    return true;
  });
}
