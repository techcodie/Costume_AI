/**
 * MEASUREMENTS THAT REACH THE WORKSHOP (Update 5, Prompt 14f; migration 0131).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * A workshop cuts from what it was sent, so what it was sent is kept: a
 * snapshot of one character's numbers, taken when a request naming that
 * character is created and again each time somebody presses "Send the update"
 * — never silently. `tailor_request_measurements` refuses every UPDATE
 * (`tailor_request_measurements_append_only`); a correction is a new row whose
 * `supersedes_id` names the one it replaces.
 *
 * Snapshots are grouped by that chain, never by character id: when a
 * character is removed the foreign key empties `character_id` on every row of
 * its chain, and the chain is still the same set of cards a workshop received.
 *
 * `numbers` holds every number 14b keeps, in centimetres (weight in kg), with
 * null for one not measured, and the three sizes and the notes as written —
 * the whole card as sent, so the desk never mixes what was sent with what is
 * true now.
 */
import type { OrgTx } from '../org-context.js';
import {
  MEASUREMENT_NUMERIC_FIELDS, NUMERIC_COLUMN, toDay, toNumber, type MeasurementNumericField,
} from './measurement-columns.js';

export const SNAPSHOT_TEXT_FIELDS = ['shirtSize', 'trouserSize', 'shoeSize', 'notes'] as const;
type SnapshotTextField = (typeof SNAPSHOT_TEXT_FIELDS)[number];
export type SnapshotField = MeasurementNumericField | SnapshotTextField;

const TEXT_COLUMN: Record<SnapshotTextField, string> = {
  shirtSize: 'shirt_size', trouserSize: 'trouser_size', shoeSize: 'shoe_size', notes: 'notes',
};

/** How each field is named in a sentence: "chest 102 → 104 cm". */
export const SNAPSHOT_LABEL: Record<SnapshotField | 'build', string> = {
  heightCm: 'height', weightKg: 'weight', chestCm: 'chest', waistCm: 'waist', hipsCm: 'hips',
  shoulderWidthCm: 'shoulder width', sleeveLengthCm: 'sleeve length', inseamCm: 'inseam', neckCm: 'neck',
  armLengthCm: 'arm length', thighCm: 'thigh', headCm: 'head', upperBustCm: 'upper bust',
  underBustCm: 'under bust', bicepCm: 'bicep', wristCm: 'wrist', kneeCm: 'knee', calfCm: 'calf',
  ankleCm: 'ankle', backLengthCm: 'back length', outseamCm: 'outseam',
  bodyLengthCm: 'full body length', napeToWaistCm: 'nape to waist', frontWaistLengthCm: 'front waist length', armholeCm: 'armhole',
  elbowCm: 'elbow', lowerThighCm: 'lower thigh', crotchDepthCm: 'crotch depth', trouserLengthCm: 'full trouser length',
  shoulderToAnkleCm: 'high point shoulder to ankle', highWaistCm: 'high waist round', lowWaistCm: 'low waist round', neckDepthCm: 'neck depth', halfCrotchCm: 'half crotch length',
  shirtSize: 'shirt size', trouserSize: 'trouser size', shoeSize: 'shoe size', notes: 'notes', build: 'build',
};

export type SnapshotNumbers = Record<SnapshotField, number | string | null>;

/** A character's card as it stands: what a snapshot would capture now. */
export interface CardBody {
  characterName: string;
  numbers: SnapshotNumbers;
  build: string | null;
  measuredOn: string | null;
  measuredBy: string | null;
}

export interface Snapshot extends CardBody {
  id: string;
  characterId: string | null;
  supersedesId: string | null;
  capturedAt: string;
  capturedBy: string;
}

export interface Change {
  field: SnapshotField | 'build';
  label: string;
  from: number | string | null;
  to: number | string | null;
  text: string;
}

export interface SnapshotChain {
  /** The newest snapshot's id: the chain's identity. */
  key: string;
  characterId: string | null;
  characterName: string;
  /** The character was removed from the production after this was sent. */
  removed: boolean;
  newest: Snapshot;
  /** Older cards in this chain, newest first. */
  previous: Snapshot[];
}

export interface TeamChain extends SnapshotChain {
  /** The character's card now; null once the character is removed. */
  current: CardBody | null;
  /** Every field that differs between the newest snapshot and now. */
  changes: Change[];
}

const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : String(v));

/** The character's card now, or null when no such character is readable. */
export async function readCard(tx: OrgTx, characterId: string): Promise<CardBody | null> {
  const numeric = MEASUREMENT_NUMERIC_FIELDS.map((f) => `m.${NUMERIC_COLUMN[f]}`);
  const text = SNAPSHOT_TEXT_FIELDS.map((f) => `m.${TEXT_COLUMN[f]}`);
  /* The build the figure is drawn on (D48): the one chosen for the character,
     else the recorded gender's, else none — what the team saw when it sent. */
  const [row] = await tx.unsafe<Record<string, string | Date | null>[]>(
    `select c.canonical_name, ${[...numeric, ...text].join(', ')},
            coalesce(m.build, case p.gender when 'male' then 'man' when 'female' then 'woman' end) as build,
            m.measured_on, m.measured_by
     from characters c
     left join character_measurements m on m.character_id = c.id
     left join character_profiles p on p.character_id = c.id
     where c.id = $1::uuid`, [characterId]);
  if (row === undefined) return null;
  const numbers = {} as SnapshotNumbers;
  for (const f of MEASUREMENT_NUMERIC_FIELDS) numbers[f] = toNumber(row[NUMERIC_COLUMN[f]] as string | null);
  for (const f of SNAPSHOT_TEXT_FIELDS) {
    const v = row[TEXT_COLUMN[f]];
    numbers[f] = typeof v === 'string' && v.trim() !== '' ? v : null;
  }
  return {
    characterName: String(row['canonical_name']),
    numbers,
    build: (row['build'] as string | null) ?? null,
    measuredOn: toDay(row['measured_on'] as Date | string | null),
    measuredBy: (row['measured_by'] as string | null) ?? null,
  };
}

/** Takes a snapshot of the character's card now. */
export async function capture(tx: OrgTx, input: {
  orgId: string; requestId: string; characterId: string; capturedBy: string; supersedesId: string | null;
}): Promise<string> {
  const card = await readCard(tx, input.characterId);
  if (card === null) throw new Error(`impossible: character ${input.characterId} was named and cannot be read`);
  const [row] = await tx<{ id: string }[]>`
    insert into tailor_request_measurements (org_id, request_id, character_id, character_name, numbers, build,
      measured_on, measured_by, supersedes_id, captured_by)
    values (${input.orgId}::uuid, ${input.requestId}::uuid, ${input.characterId}::uuid, ${card.characterName.slice(0, 200)},
      ${tx.json(card.numbers as never)}, ${card.build}, ${card.measuredOn}, ${card.measuredBy},
      ${input.supersedesId}::uuid, ${input.capturedBy}::uuid)
    returning id`;
  if (row === undefined) throw new Error('impossible: the snapshot insert returned no row');
  return row.id;
}

const numberText = (v: number): string => String(Number(v.toFixed(1)));

function valueText(field: SnapshotField | 'build', v: number | string | null): string {
  if (v === null) return field === 'build' ? 'not chosen' : typeof field === 'string' && (SNAPSHOT_TEXT_FIELDS as readonly string[]).includes(field) ? 'not recorded' : 'not measured';
  return typeof v === 'number' ? numberText(v) : v;
}

/**
 * EVERY FIELD THAT DIFFERS, in the card's own order — never a selection. A
 * detector that compared only the chest would send a workshop a card that says
 * nothing changed while the waist had moved.
 */
export function diffCards(sent: Pick<CardBody, 'numbers' | 'build'>, now: Pick<CardBody, 'numbers' | 'build'>): Change[] {
  const out: Change[] = [];
  for (const field of MEASUREMENT_NUMERIC_FIELDS) {
    const a = typeof sent.numbers[field] === 'number' ? sent.numbers[field] as number : null;
    const b = typeof now.numbers[field] === 'number' ? now.numbers[field] as number : null;
    if (a === b || (a !== null && b !== null && Math.abs(a - b) < 0.05)) continue;
    const unit = field === 'weightKg' ? 'kg' : 'cm';
    const label = SNAPSHOT_LABEL[field];
    const text = a !== null && b !== null
      ? `${label} ${numberText(a)} → ${numberText(b)} ${unit}`
      : a === null ? `${label} not measured → ${numberText(b ?? 0)} ${unit}` : `${label} ${numberText(a)} ${unit} → not measured`;
    out.push({ field, label, from: a, to: b, text });
  }
  for (const field of SNAPSHOT_TEXT_FIELDS) {
    const a = sent.numbers[field] ?? null;
    const b = now.numbers[field] ?? null;
    if (a === b) continue;
    const label = SNAPSHOT_LABEL[field];
    out.push({
      field, label, from: a, to: b,
      text: field === 'notes' ? 'notes changed' : `${label} ${valueText(field, a)} → ${valueText(field, b)}`,
    });
  }
  if ((sent.build ?? null) !== (now.build ?? null)) {
    out.push({
      field: 'build', label: 'build', from: sent.build, to: now.build,
      text: `build ${valueText('build', sent.build)} → ${valueText('build', now.build)}`,
    });
  }
  return out;
}

/** "chest 102 → 104 cm, waist 86 → 88 cm". */
export function changeLine(changes: readonly Change[]): string {
  return changes.map((c) => c.text).join(', ');
}

interface SnapshotRow {
  id: string; character_id: string | null; character_name: string; numbers: SnapshotNumbers;
  build: string | null; measured_on: Date | string | null; measured_by: string | null;
  supersedes_id: string | null; captured_at: Date | string; captured_display: string | null; captured_email: string | null;
}

/** Every snapshot of a request, as chains: newest card first, then what it replaced. */
export async function readChains(tx: OrgTx, requestId: string): Promise<SnapshotChain[]> {
  const rows = await tx<SnapshotRow[]>`
    select s.id, s.character_id, s.character_name, s.numbers, s.build, s.measured_on, s.measured_by,
           s.supersedes_id, s.captured_at, u.display_name as captured_display, u.email as captured_email
    from tailor_request_measurements s left join users u on u.id = s.captured_by
    where s.request_id = ${requestId}::uuid
    order by s.captured_at, s.id`;
  const toSnapshot = (r: SnapshotRow): Snapshot => ({
    id: r.id, characterId: r.character_id, characterName: r.character_name, numbers: r.numbers,
    build: r.build, measuredOn: toDay(r.measured_on), measuredBy: r.measured_by,
    supersedesId: r.supersedes_id, capturedAt: iso(r.captured_at),
    capturedBy: r.captured_display !== null && r.captured_display.trim() !== ''
      ? r.captured_display.trim() : (r.captured_email?.split('@')[0] ?? 'a member'),
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const superseded = new Set(rows.map((r) => r.supersedes_id).filter((x): x is string => x !== null));
  const chains: SnapshotChain[] = [];
  for (const r of rows) {
    if (superseded.has(r.id)) continue;
    const previous: Snapshot[] = [];
    let at = r.supersedes_id === null ? undefined : byId.get(r.supersedes_id);
    while (at !== undefined) {
      previous.push(toSnapshot(at));
      at = at.supersedes_id === null ? undefined : byId.get(at.supersedes_id);
    }
    chains.push({
      key: r.id, characterId: r.character_id, characterName: r.character_name,
      removed: r.character_id === null, newest: toSnapshot(r), previous,
    });
  }
  /* In the order the characters were first sent, by the chain's oldest card. */
  const first = (c: SnapshotChain): string => (c.previous[c.previous.length - 1] ?? c.newest).capturedAt;
  return chains.sort((a, b) => first(a).localeCompare(first(b)) || a.key.localeCompare(b.key));
}

/** The team's view: each chain with the card as it stands now and what differs. */
export async function readTeamChains(tx: OrgTx, requestId: string): Promise<TeamChain[]> {
  const chains = await readChains(tx, requestId);
  const out: TeamChain[] = [];
  for (const chain of chains) {
    const current = chain.characterId === null ? null : await readCard(tx, chain.characterId);
    out.push({ ...chain, current, changes: current === null ? [] : diffCards(chain.newest, current) });
  }
  return out;
}

/** The characters a request's items name, in item order, each once. */
export async function namedCharacters(tx: OrgTx, requestId: string): Promise<string[]> {
  const rows = await tx<{ character_id: string }[]>`
    select character_id from tailor_request_items
    where request_id = ${requestId}::uuid and character_id is not null
    order by sort_order, id`;
  return [...new Set(rows.map((r) => r.character_id))];
}
