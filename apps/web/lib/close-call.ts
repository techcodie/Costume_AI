import type { ParseProfile } from './api';

/** A heading style and how many lines it matched. */
export type StyleCount = [style: string, count: number];

export interface CloseCall {
  chosen: StyleCount;
  runnerUp: StyleCount;
}

/**
 * Was the heading-style choice close enough to show the reader?
 *
 * A close call is worth surfacing even when nothing warned. The real 124-page
 * script came back `intext` at 0.74 — with `custom` scoring 88 candidates
 * against intext's 84. Precedence decided it, and precedence was right, but the
 * margin is thin enough that the user must be able to SEE it and override
 * rather than discover a wrong breakdown later.
 *
 * ── A STYLE A GATE REJECTED IS NOT A RUNNER-UP ──
 *
 * The count alone was the test, so a style the profiler had already ruled out
 * still read as a near miss. A series script set flush left printed "close
 * call — custom matched N headings against M" with N nearly four times M:
 * custom matches most lines at the left margin of such a script, and the
 * relative gate rejected it for exactly that. Nothing about that choice was
 * close, and the note asked a costume director to doubt a breakdown that was
 * right. A gate's rejection is a decision, not a margin, so the runner-up is
 * the best style that SURVIVED.
 *
 * The profile comes from the network, where its shape is not enforced, so a
 * missing `gates` (scripts parsed before it was recorded) means no rejections.
 */
export function closeCall(profile: Pick<ParseProfile, 'style' | 'candidateCounts' | 'gates'>): CloseCall | null {
  const rejections = Array.isArray(profile.gates?.rejections) ? profile.gates.rejections : [];
  const rejected = new Set(rejections.map((r) => r.style));
  const counts: StyleCount[] = Object.entries(profile.candidateCounts ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const chosen = counts.find(([style]) => style === profile.style);
  const runnerUp = counts.find(([style]) => style !== profile.style && !rejected.has(style));
  if (chosen === undefined || runnerUp === undefined) return null;
  return runnerUp[1] >= chosen[1] * 0.9 ? { chosen, runnerUp } : null;
}
