'use client';

/**
 * THE WORKSHOP'S SIDEBAR (Update 3, Prompt 4b; preview25's tailor rail, design
 * line 6155): MY SPACE — Tailor Desk; WORKSHOP — Clientele, My Gallery,
 * Vendors, Proposals, Team; the workshop's name with "Workshop" and Sign out.
 *
 * preview25 also gives the tailor "Sizes & Measurements" and "Tailor Network".
 * Not here: those are the organisation's cast measurements and its other
 * workshops, and a workshop may not read either. Nor the "AI Pipeline" box —
 * it calls the product "fully automated", which it is not.
 *
 * Same classes as the member sidebar so it looks the same; its own drawer
 * rather than `NavFrame`, which mounts the member's command palette — a
 * palette that searches a member's productions has nothing to do on a
 * workshop's desk.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { NavBrand } from './Sidebar';
import { NavIcon } from './NavIcon';

const GROUPS: readonly { label: string; items: readonly { key: string; name: string; href: string; icon: string }[] }[] = [
  { label: 'My Space', items: [{ key: 'inbox', name: 'Tailor Desk', href: '/tailor', icon: 'tailor-requests' }] },
  {
    label: 'Workshop',
    items: [
      { key: 'clientele', name: 'Clientele', href: '/tailor/clientele', icon: 'dh-clients' },
      { key: 'gallery', name: 'My Gallery', href: '/tailor/gallery', icon: 'library' },
      { key: 'vendors', name: 'Vendors', href: '/tailor/vendors', icon: 'dh-vendors' },
      { key: 'proposals', name: 'Proposals', href: '/tailor/proposals', icon: 'reports' },
      { key: 'team', name: 'Team', href: '/tailor/team', icon: 'people' },
    ],
  },
];

export function DeskNav({ active, workshop, counts }: {
  /** The tab this page is: an item lights when it is that tab; every other tab lights Tailor Desk. */
  active: string;
  workshop: string;
  counts: Record<string, number>;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const pathname = usePathname();
  useEffect(() => { setHydrated(true); }, []);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    document.querySelector<HTMLElement>('#desk-drawer a, #desk-drawer button')?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      document.querySelector<HTMLElement>('[data-testid="desk-menu"]')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const lit = GROUPS.some((g) => g.items.some((i) => i.key === active)) ? active : 'inbox';
  const signOut = async (): Promise<void> => {
    await fetch('/api/tailor-signout', { method: 'POST' }).catch(() => null);
    window.location.assign('/tailor/enter?out=1');
  };

  return (
    <>
      <button type="button" className="sidebar__menu" data-testid="desk-menu" aria-expanded={open} aria-controls="desk-drawer"
        disabled={!hydrated} onClick={() => setOpen((v) => !v)}>
        <NavIcon name={open ? 'close' : 'menu'} size={20} />
        <span>{open ? 'Close menu' : 'Menu'}</span>
      </button>
      {open ? <div className="sidebar__scrim" aria-hidden="true" onClick={() => setOpen(false)} /> : null}
      <aside id="desk-drawer" className={`nav${open ? ' is-open' : ''}`} aria-label="Workshop sections" data-testid="desk-sidebar">
        <div className="nav__head"><NavBrand version="Studio · Workshop" /></div>
        <nav className="nav__groups" aria-label="Workshop desk">
          {GROUPS.map((group) => (
            <div key={group.label} className="nav__group" data-testid={`desk-group-${group.label.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
              <div className="nav__group-label"><span>{group.label}</span></div>
              {group.items.map((item) => {
                const isActive = lit === item.key;
                const n = counts[item.key];
                return (
                  <Link key={item.key} href={item.href} className={`nav__item${isActive ? ' is-active' : ''}`}
                    aria-current={isActive ? 'page' : undefined} data-testid={`desk-nav-${item.key}`} data-tip={item.name}>
                    <span className="nav__icon" aria-hidden="true"><NavIcon name={item.icon} /></span>
                    <span>{item.name}</span>
                    {n === undefined || item.key === 'inbox' ? null : <span className="sidebar__count">{n}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar__profile desk__profile" data-testid="desk-profile">
          <span className="sidebar__avatar" aria-hidden="true">{workshop.trim().charAt(0).toUpperCase()}</span>
          <span className="sidebar__profile-info">
            <b className="sidebar__profile-name" data-testid="desk-profile-name" title={workshop}>{workshop}</b>
            <span className="sidebar__profile-meta"><span className="sidebar__role">Workshop</span></span>
          </span>
          <button type="button" className="button button--ghost button--sm" disabled={!hydrated} data-testid="desk-sign-out"
            onClick={() => { void signOut(); }}>Sign out</button>
        </div>
      </aside>
    </>
  );
}
