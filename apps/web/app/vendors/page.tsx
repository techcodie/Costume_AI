/**
 * The Tailor Network. PROPOSAL — migration 0072, routes in
 * `apps/api/src/routes/vendors.ts`, both of which are Ritik's area.
 *
 * ── WHY THIS PAGE DOES NOT SAY "VERIFIED" ──
 *
 * The design calls this "Verified tailors" and the prototype's sidebar read
 * `Tailor Network 24`, all 24 invented. There is no verification mechanism, no
 * credential and nobody to do any verifying, so the word appears nowhere here
 * and the database refuses the value. `apps/web/tests/tailor-network.spec.ts`
 * asserts its absence from the rendered page.
 *
 * ── THE SHELL IS SERVER-RENDERED; THE LIST IS NOT ──
 *
 * Unlike `/scene` and `/summary` this page fetches its rows client-side, and
 * deliberately: the directory is edited on the same screen it is read on, so a
 * server-rendered list would go stale the moment somebody adds a workshop and
 * would need a router refresh to come back. The three states live in the
 * component for the same reason. What the server does is what it does
 * everywhere — establish the session and render the chrome.
 */
import { DevBanner } from '../../components/DevBanner';
import { NoSession } from '../../components/StatePanels';
import { Sidebar } from '../../components/Sidebar';
import { VendorDirectory } from '../../components/VendorDirectory';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Vendors(): Promise<React.ReactElement> {
  const session = await readSession();

  return (
    <div className="shell">
      <Sidebar active="vendors" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Tailor <em>Network</em>
          </h1>
          <div className="page-head__crumb">
            {session === null ? 'NOT SIGNED IN' : 'THIS PRODUCTION HOUSE\u2019S OWN LIST'}
          </div>
        </header>

        {session === null ? <NoSession /> : <VendorDirectory />}
      </main>
    </div>
  );
}
