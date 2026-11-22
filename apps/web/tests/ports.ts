/**
 * THIS SUITE'S OWN PORTS AND BUILD DIRECTORY.
 *
 * It used to run on 3000/3001 against `.next` — the same ports and the same
 * build directory as `pnpm dev`. With `reuseExistingServer` on, that meant the
 * suite silently attached to a running dev stack, which points at the `costume`
 * database rather than this suite's, so every seeded fixture was invisible and
 * the run failed for a reason that had nothing to do with the code. Turning
 * reuse OFF instead made it fail to bind. Either way the suite could not run
 * while the app was running.
 *
 * That is the same disease as a skip. A suite you have to stop working to run
 * is a suite that stops being run, and it stops being run quietly.
 *
 * So the isolation is total: own ports, own build directory, own database, own
 * bucket. Nothing here is shared with `pnpm dev`, and `reuseExistingServer` is
 * now unconditionally false — there is no dev server on these ports for it to
 * attach to, and if something IS listening we want the loud failure rather than
 * a run against an unknown process.
 *
 * The one shared dependency is the Postgres and MinIO SERVER, which is correct:
 * a test that talks to a different database engine than the one you develop
 * against proves less, not more.
 */
import os from 'node:os';
import path from 'node:path';

/** 31xx rather than 30xx, so a stray process is obvious in `lsof`. */
export const WEB_PORT = Number(process.env['E2E_WEB_PORT'] ?? 3100);
export const API_PORT = Number(process.env['E2E_API_PORT'] ?? 3101);

/**
 * The local stand-in for Pinterest (and, later, Pinterest's API and Pexels):
 * tests/fake-sources.mts. The API reaches it through
 * MOODBOARD_FETCH_TEST_ORIGIN, never the real services.
 */
export const FAKE_SOURCES_PORT = Number(process.env['E2E_FAKE_SOURCES_PORT'] ?? 3102);
export const FAKE_SOURCES_ORIGIN = `http://127.0.0.1:${FAKE_SOURCES_PORT}`;

export const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;
export const API_ORIGIN = `http://localhost:${API_PORT}`;

/**
 * Where this suite's API writes its log (playwright.config.ts), so the log can
 * be read after the run (global-teardown.ts sweeps it for secrets) and by a
 * spec (security-pass.spec.ts finds a request id in it). Named by the API's
 * port, so two checkouts running at once never share one file; truncated at
 * the start of every run, so it holds that run and nothing else.
 */
export const API_LOG_FILE = path.join(os.tmpdir(), `costume-e2e-api-${API_PORT}.log`);

/**
 * A build directory of its own.
 *
 * `next dev` and `next start` write different artifacts into the same tree, so
 * building here while a dev server was running left a half-dev, half-production
 * `.next` and every page 500'd with `Cannot find module './221.js'` — a failure
 * that looks like a corrupt install and is not. Read by next.config.mjs.
 */
export const DIST_DIR = '.next-e2e';
