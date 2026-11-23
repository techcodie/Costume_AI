/**
 * PRODUCTION HOUSES — who this production works for.
 *
 * PROPOSAL. Table in migration 0074, routes in
 * `apps/api/src/routes/production-houses.ts` — both Ritik's area.
 *
 * ── WHY THIS IS A PAGE AND CONTENT TYPES IS NOT ──
 *
 * A production house is an ENTITY somebody types in, and it already leaves the
 * building: `productionHouseOf` feeds the header of both print surfaces, so the
 * same house spelled two ways is one organisation under two names on a document
 * a tailor reads. There is something only this page can say.
 *
 * A content type is a VOCABULARY of five fixed words. Nothing in the API or the
 * web app read or wrote `projects.format` or `projects.genre` when this was
 * built — the only write anywhere was the dev seed, hardcoded. A `/content`
 * route would list five constants with no production attached to any of them,
 * which is `apps/web/README.md` rule 3, a placeholder that looks like data. So
 * the vocabulary is a picker on `/projects` and the `content` nav item stays
 * dark.
 *
 * ── THE SHELL IS SERVER-RENDERED; THE LIST IS NOT ──
 *
 * The `/vendors` reasoning, and for the same reason: the directory is edited on
 * the screen it is read on, so a server-rendered list goes stale the moment
 * somebody adds a house. The three states live in the component.
 */
import { NoSession } from '../../components/StatePanels';
import { ProductionHouses } from '../../components/ProductionHouses';
import { PageShell } from '../../components/PageShell';
import { SectionHead } from '../../components/SectionHead';
import { apiFetch, readSession } from '../../lib/proxy';
import { HouseCards, type HouseCard } from '../../components/Sections';

export const dynamic = 'force-dynamic';

export default async function Houses(): Promise<React.ReactElement> {
  const session = await readSession();

  return (
    <PageShell
      active="houses"
      title={<>Production <em>Houses</em></>}
      crumb={session === null ? 'Not signed in' : 'Who this production works for'}
    >
      {session === null ? <NoSession /> : <><HouseCardsLoader /><ProductionHouses /></>}
    </PageShell>
  );
}

interface ProjectFigures { id: string; contentLabel: string | null; scenes: number | null; characters: number | null }
interface PlanFigures { id: string; plan: { currency: string | null; allocatedMinor: number | null; state?: string } | null }

/**
 * preview36's house card shows four figures and each production's format and scenes. The
 * houses overview gives the houses and their productions; the projects overview gives each
 * production's format, scenes and characters, and the budget overview its allocated budget —
 * joined here BY PRODUCTION ID, never by name or position. A house's figure is left unknown
 * ("—") when any of its productions is missing from a read, or its plan could not be read:
 * a figure missing a production would undercount it and still look exact.
 */
async function HouseCardsLoader(): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  const read = async <T,>(path: string): Promise<T | null> => {
    try {
      const r = await apiFetch<T>(session, path);
      return r.ok ? r.body : null;
    } catch {
      return null;
    }
  };
  const [overview, projects, budget] = await Promise.all([
    read<{ houses?: HouseCard[] }>('/v1/production-houses/overview'),
    read<{ projects?: ProjectFigures[] }>('/v1/projects/overview'),
    read<{ productions?: PlanFigures[] }>('/v1/budget/overview'),
  ]);
  const head = (
    <SectionHead title="Production House Directory" line="Studios and producers you work with. Add them once here — then link them to any project." testid="houses-head" />
  );
  if (overview === null) return head;
  const figures = projects === null ? null : new Map((projects.projects ?? []).map((p) => [p.id, p]));
  const plans = budget === null ? null : new Map((budget.productions ?? []).map((p) => [p.id, p.plan]));
  const houses = (overview.houses ?? []).map((h): HouseCard => {
    const known = figures !== null && h.projects.every((p) => figures.has(p.id));
    const own = h.projects.map((p) => ({ ...p, contentLabel: figures?.get(p.id)?.contentLabel ?? null, scenes: figures?.get(p.id)?.scenes ?? null }));
    const withScript = own.filter((p) => p.scenes !== null);
    let money: { currency: string; minor: number }[] | null = null;
    if (plans !== null && h.projects.every((p) => plans.has(p.id) && plans.get(p.id)?.state !== 'unreadable')) {
      const by = new Map<string, number>();
      for (const p of h.projects) {
        const plan = plans.get(p.id);
        if (plan !== null && plan !== undefined && plan.currency !== null && plan.allocatedMinor !== null) {
          by.set(plan.currency, (by.get(plan.currency) ?? 0) + plan.allocatedMinor);
        }
      }
      money = [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ currency, minor }));
    }
    return {
      ...h,
      projects: own,
      characters: known ? h.projects.reduce((n, p) => n + (figures?.get(p.id)?.characters ?? 0), 0) : null,
      // No productions: 0 scenes, as counted. Productions and no script read: unknown, not 0.
      scenes: !known ? null : h.projects.length === 0 ? 0 : withScript.length === 0 ? null : withScript.reduce((n, p) => n + (p.scenes ?? 0), 0),
      budget: money,
    };
  });
  return <HouseCards houses={houses} />;
}
