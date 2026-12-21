/**
 * THE WORKSHOP'S DESK, client side (Update 3, Prompt 4b): what
 * /api/tailor-desk/* returns, and the desk's own upload.
 *
 * The desk never calls a member route. Its upload asks the DESK where a file
 * goes — a reply's file with its request's production, a gallery photo with a
 * production that works with the workshop — and the attach names that
 * production back (routes/tailor-desk.ts, POST /v1/tailor/uploads).
 */
import { sha256 } from './api';
import type { HeadingCorrection } from './heading-correction';

export const DESK = '/api/tailor-desk';

export interface DeskMe {
  demo: boolean;
  workshop: { id: string; name: string; kind: string; city: string | null; phone: string | null; email: string | null;
    about: string | null; address: string | null; tagline: string | null; speciality: string | null };
  categories: string[];
  services: string[];
  counts: Record<string, number>;
  statuses: Record<string, number>;
}

export interface Money { minor: number; currency: string }

export interface ClienteleEntry {
  characterId: string; name: string; projectId: string; production: string; performer: string | null;
  requests: number; value: Money | null; linkId: string | null;
}
export interface PrivateClient { id: string; name: string; kind: string | null; phone: string | null; city: string | null; orders: number; value: Money | null }
export interface Clientele { fromCostumeAI: ClienteleEntry[]; private: PrivateClient[] }

export interface Contact { id: string; name: string; relation: 'buy_from' | 'sell_to'; items: string | null; phone: string | null; city: string | null }
export interface TeamMember { id: string; name: string; skill: string | null; phone: string | null; notesAssigned: number; notes: { id: string; title: string }[] }

export interface Note {
  id: string; title: string | null; body: string | null; projectId: string | null; production: string | null;
  sceneKey: string | null; characterId: string | null; character: string | null; assigneeId: string | null;
  assignee: string | null; lockedAt: string | null; createdAt: string | null; updatedAt: string | null;
}

export interface ProposalLine { id: string; style: string; quantity: number; rateMinor: number; currency: string; amountMinor: number }
export interface Proposal {
  id: string; title: string; clientName: string; projectId: string | null; production: string | null; deliveryDays: number;
  terms: string | null; status: 'draft' | 'sent'; sentAt: string | null; requestId: string | null;
  createdAt: string | null; updatedAt: string | null; lines: ProposalLine[]; total: Money | null;
  refs: { libraryItemId: string; title: string; imageUrl: string | null }[];
}

export interface Production { id: string; title: string }
export interface ProductionBreakdown {
  /** `slug` is the script's heading; `headingCorrection` a person's correction beside it (✎ Edit scene). */
  scenes: { key: string; number: string; slug: string; headingCorrection?: HeadingCorrection | null; characterIds: string[] }[];
  characters: { id: string; name: string; performer: string | null }[];
}

/** preview25's COST_HEADS (design line 16287): the column a head is stored in, and its name. */
export const COST_HEADS = [
  ['master', 'Master charge'], ['stitching', 'Stitching'], ['finishing', 'Finishing'], ['embroidery', 'Embroidery'],
  ['raw_material', 'Raw material'], ['pattern', 'Pattern'], ['packaging', 'Packaging'], ['wastage', 'Wastage'],
  ['transport', 'Transportation'], ['other', 'Other'],
] as const;
export type CostHead = typeof COST_HEADS[number][0];

export interface CostLine {
  id: string | null; label: string; sub: string | null; changeKey: string | null; budgetMinor: number | null;
  heads: Record<CostHead, number | null>; days: number | null; currency: string; totalMinor: number; overBudget: boolean;
}
export interface Costing {
  request: { id: string; subject: string; status: string };
  saved: boolean;
  lines: CostLine[];
  kpis: { designerBudget: Money | null; yourCostMinor: number; marginMinor: number | null; styles: number };
}

/** A reply's file, or a gallery photo: hashed here, its address asked of the desk, PUT, and the production named back. */
export async function uploadToDesk(
  file: File, accepted: readonly string[], maxBytes: number, requestId?: string,
): Promise<{ sha256: string; mediaType: string; projectId: string } | { error: string }> {
  if (!accepted.includes(file.type)) {
    return { error: `That file type is not accepted here. Use ${accepted.map((t) => t.split('/')[1]?.toUpperCase()).join(', ')}.` };
  }
  if (file.size > maxBytes) return { error: `That file is too large — up to ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  try {
    const digest = await sha256(file);
    const presigned = await fetch(`${DESK}/uploads`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sha256: digest, ...(requestId === undefined ? {} : { requestId }) }),
    });
    const answer = await presigned.json().catch(() => ({})) as { url?: string; projectId?: string; error?: string };
    if (!presigned.ok || answer.url === undefined || answer.projectId === undefined) {
      return { error: answer.error ?? 'Could not get an upload address. Nothing was saved — try again.' };
    }
    const put = await fetch(answer.url, { method: 'PUT', body: file });
    if (!put.ok) return { error: 'The upload did not finish. Nothing was saved — try again.' };
    return { sha256: digest, mediaType: file.type, projectId: answer.projectId };
  } catch {
    return { error: 'The upload could not be sent. Nothing was saved — check the connection and try again.' };
  }
}

/** JSON from the desk, with the API's own sentence on a refusal. */
export async function deskJson<T>(path: string, init?: RequestInit): Promise<{ ok: true; body: T } | { ok: false; status: number; error: string }> {
  const r = await fetch(`${DESK}${path}`, {
    ...init,
    headers: { ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init?.headers ?? {}) },
  }).catch(() => null);
  if (r === null) return { ok: false, status: 0, error: 'The desk could not be reached. Nothing changed — try again.' };
  const body = await r.json().catch(() => null) as (T & { error?: string }) | null;
  if (!r.ok) return { ok: false, status: r.status, error: body?.error ?? `Not done (${r.status}).` };
  return { ok: true, body: body as T };
}
