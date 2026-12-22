/**
 * THE CONTENT-SECURITY-POLICY — Update 5, Prompt 19.2.
 *
 * Every page answers with a policy naming exactly the origins this app loads
 * from (middleware.ts sets it, per request). A page's own inline scripts —
 * Next's bootstrap and the theme script in app/layout.tsx — run because they
 * carry this request's nonce. An injected script does not, and neither does an
 * inline event handler (`<img onerror=…>`), which is the shape an XSS through
 * markup takes.
 *
 * ── THE ORIGINS, AND WHAT LOADS FROM EACH ──
 *
 *   'self'                      the app, its API proxies (/api/*), public/
 *   the storage domain          every studio file: pictures, video and audio,
 *                               the PDF frame (ServerMedia), the presigned PUT
 *                               and reads of signed URLs. Signed URLs are
 *                               signed against S3_ENDPOINT's origin
 *                               (apps/api/src/storage.ts), so that origin IS
 *                               the storage domain, read from configuration.
 *   checkout.razorpay.com       Razorpay Checkout's script (PlanChoose), and frame
 *   api.razorpay.com            the frame checkout.js opens, and its calls
 *   www.youtube-nocookie.com    the knowledge base's player (KnowledgeMedia)
 *   img.youtube.com             that player's thumbnails
 *   images.pexels.com           Pexels results, shown before one is kept
 *   img.freepik.com             Freepik results, the same
 *   fonts.googleapis.com        the faces a theme, Website fonts, the screenplay
 *                               view and the Fashion Law Library load when shown
 *                               (lib/themes.ts, lib/site-fonts.ts,
 *                               ScreenplayText, FashionLawApp); the design's own
 *                               faces are this site's (app/fonts.css)
 *   fonts.gstatic.com           and their files
 *   data: and blob:             pictures drawn in the page (a garment's SVG,
 *                               a canvas) and files read before upload; and
 *                               one fetch of a canvas's data: URL
 *
 * ── WHAT IS NOT IN IT, ON PURPOSE ──
 *
 * No 'unsafe-inline' for scripts, and no 'strict-dynamic': the host list is
 * the rule, so it has to be the whole of it. Styles keep 'unsafe-inline'
 * because React renders `style={…}` as style attributes on almost every
 * screen, and a nonce cannot cover an attribute. `upgrade-insecure-requests`
 * is left out: every production origin above is already https, and the
 * development and test storage is plain http on localhost, which it would
 * break. Razorpay's checkout.js also beacons to lumberjack.razorpay.com
 * (telemetry, read from the script on 23 Nov 2026); that is refused, and the
 * script catches the failure — payments happen inside api.razorpay.com's frame.
 *
 * Edge-safe: middleware runs this, so it uses Web APIs only.
 */

export const RAZORPAY_CHECKOUT = 'https://checkout.razorpay.com';
export const RAZORPAY_API = 'https://api.razorpay.com';
export const YOUTUBE_PLAYER = 'https://www.youtube-nocookie.com';
export const YOUTUBE_THUMBNAILS = 'https://img.youtube.com';
export const PEXELS_IMAGES = 'https://images.pexels.com';
export const FREEPIK_IMAGES = 'https://img.freepik.com';
export const GOOGLE_FONTS_CSS = 'https://fonts.googleapis.com';
export const GOOGLE_FONTS_FILES = 'https://fonts.gstatic.com';

/** Every fixed outside origin the policy names, for the tests and the build log. */
export const OUTSIDE_ORIGINS = [
  RAZORPAY_CHECKOUT, RAZORPAY_API, YOUTUBE_PLAYER, YOUTUBE_THUMBNAILS,
  PEXELS_IMAGES, FREEPIK_IMAGES, GOOGLE_FONTS_CSS, GOOGLE_FONTS_FILES,
] as const;

export interface CspConfig {
  /** S3_ENDPOINT's origin: where the browser reads and writes the studio's files. Null when unset. */
  storageOrigin: string | null;
  /**
   * CSP_TEST_ORIGIN — tests only. The e2e suite's stand-in for Razorpay, Pexels,
   * Freepik and Pinterest (apps/web/tests/fake-sources.mts) serves the checkout
   * script and the stock and pin pictures from one local origin, and the
   * sign-in's video and poster from its fake `brand/` store. Accepted only
   * as a loopback http origin, so a slip in a real deployment cannot widen the
   * policy past the visitor's own machine.
   */
  testOrigin: string | null;
  /** `next dev`: React uses eval for its debugging aids. Never in a build. */
  development: boolean;
}

export class CspConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CspConfigError';
  }
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** S3_ENDPOINT → its origin, or null when unset. Anything that is not an http(s) URL is refused. */
function storageOriginOf(raw: string | undefined): string | null {
  const value = (raw ?? '').trim();
  if (value === '') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CspConfigError('S3_ENDPOINT must be the storage URL, such as https://storage.example.com.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new CspConfigError('S3_ENDPOINT must be an http or https URL.');
  }
  return url.origin;
}

function testOriginOf(raw: string | undefined): string | null {
  const value = (raw ?? '').trim();
  if (value === '') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CspConfigError('CSP_TEST_ORIGIN must be an origin such as http://127.0.0.1:3102.');
  }
  if (url.protocol !== 'http:' || !LOOPBACK.has(url.hostname) || url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new CspConfigError(
      'CSP_TEST_ORIGIN is for the test suite\'s local stand-ins only: a loopback http origin with no path, '
      + 'such as http://127.0.0.1:3102. It must never be set on a real deployment.',
    );
  }
  return url.origin;
}

/**
 * The policy's configuration, from the environment. Throws `CspConfigError`
 * on a value that is set and wrong, and — under NODE_ENV=production — on a
 * missing S3_ENDPOINT: without it every studio picture, video and upload is
 * refused by the policy, so the server refuses to start instead
 * (instrumentation.ts).
 */
export function readCspConfig(env: Record<string, string | undefined>): CspConfig {
  const storageOrigin = storageOriginOf(env['S3_ENDPOINT']);
  if (storageOrigin === null && env['NODE_ENV'] === 'production') {
    throw new CspConfigError(
      'S3_ENDPOINT is not set on the web server.\n\n'
      + '  The Content-Security-Policy names the storage domain, and that domain is\n'
      + '  S3_ENDPOINT\'s origin (the API signs every file URL against it). Without it\n'
      + '  every studio picture, video and upload would be refused in the browser.\n\n'
      + '  Set S3_ENDPOINT on the web server to the same value the API has.',
    );
  }
  return {
    storageOrigin,
    testOrigin: testOriginOf(env['CSP_TEST_ORIGIN']),
    development: env['NODE_ENV'] === 'development',
  };
}

/** For middleware: the configuration, or the narrowest policy when it is wrong (boot has already refused it). */
export function cspConfigOrNarrowest(env: Record<string, string | undefined>): CspConfig {
  try {
    return readCspConfig(env);
  } catch {
    return { storageOrigin: null, testOrigin: null, development: env['NODE_ENV'] === 'development' };
  }
}

/**
 * An origin a website's page is served from, as it may stand in `frame-ancestors`: https, or http on this machine,
 * a host and an optional port, and nothing a header could be split on. 0242's CHECK allows no other shape; this
 * holds the header to it whatever reaches it.
 */
export function isFramingOrigin(o: string): boolean {
  return /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$/.test(o)
    || /^http:\/\/(localhost|127\.0\.0\.1)(:[0-9]{1,5})?$/.test(o);
}

/** A fresh nonce: 16 random bytes, base64. One per request, never reused. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

/**
 * The header's value. Each directive lists exactly what loads through it.
 *
 * `frameAncestors`: the other origins that may show this page in a frame, beside this app. Only /embed/<siteId>
 * passes any (middleware.ts, from the website's own list, 0242); every other page is framed by this app alone.
 */
export function contentSecurityPolicy(config: CspConfig & { nonce: string; frameAncestors?: readonly string[] }): string {
  const storage = config.storageOrigin === null ? [] : [config.storageOrigin];
  const test = config.testOrigin === null ? [] : [config.testOrigin];
  const directives: readonly (readonly [string, readonly string[]])[] = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", `'nonce-${config.nonce}'`, RAZORPAY_CHECKOUT, ...test, ...(config.development ? ["'unsafe-eval'"] : [])]],
    ['style-src', ["'self'", "'unsafe-inline'", GOOGLE_FONTS_CSS]],
    ['font-src', ["'self'", GOOGLE_FONTS_FILES]],
    ['img-src', ["'self'", 'data:', 'blob:', ...storage, YOUTUBE_THUMBNAILS, PEXELS_IMAGES, FREEPIK_IMAGES, ...test]],
    // The sign-in's video lives on the storage domain (Prompt 18.3, NEXT_PUBLIC_HERO_*); in the suite, on the stand-in.
    ['media-src', ["'self'", 'blob:', ...storage, ...test]],
    // data: — the merchandise mockup is a canvas's data: URL, read back with fetch to upload it (MerchProductionPanel).
    ['connect-src', ["'self'", 'data:', ...storage, RAZORPAY_API, ...test]],
    // 'self': the sealed Pinterest embed page (app/api/pinterest-embed), framed sandboxed without allow-same-origin.
    ['frame-src', ["'self'", ...storage, RAZORPAY_CHECKOUT, RAZORPAY_API, YOUTUBE_PLAYER]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'self'", ...(config.frameAncestors ?? []).filter(isFramingOrigin)]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}
