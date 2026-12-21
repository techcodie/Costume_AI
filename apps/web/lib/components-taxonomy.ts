/**
 * THE TEACHER'S COMPONENTS ENCYCLOPEDIA ("CostumeAI Studio", 30 November 2026)
 * — how it is DRAWN. What it holds (his ten subjects, their categories, tabs
 * and types) is one copy, in apps/api/src/component-taxonomy.ts: the API checks
 * every picture and save against it and sends it to the page. Here: his icon
 * per subject and his six category colours, which his templates write inline,
 * so they live in a plain module rather than as hex in a component.
 *
 * No React here, so a spec can import it.
 */
import type { StudioIconName } from './studio-icons';

export type CategoryColour = 'a' | 'b' | 'c' | 'd' | 'e' | 'f';

/** His `COL`: each category's ink and its tint. */
export const CM_COLOUR: Readonly<Record<CategoryColour, { c: string; bg: string }>> = {
  a: { c: '#2a3cff', bg: '#e5e9ff' },
  b: { c: '#c2185b', bg: '#ffe0ea' },
  // c and d are his amber and green, darkened in the same hue so the chosen chip's white words pass 4.5:1 (his were 3.2 and 4.3).
  c: { c: '#b06105', bg: '#fff0d9' },
  d: { c: '#0e8466', bg: '#d8f3ea' },
  e: { c: '#6b46d6', bg: '#ebe4ff' },
  f: { c: '#4a4a46', bg: '#e7e7e4' },
};

/** His icon for each subject (his `ic`), by the subject's slug. */
export const CM_ICON: Readonly<Record<string, StudioIconName>> = {
  garments: 'shirt', embroideries: 'scissors', prints: 'layers', accessories: 'gem', fabrics: 'tag',
  footwear: 'foot', jewellery: 'star', colours: 'eye', trims: 'clip', period: 'globe',
};

/** The first subject: /components opens on it, as his page opens on "Types of garments". */
export const CM_FIRST = 'garments';

/** His `hs`: a number from a name, so a type keeps its tile colour on every visit. */
export function cmHash(s: string): number {
  let x = 7;
  for (const ch of s) x = (x * 33 + (ch.codePointAt(0) ?? 0)) % 100003;
  return x;
}

/** His tile's two-stop wash for a type, from its name (his `tile`). */
export function cmTile(name: string): { background: string; ink: string } {
  const a = cmHash(name) % 360;
  const b = (a + 38) % 360;
  return { background: `linear-gradient(150deg,hsl(${a} 55% 88%),hsl(${b} 50% 74%))`, ink: `hsl(${a} 40% 32%)` };
}

/** His type-strip icon colour for a type (his `hsl(${hs(t)%360} 60% 42%)`). */
export function cmTypeInk(name: string): string {
  return `hsl(${cmHash(name) % 360} 60% 42%)`;
}

/* The API's shapes (apps/api/src/routes/component-references.ts). */

export interface CmTab { name: string; types: readonly string[] }
export interface CmCategory { name: string; colour: CategoryColour; tabs: readonly CmTab[] }
export interface CmSubject { slug: string; name: string; caption: string; categories: readonly CmCategory[] }
export interface CmSubjectSummary { slug: string; name: string; caption: string; pictures: number }

export interface CmPicture {
  id: string; subject: string; category: string; tab: string; type: string; caption: string | null; tags: string[];
  url: string; mediaType: string; createdBy: { id: string; name: string }; createdAt: string;
}

export interface CmSave {
  id: string; pictureId: string | null; subject: string; category: string; tab: string; type: string;
  destinations: string[]; projectId: string | null; projectTitle: string | null;
  sceneKey: string | null; sceneLabel: string | null; characterId: string | null; characterName: string | null;
  billing: string | null; moodboardId: string | null; moodboardName: string | null; moodboardImageId: string | null;
  note: string | null; visibility: 'me' | 'team' | 'selected'; members: string[]; updatedAt: string;
}

export interface CmShared { pictureId: string | null; category: string; tab: string; type: string; by: string }

export interface CmOptions {
  productions: { id: string; title: string; archived: boolean }[];
  production: { id: string; title: string; archived: boolean };
  script: { id: string; filename: string } | null;
  scenes: { key: string; label: string }[];
  scenesNotOffered: number;
  characters: { id: string; name: string }[];
  billings: { billing: string; cast: string[] }[];
  boards: { id: string; name: string; characterName: string | null }[];
  members: { id: string; displayName: string }[];
}

/** His six "Save for" chips: the stored word and his label. */
export const CM_DESTINATIONS: readonly { key: string; label: string }[] = [
  { key: 'project', label: 'Project' }, { key: 'scene', label: 'Scene' }, { key: 'character', label: 'Character' },
  { key: 'starcast', label: 'Starcast' }, { key: 'personal', label: 'Personal use' }, { key: 'reference', label: 'Reference' },
];

/** The address of a type's path inside a subject page, by its names — never positions. */
export function cmPathKey(category: string, tab: string, type: string): string {
  return `${category}␟${tab}␟${type}`;
}
