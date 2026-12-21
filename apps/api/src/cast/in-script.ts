/**
 * WHICH OF A PRODUCTION'S CHARACTERS THE SCRIPT NAMES AS IT READS NOW — one derivation, by identity.
 *
 * ── WHY ──
 *
 * `characters` is the production's roster, and a re-read never removes a row from it (persist.ts upserts by name
 * and nothing deletes): a name an earlier reading put in the cast, which the current reading no longer prints,
 * keeps its row, its measurements and the scene count it had then. That is right for the data — a person may have
 * measured that name — and wrong as a count of people. Scene Studio counted the script and Sizes & Measurements
 * counted the rows, for one production with one script, and the two numbers differed with nothing saying why.
 *
 * So every roster row says where the current reading has it: per script of the production, how many of that
 * script's scenes print the character's cue, omitted scenes left out (as `rosterFrom` leaves them out).
 *
 * ── LEFT BEHIND ──
 *
 * A row is LEFT BEHIND when the production HAS a reading — a script with a scene — and no script of it names the
 * row. That is a name only an earlier reading printed (or a reading of a script since deleted): kept, labelled,
 * and left out of the count of people. A production with no reading at all has nothing to compare its rows with,
 * so none of them is called left behind; "not in the script" would be a claim about a script nobody has read.
 *
 * BY IDENTITY: `scene_characters.character_id` is the parser's own link from a scene to the row, written in the
 * same transaction as the scene. Scenes are deleted and written again on every re-read (reparse.ts), so a link
 * exists exactly when the reading as it stands prints the cue. Nothing here matches names.
 */
import type { OrgTx } from '../org-context.js';

/** One script of the production that names the character as it reads now. */
export interface InScript {
  scriptId: string;
  /** Scenes of that script printing the character's cue, omitted ones left out. Never 0: a script with none is not listed. */
  scenes: number;
}

/**
 * The `in_scripts` and `left_behind` columns for a roster query whose characters row is aliased `c`. The list is
 * ordered by script id, so it is the same on every read.
 */
export function inScriptsColumns(tx: OrgTx) {
  return tx`
    (select coalesce(json_agg(json_build_object('scriptId', x.script_id, 'scenes', x.n) order by x.script_id), '[]'::json)
     from (select s.script_id, count(distinct s.id)::int as n
           from scene_characters sc
           join scenes s on s.id = sc.scene_id
           where sc.character_id = c.id and not s.omitted
           group by s.script_id) x) as in_scripts,
    ${leftBehind(tx)} as left_behind`;
}

/**
 * True for a characters row aliased `c` that is LEFT BEHIND (above): its production has a reading, and no script
 * of it names the row — from the same link and the same omitted rule as `inScriptsColumns`. A constant, for the
 * queries written as strings; `leftBehind` is the same text for the tagged ones. No value is interpolated.
 */
export const LEFT_BEHIND_SQL = `(not exists (select 1 from scene_characters sc join scenes s on s.id = sc.scene_id
                         where sc.character_id = c.id and not s.omitted)
             and exists (select 1 from scenes s join scripts sp on sp.id = s.script_id
                         where sp.project_id = c.project_id and not s.omitted))`;

export function leftBehind(tx: OrgTx) {
  return tx.unsafe(LEFT_BEHIND_SQL);
}

/**
 * The two columns as the wire carries them. A script listed with no scenes, or a row named by a script and also
 * called left behind, would mean the queries above disagree with themselves, and a count built on them would be
 * wrong without saying so — so they are refused here rather than passed on.
 */
export function inScriptsOf(raw: unknown, behind: unknown): { inScripts: InScript[]; leftBehind: boolean } {
  const list = Array.isArray(raw) ? raw as { scriptId: unknown; scenes: unknown }[] : [];
  const inScripts = list.map((entry) => {
    const scenes = Number(entry.scenes);
    if (typeof entry.scriptId !== 'string' || !Number.isInteger(scenes) || scenes < 1) {
      throw new Error(`impossible: a script listed for a character with ${String(entry.scenes)} scenes`);
    }
    return { scriptId: entry.scriptId, scenes };
  });
  if (typeof behind !== 'boolean') throw new Error(`impossible: left_behind read as ${String(behind)}`);
  if (behind && inScripts.length > 0) throw new Error('impossible: a character named by a script and left behind');
  return { inScripts, leftBehind: behind };
}
