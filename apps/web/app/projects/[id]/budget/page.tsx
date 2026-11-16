/** A production's budget: its costume budget plan, and the fees kept in this browser. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectBudget } from '../../../../components/ProjectRecords';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="budget" render={({ project, current }) => <ProjectBudget projectId={project.id} current={current} />} />;
}
