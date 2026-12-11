/**
 * SIR'S 10 DECEMBER "ASK US MORE": a consulting call booked on a calendar (0190).
 *
 * Calls run on the days and between the hours the `consult.callHours` platform
 * setting says (his Mon–Sat; an admin changes them in the CMS), in Indian
 * Standard Time, in half-hour slots. A call holds its length rounded up to
 * half hours: 20 and 30 minutes hold one, 45 holds two. Today's slots less
 * than two hours away are closed, and nothing past 60 days ahead (his
 * calendar's own limits).
 *
 * Pure: no database here, so the arithmetic is tested on its own. The routes
 * read the setting and the taken slots and hand them in; the database's
 * exclusion constraint (call_requests_slot_free) is what finally refuses a
 * slot two people asked for at once.
 */

/** His "What is the call about", in his words. */
export const CALL_TOPICS = ['Costume design for a movie', 'Movie merchandise', 'Scripts and scene research', 'AI services', 'Something else'] as const;
/** His "You are a". */
export const CALLER_ROLES = ['Costume designer', 'Producer', 'Director', 'Production house', 'Brand or label'] as const;
/** His "How should we call you". */
export const CALL_MODES = ['Video call', 'Phone call', 'WhatsApp call'] as const;
/** His "Length", in minutes. */
export const CALL_LENGTHS = [20, 30, 45] as const;
export type CallLength = (typeof CALL_LENGTHS)[number];

/** His success line and timeline: the call is in IST, whoever books it. */
export const CALL_TIME_ZONE = 'Asia/Kolkata';
/** IST is UTC+5:30 all year (no daylight saving). */
const IST_OFFSET_MS = 330 * 60_000;
/** "Today's slots within 2 h disabled" — his calendar. */
export const LEAD_HOURS = 2;
/** "Beyond 60 days disabled" — his calendar. */
export const HORIZON_DAYS = 60;
/** His query counter: "0 / 600", and at least ten characters. */
export const QUERY_MIN = 10;
export const QUERY_MAX = 600;

export interface CallHours {
  /** ISO weekdays: 1 Monday … 7 Sunday. */
  days: number[];
  /** HH:MM on the half hour, IST. */
  opens: string;
  closes: string;
  breakFrom?: string;
  breakTo?: string;
}

const HALF = /^([01]\d|2[0-3]):(00|30)$/;

/** The setting as stored, or null when it is not one (0190's CHECK means a stored one always is). */
export function readHours(value: unknown): CallHours | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  for (const k of Object.keys(v)) if (!['days', 'opens', 'closes', 'breakFrom', 'breakTo'].includes(k)) return null;
  const days = v['days'];
  if (!Array.isArray(days) || days.length === 0 || days.length > 7) return null;
  if (!days.every((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 7)) return null;
  if (new Set(days).size !== days.length) return null;
  const opens = v['opens'];
  const closes = v['closes'];
  if (typeof opens !== 'string' || typeof closes !== 'string' || !HALF.test(opens) || !HALF.test(closes) || opens >= closes) return null;
  const from = v['breakFrom'];
  const to = v['breakTo'];
  if ((from === undefined) !== (to === undefined)) return null;
  if (from === undefined || to === undefined) return { days: [...days].sort((a, b) => a - b), opens, closes };
  if (typeof from !== 'string' || typeof to !== 'string' || !HALF.test(from) || !HALF.test(to)) return null;
  if (!(opens < from && from < to && to < closes)) return null;
  return { days: [...days].sort((a, b) => a - b), opens, closes, breakFrom: from, breakTo: to };
}

const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** The half hours a call of this length holds. */
export const holdMinutes = (minutes: number): number => Math.ceil(minutes / 30) * 30;

/** The instant an IST date and time is. */
export function istInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+05:30`);
}

/** The IST calendar day an instant falls on. */
export function istDay(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** ISO weekday of a YYYY-MM-DD: 1 Monday … 7 Sunday. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** The day `n` days after a YYYY-MM-DD. */
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Every start time a call of this length could have on an open day: half-hour steps from opening, the whole call
 * inside the hours and none of it in the break.
 */
export function startTimes(hours: CallHours, minutes: number): string[] {
  const hold = holdMinutes(minutes);
  const open = toMinutes(hours.opens);
  const close = toMinutes(hours.closes);
  const bFrom = hours.breakFrom === undefined ? null : toMinutes(hours.breakFrom);
  const bTo = hours.breakTo === undefined ? null : toMinutes(hours.breakTo);
  const out: string[] = [];
  for (let m = open; m + hold <= close; m += 30) {
    if (bFrom !== null && bTo !== null && m < bTo && m + hold > bFrom) continue;
    out.push(toHhmm(m));
  }
  return out;
}

export interface Busy { from: Date; to: Date }
export type SlotClosed = 'taken' | 'too-soon';
export interface Slot { time: string; free: boolean; why?: SlotClosed }

/** Why a day cannot be booked at all, or null when it can. */
export function dayClosed(hours: CallHours, date: string, now: Date): 'past' | 'closed-day' | 'too-far' | null {
  const today = istDay(now);
  if (date < today) return 'past';
  if (date > addDays(today, HORIZON_DAYS)) return 'too-far';
  if (!hours.days.includes(isoWeekday(date))) return 'closed-day';
  return null;
}

/** The day's slots: each start time, and whether it is free — not taken, and at least two hours away. */
export function daySlots(hours: CallHours, date: string, minutes: number, busy: readonly Busy[], now: Date): Slot[] {
  const soonest = now.getTime() + LEAD_HOURS * 3_600_000;
  return startTimes(hours, minutes).map((time) => {
    const from = istInstant(date, time).getTime();
    const to = from + holdMinutes(minutes) * 60_000;
    if (from < soonest) return { time, free: false, why: 'too-soon' as const };
    if (busy.some((b) => b.from.getTime() < to && b.to.getTime() > from)) return { time, free: false, why: 'taken' as const };
    return { time, free: true };
  });
}

/** "Mon to Sat, 10 AM to 7 PM IST" — the hours in words, for the page and the mails. */
export function hoursInWords(hours: CallHours): string {
  const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const runs: string[] = [];
  let start = hours.days[0];
  let prev = start;
  for (const d of [...hours.days.slice(1), Number.NaN]) {
    if (start === undefined || prev === undefined) break;
    if (d === prev + 1) { prev = d; continue; }
    runs.push(start === prev ? NAMES[start - 1] ?? '' : `${NAMES[start - 1] ?? ''} to ${NAMES[prev - 1] ?? ''}`);
    start = d;
    prev = d;
  }
  const clock = (hhmm: string): string => {
    const m = toMinutes(hhmm);
    const h = Math.floor(m / 60);
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}${m % 60 === 0 ? '' : `:${String(m % 60).padStart(2, '0')}`} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const lunch = hours.breakFrom === undefined || hours.breakTo === undefined ? '' : `, closed ${clock(hours.breakFrom)} to ${clock(hours.breakTo)}`;
  return `${runs.join(', ')}, ${clock(hours.opens)} to ${clock(hours.closes)} IST${lunch}`;
}
