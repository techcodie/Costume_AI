/** A production's team and its hierarchy (preview36 layers 23 and 27). The production's first page is now the teacher's project view. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectTeam } from '../../../../components/ProjectKept';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="team" render={({ project }) => <ProjectTeam projectId={project.id} />} />;
}
