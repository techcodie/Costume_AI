'use client';

/**
 * The paid plans' names as the catalogue gives them (0192: an administrator
 * renames them under Settings › Plans and quotas), in the catalogue's order,
 * for the pages that pick or filter by a plan. Read from GET /api/billing/plans;
 * empty until it answers, so a picker never offers a name the server does not
 * know.
 */
import { useRead } from './api';

export function usePlanNames(): string[] {
  const [load] = useRead<{ plans: { key: string; name: string }[] }>('/api/billing/plans');
  return load.state === 'ok' ? load.value.plans.map((p) => p.name) : [];
}
