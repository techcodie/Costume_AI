import { defineConfig } from '@playwright/test';

import {
  API_LOG_FILE, API_PORT, DIST_DIR, FAKE_SOURCES_ORIGIN, FAKE_SOURCES_PORT, WEB_ORIGIN, WEB_PORT,
} from './tests/ports';

/**
 * Playwright against the REAL stack: a real Postgres, a real MinIO, the real
 * Fastify API and a real Next build. No mocks and no route interception.
 *
 * Intercepting the API here would test the components against a fixture, which
 * is precisely the thing that let the prototype look finished while backing
 * nothing. The whole value of these tests is that they fail when the parser,
 * the API or the schema changes shape.
 *
 * ── IT RUNS WHILE `pnpm dev` IS RUNNING ──
 *
 * Own ports, own build directory, own database, own bucket. See tests/ports.ts
 * for why: sharing 3000/3001 and `.next` with the dev stack made this suite
 * unrunnable without stopping the app, and a suite you must stop working to run
 * is one that quietly stops being run.
 */
/**
 * The browser's target and the server's port MUST agree, or nothing works and
 * nothing says why.
 *
 * `WEB_BASE_URL` used to be pinned to :3000 in CI. When this suite moved to its
 * own ports so it could run alongside `pnpm dev`, that override stayed behind
 * and won — Playwright started a server on 3100 and drove the browser at 3000.
 * Every test failed with `net::ERR_CONNECTION_REFUSED` thirty-one times over,
 * and the message named the port but not the disagreement. Locally the variable
 * is unset, so it passed. That is the shape of an environment difference: green
 * where you look, red where you do not.
 *
 * An override is still allowed — pointing the suite at an already-running
 * instance is legitimate — but it must be CONSISTENT with the server this
 * config would start. Disagreement is now a startup error naming both sides.
 */
/** The fake Pinterest app the suite's API is configured with. Test values only. */
const PINTEREST_TEST_APP = {
  id: 'fake-app-id',
  secret: 'fake-app-secret',
  tokenKey: Buffer.alloc(32, 7).toString('base64'),
};
/** The fake Shiprocket API user, and the server key connections are encrypted with. Test values only. */
export const SHIPROCKET_TEST_USER = {
  email: 'api-user@e2e-studio.test',
  password: 'e2e-shiprocket-api-password',
  serverKey: Buffer.alloc(32, 9).toString('base64'),
};

function resolveBaseUrl(): string {
  const override = process.env['WEB_BASE_URL'];
  if (override === undefined || override === '') return WEB_ORIGIN;
  const port = Number(new URL(override).port || '80');
  if (port !== WEB_PORT) {
    throw new Error(
      `\n  WEB_BASE_URL points at port ${port}, but this config starts its web server on ` +
        `${WEB_PORT}.\n` +
        `    WEB_BASE_URL = ${override}\n` +
        `    webServer    = http://localhost:${WEB_PORT}  (apps/web/tests/ports.ts)\n\n` +
        '  The browser would navigate somewhere nothing is listening and every test\n' +
        '  would fail with a connection error that names the port but not the cause.\n' +
        '  Either unset WEB_BASE_URL and let the suite own its ports, or set\n' +
        '  E2E_WEB_PORT to match.\n',
    );
  }
  return override;
}

export default defineConfig({
  testDir: './tests',
  /*
   * ── `--shard` IS A WORKAROUND FOR A TIME LIMIT, NOT AN EQUIVALENT RUN ──
   *
   * Splitting the suite (`--shard=1/2`, `--shard=2/2`) halves how much work is
   * in flight at once, so a sharded run is SYSTEMATICALLY LESS LIKELY to
   * surface a load-sensitive defect than the whole suite in one process.
   *
   * That is not hypothetical here. `unreadable-is-not-empty` stops the database
   * and waits for eight pages to report the outage; it timed out at 90s twice
   * in FULL runs, passed in 22.7s in isolation, and never failed sharded. The
   * full run is how that defect surfaced at all — techcodie fixed it in
   * `53e0b95` / `97d2b1f` by checking the pages concurrently and raising the
   * budget, and neither the diagnosis nor the fix would have been prompted by a
   * sharded green.
   *
   * ── AND A CONTENDED TIMING IS NOT A COST ──
   *
   * `body-simulation.spec.ts` was reported here as "6.1m", which was wrong and
   * is worth correcting rather than deleting. That figure came from Playwright's
   * slow-file line inside a shard that itself took 14.3m, on a machine carrying
   * a VM at 34.8% and twenty node processes. Measured on its own the file is
   *
   *     142.6s wall clock, 101.5s in test bodies, 26 tests
   *     ZERO waitForTimeout; under 2s of fixed sleeps in the whole file
   *     38 navigations and seeds — genuine interaction work
   *
   * So it is not the fixed-sleep class and there is nothing to reclaim by
   * deleting waits. It is still the largest single file, and isolating it
   * behind its own project or a `@slow` tag would keep the rest locally
   * runnable — PROPOSED, not done: it is another contributor's spec file and
   * restructuring it on a runtime hunch is how a green suite quietly stops
   * covering something.
   *
   * The general lesson is the one that keeps recurring: a number measured under
   * load is a measurement OF the load. Re-measure in isolation before calling
   * anything slow.
   *
   * So: shard when a runner or a tool imposes a wall-clock cap, and SAY SO when
   * reporting the result. A green sharded suite is weaker evidence than a green
   * full one for anything timing-sensitive, and it must not become the default
   * without that being stated. CI runs it unsharded, which is the run that
   * counts.
   */
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  /**
   * ZERO RETRIES, DELIBERATELY, and it stays that way.
   *
   * This suite has a real intermittent: a scene-count that never appears after
   * an upload, seen twice in CI and once in seven local runs. A retry would
   * turn it green and label it "flaky", which is the same wrong-green this
   * repo has already been burned by — a masked failure is indistinguishable
   * from no failure. It must keep failing until somebody finds it.
   */
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  /**
   * NEVER WIPE THE PREVIOUS RUN'S EVIDENCE.
   *
   * The default clears `test-results` at the start of every run. That is fine
   * for a deterministic suite and actively harmful for an intermittent one: a
   * failure was reproduced locally, and the next two passing runs deleted its
   * trace before it could be read. An intermittent that erases its own
   * diagnosis can only ever be re-encountered, never understood.
   *
   * 'failures-only' keeps what failed and discards what passed, so the
   * directory holds evidence rather than everything.
   */
  preserveOutput: 'failures-only',
  use: {
    baseURL: resolveBaseUrl(),
    trace: 'retain-on-failure',
    /* The screenshot and the DOM at the moment of failure, not just a stack. */
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  /**
   * Both servers are started here, so a bare `pnpm test` works.
   *
   * `reuseExistingServer` is UNCONDITIONALLY false, in CI and locally alike.
   * When it was `!CI` this suite would attach to whatever happened to be
   * listening — the dev API, pointed at the `costume` database rather than
   * this suite's, so every seeded fixture was invisible and the failures had
   * nothing to do with the code under test. A stale process serving an old
   * build is the same trap in slower motion. If these ports are occupied we
   * want the bind error, not a silent adoption.
   */
  webServer: [
    {
      /*
       * THE STAND-IN FOR PINTEREST. One small local server that answers by the
       * `X-Original-Host` header the API sends through its test origin — see
       * tests/fake-sources.mts. Nothing in this suite reaches the real service.
       */
      command: 'pnpm exec tsx tests/fake-sources.mts',
      port: FAKE_SOURCES_PORT,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        FAKE_SOURCES_PORT: String(FAKE_SOURCES_PORT),
        FAKE_PINTEREST_APP_ID: PINTEREST_TEST_APP.id,
        FAKE_PINTEREST_APP_SECRET: PINTEREST_TEST_APP.secret,
        FAKE_PEXELS_KEY: 'fake-pexels-key',
        // The research box's web sources (Brave Search), faked: the same key on both sides.
        FAKE_BRAVE_KEY: 'fake-brave-key',
        FAKE_FREEPIK_KEY: 'fake-freepik-key',
        // Razorpay, faked (Update 5, Prompt 11): the same keys on both sides.
        FAKE_RAZORPAY_KEY_ID: 'rzp_test_e2e',
        FAKE_RAZORPAY_KEY_SECRET: 'e2e-razorpay-key-secret',
        FAKE_RAZORPAY_WEBHOOK_SECRET: 'e2e-razorpay-webhook-secret',
        FAKE_RAZORPAY_WEBHOOK_URL: `http://localhost:${API_PORT}/v1/billing/webhooks/razorpay`,
        // Shiprocket, faked (preview36 completion, Courier Partners): the API user the specs type in.
        FAKE_SHIPROCKET_EMAIL: SHIPROCKET_TEST_USER.email,
        FAKE_SHIPROCKET_PASSWORD: SHIPROCKET_TEST_USER.password,
      },
    },
    {
      /*
       * MIGRATE, THEN START. Playwright runs webServer BEFORE globalSetup, so
       * without the first half the API boots on the previous run's schema —
       * see tests/prepare-db.mts. The `&&` matters: a failed migration must
       * stop the server starting, not be a line above one that started anyway.
       *
       * THE API'S LOG GOES TO A FILE (Update 5, Prompt 19.2). Playwright
       * discards a web server's stdout, so nothing was lost by keeping it:
       * tests/global-teardown.ts sweeps it for anything key-shaped once the
       * last test has run. Only stdout moves; a boot failure on stderr still
       * reaches this console.
       */
      command:
        'pnpm --filter @costume/web exec tsx tests/prepare-db.mts'
        + ` && pnpm --filter @costume/api exec tsx src/server.ts > ${JSON.stringify(API_LOG_FILE)}`,
      port: API_PORT,
      reuseExistingServer: false,
      timeout: 60_000,
      cwd: '../..',
      env: {
        // Points at THIS SUITE'S database, not the shared one. See
        // tests/fixtures.ts — three packages reset schemas concurrently.
        DATABASE_URL_APP: (() => {
          const base = process.env['DATABASE_URL_APP']
            ?? `postgres://costume_app:costume_app@localhost:${process.env['POSTGRES_PORT'] ?? '5432'}/costume`;
          const url = new URL(base);
          url.pathname = '/costume_web_e2e';
          return url.toString();
        })(),
        JWT_SECRET: process.env['JWT_SECRET'] ?? 'web-e2e-secret-at-least-32-characters!!',
        S3_ENDPOINT: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
        // Update 5, Prompt 2: live events (Redis) and the mail outbox (Mailpit), the stack's own.
        REDIS_URL: process.env['REDIS_URL'] ?? `redis://localhost:${process.env['REDIS_PORT'] ?? '6379'}`,
        SMTP_HOST: process.env['SMTP_HOST'] ?? 'localhost',
        SMTP_PORT: process.env['SMTP_PORT'] ?? process.env['MAILPIT_SMTP_PORT'] ?? '1025',
        S3_BUCKET: 'costume-web-e2e',
        // Update 5, Prompt 6: the links in verify, reset and invitation mail point at this web server.
        PUBLIC_WEB_URL: WEB_ORIGIN,
        S3_ACCESS_KEY_ID: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
        S3_SECRET_ACCESS_KEY: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
        /*
         * THE FAKE IMAGE PROVIDER, so an image path can be driven end to end
         * without spending.
         *
         * Without it the only reachable assertion about images is "the button
         * is visible" — which is what the grid spec had, with a comment saying
         * there was no fake to use. That comment was true when it was written
         * and stopped being true when the provider was built; the gap it left
         * is that nothing checked an image ever ARRIVES, or arrives filed under
         * the right thing.
         *
         * `fakeImagesInstalled()` refuses to answer under NODE_ENV=production,
         * so this cannot leak into a real deployment by being set.
         */
        IMAGE_PROVIDER: 'fake',
        /*
         * THE FAKE TEXT PROVIDER, PINNED (Update 5, Prompt 10). It is already
         * the default outside production, but the API inherits this shell's
         * environment, and an exported LLM_PROVIDER would otherwise send the
         * research and helper specs to a paid model. Its answers say "FAKE".
         */
        LLM_PROVIDER: 'fake',
        /*
         * And the fake transcriber (Update 5, Prompt 10d), refused under
         * production like the others, with one-minute parts so a short clip
         * has several. ffmpeg runs for real.
         */
        TRANSCRIBE_PROVIDER: 'fake',
        TRANSCRIBE_CHUNK_SECONDS: '60',
        /*
         * ── A REAL CREDENTIAL, SO THE REAL SIGN-IN SCREEN CAN BE DRIVEN ──
         *
         * Before this, no test anywhere exercised signing in. `useSession` in
         * fixtures.ts mints a token and sets the three cookies directly, which
         * is right for the 400-odd specs that are about something else — and it
         * meant the screen a human actually uses had never been loaded, let
         * alone submitted. Same gap as a route that only exists in production.
         *
         * The hash below is argon2id of AUTH_TEST_PASSWORD at the shipped
         * parameters, with a fixed salt so anyone can re-derive it. It is a
         * TEST credential for a throwaway database and is deliberately in the
         * open — there is nothing behind it.
         */
        AUTH_EMAIL: 'e2e@costume.test',
        AUTH_PASSWORD_HASH:
          '$argon2id$v=19$m=19456,t=2,p=1$AQIDBAUGBwgJCgsMDQ4PEA$2eOC/DNmQ2eGMS2Ba1bjXA6oCyaUWcH0yQfkrso8D+I',
        // The same three `tests/prepare-db.mts` seeds, before this server boots.
        AUTH_USER_ID: 'a11ce000-0000-4000-8000-000000000001',
        AUTH_ORG_ID: 'a11ce000-0000-4000-8000-000000000002',
        AUTH_PROJECT_ID: 'a11ce000-0000-4000-8000-000000000003',
        /*
         * ONE, NOT ZERO. The web app proxies /api/login to the API, so with 0
         * the API keys every login on the Next.js server's socket address and
         * the per-IP throttle silently becomes a second global cap. Measured.
         */
        TRUSTED_PROXY_HOPS: '1',
        // Every Pinterest request goes to tests/fake-sources.mts instead.
        MOODBOARD_FETCH_TEST_ORIGIN: FAKE_SOURCES_ORIGIN,
        // AI-version URLs live 2 seconds here (60 in production), so the
        // studio's refresh-on-failure path is exercised for real.
        MOODBOARD_TEST_DOWNLOAD_TTL_SECONDS: '2',
        // Pinterest connect against the fake: its OAuth page and API live in
        // tests/fake-sources.mts. The key below is a fixed test value.
        PINTEREST_APP_ID: PINTEREST_TEST_APP.id,
        PINTEREST_APP_SECRET: PINTEREST_TEST_APP.secret,
        PINTEREST_REDIRECT_URI: `${WEB_ORIGIN}/api/pinterest/callback`,
        PINTEREST_TOKEN_KEY: PINTEREST_TEST_APP.tokenKey,
        PINTEREST_API_BASE: FAKE_SOURCES_ORIGIN,
        PINTEREST_OAUTH_URL: `${FAKE_SOURCES_ORIGIN}/oauth/`,
        // Stock search against the fake's Pexels endpoints (test key only).
        // The research box's web sources, reached through MOODBOARD_FETCH_TEST_ORIGIN like every guarded GET.
        BRAVE_SEARCH_API_KEY: 'fake-brave-key',
        PEXELS_API_KEY: 'fake-pexels-key',
        PEXELS_API_BASE: FAKE_SOURCES_ORIGIN,
        // And Freepik's Magnific API, the same way (Update 5, Prompt 10e).
        FREEPIK_API_KEY: 'fake-freepik-key',
        FREEPIK_API_BASE: FAKE_SOURCES_ORIGIN,
        // Razorpay Subscriptions and Checkout, against the fake (Update 5, Prompt 11). Test keys only.
        RAZORPAY_KEY_ID: 'rzp_test_e2e',
        RAZORPAY_KEY_SECRET: 'e2e-razorpay-key-secret',
        RAZORPAY_WEBHOOK_SECRET: 'e2e-razorpay-webhook-secret',
        RAZORPAY_PLAN_PLUS: 'plan_E2ePlus',
        RAZORPAY_PLAN_GOLD: 'plan_E2eGold',
        RAZORPAY_PLAN_PLATINUM: 'plan_E2ePlatinum',
        RAZORPAY_API_BASE: FAKE_SOURCES_ORIGIN,
        RAZORPAY_CHECKOUT_URL: `${FAKE_SOURCES_ORIGIN}/v1/checkout.js`,
        // Courier Partners' Shiprocket connection (preview36 completion), against the fake. The key is a fixed test value.
        SHIPROCKET_CREDENTIALS_KEY: SHIPROCKET_TEST_USER.serverKey,
        SHIPROCKET_API_BASE: FAKE_SOURCES_ORIGIN,
        PORT: String(API_PORT),
      },
    },
    {
      /**
       * BUILD THEN START, every run, into this suite's OWN directory.
       *
       * `rm -rf <dist>/types` first. Next generates a typed-route file per
       * route handler and does NOT remove them when a route is deleted, so
       * renaming app/api/scenes to app/api/drafts left a types file pointing at
       * a module that no longer existed. The build succeeded and every page
       * 500'd with "Internal Server Error" — a stale build directory producing
       * a failure that looks like broken code and is not.
       *
       * Next's incremental cache keeps the rebuild cheap, and building
       * guarantees the suite tests current code rather than whatever was last
       * written.
       */
      command:
        `rm -rf ${DIST_DIR}/types && pnpm exec next build && pnpm exec next start -p ${WEB_PORT}`,
      port: WEB_PORT,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        NEXT_DIST_DIR: DIST_DIR,
        API_BASE_URL: `http://localhost:${API_PORT}`,
        /*
         * THE PAGE POLICY'S TWO CONFIGURED ORIGINS (Update 5, Prompt 19.2;
         * lib/csp.ts). The storage domain is the API's S3_ENDPOINT, the same
         * expression as the API's above, because the API signs every file URL
         * against it. The test origin is the stand-in that serves Razorpay's
         * checkout script and the stock and pin pictures in this suite.
         */
        S3_ENDPOINT: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
        CSP_TEST_ORIGIN: FAKE_SOURCES_ORIGIN,
        // The sign-in's video (Update 5, Prompt 18.3), on fake object storage: tests/fake-sources.mts
        // answers 404 until a spec puts a video there, so every other spec sees the canvas reel.
        NEXT_PUBLIC_HERO_VIDEO_WEBM: `${FAKE_SOURCES_ORIGIN}/brand/hero-e2e.webm`,
        NEXT_PUBLIC_HERO_POSTER: `${FAKE_SOURCES_ORIGIN}/brand/hero-e2e-poster.png`,
        NEXT_PUBLIC_HERO_CREDIT: 'test reel',
      },
    },
  ],
  globalSetup: './tests/global-setup.ts',
  // After the last test, while the servers are still up: the API's log, swept for secrets.
  globalTeardown: './tests/global-teardown.ts',
});
