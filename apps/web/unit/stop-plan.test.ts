/**
 * `pnpm stop` TAKES DOWN ONLY WHAT THIS CHECKOUT STARTED (docs/checks.md G21).
 *
 * It used to run `docker compose -p <project> down` for every project holding
 * ANY container started from this checkout. One `pnpm dev` that recreated a
 * single container of a stack another checkout started made that whole stack
 * "ours", and `pnpm stop` then removed all of it, under everybody else's runs.
 *
 * The listings below are written in the exact shape `docker ps --format
 * PS_FORMAT` prints (tab-separated), not captured from a daemon: the checkout
 * paths are invented, so no machine's folders are in the repository.
 */
import { describe, expect, it } from 'vitest';

import { PS_ARGS, PS_FORMAT, parseComposePs, planStop, survivors } from '../../../scripts/stop-plan.mjs';

const ROOT = '/work/costume-ai-tooling';
const OTHER = '/work/costume-ai-p36x';

const row = (id: string, name: string, state: string, status: string, project: string, dir: string): string =>
  [id, name, state, status, project, dir].join('\t');

// A shared stack started from another checkout, one container of which `pnpm dev` here recreated.
const PG_SHARED = row('a1b2c3d4e5f6', 'costume-postgres-p36x', 'running', 'Up 5 hours (healthy)', 'p36x', OTHER);
const REDIS_SHARED = row('b2c3d4e5f6a1', 'costume-redis-p36x', 'running', 'Up 5 hours (healthy)', 'p36x', OTHER);
const MINIO_SHARED_HERE = row('c3d4e5f6a1b2', 'costume-minio-p36x', 'running', 'Up 2 minutes (healthy)', 'p36x', ROOT);
const MAIL_SHARED = row('d4e5f6a1b2c3', 'costume-mailpit-p36x', 'running', 'Up 5 hours (healthy)', 'p36x', OTHER);
const MINIO_SHARED_HERE_STOPPED = row('c3d4e5f6a1b2', 'costume-minio-p36x', 'exited', 'Exited (0) 1 second ago', 'p36x', ROOT);
const SHARED_ELSEWHERE = [PG_SHARED, REDIS_SHARED, MAIL_SHARED];

// A stack wholly started from this checkout.
const PG_OWN = row('e5f6a1b2c3d4', 'costume-ai-tooling-postgres-1', 'running', 'Up 1 hour (healthy)', 'costume-ai-tooling', ROOT);
const MINIO_OWN = row('f6a1b2c3d4e5', 'costume-ai-tooling-minio-1', 'exited', 'Exited (0) 3 minutes ago', 'costume-ai-tooling', ROOT);

// Somebody else's stacks. The second checkout's path merely STARTS with this one's: not ours.
const FOREIGN = [
  row('0a1b2c3d4e5f', 'costume-postgres-int11', 'running', 'Up 2 days (healthy)', 'int11', '/work/costume-ai-int11'),
  row('1a2b3c4d5e6f', 'costume-postgres-t2', 'running', 'Up 2 days (healthy)', 't2', `${ROOT}2`),
];

const listing = (...rows: string[]): string => `${rows.join('\n')}\n`;
const LISTING = listing(PG_SHARED, REDIS_SHARED, MINIO_SHARED_HERE, MAIL_SHARED, PG_OWN, MINIO_OWN, ...FOREIGN);
const idOf = (line: string): string => line.split('\t')[0] ?? '';

describe('the docker ps listing', () => {
  it('asks for every compose container, stopped ones too, with both labels', () => {
    expect(PS_ARGS).toEqual(['ps', '--all', '--filter', 'label=com.docker.compose.project', '--format', PS_FORMAT]);
    expect(PS_FORMAT.split('\t')).toEqual([
      '{{.ID}}', '{{.Names}}', '{{.State}}', '{{.Status}}',
      '{{.Label "com.docker.compose.project"}}', '{{.Label "com.docker.compose.project.working_dir"}}',
    ]);
  });

  it('reads every line, and an empty listing as no containers', () => {
    const all = parseComposePs(LISTING);
    expect(all).toHaveLength(8);
    expect(all.find((c) => c.id === idOf(MINIO_SHARED_HERE))).toEqual({
      id: 'c3d4e5f6a1b2', name: 'costume-minio-p36x', state: 'running', status: 'Up 2 minutes (healthy)',
      project: 'p36x', workingDir: ROOT,
    });
    expect(parseComposePs('')).toEqual([]);
    expect(parseComposePs('\n')).toEqual([]);
  });

  it('refuses a line it cannot read, rather than guessing whose container it is', () => {
    expect(() => parseComposePs(listing(PG_SHARED, 'c3d4e5f6a1b2\tcostume-minio-p36x\trunning')))
      .toThrow(/6 tab-separated fields, got 3/);
  });
});

describe('what pnpm stop does', () => {
  const plan = planStop(parseComposePs(LISTING), ROOT);
  const byProject = new Map(plan.map((p) => [p.project, p]));

  it('never takes down a project that also holds containers started elsewhere', () => {
    const shared = byProject.get('p36x');
    expect(shared?.action).toBe('stop');
    expect(shared?.ours.map((c) => c.id)).toEqual([idOf(MINIO_SHARED_HERE)]);
    expect(shared?.elsewhere.map((c) => c.id).sort()).toEqual(SHARED_ELSEWHERE.map(idOf).sort());
  });

  it('takes down a project every container of which was started here', () => {
    const own = byProject.get('costume-ai-tooling');
    expect(own?.action).toBe('down');
    expect(own?.ours.map((c) => c.id).sort()).toEqual([idOf(PG_OWN), idOf(MINIO_OWN)].sort());
    expect(own?.elsewhere).toEqual([]);
  });

  it('leaves alone every project with nothing from here, a look-alike path included', () => {
    expect(plan.map((p) => p.project).sort()).toEqual(['costume-ai-tooling', 'p36x']);
  });

  it('does nothing when nothing was started here', () => {
    expect(planStop(parseComposePs(listing(...SHARED_ELSEWHERE, ...FOREIGN)), ROOT)).toEqual([]);
  });

  it('never takes down a container with no project name, which `compose -p` could not name', () => {
    const loose = parseComposePs(listing(row('9f8e7d6c5b4a', 'loose', 'running', 'Up 1 minute', '', ROOT)));
    expect(planStop(loose, ROOT).map((p) => p.action)).toEqual(['stop']);
  });
});

describe('the check after stopping', () => {
  const before = planStop(parseComposePs(LISTING), ROOT);

  it('passes when the own project is gone and this checkout\'s shared container is stopped', () => {
    const after = parseComposePs(listing(...SHARED_ELSEWHERE, MINIO_SHARED_HERE_STOPPED, ...FOREIGN));
    expect(after).toHaveLength(6);
    expect(survivors(before, after, ROOT)).toEqual([]);
  });

  it('names a container of a taken-down project that is still there, running or not', () => {
    const after = parseComposePs(listing(...SHARED_ELSEWHERE, MINIO_SHARED_HERE_STOPPED, MINIO_OWN));
    expect(survivors(before, after, ROOT).map((c) => c.id)).toEqual([idOf(MINIO_OWN)]);
  });

  it('names this checkout\'s container in a shared project that is still running', () => {
    const after = parseComposePs(listing(...SHARED_ELSEWHERE, MINIO_SHARED_HERE, ...FOREIGN));
    expect(survivors(before, after, ROOT).map((c) => c.id)).toEqual([idOf(MINIO_SHARED_HERE)]);
  });

  it('never counts another checkout\'s container as a survivor', () => {
    const after = parseComposePs(listing(...SHARED_ELSEWHERE, ...FOREIGN));
    expect(after).toHaveLength(5);
    expect(survivors(before, after, ROOT)).toEqual([]);
  });
});
