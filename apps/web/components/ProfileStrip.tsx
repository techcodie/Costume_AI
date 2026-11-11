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

import { useState } from 'react';

import { COLOR } from '../lib/tokens';
import type { ParseProfile, ParseWarning } from '../lib/api';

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

/**
 * Plain English, no codes. A costume director is not debugging our parser.
 *
 * `low_margin_confidence` is the one that matters: segregating page furniture
 * can leave a short document with too few left edges to cluster, so every
 * geometry-gated rule stops trusting the margins and text-only rules run. The
 * breakdown is REAL — it is just weaker, and the user has to be told rather
 * than quietly handed a worse parse.
 *
 * And it is not an edge case. The shorter and more heavily furnished the
 * document, the more likely it is — a few revised pages, watermarked, under an
 * NDA is exactly what a costume director is sent first.
 *
 * EVERY ENTRY TAKES THE COUNT, because the count is the finding.
 *
 * The strip used to print one paragraph per warning. Ten scenes headed LATER
 * produced ten identical paragraphs, which pushed the contact sheet off screen
 * and — worse — said LESS than one paragraph would have: the reader learns
 * "some scenes" from each copy and has to count the copies to find out how
 * many. "10 scenes are headed LATER" is the sentence that was wanted, and it
 * can only be written where the group is known.
 */
const WARNING_COPY: Record<string, (n: number) => string> = {
  low_margin_confidence: () =>
    'We were less sure about where some scenes begin. This script did not give us enough ' +
    'clean page geometry to measure against, so we fell back on the text alone. The ' +
    'breakdown below is real — check the boundaries before you schedule from it.',
  no_header_style_detected: () =>
    'We could not tell which heading convention this script uses, so scene boundaries are a ' +
    'best effort. Pick the format below if you know it.',
  mixed_header_styles: () =>
    'This script mixes heading conventions. Scenes in the minority style may be missed.',
  duplicate_scene_number: (n) =>
    `${n === 1 ? 'A scene number appears' : `${n} scene numbers appear`} twice. Scene numbers ` +
    'are locked production identifiers, so this is a fault in the source or in our reading — ' +
    'worth checking before the schedule.',
  unresolved_relative_time: (n) =>
    `${n === 1 ? 'One scene is' : `${n} scenes are`} headed LATER with no time of day. ` +
    'We did not guess: a bare LATER can cross into night, and inheriting would be a guess ' +
    'dressed as a fact.',
  unpaired_dual_dialogue: (n) =>
    `${n === 1 ? 'A side-by-side dialogue block' : `${n} side-by-side dialogue blocks`} did not ` +
    'pair cleanly. Cast on those scenes may be incomplete.',
  unrecognized_time_of_day: (n) =>
    `${n === 1 ? 'A time of day we do not recognise was' : `${n} times of day we do not recognise were`} ` +
    'kept exactly as printed rather than normalised.',
  scanned_pdf: () => 'This document appears to be scanned.',
  style_forced_by_user: () => 'You chose this heading format; automatic detection was skipped.',
  no_recurring_header: () =>
    'This script uses bare location headings and none of them recurs, so there was nothing to ' +
    'recognise them by. We returned one scene rather than guess at boundaries.',
};

export function ProfileStrip({
  profile, sceneCount, pageCount, sourceFormat, onOverride, noSceneNumbers, allClear = false,
}: {
  /**
   * TRUE ONLY WHEN THE CALLER KNOWS NOTHING WARNED — no warning above info.
   * With it, and a confident parse with no close call, the strip folds to one
   * plain line with a Details toggle. Without it the strip never folds: a
   * warning, a low confidence or a close call is never folded, softened or
   * hidden, which is what this component's header exists to guarantee.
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

  /**
   * A close call is worth surfacing even when nothing warned.
   *
   * The real 124-page script came back `intext` at 0.74 — with `custom`
   * scoring 88 candidates against intext's 84. Precedence decided it, and
   * precedence was right, but the margin is thin enough that the user must be
   * able to SEE it and override rather than discover a wrong breakdown later.
   */
  const counts = Object.entries(profile.candidateCounts ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const runnerUp = counts.find(([style]) => style !== profile.style);
  const chosen = counts.find(([style]) => style === profile.style);
  const close =
    runnerUp !== undefined && chosen !== undefined && runnerUp[1] >= chosen[1] * 0.9;

  /*
   * FOLDED WHEN NOTHING IS WRONG. The scene and page counts and the
   * no-scene-numbers fact stay on the one line — they are what a reader
   * checks, and the header-count agreement with the contact sheet must stay
   * readable. Confidence and the override move behind Details.
   */
  const foldable = allClear && !close && profile.confidence >= 0.8 && profile.style !== 'none';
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
            {sourceFormat} · {sceneCount ?? '—'} scenes · {pageCount ?? '—'} pages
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
          {sourceFormat} · {sceneCount ?? '—'} scenes · {pageCount ?? '—'} pages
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

      {close ? (
        <div className="profile-strip__close" data-testid="profile-close-call">
          Close call — {runnerUp?.[0]} matched {runnerUp?.[1]} headings against{' '}
          {chosen?.[1]}. Worth a look.
        </div>
      ) : null}
    </div>
  );
}

/**
 * The warning strip. Sits between the contact-sheet bar and the cards.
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
export function WarningStrip({ warnings }: { warnings: ParseWarning[] }): React.ReactElement | null {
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

  return (
    <div className="warning-strip" data-testid="warning-strip" role="status">
      <span className="warning-strip__mark" aria-hidden="true">▲</span>
      <div className="warning-strip__body">
        {[...groups.entries()].map(([code, group]) => {
          const first = group[0];
          if (first === undefined) return null;
          const copy = WARNING_COPY[code];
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
                {copy !== undefined ? copy(group.length) : first.message}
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
  );
}
