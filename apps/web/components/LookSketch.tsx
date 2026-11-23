/**
 * THE LOOK SKETCH (preview36 `lookSVG`; D43; Update 5, Prompt 13h).
 *
 * Drawn wherever a look has no picture — the cast portal's scene, the look
 * reviews, the proposal's characters — and never presented as a photograph or
 * a render: it always carries its label, "Sketch from the look's colours"
 * (or, for a look with no colour chosen, says so), and its accessible name
 * says the same thing, so a screen reader is not told something the eye is
 * not.
 *
 * The figure is the HTML's, path for path: the paper, the shadow, then one of
 * four bodies — gown, kurta, suit, or the coat the HTML falls back to — and
 * the head. Its kind comes from the HTML's `lookKind` rules on the look's
 * name and garments; its colours are the look's own (lib/look-sketch.ts).
 */
import { useId } from 'react';

import {
  SKETCH_INK, SKETCH_LABEL, SKETCH_LABEL_NO_COLOURS, hasColours, lookKind, sketchPalette, type LookSketchFacts,
} from '../lib/look-sketch';

export function LookSketch({ name, sketch, size = 'md' }: {
  /** The look's name: part of what decides its kind, and of its accessible name. */
  name: string;
  sketch: LookSketchFacts;
  size?: 'sm' | 'md';
}): React.ReactElement {
  const raw = useId();
  const gradient = `lsk-${raw.replace(/[^A-Za-z0-9_-]/g, '')}`;
  const kind = lookKind(name, sketch.items);
  const [a, b, c] = sketchPalette(sketch.colors);
  const { skin } = SKETCH_INK;
  const label = hasColours(sketch.colors) ? SKETCH_LABEL : SKETCH_LABEL_NO_COLOURS;
  return (
    <figure className={`lsk lsk--${size}`} data-testid="look-sketch" data-kind={kind}>
      <svg viewBox="0 0 300 400" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${name}: ${label}`}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={SKETCH_INK.paperTop} />
            <stop offset="1" stopColor={SKETCH_INK.paperBottom} />
          </linearGradient>
        </defs>
        <rect width="300" height="400" fill={`url(#${gradient})`} />
        <ellipse cx="150" cy="378" rx="70" ry="9" fill={SKETCH_INK.shadow} />
        {kind === 'gown' ? (
          <g>
            <path d="M122 92h56l6 70-12 8h-44l-12-8z" fill={a} />
            <path d="M128 170h44l58 196H70z" fill={a} />
            <path d="M128 170h44l6 14h-56z" fill={b} />
            <path d="M122 96l-20 72 10 4 22-62z" fill={skin} />
            <path d="M178 96l20 72-10 4-22-62z" fill={skin} />
            <path d="M100 300q50 20 100 0" stroke={c} strokeWidth="3" fill="none" opacity=".8" />
            <path d="M90 340q60 22 120 0" stroke={c} strokeWidth="3" fill="none" opacity=".8" />
            <circle cx="150" cy="100" r="5" fill={c} />
          </g>
        ) : kind === 'kurta' ? (
          <g>
            <path d="M118 92h64l8 190h-80z" fill={a} />
            <path d="M118 92l-24 120 14 4 20-90z" fill={a} />
            <path d="M182 92l24 120-14 4-20-90z" fill={a} />
            <path d="M146 92h8v70h-8z" fill={c} />
            <path d="M110 282h80v6h-80z" fill={c} />
            <path d="M126 288h20l-4 80h-14z" fill={b} />
            <path d="M154 288h20l-2 80h-14z" fill={b} />
            <path d="M96 210l12 4 2 10-14-2z" fill={skin} />
            <path d="M204 210l-12 4-2 10 14-2z" fill={skin} />
            <path d="M112 240q38 8 76 0" stroke={c} strokeWidth="2" fill="none" opacity=".7" />
          </g>
        ) : kind === 'suit' ? (
          <g>
            <path d="M116 92h68l6 110h-80z" fill={a} />
            <path d="M140 92h20l-10 60z" fill={b} />
            <path d="M146 96h8l-4 40z" fill={c} />
            <path d="M116 92l-20 112 14 4 18-96z" fill={a} />
            <path d="M184 92l20 112-14 4-18-96z" fill={a} />
            <path d="M122 200h56l-4 166h-20l-4-120-4 120h-20z" fill={a} opacity=".92" />
            <path d="M118 362h30v8h-30zM152 362h30v8h-30z" fill={SKETCH_INK.shoe} />
            <circle cx="150" cy="160" r="3" fill={b} />
            <circle cx="150" cy="176" r="3" fill={b} />
          </g>
        ) : (
          <g>
            <path d="M112 92h76l14 250h-104z" fill={a} />
            <path d="M112 92l-22 130 14 4 20-104z" fill={a} />
            <path d="M188 92l22 130-14 4-20-104z" fill={a} />
            <path d="M108 90h26v10h-26zM166 90h26v10h-26z" fill={c} />
            <path d="M106 186h88v12h-88z" fill={b} />
            <rect x="143" y="186" width="14" height="12" fill={c} />
            {[118, 138, 158, 226, 250, 274, 298].map((y) => <circle key={y} cx="150" cy={y} r="3" fill={c} />)}
            <path d="M126 342h20v26h-20zM154 342h20v26h-20z" fill={SKETCH_INK.boot} />
            <path d="M90 222l12 4 2 10-14-2z" fill={skin} />
            <path d="M210 222l-12 4-2 10 14-2z" fill={skin} />
          </g>
        )}
        <g>
          <rect x="140" y="70" width="20" height="18" fill={skin} />
          <ellipse cx="150" cy="56" rx="21" ry="24" fill={skin} />
          <path d="M129 52q2-28 21-28t21 28q-6-14-21-14t-21 14z" fill={SKETCH_INK.hair} />
        </g>
      </svg>
      <figcaption className="lsk__label" data-testid="look-sketch-label" aria-hidden="true">{label}</figcaption>
    </figure>
  );
}
