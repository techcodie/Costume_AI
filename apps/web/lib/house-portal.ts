/**
 * ONE PRODUCTION, AS ITS PRODUCTION HOUSE READS IT (preview36 `renderPH`
 * opening `renderPW`, design 15832–15843 and 15632–15660) — preview36
 * completion, 23 November 2026.
 *
 * The design's tabs for a house, in its order: Team · Scenes & Characters ·
 * Looks · Review · Script · Budget · Chat (the Proposal tab is the
 * designer's and the director's, 16074–16079). Budget is not here: what a
 * house may read of a production's money is not decided, and the design's
 * per-scene cost is Parked. Each tab is an address,
 * `/portal/house/<id>?tab=<key>`, as every tab strip here is; a scene or a
 * character opens inside Scenes & Characters or Script, as the design's
 * `sceneDetail` and `charDetail` do. No React here, so a spec can import it.
 */
import type { BodyElement } from './api';
import { headingLabel, type Correctable, type HeadingCorrection } from './heading-correction';

export const HOUSE_TABS = [
  { key: 'team', label: 'Team' },
  { key: 'breakdown', label: 'Scenes & Characters' },
  { key: 'looks', label: 'Looks' },
  { key: 'review', label: 'Review' },
  { key: 'script', label: 'Script' },
  { key: 'chat', label: 'Chat' },
] as const;

export type HouseTab = (typeof HOUSE_TABS)[number]['key'];

export function isHouseTab(value: string | undefined): value is HouseTab {
  return HOUSE_TABS.some((t) => t.key === value);
}

/** The address of a tab, or of a scene or character inside one. */
export function houseHref(projectId: string, tab: HouseTab = 'team', open: { scene?: string; character?: string; mode?: 'raw' } = {}): string {
  const q = new URLSearchParams();
  if (tab !== 'team') q.set('tab', tab);
  if (open.scene !== undefined) q.set('scene', open.scene);
  if (open.character !== undefined) q.set('character', open.character);
  if (open.mode !== undefined) q.set('mode', open.mode);
  const s = q.toString();
  return `/portal/house/${encodeURIComponent(projectId)}${s === '' ? '' : `?${s}`}`;
}

/* ── what the API answers (apps/api/src/routes/portal-house.ts) ── */

export interface HouseProductionRead {
  project: { id: string; title: string; contentType: string | null; contentLabel: string | null; house: string | null };
  proposal: string | null;
  /** `scenes` is null while the production has no script read yet. */
  counts: { team: number; scenes: number | null; looks: number; awaitingNotes: number };
}

export interface HouseTeamMember { id: string; name: string; role: string | null; department: string | null; reportsToId: string | null }

export interface SpeakingCharacter { id: string | null; name: string }

export interface HouseBreakdown {
  scenes: { key: string; label: string; heading: string; headingCorrection?: HeadingCorrection | null; characters: SpeakingCharacter[]; looks: number; garments: number }[];
  characters: { id: string; name: string; actor: string | null; scenes: number; looks: number; garments: number }[];
}

export interface HouseLook { costumeId: string; name: string; garments: string[] }

/**
 * What the page sets a scene's text from (23 November 2026): the number the
 * script PRINTS — null on a spec script, never our position — and the
 * parser's own classified lines with their pages. Optional, so a response
 * from before the route carried them still reads, as the stored text.
 */
export interface HouseSceneLayout {
  displayNumber?: string | null;
  bodyElements?: BodyElement[];
  pageStart?: number | null;
  pageEnd?: number | null;
  printedPageStart?: string | null;
  printedPageEnd?: string | null;
}

export interface HouseScene {
  scene: { key: string; label: string; heading: string; headingCorrection?: HeadingCorrection | null; body: string } & HouseSceneLayout;
  characters: { id: string | null; name: string; actor: string | null; looks: HouseLook[] }[];
}

export interface HouseCharacter {
  character: { id: string; name: string; actor: string | null };
  scenes: { key: string; label: string; heading: string; headingCorrection?: HeadingCorrection | null; looks: HouseLook[] }[];
  looks: (HouseLook & { sceneKey: string | null; sceneLabel: string | null; sceneMissing: boolean })[];
}

export interface HouseScript {
  scenes: ({ key: string; label: string; heading: string; headingCorrection?: HeadingCorrection | null; body: string; characters: SpeakingCharacter[]; garments: number } & HouseSceneLayout)[];
  characters: { id: string; name: string; garments: number }[];
  counts: { scenes: number; characters: number; looks: number; garments: number };
}

/** A branch of the team tree: a member and the members who report to them. */
export interface HouseTeamBranch { member: HouseTeamMember; under: HouseTeamBranch[] }

/**
 * The team by whom each member reports to — everyone drawn once, a loop or a
 * manager outside the list included, so no member can fall out of the tree.
 */
export function houseTeamTree(team: readonly HouseTeamMember[]): HouseTeamBranch[] {
  const byId = new Map(team.map((m) => [m.id, m]));
  const reportsTo = (m: HouseTeamMember): string | null =>
    m.reportsToId !== null && m.reportsToId !== m.id && byId.has(m.reportsToId) ? m.reportsToId : null;
  const kids = new Map<string, HouseTeamMember[]>();
  for (const m of team) {
    const boss = reportsTo(m);
    if (boss !== null) kids.set(boss, [...(kids.get(boss) ?? []), m]);
  }
  const drawn = new Set<string>();
  const branch = (m: HouseTeamMember): HouseTeamBranch => {
    drawn.add(m.id);
    const under: HouseTeamBranch[] = [];
    for (const k of kids.get(m.id) ?? []) if (!drawn.has(k.id)) under.push(branch(k));
    return { member: m, under };
  };
  const top: HouseTeamBranch[] = [];
  for (const m of team) if (reportsTo(m) === null && !drawn.has(m.id)) top.push(branch(m));
  for (const m of team) if (!drawn.has(m.id)) top.push(branch(m));
  return top;
}

/** "INT. WAR ROOM - NIGHT" without its INT./EXT. — the design's scene-by-scene card (15737). */
/**
 * A portal scene as the heading helpers read it. Its `heading` is the script's slug; a person's correction rides
 * beside it (✎ Edit scene), so every portal screen draws it the way the studio does.
 */
export function portalHeading(s: { heading: string; headingCorrection?: HeadingCorrection | null }): Correctable {
  return { slug: s.heading, headingCorrection: s.headingCorrection ?? null };
}

/** The place a portal card names: from the corrected heading when there is one, said corrected (`headingLabel`). */
export function portalPlace(s: { heading: string; headingCorrection?: HeadingCorrection | null }): string {
  return placeOf(headingLabel(portalHeading(s)));
}

export function placeOf(heading: string): string {
  const rest = heading.replace(/^(?:INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|INT\.?|EXT\.?)\s+/i, '');
  return rest === '' ? heading : rest;
}
