/**
 * IS THIS RECORD IN ANOTHER PRODUCTION? (Update 5, Prompt 15b; D53)
 *
 * Pages read a record within the session's production, so a link from another
 * production's hub (its rail, a chip, the palette) used to land on "not
 * found" for a record that exists one switch away. Before a page says "not
 * found", it asks the one entity read where the record lives: in another
 * production of this organisation, the page offers the switch; nowhere, the
 * page's own "not found" stands.
 */
import type { Session } from './api';
import type { EntityKey } from './entities';
import { apiFetch } from './proxy';

export interface Elsewhere { label: string; projectId: string; projectTitle: string }

export async function findElsewhere(session: Session, kind: Exclude<EntityKey, 'scene'>, id: string): Promise<Elsewhere | null> {
  try {
    const r = await apiFetch<{ label: string; projectId: string | null }>(session, `/v1/entities/${kind}/${encodeURIComponent(id)}`);
    if (!r.ok || r.body.projectId === null || r.body.projectId === session.projectId) return null;
    const p = await apiFetch<{ label: string }>(session, `/v1/entities/production/${r.body.projectId}`);
    if (!p.ok) return null;
    return { label: r.body.label, projectId: r.body.projectId, projectTitle: p.body.label };
  } catch {
    return null;
  }
}
