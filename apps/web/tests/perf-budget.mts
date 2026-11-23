/**
 * THE PERFORMANCE BUDGETS, MEASURED — Update 5, Prompt 19.3.
 *
 *   pnpm --filter @costume/web perf:budget -- --dist .next-e2e [--url http://localhost:3402]
 *
 * Two budgets, each checked against what the build and the browser report:
 *
 *   1. JavaScript per route ≤ 250 kB gzipped. Read from the build directory's
 *      app-build-manifest.json the way `next build` computes "First Load JS"
 *      (next/dist/build/utils.js, getJsPageSizeInKb): every .js file the
 *      route's entry lists, gzipped at level 9, in kB of 1,000 bytes as Next
 *      prints them. A route over budget is listed with its largest files; the
 *      explanation is a person's job, in the build log.
 *   2. The sign-in's Largest Contentful Paint ≤ 2.5 s on a throttled 4G
 *      profile, with the poster as the LCP element. Measured only with --url
 *      (a running server; the script starts nothing). Chromium through the
 *      DevTools protocol with Lighthouse's DevTools-method mobile values, read
 *      on 23 Nov 2026 from github.com/GoogleChrome/lighthouse docs/throttling.md:
 *      562.5 ms round trip, 1,474.56 Kbps down, 675 Kbps up, CPU 4x slower; a
 *      412x823 viewport at 1.75x. The cache is off, three loads, the median.
 *
 * Exit code 1 when a budget measured is exceeded; what was not measured is
 * printed as not measured, never as a pass.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { chromium } from '@playwright/test';

const BUDGET_JS_KB = 250;
const BUDGET_LCP_MS = 2500;
const RUNS = 3;

function arg(name: string): string | null {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? null : (process.argv[at + 1] ?? null);
}

const dist = path.resolve(arg('dist') ?? '.next');
const url = arg('url');

interface RouteJs { route: string; bytes: number; files: { file: string; bytes: number }[] }

/** "/scene/page" -> "/scene"; route groups and parallel slots out of the address, as Next normalises it. */
function routeOf(entry: string): string {
  const parts = entry.split('/').filter((p) => p !== '' && !p.startsWith('(') && !p.startsWith('@'));
  if (parts.at(-1) === 'page') parts.pop();
  return `/${parts.join('/')}`;
}

function measureJs(): RouteJs[] {
  const manifest = JSON.parse(readFileSync(path.join(dist, 'app-build-manifest.json'), 'utf8')) as { pages: Record<string, string[]> };
  const gz = new Map<string, number>();
  const sizeOf = (file: string): number => {
    const known = gz.get(file);
    if (known !== undefined) return known;
    const bytes = gzipSync(readFileSync(path.join(dist, file)), { level: 9 }).length;
    gz.set(file, bytes);
    return bytes;
  };
  return Object.entries(manifest.pages)
    .filter(([entry]) => entry.endsWith('/page'))
    .map(([entry, files]) => {
      const js = [...new Set(files.filter((f) => f.endsWith('.js')))].map((file) => ({ file, bytes: sizeOf(file) }));
      return { route: routeOf(entry), bytes: js.reduce((n, f) => n + f.bytes, 0), files: js.sort((a, b) => b.bytes - a.bytes) };
    })
    .sort((a, b) => b.bytes - a.bytes);
}

interface Lcp { ms: number; element: string }

async function measureLcp(origin: string): Promise<Lcp[]> {
  const browser = await chromium.launch();
  const out: Lcp[] = [];
  try {
    for (let run = 0; run < RUNS; run += 1) {
      const context = await browser.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      // Lighthouse's own conversion: Kbps x 1024 / 8 bytes a second.
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 562.5, downloadThroughput: (1474.56 * 1024) / 8, uploadThroughput: (675 * 1024) / 8,
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => {
        const seen: { ms: number; element: string }[] = [];
        (window as unknown as { __lcp: typeof seen }).__lcp = seen;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & { element?: Element | null; url?: string })[]) {
            const el = entry.element;
            const name = el === null || el === undefined ? '(removed)'
              : `${el.tagName.toLowerCase()}${el.id === '' ? '' : `#${el.id}`}${typeof el.className === 'string' && el.className !== '' ? `.${el.className.split(/\s+/)[0] ?? ''}` : ''}`;
            seen.push({ ms: entry.startTime, element: entry.url ? `${name} (${entry.url.split('?')[0] ?? ''})` : name });
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      });
      await page.goto(`${origin}/sign-in`, { waitUntil: 'load', timeout: 120_000 });
      // LCP stops updating at the first input; until then, the last entry after the page settles is the answer.
      await page.waitForTimeout(3000);
      const entries = await page.evaluate(() => (window as unknown as { __lcp: { ms: number; element: string }[] }).__lcp);
      const last = entries.at(-1);
      if (last !== undefined) out.push(last);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return out;
}

async function main(): Promise<void> {
  let over = false;
  try {
    statSync(path.join(dist, 'app-build-manifest.json'));
  } catch {
    throw new Error(`No app-build-manifest.json in ${dist}: build the web app first (the e2e suite builds into .next-e2e).`);
  }
  const routes = measureJs();
  if (routes.length === 0) throw new Error('The manifest lists no app routes; nothing was measured.');
  const kb = (bytes: number): string => (bytes / 1000).toFixed(1);
  const heavy = routes.filter((r) => r.bytes / 1000 > BUDGET_JS_KB);
  process.stdout.write(`JavaScript per route (gzipped, kB of 1,000 bytes), budget ${BUDGET_JS_KB} kB — ${routes.length} routes from ${dist}\n`);
  process.stdout.write(`  largest  ${routes[0]?.route} ${kb(routes[0]?.bytes ?? 0)} kB\n`);
  process.stdout.write(`  median   ${kb(routes[Math.floor(routes.length / 2)]?.bytes ?? 0)} kB\n`);
  process.stdout.write(`  smallest ${routes.at(-1)?.route} ${kb(routes.at(-1)?.bytes ?? 0)} kB\n`);
  process.stdout.write(`  over budget: ${heavy.length}\n`);
  for (const r of heavy) {
    over = true;
    process.stdout.write(`    ${r.route}  ${kb(r.bytes)} kB — largest files: ${r.files.slice(0, 3).map((f) => `${path.basename(f.file)} ${kb(f.bytes)} kB`).join(', ')}\n`);
  }

  if (url === null) {
    process.stdout.write('Sign-in LCP: NOT MEASURED (no --url given; this script starts no server).\n');
  } else {
    const runs = await measureLcp(url.replace(/\/$/, ''));
    if (runs.length === 0) {
      process.stdout.write('Sign-in LCP: NOT MEASURED (the browser reported no largest-contentful-paint entry).\n');
    } else {
      const sorted = [...runs].sort((a, b) => a.ms - b.ms);
      const median = sorted[Math.floor(sorted.length / 2)] ?? sorted[0];
      process.stdout.write(`Sign-in LCP on throttled 4G, budget ${BUDGET_LCP_MS} ms — ${runs.length} loads: ${runs.map((r) => `${Math.round(r.ms)} ms`).join(', ')}\n`);
      process.stdout.write(`  median ${Math.round(median?.ms ?? 0)} ms, LCP element: ${median?.element ?? 'unknown'}\n`);
      if ((median?.ms ?? 0) > BUDGET_LCP_MS) over = true;
      if (!/poster|video|img/i.test(median?.element ?? '')) process.stdout.write('  the LCP element is not the poster (the sign-in has no poster until Prompt 18 lands)\n');
    }
  }
  process.exit(over ? 1 : 0);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});
