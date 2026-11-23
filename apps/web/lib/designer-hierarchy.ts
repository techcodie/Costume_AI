/**
 * THE TEAM-HIERARCHY WORKSPACE'S TABS (preview36 `HIER_TABS`, design 16683,
 * drawn by `hierPW` over `renderPW`, 15632–15660): Team · Scenes & Characters
 * · Looks · Review · Script · Chat, in the design's order. The design's
 * project workspace also has Budget; `hierPW` leaves it out of this view, and
 * so does this list.
 *
 * Each tab is an address, `/designer/hierarchy/<id>?tab=<key>`, as every tab
 * strip here is, so it can be sent and reloaded. No React here, so a spec can
 * import the list.
 */
export const HIERARCHY_TABS = [
  { key: 'team', label: 'Team' },
  { key: 'breakdown', label: 'Scenes & Characters' },
  { key: 'looks', label: 'Looks' },
  { key: 'review', label: 'Review' },
  { key: 'script', label: 'Script' },
  { key: 'chat', label: 'Chat' },
] as const;

export type HierarchyTab = (typeof HIERARCHY_TABS)[number]['key'];

export function isHierarchyTab(value: string | undefined): value is HierarchyTab {
  return HIERARCHY_TABS.some((t) => t.key === value);
}

export function hierarchyHref(projectId: string, tab: HierarchyTab = 'team'): string {
  const base = `/designer/hierarchy/${encodeURIComponent(projectId)}`;
  return tab === 'team' ? base : `${base}?tab=${tab}`;
}
