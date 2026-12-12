/**
 * A NEW PRODUCTION, AS THE TEACHER'S WIZARD ASKS IT ("CostumeAI · Projects,
 * Characters & Scene Studio", 2 December 2026; components/pc/NewProjectWizard.tsx).
 *
 * `?type=<content type>` opens it with a kind of work chosen (his "What are
 * you working on today?" tiles); `?house=<id>` with a house chosen, as a
 * house's profile does. Every field at once is /projects/new/setup.
 */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { NewProjectWizard, type WizardHouse } from '../../../components/pc/NewProjectWizard';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function NewProject({ searchParams }: { searchParams: Promise<{ type?: string; house?: string }> }): Promise<React.ReactElement> {
  const { type, house } = await searchParams;
  const session = await readSession();
  /* The directory's live houses, for the house field's suggestions. A failed read leaves them out: a house can still be typed. */
  const houses = session === null ? null : await apiFetch<{ houses?: WizardHouse[] }>(session, '/v1/production-houses/directory')
    .then((r) => (r.ok ? (r.body.houses ?? []).map((h) => ({ id: h.id, name: h.name, city: h.city })) : null))
    .catch(() => null);
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const setupHref = house === undefined ? '/projects/new/setup' : `/projects/new/setup?house=${encodeURIComponent(house)}`;
  return (
    <PageShell active="projects" title={<>New <em>project</em></>} crumb="Step by step" bare={session !== null} keepCrumbs studioOnly>
      {session === null ? <NoSession /> : (
        <div className="pc-root pc-own" data-testid="pc-new-project">
          <div className="pc-wrap">
            <div className="pc-row" style={{ marginBottom: 16 }}>
              <h1 style={{ fontSize: 34 }}>New project</h1><span className="pc-sp" />
              <Link className="pc-btn pc-a" href={setupHref} data-testid="pcw-full-setup">Every field at once →</Link>
            </div>
            <NewProjectWizard houses={houses} initialType={type ?? null} initialHouseId={house ?? null} today={today} />
          </div>
        </div>
      )}
    </PageShell>
  );
}
