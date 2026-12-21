/**
 * ONE PRODUCTION HOUSE'S PROFILE (preview36 layer 20 `houseProfile`, the
 * Production House Directory's profile page): the house, its productions here,
 * and what each one's records say — characters, scenes, the costume budget
 * plan — and the workshops they have sent work to.
 *
 * Every figure is read from the API, per production, and each read fails on
 * its own: a production whose characters could not be read says so, and a
 * total over productions is drawn only when every production's part was read.
 * Budget figures are never added across productions — each plan is in its own
 * currency, and the page does not add plan figures up (lib/budget-plan.ts).
 *
 * What the house has no column for yet — a description, a contact, a website,
 * the formats it works in — is kept in this browser and read on the client.
 *
 * Server-only (it reads the session cookie through `lib/proxy.ts`).
 */
import type { Session } from './api';
import type { PlanView } from './budget-plan';
import { money } from './money';
import {
  currentScript, housePlaceLine, loadCharacters, loadContentTypes, loadHouses, loadProjects, loadScripts,
  type HouseRow, type ProjectSummary,
} from './project-profile';
import { apiFetch } from './proxy';
import type { RequestCard } from './tailor-requests';

export interface HouseProduction {
  project: ProjectSummary;
  /** Null when the characters could not be read. */
  characters: number | null;
  /** The current script's scene count; `none` when it has no read script yet, `unread` when its scripts could not be read. */
  scenes: { state: 'ok'; count: number } | { state: 'none' } | { state: 'unread' };
  budget: { state: 'ok'; planned: string; allocated: string | null } | { state: 'none'; why: string } | { state: 'unread' };
}

export interface HouseProfileData {
  house: HouseRow & { placeLine: string };
  /** Null when the productions could not be read. */
  productions: HouseProduction[] | null;
  /** The workshops these productions sent work to; null when any production's requests could not be read. */
  workshops: { id: string; name: string; requests: number; productions: { id: string; title: string }[] }[] | null;
  /** The formats a house can be said to work in: the content types' labels. Empty when they could not be read. */
  formats: string[];
}

async function get<T>(session: Session, path: string): Promise<T | null> {
  try {
    const r = await apiFetch<T>(session, path);
    return r.ok ? r.body : null;
  } catch {
    return null;
  }
}

/** `not-found` when the house is not in this organisation; `unread` when the directory could not be read. */
export async function loadHouseProfile(session: Session, houseId: string): Promise<HouseProfileData | 'not-found' | 'unread'> {
  const [houses, projects, types] = await Promise.all([loadHouses(session), loadProjects(session), loadContentTypes(session)]);
  if (!houses.ok) return 'unread';
  const house = houses.value.find((h) => h.id === houseId);
  if (house === undefined) return 'not-found';
  const formats = types.ok ? types.value.map((t) => t.label) : [];
  if (!projects.ok) return { house: { ...house, placeLine: housePlaceLine(house) }, productions: null, workshops: null, formats };

  const theirs = projects.value.filter((p) => p.houseId === houseId);
  const rows = await Promise.all(theirs.map(async (p): Promise<{ row: HouseProduction; requests: RequestCard[] | null }> => {
    const [characters, scripts, requests] = await Promise.all([
      loadCharacters(session, p.id),
      loadScripts(session, p.id),
      get<{ requests?: RequestCard[] }>(session, `/v1/projects/${p.id}/tailor-requests`),
    ]);
    const script = scripts.ok ? currentScript(scripts.value) : undefined;
    let budget: HouseProduction['budget'];
    if (!scripts.ok) budget = { state: 'unread' };
    else if (script === undefined) budget = { state: 'none', why: 'No script yet' };
    else {
      const plan = await get<PlanView>(session, `/v1/scripts/${script.id}/budget-plan?projectId=${p.id}`);
      const t = plan?.totals;
      budget = t === undefined ? { state: 'unread' }
        : t.currency === null ? { state: 'none', why: 'No currency set on the plan' }
          : { state: 'ok', planned: money(t.total, t.currency), allocated: t.allocatedMinor === null ? null : money(t.allocatedMinor, t.currency) };
    }
    return {
      row: {
        project: p,
        // The production's people: a name only an earlier reading printed is not one (apps/api/src/cast/in-script.ts).
        characters: characters.ok ? characters.value.filter((c) => !c.leftBehind).length : null,
        scenes: !scripts.ok ? { state: 'unread' }
          : script === undefined || script.sceneCount === null ? { state: 'none' }
            : { state: 'ok', count: script.sceneCount },
        budget,
      },
      requests: requests === null ? null : requests.requests ?? [],
    };
  }));

  const anyUnread = rows.some((r) => r.requests === null);
  const byWorkshop = new Map<string, { id: string; name: string; requests: number; productions: { id: string; title: string }[] }>();
  for (const { row, requests } of rows) {
    for (const q of requests ?? []) {
      const at = byWorkshop.get(q.vendor.id) ?? { id: q.vendor.id, name: q.vendor.name, requests: 0, productions: [] };
      at.requests += 1;
      /* By the production's id: two productions may share a title. */
      if (!at.productions.some((x) => x.id === row.project.id)) at.productions.push({ id: row.project.id, title: row.project.title });
      byWorkshop.set(q.vendor.id, at);
    }
  }
  return {
    house: { ...house, placeLine: housePlaceLine(house) },
    productions: rows.map((r) => r.row),
    workshops: anyUnread ? null : [...byWorkshop.values()],
    formats,
  };
}
