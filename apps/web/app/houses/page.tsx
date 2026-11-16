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
import { apiFetch, readSession } from '../../lib/proxy';
import { HouseCards } from '../../components/Sections';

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

async function HouseCardsLoader(): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  try {
    const r = await apiFetch<{ houses?: Parameters<typeof HouseCards>[0]['houses'] }>(session, '/v1/production-houses/overview');
    return r.ok ? <HouseCards houses={r.body.houses ?? []} /> : null;
  } catch {
    return null;
  }
}
