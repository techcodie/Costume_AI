/** A production's Activity tab: what changed, and who changed it (Update 5, Prompt 15e). */
import { ActivityFeed } from '../../../../components/ActivityFeed';
import { ProjectFrame } from '../../../../components/ProjectFrame';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="activity" render={({ project }) => <ActivityFeed projectId={project.id} />} />;
}
