/**
 * THE VOCABULARY, IN ONE PLACE.
 *
 * `TERMS` was a constant inside `/students/glossary`. The Help panel on every
 * page and the dotted-underline jargon tooltips now read the same words, so it
 * lives here and that page imports it — two copies of a definition would
 * eventually disagree, and the student would be told one thing and the
 * designer another.
 *
 * `TERMS` is still exactly the CLAUDE.md domain glossary, which is what the
 * Students page says it shows. `PRODUCT_TERMS` are words this product's own
 * screens use that the screenplay glossary does not cover; they are kept apart
 * so that page's claim stays true.
 */

export interface Term {
  /** Stable handle for lookups — never the display word, which may change. */
  key: string;
  word: string;
  definition: string;
}

/** Verbatim from CLAUDE.md's "Domain glossary" table. */
export const TERMS: Term[] = [
  { key: 'slugline', word: 'Slugline (scene heading)', definition: 'INT. WAR ROOM - NIGHT. Starts a scene.' },
  {
    key: 'secondary-slugline', word: 'Secondary slugline',
    definition: 'LATER, BACK TO SCENE, INTERCUT — looks like a heading, does not start a new scene.',
  },
  { key: 'cue', word: 'Character cue', definition: 'All-caps name above dialogue, at roughly 3.7" margin.' },
  {
    key: 'extension', word: 'Extension',
    definition: '(V.O.), (O.S.), (CONT\'D) after a cue. (V.O.) means not physically present.',
  },
  {
    key: 'super', word: 'Super',
    definition: 'On-screen text nobody speaks — a superimposed date, a name plate, a sign. Looks exactly like a character cue and is not one.',
  },
  { key: 'eighths', word: 'Eighths', definition: 'Industry unit of scene length. A page = 8/8. Scene length reported as e.g. 3 2/8.' },
  {
    key: 'scene-number', word: 'Scene number',
    definition: 'Locked at shooting schedule. Inserted scenes get letters: 47, 47A, 47B. Never auto-renumbered.',
  },
  { key: 'dual-dialogue', word: 'Dual dialogue', definition: 'Two characters speaking simultaneously, printed side by side in two columns.' },
  {
    key: 'shooting-script', word: 'Shooting script',
    definition: 'Has locked scene numbers in both margins, revision marks, coloured pages.',
  },
  { key: 'spec-script', word: 'Spec script', definition: 'No scene numbers. Most of what this product sees early on.' },
  {
    key: 'scene-key', word: 'Scene key',
    definition: 'A scene\'s identity across the whole product: p: (parsed), m: (merged) or a: (added) — all three derived, all three survive a re-parse.',
  },
  {
    key: 'declined-mood', word: 'Declined mood',
    definition: 'The model looked at a scene and said none of the seven moods apply. Stored distinctly from "not analysed" — about a quarter of real scenes.',
  },
];

/** Words the product's screens use that the screenplay glossary does not. */
export const PRODUCT_TERMS: Term[] = [
  {
    key: 'story-day',
    word: 'Story day',
    definition: 'One day in the story\'s own calendar. A new one begins at the first scene that is not NIGHT after a NIGHT scene — you sleep at night, so the day turns when you come out of one. A stated jump such as THE NEXT DAY also starts one.',
  },
  {
    key: 'open-transition',
    word: 'Open transition',
    definition: 'A point where the script does not say whether a night passed, so the app cannot tell whether two scenes are one story day or two. It is a question for the designer, never a finding.',
  },
  {
    key: 'costume-span',
    word: 'Costume span',
    definition: 'The run of scenes one character wears one costume through. It starts where the costume begins and can be split or joined by hand.',
  },
  {
    key: 'costume-change',
    word: 'Costume change',
    definition: 'The scene where a character\'s costume span begins. Choices made for a costume are stored against this starting scene, so they survive editing the span.',
  },
  {
    key: 'provenance',
    word: 'Provenance line',
    definition: 'The small line saying where a piece of text came from — the parser, a person, or a model, and when. Model-written text always carries one.',
  },
  {
    key: 'draft',
    word: 'Draft',
    definition: 'One uploaded version of the script. A revision is a new draft; the older ones stay and can be switched back to.',
  },
];

export const GLOSSARY: readonly Term[] = [...TERMS, ...PRODUCT_TERMS];

export function term(key: string): Term | undefined {
  return GLOSSARY.find((t) => t.key === key);
}
