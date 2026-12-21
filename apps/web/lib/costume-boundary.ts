/**
 * THE TWO CALLS EVERY "COSTUMES THAT CROSS A STORY DAY" PANEL MAKES.
 *
 * The questions are asked on two pages now — the Costume workspace and, as in
 * sir's 10 December file, the foot of Costume flow — and both answer them the
 * same way: a `costume_split` appended to the operation log. One copy of the
 * read and one of the write, so the two panels cannot drift into asking
 * different questions or splitting a costume two ways.
 */
import type { ContinuityQuestion } from '../components/ContinuityQuestions';

export type BoundaryKind = 'costume_split' | 'costume_join';

/**
 * Append one costume boundary to the log. Null when it was recorded; otherwise
 * the refusal in the server's own words — never a silent no-op.
 */
export async function postCostumeBoundary(
  scriptId: string, kind: BoundaryKind, character: string, sceneId: string,
): Promise<string | null> {
  try {
    const response = await fetch(`/api/scripts/${scriptId}/operations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, character, sceneId }),
    });
    if (response.ok) return null;
    const out = await response.json().catch(() => ({})) as { message?: unknown; error?: unknown };
    return typeof out.message === 'string' ? out.message
      : typeof out.error === 'string' ? out.error : `refused (${response.status})`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * The questions, or null when they could not be read — which the panel says
 * as UNKNOWN, never as "none open".
 */
export async function readContinuity(
  scriptId: string,
): Promise<{ questions: ContinuityQuestion[]; costumesTotal: number } | null> {
  try {
    const response = await fetch(`/api/scripts/${scriptId}/continuity`);
    if (!response.ok) return null;
    const body = await response.json() as { questions?: ContinuityQuestion[]; costumesTotal?: number };
    return { questions: body.questions ?? [], costumesTotal: body.costumesTotal ?? 0 };
  } catch {
    return null;
  }
}
