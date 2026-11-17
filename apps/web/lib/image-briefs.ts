/**
 * THE IMAGE WORKSPACE'S BRIEFS (preview36 "Image workspace", `renderIW`): a
 * reference picture with numbered markers, a note for each, the words of the
 * image wanted, and a size — everything an image service or an illustrator
 * would be given.
 *
 * Generating the image is the AI half and is not connected (decision D13): the
 * design drew a stand-in "render" on a canvas and saved it as generated, which
 * is not copied. A brief is kept in this browser until briefs have a table.
 *
 * A MARKER'S NUMBER IS ITS IDENTITY. It is given when the marker is placed and
 * never changes: removing marker 1 leaves marker 2 as 2, because the number is
 * drawn on the picture and written in the prompt, and a downloaded copy of
 * either must still mean the same marker.
 *
 * No React here.
 */
export const IMAGE_BRIEFS = 'image-briefs';
export const MAX_MARKERS = 9;
export const IMAGE_SIZES: readonly { value: string; label: string }[] = [
  { value: '512', label: '512 px' },
  { value: '1024', label: '1024 px' },
  { value: '2048', label: '2048 px' },
  { value: '4096', label: '4096 px' },
];

export interface Marker {
  id: string;
  /** Given once, when placed; never renumbered. */
  n: number;
  /** Where on the picture, as a percentage of its width and height. */
  x: number;
  y: number;
  note: string;
}

export interface ImageBrief {
  id: string;
  /** The brief's own copy of its reference picture in this browser, or '' when it has none. */
  referenceFileId: string;
  referenceName: string;
  markers: Marker[];
  /** The highest marker number ever given on this brief, so a removed number is not given again after a reload. */
  highestMarker: number;
  prompt: string;
  size: string;
  savedAt: string;
}

/** The number the next marker gets: one more than the highest given, so a removed number is never reused. */
export function nextMarkerNumber(markers: readonly Marker[], highestGiven: number): number {
  return Math.max(highestGiven, ...markers.map((m) => m.n)) + 1;
}

/** The whole prompt: the words typed or said, then each marker's note by its number. */
export function composePrompt(prompt: string, markers: readonly Marker[]): string {
  const notes = [...markers]
    .filter((m) => m.note.trim() !== '')
    .sort((a, b) => a.n - b.n)
    .map((m) => `[Marker ${m.n}: ${m.note.trim()}]`);
  return [prompt.trim(), ...notes].filter((x) => x !== '').join(' ');
}

/** What a brief is called in a list: its words, else its picture's name. */
export function briefTitle(b: Pick<ImageBrief, 'prompt' | 'referenceName'>): string {
  const words = b.prompt.trim();
  if (words !== '') return words.length > 80 ? `${words.slice(0, 80)}…` : words;
  return b.referenceName === '' ? 'A brief with no words yet' : b.referenceName;
}

/** A percentage, kept to one decimal place and inside the picture. */
export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / whole) * 1000) / 10));
}
