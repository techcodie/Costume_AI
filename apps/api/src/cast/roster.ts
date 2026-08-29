/**
 * WHO SPEAKS IN THIS SCRIPT — one derivation, used by everything that answers.
 *
 * ── WHY THIS FILE EXISTS ──
 *
 * The summary said 27 speaking cast and the Cast page said 55, for one file,
 * under a header naming that file. Both were reporting honestly. They were
 * answering different questions:
 *
 *   summary    distinct speaking cues in THIS SCRIPT'S breakdown
 *   /cast      every row in `characters` for the PROJECT
 *
 * `characters` is project-level and should stay that way — a character
 * surviving across drafts of one script is the point of the table. What was
 * wrong was an endpoint named `/v1/scripts/:id/cast` answering for a project.
 * Two unrelated screenplays in one project made it visible; one script with
 * three drafts would have hidden it forever, because the answer would have
 * been right by coincidence.
 *
 * ── AND WHY THE COUNTS ARE RECOMPUTED RATHER THAN READ ──
 *
 * `characters.speaking_scene_count` is a column on a project-level row, written
 * by whichever parse ran last. With two scripts in a project it holds a
 * MIXTURE: this project's row for one character said 53 (from the other
 * script) beside a row saying 50 (from this one). Filtering the rows to this
 * script would have produced a script-scoped roster carrying project-wide
 * numbers — the same bug, one layer quieter.
 *
 * So the roster is derived from the BREAKDOWN — `parse + operations`, the same
 * scenes the summary counts — and the database is consulted only for the alias
 * evidence, which is genuinely project-level and genuinely what the page is
 * for.
 *
 * ── EQUALITY BY CONSTRUCTION, NOT BY ASSERTION ──
 *
 * `summarise()` calls `speakingCount()` from this file. The route calls
 * `rosterFrom()`. They cannot disagree, because there is one loop. A test
 * asserting two numbers match is worth having and is in the suite; a shared
 * derivation is worth more, because it removes the state where they could
 * differ rather than detecting it afterwards.
 */
import type { BreakdownScene } from '../breakdown/types.js';
import type { SceneDto } from '../scene-dto.js';

export interface RosterEntry {
  /** The cue, trimmed and uppercased. The key `summarise` counts. */
  normalized: string;
  /** Scenes this character appears in at all, speaking or not. */
  scenes: number;
  /** Scenes they have at least one line in. */
  speakingScenes: number;
  /** Index of their first scene. Total ordering, never null. */
  firstAt: number;
  /**
   * The literal cues seen for them in this script, in first-seen order.
   *
   * Distinct from the alias rows in the database: these are what is printed
   * above the dialogue in THIS draft. The DB rows are what something — parser,
   * model or person — asserted about the project. A reviewer needs both, and
   * conflating them is how a model's guess starts looking like a parse.
   */
  cues: string[];
}

/**
 * The roster for a breakdown, keyed by normalized cue.
 *
 * OMITTED SCENES ARE EXCLUDED, matching `summarise`. `47 OMITTED` is a locked
 * slot that survives a cut — nobody shoots it, so nobody is costumed for it,
 * and a character appearing only there is not in this draft's cast.
 */
export function rosterFrom(
  scenes: readonly BreakdownScene<SceneDto>[],
): Map<string, RosterEntry> {
  const out = new Map<string, RosterEntry>();
  let index = 0;
  for (const scene of scenes) {
    if (scene.omitted) continue;
    /*
     * ONE VOTE PER SCENE PER CHARACTER. Three cues in one scene is one scene,
     * not three — the same rule `standings()` applies for tiering, and for the
     * same reason: a scene count that double-counts a conversation makes a
     * two-hander look like an ensemble.
     */
    const here = new Set<string>();
    for (const c of scene.characters) {
      const cue = c.cue.trim().toUpperCase();
      if (cue === '') continue;
      const existing = out.get(cue);
      const entry = existing ?? {
        normalized: cue, scenes: 0, speakingScenes: 0, firstAt: index, cues: [],
      };
      if (existing === undefined) out.set(cue, entry);

      const raw = c.cue.trim();
      if (raw !== '' && !entry.cues.includes(raw)) entry.cues.push(raw);

      if (here.has(cue)) continue;
      here.add(cue);
      entry.scenes += 1;
      if (c.speaking) entry.speakingScenes += 1;
    }
    index += 1;
  }
  return out;
}

/**
 * How many distinct characters speak in this breakdown.
 *
 * The summary's `cast.speaking`, and the number the Cast page must agree with.
 * A character present but silent in every scene is on the roster and NOT in
 * this count — being seen and having a line are different facts, and the page
 * shows both.
 */
export function speakingCount(scenes: readonly BreakdownScene<SceneDto>[]): number {
  let n = 0;
  for (const entry of rosterFrom(scenes).values()) if (entry.speakingScenes > 0) n += 1;
  return n;
}
