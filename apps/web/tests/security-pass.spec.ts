/**
 * THE SECURITY PASS, IN THE BROWSER — Update 5, Prompt 19.2 and 19.3.
 *
 * Pinned here:
 *   - every page answers with the Content-Security-Policy lib/csp.ts writes,
 *     with a fresh nonce per request, and the theme script carries it;
 *   - the policy is ENFORCED, not just sent: an inline script and an inline
 *     event handler without the nonce are refused, and the browser reports why;
 *   - every page on disk loads under it, signed in, in a fresh org: it answers,
 *     its scripts run (React takes the document), and the browser reports no
 *     violation while it loads; the signed-out pages too; and a theme's own
 *     faces load from the origin the policy names;
 *   - one request id names a request in the web's answer and the API's log;
 *   - dangerouslySetInnerHTML appears only where the build log justifies it.
 *
 * The violations are read from the browser's own `securitypolicyviolation`
 * events, recorded from before the page's first script. A blocked address is
 * kept without its query, so a signed URL's signature is never printed.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

import { contentSecurityPolicy } from '../lib/csp';
import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { API_LOG_FILE, FAKE_SOURCES_ORIGIN } from './ports';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The storage domain this suite's servers were given (playwright.config.ts, the same expression). */
const STORAGE_ORIGIN = new URL(process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`).origin;

interface Violation { directive: string; blocked: string; source: string }
declare global {
  interface Window { __cspViolations?: Violation[] }
}

/** Record every violation the browser reports, from before the page's first script. */
async function watchViolations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations?.push({
        directive: e.effectiveDirective,
        // Never the query: a signed URL's signature is a credential.
        blocked: e.blockedURI.split('?')[0] ?? '',
        source: `${(e.sourceFile || '').split('?')[0]}:${e.lineNumber}`,
      });
    }, true);
  });
}

const violations = (page: Page): Promise<Violation[] | null> => page.evaluate(() => window.__cspViolations ?? null);

/** React took the document: the page's scripts ran. A refused bundle never gets this far. */
const scriptsRan = (page: Page): Promise<boolean> =>
  page.evaluate(() => Object.keys(document).some((key) => key.startsWith('__reactContainer$')));

const nonceOf = (policy: string): string => /'nonce-([A-Za-z0-9+/=]+)'/.exec(policy)?.[1] ?? '';
const directive = (policy: string, name: string): string[] =>
  policy.split('; ').find((d) => d.startsWith(`${name} `))?.split(' ').slice(1) ?? [];

/** Every page route on disk with no parameter in its path. */
function pageRoutes(dir = path.join(WEB_DIR, 'app'), prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith('[') || entry.name === 'api') continue;
      // A route group adds no segment to the address.
      const segment = entry.name.startsWith('(') ? '' : `/${entry.name}`;
      out.push(...pageRoutes(path.join(dir, entry.name), `${prefix}${segment}`));
    } else if (entry.name === 'page.tsx') {
      out.push(prefix === '' ? '/' : prefix);
    }
  }
  return out.sort();
}

test.describe('the policy itself', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('a page answers with the policy, a fresh nonce each time, and the theme script carries it', async ({ page }) => {
    await watchViolations(page);
    const first = await page.goto('/sign-in');
    const policy = first?.headers()['content-security-policy'] ?? '';
    const nonce = nonceOf(policy);
    expect(nonce, 'the policy names a nonce').not.toBe('');

    // The wiring: exactly what lib/csp.ts writes for this server's configuration.
    expect(policy).toBe(contentSecurityPolicy({ storageOrigin: STORAGE_ORIGIN, testOrigin: FAKE_SOURCES_ORIGIN, development: false, nonce }));
    // The rules that matter, stated here as well as in the function.
    expect(directive(policy, 'default-src')).toEqual(["'self'"]);
    expect(directive(policy, 'object-src')).toEqual(["'none'"]);
    for (const loose of ["'unsafe-inline'", "'unsafe-eval'", "'strict-dynamic'"]) expect(directive(policy, 'script-src')).not.toContain(loose);
    expect(directive(policy, 'script-src')).toContain('https://checkout.razorpay.com');
    expect(directive(policy, 'img-src')).toEqual(expect.arrayContaining([
      STORAGE_ORIGIN, 'https://img.youtube.com', 'https://images.pexels.com', 'https://img.freepik.com',
    ]));
    expect(directive(policy, 'frame-src')).toEqual(expect.arrayContaining([
      STORAGE_ORIGIN, 'https://checkout.razorpay.com', 'https://api.razorpay.com', 'https://www.youtube-nocookie.com',
    ]));
    expect(directive(policy, 'connect-src')).toEqual(expect.arrayContaining(["'self'", STORAGE_ORIGIN, 'https://api.razorpay.com']));
    expect(first?.headers()['x-content-type-options']).toBe('nosniff');

    // The theme script carries this request's nonce, which is why it is allowed to run.
    const themeNonce = await page.evaluate(() =>
      [...document.querySelectorAll('script')].find((s) => (s.textContent ?? '').startsWith('(function(){try{'))?.nonce ?? null);
    expect(themeNonce).toBe(nonce);

    const second = await page.reload();
    expect(nonceOf(second?.headers()['content-security-policy'] ?? ''), 'a second request, a second nonce').not.toBe(nonce);
    await expect.poll(() => scriptsRan(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
  });

  test('the policy refuses an inline script and an inline event handler that carry no nonce', async ({ page }) => {
    await watchViolations(page);
    await page.goto('/sign-in');
    await expect.poll(() => scriptsRan(page)).toBe(true);

    const scriptRan = await page.evaluate(() => {
      const s = document.createElement('script');
      s.textContent = 'window.__injectedScriptRan = true;';
      document.head.appendChild(s);
      return (window as unknown as { __injectedScriptRan?: boolean }).__injectedScriptRan === true;
    });
    expect(scriptRan, 'an injected inline script ran').toBe(false);

    // The shape an XSS through markup takes: an attribute handler on an element that fails to load.
    const handlerRan = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const img = document.createElement('img');
      img.setAttribute('onerror', 'window.__injectedHandlerRan = true');
      img.addEventListener('error', () => {
        setTimeout(() => resolve((window as unknown as { __injectedHandlerRan?: boolean }).__injectedHandlerRan === true), 50);
      });
      img.src = 'data:image/png;base64,AAAA';
      document.body.appendChild(img);
    }));
    expect(handlerRan, 'an inline event handler ran').toBe(false);

    // And the browser says why, against the script rules.
    await expect.poll(async () => ((await violations(page)) ?? []).map((v) => v.directive).sort())
      .toEqual(['script-src-attr', 'script-src-elem']);
  });

  test('an API route carries the request id but not the page policy', async ({ page }) => {
    const answer = await page.request.get('/api/projects');
    expect(answer.status(), 'signed out, refused').toBe(401);
    expect(answer.headers()['x-request-id'] ?? '').toMatch(UUID);
    expect(answer.headers()['content-security-policy']).toBeUndefined();
  });
});

test.describe('every page loads under the policy, signed in, in a fresh org', () => {
  const routes = pageRoutes();
  let org: Seeded;
  test.beforeAll(async () => { org = await seedOrg('csp-walk'); });

  test('there are pages to walk', () => {
    expect(routes.length, 'the walk found no pages: every test below would pass having loaded nothing').toBeGreaterThan(100);
  });

  for (const route of routes) {
    test(`${route} answers, runs its scripts, and breaks no rule of the policy`, async ({ page, context }) => {
      await useSession(context, org);
      await watchViolations(page);
      const response = await page.goto(route);
      /* A fallback OUTSIDE the permitted range: a navigation that returned no
         response must fail here, not pass as status 0. */
      expect(response?.status() ?? 500, `${route} answered`).toBeLessThan(500);
      expect(nonceOf(response?.headers()['content-security-policy'] ?? ''), 'the page carries the policy').not.toBe('');
      await expect.poll(() => scriptsRan(page), { message: `${route}: the page's scripts did not run` }).toBe(true);
      // The pictures and requests a page makes as it settles, not only the first paint.
      await page.waitForLoadState('load');
      await page.waitForTimeout(400);
      expect(await violations(page), `${route}: what the policy refused`).toEqual([]);
    });
  }
});

test.describe('the signed-out pages load under the policy', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const route of ['/sign-in', '/forgot', '/verify', '/sign-up/designer', '/legal/terms']) {
    test(`${route}, signed out`, async ({ page }) => {
      await watchViolations(page);
      const response = await page.goto(route);
      expect(response?.status() ?? 500, `${route} answered`).toBeLessThan(500);
      await expect.poll(() => scriptsRan(page)).toBe(true);
      await page.waitForLoadState('load');
      await page.waitForTimeout(400);
      expect(await violations(page), `${route}: what the policy refused`).toEqual([]);
    });
  }
});

test('the teacher\'s faces load from this site, under the policy', async ({ page, context }) => {
  const org = await seedOrg('csp-faces');
  await useSession(context, org);
  await watchViolations(page);
  const faces: string[] = [];
  page.on('response', (r) => { if (r.request().resourceType() === 'font') faces.push(r.url()); });
  await page.goto('/designer');
  await pageReady(page);
  // His Antonio and Instrument Serif are this site's files (app/fonts.css): no stylesheet from Google stands before the page.
  await expect(page.locator('link[rel="stylesheet"][href*="fonts.googleapis.com"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('700 20px "Antonio"')), 'Antonio did not load').toBe(true);
  expect(faces.filter((u) => new URL(u).pathname.startsWith('/fonts/antonio-')), 'Antonio came from somewhere else').not.toHaveLength(0);
  expect(faces.filter((u) => new URL(u).origin !== new URL(page.url()).origin), 'a face came from another origin').toEqual([]);
  expect(await violations(page)).toEqual([]);
});

test('one request id names a request in the web\'s answer and in the API\'s log', async ({ page, context }) => {
  const org = await seedOrg('csp-request-id');
  await useSession(context, org);
  // The id the proxy in front sent is carried through; with none, the web makes one.
  const offered = 'nginx-csp-0123456789abcdef';
  const carried = await page.request.get('/api/projects', { headers: { 'x-request-id': offered } });
  expect(carried.status()).toBe(200);
  expect(carried.headers()['x-request-id']).toBe(offered);
  const fresh = await page.request.get('/api/projects');
  expect(fresh.status()).toBe(200);
  const made = fresh.headers()['x-request-id'] ?? '';
  expect(made).toMatch(UUID);
  // Both reached the API, and its log names each under the same id.
  await expect.poll(async () => {
    const log = await readFile(API_LOG_FILE, 'utf8');
    return [offered, made].filter((id) => log.includes(`"reqId":"${id}"`));
  }, { timeout: 15_000 }).toEqual([offered, made]);
});

test('dangerouslySetInnerHTML appears only where the build log justifies it', () => {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(at);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(at);
    }
  };
  for (const top of ['app', 'components', 'lib']) walk(path.join(WEB_DIR, top));
  expect(files.length, 'the scan found no source files').toBeGreaterThan(100);
  const uses = files
    .filter((file) => /dangerouslySetInnerHTML\s*[=:]/.test(readFileSync(file, 'utf8')))
    .map((file) => path.relative(WEB_DIR, file))
    .sort();
  // app/layout.tsx: THEME_BOOT, a fixed string from lib/themes.ts, carrying the nonce.
  // components/GarmentThumbnail.tsx: merchGarmentSvg's markup; every colour in it is re-emitted by `shade` as #rrggbb.
  // components/proposal/ProposalPages.tsx (8 December 2026, sir's proposal editor): each page is `cleanPage`'s
  //   output (lib/proposal-page.ts), rebuilt node by node from PAGE_TAGS, so only allowed tags and tested
  //   attribute values survive, scripts and frames are dropped, links are http(s) or mailto, and a picture's
  //   address is the production's own image or a fixed data URI. The API admits the same list when it stores one.
  // components/cms/pages/EmailDesigner.tsx (14 December 2026, sir's Email designer): each block is renderBlock's output
  //   (components/cms/marketing/email-blocks.ts), the email itself: every word goes through `esc`, a colour only as
  //   #hex (`col`), sizes as bounded numbers, a font from FONTS, and a link or picture only as http(s), mailto,
  //   {unsubscribe} or our own /api/cms-image/<sha256> (`safeLink`). Nothing else from the design reaches the markup.
  // components/site/PageCards.tsx (14 December 2026, Profile cards parts): a <style> of `partsCss` (lib/page-cards.ts),
  //   built only from #hex colours, numbers inside their ranges, fonts from CARD_FONTS and part keys from
  //   CARD_PART_LIST, every selector scoped to the page's own card. 0219 refuses any other value when it is stored.
  // components/site/Words.tsx (15 December 2026, Live editing): the starting words of one place to type, written once
  //   as `escapeText`'s output — every &, < and > escaped, so whatever was typed or published is only ever words —
  //   on a contentEditable="plaintext-only" element that exists only in an admin's Live editing frame.
  // components/FieldArticles.tsx: TOPIC_ART, this app's own line drawings (lib/field-articles.ts), never a person's text.
  // components/MailBuilder.tsx: formHtml's output (lib/mail-builder.ts), the form as the email will show it: every word,
  //   address and colour a person typed goes through `esc`, which also escapes quotes, and a link only as mailto.
  expect(uses).toEqual([
    'app/layout.tsx', 'components/FieldArticles.tsx', 'components/GarmentThumbnail.tsx', 'components/MailBuilder.tsx', 'components/cms/pages/EmailDesigner.tsx',
    'components/proposal/ProposalPages.tsx', 'components/site/PageCards.tsx', 'components/site/Words.tsx',
  ]);
});
