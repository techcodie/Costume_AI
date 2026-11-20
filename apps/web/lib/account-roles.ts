/**
 * The eight roles and their questions, read from the API (`GET /v1/roles`,
 * Update 5, Prompt 6) — the one place they live. Null when it could not be
 * read: a sign-up page says so rather than offering an empty grid.
 */
import type { RoleDef } from '../components/AccountForm';
import { API_BASE } from './api';

export async function readRoles(): Promise<RoleDef[] | null> {
  try {
    const r = await fetch(`${API_BASE}/v1/roles`, { cache: 'no-store' });
    if (!r.ok) return null;
    return ((await r.json()) as { roles: RoleDef[] }).roles;
  } catch {
    return null;
  }
}
