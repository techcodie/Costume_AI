'use client';

/**
 * THE WORKSPACES BAR (design 5283–5291) — six workspaces across the top of
 * every page, above the header.
 *
 * It replaces the Designer / Students switch that sat in the rail. The current
 * workspace is decided by the path (`workspaceFor` in lib/nav.ts) and carries
 * `aria-current="page"`; on every page that belongs to no workspace, none is
 * current — a bar that always lit "Designer" would say something untrue on the
 * Students pages and nothing useful anywhere else.
 *
 * An unbuilt workspace renders exactly like an unbuilt sidebar item: no href,
 * `aria-disabled`, SOON. It gets its href in the commit that builds its route.
 *
 * Below 768px the bar scrolls sideways inside itself; the page never does.
 *
 * Test ids are `workspace-<key>`: `nav-` is reserved for sidebar items, which
 * `reachability.spec` counts.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { WORKSPACES, workspaceFor } from '../lib/nav';
import { NavIcon } from './NavIcon';

export function WorkspacesBar(): React.ReactElement {
  const pathname = usePathname() ?? '';
  const current = workspaceFor(pathname)?.key;
  return (
    <nav className="workspaces" aria-label="Workspaces" data-testid="workspaces-bar">
      <span className="workspaces__label" aria-hidden="true">WORKSPACES</span>
      <ul className="workspaces__list">
        {WORKSPACES.map((w) => (
          <li key={w.key} className="workspaces__cell">
            {w.href === undefined ? (
              <span
                className="workspaces__item is-disabled"
                aria-disabled="true"
                data-testid={`workspace-${w.key}`}
                data-built="false"
              >
                <NavIcon name={w.key} />
                <span>{w.name}</span>
                <span className="workspaces__soon">SOON</span>
              </span>
            ) : (
              <Link
                href={w.href}
                className={`workspaces__item${current === w.key ? ' is-current' : ''}`}
                aria-current={current === w.key ? 'page' : undefined}
                data-testid={`workspace-${w.key}`}
                data-built="true"
              >
                <NavIcon name={w.key} />
                <span>{w.name}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
