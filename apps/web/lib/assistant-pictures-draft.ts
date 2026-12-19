/**
 * A NOTE'S PICTURES WHILE AN ADMIN EDITS THEM (0235; components/cms/assistant/PicturesEditor.tsx draws them).
 *
 * The draft is the list as it will be saved: each picture found by its sha256 — the address of its own bytes,
 * which typing a caption never changes — and kept in the admin's order. Nothing here talks to the server, and the
 * database checks every rule again on Save; these say the same thing sooner, in the same words.
 *
 * No React here. unit/assistant-pictures-draft.test.ts holds these.
 */
import { ASSISTANT_NOTE_PICTURES, type AssistantItemPicture, type AssistantPictureInput } from './assistant-contract';

export interface DraftPicture {
  sha256: string;
  /** As typed: tidied only when it is compared or sent. */
  caption: string;
  /** On the register of reference-only pictures (0227) since it was put on the note: not shown in the chat. */
  withheld: boolean;
}

export const NOTE_FULL = 'A note takes four pictures at most.';
export const ALREADY_ON = 'That picture is already on this note.';
export const WITHHELD_LINE = 'Not shown in the chat: this picture has been on a mood board or in the Image workspace, so it is for reference only.';
export const REMOVE_WITHHELD = 'Remove the pictures that are not shown before saving: a reference-only picture cannot be put on a note again.';

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The GET's and the PUT's answer, read through a guard as every shape from the API is. */
export function isItemPictureList(x: unknown): x is AssistantItemPicture[] {
  return Array.isArray(x) && x.every((p) => isRecord(p) && typeof p['sha256'] === 'string' && /^[0-9a-f]{64}$/.test(p['sha256'])
    && typeof p['position'] === 'number' && Number.isInteger(p['position']) && (p['caption'] === null || typeof p['caption'] === 'string')
    && typeof p['withheld'] === 'boolean');
}

/** The list the server sent, as a draft, in the order the server numbered it. */
export function draftOf(list: readonly AssistantItemPicture[]): DraftPicture[] {
  return [...list]
    .sort((a, b) => a.position - b.position)
    .map((p) => ({ sha256: p.sha256, caption: p.caption ?? '', withheld: p.withheld }));
}

/** The database's tidy (0235): runs of spaces as one, none at either end, and an empty caption is none. */
export function tidyCaption(caption: string): string | null {
  const t = caption.replace(/[ \t\n\r\f\v]+/g, ' ').trim();
  return t === '' ? null : t;
}

/** What Save sends: the pictures in this order, each with its caption tidied. */
export function inputOf(rows: readonly DraftPicture[]): AssistantPictureInput[] {
  return rows.map((r) => ({ sha256: r.sha256, caption: tidyCaption(r.caption) }));
}

/** True when Save would change nothing: the same pictures, in the same order, with the same captions. */
export function sameDraft(a: readonly DraftPicture[], b: readonly DraftPicture[]): boolean {
  const x = inputOf(a);
  const y = inputOf(b);
  return x.length === y.length && x.every((p, i) => p.sha256 === y[i]?.sha256 && p.caption === y[i]?.caption);
}

/** A picture just uploaded, at the end of the list; or why it cannot go on. */
export function withAdded(rows: readonly DraftPicture[], sha256: string): { rows: DraftPicture[]; problem: string | null } {
  if (rows.some((r) => r.sha256 === sha256)) return { rows: [...rows], problem: ALREADY_ON };
  if (rows.length >= ASSISTANT_NOTE_PICTURES) return { rows: [...rows], problem: NOTE_FULL };
  return { rows: [...rows, { sha256, caption: '', withheld: false }], problem: null };
}

/** The picture `sha256` one place earlier (-1) or later (1); unchanged at either end, or when it is not there. */
export function moved(rows: readonly DraftPicture[], sha256: string, by: -1 | 1): DraftPicture[] {
  const at = rows.findIndex((r) => r.sha256 === sha256);
  const to = at + by;
  const out = [...rows];
  const here = out[at];
  const there = out[to];
  if (at < 0 || here === undefined || there === undefined) return out;
  out[at] = there;
  out[to] = here;
  return out;
}

export function withoutPicture(rows: readonly DraftPicture[], sha256: string): DraftPicture[] {
  return rows.filter((r) => r.sha256 !== sha256);
}

export function withCaption(rows: readonly DraftPicture[], sha256: string, caption: string): DraftPicture[] {
  return rows.map((r) => (r.sha256 === sha256 ? { ...r, caption } : r));
}

/** Why Save cannot go ahead yet, or null. */
export function saveBlock(rows: readonly DraftPicture[]): string | null {
  return rows.some((r) => r.withheld) ? REMOVE_WITHHELD : null;
}

/**
 * The draft, with the pictures the note holds that the server now says are withheld flagged (after a save it refused:
 * one was marked for reference only while the editor was open). Matched by the picture's bytes, never its place; the
 * captions and order are the admin's, as left. A picture the note does not hold yet is left as it is.
 */
export function withWithheld(rows: readonly DraftPicture[], held: readonly AssistantItemPicture[]): DraftPicture[] {
  const withheld = new Set(held.filter((p) => p.withheld).map((p) => p.sha256));
  return rows.map((r) => (!r.withheld && withheld.has(r.sha256) ? { ...r, withheld: true } : r));
}
