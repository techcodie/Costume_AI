/**
 * `pnpm dev` — one command, cold machine to scene cards.
 *
 * A five-step README is where the third step gets skipped, and the step that
 * gets skipped is always the one whose absence produces a confusing error
 * rather than an obvious one. So the whole chain is here: preflight, compose,
 * migrate, seed, bucket, then both servers. `--no-compose` replaces the
 * compose step with a check that the services already answer
 * (checkServicesAnswer).
 *
 * EVERY FAILURE NAMES ITSELF. The rule this file is built on is the one the
 * database preflight established: a missing dependency must produce a message
 * saying what is missing and what to run, never a stack trace from six layers
 * down. Docker not running, a port already taken, a half-started Postgres —
 * each has its own message, because each has a different fix.
 */
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

import postgres from 'postgres';

import { DEV_FLAGS, minioCorsRemedy, parseDevArgs } from './dev-args.mts';
import { REDIS_PING, redisAnswered, smtpAnswered } from './dev-probes.mts';
import { publishedPorts } from './dev-ports.mts';
import { seed, DEV } from './seed.mts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** `--demo`, `--no-analyse`, `--no-compose`. Anything else is refused at the start of main(). */
const ARGS = parseDevArgs(process.argv.slice(2));

/* ── configuration, resolved ONCE and passed down explicitly ───────────────
 *
 * Every child process gets these values from here rather than reading the
 * environment itself. POSTGRES_PORT is the reason: this machine already has a
 * Postgres on 5432 from another project, so the port moves — and a chain where
 * compose honours the override but the migration does not produces a
 * connection refused against a server that is running perfectly.
 */
const PG_PORT = process.env['POSTGRES_PORT'] ?? '5432';
const MINIO_PORT = process.env['MINIO_PORT'] ?? '9000';
const MINIO_CONSOLE_PORT = process.env['MINIO_CONSOLE_PORT'] ?? '9001';
const REDIS_PORT = process.env['REDIS_PORT'] ?? '6379';
const API_PORT = process.env['API_PORT'] ?? '3001';
const MAILPIT_SMTP_PORT = process.env['MAILPIT_SMTP_PORT'] ?? '1025';
const MAILPIT_UI_PORT = process.env['MAILPIT_UI_PORT'] ?? '8025';
/**
 * WEB_PORT REACHES NEXT AS `PORT`, and for a long time it reached nothing.
 *
 * `apps/web`'s dev script was `next dev -p 3000`, which wins over the
 * environment. So this variable moved the PRECHECK and not the server: the
 * clash message below said `WEB_PORT=3100 pnpm dev`, and following that advice
 * produced `EADDRINUSE :::3000` — the exact error it was offered to avoid.
 * The script is now plain `next dev`, which reads `PORT`.
 */
const WEB_PORT = process.env['WEB_PORT'] ?? '3000';

const DB = 'costume';
const OWNER_URL = `postgres://costume:costume@localhost:${PG_PORT}/${DB}`;
const APP_URL = `postgres://costume_app:costume_app@localhost:${PG_PORT}/${DB}`;
const S3_ENDPOINT = `http://localhost:${MINIO_PORT}`;
const BUCKET = 'costume-dev';

/**
 * A fixed dev secret. NOT a credential — it signs tokens for a seeded user on a
 * database full of nothing, and it is checked in so the shim works on a fresh
 * clone with no setup. Production reads JWT_SECRET from the environment and
 * refuses to start without it.
 */
const JWT_SECRET = process.env['JWT_SECRET'] ?? 'costume-dev-secret-not-for-production-use!!';

/**
 * `.env` REACHES THE SERVERS. Until this line existed it did not, and nothing
 * said so.
 *
 * Nothing loaded `.env` into this process, and the servers get their
 * environment from this process, so `LLM_PROVIDER` set there reached nobody —
 * `.env.example` documented a variable that could not affect the running app,
 * and the API silently used the `fake` provider no matter what was set.
 * The symptom is the worst kind: everything works, and every costume brief
 * reads "No brief."
 *
 * Absent .env is NOT an error. The dev default is `fake`, which spends nothing.
 */
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env; fake it is */ }

/**
 * Which provider the servers will use, and whether it can work: read here for
 * the line printed at boot.
 *
 * THE SERVERS GET THE WHOLE ENVIRONMENT, NOT ONLY THESE. Both are spawned with
 * `{ ...process.env, ...shared }` (see main), after `.env` was loaded into
 * `process.env` above. So everything set in the shell or in `.env` reaches
 * them, `IMAGE_PROVIDER` and `TRANSCRIBE_PROVIDER` included, and `shared` only
 * puts this script's own values (ports, URLs, the development identity) over
 * the environment's. Spreading these into `shared` as well changes nothing
 * they would not have received anyway.
 */
const LLM_ENV: Record<string, string> = {};
for (const name of [
  'LLM_PROVIDER', 'BREAKDOWN_PROVIDER', 'BREAKDOWN_OPENAI_API_KEY', 'OPENAI_API_KEY', 'OPENAI_MODEL', 'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL',
  'LLM_MIN_INTERVAL_MS', 'OPENAI_MIN_INTERVAL_MS', 'ANTHROPIC_MIN_INTERVAL_MS',
]) {
  const value = process.env[name];
  if (value !== undefined && value !== '') LLM_ENV[name] = value;
}

const red = (s: string) => `[31m${s}[0m`;
const dim = (s: string) => `[2m${s}[0m`;
const bold = (s: string) => `[1m${s}[0m`;

function fail(title: string, lines: string[]): never {
  process.stderr.write(`\n${red('✖ ' + title)}\n\n${lines.map((l) => `  ${l}`).join('\n')}\n\n`);
  process.exit(1);
}

function step(message: string): void {
  process.stdout.write(`${dim('▸')} ${message}\n`);
}

/* ── preflight ─────────────────────────────────────────────────────────── */

function checkDocker(): void {
  const version = spawnSync('docker', ['--version'], { encoding: 'utf8' });
  if (version.error !== undefined || version.status !== 0) {
    fail('Docker is not installed, or not on PATH', [
      'Postgres, Redis and MinIO all run in containers.',
      '',
      'Install Docker Desktop: https://www.docker.com/products/docker-desktop',
    ]);
  }
  const info = spawnSync('docker', ['info'], { encoding: 'utf8', stdio: 'pipe' });
  if (info.status !== 0) {
    fail('Docker is installed but the daemon is not running', [
      'Start Docker Desktop and wait for the whale icon to settle, then run this again.',
      '',
      dim('  macOS:  open -a Docker'),
    ]);
  }
}

/**
 * Free, or held by one of OUR containers (a restart is fine).
 *
 * Binds 0.0.0.0, NOT 127.0.0.1. Docker publishes on all interfaces, and on
 * macOS a bind to the loopback address can succeed while the wildcard is
 * already taken — which is exactly what happened the first time this ran: the
 * preflight said the port was free, compose then failed with
 *
 *     Bind for 0.0.0.0:5432 failed: port is already allocated
 *
 * The check has to ask the same question Docker will ask, or it is a check that
 * passes and then lets the confusing error through anyway.
 */
async function portHolder(port: string): Promise<'free' | 'ours' | 'foreign'> {
  const free = await new Promise<boolean>((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(Number(port), '0.0.0.0');
  });
  if (free) return 'free';
  const ours = spawnSync('docker', [
    'ps', '--filter', 'name=costume-', '--format', '{{.Ports}}',
  ], { encoding: 'utf8' });
  return publishedPorts(ours.stdout ?? '').has(Number(port)) ? 'ours' : 'foreign';
}

/** The ports compose publishes. Under `--no-compose` they are expected to be held, by the services. */
const SERVICE_PORTS: [string, string, string][] = [
  [PG_PORT, 'Postgres', 'POSTGRES_PORT'],
  [MINIO_PORT, 'MinIO', 'MINIO_PORT'],
  [MINIO_CONSOLE_PORT, 'MinIO console', 'MINIO_CONSOLE_PORT'],
  [REDIS_PORT, 'Redis', 'REDIS_PORT'],
  [MAILPIT_SMTP_PORT, 'Mailpit (SMTP)', 'MAILPIT_SMTP_PORT'],
  [MAILPIT_UI_PORT, 'Mailpit (mail viewer)', 'MAILPIT_UI_PORT'],
];
/** The ports this script's own servers take. Free in every mode. */
const SERVER_PORTS: [string, string, string][] = [
  [API_PORT, 'the API', 'API_PORT'],
  [WEB_PORT, 'the web app', 'WEB_PORT'],
];

async function checkPorts(wanted: [string, string, string][]): Promise<void> {
  const clashes = [];
  for (const [port, what, variable] of wanted) {
    if ((await portHolder(port)) === 'foreign') clashes.push({ port, what, variable });
  }
  if (clashes.length === 0) return;

  // The specific case this machine hits: another project's Postgres on 5432.
  // Naming the process is what turns "connection refused" into a decision.
  const detail = clashes.flatMap(({ port, what, variable }) => {
    const who = spawnSync('bash', [
      '-lc', `lsof -nP -iTCP:${port} -sTCP:LISTEN 2>/dev/null | awk 'NR==2{print $1" (pid "$2")"}'`,
    ], { encoding: 'utf8' }).stdout?.trim();
    return [
      `${bold(`port ${port}`)} — wanted for ${what}${who ? `, held by ${who}` : ''}`,
      `    move it:  ${variable}=${Number(port) + 100} pnpm dev${ARGS.flags.compose ? '' : ' --no-compose'}`,
      '',
    ];
  });
  fail('A port this needs is already in use', [
    ...detail,
    'Nothing was started. Moving the port is safer than stopping whatever owns it —',
    'it may be another project you are in the middle of.',
  ]);
}

/* ── run ───────────────────────────────────────────────────────────────── */

function run(command: string, args: string[], env: NodeJS.ProcessEnv = {}): void {
  const result = spawnSync(command, args, {
    cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    fail(`\`${command} ${args.join(' ')}\` failed`, [
      'The output above is the whole story. Nothing further was started.',
    ]);
  }
}

/**
 * THE GATE IS THE CONNECTION, NOT THE CONTAINER.
 *
 * This used to wait on `docker inspect <name>` reporting `healthy`, and the
 * name was derived here as `costume-<service>-${COMPOSE_PROJECT_NAME ?? 'costume'}`
 * to match docker-compose.yml. It matched in exactly one configuration: the
 * variable set explicitly. Compose's own default is NOT `costume` — it is the
 * DIRECTORY NAME — so a plain `pnpm dev` in a checkout called
 * `costume-ai-integrate2` started `costume-postgres-costume-ai-integrate2` and
 * then waited ninety seconds for `costume-postgres-costume`, which did not
 * exist, and reported "Postgres did not start" beside a healthy database.
 *
 * Before that, the names were hardcoded and a container from before the names
 * were derived — exited months ago — answered `inspect` with `unhealthy` and
 * exit 0, so this waited on a corpse while the real one sat beside it.
 *
 * Fourth sighting of the same scar, then: a container NAME as a proxy for "is
 * the database answering". CLAUDE.md records `docker stop costume-postgres`
 * passing locally and failing in CI, where the name differs; here the proxy
 * came apart on one machine, twice, two different ways. So the name is gone.
 * What this asks is the question the next line of `main` asks anyway — can
 * `select 1` run on the configured port, and does MinIO answer its liveness
 * URL on its configured port — and no spelling of a container name can make
 * either answer wrong.
 *
 * `select 1` rather than a socket: Postgres accepts connections during its
 * first-boot initialisation and rejects queries, and a probe that passes in
 * that window hands the confusing failure to the migration instead.
 */
const READY_DEADLINE_MS = 90_000;

async function postgresAnswers(url: string): Promise<string | null> {
  const sql = postgres(url, { max: 1, connect_timeout: 3, onnotice: () => {} });
  try {
    await sql`select 1`;
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}

async function minioAnswers(endpoint: string): Promise<string | null> {
  try {
    // MinIO's documented liveness probe: 200 once the server is serving.
    const response = await fetch(`${endpoint}/minio/health/live`, {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok ? null : `HTTP ${response.status}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Poll until the probe answers, or say why it never did. The failure names
 * the port asked and the last reason, then lets compose — not this file —
 * say which containers exist and in what state, by its own resolution of
 * the project name.
 */
async function waitUntilAnswering(
  label: string, where: string, probe: () => Promise<string | null>,
): Promise<void> {
  const deadline = Date.now() + READY_DEADLINE_MS;
  let lastReason = 'not yet tried';
  while (Date.now() < deadline) {
    const reason = await probe();
    if (reason === null) return;
    lastReason = reason;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const ps = spawnSync('docker', ['compose', 'ps', '--all'], {
    cwd: ROOT, encoding: 'utf8', env: process.env,
  });
  fail(`${label} never answered on ${where}`, [
    `Waited ${READY_DEADLINE_MS / 1000} seconds, well past a cold start. Last reason:`,
    `    ${lastReason}`,
    '',
    'What compose has for this checkout:',
    ...((ps.stdout ?? '').trimEnd().split('\n').map((l) => `    ${l}`)),
    '',
    'If a container above is not `running (healthy)`, its log says why:',
    '    docker compose logs <service>',
  ]);
}

/**
 * Whether a server answers, judged by what it says rather than by the
 * connection being accepted (scripts/dev-probes.mts says why): `send` is
 * written once connected, and the reply's first line goes to `judge`, with
 * what arrived before a close ('' for a close without a word). Three seconds,
 * else why not.
 */
function replyAnswers(
  host: string, port: number, send: string | null, judge: (reply: string) => string | null,
): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    let settled = false;
    let reply = '';
    const done = (reason: string | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(reason);
    };
    socket.setTimeout(3000, () => done(reply === '' ? 'no answer within 3 seconds' : judge(reply)));
    socket.once('connect', () => { if (send !== null) socket.write(send); });
    socket.on('data', (chunk: Buffer) => {
      reply += chunk.toString('utf8');
      if (reply.includes('\n')) done(judge(reply));
    });
    socket.once('error', (error) => done(error.message));
    socket.once('close', () => done(judge(reply)));
  });
}

/**
 * ── `--no-compose`: CHECK, DO NOT START (docs/checks.md G22) ──
 *
 * `docker compose up -d` recreates any container whose settings differ from
 * this checkout's docker-compose.yml. Beside a stack another checkout started,
 * that is somebody else's database restarted under their runs. With
 * `--no-compose` nothing is started: every service compose would have started
 * must already answer where this script will point the servers, and each one
 * that does not is named with its port and its variable. Asked once, no
 * waiting: the flag says they are already up.
 */
async function checkServicesAnswer(): Promise<void> {
  const redisUrl = new URL(process.env['REDIS_URL'] ?? `redis://localhost:${REDIS_PORT}`);
  const redisPort = Number(redisUrl.port || '6379');
  const smtpHost = process.env['SMTP_HOST'] ?? 'localhost';
  const smtpPort = process.env['SMTP_PORT'] ?? MAILPIT_SMTP_PORT;
  const services: { what: string; where: string; variable: string; probe: () => Promise<string | null> }[] = [
    { what: 'Postgres', where: `localhost:${PG_PORT}`, variable: 'POSTGRES_PORT', probe: () => postgresAnswers(OWNER_URL) },
    { what: 'MinIO', where: S3_ENDPOINT, variable: 'MINIO_PORT', probe: () => minioAnswers(S3_ENDPOINT) },
    {
      what: 'Redis', where: `${redisUrl.hostname}:${redisPort}`,
      variable: process.env['REDIS_URL'] === undefined ? 'REDIS_PORT' : 'REDIS_URL',
      probe: () => replyAnswers(redisUrl.hostname, redisPort, REDIS_PING, redisAnswered),
    },
    {
      what: 'Mail (SMTP)', where: `${smtpHost}:${smtpPort}`,
      variable: process.env['SMTP_PORT'] === undefined ? 'MAILPIT_SMTP_PORT' : 'SMTP_PORT',
      probe: () => replyAnswers(smtpHost, Number(smtpPort), null, smtpAnswered),
    },
  ];
  const silent: string[] = [];
  for (const s of services) {
    const reason = await s.probe();
    if (reason === null) {
      process.stdout.write(dim(`  ${s.what.padEnd(12)} answers on ${s.where}\n`));
    } else {
      silent.push(`${bold(s.what.padEnd(12))} ${s.where}  ${dim(`(${s.variable})`)}  ${reason}`);
    }
  }
  if (silent.length === 0) return;
  fail('--no-compose: a service this needs is not answering', [
    ...silent,
    '',
    '--no-compose starts nothing, so these must already be running. Nothing was started.',
    'Either:',
    '  - start them where they live. Containers, stopped or not:',
    `        docker ps --all --filter name=costume- --format '{{.Names}}\\t{{.Status}}\\t{{.Ports}}'`,
    '    then  docker start <name> ...',
    '  - or point the variable at the port they answer on, e.g.',
    `        POSTGRES_PORT=<port> pnpm dev --no-compose`,
    '  - or drop --no-compose and let this checkout\'s docker-compose.yml start them.',
    '    Compose recreates any container whose settings differ from this checkout\'s,',
    '    so do not do that beside a stack another checkout started.',
  ]);
}

/**
 * Bucket + a CORS check that runs EVERY TIME.
 *
 * The bucket is created by the API's own ensureBucket. What this adds is the
 * verification, because the failure it guards is the worst-diagnosed one in the
 * stack: without the CORS header the browser blocks the presigned PUT before it
 * is sent, and the app sees a TypeError with no status and no body — which
 * looks exactly like a bad signature.
 *
 * Checking it here means the message arrives at boot, in words, instead of two
 * hours into auditing a canonical request.
 */
async function ensureStorage(): Promise<void> {
  const { createS3Storage, ensureBucket } = await import('@costume/api');
  const config = {
    endpoint: S3_ENDPOINT, region: 'us-east-1', bucket: BUCKET,
    accessKeyId: 'costume', secretAccessKey: 'costume-secret',
  };
  await ensureBucket(config);
  void createS3Storage;

  const preflight = await fetch(`${S3_ENDPOINT}/${BUCKET}/cors-probe`, {
    method: 'OPTIONS',
    headers: {
      origin: `http://localhost:${WEB_PORT}`,
      'access-control-request-method': 'PUT',
    },
  });
  const allowed = preflight.headers.get('access-control-allow-origin');
  if (allowed === null) {
    fail('MinIO is running but will not accept a browser upload', [
      'The CORS preflight came back with no Access-Control-Allow-Origin header, so the',
      'browser will block the presigned PUT before it is sent. The app would show a',
      'TypeError with no status — which looks exactly like a signing bug and is not.',
      '',
      ...minioCorsRemedy(ARGS.flags, MINIO_PORT),
    ]);
  }
}

async function main(): Promise<void> {
  process.stdout.write(`\n${bold('CostumeAI — development stack')}\n\n`);

  if (ARGS.unknown.length > 0) {
    fail(`pnpm dev does not know ${ARGS.unknown.join(', ')}`, [
      `It knows: ${DEV_FLAGS.join('  ')}`,
      '',
      'Nothing was started. An unknown flag is refused rather than ignored: a mistyped',
      '--no-compose, ignored, would run the `docker compose up -d` it was typed to prevent.',
    ]);
  }

  if (ARGS.flags.compose) {
    step('checking Docker');
    checkDocker();

    step('checking ports');
    await checkPorts([...SERVICE_PORTS, ...SERVER_PORTS]);

    step(`starting Postgres, Redis and MinIO  ${dim(`(pg ${PG_PORT}, minio ${MINIO_PORT})`)}`);
    run('docker', ['compose', 'up', '-d'], {
      POSTGRES_PORT: PG_PORT, MINIO_PORT, MINIO_CONSOLE_PORT, REDIS_PORT,
    });
    await waitUntilAnswering('Postgres', `localhost:${PG_PORT}`, () => postgresAnswers(OWNER_URL));
    await waitUntilAnswering('MinIO', S3_ENDPOINT, () => minioAnswers(S3_ENDPOINT));
  } else {
    step('checking ports for the two servers');
    await checkPorts(SERVER_PORTS);

    step(`--no-compose: not starting any container; checking the services already answer  ${dim(`(pg ${PG_PORT}, minio ${MINIO_PORT})`)}`);
    await checkServicesAnswer();
  }

  step('applying migrations');
  const { migrate, assertDatabaseReachable } = await import('@costume/db');
  await assertDatabaseReachable(OWNER_URL);
  const applied = await migrate(OWNER_URL);
  process.stdout.write(dim(`  ${applied.length} migration(s)\n`));

  step('seeding the development org, user and project');
  const { created } = await seed(OWNER_URL);
  process.stdout.write(dim(`  ${created ? 'created' : 'already present — nothing changed'}\n`));

  step('creating the bucket and verifying browser CORS');
  await ensureStorage();

  /*
   * ── THE DEMO SEED, OPT-IN ──
   *
   * `pnpm dev --demo` fills the development org with sample data a person
   * could plausibly have entered, parses a corpus fixture for real, and marks
   * the whole org `source = 'demo'` so every screen says so. Without the flag
   * nothing changes: the first thing you see is still the empty state, which
   * is the first thing a real user sees.
   *
   * AFTER ensureStorage, not before — the seed puts generated PNGs and the
   * fixture PDF to the bucket, which has to exist. Never reached by any test
   * harness: prepare-db.mts and global-setup.ts seed their own identity and
   * import neither seed file.
   */
  if (ARGS.flags.demo) {
    step('seeding the DEMO org (--demo): sample data, marked as such on every screen');
    const { seedDemo, formatCounts } = await import('./seed-demo.mts');
    const counts = await seedDemo(OWNER_URL, {
      endpoint: S3_ENDPOINT, region: 'us-east-1', bucket: BUCKET,
      accessKeyId: 'costume', secretAccessKey: 'costume-secret',
    }, {
      analyse: ARGS.flags.analyse, log: (line) => process.stdout.write(dim(`${line}\n`)),
      webOrigin: `http://localhost:${WEB_PORT}`,
    });
    const filled = Object.entries(counts).filter(([, n]) => n > 0).length;
    process.stdout.write(dim(`  ${filled} tables hold rows for the demo org\n`));
    void formatCounts;
  }

  /*
   * SAY WHICH PROVIDER IS WIRED, AND NEVER PRINT THE KEY.
   *
   * Redacted to the last four characters — enough to tell two keys apart, not
   * enough to be one. A run that silently uses `fake` produces briefs reading
   * "No brief.", which looks like a model failure rather than the
   * configuration one it is, so this is stated at boot rather than discovered.
   */
  const providerName = LLM_ENV['LLM_PROVIDER'] ?? 'fake (default — spends nothing)';
  step(`llm provider: ${providerName}`);
  const keyName = providerName.startsWith('openai') ? 'OPENAI_API_KEY'
    : providerName.startsWith('anthropic') ? 'ANTHROPIC_API_KEY' : null;
  if (keyName === null) {
    process.stdout.write(dim(
      '  costume briefs will read "No brief." — set LLM_PROVIDER in .env to change that\n',
    ));
  } else {
    const key = LLM_ENV[keyName];
    process.stdout.write(key === undefined
      ? red(`  ${keyName} is NOT set — analysis will fail. Add it to .env.\n`)
      : dim(`  ${keyName} present (…${key.slice(-4)})\n`));
  }

  const shared = {
    DATABASE_URL: OWNER_URL,
    DATABASE_URL_APP: APP_URL,
    POSTGRES_PORT: PG_PORT,
    JWT_SECRET,
    S3_ENDPOINT,
    S3_BUCKET: BUCKET,
    S3_ACCESS_KEY_ID: 'costume',
    S3_SECRET_ACCESS_KEY: 'costume-secret',
    API_BASE_URL: `http://localhost:${API_PORT}`,
    // Update 5, Prompt 2b: the outbox worker sends to Mailpit in development.
    // A value already in the environment wins, so real SMTP can be tried locally.
    SMTP_HOST: process.env['SMTP_HOST'] ?? 'localhost',
    SMTP_PORT: process.env['SMTP_PORT'] ?? MAILPIT_SMTP_PORT,
    // Update 5, Prompt 2c: live events go over Redis pub/sub.
    REDIS_URL: process.env['REDIS_URL'] ?? `redis://localhost:${REDIS_PORT}`,
    PORT: API_PORT,
    // The dev login shim. Explicit opt-in, and the web server THROWS at boot if
    // this is ever set with NODE_ENV=production. See apps/web/instrumentation.ts.
    DEV_LOGIN: '1',
    // The identity, read by BOTH the dev shim and the real login.
    AUTH_ORG_ID: DEV.orgId,
    AUTH_USER_ID: DEV.userId,
    AUTH_PROJECT_ID: DEV.projectId,
    /*
     * ── ALL FIVE, OR THE API REFUSES TO BOOT ──
     *
     * This script set three of them. The login that landed on this branch
     * checks all five together and throws at boot otherwise:
     *
     *   "The login is half-configured. AUTH_EMAIL, AUTH_PASSWORD_HASH,
     *    AUTH_USER_ID, AUTH_ORG_ID and AUTH_PROJECT_ID must all be set or all
     *    be absent."
     *
     * which is the right guard — half a credential is the configuration
     * mistake worth failing on — and this file was simply never told. The
     * effect was that `pnpm dev` could not start the app at all.
     *
     * THE PAIR IS THE DOCUMENTED THROWAWAY from apps/web/playwright.config.ts,
     * not a new secret: OWASP-minimum argon2id with a fixed salt, for a local
     * database, deliberately in the open because there is nothing behind it.
     * Reused rather than reinvented so there is one test credential in this
     * repo instead of two.
     *
     * AND IT IS NOT HOW YOU SIGN IN LOCALLY. `DEV_LOGIN=1` above puts the
     * orange banner on every page with a one-click "sign in as the development
     * user" button, which needs no password. These two exist so the API has a
     * complete configuration, not so anybody types them.
     */
    AUTH_EMAIL: 'e2e@costume.test',
    AUTH_PASSWORD_HASH:
      '$argon2id$v=19$m=19456,t=2,p=1$AQIDBAUGBwgJCgsMDQ4PEA$2eOC/DNmQ2eGMS2Ba1bjXA6oCyaUWcH0yQfkrso8D+I',
    /*
     * ONE, NOT ZERO — and this was measured rather than reasoned about.
     *
     * The web app proxies /api/login to the API, so the API's socket peer is
     * always the Next.js server. With 0 it keys on that socket and every
     * client on earth lands in one bucket:
     *
     *   hops=0  xff=203.0.113.11  => BUCKET KEY=127.0.0.1
     *   hops=0  xff=203.0.113.22  => BUCKET KEY=127.0.0.1
     *
     * With 1 it reads the entry Next wrote, and distinct clients get distinct
     * buckets. See auth/throttle.ts for the full topology table.
     */
    TRUSTED_PROXY_HOPS: process.env['TRUSTED_PROXY_HOPS'] ?? '1',
    // Redundant: the servers already get these through `...process.env` once
    // .env is loaded (see LLM_ENV at the top). Kept; it changes nothing.
    ...LLM_ENV,
  };

  /**
   * BUILD THE WORKSPACE PACKAGES FIRST. This is not optional.
   *
   * The API imports `@costume/screenplay-parser` through its `exports` map,
   * which points at `dist/index.js` — not at the TypeScript source. `tsx watch`
   * recompiles the API's OWN files and nothing else, so a parser fix that is
   * green in the corpus can sit in `src` while the running server keeps
   * executing the previous build.
   *
   * That is exactly what happened: a candidacy fix took an 85-page script from
   * 1 scene to 112 in the CLI, and the browser kept showing 1, because
   * `dist/rules/types.js` still held the old predicate. The CLI runs from source
   * via tsx; the server does not. The two disagreed for hours and neither was
   * wrong about what it was running.
   *
   * turbo caches, so this is near-free when nothing changed.
   */
  step('building workspace packages');
  run('pnpm', ['turbo', 'run', 'build', '--filter=@costume/screenplay-parser',
    '--filter=@costume/db', '--filter=@costume/llm']);

  step('starting the API and the web app');

  const api = spawn('pnpm', ['--filter', '@costume/api', 'exec', 'tsx', 'watch', 'src/server.ts'], {
    cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...shared },
  });
  const web = spawn('pnpm', ['--filter', '@costume/web', 'dev'], {
    cwd: ROOT, stdio: 'inherit',
    env: { ...process.env, ...shared, PORT: WEB_PORT },
  });

  /**
   * WHY THIS EXISTS.
   *
   * The URL used to be printed here, immediately, before either server was
   * listening. That produced the one failure this whole script is supposed to
   * prevent: a browser tab showing nothing, and no way to tell "still
   * compiling" from "died" from "was never started".
   *
   * Next takes several seconds to compile on a cold start, so even in the
   * SUCCESS case the printed URL was a lie for a while. Now nothing is printed
   * until both servers actually answer, and if they never do, the reason is
   * named instead of the address.
   */
  const listening = async (url: string): Promise<boolean> => {
    try {
      await fetch(url, { signal: AbortSignal.timeout(2000) });
      return true;
    } catch {
      return false;
    }
  };

  let exited: { who: string; code: number | null } | null = null;
  const watchExit = (who: string) => (code: number | null) => {
    exited ??= { who, code };
  };
  api.on('exit', watchExit('The API'));
  web.on('exit', watchExit('The web app'));

  const deadline = Date.now() + 90_000;
  let apiUp = false;
  let webUp = false;
  while (Date.now() < deadline && exited === null && !(apiUp && webUp)) {
    if (!apiUp) apiUp = await listening(`http://localhost:${API_PORT}/health`);
    if (!webUp) webUp = await listening(`http://localhost:${WEB_PORT}/scene`);
    if (apiUp && webUp) break;
    await new Promise((r) => setTimeout(r, 500));
  }

  if (exited !== null) {
    // One of them died during startup. Its own output is above; what is added
    // here is which one, and that nothing is listening as a result.
    fail(`${exited.who} exited during startup (code ${exited.code ?? 'unknown'})`, [
      'Its output is above. Neither server is listening now — the other was stopped',
      'so you are not left with half a stack, which is a worse place to debug from.',
      '',
      'The containers are still running and still hold your data. Fix the cause and',
      're-run; nothing needs resetting.',
    ]);
  }
  if (!apiUp || !webUp) {
    const which = !apiUp && !webUp ? 'Neither server' : !apiUp ? 'The API' : 'The web app';
    fail(`${which} started but never answered`, [
      `Waited 90 seconds. API ${apiUp ? 'ok' : `silent on ${API_PORT}`}, ` +
        `web ${webUp ? 'ok' : `silent on ${WEB_PORT}`}.`,
      '',
      'That is well past a cold compile, so something is wedged rather than slow.',
      'The output above is from the servers themselves and is the place to look.',
    ]);
  }

  /**
   * Printed only once both servers have ANSWERED a request. The address is now
   * a fact rather than an intention.
   */
  process.stdout.write(
    `\n  ${bold('READY')}  ${dim('— both servers answered')}\n\n` +
    `  ${bold(`http://localhost:${WEB_PORT}`)}  ${dim('← open this')}\n` +
    `  ${dim(`API   http://localhost:${API_PORT}`)}\n` +
    `  ${dim(`MinIO console http://localhost:${MINIO_CONSOLE_PORT}  (costume / costume-secret)`)}\n\n` +
    `  ${dim('Click "Sign in as the development user" —')} ${DEV.email}\n` +
    `  ${dim('Ctrl-C stops both servers. The containers keep running and keep your data.')}\n\n` +
    `  ${dim('THIS TERMINAL MUST STAY OPEN. Closing it stops the servers, and the')}\n` +
    `  ${dim('browser will then show "connection refused" rather than an error page.')}\n\n`,
  );

  const stop = () => { api.kill('SIGTERM'); web.kill('SIGTERM'); };
  process.on('SIGINT', () => {
    process.stdout.write(`\n${dim(ARGS.flags.compose
      ? 'Stopped. Containers still running — `docker compose down` to stop those too.'
      : 'Stopped. --no-compose started no container, so there is nothing else of this run to stop.')}\n`);
    stop();
    process.exit(0);
  });
  process.on('SIGTERM', () => { stop(); process.exit(0); });

  /**
   * If either dies AFTER startup, say so loudly and take the other with it.
   *
   * Previously this exited silently, so a server that fell over mid-session
   * left a terminal that looked idle and a browser that had stopped working,
   * with nothing connecting the two.
   */
  const died = (who: string) => (code: number | null) => {
    process.stderr.write(
      `\n${red(`✖ ${who} stopped (code ${code ?? 'unknown'})`)}\n\n` +
      `  Both servers are now down, so http://localhost:${WEB_PORT} will refuse\n` +
      `  connections. The reason is in the output above.\n\n` +
      `  The containers are untouched. Re-run \`pnpm dev\` when you have fixed it.\n\n`,
    );
    stop();
    process.exit(code ?? 1);
  };
  api.removeAllListeners('exit');
  web.removeAllListeners('exit');
  api.on('exit', died('The API'));
  web.on('exit', died('The web app'));
}

await main();
