/**
 * SIR'S VIDEO ANALYSIS — the page's words (his 7 December Content Studio), kept
 * here so a unit test can read every sentence for a claim the page must not
 * make (unit/video-analysis.test.ts).
 *
 * Two kinds of figure sit on this page and each says which it is: what is
 * COUNTED from the person's own text ("Counted from your text, no AI"), and
 * what a MODEL wrote, under the model's name and the day it wrote it. Neither
 * is ever shown in the other's place.
 *
 * No React here.
 */

/** His module switch (`MODS`): Content Studio's three research modules, each its own address. */
export const VA_MODULES = [
  { key: 'scene', label: 'Scene Research', href: '/scene-research', sub: 'Read the script scenes through story and the brain' },
  { key: 'design', label: 'Design Mapping', href: '/scene-research?mod=design', sub: 'Design thinking, idea maps and psychology' },
  { key: 'video', label: 'Video Analysis', href: '/video-analysis', sub: 'Transcribe, analyse and rewrite a video' },
] as const;

/** His "What each step does", for the five steps after the video. */
export const VA_STEP_NOTES: readonly (readonly [string, string])[] = [
  ['Transcript', 'Paste, import .srt / .vtt / .txt, bring one from Video transcription, or listen while it plays.'],
  ['Analysis', 'Summary, themes, tone, structure and key moments, written by a model and labelled as the model’s.'],
  ['Speakers', 'Who spoke and how much, counted from your labels; beside it, a model’s estimate.'],
  ['Garments', 'Garments mentioned in the transcript, counted from your text.'],
  ['Script', 'A model writes a new script from it in any format, and revises it with your remarks.'],
];

export const VA_COPY = {
  intro: 'Upload or link a video, then transcribe it, analyse it, count speakers and garments, and write a new script from it.',
  counted: 'Counted from your text, no AI.',
  fileStays: 'The file stays in your browser: it plays here and is not uploaded. Only its name is saved.',
  fileGone: 'The video file played in your browser and was not kept. Choose it again to play it here.',
  ytNote: 'The video plays from YouTube. Only its eleven-character id is saved.',
  ytBad: 'That does not look like a YouTube link.',
  noVideo: 'No video yet. Choose a file or add a link.',
  needTranscript: 'Add a transcript first (step 2).',
  transcriptHelp: 'One line per utterance. Optional form: [01:23] VESNA: text. Times and speaker labels unlock the charts and the speaker counts.',
  listenNote: 'Listening uses the microphone, so it hears the video through your speakers. Your browser turns the sound into words (Chrome and Edge use their own speech service). It is rough: check the text and add the speaker labels yourself.',
  listenOff: 'Live listening is not available in this browser.',
  lengthUnknown: 'Length and pace need times in the transcript, or an uploaded video’s own length.',
  analysisAsk: 'Summary, themes, tone, structure, key moments and notes for the costume designer. A model reads the saved transcript and writes them.',
  analysisNone: 'No analysis yet.',
  speakersAsk: 'A model reads the wording and estimates how many people speak. It is an estimate, shown beside your labels and never in their place.',
  speakersNone: 'No estimate yet.',
  labelsNone: 'No labels in the transcript. Write lines as "VESNA: text" to count who speaks.',
  garmentsSeen: 'Not available yet. Reading garments from the video’s pictures needs a model that reads images, and the app does not send pictures to one yet. The garment words on the left are counted from your transcript.',
  garmentsNone: 'No garment words in the transcript.',
  scriptAsk: 'Tell the model what you want to make out of this video.',
  scriptNeeds: 'Add a transcript first. The analysis and the speaker estimate make the script better, but they are optional.',
  scriptPlaceholder: 'The script appears here. You can edit it.',
  stale: 'The transcript has changed since this was written. Run it again to read the new one.',
  /* 24,000 is packages/llm VIDEO_TRANSCRIPT_CHARS, his `trim(V.tr, 24000)`. */
  trimmed: 'The transcript is longer than the model reads at once: it read the first 24,000 characters.',
  scriptEdited: 'Edited since.',
  importNone: 'No transcripts in Video transcription yet.',
  unsaved: 'Not saved',
  saved: 'Saved',
  newDraft: 'New analysis, not saved yet',
  savedNone: 'Nothing saved in this studio yet. Save an analysis and it is listed here.',
  runSaves: 'The model reads what is saved: running it saves your changes first.',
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

/** His "Use as input" choices, and what each needs before it can be chosen. */
export const VA_INPUTS = [
  { key: 'transcript', label: 'Transcript' },
  { key: 'analysis', label: 'Analysis' },
  { key: 'speakers', label: 'Speaker estimate' },
] as const;

/** Every sentence above, for the unit test that reads them. */
export const VA_ALL_COPY: readonly string[] = [
  ...VA_MODULES.flatMap((m) => [m.label, m.sub]),
  ...VA_STEP_NOTES.flatMap(([a, b]) => [a, b]),
  ...Object.values(VA_COPY),
  ...VA_INPUTS.map((i) => i.label),
];
