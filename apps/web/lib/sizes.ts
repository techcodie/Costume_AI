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
  /** The band or bands holding the most values; more than one when they tie. */
  busiest: Band[];
}

/**
 * Whether a length falls in an analytics band. THE SAME PREDICATE as `bandsOf`
 * in apps/api/src/routes/performers.ts — the same division, the same half-open
 * comparison — so the count on a band and the characters a click on it shows
 * cannot disagree about a value on the boundary.
 */
export function inBand(cm: number, band: { from: number; to: number }, unit: 'cm' | 'in'): boolean {
  const v = unit === 'in' ? cm / 2.54 : cm;
  return v >= band.from && v < band.to;
}

/** A height band from the Analytics tab, carried to the Characters tab in the URL. */
export interface HeightBand { from: number; to: number; unit: 'cm' | 'in' }

/** `?height=165-170&unit=cm` → a band; anything malformed is no filter at all. */
export function readHeightBand(height: string | undefined, unit: string | undefined): HeightBand | null {
  if (height === undefined) return null;
  const match = /^(\d{1,3}(?:\.\d+)?)-(\d{1,3}(?:\.\d+)?)$/.exec(height);
  if (match === null) return null;
  const from = Number(match[1]);
  const to = Number(match[2]);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return { from, to, unit: unit === 'in' ? 'in' : 'cm' };
}

/** "165–170 cm", or "64–66 in". */
export function bandLabel(band: { from: number; to: number }, unit: 'cm' | 'in'): string {
  return `${band.from}–${band.to} ${unit}`;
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

/**
 * A moment as a person reads it: "18 Nov 2026, 14:05 IST" (Update 5, Prompt
 * 15h). Pinned to India Standard Time — the studio's clock, the clock D19's
 * hours are written in — so the server and the browser print the same words
 * whatever zone either runs in.
 */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  return `${day}, ${time} IST`;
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

/** The letters on a monogram: first and last word of a name, "AR" for Asha Rao. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter((p) => p !== '');
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}
