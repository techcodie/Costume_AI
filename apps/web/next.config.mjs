/**
 * THE LIVE SERVER'S BUILD (COSTUME_LEAN_BUILD=1, set only by the deploy runbook).
 *
 * The live VPS has 8 GB shared with other projects. On 21 December `next build`
 * ran its type check in a worker that grew past 4 GB, and the kernel's OOM
 * killer took the build and a neighbouring project's process with it. The type
 * check and lint are not skipped: the release tree is type-checked on the Mac
 * (`tsc --noEmit` in apps/web) and built by the e2e suite before it is merged,
 * so on the server they would repeat a check that has already passed, at a
 * cost the server cannot pay. Fewer build workers keeps page generation small
 * for the same reason. Without the variable, every build checks as before.
 */
const leanBuild = process.env['COSTUME_LEAN_BUILD'] === '1';

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  typescript: { ignoreBuildErrors: leanBuild },
  eslint: { ignoreDuringBuilds: leanBuild },
  ...(leanBuild ? { experimental: { cpus: 2 } } : {}),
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
  /**
   * The design's faces (app/fonts.css). Each file's name carries the face's
   * version, so a file never changes under its name and a browser may keep it
   * for a year instead of asking again on every page.
   */
  async headers() {
    return [{ source: '/fonts/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }];
  },
  /**
   * THE APPROVAL PDF (0233) is drawn on the server by pdfkit, which reads its
   * own data files from beside its code at run time. Bundled, those paths
   * point into .next and the route 500s; loaded from node_modules they are
   * where pdfkit expects. Next keeps a list of such packages and pdfkit is not
   * on it.
   */
  serverExternalPackages: ['pdfkit'],
  /**
   * POWERPOINT IN THE BROWSER (Update 5, Prompt 13d; D40 bundles pptxgenjs).
   *
   * pptxgenjs 4.0.1's ES build reaches `node:fs` and `node:https` through
   * `import()` calls it makes only when it runs under Node (it tests
   * `process.release.name`). Webpack refuses the `node:` scheme in a browser
   * build before the package's own `browser` map (`fs: false`, `https: false`)
   * is consulted, so the client build failed. For the browser build only, the
   * scheme is dropped and both resolve to nothing; the server build is left as
   * it was. Nothing in the browser calls them.
   */
  webpack: (config, { isServer, webpack }) => {
    if (!isServer) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:(fs|https)$/, (resource) => {
        resource.request = resource.request.replace(/^node:/, '');
      }));
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, https: false };
    }
    return config;
  },
};
