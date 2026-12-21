'use client';

/**
 * SIR'S "✦ RECOMMENDATIONS" AS CHECKS: plain rules over this breakdown
 * (lib/scene-checks.ts holds every rule's words, for the client to sign off).
 * Each finding shows the rule that found it. The ✦ is not drawn — in this
 * product it marks what a model made, and no model made these.
 *
 * First this scene's checks, then how many each rule finds across the script.
 * A rule whose data could not be read says so instead of finding nothing: a
 * money check over a plan that never arrived would read as "everything is
 * priced".
 */
import { CHECK_RULES, type Check, type CheckRule } from '../../lib/scene-checks';

export function SceneChecks({ sceneName, checks, counts, waiting }: {
  /** The scene's label as its frame spells it, `#` included. */
  sceneName: string;
  /** This scene's findings; null while what they are computed from is read. */
  checks: Check[] | null;
  counts: Record<CheckRule, number> | null;
  /** Rules that could not run, with why. */
  waiting: { rule: CheckRule; why: string }[];
}): React.ReactElement {
  const rules = Object.keys(CHECK_RULES) as CheckRule[];
  const idle = new Set(waiting.map((w) => w.rule));
  return (
    <section className="sstudio-ck ss-card" aria-labelledby="sstudio-ck-title" data-testid="scene-checks">
      <h2 id="sstudio-ck-title">Checks</h2>
      <p className="sstudio-ck__sub">Plain rules run over this breakdown. Each one says what it checks; nothing here was written by a model.</p>
      <div className="sstudio-ck__grid">
        <div>
          <div className="ss-lab">In {sceneName}</div>
          {checks === null ? <p className="sstudio-ck__none" role="status">Reading…</p>
            : checks.length === 0 ? <p className="sstudio-ck__none" data-testid="checks-none">No rule below finds anything in this scene.</p>
              : (
                <ul className="sstudio-ck__list">
                  {checks.map((c) => (
                    <li key={`${c.rule}~${c.costumeKey ?? ''}~${c.says}`} data-testid="check" data-rule={c.rule} data-costume={c.costumeKey ?? ''}>
                      <b>{CHECK_RULES[c.rule].name}.</b> {c.says}
                      <small data-testid="check-rule">Rule: {CHECK_RULES[c.rule].rule}</small>
                    </li>
                  ))}
                </ul>
              )}
        </div>
        <div>
          <div className="ss-lab">Across the script</div>
          <ul className="sstudio-ck__counts">
            {rules.map((rule) => {
              const why = waiting.find((w) => w.rule === rule)?.why;
              return (
                <li key={rule} data-testid="check-count" data-rule={rule}>
                  <span>{CHECK_RULES[rule].name}</span>
                  <b>{idle.has(rule) ? '—' : counts === null ? '…' : counts[rule]}</b>
                  {why === undefined ? null : <small>{why}</small>}
                </li>
              );
            })}
          </ul>
          <p className="sstudio-ck__sub">Costume rules count costumes; the night-exterior rule counts scenes.</p>
        </div>
      </div>
    </section>
  );
}
