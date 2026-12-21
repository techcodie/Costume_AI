/**
 * A GARMENT PICTURE'S PROMPT AS POINTS (sir, 20 December 2026; 0239) — the Look studio's "Draw this garment" and the
 * costume page's garment picture both read them from the costume page's own route (GET /v1/scripts/:id/images/prompt):
 * the garment, what the script says about it, what the costume department chose, and the condition state — each only
 * when the record has it. Built by the API from the record; no model writes a point. A changed point is sent with the
 * draw by its key, and the API puts it inside the same template, so the framing and the exclusions stay.
 */
import type { EditablePoint } from './prompt-points';

export type GarmentPointKey = 'garment' | 'script' | 'chosen' | 'state';

export interface GarmentPointsPreview {
  /** The prompt the suggested points make: what is sent if nothing is changed. */
  prompt: string;
  points: (EditablePoint & { key: GarmentPointKey })[];
  /** The most characters one point may hold. */
  pointMax: number;
  /** The colour is carried by an attached colour swatch, not named in the words. */
  swatch: boolean;
  /** Drawing first proposes what the script does not say, which then arrives as one more point. */
  proposesFirst: boolean;
}

/** What is always added around the points, and is not one of them: the template's own words, in short. */
export const GARMENT_FIXED_NOTE = 'Always added, and not a point: a flat product photograph of the garment alone, seen from above — no person, no mannequin, no hanger, no text.';

/** The sentences under the points that say what else reaches the picture. */
export function garmentPointNotes(p: Pick<GarmentPointsPreview, 'swatch' | 'proposesFirst'>): string[] {
  const out: string[] = [];
  if (p.swatch) out.push('The colour is sent as a colour swatch beside these words, not written in them.');
  if (p.proposesFirst) out.push('What the script does not say about this garment (colour, cloth…) is chosen when you draw it, and added as one more point.');
  out.push(GARMENT_FIXED_NOTE);
  return out;
}

const isPreview = (v: unknown): v is GarmentPointsPreview => {
  if (typeof v !== 'object' || v === null) return false;
  const b = v as Record<string, unknown>;
  return typeof b['prompt'] === 'string' && Array.isArray(b['points']) && typeof b['pointMax'] === 'number';
};

/** Read one garment's points (free: nothing is drawn or proposed). A state picture's points name the state. */
export async function readGarmentPoints(
  scriptId: string, costumeKey: string, item: string, stateName: string | null = null,
): Promise<{ ok: true; preview: GarmentPointsPreview } | { ok: false; error: string }> {
  const q = new URLSearchParams({ costumeKey, item });
  if (stateName !== null) q.set('stateName', stateName);
  try {
    const r = await fetch(`/api/scripts/${encodeURIComponent(scriptId)}/images/prompt?${q.toString()}`, { cache: 'no-store' });
    const body: unknown = await r.json().catch(() => null);
    if (r.ok && isPreview(body)) return { ok: true, preview: body };
    const said = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['error'] : null;
    return { ok: false, error: typeof said === 'string' && said !== '' ? `The points could not be read: ${said}.` : `The points could not be read (the server answered ${r.status}).` };
  } catch {
    return { ok: false, error: 'No answer came back, so the points could not be read. Check the connection and try again.' };
  }
}
