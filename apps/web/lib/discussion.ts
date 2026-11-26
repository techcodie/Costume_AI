/**
 * THE DISCUSSION ROOM'S DATA (preview36 layer 29), kept in this browser until
 * its tables exist, under `project:<id>:rooms` (`lib/preview-store.ts`).
 *
 * Groups belong to a production. A group holds people by a stable key, never
 * by name, so a renamed person stays in their groups:
 *
 *   user:<id>       a member of your organisation (today: whoever is signed in)
 *   team:<id>       a member of the production's team, as the setup keeps it
 *   actor:<id>      an actor linked to one of the production's characters
 *   workshop:<id>   a workshop this production has sent work to
 *
 * A key that no longer resolves — a team member removed, an actor unlinked —
 * is shown as someone no longer on the production, not dropped.
 *
 * A shared image carries its review as an append-only record of decisions,
 * each with who made it and when; the newest is the image's state. Nothing
 * here reaches anybody: the room says so on every screen.
 *
 * No React here.
 */
import { newId } from './new-id';
import type { TeamMember } from './project-preview';

export const ROOMS_COLLECTION = 'rooms';

export type PersonKind = 'you' | 'costume' | 'direction' | 'production' | 'team' | 'cast' | 'tailors';

export interface RoomPerson { key: string; name: string; role: string; kind: PersonKind }

export interface RoomGroup { id: string; name: string; members: string[]; createdAt: string }

export type DecisionState = 'approved' | 'rejected' | 'cleared';
export interface RoomDecision { id: string; state: DecisionState; by: string; at: string }
export interface RoomComment { id: string; by: string; at: string; text: string }

export interface RoomMessage {
  id: string;
  groupId: string;
  by: string;
  at: string;
  text: string;
  /** A picture kept in this browser (`putFile`), or '' when the message has none. */
  imageFileId: string;
  imageName: string;
  /** Append-only, oldest first: the last is the image's state. */
  decisions: RoomDecision[];
  comments: RoomComment[];
}

export interface RoomsDoc { groups: RoomGroup[]; messages: RoomMessage[] }

export const EMPTY_ROOMS: RoomsDoc = { groups: [], messages: [] };

/** preview36's "Quick add" chips, worded as the teacher's design (26 November 2026): each selects everyone of one kind. */
export const QUICK_SETS: readonly { kind: PersonKind; label: string }[] = [
  { kind: 'costume', label: 'Costume Team' },
  { kind: 'direction', label: 'Director' },
  { kind: 'production', label: 'Producer' },
  { kind: 'cast', label: 'Star Cast' },
  { kind: 'tailors', label: 'Tailors' },
];

/** A group's stored kind (0124, and 0140's `scene` and `department`). */
export type GroupKind = 'scene' | 'department' | 'cast' | 'costume' | 'custom' | 'director' | 'producer' | 'tailors';

/** The teacher's design's five group types, in its order (26 November 2026), each with the kind it is kept as. */
export const GROUP_TYPES: readonly { kind: GroupKind; label: string }[] = [
  { kind: 'scene', label: 'Project / Scene' },
  { kind: 'department', label: 'Department' },
  { kind: 'cast', label: 'Star Cast' },
  { kind: 'costume', label: 'Costume Team' },
  { kind: 'custom', label: 'Other' },
];

/**
 * How long since `iso`, as the group list says it: "Just now", "5m ago",
 * "2h ago" (today), "Yesterday", "3 days ago" (this week), then the date.
 * Days are the reader's own calendar days, so 23:50 yesterday is "Yesterday"
 * at 00:10. `now` is passed in, so the same instant always reads the same.
 */
export function agoLabel(iso: string, now: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const minutes = Math.floor((now - t) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const startOfDay = (ms: number): number => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((startOfDay(now) - startOfDay(t)) / 86_400_000);
  if (days <= 0) return `${Math.floor(minutes / 60)}h ago`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** A team member's kind, from the department the setup records. */
function teamKind(m: TeamMember): PersonKind {
  if (m.department === 'Costume') return 'costume';
  if (m.department === 'Direction') return 'direction';
  if (m.department === 'Production') return 'production';
  return 'team';
}

/** Everyone a group of this production can hold: you, its team, its actors and its workshops. */
export function roomPeople(
  me: { userId: string; name: string },
  team: readonly TeamMember[],
  actors: readonly { id: string; name: string; plays: string[] }[],
  workshops: readonly { id: string; name: string }[],
): RoomPerson[] {
  return [
    { key: `user:${me.userId}`, name: me.name, role: 'You', kind: 'you' },
    ...team.map((m): RoomPerson => ({
      key: `team:${m.id}`,
      name: m.name === '' ? 'Unnamed member' : m.name,
      role: [m.role, m.department].filter((x) => x !== '').join(' · ') || 'Team',
      kind: teamKind(m),
    })),
    ...actors.map((a): RoomPerson => ({ key: `actor:${a.id}`, name: a.name, role: `Cast · ${a.plays.join(', ')}`, kind: 'cast' })),
    ...workshops.map((w): RoomPerson => ({ key: `workshop:${w.id}`, name: w.name, role: 'Tailor', kind: 'tailors' })),
  ];
}

/** The image's review now: the newest decision's state, or awaiting when none stands. */
export function reviewOf(m: RoomMessage): { state: 'approved' | 'rejected' | 'awaiting'; decision: RoomDecision | null } {
  // The record is appended in time order by this module alone, so its last entry is the newest.
  const last = m.decisions.length === 0 ? null : m.decisions[m.decisions.length - 1] ?? null;
  if (last === null || last.state === 'cleared') return { state: 'awaiting', decision: last };
  return { state: last.state, decision: last };
}

/** Approve or reject; the same choice again clears it. Either way it is added to the record. */
export function decide(m: RoomMessage, choice: 'approved' | 'rejected', by: string, at: string): RoomMessage {
  const now = reviewOf(m).state;
  const state: DecisionState = now === choice ? 'cleared' : choice;
  return { ...m, decisions: [...m.decisions, { id: newId(), state, by, at }] };
}

/** "16 Nov, 10:20", in the reader's own time zone. */
export function whenLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
