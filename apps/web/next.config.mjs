/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  /**
   * THE APP IS SERVED AT styleit.in/costumeai.
   *
   * The root of that domain serves a separate placeholder, on purpose; basePath
   * leaves `/` alone so the two coexist.
   *
   * The deployment contract this is built against — nginx PRESERVES the prefix:
   *
   *     location /costumeai/ { proxy_pass http://localhost:3000; }
   *                                                            ^ NO trailing path
   *
   * A trailing slash there makes nginx strip the prefix and hand Next `/scene`,
   * and then every route 404s. `assetPrefix` is deliberately unset: basePath
   * already covers `/_next/*`, and setting both yields `/costumeai/costumeai/_next`.
   *
   * The string is duplicated from lib/base-path.ts rather than imported because
   * this file is loaded by the Next CLI before TypeScript exists. A test asserts
   * the two agree.
   */
  basePath: '/costumeai',
  // No remote images: the prototype's Unsplash thumbnails are gone on purpose.
  images: { remotePatterns: [] },
  /**
   * The build directory, overridable so the e2e suite can have its own.
   *
   * `next dev` and `next start` write different artifacts into the same tree.
   * Building for the test suite while a dev server was running left a half-dev,
   * half-production `.next` and every page 500'd with `Cannot find module
   * './221.js'`, which reads as a corrupt install and is not. Splitting the
   * directory is what lets both run at once. See tests/ports.ts.
   */
  distDir: process.env['NEXT_DIST_DIR'] ?? '.next',
};
