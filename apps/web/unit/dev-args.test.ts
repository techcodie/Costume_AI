/**
 * `pnpm dev`'s flags (scripts/dev-args.mts), and `--no-compose` above all
 * (docs/checks.md G22): it starts the servers WITHOUT `docker compose up -d`,
 * which recreates any container whose settings differ from this checkout's
 * docker-compose.yml, under everybody else's runs.
 *
 * So a flag nobody knows is refused rather than ignored: `--no-compse`,
 * ignored, would run compose, the one thing the person typing it meant to
 * prevent.
 */
import { describe, expect, it } from 'vitest';

import { DEV_FLAGS, minioCorsRemedy, parseDevArgs } from '../../../scripts/dev-args.mjs';

describe('pnpm dev flags', () => {
  it('starts compose, and no demo, when given nothing', () => {
    expect(parseDevArgs([])).toEqual({ flags: { demo: false, analyse: true, compose: true }, unknown: [] });
  });

  it('skips compose with --no-compose, and leaves the other flags alone', () => {
    expect(parseDevArgs(['--no-compose'])).toEqual({ flags: { demo: false, analyse: true, compose: false }, unknown: [] });
  });

  it('takes the flags together and in any order', () => {
    expect(parseDevArgs(['--no-analyse', '--no-compose', '--demo']).flags).toEqual({ demo: true, analyse: false, compose: false });
    expect(parseDevArgs(['--demo', '--demo']).flags).toEqual({ demo: true, analyse: true, compose: true });
  });

  it('ignores the bare -- that `pnpm dev -- --no-compose` passes through', () => {
    expect(parseDevArgs(['--', '--no-compose'])).toEqual({ flags: { demo: false, analyse: true, compose: false }, unknown: [] });
  });

  it('refuses a flag it does not know, a near-miss of --no-compose above all', () => {
    expect(parseDevArgs(['--no-compse']).unknown).toEqual(['--no-compse']);
    expect(parseDevArgs(['--demo', 'no-compose', '--nocompose']).unknown).toEqual(['no-compose', '--nocompose']);
  });

  it('names every flag it knows, so the refusal can list them', () => {
    expect([...DEV_FLAGS].sort()).toEqual(['--demo', '--no-analyse', '--no-compose']);
  });
});

/*
 * The commands a failure message offers are its indented lines. Under
 * `--no-compose` the MinIO is not this run's: with the walk stack's
 * COMPOSE_PROJECT_NAME exported, `docker compose down minio` removes the
 * shared one, and a bare `pnpm dev` runs the compose step the flag skipped.
 */
const offered = (lines: readonly string[]): string[] =>
  lines.filter((l) => l.startsWith('    ')).map((l) => l.trim());

describe('the advice when MinIO refuses a browser upload', () => {
  it('recreates the container when this checkout\'s compose started it', () => {
    expect(offered(minioCorsRemedy({ compose: true }, '9000'))).toEqual(['docker compose down minio && pnpm dev']);
  });

  it('offers nothing that removes or recreates a container under --no-compose', () => {
    const commands = offered(minioCorsRemedy({ compose: false }, '9341'));
    expect(commands.length).toBeGreaterThan(0);
    for (const c of commands) {
      expect(c, c).not.toMatch(/docker compose|docker (rm|stop|kill)\b/);
      expect(c, c).not.toMatch(/pnpm dev(?!.*--no-compose)/);
    }
  });

  it('says who started that MinIO, read-only, by the port it publishes', () => {
    expect(offered(minioCorsRemedy({ compose: false }, '9341'))).toContain(
      'docker ps --all --filter publish=9341 --format \'{{.Names}}  {{.Label "com.docker.compose.project.working_dir"}}\'',
    );
  });
});
