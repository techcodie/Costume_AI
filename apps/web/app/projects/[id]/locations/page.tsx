/** A production's locations: the places your team pinned, then the places its script's headings name. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { PinnedLocations } from '../../../../components/ProjectKept';
import { ScriptLocations } from '../../../../components/ProjectRecords';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <ProjectFrame projectId={id} tab="locations" render={({ project }) => (
      <div className="prj__stack">
        <PinnedLocations projectId={project.id} />
        <ScriptLocations projectId={project.id} />
      </div>
    )} />
  );
}
