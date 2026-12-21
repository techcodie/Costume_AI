/**
 * SCHEDULES AND CALL SHEETS (0151) — the teacher's My Space: "Schedules ·
 * Fittings and shoots" and "Call sheets · Daily sheets". His file names them
 * and draws neither; this is the working version until his design arrives.
 *
 *   GET    /v1/schedule?projectId=[&from=&to=&characterId=]  the production's events
 *   GET    /v1/schedule/options?projectId=                   what an event can name: characters
 *                                                              (with actors and costumes) and the
 *                                                              current draft's scenes, by key
 *   GET    /v1/schedule/summary?projectId=                   planned vs scheduled shoot days, first fitting
 *   POST   /v1/schedule/events                               add a fitting, shoot day or meeting
 *   PATCH  /v1/schedule/events/:id                           change it: date, times, place, costumes,
 *                                                              scenes, status (done / cancelled)
 *   DELETE /v1/schedule/events/:id                           remove it (its call sheet goes with it)
 *
 *   GET    /v1/call-sheets?projectId=                        one per shoot day
 *   GET    /v1/call-sheets/:eventId                          the sheet, DERIVED when read
 *   PUT    /v1/call-sheets/:eventId                          the team's own additions: notes, a
 *                                                              character's call time and note
 *   POST   /v1/call-sheets/:eventId/send                     email each linked actor; record who
 *                                                              could not be reached, and why
 *
 * WHAT IS DERIVED AND WHAT IS STORED. A call sheet stores only what a person
 * adds to it. The day's scenes are read from the current draft by their keys;
 * who is in them is the parser's (scene characters, matched to the roster by
 * the normalised cue, as the cast portal does); each character's actor is the
 * actor linked to them; each costume is one the team made for one of the
 * day's scenes (by scene key). Nothing on a sheet is typed twice, so nothing
 * on it can disagree with the breakdown.
 *
 * A SCENE IS A DERIVED KEY. A key the current draft no longer has is returned
 * with `resolved: false` and the label it was picked by — "a scene no longer
 * in the current draft" — never dropped (CLAUDE.md: an absence is not an
 * answer). A cast member who cannot be emailed is a row with an outcome, never
 * a skip.
 *
 * Every write validates everything before it writes anything (orgRoute commits
 * unless the handler throws). An archived production refuses with the usual
 * sentence, here and in the database (0133).
 */
import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { ARCHIVED_SENTENCE, type OrgRouteWrapper } from '../app.js';
import { headingLabelOf } from '../breakdown/heading-correction.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import type { HeadingCorrection } from '../breakdown/types.js';
import { UUID, unknownFields } from '../library.js';
import { enqueueMail, mailLabel, type MailStatus } from '../mail/outbox.js';
import { layout } from '../mail/templates/layout.js';
import type { OrgTx } from '../org-context.js';
import { loadBreakdown } from '../scene-dto.js';

export const EVENT_KINDS = ['fitting', 'shoot', 'other'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const EVENT_STATUSES = ['planned', 'done', 'cancelled'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** 0151's schedule_event_scenes_key_shape: 0075's vocabulary without the backfill-only `u:`. */
const SCENE_KEY = /^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_COSTUMES = 20;
const MAX_SCENES = 60;
const MAX_CALLS = 200;

type Refusal = { ok: false; status: number; error: string };
type Parsed<T> = { ok: true; value: T } | Refusal;
const refuse = (status: number, error: string): Refusal => ({ ok: false, status, error });

/**
 * A trimmed string within `max`, NULL for empty or absent; `undefined` when the value is not text at all — or holds a
 * NUL (U+0000), which a Postgres `text` column refuses with 22021: a 500 after every other check had passed.
 */
export function textOf(v: unknown, max: number): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string' || v.includes('\u0000')) return undefined;
  const t = v.trim();
  if (t === '') return null;
  return t.length > max ? undefined : t;
}

/** A real calendar date in the years a production keeps (0151's schedule_events_date_sane). */
export function dateOf(v: unknown): string | null {
  if (typeof v !== 'string' || !ISO_DATE.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return null;
  return v >= '2000-01-01' && v <= '2100-12-31' ? v : null;
}

/** `HH:MM`, or NULL; `undefined` when it is neither. Postgres returns `HH:MM:SS`; this compares as text. */
export function clockOf(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  return typeof v === 'string' && CLOCK.test(v) ? v : undefined;
}
const hm = (t: string | null): string | null => (t === null ? null : t.slice(0, 5));

/**
 * Whether a start and an end can stand together (0159's schedule_events_times_ordered), or the sentence that says
 * why not. An end needs a start. An end EARLIER than the start is the next day — a night shoot, call 18:00, wrap
 * 02:00. An end EQUAL to the start is refused: zero length and a full 24 hours read the same, and neither is meant.
 * Both are `HH:MM`, so they compare as text.
 */
export function timesRefusal(starts: string | null, ends: string | null): string | null {
  if (ends === null) return null;
  if (starts === null) return 'An end time needs a start time.';
  if (ends === starts) return 'A shoot can end after midnight; it cannot end at the minute it starts.';
  return null;
}

/** A production of this organisation, with whether it is archived. Null when it is not one (RLS). */
async function productionOf(tx: OrgTx, id: unknown): Promise<{ id: string; title: string; archived: boolean } | null> {
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  const [p] = await tx<{ id: string; title: string; archived: boolean }[]>`
    select id, title, archived_at is not null as archived from projects where id = ${id}::uuid`;
  return p ?? null;
}

/** One of the current draft's scenes, as a schedule and a call sheet read it. */
export interface DraftScene {
  key: string;
  label: string;
  displayNumber: string | null;
  slug: string;
  intExt: string | null;
  timeOfDay: string | null;
  /** As the heading printed it, and whether the time was carried from the scene before: what a corrected time's mark says the script said. */
  timeOfDayRaw: string | null;
  timeOfDayInherited: boolean;
  /** A person's correction to the heading, beside the script's `slug`/`intExt`/`timeOfDay` (✎ Edit scene); null when none. */
  headingCorrection: HeadingCorrection | null;
  eighths: number | null;
  pageStart: number | null;
  /** Upper-cased cues; `present` false for a voice the scene only hears. */
  cast: { cue: string; present: boolean }[];
}

/**
 * The label a person picks a scene by: the production's own number where the script prints one; otherwise the slug,
 * and the page it starts on when the slug repeats (a story returns to a place). Never a position.
 *
 * A script with no scene headings at all is parsed as ONE scene with an empty slug (the parser's wholeDocumentScene).
 * Its label used to be the empty string — which 0151's schedule_event_scenes_label_usable refuses, so picking it for a
 * shoot day answered 500, and the picker showed a blank row. It says what it is instead, with its page.
 */
export function sceneLabel(
  s: { displayNumber: string | null; slug: string; pageStart: number | null; headingCorrection?: HeadingCorrection | null },
  slugRepeats: boolean,
): string {
  const numbered = s.displayNumber !== null && s.displayNumber.trim() !== '' ? `Sc ${s.displayNumber} · ` : '';
  const headed = s.slug.trim() !== '';
  const page = numbered === '' && (slugRepeats || !headed) && s.pageStart !== null ? ` · page ${s.pageStart}` : '';
  // A heading a person corrected is named by the corrected heading and SAYS it is corrected (`headingLabelOf`): a
  // label is read on a call sheet and in an actor's email, where there is no mark but the words.
  const heading = headingLabelOf({ slug: s.slug, headingCorrection: s.headingCorrection ?? null });
  return `${numbered}${headed ? heading : 'No scene heading'}${page}`.slice(0, 200);
}

/**
 * The scenes of a production's newest parsed script, each by its derived key, with the label a person picks it by:
 * the production's own number where the script prints one; otherwise the slug, and — since a slug repeats whenever the
 * story returns to a place — the page it starts on when it does. Never a position. A key the column would refuse is
 * COUNTED (`unkeyed`), not dropped unseen.
 */
export async function draftScenesOf(tx: OrgTx, projectId: string): Promise<{
  script: { id: string; filename: string } | null; scenes: DraftScene[]; unkeyed: number;
}> {
  const [script] = await tx<{ id: string; filename: string }[]>`
    select id, filename from scripts where project_id = ${projectId}::uuid and status = 'ready'
    order by created_at desc, id desc limit 1`;
  if (script === undefined) return { script: null, scenes: [], unkeyed: 0 };
  const { scenes } = await loadBreakdown(tx, script.id);
  // Counted on the heading the label SHOWS — a corrected one is a different line from the script's.
  const slugCount = new Map<string, number>();
  for (const s of scenes) slugCount.set(headingLabelOf(s), (slugCount.get(headingLabelOf(s)) ?? 0) + 1);
  const out: DraftScene[] = [];
  let unkeyed = 0;
  for (const s of scenes) {
    const key = breakdownKeyOf(s);
    if (!SCENE_KEY.test(key)) { unkeyed += 1; continue; }
    const cast = new Map<string, boolean>();
    for (const c of s.characters) {
      const cue = c.cue.toUpperCase();
      cast.set(cue, (cast.get(cue) ?? false) || c.physicallyPresent);
    }
    out.push({
      key, label: sceneLabel(s, (slugCount.get(headingLabelOf(s)) ?? 0) > 1),
      displayNumber: s.displayNumber === '' ? null : s.displayNumber, slug: s.slug,
      intExt: s.intExt, timeOfDay: s.timeOfDay, timeOfDayRaw: s.timeOfDayRaw, timeOfDayInherited: s.timeOfDayInherited,
      headingCorrection: s.headingCorrection, eighths: s.eighths, pageStart: s.pageStart,
      cast: [...cast].map(([cue, present]) => ({ cue, present })),
    });
  }
  return { script, scenes: out, unkeyed };
}

/* ── reading events ─────────────────────────────────────────────────────────── */

export interface EventOut {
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
  /** In the day's order. `resolved` false: the current draft no longer has the key; `label` is what it was picked as. */
  scenes: { key: string; label: string; resolved: boolean }[];
  /** A shoot day's call sheet, once anything has been added to it or it has been sent. */
  callSheetId: string | null;
}

interface EventRow {
  id: string; project_id: string; kind: EventKind; title: string | null; on_date: string; starts_at: string | null; ends_at: string | null;
  place: string | null; notes: string | null; status: EventStatus; character_id: string | null; character_name: string | null;
  actors: string[] | null; costumes: { id: string; name: string }[] | null; scenes: { key: string; label: string; sort: number }[] | null;
  sheet_id: string | null;
}

async function readEvents(tx: OrgTx, by: { projectId: string; id?: string; from?: string | null; to?: string | null; characterId?: string | null },
  draft?: Map<string, DraftScene>): Promise<EventOut[]> {
  const rows = await tx<EventRow[]>`
    select e.id, e.project_id, e.kind, e.title, to_char(e.on_date, 'YYYY-MM-DD') as on_date, e.starts_at::text as starts_at, e.ends_at::text as ends_at,
           e.place, e.notes, e.status, e.character_id, c.canonical_name as character_name,
           (select array_agg(pf.name order by pf.name) from character_performers cp join performers pf on pf.id = cp.performer_id
             where cp.character_id = e.character_id) as actors,
           (select json_agg(json_build_object('id', co.id, 'name', co.name) order by co.name, co.id)
              from schedule_event_costumes sc join costumes co on co.id = sc.costume_id where sc.event_id = e.id) as costumes,
           (select json_agg(json_build_object('key', ss.scene_key, 'label', ss.scene_label, 'sort', ss.sort) order by ss.sort, ss.scene_key)
              from schedule_event_scenes ss where ss.event_id = e.id) as scenes,
           cs.id as sheet_id
    from schedule_events e
    left join characters c on c.id = e.character_id
    left join call_sheets cs on cs.event_id = e.id
    where e.project_id = ${by.projectId}::uuid
      ${by.id === undefined ? tx`` : tx`and e.id = ${by.id}::uuid`}
      ${by.from === undefined || by.from === null ? tx`` : tx`and e.on_date >= ${by.from}::date`}
      ${by.to === undefined || by.to === null ? tx`` : tx`and e.on_date <= ${by.to}::date`}
      ${by.characterId === undefined || by.characterId === null ? tx`` : tx`and e.character_id = ${by.characterId}::uuid`}
    order by e.on_date, e.starts_at nulls first, e.kind, e.id`;
  const resolved = draft ?? (rows.some((r) => (r.scenes ?? []).length > 0)
    ? new Map((await draftScenesOf(tx, by.projectId)).scenes.map((s) => [s.key, s])) : new Map<string, DraftScene>());
  return rows.map((r) => ({
    id: r.id, projectId: r.project_id, kind: r.kind, title: r.title, date: r.on_date, startsAt: hm(r.starts_at), endsAt: hm(r.ends_at),
    place: r.place, notes: r.notes, status: r.status,
    character: r.character_id === null ? null : { id: r.character_id, name: r.character_name ?? '', actors: r.actors ?? [] },
    costumes: r.costumes ?? [],
    scenes: (r.scenes ?? []).map((s) => {
      const now = resolved.get(s.key);
      return { key: s.key, label: now?.label ?? s.label, resolved: now !== undefined };
    }),
    callSheetId: r.sheet_id,
  }));
}

/** The brief's planned shoot days and first fitting, against what is scheduled. A figure nobody entered is null, never 0. */
async function summaryOf(tx: OrgTx, projectId: string): Promise<{
  plannedShootDays: number | null; scheduledShootDays: number; plannedFirstFitting: string | null;
  firstFitting: { date: string; eventId: string; characterName: string } | null;
}> {
  const [d] = await tx<{ shoot_days: number | null; first_fitting_on: string | null }[]>`
    select shoot_days, to_char(first_fitting_on, 'YYYY-MM-DD') as first_fitting_on from project_details where project_id = ${projectId}::uuid`;
  const [n] = await tx<{ n: number }[]>`
    select count(distinct on_date)::int as n from schedule_events where project_id = ${projectId}::uuid and kind = 'shoot' and status <> 'cancelled'`;
  const [f] = await tx<{ id: string; on_date: string; name: string }[]>`
    select e.id, to_char(e.on_date, 'YYYY-MM-DD') as on_date, c.canonical_name as name
    from schedule_events e join characters c on c.id = e.character_id
    where e.project_id = ${projectId}::uuid and e.kind = 'fitting' and e.status <> 'cancelled'
    order by e.on_date, e.starts_at nulls first, e.id limit 1`;
  return {
    plannedShootDays: d?.shoot_days ?? null, scheduledShootDays: n?.n ?? 0, plannedFirstFitting: d?.first_fitting_on ?? null,
    firstFitting: f === undefined ? null : { date: f.on_date, eventId: f.id, characterName: f.name },
  };
}

/* ── parsing an event write ─────────────────────────────────────────────────── */

interface EventPlan {
  kind: EventKind;
  /** Each field: undefined = not sent (PATCH leaves it), otherwise the value to store. */
  title?: string | null; date?: string; startsAt?: string | null; endsAt?: string | null; place?: string | null; notes?: string | null;
  status?: EventStatus; characterId?: string; costumeIds?: string[]; scenes?: { key: string; label: string }[];
}

const EVENT_FIELDS = ['projectId', 'kind', 'title', 'date', 'startsAt', 'endsAt', 'place', 'notes', 'status', 'characterId', 'costumeIds', 'scenes'];

/**
 * Parse an event body against the production and (for a change) the event as it stands. Checks everything — the
 * fields, the character, each costume being that character's, each scene being a key of the current draft — before
 * anything is written.
 */
async function parseEvent(tx: OrgTx, b: Record<string, unknown>, projectId: string,
  current: EventOut | null): Promise<Parsed<EventPlan>> {
  const unknown = unknownFields(b, EVENT_FIELDS);
  if (unknown.length > 0) return refuse(400, `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}`);
  const has = (k: string): boolean => Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined;

  let kind: EventKind;
  if (current === null) {
    if (typeof b['kind'] !== 'string' || !(EVENT_KINDS as readonly string[]).includes(b['kind'])) return refuse(400, 'kind must be fitting, shoot or other');
    kind = b['kind'] as EventKind;
  } else {
    kind = current.kind;
    if (has('kind') && b['kind'] !== current.kind) return refuse(400, 'An event keeps its kind: remove it and add a new one instead.');
  }
  const plan: EventPlan = { kind };

  if (current === null || has('date')) {
    const date = dateOf(b['date']);
    if (date === null) return refuse(400, 'date must be a calendar date, YYYY-MM-DD');
    plan.date = date;
  }
  for (const k of ['startsAt', 'endsAt'] as const) {
    if (current === null || has(k)) {
      const t = clockOf(b[k]);
      if (t === undefined) return refuse(400, `${k} must be a time, HH:MM`);
      plan[k] = t;
    }
  }
  const starts = plan.startsAt !== undefined ? plan.startsAt : current?.startsAt ?? null;
  const ends = plan.endsAt !== undefined ? plan.endsAt : current?.endsAt ?? null;
  const times = timesRefusal(starts, ends);
  if (times !== null) return refuse(400, times);

  for (const [k, max] of [['title', 120], ['place', 200], ['notes', 2000]] as const) {
    if (current === null || has(k)) {
      const v = textOf(b[k], max);
      if (v === undefined) return refuse(400, `${k} must be text of at most ${max} characters`);
      plan[k] = v;
    }
  }
  const title = plan.title !== undefined ? plan.title : current?.title ?? null;
  if (kind === 'other' && title === null) return refuse(400, 'Say what the meeting is: give it a title.');

  if (has('status')) {
    if (current === null && b['status'] !== 'planned') return refuse(400, 'A new event is planned; mark it done or cancelled once it is.');
    if (typeof b['status'] !== 'string' || !(EVENT_STATUSES as readonly string[]).includes(b['status'])) return refuse(400, 'status must be planned, done or cancelled');
    plan.status = b['status'] as EventStatus;
  }

  // A fitting: one character of this production, and costumes of that character.
  if (kind !== 'fitting' && (has('characterId') || has('costumeIds'))) return refuse(400, 'Only a fitting names a character and costumes.');
  let characterId = current?.character?.id ?? null;
  if (kind === 'fitting' && (current === null || has('characterId'))) {
    const id = b['characterId'];
    if (typeof id !== 'string' || !UUID.test(id)) return refuse(400, 'A fitting is for one character: choose who.');
    const [c] = await tx<{ id: string }[]>`select id from characters where id = ${id}::uuid and project_id = ${projectId}::uuid`;
    if (c === undefined) return refuse(400, 'That character is not in this production.');
    plan.characterId = c.id;
    characterId = c.id;
  }
  const characterChanged = current !== null && plan.characterId !== undefined && plan.characterId !== current.character?.id;
  if (kind === 'fitting' && (current === null || has('costumeIds') || characterChanged)) {
    const raw = has('costumeIds') ? b['costumeIds'] : [];
    if (!Array.isArray(raw) || raw.length > MAX_COSTUMES || raw.some((x) => typeof x !== 'string' || !UUID.test(x))) {
      return refuse(400, `costumeIds must be a list of at most ${MAX_COSTUMES} costume ids`);
    }
    const ids = raw as string[];
    if (new Set(ids).size !== ids.length) return refuse(400, 'A costume is named once per fitting.');
    if (ids.length > 0) {
      const found = await tx<{ id: string }[]>`select id from costumes where id = any(${ids}::uuid[]) and character_id = ${characterId ?? ''}::uuid`;
      if (found.length !== ids.length) return refuse(400, 'Each costume must be one of this character\'s.');
    }
    plan.costumeIds = ids;
  }

  // A shoot day: scenes of the current draft, by key, in the day's order.
  if (kind !== 'shoot' && has('scenes')) return refuse(400, 'Only a shoot day names scenes.');
  if (kind === 'shoot' && (current === null || has('scenes'))) {
    const raw = has('scenes') ? b['scenes'] : [];
    if (!Array.isArray(raw) || raw.length > MAX_SCENES) return refuse(400, `scenes must be a list of at most ${MAX_SCENES} scene keys`);
    const keys: string[] = [];
    for (const x of raw) {
      const key = typeof x === 'string' ? x : typeof x === 'object' && x !== null ? (x as Record<string, unknown>)['key'] : undefined;
      if (typeof key !== 'string' || !SCENE_KEY.test(key)) return refuse(400, 'A scene is its key (p:, m: or a:), never a row id or a position.');
      keys.push(key);
    }
    if (new Set(keys).size !== keys.length) return refuse(400, 'A scene is named once per shoot day.');
    const draft = new Map((await draftScenesOf(tx, projectId)).scenes.map((s) => [s.key, s]));
    const kept = new Map((current?.scenes ?? []).map((s) => [s.key, s]));
    const scenes: { key: string; label: string }[] = [];
    for (const key of keys) {
      // A scene of the current draft, labelled as the draft labels it; or one already on this day, kept as it was picked.
      const now = draft.get(key);
      const before = kept.get(key);
      if (now !== undefined) scenes.push({ key, label: now.label });
      else if (before !== undefined) scenes.push({ key, label: before.label });
      else return refuse(400, 'That scene is not in this production\'s current draft.');
    }
    plan.scenes = scenes;
  }
  return { ok: true, value: plan };
}

async function writeChildren(tx: OrgTx, orgId: string, projectId: string, eventId: string, plan: EventPlan, characterId: string | null): Promise<void> {
  if (plan.costumeIds !== undefined && characterId !== null) {
    for (const costumeId of plan.costumeIds) {
      await tx`insert into schedule_event_costumes (org_id, project_id, event_id, character_id, costume_id)
        values (${orgId}::uuid, ${projectId}::uuid, ${eventId}::uuid, ${characterId}::uuid, ${costumeId}::uuid)`;
    }
  }
  if (plan.scenes !== undefined) {
    let sort = 0;
    for (const s of plan.scenes) {
      await tx`insert into schedule_event_scenes (org_id, project_id, event_id, scene_key, scene_label, sort)
        values (${orgId}::uuid, ${projectId}::uuid, ${eventId}::uuid, ${s.key}, ${s.label}, ${sort})`;
      sort += 1;
    }
  }
}

/* ── the call sheet, derived ────────────────────────────────────────────────── */

export interface CallSheetOut {
  production: { id: string; title: string; archived: boolean };
  day: EventOut;
  sheet: { id: string | null; notes: string | null };
  /** The day's scenes in its order, with what the breakdown says of each; `resolved` false: no longer in the draft. */
  scenes: {
    key: string; label: string; resolved: boolean; displayNumber: string | null; slug: string | null; intExt: string | null;
    timeOfDay: string | null; eighths: number | null; pageStart: number | null;
    /** A person's correction beside the script's `slug`/`intExt`/`timeOfDay`; null when none or the scene is gone. */
    headingCorrection: HeadingCorrection | null;
    timeOfDayRaw: string | null;
    timeOfDayInherited: boolean;
  }[];
  /** Characters physically in at least one of the day's scenes, by the parser's cues. */
  cast: CastRow[];
  /** Characters the day's scenes only hear (V.O.): not called to set, listed so nobody is lost. */
  voiceOnly: { characterId: string | null; name: string }[];
  sends: { batchId: string; at: string; by: string | null; rows: SendRow[] }[];
}

export interface CastRow {
  characterId: string | null;
  name: string;
  /** The day's scenes this character is in, by key. */
  sceneKeys: string[];
  actors: { id: string; name: string; hasEmail: boolean }[];
  costumes: { id: string; name: string; sceneKey: string; sceneLabel: string }[];
  /** This character's own call; null: the general call stands. */
  callTime: string | null;
  notes: string | null;
}

interface SendRow {
  characterName: string; performerName: string | null; toEmail: string | null; outcome: 'queued' | 'no_actor' | 'no_email';
  mail: { status: MailStatus['status']; label: string } | null;
}

async function shootDayOf(tx: OrgTx, eventId: string): Promise<{ event: EventOut; production: { id: string; title: string; archived: boolean } } | null> {
  if (!UUID.test(eventId)) return null;
  const [e] = await tx<{ project_id: string; kind: string }[]>`select project_id, kind from schedule_events where id = ${eventId}::uuid`;
  if (e === undefined || e.kind !== 'shoot') return null;
  const production = await productionOf(tx, e.project_id);
  if (production === null) return null;
  const [event] = await readEvents(tx, { projectId: e.project_id, id: eventId });
  return event === undefined ? null : { event, production };
}

async function deriveSheet(tx: OrgTx, eventId: string, mailConfigured: boolean): Promise<CallSheetOut | null> {
  const found = await shootDayOf(tx, eventId);
  if (found === null) return null;
  const { event, production } = found;
  const draft = new Map((await draftScenesOf(tx, production.id)).scenes.map((s) => [s.key, s]));
  const [sheet] = await tx<{ id: string; notes: string | null }[]>`select id, notes from call_sheets where event_id = ${eventId}::uuid`;

  const scenes = event.scenes.map((s) => {
    const d = draft.get(s.key);
    return {
      key: s.key, label: d?.label ?? s.label, resolved: d !== undefined, displayNumber: d?.displayNumber ?? null, slug: d?.slug ?? null,
      intExt: d?.intExt ?? null, timeOfDay: d?.timeOfDay ?? null, eighths: d?.eighths ?? null, pageStart: d?.pageStart ?? null,
      headingCorrection: d?.headingCorrection ?? null, timeOfDayRaw: d?.timeOfDayRaw ?? null, timeOfDayInherited: d?.timeOfDayInherited ?? false,
    };
  });

  // Who is in the day's scenes: the parser's cues, matched to the roster by the normalised name.
  const byCue = new Map<string, { present: boolean; keys: string[] }>();
  for (const s of event.scenes) {
    const d = draft.get(s.key);
    if (d === undefined) continue;
    for (const c of d.cast) {
      const at = byCue.get(c.cue) ?? { present: false, keys: [] };
      at.present = at.present || c.present;
      at.keys.push(s.key);
      byCue.set(c.cue, at);
    }
  }
  const roster = await tx<{ id: string; canonical_name: string; normalized: string }[]>`
    select id, canonical_name, normalized from characters where project_id = ${production.id}::uuid`;
  const byNormal = new Map(roster.map((r) => [r.normalized.toUpperCase(), r]));
  const ids = [...byCue.keys()].map((cue) => byNormal.get(cue)?.id).filter((x): x is string => x !== undefined);
  const actors = ids.length === 0 ? [] : await tx<{ character_id: string; id: string; name: string; email: string | null }[]>`
    select cp.character_id, pf.id, pf.name, pf.email from character_performers cp join performers pf on pf.id = cp.performer_id
    where cp.character_id = any(${ids}::uuid[]) order by pf.name, pf.id`;
  const dayKeys = event.scenes.map((s) => s.key);
  const costumes = ids.length === 0 || dayKeys.length === 0 ? [] : await tx<{ id: string; character_id: string; name: string; scene_key: string }[]>`
    select id, character_id, name, scene_key from costumes
    where project_id = ${production.id}::uuid and character_id = any(${ids}::uuid[]) and scene_key = any(${dayKeys}::text[])
    order by name, id`;
  const calls = sheet === undefined ? [] : await tx<{ character_id: string; call_time: string | null; notes: string | null }[]>`
    select character_id, call_time::text as call_time, notes from call_sheet_calls where sheet_id = ${sheet.id}::uuid`;
  const callOf = new Map(calls.map((c) => [c.character_id, c]));
  const labelOf = new Map(scenes.map((s) => [s.key, s.label]));

  const cast: CastRow[] = [];
  const voiceOnly: { characterId: string | null; name: string }[] = [];
  for (const [cue, at] of byCue) {
    const row = byNormal.get(cue);
    if (!at.present) { voiceOnly.push({ characterId: row?.id ?? null, name: row?.canonical_name ?? cue }); continue; }
    const id = row?.id ?? null;
    const call = id === null ? undefined : callOf.get(id);
    cast.push({
      characterId: id, name: row?.canonical_name ?? cue, sceneKeys: [...new Set(at.keys)],
      actors: actors.filter((a) => a.character_id === id).map((a) => ({ id: a.id, name: a.name, hasEmail: a.email !== null && EMAIL.test(a.email) })),
      costumes: costumes.filter((c) => c.character_id === id).map((c) => ({ id: c.id, name: c.name, sceneKey: c.scene_key, sceneLabel: labelOf.get(c.scene_key) ?? c.scene_key })),
      callTime: hm(call?.call_time ?? null), notes: call?.notes ?? null,
    });
  }
  cast.sort((a, b) => b.sceneKeys.length - a.sceneKeys.length || a.name.localeCompare(b.name));
  voiceOnly.sort((a, b) => a.name.localeCompare(b.name));

  const sendRows = sheet === undefined ? [] : await tx<{
    batch_id: string; sent_at: Date; by: string | null; character_name: string; performer_name: string | null; to_email: string | null;
    outcome: SendRow['outcome']; status: MailStatus['status'] | null; last_error: string | null;
  }[]>`
    select s.batch_id, s.sent_at, coalesce(u.display_name, u.email) as by, s.character_name, s.performer_name, s.to_email, s.outcome,
           m.status, m.last_error
    from call_sheet_sends s left join users u on u.id = s.sent_by left join mail_outbox m on m.id = s.mail_id
    where s.sheet_id = ${sheet.id}::uuid order by s.sent_at desc, s.character_name, s.performer_name nulls first`;
  const sends: CallSheetOut['sends'] = [];
  for (const r of sendRows) {
    let batch = sends.find((x) => x.batchId === r.batch_id);
    if (batch === undefined) {
      batch = { batchId: r.batch_id, at: new Date(r.sent_at).toISOString(), by: r.by, rows: [] };
      sends.push(batch);
    }
    batch.rows.push({
      characterName: r.character_name, performerName: r.performer_name, toEmail: r.to_email, outcome: r.outcome,
      mail: r.status === null ? null : { status: r.status, label: mailLabel(r.status, r.last_error, mailConfigured) },
    });
  }
  return { production, day: event, sheet: { id: sheet?.id ?? null, notes: sheet?.notes ?? null }, scenes, cast, voiceOnly, sends };
}

/** The sheet row for a shoot day, made the first time anything is added to it. */
async function ensureSheet(tx: OrgTx, orgId: string, userId: string, projectId: string, eventId: string): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    insert into call_sheets (org_id, project_id, event_id, created_by) values (${orgId}::uuid, ${projectId}::uuid, ${eventId}::uuid, ${userId}::uuid)
    on conflict (event_id) do update set updated_at = call_sheets.updated_at
    returning id`;
  if (row === undefined) throw new Error('impossible: an upsert with returning gave no row');
  return row.id;
}

/** A second press of "Send to cast" within this many seconds is refused rather than mailing every actor twice. */
export const RESEND_SECONDS = 30;

const longDate = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/* ── routes ─────────────────────────────────────────────────────────────────── */

export function registerSchedules(app: FastifyInstance, orgRoute: OrgRouteWrapper, mailConfigured: boolean): void {
  app.get('/v1/schedule', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as Record<string, unknown>;
    const production = await productionOf(tx, q['projectId']);
    if (production === null) return reply.code(404).send({ error: 'production not found' });
    const from = q['from'] === undefined ? null : dateOf(q['from']);
    const to = q['to'] === undefined ? null : dateOf(q['to']);
    if ((q['from'] !== undefined && from === null) || (q['to'] !== undefined && to === null)) return reply.code(400).send({ error: 'from and to are dates, YYYY-MM-DD' });
    // A backwards range is a mistake, not an empty calendar: an empty answer would read as "nothing is scheduled".
    if (from !== null && to !== null && from > to) return reply.code(400).send({ error: 'from comes on or before to' });
    const characterId = typeof q['characterId'] === 'string' && UUID.test(q['characterId']) ? q['characterId'] : null;
    if (q['characterId'] !== undefined && characterId === null) return reply.code(400).send({ error: 'characterId must be an id' });
    const events = await readEvents(tx, { projectId: production.id, from, to, characterId });
    return { production, events, summary: await summaryOf(tx, production.id) };
  }));

  app.get('/v1/schedule/summary', orgRoute(async ({ tx, request, reply }) => {
    const production = await productionOf(tx, (request.query as Record<string, unknown>)['projectId']);
    if (production === null) return reply.code(404).send({ error: 'production not found' });
    return summaryOf(tx, production.id);
  }));

  app.get('/v1/schedule/options', orgRoute(async ({ tx, request, reply }) => {
    const production = await productionOf(tx, (request.query as Record<string, unknown>)['projectId']);
    if (production === null) return reply.code(404).send({ error: 'production not found' });
    const characters = await tx<{ id: string; name: string; actors: string[] | null; costumes: { id: string; name: string; sceneKey: string | null }[] | null }[]>`
      select c.id, c.canonical_name as name,
             (select array_agg(pf.name order by pf.name) from character_performers cp join performers pf on pf.id = cp.performer_id where cp.character_id = c.id) as actors,
             (select json_agg(json_build_object('id', co.id, 'name', co.name, 'sceneKey', co.scene_key) order by co.name, co.id)
                from costumes co where co.character_id = c.id) as costumes
      from characters c where c.project_id = ${production.id}::uuid
      order by c.scene_count desc, c.canonical_name, c.id`;
    const draft = await draftScenesOf(tx, production.id);
    return {
      production,
      characters: characters.map((c) => ({ id: c.id, name: c.name, actors: c.actors ?? [], costumes: c.costumes ?? [] })),
      script: draft.script, scenes: draft.scenes.map((s) => ({ key: s.key, label: s.label })), unkeyed: draft.unkeyed,
    };
  }));

  app.post('/v1/schedule/events', orgRoute(async ({ tx, membership, request, reply }) => {
    const b = (request.body ?? {}) as Record<string, unknown>;
    const production = await productionOf(tx, b['projectId']);
    if (production === null) return reply.code(404).send({ error: 'production not found' });
    if (production.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const parsed = await parseEvent(tx, b, production.id, null);
    if (!parsed.ok) return reply.code(parsed.status).send({ error: parsed.error });
    const p = parsed.value;
    const [row] = await tx<{ id: string }[]>`
      insert into schedule_events (org_id, project_id, kind, title, on_date, starts_at, ends_at, place, character_id, notes, created_by)
      values (${membership.orgId}::uuid, ${production.id}::uuid, ${p.kind}, ${p.title ?? null}, ${p.date ?? ''}::date, ${p.startsAt ?? null}::time,
              ${p.endsAt ?? null}::time, ${p.place ?? null}, ${p.characterId ?? null}, ${p.notes ?? null}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: an insert with returning gave no row');
    const id = row.id;
    await writeChildren(tx, membership.orgId, production.id, id, p, p.characterId ?? null);
    const [event] = await readEvents(tx, { projectId: production.id, id });
    return reply.code(201).send(event);
  }));

  app.patch('/v1/schedule/events/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'event not found' });
    const [e] = await tx<{ project_id: string }[]>`select project_id from schedule_events where id = ${id}::uuid`;
    if (e === undefined) return reply.code(404).send({ error: 'event not found' });
    const production = await productionOf(tx, e.project_id);
    if (production === null) return reply.code(404).send({ error: 'event not found' });
    if (production.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const [current] = await readEvents(tx, { projectId: production.id, id });
    if (current === undefined) return reply.code(404).send({ error: 'event not found' });
    const b = (request.body ?? {}) as Record<string, unknown>;
    if (b['projectId'] !== undefined && b['projectId'] !== production.id) return reply.code(400).send({ error: 'An event stays in its production.' });
    const parsed = await parseEvent(tx, b, production.id, current);
    if (!parsed.ok) return reply.code(parsed.status).send({ error: parsed.error });
    const p = parsed.value;
    // Costumes are their character's: clear them before the character changes, so no key ever points across.
    if (p.costumeIds !== undefined) await tx`delete from schedule_event_costumes where event_id = ${id}::uuid`;
    if (p.scenes !== undefined) await tx`delete from schedule_event_scenes where event_id = ${id}::uuid`;
    await tx`
      update schedule_events set
        title = ${p.title === undefined ? current.title : p.title},
        on_date = ${p.date ?? current.date}::date,
        starts_at = ${p.startsAt === undefined ? current.startsAt : p.startsAt}::time,
        ends_at = ${p.endsAt === undefined ? current.endsAt : p.endsAt}::time,
        place = ${p.place === undefined ? current.place : p.place},
        notes = ${p.notes === undefined ? current.notes : p.notes},
        status = ${p.status ?? current.status},
        character_id = ${p.characterId ?? current.character?.id ?? null},
        updated_at = now()
      where id = ${id}::uuid`;
    await writeChildren(tx, membership.orgId, production.id, id, p, p.characterId ?? current.character?.id ?? null);
    const [event] = await readEvents(tx, { projectId: production.id, id });
    return event;
  }));

  app.delete('/v1/schedule/events/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'event not found' });
    const [e] = await tx<{ project_id: string }[]>`select project_id from schedule_events where id = ${id}::uuid`;
    if (e === undefined) return reply.code(404).send({ error: 'event not found' });
    const production = await productionOf(tx, e.project_id);
    if (production === null) return reply.code(404).send({ error: 'event not found' });
    if (production.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    await tx`delete from schedule_events where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  /* ── call sheets ── */

  app.get('/v1/call-sheets', orgRoute(async ({ tx, request, reply }) => {
    const production = await productionOf(tx, (request.query as Record<string, unknown>)['projectId']);
    if (production === null) return reply.code(404).send({ error: 'production not found' });
    const draft = new Map((await draftScenesOf(tx, production.id)).scenes.map((s) => [s.key, s]));
    const days = (await readEvents(tx, { projectId: production.id }, draft)).filter((e) => e.kind === 'shoot');
    const sent = await tx<{ event_id: string; at: Date; queued: number; unsent: number }[]>`
      select cs.event_id, max(s.sent_at) as at,
             count(*) filter (where s.outcome = 'queued')::int as queued, count(*) filter (where s.outcome <> 'queued')::int as unsent
      from call_sheets cs join call_sheet_sends s on s.sheet_id = cs.id
      where cs.project_id = ${production.id}::uuid
        and s.batch_id = (select s2.batch_id from call_sheet_sends s2 where s2.sheet_id = cs.id order by s2.sent_at desc, s2.id desc limit 1)
      group by cs.event_id`;
    const sentOf = new Map(sent.map((s) => [s.event_id, s]));
    return {
      production,
      sheets: days.map((d) => {
        // The cast count is the parser's, from the scenes the draft still has; unknown when no scene resolves.
        const cues = new Set<string>();
        let resolved = 0;
        for (const s of d.scenes) {
          const sc = draft.get(s.key);
          if (sc === undefined) continue;
          resolved += 1;
          for (const c of sc.cast) if (c.present) cues.add(c.cue);
        }
        const last = sentOf.get(d.id);
        return {
          day: d, scenes: d.scenes.length, unresolved: d.scenes.length - resolved, cast: resolved === 0 ? null : cues.size,
          lastSent: last === undefined ? null : { at: new Date(last.at).toISOString(), queued: last.queued, unsent: last.unsent },
        };
      }),
    };
  }));

  app.get('/v1/call-sheets/:eventId', orgRoute(async ({ tx, request, reply }) => {
    const sheet = await deriveSheet(tx, (request.params as { eventId: string }).eventId, mailConfigured);
    if (sheet === null) return reply.code(404).send({ error: 'call sheet not found' });
    return sheet;
  }));

  app.put('/v1/call-sheets/:eventId', orgRoute(async ({ tx, membership, request, reply }) => {
    const eventId = (request.params as { eventId: string }).eventId;
    const found = await shootDayOf(tx, eventId);
    if (found === null) return reply.code(404).send({ error: 'call sheet not found' });
    if (found.production.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const unknown = unknownFields(b, ['notes', 'calls']);
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}` });
    let notes: string | null | undefined;
    if (b['notes'] !== undefined) {
      notes = textOf(b['notes'], 4000);
      if (notes === undefined) return reply.code(400).send({ error: 'notes must be text of at most 4000 characters' });
    }
    let calls: { characterId: string; callTime: string | null; notes: string | null }[] | undefined;
    if (b['calls'] !== undefined) {
      if (!Array.isArray(b['calls']) || b['calls'].length > MAX_CALLS) return reply.code(400).send({ error: 'calls must be a list' });
      calls = [];
      for (const x of b['calls'] as unknown[]) {
        const r = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
        const characterId = r['characterId'];
        const callTime = clockOf(r['callTime']);
        const n = textOf(r['notes'], 500);
        if (typeof characterId !== 'string' || !UUID.test(characterId) || callTime === undefined || n === undefined) {
          return reply.code(400).send({ error: 'Each call is a character, a time (HH:MM) or none, and a note of at most 500 characters or none.' });
        }
        calls.push({ characterId, callTime, notes: n });
      }
      if (new Set(calls.map((c) => c.characterId)).size !== calls.length) return reply.code(400).send({ error: 'A character is called once per sheet.' });
      // Only the day's own cast is called.
      const sheet = await deriveSheet(tx, eventId, mailConfigured);
      const onSheet = new Set((sheet?.cast ?? []).map((c) => c.characterId).filter((x): x is string => x !== null));
      if (calls.some((c) => !onSheet.has(c.characterId))) return reply.code(400).send({ error: 'Each call must be for a character in the day\'s scenes.' });
    }
    // Everything checked; now write.
    const sheetId = await ensureSheet(tx, membership.orgId, membership.userId, found.production.id, eventId);
    if (notes !== undefined) await tx`update call_sheets set notes = ${notes}, updated_at = now() where id = ${sheetId}::uuid`;
    if (calls !== undefined) {
      await tx`delete from call_sheet_calls where sheet_id = ${sheetId}::uuid`;
      for (const c of calls) {
        if (c.callTime === null && c.notes === null) continue; // A call that says nothing is no row.
        await tx`insert into call_sheet_calls (org_id, project_id, sheet_id, character_id, call_time, notes)
          values (${membership.orgId}::uuid, ${found.production.id}::uuid, ${sheetId}::uuid, ${c.characterId}::uuid, ${c.callTime}::time, ${c.notes})`;
      }
      await tx`update call_sheets set updated_at = now() where id = ${sheetId}::uuid`;
    }
    return deriveSheet(tx, eventId, mailConfigured);
  }));

  app.post('/v1/call-sheets/:eventId/send', orgRoute(async ({ tx, membership, request, reply }) => {
    const eventId = (request.params as { eventId: string }).eventId;
    const sheet = await deriveSheet(tx, eventId, mailConfigured);
    if (sheet === null) return reply.code(404).send({ error: 'call sheet not found' });
    if (sheet.production.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    if (sheet.day.status === 'cancelled') return reply.code(409).send({ error: 'This shoot day is cancelled: there is no call to send.' });
    if (sheet.cast.length === 0) return reply.code(409).send({ error: 'Nobody is called: the day has no scenes the current draft has, or nobody is in them.' });
    const ids = sheet.cast.map((c) => c.characterId).filter((x): x is string => x !== null);
    const performers = ids.length === 0 ? [] : await tx<{ character_id: string; id: string; name: string; email: string | null }[]>`
      select cp.character_id, pf.id, pf.name, pf.email from character_performers cp join performers pf on pf.id = cp.performer_id
      where cp.character_id = any(${ids}::uuid[]) order by pf.name, pf.id`;
    const sheetId = await ensureSheet(tx, membership.orgId, membership.userId, sheet.production.id, eventId);
    /* A double click, or the sheet open in two tabs, sent two batches: every actor mailed twice. The sheet's row is
       locked here (the upsert above already holds it; this says so), so a second send waits for the first to commit,
       then sees its rows and is refused. */
    await tx`select id from call_sheets where id = ${sheetId}::uuid for update`;
    const [recent] = await tx<{ n: number }[]>`
      select count(*)::int as n from call_sheet_sends where sheet_id = ${sheetId}::uuid and sent_at > now() - ${RESEND_SECONDS}::int * interval '1 second'`;
    if ((recent?.n ?? 0) > 0) {
      return reply.code(409).send({ error: `This call sheet was sent less than ${RESEND_SECONDS} seconds ago — see below who it reached before sending it again.` });
    }
    const batchId = randomUUID();
    const general = sheet.day.startsAt;
    let queued = 0;
    let unsent = 0;
    for (const c of sheet.cast) {
      const theirs = performers.filter((p) => p.character_id === c.characterId);
      const record = async (performer: { id: string; name: string } | null, toEmail: string | null, outcome: SendRow['outcome'], mailId: string | null) => {
        await tx`insert into call_sheet_sends (org_id, project_id, sheet_id, batch_id, character_id, character_name, performer_id, performer_name, to_email, outcome, mail_id, sent_by)
          values (${membership.orgId}::uuid, ${sheet.production.id}::uuid, ${sheetId}::uuid, ${batchId}::uuid, ${c.characterId}, ${c.name.slice(0, 200)},
                  ${performer?.id ?? null}, ${performer === null ? null : performer.name.slice(0, 200)}, ${toEmail}, ${outcome}, ${mailId},
                  ${membership.userId}::uuid)`;
      };
      if (theirs.length === 0) { await record(null, null, 'no_actor', null); unsent += 1; continue; }
      for (const p of theirs) {
        const email = p.email !== null && EMAIL.test(p.email.trim()) ? p.email.trim() : null;
        if (email === null) { await record(p, null, 'no_email', null); unsent += 1; continue; }
        const call = c.callTime ?? general;
        const scenes = sheet.scenes.filter((s) => c.sceneKeys.includes(s.key)).map((s) => s.label);
        const paragraphs = [
          `Hello ${p.name},`,
          `Your call for ${sheet.production.title}, playing ${c.name}: ${longDate(sheet.day.date)}${call === null ? ' — the call time is not set yet' : `, at ${call}`}.`,
          sheet.day.place === null ? 'The place is not set yet.' : `Where: ${sheet.day.place}.`,
          `Your scenes: ${scenes.join('; ')}.`,
          c.costumes.length === 0 ? 'Wardrobe will confirm your costume.' : `Costume: ${c.costumes.map((x) => `${x.name} (${x.sceneLabel})`).join('; ')}.`,
          ...(c.notes === null ? [] : [`For you: ${c.notes}`]),
          ...(sheet.sheet.notes === null ? [] : [`For everyone: ${sheet.sheet.notes}`]),
        ];
        const mailId = await enqueueMail(tx, membership, {
          to: email, kind: 'notify',
          ...layout({ subject: `Call sheet — ${sheet.production.title} — ${longDate(sheet.day.date)}`, heading: `Your call: ${longDate(sheet.day.date)}`, paragraphs }),
        });
        await record(p, email, 'queued', mailId);
        queued += 1;
      }
    }
    return reply.code(201).send({ batchId, queued, unsent, sheet: await deriveSheet(tx, eventId, mailConfigured) });
  }));
}
