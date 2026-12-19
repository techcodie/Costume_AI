/**
 * `pnpm dev`'s flags, read in one place, and the advice they change. Pure: tested in
 * apps/web/unit/dev-args.test.ts without starting anything.
 *
 * A flag this does not know is REFUSED, not ignored. Ignoring was harmless
 * while every flag only added something; `--no-compose` takes something
 * away, and a mistyped `--no-compse`, ignored, would run `docker compose up
 * -d`: the one step the person typing it meant to prevent.
 */

export const DEV_FLAGS = ['--demo', '--no-analyse', '--no-compose'] as const;

export interface DevFlags {
  /** `--demo`: fill the development org with the demo studio. */
  demo: boolean;
  /** `--no-analyse` turns this off: the demo seed's text-model pass. */
  analyse: boolean;
  /**
   * `--no-compose` turns this off: `docker compose up -d` before anything
   * else. Without it, the services must already answer on their ports.
   */
  compose: boolean;
}

/**
 * `args` is what follows the script, `process.argv.slice(2)`. A bare `--` is
 * skipped: `pnpm dev -- --demo` passes it through to the script.
 */
export function parseDevArgs(args: readonly string[]): { flags: DevFlags; unknown: string[] } {
  const known = new Set<string>(DEV_FLAGS);
  const given = args.filter((a) => a !== '--');
  return {
    flags: {
      demo: given.includes('--demo'),
      analyse: !given.includes('--no-analyse'),
      compose: !given.includes('--no-compose'),
    },
    unknown: given.filter((a) => !known.has(a)),
  };
}

/**
 * What to do when MinIO answers but its CORS preflight allows no origin.
 *
 * With compose, the container is this checkout's, and recreating it is the
 * fix. Under `--no-compose` it is not this run's: beside a shared stack, with
 * that stack's COMPOSE_PROJECT_NAME exported, `docker compose down minio`
 * removes the shared MinIO, and a bare `pnpm dev` then runs the compose step
 * the flag was given to skip. So that advice only says who started it.
 */
export function minioCorsRemedy(flags: Pick<DevFlags, 'compose'>, minioPort: string): string[] {
  if (flags.compose) {
    return [
      'docker-compose.yml sets MINIO_API_CORS_ALLOW_ORIGIN for this. The container is',
      'probably running from before that was added:',
      '',
      '    docker compose down minio && pnpm dev',
    ];
  }
  return [
    'docker-compose.yml sets MINIO_API_CORS_ALLOW_ORIGIN for this. This MinIO was not',
    'started by this run (--no-compose), so it is left as it is. Which checkout',
    'started it:',
    '',
    `    docker ps --all --filter publish=${minioPort} --format '{{.Names}}  {{.Label "com.docker.compose.project.working_dir"}}'`,
    '',
    'Recreating it is for whoever started it: other runs may be using it.',
  ];
}
