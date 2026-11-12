/**
 * DESIGNER HOME'S FRAME — the left rail (design 5880–5917) and the screen
 * beside it, inside the shared page shell. Server-rendered: the rail's counts
 * are read here, once per page, from stored rows.
 *
 * A count shows only when its read succeeded; a failed read shows nothing
 * rather than a 0. Unbuilt entries are disabled, with no href. Below 1023px the
 * rail becomes a horizontal scroller, as the design does.
 */
import Link from 'next/link';

import { DESIGNER_GROUPS } from '../lib/designer-nav';
import { apiFetch, readSession } from '../lib/proxy';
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
    clients: houses === null || personal === null ? null : houses + personal,
    vendors, closet, brands,
  };
}

export async function DesignerFrame({ active, title, children }: {
  active: string;
  title: React.ReactNode;
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return (
      <PageShell active="designer" title={<>Designer <em>Home</em></>} crumb="NOT SIGNED IN">
        <NoSession />
      </PageShell>
    );
  }
  const n = await counts();
  return (
    <PageShell active="designer" title={title} crumb="YOUR WORK ACROSS PRODUCTIONS" item={active === 'overview' ? undefined : DESIGNER_GROUPS.flatMap((g) => g.entries).find((e) => e.key === active)?.label}>
      <div className="dhome" data-testid="designer-home">
        <nav className="dhome__rail" aria-label="Designer Home sections" data-testid="designer-rail">
          {DESIGNER_GROUPS.map((g) => (
            <div key={g.label} className="dhome__group">
              <div className="dhome__label">{g.label}</div>
              {g.entries.map((e) => {
                const count = e.count === undefined ? null : n[e.count] ?? null;
                if (e.href === undefined) {
                  return (
                    <span key={e.key} className="dhome__entry is-disabled" aria-disabled="true" data-testid={`designer-entry-${e.key}`}>
                      {e.label}<span className="dhome__soon">SOON</span>
                    </span>
                  );
                }
                return (
                  <Link key={e.key} href={e.href} className={`dhome__entry${active === e.key ? ' is-current' : ''}`}
                    aria-current={active === e.key ? 'page' : undefined} data-testid={`designer-entry-${e.key}`}>
                    {e.label}
                    {count === null ? null : <span className="dhome__count" data-testid={`designer-count-${e.key}`}>{count}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="dhome__screen" data-testid={`designer-screen-${active}`}>{children}</div>
      </div>
    </PageShell>
  );
}
