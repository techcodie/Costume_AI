/**
 * A PRODUCTION HOUSE'S PROFILE — the teacher's design, from "Production Houses,
 * Budget & Size Universe" (2 December 2026): components/hb/HouseProfile.tsx.
 *
 * Each of his five tabs is its own address (`?tab=`), so a tab can be linked,
 * reloaded and gone back to. An address that is not a house's uuid is not
 * found here, before anything is read.
 */
import { notFound } from 'next/navigation';

import { HouseProfile } from '../../../components/hb/HouseProfile';
import { PROFILE_TABS, type ProfileTab } from '../../../lib/hb';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { loadHouseProfile } from '../../../lib/house-profile';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isTab = (t: string | undefined): t is ProfileTab => PROFILE_TABS.some(([k]) => k === t);

export default async function HouseProfilePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}): Promise<React.ReactElement> {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const session = await readSession();
  const title = <>Production <em>house</em></>;
  if (session === null) return <PageShell active="houses" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  // The workshops this house's productions sent work to, for his People tab; unread is said there, never shown as none.
  const loaded = await loadHouseProfile(session, id);
  const workshops = loaded === 'not-found' || loaded === 'unread' ? null : loaded.workshops;
  return (
    <PageShell active="houses" title={title} crumb="Production house" bare>
      <HouseProfile houseId={id} tab={isTab(tab) ? tab : 'about'} workshops={workshops} />
    </PageShell>
  );
}
