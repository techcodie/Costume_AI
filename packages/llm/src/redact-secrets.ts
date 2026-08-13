/**
 * Never print a key.
 *
 * An API key reaches a log in one of three ways: someone logs the request
 * headers while debugging, a provider echoes it back in an error body, or an
 * exception message interpolates a URL that carries it as a query parameter.
 * All three are one-line mistakes and all three are permanent once they reach
 * a CI log or a pasted bug report — which, in this repo, is exactly what
 * `--redact` exists to make people comfortable doing.
 *
 * So redaction happens at the point of formatting rather than at the point of
 * care: every adapter runs its error text through this before it is allowed
 * into an Error message.
 */

/**
 * Patterns for values that are keys regardless of where they turn up.
 *
 * Deliberately shape-based rather than name-based: matching on `key=` misses a
 * key echoed inside a JSON error body, and that is the case most likely to
 * happen when nobody is watching.
 */
const KEY_SHAPES: RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/g,          // Google
  /sk-ant-[0-9A-Za-z_-]{20,}/g,       // Anthropic
  /sk-[0-9A-Za-z]{20,}/g,             // generic OpenAI-style
  /\bAKIA[0-9A-Z]{12,}/g,             // AWS access key id
];

/** `…` plus the last four, so a key is still identifiable without being usable. */
function mask(value: string): string {
  return value.length <= 4 ? '****' : `****${value.slice(-4)}`;
}

/**
 * Redact anything key-shaped, plus any exact secret the caller knows about.
 *
 * `known` covers the case the shape patterns cannot: a key from a provider
 * whose format we have not enumerated. An adapter always knows its own key, so
 * it can always pass it, and that makes the guarantee unconditional rather
 * than best-effort.
 */
export function redactSecrets(text: string, known: (string | undefined)[] = []): string {
  let out = text;
  for (const secret of known) {
    if (secret === undefined || secret.trim().length < 8) continue;
    out = out.split(secret).join(mask(secret));
  }
  for (const shape of KEY_SHAPES) out = out.replace(shape, (m) => mask(m));
  return out;
}
