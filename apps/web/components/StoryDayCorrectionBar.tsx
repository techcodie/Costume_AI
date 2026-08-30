/**
 * THE ONE PLACE A DESIGNER ANSWERS A QUESTION THE PAGE LEAVES OPEN.
 *
 * ── WHY THIS EXISTS AT ALL ──
 *
 * `docs/story-day.md` §8. Two consecutive NIGHT scenes are either the same
 * night or two different ones, and **nothing on the page says which**. The rule
 * refuses to guess — correctly, because guessing is what would make a costume
 * director stop trusting the breakdown. But a question that can only ever be
 * asked and never answered is worse than not asking: §5 would raise the same
 * continuity query on every report, forever, and 26 of 94 candidate days across
 * the corpus would never shrink.
 *
 * So this is the answer surface, and it is deliberately two buttons and no free
 * text. The question has exactly two answers.
 *
 * ── AND WHY IT IS NOT AN ERROR, A WARNING, OR A BADGE ──
 *
 * An open transition is a property of the SCREENPLAY, not a shortfall of the
 * parser. Nothing here is styled as a failure and nothing implies the tool
 * failed to look. The rule ran; the page did not settle it.
 *
 * ── WHAT IT WRITES ──
 *
 *   "Same night"      -> story_day_examined   the rule was SILENT and a person
 *                                             filled the silence (0057)
 *   "A new day"       -> story_day_start      there IS a boundary here (0056)
 *
 * `story_day_continue` is deliberately NOT offered here: it suppresses a
 * CANDIDATE, and at an open transition the rule proposed none — the API refuses
 * it with that explanation. It belongs on a proposed boundary, which is the
 * other control below.
 */
'use client';

export type StoryDaySceneState =
  /** A NIGHT -> NIGHT transition into this scene, unanswered. */
  | 'open'
  /** Somebody looked and said it is one night. */
  | 'settled'
  /** The rule proposes a day starts here, and nobody has overruled it. */
  | 'proposed'
  /** A person asserted a day starts here. */
  | 'chosen'
  /** Nothing to correct at this scene. */
  | 'none';

export function StoryDayCorrectionBar({
  state, busy, onSameNight, onNewDay, onNotABoundary, agreesWithRule,
}: {
  state: StoryDaySceneState;
  busy: boolean;
  onSameNight: () => void;
  onNewDay: () => void;
  onNotABoundary: () => void;
  /**
   * True when a `chosen` boundary is ALSO proposed by the rule.
   *
   * `docs/story-day.md` §8A(b) case 1: a person asserted it, a revision later
   * made the rule propose the same thing independently. The correction is
   * redundant, not wrong — and saying so is how a designer learns the revision
   * improved the input, which nobody discovers from a silent match.
   */
  agreesWithRule?: boolean;
}): React.ReactElement | null {
  if (state === 'none') return null;

  return (
    <div className="story-day-bar" data-testid="story-day-bar" data-state={state}>
      {state === 'open' ? (
        <>
          <span className="story-day-bar__question" data-testid="story-day-question">
            The scene before this one is also NIGHT. The script does not say
            whether a night passed.
          </span>
          <button
            type="button"
            className="button button--ghost button--sm"
            data-testid="story-day-same-night"
            disabled={busy}
            onClick={onSameNight}
          >
            Same night
          </button>
          <button
            type="button"
            className="button button--ghost button--sm"
            data-testid="story-day-new-day"
            disabled={busy}
            onClick={onNewDay}
          >
            A new day starts here
          </button>
        </>
      ) : null}

      {state === 'settled' ? (
        /*
         * SAID PLAINLY, because "settled" and "never tested" both render as
         * zero open transitions and they are not the same fact. A day somebody
         * checked has earned confidence a day nobody looked at has not.
         */
        <span className="story-day-bar__answered" data-testid="story-day-settled">
          You recorded that no night passed here. Still one story day.
        </span>
      ) : null}

      {state === 'proposed' ? (
        <>
          <span className="story-day-bar__question" data-testid="story-day-question">
            A new story day starts here — the script leaves the night before it.
          </span>
          <button
            type="button"
            className="button button--ghost button--sm"
            data-testid="story-day-not-a-boundary"
            disabled={busy}
            onClick={onNotABoundary}
          >
            No, it is the same day
          </button>
        </>
      ) : null}

      {state === 'chosen' ? (
        <span className="story-day-bar__answered" data-testid="story-day-chosen">
          {/*
            NEVER "the script says". A corrected boundary is a claim about the
            STORY, and rendering it as something observed on the page would put
            words in the writer's mouth — the same line `specified` and `chosen`
            hold everywhere else.
          */}
          You said a new story day starts here.
          {agreesWithRule === true ? (
            <span data-testid="story-day-agrees">
              {' '}The derivation now proposes the same boundary independently.
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
