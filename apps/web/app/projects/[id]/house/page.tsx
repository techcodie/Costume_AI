/** A production's production house, and the house's other productions here. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectHouse } from '../../../../components/ProjectRecords';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="house" render={({ project }) => <ProjectHouse projectId={project.id} houseId={project.houseId} />} />;
}
