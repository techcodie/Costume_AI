/** A production's own glossary: the words it uses, so everyone means the same by them. */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectGlossary } from '../../../../components/ProjectKept';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return <ProjectFrame projectId={id} tab="glossary" render={({ project }) => <ProjectGlossary projectId={project.id} />} />;
}
