'use client';

/**
 * The paid plans' names as the catalogue gives them (0192: an administrator
 * renames them under Settings › Plans and quotas), in the catalogue's order,
 * for the pages that pick or filter by a plan. Read from GET /api/billing/plans;
 * empty until it answers, so a picker never offers a name the server does not
 * know.
 */
import { useRead } from './api';

/**
 * The catalogue's last answer in this page view, so a dialog opened after the page has read it starts with the list
 * instead of an empty one while its own read is out. Written only when a read answers, which is only ever in the
 * browser: the server's render and the first one after it both see an empty list.
 */
let lastKnown: string[] = [];

export function usePlanNames(): string[] {
  const [load] = useRead<{ plans: { key: string; name: string }[] }>('/api/billing/plans');
  if (load.state === 'ok') lastKnown = load.value.plans.map((p) => p.name);
  return lastKnown;
}
