/**
 * SCHEDULES AND CALL SHEETS (0151, apps/api/src/routes/schedules.ts) as the
 * pages read them: the shapes, the kinds' names and colours, and the dates
 * and times as a person reads them. No React here, so a spec can import it.
 *
 * The teacher's file names "Schedules · Fittings and shoots" and "Call sheets
 * · Daily sheets" in My Space and draws neither page; these are drawn in his
 * 2 December look until his design arrives.
 */
import type { HeadingCorrection } from './heading-correction';

export type EventKind = 'fitting' | 'shoot' | 'other';
export type EventStatus = 'planned' | 'done' | 'cancelled';

export interface ScheduleEvent {
  id: string;
  projectId: string;
  kind: EventKind;
  title: string | null;
  date: string;
  startsAt: string | null;
  endsAt: string | null;
  place: string | null;
  notes: string | null;
  status: EventStatus;
  character: { id: string; name: string; actors: string[] } | null;
  costumes: { id: string; name: string }[];
  /** `resolved` false: the current draft no longer has the scene; `label` is what it was picked as. */
  scenes: { key: string; label: string; resolved: boolean }[];
  callSheetId: string | null;
}

export interface ScheduleSummary {
  plannedShootDays: number | null;
  scheduledShootDays: number;
  plannedFirstFitting: string | null;
  firstFitting: { date: string; eventId: string; characterName: string } | null;
}

export interface ScheduleOptions {
  production: { id: string; title: string; archived: boolean };
  characters: { id: string; name: string; actors: string[]; costumes: { id: string; name: string; sceneKey: string | null }[] }[];
  script: { id: string; filename: string } | null;
  scenes: { key: string; label: string }[];
  unkeyed: number;
}

export interface CastRow {
  characterId: string | null;
  name: string;
  sceneKeys: string[];
  actors: { id: string; name: string; hasEmail: boolean }[];
  costumes: { id: string; name: string; sceneKey: string; sceneLabel: string }[];
  callTime: string | null;
  notes: string | null;
}

/**
 * One of a call sheet's scenes. `intExt`/`timeOfDay`/`slug` are what the script
 * reads; a person's correction rides beside them in `headingCorrection` (✎ Edit
 * scene), and `label` already names a corrected heading as corrected.
 */
export interface CallSheetScene {
  key: string; label: string; resolved: boolean; displayNumber: string | null; slug: string | null; intExt: string | null;
  timeOfDay: string | null; eighths: number | null; pageStart: number | null;
  timeOfDayRaw?: string | null; timeOfDayInherited?: boolean;
  headingCorrection?: HeadingCorrection | null;
}

/** A call-sheet scene as the heading helpers read it: a scene no longer in the draft has no slug, and no correction. */
export function callSheetCorrectable(s: CallSheetScene): CallSheetScene & { slug: string } {
  return { ...s, slug: s.slug ?? '' };
}

export interface CallSheet {
  production: { id: string; title: string; archived: boolean };
  day: ScheduleEvent;
  sheet: { id: string | null; notes: string | null };
  scenes: CallSheetScene[];
  cast: CastRow[];
  voiceOnly: { characterId: string | null; name: string }[];
  sends: {
    batchId: string; at: string; by: string | null;
    rows: { characterName: string; performerName: string | null; toEmail: string | null; outcome: 'queued' | 'no_actor' | 'no_email'; mail: { status: string; label: string } | null }[];
  }[];
}

export interface CallSheetListRow {
  day: ScheduleEvent;
  scenes: number;
  unresolved: number;
  /** The parser's count of who is in the day's scenes; null when none of them is in the current draft. */
  cast: number | null;
  lastSent: { at: string; queued: number; unsent: number } | null;
}

export const KIND_LABEL: Record<EventKind, string> = { fitting: 'Fitting', shoot: 'Shoot day', other: 'Meeting' };
export const STATUS_LABEL: Record<EventStatus, string> = { planned: 'Planned', done: 'Done', cancelled: 'Cancelled' };
/** The kinds' colours, from the teacher's six. */
export const KIND_COLOUR: Record<EventKind, string> = { fitting: '#8a6fb0', shoot: '#2d6e8e', other: '#c9b36a' };

/** What an event is called on a calendar: a fitting by its character, a shoot day by its scenes, a meeting by its title. */
export function eventName(e: ScheduleEvent): string {
  if (e.kind === 'fitting') return `Fitting · ${e.character?.name ?? 'a character'}`;
  if (e.kind === 'shoot') return e.title ?? `Shoot day · ${e.scenes.length} scene${e.scenes.length === 1 ? '' : 's'}`;
  return e.title ?? 'Meeting';
}

/**
 * An end time as it is shown everywhere: `02:00 (next day)` when it is earlier than the start — a night shoot that
 * wraps after midnight (0159) — else the time as it is. The one place the marker is written, so it is on every end
 * or on none. Both are `HH:MM`, so they compare as text.
 */
export function endText(startsAt: string | null, endsAt: string): string {
  return startsAt !== null && endsAt < startsAt ? `${endsAt} (next day)` : endsAt;
}

/** `07:00`, `07:00–09:30`, `18:00–02:00 (next day)`, or "time not set" — never a made-up time. */
export function timeText(e: { startsAt: string | null; endsAt: string | null }): string {
  if (e.startsAt === null) return 'time not set';
  return e.endsAt === null ? e.startsAt : `${e.startsAt}–${endText(e.startsAt, e.endsAt)}`;
}

/** "Sunday 10 January 2027" from `2027-01-10`, read as a calendar date (no time zone moves it). */
export function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** `YYYY-MM` of a date, and the month's name. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}
export function monthName(ym: string): string {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** The month's grid, Monday first: every day shown, with whether it is in the month. */
export function monthGrid(ym: string): { date: string; inMonth: boolean }[] {
  const first = new Date(`${ym}-01T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const start = new Date(first.getTime() - lead * 86_400_000);
  const days: { date: string; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    days.push({ date: iso, inMonth: iso.slice(0, 7) === ym });
  }
  // Six rows only when the month needs them.
  return days[35]?.inMonth === true ? days : days.slice(0, 35);
}

/** "3 of 12 planned shoot days scheduled", or what is true when the brief planned none. */
export function shootDaysText(s: Pick<ScheduleSummary, 'plannedShootDays' | 'scheduledShootDays'>): string {
  const n = s.scheduledShootDays;
  if (s.plannedShootDays === null) return `${n} shoot day${n === 1 ? '' : 's'} scheduled · none planned in the brief`;
  return `${n} of ${s.plannedShootDays} planned shoot day${s.plannedShootDays === 1 ? '' : 's'} scheduled`;
}
