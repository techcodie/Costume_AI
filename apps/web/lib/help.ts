/**
 * WHAT EACH PAGE IS FOR, IN PLAIN WORDS — the page header's one line and the
 * Help panel's contents, keyed by the same nav key the page passes as
 * `active`.
 *
 * Data with no React in it, for the same reason `lib/nav.ts` is: a spec can
 * import it.
 *
 * ── WHAT THIS TEXT MAY CLAIM ──
 *
 * Only what the page does today. The parser finds scenes and speaking
 * characters; a model writes moods and costume briefs, and only where somebody
 * ran it. Nothing here says a breakdown, a count or a budget is AI-made,
 * because none of them is.
 */

export interface PageHelp {
  /** One line under the title: what the page is for. */
  purpose: string;
  /** Two or three sentences for the Help panel. */
  about: string;
  /** How to do the page's main task, in three steps. */
  steps: readonly [string, string, string];
  /** Glossary keys (`lib/glossary.ts`) for words this page uses. */
  terms: readonly string[];
}

export const HELP: Record<string, PageHelp> = {
  dashboard: {
    purpose: 'Where this production stands, and what to do next.',
    about: 'Home shows the steps of a breakdown and which of them this production has done. Every figure on it is read from the script and the records you keep; nothing is estimated for you.',
    steps: [
      'Upload a script, or try the sample script if you just want to look around.',
      'Follow the checklist: each item links to the page where that step is done.',
      'Come back here to see what is left. “Continue where you left off” takes you back to your last page.',
    ],
    terms: ['draft', 'scene-number', 'story-day'],
  },
  scene: {
    purpose: 'Upload a script and check every scene the parser found.',
    about: 'Scene Studio reads a screenplay and lists every scene and every speaking character, by fixed rules — no model decides where a scene starts. Check the scenes here before planning costumes; you can merge or add scenes, and every change is logged.',
    steps: [
      'Upload a script (PDF or Fountain).',
      'Read through the scene cards. Click one to read the scene and see who speaks in it.',
      'Fix anything the parser got wrong with merge or add, then move on to Characters.',
    ],
    terms: ['slugline', 'secondary-slugline', 'eighths', 'cue', 'scene-number', 'spec-script', 'story-day', 'open-transition'],
  },
  characters: {
    purpose: 'Everyone who speaks in the script, with their measurements and costumes.',
    about: 'The roster comes from the parser: every character with at least one line. Open a character to record their measurements and the costumes they wear.',
    steps: [
      'Pick a character from the roster.',
      'Enter their measurements, or note who plays them.',
      'Add or check their costumes, then go on to Sizes & Measurements to see the whole cast at once.',
    ],
    terms: ['cue', 'extension', 'costume-span'],
  },
  cast: {
    purpose: 'Read the cues behind each name, and each scene’s mood.',
    about: 'This page shows the exact cues the parser joined into each character, so you can see why two spellings became one person. It also lists scene moods; a mood is model-written, only appears where a model was run, and says so.',
    steps: [
      'Check each character’s cues for names that should not have been joined.',
      'Read the mood counts: declined and not analysed are different answers.',
      'Report a wrong join — this page is for reading, not editing.',
    ],
    terms: ['cue', 'extension', 'declined-mood', 'provenance'],
  },
  costume: {
    purpose: 'Plan each character’s costumes across their scenes.',
    about: 'Costumes are worked out from where each character appears, split where the story day changes. Open a costume to choose garments, colours and images, and see what it would cost at your rates.',
    steps: [
      'Pick a costume from the list.',
      'Choose its garments and look; split or join spans where the script needs it.',
      'Check the estimate, then go on to Budgeting.',
    ],
    terms: ['costume-span', 'costume-change', 'story-day', 'open-transition', 'provenance'],
  },
  sizes: {
    purpose: 'The whole cast’s measurements in one place.',
    about: 'Characters lists who has been measured and their key sizes. Analytics groups the sizes you have recorded. Garment specifications hold the measurements a maker needs for one garment.',
    steps: [
      'Open Characters and find who is not measured yet.',
      'Measure them on their character page.',
      'Use Analytics to see the spread of sizes, and Export CSV to share them.',
    ],
    terms: [],
  },
  moodboard: {
    purpose: 'Collect reference images for each character and costume.',
    about: 'A moodboard holds images you upload, grouped around a character or a look. Images here are references you chose; nothing is generated.',
    steps: [
      'Create a board and name what it is for.',
      'Upload reference images and note what each one is for.',
      'Turn a reference into a design request when it needs work from a designer.',
    ],
    terms: [],
  },
  embroidery: {
    purpose: 'Place embroidery and motifs on a garment.',
    about: 'Lay out a motif on a garment view, choose stitch and colour, and keep it with the costume it belongs to.',
    steps: [
      'Pick the character and costume.',
      'Choose a garment view and place the motif.',
      'Save it so it travels with the costume.',
    ],
    terms: [],
  },
  'design-requests': {
    purpose: 'Every request for design work, in one list.',
    about: 'A design request starts from a reference image and asks for a sketch or concept. This page lists them all so nothing is lost between boards.',
    steps: [
      'Open a request to see its reference and notes.',
      'Add concepts or annotations.',
      'Mark it done when the design is settled.',
    ],
    terms: [],
  },
  budget: {
    purpose: 'What the wardrobe is estimated to cost, and what has been invoiced.',
    about: 'Estimates come from your own rate card applied to the costumes; nothing is priced by a model. Enter invoices as they arrive to see estimate against actual.',
    steps: [
      'Enter your rates on the Costume Workspace rate card, if you have not yet.',
      'Read the estimate against what has been invoiced, costume by costume.',
      'Record invoices as they come in and watch the variance.',
    ],
    terms: ['costume-span'],
  },
  vendors: {
    purpose: 'The tailors and suppliers this production works with.',
    about: 'A directory you keep yourself: who you work with, and which costumes each of them is making. The app does not rate or vouch for anyone here.',
    steps: [
      'Add a tailor or supplier.',
      'Assign them the costumes they are making.',
      'Use the list to see who is making what.',
    ],
    terms: [],
  },
  'tailor-requests': {
    purpose: 'Everything your team has sent to workshops, with their replies.',
    about: 'Every guide, glossary, moodboard pick, pattern, raw-material list, inventory dispatch, budget and shipment sent from a workshop’s profile is a request here, with its conversation. Counts are of the requests listed; nothing is estimated.',
    steps: [
      'Open a workshop in the Tailor Network and send from one of its tabs, or start a new request here.',
      'Open a request to read the conversation and reply, with images or PDFs attached.',
      'Move its status along as the workshop works, or use the orders board.',
    ],
    terms: [],
  },
  breakdown: {
    purpose: 'Print the master breakdown and each character’s costume plot.',
    about: 'Printable sheets built from the parsed script and your costume records. Scene numbers are the script’s own; where the script has none, the sheet says the number is a position.',
    steps: [
      'Choose the master breakdown or a character’s plot.',
      'Check it on screen.',
      'Print it, or save it as a PDF from the print dialog.',
    ],
    terms: ['scene-number', 'eighths', 'spec-script', 'story-day'],
  },
  reports: {
    purpose: 'A summary of this draft: scenes, pages, cast and story days.',
    about: 'Totals read straight from the parsed script. Where a figure cannot be worked out — a shooting-day estimate with no pace set, say — the page says so instead of guessing.',
    steps: [
      'Pick the draft.',
      'Read the totals and what each one is counted from.',
      'Set a pace if you want shooting days estimated.',
    ],
    terms: ['eighths', 'story-day', 'open-transition'],
  },
  history: {
    purpose: 'Every change made to the breakdown, and who made it.',
    about: 'Merges, added scenes, costume splits and story-day answers are all logged here. The log is what keeps your edits attached to the right scenes when the script is re-parsed.',
    steps: [
      'Pick the draft.',
      'Read changes newest first.',
      'Open a change to see which scenes it touched.',
    ],
    terms: ['scene-key', 'draft'],
  },
  projects: {
    purpose: 'Create, rename and switch productions.',
    about: 'Each production has its own scripts, cast and costumes. The production you are in is shown at the top of the sidebar.',
    steps: [
      'Create a production, or pick one from the list.',
      'Switch to it.',
      'Rename it — the name heads every printed sheet.',
    ],
    terms: [],
  },
  houses: {
    purpose: 'The production houses your productions belong to.',
    about: 'A list of production houses. A production picks its house from here, so the same house is never entered twice.',
    steps: [
      'Add a production house.',
      'Pick it on the Productions page.',
      'Retire a house you no longer work with.',
    ],
    terms: [],
  },
  content: {
    purpose: 'The kinds of production, and which productions are each kind.',
    about: 'A short fixed list — feature, series and so on — with the productions using each one.',
    steps: [
      'Read which type each production is.',
      'Change a production’s type on the Productions page.',
      'Come back here to check the grouping.',
    ],
    terms: [],
  },
  settings: {
    purpose: 'How this organisation is set up.',
    about: 'Settings that exist today, and nothing more: which model provider writes moods and briefs, and organisation details.',
    steps: [
      'Check which provider is active.',
      'Change organisation details.',
      'Save.',
    ],
    terms: ['provenance'],
  },
  merchandise: {
    purpose: 'Design merchandise from the production’s own artwork.',
    about: 'Collections of products printed with designs from this production’s references and garments.',
    steps: [
      'Create a collection.',
      'Add products and place designs on them.',
      'Group products into bundles.',
    ],
    terms: [],
  },
  students: {
    purpose: 'Study a real breakdown workflow, using the same tools.',
    about: 'The Students workspace is the same product arranged for learning: the library, study boards and glossary, plus the designer pages to practise on.',
    steps: [
      'Start in the Library to see real material.',
      'Make a study board around a question.',
      'Look up any word in the Glossary.',
    ],
    terms: ['slugline', 'cue', 'eighths'],
  },
  'student-library': {
    purpose: 'Reference images, cast and costumes, collected for study.',
    about: 'Everything here is read from the production — the same records the designer pages use.',
    steps: [
      'Pick a category.',
      'Open an item to read it.',
      'Pin what you want to a study board.',
    ],
    terms: [],
  },
  'student-moodboards': {
    purpose: 'Study boards: a question, a brief, a palette and sources.',
    about: 'A study board is your own, built around a question you are investigating. It is separate from the production’s moodboards.',
    steps: [
      'Create a board and write its question.',
      'Add keywords, a palette and sources.',
      'Present it when it is ready.',
    ],
    terms: [],
  },
  'student-glossary': {
    purpose: 'The words used in screenplays and costume breakdowns.',
    about: 'The same vocabulary the parser and the rest of the app use.',
    steps: [
      'Find the word.',
      'Read its definition.',
      'Hover a dotted-underlined word anywhere in the app for the same definition.',
    ],
    terms: [],
  },
};

export function helpFor(key: string): PageHelp | undefined {
  return HELP[key];
}
