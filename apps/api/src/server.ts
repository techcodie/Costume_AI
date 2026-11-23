/** Entry point. Configuration is read HERE and nowhere else in the package. */
import { buildServer } from './app.js';
import { AuthMisconfigured, readAuthConfig, verifyIdentity } from './auth/boot.js';
import { readTrustedProxyHops, THROTTLE_DEGRADED_MESSAGE } from './auth/throttle.js';
import { MoodboardConfigError, readMoodboardConfig, type MoodboardConfig } from './moodboards/config.js';
import { PinterestConfigError, readPinterestConfig } from './moodboards/pinterest.js';
import { readStockConfig, StockConfigError, type StockConfig } from './moodboards/stock.js';
import { FreepikConfigError, readFreepikConfig, type FreepikConfig } from './stock/freepik.js';
import { RazorpayConfigError, readRazorpayConfig, type RazorpayConfig } from './billing/razorpay.js';
import { ShiprocketConfigError, readShiprocketConfig, type ShiprocketConfig } from './couriers/shiprocket.js';
import { MailConfigError, readMailConfig, type MailConfig } from './mail/config.js';

const databaseUrl = process.env['DATABASE_URL_APP'] ?? process.env['DATABASE_URL'];
const jwtSecret = process.env['JWT_SECRET'];

if (databaseUrl === undefined || databaseUrl === '') {
  process.stderr.write('DATABASE_URL_APP is not set.\n');
  process.exit(2);
}
if (jwtSecret === undefined || jwtSecret.length < 32) {
  // Refuse rather than generate one. A server that invents a secret at boot
  // issues tokens that stop verifying on the next deploy, and every pod in a
  // replica set disagrees with every other.
  process.stderr.write('JWT_SECRET is not set, or is shorter than 32 characters.\n');
  process.exit(2);
}

const storageEndpoint = process.env['S3_ENDPOINT'];
const storageBucket = process.env['S3_BUCKET'];
const storageKeyId = process.env['S3_ACCESS_KEY_ID'];
const storageSecret = process.env['S3_SECRET_ACCESS_KEY'];
if (
  storageEndpoint === undefined || storageBucket === undefined ||
  storageKeyId === undefined || storageSecret === undefined
) {
  process.stderr.write(
    'S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are all required.\n',
  );
  process.exit(2);
}

/*
 * ── THE LOGIN, CHECKED BEFORE THE SERVER LISTENS ──
 *
 * Three separate failures, all of them refusals rather than warnings:
 *
 *   1. Variables missing under NODE_ENV=production, or half-set anywhere.
 *   2. AUTH_PASSWORD_HASH that is not argon2id at the configured cost.
 *   3. The configured ids not naming a real user, org, membership and project.
 *
 * (3) is a privileged read and it belongs here rather than in a request path.
 * Without it a typo mints a perfectly valid JWT for an identity that resolves
 * to nothing, and every request then 403s from `withOrgContext` with a message
 * about membership — which reads as a broken authorisation layer instead of a
 * mistyped variable.
 */
let auth;
try {
  auth = readAuthConfig(process.env) ?? undefined;
} catch (error) {
  if (!(error instanceof AuthMisconfigured)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(2);
}

let moodboards: MoodboardConfig;
let pinterest: ReturnType<typeof readPinterestConfig>;
let stock: StockConfig | null;
let freepik: FreepikConfig | null;
let razorpay: RazorpayConfig | null;
let shiprocket: ShiprocketConfig | null;
try {
  moodboards = readMoodboardConfig(process.env);
  pinterest = readPinterestConfig(process.env);
  stock = readStockConfig(process.env);
  freepik = readFreepikConfig(process.env);
  razorpay = readRazorpayConfig(process.env);
  shiprocket = readShiprocketConfig(process.env);
} catch (error) {
  if (!(error instanceof MoodboardConfigError) && !(error instanceof PinterestConfigError)
    && !(error instanceof StockConfigError) && !(error instanceof FreepikConfigError)
    && !(error instanceof RazorpayConfigError) && !(error instanceof ShiprocketConfigError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(2);
}

if (auth !== undefined) {
  try {
    await verifyIdentity(auth, databaseUrl);
  } catch (error) {
    if (!(error instanceof AuthMisconfigured)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exit(2);
  }
} else {
  /*
   * NAMED HERE, IN THE BOOT LOG, AND NOWHERE A CALLER CAN SEE.
   *
   * The route is registered either way and refuses identically with or without
   * a credential — "the login is not configured" in a response would tell an
   * unauthenticated caller the difference between a server with no password and
   * one whose password they have not guessed. A developer reads stderr; an
   * attacker does not.
   */
  const missing = ['AUTH_EMAIL', 'AUTH_PASSWORD_HASH', 'AUTH_USER_ID', 'AUTH_ORG_ID', 'AUTH_PROJECT_ID']
    .filter((name) => {
      const v = process.env[name];
      return v === undefined || v.trim() === '';
    });
  process.stderr.write(
    'The login is not configured, so POST /v1/auth/login will refuse every attempt.\n'
    + `  Unset: ${missing.join(', ')}\n`
    + '  The route is still registered and answers exactly as a wrong password does —\n'
    + '  saying "not configured" in a response would be a fact about this server that\n'
    + '  an unauthenticated caller has no business learning.\n'
    + '  Generate the hash with `pnpm auth:hash`. In development the dev shim still works.\n',
  );
}

/*
 * DEMO_MODE IS GONE. It existed because the dev shim was the only login there
 * was; there is a real one now, so the flag is purely a bypass. Throwing
 * rather than ignoring: a variable that used to do something must fail loudly
 * when it stops, or a demo deploy comes up looking healthy with no login.
 */
if (process.env['DEMO_MODE'] !== undefined) {
  process.stderr.write(
    'DEMO_MODE is set and no longer exists.\n\n'
    + '  It was the documented escape hatch that let the development login shim run\n'
    + '  under NODE_ENV=production, and it existed only because there was no real\n'
    + '  login. There is one now: POST /v1/auth/login, configured with AUTH_EMAIL and\n'
    + '  AUTH_PASSWORD_HASH. A hosted demo signs in with that credential like anybody\n'
    + '  else.\n\n'
    + '  Refusing to start rather than ignoring the variable is deliberate. A flag\n'
    + '  that silently stopped working would leave a deployment that looks configured\n'
    + '  for a demo and has no way in.\n\n'
    + '  Unset DEMO_MODE.\n',
  );
  process.exit(2);
}

const proxy = readTrustedProxyHops(process.env);
if (proxy.invalid) {
  process.stderr.write('TRUSTED_PROXY_HOPS must be an integer between 0 and 8.\n');
  process.exit(2);
}
if (proxy.hops === undefined && auth !== undefined) {
  // NOT FATAL — the global cap still holds. Loud, because the guarantee is
  // materially weaker and the difference is invisible from outside.
  process.stderr.write(`${THROTTLE_DEGRADED_MESSAGE}\n`);
}

let mail: MailConfig | null;
try {
  mail = readMailConfig(process.env);
} catch (error) {
  if (!(error instanceof MailConfigError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(2);
}
if (mail === null) process.stderr.write('SMTP_HOST is not set — mail is not set up; mails stay queued and say so.\n');
// Update 5, Prompt 12: care mail goes to a platform setting now. Said once, by name, so a
// deployment that set CARE_EMAIL does not believe its care mail still goes there.
if ((process.env['CARE_EMAIL'] ?? '').trim() !== '') {
  process.stderr.write('CARE_EMAIL is set and is no longer read: care messages and call requests go to the "Costume designer help" address set at /admin/settings (the care.emailDesigner setting). Set it there, then unset CARE_EMAIL.\n');
}

const app = await buildServer({
  mail,
  redisUrl: process.env['REDIS_URL'],
  auth,
  // Where the web app is, for the links in mail (verify, reset, invitations).
  publicUrl: process.env['PUBLIC_WEB_URL'] ?? 'http://localhost:3000',
  // POST /v1/auth/demo exists only with DEMO_MODE=1 (Update 5, Prompt 6).
  demoMode: process.env['DEMO_MODE'] === '1',
  throttle: { trustedProxyHops: proxy.hops },
  databaseUrl,
  jwtSecret,
  logger: true,
  moodboards,
  pinterest,
  stock,
  freepik,
  razorpay,
  shiprocket,
  // Update 5, Prompt 16: exports every 30 s (and at once when asked), closures every 15 minutes, health every 5 minutes.
  schedules: { exportsMs: 30_000, closuresMs: 15 * 60_000, healthMs: 5 * 60_000 },
  storage: {
    endpoint: storageEndpoint,
    bucket: storageBucket,
    accessKeyId: storageKeyId,
    secretAccessKey: storageSecret,
    region: process.env['S3_REGION'] ?? 'us-east-1',
  },
});
await app.listen({ port: Number(process.env['PORT'] ?? 3001), host: process.env['HOST'] ?? '0.0.0.0' });
