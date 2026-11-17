/**
 * A new production, set up on one page (preview36 layer 27: + New Project opens
 * the full-page setup). `?house=<id>` starts it with that house chosen, as a
 * house's profile does (layer 20 "＋ New project with <house>").
 */
import { ProjectSetupPage } from '../../../components/ProjectSetupPage';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; house?: string }> }): Promise<React.ReactElement> {
  const { tab, house } = await searchParams;
  return <ProjectSetupPage projectId={null} tab={tab} house={house} />;
}
