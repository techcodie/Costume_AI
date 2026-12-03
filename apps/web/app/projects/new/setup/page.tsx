/**
 * A new production with every field at once (preview36 layer 27: the
 * full-page setup with ten tabs). The teacher's step-by-step wizard is
 * /projects/new; this stays for the fields his wizard does not ask — the
 * poster, places, songs, merchandise, brand deals and fees.
 * `?house=<id>` starts it with that house chosen.
 */
import { ProjectSetupPage } from '../../../../components/ProjectSetupPage';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; house?: string }> }): Promise<React.ReactElement> {
  const { tab, house } = await searchParams;
  return <ProjectSetupPage projectId={null} tab={tab} house={house} />;
}
