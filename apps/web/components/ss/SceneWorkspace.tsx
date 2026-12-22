'use client';

/**
 * THE SELECTED SCENE'S WORKSPACE — sir's main Scenes screen (10 December 2026,
 * his ss-05, ss-06 and ss-09): a player card BESIDE a tabbed panel, "Costume
 * brief | Scene intelligence | ✦ Look studio".
 *
 * The player card is the scene as its frame draws it, large: the colour of the
 * time of day the parser resolved, the label, the speaking cast, the opening of
 * the scene verbatim. Under it, ‹ Prev and Next ›, the way to the scene's
 * second view ("Full script & breakdown", his ss-14 — today's reading panel),
 * and Approve, the same operation as the frame's.
 *
 * WHO WROTE WHAT, ON THE ROW:
 *
 *   the parser     the scene, its heading, INT/EXT, time, who speaks — never
 *                  marked as a model's, because it is not
 *   the derivation the costume each person wears here ("costume N of M", our
 *                  numbering) and where it starts — rules, named
 *   a model        the garments in a costume, a chosen colour it proposed, the
 *                  scene's mood and brief — each marked as a language model's
 *   the plan       money: planned lines, or the rate card's figure, and the
 *                  share of it a scene carries by a stated rule
 *
 * ✎ EDIT SCENE is built on another branch (web/edit-scene-20-dec). `editSlot`
 * is its place beside Prev and Next; nothing is drawn there until it is given,
 * so no button pretends to edit.
 */
import { useEffect, useState } from 'react';

import type { Scene } from '../../lib/api';
import type { ExportScene } from '../../lib/breakdown-export';
import { MODEL_BRIEF, MODEL_GARMENTS, MODEL_NOTE } from '../../lib/model-marks';
import { money } from '../../lib/money';
import {
  NO_HEADING, approveRefusal, castCircles, chipCorrection, chipLead, frameChip, frameLabel, frameTone, readLines, spokenLabel,
} from '../../lib/scene-frame';
import { scriptTimeWords, shownIntExt, shownLocation, shownTime } from '../../lib/heading-correction';
import { CorrectedMark, FactWithMark } from '../CorrectedMark';
import { breakdownKeyOf } from '../../lib/scene-keys';
import { FRAMING_LABEL } from '../../lib/format';
import {
  RISK_RULES, SHARE_RULE, castCountText, type CostumeMoney, type RiskHit, type SceneCast, type SceneMoney, type Slide,
} from '../../lib/scene-workspace';
import { MOOD, type MoodTag } from '../../lib/tokens';
import type { PaletteRead, Read } from './useWorkspaceData';

export type CostumeOp = 'costume_split' | 'costume_join';

export interface SceneWorkspaceProps {
  scene: Scene;
  hasSceneNumbers: boolean;
  nav: { prev: Scene | null; next: Scene | null; onPick: (scene: Scene) => void };
  busy: boolean;
  onApprove: () => void;
  onOpenScript: () => void;
  /** ✎ Edit scene, when the edit-scene form is wired. Nothing is drawn without it. */
  editSlot?: React.ReactNode;
  /** The story-day question for the transition into this scene, when it has one. */
  storyDayBar?: React.ReactNode;
  /** The export's row for this scene, or undefined while it is read or when it failed. */
  exported: Read<ExportScene | undefined>;
  /** Who is in this scene, on camera or heard off-screen, and the costume each wears; null until the export is read. */
  cast: SceneCast | null;
  /** The budget plan's state: money is drawn only from a plan that was read. */
  moneyState: 'loading' | 'failed' | 'loaded';
  sceneMoney: SceneMoney | null;
  risk: RiskHit[];
  palette: Read<PaletteRead | null>;
  costumeBusy: boolean;
  onCostume: (kind: CostumeOp, character: string, sceneId: string) => void;
}

type Tab = 'brief' | 'intel';

export function SceneWorkspace(props: SceneWorkspaceProps): React.ReactElement {
  const { scene, hasSceneNumbers, nav } = props;
  const [tab, setTab] = useState<Tab>('brief');
  const label = frameLabel(scene, hasSceneNumbers);
  const chip = frameChip(scene);
  const circles = castCircles(scene);
  const opening = readLines(scene.bodyElements, 3);
  const approveRefused = approveRefusal(scene);
  const chipFix = chipCorrection(scene);
  /* ONE DAY, SAID ONCE. The heading's chip leads with the day the script PRINTS ("DAY 4"); the export's story day
     is OUR count of days, worked out from the headings. Where the script prints a day and our count agrees, both
     chips said the same thing — "DAY 1" over "Day 1". So ours is drawn only where it adds something: the heading
     prints no day, or our count differs; and it is called "Story day" so the two cannot be read as one fact. */
  const storyDay = props.exported.state === 'loaded' ? props.exported.body?.storyDay ?? null : null;
  const ourDay = storyDay !== null && storyDay.index !== (chip?.day ?? null) ? storyDay.index : null;
  // The place a person corrected, with its mark; else the script's place, else its heading.
  const fixedPlace = shownLocation(scene);
  const place = fixedPlace.corrected
    ? <FactWithMark shown={fixedPlace} empty="" testId="ws-place-corrected" />
    : scene.location ?? (scene.slug.trim() === '' ? NO_HEADING : scene.slug);
  const look = `/scene/looks?${new URLSearchParams({ script: scene.scriptId, scene: breakdownKeyOf(scene), step: 'costumes' }).toString()}`;

  return (
    <section className="sstudio-ws" data-testid="scene-workspace" data-scene-id={scene.id} aria-labelledby="ws-title">
      <div className="sstudio-ws__player ss-card">
        <h2 className="sstudio-ws__title" id="ws-title">
          <span>Scene </span>
          <span
            className={label.ours ? 'sstudio-ws__ours' : undefined}
            data-testid="ws-number"
            {...(label.ours ? { 'data-from': 'position', title: 'Our count — this script prints no scene numbers' } : {})}
          >
            {label.text}
          </span>
          <span className="sstudio-ws__dot" aria-hidden="true"> · </span>
          <span data-testid="ws-place">{place}</span>
        </h2>
        <div className="sstudio-ws__flags">
          {scene.approvedAt !== null ? <span className="sstudio-ws__flag is-ok" data-testid="ws-approved-flag">Approved</span> : null}
          {scene.origin === 'added' ? <span className="sstudio-ws__flag is-added">Added by hand · not in the script</span> : null}
          {scene.metadata !== null ? <span className="sstudio-ws__flag">Mood and brief written</span> : null}
        </div>

        {/* The frame, large. Its facts are said in words in the tabs, so the plate is not read twice. */}
        <div className="sstudio-ws__plate" data-tone={frameTone(shownTime(scene).value)} data-testid="ws-plate">
          <span className="sstudio-ws__chips" aria-hidden="true">
            {chip !== null ? (
              <span className="sstudio-ws__chip" data-testid="ws-heading-chip">
                {[chipLead(chip), chip.time].filter((x) => x !== null && x !== '').join(' · ')}{chip.inherited ? ' ↩' : ''}
                {chipFix !== null ? <> <CorrectedMark script={chipFix.script} testId="ws-chip-corrected" /></> : null}
              </span>
            ) : null}
            {ourDay !== null ? (
              <span className="sstudio-ws__chip" data-testid="ws-story-day-chip" data-story-day={ourDay}>Story day {ourDay}</span>
            ) : null}
          </span>
          {label.missing ? null : <span className="sstudio-ws__big" aria-hidden="true">{label.text}</span>}
          {/* The opening of the scene, the parser's text verbatim. The rest is one click away. */}
          {opening.lines.length > 0 ? (
            <p className="sstudio-ws__opening" data-testid="ws-opening">
              {opening.lines.map((l) => <span key={l.at} className={`sstudio-ws__line is-${l.type}`}>{l.text}</span>)}
            </p>
          ) : null}
          {circles.circles.length > 0 ? (
            <span className="sstudio-ws__cast" aria-hidden="true">
              {circles.circles.map((c) => <span key={c.key} className={`scene-frame__av is-t${c.tone}`}>{c.initials}</span>)}
              {circles.more > 0 ? <span className="scene-frame__av is-more">+{circles.more}</span> : null}
            </span>
          ) : null}
        </div>

        <div className="sstudio-ws__nav">
          <button
            type="button"
            data-testid="ws-prev"
            disabled={nav.prev === null}
            aria-label={nav.prev === null ? 'Previous scene' : `Previous: ${spokenLabel(frameLabel(nav.prev, hasSceneNumbers))}`}
            onClick={() => { if (nav.prev !== null) nav.onPick(nav.prev); }}
          >
            <span aria-hidden="true">‹</span> Prev
          </button>
          <button
            type="button"
            data-testid="ws-next"
            disabled={nav.next === null}
            aria-label={nav.next === null ? 'Next scene' : `Next: ${spokenLabel(frameLabel(nav.next, hasSceneNumbers))}`}
            onClick={() => { if (nav.next !== null) nav.onPick(nav.next); }}
          >
            Next <span aria-hidden="true">›</span>
          </button>
          <span className="sstudio-ws__sp" />
          {props.editSlot ?? null}
          <button type="button" data-testid="ws-open-script" onClick={props.onOpenScript}>Full script &amp; breakdown</button>
          {scene.approvedAt === null ? (
            <button
              type="button"
              className="ss-pri"
              data-testid="ws-approve"
              disabled={props.busy || approveRefused !== null}
              title={approveRefused ?? undefined}
              aria-label={approveRefused === null ? undefined : `Approve ${spokenLabel(label)}: ${approveRefused}`}
              onClick={props.onApprove}
            >
              Approve
            </button>
          ) : (
            <span className="sstudio-ws__flag is-ok" data-testid="ws-approved"><span aria-hidden="true">✓</span> Approved</span>
          )}
        </div>
        {props.storyDayBar}
      </div>

      <div className="sstudio-ws__panel ss-card">
        <div className="sstudio-ws__tabs">
          <div role="tablist" aria-label="This scene" className="sstudio-ws__seg">
            <button type="button" role="tab" id="ws-tab-brief" aria-selected={tab === 'brief'} aria-controls="ws-pane"
              className={tab === 'brief' ? 'is-on' : undefined} data-testid="ws-tab" data-tab="brief" onClick={() => setTab('brief')}>
              Costume brief
            </button>
            <button type="button" role="tab" id="ws-tab-intel" aria-selected={tab === 'intel'} aria-controls="ws-pane"
              className={tab === 'intel' ? 'is-on' : undefined} data-testid="ws-tab" data-tab="intel" onClick={() => setTab('intel')}>
              Scene intelligence
            </button>
          </div>
          {/* Sir's third tab is the Look studio, opened on THIS scene by its key — never its position. */}
          <a className="sstudio-ws__look" href={look} data-testid="panel-look-studio">
            <span aria-hidden="true">✦</span> Look studio
          </a>
        </div>
        <div id="ws-pane" role="tabpanel" aria-labelledby={tab === 'brief' ? 'ws-tab-brief' : 'ws-tab-intel'}>
          {tab === 'brief' ? <BriefTab {...props} /> : <IntelTab {...props} />}
        </div>
      </div>
    </section>
  );
}

/* ── Costume brief ─────────────────────────────────────────────────────── */

function shareText(m: SceneMoney): string {
  if (m.currency === null || m.priced === 0) return 'not priced yet';
  return `${m.atLeast ? '≥ ' : '≈ '}${money(m.minor, m.currency)}`;
}

function BriefTab(props: SceneWorkspaceProps): React.ReactElement {
  const { scene, cast } = props;
  const garments = cast === null ? null : cast.slides.reduce((n, s) => n + s.garments.length, 0);
  return (
    <div className="sstudio-ws__brief">
      <div className="sstudio-ws__k3">
        <div data-testid="ws-tile-characters">
          <span>In the scene, speaking</span>
          <b>{cast === null ? '…' : cast.slides.length}</b>
        </div>
        <div data-testid="ws-tile-garments">
          <span>Garments named</span>
          <b>{garments === null ? '…' : garments}</b>
        </div>
        <div data-testid="ws-tile-share">
          <span>This scene&apos;s share</span>
          <b>{props.moneyState === 'loading' || props.sceneMoney === null ? '…'
            : props.moneyState === 'failed' ? 'unknown' : shareText(props.sceneMoney)}</b>
        </div>
      </div>
      {props.moneyState === 'loaded' && props.sceneMoney !== null && props.sceneMoney.priced > 0 ? (
        <p className="sstudio-ws__rule" data-testid="ws-share-rule">
          Each costume&apos;s figure {SHARE_RULE}.
          {props.sceneMoney.atLeast ? ` ${props.sceneMoney.unpriced} costume${props.sceneMoney.unpriced === 1 ? ' is' : 's are'} not priced, so this can only grow.` : ''}
          {props.sceneMoney.example ? ' Some figures are EXAMPLE RATES — not this production’s.' : ''}
        </p>
      ) : props.moneyState === 'failed' ? (
        <p className="sstudio-ws__rule is-error" role="alert" data-testid="ws-money-unreadable">The budget plan could not be read, so no money is shown. Reload to try again.</p>
      ) : null}

      {props.exported.state === 'failed' ? (
        <p className="sstudio-ws__note is-error" role="alert" data-testid="ws-costumes-unreadable">
          The costumes could not be read, so who wears what here is UNKNOWN — not none. Reload to try again.
        </p>
      ) : cast === null ? (
        <p className="sstudio-ws__note" role="status">Reading the costumes…</p>
      ) : cast.slides.length === 0 ? (
        <p className="sstudio-ws__note" data-testid="ws-no-cast">
          Nobody in this scene speaks on camera or off-screen, so no costume is derived here. Someone seen and silent has no cue, so the
          parser cannot find them.
        </p>
      ) : (
        <Carousel key={scene.id} {...props} cast={cast} />
      )}

      {cast !== null && cast.voiceOnly.length > 0 ? (
        <p className="sstudio-ws__note" data-testid="ws-voice-only">
          Heard, not seen here — no costume needed: {cast.voiceOnly.join(', ')}.
        </p>
      ) : null}

      {/* The scene-level brief: a model's words, with where they came from, or said as not written. */}
      <div className="sstudio-ws__scene-brief" data-testid="ws-brief">
        <div className="ss-lab">{MODEL_BRIEF}</div>
        {scene.metadata === null ? (
          <p className="sstudio-ws__note" data-testid="ws-brief-empty">Not generated. Nothing has written a brief for this scene yet.</p>
        ) : (
          <>
            <p className="sstudio-ws__brief-text">{scene.metadata.costumeBrief ?? '(the model returned an empty brief)'}</p>
            <p className="meta-provenance" data-testid="ws-brief-provenance">
              {scene.metadata.provider === 'fake' ? '⚠ FAKE PROVIDER — this text was not written by a model. ' : ''}
              {scene.metadata.provider}/{scene.metadata.model} · prompt {scene.metadata.promptVersion} · {scene.metadata.generatedAt.slice(0, 16).replace('T', ' ')}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function Carousel(props: SceneWorkspaceProps & { cast: SceneCast }): React.ReactElement {
  const { slides } = props.cast;
  const [at, setAt] = useState(0);
  // A list that shrank (a re-read) keeps the reader inside it.
  useEffect(() => { if (at > slides.length - 1) setAt(Math.max(0, slides.length - 1)); }, [at, slides.length]);
  const current = slides[Math.min(at, slides.length - 1)];
  if (current === undefined) return <></>;
  const go = (d: number) => setAt((n) => (n + d + slides.length) % slides.length);
  return (
    <div className="sstudio-ws__carousel" data-testid="ws-carousel" data-count={slides.length}>
      {/* One chip per person, by roster key. A long cast scrolls sideways inside its own row. */}
      <div className="sstudio-ws__who" role="group" aria-label="Characters in this scene, on camera or heard off-screen">
        {/* A chip says how its person is shown only when it is NOT on camera; its text is its accessible name. */}
        {slides.map((s, i) => (
          <button key={s.rosterKey} type="button" aria-pressed={i === at} className={i === at ? 'is-on' : undefined}
            data-testid="ws-who" data-character={s.rosterKey} data-framing={s.framing} onClick={() => setAt(i)}>
            {s.name}
            {s.framing === 'on-camera' ? null : <small> · {FRAMING_LABEL[s.framing]}</small>}
          </button>
        ))}
      </div>
      <div className="sstudio-ws__track">
        <button type="button" className="sstudio-ws__arw" aria-label="Previous character" data-testid="ws-slide-prev"
          disabled={slides.length < 2} onClick={() => go(-1)}><span aria-hidden="true">‹</span></button>
        <SlideCard slide={current} {...props} />
        <button type="button" className="sstudio-ws__arw" aria-label="Next character" data-testid="ws-slide-next"
          disabled={slides.length < 2} onClick={() => go(1)}><span aria-hidden="true">›</span></button>
      </div>
      <p className="sstudio-ws__count" data-testid="ws-slide-count">{at + 1} of {slides.length}</p>
    </div>
  );
}

function moneyLine(m: CostumeMoney): React.ReactNode {
  if (m.kind === 'planned') {
    return <><b>{money(m.minor, m.currency)}</b> planned, from {m.lines.length} budget plan line{m.lines.length === 1 ? '' : 's'}</>;
  }
  if (m.kind === 'rate-card') {
    return (
      <>
        <b>{money(m.minor, m.currency)}</b> from the rate card — no plan lines yet
        {m.example ? <span className="sstudio-ws__example" data-testid="ws-example-rates"> · EXAMPLE RATES, not this production&apos;s</span> : null}
      </>
    );
  }
  return <>Not priced yet — no budget plan lines and no rate-card figure.</>;
}

function SlideCard({ slide, ...props }: SceneWorkspaceProps & { slide: Slide }): React.ReactElement {
  const { scene } = props;
  const c = slide.costume;
  if (c === null) {
    return (
      <article className="sstudio-ws__slide" data-testid="ws-slide" data-character={slide.rosterKey} data-costume="">
        <header className="sstudio-ws__slide-head"><b>{slide.name}</b></header>
        <p className="sstudio-ws__note">The costume derivation put no costume on {slide.name} in this scene.</p>
      </article>
    );
  }
  const cost = `/costume?${new URLSearchParams({ script: scene.scriptId, costume: c.key }).toString()}`;
  const chosenWords = slide.garments.some((g) => g.chosenBy === 'model');
  return (
    <article className="sstudio-ws__slide" data-testid="ws-slide" data-character={slide.rosterKey} data-costume={c.key}>
      <header className="sstudio-ws__slide-head">
        <b data-testid="ws-slide-costume">{slide.name} · costume {c.ordinal} of {c.ofTotal}</b>
        <span className="sstudio-ws__mut">
          {c.sceneCount === 1 ? 'this scene only' : `worn in ${c.sceneCount} scenes`}
          {props.moneyState === 'loaded' && slide.shareMinor !== null && slide.money.kind !== 'unpriced'
            ? <> · <span data-testid="ws-slide-share">≈ {money(slide.shareMinor, slide.money.currency)} here</span></> : null}
        </span>
      </header>
      <p className="sstudio-ws__why">
        {c.isFirstScene ? (c.ordinal > 1 ? `${slide.name} changes into this costume in this scene.` : `${slide.name}'s first costume starts here.`)
          : 'Continues from an earlier scene.'}
      </p>

      {slide.garments.length === 0 ? (
        <p className="sstudio-ws__note" data-testid="ws-no-garments">No garments named yet. The costume workspace can ask for them, or you can add them there.</p>
      ) : (
        <>
          <p className="sstudio-ws__model" data-testid="ws-model-garments">({MODEL_GARMENTS}{chosenWords ? '; a colour marked "proposed" was proposed by one too' : ''})</p>
          <ul className="sstudio-ws__garments">
            {slide.garments.map((g, i) => (
              <li key={`${g.item}~${i}`} className="sstudio-ws__garment" data-testid="ws-garment">
                {g.hex !== null
                  ? <span className="sstudio-ws__sw" style={{ background: g.hex }} aria-hidden="true" />
                  : <span className="sstudio-ws__sw is-none" aria-hidden="true" />}
                <span className="sstudio-ws__item">{g.item}</span>
                <span className="sstudio-ws__words">
                  {g.words.map((w) => (
                    <span key={`${w.from}-${w.word}`} className={`sstudio-ws__word is-${w.from}`}>
                      {w.word} <small>({w.from === 'script' ? 'script' : g.chosenBy === 'model' ? 'proposed' : 'chosen'})</small>
                    </span>
                  ))}
                </span>
                {g.hex !== null ? <span className="sstudio-ws__hex">{g.hex.toUpperCase()}{g.colourWord === null ? '' : ` · ${g.colourWord}`}</span> : null}
              </li>
            ))}
          </ul>
        </>
      )}
      {c.note !== null ? <p className="sstudio-ws__note"><span className="ss-lab">{MODEL_NOTE}:</span> {c.note}</p> : null}

      <div className="sstudio-ws__money" data-testid="ws-slide-money" data-kind={props.moneyState === 'loaded' ? slide.money.kind : props.moneyState}>
        {props.moneyState === 'loading' ? 'Reading the budget…'
          : props.moneyState === 'failed' ? 'The budget plan could not be read.'
            : moneyLine(slide.money)}
        {props.moneyState === 'loaded' && slide.money.kind === 'planned' ? (
          <ul className="sstudio-ws__lines">
            {slide.money.lines.map((l) => (
              <li key={l.id}>
                <span>{l.description}</span>
                <span className="sstudio-ws__mut">{l.quantity} {l.unit}</span>
                <b>{money(l.totalMinor, l.currency)}</b>
              </li>
            ))}
          </ul>
        ) : null}
        {props.moneyState === 'loaded' && slide.shareMinor !== null && slide.money.kind !== 'unpriced' ? (
          <p className="sstudio-ws__rule">
            ≈ {money(slide.shareMinor, slide.money.currency)} in this scene — {SHARE_RULE} ({c.sceneCount}).
          </p>
        ) : null}
      </div>

      <div className="sstudio-ws__acts">
        {c.isFirstScene && c.ordinal > 1 ? (
          <button type="button" data-testid="ws-use-costume" disabled={props.costumeBusy}
            title={`Joins costume ${c.ordinal} into costume ${c.ordinal - 1}: ${slide.name} keeps costume ${c.ordinal - 1} on from this scene. Undo it from History.`}
            onClick={() => props.onCostume('costume_join', c.character, scene.id)}>
            Use costume {c.ordinal - 1} here
          </button>
        ) : null}
        {!c.isFirstScene ? (
          <button type="button" data-testid="ws-new-costume" disabled={props.costumeBusy}
            title={`Starts a new costume for ${slide.name} in this scene; costume ${c.ordinal} ends at the scene before. Undo it from History.`}
            onClick={() => props.onCostume('costume_split', c.character, scene.id)}>
            + New costume from here
          </button>
        ) : null}
        <a className="sstudio-ws__go" href={cost} data-testid="ws-open-costume">Open costume {c.ordinal} in the costume workspace →</a>
      </div>
    </article>
  );
}

/* ── Scene intelligence ────────────────────────────────────────────────── */

function IntelTab(props: SceneWorkspaceProps): React.ReactElement {
  const { scene, cast, risk } = props;
  const exported = props.exported.state === 'loaded' ? props.exported.body : undefined;
  const day = exported?.storyDay ?? null;
  const printed = frameChip(scene)?.day ?? null;
  const moodKnown = scene.moodTag !== null && scene.moodTag in MOOD;
  return (
    <div className="sstudio-ws__intel">
      <div className="sstudio-ws__tiles">
        <div className="sstudio-ws__tile" data-testid="ws-intel-cast">
          <span>Speaking characters</span>
          <b>{cast === null ? '…' : castCountText(cast)}</b>
          <small>from the script&apos;s cues</small>
        </div>
        <div className="sstudio-ws__tile" data-testid="ws-intel-heading">
          <span>Heading</span>
          <b>
            <FactWithMark shown={shownIntExt(scene)} empty="INT/EXT not read" testId="ws-intel-int-ext-corrected" />
            {' · '}
            <FactWithMark shown={shownTime(scene)} script={scriptTimeWords(scene)} empty="time not read" testId="ws-intel-time-corrected" />
          </b>
          <small><FactWithMark shown={shownLocation(scene)} empty="no location read" testId="ws-intel-location-corrected" /></small>
        </div>
        <div className="sstudio-ws__tile" data-testid="ws-intel-mood" data-mood={moodKnown ? 'tagged' : scene.metadata?.moodDeclined === true ? 'declined' : 'none'}>
          <span>Mood · a model&apos;s reading</span>
          {moodKnown ? (
            <b style={{ color: MOOD[scene.moodTag as MoodTag] }}>{scene.moodLabel ?? scene.moodTag}</b>
          ) : scene.metadata?.moodDeclined === true ? (
            <b className="is-quiet">declined — the model found none that fits</b>
          ) : (
            <b className="is-quiet">not analysed yet</b>
          )}
        </div>
        <div className="sstudio-ws__tile" data-testid="ws-intel-day">
          <span>Story day · time</span>
          <b>
            {props.exported.state === 'loading' ? '…'
              : props.exported.state === 'failed' ? 'unknown'
                : day === null ? 'no day fixed' : `Day ${day.index}`}
            {shownTime(scene).value === null ? '' : <> · <FactWithMark shown={shownTime(scene)} script={scriptTimeWords(scene)} empty="" /></>}
          </b>
          <small>
            {day === null ? 'nothing in the headings fixes one here' : day.provenance === 'observed' ? 'observed in the headings' : day.provenance === 'chosen' ? 'set by a person' : 'assumed from the times of day'}
            {/* Our count, beside a day the heading prints as a different number: say which is which. */}
            {day !== null && printed !== null && printed !== day.index
              ? <span data-testid="ws-intel-day-printed"> · our count of story days; the heading prints DAY {printed}</span>
              : null}
          </small>
        </div>
        <div className="sstudio-ws__tile" data-testid="ws-intel-risk" data-score={risk.length}>
          <span>Continuity risk</span>
          <b>{cast === null ? '…' : risk.length === 0 ? '0 — no rule below fires' : `${risk.length} — by the rules below`}</b>
        </div>
        <div className="sstudio-ws__tile" data-testid="ws-intel-money">
          <span>Money here</span>
          <b>{props.moneyState === 'loaded' && props.sceneMoney !== null ? shareText(props.sceneMoney) : props.moneyState === 'failed' ? 'unknown' : '…'}</b>
          <small>a share by rule, not a quote</small>
        </div>
      </div>

      <div className="sstudio-ws__risk" data-testid="ws-risk-rules">
        <div className="ss-lab">Continuity risk — the rules</div>
        <ul>
          {(Object.keys(RISK_RULES) as (keyof typeof RISK_RULES)[]).map((rule) => (
            <li key={rule} data-testid="ws-risk-rule" data-rule={rule}>
              <span>{RISK_RULES[rule]}</span>
              {risk.filter((h) => h.rule === rule).map((h) => (
                <span key={`${rule}-${h.who}`} className="sstudio-ws__hit" data-testid="ws-risk-hit" data-rule={rule}>+1 {h.says}</span>
              ))}
            </li>
          ))}
        </ul>
      </div>

      <div className="sstudio-ws__palette" data-testid="ws-palette">
        <span className="ss-lab">Production palette</span>
        {props.palette.state === 'loading' ? <span className="sstudio-ws__mut">Reading…</span>
          : props.palette.state === 'failed' ? <span className="sstudio-ws__mut is-error">could not be read</span>
            : props.palette.body === null || props.palette.body.colours.length === 0 ? (
              <span className="sstudio-ws__mut">none set yet — the costume workspace sets it</span>
            ) : (
              <>
                {props.palette.body.colours.map((c) => (
                  <span key={c.word} className="sstudio-ws__pc" title={c.hex === null ? c.word : `${c.word} ${c.hex}`}>
                    {c.hex !== null ? <i style={{ background: c.hex }} aria-hidden="true" /> : null}
                    {c.word}
                  </span>
                ))}
              </>
            )}
        <small className="sstudio-ws__mut">The whole production&apos;s colours, not this scene&apos;s.</small>
      </div>
    </div>
  );
}
