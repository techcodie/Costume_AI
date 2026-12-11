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
 *
 * ── THIS CARD SHOWS PARSER OUTPUT ONLY. NO MOOD, NO SETTING. ──
 *
 * The mood slot used to live here and has been removed, because the flow
 * changed underneath it: parse -> the user reviews and edits the scene list ->
 * THEN the model runs. At the point this card is on screen the LLM has not run
 * and cannot have run, so a mood slot here could only ever say "not analysed"
 * — a permanently empty field that teaches a reader to ignore it.
 *
 * The prototype shows mood on these cards because it depicts a LATER state of
 * the same screen. Pulling it forward into a step that precedes the model is
 * the same over-claim as labelling a deterministic breakdown "AI-generated".
 * Mood and setting come back when there is a screen that follows the model;
 * ScenePanel still renders them for a scene that has been analysed.
 */
import type { Scene } from '../lib/api';
import {
  SCENE_KIND_LABEL, formatEighths, formatPages, formatTimeOfDay, splitCast,
} from '../lib/format';
import { SceneQuickLook } from './SceneQuickLook';

/**
 * Names a card can always show in full. A name takes one row at most (long
 * ones end in "…"), and the card has room for two rows, so two names always
 * fit. Past that the card keeps one row of names and prints how many speak,
 * so a crowd scene (a wedding, a courtroom) keeps its heading, stays inside
 * its card, and a name the card had no room for is never read as absent.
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
   * `blockedReason` is non-null when this card CANNOT join the current
   * selection. It is rendered, not hidden: a card that silently refuses to
   * tick is indistinguishable from a broken one, and the reason ("not adjacent
   * to the selection") is the whole answer.
   */
  merge?: {
    checked: boolean;
    blockedReason: string | null;
    onToggle: () => void;
  };
  /**
   * Per-card actions, or undefined in merge mode where the card is a checkbox
   * and nothing else. Approving is a per-scene decision, so it belongs on the
   * scene rather than in a toolbar that acts on whatever is selected.
   */
  actions?: {
    busy: boolean;
    onApprove: () => void;
    onReanalyse: () => void;
  };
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

  const time = formatTimeOfDay(scene);
  const pages = formatPages(scene);
  const eighths = formatEighths(scene.eighths);
  const { present, voiceOnly } = splitCast(scene);
  const speaking = present.length + voiceOnly.length;
  const kind = SCENE_KIND_LABEL[scene.sceneKind];

  return (
    <article
      className={
        `scene-card${selected ? ' is-selected' : ''}`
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
      /* The heading's time of day, as the parser resolved it: the teacher's design colours a card by it (studio-ss-app.css). */
      data-tod={(scene.timeOfDay ?? '').toLowerCase()}
      data-int-ext={(scene.intExt ?? '').toLowerCase()}
      {...(merge === undefined ? {} : {
        'data-checked': merge.checked ? 'true' : 'false',
        'data-blocked': merge.blockedReason === null ? 'false' : 'true',
      })}
      onClick={merge === undefined ? onSelect : merge.onToggle}
    >
      {merge !== undefined ? (
        <label className="scene-card__check" data-testid="merge-check">
          <input
            type="checkbox"
            checked={merge.checked}
            disabled={merge.blockedReason !== null}
            onChange={merge.onToggle}
            onClick={(e) => e.stopPropagation()}
            /* THE `#` IS THE MARKER, and the accessible name dropped it. The
               visible card renders `#3` for an unnumbered scene; this said
               "Select scene 3", which a screen-reader user cannot tell from a
               production's own scene 3. A spec script has no scene numbers, so
               that is every scene on it. */
            aria-label={`Select scene ${scene.displayNumber ?? `#${scene.index + 1}`} for merging`}
          />
          {/* The refusal is SPOKEN. A tick that does nothing looks broken. */}
          {merge.blockedReason !== null ? (
            <span className="scene-card__blocked" data-testid="merge-blocked">
              {merge.blockedReason}
            </span>
          ) : null}
        </label>
      ) : null}

      <header className="scene-card__top">
        {/* ADDED SCENES ARE NOT THE SCRIPT. A user's invented sequence and a
            scene the parser found are different kinds of fact, and a card that
            renders them alike is claiming the script says something it does
            not. Marked before the number, which is the first thing read. */}
        {scene.origin === 'added' ? (
          <span className="scene-card__added" data-testid="scene-added" title="Added by hand — not in the script">
            ADDED
          </span>
        ) : null}
        {scene.approvedAt !== null ? (
          <span
            className="scene-card__approved"
            data-testid="scene-approved"
            title={`Approved ${scene.approvedAt}`}
          >
            ✓
          </span>
        ) : null}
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
            <dt>Page</dt>
            <dd>
              <span data-testid="scene-pages">{pages.text}</span>
              {/* WHICH PAGE SPACE, beside the number the way eighths carry their
                  source. As a label, "Page (physical)" wrapped to two lines in a
                  40px column; the fact is unchanged — the printed number is
                  unmarked, our physical index never is. */}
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

        {/* NOT IN THE SCRIPT, so there is no length to state. "unmeasurable"
            is not a missing value to be filled in later by the parser — the
            parser will never have anything to measure. Rendered as its own
            row rather than omitted, because a silently absent Length row
            reads as "we forgot" and this is a fact about the scene. */}
        {scene.eighthsSource === 'unmeasurable' ? (
          <div className="scene-card__fact">
            <dt>Length</dt>
            <dd data-testid="scene-eighths" className="scene-card__unmeasurable">
              not in the script
            </dd>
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

      <div
        className={`scene-card__cast${speaking > CAST_SHOWN_IN_FULL ? ' scene-card__cast--crowd' : ''}`}
        data-testid="scene-cast"
      >
        {present.length === 0 && voiceOnly.length === 0 ? (
          <span className="scene-card__nocast">no speaking cast</span>
        ) : null}
        {/* One line per name, cut with "…" when long; the full name is its tooltip. */}
        {present.map((cue) => (
          <span key={cue} className="scene-card__cue" title={cue}>{cue}</span>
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
      {speaking > CAST_SHOWN_IN_FULL ? (
        <p className="scene-card__castcount" data-testid="scene-cast-count" title="Open the scene to see every name">
          {speaking} speaking in all
        </p>
      ) : null}

      {actions !== undefined ? (
        <div className="scene-card__actions" onClick={(e) => e.stopPropagation()}>
          {/* Approving is idempotent from the user's side but not from the
              log's — a second approval is a second entry with a later
              timestamp, which is a fact worth keeping, so the control simply
              disappears once approved rather than toggling. */}
          {scene.approvedAt === null ? (
            <button
              type="button"
              className="scene-card__action"
              data-testid="approve"
              disabled={actions.busy}
              onClick={actions.onApprove}
            >
              Approve
            </button>
          ) : (
            <span className="scene-card__action is-done" data-testid="approved-at">
              approved
            </span>
          )}
          {/* Re-analyze: one scene, and the cost of one scene. Only offered
              where there is something to replace. */}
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

      {/* WHAT WENT INTO THIS SCENE, when it is a merge. The number alone
          ("9M") does not say which scenes it covers, and that is exactly what
          a costume director checking a call sheet needs. */}
      {scene.isMerged && scene.mergedFrom !== null ? (
        <p className="scene-card__merged" data-testid="scene-merged-from">
          <span className="scene-card__merged-label">Merged:</span>{' '}
          {scene.mergedFrom.map((c) => c.location ?? c.slug).join(' + ')}
          {/* Adjacent in the document, not on the page. The pages between hold
              something the parser gave to neither, so the range is wider than
              the content. Said out loud rather than left in the range. */}
          {scene.pageContiguous === false ? (
            <span className="scene-card__pagegap" data-testid="scene-page-gap">
              {' '}· pages not contiguous
            </span>
          ) : null}
        </p>
      ) : null}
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
