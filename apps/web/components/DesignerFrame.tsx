/**
 * DESIGNER HOUSE'S FRAME — the screen inside the shared page shell.
 *
 * ── NO RAIL ──
 *
 * Designer Home had a left rail of five groups. preview25 merged it into
 * "Designer House" and moved its groups out (layer 23): Operations into the
 * sidebar, People, My Library and Create into the Menu bar across the top of
 * every page. So this frame no longer draws a rail; each screen passes its own
 * key to `PageShell`, and the sidebar or the Menu bar marks it current. The
 * two screens that are Designer House itself — Overview and Research notes —
 * share a tab strip here.
 *
 * ── THE COUNTS ──
 *
 * The rail showed real counts beside Clients, Vendors, Closet and Brands. They
 * are read here, once per page, from stored rows, and handed to the Menu bar's
 * entries. A count shows only when its read succeeded; a failed read shows
 * nothing rather than a 0.
 */
import { DESIGNER_GROUPS } from '../lib/designer-nav';
import { apiFetch, readSession } from '../lib/proxy';
import { NoSession } from './StatePanels';
import { PageShell } from './PageShell';
import { SectionTabs } from './SectionTabs';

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

/**
 * The page key each Designer screen passes to PageShell. Overview and Research
 * notes are Designer House; Operations are sidebar items under their own keys;
 * the rest are Menu bar entries (`dh-…`, see `MENU_DROPDOWNS` in lib/nav.ts).
 */
function pageKey(active: string): string {
  if (active === 'overview') return 'designer';
  if (active === 'research') return 'designer-research';
  if (OPERATIONS.includes(active)) return active;
  return `dh-${active}`;
}

const HOUSE_TABS = [
  { key: 'overview', label: 'Overview', href: '/designer' },
  { key: 'research', label: 'Research notes', href: '/designer/research' },
] as const;

export async function DesignerFrame({ active, title, children }: {
  /** The screen: `overview`, `research`, `billing`, `clients`, … */
  active: string;
  title: React.ReactNode;
  children: React.ReactNode;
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
  const label = DESIGNER_GROUPS.flatMap((g) => g.entries).find((e) => e.key === active)?.label;
  const house = active === 'overview' || active === 'research';
  return (
    <PageShell
      active={pageKey(active)}
      title={title}
      crumb="Your work across productions"
      item={active === 'overview' || OPERATIONS.includes(active) ? undefined : label}
      section={house || OPERATIONS.includes(active) ? undefined : { name: 'Designer House', href: '/designer' }}
      menuCounts={n}
    >
      <div className="dhome" data-testid="designer-home">
        {house ? <SectionTabs tabs={HOUSE_TABS} active={active} label="Designer House" testid="designer-entry" /> : null}
        <div className="dhome__screen" data-testid={`designer-screen-${active}`}>{children}</div>
      </div>
    </PageShell>
  );
}
