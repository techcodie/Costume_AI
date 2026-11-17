/** A production's vendors: who it has ordered from, with what is open and what was spent. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectVendors } from '../../../../components/ProjectRecords';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="vendors" render={({ project }) => <ProjectVendors projectId={project.id} />} />;
}
