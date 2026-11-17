/** A production's tailors: the workshops it sent work to, and the requests. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectTailors } from '../../../../components/ProjectRecords';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="tailors" render={({ project }) => <ProjectTailors projectId={project.id} />} />;
}
