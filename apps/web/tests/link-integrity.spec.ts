/**
 * ══ C.6's AUDIT, AS A TEST (Update 5, Prompt 15; Appendix H) ══
 *
 * A seeded fresh organisation, signed in. Every signed-in route pattern is
 * visited with a real record in each of its slots (the hub seed: a production,
 * characters, an actor, a costume, a specification, a moodboard, a workshop and
 * a request), and every internal link in each page's CONTENT is followed. It
 * fails:
 *   - on any link that answers 404 or renders a "not found" panel;
 *   - on any route pattern that no other page's content links to.
 * The sidebar, the Menu bar, the breadcrumbs and the care strip do not count
 * (C.6 counted them as the shell); the allowlist below gives one reason per
 * exception.
 *
 * What it cannot see, stated: a link built after the page loaded (a list read
 * in the browser) is not followed — the page is read once it has rendered on
 * the server, as C.6 read the code.
 */
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { FP, seedHubs } from './hub-seed';

const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');

/** Every page route, as its pattern (`/characters/[id]`). */
function patterns(): string[] {
  const out: string[] = [];
  const walk = (dir: string, route: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (route === '' && name === 'api') continue;
        walk(full, name.startsWith('(') ? route : `${route}/${name}`);
      } else if (name === 'page.tsx') {
        out.push(route === '' ? '/' : route);
      }
    }
  };
  walk(APP_DIR, '');
  return out.sort();
}

/** Patterns not walked signed in as a studio member, one reason each. */
const NOT_WALKED: Readonly<Record<string, string>> = {
  '/': 'redirects to the role\'s own home (navigation as preview36)',
  '/sign-in': 'a signed-out page', '/sign-up/[persona]': 'a signed-out page', '/verify': 'a signed-out page',
  '/forgot': 'a signed-out page', '/reset/[token]': 'a mailed link', '/invite/[token]': 'a mailed link',
  '/legal/[doc]': 'public policies',
  '/p/[slug]': 'a published CMS page: a fresh database has none published (cms-site.spec.ts publishes one)',
};
const SKIP_PREFIX: readonly [string, string][] = [
  ['/tailor', 'the workshop’s own desk, opened with a workshop’s session, not a member’s'],
  ['/admin', 'the platform console, for platform admins (Prompt 16)'],
];

/**
 * Patterns no other page's content links to, with why that is right. Each
 * entry is a pattern, or a prefix ending in `/` that covers a whole surface.
 * This list IS the audit's finding: what follows is reached only from a shell,
 * from another person's surface, or by a link this walk cannot see.
 */
const UNLINKED_ALLOWED: readonly [string, string][] = [
  ['/', 'the root redirect'],
  ['/sign-in', 'reached from the signed-out panel, which a signed-in walk never sees'],
  ['/sign-up/[persona]', 'reached from the sign-in page'], ['/forgot', 'reached from the sign-in page'],
  ['/verify', 'a mailed link'], ['/reset/[token]', 'a mailed link'], ['/invite/[token]', 'a mailed link'],
  ['/legal/[doc]', 'linked from the signed-out sign-up and billing pages'],
  ['/p/[slug]', 'a published CMS page, linked from the menus once an admin adds an item for it (sir’s CMS, 0169)'],
  ['/dashboard', 'Production Home, Designer House\'s tab (nobody\'s landing since navigation followed preview36)'],
  // C.6: "23 pages are reached from the shell alone" — the top-level areas.
  ['/discussion', 'a top-level area, reached from the sidebar (C.6)'], ['/library', 'a top-level area (C.6)'],
  ['/research', 'a top-level area, the Menu bar\'s centre (C.6)'], ['/shop', 'a top-level area (C.6)'],
  ['/marketplace', 'a top-level area (C.6)'], ['/marketplace/inbox', 'the Marketplace\'s own tab, reached from its header'],
  ['/reports', 'a top-level area (C.6)'], ['/settings', 'a top-level area (C.6); Prompt 16 rebuilds it'],
  ['/gigs', 'Community\'s freelance gigs, from the Menu bar and the care strip (shell)'],
  ['/graphic-designers', 'Community, from the Menu bar (C.6)'], ['/size-universe', 'reached from the sidebar'],
  ['/account/notifications', 'reached from the bell, in the shell'], ['/projects/new', 'the palette\'s action and the Menu bar (shell)'],
  ['/merchandise/designs', 'Merchandise\'s own tab, from its header menu'],
  ['/designer/', 'Designer House\'s screens, reached from its own Menu bar dropdowns (shell)'],
  ['/students', 'the Students workspace, reached from its own menu (C.6)'], ['/students/', 'the Students workspace\'s own menu (C.6)'],
  ['/portal/', 'a guest\'s portal, reached from that role\'s own navigation (Prompt 6\'s role-nav)'],
  ['/me/', 'a cast member\'s own pages, from their role\'s navigation'],
  ['/tailor', 'the workshop\'s desk sign-in (C.6)'], ['/tailor/', 'the workshop\'s own desk, its own shell'],
  ['/admin/', 'the platform console, its own menu (Prompt 16)'],
  // A record of these kinds is not in the seed, so no page renders a link to one.
  ['/design-requests/[id]', 'no design request in the seed'], ['/gigs/[id]', 'no published lead in the seed'],
  ['/graphic-designers/[id]', 'no talent in the seed'], ['/houses/[id]', 'no production house in the seed'],
  ['/merchandise/[collectionId]/bundles/[bundleId]', 'no merchandise in the seed'],
  ['/merchandise/[collectionId]/products/[productId]', 'no merchandise in the seed'],
  ['/students/assignments/[id]', 'no assignment in the seed'], ['/budget/voucher/[id]', 'no invoice in the seed'],
  ['/designer/billing/orders/[id]/print', 'no purchase order in the seed'], ['/designer/billing/sales/[id]/print', 'no sales bill in the seed'],
  ['/designer/tech-packs/[id]/print', 'no tech pack in the seed'], ['/transcription/print', 'no transcript in the seed'],
  ['/vendors/[id]/shipping/[shipmentId]/label', 'no shipment in the seed'],
  ['/breakdown/approvals/[id]', 'no breakdown version sent for approval in the seed (breakdown-approval.spec.ts sends one and opens it)'],
  ['/breakdown/approvals/link/[token]', 'a director’s link is mailed, never linked from a page (breakdown-approval.spec.ts makes one and opens it)'],
  ['/embed/[siteId]', 'a website’s chat corner is opened in a frame by public/embed.js on that website, never linked from a page (assistant-websites.spec.ts)'],
  // Linked by a component that reads its records in the browser — after the page has rendered, so unseen here.
  ['/tailor-requests/[id]/print', 'the request view is read in the browser; its Print link appears after load'],
  ['/vendors/[id]/budgeting/print', 'the quote list is read in the browser; its print link appears after load'],
  ['/projects/[id]/merch/print', 'the merchandise plan is read in the browser; its print link appears after load'],
  // Old addresses, kept so a saved link still lands; nothing should link to them.
  ['/vendors/[id]/clientele', 'an old address that redirects to the workshop'], ['/vendors/[id]/requests', 'an old address that redirects to Raw Material'],
];
const allowedUnlinked = (pattern: string): boolean => UNLINKED_ALLOWED.some(([m]) => (m.endsWith('/') ? pattern.startsWith(m) : pattern === m));

/** A "not found" panel as rendered markup (never the not-found text Next embeds in every page's payload). */
const NOT_FOUND_PANEL = /data-testid="(project|tailor|house|design-request|merchandise-(collection|product|bundle))-not-found"/;

test('every internal link answers, and every route is linked from another page’s content', async ({ page, context }) => {
  test.setTimeout(20 * 60_000);
  const org = await seedOrg('link-integrity');
  const s = await seedHubs(org.orgId, org.userId, org.projectId);
  await useSession(context, org);
  const made = await page.request.post(`/api/characters/${s.vesna}/costumes`, { data: { name: 'Wedding', sceneId: s.scenes[1] } });
  expect(made.status(), await made.text()).toBe(201);
  const costume = (await made.json() as { id: string }).id;

  const slot: Readonly<Record<string, string>> = {
    '/projects/[id]': org.projectId, '/characters/[id]': s.vesna, '/actors/[id]': s.performer, '/vendors/[id]': s.vendor,
    '/tailor-requests/[id]': s.request, '/measurements/specs/[id]': s.spec, '/content-studio/[scriptId]': s.script,
    '/portal/house/[projectId]': org.projectId, '/portal/cast/[projectId]': org.projectId, '/portal/looks/[projectId]': org.projectId,
  };
  const all = patterns();
  expect(all.length, 'almost no routes were found — the walk would be vacuous').toBeGreaterThan(150);
  const concrete = (pattern: string): string | null => {
    let url = pattern;
    for (const [prefix, id] of Object.entries(slot)) {
      if (url === prefix || url.startsWith(`${prefix}/`)) url = prefix.replace(/\[[^\]]+\]/, id) + url.slice(prefix.length);
    }
    url = url.replace('[costumeId]', costume).replace('/scenes/[key]', `/scenes/p%3A${FP(0)}`);
    return url.includes('[') ? null : url;
  };

  const problems: string[] = [];
  const skipped: string[] = [];
  const linkedFrom = new Map<string, Set<string>>();
  const checked = new Map<string, string | null>();
  const matchers = all.map((p) => ({ p, re: new RegExp(`^${p.replace(/\[[^\]]+\]/g, '[^/]+')}$`) }));
  const patternOf = (href: string): string | null => {
    const bare = decodeURIComponent(href.split(/[?#]/)[0] ?? '');
    return matchers.find((m) => m.re.test(bare))?.p ?? null;
  };

  for (const pattern of all) {
    if (NOT_WALKED[pattern] !== undefined) continue;
    const skip = SKIP_PREFIX.find(([prefix]) => pattern === prefix || pattern.startsWith(`${prefix}/`));
    if (skip !== undefined) { skipped.push(`${pattern} — ${skip[1]}`); continue; }
    const url = concrete(pattern);
    if (url === null) { skipped.push(`${pattern} — no seeded record for its slot`); continue; }
    const response = await page.goto(url);
    if (response === null || response.status() === 404) { problems.push(`${url}: the page itself answered ${response?.status() ?? 'nothing'}`); continue; }
    await expect(page.locator('body')).toBeVisible();
    const hrefs = await page.$$eval('a[href^="/"]', (as) => as
      .filter((a) => a.closest('[data-testid="sidebar"], [data-testid="menubar"], [data-testid="breadcrumbs"], [data-testid="care-strip"], .cmdk') === null)
      .map((a) => a.getAttribute('href') ?? ''));
    for (const href of new Set(hrefs)) {
      if (href === '' || href.startsWith('/api/')) continue;
      const target = patternOf(href);
      if (target !== null && target !== pattern) linkedFrom.set(target, new Set([...(linkedFrom.get(target) ?? []), pattern]));
      if (!checked.has(href)) {
        const r = await page.request.get(href, { maxRedirects: 5 }).catch(() => null);
        const html = r === null ? '' : await r.text().catch(() => '');
        checked.set(href, r === null ? 'no answer'
          : r.status() === 404 ? '404'
            : NOT_FOUND_PANEL.test(html) ? 'renders "not found"' : null);
      }
      const wrong = checked.get(href);
      if (wrong !== null && wrong !== undefined) problems.push(`${url} links to ${href}: ${wrong}`);
    }
  }
  for (const pattern of all) {
    if ((linkedFrom.get(pattern)?.size ?? 0) > 0 || allowedUnlinked(pattern)) continue;
    problems.push(`${pattern}: no other page's content links to it`);
  }
  process.stdout.write(`\n  link-integrity: ${all.length} route patterns, ${checked.size} distinct links followed; not walked:\n    ${skipped.join('\n    ')}\n`);
  expect(checked.size, 'almost no links were followed — the walk read nothing').toBeGreaterThan(100);
  expect([...new Set(problems)], 'broken links, or routes nothing links to (add a link, or a reason to the allowlist)').toEqual([]);
});
