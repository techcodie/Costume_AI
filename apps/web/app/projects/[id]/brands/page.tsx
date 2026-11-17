/** A production's brand deals. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectBrands } from '../../../../components/ProjectKept';
import { loadReferenceNames } from '../../../../lib/project-profile';
import { readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <ProjectFrame projectId={id} tab="brands" render={async ({ project }) => {
      const session = await readSession();
      const names = session === null ? { sceneLabels: {}, characterNames: {} } : await loadReferenceNames(session, project.id);
      return <ProjectBrands projectId={project.id} sceneLabels={names.sceneLabels} characterNames={names.characterNames} />;
    }} />
  );
}
