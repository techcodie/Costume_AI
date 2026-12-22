/**
 * One scene as a FRAME of the filmstrip — sir's Scene Studio card (his `s2`,
 * 2 and 10 December 2026): a picture band on top, a caption underneath.
 *
 * ── THE PICTURE BAND IS THE SCENE'S OWN FACTS, NOT A PICTURE ──
 *
 * The prototype's card spent three quarters of itself on a stock photograph,
 * which looks like information and is not. Sir's band carries no photograph
 * either: a colour for the time of day, the scene's number large, an
 * "INT · NIGHT" chip and the speaking cast as initial circles. Every one of
 * those is the parser's, and lib/scene-frame.ts decides each of them once:
 *
 * - the colour comes from the time of day the PARSER resolved; a heading that
 *   prints none gets a plain band, never a guessed one;
 * - the number is the printed one, or `#N` — our count, marked as ours — on a
 *   script that prints none. Never renumbered after an add or a merge;
 * - the circles are the people in the scene who speak, seen or heard
 *   off-screen. A voice is counted, not drawn: it needs no costume and has no
 *   face in the scene.
 *
 * ── THIS FRAME SHOWS PARSER OUTPUT ONLY. NO MOOD, NO SETTING. ──
 *
 * The flow is parse -> the user reviews and edits the scene list -> THEN the
 * model runs. At the point this frame is on screen the model has not run, so a
 * mood slot here could only ever say "not analysed". The panel shows mood for
 * a scene that has been analysed.
 */
import type { Scene } from '../lib/api';
import { SCENE_KIND_LABEL, formatPages, splitCast } from '../lib/format';
import {
  NO_HEADING, approveRefusal, bandName, castCircles, chipCorrection, chipLead, frameChip, frameLabel, frameTone, lengthText,
  readLines, scriptOf, spokenLabel, type FrameLabel,
} from '../lib/scene-frame';
import { shownHeading, shownTime, withCorrectedText } from '../lib/heading-correction';
import { CorrectedMark } from './CorrectedMark';

/**
 * Names a caption can always show in full: two rows of names. Past that it
 * keeps one row and says how many speak, so a crowd scene (a wedding, a
 * courtroom) keeps its heading inside its frame, and a name the frame had no
 * room for is never read as absent.
 */
const CAST_SHOWN_IN_FULL = 2;

export function SceneCard({
  scene, selected, onSelect, showNumbers, merge, actions,
}: {
  scene: Scene;
  selected: boolean;
  onSelect: () => void;
  /**
   * Merge mode, or undefined when the board is in normal mode.
   *
   * `blockedReason` is non-null when this scene CANNOT join the current
   * selection. It is rendered, not hidden: a box that silently refuses to tick
   * is indistinguishable from a broken one.
   */
  merge?: {
    checked: boolean;
    blockedReason: string | null;
    onToggle: () => void;
  };
  /**
   * Per-scene actions, or undefined in merge mode where the frame is a
   * checkbox and nothing else. Approving is a per-scene decision, so it
   * belongs on the scene rather than in a toolbar.
   */
  actions?: {
    busy: boolean;
    onApprove: () => void;
    onReanalyse: () => void;
  };
  /**
   * Does this SCRIPT number its scenes at all? When it numbers nothing, every
   * label is our `#N`; when it numbers some, an unnumbered scene says so.
   */
  showNumbers: boolean;
}): React.ReactElement {
  const label = frameLabel(scene, showNumbers);
  const approveRefused = approveRefusal(scene);
  if (scene.omitted) {
    return <OmittedCard scene={scene} selected={selected} onSelect={onSelect} label={label} />;
  }

  const pages = formatPages(scene);
  const length = lengthText(scene);
  const { present, voiceOnly } = splitCast(scene);
  const cast = castCircles(scene);
  const kind = SCENE_KIND_LABEL[scene.sceneKind];
  const chip = frameChip(scene);
  /* A person's correction to the heading, where there is one — marked wherever it is drawn. */
  const chipFix = chipCorrection(scene);
  const shown = shownHeading(scene);
  const read = readLines(scene.bodyElements);
  const heading = shown.value.trim() === '' ? null : shown.value;
  /* What the band button is called: the caption's label and heading, then
     whatever the band shows that the heading does not say — the name replaces
     the band's contents, so a screen reader hears what the eye reads. */
  const name = bandName(scene, label);
  const blockedId = `merge-blocked-${scene.id}`;
  const crowd = cast.speaking > CAST_SHOWN_IN_FULL;

  const band = (
    <>
      <span className="scene-frame__top">
        <span className="scene-frame__chips">
          {chip !== null ? (
            <span className="scene-frame__chip" data-testid="frame-chip">
              {/* "DAY 12 · INT": the story day the heading prints, then its side. */}
              {chipLead(chip)}
              {chipLead(chip) !== '' && chip.time !== null ? ' · ' : null}
              {chip.time !== null ? (
                <span data-testid="scene-time">
                  {chip.time}
                  {/* A carried-over time is only as good as the chain behind it. */}
                  {chip.inherited ? <span className="scene-card__inherited" title="Carried from the previous scene"> ↩</span> : null}
                </span>
              ) : null}
              {chipFix !== null ? <> <CorrectedMark script={chipFix.script} testId="frame-chip-corrected" /></> : null}
            </span>
          ) : null}
          {/* ADDED SCENES ARE NOT THE SCRIPT. A person's invented scene and a
              scene the parser found are different kinds of fact. */}
          {scene.origin === 'added' ? (
            <span className="scene-card__added" data-testid="scene-added" title="Added by hand — not in the script">
              ADDED
            </span>
          ) : null}
          {/* The KIND only; where else an intercut plays is spelled out in the panel. */}
          {kind !== undefined ? (
            <span
              className="scene-card__kind"
              data-testid="scene-kind"
              title={scene.intercutWith.length > 0 ? `Also plays at ${scene.intercutWith.join(' and ')}` : undefined}
            >
              {kind}
              {scene.sceneKind === 'intercut' && scene.intercutWith.length > 0 ? (
                <span className="scene-card__intercut"> ↔ {scene.intercutWith.length}</span>
              ) : null}
            </span>
          ) : null}
        </span>
        <span className="scene-frame__marks">
          {scene.approvedAt !== null ? (
            <span className="scene-card__approved" data-testid="scene-approved" title={`Approved ${scene.approvedAt}`}>
              ✓ Approved
            </span>
          ) : null}
          {scene.revisionMarked ? (
            <span className="scene-card__revision" title="A line in this scene carries a revision mark">✳</span>
          ) : null}
        </span>
      </span>

      {/* Sir's big faint number. The readable label is in the caption. */}
      {label.missing ? null : (
        <span className={`scene-frame__big${label.ours ? ' is-ours' : ''}`} aria-hidden="true">{label.text}</span>
      )}

      {cast.circles.length > 0 ? (
        <span className="scene-frame__cast" aria-hidden="true">
          {cast.circles.map((c) => (
            <span key={c.key} className={`scene-frame__av is-t${c.tone}`} data-script={scriptOf(c.name) ?? undefined}>
              {c.initials}
            </span>
          ))}
          {cast.more > 0 ? <span className="scene-frame__av is-more">+{cast.more}</span> : null}
        </span>
      ) : null}

      {/* SIR'S HOVER READ: the opening of the scene, verbatim, in the parser's
          own line types. It says where the rest is, so a cut is never silent.
          Hidden from assistive technology — the panel is the reading. */}
      {read.lines.length > 0 ? (
        <span className="scene-frame__read" aria-hidden="true" data-script={scriptOf(scene.body) ?? undefined}>
          {read.lines.map((line) => (
            <span key={line.at} className={`scene-frame__line is-${line.type}`}>{line.text}</span>
          ))}
          <span className="scene-frame__readmore">Open the scene to read it all</span>
        </span>
      ) : null}
    </>
  );

  return (
    <article
      className={
        `scene-card scene-frame${selected ? ' is-selected' : ''}`
        + `${merge === undefined ? '' : ' is-merge-mode'}`
        + `${merge?.checked === true ? ' is-checked' : ''}`
        + `${merge !== undefined && merge.blockedReason !== null ? ' is-blocked' : ''}`
        + `${scene.isMerged ? ' is-merged' : ''}`
        + `${scene.origin === 'added' ? ' is-added' : ''}`
        + `${scene.approvedAt === null ? '' : ' is-approved'}`
      }
      data-testid="scene-card"
      data-scene-id={scene.id}
      data-omitted="false"
      data-merged={scene.isMerged ? 'true' : 'false'}
      data-origin={scene.origin}
      data-approved={scene.approvedAt === null ? 'false' : 'true'}
      /* The heading's time of day as the parser resolved it, and the tone it gives the band. */
      data-tod={(scene.timeOfDay ?? '').toLowerCase()}
      data-tone={frameTone(shownTime(scene).value)}
      data-corrected={shown.corrected ? 'true' : 'false'}
      data-int-ext={(scene.intExt ?? '').toLowerCase()}
      {...(merge === undefined ? {} : {
        'data-checked': merge.checked ? 'true' : 'false',
        'data-blocked': merge.blockedReason === null ? 'false' : 'true',
      })}
      onClick={merge === undefined ? onSelect : merge.onToggle}
    >
      {/* The band is the frame's one control: a button that opens the scene,
          reached by Tab and pressed with Enter or Space — its click bubbles to
          the frame's own handler, so there is no second one. In merge mode the
          checkbox is the control and the band is only a picture. */}
      {merge === undefined ? (
        <button
          type="button"
          className="scene-frame__pic"
          aria-label={name}
          aria-current={selected ? 'true' : undefined}
        >
          {band}
        </button>
      ) : (
        <div className="scene-frame__pic">{band}</div>
      )}

      <div className="scene-frame__caption">
        <b className={`scene-frame__label${label.ours ? ' is-ours' : ''}${label.missing ? ' is-missing' : ''}`}>
          {label.missing ? null : 'Scene '}
          {/* AS PRINTED. 47, 47A. Never invented, never renumbered. */}
          <span data-testid="scene-number" {...(label.ours ? { 'data-from': 'position', title: 'Our count — this script prints no scene numbers' } : {})}>
            {label.text}
          </span>
        </b>

        <h3
          className="scene-card__slug"
          data-testid="scene-slug"
          title={heading === null ? undefined : withCorrectedText(shown)}
          data-script={scriptOf(scene.slug) ?? undefined}
        >
          {heading ?? <span className="scene-frame__missing">{NO_HEADING}</span>}
        </h3>
        {shown.corrected ? <CorrectedMark script={shown.script} testId="scene-slug-corrected" /> : null}

        <dl className="scene-card__facts">
          {pages !== null ? (
            <div className="scene-card__fact">
              <dt>Page</dt>
              <dd>
                <span data-testid="scene-pages">{pages.text}</span>
                {/* WHICH PAGE SPACE: the printed number is unmarked, our physical index never is. */}
                {pages.printed ? null : (
                  <span
                    className="scene-card__page-source"
                    data-testid="scene-page-space"
                    title="Physical page: counted from the start of the file. This script prints no page number here."
                  >
                    phys.
                  </span>
                )}
              </dd>
            </div>
          ) : null}
          <div className="scene-card__fact">
            <dt>Length</dt>
            {length.kind === 'measured' || length.kind === 'estimated' ? (
              <dd data-testid="scene-eighths">
                {length.text}
                {/* NEVER without its source. An estimate shown as a measurement is a day nobody costed. */}
                <span className={`scene-card__eighths-source is-${scene.eighthsSource ?? 'unknown'}`} data-testid="eighths-source">
                  {length.source}
                </span>
              </dd>
            ) : (
              <dd data-testid="scene-eighths" data-state={length.kind} className="scene-card__unmeasurable">
                {length.text}
              </dd>
            )}
          </div>
        </dl>

        <div
          className={`scene-card__cast${crowd ? ' scene-card__cast--crowd' : ''}`}
          data-testid="scene-cast"
          data-script={scriptOf(scene.characters.map((c) => c.cue).join(' ')) ?? undefined}
        >
          {present.length === 0 && voiceOnly.length === 0 ? (
            <span className="scene-card__nocast">no speaking cast</span>
          ) : null}
          {/* `data-cue` is the parser's cue whole, so a name cut short by its box still compares exactly. */}
          {present.map((cue, i) => (
            <span key={`${cue}~${i}`} className="scene-card__cue" title={cue} data-cue={cue}>{cue}</span>
          ))}
          {/* Heard, not seen — needs no costume. */}
          {voiceOnly.map((cue, i) => (
            <span
              key={`${cue}~v${i}`}
              className="scene-card__cue is-voice"
              data-testid="voice-only"
              data-cue={cue}
              title="Voice only — heard, not seen. Needs no costume."
            >
              {cue} <span aria-hidden="true">◌</span>
              <span className="visually-hidden"> (voice only, needs no costume)</span>
            </span>
          ))}
        </div>
        {crowd ? (
          <p className="scene-card__castcount" data-testid="scene-cast-count" title="Open the scene to see every name">
            {cast.speaking} speaking in all
          </p>
        ) : null}

        {/* WHAT WENT INTO THIS SCENE, when it is a merge — what a costume
            director checking a call sheet needs. */}
        {scene.isMerged && scene.mergedFrom !== null ? (
          <p
            className="scene-card__merged"
            data-testid="scene-merged-from"
            title={scene.mergedFrom.map((c) => c.location ?? c.slug).join(' + ')}
          >
            <span className="scene-card__merged-label">Merged:</span>{' '}
            {scene.mergedFrom.map((c) => c.location ?? c.slug).join(' + ')}
            {/* Adjacent in the document, not on the page. Said, not left in the range. */}
            {scene.pageContiguous === false ? (
              <span className="scene-card__pagegap" data-testid="scene-page-gap"> · pages not contiguous</span>
            ) : null}
          </p>
        ) : null}

        {merge !== undefined ? (
          /* The label stops its own click: the checkbox inside it toggles once,
             and the frame's handler must not toggle it a second time. */
          <label className="scene-card__check" data-testid="merge-check" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={merge.checked}
              disabled={merge.blockedReason !== null}
              onChange={merge.onToggle}
              /* The visible words come first, then the scene's label exactly as
                 the caption spells it — `#3` stays `#3`. */
              aria-label={`Include in merge: ${spokenLabel(label)}`}
              aria-describedby={merge.blockedReason !== null ? blockedId : undefined}
            />
            <span className="scene-card__check-text" aria-hidden="true">Include in merge</span>
            {/* The refusal is SPOKEN. A tick that does nothing looks broken. */}
            {merge.blockedReason !== null ? (
              <span className="scene-card__blocked" data-testid="merge-blocked" id={blockedId}>{merge.blockedReason}</span>
            ) : null}
          </label>
        ) : null}

        {actions !== undefined ? (
          <div className="scene-card__actions" onClick={(e) => e.stopPropagation()}>
            {/* The control disappears once approved rather than toggling: a
                second approval is a second log entry. */}
            {/* An added scene's Approve is drawn refused, and says why to the
                eye (title) and to a screen reader (its name) alike. */}
            {scene.approvedAt === null ? (
              <button
                type="button"
                className="scene-card__action"
                data-testid="approve"
                disabled={actions.busy || approveRefused !== null}
                title={approveRefused ?? undefined}
                aria-label={approveRefused === null ? undefined : `Approve ${spokenLabel(label)}: ${approveRefused}`}
                onClick={actions.onApprove}
              >
                Approve
              </button>
            ) : (
              <span className="scene-card__action is-done" data-testid="approved-at">
                approved
              </span>
            )}
            {/* One scene, and the cost of one scene. Only where there is something to replace. */}
            {scene.metadata !== null ? (
              <button
                type="button"
                className="scene-card__action"
                data-testid="reanalyse"
                disabled={actions.busy}
                onClick={actions.onReanalyse}
              >
                Re-analyze
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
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
  scene, selected, onSelect, label,
}: {
  scene: Scene;
  selected: boolean;
  onSelect: () => void;
  /** The scene's label, from the same rule every frame uses: drawn, and said. */
  label: FrameLabel;
}) {
  const name = spokenLabel(label);
  return (
    <article
      className={`scene-card scene-card--omitted${selected ? ' is-selected' : ''}`}
      data-testid="scene-card"
      data-scene-id={scene.id}
      data-omitted="true"
      onClick={onSelect}
    >
      <header className="scene-card__top">
        <button type="button" className="scene-card__omitted-open" aria-label={`${name}, omitted`} aria-current={selected ? 'true' : undefined}>
          <span
            className="scene-card__number"
            data-testid="scene-number"
            {...(label.ours ? { 'data-from': 'position', title: 'Our count — this script prints no scene numbers' } : {})}
          >
            {label.text}
          </span>
        </button>
      </header>
      <div className="scene-card__omitted-mark" data-testid="omitted-mark">OMITTED</div>
      <p className="scene-card__omitted-note">
        The number is kept because the schedule references it. Nothing to design or cost.
      </p>
    </article>
  );
}
