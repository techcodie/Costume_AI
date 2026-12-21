/**
 * WARNING — the parse profile strip and the low-confidence banner.
 *
 * The prototype had neither. Zero occurrences of "warning", "confidence" or
 * "banner" across the whole file. Both exist here because the parser produces
 * the information and the whole point of `scripts.warnings` is that a parse the
 * parser is unsure about must not reach the UI looking identical to a confident
 * one.
 */
'use client';

import { useId, useState } from 'react';

import { COLOR } from '../lib/tokens';
import type { ParseProfile, ParseWarning } from '../lib/api';
import { closeCall } from '../lib/close-call';
import { scriptFormatLabel } from '../lib/script-format';
import { warningCopy } from '../lib/warning-copy';

const STYLE_LABEL: Record<string, string> = {
  intext: 'Standard US (INT./EXT.)',
  numbered: 'Numbered scenes',
  scene_keyword: 'SCENE <n> headers',
  custom: 'Bare location headers',
  none: 'No header style detected',
};

/** The folded line's wording: what the script was read as, in plain words. */
const FOLD_LABEL: Record<string, string> = {
  intext: 'a standard screenplay (INT./EXT. headings)',
  numbered: 'a script with numbered scenes',
  scene_keyword: 'a script with SCENE <n> headers',
  custom: 'a script with bare location headers',
};

/** Plain English, no codes: one entry per parser warning code, in lib/warning-copy.ts. */

export function ProfileStrip({
  profile, sceneCount, pageCount, sourceFormat, mime, onOverride, noSceneNumbers, allClear = false,
}: {
  /**
   * TRUE ONLY WHEN THE CALLER KNOWS NOTHING WARNED — no warning above info.
   * With it, and a confident parse with no close call, the strip folds to one
   * plain line with a Details toggle. Without it the strip never folds: a
   * warning, a low confidence or a close call is never folded, softened or
   * hidden, which is what this component's header exists to guarantee. (The
   * warning strip below opens on a one-line count with its details one click
   * away — the count, the warning mark and the warning edge are always shown.)
   */
  allClear?: boolean;
  /**
   * Said ONCE, here, when the script numbers nothing.
   *
   * It is a fact about the document, and repeating "no scene no." on eighty-four
   * cards states it eighty-four times while telling you nothing about any
   * individual scene. Where SOME scenes are numbered the card keeps its line,
   * because there an absence is information.
   */
  noSceneNumbers: boolean;
  profile: ParseProfile | null;
  sceneCount: number | null;
  pageCount: number | null;
  sourceFormat: string;
  /** With `sourceFormat`, names the file: a .docx the API read as text says both. */
  mime: string | null;
  onOverride: (style: string) => void;
}): React.ReactElement | null {
  // Before any early return: a hook must run on every render.
  const [open, setOpen] = useState(false);
  /*
   * `== null`, not `=== null`, and that is the whole fix at this end.
   *
   * The prop is typed `ParseProfile | null`, so `=== null` looks exhaustive. It
   * is not: this data crosses an API boundary, and when a request failed the
   * field was simply ABSENT — `undefined`, which slips past a strict null check
   * and is then dereferenced. `Cannot read properties of undefined (reading
   * 'candidateCounts')` replaced the entire page with React's error screen.
   *
   * The caller no longer stores an error body as a script, so this should be
   * unreachable. It stays because a type is a claim about the code and this
   * value comes from the network, where the claim is not enforced.
   */
  if (profile == null) return null;

  // A close call is worth surfacing even when nothing warned — and a style a
  // gate rejected is not a runner-up. See lib/close-call.ts.
  const call = closeCall(profile);
  const close = call !== null;

  /*
   * FOLDED WHEN NOTHING IS WRONG. The scene and page counts and the
   * no-scene-numbers fact stay on the one line — they are what a reader
   * checks, and the header-count agreement with the contact sheet must stay
   * readable. Confidence and the override move behind Details.
   */
  const foldable = allClear && !close && profile.confidence >= 0.8 && profile.style !== 'none';
  const format = scriptFormatLabel(sourceFormat, mime);
  const folded = foldable && !open;
  const noNumbers = noSceneNumbers ? (
    <span className="profile-strip__nonumbers" data-testid="no-scene-numbers">
      this script has no scene numbers
    </span>
  ) : null;

  if (folded) {
    return (
      <div className="profile-strip" data-testid="profile-strip" data-folded="true">
        <div className="profile-strip__main">
          <span className="profile-strip__value">
            Read as {FOLD_LABEL[profile.style] ?? STYLE_LABEL[profile.style] ?? profile.style}
          </span>
          <span className="profile-strip__sep" />
          <span className="profile-strip__meta">
            {format} · {sceneCount ?? '—'} {sceneCount === 1 ? 'scene' : 'scenes'} · {pageCount ?? '—'} {pageCount === 1 ? 'page' : 'pages'}
          </span>
          {noNumbers}
          <button
            type="button"
            className="button button--ghost button--small"
            aria-expanded="false"
            data-testid="profile-details"
            onClick={() => setOpen(true)}
          >
            Details
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-strip" data-testid="profile-strip">
      <div className="profile-strip__main">
        <span className="profile-strip__label">DETECTED FORMAT</span>
        <span className="profile-strip__value" data-testid="profile-style">
          {STYLE_LABEL[profile.style] ?? profile.style}
        </span>
        <span
          className="profile-strip__confidence"
          data-testid="profile-confidence"
          style={{ color: profile.confidence < 0.8 ? COLOR.warnInk : COLOR.inkTertiary }}
        >
          confidence {profile.confidence.toFixed(2)}
        </span>
        <span className="profile-strip__sep" />
        <span className="profile-strip__meta">
          {format} · {sceneCount ?? '—'} {sceneCount === 1 ? 'scene' : 'scenes'} · {pageCount ?? '—'} {pageCount === 1 ? 'page' : 'pages'}
        </span>
        {noNumbers}
        {foldable ? (
          <button
            type="button"
            className="button button--ghost button--small"
            aria-expanded="true"
            data-testid="profile-details"
            onClick={() => setOpen(false)}
          >
            Hide details
          </button>
        ) : null}
      </div>

      {/* Every correction is a labelled example and ranks the parser backlog.
          It is also the escape hatch that makes a ~97% parser more useful than
          a 99% one with no correction path. */}
      <label className="profile-strip__override">
        <span>Wrong format?</span>
        <select
          data-testid="format-override"
          defaultValue=""
          onChange={(e) => { if (e.target.value !== '') onOverride(e.target.value); }}
        >
          <option value="">choose another…</option>
          {Object.entries(STYLE_LABEL).filter(([k]) => k !== profile.style).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </label>

      {call !== null ? (
        <div className="profile-strip__close" data-testid="profile-close-call">
          Close call — {call.runnerUp[0]} matched {call.runnerUp[1]} headings against{' '}
          {call.chosen[1]}. Worth a look.
        </div>
      ) : null}
    </div>
  );
}

/**
 * The warning strip. Sits between the contact-sheet bar and the cards.
 *
 * ── ONE LINE FIRST, EVERY WARNING ONE CLICK AWAY ──
 *
 * It used to open with every warning's full paragraph, in the warning ink, straight under the tabs: a block of
 * alarm above the work, on most real scripts. Every word of it was true and is kept. What changed is the order: the
 * strip now says, in one line, THAT the reading has things to check and HOW MANY, with the warning mark and the
 * warning edge — so a weak reading still never looks like a confident one — and "Show details" (a real button,
 * `aria-expanded`, controlling the list) opens the warnings themselves, each in the parser's own copy. When the
 * reading found no scenes at all the list starts open: there the warnings ARE the page.
 *
 * ── ONE ENTRY PER CODE, NOT PER OCCURRENCE ──
 *
 * A script with ten bare LATERs used to render the same sentence ten times.
 * Every copy was correct and the stack of them was noise: it buried the contact
 * sheet, and a reader who has to count paragraphs to learn "ten" has been told
 * less than a reader shown the number.
 *
 * So the grouping key is the CODE and the count goes into the sentence. The
 * per-occurrence detail is not thrown away — the parser names the scene in each
 * message, and that list is one disclosure away rather than repeated prose. A
 * count you cannot decompose is a different failure from the one being fixed.
 */
export function WarningStrip({ warnings, startOpen = false }: {
  warnings: ParseWarning[];
  /** Open the list from the start — for a reading with nothing else on the page. */
  startOpen?: boolean;
}): React.ReactElement | null {
  const [open, setOpen] = useState(startOpen);
  const listId = useId();
  const shown = warnings.filter((w) => w.severity !== 'info');
  if (shown.length === 0) return null;

  // Insertion-ordered: the parser emits in document order, so the first
  // occurrence of each code keeps the position it would have had.
  const groups = new Map<string, ParseWarning[]>();
  for (const w of shown) {
    const bucket = groups.get(w.code);
    if (bucket === undefined) groups.set(w.code, [w]);
    else bucket.push(w);
  }
  const things = groups.size;

  return (
    <div className="warning-strip warning-strip--summary" data-testid="warning-strip" data-open={open ? 'true' : 'false'}>
      <span className="warning-strip__mark" aria-hidden="true">▲</span>
      <div className="warning-strip__body">
        <div className="warning-strip__head">
          {/* The live region is the one line, so a new reading's warnings are announced as their count, and opening
              the list is not announced as a change. */}
          <p className="warning-strip__summary" data-testid="warning-summary" role="status">
            <b data-testid="warning-things">{things}</b> {things === 1 ? 'thing' : 'things'} to check about how this
            script was read, before you schedule from it.
          </p>
          <button type="button" className="warning-strip__toggle" aria-expanded={open} aria-controls={listId}
            onClick={() => setOpen(!open)} data-testid="warning-toggle">
            {open ? 'Hide details' : 'Show details'}
          </button>
        </div>
        <div className="warning-strip__list" id={listId} hidden={!open} data-testid="warning-list">
        {[...groups.entries()].map(([code, group]) => {
          const first = group[0];
          if (first === undefined) return null;
          const copy = warningCopy(code, group.length);
          const pages = [...new Set(
            group.map((w) => w.page).filter((p): p is number => typeof p === 'number'),
          )].sort((a, b) => a - b);

          return (
            <div key={code} className="warning-strip__group" data-warning-code={code}>
              <p className="warning-strip__line">
                {group.length > 1 ? (
                  <span className="warning-strip__count" data-testid={`warning-count-${code}`}>
                    {group.length}
                  </span>
                ) : null}
                {copy ?? first.message}
                {pages.length > 0 ? (
                  <span className="warning-strip__page">
                    {' '}({pages.length === 1 ? 'page' : 'pages'} {pages.join(', ')})
                  </span>
                ) : null}
              </p>

              {/* Where scene-level detail matters, name the scenes — the parser
                  already put the slug in each message. Collapsed, because the
                  count is the headline and the list is the follow-up. */}
              {group.length > 1 ? (
                <details className="warning-strip__detail">
                  <summary data-testid={`warning-expand-${code}`}>
                    Which {group.length}?
                  </summary>
                  <ul>
                    {group.map((w, i) => (
                      <li key={`${code}-${i}`}>{w.message}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}
