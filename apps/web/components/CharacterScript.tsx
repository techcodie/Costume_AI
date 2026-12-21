/**
 * EVERY CHARACTER'S OWN SCRIPT.
 *
 * It opens on sir's card grid (CharacterGrid): every speaking character with
 * their scenes, costumes, planned money and a dot across the whole script.
 * Pick one and read every scene they speak in, in order, with their lines
 * marked — or only their speeches, each with the line that cues it. What a
 * costume director reads to plan one person's changes, and what an actor is
 * handed as their sides.
 *
 * ── NOTHING HERE IS INFERRED ──
 *
 * The scenes are the parser's, the cast of each is the parser's, and which
 * line belongs to whom is the parser's own rule (`attributeSpeech`, held to
 * the stored line counts by a test over the whole corpus). The page does not
 * ask a model anything and does not read names out of action prose — and it
 * says, on its face, the one thing that follows from that: a scene where the
 * character appears without speaking is not on this list.
 *
 * ── IT IS THE SCRIPT, NOT A SUMMARY OF IT ──
 *
 * Every line is printed as the parser classified it, with the same type
 * treatment as the scene panel. "Their lines only" filters; it never rewords,
 * and a cut is marked where it happens so it cannot read as continuous text.
 */
'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { cueIdentity } from '@costume/screenplay-parser/speech';

import type { BodyElement, Scene } from '../lib/api';
import { formatEighths, formatPages, formatTimeOfDay, sceneOriginLabel } from '../lib/format';
import { HeadingFraction } from '../lib/breakdown-export';
import {
  charactersOf, cueScript, runsOf, sceneLabel, scenesFor,
  type CharacterScene, type CostumeFacts, type ScriptCharacter, type ScriptLine,
} from '../lib/character-script';
import {
  characterGrid, costumeTone, moneyWords, placesOf, placesSentence, type PlanFacts,
} from '../lib/character-grid';
import { hrefFor } from '../lib/entities';
import { scriptTimeWords, shownHeading, shownTime, withCorrectedText } from '../lib/heading-correction';
import { CorrectedMark, HeadingWithMark } from './CorrectedMark';
import { printsSceneNumbers } from '../lib/scene-frame';
import { CharacterGrid } from './CharacterGrid';

/** The scene panel's type treatments, so a line reads the same on both screens. */
const ELEMENT_CLASS: Record<BodyElement['type'], string> = {
  character: 'script__cue',
  super: 'script__super',
  parenthetical: 'script__paren',
  dialogue: 'script__dialogue',
  action: 'script__action',
  transition: 'script__transition',
  shot: 'script__shot',
  unknown: 'script__action',
};

type View = 'full' | 'lines';

/* A scene is named through `sceneLabel` (lib/character-script) everywhere on
   this page — the heading, the jump list and the facts — so a `#` cannot be on
   one and missing from another. */
function SceneNumber({ scene, numbered }: { scene: Scene; numbered: boolean }): React.ReactElement {
  const label = sceneLabel(scene, numbered);
  return (
    <span
      className={label.ours ? 'sides__number is-ours' : 'sides__number'}
      data-testid="sides-scene-number"
      data-from={label.ours ? 'position' : label.missing ? 'missing' : 'printed'}
      title={label.ours ? 'Our count — this script prints no scene numbers'
        : label.missing ? 'The script prints no number for this scene; it numbers the others'
          : 'Scene number as printed'}
    >
      {label.text}
    </span>
  );
}

/**
 * One line of script. Whether it is theirs is DATA on every line, so a count
 * of marked lines is a count of lines; the visible marking is on the speech
 * that holds them, so it reads as one highlighted block.
 */
function Line({ line, mine }: { line: ScriptLine; mine: boolean }): React.ReactElement {
  return (
    <p
      className={ELEMENT_CLASS[line.element.type] ?? 'script__action'}
      data-element={line.element.type}
      data-mine={mine ? 'true' : 'false'}
    >
      {line.element.text}
    </p>
  );
}

/** The whole scene, their speeches marked. */
function FullScene({ entry, who }: { entry: CharacterScene; who: string }): React.ReactElement {
  if (entry.lines.length === 0) {
    return <p className="panel-scene__nobody">This scene has no text.</p>;
  }
  return (
    <>
      {runsOf(entry.lines, (line) => line.speaker === who).map((run) => {
        // Keyed by position within lines the parser produced, which nothing reorders.
        const lines = run.items.map(({ item, at }) => (
          <Line key={`${at}-${item.element.text.slice(0, 12)}`} line={item} mine={run.mine} />
        ));
        const first = run.items[0]?.at ?? 0;
        return run.mine
          ? <div key={`mine-${first}`} className="script__mine" data-testid="sides-mine-run">{lines}</div>
          : <Fragment key={`rest-${first}`}>{lines}</Fragment>;
      })}
    </>
  );
}

/** Only their speeches, each with the line that cues it. */
function LinesOnly({ entry, who }: { entry: CharacterScene; who: string }): React.ReactElement {
  const entries = cueScript(entry.lines, who);
  if (entries.length === 0) {
    return (
      <p className="sides__silent" data-testid="sides-no-lines">
        A cue but no dialogue in this scene — see the full scene.
      </p>
    );
  }
  return (
    <>
      {entries.map((e, i) => {
        if (e.kind === 'gap') {
          return (
            <p key={`gap-${i}`} className="sides__gap" data-testid="sides-gap" aria-label="lines left out">
              · · ·
            </p>
          );
        }
        if (e.kind === 'cue') {
          return (
            <p key={`cue-${i}`} className="sides__cue-line" data-testid="sides-cue-line">
              <span className="sides__cue-from">{e.name}</span>
              {/* An excerpt says it is one: the leading ellipsis is the cut. */}
              {e.trimmed ? '… ' : ''}{e.text}
            </p>
          );
        }
        return (
          <div key={`mine-${i}`} className="sides__speech script__mine" data-testid="sides-mine-run">
            {e.lines.map((line, j) => (
              <Line key={`${j}-${line.element.text.slice(0, 12)}`} line={line} mine />
            ))}
          </div>
        );
      })}
    </>
  );
}

/** The span of pages their scenes cover, in ONE page space or not at all. */
function pageSpan(entries: readonly CharacterScene[]): { text: string; printed: boolean } | null {
  const first = entries[0];
  const last = entries[entries.length - 1];
  if (first === undefined || last === undefined) return null;
  const a = formatPages(first.scene);
  const b = formatPages(last.scene);
  // Printed and physical numbers disagree routinely; a span with one end in
  // each would be a range in no space at all. Said in one space, or not said.
  if (a === null || b === null || a.printed !== b.printed) return null;
  const start = a.text.split('–')[0] ?? a.text;
  const end = b.text.split('–').pop() ?? b.text;
  return { text: start === end ? start : `${start}–${end}`, printed: a.printed };
}

/** How long their scenes run, in eighths — never without its source. */
function lengthOf(entries: readonly CharacterScene[]): {
  text: string | null; estimated: boolean; unmeasured: number;
} {
  let total = 0;
  let estimated = false;
  let unmeasured = 0;
  for (const { scene } of entries) {
    if (scene.eighths === null || scene.eighthsSource === 'unmeasurable') { unmeasured += 1; continue; }
    total += scene.eighths;
    if (scene.eighthsSource !== 'measured') estimated = true;
  }
  return { text: formatEighths(total), estimated, unmeasured };
}

export function CharacterScript({
  scriptId, scenes, initialKey, profiles, costumes, plan = null,
}: {
  scriptId: string;
  scenes: Scene[];
  /** The `?character=` the page was opened with: a roster key, or null for none. */
  initialKey: string | null;
  /**
   * Roster key -> the character's profile id, for the link to /characters.
   * NULL WHEN THE CAST COULD NOT BE READ — then no link is drawn, rather than
   * every character looking like they have no profile.
   */
  profiles: Record<string, string> | null;
  /**
   * Costume changes and story days per scene, from the breakdown export.
   * NULL WHEN IT COULD NOT BE READ, and then the page says so rather than
   * showing a character with no changes.
   */
  costumes: CostumeFacts | null;
  /**
   * The budget plan, cut down to standings and money per costume. NULL WHEN
   * IT COULD NOT BE READ — then the money says so, never "not priced".
   */
  plan?: PlanFacts | null;
}): React.ReactElement {
  const characters = useMemo(() => charactersOf(scenes), [scenes]);
  const grid = useMemo(() => characterGrid(scenes, costumes, plan), [scenes, costumes, plan]);
  const mainRef = useRef<HTMLElement | null>(null);
  const numbered = printsSceneNumbers(scenes);
  /*
   * A LINK IS READ THE WAY A CUE IS. `?character=vesna` and `?character=VESNA
   * (V.O.)` both mean the character the roster keys as VESNA, so the incoming
   * name goes through the same rule a printed cue does before it is looked up.
   */
  const [key, setKey] = useState<string | null>(
    initialKey === null ? null : cueIdentity(initialKey) ?? initialKey,
  );
  const [view, setView] = useState<View>('full');

  const selected: ScriptCharacter | null = useMemo(
    () => (key === null ? null : characters.find((c) => c.key === key) ?? null),
    [characters, key],
  );
  const entries = useMemo(
    () => (selected === null ? [] : scenesFor(scenes, selected.key)),
    [scenes, selected],
  );
  /*
   * THE SCRIPT'S OWN SCENES, as Scene Studio counts them. A scene added by
   * hand is not in the script and has no cast, so counting it in "of N" would
   * shrink a character's share of a script that never changed.
   */
  const scriptScenes = useMemo(() => scenes.filter((s) => s.origin !== 'added').length, [scenes]);

  /*
   * THE CHOICE GOES IN THE URL, so it can be sent to somebody and survives a
   * reload. Replaced rather than pushed: switching characters ten times should
   * not take ten Back presses to leave the page — the same call Scene Studio
   * makes for drafts. Then the script below the grid is brought into view: with
   * twenty-five cards above it, a click that changed nothing on screen would
   * read as a click that did nothing.
   */
  const pick = useCallback((next: string) => {
    setKey(next);
    const url = new URL(window.location.href);
    url.searchParams.set('character', next);
    window.history.replaceState(null, '', url.toString());
    window.requestAnimationFrame(() => mainRef.current?.scrollIntoView({ block: 'start' }));
  }, []);

  /*
   * The browser's own Back/Forward within the page — a jump to a scene is a
   * history entry — restores the choice the URL records, read through the same
   * cue rule as on arrival. Reading it raw would turn `?character=vesna` back
   * into a name nobody in the draft has.
   */
  useEffect(() => {
    const onPop = () => {
      const raw = new URL(window.location.href).searchParams.get('character');
      setKey(raw === null ? null : cueIdentity(raw) ?? raw);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /*
   * ARRIVING FOR SOMEBODY — a link from the costume flow, or a name sent by
   * hand — lands on their script, not on the grid above it. Once, on arrival,
   * and not over a `#scene-…` the link itself asked for.
   */
  const arrivedFor = useRef(initialKey !== null);
  useEffect(() => {
    if (!arrivedFor.current) return;
    arrivedFor.current = false;
    if (window.location.hash === '') mainRef.current?.scrollIntoView({ block: 'start' });
  }, []);

  /*
   * THEIR COSTUME CHANGES AND STORY DAYS across the listed scenes. Counted from
   * the export's own change keys, so "3 changes" is three spans the plot
   * prints — not a count of places this page decided something changed.
   */
  const changes = useMemo(() => {
    if (selected === null || costumes === null) return null;
    const keys = new Set<string>();
    for (const { scene } of entries) {
      const change = costumes.scenes[scene.id]?.costumes[selected.key];
      if (change !== undefined) keys.add(change.key);
    }
    return keys.size;
  }, [selected, costumes, entries]);
  const days = useMemo(() => {
    if (selected === null || costumes === null) return null;
    const seen = new Set<number>();
    for (const { scene } of entries) {
      const day = costumes.scenes[scene.id]?.storyDay ?? null;
      if (day !== null) seen.add(day.index);
    }
    return [...seen].sort((a, b) => a - b);
  }, [selected, costumes, entries]);

  const length = lengthOf(entries);
  const pages = pageSpan(entries);
  const voiceOnly = selected?.voiceOnlySceneIds.length ?? 0;
  const firstScene = entries[0]?.scene ?? null;
  const profileId = selected === null || profiles === null ? null : profiles[selected.key] ?? null;
  /* The selected character's card: the same dots, standing and money the grid
     drew, so the script below cannot say something different about them. */
  const card = selected === null ? null : grid.cards.find((c) => c.key === selected.key) ?? null;
  /* WHERE THEY ARE SEEN. A scene where every cue of theirs is a voice is not a
     place they wear a costume in, so it is left out and the sentence says so. */
  const places = useMemo(
    () => placesOf(entries.filter((e) => !e.voiceOnly).map((e) => e.scene)),
    [entries],
  );
  const appearance = useMemo(() => new Map((card?.dots ?? []).map((d) => [d.sceneId, d])), [card]);
  const money = card === null ? null : moneyWords(card.money);

  return (
    <div className="sides" data-testid="character-script" data-view={view}>
      {/* SIR'S GRID, ABOVE THE SCRIPT. It replaces the roster rail: the same
          people in the same order, with what a costume department plans by. */}
      {characters.length > 0 ? (
        <CharacterGrid model={grid} selectedKey={selected?.key ?? null} onPick={pick} />
      ) : null}

      <section className="sides__main" ref={mainRef}>
        {characters.length === 0 ? (
          <section className="panel panel--empty" data-testid="sides-no-cast">
            <div className="panel__eyebrow">NO CHARACTER CUES</div>
            <h2 className="panel__headline">Nobody speaks in this draft</h2>
            <p className="panel__detail">
              A character&rsquo;s script is built from the cues printed above their dialogue, and
              this draft has none — so there is no one&rsquo;s script to show.
            </p>
          </section>
        ) : selected === null ? (
          <section className="panel panel--empty" data-testid="sides-pick">
            <div className="panel__eyebrow">CHARACTER SCRIPTS</div>
            {key !== null ? (
              <h2 className="panel__headline" data-testid="sides-not-in-draft">
                Nobody called {key} speaks in this draft
              </h2>
            ) : (
              <h2 className="panel__headline">Pick a character above to read their script</h2>
            )}
            <p className="panel__detail">
              Every scene they speak in, in order, with their lines marked — or only their lines,
              each with the line that cues it. Ready to print as their sides.
            </p>
          </section>
        ) : (
          <>
            <header className="sides__head" data-testid="sides-head" data-key={selected.key}>
              <div className="sides__eyebrow">CHARACTER SCRIPT · EVERY LINE AS THE PARSER READ IT</div>
              <h2 className="sides__name" data-testid="sides-name">{selected.name}</h2>
              <dl className="sides__facts">
                <div>
                  <dt>Scenes</dt>
                  <dd data-testid="sides-scene-count">
                    {entries.length} of {scriptScenes}
                  </dd>
                </div>
                <div>
                  <dt>Lines</dt>
                  <dd data-testid="sides-line-count">{selected.lines}</dd>
                </div>
                <div>
                  {/* Places as the headings print them, in scenes where they are
                      seen — the sentence under the strip names them. */}
                  <dt>Places</dt>
                  <dd data-testid="sides-places" data-count={places.length}>{places.length}</dd>
                </div>
                <div>
                  {/* "Costumes", the costume flow's word for the same count: there,
                      "changes" means the ones that follow the first. */}
                  <dt>Costumes</dt>
                  <dd
                    data-testid="sides-changes"
                    data-state={changes === null ? 'unread' : changes === 0 ? 'none' : 'counted'}
                  >
                    {changes === null ? (
                      'could not be read — not none'
                    ) : changes === 0 ? (
                      'none derived yet'
                    ) : (
                      <>
                        {changes}
                        <span className="sides__source">our numbering</span>
                      </>
                    )}
                  </dd>
                </div>
                {money !== null && card !== null && card.money.state !== 'none-needed' ? (
                  <div>
                    <dt>Planned</dt>
                    <dd data-testid="sides-money" data-state={card.money.state} title={money.title}>
                      {money.text}
                    </dd>
                  </div>
                ) : null}
                {days !== null && costumes !== null ? (
                  <div>
                    <dt>Story days</dt>
                    <dd data-testid="sides-days">
                      {days.length === 0
                        ? 'none — no heading here fixes a time'
                        : `${days.length === 1 ? 'Day' : 'Days'} ${days.join(', ')}`}
                      {/* Owed wherever a story day is shown: how many headings
                          printed a time at all (docs/story-day.md §8(c)). */}
                      <HeadingFraction timed={costumes.headingsTimed} />
                    </dd>
                  </div>
                ) : null}
                {voiceOnly > 0 ? (
                  <div>
                    <dt>Heard only</dt>
                    <dd data-testid="sides-voice-only">
                      {voiceOnly} scene{voiceOnly === 1 ? '' : 's'} (V.O.) — no costume there
                    </dd>
                  </div>
                ) : null}
                {length.text !== null ? (
                  <div>
                    <dt>Length</dt>
                    <dd data-testid="sides-length">
                      {length.text} page{length.text === '1' ? '' : 's'}
                      <span className="sides__source">{length.estimated ? 'est.' : 'meas.'}</span>
                      {length.unmeasured > 0 ? (
                        <span className="sides__source">
                          {' '}+ {length.unmeasured} not measured
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {pages !== null ? (
                  <div>
                    <dt>{pages.printed ? 'Pages' : 'Pages (physical)'}</dt>
                    <dd data-testid="sides-pages">{pages.text}</dd>
                  </div>
                ) : null}
                {firstScene !== null ? (
                  <div>
                    <dt>First scene</dt>
                    <dd>
                      <SceneNumber scene={firstScene} numbered={numbered} /> <HeadingWithMark scene={firstScene} empty="" />
                    </dd>
                  </div>
                ) : null}
                {selected.spellings.length > 1 ? (
                  <div>
                    <dt>Printed as</dt>
                    <dd data-testid="sides-spellings">{selected.spellings.join(' · ')}</dd>
                  </div>
                ) : null}
              </dl>
              {/*
                EVERY SCENE OF THE SCRIPT, theirs filled in their costume's
                colour — sir's "appearances across the film". The whole draft,
                not only their scenes, so a gap reads as a gap. A picture for
                the eye; the jump list below names the same scenes in words.
              */}
              <div className="sides__appear">
                <div className="sides__appear-label">Appearances across the script</div>
                <div
                  className="sides__strip"
                  role="img"
                  aria-label={`A cue in ${entries.length} of ${scenes.length} scenes`}
                  data-testid="sides-strip"
                  data-length={scenes.length}
                  /* The gaps close up as the script grows, so a long one still fits a phone. */
                  style={{ '--strip-gap': scenes.length > 60 ? '0px' : scenes.length > 30 ? '1px' : '3px' } as React.CSSProperties}
                >
                  {scenes.map((scene) => {
                    const dot = appearance.get(scene.id);
                    const label = sceneLabel(scene, numbered);
                    return (
                      <span
                        key={scene.id}
                        className={`sides__cell${dot === undefined ? '' : ' is-in'}${dot?.voice === true ? ' is-voice' : ''}${dot?.starts === true ? ' is-new' : ''}`}
                        data-testid="sides-strip-cell"
                        data-scene={scene.id}
                        data-in={dot === undefined ? 'false' : 'true'}
                        data-costume={dot?.costumeKey ?? ''}
                        data-tone={dot === undefined || dot.ordinal === null ? undefined : costumeTone(dot.ordinal)}
                        title={`${label.text} ${withCorrectedText(shownHeading(scene))}${dot === undefined ? '' : dot.voice ? ' · heard, not seen' : dot.ordinal === null ? '' : ` · costume ${dot.ordinal}, our numbering`}`}
                      >
                        {dot !== undefined && scenes.length <= 40 ? label.text : null}
                      </span>
                    );
                  })}
                </div>
                <p className="sides__places" data-testid="sides-places-sentence">
                  {placesSentence(
                    places,
                    changes,
                    card?.heardOnly === true,
                    entries.filter((e) => e.voiceOnly).length,
                  )}
                </p>
              </div>

              {/*
                WHAT THIS LIST CANNOT CONTAIN, SAID WHERE THE LIST IS.
                A scene where they appear and say nothing has no cue, and the
                parser places people by cues. Detecting it from prose was
                measured and parked. Without this sentence the list reads as
                every scene they are in, and a costume is planned from it.
              */}
              <p className="sides__note" data-testid="sides-silent-note">
                Only scenes where {selected.name} has a cue are listed. If {selected.name} is in a
                scene without speaking, the script gives the parser nothing to find — check the
                full script for those before planning costume changes.
              </p>

              <div className="sides__toolbar no-print">
                <div className="sides__views" role="group" aria-label="What to show">
                  <button
                    type="button"
                    className={`sides__view${view === 'full' ? ' is-on' : ''}`}
                    aria-pressed={view === 'full'}
                    data-testid="sides-view-full"
                    onClick={() => setView('full')}
                  >
                    Full scenes
                  </button>
                  <button
                    type="button"
                    className={`sides__view${view === 'lines' ? ' is-on' : ''}`}
                    aria-pressed={view === 'lines'}
                    data-testid="sides-view-lines"
                    onClick={() => setView('lines')}
                  >
                    Their lines only
                  </button>
                </div>
                <button
                  type="button"
                  className="button button--sm"
                  data-testid="sides-print"
                  onClick={() => window.print()}
                >
                  Print / save as PDF
                </button>
                <a
                  className="link"
                  data-testid="sides-to-studio"
                  href={`/scene?script=${encodeURIComponent(scriptId)}&character=${encodeURIComponent(selected.key)}`}
                >
                  Their scenes in Scene Studio →
                </a>
                {profileId !== null ? (
                  <a className="link" data-testid="sides-profile" href={hrefFor('character', profileId)}>
                    Character profile →
                  </a>
                ) : null}
              </div>

              <nav className="sides__index no-print" aria-label="Jump to a scene">
                {entries.map(({ scene, dialogue }) => {
                  const label = sceneLabel(scene, numbered);
                  return (
                    <a
                      key={scene.id}
                      className="sides__jump"
                      data-testid="sides-jump"
                      data-scene={scene.id}
                      href={`#scene-${scene.id}`}
                      title={`${withCorrectedText(shownHeading(scene))} · ${dialogue} line${dialogue === 1 ? '' : 's'}`}
                    >
                      {label.text}
                    </a>
                  );
                })}
              </nav>
            </header>

            <ol className="sides__scenes" data-testid="sides-scenes">
              {entries.map((entry) => {
                const { scene } = entry;
                const time = formatTimeOfDay(scene);
                const scenePages = formatPages(scene);
                const eighths = formatEighths(scene.eighths);
                /* The shared wording for a scene that is not the script's own,
                   from the one helper every surface uses — keyed by the same
                   prefixes the scene keys carry. */
                const origin = sceneOriginLabel(
                  scene.origin === 'added' ? 'a:' : scene.origin === 'merged' ? 'm:' : 'p:',
                );
                const facts = costumes?.scenes[scene.id] ?? null;
                const change = facts?.costumes[selected.key] ?? null;
                return (
                  <li
                    key={scene.id}
                    id={`scene-${scene.id}`}
                    className="sides__scene"
                    data-testid="sides-scene"
                    data-scene={scene.id}
                    data-lines={entry.dialogue}
                    data-voice-only={entry.voiceOnly ? 'true' : 'false'}
                    data-costume={change?.key ?? ''}
                    data-change-starts={change?.startsHere === true ? 'true' : 'false'}
                  >
                    <header className="sides__scene-head">
                      <SceneNumber scene={scene} numbered={numbered} />
                      <h3 className="sides__slug">{shownHeading(scene).value}</h3>
                      {/* A person's correction to the heading: marked, the script's own heading beside it on paper. */}
                      {shownHeading(scene).corrected ? (
                        <CorrectedMark script={shownHeading(scene).script} testId="sides-slug-corrected" />
                      ) : null}
                      {origin !== null ? <span className="sides__flag">{origin}</span> : null}
                      {/* WHERE THE COSTUME CHANGES — the thing a costume team
                          reads a part for. Our numbering, said as ours. */}
                      {change !== null && change.startsHere && change.ordinal > 1 ? (
                        <span className="sides__flag sides__flag--change" data-testid="sides-change">
                          costume change → {change.ordinal} of {change.ofTotal}
                        </span>
                      ) : null}
                      {entry.voiceOnly ? (
                        <span className="sides__flag" data-testid="sides-scene-voice">
                          heard, not seen
                        </span>
                      ) : null}
                      <a
                        className="sides__open no-print"
                        data-testid="sides-open-scene"
                        href={
                          `/scene?script=${encodeURIComponent(scriptId)}`
                          + `&character=${encodeURIComponent(selected.key)}`
                          + `&scene=${encodeURIComponent(scene.id)}`
                        }
                      >
                        in Scene Studio →
                      </a>
                    </header>
                    <p className="sides__scene-meta">
                      {scenePages !== null ? (
                        <span>{scenePages.printed ? 'p.' : 'p. (physical)'} {scenePages.text}</span>
                      ) : null}
                      {eighths !== null ? (
                        <span>
                          {eighths} {scene.eighthsSource === 'measured' ? 'meas.' : 'est.'}
                        </span>
                      ) : null}
                      {shownTime(scene).corrected ? (
                        <span>
                          {shownTime(scene).value}{' '}
                          <CorrectedMark script={scriptTimeWords(scene)} testId="sides-time-corrected" />
                        </span>
                      ) : time !== null ? <span>{time.text}</span> : null}
                      {facts?.storyDay != null ? (
                        <span data-testid="sides-scene-day">
                          {facts.storyDay.day} <span className="sides__source">{facts.storyDay.provenance}</span>
                        </span>
                      ) : null}
                      {change !== null ? (
                        <span data-testid="sides-scene-costume">
                          costume {change.ordinal} of {change.ofTotal}
                          <span className="sides__source">our numbering</span>
                        </span>
                      ) : null}
                      <span data-testid="sides-scene-lines">
                        {entry.dialogue} line{entry.dialogue === 1 ? '' : 's'}
                      </span>
                      {entry.others.length > 0 ? (
                        <span>with {entry.others.join(', ')}</span>
                      ) : (
                        <span>alone — nobody else speaks</span>
                      )}
                    </p>
                    <div className="sides__text" data-testid="sides-text">
                      {view === 'full'
                        ? <FullScene entry={entry} who={selected.key} />
                        : <LinesOnly entry={entry} who={selected.key} />}
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
