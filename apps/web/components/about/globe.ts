/**
 * THE TEACHER'S GLOBE (his `Globe()`, "CostumeAI Studio 30th november.html"):
 * a canvas sphere of land dots that turns on its own, can be dragged, tilts
 * toward the pointer, draws arcs between film hubs and carries a pill per hub.
 * His code, typed — same projection, same constants — with one change: under
 * `prefers-reduced-motion` it does not spin or pulse, and turns only when
 * dragged or asked to. His 7 December file brightens the land and floats
 * line icons over it on the Home's hook globe (`icons`); under less motion
 * they hold still.
 *
 * No React: `createGlobe` drives a canvas inside a box that a component owns,
 * and returns the handle the component calls each frame.
 */
import { GLOBE_ICONS, GLOBE_POINTS } from '../../lib/about-globe';
import { ABOUT_COLOUR, FILM_HUBS, LIGHT_PILLS, type FilmHub } from '../../lib/about';

const D2R = Math.PI / 180;

export interface GlobeLook { s0: string; s1: string; glow: string; rim: string; grat: string; dot: string; arc: string; arcDot: string; hub: string; pulse: string }

export interface GlobeOptions {
  look: GlobeLook;
  rot?: number;
  tilt?: number;
  speed?: number;
  zoom?: number;
  /** Pulsing points with no pill: [lon, lat]. */
  hubs?: readonly (readonly [number, number])[];
  /** Hub ids joined by arcs. */
  arcs?: readonly (readonly [string, string])[];
  /** Hubs drawn as pills, clickable. */
  pills?: readonly FilmHub[];
  onPick?: (id: string) => void;
  onHover?: (id: string | null) => void;
  /** His 7 December floating icons (`icons:true`): the disc behind each and its two inks. */
  icons?: { disc: string; inkA: string; inkB: string };
  still: boolean;
}

/** One floating icon: where on the land it starts, which glyph, how high it rides, and its own drift. */
interface FloatIcon { lon: number; lat: number; k: number; lift: number; ph: number; sp: number; sz: number }

/** His 44 icons, spread evenly through the land points (his `S.ic`), the same every time. */
function floatIcons(): FloatIcon[] {
  const out: FloatIcon[] = [];
  const n = Math.floor(GLOBE_POINTS.length / 2), step = Math.max(1, Math.floor(n / 44));
  for (let i = 0; i < n && out.length < 44; i += step) {
    const h = ((i * 9301 + 49297) % 233280) / 233280;
    out.push({ lon: GLOBE_POINTS[i * 2] ?? 0, lat: GLOBE_POINTS[i * 2 + 1] ?? 0, k: out.length % GLOBE_ICONS.length, lift: (out.length % 3) * 0.07, ph: h * 6.28, sp: 0.5 + h * 0.9, sz: 0.8 + h * 0.45 });
  }
  return out;
}

export interface GlobeHandle {
  frame: (dt: number) => void;
  setVisible: (v: boolean) => void;
  focus: (lon: number, lat: number) => void;
  select: (id: string | null) => void;
  highlight: (id: string | null) => void;
  destroy: () => void;
}

type V3 = [number, number, number];
const hubById = (id: string): FilmHub | undefined => FILM_HUBS.find((h) => h.id === id);

export function createGlobe(box: HTMLElement, canvas: HTMLCanvasElement, o: GlobeOptions): GlobeHandle | null {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  const S = {
    rot: o.rot ?? 40, tilt: o.tilt ?? 18, tr: null as number | null, tt: null as number | null,
    drag: false, hov: false, vis: false, drawn: false, t: 0, W: 0, H: 0, sel: null as string | null, hi: null as string | null, lx: 0, ly: 0,
  };
  const cleanups: (() => void)[] = [];
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void): void => {
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener(type, fn));
  };

  const pills = (o.pills ?? []).map((p) => {
    const el = document.createElement('button');
    el.className = 'sv-hm-pill';
    el.type = 'button';
    el.style.background = p.colour;
    el.style.color = LIGHT_PILLS.includes(p.colour) ? ABOUT_COLOUR.darkText : ABOUT_COLOUR.lightText;
    el.textContent = p.name;
    el.setAttribute('data-testid', 'about-hub-pill');
    el.setAttribute('data-hub', p.id);
    /* Unseen until the first frame places it: until then every pill sat on the box's corner, one over another. */
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    el.tabIndex = -1;
    box.appendChild(el);
    on(el, 'click', (e) => { e.stopPropagation(); o.onPick?.(p.id); });
    on(el, 'mouseenter', () => { S.hi = p.id; o.onHover?.(p.id); });
    on(el, 'mouseleave', () => { S.hi = null; o.onHover?.(null); });
    /* Half the pill's size, read once it is laid out and again when the box changes (a web font may have arrived). */
    return { el, p, hw: 0, hh: 0 };
  });
  cleanups.push(() => pills.forEach(({ el }) => el.remove()));

  function proj3(x: number, y: number, z: number): V3 {
    const r = S.rot * D2R, t = S.tilt * D2R;
    const x1 = x * Math.cos(r) - z * Math.sin(r), z1 = z * Math.cos(r) + x * Math.sin(r);
    return [x1, y * Math.cos(t) - z1 * Math.sin(t), y * Math.sin(t) + z1 * Math.cos(t)];
  }
  const v3 = (lon: number, lat: number): V3 => { const l = lon * D2R, p = lat * D2R, c = Math.cos(p); return [c * Math.sin(l), Math.sin(p), c * Math.cos(l)]; };
  const sc = (v: V3, cx: number, cy: number, R: number): V3 => [cx + R * v[0], cy - R * v[1], v[2]];
  const ctx2 = ctx;
  const icons = o.icons === undefined ? null : { look: o.icons, list: floatIcons(), paths: GLOBE_ICONS.map((a) => a.map((d) => new Path2D(d))) };

  function resize(): void {
    const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== S.W || h !== S.H) {
      S.W = w; S.H = h; canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
      pills.forEach((pl) => { pl.hw = 0; pl.hh = 0; });
    }
  }

  function frame(dt: number): void {
    /* The first picture is drawn at once, on screen or not: a page captured or printed whole never scrolls, and the
       globe stood empty there with every pill piled in its corner. After that it waits until it is on screen. */
    if (!S.vis && S.drawn) return;
    resize();
    const W = S.W, H = S.H;
    if (W === 0 || H === 0) return;
    S.drawn = true;
    S.t += o.still ? 0 : dt;
    const R = Math.min(W, H) * 0.46 * (o.zoom ?? 1), cx = W / 2, cy = H / 2;
    if (S.tr !== null) { const d = ((S.tr - S.rot + 540) % 360) - 180; S.rot += o.still ? d : d * 0.07; if (Math.abs(d) < 0.2) S.tr = null; }
    else if (!S.drag && !S.hov && S.sel === null && !o.still) S.rot += dt * (o.speed ?? 5);
    if (S.tt !== null) { S.tilt += o.still ? S.tt - S.tilt : (S.tt - S.tilt) * 0.07; if (Math.abs(S.tt - S.tilt) < 0.1) S.tt = null; }
    const c = ctx2;
    c.clearRect(0, 0, W, H);
    /* sphere */
    const g = c.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R * 1.02);
    g.addColorStop(0, o.look.s0); g.addColorStop(1, o.look.s1); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
    if (o.look.glow !== '') {
      const gg = c.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.28);
      gg.addColorStop(0, o.look.glow); gg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gg; c.beginPath(); c.arc(cx, cy, R * 1.28, 0, 7); c.fill();
    }
    c.strokeStyle = o.look.rim; c.lineWidth = 1.2; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
    /* graticule */
    c.strokeStyle = o.look.grat; c.lineWidth = 0.6;
    for (let la = -60; la <= 60; la += 30) {
      c.beginPath(); let drawing = false;
      for (let lo = -180; lo <= 180; lo += 6) {
        const v = proj3(...v3(lo, la));
        if (v[2] > 0) { const p = sc(v, cx, cy, R); if (drawing) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); drawing = true; } else drawing = false;
      }
      c.stroke();
    }
    /* land dots */
    c.fillStyle = o.look.dot;
    const rr = R * 0.0085;
    for (let i = 0; i + 1 < GLOBE_POINTS.length; i += 2) {
      const lon = GLOBE_POINTS[i] ?? 0, lat = GLOBE_POINTS[i + 1] ?? 0;
      const l = (lon - S.rot) * D2R, p = lat * D2R, cp = Math.cos(p), t = S.tilt * D2R;
      const x = cp * Math.sin(l), z0 = cp * Math.cos(l), y0 = Math.sin(p);
      const z = y0 * Math.sin(t) + z0 * Math.cos(t);
      if (z < 0.02) continue;
      const y = y0 * Math.cos(t) - z0 * Math.sin(t);
      /* His 7 December land: a little brighter and larger, more so under the icons. */
      c.globalAlpha = Math.min(1, (icons === null ? 0.22 : 0.4) + 0.78 * Math.pow(z, 0.5));
      const r = rr * (icons === null ? 1 : 1.25) * (0.65 + 0.6 * z);
      c.beginPath(); c.arc(cx + R * x, cy - R * y, r, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    /* his floating icons: each drifts round its point and rides above the land, the nearest drawn last */
    if (icons !== null) {
      const order = icons.list.map((f) => {
        const lo = f.lon + 6 * Math.sin(S.t * 0.35 * f.sp + f.ph), la = f.lat + 3 * Math.cos(S.t * 0.45 * f.sp + f.ph);
        const L = 1 + f.lift + 0.035 * (1 + Math.sin(S.t * 0.9 * f.sp + f.ph)), v = v3(lo, la);
        return { w: proj3(v[0] * L, v[1] * L, v[2] * L), f };
      }).filter((a) => a.w[2] > 0.12).sort((a, b) => a.w[2] - b.w[2]);
      order.forEach(({ w, f }) => {
        const q = sc(w, cx, cy, R), z = w[2], sz = R * 0.08 * f.sz * (0.72 + 0.4 * z);
        c.save();
        c.globalAlpha = Math.min(1, (z - 0.12) * 3.2) * 0.9;
        c.fillStyle = icons.look.disc; c.beginPath(); c.arc(q[0], q[1], sz * 0.62, 0, 7); c.fill();
        c.strokeStyle = f.k % 2 === 1 ? icons.look.inkB : icons.look.inkA;
        c.lineWidth = (1.7 * 24) / sz; c.lineCap = 'round'; c.lineJoin = 'round';
        c.translate(q[0] - sz / 2, q[1] - sz / 2); c.scale(sz / 24, sz / 24);
        (icons.paths[f.k] ?? []).forEach((pa) => c.stroke(pa));
        c.restore();
      });
      c.globalAlpha = 1;
    }
    /* arcs */
    (o.arcs ?? []).forEach((a, ai) => {
      const A = hubById(a[0]), B = hubById(a[1]);
      if (A === undefined || B === undefined) return;
      const va = v3(A.lon, A.lat), vb = v3(B.lon, B.lat);
      const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2])), om = Math.acos(dot);
      if (om < 0.01) return;
      const so = Math.sin(om);
      c.strokeStyle = o.look.arc; c.lineWidth = 1.3; c.beginPath();
      let drawing = false; let tip: V3 | null = null;
      const tt = (S.t * 0.12 + ai * 0.17) % 1;
      for (let k = 0; k <= 48; k++) {
        const u = k / 48, a1 = Math.sin((1 - u) * om) / so, b1 = Math.sin(u * om) / so, lift = 1 + 0.28 * Math.sin(Math.PI * u) * Math.min(1, om / 1.2);
        const v = proj3((a1 * va[0] + b1 * vb[0]) * lift, (a1 * va[1] + b1 * vb[1]) * lift, (a1 * va[2] + b1 * vb[2]) * lift);
        if (v[2] > 0.02) { const p = sc(v, cx, cy, R); if (drawing) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); drawing = true; if (Math.abs(u - tt) < 0.011) tip = p; } else drawing = false;
      }
      c.globalAlpha = 0.55; c.stroke(); c.globalAlpha = 1;
      if (tip !== null && !o.still) { c.fillStyle = o.look.arcDot; c.beginPath(); c.arc(tip[0], tip[1], 2.6, 0, 7); c.fill(); }
    });
    /* hub markers and their pulse */
    (o.hubs ?? []).forEach((h, i) => {
      const v = proj3(...v3(h[0], h[1]));
      if (v[2] < 0.05) return;
      const p = sc(v, cx, cy, R), ph = (S.t * 0.5 + i * 0.13) % 1;
      if (!o.still) { c.strokeStyle = o.look.pulse; c.globalAlpha = (1 - ph) * 0.7 * v[2]; c.lineWidth = 1.4; c.beginPath(); c.arc(p[0], p[1], 3 + ph * 16, 0, 7); c.stroke(); }
      c.globalAlpha = Math.min(1, v[2] * 1.4); c.fillStyle = o.look.hub; c.beginPath(); c.arc(p[0], p[1], 3.2, 0, 7); c.fill(); c.globalAlpha = 1;
    });
    /* pills */
    /* Read every pill's size before any is moved, so the reads cost one layout rather than one each. */
    pills.forEach((pl) => { if (pl.hw === 0) { pl.hw = pl.el.offsetWidth / 2; pl.hh = pl.el.offsetHeight / 2; } });
    pills.forEach(({ el, p, hw, hh }) => {
      const v = proj3(...v3(p.lon, p.lat));
      const vis = v[2] > 0.16;
      const q = sc(v, cx, cy, R);
      /* A pill near the rim is kept wholly inside the box, its leader line joining it to its dot: on a phone the
         globe is as wide as the window, and a pill centred on the rim ran half off the screen. The margin allows
         for the 1.12 scale of a lit pill. */
      const mx = hw * 1.12 + 4, my = hh * 1.12 + 4;
      const x = W > 2 * mx ? Math.min(W - mx, Math.max(mx, q[0] + p.dx)) : q[0] + p.dx;
      const y = H > 2 * my ? Math.min(H - my, Math.max(my, q[1] + p.dy)) : q[1] + p.dy;
      if (vis && (x !== q[0] || y !== q[1])) { c.strokeStyle = p.colour; c.globalAlpha = 0.8; c.lineWidth = 1.2; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(x, y); c.stroke(); c.globalAlpha = 1; }
      const lit = S.sel === p.id || S.hi === p.id;
      if (vis) { c.fillStyle = p.colour; c.beginPath(); c.arc(q[0], q[1], lit ? 5 : 3, 0, 7); c.fill(); }
      el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${lit ? 1.12 : 1})`;
      el.style.opacity = vis ? String(Math.min(1, (v[2] - 0.16) * 5)) : '0';
      el.style.pointerEvents = vis ? 'auto' : 'none';
      el.tabIndex = vis ? 0 : -1;
      el.style.zIndex = String(Math.round(v[2] * 10) + (S.sel === p.id ? 20 : 0));
      el.classList.toggle('sv-on', S.sel === p.id);
    });
  }

  on(box, 'pointerdown', (e) => {
    if (e.target instanceof Element && e.target.closest('.sv-hm-pill') !== null) return;
    S.drag = true; S.lx = e.clientX; S.ly = e.clientY; S.tr = null;
    box.setPointerCapture(e.pointerId); box.classList.add('sv-drag');
  });
  on(box, 'pointermove', (e) => {
    if (S.drag) {
      S.rot -= (e.clientX - S.lx) * 0.35; S.tilt = Math.max(-5, Math.min(45, S.tilt + (e.clientY - S.ly) * 0.15));
      S.lx = e.clientX; S.ly = e.clientY;
    } else if (!o.still) {
      const r = box.getBoundingClientRect(); S.tt = 18 + ((e.clientY - r.top) / r.height - 0.5) * 18;
    }
  });
  const up = (): void => { S.drag = false; box.classList.remove('sv-drag'); };
  on(box, 'pointerup', up);
  on(box, 'pointercancel', up);
  on(box, 'mouseenter', () => { S.hov = true; });
  on(box, 'mouseleave', () => { S.hov = false; S.tt = 18; });

  const handle: GlobeHandle = {
    frame,
    setVisible: (v) => { S.vis = v; },
    focus: (lon, lat) => { S.tr = lon; S.tt = Math.max(4, Math.min(36, lat * 0.5 + 8)); },
    select: (id) => { S.sel = id; if (id !== null) { const x = hubById(id); if (x !== undefined) handle.focus(x.lon, x.lat); } },
    highlight: (id) => { S.hi = id; },
    destroy: () => cleanups.forEach((f) => f()),
  };
  return handle;
}

/** One animation loop for every canvas on a page, stopped when the page unmounts. */
export function runFrames(frames: readonly ((dt: number) => void)[]): () => void {
  let last = performance.now();
  let id = 0;
  const loop = (t: number): void => {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    frames.forEach((f) => f(dt));
    id = requestAnimationFrame(loop);
  };
  id = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(id);
}

/** True when the visitor asked for less motion. */
export function prefersStill(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
