/**
 * Designer House — one production's team-hierarchy workspace (preview36
 * `hierPW`): a hierarchy card opens it. `?tab=` chooses the tab; an unknown
 * one opens Team, as the design's `hierPW` does (components/HierarchyWorkspace.tsx).
 */
import { HierarchyWorkspace } from '../../../../components/HierarchyWorkspace';
import { isHierarchyTab } from '../../../../lib/designer-hierarchy';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}): Promise<React.ReactElement> {
  const { id } = await params;
  const { tab } = await searchParams;
  return <HierarchyWorkspace projectId={id} tab={isHierarchyTab(tab) ? tab : 'team'} />;
}
