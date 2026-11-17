/** A production's merchandise plan (preview36 layer 28's planner). */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectMerch } from '../../../../components/ProjectKept';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="merch" render={({ project }) => <ProjectMerch projectId={project.id} />} />;
}
