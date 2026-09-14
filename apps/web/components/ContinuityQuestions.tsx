/**
 * §5 ON SCREEN — AND IT ONLY EVER ASKS.
 *
 * ── THE ONE RULE THIS COMPONENT HAS ──
 *
 * **Nothing here may assert.** Not "contradiction", not "error", not "missed",
 * not "should". A costume spanning two story days is routinely correct — a coat
 * worn three days running, a uniform, a character who did not go home — and
 * telling a costume director they have a defect when they have a decision is
 * how a tool stops being trusted. `continuity-asks-only.spec.ts` holds this by
 * scanning the rendered text, the same way the story-day panel is held to never
 * saying "the script says".
 *
 * That is not caution, it is the measurement. `docs/story-day.md` §5: the one
 * shape that could earn an assertion occurs **0 of 22 times on the corpus and 0
 * of 10 on the real scripts**, with the look-note channel at 0 of the 7 spanning
 * costumes that carry a note. There is nothing to assert.
 *
 * ── WHY THE TWO BOUNDARY STATES READ DIFFERENTLY ──
 *
 * On a SETTLED boundary the script states the night, so exactly one thing is
 * open: the costume. On an EXPOSED one the day itself is unresolved — a
 * `NIGHT -> NIGHT` nobody has examined — so the question rests on a maybe, and
 * saying otherwise would be asserting the boundary in order to ask about the
 * costume. Two open things get two sentences, and the second offers the
 * story-day answer as well.
 */
'use client';

import { formatRate } from '@costume/screenplay-parser/rate';

export interface ContinuityQuestion {
  costumeKey: string;
  character: string;
  sceneIds: string[];
  fromDay: number;
  toDay: number;
  /** The scene a split would anchor to — the first one on the later day. */
  splitAtSceneId: string;
  /**
   * Whether that anchor is a scene the PARSER found. A costume boundary cannot
   * be anchored to a hand-added scene — the API refuses it 409 — so the control
   * is not drawn for one. Decided by the server, which is the only side that
   * knows a scene's origin.
   */
  splittable: boolean;
  boundary: 'settled' | 'exposed';
  saw: string;
}

export function ContinuityQuestions({
  questions, costumesTotal, state, onSplit, busyKey,
}: {
  questions: readonly ContinuityQuestion[];
  costumesTotal: number;
  /** An unread list is not an empty one — same three states as the tags. */
  state: 'idle' | 'loaded' | 'failed';
  /**
   * Omitted where the panel is read-only. A missing handler draws no control,
   * rather than a dead one — the whole point of this change is that the copy
   * and the controls agree.
   */
  onSplit?: (question: ContinuityQuestion) => void;
  /** The costume key currently being written, so one row can say so. */
  busyKey?: string | null;
}): React.ReactElement | null {
  if (state === 'failed') {
    return (
      <section className="continuity" data-testid="continuity" data-state="failed">
        <p className="continuity__unavailable" data-testid="continuity-unavailable">
          The continuity questions could not be loaded, so whether any are open is
          UNKNOWN — not none. Reload before deciding this script has none.
        </p>
      </section>
    );
  }
  if (state === 'idle') return null;

  return (
    <section className="continuity" data-testid="continuity" data-state="loaded">
      <h2 className="continuity__title">Costumes that cross a story day</h2>

      {/*
        THE COUNT CARRIES ITS DENOMINATOR, through the shared formatter. "3
        questions" is a number a reader cannot place; "3 of 27 costumes" is one
        they can. A zero denominator can never become a percentage here.
      */}
      <p className="continuity__count" data-testid="continuity-count">
        {formatRate(
          { numerator: questions.length, denominator: costumesTotal }, 'costumes',
        )}{' '}
        cross a story-day boundary.
      </p>

      {questions.length === 0 ? (
        <p className="continuity__none" data-testid="continuity-none">
          Nothing to look at on this draft. Every costume sits inside one story day.
        </p>
      ) : null}

      <ul className="continuity__list">
        {questions.map((q) => (
          <li
            key={q.costumeKey}
            className="continuity__item"
            data-testid="continuity-question"
            data-boundary={q.boundary}
          >
            <span className="continuity__who" data-testid="continuity-who">
              {q.character}
            </span>
            <span className="continuity__span" data-testid="continuity-span">
              one costume across {q.sceneIds.length} scenes, from day {q.fromDay} to
              day {q.toDay}
            </span>

            {/*
              THE QUESTION. Phrased as a question in both states, and the
              difference is what ELSE is open — not how confident the tool is.
            */}
            <span className="continuity__ask" data-testid="continuity-ask">
              {q.boundary === 'settled'
                ? `The script puts a night between these scenes. Did ${q.character} wear the same costume through it?`
                : `The script does not settle whether a night passes here, so the day boundary is open too. Is this one costume, and is it one day?`}
            </span>

            {/* WHAT THE DERIVATION SAW. Evidence, never a verdict. */}
            <span className="continuity__saw" data-testid="continuity-saw">
              What the breakdown saw: {q.saw}.
            </span>

            {/*
              WHAT CAN ACTUALLY BE RECORDED, AND NOTHING ELSE.
              This line used to read "Confirm it, split the costume, or record
              whether a night passed" — three actions, none of which had a
              control. Naming a capability the screen does not have is the same
              failure as /scene claiming a model built the breakdown, and it is
              worse here because it reads as an instruction: a director follows
              it, finds nothing to click, and concludes the tool is broken
              rather than unfinished.

              Only the split exists, so only the split is named. Confirming is
              deliberately mentioned as ABSENT rather than omitted, because its
              absence is the reason a costume worn through stays on the list
              forever, and a reader who is not told that will read the standing
              count as a backlog they are failing to clear.
            */}
            <span className="continuity__answers" data-testid="continuity-answers">
              {q.splittable
                ? `If the costume changed, split it at day ${q.toDay} and this stops being asked. `
                : 'The scene where a split would anchor was added by hand, and a costume '
                  + 'boundary can only anchor to a scene the parser found, so there is no '
                  + 'split to offer here. '}
              Recording that it did NOT change is not built, so a costume worn through
              stays on this list.
              {q.boundary === 'exposed'
                ? ' Whether a night passes is a story-day question, and that is answered in Scene Studio.'
                : ''}
            </span>

            {onSplit !== undefined && q.splittable ? (
              <button
                type="button"
                className="button button--ghost continuity__split"
                data-testid="continuity-split"
                data-costume={q.costumeKey}
                disabled={busyKey === q.costumeKey}
                onClick={() => { onSplit(q); }}
              >
                {busyKey === q.costumeKey ? 'Splitting…' : `Split at day ${q.toDay}`}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
