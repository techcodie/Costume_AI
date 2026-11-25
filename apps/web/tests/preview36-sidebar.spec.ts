/**
 * THE SIDEBAR AND THE MENU BAR ARE PREVIEW36'S, ROLE BY ROLE — navigation as
 * preview36 (23 November 2026).
 *
 * For each role this renders the approved design, design/uploads/preview36.html,
 * as that role sees it once every script layer has run (`enterDemo(role)`, then
 * the visible `.nav-section`s and `.top-nav`), and opens the app as an account
 * of that role. Then, item for item and in order:
 *
 *   - the SIDEBAR: the same groups with the same labels, and in each the same
 *     items — by KEY (preview36's section names translated to the app's keys by
 *     `appKey` below) and by the LABEL a person reads;
 *   - the SWATCHES above + New Project: preview36's themes, in its order;
 *   - the MENU BAR: the same controls in the same order with the same words,
 *     and each dropdown's entries likewise;
 *   - the LANDING: `/` opens the page preview36 shows the role first
 *     (`ROLE_DEFS[role].home`, read from the rendered page).
 *
 * THE DECIDED DIFFERENCES ARE WRITTEN HERE, AND ONLY HERE (`DECIDED`,
 * `DECIDED_THEMES`):
 *
 *   - (no longer "3D design & styling": the user overruled D45's label on
 *     23–24 November 2026 — preview36 is the specification — and the try-on
 *     now turns its figure to front, side and back and says it is drawn from
 *     three sides);
 *   - a student's "Styling AI" is "Styles": no model makes anything on that
 *     page;
 *   - the swatches end with one more theme than preview36's six: Marigold,
 *     the new look the app was given (Update 4, Phase 9), kept;
 *   - the Menu bar has one more control than preview36's, after Design
 *     Studio: Content Studio ▾ (Scene Generation, Existing Scripts), the
 *     teacher's own main-menu tab, asked for on 25 November 2026. It is
 *     wherever Design Studio is, so never on a guest's bar (`DECIDED_MENU`).
 *
 * A GUEST — cast, crew, a director, a production house invited to one
 * production — is shown preview36's list cut down to what a guest's token can
 * open. `GUEST_CAN_OPEN` is written out from the API's guest allowlist
 * (apps/api/src/auth/guests.ts) rather than imported from lib/role-nav.ts, so
 * widening what a guest is offered goes red here and is reviewed. What each
 * role has withheld is printed, with its count.
 *
 * Labels are compared as a person reads them: preview36 draws an emoji before
 * each and a count after some ("🏛️ Designer House4"), the app an icon and a
 * real count, so both sides lose a leading emoji, a trailing count and a
 * dropdown's caret, and nothing else.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { pageReady, seedOrg, type Seeded } from './fixtures';
import { browserFor, guestOf, memberOf } from './journeys/people';
import { withOwner } from './moodboard-helpers';

const PREVIEW = `file://${path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../design/uploads/preview36.html')}`;
/** Wide enough that neither menu folds anything into More. */
const VIEWPORT = { width: 1600, height: 900 };

interface Item { key: string; label: string }
interface Group { label: string; items: Item[] }
interface Bar { label: string; key: string; entries: Item[] }
interface Drawn { groups: Group[]; bar: Bar[]; home: string; themes: string[] }

/** The one label the app does not copy, and why (see the header). */
const DECIDED: Readonly<Record<string, string>> = {
  'Styling AI': 'Styles',
};
/** The theme the app's swatches add after preview36's (see the header). */
const DECIDED_THEMES: readonly string[] = ['Marigold'];
/** The Menu bar control the app adds to preview36's, after the control named, with its entries (see the header). */
const DECIDED_MENU: readonly (Bar & { after: string })[] = [
  {
    after: 'Design Studio', label: 'Content Studio', key: 'content',
    entries: [{ key: 'cs-scene-generation', label: 'Scene Generation' }, { key: 'cs-existing-scripts', label: 'Existing Scripts' }],
  },
];

/** preview36's Menu bar with the decided controls in their places. */
function withDecided(bar: readonly Bar[]): Bar[] {
  return bar.flatMap((b) => [b, ...DECIDED_MENU.filter((d) => d.after === b.label).map((d) => ({ label: d.label, key: d.key, entries: d.entries }))]);
}

/** The pages a guest's token opens, by the app's nav key (apps/api/src/auth/guests.ts): the portals and the
 *  cast's own space (`/v1/portal/`), the Discussion room, and Home (`/v1/me`, `/v1/roles`, `/v1/needs-me`). */
const GUEST_CAN_OPEN: ReadonlySet<string> = new Set([
  'portal-house', 'portal-cast', 'portal-reviews', 'me-gallery', 'me-measurements', 'me-moodboards',
  'discussion', 'role-home',
]);

/* ── preview36's names, translated to the app's keys ── */

const BY_SECTION: Readonly<Record<string, string>> = {
  'designer-house': 'designer', vtrans: 'transcription', projects: 'projects', scene: 'scene', characters: 'characters',
  sizes: 'sizes', 'size-universe': 'size-universe', discuss: 'discussion', 'budget-analytics': 'budget-overview',
  'content-studio': 'content-studio', moodboard: 'moodboard', 'ops-billing': 'billing', 'ops-courier': 'couriers',
  'ops-inventory': 'inventory', 'ops-patterns': 'patterns', 'report-page': 'report-library', houses: 'houses',
  'vendors-page': 'vendors', knowledge: 'dh-articles', imgws: 'image-workspace', content: 'content',
  'ph-portal': 'portal-house', 'role-home': 'role-home',
  'cast-gallery': 'me-gallery', 'cast-measure': 'me-measurements', 'cast-mood': 'me-moodboards',
  't-clientele': 'desk-clientele', 't-gallery': 'desk-gallery', 't-vendors': 'desk-vendors', 't-proposal': 'desk-proposals', 't-team': 'desk-team',
  'st-assign': 'student-assignments', 'st-budget': 'student-budgeting', 'st-patterns': 'student-patterns',
  'st-prints': 'student-prints', 'st-styling': 'student-styles', 'st-closet': 'student-closet',
  'st-mood': 'student-moodboards', 'st-gallery': 'me-gallery', 'st-scene': 'student-scene',
};
/** Items preview36's layers add with no section of their own, by their label. */
const BY_LABEL: Readonly<Record<string, string>> = {
  'Movie Merchandise': 'merchandise', 'Pinterest board': 'dh-moodboards', 'Made to measure': 'dh-made-to-measure',
  '3D design & styling': 'dh-styling', 'Tech pack creator': 'dh-tech-packs', 'Measurements library': 'dh-measurements',
  Clients: 'dh-clients', Vendors: 'dh-vendors', Settings: 'settings',
};

/** The app's key for one of preview36's sidebar items. One section serves two roles' items in preview36. */
function appKey(role: string, section: string, label: string): string {
  if (section === 'tailor-desk') return role === 'tailor' ? 'tailor-desk' : 'tailor-requests';
  if (section === 'cast-portal') return role === 'cast' ? 'portal-cast' : 'portal-reviews';
  const key = section === '?' ? BY_LABEL[label] : BY_SECTION[section];
  if (key === undefined) throw new Error(`preview36's "${label}" (${section}) has no app key in this spec — translate it here`);
  return key;
}

/** The app's key for one of preview36's Menu bar controls or dropdown entries, by its words. */
function menuKey(role: string, label: string): string {
  const keys: Record<string, string> = {
    'My Library': 'library', 'Design Studio': 'create', Merchandise: 'merchandise', Community: role === 'student' ? 'student-community' : 'graphic-designers',
    'Costume AI Research': 'ai-research', Marketplace: 'marketplace', Shop: 'shop', 'Freelance gigs': 'gigs', Proposal: 'designer-proposal',
    Articles: 'dh-articles', Glossary: 'dh-glossary', Notepad: 'desk-notes', Assignments: 'student-assignments', Chat: 'student-chat',
    'Fashion Laws': 'student-laws', Closet: 'dh-closet', Brands: 'dh-brands', 'E-Commerce': 'dh-shops',
    'Pinterest Moodboard': 'dh-moodboards', 'Made to Measure': 'dh-made-to-measure', 'Measurements Library': 'dh-measurements',
    '3D Design & Styling': 'dh-styling', 'Tech Pack Creator': 'dh-tech-packs',
  };
  const key = keys[label];
  if (key === undefined) throw new Error(`preview36's Menu bar "${label}" has no app key in this spec — translate it here`);
  return key;
}

/** Where preview36's home section is in the app. */
function homePath(role: string, section: string): string {
  const paths: Record<string, string> = {
    'designer-house': '/designer', 'ph-portal': '/portal/house', 'tailor-desk': '/tailor/open', 'role-home': '/home',
    'cast-portal': role === 'cast' ? '/portal/cast' : '/portal/reviews', 'st-assign': '/students/assignments',
  };
  const p = paths[section];
  if (p === undefined) throw new Error(`preview36 sends ${role} to "${section}", which this spec does not place — place it here`);
  return p;
}

/* ── reading both sides ── */

/** A label as a person reads it, without the emoji before it, the count after it, or a dropdown's caret. */
const bare = (s: string): string =>
  s.replace(/[▾▴]/g, '').replace(/\s+/g, ' ').trim().replace(/^[^A-Za-z0-9]+/, '').replace(/\s*\d+$/, '').trim();

interface RawPreview { groups: { label: string; items: { section: string; text: string }[] }[]; bar: string[]; home: string; themes: string[] }

async function readPreview(browser: Browser, role: string): Promise<Drawn> {
  const context = await browser.newContext({ viewport: VIEWPORT, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  // The prototype throws while it boots; what it draws is what is compared.
  page.on('pageerror', () => {});
  try {
    await page.goto(PREVIEW, { waitUntil: 'load' });
    await expect.poll(() => page.evaluate(() => typeof (window as unknown as { enterDemo?: unknown }).enterDemo)).toBe('function');
    await page.evaluate((r) => {
      try { localStorage.clear(); } catch { /* a file page may refuse storage */ }
      (window as unknown as { enterDemo: (role: string) => void }).enterDemo(r);
    }, role);
    // No named helpers inside: the page runs this function as written. Shown = laid out and not hidden.
    const read = (): Promise<RawPreview> => page.evaluate((r) => {
      const groups = [...document.querySelectorAll('.sidebar .nav-section')]
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
        .map((s) => ({
          label: (s.querySelector('.nav-label')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
          items: [...s.querySelectorAll('a')]
            .filter((a) => a.getClientRects().length > 0 && getComputedStyle(a).visibility !== 'hidden')
            .map((a) => ({ section: a.dataset['section'] ?? '?', text: a.textContent ?? '' })),
        }))
        .filter((s) => s.items.length > 0);
      const bar = [...document.querySelectorAll('.top-nav a, .top-nav button')]
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
        .map((el) => el.textContent ?? '');
      // The swatch row above + New Project: each swatch says its theme in its title ("Noir · dark").
      const themes = [...document.querySelectorAll('.sidebar .in-side button')]
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
        .map((el) => el.getAttribute('title') ?? '');
      // ROLE_DEFS is a classic script's top-level `const`: a global binding, not a window property, so it is read by
      // name. The design is a local file, so no content policy stands in the way of reading it so.
      const defs = new Function('return typeof ROLE_DEFS === "undefined" ? undefined : ROLE_DEFS')() as Record<string, { home: string }> | undefined;
      return { groups, bar, home: defs?.[r]?.home ?? '', themes };
    }, role);
    // The layers settle on timers: read until two reads 400ms apart agree, and there is something to compare.
    let last = '';
    let stable = 0;
    await expect.poll(async () => {
      const now = JSON.stringify(await read());
      stable = now === last && now.includes('"items":[{') ? stable + 1 : 0;
      last = now;
      return stable;
    }, { timeout: 20_000, intervals: [400] }).toBeGreaterThanOrEqual(2);
    const settled = JSON.parse(last) as RawPreview;

    // Each dropdown's entries, as preview36's last layer shows them: a row of chips under the bar (#tnSub).
    const bar: Bar[] = [];
    for (const label of settled.bar.map(bare).filter((t) => t !== '')) {
      const entries: Item[] = [];
      // Only the dropdown on screen: a student's bar hides the designer's My Library and shows its own.
      const button = page.locator('.top-nav .tn-ddb:visible').filter({ hasText: label });
      if (await button.count() > 0) {
        await button.first().click();
        const chips = page.locator('#tnSub.show .ts-items > *');
        await expect(chips.first()).toBeVisible();
        const words = (await chips.allTextContents()).map(bare);
        for (const w of words) entries.push({ key: menuKey(role, w), label: DECIDED[w] ?? w });
        await button.first().click();
        await expect(page.locator('#tnSub.show')).toHaveCount(0);
      }
      bar.push({ label: DECIDED[label] ?? label, key: menuKey(role, label), entries });
    }
    const groups = settled.groups.map((g) => ({
      label: g.label,
      items: g.items.map((i) => {
        const label = bare(i.text);
        return { key: appKey(role, i.section, label), label: DECIDED[label] ?? label };
      }),
    }));
    return { groups, bar, home: homePath(role, settled.home), themes: settled.themes.map(themeName) };
  } finally {
    await context.close();
  }
}

async function readAppSidebar(page: Page): Promise<Group[]> {
  const raw = await page.locator('nav.nav__groups .nav__group').evaluateAll((els) => els.map((g) => ({
    label: (g.querySelector('.nav__group-label > span')?.textContent ?? '').trim(),
    items: [...g.querySelectorAll('[data-testid^="nav-"]')].map((a) => ({
      key: (a.getAttribute('data-testid') ?? '').replace(/^nav-/, ''),
      text: a.textContent ?? '',
    })),
  })));
  return raw.map((g) => ({ label: g.label, items: g.items.map((i) => ({ key: i.key, label: bare(i.text) })) }));
}

/** A theme by its name, the first word both sides give it: preview36's "Noir · dark", the app's "Noir: Dark". */
function themeName(title: string): string {
  return title.trim().split(/[\s:·]+/)[0] ?? '';
}

/** The swatches above + New Project, by their accessible names. */
async function readAppThemes(page: Page): Promise<string[]> {
  const names = await page.getByTestId('sidebar').getByTestId('theme-picker').locator('button').evaluateAll((els) => (
    els.map((e) => e.getAttribute('aria-label') ?? '')
  ));
  return names.map(themeName);
}

/** The Menu bar's controls as drawn — the separator, a closed dialog and a folded More have no words on screen and are skipped. */
async function readAppBar(page: Page): Promise<string[]> {
  const raw = await page.locator('[data-testid="menubar"] .menubar__items > *').evaluateAll((els) => (
    els.filter((e) => e.getClientRects().length > 0).map((e) => (e as HTMLElement).innerText)
  ));
  return raw.map(bare).filter((t) => t !== '');
}

/* ── the roles ── */

interface Role { name: string; persona: string; guestAs?: string }
const ROLES: readonly Role[] = [
  { name: 'designer', persona: 'designer' },
  { name: 'production house, own studio', persona: 'production' },
  { name: 'production house, invited', persona: 'production', guestAs: 'production_house' },
  { name: 'tailor', persona: 'tailor' },
  { name: 'freelancer', persona: 'freelancer' },
  { name: 'student', persona: 'student' },
  { name: 'cast', persona: 'cast', guestAs: 'cast' },
  { name: 'crew', persona: 'crew', guestAs: 'crew' },
  { name: 'director', persona: 'director', guestAs: 'director' },
];

async function accountFor(role: Role): Promise<Seeded> {
  const org = await seedOrg(`pv-nav-${role.persona}`);
  if (role.guestAs === undefined) return memberOf(org, { name: `Own ${role.persona}`, persona: role.persona, role: 'designer' });
  // A cast member is cast as a character (project_members_cast_has_character); the parser's names are the corpus's.
  const characterId = role.guestAs !== 'cast' ? null : await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
    values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`)[0]?.id ?? null);
  return guestOf(org, { name: `Guest ${role.persona}`, persona: role.persona, role: role.guestAs, characterId });
}

test.describe('the sidebar and the Menu bar are preview36\'s, role by role', () => {
  test.describe.configure({ timeout: 150_000 });

  for (const role of ROLES) {
    test(`${role.name}: the sidebar item for item, the Menu bar, and where it lands`, async ({ browser }) => {
      const pv = await readPreview(browser, role.persona);
      // Non-vacuity: preview36 drew something for this role.
      expect(pv.groups.length, `preview36 drew no sidebar for ${role.persona}`).toBeGreaterThan(0);
      expect(pv.groups.flatMap((g) => g.items).length).toBeGreaterThan(0);

      const guest = role.guestAs !== undefined;
      const sidebar: Group[] = guest
        ? pv.groups.map((g) => ({ ...g, items: g.items.filter((i) => GUEST_CAN_OPEN.has(i.key)) })).filter((g) => g.items.length > 0)
        : pv.groups;
      const shownBar: Bar[] = withDecided(pv.bar
        .filter((b) => !guest || GUEST_CAN_OPEN.has(b.key) || b.entries.some((e) => GUEST_CAN_OPEN.has(e.key))));
      const bar: string[] = shownBar.map((b) => b.label);
      const withheld = pv.groups.flatMap((g) => g.items).filter((i) => !sidebar.some((g) => g.items.some((s) => s.key === i.key)));
      console.log(`${role.name}: preview36 ${pv.groups.flatMap((g) => g.items).length} sidebar items, the app ${sidebar.flatMap((g) => g.items).length}; withheld ${withheld.length}${withheld.length === 0 ? '' : ` (${withheld.map((i) => i.label).join(', ')})`}; Menu bar ${pv.bar.length} → ${bar.length}`);

      const who = await accountFor(role);
      const { page, close } = await browserFor(browser, who, VIEWPORT);
      try {
        await page.goto('/home');
        await pageReady(page);
        // The count first, so the comparison below cannot pass on an empty sidebar.
        await expect(page.locator('nav.nav__groups [data-testid^="nav-"]')).toHaveCount(sidebar.flatMap((g) => g.items).length);
        await expect.poll(() => readAppSidebar(page), { message: `${role.name}'s sidebar` }).toEqual(sidebar);
        // The sidebar's chrome is preview36's: its swatches above + New Project (and the decided extra), and no
        // Students corner button on a Designer page.
        expect(pv.themes.length, 'preview36 drew no swatches').toBeGreaterThan(0);
        await expect(page.getByTestId('sidebar').getByTestId('theme-picker').locator('button')).toHaveCount(pv.themes.length + DECIDED_THEMES.length);
        expect(await readAppThemes(page)).toEqual([...pv.themes, ...DECIDED_THEMES]);
        await expect(page.getByTestId('workspace-switch-students')).toHaveCount(0);

        await expect(page.getByTestId('menubar')).toBeVisible();
        await expect.poll(() => readAppBar(page), { message: `${role.name}'s Menu bar` }).toEqual(bar);
        for (const b of shownBar.filter((x) => x.entries.length > 0)) {
          const button = page.getByTestId(`menu-${b.key}`);
          await button.click();
          const entries = page.locator(`#menubar-panel-${b.key} a`);
          await expect(entries).toHaveCount(b.entries.length);
          const drawn = (await entries.allTextContents()).map(bare);
          expect(drawn, `${role.name}: ${b.label}'s entries`).toEqual(b.entries.map((e) => e.label));
          await page.keyboard.press('Escape');
          await expect(entries.first()).toBeHidden();
        }

        // Where the role lands: the page preview36 shows it first.
        await page.goto('/');
        await expect(page, `${role.name} lands on preview36's home`).toHaveURL(new RegExp(`${pv.home.replace(/\//g, '\\/')}$`));
        await expect(page).not.toHaveURL(/\/dashboard/);
      } finally {
        await close();
      }
    });
  }

  test('signed out, / is the sign-in, with nowhere to go back to', async ({ browser }) => {
    const { page, close } = await browserFor(browser, null);
    try {
      await page.goto('/');
      await expect(page).toHaveURL(/\/sign-in$/);
      await expect(page.getByTestId('account-form')).toBeVisible();
    } finally {
      await close();
    }
  });
});
