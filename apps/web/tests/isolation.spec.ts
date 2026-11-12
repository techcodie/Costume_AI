import { expect, test } from '@playwright/test';

import config from '../playwright.config';
import { API_PORT, DIST_DIR, FAKE_SOURCES_PORT, WEB_PORT } from './ports';
import { WEB_TEST_DB, OWNER_URL, APP_URL } from './fixtures';

/**
 * THIS SUITE MUST NOT BE ABLE TO ATTACH TO THE DEV STACK.
 *
 * The config used to run on 3000/3001 against `.next` with
 * `reuseExistingServer: !CI`. With a dev stack up, Playwright adopted the dev
 * API — which talks to `costume`, not this suite's database — so every seeded
 * fixture was invisible and the failures pointed at the wrong code entirely.
 * Turning reuse off without moving the ports just swapped that for a bind
 * error. The suite could not run while the app ran, which is the same disease
 * as a skip: it stops being run, and it stops quietly.
 *
 * These are assertions about CONFIGURATION, which is unusual and deliberate.
 * The property being protected is not observable from inside a test run — a
 * suite that has wrongly attached to the dev stack still executes, still
 * reports, and simply lies. So the guard has to sit on the setting itself.
 */
test.describe('the e2e stack is isolated from the dev stack', () => {
  const DEV_WEB = 3000;
  const DEV_API = 3001;

  test('runs on its own ports', () => {
    expect(WEB_PORT).not.toBe(DEV_WEB);
    expect(API_PORT).not.toBe(DEV_API);
    expect([DEV_WEB, DEV_API]).not.toContain(FAKE_SOURCES_PORT);
  });

  test('the browser target and the server port AGREE', () => {
    /**
     * The regression this exists for: CI pinned WEB_BASE_URL to :3000 while
     * this config started its server on :3100. Playwright dutifully did both.
     * Thirty-one tests failed with a connection error that named the port and
     * not the disagreement, and it passed locally because the variable is only
     * set in CI.
     *
     * Asserted here as well as thrown in the config, because the throw only
     * fires when an override is present — this pins the default too.
     */
    const baseURL = config.use?.baseURL;
    expect(baseURL, 'no baseURL configured').toBeDefined();
    expect(new URL(String(baseURL)).port).toBe(String(WEB_PORT));
    const servers = Array.isArray(config.webServer) ? config.webServer : [config.webServer];
    expect(servers.some((s) => s?.port === WEB_PORT), 'nothing serves the baseURL port').toBe(true);
  });

  test('never reuses a server it did not start', () => {
    const servers = Array.isArray(config.webServer) ? config.webServer : [config.webServer];
    // The web app, its API, and the stand-in for Pinterest and Pexels
    // (tests/fake-sources.mts). A fourth server is reviewed here first.
    expect(servers.length).toBe(3);
    for (const server of servers) {
      // Unconditionally false — not `!CI`. Locally is exactly where a dev
      // server is listening, so locally is where reuse does the damage.
      expect(server?.reuseExistingServer).toBe(false);
      expect([WEB_PORT, API_PORT, FAKE_SOURCES_PORT]).toContain(server?.port);
    }
  });

  test('builds into its own directory, not the dev server\'s', () => {
    expect(DIST_DIR).not.toBe('.next');
    const servers = Array.isArray(config.webServer) ? config.webServer : [config.webServer];
    const web = servers.find((s) => s?.port === WEB_PORT);
    expect(web?.env?.['NEXT_DIST_DIR']).toBe(DIST_DIR);
    // And it must point the page at the e2e API, not the dev one.
    expect(web?.env?.['API_BASE_URL']).toBe(`http://localhost:${API_PORT}`);
  });

  test('reads and writes its own database', () => {
    const nameOf = (url: string): string => new URL(url).pathname.replace(/^\//, '');
    expect(WEB_TEST_DB).toBe('costume_web_e2e');
    expect(nameOf(OWNER_URL)).toBe(WEB_TEST_DB);
    expect(nameOf(APP_URL)).toBe(WEB_TEST_DB);
    expect(nameOf(OWNER_URL)).not.toBe('costume');
  });

  test('the API it starts is pointed at that same database', () => {
    const servers = Array.isArray(config.webServer) ? config.webServer : [config.webServer];
    const api = servers.find((s) => s?.port === API_PORT);
    const url = api?.env?.['DATABASE_URL_APP'] ?? '';
    expect(new URL(url).pathname).toBe(`/${WEB_TEST_DB}`);
    // Same server, different database. Isolation must not become "talks to a
    // different Postgres" — that would pass against an empty local default
    // while you believed it had run against your stack.
    expect(new URL(url).port).toBe(new URL(OWNER_URL).port);
  });
});
