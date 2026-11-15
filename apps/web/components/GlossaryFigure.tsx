'use client';

/**
 * THE GLOSSARY'S FIGURE — a front view of a body, with every measurement in
 * the table drawn where it is TAKEN and carrying that row's number: a girth as
 * a tape across the body, a length along the arm or the leg, a stature beside
 * it. Dashed means taken on the back.
 *
 * Where a measurement goes comes from the measurement, never from its place in
 * the table. The first figure put its numbers at fixed spots for rows 1 to 12,
 * so "1" sat on the chest whatever row 1 measured. Now the place is the row's
 * `bodyRegion` (the library's vocabulary, `BodyRegion` in lib/api.ts), else its
 * name read against the same words — as every other reader of the library
 * does, and the mark says which. A measurement neither places is listed under
 * the figure as not drawn; none is put at a guessed spot.
 *
 * It is a schematic of where the tape goes. Exactly how a team takes each
 * measurement is the table's "How we measure", and the figure says so.
 */
import { REGION_LABELS, type BodyRegion } from '../lib/api';

export interface FigureRow { id: string; n: number; name: string; bodyRegion: BodyRegion | null }

type Pt = readonly [number, number];
const W = 300;
const H = 560;
const mid = W / 2;
const mirror = ([x, y]: Pt): Pt => [W - x, y];

/* ── the body: the left half from the neck round the arm and down the leg; the right half is its mirror ── */
const LEFT: readonly Pt[] = [
  [140, 70], [140, 96], [126, 104], [106, 110], [95, 116], [88, 126], [82, 150], [75, 186], [67, 224], [58, 262],
  [50, 298], [45, 312], [43, 328], [46, 342], [53, 344], [57, 330], [61, 306], [71, 268], [80, 230], [90, 192],
  [102, 158], [104, 176], [107, 200], [113, 226], [108, 250], [104, 274], [104, 300], [107, 340], [111, 380],
  [113, 404], [112, 432], [114, 460], [119, 496], [116, 512], [118, 528], [132, 532], [141, 528], [139, 506],
  [141, 466], [141, 432], [142, 404], [144, 360], [146, 324],
];
const OUTLINE: readonly Pt[] = [...LEFT, [mid, 306], ...[...LEFT].reverse().map(mirror)];

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** A smooth line through the points (Catmull–Rom, drawn as cubic Béziers), closed or open. */
function smooth(points: readonly Pt[], closed: boolean): string {
  const n = points.length;
  const at = (i: number): Pt => {
    const j = closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    const p = points[j];
    if (p === undefined) throw new Error('impossible: a point outside the outline');
    return p;
  };
  const [sx, sy] = at(0);
  let d = `M${sx},${sy}`;
  for (let i = 0; i < (closed ? n : n - 1); i += 1) {
    const [x0, y0] = at(i - 1);
    const [x1, y1] = at(i);
    const [x2, y2] = at(i + 1);
    const [x3, y3] = at(i + 2);
    d += `C${r1(x1 + (x2 - x0) / 6)},${r1(y1 + (y2 - y0) / 6)} ${r1(x2 - (x3 - x1) / 6)},${r1(y2 - (y3 - y1) / 6)} ${x2},${y2}`;
  }
  return closed ? `${d}Z` : d;
}
const BODY = smooth(OUTLINE, true);

/* ── where each region is drawn ── */

type Mark =
  | { kind: 'girth'; y: number; x1: number; x2: number; back: false; spots: readonly Pt[] }
  | { kind: 'path'; points: readonly Pt[]; back: boolean; spots: readonly Pt[] }
  | { kind: 'height'; spots: readonly Pt[] };

/** A tape around the torso at height y, from the body's left edge x to its mirror; the number sits just inside an end. */
const torso = (y: number, x: number): Mark => ({
  kind: 'girth', y, x1: x, x2: W - x, back: false, spots: [[x + 15, y], [W - x - 15, y], [mid, y]],
});
/**
 * A tape around the right leg (the viewer's right) at height y. The number sits on the tape, mid-leg:
 * just outside the leg is where a length down the outside leg runs.
 */
const leg = (y: number, inner: number, outer: number): Mark => ({
  kind: 'girth', y, x1: inner, x2: outer, back: false, spots: [[(inner + outer) / 2, y + 2], [outer + 13, y], [(inner + outer) / 2, y + 22]],
});

const PLACE: Record<Exclude<BodyRegion, 'length'>, Mark> = {
  neck: { kind: 'girth', y: 90, x1: 140, x2: 160, back: false, spots: [[173, 84], [127, 84]] },
  // Off centre: the centre is where a back length crosses it.
  shoulder: { kind: 'path', points: [[95, 116], [205, 116]], back: true, spots: [[122, 116], [178, 116], [mid, 116]] },
  'upper-bust': torso(162, 103),
  chest: torso(178, 104),
  'under-bust': torso(200, 107),
  waist: torso(226, 113),
  hip: torso(274, 104),
  sleeve: {
    kind: 'path', back: false, points: [[90, 112], [80, 128], [74, 152], [67, 188], [59, 226], [50, 264], [41, 302]],
    spots: [[48, 204], [40, 244], [56, 166]],
  },
  inseam: {
    kind: 'path', back: false, points: [[145, 314], [141, 350], [137, 404], [136, 440], [135, 470], [134, 500]],
    spots: [[137, 420], [139, 376], [135, 462]],
  },
  thigh: leg(330, 154.5, 193.5),
  knee: leg(404, 158, 187),
  ankle: leg(498, 161, 181),
  height: { kind: 'height', spots: [[276, 270], [276, 300]] },
};

/** "Length" names what it is a length of in its name; three are drawn, any other is not guessed at. */
const LENGTHS: readonly { test: RegExp; mark: Mark; where: string }[] = [
  {
    test: /back|nape/i, where: 'from the nape down the centre back to the waist',
    mark: { kind: 'path', back: true, points: [[mid, 98], [mid, 226]], spots: [[mid, 140], [mid, 120], [mid, 212]] },
  },
  {
    test: /front/i, where: 'from the shoulder at the neck down the front to the waist',
    mark: { kind: 'path', back: false, points: [[128, 104], [128, 226]], spots: [[128, 142], [128, 212]] },
  },
  {
    test: /outseam|outside leg|trouser|pant|leg length/i, where: 'from the waist down the outside leg to the ankle',
    mark: {
      kind: 'path', back: false,
      points: [[194, 226], [200, 250], [204, 274], [204, 300], [201, 340], [197, 380], [194, 404], [195, 432], [193, 460], [188, 496]],
      spots: [[214, 380], [214, 300], [212, 440]],
    },
  },
];

const WHERE: Record<Exclude<BodyRegion, 'length'>, string> = {
  neck: 'around the base of the neck',
  shoulder: 'across the back, shoulder point to shoulder point',
  'upper-bust': 'around the body under the arms, above the bust',
  chest: 'around the fullest part of the chest',
  'under-bust': 'around the ribcage, under the bust',
  waist: 'around the natural waist',
  hip: 'around the fullest part of the hips',
  sleeve: 'from the shoulder point down the arm to the wrist',
  inseam: 'from the crotch down the inside leg to the ankle',
  thigh: 'around the top of the thigh',
  knee: 'around the knee',
  ankle: 'around the ankle',
  height: 'from the top of the head to the floor',
};

/**
 * The region a NAME reads as, for a row whose region is not set — the most
 * specific words first, so "Under bust" is not read as "bust". A span is a
 * length whatever it starts or ends at, so "Front waist length" and "Waist to
 * hip" are lengths, never a tape around the waist.
 */
const BY_NAME: readonly (readonly [RegExp, BodyRegion])[] = [
  [/upper[\s-]*bust|high[\s-]*bust/i, 'upper-bust'],
  [/under[\s-]*bust|rib\s*cage/i, 'under-bust'],
  [/sleeve|arm\s*length/i, 'sleeve'],
  [/inseam|inside\s*leg|inner\s*leg/i, 'inseam'],
  [/height|stature/i, 'height'],
  [/length|outseam|\bto\b/i, 'length'],
  [/neck|collar/i, 'neck'],
  [/shoulder/i, 'shoulder'],
  [/chest|bust/i, 'chest'],
  [/waist/i, 'waist'],
  [/hip|seat/i, 'hip'],
  [/thigh/i, 'thigh'],
  [/knee/i, 'knee'],
  [/ankle/i, 'ankle'],
];
export function regionFromName(name: string): BodyRegion | null {
  return BY_NAME.find(([test]) => test.test(name))?.[1] ?? null;
}

interface Placed { row: FigureRow; mark: Mark; where: string; byName: boolean; region: BodyRegion }

/** Where a row is drawn, or null when nothing says. */
export function placeOf(row: Pick<FigureRow, 'name' | 'bodyRegion'>): { mark: Mark; where: string; byName: boolean; region: BodyRegion } | null {
  const region = row.bodyRegion ?? regionFromName(row.name);
  if (region === null) return null;
  const byName = row.bodyRegion === null;
  if (region === 'length') {
    const kind = LENGTHS.find((l) => l.test.test(row.name));
    return kind === undefined ? null : { mark: kind.mark, where: kind.where, byName, region };
  }
  return { mark: PLACE[region], where: WHERE[region], byName, region };
}

/** The number's place: the first of the mark's spots no number already drawn is too close to. */
function badgeSpots(placed: readonly Placed[]): Map<string, Pt> {
  const taken: Pt[] = [];
  const out = new Map<string, Pt>();
  for (const p of placed) {
    const free = p.mark.spots.find(([x, y]) => taken.every(([tx, ty]) => Math.hypot(tx - x, ty - y) >= 20));
    const spot = free ?? p.mark.spots[0] ?? [mid, mid];
    taken.push(spot);
    out.set(p.row.id, spot);
  }
  return out;
}

function MarkLines({ mark }: { mark: Mark }): React.ReactElement {
  if (mark.kind === 'girth') {
    const { y, x1, x2 } = mark;
    return (
      <>
        <path className="tgl__tape" d={`M${x1},${y} Q${(x1 + x2) / 2},${y + 5} ${x2},${y}`} />
        <circle className="tgl__end" cx={x1} cy={y} r={2.6} />
        <circle className="tgl__end" cx={x2} cy={y} r={2.6} />
      </>
    );
  }
  if (mark.kind === 'height') {
    return (
      <>
        <path className="tgl__ext" d={`M${mid + 4},23 H276 M188,532 H276`} />
        <path className="tgl__tape" d="M276,23 V532" />
        <path className="tgl__tick" d="M269,23 H283 M269,532 H283" />
      </>
    );
  }
  const first = mark.points[0];
  const last = mark.points[mark.points.length - 1];
  return (
    <>
      <path className={`tgl__tape${mark.back ? ' is-back' : ''}`} d={smooth(mark.points, false)} />
      {first === undefined ? null : <circle className="tgl__end" cx={first[0]} cy={first[1]} r={2.6} />}
      {last === undefined ? null : <circle className="tgl__end" cx={last[0]} cy={last[1]} r={2.6} />}
    </>
  );
}

export function GlossaryFigure({ rows, active, onActive }: {
  rows: readonly FigureRow[];
  /** The row being worked on in the table: its mark is drawn strong and the others faint. */
  active: string | null;
  onActive: (id: string | null) => void;
}): React.ReactElement {
  const placed: Placed[] = [];
  const unplaced: FigureRow[] = [];
  for (const row of rows) {
    const p = placeOf(row);
    if (p === null) unplaced.push(row); else placed.push({ row, ...p });
  }
  // Numbers are placed head to toe, so the ones that crowd (the chest bands) settle in the same order every time.
  const order = (m: Mark): number => (m.kind === 'girth' ? m.y : m.kind === 'height' ? 0 : (m.points[0]?.[1] ?? 0));
  const spots = badgeSpots([...placed].sort((a, b) => order(a.mark) - order(b.mark) || a.row.n - b.row.n));
  const isActive = active !== null && placed.some((p) => p.row.id === active);

  return (
    <figure className="tgl__figure" data-testid="glossary-figure">
      <svg viewBox={`0 0 ${W} ${H}`} className={`tgl__fig${isActive ? ' has-active' : ''}`} role="img"
        aria-label={placed.length === 0 ? 'A figure of a body; no measurement is drawn on it yet'
          : `A figure of a body with ${placed.map((p) => `${p.row.n} ${p.row.name}`).join(', ')} drawn where each is taken`}>
        <g aria-hidden="true">
          {/* The outline is the stroke behind the fill: where the parts overlap only the outer edge shows. */}
          <g className="tgl__body-line">
            <ellipse cx={mid} cy={50} rx={21} ry={27} />
            <path d={BODY} />
          </g>
          <g className="tgl__body-fill">
            <ellipse cx={mid} cy={50} rx={21} ry={27} />
            <path d={BODY} />
          </g>
          <text x={mid} y={H - 6} textAnchor="middle" className="tgl__caption">FRONT</text>
        </g>
        {placed.map((p) => (
          <g key={p.row.id} className={`tgl__mark${active === p.row.id ? ' is-active' : ''}`} data-testid="glossary-figure-mark"
            data-pom={p.row.id} data-region={p.region} data-by-name={p.byName ? 'true' : 'false'}
            onMouseEnter={() => onActive(p.row.id)} onMouseLeave={() => onActive(null)}>
            <title>{`${p.row.n}. ${p.row.name} — ${p.where}${p.byName ? ' (placed by its name; say where it is taken in the table)' : ''}`}</title>
            <MarkLines mark={p.mark} />
          </g>
        ))}
        {placed.map((p) => {
          const [x, y] = spots.get(p.row.id) ?? [mid, mid];
          return (
            <g key={`n-${p.row.id}`} className={`tgl__num${active === p.row.id ? ' is-active' : ''}`} aria-hidden="true"
              data-testid="glossary-figure-number" data-pom={p.row.id}>
              <circle className="tgl__badge" cx={x} cy={y} r={9.5} />
              <text className="tgl__badge-n" x={x} y={y + 3.6} textAnchor="middle">{p.row.n}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="tgl__legend">
        <span><span className="tgl__key" aria-hidden="true" /> taken on the front · <span className="tgl__key is-back" aria-hidden="true" /> on the back</span>
        <span>Each line is where its region places the tape; “How we measure” says exactly how your team takes it.</span>
        {unplaced.length === 0 ? null : (
          <span className="tgl__unplaced" data-testid="glossary-figure-unplaced">
            Not drawn — the figure cannot tell where {unplaced.length === 1 ? 'this is' : 'these are'} taken:{' '}
            {unplaced.map((u) => `${u.n} ${u.name}${(u.bodyRegion ?? regionFromName(u.name)) === 'length' ? ' (a length — its name does not say along what)' : ''}`).join(', ')}.
            {' '}Choose “Taken at” in the table.
          </span>
        )}
      </figcaption>
    </figure>
  );
}

/** "Taken at" for a row whose region is not set: what the figure read from its name, or that it is not drawn. */
export function unsetLabel(name: string): string {
  const read = regionFromName(name);
  if (read === null) return 'Not set — not drawn';
  return placeOf({ name, bodyRegion: null }) === null
    ? `Not set — reads as ${REGION_LABELS[read]}, not drawn`
    : `Not set — drawn at ${REGION_LABELS[read]} from its name`;
}
