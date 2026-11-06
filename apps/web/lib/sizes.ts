/**
 * Shared shapes and helpers for the Sizes & Measurements tabs.
 *
 * Every type mirrors a response from `apps/api/src/routes/performers.ts`. Nothing
 * here computes a figure the API did not send: the tabs format and draw.
 */
import { cmToIn } from './units';

/** Saved sizes on an actor: the same field names as a character's measurements. */
export interface SavedSizes {
  heightCm: number | null;
  weightKg: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  shoulderWidthCm: number | null;
  sleeveLengthCm: number | null;
  inseamCm: number | null;
  neckCm: number | null;
  armLengthCm: number | null;
  thighCm: number | null;
  bodyType: string | null;
  shoeSize: string | null;
  preferredUnit: 'cm' | 'in';
  notes: string | null;
  updatedAt: string;
}

export interface Performer {
  id: string;
  name: string;
  notes: string | null;
  savedSizes: SavedSizes | null;
  groups: { id: string; name: string }[];
  castAs: { characterId: string; characterName: string; projectId: string; projectTitle: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface Family {
  id: string;
  name: string;
  description: string | null;
  members: { id: string; name: string }[];
  memberCount: number;
  productions: { projectId: string; projectTitle: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface Directory {
  performers: Performer[];
  families: Family[];
}

export interface Casting {
  characterId: string;
  performer: { id: string; name: string; savedSizesUpdatedAt: string | null } | null;
  copiedFrom: {
    performerId: string | null;
    performerName: string | null;
    copiedAt: string;
    editedSince: boolean;
  } | null;
}

export interface Band { from: number; to: number; count: number }

export interface FieldDistribution {
  key: string;
  label: string;
  values: number;
  missing: number;
  min: number | null;
  max: number | null;
  median: number | null;
  bands: Band[] | null;
}

export interface Analytics {
  scope: 'production' | 'saved';
  projectTitle: string;
  unit: 'cm' | 'in';
  population: { label: 'characters' | 'actors'; total: number; measured: number };
  unmeasured: { id: string; name: string; sceneCount: number | null }[];
  minimumToChart: number;
  fields: FieldDistribution[];
  shoeSizes: { values: number; missing: number; frequencies: { value: string; count: number }[] };
}

/** How the Characters tab shows lengths: each character's own unit, or one for all. */
export type DisplayUnit = 'recorded' | 'cm' | 'in';

const UNIT_KEY = 'costume.sizes.unit';

/** A per-browser convenience. Storage can be absent or refuse; the page works without it. */
export function readDisplayUnit(): DisplayUnit {
  try {
    const v = window.localStorage.getItem(UNIT_KEY);
    return v === 'cm' || v === 'in' || v === 'recorded' ? v : 'recorded';
  } catch {
    return 'recorded';
  }
}

export function saveDisplayUnit(unit: DisplayUnit): void {
  try {
    window.localStorage.setItem(UNIT_KEY, unit);
  } catch {
    // A refused write costs only the remembered choice.
  }
}

/** One length, in the unit asked for, to one decimal. Blank when not recorded. */
export function formatLength(cm: number | null, unit: 'cm' | 'in'): string {
  if (cm === null) return '';
  const value = unit === 'in' ? cmToIn(cm) : cm;
  return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, '');
}

/** A date as a person reads it: 6 Nov 2026. */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** RFC 4180: quote every cell, double any quote inside it. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows
    .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
}

/** Hand a CSV to the browser as a download. */
export function downloadCsv(filename: string, csv: string): void {
  // A byte-order mark so a spreadsheet opens non-ASCII names correctly.
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** "1 actor" / "3 actors". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
