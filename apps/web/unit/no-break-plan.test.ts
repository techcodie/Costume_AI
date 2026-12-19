/**
 * THE NO-BREAK SWEEP'S PLAN (tests/no-break-plan.ts): every page on disk is opened by some role or named with a
 * reason, no address still carries a `[param]`, every address is a page that exists, each role opens its own home,
 * and a guest opens only what a guest is shown — plus the one page it is not, on purpose. The sweep itself needs a
 * browser and a database; these hold what can be decided without either.
 */
import { describe, expect, it } from 'vitest';

import { homeFor } from '../lib/role-nav';
import { CM_FIRST } from '../lib/components-taxonomy';
import { hierarchyHref } from '../lib/designer-hierarchy';
import {
  COMPONENT_SUBJECTS, GUEST_PROBE, LEGAL_DOCS, NOT_SEEDED, PLACEHOLDER_TOKEN, ROLES, VISITOR_REFUSALS, bucketOf, concrete,
  frameReach, legalDocsOnDisk, patternOf, patterns, planFor, type SlotName, type Slots,
} from '../tests/no-break-plan';

const SLOT_NAMES: readonly SlotName[] = [
  'project', 'character', 'performer', 'vendor', 'request', 'spec', 'script', 'costume', 'sceneKey', 'note', 'callSheet',
  'writtenScene', 'voucher', 'designRequest', 'purchaseOrder', 'salesBill', 'billingVoucher', 'techPack',
  'gig', 'talent', 'house', 'listing', 'sharedListing', 'collection', 'product', 'bundle', 'assignment', 'studentBoard',
  'cmsPage', 'publishedPage', 'deskNote', 'deskProposal', 'shipment', 'breakdownApproval',
];
/** Every slot filled, with an id shaped like the real ones (and a scene key shaped like a parsed one). */
const FULL: Slots = Object.fromEntries(SLOT_NAMES.map((s, i) => [s, s === 'sceneKey'
  ? `p:${'b'.repeat(31)}0`
  : `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`]));
/** Only what the hub seed and one costume give (hub-seed.ts), as on a run with no extra records. */
const HUB: Slots = {
  project: 'p1', character: 'c1', performer: 'a1', vendor: 'v1', request: 'r1', spec: 's1', script: 'sc1', costume: 'k1',
  sceneKey: `p:${'b'.repeat(31)}0`,
};

const ALL = patterns();

describe('the walk', () => {
  it('finds every page.tsx, the way link-integrity does', () => {
    // Non-vacuity: a walk that read nothing would make every claim below true of the empty list.
    expect(ALL.length).toBeGreaterThan(150);
    for (const p of ['/', '/admin', '/tailor', '/scene', '/characters/[id]']) expect(ALL, p).toContain(p);
    expect(ALL.some((p) => p.includes('(')), 'a route group leaked into a pattern').toBe(false);
  });

  it('puts each pattern in the right walk', () => {
    expect(bucketOf('/sign-in')).toBe('visitor');
    expect(bucketOf('/tailor/enter')).toBe('visitor');
    expect(bucketOf('/admin/pages/[id]')).toBe('admin');
    expect(bucketOf('/tailor/requests/[id]')).toBe('desk');
    expect(bucketOf('/tailor/open'), 'a member\'s page, not the desk\'s').toBe('designer');
    expect(bucketOf('/tailor-requests'), 'the studio\'s requests are not the desk').toBe('designer');
  });

  it('walks every pattern or says why not, and with every record seeded only an empty list is left out', () => {
    const plan = planFor(FULL, ALL);
    const walked = new Set(plan.roles.flatMap((r) => r.urls).map((u) => patternOf(u, ALL)));
    const reasons = new Map(plan.notWalked.map((n) => [n.pattern, n.why]));
    const neither = ALL.filter((p) => !walked.has(p) && !reasons.has(p));
    expect(neither, 'a page nobody opens and nothing explains').toEqual([]);
    expect([...reasons.keys()]).toEqual(['/soon/[slug]']);
    for (const why of reasons.values()) expect(why.length).toBeGreaterThan(10);
  });

  it('says why each record the seed leaves out on purpose is left out, and leaves out nothing else', () => {
    // Every slot filled but the ones NOT_SEEDED names: what stays unwalked is exactly their pages, each with its reason.
    const seeded: Slots = Object.fromEntries(Object.entries(FULL).filter(([s]) => !(s in NOT_SEEDED)));
    const plan = planFor(seeded, ALL);
    expect(Object.keys(NOT_SEEDED).length).toBeGreaterThan(0);
    for (const n of plan.notWalked) expect(n.why, n.pattern).toMatch(/^left out on purpose: |Coming soon/);
    expect(plan.notWalked.map((n) => n.pattern).sort()).toEqual(
      ['/admin/pages/[id]', '/budget/voucher/[id]', '/gigs/[id]', '/marketplace/shared/[id]', '/p/[slug]', '/soon/[slug]']);
  });

  it('names what a run with only the hub seed cannot open, and still opens the rest', () => {
    const plan = planFor(HUB, ALL);
    // The count first, so the checks below cannot pass on an empty list.
    expect(plan.notWalked.length).toBeGreaterThan(0);
    for (const n of plan.notWalked) expect(n.why, n.pattern).toMatch(/^no \w+ in the seed$|^left out on purpose: |Coming soon/);
    const designer = plan.roles.find((r) => r.role.name === 'designer');
    expect(designer?.urls.length ?? 0).toBeGreaterThan(150);
  });
});

describe('the addresses', () => {
  const plan = planFor(FULL, ALL);

  it('has every role once, each with pages to open', () => {
    expect(new Set(ROLES.map((r) => r.name)).size).toBe(ROLES.length);
    expect(plan.roles.map((r) => r.role.name)).toEqual(ROLES.map((r) => r.name));
    for (const r of plan.roles) expect(r.urls.length, r.role.name).toBeGreaterThan(0);
  });

  it('leaves no [param] and nothing undefined in any address', () => {
    const urls = plan.roles.flatMap((r) => r.urls);
    expect(urls.length).toBeGreaterThan(200);
    expect(urls.filter((u) => /[[\]]|undefined|null/.test(u))).toEqual([]);
    expect(urls.filter((u) => u.includes('#')), 'a #section is the same page').toEqual([]);
  });

  it('opens only pages that exist on disk', () => {
    const urls = [...new Set(plan.roles.flatMap((r) => r.urls))];
    expect(urls.filter((u) => patternOf(u, ALL) === null)).toEqual([]);
  });

  it('opens each role\'s own home', () => {
    for (const r of plan.roles) {
      if (r.role.kind !== 'member' && r.role.kind !== 'guest') continue;
      const home = homeFor(r.role.persona, r.role.kind === 'guest' ? 'guest' : 'designer');
      expect(r.urls, r.role.name).toContain(home);
    }
  });

  it('keeps a guest to what a guest is shown, plus the one probe and its production\'s portal', () => {
    const safe = (u: string): boolean => u.startsWith('/portal/') || u.startsWith('/me/') || ['/discussion', '/care', '/home'].includes(u);
    const guests = plan.roles.filter((r) => r.role.kind === 'guest');
    expect(guests.length).toBe(4);
    for (const g of guests) {
      expect(g.urls, g.role.name).toContain(GUEST_PROBE);
      expect(g.urls.filter((u) => u !== GUEST_PROBE && !safe(u)), g.role.name).toEqual([]);
    }
    expect(guests.find((g) => g.role.guestAs === 'cast')?.urls.some((u) => /^\/portal\/cast\/[^/]+\/scenes\/p%3A/.test(u))).toBe(true);
  });

  it('signs a visitor out of three kinds of page, and opens the mailed links with a token nobody issued', () => {
    const visitor = plan.roles.find((r) => r.role.kind === 'visitor');
    for (const u of VISITOR_REFUSALS) expect(visitor?.urls, u).toContain(u);
    expect(visitor?.urls).toContain(`/reset/${PLACEHOLDER_TOKEN}`);
    expect(visitor?.urls.some((u) => u.startsWith('/admin'))).toBe(false);
  });

  it('gives a member with a frame of its own more than its home', () => {
    for (const persona of ['production', 'tailor', 'freelancer', 'student']) {
      expect(frameReach(persona, 'designer').length, persona).toBeGreaterThan(5);
    }
  });
});

describe('the fixed lists', () => {
  it('holds the legal pages to the page\'s own list', () => {
    expect(legalDocsOnDisk()).toEqual([...LEGAL_DOCS]);
  });

  it('opens every Components subject, starting with the first', () => {
    expect(COMPONENT_SUBJECTS).toContain(CM_FIRST);
    expect(COMPONENT_SUBJECTS.length).toBeGreaterThan(5);
  });

  it('opens the team-hierarchy workspace by its production, as the app links to it', () => {
    // A production's page, not a record of its own: the hub seed's project opens it, at the address the app builds.
    const c = concrete('/designer/hierarchy/[id]', HUB);
    expect('urls' in c ? c.urls : c.missing).toEqual([hierarchyHref('p1')]);
  });

  it('fills a scene key as an address segment, encoded', () => {
    const c = concrete('/scenes/[key]', HUB);
    expect('urls' in c ? c.urls : c.missing).toEqual([`/scenes/p%3A${'b'.repeat(31)}0`]);
  });

  it('resolves a literal folder before a [param] one', () => {
    expect(patternOf('/marketplace/inbox', ALL)).toBe('/marketplace/inbox');
    expect(patternOf('/components/garments', ALL)).toBe('/components/[subject]');
    expect(patternOf('/scene-research?mod=design', ALL)).toBe('/scene-research');
  });
});
