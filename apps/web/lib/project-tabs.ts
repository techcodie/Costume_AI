/**
 * A PRODUCTION'S PROFILE TABS (preview36 layer 23, `PROFILE_TABS`; layers 27
 * and 28 fill them in) and its SETUP TABS (layer 27, `SETUP_TABS`).
 *
 * Each profile tab is its own address, as every tab strip here is, so it can
 * be sent, reloaded and printed. A tab is listed only once its page exists.
 * No React here, so a spec can import the lists.
 */

import { hrefFor, viewOptions } from './entities';

export interface ProjectTab { key: string; label: string; path: string }

export const PROJECT_TABS: readonly ProjectTab[] = [
  /* The teacher's project view (2 December 2026, components/pc/ProjectView.tsx) is the production's first page. */
  { key: 'overview', label: 'Overview', path: '' },
  { key: 'team', label: 'Team members', path: '/team' },
  { key: 'cast', label: 'Cast', path: '/cast' },
  /* Not one of layer 23's thirteen: the design's project workspace "review"
     (Look review with markers), as the production's own tab. Update 4, Phase 8. */
  { key: 'looks', label: 'Look reviews', path: '/looks' },
  { key: 'locations', label: 'Locations', path: '/locations' },
  { key: 'songs', label: 'Songs', path: '/songs' },
  { key: 'scenes', label: 'Scenes', path: '/scenes' },
  { key: 'budget', label: 'Budget', path: '/budget' },
  { key: 'proposal', label: 'Proposal', path: '/proposal' },
  { key: 'vendors', label: 'Vendors', path: '/vendors' },
  { key: 'tailors', label: 'Tailors', path: '/tailors' },
  { key: 'brands', label: 'Brand deals', path: '/brands' },
  { key: 'merch', label: 'Merchandise', path: '/merch' },
  { key: 'glossary', label: 'Glossary', path: '/glossary' },
  { key: 'house', label: 'Production house', path: '/house' },
  /* Update 5, Prompt 15e: what changed in this production, and who changed it. */
  { key: 'activity', label: 'Activity', path: '/activity' },
];

export function projectTabs(projectId: string): { key: string; label: string; href: string }[] {
  return PROJECT_TABS.map((t) => ({ key: t.key, label: t.label, href: hrefFor('production', projectId, viewOptions(t.path)) }));
}

export const SETUP_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'script', label: 'Script' },
  { key: 'team', label: 'Team' },
  { key: 'cast', label: 'Cast' },
  { key: 'locations', label: 'Locations' },
  { key: 'songs', label: 'Songs' },
  { key: 'scenes', label: 'Scenes' },
  { key: 'merch', label: 'Movie merchandise' },
  { key: 'brands', label: 'Brand deals' },
  { key: 'budget', label: 'Budget' },
] as const;

export type SetupTab = (typeof SETUP_TABS)[number]['key'];

export function isSetupTab(value: string | undefined): value is SetupTab {
  return SETUP_TABS.some((t) => t.key === value);
}
