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
  boundary: 'settled' | 'exposed' | 'mixed';
  boundariesCrossed: number;
  settledCount: number;
  openCount: number;
  saw: string;
}

/** "a night" reads; "1 night" does not. Plural stays numeric — three is a fact. */
const nights = (n: number) => (n === 1 ? 'a night' : `${n} nights`);

/**
 * ── EVERY SENTENCE THIS SURFACE CAN SAY ──
 *
 * Exported so the test can assert the TEMPLATE SET rather than scan for banned
 * words. A hand-enumerated blocklist is the shape this repo just guarded against
 * in SQL: it covers the phrasings somebody thought of, and a phrasing nobody
 * thought of walks straight past it. **A sentence that is not one of these
 * cannot reach the page**, which is a total predicate rather than a list.
 *
 * ── AND WHY THERE ARE THREE, NOT ONE ──
 *
 * Measured, not guessed. Half the spanning costumes cross MORE than one
 * boundary — 10 of 22 on the corpus, 5 of 10 on the real scripts — and every
 * multi-boundary span is MIXED: 10 of 10 and 5 of 5. Singular copy was wrong
 * about half the population, and a span from day 1 to day 4 crosses three
 * nights, not one.
 *
 * Note where the uncertainty sits. An open boundary is open because a day it
 * touches contains an unexamined `NIGHT -> NIGHT` — the doubt is INSIDE a day,
 * not at the boundary. The old copy's "whether a night passes here" put it in
 * the wrong place as well as the wrong number.
 */
export const ASK = {
  settled: (q: ContinuityQuestion) =>
    `The script puts ${nights(q.boundariesCrossed)} between these scenes. `
    + `Did ${q.character} wear the same costume through `
    + `${q.boundariesCrossed === 1 ? 'it' : 'all of them'}?`,
  exposed: (q: ContinuityQuestion) =>
    `The script does not settle ${nights(q.boundariesCrossed)} here, so `
    + `${q.boundariesCrossed === 1 ? 'that day boundary is' : 'those day boundaries are'} `
    + `open too. Is this one costume, and is it one day?`,
  mixed: (q: ContinuityQuestion) =>
    `This span crosses ${nights(q.boundariesCrossed)}: the script settles `
    + `${q.settledCount} and leaves ${q.openCount} open. Did ${q.character} wear `
    + 'the same costume through them, and are the open ones one day or two?',
} as const;

/** What answering it writes. Also templated, for the same reason. */
export const ANSWERS = {
  settled: 'Confirm it, or split the costume at the night.',
  exposed: 'Confirm it, split the costume, or record whether a night passed.',
  mixed: 'Confirm it, split the costume, or record whether the open nights passed.',
} as const;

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
            data-crossed={q.boundariesCrossed}
            data-settled={q.settledCount}
            data-open={q.openCount}
          >
            <span className="continuity__who" data-testid="continuity-who">
              {q.character}
            </span>
            <span className="continuity__span" data-testid="continuity-span">
              one costume across {q.sceneIds.length} scenes, from day {q.fromDay} to
              day {q.toDay}, crossing {q.boundariesCrossed}{' '}
              {q.boundariesCrossed === 1 ? 'night' : 'nights'}
            </span>

            {/*
              THE QUESTION. Phrased as a question in both states, and the
              difference is what ELSE is open — not how confident the tool is.
            */}
            <span className="continuity__ask" data-testid="continuity-ask">
              {ASK[q.boundary](q)}
            </span>

            {/* WHAT THE DERIVATION SAW. Evidence, never a verdict. */}
            <span className="continuity__saw" data-testid="continuity-saw">
              What the breakdown saw: {q.saw}.
            </span>

            <span className="continuity__answers" data-testid="continuity-answers">
              {ANSWERS[q.boundary]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
