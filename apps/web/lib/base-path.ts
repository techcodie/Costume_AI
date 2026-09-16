/**
 * THE PATH PREFIX THE APP IS SERVED UNDER, IN ONE PLACE.
 *
 * The product lives at `styleit.in/costumeai`. The root of that domain already
 * serves a deliberate placeholder with `noindex` and a valid certificate, and
 * that stays — `basePath` leaves `/` alone, so the two coexist.
 *
 * ── THE DEPLOYMENT CONTRACT THIS IS BUILT AGAINST ──
 *
 * nginx PRESERVES the prefix:
 *
 *     location /costumeai/ { proxy_pass http://localhost:3000; }
 *                                                            ^ no trailing path
 *
 * so `/costumeai/scene` arrives at Next as `/costumeai/scene`, which is exactly
 * what `basePath` expects. A TRAILING SLASH on `proxy_pass` — `http://localhost:3000/`
 * — makes nginx STRIP the prefix and hand Next `/scene`, and then every route
 * 404s and every asset under `/costumeai/_next/*` is missing. That one character
 * is the difference between this working and nothing working.
 *
 * `assetPrefix` is deliberately NOT set: `basePath` already covers `/_next/*`,
 * and setting both is how people end up with `/costumeai/costumeai/_next`.
 *
 * ── WHAT basePath DOES AND DOES NOT DO ──
 *
 * Next prefixes `<Link>`, the router, `redirect()` and `/_next/*` on its own.
 * It does NOT touch a raw string: a `fetch('/api/…')`, an `<a href="/…">`, an
 * `<img src="/…">`, or a test navigating to a literal path. Those are what
 * `withBasePath` is for, and `tests/no-4xx-under-the-prefix.spec.ts` is what
 * catches the ones somebody forgets.
 */

export const BASE_PATH = '/costumeai';

/**
 * Prefix an app-absolute path. Leaves anything else exactly as it is.
 *
 * ── THE THREE CASES, AND WHY THE THIRD IS A GUARD RATHER THAN A CASE ──
 *
 *   '/api/scripts'        -> '/costumeai/api/scripts'   app-absolute: prefix it
 *   'https://s3/…?sig=…'  -> unchanged                  absolute: never touch
 *   '//cdn.example/x.js'  -> unchanged                  PROTOCOL-RELATIVE
 *
 * The third is the one worth naming. `//host/path` starts with a slash, so a
 * naive `startsWith('/')` turns it into `/costumeai//host/path` — a same-origin
 * path that 404s, from a URL that was never ours to rewrite. Nothing in this
 * app uses one today; the guard is here so the class cannot appear later,
 * rather than so today's code is correct.
 *
 * The absolute-URL case is not cosmetic either: the browser PUTs files straight
 * to presigned S3 URLs, and prefixing one would send an upload to this app.
 */
export function withBasePath(url: string): string {
  if (!url.startsWith('/')) return url;
  if (url.startsWith('//')) return url;
  return `${BASE_PATH}${url}`;
}

/**
 * `fetch`, with app-absolute paths prefixed.
 *
 * Client components call this instead of `fetch` so the prefix is applied by
 * CONSTRUCTION rather than by each author remembering. The presigned-upload
 * calls in SceneStudio, MeasurementSpecEditor and EmbroideryStudio go through
 * it too and are correctly untouched, because they carry absolute URLs — which
 * is the whole reason the rule lives in one function instead of in seventy
 * string literals.
 */
export function webFetch(input: string, init?: RequestInit): Promise<Response> {
  return fetch(withBasePath(input), init);
}
