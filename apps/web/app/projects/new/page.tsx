/** A new production, set up on one page (preview36 layer 27: + New Project opens the full-page setup). */
import { ProjectSetupPage } from '../../../components/ProjectSetupPage';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }): Promise<React.ReactElement> {
  const { tab } = await searchParams;
  return <ProjectSetupPage projectId={null} tab={tab} />;
}
