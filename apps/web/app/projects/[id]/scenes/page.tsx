/** A production's scenes, as the parser found them in its current script — and the breakdown versions sent for approval (0233). */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectScenes } from '../../../../components/ProjectRecords';
import { ApprovalHistory } from '../../../../components/breakdown/ApprovalHistory';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <ProjectFrame projectId={id} tab="scenes" render={({ project, current }) => (
      <>
        <ApprovalHistory projectId={project.id} />
        <ProjectScenes projectId={project.id} current={current} />
      </>
    )} />
  );
}
