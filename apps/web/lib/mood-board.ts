/**
 * SIR'S PINTEREST MOOD BOARD — what the page and its parts share: the board and pin shapes the API answers
 * (routes/made-to-measure.ts, 0141/0178/0193), his plan sheet's fields, and the prompt he composes from them.
 *
 * THE PROMPT is his `buildPrompt()` (the 10 December file), line for line, with two differences that follow from the
 * data: an image's number is its PLACE IN THE PLAN (the number printed on its tile on the sheet), never its position
 * in a list, so "Image 3" always means the pin a person sees marked 3; and a remark is the one kept on that pin, so
 * each image has at most one, lettered A. His remarks also say where on the sheet they point ("upper left"); ours are
 * not placed on the sheet, so they say nothing about where.
 */

export interface Pin {
  id: string; kind: 'image' | 'pin'; fileId: string | null; pinUrl: string | null; caption: string | null; category: string;
  projectLabel: string | null; remark: string | null; planSlot: number | null; createdAt: string;
  /** 0193: the Pinterest pin it was imported as, the generated picture it was saved from, and who drew that. */
  pinterestPinId: string | null; generationId: string | null; madeBy: string | null;
}
export interface Board {
  id: string; name: string; projectLabel: string | null; movie: string | null; scene: string | null; items: Pin[];
  /** 0193: the Pinterest board it was last imported from. */
  pinterest: { boardId: string; name: string; importedAt: string } | null;
}

/** His FIELDS, in his order, with his labels. `madeFor` is his "character / scene". */
export const PLAN_FIELDS = [
  ['madeFor', 'character / scene'], ['model', 'model'], ['fabric', 'main fabric'], ['lining', 'lining'],
  ['colour', 'colour'], ['features', 'features'], ['origin', 'country of origin'],
] as const;
export type PlanKey = (typeof PLAN_FIELDS)[number][0];
export type PlanFields = Record<PlanKey, string>;
/** The longest each field may be (0193). */
export const PLAN_FIELD_MAX: Record<PlanKey, number> = { madeFor: 200, model: 200, fabric: 200, lining: 200, colour: 200, features: 1000, origin: 200 };
export const EMPTY_FIELDS: PlanFields = { madeFor: '', model: '', fabric: '', lining: '', colour: '', features: '', origin: '' };

export interface Plan { fields: Record<PlanKey, string | null>; name: string | null; prompt: string | null; savedAt: string | null }

/**
 * His "character / scene" choices. The characters are his four kinds of cast; his file's scene choices are sample
 * scenes of a sample film and are not offered — "Other… type your own" takes a real one.
 */
export const CAST_CHOICES = ['Lead actress', 'Lead actor', 'Supporting cast', 'Ensemble / extras'] as const;

export interface Generation {
  id: string; boardId: string; boardName: string; generationId: string; fileId: string;
  model: string; modelLabel: string; prompt: string; createdAt: string; savedItemId: string | null;
}
export interface ImageService { ready: boolean; fake: boolean; message: string | null }

export const titleOf = (p: Pin): string => p.caption ?? (p.kind === 'pin' ? 'Pinterest pin' : 'Picture');

/** The pins in the plan, in the order of their places on the sheet. */
export const pickedOf = (board: Board): Pin[] =>
  board.items.filter((p) => p.planSlot !== null).sort((a, b) => (a.planSlot ?? 0) - (b.planSlot ?? 0));

/** The fields a person filled, with his labels, in his order. */
export function filledFields(fields: PlanFields): { key: PlanKey; label: string; value: string }[] {
  return PLAN_FIELDS.filter(([key]) => fields[key].trim() !== '').map(([key, label]) => ({ key, label, value: fields[key].trim() }));
}

/** His complete prompt, built from the sheet: the garment details, the reference images, the remarks. */
export function composePrompt(boardName: string, fields: PlanFields, picked: readonly Pin[]): string {
  const lines = ['Costume design brief (planned on a mood board)', ''];
  const filled = filledFields(fields);
  if (filled.length > 0) {
    lines.push('GARMENT DETAILS');
    for (const f of filled) lines.push(`- ${f.label}: ${f.value}`);
  }
  if (picked.length > 0) {
    lines.push('', `REFERENCE IMAGES FROM THE BOARD "${boardName}" (numbered as on the sheet)`);
    for (const p of picked) lines.push(`Image ${p.planSlot ?? ''}: ${titleOf(p)}`);
  }
  const remarks = picked.filter((p) => (p.remark ?? '').trim() !== '');
  if (remarks.length > 0) {
    lines.push('', 'REMARKS (number = image, letter = remark on that image, e.g. 1A is the first remark on Image 1)');
    for (const p of remarks) lines.push(`${p.planSlot ?? ''}A. ${(p.remark ?? '').trim()} (on Image ${p.planSlot ?? ''}, ${titleOf(p)})`);
  }
  lines.push('', 'Combine the references into one garment design: keep the colours, fabric feel and details noted above. Show the garment flat, front view, on a plain neutral background.');
  return lines.join('\n');
}

/** The studio's answer, or its error in a sentence. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<{ ok: true; value: T; status: number } | { ok: false; error: string; code: string | null; status: number; body: Record<string, unknown> }> {
  try {
    const r = await fetch(`/api/${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = (r.status === 204 ? {} : await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) {
      const code = typeof answer['error'] === 'string' ? answer['error'] : null;
      const message = typeof answer['message'] === 'string' ? answer['message'] : null;
      return { ok: false, error: message ?? code ?? `The studio answered ${r.status}.`, code, status: r.status, body: answer };
    }
    return { ok: true, value: answer as T, status: r.status };
  } catch {
    return { ok: false, error: 'The studio could not be reached.', code: null, status: 0, body: {} };
  }
}

/** Pinterest's refusals, as the person reads them. */
export const PINTEREST_SAYS: Record<string, string> = {
  pinterest_reconnect: 'Pinterest asked us to reconnect. Connect again to keep importing.',
  pinterest_rate_limited: 'Pinterest is limiting requests. Try again in a minute.',
  pinterest_access_denied: 'Pinterest does not let this app read that board yet. Boards you own still work.',
  pinterest_unavailable: 'Pinterest did not answer. Try again in a minute.',
  pinterest_not_connected: 'Connect your Pinterest account first.',
  pinterest_not_found: 'Pinterest could not find that board or pin.',
  rights_not_confirmed: 'Confirm the pictures are internal references for this production first.',
};

/** Why one pin could not be copied, in words. */
export const PIN_FAILURE: Record<string, string> = {
  no_image_found: 'Pinterest names no picture for it',
  pin_unavailable: 'its picture is no longer on Pinterest',
  image_too_large: 'its picture is larger than 20 MB',
  not_an_image: 'what Pinterest sent was not a picture',
  pinterest_refused: 'Pinterest refused to send its picture',
  not_a_pinterest_link: 'its picture is not on Pinterest’s picture server',
};

/** What a plan save sends: every field the sheet shows (written whole), the name, and the prompt or null. */
export interface PlanBody { fields: PlanFields; name: string | null; prompt: string | null }

const planWrites = new Map<string, Promise<unknown>>();
/**
 * One board's plan saves, ONE AT A TIME and in the order they were asked for. Each save writes the plan whole, so an
 * older save that overtook a newer one on the wire would put back what the person had just changed — leaving a field,
 * then pressing Clear sheet, is two saves a moment apart. Chained, the last one asked for is the last one written.
 */
export function savePlan(boardId: string, body: PlanBody): Promise<Awaited<ReturnType<typeof api<{ plan: Plan }>>>> {
  const before = planWrites.get(boardId) ?? Promise.resolve();
  const mine = before.then(() => api<{ plan: Plan }>('PUT', `reference-boards/${boardId}/plan`, body));
  planWrites.set(boardId, mine.catch(() => undefined));
  return mine;
}

/** The fields a stored plan holds, as the sheet edits them (a field nobody wrote is empty, never "null"). */
export function fieldsOf(plan: Plan | null): PlanFields {
  if (plan === null) return { ...EMPTY_FIELDS };
  const out = { ...EMPTY_FIELDS };
  for (const [key] of PLAN_FIELDS) out[key] = plan.fields[key] ?? '';
  return out;
}
