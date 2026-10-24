/**
 * THE PRODUCTION HOUSE A PROJECT NAMES, or null — shared by every printed
 * sheet, so two documents in one binder cannot disagree about whose they are.
 *
 * `projects.production_house` is the product's own field for it — the one the
 * Projects page shows. Found BY THE PROJECT'S ID, page by page, never by where
 * it sits in a list: a list somebody else sorts is a list whose first row is
 * somebody else's project the day the order changes.
 */
import { apiFetch, type readSession } from './proxy';

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;

interface ProjectPage {
  projects: { id: string; productionHouse: string | null }[];
  nextCursor: string | null;
}

/** A backstop against a cursor that never ends, far above any real number of
 * projects in one production house's account. */
const PROJECT_PAGES_MAX = 50;

export async function productionHouseOf(session: Session, projectId: string): Promise<string | null> {
  let cursor: string | null = null;
  for (let i = 0; i < PROJECT_PAGES_MAX; i += 1) {
    const query: string = cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`;
    const result = await apiFetch<ProjectPage>(session, `/v1/projects${query}`);
    if (!result.ok) return null;
    const found = result.body.projects.find((p) => p.id === projectId);
    if (found !== undefined) {
      const name = found.productionHouse?.trim() ?? '';
      return name === '' ? null : name;
    }
    if (result.body.nextCursor === null) return null;
    cursor = result.body.nextCursor;
  }
  return null;
}
