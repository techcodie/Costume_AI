/**
 * The scene detail panel. Where the script is actually READ.
 *
 * This sits where the prototype's "scene plate" was. That plate was cut because
 * it was a video scrubber, a timecode and a colour palette over data that does
 * not exist — and cutting it was right about the video and wrong about the
 * panel. A card is a summary. Until this existed there was nowhere in the
 * product to read the scene at all, which for a costume director is the primary
 * thing: the text is what the costume is inferred from.
 *
 * Everything here comes from what is already stored. Nothing is inferred and
 * nothing is a placeholder.
 */
import { Fragment } from 'react';

import { attributeSpeech, characterFraming, cueIdentity } from '@costume/screenplay-parser/speech';

import { runsOf } from '../lib/character-script';
import { MOOD, type MoodTag } from '../lib/tokens';
import type { BodyElement, Scene } from '../lib/api';
import { FRAMING_LABEL, SCENE_KIND_LABEL } from '../lib/format';
import {
  NO_HEADING, castCircles, chipLead, frameChip, frameLabel, frameTone, lengthText, scriptOf, spokenLabel, unreadFact,
} from '../lib/scene-frame';
import { breakdownKeyOf } from '../lib/scene-keys';
// ── heading corrections (✎ Edit scene) ──
import { chipCorrection } from '../lib/scene-frame';
import { scriptTimeWords, shownHeading, shownIntExt, shownLocation, shownTime } from '../lib/heading-correction';
import { CorrectedMark } from './CorrectedMark';

/**
 * The three type treatments the prototype used in its hover overlay, reused.
 *
 * They were the best thing in it: a cue in accent-coloured tracked caps,
 * a parenthetical in italic, dialogue in the serif at a readable size. That is
 * how a screenplay reads on paper and it is why the distinction is legible at a
 * glance rather than requiring a legend.
 *
 * The TYPE comes from the parser, never from inspecting the words. See
 * migrations/0006 for why that classification is stored.
 */
const ELEMENT_CLASS: Record<BodyElement['type'], string> = {
  character: 'script__cue',
  // Set apart from a cue DELIBERATELY, because on the page they are identical
  // and that is the whole problem. A superimposed date rendered in cue styling
  // reads as somebody about to speak.
  super: 'script__super',
  parenthetical: 'script__paren',
  dialogue: 'script__dialogue',
  action: 'script__action',
  transition: 'script__transition',
  shot: 'script__shot',
  unknown: 'script__action',
};

export function ScenePanel({
  scene, previous, hasSceneNumbers, onSelectText, tagBar, storyDayBar, highlight = null, nav, editScene,
}: {
  scene: Scene;
  /** The scene before this one in document order — what an inherited time came FROM. */
  previous: Scene | null;
  hasSceneNumbers: boolean;
  /**
   * What the user highlighted in the script, or null when they cleared it.
   *
   * The panel reports the selection and does nothing with it. Tagging is an
   * operation on the breakdown and belongs where the other operations are
   * issued; a panel that wrote to the log would be a second place edits come
   * from.
   */
  onSelectText?: (text: string | null) => void;
  /** Rendered under the script. Supplied by the studio, which owns the log. */
  tagBar?: React.ReactNode;
  /**
   * The story-day question, when this scene has one. Same arrangement as
   * `tagBar` and for the same reason: correcting a story day is an operation on
   * the breakdown, and a panel that wrote to the log would be a second place
   * edits come from.
   *
   * Placed ABOVE the script rather than below it. The question is about the
   * transition INTO this scene, so it belongs where the heading is — a reader
   * scrolling to the end of the text to find out whether a night passed has
   * already read the scene without knowing.
   */
  storyDayBar?: React.ReactNode;
  /**
   * The roster key of the character the studio is narrowed to, or null. Their
   * lines are marked in the script — by the parser's own attribution, the
   * same rule the character scripts page uses, so the two cannot disagree.
   */
  highlight?: string | null;
  /**
   * Sir's ‹ Prev and Next › under his player: the scenes either side of this
   * one ON THE SHEET, by id. Null at an end. There is deliberately no "3 of
   * 40": that is our position, and read beside a scene number it reads as one.
   */
  nav?: {
    prev: Scene | null;
    next: Scene | null;
    onPick: (scene: Scene) => void;
  };
  /** ✎ Edit scene: the heading-correction control, supplied by the studio, which owns the log. */
  editScene?: React.ReactNode;
}): React.ReactElement {
  const length = lengthText(scene);
  /* The same label, chip, tone and circles the scene's frame on the strip shows. */
  const label = frameLabel(scene, hasSceneNumbers);
  const chip = frameChip(scene);
  const circles = castCircles(scene);
  /* A person's correction to the heading, where there is one: drawn with its mark, never in place of the script's silently. */
  const shown = shownHeading(scene);
  const heading = shown.value.trim() === '' ? null : shown.value;
  const fixedSide = shownIntExt(scene);
  const fixedPlace = shownLocation(scene);
  const fixedTime = shownTime(scene);
  const chipFix = chipCorrection(scene);
  /* A heading fact the parser did not read: said as not read, never as absent from the script. */
  const unread = unreadFact(scene);
  const kind = SCENE_KIND_LABEL[scene.sceneKind];
  const present = scene.characters.filter((c) => c.physicallyPresent);
  const voiceOnly = scene.characters.filter((c) => !c.physicallyPresent);
  /* Seen, or heard from outside the frame: read from the scene's own cues — never from the extensions' union. */
  const offScreen = present.filter((c) => characterFraming(scene.bodyElements, c) === 'off-screen');
  /*
   * WHO SAYS EACH LINE, per the parser's rule. Used twice: to mark the
   * narrowed-to character's lines, and to count each cast member's dialogue
   * here — a count the API stores but does not send, and that this rule
   * reproduces exactly (speech-agrees-with-the-roster.test.ts).
   */
  const speakers = attributeSpeech(scene.bodyElements);
  const linesBy = new Map<string, number>();
  scene.bodyElements.forEach((element, i) => {
    const who = speakers[i];
    if (element.type === 'dialogue' && who !== null && who !== undefined) {
      linesBy.set(who, (linesBy.get(who) ?? 0) + 1);
    }
  });

  /**
   * The two page spaces, side by side.
   *
   * They disagree routinely and must never be reconciled: an extract beginning
   * on printed page 22 has pageStart 1. Showing only one hides the fact; showing
   * both without saying so makes it look like a bug.
   */
  const printed = scene.printedPageStart !== null && scene.printedPageStart !== ''
    ? `${scene.printedPageStart}${
        scene.printedPageEnd && scene.printedPageEnd !== scene.printedPageStart
          ? `–${scene.printedPageEnd}` : ''}`
    : null;
  const physical = scene.pageStart !== null
    ? `${scene.pageStart}${
        scene.pageEnd !== null && scene.pageEnd !== scene.pageStart ? `–${scene.pageEnd}` : ''}`
    : null;
  const spacesDisagree = printed !== null && physical !== null && printed !== physical;

  return (
    <section className="panel-scene" data-testid="scene-panel" data-scene-id={scene.id}>
      {/* SIR'S PLAYER PLATE, without the player: the selected scene as a large
          frame in the same colour, chip and circles as its frame on the strip.
          Every fact on it is said in words below — the label and heading, the
          ADDED and Approved flags, the Heading rows, the cast — so it is hidden
          from assistive technology rather than read twice. There is no video:
          none has been attached to any scene, and an empty player would be a
          placeholder that looks like a feature. */}
      <div className="panel-scene__plate" data-tone={frameTone(fixedTime.value)} aria-hidden="true" data-testid="panel-plate">
        <span className="panel-scene__plate-chips">
          {chip !== null ? (
            <span className="panel-scene__plate-chip">
              {[chipLead(chip), chip.time].filter((x) => x !== null && x !== '').join(' · ')}{chip.inherited ? ' ↩' : ''}
              {chipFix !== null ? ' ✎' : ''}
            </span>
          ) : null}
          {scene.origin === 'added' ? <span className="panel-scene__plate-chip is-added">ADDED</span> : null}
          {scene.approvedAt !== null ? <span className="panel-scene__plate-chip is-approved">✓ Approved</span> : null}
        </span>
        {label.missing ? null : <span className="panel-scene__plate-big">{label.text}</span>}
        {circles.circles.length > 0 ? (
          <span className="panel-scene__plate-cast">
            {circles.circles.map((c) => (
              <span key={c.key} className={`scene-frame__av is-t${c.tone}`}>{c.initials}</span>
            ))}
            {circles.more > 0 ? <span className="scene-frame__av is-more">+{circles.more}</span> : null}
          </span>
        ) : null}
      </div>

      <header className="panel-scene__head">
        <div className="panel-scene__ident">
          {label.ours ? (
            /* THE FRAME'S `#N`, so the panel names the scene the frame above it
               does. Toned down and marked as ours — this script numbers
               nothing, and an accent number would read as the production's. */
            <span
              className="panel-scene__number is-ours"
              data-testid="panel-number"
              data-from="position"
              title="Our count — this script prints no scene numbers"
            >
              {label.text}
            </span>
          ) : (
            <span className="panel-scene__number" data-testid="panel-number">
              {/* The frame's own words for it — one spelling of one fact. */}
              {label.missing ? <em>{label.text}</em> : label.text}
            </span>
          )}
          <h2 className="panel-scene__slug" data-testid="panel-slug" data-script={scriptOf(scene.slug) ?? undefined}>
            {heading ?? <span className="scene-frame__missing">{NO_HEADING}</span>}
          </h2>
          {shown.corrected ? <CorrectedMark script={shown.script} full testId="panel-slug-corrected" /> : null}
        </div>
        <div className="panel-scene__flags">
          {scene.omitted ? <span className="flag flag--omitted">OMITTED</span> : null}
          {/* The plate's chips, in words: the plate is hidden from a screen reader. */}
          {scene.origin === 'added' ? (
            <span className="flag flag--added" data-testid="panel-added">Added by hand · not in the script</span>
          ) : null}
          {scene.approvedAt !== null ? (
            <span className="flag flag--approved" data-testid="panel-approved"><span aria-hidden="true">✓</span> Approved</span>
          ) : null}
          {scene.revisionMarked ? (
            <span className="flag flag--revision" data-testid="panel-revision">
              ✳ REVISED
            </span>
          ) : null}
          {kind !== undefined ? (
            <span className="flag flag--kind" data-testid="panel-kind">{kind}</span>
          ) : null}
          {/* Sir's 10 December button: the Look studio, opened on THIS scene by its key — never its position. */}
          <a
            className="panel-scene__look"
            data-testid="panel-look-studio"
            href={`/scene/looks?${new URLSearchParams({ script: scene.scriptId, scene: breakdownKeyOf(scene), step: 'costumes' }).toString()}`}
          >
            <span aria-hidden="true">✦</span> Scene intelligence &amp; Look studio
          </a>
        </div>
        {nav !== undefined ? (
          <div className="panel-scene__nav">
            <button
              type="button"
              className="panel-scene__step"
              data-testid="panel-prev"
              disabled={nav.prev === null}
              aria-label={nav.prev === null ? 'Previous' : `Previous: ${spokenLabel(frameLabel(nav.prev, hasSceneNumbers))}`}
              onClick={() => { if (nav.prev !== null) nav.onPick(nav.prev); }}
            >
              <span aria-hidden="true">‹</span> Previous
            </button>
            <button
              type="button"
              className="panel-scene__step"
              data-testid="panel-next"
              disabled={nav.next === null}
              aria-label={nav.next === null ? 'Next' : `Next: ${spokenLabel(frameLabel(nav.next, hasSceneNumbers))}`}
              onClick={() => { if (nav.next !== null) nav.onPick(nav.next); }}
            >
              Next <span aria-hidden="true">›</span>
            </button>
          </div>
        ) : null}
      </header>

      {editScene}

      {/* An intercut's characters are NOT all at the heading's location. Spelled
          out rather than abbreviated, because it is a scheduling fact: the AD
          needs to know the scene also plays somewhere else. */}
      {scene.sceneKind === 'intercut' && scene.intercutWith.length > 0 ? (
        <p className="panel-scene__intercut" data-testid="panel-intercut">
          This scene also plays at {scene.intercutWith.map((where, i) => (
            <span key={where}>
              {i > 0 ? ' and ' : ''}<b>{where}</b>
            </span>
          ))}. Characters here are not all at the heading&apos;s location.
        </p>
      ) : null}

      {/* The question is about the transition INTO this scene, so it sits with
          the heading rather than at the end of the text. */}
      {storyDayBar}

      <div className="panel-scene__grid">
        {/* ── the script itself. The primary content. ── */}
        <div
          className="panel-scene__script"
          data-testid="panel-script"
          data-script={scriptOf(scene.body) ?? undefined}
          onMouseUp={() => {
            if (onSelectText === undefined) return;
            const text = globalThis.getSelection?.()?.toString().trim() ?? '';
            onSelectText(text === '' ? null : text);
          }}
        >
          {scene.bodyElements.length === 0 ? (
            <p className="panel-scene__nobody">
              {scene.omitted
                ? 'Omitted — the number is kept because the schedule references it, but there is no content.'
                : 'This scene has no body text.'}
            </p>
          ) : (
            /*
             * A narrowed-to character's speeches are marked as BLOCKS — one
             * per speech, as a part is highlighted on paper — while each line
             * still says in `data-mine` whether it is theirs. Without a
             * narrowing there is one run and nothing is wrapped.
             */
            runsOf(scene.bodyElements, (_e, i) => highlight !== null && speakers[i] === highlight)
              .map((run) => {
                const lines = run.items.map(({ item: element, at: i }) => (
                  <p
                    key={`${i}-${element.text.slice(0, 12)}`}
                    className={ELEMENT_CLASS[element.type] ?? 'script__action'}
                    data-element={element.type}
                    {...(highlight === null ? {} : { 'data-mine': run.mine ? 'true' : 'false' })}
                  >
                    {element.text}
                  </p>
                ));
                const first = run.items[0]?.at ?? 0;
                return run.mine
                  ? <div key={`mine-${first}`} className="script__mine">{lines}</div>
                  : <Fragment key={`rest-${first}`}>{lines}</Fragment>;
              })
          )}
          {tagBar}
        </div>

        <aside className="panel-scene__facts">
          <Block title="Heading">
            {/* Said, not dashed — and said as NOT READ: a null is what the parser
                did not read, which is not the same as what the heading prints. */}
            <Row
              label="Int / Ext"
              value={fixedSide.value === null ? <span className="panel-scene__absent">{unread}</span> : (
                <span data-testid="panel-int-ext">
                  {fixedSide.value}
                  {fixedSide.corrected ? <> <CorrectedMark script={fixedSide.script} full testId="panel-int-ext-corrected" /></> : null}
                </span>
              )}
            />
            {/* EVERY segment. Grouping every scene at STATE HOSPITAL is how a
                breakdown is scheduled, and only the first is on the card. */}
            <Row
              label="Location"
              value={
                fixedPlace.parts.length === 0 ? <span className="panel-scene__absent">{unread}</span> : (
                  <span data-testid="panel-location">
                    {fixedPlace.parts.map((part, i) => (
                      <span key={part + i}>
                        {i > 0 ? <span className="sep"> › </span> : null}{part}
                      </span>
                    ))}
                    {fixedPlace.corrected ? <> <CorrectedMark script={fixedPlace.script} full testId="panel-location-corrected" /></> : null}
                  </span>
                )
              }
            />
            <Row
              label="Time"
              value={
                <span data-testid="panel-time">
                  {/* A heading that printed a time the parser would not resolve
                      (a bare LATER, or CONTINUOUS on the first scene) DID print
                      one: "not resolved", then what it printed. With no time
                      read at all it says the time was not read — not that the
                      heading has none, which the parser cannot know. */}
                  {fixedTime.value ?? (
                    <span className="panel-scene__absent" data-testid="panel-time-absent">
                      {scene.timeOfDayRaw === null ? unread : 'not resolved'}
                    </span>
                  )}
                  {!fixedTime.corrected && scene.timeOfDayRaw !== null &&
                   scene.timeOfDayRaw.toUpperCase() !== (scene.timeOfDay ?? '').toUpperCase() ? (
                    <>
                      {' '}<span className="asprinted">as printed: {scene.timeOfDayRaw}</span>
                    </>
                  ) : null}
                  {fixedTime.corrected ? <> <CorrectedMark script={scriptTimeWords(scene)} full testId="panel-time-corrected" /></> : null}
                </span>
              }
            />
            {/* The story day the heading prints, where it prints one — the same
                reading as the frame's chip. Most scripts never print one, so its
                absence is not a fact worth a row. */}
            {chip !== null && chip.day !== null ? (
              <Row label="Story day" value={<span data-testid="panel-story-day">{chipLead({ day: chip.day, intExt: null })}</span>} />
            ) : null}
            {/* Inherited, and FROM WHAT. An inherited value is only as good as
                the chain behind it, and one bad link propagates silently — so
                naming the source is what makes it checkable. */}
            {scene.timeOfDayInherited && !fixedTime.corrected ? (
              <p className="panel-scene__note" data-testid="panel-inherited">
                ↩ Carried from the previous scene
                {previous !== null ? (
                  <> — <b>{previous.slug}</b>{previous.timeOfDay !== null ? ` (${previous.timeOfDay})` : ''}</>
                ) : null}
                . The heading here states a relative time, not an absolute one.
              </p>
            ) : null}
          </Block>

          <Block title="Position">
            <Row
              label="Printed page"
              value={<span data-testid="panel-printed-page">{printed ?? '— none printed'}</span>}
            />
            <Row
              label="Physical page"
              value={<span data-testid="panel-physical-page">{physical ?? '—'}</span>}
            />
            {spacesDisagree ? (
              <p className="panel-scene__note" data-testid="panel-pages-disagree">
                These disagree, which is <b>normal</b> and not an error. The physical index counts
                from the first page we were given; the printed number is what the production
                writes on the page. Extracts and A-pages make them differ. Arithmetic uses the
                physical one; tell a person the printed one.
              </p>
            ) : null}
            <Row
              label="Length"
              value={
                length.kind === 'measured' || length.kind === 'estimated' ? (
                  <span data-testid="panel-eighths">
                    {length.text}
                    <span className={`asource is-${scene.eighthsSource ?? 'unknown'}`}>
                      {length.kind === 'measured' ? 'measured' : 'estimated'}
                    </span>
                  </span>
                ) : (
                  <span className="panel-scene__absent" data-testid="panel-eighths-absent">{length.text}</span>
                )
              }
            />
          </Block>

          <Block title={`Cast · ${scene.characters.length}`}>
            {scene.characters.length === 0 ? (
              <p className="panel-scene__note">No speaking characters in this scene.</p>
            ) : null}
            <ul className="cast" data-testid="panel-cast">
              {[...present, ...voiceOnly].map((c) => {
                const key = cueIdentity(c.cue);
                const lines = c.lineCount ?? (key === null ? undefined : linesBy.get(key) ?? 0);
                const shown = characterFraming(scene.bodyElements, c);
                return (
                  <li
                    key={c.cue}
                    className={`cast__row${c.physicallyPresent ? '' : ' is-voice'}`}
                    data-testid={c.physicallyPresent ? 'cast-present' : 'cast-voice'}
                    data-cue={c.cue}
                    data-framing={shown}
                  >
                    <span className="cast__cue">{c.cue}</span>
                    <span className="cast__ext">
                      {c.extensions.length > 0 ? c.extensions.map((e) => `(${e})`).join(' ') : ''}
                    </span>
                    <span className="cast__state">
                      {FRAMING_LABEL[shown]}
                    </span>
                    {typeof lines === 'number' ? (
                      <span className="cast__lines">{lines} line{lines === 1 ? '' : 's'}</span>
                    ) : null}
                    {/* Their whole part, every scene — the next question after
                        "who is in this one". */}
                    {key !== null ? (
                      <a
                        className="cast__script"
                        data-testid="cast-script"
                        data-key={key}
                        href={`/scene/character?script=${encodeURIComponent(scene.scriptId)}&character=${encodeURIComponent(key)}`}
                        aria-label={`Read ${c.cue}'s script`}
                      >
                        script →
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {voiceOnly.length > 0 ? (
              <p className="panel-scene__note" data-testid="panel-voice-note">
                {voiceOnly.length === 1 ? 'One character is' : `${voiceOnly.length} characters are`}{' '}
                heard but never seen in this scene — <b>no costume is needed</b> for them here.
                (O.S. counts as present: off-screen means out of frame, not absent.)
              </p>
            ) : null}
            {offScreen.length > 0 ? (
              <p className="panel-scene__note" data-testid="panel-offscreen-note">
                {offScreen.length === 1 ? 'One character is' : `${offScreen.length} characters are`}{' '}
                heard off-screen and never seen speaking here — in the scene but out of frame, so they{' '}
                <b>still need a costume</b>.
              </p>
            ) : null}
          </Block>

          {/* THE COSTUME BRIEF. The thing this whole pipeline exists to
              produce, shown in FULL — no truncation, no "read more". A brief a
              designer has to expand is a brief they will skim. */}
          <Block title="Costume brief">
            {scene.metadata === null ? (
              <p className="brief brief__empty" data-testid="panel-brief-empty">
                Not generated. Nothing has analysed this scene.
              </p>
            ) : (
              <>
                <p className="brief" data-testid="panel-brief">
                  {scene.metadata.costumeBrief ?? '(the model returned an empty brief)'}
                </p>
                <div className="panel-scene__note" data-testid="panel-brief-setting">
                  <b>Setting</b> {scene.metadata.settingType ?? '—'}
                  {scene.metadata.weather !== null && scene.metadata.weather !== ''
                    ? <> · <b>Weather</b> {scene.metadata.weather}</> : null}
                  {scene.metadata.backgroundCount > 0
                    ? <> · <b>Background</b> {scene.metadata.backgroundCount}</> : null}
                </div>
                {scene.metadata.continuityNotes.length > 0 ? (
                  <ul className="cast" data-testid="panel-continuity">
                    {scene.metadata.continuityNotes.map((n, i) => (
                      <li key={`${i}-${n.slice(0, 10)}`} className="cast__row">{n}</li>
                    ))}
                  </ul>
                ) : null}
                {/* Provenance travels with the text. A brief with no model and
                    no date beside it is a sentence somebody will quote. */}
                <p className="meta-provenance" data-testid="panel-provenance">
                  {scene.metadata.provider === 'fake'
                    ? '⚠ FAKE PROVIDER — this text was not written by a model. '
                    : ''}
                  {scene.metadata.provider}/{scene.metadata.model} · prompt{' '}
                  {scene.metadata.promptVersion} · parser{' '}
                  {scene.metadata.parserVersion ?? 'unknown'} ·{' '}
                  {scene.metadata.generatedAt.slice(0, 16).replace('T', ' ')}
                </p>
              </>
            )}
          </Block>

          <Block title="Mood">
            {/* Same treatment as the card. Coloured monospace text, never a
                filled chip — an unanalysed scene leaves a visible hole. */}
            {scene.moodTag !== null && scene.moodTag in MOOD ? (
              <>
                <p
                  className="panel-scene__mood"
                  data-testid="panel-mood"
                  style={{ color: MOOD[scene.moodTag as MoodTag] }}
                >
                  {scene.moodLabel ?? scene.moodTag}
                </p>
                {scene.metadata?.moodConfidence != null ? (
                  <div className="factrow">
                    <span className="factrow__label">Confidence</span>
                    <span className="factrow__value" data-testid="panel-mood-confidence">
                      {scene.metadata.moodConfidence.toFixed(2)}
                    </span>
                  </div>
                ) : null}
              </>
            ) : scene.metadata?.moodDeclined === true ? (
              /* DECLINED is an answer. It must not read as "not analysed" —
                 the model considered this scene and found nothing to say. */
              <p className="panel-scene__mood is-empty" data-testid="panel-mood" data-mood="declined">
                no mood — the model declined, saying this scene has no content to carry one
              </p>
            ) : (
              <p className="panel-scene__mood is-empty" data-testid="panel-mood" data-mood="none">
                not analysed — nothing has read this scene for mood yet
              </p>
            )}
          </Block>
        </aside>
      </div>

      {/* Collapsed. Not for daily use — it is what turns "scene 47 is wrong"
          into a fix, by naming the rule that made the boundary. */}
      <details className="panel-scene__diagnostics" data-testid="panel-diagnostics">
        <summary>Diagnostics</summary>
        <dl>
          <div><dt>Boundary rule</dt><dd data-testid="panel-rule">{scene.boundaryRuleId}</dd></div>
          <div><dt>Heading, as read</dt><dd>{scene.slug}</dd></div>
          <div><dt>Document order</dt><dd>{scene.index}</dd></div>
          <div><dt>Scene kind</dt><dd>{scene.sceneKind}</dd></div>
        </dl>
        <p className="panel-scene__note">
          Every boundary is attributable to exactly one rule. If this scene starts in the wrong
          place, that rule id is what makes it fixable for everyone rather than argued about for
          one script.
        </p>
      </details>
    </section>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="factblock">
      <h3 className="factblock__title">{title}</h3>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="factrow">
      <span className="factrow__label">{label}</span>
      <span className="factrow__value">{value}</span>
    </div>
  );
}
