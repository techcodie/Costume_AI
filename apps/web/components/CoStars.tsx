/**
 * WHO THIS CHARACTER SHARES SCENES WITH.
 *
 * ── WHY THIS IS WORTH A PANEL ──
 *
 * `scene_characters` has been written on every parse since the beginning, and
 * which characters appear TOGETHER has never been on a screen. It is a
 * read-back of data already recorded, which docs/reachability.md names as this
 * project's standing bias: "we are better at recording than at showing".
 *
 * And it answers a question a costume supervisor actually asks. Two costumes
 * that are never seen together can clash freely; two that share eleven scenes
 * cannot. It is also the fitting schedule in disguise — people who share scenes
 * are people whose fittings are worth booking together.
 *
 * ── DERIVED AT READ TIME, AND NEVER STORED ──
 *
 * Nothing here is persisted. A co-appearance is an arithmetic fact about the
 * current parse, and storing it would be a second copy of something that
 * changes on every re-parse.
 *
 * ── KEYED ON THE SCENE KEY, NEVER A ROW ID ──
 *
 * The intersection is computed over `scene.key` — the derived `p:`/`m:`/`a:`
 * identity — and never over `scenes.id`. A stored reference to a scenes ROW
 * has a shelf life: those rows are deleted and re-inserted on every re-parse,
 * and this schema has been bitten by that four times. `characters` itself
 * carries the scar — `first_scene_id` was created in 0000 and dropped in
 * 0033_drop_stale_scene_references.sql.
 *
 * ── AND IT COUNTS WHAT IT CAN SEE ──
 *
 * The number beside each name is how many scenes of THIS BREAKDOWN the two
 * share, and the note says so. It is not a claim about the screenplay, which
 * may have been re-parsed since, and it is not a relationship — two characters
 * in a crowd scene share it the same way two in a duologue do.
 */
import type { BreakdownExport } from '../lib/breakdown-export';

/**
 * WHY THERE IS NO BREAKDOWN, WHEN THERE IS NONE.
 *
 * `no-script` and `failed` were one state in the first version of this file —
 * both rendered "no breakdown has been parsed yet". That is the conflation
 * `unreadable-is-not-empty.spec.ts` exists to refuse: a failed request
 * presented as a finding about the user's work. A production with three parsed
 * scripts and a sick API would have been told it had none.
 */
export type CoStarSource =
  | { kind: 'ready'; breakdown: BreakdownExport }
  | { kind: 'no-script' }
  | { kind: 'failed' };

export function CoStars({ character, source }: {
  character: string;
  source: CoStarSource;
}): React.ReactElement {
  if (source.kind === 'no-script') {
    return (
      <section className="costars" data-testid="co-stars" data-state="no-breakdown">
        <h3 className="costars__title">Seen with</h3>
        <p className="costars__note" data-testid="costars-no-breakdown">
          No script has been parsed for this production yet, so there is nothing to
          compare. Who shares a scene is read from the parse, never stored.
        </p>
      </section>
    );
  }

  if (source.kind === 'failed') {
    return (
      <section className="costars" data-testid="co-stars" data-state="failed">
        <h3 className="costars__title">Seen with</h3>
        <p className="costars__note" data-testid="costars-failed">
          <b>The breakdown could not be read.</b> This is a failed request, not a
          production with no script — whatever has been parsed is untouched.
        </p>
      </section>
    );
  }

  const { breakdown } = source;

  /* Scenes this character is in, by DERIVED KEY. */
  const mine = new Set(
    breakdown.scenes.filter((s) => s.cast.some((c) => c.name === character)).map((s) => s.key),
  );

  const shared = new Map<string, number>();
  for (const scene of breakdown.scenes) {
    if (!mine.has(scene.key)) continue;
    for (const other of scene.cast) {
      if (other.name === character) continue;
      shared.set(other.name, (shared.get(other.name) ?? 0) + 1);
    }
  }

  const ranked = [...shared.entries()]
    /* Most-shared first, then alphabetical so equal counts have a stable
       order that does not depend on which scene was read first. */
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));

  return (
    <section className="costars" data-testid="co-stars" data-state="ready">
      <h3 className="costars__title">Seen with</h3>

      {mine.size === 0 ? (
        <p className="costars__note" data-testid="costars-absent">
          {character} is not in any scene of this breakdown. Nothing to compare.
        </p>
      ) : ranked.length === 0 ? (
        <p className="costars__note" data-testid="costars-alone">
          {character} shares no scene with another character in this breakdown — every one
          of their <b>{mine.size}</b> scene{mine.size === 1 ? '' : 's'} is theirs alone.
        </p>
      ) : (
        <>
          <ul className="costars__list" data-testid="costars-list">
            {ranked.map(([name, count]) => (
              <li key={name} className="costars__row" data-testid="costar" data-costar={name}>
                <span className="costars__name">{name}</span>
                <span className="costars__count">
                  {count} of {mine.size}
                </span>
              </li>
            ))}
          </ul>
          <p className="costars__note" data-testid="costars-provenance">
            Counted from this breakdown&rsquo;s <b>{mine.size}</b> scene
            {mine.size === 1 ? '' : 's'} for {character}, by the parser&rsquo;s cast list.
            A shared scene is not a relationship — two characters in a crowd share one the
            same way two in a duologue do.
          </p>
        </>
      )}
    </section>
  );
}
