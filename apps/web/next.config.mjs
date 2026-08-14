/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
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
