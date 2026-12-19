/**
 * A `?next=` value, when it is a path on this site; null otherwise.
 *
 * Resolved against a placeholder origin and kept only if it is still on it, so
 * every spelling a browser reads as another site — `//host`, `/\host`, a
 * scheme — is refused by the same URL parser the browser uses, rather than by
 * a list of prefixes somebody has to keep complete.
 */
const HERE = 'http://same-site.invalid';

export function sameSitePath(next: unknown): string | null {
  // A query value can arrive repeated (an array) or not at all.
  if (typeof next !== 'string' || !next.startsWith('/')) return null;
  let url: URL;
  try {
    url = new URL(next, HERE);
  } catch {
    return null;
  }
  return url.origin === HERE ? `${url.pathname}${url.search}${url.hash}` : null;
}
