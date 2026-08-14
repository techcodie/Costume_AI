/**
 * WARNING — the parse profile strip and the low-confidence banner.
 *
 * The prototype had neither. Zero occurrences of "warning", "confidence" or
 * "banner" across the whole file. Both exist here because the parser produces
 * the information and the whole point of `scripts.warnings` is that a parse the
 * parser is unsure about must not reach the UI looking identical to a confident
 * one.
 */
import { COLOR } from '../lib/tokens';
import type { ParseProfile, ParseWarning } from '../lib/api';

const STYLE_LABEL: Record<string, string> = {
  intext: 'Standard US (INT./EXT.)',
  numbered: 'Numbered scenes',
  scene_keyword: 'SCENE <n> headers',
  custom: 'Bare location headers',
  none: 'No header style detected',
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
 */
const WARNING_COPY: Record<string, string> = {
  low_margin_confidence:
    'We were less sure about where some scenes begin. This script did not give us enough ' +
    'clean page geometry to measure against, so we fell back on the text alone. The ' +
    'breakdown below is real — check the boundaries before you schedule from it.',
  no_header_style_detected:
    'We could not tell which heading convention this script uses, so scene boundaries are a ' +
    'best effort. Pick the format below if you know it.',
  mixed_header_styles:
    'This script mixes heading conventions. Scenes in the minority style may be missed.',
  duplicate_scene_number:
    'The same scene number appears twice. Scene numbers are locked production identifiers, so ' +
    'this is a fault in the source or in our reading — worth checking before the schedule.',
  unresolved_relative_time:
    'Some scenes are headed LATER with no time of day. We did not guess: a bare LATER can ' +
    'cross into night, and inheriting would be a guess dressed as a fact.',
  unpaired_dual_dialogue:
    'A side-by-side dialogue block did not pair cleanly. Cast on those scenes may be incomplete.',
  unrecognized_time_of_day:
    'A time of day we do not recognise was kept exactly as printed rather than normalised.',
  scanned_pdf: 'This document appears to be scanned.',
  style_forced_by_user: 'You chose this heading format; automatic detection was skipped.',
  no_recurring_header:
    'This script uses bare location headings and none of them recurs, so there was nothing to ' +
    'recognise them by. We returned one scene rather than guess at boundaries.',
};

export function ProfileStrip({
  profile, sceneCount, pageCount, sourceFormat, onOverride, noSceneNumbers,
}: {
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
  if (profile === null) return null;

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
        {noSceneNumbers ? (
          <span className="profile-strip__nonumbers" data-testid="no-scene-numbers">
            this script has no scene numbers
          </span>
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

/** The warning strip. Sits between the contact-sheet bar and the cards. */
export function WarningStrip({ warnings }: { warnings: ParseWarning[] }): React.ReactElement | null {
  const shown = warnings.filter((w) => w.severity !== 'info');
  if (shown.length === 0) return null;
  return (
    <div className="warning-strip" data-testid="warning-strip" role="status">
      <span className="warning-strip__mark" aria-hidden="true">▲</span>
      <div className="warning-strip__body">
        {shown.map((w, i) => (
          <p key={`${w.code}-${i}`} className="warning-strip__line" data-warning-code={w.code}>
            {WARNING_COPY[w.code] ?? w.message}
            {w.page !== undefined ? <span className="warning-strip__page"> (page {w.page})</span> : null}
          </p>
        ))}
      </div>
    </div>
  );
}
