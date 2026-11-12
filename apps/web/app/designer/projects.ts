/** The productions in this org, for pickers on Designer Home's screens. Empty on a failed read. */
import { apiFetch, readSession } from '../../lib/proxy';

export async function productionsForPickers(): Promise<{ id: string; title: string }[]> {
  const session = await readSession();
  if (session === null) return [];
  try {
    const r = await apiFetch<{ projects?: { id: string; title: string }[] }>(session, '/v1/projects?limit=200');
    return r.ok ? (r.body.projects ?? []).map((p) => ({ id: p.id, title: p.title })) : [];
  } catch {
    return [];
  }
}
