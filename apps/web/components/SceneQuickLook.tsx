/**
 * The hover quick-look: the scene's real text, without leaving the board.
 *
 * ── WHY THE BODY IS THE PARSER'S, VERBATIM ──
 *
 * This is the first place a costume director reads the actual scene while
 * scanning, and the whole product rests on the breakdown being what the page
 * says. A summarised or paraphrased body here would be the model doing the
 * parser's job in the one place nobody would check it.
 *
 * ── AND WHY IT IS NEVER SILENTLY TRUNCATED ──
 *
 * The panel fades at its bottom edge, which is a VISUAL affordance saying
 * "there is more" — not a cut. The full text is one click away in the detail
 * panel and the fade is CSS over a scrollable region, so nothing is removed
 * from the DOM. A preview that quietly drops the second half of a scene is how
 * a costume gets missed, and it looks identical to a short scene.
 *
 * ── KEYBOARD, NOT HOVER-ONLY ──
 *
 * Opens on focus as well as hover, and the card is focusable. A board that can
 * only be read with a mouse is a board half the crew cannot read.
 */
import { MOOD, type MoodTag } from '../lib/tokens';
import type { Scene } from '../lib/api';
import { splitCast } from '../lib/format';
import { sceneLabel } from '../lib/entities';
import { HeadingWithMark } from './CorrectedMark';

/** One line of the scene, classified by the parser. */
function BodyLine({ element }: { element: { type: string; text: string } }): React.ReactElement {
  const { type, text } = element;
  if (type === 'character') {
    return <span className="ql__cue">{text}</span>;
  }
  if (type === 'dialogue') {
    return <span className="ql__dialogue">{text}</span>;
  }
  if (type === 'parenthetical') {
    return <span className="ql__paren">{text}</span>;
  }
  if (type === 'transition' || type === 'super') {
    return <span className="ql__transition">{text}</span>;
  }
  // Action, and anything the parser could not place. Italic, per the mock.
  return <span className="ql__action">{text}</span>;
}

/** `scriptNumbersScenes`: does the WHOLE script print any scene number — from the caller's full list, never this one scene. */
export function SceneQuickLook({ scene, scriptNumbersScenes }: { scene: Scene; scriptNumbersScenes: boolean }): React.ReactElement {
  const { present, voiceOnly } = splitCast(scene);
  const analysed = scene.metadata !== null;
  const mood = scene.metadata?.moodTag ?? null;

  return (
    <div className="ql" data-testid="quick-look" role="tooltip">
      <header className="ql__head">
        <span className="ql__number">
          {sceneLabel(scene, scriptNumbersScenes)}
        </span>
        <span className="ql__slug"><HeadingWithMark scene={scene} empty="" /></span>
        {scene.origin === 'added' ? (
          <span className="ql__added" data-testid="ql-added">ADDED — not in the script</span>
        ) : null}
      </header>

      {/* A merged scene says so, and says what went into it. Without this the
          preview of 9M looks like a scene the script contains. */}
      {scene.isMerged && scene.mergedFrom !== null ? (
        <p className="ql__merged" data-testid="ql-merged">
          Merged from {scene.mergedFrom.map((c) => c.displayNumber ?? c.slug).join(' + ')}
        </p>
      ) : null}

      <div className="ql__facts">
        {/*
          ANALYSIS EITHER EXISTS OR IT DOES NOT, and an empty mood chip is the
          worst of both: it reserves space for an answer, which reads as an
          answer that happens to be blank. So when nothing has run, this says
          so in words and shows no chips at all.
        */}
        {analysed ? (
          <>
            {mood !== null && mood in MOOD ? (
              <span
                className="ql__mood"
                data-testid="ql-mood"
                style={{ color: MOOD[mood as MoodTag] }}
              >
                {scene.metadata?.moodLabel ?? mood}
              </span>
            ) : scene.metadata?.moodDeclined === true ? (
              <span className="ql__mood is-declined" data-testid="ql-mood">no mood — declined</span>
            ) : null}
            {scene.metadata?.settingType !== null && scene.metadata?.settingType !== undefined ? (
              <span className="ql__setting" data-testid="ql-setting">
                {scene.metadata.settingType}
              </span>
            ) : null}
          </>
        ) : (
          <span className="ql__unanalysed" data-testid="ql-unanalysed">
            not analysed — parser data only
          </span>
        )}
        <span className="ql__cast" data-testid="ql-cast">
          {present.length + voiceOnly.length === 0
            ? 'no speaking cast'
            : `${present.length} speaking${voiceOnly.length > 0 ? ` · ${voiceOnly.length} voice only` : ''}`}
        </span>
      </div>

      {/*
        The parser's own text. Scrollable and faded at the foot: the fade says
        there is more, and nothing is removed from the DOM to produce it.
      */}
      <div className="ql__body" data-testid="ql-body">
        {scene.bodyElements.length === 0 ? (
          <span className="ql__action">{scene.body}</span>
        ) : (
          scene.bodyElements.map((element, i) => (
            <BodyLine key={`${i}-${element.text.slice(0, 12)}`} element={element} />
          ))
        )}
      </div>
      <p className="ql__more">Click the card to read the whole scene</p>
    </div>
  );
}
