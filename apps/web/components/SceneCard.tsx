/**
 * The scene card, rebuilt around what the parser produces.
 *
 * The prototype's card was 178px wide of which 134px was a stock photograph —
 * three quarters of it carrying no information, and worse, carrying something
 * that LOOKS like information. A photo of *a* war room on a card reading
 * INT. WAR ROOM - NIGHT is the confident-looking placeholder this product
 * refuses everywhere else.
 *
 * Removing it is what makes room for the eighths, the page range, the presence
 * flags and the scene kind — every one of which is real, measured, and exists
 * because a specific failure forced it into being.
 */
import { MOOD, type MoodTag } from '../lib/tokens';
import type { Scene } from '../lib/api';
import {
  SCENE_KIND_LABEL, formatEighths, formatPages, formatSetting, formatTimeOfDay, splitCast,
} from '../lib/format';

export function SceneCard({
  scene, selected, onSelect, showNumbers,
}: {
  scene: Scene;
  selected: boolean;
  onSelect: () => void;
  /**
   * Does this SCRIPT number its scenes at all?
   *
   * "no scene no." repeated on 84 cards is noise — it says the same thing 84
   * times about the document, not about the scene. When the script numbers
   * nothing, the format strip says so once and this line disappears. When SOME
   * scenes are numbered, it stays per card, because then a missing number is
   * information about that scene.
   */
  showNumbers: boolean;
}): React.ReactElement {
  if (scene.omitted) {
    return <OmittedCard scene={scene} selected={selected} onSelect={onSelect} />;
  }

  const setting = formatSetting(scene);
  const time = formatTimeOfDay(scene);
  const pages = formatPages(scene);
  const eighths = formatEighths(scene.eighths);
  const { present, voiceOnly } = splitCast(scene);
  const kind = SCENE_KIND_LABEL[scene.sceneKind];

  return (
    <article
      className={`scene-card${selected ? ' is-selected' : ''}`}
      data-testid="scene-card"
      data-scene-id={scene.id}
      data-omitted="false"
      onClick={onSelect}
    >
      <header className="scene-card__top">
        {/* AS PRINTED. 47, 47A. Never invented, never renumbered — the sequence
            is locked at the shooting schedule and every department references
            it. */}
        {showNumbers ? (
          <span className="scene-card__number" data-testid="scene-number">
            {scene.displayNumber ?? <span className="scene-card__unnumbered">no number</span>}
          </span>
        ) : (
          <span className="scene-card__index" data-testid="scene-number">#{scene.index + 1}</span>
        )}
        {scene.revisionMarked ? (
          <span className="scene-card__revision" title="A line in this scene carries a revision mark">
            ✳
          </span>
        ) : null}
      </header>

      <h3 className="scene-card__slug" data-testid="scene-slug" title={scene.slug}>{scene.slug}</h3>

      {/* The KIND only. The other locations an intercut plays at are a
          scheduling fact and they belong in the panel, spelled out — on a 178px
          card the full heading wrapped to four lines and swallowed the summary
          it was meant to annotate. A card is a summary; the panel is the
          document. The count is kept here so the card still says there is more
          to read. */}
      {kind !== undefined ? (
        <div className="scene-card__kind" data-testid="scene-kind" title={
          scene.intercutWith.length > 0
            ? `Also plays at ${scene.intercutWith.join(' and ')}`
            : undefined
        }>
          {kind}
          {scene.sceneKind === 'intercut' && scene.intercutWith.length > 0 ? (
            <span className="scene-card__intercut">
              {' '}↔ {scene.intercutWith.length}
            </span>
          ) : null}
        </div>
      ) : null}

      <dl className="scene-card__facts">
        {setting !== null ? (
          <div className="scene-card__fact">
            <dt>Setting</dt>
            <dd>{setting}</dd>
          </div>
        ) : null}

        {time !== null ? (
          <div className="scene-card__fact">
            <dt>Time</dt>
            <dd data-testid="scene-time">
              {time.text}
              {/* An inherited value is only as good as the chain behind it, and
                  one bad link propagates forward silently. Marked so a reader
                  can tell a stated NIGHT from a carried-over one. */}
              {time.inherited ? (
                <span className="scene-card__inherited" title="Carried from the previous scene">
                  {' '}↩
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}

        {pages !== null ? (
          <div className="scene-card__fact">
            <dt>{pages.printed ? 'Page' : 'Page (physical)'}</dt>
            <dd data-testid="scene-pages">{pages.text}</dd>
          </div>
        ) : null}

        {eighths !== null ? (
          <div className="scene-card__fact">
            <dt>Length</dt>
            <dd data-testid="scene-eighths">
              {eighths}
              {/* NEVER without its source. An estimate presented as a
                  measurement is a day of shooting nobody costed. */}
              <span
                className={`scene-card__eighths-source is-${scene.eighthsSource ?? 'unknown'}`}
                data-testid="eighths-source"
              >
                {scene.eighthsSource === 'measured' ? 'meas.' : 'est.'}
              </span>
            </dd>
          </div>
        ) : null}
      </dl>

      <div className="scene-card__cast" data-testid="scene-cast">
        {present.length === 0 && voiceOnly.length === 0 ? (
          <span className="scene-card__nocast">no speaking cast</span>
        ) : null}
        {present.map((cue) => (
          <span key={cue} className="scene-card__cue">{cue}</span>
        ))}
        {/* Heard, not seen — needs no costume. The single most expensive thing
            a flat "5 detected" count hides from a costume supervisor. */}
        {voiceOnly.map((cue) => (
          <span
            key={cue}
            className="scene-card__cue is-voice"
            data-testid="voice-only"
            title="Voice only — heard, not seen. Needs no costume."
          >
            {cue} <span aria-hidden="true">◌</span>
            <span className="visually-hidden"> (voice only, needs no costume)</span>
          </span>
        ))}
      </div>

      <MoodSlot
        moodTag={scene.metadata?.moodTag ?? scene.moodTag}
        moodLabel={scene.metadata?.moodLabel ?? scene.moodLabel}
        declined={scene.metadata?.moodDeclined ?? false}
        analysed={scene.metadata !== null}
      />
    </article>
  );
}

/**
 * The mood slot, EMPTY.
 *
 * Nothing has analysed anything: scene_analyses has no rows, and no provider
 * has quota. So this renders "not analysed" and reserves the space.
 *
 * Rendered as coloured monospace TEXT and never as a filled chip — the
 * prototype's best decision, kept deliberately. A chip needs a background
 * colour even when empty, and a grey chip reads as an answer. Bare text leaves
 * a visible hole, which is the honest shape of "we do not know yet".
 */
function MoodSlot(
  { moodTag, moodLabel, declined, analysed }:
  { moodTag: string | null; moodLabel: string | null; declined: boolean; analysed: boolean },
) {
  /**
   * THREE STATES, NOT TWO, and the distinction is the whole point of storing
   * `mood_declined` separately.
   *
   *   a mood            the model assigned one
   *   DECLINED          the model said "no mood here" — an ANSWER
   *   not analysed      nothing has run — an ABSENCE
   *
   * Collapsing the last two would make "the model considered this scene and
   * found nothing to say" look identical to "nobody has asked yet", which is
   * the same conflation the mood-hallucination check exists to prevent.
   */
  if (moodTag === null || !(moodTag in MOOD)) {
    if (analysed && declined) {
      return (
        <div className="scene-card__mood is-declined" data-testid="scene-mood" data-mood="declined">
          no mood — declined
        </div>
      );
    }
    return (
      <div className="scene-card__mood is-empty" data-testid="scene-mood" data-mood="none">
        not analysed
      </div>
    );
  }
  return (
    <div
      className="scene-card__mood"
      data-testid="scene-mood"
      data-mood={moodTag}
      style={{ color: MOOD[moodTag as MoodTag] }}
    >
      {moodLabel ?? moodTag}
    </div>
  );
}

/**
 * OMITTED — a locked scene number with no content.
 *
 * It must appear in the breakdown, because the NUMBER is load-bearing: the
 * schedule, the call sheets and every department's paperwork reference it, and
 * a gap in the sequence reads as a parser failure. But there is nothing to
 * design, nothing to cost and no shooting day.
 *
 * So: quieter, clearly deliberate, unmistakably present. Not an error, not a
 * blank, and never silently dropped.
 */
function OmittedCard({
  scene, selected, onSelect,
}: {
  scene: Scene;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <article
      className={`scene-card scene-card--omitted${selected ? ' is-selected' : ''}`}
      data-testid="scene-card"
      data-scene-id={scene.id}
      data-omitted="true"
      onClick={onSelect}
    >
      <header className="scene-card__top">
        <span className="scene-card__number" data-testid="scene-number">
          {scene.displayNumber ?? '—'}
        </span>
      </header>
      <div className="scene-card__omitted-mark" data-testid="omitted-mark">OMITTED</div>
      <p className="scene-card__omitted-note">
        The number is kept because the schedule references it. Nothing to design or cost.
      </p>
    </article>
  );
}
