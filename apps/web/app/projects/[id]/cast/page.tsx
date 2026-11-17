/** A production's cast: the parser's characters and the actors your team linked to them. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectCast } from '../../../../components/ProjectRecords';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="cast" render={({ project }) => <ProjectCast projectId={project.id} />} />;
}
