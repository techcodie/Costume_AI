/**
 * One production, seen by its production house (preview36 `renderPH` opening
 * `renderPW`): Team · Scenes & Characters · Looks · Review · Script · Chat,
 * and the designer's proposal to decide. `?tab=` chooses the tab; `?scene=`
 * or `?character=` opens one inside Scenes & Characters or Script; `?look=`
 * (the review desk's own links) opens Looks with that look chosen.
 * components/HouseWorkspace.tsx.
 */
import { HouseWorkspace } from '../../../../components/HouseWorkspace';
import { isHouseTab } from '../../../../lib/house-portal';

export const dynamic = 'force-dynamic';

const one = (v: string | string[] | undefined): string | null => (typeof v === 'string' && v !== '' ? v : null);

export default async function Page({ params, searchParams }: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const { projectId } = await params;
  const q = await searchParams;
  const asked = one(q['tab']) ?? undefined;
  const look = one(q['look']);
  const tab = isHouseTab(asked) ? asked : look !== null ? 'looks' : 'team';
  return (
    <HouseWorkspace projectId={projectId} tab={tab} scene={one(q['scene'])} character={one(q['character'])}
      mode={one(q['mode']) === 'raw' ? 'raw' : 'formatted'} look={look} />
  );
}
