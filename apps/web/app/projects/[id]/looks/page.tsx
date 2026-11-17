/**
 * A production's look reviews (preview36's project workspace "review", and
 * the cast and director portals' Look Reviews). `?character=` chooses whose
 * looks, `?look=` which one to review (components/ProjectLooks.tsx).
 */
import { ProjectFrame } from '../../../../components/ProjectFrame';
import { ProjectLooks } from '../../../../components/ProjectLooks';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ character?: string; look?: string }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  const { character, look } = await searchParams;
  return (
    <ProjectFrame
      projectId={id}
      tab="looks"
      render={({ project }) => (
        <ProjectLooks projectId={project.id} director={project.director} characterId={character ?? null} lookId={look ?? null} />
      )}
    />
  );
}
