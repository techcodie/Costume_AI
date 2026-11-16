/** A production's songs, with their scenes, people and references. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectSongs } from '../../../../components/ProjectKept';
import { loadReferenceNames } from '../../../../lib/project-profile';
import { readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <ProjectFrame projectId={id} tab="songs" render={async ({ project }) => {
      const session = await readSession();
      const names = session === null ? { sceneLabels: {} } : await loadReferenceNames(session, project.id);
      return <ProjectSongs projectId={project.id} sceneLabels={names.sceneLabels} />;
    }} />
  );
}
