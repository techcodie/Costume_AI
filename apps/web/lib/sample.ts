/**
 * THE BUNDLED SAMPLE SCRIPT — an original short screenplay written for this
 * product, with invented names, at `public/samples/`. One constant so Home,
 * Scene Studio and the e2e test name the same file.
 *
 * What it contains is asserted by `tests/sample-script.spec.ts` against the
 * parser's own output, never by reading the text: 10 scenes, 5 speaking
 * characters, two story days (a NIGHT scene followed by a DAY one), two NIGHT
 * scenes back to back, and one action line where a character "changes into"
 * a costume.
 */
export const SAMPLE_SCRIPT = {
  path: '/samples/the-alteration.fountain',
  filename: 'the-alteration.fountain',
  /** As the parser counts them. If the file changes, these change with it. */
  scenes: 10,
  speakingCharacters: 5,
} as const;
