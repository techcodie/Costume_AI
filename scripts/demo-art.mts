/**
 * DRAWINGS FOR THE DEMO SEED — garments, fabric, a workshop's rail, a pattern
 * sheet — rendered to PNG here, so no image is committed and none is a
 * photograph of anything. Every picture is plainly an illustration: flat
 * shapes on paper, in the app's own colours.
 *
 * Zero dependencies: polygons are filled by scanline at three times the size
 * and averaged down, which is all the smoothing a flat illustration needs, and
 * the PNG is written with node:zlib.
 *
 * Deterministic: the same call gives the same bytes, so the same sha256, so a
 * second seed run stores nothing new and re-points nothing.
 */
import { deflateSync } from 'node:zlib';

export type RGB = readonly [number, number, number];
type Pt = readonly [number, number];

const S = 3;

export const hex = (h: string): RGB => {
  const n = Number.parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (c: RGB, t: number): RGB => (t < 0 ? mix(c, [0, 0, 0], -t) : mix(c, [255, 255, 255], t));

/** A canvas in output pixels; everything is drawn at S× and averaged down by `png()`. */
class Canvas {
  readonly W: number;
  readonly H: number;
  private readonly px: Float32Array;

  constructor(readonly w: number, readonly h: number, bg: RGB) {
    this.W = w * S; this.H = h * S;
    this.px = new Float32Array(this.W * this.H * 3);
    for (let i = 0; i < this.W * this.H; i += 1) { this.px[i * 3] = bg[0]; this.px[i * 3 + 1] = bg[1]; this.px[i * 3 + 2] = bg[2]; }
  }

  private blend(i: number, c: RGB, a: number): void {
    const o = i * 3;
    this.px[o] = (this.px[o] ?? 0) * (1 - a) + c[0] * a;
    this.px[o + 1] = (this.px[o + 1] ?? 0) * (1 - a) + c[1] * a;
    this.px[o + 2] = (this.px[o + 2] ?? 0) * (1 - a) + c[2] * a;
  }

  /** Top-to-bottom gradient over the whole canvas. */
  vgrad(top: RGB, bottom: RGB): void {
    for (let y = 0; y < this.H; y += 1) {
      const c = mix(top, bottom, y / (this.H - 1));
      for (let x = 0; x < this.W; x += 1) { const o = (y * this.W + x) * 3; this.px[o] = c[0]; this.px[o + 1] = c[1]; this.px[o + 2] = c[2]; }
    }
  }

  /** Fill a polygon (even-odd), optionally with a per-sample colour function for textures. */
  poly(points: readonly Pt[], c: RGB, a = 1, tex?: (x: number, y: number) => RGB): void {
    const ps = points.map(([x, y]) => [x * S, y * S] as const);
    let minY = Infinity; let maxY = -Infinity;
    for (const [, y] of ps) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const y0 = Math.max(0, Math.floor(minY)); const y1 = Math.min(this.H - 1, Math.ceil(maxY));
    const xs: number[] = [];
    for (let y = y0; y <= y1; y += 1) {
      const sy = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < ps.length; i += 1) {
        const p = ps[i]; const q = ps[(i + 1) % ps.length];
        if (p === undefined || q === undefined) continue;
        const [ax, ay] = p; const [bx, by] = q;
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((m, n) => m - n);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const from = Math.max(0, Math.ceil((xs[k] ?? 0) - 0.5)); const to = Math.min(this.W - 1, Math.floor((xs[k + 1] ?? 0) - 0.5));
        for (let x = from; x <= to; x += 1) this.blend(y * this.W + x, tex === undefined ? c : tex(x / S, y / S), a);
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
    const pts: Pt[] = [];
    for (let i = 0; i < 48; i += 1) { const t = (i / 48) * Math.PI * 2; pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]); }
    this.poly(pts, c, a);
  }

  rect(x: number, y: number, w: number, h: number, c: RGB, a = 1): void {
    this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], c, a);
  }

  line(x1: number, y1: number, x2: number, y2: number, width: number, c: RGB, a = 1): void {
    const dx = x2 - x1; const dy = y2 - y1; const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (width / 2); const ny = (dx / len) * (width / 2);
    this.poly([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], c, a);
  }

  /** The picture, averaged down to its output size, as a PNG. */
  png(): Buffer {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y += 1) {
      raw[y * (this.w * 3 + 1)] = 0;
      for (let x = 0; x < this.w; x += 1) {
        let r = 0; let g = 0; let b = 0;
        for (let sy = 0; sy < S; sy += 1) {
          for (let sx = 0; sx < S; sx += 1) {
            const o = ((y * S + sy) * this.W + (x * S + sx)) * 3;
            r += this.px[o] ?? 0; g += this.px[o + 1] ?? 0; b += this.px[o + 2] ?? 0;
          }
        }
        const o = y * (this.w * 3 + 1) + 1 + x * 3;
        raw[o] = Math.round(r / (S * S)); raw[o + 1] = Math.round(g / (S * S)); raw[o + 2] = Math.round(b / (S * S));
      }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(this.w, 0); header.writeUInt32BE(this.h, 4);
    header[8] = 8; header[9] = 2;
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/* ── textures, by the colour of the cloth ── */

export type Weave = 'plain' | 'twill' | 'velvet' | 'silk' | 'linen' | 'knit' | 'check' | 'zari';

function weave(kind: Weave, base: RGB, accent: RGB): (x: number, y: number) => RGB {
  switch (kind) {
    case 'twill': return (x, y) => (((x + y) % 4) < 1.2 ? shade(base, -0.12) : base);
    case 'velvet': return (x, y) => shade(base, 0.16 * Math.sin((x * 0.05) + (y * 0.02)) - 0.04);
    case 'silk': return (x, y) => shade(base, 0.22 * Math.sin(x * 0.06 + y * 0.015) + 0.04);
    case 'linen': return (x, y) => ((x % 3) < 0.7 || (y % 3) < 0.7 ? shade(base, -0.07) : base);
    case 'knit': return (x, y) => (((x % 6) < 3) !== ((y % 4) < 2) ? shade(base, -0.08) : base);
    case 'check': return (x, y) => ((x % 14) < 2 || (y % 14) < 2 ? accent : base);
    case 'zari': return (x, y) => {
      const cx = (x % 16) - 8; const cy = (y % 16) - 8;
      return cx * cx + cy * cy < 7 ? accent : (Math.abs(cx) + Math.abs(cy) < 2 ? shade(accent, 0.2) : base);
    };
    default: return () => base;
  }
}

/* ── garments, drawn in a 100 × 140 box ── */

export type Garment =
  | 'coat' | 'greatcoat' | 'dress' | 'gown' | 'jacket' | 'waistcoat' | 'kurta' | 'cape' | 'trousers'
  | 'blouse' | 'tunic' | 'tee' | 'suit' | 'sweater' | 'raincoat' | 'spencer' | 'sherwani' | 'shirt';

export interface Look { garment: Garment; cloth: RGB; trim?: RGB; weave?: Weave }

const GOLD: RGB = hex('#c8a14a');
const INK: RGB = hex('#1f2a37');

type Draw = Canvas;
type Tx = (x: number, y: number) => Pt;

const mirror = (ps: readonly Pt[]): Pt[] => ps.map(([x, y]) => [100 - x, y] as const);

function drawGarment(cv: Draw, t: Tx, look: Look): void {
  const { garment, cloth } = look;
  const trim = look.trim ?? shade(cloth, -0.35);
  const P = (ps: readonly Pt[]): Pt[] => ps.map(([x, y]) => t(x, y));
  /** A part of the garment; a textured part is woven in its own colour, so a darker sleeve keeps the cloth. */
  const fill = (ps: readonly Pt[], c: RGB, a = 1, textured = false): void => {
    cv.poly(P(ps), c, a, textured ? weave(look.weave ?? 'plain', c, trim) : undefined);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a = 1): void => {
    const [ax, ay] = t(x1, y1); const [bx, by] = t(x2, y2); const [ux] = t(1, 0); const [zx] = t(0, 0);
    cv.line(ax, ay, bx, by, w * (ux - zx), c, a);
  };
  const dot = (x: number, y: number, r: number, c: RGB): void => {
    const [cx, cy] = t(x, y); const [ux] = t(1, 0); const [zx] = t(0, 0);
    cv.ellipse(cx, cy, r * (ux - zx), r * (ux - zx), c);
  };
  const dark = shade(cloth, -0.18);
  const sleeve = (top: number, cuffY: number, outer: number, inner: number): void => {
    const L: Pt[] = [[top, 13], [top - 8, 17], [outer, cuffY], [outer + 11, cuffY + 2], [inner, 30]];
    fill(L, dark, 1, true); fill(mirror(L), dark, 1, true);
    line(outer + 0.5, cuffY - 6, outer + 10.5, cuffY - 4, 1.2, trim, 0.8); line(100 - outer - 0.5, cuffY - 6, 100 - outer - 10.5, cuffY - 4, 1.2, trim, 0.8);
  };

  switch (garment) {
    case 'coat': case 'greatcoat': case 'raincoat': case 'sherwani': {
      const hem = garment === 'sherwani' ? 118 : 132;
      sleeve(25, garment === 'sherwani' ? 80 : 84, 9, 25);
      const body: Pt[] = [[40, 7], [60, 7], [74, 14], [76, 42], [garment === 'sherwani' ? 74 : 80, hem], [garment === 'sherwani' ? 26 : 20, hem], [24, 42], [26, 14]];
      fill(body, cloth, 1, true);
      if (garment === 'sherwani') {
        fill([[44, 3], [56, 3], [58, 8], [42, 8]], trim);
        line(50, 8, 50, hem, 1, shade(cloth, -0.3));
        for (let i = 0; i < 8; i += 1) dot(50, 14 + i * 9, 1.4, GOLD);
      } else {
        fill([[41, 7], [50, 46], [44, 9]], trim); fill(mirror([[41, 7], [50, 46], [44, 9]]), trim);
        fill([[40, 7], [60, 7], [57, 2], [43, 2]], shade(trim, 0.08));
        line(50, 46, 50, hem, 0.9, shade(cloth, -0.32));
        const rows = garment === 'greatcoat' ? [45, 55] : garment === 'raincoat' ? [53] : [46, 54];
        for (const x of rows) for (const y of [54, 66, 78, 90]) dot(x, y, 1.5, garment === 'raincoat' ? shade(cloth, -0.4) : GOLD);
        if (garment === 'raincoat') fill([[24, 62], [76, 62], [76, 67], [24, 67]], shade(cloth, -0.22));
        line(28, 96, 40, 96, 1.2, shade(cloth, -0.3)); line(60, 96, 72, 96, 1.2, shade(cloth, -0.3));
        if (garment === 'greatcoat') { fill([[24, 14], [34, 12], [34, 18], [26, 19]], GOLD); fill(mirror([[24, 14], [34, 12], [34, 18], [26, 19]]), GOLD); }
      }
      fill([[20, hem - 3], [80, hem - 3], [80, hem], [20, hem]], shade(cloth, -0.12), 0.7);
      break;
    }
    case 'jacket': case 'tunic': case 'suit': case 'spencer': {
      const hem = garment === 'spencer' ? 52 : garment === 'tunic' ? 92 : 84;
      sleeve(25, 80, 10, 25);
      const body: Pt[] = [[40, 7], [60, 7], [74, 14], [76, 40], [75, hem], [25, hem], [24, 40], [26, 14]];
      fill(body, cloth, 1, true);
      if (garment === 'tunic') {
        fill([[42, 2], [58, 2], [59, 8], [41, 8]], trim);
        fill([[24, 13], [35, 11], [35, 17], [25, 18]], GOLD); fill(mirror([[24, 13], [35, 11], [35, 17], [25, 18]]), GOLD);
        for (const y of [24, 34, 44, 54]) line(36, y, 64, y, 1.1, GOLD, 0.9);
        fill([[25, 66], [75, 66], [75, 71], [25, 71]], shade(trim, -0.1));
        dot(50, 68.5, 2.2, GOLD);
      } else {
        fill([[41, 7], [50, 36], [44, 9]], trim); fill(mirror([[41, 7], [50, 36], [44, 9]]), trim);
        line(50, 36, 50, hem, 0.9, shade(cloth, -0.3));
        for (const y of [44, 56]) dot(53, y, 1.4, shade(cloth, -0.45));
        if (garment === 'jacket') {
          for (const [x, y] of [[30, 30], [62, 30], [30, 60], [62, 60]] as const) fill([[x, y], [x + 10, y], [x + 10, y + 10], [x, y + 10]], shade(cloth, -0.08));
        }
      }
      if (garment === 'suit') {
        const legs: Pt[] = [[30, 86], [49, 86], [47, 138], [33, 138]];
        fill(legs, shade(cloth, -0.06), 1, true); fill(mirror(legs), shade(cloth, -0.06), 1, true);
        line(40, 90, 40, 136, 0.6, shade(cloth, -0.3)); line(60, 90, 60, 136, 0.6, shade(cloth, -0.3));
      }
      break;
    }
    case 'waistcoat': {
      const body: Pt[] = [[36, 6], [44, 6], [50, 36], [56, 6], [64, 6], [72, 14], [74, 74], [62, 82], [50, 76], [38, 82], [26, 74], [28, 14]];
      fill(body, cloth, 1, true);
      line(50, 36, 50, 76, 0.9, shade(cloth, -0.32));
      for (const y of [42, 50, 58, 66]) dot(50, y, 1.5, GOLD);
      line(32, 56, 42, 55, 1.2, shade(cloth, -0.3)); line(58, 55, 68, 56, 1.2, shade(cloth, -0.3));
      break;
    }
    case 'dress': case 'gown': case 'blouse': {
      const gown = garment === 'gown';
      if (garment !== 'gown') {
        const L: Pt[] = [[31, 12], [21, 16], [17, garment === 'blouse' ? 28 : 32], [27, 35], [33, 22]];
        fill(L, dark, 1, true); fill(mirror(L), dark, 1, true);
      }
      const bodice: Pt[] = gown
        ? [[36, 16], [44, 12], [50, 18], [56, 12], [64, 16], [64, 34], [60, 50], [40, 50], [36, 34]]
        : [[38, 8], [62, 8], [70, 12], [68, 30], [64, 48], [36, 48], [32, 30], [30, 12]];
      fill(bodice, cloth, 1, true);
      if (garment === 'blouse') {
        fill([[36, 48], [64, 48], [66, 60], [34, 60]], cloth, 1, true);
        line(50, 10, 50, 58, 0.8, shade(cloth, -0.3));
        for (const y of [20, 32, 44]) dot(50, y, 1.2, shade(cloth, -0.4));
        break;
      }
      fill([[36, 46], [64, 46], [64, 51], [36, 51]], look.trim ?? shade(cloth, -0.3));
      const skirt: Pt[] = gown ? [[38, 51], [62, 51], [88, 136], [12, 136]] : [[36, 51], [64, 51], [82, 128], [18, 128]];
      fill(skirt, cloth, 1, true);
      const bottom = gown ? 136 : 128;
      for (const x of [-14, -5, 5, 14]) line(50 + x * 0.35, 54, 50 + x * (gown ? 2.4 : 1.9), bottom - 2, 0.9, shade(cloth, -0.16), 0.8);
      if (!gown) cv.ellipse(...t(50, 9), (t(7, 0)[0] - t(0, 0)[0]), (t(0, 4)[1] - t(0, 0)[1]), shade(cloth, -0.4));
      break;
    }
    case 'kurta': {
      const L: Pt[] = [[31, 12], [20, 16], [12, 66], [22, 68], [30, 26]];
      fill(L, dark, 1, true); fill(mirror(L), dark, 1, true);
      const legs: Pt[] = [[38, 104], [49, 104], [47, 138], [40, 138]];
      fill(legs, look.trim ?? hex('#efe6d2'), 1); fill(mirror(legs), look.trim ?? hex('#efe6d2'), 1);
      const body: Pt[] = [[40, 7], [60, 7], [70, 12], [72, 50], [74, 110], [56, 110], [50, 92], [44, 110], [26, 110], [28, 50], [30, 12]];
      fill(body, cloth, 1, true);
      fill([[44, 3], [56, 3], [57, 8], [43, 8]], shade(cloth, -0.25));
      line(50, 8, 50, 38, 1.4, shade(cloth, -0.28));
      for (const y of [14, 22, 30]) dot(50, y, 1.1, GOLD);
      break;
    }
    case 'cape': {
      const body: Pt[] = [[42, 8], [58, 8], [78, 22], [92, 112], [8, 112], [22, 22]];
      fill(body, cloth, 1, true);
      fill([[40, 4], [60, 4], [64, 14], [36, 14]], look.trim ?? shade(cloth, -0.3));
      dot(46, 15, 2, GOLD); dot(54, 15, 2, GOLD); line(46, 15, 54, 15, 1, GOLD);
      for (const x of [-20, -8, 8, 20]) line(50 + x * 0.6, 24, 50 + x * 1.9, 108, 0.9, shade(cloth, -0.16), 0.8);
      break;
    }
    case 'trousers': {
      fill([[28, 10], [72, 10], [72, 16], [28, 16]], shade(cloth, -0.2));
      const leg: Pt[] = [[28, 16], [50, 16], [50, 32], [46, 136], [30, 136], [27, 60]];
      fill(leg, cloth, 1, true); fill(mirror(leg), cloth, 1, true);
      line(38, 20, 38, 134, 0.7, shade(cloth, -0.25)); line(62, 20, 62, 134, 0.7, shade(cloth, -0.25));
      break;
    }
    case 'shirt': {
      // A collared shirt: long sleeves, a button stand, two collar points.
      sleeve(29, 82, 12, 31);
      const body: Pt[] = [[40, 8], [60, 8], [72, 14], [73, 50], [72, 98], [28, 98], [27, 50], [28, 14]];
      fill(body, cloth, 1, true);
      fill([[40, 8], [50, 18], [44, 22], [37, 12]], shade(cloth, -0.12)); fill(mirror([[40, 8], [50, 18], [44, 22], [37, 12]]), shade(cloth, -0.12));
      line(50, 18, 50, 96, 1.6, shade(cloth, -0.1));
      for (const y of [26, 40, 54, 68, 82]) dot(50, y, 1.1, look.trim ?? shade(cloth, -0.45));
      fill([[32, 30], [42, 30], [42, 38], [32, 38]], shade(cloth, -0.06));
      break;
    }
    case 'tee': case 'sweater': {
      const L: Pt[] = garment === 'tee' ? [[32, 14], [16, 22], [22, 40], [32, 34]] : [[32, 14], [18, 20], [12, 86], [22, 88], [31, 30]];
      fill(L, dark, 1, true); fill(mirror(L), dark, 1, true);
      const body: Pt[] = [[40, 10], [60, 10], [70, 14], [70, 96], [30, 96], [30, 14]];
      fill(body, cloth, 1, true);
      cv.ellipse(...t(50, 12), (t(9, 0)[0] - t(0, 0)[0]), (t(0, 4)[1] - t(0, 0)[1]), shade(cloth, -0.3));
      if (garment === 'sweater') {
        fill([[30, 90], [70, 90], [70, 96], [30, 96]], shade(cloth, -0.15), 1);
        for (let x = 32; x < 70; x += 3) line(x, 90, x, 96, 0.5, shade(cloth, -0.3), 0.7);
      }
      break;
    }
    default: break;
  }
}

/* ── scenes ── */

const PAPER_TOP: RGB = hex('#f6f0e3');
const PAPER_BOTTOM: RGB = hex('#e9dfcb');

/** How far down its 100 × 140 box each garment reaches, top to hem — so a short one is framed by its own height. */
const EXTENT: Record<Garment, readonly [number, number]> = {
  coat: [2, 132], greatcoat: [2, 132], raincoat: [2, 132], sherwani: [3, 118], dress: [5, 128], gown: [12, 136],
  jacket: [2, 86], tunic: [2, 92], suit: [2, 138], spencer: [2, 86], waistcoat: [6, 82], kurta: [3, 138], cape: [4, 112],
  trousers: [10, 136], blouse: [8, 60], tee: [8, 96], sweater: [8, 96], shirt: [8, 98],
};

/** The transform that fits a garment in a frame of width w and height h, centred, with room for its shadow. */
function framed(garment: Garment, cx: number, top: number, w: number, h: number): { t: Tx; bottom: number } {
  const [g0, g1] = EXTENT[garment];
  const k = Math.min(h / (g1 - g0), w / 100);
  const y0 = top + (h - (g1 - g0) * k) / 2 - g0 * k;
  return { t: (x, y) => [cx + (x - 50) * k, y0 + y * k], bottom: y0 + g1 * k };
}

/** A catalogue photograph's stand-in: one garment on paper, with its shadow. 400 × 300. */
export function garmentCard(look: Look): Buffer {
  const cv = new Canvas(400, 300, PAPER_TOP);
  cv.vgrad(PAPER_TOP, PAPER_BOTTOM);
  const { t, bottom } = framed(look.garment, 200, 16, 300, 250);
  cv.ellipse(200, Math.min(290, bottom + 8), 88, 8, shade(PAPER_BOTTOM, -0.12), 0.9);
  drawGarment(cv, t, look);
  return cv.png();
}

/** A fabric house's shelf: bolts of its cloth, two rows. 600 × 340. */
export function boltShelf(wall: RGB, cloths: readonly (readonly [RGB, Weave])[]): Buffer {
  const cv = new Canvas(600, 340, wall);
  cv.vgrad(shade(wall, 0.08), shade(wall, -0.12));
  const wood: RGB = hex('#7a5a3a');
  for (const shelfY of [150, 300]) {
    cv.rect(30, shelfY, 540, 12, wood);
    cv.rect(30, shelfY + 12, 540, 6, shade(wood, -0.3), 0.7);
  }
  for (const [i, [cloth, kind]] of cloths.entries()) {
    const row = i % 2; const col = Math.floor(i / 2);
    const x = 56 + col * 172; const yBottom = row === 0 ? 150 : 300;
    for (let b = 0; b < 2; b += 1) {
      const by = yBottom - 52 - b * 50; const bx = x + b * 14;
      cv.poly([[bx + 20, by], [bx + 146, by], [bx + 146, by + 48], [bx + 20, by + 48]], cloth, 1, weave(kind, cloth, GOLD));
      cv.ellipse(bx + 20, by + 24, 12, 24, shade(cloth, -0.28));
      cv.ellipse(bx + 20, by + 24, 4, 8, shade(cloth, -0.5));
      cv.line(bx + 20, by + 47, bx + 146, by + 47, 2, shade(cloth, -0.3), 0.6);
    }
  }
  return cv.png();
}

/** A bolt or a swatch of cloth, folded at one corner. 400 × 300. */
export function fabricCard(cloth: RGB, kind: Weave, accent: RGB = GOLD): Buffer {
  const cv = new Canvas(400, 300, PAPER_TOP);
  cv.vgrad(PAPER_TOP, PAPER_BOTTOM);
  const tex = weave(kind, cloth, accent);
  cv.poly([[96, 40], [304, 40], [304, 216], [262, 258], [96, 258]], shade(PAPER_BOTTOM, -0.16), 0.6);
  cv.poly([[90, 34], [298, 34], [298, 210], [256, 252], [90, 252]], cloth, 1, tex);
  cv.poly([[256, 252], [298, 210], [262, 216]], shade(cloth, -0.25));
  cv.line(90, 34, 298, 34, 2, shade(cloth, -0.2), 0.6);
  return cv.png();
}

/** A tile of reference: a swatch for a material request or a trim. 240 × 240. */
export function swatchTile(cloth: RGB, kind: Weave, accent: RGB = GOLD, buttons = false): Buffer {
  const cv = new Canvas(240, 240, cloth);
  cv.poly([[0, 0], [240, 0], [240, 240], [0, 240]], cloth, 1, weave(kind, cloth, accent));
  if (buttons) {
    for (const [x, y] of [[70, 70], [170, 70], [70, 170], [170, 170], [120, 120]] as const) {
      cv.ellipse(x + 3, y + 4, 26, 26, shade(cloth, -0.35), 0.6);
      cv.ellipse(x, y, 26, 26, accent);
      cv.ellipse(x - 6, y - 7, 9, 7, shade(accent, 0.45), 0.8);
      cv.ellipse(x, y, 17, 17, shade(accent, -0.15), 0.35);
    }
  }
  return cv.png();
}

/** A workshop's cover: a rail of its own garments against a wall. 600 × 340. */
export function railCover(wall: RGB, looks: readonly Look[]): Buffer {
  const cv = new Canvas(600, 340, wall);
  cv.vgrad(shade(wall, 0.08), shade(wall, -0.12));
  cv.rect(0, 286, 600, 54, shade(wall, -0.3), 0.55);
  cv.rect(40, 46, 520, 6, INK, 0.85);
  cv.rect(46, 46, 6, 250, INK, 0.85); cv.rect(548, 46, 6, 250, INK, 0.85);
  const n = looks.length;
  const pitch = 400 / Math.max(1, n - 1);
  for (const [i, look] of looks.entries()) {
    const cx = 100 + i * pitch;
    cv.line(cx, 52, cx, 62, 2, INK, 0.8);
    cv.line(cx - 18, 70, cx, 60, 2, INK, 0.8); cv.line(cx + 18, 70, cx, 60, 2, INK, 0.8);
    // Every garment hangs from the same rail at one scale, so a coat is longer than a tee, as it is.
    const k = Math.min(210 / 140, (pitch * 1.25) / 100);
    drawGarment(cv, (x, y) => [cx + (x - 50) * k, 64 + y * k], look);
  }
  return cv.png();
}

/** A mood tile: the palette as cloth, with one silhouette. 360 × 270. */
export function moodTile(palette: readonly RGB[], look: Look): Buffer {
  const cv = new Canvas(360, 270, PAPER_TOP);
  cv.vgrad(PAPER_TOP, PAPER_BOTTOM);
  const weaves: readonly Weave[] = ['velvet', 'twill', 'silk', 'linen'];
  for (const [i, c] of palette.slice(0, 4).entries()) {
    const x = 18 + (i % 2) * 84; const y = 18 + Math.floor(i / 2) * 116;
    cv.poly([[x, y], [x + 76, y], [x + 76, y + 108], [x, y + 108]], c, 1, weave(weaves[i % 4] ?? 'plain', c, GOLD));
  }
  const k = 236 / 140;
  drawGarment(cv, (x, y) => [266 + (x - 50) * k * 0.9, 16 + y * k], look);
  return cv.png();
}

/** A pattern sheet: the garment's pieces drawn flat on kraft paper, with grainlines. 360 × 270. */
export function patternSheet(pieces: number): Buffer {
  const cv = new Canvas(360, 270, hex('#e8d9b8'));
  cv.vgrad(hex('#ecdfc2'), hex('#dccaa3'));
  const ink = hex('#3b3226');
  const shapes: readonly (readonly Pt[])[] = [
    [[24, 24], [120, 18], [128, 120], [100, 240], [30, 246]],
    [[146, 30], [232, 22], [244, 112], [214, 238], [150, 240]],
    [[262, 34], [334, 40], [336, 140], [300, 150], [262, 128]],
    [[262, 168], [334, 166], [338, 244], [266, 246]],
  ];
  for (const s of shapes.slice(0, Math.max(2, Math.min(4, pieces)))) {
    cv.poly(s, hex('#f3ead6'), 0.55);
    for (let i = 0; i < s.length; i += 1) {
      const a = s[i]; const b = s[(i + 1) % s.length];
      if (a !== undefined && b !== undefined) cv.line(a[0], a[1], b[0], b[1], 1.6, ink, 0.85);
    }
    const xs = s.map(([x]) => x); const ys = s.map(([, y]) => y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2; const top = Math.min(...ys) + 26; const bottom = Math.max(...ys) - 26;
    cv.line(cx, top, cx, bottom, 1.2, ink, 0.7);
    cv.poly([[cx, top - 6], [cx - 5, top + 4], [cx + 5, top + 4]], ink, 0.7);
    cv.poly([[cx, bottom + 6], [cx - 5, bottom - 4], [cx + 5, bottom - 4]], ink, 0.7);
  }
  return cv.png();
}

/**
 * A still from a sample video, for Video analysis's frames (tier W): a set — wall, floor and a pool of light —
 * with one or two garments on stands, drawn flat like every picture here. 480 × 270, the video's own 16:9.
 */
export function videoStill(wall: RGB, looks: readonly Look[]): Buffer {
  const cv = new Canvas(480, 270, wall);
  cv.vgrad(shade(wall, 0.12), shade(wall, -0.22));
  cv.rect(0, 214, 480, 56, shade(wall, -0.42), 0.75);
  cv.ellipse(240, 220, 210, 26, shade(wall, 0.3), 0.22);
  const n = Math.max(1, looks.length);
  for (const [i, look] of looks.entries()) {
    const cx = (480 * (i + 1)) / (n + 1);
    const { t, bottom } = framed(look.garment, cx, 20, 160, 186);
    cv.rect(cx - 2, Math.min(bottom - 4, 218), 4, Math.max(0, 222 - Math.min(bottom - 4, 218)), INK, 0.8);
    cv.ellipse(cx, 224, 28, 5, INK, 0.55);
    drawGarment(cv, t, look);
  }
  return cv.png();
}

/** A garment on a dress form, for a measurement guide's reference. 240 × 320. */
export function formCard(look: Look): Buffer {
  const cv = new Canvas(240, 320, PAPER_TOP);
  cv.vgrad(PAPER_TOP, PAPER_BOTTOM);
  const { t, bottom } = framed(look.garment, 120, 16, 200, 230);
  cv.rect(117, bottom - 4, 6, 300 - bottom, INK, 0.8);
  cv.poly([[84, 300], [156, 300], [150, 308], [90, 308]], INK, 0.8);
  drawGarment(cv, t, look);
  return cv.png();
}

/* ── tier V: the components encyclopedia, a paper bill ── */

export type Motif = 'butti' | 'lattice' | 'dots' | 'border' | 'vine' | 'stripe' | 'mesh';

/** A motif repeated over cloth: a printed or embroidered surface, drawn per sample. */
function motif(kind: Motif, ground: RGB, ink: RGB): (x: number, y: number) => RGB {
  const cell = (v: number, n: number): number => ((v % n) + n) % n;
  switch (kind) {
    case 'butti': return (x, y) => {
      // A five-petal flower in every other cell of a staggered grid.
      const row = Math.floor(y / 34); const dx = cell(x + (row % 2) * 17, 34) - 17; const dy = cell(y, 34) - 17;
      const r = Math.hypot(dx, dy); const a = Math.atan2(dy, dx);
      if (r < 2.4) return shade(ink, 0.35);
      return r < 9 * (0.55 + 0.45 * Math.cos(5 * a)) ? ink : ground;
    };
    case 'lattice': return (x, y) => {
      const d1 = cell(x + y, 30); const d2 = cell(x - y, 30);
      if ((d1 < 2 || d2 < 2)) return ink;
      const cx = cell(x, 30) - 15; const cy = cell(y + 15, 30) - 15;
      return cx * cx + cy * cy < 10 ? shade(ink, 0.3) : ground;
    };
    case 'dots': return (x, y) => {
      const row = Math.floor(y / 16); const dx = cell(x + (row % 2) * 8, 16) - 8; const dy = cell(y, 16) - 8;
      const r2 = dx * dx + dy * dy;
      return r2 < 5 ? shade(ink, 0.4) : r2 < 12 ? ink : ground;
    };
    case 'border': return (x, y) => {
      const band = cell(y, 60);
      if (band < 4 || (band > 26 && band < 30)) return ink;
      if (band >= 4 && band <= 26) { const t = cell(x, 22); return Math.abs(t - 11) < (band - 4) / 2 ? shade(ink, 0.2) : ground; }
      return ground;
    };
    case 'vine': return (x, y) => {
      const row = cell(y, 48) - 24; const wave = 8 * Math.sin(x / 11);
      if (Math.abs(row - wave) < 1.6) return ink;
      const lx = cell(x, 22) - 11; const ly = row - wave - 6 * Math.sign(Math.sin(x / 22));
      return (lx * lx) / 30 + (ly * ly) / 9 < 1 ? shade(ink, 0.15) : ground;
    };
    case 'stripe': return (x) => (cell(x, 26) < 9 ? ink : cell(x, 26) < 11 ? shade(ink, 0.4) : ground);
    case 'mesh': return (x, y) => ((cell(x, 9) < 1.2 || cell(y, 9) < 1.2) ? ink : ground);
    default: return () => ground;
  }
}

/** A swatch carrying a motif — a print or a piece of embroidery — folded at one corner. 400 × 300. */
export function patternCard(ground: RGB, ink: RGB, kind: Motif): Buffer {
  const cv = new Canvas(400, 300, PAPER_TOP);
  cv.vgrad(PAPER_TOP, PAPER_BOTTOM);
  cv.poly([[96, 40], [304, 40], [304, 216], [262, 258], [96, 258]], shade(PAPER_BOTTOM, -0.16), 0.6);
  cv.poly([[90, 34], [298, 34], [298, 210], [256, 252], [90, 252]], ground, 1, motif(kind, ground, ink));
  cv.poly([[256, 252], [298, 210], [262, 216]], shade(ground, -0.25));
  return cv.png();
}

export type Bag = 'clutch' | 'potli' | 'tote' | 'backpack' | 'sling';

/** A bag on paper, with its shadow. 400 × 300. */
export function bagCard(kind: Bag, cloth: RGB, accent: RGB = GOLD): Buffer {
  const cv = new Canvas(400, 300, PAPER_TOP);
  cv.vgrad(PAPER_TOP, PAPER_BOTTOM);
  const dark = shade(cloth, -0.3);
  cv.ellipse(200, 262, 110, 9, shade(PAPER_BOTTOM, -0.14), 0.9);
  switch (kind) {
    case 'clutch':
      cv.poly([[110, 130], [290, 130], [296, 240], [104, 240]], cloth, 1, weave('silk', cloth, accent));
      cv.poly([[110, 130], [290, 130], [200, 196]], dark);
      cv.ellipse(200, 190, 9, 9, accent);
      break;
    case 'potli':
      cv.poly([[170, 96], [230, 96], [276, 200], [124, 200]], cloth, 1, weave('velvet', cloth, accent));
      cv.ellipse(200, 204, 78, 44, cloth, 1);
      for (let i = 0; i < 6; i += 1) cv.line(176 + i * 10, 98, 160 + i * 16, 150, 1.5, dark, 0.7);
      cv.line(168, 104, 232, 104, 4, accent);
      cv.line(180, 104, 160, 60, 2, accent); cv.line(220, 104, 240, 60, 2, accent);
      for (const x of [150, 175, 200, 225, 250]) cv.ellipse(x, 216, 4, 4, accent);
      break;
    case 'tote':
      cv.line(150, 110, 170, 40, 6, dark); cv.line(170, 40, 230, 40, 6, dark); cv.line(230, 40, 250, 110, 6, dark);
      cv.poly([[118, 106], [282, 106], [300, 250], [100, 250]], cloth, 1, weave('linen', cloth, accent));
      cv.poly([[118, 106], [282, 106], [284, 120], [116, 120]], dark);
      break;
    case 'backpack':
      cv.line(170, 70, 170, 40, 5, dark); cv.line(170, 40, 230, 40, 5, dark); cv.line(230, 40, 230, 70, 5, dark);
      cv.poly([[130, 70], [270, 70], [282, 250], [118, 250]], cloth, 1, weave('twill', cloth, accent));
      cv.poly([[150, 160], [250, 160], [254, 236], [146, 236]], shade(cloth, -0.12));
      cv.line(150, 160, 250, 160, 2, accent);
      cv.poly([[130, 70], [270, 70], [264, 112], [136, 112]], shade(cloth, -0.18));
      break;
    case 'sling':
      cv.line(120, 40, 250, 160, 5, dark);
      cv.poly([[200, 150], [300, 150], [304, 236], [196, 236]], cloth, 1, weave('twill', cloth, accent));
      cv.poly([[200, 150], [300, 150], [300, 186], [200, 186]], dark);
      cv.ellipse(250, 186, 6, 6, accent);
      break;
    default: break;
  }
  return cv.png();
}

export type Shoe = 'jutti' | 'mojari' | 'kolhapuri' | 'paduka';

/** A shoe in side view on paper. 400 × 300. */
export function footwearCard(kind: Shoe, cloth: RGB, accent: RGB = GOLD): Buffer {
  const cv = new Canvas(400, 300, PAPER_TOP);
  cv.vgrad(PAPER_TOP, PAPER_BOTTOM);
  const sole = hex('#5a3a22');
  cv.ellipse(200, 236, 150, 10, shade(PAPER_BOTTOM, -0.14), 0.9);
  switch (kind) {
    case 'jutti': case 'mojari': {
      cv.poly([[60, 222], [330, 222], [340, 232], [64, 234]], sole);
      const vamp: Pt[] = kind === 'mojari'
        ? [[70, 222], [76, 170], [130, 160], [250, 178], [318, 206], [344, 184], [352, 192], [330, 222]]
        : [[70, 222], [76, 170], [130, 160], [250, 178], [330, 210], [334, 222]];
      cv.poly(vamp, cloth, 1, weave('velvet', cloth, accent));
      cv.poly([[78, 176], [130, 166], [140, 196], [84, 206]], shade(cloth, -0.35));
      for (let i = 0; i < 7; i += 1) cv.ellipse(170 + i * 20, 186 + i * 4, 4, 4, accent);
      cv.line(160, 200, 320, 214, 1.5, accent, 0.8);
      break;
    }
    case 'kolhapuri':
      cv.poly([[50, 216], [350, 210], [352, 226], [50, 232]], hex('#a0703a'), 1, weave('twill', hex('#a0703a'), sole));
      cv.line(250, 214, 210, 170, 10, cloth); cv.line(210, 170, 160, 214, 10, cloth);
      cv.line(150, 190, 240, 190, 12, cloth);
      cv.line(290, 212, 280, 186, 4, accent); cv.ellipse(280, 184, 6, 6, accent);
      break;
    case 'paduka':
      cv.poly([[56, 214], [344, 214], [350, 236], [50, 236]], hex('#8a5a32'), 1, weave('twill', hex('#8a5a32'), sole));
      cv.line(290, 214, 290, 176, 7, sole);
      cv.ellipse(290, 170, 14, 12, accent);
      break;
    default: break;
  }
  return cv.png();
}

export type Necklace = 'temple' | 'kundan' | 'polki' | 'meenakari';

/** A necklace laid on velvet: beads and stones along an arc, with a pendant. 400 × 300. */
export function jewelleryCard(kind: Necklace): Buffer {
  const velvet = hex(kind === 'polki' ? '#2f2a3e' : kind === 'meenakari' ? '#1f3a34' : '#4a1f26');
  const cv = new Canvas(400, 300, velvet);
  cv.vgrad(shade(velvet, 0.12), shade(velvet, -0.2));
  const gold = hex('#d4ab52');
  const stones: Record<Necklace, readonly RGB[]> = {
    temple: [gold, shade(gold, -0.15)],
    kundan: [hex('#f4f1e6'), hex('#b8263a'), hex('#f4f1e6')],
    polki: [hex('#ece6d4'), hex('#2f7a4a')],
    meenakari: [hex('#c0392b'), hex('#1e6f5c'), hex('#2b4f9a')],
  };
  const set = stones[kind];
  const n = 15;
  for (let i = 0; i < n; i += 1) {
    const t = Math.PI * (0.12 + (0.76 * i) / (n - 1));
    const x = 200 - Math.cos(t) * 140; const y = 40 + Math.sin(t) * 150;
    const big = kind === 'temple' ? 11 : 9;
    cv.ellipse(x + 2, y + 3, big, big, shade(velvet, -0.4), 0.6);
    cv.ellipse(x, y, big, big, gold);
    cv.ellipse(x, y, big - 3.5, big - 3.5, set[i % set.length] ?? gold);
    if (kind === 'temple') cv.ellipse(x - 2, y - 2, 3, 3, shade(gold, 0.4));
  }
  // The pendant at the foot of the arc.
  cv.poly([[200, 196], [226, 226], [200, 270], [174, 226]], gold);
  cv.poly([[200, 208], [216, 226], [200, 254], [184, 226]], set[1] ?? gold);
  cv.ellipse(200, 278, 6, 6, kind === 'temple' ? gold : hex('#efe9da'));
  return cv.png();
}

/** A paper bill or receipt, drawn: a header band, ruled lines and a total box. No words — an illustration. 240 × 320. */
export function billCard(paper: RGB, ink: RGB, rows: number): Buffer {
  const cv = new Canvas(240, 320, shade(paper, -0.25));
  cv.vgrad(shade(paper, -0.18), shade(paper, -0.3));
  cv.poly([[28, 22], [216, 18], [220, 300], [24, 304]], shade(paper, -0.4), 0.4);
  cv.rect(22, 14, 194, 284, paper);
  cv.rect(36, 30, 90, 10, ink, 0.85);
  cv.rect(36, 46, 60, 5, ink, 0.4);
  cv.rect(150, 30, 52, 18, ink, 0.25);
  for (let i = 0; i < Math.max(2, Math.min(10, rows)); i += 1) {
    const y = 76 + i * 18;
    cv.rect(36, y, 100 - (i % 3) * 14, 5, ink, 0.5);
    cv.rect(164, y, 38, 5, ink, 0.5);
    cv.line(36, y + 11, 202, y + 11, 0.6, ink, 0.18);
  }
  cv.rect(130, 262, 72, 20, ink, 0.12);
  cv.rect(140, 269, 52, 6, ink, 0.7);
  return cv.png();
}

/**
 * A student identity card, drawn: the institute's band, a portrait box with a head-and-shoulders silhouette, ruled
 * lines where the details go, and a bar code strip. No words, no face — an illustration standing in for the ID file a
 * student uploads with their registration. 320 × 200.
 */
export function idCard(band: RGB, ink: RGB): Buffer {
  const paper = hex('#f6f1e6');
  const cv = new Canvas(320, 200, shade(paper, -0.3));
  cv.vgrad(shade(paper, -0.22), shade(paper, -0.34));
  cv.rect(14, 16, 296, 176, shade(paper, -0.45), 0.35);
  cv.rect(10, 10, 296, 176, paper);
  cv.rect(10, 10, 296, 34, band);
  cv.rect(24, 22, 110, 9, shade(band, 0.7), 0.9);
  cv.ellipse(282, 27, 10, 10, shade(band, 0.55));
  // The portrait: a pale box, a head and a pair of shoulders.
  cv.rect(24, 58, 78, 96, shade(band, 0.82));
  cv.ellipse(63, 92, 17, 20, shade(ink, 0.45));
  cv.poly([[32, 154], [38, 128], [52, 118], [74, 118], [88, 128], [94, 154]], shade(ink, 0.45));
  for (let i = 0; i < 4; i += 1) {
    const y = 64 + i * 22;
    cv.rect(118, y, [150, 112, 132, 90][i] ?? 100, 7, ink, 0.55);
    cv.line(118, y + 14, 292, y + 14, 0.6, ink, 0.15);
  }
  for (let x = 118; x < 290; x += 5) cv.rect(x, 160, (x / 5) % 3 === 0 ? 3 : 1.5, 16, ink, 0.8);
  return cv.png();
}
