/**
 * THE "corrected" MARK — one component, so it reads the same on every screen.
 *
 * Drawn beside any heading fact a person corrected (see lib/heading-correction).
 * The visible word is the claim; the title says what the script says. What a
 * screen reader hears is what is drawn — the mark's words, and the script's
 * words wherever they are drawn too — never a different sentence.
 *
 * `full` writes the script's words out in the line where there is room (the
 * scene panel). Where there is not (a frame's caption), they are still in the
 * markup and the stylesheet prints them: paper has no tooltip, and the printed
 * key promises they are beside the mark.
 */
import { correctedSentence, scriptSays, shownHeading, type Correctable, type Shown } from '../lib/heading-correction';

export function CorrectedMark({
  script, full = false, testId = 'corrected-mark',
}: {
  script: string | null;
  full?: boolean;
  testId?: string;
}): React.ReactElement {
  return (
    <span
      className={`scene-mark scene-mark--corrected${full ? ' is-full' : ''}`}
      data-testid={testId}
      title={correctedSentence(script)}
    >
      <span aria-hidden="true">✎ </span>corrected
      <span className="scene-mark__script"> — {scriptSays(script)}</span>
    </span>
  );
}

/**
 * A scene's heading as a line of text: the corrected one with its mark, or the
 * script's own. For the places that name a scene by its heading in passing
 * ("New scene after 12 · INT. WAR ROOM - NIGHT").
 */
export function HeadingWithMark({ scene, empty }: { scene: Correctable; empty: string }): React.ReactElement {
  const shown = shownHeading(scene);
  return (
    <>
      {shown.value.trim() === '' ? empty : shown.value}
      {shown.corrected ? <> <CorrectedMark script={shown.script} /></> : null}
    </>
  );
}

/**
 * One heading fact — INT/EXT, a place, a time — as a cell or a line: the value
 * to show (from `shownIntExt` / `shownLocation` / `shownTime`) and, when a
 * person corrected it, the mark. `script` overrides what the mark says the
 * script says (a time carried from the scene before: `scriptTimeWords`).
 */
export function FactWithMark({
  shown, script, empty, testId,
}: {
  shown: Shown;
  script?: string | null;
  empty: string;
  testId?: string;
}): React.ReactElement {
  return (
    <>
      {shown.value === null || shown.value === '' ? empty : shown.value}
      {shown.corrected ? <> <CorrectedMark script={script === undefined ? shown.script : script} testId={testId} /></> : null}
    </>
  );
}
