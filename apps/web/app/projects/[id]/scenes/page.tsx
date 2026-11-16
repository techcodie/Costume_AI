/** A production's scenes, as the parser found them in its current script. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectScenes } from '../../../../components/ProjectRecords';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="scenes" render={({ project, current }) => <ProjectScenes projectId={project.id} current={current} />} />;
}
