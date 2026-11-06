/**
 * Sizes & Measurements — the Families tab.
 *
 * A family is a saved group of actors whose sizes carry over between
 * productions: a real family, a regular ensemble, a background-cast pool. The
 * prototype drew five sample families with stock photographs; this tab starts
 * empty and holds only the people this production house has added.
 */
import { FamiliesBoard } from '../../../components/FamiliesBoard';
import { PageShell } from '../../../components/PageShell';
import { SizesTabs } from '../../../components/SizesTabs';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function FamiliesPage(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={session === null ? 'NOT SIGNED IN' : 'ACTORS AND FAMILIES · THIS PRODUCTION HOUSE'}
    >
      <SizesTabs active="families" />
      {session === null ? <NoSession /> : <FamiliesBoard />}
    </PageShell>
  );
}
