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
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Houses(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="houses" title={<>Production <em>Houses</em></>} crumb={session === null ? 'Not signed in' : 'Who this production works for'} bare={session !== null}>
      {session === null ? <NoSession /> : (
        <>
          <HouseDirectory />
          <div style={{ padding: '0 28px' }}><ProductionHouses /></div>
        </>
      )}
    </PageShell>
  );
}
