/**
 * THE BODY VIEW'S FIGURE — a person drawn by `drawBody` (Update 5, Prompt 14c).
 *
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * Read-only on purpose: no dragging, no editing on the figure, no photograph.
 * Every path comes from `lib/body-figure.ts`, the croquis's own model; this
 * file paints them. Each region carries a marker at the spot its callout
 * points at — ● measured, ○ drawn from the build, ◐ follows the thigh — and
 * the region's own `data-drawn-cm`, so what a test reads is what the drawing
 * used. The accessible name is built from the same measured regions
 * (`figureName`): one fact, two renderings, never two spellings.
 */
'use client';

import type { DrawnBody, DrawnRegion } from '../../lib/body-figure';
import { figureName } from '../../lib/body-view';
import type { MeasurementUnit } from '../../lib/units';

/** Markers are drawn for a person's regions only: `length` is a garment's. */
const MARKED = (r: DrawnRegion): boolean => r.region !== 'length';

function Marker({ region, at }: { region: DrawnRegion; at: { x: number; y: number } }): React.ReactElement {
  const r = 2.6;
  return (
    <g
      className={`bodyv__marker bodyv__marker--${region.source}`}
      data-region={region.region}
      data-source={region.source}
      data-drawn-cm={String(region.drawnCm)}
      data-clamped={region.clamped ? 'true' : 'false'}
    >
      <circle cx={at.x} cy={at.y} r={r} />
      {region.source === 'follows-thigh'
        ? <path d={`M ${at.x} ${at.y - r} A ${r} ${r} 0 0 0 ${at.x} ${at.y + r} Z`} className="bodyv__marker-half" />
        : null}
    </g>
  );
}

export function BodyFigure({ body, unit, size }: {
  body: DrawnBody;
  unit: MeasurementUnit;
  /** `full` beside the numbers; `mini` on a roster card, with no markers. */
  size: 'full' | 'mini';
}): React.ReactElement {
  const g = body.ellipses.ground;
  return (
    <svg
      viewBox={body.viewBox}
      className={`bodyv__figure bodyv__figure--${size}`}
      role="img"
      aria-label={figureName(body, unit)}
      data-testid={size === 'full' ? 'body-figure' : 'body-mini-figure'}
      data-view={body.view}
      data-build={body.build}
    >
      <ellipse cx={g.cx} cy={g.cy} rx={g.rx} ry={g.ry} className="bodyv__ground" />
      <g className="bodyv__body">
        {body.paths.filter((p) => p.part === 'body').map((p) => (
          <path key={p.key} d={p.d} data-part={p.key} className="bodyv__shape" />
        ))}
      </g>
      <g className="bodyv__lines" aria-hidden="true">
        {body.paths.filter((p) => p.part !== 'body').map((p) => (
          <path key={p.key} d={p.d} data-part={p.key} className={p.part === 'back' ? 'bodyv__back' : 'bodyv__line'} />
        ))}
      </g>
      {body.height !== null && size === 'full' ? (
        /* The figure's scale: crown to floor is the measured height. */
        <g className="bodyv__scale" data-testid="body-height-rule" data-height-cm={String(body.height.cm)} aria-hidden="true">
          <line x1={body.height.x} y1={body.height.top} x2={body.height.x} y2={body.height.bottom} />
          <line x1={body.height.x - 3} y1={body.height.top} x2={body.height.x + 3} y2={body.height.top} />
          <line x1={body.height.x - 3} y1={body.height.bottom} x2={body.height.x + 3} y2={body.height.bottom} />
        </g>
      ) : null}
      {size === 'full' ? (
        <g className="bodyv__markers">
          {body.regions.filter(MARKED).map((region) => {
            const callout = body.callouts.find((c) => c.region === region.region);
            return callout === undefined ? null : <Marker key={region.region} region={region} at={callout.anchor} />;
          })}
        </g>
      ) : null}
    </svg>
  );
}

/** Where a body would be, dashed — what an unmeasured person shows instead of a figure. */
export function BodyOutlineEmpty({ size, label }: { size: 'full' | 'mini'; label: string }): React.ReactElement {
  return (
    <svg
      viewBox="0 0 200 250"
      className={`bodyv__figure bodyv__figure--${size} bodyv__figure--empty`}
      role="img"
      aria-label={label}
      data-testid={size === 'full' ? 'body-empty-outline' : 'body-mini-empty'}
    >
      <ellipse cx="100" cy="26" rx="13" ry="15" className="bodyv__empty" />
      <path d="M 87 46 L 72 54 L 70 120 L 80 122 L 82 96 L 84 150 L 88 236 L 98 236 L 100 160 L 102 236 L 112 236 L 116 150 L 118 96 L 120 122 L 130 120 L 128 54 L 113 46 Z" className="bodyv__empty" />
    </svg>
  );
}
