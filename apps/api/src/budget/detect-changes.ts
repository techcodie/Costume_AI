/**
 * Where does this character's costume change, across everything they appear in.
 *
 * ── WHY THE WINDOW IS THE WHOLE SEQUENCE ──
 *
 * The first version asked within each derived span, which cannot report a
 * boundary at position 1 — and the span whose boundary was wrong had its only
 * wardrobe evidence in its first scene. The question was framed in a window
 * whose edge was the thing in question. See docs/parser-design.md §9.
 *
 * ── AND WHY IT RUNS N TIMES ──
 *
 * `gpt-5-nano` rejects `temperature: 0`, and this detector returned 1/0/0
 * splits on byte-identical input. A single run is a draw, not a measurement. So
 * it runs N times and reports how many runs found each boundary — a boundary
 * seen once is a different claim from one seen three times out of three, and
 * the caller is entitled to know which it has.
 */
import {
  completeJson, renderSpanSplit, SPAN_SPLIT_PROMPT_VERSION, SPAN_SPLIT_SYSTEM_PROMPT,
  usableChanges,
} from '@costume/llm';

import type { OrgTx } from '../org-context.js';
import { loadBreakdown } from '../scene-dto.js';
import type { SceneDto } from '../scene-dto.js';
import type { BreakdownScene } from '../breakdown/types.js';

/** Default repeats. Three is the smallest number that can show a majority. */
export const DEFAULT_RUNS = 3;

const SPLIT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['oneOutfit', 'changes', 'confidence'],
  properties: {
    oneOutfit: { type: 'boolean', description: 'Same clothes throughout?' },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['atScene', 'reason'],
        properties: {
          atScene: { type: 'integer', description: '1-based POSITION in the list given.' },
          reason: { type: 'string', description: 'What in the text says it changed.' },
        },
      },
    },
    confidence: { type: 'number' },
  },
};

export interface DetectedChange {
  /** The breakdown scene at which a new costume would start. */
  sceneKey: string;
  displayNumber: string | null;
  slug: string;
  /** How many of the N runs reported this boundary. */
  seenIn: number;
  runs: number;
  /** The evidence, from the run that reported it most fully. */
  reason: string;
}

export interface CharacterDetection {
  character: string;
  sceneCount: number;
  runs: number;
  changes: DetectedChange[];
  droppedBoundaries: number;
  disagreements: number;
  costUsd: number | null;
  truncatedChars: number;
  errors: string[];
}

/**
 * Detect changes for one character across their whole appearance sequence.
 *
 * Returns the union of boundaries across runs, each with how often it was seen.
 * NOTHING IS APPLIED: a boundary is a suggestion, and the asymmetry that used
 * to live in the prompt — a wrong split invents a costume — now lives here, at
 * the point where evidence would become action. A person confirms it.
 */
export async function detectChangesForCharacter(
  scenes: readonly BreakdownScene<SceneDto>[],
  input: { character: string; model: string; runs?: number },
): Promise<CharacterDetection> {
  const runs = input.runs ?? DEFAULT_RUNS;
  const appearances = scenes.filter((s) =>
    s.characters.some((c) => c.speaking && c.cue.trim().toUpperCase() === input.character));

  const detection: CharacterDetection = {
    character: input.character,
    sceneCount: appearances.length,
    runs,
    changes: [],
    droppedBoundaries: 0,
    disagreements: 0,
    costUsd: 0,
    truncatedChars: 0,
    errors: [],
  };
  if (appearances.length < 2) return detection;

  const { text, truncatedChars } = renderSpanSplit({
    character: input.character,
    scenes: appearances.map((s) => ({ slug: s.slug, body: s.body })),
  });
  detection.truncatedChars = truncatedChars;

  /** position -> { seen, reason } across runs */
  const tally = new Map<number, { seen: number; reason: string }>();

  for (let run = 0; run < runs; run += 1) {
    const result = await completeJson({
      model: input.model,
      system: SPAN_SPLIT_SYSTEM_PROMPT,
      user: text,
      schemaName: 'costume_changes',
      schema: SPLIT_JSON_SCHEMA,
      maxOutputTokens: 900,
    });
    if (detection.costUsd !== null && result.costUsd !== null) detection.costUsd += result.costUsd;
    else if (result.costUsd === null) detection.costUsd = null;

    const answer = result.json as {
      oneOutfit?: boolean; changes?: { atScene: number; reason: string }[];
    } | null;
    if (result.providerError !== undefined || answer === null) {
      detection.errors.push(result.providerError ?? 'no answer');
      continue;
    }
    const { kept, dropped, disagreed } = usableChanges(
      { oneOutfit: answer.oneOutfit ?? true, changes: answer.changes ?? [] },
      appearances.length,
    );
    detection.droppedBoundaries += dropped;
    if (disagreed) detection.disagreements += 1;
    for (const change of kept) {
      const existing = tally.get(change.atScene);
      tally.set(change.atScene, {
        seen: (existing?.seen ?? 0) + 1,
        // Keep the fullest evidence seen for this boundary — a one-word reason
        // and a quoted line are not equally useful to a director.
        reason: (existing?.reason ?? '').length >= change.reason.length
          ? (existing?.reason ?? change.reason)
          : change.reason,
      });
    }
  }

  detection.changes = [...tally]
    .sort((a, b) => a[0] - b[0])
    .map(([position, { seen, reason }]) => {
      const scene = appearances[position - 1];
      return {
        sceneKey: scene?.id ?? '',
        displayNumber: scene?.displayNumber ?? null,
        slug: scene?.slug ?? '',
        seenIn: seen,
        runs,
        reason,
      };
    })
    .filter((c) => c.sceneKey !== '');

  return detection;
}

/** Every character with at least two appearances, most-seen first. */
export async function detectChanges(
  tx: OrgTx,
  input: { scriptId: string; model: string; runs?: number; characters?: string[] },
): Promise<CharacterDetection[]> {
  const { scenes } = await loadBreakdown(tx, input.scriptId);
  const roster = new Map<string, number>();
  for (const scene of scenes) {
    for (const c of scene.characters) {
      if (!c.speaking) continue;
      const cue = c.cue.trim().toUpperCase();
      roster.set(cue, (roster.get(cue) ?? 0) + 1);
    }
  }
  const wanted = input.characters !== undefined
    ? input.characters.map((c) => c.trim().toUpperCase())
    : [...roster].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([cue]) => cue);

  const out: CharacterDetection[] = [];
  for (const character of wanted) {
    out.push(await detectChangesForCharacter(scenes, {
      character, model: input.model, ...(input.runs === undefined ? {} : { runs: input.runs }),
    }));
  }
  return out;
}

export { SPAN_SPLIT_PROMPT_VERSION };
