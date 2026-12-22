/**
 * A PERSON'S MEASUREMENTS ON A STAND-IN PHOTOGRAPH — the Body view's Photo
 * mode (lib/stand-ins.ts).
 *
 * The figure closest to these measurements, from the chosen side, with a tape
 * across it at every measured girth carrying this person's number. The tapes
 * sit where THIS picture's body is, measured off it, so a curvy figure's waist
 * tape is on her waist and not on the mannequin's.
 *
 * It is never this person. The caption says so, and the picture's accessible
 * name says so, in the same words: a stand-in shown without the word is a
 * stock photograph passed off as the actor.
 */
'use client';

import { useMemo } from 'react';

import type { BodyNumbers, DrawnView } from '../../lib/body-figure';
import type { WarpRegion } from '../../lib/body-warp';
import {
  pickStandIn, standInBands, standInName, standInSrc, STAND_IN_WHY, type StandIn, type StandInBasis, type StandInKind,
} from '../../lib/stand-ins';
import { lengthText } from '../../lib/body-view';
import type { MeasurementUnit } from '../../lib/units';

const W = 900;
const H = 1200;
/*
 * THE MIDDLE 600 OF THE PICTURE'S 900. Every figure stands inside x 198-702,
 * measured across all 24 pictures, so the crop loses no body and leaves room
 * BESIDE the picture for the readings, which used to sit over the right arm.
 * The image is cropped by `object-fit: cover` in a 1:2 box and the tapes by
 * the same window in their viewBox, so the two stay in register.
 */
const CROP_X = 150;
const CROP_W = 600;

/** The Body view's number for each tape, and what the tape is called. */
const TAPES: readonly { region: WarpRegion; label: string; of: (n: BodyNumbers) => number | null | undefined }[] = [
  { region: 'shoulder', label: 'Shoulder', of: (n) => n.shoulderWidthCm },
  { region: 'chest', label: 'Chest', of: (n) => n.chestCm },
  { region: 'waist', label: 'Waist', of: (n) => n.waistCm },
  { region: 'hip', label: 'Hip', of: (n) => n.hipsCm },
  { region: 'thigh', label: 'Thigh', of: (n) => n.thighCm },
];

function usable(v: number | null | undefined): v is number {
  return v !== null && v !== undefined && Number.isFinite(v) && v > 0;
}

export function StandInPhoto({ kind, numbers, unit, view, pick }: {
  kind: StandInKind;
  numbers: BodyNumbers;
  unit: MeasurementUnit;
  view: DrawnView;
  /** The figure a surface has already settled on (a fitting's own pick), and why; else the closest to `numbers`. */
  pick?: { figure: StandIn; basis: StandInBasis };
}): React.ReactElement {
  const own = useMemo(() => pickStandIn(kind, numbers), [kind, numbers]);
  const { figure, basis } = pick !== undefined && pick.figure.kind === kind ? pick : own;
  const bands = standInBands(figure, view);
  const name = standInName(figure);
  const measured = TAPES.flatMap((t) => {
    const v = t.of(numbers);
    const b = bands[t.region];
    /* A profile's band has its own centre; a front or back is centred on the frame. */
    return usable(v) && b !== undefined ? [{ ...t, cm: v, y: b.y * H, half: b.halfWidth * W, cx: (b.cx ?? 0.5) * W }] : [];
  });

  return (
    <figure className="bodyv__photo" data-testid="body-standin-photo" data-stand-in={figure.id} data-view={view}>
      {/* With no tape there is no reading to stand beside the picture: the picture stands alone, centred. */}
      <div className={`bodyv__photo-frame${measured.length === 0 ? ' is-bare' : ''}`}>
        <div className="bodyv__photo-pic">
          <img
            src={standInSrc(figure, view)}
            width={W}
            height={H}
            alt={`${name}, ${view} view — not this person`}
            className="bodyv__photo-img"
            draggable={false}
          />
          {/* On the picture itself, so a screenshot of it carries the word too. The alt says it to a screen reader. */}
          <span className="bodyv__photo-chip" aria-hidden="true">Stand-in · not this person</span>
          <svg viewBox={`${CROP_X} 0 ${CROP_W} ${H}`} className="bodyv__photo-tapes" aria-hidden="true">
            {measured.map((t) => (
              <g key={t.region} className="bodyv__tape" data-region={t.region} data-cm={String(t.cm)}>
                {/* From the tape's end to the picture's edge, where its reading stands. */}
                <line x1={t.cx + t.half + 12} x2={CROP_X + CROP_W} y1={t.y} y2={t.y} className="bodyv__tape-lead" />
                <line x1={t.cx - t.half} x2={t.cx + t.half} y1={t.y} y2={t.y} className="bodyv__tape-line" />
                <circle cx={t.cx - t.half} cy={t.y} r={7} className="bodyv__tape-end" />
                <circle cx={t.cx + t.half} cy={t.y} r={7} className="bodyv__tape-end" />
              </g>
            ))}
          </svg>
        </div>
        {/* The readings, in HTML beside the picture so they stay sharp at any size and cover no body. */}
        {measured.length === 0 ? null : <div className="bodyv__photo-reads">
          {measured.map((t) => (
            <span
              key={t.region}
              className="bodyv__tape-label"
              data-testid={`body-standin-tape-${t.region}`}
              style={{ top: `${(t.y / H) * 100}%` }}
            >
              {t.label} {lengthText(t.cm, unit)}
            </span>
          ))}
        </div>}
      </div>
      <figcaption className="bodyv__photo-cap" data-testid="body-standin-caption">
        {name} — {STAND_IN_WHY[basis]}, not this person.
        {basis === 'closest' ? ' Each line is where that measurement is taken.' : null}
      </figcaption>
    </figure>
  );
}
