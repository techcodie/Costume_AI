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
  boundary: 'settled' | 'exposed';
  saw: string;
}

export function ContinuityQuestions({ questions, costumesTotal, state }: {
  questions: readonly ContinuityQuestion[];
  costumesTotal: number;
  /** An unread list is not an empty one — same three states as the tags. */
  state: 'idle' | 'loaded' | 'failed';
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

            <span className="continuity__answers" data-testid="continuity-answers">
              {q.boundary === 'settled'
                ? 'Confirm it, or split the costume at the night.'
                : 'Confirm it, split the costume, or record whether a night passed.'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
