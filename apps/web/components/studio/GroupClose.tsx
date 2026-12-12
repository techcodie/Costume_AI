/**
 * A page's own ✕ Close, for a page that draws its own head (Components, Billing, Inventory): to its section in his
 * side menu only when that section is a page for this account, otherwise home — the rule PageShell's Close follows
 * (lib/studio-close.ts). They linked their section outright, and a student closed onto a 404 (the member sweep,
 * 12 December 2026).
 */
import Link from 'next/link';

import type { SidebarMe } from '../Sidebar';
import { apiFetch, readSession } from '../../lib/proxy';
import { readSiteMenus } from '../../lib/site-server';
import { closeHrefFor } from '../../lib/studio-close';

export async function GroupClose({ slug, className, testid }: { slug: string; className: string; testid: string }): Promise<React.ReactElement> {
  const session = await readSession();
  const [me, site] = await Promise.all([
    session === null ? null : apiFetch<SidebarMe>(session, '/v1/me').then((r) => (r.ok ? r.body : null)).catch(() => null),
    readSiteMenus(),
  ]);
  return <Link className={className} href={closeHrefFor(slug, me, site)} data-testid={testid}>✕ Close</Link>;
}
