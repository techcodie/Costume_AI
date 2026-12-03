/**
 * PRODUCTION HOUSES — the teacher's Production House Directory, copied from
 * "Production Houses, Budget & Size Universe" (2 December 2026).
 *
 * PROPOSAL. Tables in migrations 0074 and 0146; routes in
 * `apps/api/src/routes/production-houses.ts` and `house-directory.ts` — Ritik's area.
 *
 * His directory is the page (components/hb/HouseDirectory.tsx). Under it the
 * directory's own housekeeping stays as it was, folded away: renaming,
 * retiring and removing a house, and the suspected-duplicate warning. His
 * design has no place for them and nothing he draws does their job, so they
 * are kept rather than lost.
 *
 * The directory is read in the browser, as before: it is edited on the
 * screen it is read on, and a server-rendered list would go stale the moment
 * somebody added a house.
 */
import { HouseDirectory } from '../../components/hb/HouseDirectory';
import { ProductionHouses } from '../../components/ProductionHouses';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import type { DirectoryRead } from '../../components/hb/HouseDirectory';
import type { DirectoryHouse, ProductionFigures } from '../../lib/hb';

export const dynamic = 'force-dynamic';

export default async function Houses(): Promise<React.ReactElement> {
  const session = await readSession();
  /* Read here, not after the page has hydrated: an unreadable directory is said in the first paint, as every other
     list page says it, rather than after the browser has loaded, hydrated and asked again. */
  let directory: DirectoryRead = 'failed';
  if (session !== null) {
    const [d, w] = await Promise.all([
      apiFetch<{ houses: DirectoryHouse[]; retired: number }>(session, '/v1/production-houses/directory').catch(() => null),
      apiFetch<{ productions: ProductionFigures[] }>(session, '/v1/budget/workspaces').catch(() => null),
    ]);
    if (d !== null && d.ok && w !== null && w.ok) directory = { houses: d.body.houses, productions: w.body.productions, retired: d.body.retired };
  }
  return (
    <PageShell active="houses" title={<>Production <em>Houses</em></>} crumb={session === null ? 'Not signed in' : 'Who this production works for'} bare={session !== null}>
      {session === null ? <NoSession /> : (
        <>
          <HouseDirectory initial={directory} />
          <div style={{ padding: '0 28px' }}><ProductionHouses /></div>
        </>
      )}
    </PageShell>
  );
}
