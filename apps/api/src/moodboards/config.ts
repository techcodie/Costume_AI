/**
 * MOODBOARD SWITCHES, read in ONE place.
 *
 * `server.ts` calls this with `process.env` and passes the result into
 * `buildServer`, so tests build servers with any setting and test this
 * function directly. A value outside the allowed set stops the API from
 * starting, with a message naming what is allowed — a typo in a switch that
 * governs what the server fetches must not silently mean "on".
 */
export interface MoodboardConfig {
  /** MOODBOARD_LINK_FETCH: on unless set to `off`. Off answers 404 on the import route. */
  linkFetch: boolean;
  /**
   * MOODBOARD_FETCH_TEST_ORIGIN: tests only. Every allowed host is reached at
   * this origin over plain http, with `X-Original-Host`. Refused in production.
   */
  fetchTestOrigin: URL | null;
}

export class MoodboardConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoodboardConfigError';
  }
}

export function readMoodboardConfig(env: Record<string, string | undefined>): MoodboardConfig {
  const rawFetch = (env['MOODBOARD_LINK_FETCH'] ?? '').trim();
  if (rawFetch !== '' && rawFetch !== 'on' && rawFetch !== 'off') {
    throw new MoodboardConfigError(
      `MOODBOARD_LINK_FETCH must be "on" or "off" (or unset, which means on); got "${rawFetch}".`,
    );
  }

  const rawOrigin = (env['MOODBOARD_FETCH_TEST_ORIGIN'] ?? '').trim();
  let fetchTestOrigin: URL | null = null;
  if (rawOrigin !== '') {
    if (env['NODE_ENV'] === 'production') {
      throw new MoodboardConfigError(
        'MOODBOARD_FETCH_TEST_ORIGIN is set while NODE_ENV=production. It sends every '
        + 'Pinterest request to a test server and must never be set in production.',
      );
    }
    try {
      fetchTestOrigin = new URL(rawOrigin);
    } catch {
      throw new MoodboardConfigError('MOODBOARD_FETCH_TEST_ORIGIN must be an origin such as http://127.0.0.1:4599.');
    }
    if (fetchTestOrigin.protocol !== 'http:' || fetchTestOrigin.pathname !== '/') {
      throw new MoodboardConfigError('MOODBOARD_FETCH_TEST_ORIGIN must be an http origin with no path, such as http://127.0.0.1:4599.');
    }
  }

  return { linkFetch: rawFetch !== 'off', fetchTestOrigin };
}
