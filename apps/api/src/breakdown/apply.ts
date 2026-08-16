/**
 * Apply the operation log to a parse. Pure: no database, no clock, no io.
 *
 * Pure on purpose. This is the function that decides what a costume director
 * sees, and it has to be testable against hand-built scene lists without a
 * Postgres — otherwise the only way to check a merge is to run one, and the
 * cases worth checking (a target that vanished, a partial overlap, a page gap)
 * are the ones that are hardest to stage in a database.
 *
 * Determinism is a REQUIREMENT, not a nicety: re-parsing and replaying the log
 * must produce byte-identical output, or "your edits survived the revision"
 * is a claim nobody can check. Hence the derived merged id below.
 */
import { createHash } from 'node:crypto';

import type {
  BreakdownFields, BreakdownResult, BreakdownScene, Conflict, Constituent,
  MergeableScene, MergeOperation, Operation, SceneRef,
} from './types.js';

/**
 * Identity of a merged scene, derived from what went into it.
 *
 * NOT random and not positional. Replaying the same log over a re-parse of the
 * same script must yield the same id, or every client cache, every selection
 * and every "is this the scene I was looking at" comparison breaks on a
 * re-parse that changed nothing.
 */
function mergedId(fingerprints: readonly string[]): string {
  return `m:${createHash('sha256').update(fingerprints.join('|')).digest('hex').slice(0, 16)}`;
}

/**
 * Find the parsed scene an operation is talking about.
 *
 * Two strategies, in the order the schema was designed for:
 *
 *   1. `fingerprint` — the body is unchanged, this is certainly the scene.
 *   2. (`slugFingerprint`, `slugOccurrence`) — the body was rewritten but it
 *      is the same slot in the document.
 *
 * THERE IS DELIBERATELY NO POSITIONAL FALLBACK. The parser's own diff order
 * has one and calls it "last resort, low confidence"; that is acceptable when
 * the outcome is a carried-forward flag and unacceptable here, because the
 * outcome is merging two scenes a human never chose. A wrong merge looks
 * exactly like an intended one on screen. Refusing to match, and reporting the
 * conflict, is the recoverable failure.
 */
function resolve<S extends MergeableScene>(
  parsed: readonly S[], ref: SceneRef,
): S | null {
  const byFingerprint = parsed.find((s) => s.fingerprint === ref.fingerprint);
  if (byFingerprint !== undefined) return byFingerprint;
  const bySlug = parsed.find(
    (s) => s.slugFingerprint === ref.slugFingerprint
      && s.slugOccurrence === ref.slugOccurrence,
  );
  return bySlug ?? null;
}

/** How a scene is named in a message a human reads. */
function name(ref: SceneRef): string {
  return ref.displayNumber === null ? ref.slug : `${ref.displayNumber} ${ref.slug}`;
}

/** Working entry: a scene plus the parsed scenes it is made of. */
interface Entry<S extends MergeableScene> {
  scene: BreakdownScene<S>;
  /** Parsed constituents in document order. One element when not merged. */
  parts: S[];
}

function constituentOf<S extends MergeableScene>(s: S): Constituent {
  return {
    fingerprint: s.fingerprint,
    slugFingerprint: s.slugFingerprint,
    slugOccurrence: s.slugOccurrence,
    index: s.index,
    displayNumber: s.displayNumber,
    slug: s.slug,
    location: s.location,
    pageStart: s.pageStart,
    pageEnd: s.pageEnd,
    eighths: s.eighths,
  };
}

const UNMERGED: BreakdownFields = {
  isMerged: false,
  mergedFrom: null,
  mergedBySeq: null,
  pageContiguous: null,
  metadataInvalidated: false,
};

/**
 * Build the merged scene from its parsed constituents.
 *
 * ── NUMBERING ──
 *
 * The first constituent's number, suffixed `M`: 09 + 10 becomes `09M`. NEVER
 * renumbered, and never fabricated — a spec script's scenes have no numbers, so
 * a merge of two of them has none either. See docs/parser-design.md §12 for the
 * open question about whether `M` is what a shooting script actually does.
 *
 * ── EIGHTHS ──
 *
 * The constituents' eighths are SUMMED. They are not re-measured across the
 * join, because §10's rule holds: height is summed per page and never measured
 * across a page gap, and a merged scene spanning a page break would bill the
 * two margins to itself if measured end-to-end.
 *
 * A null summand makes the total null rather than contributing zero — the same
 * rule as an unknown cost. A scene of unknown length must not silently become
 * a scene of length zero in a schedule.
 */
function mergeScenes<S extends MergeableScene>(
  parts: S[], seq: number,
): BreakdownScene<S> {
  const first = parts[0] as S;
  const last = parts[parts.length - 1] as S;

  let eighths: number | null = 0;
  let anyEstimated = false;
  let anySourceMissing = false;
  for (const p of parts) {
    if (p.eighths === null || eighths === null) eighths = null;
    else eighths += p.eighths;
    if (p.eighthsSource === 'estimated') anyEstimated = true;
    if (p.eighthsSource === null) anySourceMissing = true;
  }

  // Contiguity is a property of consecutive PAIRS. Scene 9 ending on page 4
  // and scene 10 starting on page 7 means pages 5 and 6 hold something the
  // parser gave to neither, and a range of 4-8 would claim them.
  let pageContiguous = true;
  for (let i = 1; i < parts.length; i += 1) {
    const prev = parts[i - 1] as S;
    const cur = parts[i] as S;
    if (prev.pageEnd === null || cur.pageStart === null) continue;
    if (cur.pageStart > prev.pageEnd + 1) pageContiguous = false;
  }

  // Union of the speaking rosters, first appearance wins the ordering.
  // `speaking` is OR: a character who speaks in either half speaks in the
  // merged scene, and a (V.O.) in one half must not mask a body in the other.
  const characters: { cue: string; speaking: boolean }[] = [];
  const seen = new Map<string, number>();
  for (const p of parts) {
    for (const c of p.characters) {
      const key = c.cue.trim().toUpperCase();
      const at = seen.get(key);
      if (at === undefined) {
        seen.set(key, characters.length);
        characters.push({ ...c });
      } else {
        const existing = characters[at] as { cue: string; speaking: boolean };
        existing.speaking = existing.speaking || c.speaking;
      }
    }
  }

  // The second slugline is real text inside the merged scene — it is printed
  // on the page and an assistant director reads it. Keeping it is not
  // decoration; dropping it would make the merged body disagree with the PDF.
  const body = parts
    .map((p, i) => (i === 0 ? p.body : `${p.slug}\n${p.body}`))
    .join('\n\n');

  return {
    ...first,
    id: mergedId(parts.map((p) => p.fingerprint)),
    displayNumber: first.displayNumber === null ? null : `${first.displayNumber}M`,
    pageStart: first.pageStart,
    pageEnd: last.pageEnd,
    printedPageStart: first.printedPageStart,
    printedPageEnd: last.printedPageEnd,
    eighths,
    eighthsSource: anySourceMissing ? null : anyEstimated ? 'estimated' : 'measured',
    characters,
    body,
    // A merged scene is a different scene. Its constituents' briefs describe
    // something that no longer exists, so nothing is carried forward.
    metadata: null,
    moodTag: null,
    moodLabel: null,
    isMerged: true,
    mergedFrom: parts.map(constituentOf),
    mergedBySeq: seq,
    pageContiguous,
    metadataInvalidated: parts.some((p) => p.metadata !== null),
  } as BreakdownScene<S>;
}

/**
 * Which log entries are live.
 *
 * An `undo` cancels the entry it names; both stay in the log. Undoing an undo
 * is not supported — it reports `undo_target_missing` rather than quietly
 * doing nothing, because "my redo did nothing" is a bug report and a silent
 * no-op is not.
 */
function liveOperations(
  log: readonly Operation[],
): { live: Operation[]; conflicts: Conflict[] } {
  const bySeq = new Map(log.map((o) => [o.seq, o]));
  const cancelled = new Set<number>();
  const conflicts: Conflict[] = [];

  for (const op of log) {
    if (op.body.kind !== 'undo') continue;
    const target = bySeq.get(op.body.undoes);
    if (target === undefined || target.body.kind === 'undo') {
      conflicts.push({
        seq: op.seq,
        code: 'undo_target_missing',
        message: `Undo refers to operation ${op.body.undoes}, which is not an undoable entry in this log.`,
        targets: [],
      });
      continue;
    }
    cancelled.add(op.body.undoes);
  }

  const live = log.filter((o) => o.body.kind !== 'undo' && !cancelled.has(o.seq));
  return { live, conflicts };
}

/**
 * parse + log -> breakdown.
 *
 * `parsed` must be in document order. Never mutates its input.
 */
export function applyOperations<S extends MergeableScene>(
  parsed: readonly S[],
  log: readonly Operation[],
): BreakdownResult<S> {
  const { live, conflicts } = liveOperations(log);
  let entries: Entry<S>[] = parsed.map((s) => ({
    scene: { ...s, ...UNMERGED },
    parts: [s],
  }));
  let applied = 0;

  for (const op of live) {
    if (op.body.kind !== 'merge') {
      conflicts.push({
        seq: op.seq,
        code: 'not_implemented',
        message: `Operation kind "${op.body.kind}" is declared but not implemented yet.`,
        targets: [],
      });
      continue;
    }
    const result = applyMerge(entries, op.seq, op.body);
    if ('conflict' in result) conflicts.push(result.conflict);
    else { entries = result.entries; applied += 1; }
  }

  return { scenes: entries.map((e) => e.scene), conflicts, applied };
}

function applyMerge<S extends MergeableScene>(
  entries: Entry<S>[], seq: number, op: MergeOperation,
): { entries: Entry<S>[] } | { conflict: Conflict } {
  const parsed = entries.flatMap((e) => e.parts);

  // 1. Every target must still exist in this parse.
  const wanted: S[] = [];
  for (const ref of op.targets) {
    const hit = resolve(parsed, ref);
    if (hit === null) {
      return {
        conflict: {
          seq,
          code: 'scene_not_found',
          message: `Scene ${name(ref)} is not in this parse, so the merge cannot be applied.`,
          targets: op.targets,
        },
      };
    }
    if (!wanted.includes(hit)) wanted.push(hit);
  }
  if (wanted.length < 2) {
    return {
      conflict: {
        seq,
        code: 'too_few_targets',
        message: `A merge needs at least two distinct scenes; this one resolved to ${wanted.length}.`,
        targets: op.targets,
      },
    };
  }

  // 2. Locate the working entries holding them.
  const want = new Set(wanted.map((s) => s.fingerprint));
  const positions: number[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i] as Entry<S>;
    if (!e.parts.some((p) => want.has(p.fingerprint))) continue;
    // An entry may be absorbed whole — merging 9+10 and then that result with
    // 11 is ordinary. What is NOT ordinary is an entry that overlaps the
    // target set only partly: that means an earlier merge already claimed a
    // scene this one needs, and taking it would silently undo their edit.
    if (!e.parts.every((p) => want.has(p.fingerprint))) {
      return {
        conflict: {
          seq,
          code: 'already_consumed',
          message:
            `Scene ${name(op.targets[0] as SceneRef)} is already part of a merged scene `
            + 'that this merge would have to break apart. Undo that merge first.',
          targets: op.targets,
        },
      };
    }
    positions.push(i);
  }

  // 3. Adjacency. Refused with a reason — never silently ignored.
  const contiguous = positions.every((p, i) => i === 0 || p === (positions[i - 1] as number) + 1);
  if (!contiguous) {
    const between = (positions[positions.length - 1] as number) - (positions[0] as number) + 1
      - positions.length;
    return {
      conflict: {
        seq,
        code: 'not_adjacent',
        message:
          `Only adjacent scenes can be merged. ${between} scene(s) sit between the ones selected.`,
        targets: op.targets,
      },
    };
  }

  const first = positions[0] as number;
  const runEntries = positions.map((p) => entries[p] as Entry<S>);
  const parts = runEntries.flatMap((e) => e.parts);
  const next = entries.slice();
  next.splice(first, positions.length, { scene: mergeScenes(parts, seq), parts });
  return { entries: next };
}
