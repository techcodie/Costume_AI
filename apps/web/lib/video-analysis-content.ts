/**
 * SIR'S VIDEO ANALYSIS — the page's words (his 10 December "Video analysis · Content Studio", and what his
 * 7 December steps still do on it), kept here so a unit test can read every sentence for a claim the page must
 * not make (unit/video-analysis.test.ts).
 *
 * Three kinds of thing sit on this page and each says which it is: what is COUNTED from the person's own text
 * ("counted, no AI"), what the PERSON marked, named, captured or tagged, and what a MODEL wrote, under the
 * model's name and the day it wrote it. None is ever shown in another's place. His page simulates a whole
 * pipeline (scene cuts, people tracking, garment reading with a confidence); none of that runs here, and the
 * page says so rather than imitating it.
 *
 * No React here.
 */

/** His header line and his note strip, said of what this page really does. */
export const VA_HEAD = {
  title: 'Video analysis',
  sub: 'Content Studio',
  note: 'Your video plays in this browser and is not uploaded; frames you capture are kept as the studio’s pictures. Scenes, names, looks and garment tags are marked by you. The summary and the speaker estimate are written by a model and say so.',
} as const;

/** His "What you do in each tab", said of what each tab does here. */
export const VA_TAB_NOTES: readonly (readonly [string, string])[] = [
  ['Analyse', 'Add the video and its transcript, run the analysis, and see the checklist and counts.'],
  ['Script', 'Read the transcript beside the video; a line with a time plays from there. Mark scenes and capture frames here.'],
  ['Name characters', 'Give each speaker label a real name; it updates everywhere.'],
  ['Costumes', 'Number the looks on your frames and tag their garments; see who wears which look, scene by scene.'],
  ['Scene boards', 'A costume board for each scene you marked: its frames, garment tags and remarks.'],
  ['Mood board', 'The frames you pushed, one folder per scene.'],
  ['Wish list', 'Sort saved scenes and frames into your own folders.'],
];

/** The stages the Analyse button runs, in order (his checklist, `STAGES`, for what this page really performs). */
export const VA_STAGES = [
  { key: 'save', label: 'Save the video and the transcript' },
  { key: 'count', label: 'Read the times and the speaker labels (counted, no AI)' },
  { key: 'an', label: 'Summary, themes and key moments (written by a model)' },
  { key: 'spk', label: 'How many people speak (a model’s estimate)' },
] as const;
export type VaStageKey = (typeof VA_STAGES)[number]['key'];

/** His "How it works" (`PIPE`): each step, what it does here, and who does it. */
export const VA_HOW: readonly { title: string; body: string; who: string }[] = [
  { title: 'Video', body: 'Your file plays in this browser and is not uploaded; only its name is kept. A YouTube video plays from YouTube, kept by its id.', who: 'Your browser' },
  { title: 'Transcript', body: 'Paste it, import .srt / .vtt / .txt, bring one from Video transcription, or let the browser listen while the video plays. A time like [01:23] lets a line play the video from there.', who: 'You' },
  { title: 'Counts', body: 'Lines, times and speaker labels are counted from the transcript by fixed rules.', who: 'Counted, no AI' },
  { title: 'Summary and speaker estimate', body: 'A model reads the saved transcript, writes a summary, themes and key moments, and estimates how many people speak. Both are labelled as the model’s.', who: 'A model' },
  { title: 'Names', body: 'A name typed for a speaker label replaces the label in every tab.', who: 'You' },
  { title: 'Scenes', body: 'You mark where each scene starts while you watch. Nothing cuts the video by itself.', who: 'You' },
  { title: 'Frames', body: 'The browser draws the picture on screen and keeps it as one of the studio’s pictures.', who: 'Your browser' },
  { title: 'Looks and garment tags', body: 'You number each frame’s look and tag its garments by category, type, colour, pattern and fabric. Nothing is tagged automatically.', who: 'You' },
  { title: 'Boards, mood board and wish list', body: 'A board for each scene, the frames you push, and folders of scenes and frames, kept for the studio.', who: 'Kept for the studio' },
];

/** His "Limits and rules", for this page. */
export const VA_LIMITS: readonly string[] = [
  'Nothing here finds scenes, people or garments in the picture by itself: you mark and tag them.',
  'A frame cannot be taken from a YouTube video: YouTube does not let a page read its pictures. Choose the file to take frames.',
  'The video file is not kept: choose it again on another visit to play it here.',
  'A line plays the video only where the transcript gives it a time.',
  'Only analyse videos you have the right to use.',
];

export const VA_COPY = {
  counted: 'Counted from your text, no AI.',
  fileStays: 'The file stays in your browser: it plays here and is not uploaded. Only its name is saved.',
  fileGone: 'The video file played in your browser and was not kept. Choose it again to play it here.',
  ytNote: 'The video plays from YouTube. Only its eleven-character id is saved.',
  ytBad: 'That does not look like a YouTube link.',
  noVideo: 'No video yet. Add one in step 1.',
  transcriptHelp: 'One line per utterance. Optional form: [01:23] VESNA: text. Times let a line play the video; labels name the speakers.',
  listenNote: 'Listening uses the microphone, so it hears the video through your speakers. Your browser turns the sound into words (Chrome and Edge use their own speech service). It is rough: check the text and add the speaker labels yourself.',
  importNone: 'No transcripts in Video transcription yet.',
  needTranscript: 'Add a transcript first.',
  runSaves: 'The model reads what is saved: running saves your changes first.',
  stale: 'The transcript has changed since this was written. Run the analysis again to read the new one.',
  /*
   * The figure the run recorded: one request to a free AI service holds less
   * than the 24,000 a run otherwise reads (packages/llm VIDEO_TRANSCRIPT_CHARS,
   * his `trim(V.tr, 24000)`). An answer from before runs recorded it read 24,000.
   */
  trimmed: (readChars: number | null): string =>
    `The transcript is longer than the model reads at once: it read the first ${(readChars ?? 24_000).toLocaleString('en-GB')} characters.`,
  modelNone: 'Nothing written by a model yet. Run the analysis.',
  gate: 'Save the analysis in step 1 first',
  noLines: 'No transcript yet. Add one in step 1.',
  noLinesMatch: 'No lines match.',
  untimed: 'This transcript has no times, so a line cannot move the video. Write times like [01:23] at the start of the lines.',
  ytFrames: 'A frame cannot be taken from a YouTube video: YouTube does not let a page read its pictures. Choose the file in step 1 to take frames.',
  namesHelp: 'A name typed here replaces the speaker label in every tab.',
  namesNone: 'No speaker labels in the transcript. Write lines as "VESNA: text" and each label becomes a speaker to name.',
  framesNone: 'No frames yet. Capture them in the Script tab while the video plays.',
  looksHelp: 'Click a frame to number its look and tag its garments.',
  plotNoScenes: 'Mark scenes in the Script tab to see looks scene by scene.',
  boardsNone: 'No scenes marked yet. Mark where each scene starts in the Script tab.',
  boardNone: 'No board yet for this scene. Create the costume board to see its frames.',
  boardEmpty: 'No frames in this scene yet. Capture frames in the Script tab while this scene plays.',
  moodNone: 'Nothing pushed yet',
  moodHow: 'Tag a frame’s garments on a scene board, then push it here.',
  wishEmpty: 'Empty.',
  tagManual: 'Tagged by you. Nothing reads garments from the picture.',
  garmentWordsNone: 'No garment words in the transcript.',
  scriptAsk: 'Write a new script from this video, in any format. A model writes it from what you choose below.',
  scriptPlaceholder: 'The script appears here. You can edit it.',
  scriptEdited: 'Edited since.',
  unsaved: 'Not saved',
  saved: 'Saved',
  newDraft: 'New analysis, not saved yet',
} as const;

/**
 * "Insert example": a fitting-room exchange written for this page, in the corpus's anonymised names. His file's
 * example used another script's names, which are not copied here.
 */
export const VA_EXAMPLE = [
  '[00:02] VESNA: The wool coat is too heavy for the market.',
  '[00:08] DRAGUTIN MILOSAVLJEVIC: Then try the linen jacket, the one with the torn cuff.',
  '[00:15] VESNA: It reads too clean on camera. Age it, and add a scarf.',
  '[00:23] DRAGUTIN MILOSAVLJEVIC: A scarf in that heat? People will ask why.',
  '[00:31] VESNA: Good. Let them ask.',
].join('\n');

/** His "Use as input" choices for the script writer, and what each needs before it can be chosen. */
export const VA_INPUTS = [
  { key: 'transcript', label: 'Transcript' },
  { key: 'analysis', label: 'Analysis' },
  { key: 'speakers', label: 'Speaker estimate' },
] as const;

/** Every sentence above, for the unit test that reads them. */
export const VA_ALL_COPY: readonly string[] = [
  ...Object.values(VA_HEAD),
  ...VA_TAB_NOTES.flatMap(([a, b]) => [a, b]),
  ...VA_STAGES.map((s) => s.label),
  ...VA_HOW.flatMap((h) => [h.title, h.body, h.who]),
  ...VA_LIMITS,
  // A sentence built from a figure is read with the figure a run that read all 24,000 would give it.
  ...Object.values(VA_COPY).map((c) => (typeof c === 'string' ? c : c(null))),
  ...VA_INPUTS.map((i) => i.label),
];
