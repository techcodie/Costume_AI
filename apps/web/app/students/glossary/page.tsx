/**
 * THE SCRIPT & COSTUME GLOSSARY — repository-backed reference content, not an
 * invented tutorial.
 *
 * Every term and definition below is copied from `CLAUDE.md`'s own "Domain
 * glossary" table — the same vocabulary this product's parser, API and
 * contributor documentation already use, written once by the project and
 * reused here rather than re-authored. None of it is specific to any real
 * screenplay; it describes screenplay-FORMAT and this product's own data
 * model (a scene key, a declined mood), which is exactly what a student
 * reading a script breakdown for the first time needs defined.
 *
 * This is reference material, not a lesson plan: no progress tracking, no
 * quiz, no fabricated "completed" state — there is nothing here for a
 * student to complete.
 */
import { DevBanner } from '../../../components/DevBanner';
import { StudentNav } from '../../../components/StudentNav';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

interface Term { word: string; definition: string }

/** Verbatim from CLAUDE.md's "Domain glossary" table. */
const TERMS: Term[] = [
  { word: 'Slugline (scene heading)', definition: 'INT. WAR ROOM - NIGHT. Starts a scene.' },
  {
    word: 'Secondary slugline',
    definition: 'LATER, BACK TO SCENE, INTERCUT — looks like a heading, does not start a new scene.',
  },
  { word: 'Character cue', definition: 'All-caps name above dialogue, at roughly 3.7" margin.' },
  {
    word: 'Extension',
    definition: '(V.O.), (O.S.), (CONT\'D) after a cue. (V.O.) means not physically present.',
  },
  {
    word: 'Super',
    definition: 'On-screen text nobody speaks — a superimposed date, a name plate, a sign. Looks exactly like a character cue and is not one.',
  },
  { word: 'Eighths', definition: 'Industry unit of scene length. A page = 8/8. Scene length reported as e.g. 3 2/8.' },
  {
    word: 'Scene number',
    definition: 'Locked at shooting schedule. Inserted scenes get letters: 47, 47A, 47B. Never auto-renumbered.',
  },
  { word: 'Dual dialogue', definition: 'Two characters speaking simultaneously, printed side by side in two columns.' },
  {
    word: 'Shooting script',
    definition: 'Has locked scene numbers in both margins, revision marks, coloured pages.',
  },
  { word: 'Spec script', definition: 'No scene numbers. Most of what this product sees early on.' },
  {
    word: 'Scene key',
    definition: 'A scene\'s identity across the whole product: p: (parsed), m: (merged) or a: (added) — all three derived, all three survive a re-parse.',
  },
  {
    word: 'Declined mood',
    definition: 'The model looked at a scene and said none of the seven moods apply. Stored distinctly from "not analysed" — about a quarter of real scenes.',
  },
];

export default async function StudentsGlossary(): Promise<React.ReactElement> {
  const session = await readSession();

  return (
    <div className="shell">
      <StudentNav active="student-glossary" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">Glos<em>sary</em></h1>
          <div className="page-head__crumb" data-testid="students-glossary-crumb">
            {session === null ? 'NOT SIGNED IN' : 'Screenplay and costume-breakdown vocabulary'}
          </div>
        </header>

        {session === null ? <NoSession /> : null}

        {session !== null ? (
          <div data-testid="students-glossary-page" data-hydrated="true">
            <section className="panel" data-testid="students-glossary-panel">
              <div className="panel__eyebrow">REFERENCE, NOT AN ASSIGNMENT</div>
              <p className="panel__detail">
                The terms below come straight from this project&apos;s own documentation — the same
                vocabulary its parser and API use, not a separate lesson written for this page.
                There is no quiz and no completion state here.
              </p>
              <dl className="students-glossary-list" data-testid="students-glossary-terms">
                {TERMS.map((term) => (
                  <div key={term.word} className="students-glossary-term">
                    <dt>{term.word}</dt>
                    <dd>{term.definition}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
