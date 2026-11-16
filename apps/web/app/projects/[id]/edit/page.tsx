/** An existing production's setup: every detail, tab by tab (preview36 layer 27 `editProject`). */
import { ProjectSetupPage } from '../../../../components/ProjectSetupPage';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}): Promise<React.ReactElement> {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  return <ProjectSetupPage projectId={id} tab={tab} />;
}
