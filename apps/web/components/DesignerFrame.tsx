/**
 * DESIGNER HOUSE'S FRAME — the screen inside the shared page shell.
 *
 * ── NO RAIL ──
 *
 * Designer Home had a left rail of five groups. preview25 merged it into
 * "Designer House" and moved its groups out (layer 23): Operations into the
 * sidebar, People, My Library and Create into the Menu bar across the top of
 * every page. preview36 moved more of them into the sidebar: Clients and
 * Vendors into Resources, Articles as "Articles & knowledge", and the Create
 * screens into the Design Studio group. So this frame draws no rail; each
 * screen passes its own key to `PageShell`, and the sidebar or the Menu bar
 * marks it current. A screen that is a sidebar item of its own takes its
 * breadcrumb from that item; a Menu-only screen reads "Designer House › …".
 * The screens that are Designer House itself — Overview, Projects, Team
 * hierarchy and AI Research — share its projects strip and tab row here
 * (`HouseHeader`, which Production Home shows too).
 *
 * ── THE COUNTS ──
 *
 * The rail showed real counts beside Clients, Vendors, Closet and Brands. They
 * are read here, once per page, from stored rows, and handed to the Menu bar's
 * entries. A count shows only when its read succeeded; a failed read shows
 * nothing rather than a 0.
 */
import { DESIGNER_GROUPS, HOUSE_SCREENS } from '../lib/designer-nav';
import { sidebarKeyFor } from '../lib/nav';
import { apiFetch, readSession } from '../lib/proxy';
import { HouseHeader } from './DesignerHouse';
import { NoSession } from './StatePanels';
import { PageShell } from './PageShell';

async function counts(): Promise<Record<string, number | null>> {
  const session = await readSession();
  if (session === null) return {};
  const read = async (path: string, pick: (b: Record<string, unknown>) => number): Promise<number | null> => {
    try {
      const r = await apiFetch<Record<string, unknown>>(session, path);
      return r.ok ? pick(r.body) : null;
    } catch {
      return null;
    }
  };
  const [houses, personal, vendors, closet, brands] = await Promise.all([
    read('/v1/production-houses', (b) => ((b['houses'] as { retired: boolean }[] | undefined) ?? []).filter((h) => !h.retired).length),
    read('/v1/personal-clients', (b) => Number(b['count'] ?? 0)),
    read('/v1/vendors', (b) => ((b['vendors'] as { retiredAt: string | null }[] | undefined) ?? []).filter((v) => v.retiredAt === null).length),
    read('/v1/closet', (b) => Number(b['count'] ?? 0)),
    read('/v1/brands', (b) => Number(b['count'] ?? 0)),
  ]);
  return {
    'dh-clients': houses === null || personal === null ? null : houses + personal,
    'dh-vendors': vendors,
    'dh-closet': closet,
    'dh-brands': brands,
  };
}

const OPERATIONS = ['billing', 'couriers', 'inventory', 'patterns'];

/** Screens of this frame that are neither a rail entry nor an Operations item. */
const OWN_LABELS: Record<string, string> = { projects: 'Projects', hierarchy: 'Team hierarchy', proposal: 'Prepare a proposal' };

/**
 * The page key each Designer screen passes to PageShell. Overview, Projects,
 * Team hierarchy and AI Research are Designer House; "Prepare a proposal"
 * is a Menu bar link; Operations are sidebar items under their own keys; the
 * rest are Menu bar entries (`dh-…`, see `MENU_DROPDOWNS` in lib/nav.ts).
 */
function pageKey(active: string): string {
  if (active === 'overview') return 'designer';
  if (['research', 'projects', 'hierarchy', 'proposal'].includes(active)) return `designer-${active}`;
  if (OPERATIONS.includes(active)) return active;
  return `dh-${active}`;
}

export async function DesignerFrame({ active, title, children, crumb }: {
  /** The screen: `overview`, `research`, `billing`, `clients`, … */
  active: string;
  title: React.ReactNode;
  children: React.ReactNode;
  /** The line under the title; a screen whose design words it differently says so (the teacher's Moodboards, 26 November 2026). */
  crumb?: string;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return (
      <PageShell active="designer" title={<>Designer <em>House</em></>} crumb="Not signed in">
        <NoSession />
      </PageShell>
    );
  }
  const n = await counts();
  const label = DESIGNER_GROUPS.flatMap((g) => g.entries).find((e) => e.key === active)?.label ?? OWN_LABELS[active];
  const house = HOUSE_SCREENS.includes(active);
  const key = pageKey(active);
  /* A sidebar item of its own (Billing, Clients, Design & styling, …): the
     breadcrumb is that item, as on any other sidebar page. */
  const ownItem = sidebarKeyFor(key) === key;
  return (
    <PageShell
      active={key}
      title={title}
      crumb={crumb ?? 'Your work across productions'}
      item={active === 'overview' || ownItem ? undefined : label}
      section={house || ownItem ? undefined : { name: 'Designer House', href: '/designer' }}
      menuCounts={n}
    >
      <div className="dhome" data-testid="designer-home">
        {house ? <HouseHeader active={active} /> : null}
        <div className="dhome__screen" data-testid={`designer-screen-${active}`}>{children}</div>
      </div>
    </PageShell>
  );
}
