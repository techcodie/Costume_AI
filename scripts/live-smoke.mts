/**
 * IS THE DEPLOYED SITE SHOWING REAL DATA? A read-only content smoke check, safe for the live site.
 *
 *     BASE_URL=https://<site> SMOKE_EMAIL=… SMOKE_PASSWORD=… pnpm live-smoke
 *     pnpm live-smoke --plan        print the fixed request plan and stop; sends nothing
 *
 * Signs in through the app's real password sign-in, reads a fixed plan of pages and the API reads behind
 * them, requires a content marker on each, and signs out. One line per check, `ok <name> <ms>ms` or
 * `FAIL <name> <reason>`; exit 1 on any failure. docs/live-smoke.md says what each check proves, what it does
 * not, and how to give it the password without leaving it in the shell's history.
 *
 * The logic, and the one place that refuses every write, is live-smoke/smoke.ts. The credentials are read by
 * name; every line printed here, a crash's included, is scrubbed of them first.
 */
import process from 'node:process';

import { PLAN, printable, readConfig, runSmoke } from './live-smoke/smoke.ts';

const secrets = [process.env['SMOKE_EMAIL'] ?? '', process.env['SMOKE_PASSWORD'] ?? ''];
const say = (line: string): void => { process.stdout.write(`${printable(line, secrets)}\n`); };

/* A crash is a FAIL line like any other, scrubbed, and never Node's own print of the error and its stack. */
const crash = (error: unknown): void => {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  process.stdout.write(`${printable(`FAIL smoke ${message}`, secrets)}\n`, () => process.exit(1));
};
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);

async function main(): Promise<number> {
  if (process.argv.includes('--plan')) {
    for (const c of PLAN) say(`${c.name}: ${c.requests.join(', ')} | ${c.proves}`);
    return 0;
  }
  const read = readConfig(process.env);
  if (!read.ok) {
    say(`FAIL config ${read.problem}`);
    return 1;
  }
  const { failed } = await runSmoke(read.config, { write: say });
  return failed === 0 ? 0 : 1;
}

// The exit code is set, not forced, so every line already written reaches a pipe before the process ends.
process.exitCode = await main();
