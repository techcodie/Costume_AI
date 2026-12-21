'use client';
/**
 * THE TEACHER'S ABOUT US · HOME, ITS LIVING PARTS (his `__HOME.wire`): the
 * hook's globe under his 7 December sky, with icons floating over the land,
 * and its ten flags; the industries globe with a card per film hub; his 7
 * December icons model (Today's costume world · Organised with CostumeAI ·
 * Growing with CostumeAI); the strip of problems the studio is built for;
 * the rail between his two pages (01 Vision, 02 Ideation); the three moves;
 * and a reply to an open question.
 *
 * What is his and what is changed:
 *   - the globes, the flags, the hub cards and the icons model are his, typed;
 *   - the icons model is his illustration and says so ("Illustrative model");
 *   - his strip of quotations credited to job titles is drawn as the
 *     problems they describe, with no quotation marks and no credit
 *     (lib/about.ts GAPS): nobody said them;
 *   - "Find designers in …" opens the designer directory, "Open a discussion
 *     room" the Discussion room;
 *   - a reply to an open question is sent to the care team as a message
 *     (POST /api/care/messages, the same as Customer care's form), and says
 *     so; signed out, the card asks you to sign in rather than show a form
 *     that cannot send.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { DOT_ICONS, FLAGS, ROLE_GLYPHS, WALL_GLYPHS } from '../../lib/about-globe';
import {
  ABOUT_COLOUR, DOT_CAPTIONS, DOT_CENTRE, DOT_GROWING, DOT_NOTE, DOT_ORGANISED, DOT_TABS, FILM_HUBS, GAPS, GAPS_EYEBROW, GAPS_NOTE,
  HOOK_COUNTRIES, HUB_ARCS, MOVES, WALL_ROLES, WALL_TINTS, type DotNode, type FilmHub,
} from '../../lib/about';
import { createGlobe, prefersStill, runFrames, type GlobeHandle } from './globe';
import { PillLink } from './PillLink';
import { W, useWordOf } from '../site/Words';
import { SvgNodes } from './SvgNodes';

/** His 18 × 12 flag, at a width. */
export function Flag({ code, width = 18 }: { code: string; width?: number }): React.ReactElement {
  return (
    <svg width={width} height={Math.round((width * 2) / 3)} viewBox="0 0 18 12" role="img" aria-label={code} style={{ display: 'block', borderRadius: 2 }}>
      <g><SvgNodes nodes={FLAGS[code] ?? []} /></g>
      <rect width="18" height="12" fill="none" stroke="rgba(0,0,0,.2)" />
    </svg>
  );
}

/** His line glyph (64 × 64), in a colour. */
export function Glyph({ i, colour, width = 2.6 }: { i: number; colour: string; width?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke={colour} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <SvgNodes nodes={WALL_GLYPHS[i % WALL_GLYPHS.length] ?? []} />
    </svg>
  );
}

/** Runs a globe while its box is on screen. */
function useGlobe(make: (box: HTMLDivElement, canvas: HTMLCanvasElement, still: boolean) => GlobeHandle | null): {
  box: React.RefObject<HTMLDivElement | null>; canvas: React.RefObject<HTMLCanvasElement | null>; handle: React.RefObject<GlobeHandle | null>;
} {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<GlobeHandle | null>(null);
  /* The globe is made once per mount, from the options its first render gave. */
  const makeRef = useRef(make);
  useEffect(() => {
    const b = box.current, c = canvas.current;
    if (b === null || c === null) return;
    const g = makeRef.current(b, c, prefersStill());
    if (g === null) return;
    handle.current = g;
    const io = new IntersectionObserver((es) => es.forEach((e) => g.setVisible(e.isIntersecting)), { threshold: 0.05 });
    io.observe(b);
    const stop = runFrames([g.frame]);
    return () => { stop(); io.disconnect(); g.destroy(); handle.current = null; };
  }, []);
  return { box, canvas, handle };
}

/** The hook: "239 Countries," with his ten flags, each turning the night globe to its country. */
export function HookGlobe({ countries }: { countries: number }): React.ReactElement {
  const { box, canvas, handle } = useGlobe((b, c, still) => createGlobe(b, c, {
    look: ABOUT_COLOUR.hookGlobe, rot: 70, tilt: 20, speed: 4, still, icons: ABOUT_COLOUR.hookIcons,
    hubs: HOOK_COUNTRIES.map((f) => [f.lon, f.lat] as const), arcs: HUB_ARCS,
  }));
  const [n, setN] = useState(countries);
  useEffect(() => {
    if (prefersStill()) return;
    const t0 = performance.now();
    let id = 0;
    const step = (t: number): void => {
      const p = Math.min(1, (t - t0) / 1500);
      setN(Math.round(countries * (1 - Math.pow(1 - p, 3))));
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [countries]);
  const word = useWordOf();
  return (
    <>
      {/* His 7 December sky: stars, and four clouds drifting (still under less motion, about.css). */}
      <div className="sv-hm-sky" aria-hidden="true"><i className="sv-st" /><i className="sv-cl sv-c1" /><i className="sv-cl sv-c2" /><i className="sv-cl sv-c3" /><i className="sv-cl sv-c4" /></div>
      <div className="sv-hm-hk-l">
        <div className="sv-hm-eyb"><W s="home.hook">CostumeAI Studio</W></div>
        <h1 className="sv-hm-h1">
          <span className="sv-l1"><b data-testid="about-countries">{n}</b> <W s="home.hook">Countries,</W></span>
          <span className="sv-fls">
            {HOOK_COUNTRIES.map((f, i) => (
              <button data-w-view key={f.code} type="button" className="sv-hm-f" style={{ '--sv-i': i } as React.CSSProperties} aria-label={word('home.flag', f.name)}
                onMouseEnter={() => handle.current?.focus(f.lon, f.lat)} onFocus={() => handle.current?.focus(f.lon, f.lat)}
                onClick={() => handle.current?.focus(f.lon, f.lat)} data-testid="about-flag" data-country={f.code}>
                <Flag code={f.code} width={44} /><i><b><W s="home.flag">{f.name}</W></b><W s="home.flag">{f.what}</W></i>
              </button>
            ))}
          </span>
          <em><W s="home.hook">One Global</W><br /><W s="home.hook">Movie Industry.</W></em>
        </h1>
        <p className="sv-hm-sub"><W s="home.hook">One Global Platform for</W><br /><W s="home.hook">Costume Designers.</W></p>
        <div className="sv-hm-cta">
          <PillLink href="#hm-globe" testId="about-see-map"><W s="home.hook">See the global map</W></PillLink>
          <PillLink href="/consult/ask" gold testId="about-consult"><W s="home.hook">Consult us</W></PillLink>
        </div>
        <div className="sv-hm-hint"><W s="home.hook">Hover a flag. Drag the globe.</W></div>
      </div>
      <div ref={box} className="sv-hm-gl sv-hm-gl-d" role="img" aria-label="Interactive globe"><canvas ref={canvas} /></div>
    </>
  );
}

function HubCard({ hub }: { hub: FilmHub | null }): React.ReactElement {
  if (hub === null) {
    return (
      <div className="sv-hm-cd0" data-testid="about-hub-card" data-hub="">
        <b>Pick a city</b>
        <p>Hover or tap any label on the globe, or choose an industry below. Drag the globe to turn it.</p>
        <div className="sv-hm-cd-s"><span>{FILM_HUBS.length} film hubs</span><span>one community</span></div>
      </div>
    );
  }
  return (
    <div data-testid="about-hub-card" data-hub={hub.id}>
      <div className="sv-hm-cdh" style={{ '--sv-c': hub.colour } as React.CSSProperties}>
        <Flag code={hub.code} width={34} /><div><b>{hub.name}</b><small>{hub.city} · {hub.region}</small></div>
      </div>
      <p>{hub.about}</p>
      <div className="sv-hm-tg">{hub.crafts.map((t) => <span key={t} style={{ '--sv-c': hub.colour } as React.CSSProperties}>{t}</span>)}</div>
      <div className="sv-hm-cdf">
        <Link className="sv-btn sv-dk sv-a" href={`/graphic-designers?q=${encodeURIComponent(hub.city)}`} data-testid="about-hub-find">Find designers in {hub.city}</Link>
        <Link className="sv-btn sv-gh sv-a" href="/discussion" data-testid="about-hub-room">Open a discussion room</Link>
      </div>
    </div>
  );
}

/** "Home to the world's costume designers": the industries globe, its card, and a chip per hub. */
export function IndustriesGlobe(): React.ReactElement {
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const selRef = useRef<string | null>(null);
  const pick = (id: string): void => {
    const next = selRef.current === id ? null : id;
    selRef.current = next;
    setSel(next);
    handle.current?.select(next);
  };
  const { box, canvas, handle } = useGlobe((b, c, still) => createGlobe(b, c, {
    look: ABOUT_COLOUR.indGlobe, rot: 50, tilt: 18, speed: 3, still, pills: FILM_HUBS, arcs: HUB_ARCS,
    onPick: (id) => pick(id), onHover: (id) => setHover(id),
  }));
  const shown = FILM_HUBS.find((h) => h.id === (sel ?? hover)) ?? null;
  return (
    <div className="sv-hm-gb">
      <div ref={box} className="sv-hm-gl sv-hm-gl-l" aria-label="Interactive globe of film industries"><canvas ref={canvas} /></div>
      <div className="sv-hm-gr">
        <div className="sv-hm-card"><HubCard hub={shown} /></div>
        <div className="sv-hm-chips">
          {FILM_HUBS.map((x) => (
            <button data-w-view key={x.id} type="button" className={sel === x.id ? 'sv-on' : undefined} style={{ '--sv-c': x.colour } as React.CSSProperties}
              onClick={() => pick(x.id)} onMouseEnter={() => { handle.current?.highlight(x.id); setHover(x.id); }}
              onMouseLeave={() => { handle.current?.highlight(null); setHover(null); }} aria-pressed={sel === x.id}
              data-testid="about-hub-chip" data-hub={x.id}>
              <Flag code={x.code} width={16} />{x.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface Item { ic: number; x: number; y: number; vx: number; vy: number; a: number; n: number; k: number }

/** How many nodes each view has, and how many items gather round each (his `NN`, `PER`). */
const NODES = 7, PER_NODE = 12;

/**
 * His 7 December model (`Dots`): 260 costume items as icons. Today they drift,
 * scattered; organised, twelve gather round each of seven parts of one movie;
 * growing, round each of seven film industries joined in a ring. The view
 * walks on every 4.2 seconds while it is on screen, and holds for three steps
 * when it is pointed at or a tab is chosen. Under less motion it does not
 * walk, and every item goes straight to its place.
 */
export function DotsModel(): React.ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState(0);
  const modeRef = useRef(0);
  const hold = useRef(0);
  const choose = (m: number, byHand: boolean): void => { if (byHand) hold.current = 3; modeRef.current = m; setMode(m); };
  useEffect(() => {
    const b = box.current, cv = canvas.current;
    if (b === null || cv === null) return;
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    const still = prefersStill();
    const icons = DOT_ICONS.map((d) => new Path2D(d));
    const S = { vis: false, drawn: false, W: 0, H: 0, mx: -999, my: -999, t: 0, hov: -1, mm: 0 };
    const P: Item[] = [];
    for (let i = 0; i < 260; i++) {
      P.push({ ic: Math.floor(Math.random() * DOT_ICONS.length), x: Math.random() * 400, y: Math.random() * 300, vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20, a: 1, n: i % NODES, k: Math.floor(i / NODES) });
    }
    const nodePos = (i: number, W: number, H: number): [number, number] => {
      const an = -Math.PI / 2 + (i * 2 * Math.PI) / NODES;
      return [W / 2 + Math.cos(an) * W * 0.375, H * 0.5 + Math.sin(an) * H * 0.285];
    };
    const icon = (k: number, x: number, y: number, size: number, colour: string): void => {
      const path = icons[k % icons.length];
      if (path === undefined) return;
      ctx.fillStyle = colour; ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 24, size / 24); ctx.fill(path, 'evenodd'); ctx.restore();
    };
    const resize = (): void => {
      const w = b.clientWidth, h = b.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (w !== S.W || h !== S.H) {
        /* The items start scattered over 400 × 300; the first size spreads them over the box, whatever its size. */
        const fx = S.W !== 0 ? w / S.W : w / 400, fy = S.H !== 0 ? h / S.H : h / 300;
        P.forEach((p) => { p.x *= fx; p.y *= fy; });
        S.W = w; S.H = h; cv.width = w * dpr; cv.height = h * dpr; cv.style.width = `${w}px`; cv.style.height = `${h}px`; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    const frame = (dtIn: number): void => {
      /* The first picture is drawn at once, on screen or not: a page captured or printed whole never scrolls, and the
         box stood empty there. After that it waits until it is on screen. */
      if (!S.vis && S.drawn) return;
      resize();
      const W = S.W, H = S.H;
      if (W === 0) return;
      S.drawn = true;
      const m = modeRef.current;
      /* Still: every item goes straight to where the view puts it, and nothing drifts. */
      const dt = still ? 1 : dtIn;
      S.t += still ? 0 : dtIn;
      ctx.clearRect(0, 0, W, H);
      S.mm += ((m > 0 ? 1 : 0) - S.mm) * Math.min(1, dt * 3);
      const hub: readonly DotNode[] = m === 1 ? DOT_ORGANISED : DOT_GROWING;
      const cx = W / 2, cy = H * 0.5;
      if (m > 0) {
        S.hov = -1;
        for (let i = 0; i < NODES; i++) { const q = nodePos(i, W, H); if (Math.hypot(S.mx - q[0], S.my - q[1]) < 40) S.hov = i; }
        ctx.lineWidth = 1.4;
        for (let i = 0; i < NODES; i++) {
          const q = nodePos(i, W, H), dim = S.hov >= 0 && S.hov !== i;
          ctx.globalAlpha = (dim ? 0.15 : 0.55) * S.mm; ctx.strokeStyle = hub[i]?.colour ?? ABOUT_COLOUR.dotLabel;
          /* The next film is not yet: its spoke is dashed. */
          ctx.setLineDash(m === 1 && i === NODES - 1 ? [4, 4] : []);
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.setLineDash([]);
        }
        if (m === 2) {
          ctx.strokeStyle = ABOUT_COLOUR.dotRing; ctx.lineWidth = 1; ctx.globalAlpha = S.mm;
          for (let i = 0; i < NODES; i++) { const a = nodePos(i, W, H), c = nodePos((i + 1) % NODES, W, H); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); }
        }
        ctx.globalAlpha = 1;
      }
      P.forEach((p) => {
        const show = m === 0 || p.k < PER_NODE;
        p.a += ((show ? 1 : 0) - p.a) * Math.min(1, dt * 4);
        if (p.a < 0.02) return;
        if (m === 0) {
          if (!still) {
            p.x += p.vx * dt; p.y += p.vy * dt;
            if (p.x < 8 || p.x > W - 8) p.vx *= -1;
            if (p.y < 8 || p.y > H - 8) p.vy *= -1;
            p.x = Math.max(4, Math.min(W - 4, p.x)); p.y = Math.max(4, Math.min(H - 4, p.y));
            if (Math.random() < 0.01) { p.vx = (Math.random() - 0.5) * 24; p.vy = (Math.random() - 0.5) * 24; }
          }
          const dx = p.x - S.mx, dy = p.y - S.my, d = Math.hypot(dx, dy);
          if (d < 40 && d > 0) { p.x += (dx / d) * (40 - d) * 0.12; p.y += (dy / d) * (40 - d) * 0.12; }
        } else {
          const q = nodePos(p.n, W, H), r = 5.6 * Math.sqrt(p.k + 1), an = p.k * 2.399 + S.t * 0.2;
          p.x += (q[0] + Math.cos(an) * r - p.x) * Math.min(1, dt * 3); p.y += (q[1] + Math.sin(an) * r - p.y) * Math.min(1, dt * 3);
        }
        const dim = m > 0 && S.hov >= 0 && S.hov !== p.n;
        ctx.globalAlpha = p.a * (dim ? 0.2 : 1);
        const node = hub[p.n];
        if (m === 0 || node === undefined) icon(p.ic, p.x, p.y, 13, ABOUT_COLOUR.dotIdle); else icon(node.icon, p.x, p.y, 11, node.colour);
      });
      ctx.globalAlpha = 1;
      if (m > 0) {
        const R = 34 + Math.sin(S.t * 2) * 1.2;
        ctx.globalAlpha = S.mm;
        ctx.fillStyle = ABOUT_COLOUR.dotHalo; ctx.beginPath(); ctx.arc(cx, cy, R + 9, 0, 7); ctx.fill();
        ctx.fillStyle = ABOUT_COLOUR.dotLabel; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
        const [w1, w2] = DOT_CENTRE[m - 1] ?? ['', ''];
        ctx.fillStyle = ABOUT_COLOUR.white; ctx.textAlign = 'center'; ctx.font = `800 ${m === 1 ? 12.5 : 11.5}px Inter, sans-serif`;
        ctx.fillText(w1, cx, cy - 3); ctx.fillText(w2, cx, cy + 12);
        hub.forEach((node, i) => {
          const q = nodePos(i, W, H), h = S.hov === i, tx = Math.min(W - 62, Math.max(62, q[0])), ty = q[1] + (q[1] < cy - 30 ? -38 : 36);
          ctx.globalAlpha = S.mm * (S.hov >= 0 && !h ? 0.35 : 1); ctx.textAlign = 'center';
          ctx.fillStyle = ABOUT_COLOUR.dotLabel; ctx.font = `${h ? 800 : 700} 11.5px Inter, sans-serif`; ctx.fillText(node.name, tx, ty);
          ctx.fillStyle = ABOUT_COLOUR.dotSub; ctx.font = '500 9.5px Inter, sans-serif'; ctx.fillText(node.line, tx, ty + 12);
        });
        if (m === 1) {
          const q = nodePos(NODES - 1, W, H);
          ctx.globalAlpha = S.mm * 0.9; ctx.strokeStyle = ABOUT_COLOUR.dotNext; ctx.setLineDash([3, 3]); ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(q[0], q[1], 24, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.globalAlpha = 1;
      }
    };
    const move = (e: MouseEvent): void => { const r = b.getBoundingClientRect(); S.mx = e.clientX - r.left; S.my = e.clientY - r.top; };
    const leave = (): void => { S.mx = -999; S.my = -999; };
    b.addEventListener('mousemove', move);
    b.addEventListener('mouseleave', leave);
    const io = new IntersectionObserver((es) => es.forEach((e) => { S.vis = e.isIntersecting; }), { threshold: 0.05 });
    io.observe(b);
    /* His walk through the three views, on and on while it is on screen; a hold of three steps after a pointer or a choice. */
    const walk = still ? null : window.setInterval(() => {
      if (!S.vis) return;
      if (hold.current > 0) { hold.current -= 1; return; }
      choose((modeRef.current + 1) % 3, false);
    }, 4200);
    const stop = runFrames([frame]);
    return () => { stop(); io.disconnect(); if (walk !== null) window.clearInterval(walk); b.removeEventListener('mousemove', move); b.removeEventListener('mouseleave', leave); };
  }, []);
  return (
    <div className="sv-hm-dw" onMouseEnter={() => { hold.current = 3; }}>
      <div className="sv-hm-dsw" role="tablist" aria-label="The costume world: today, organised, growing">
        {DOT_TABS.map((t, i) => (
          <button data-w-view key={t} type="button" role="tab" aria-selected={mode === i} className={mode === i ? 'sv-on' : undefined}
            onClick={() => choose(i, true)} data-testid="about-dots-mode" data-mode={i}>
            {i > 0 ? <svg className="sv-hm-bm" viewBox="0 0 24 24" aria-hidden="true"><path d={DOT_ICONS[DOT_ICONS.length - 1] ?? ''} fill="currentColor" /></svg> : null}<W s="home.dots">{t}</W>
          </button>
        ))}
      </div>
      <div ref={box} className="sv-hm-dcv"><canvas ref={canvas} /></div>
      <p className="sv-hm-dcap" role="status" data-testid="about-dots-caption" data-mode={mode}><W s="home.dots">{DOT_CAPTIONS[mode] ?? ''}</W></p>
      <small><W s="home.dots">{DOT_NOTE}</W></small>
    </div>
  );
}

/**
 * "The gaps behind every costume call sheet" (his `qt`): the problems the
 * studio is built for, in a strip that scrolls a card at a time — by its
 * arrows, or on its own every 5.2 seconds while it is on screen and not
 * pointed at (not under less motion). His quotations were credited to job
 * titles; these are the same statements, as problems, uncredited.
 */
export function GapStrip(): React.ReactElement {
  const strip = useRef<HTMLDivElement>(null);
  const by = (dir: number): void => {
    const k = strip.current;
    const first = k?.firstElementChild;
    if (k === null || k === undefined || first === null || first === undefined) return;
    k.scrollBy({ left: dir * (first.getBoundingClientRect().width + 16), behavior: prefersStill() ? 'auto' : 'smooth' });
  };
  useEffect(() => {
    const k = strip.current;
    if (k === null || prefersStill()) return;
    let seen = false;
    const io = new IntersectionObserver((es) => es.forEach((e) => { seen = e.isIntersecting; }), { threshold: 0.2 });
    io.observe(k);
    const t = window.setInterval(() => {
      const first = k.firstElementChild;
      if (!seen || k.matches(':hover') || document.hidden || first === null) return;
      const end = k.scrollLeft + k.clientWidth >= k.scrollWidth - 4;
      k.scrollTo({ left: end ? 0 : k.scrollLeft + first.getBoundingClientRect().width + 16, behavior: 'smooth' });
    }, 5200);
    return () => { window.clearInterval(t); io.disconnect(); };
  }, []);
  return (
    <div className="sv-qt" data-testid="about-gaps">
      <div className="sv-qt-h">
        <div>
          <div className="sv-hm-eyb sv-dk"><W s="home.gaps">{GAPS_EYEBROW}</W></div>
          <h3 className="sv-qt-t"><W s="home.gaps">The gaps behind every</W> <em><W s="home.gaps">costume call sheet</W></em>{' '}
            <svg className="sv-qt-ar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v14M6 13l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </h3>
        </div>
        <div className="sv-qt-a">
          <button data-w-view type="button" aria-label="Previous problem" onClick={() => by(-1)} data-testid="about-gaps-prev">‹</button>
          <button data-w-view type="button" aria-label="Next problem" onClick={() => by(1)} data-testid="about-gaps-next">›</button>
        </div>
      </div>
      <div className="sv-qt-k" ref={strip} role="region" aria-label="Problems, one card each" tabIndex={0}>
        {GAPS.map((g, i) => (
          <article key={g.id} className="sv-qt-c" style={{ '--sv-h': (i * 53 + 190) % 360 } as React.CSSProperties} data-testid="about-gap" data-gap={g.id}>
            <p><W s="home.gaps">{g.text}</W></p>
            <footer><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ROLE_GLYPHS[g.glyph]} fill="currentColor" /></svg></i><span><b><W s="home.gaps">{g.forWhom}</W></b></span></footer>
          </article>
        ))}
      </div>
      <small className="sv-qt-s"><W s="home.gaps">{GAPS_NOTE}</W></small>
    </div>
  );
}

/** Scrolls to a section, smoothly unless the visitor asked for less motion. */
export function jump(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: prefersStill() ? 'auto' : 'smooth', block: 'start' });
}

/** His rail between the Home's two pages, and "Back to start" once scrolled. */
export function HomeRail(): React.ReactElement {
  const [second, setSecond] = useState(false);
  useEffect(() => {
    const on = (): void => {
      const two = document.getElementById('hm-ideation');
      setSecond(two !== null && two.getBoundingClientRect().top < window.innerHeight * 0.55);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <>
      <div className="sv-hm-rail">
        <div>
          <button data-w-view type="button" className={second ? undefined : 'sv-on'} onClick={() => jump('ab-home')} aria-current={second ? undefined : 'location'} data-testid="about-rail" data-page="1"><b>01</b><span><W s="home.rail">Vision</W></span></button>
          <i />
          <button data-w-view type="button" className={second ? 'sv-on' : undefined} onClick={() => jump('hm-ideation')} aria-current={second ? 'location' : undefined} data-testid="about-rail" data-page="2"><b>02</b><span><W s="home.rail">Ideation</W></span></button>
        </div>
      </div>
    </>
  );
}

/* "↑ Back to start", shown once the page has scrolled 500px. His pill is sticky to the window's foot (studio.css
   `.sv-hm-top`), which holds only for an element at the END of what scrolls: drawn first, beside the rail, it never
   stuck, and while hidden it held an empty 59px band between the About menu and the globe (the picture tour,
   21 December 2026). It is drawn last, and about.css takes its height back so it adds no band there either. */
export function HomeBackToStart(): React.ReactElement {
  const [down, setDown] = useState(false);
  useEffect(() => {
    const on = (): void => { setDown(window.scrollY > 500); };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return <a href="#ab-home" className={`sv-hm-top sv-a${down ? ' sv-show' : ''}`} aria-label="Back to the start" data-testid="about-top">↑ Back to start</a>;
}

/** "Three moves to organise a global craft": the one pointed at or focused opens. */
export function Moves(): React.ReactElement {
  const [on, setOn] = useState(0);
  return (
    <div className="sv-hm-mv">
      {MOVES.map((m, i) => (
        <div data-w-view key={m.no} className={`sv-hm-mp${on === i ? ' sv-on' : ''}`} style={{ '--sv-c': m.colour } as React.CSSProperties} tabIndex={0}
          onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onClick={() => setOn(i)} data-testid="about-move" data-open={on === i}>
          <div className="sv-hm-mn">{m.no}</div>
          <div className="sv-hm-mg"><Glyph i={m.glyph} colour={ABOUT_COLOUR.white} width={2.2} /></div>
          <h3><W s="home.moves">{m.name}</W></h3>
          <div className="sv-hm-mb"><b><W s="home.moves">{m.head}</W></b><ul>{m.points.map((p) => <li key={p}><W s="home.moves">{p}</W></li>)}</ul></div>
        </div>
      ))}
    </div>
  );
}

/** "Built by the makers": the craft wall, leaning with the pointer. */
export function CraftWall({ rows }: { rows: readonly (readonly (string | null)[])[] }): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  let n = 0;
  const tile = (): React.ReactElement => {
    const i = n++;
    return (
      <div key={`t${i}`} className="sv-hm-t" aria-hidden="true" style={{ '--sv-a': WALL_TINT(i) } as React.CSSProperties}>
        <Glyph i={i} colour={ABOUT_COLOUR.wallInk} width={2.2} /><i>{WALL_ROLE(i)}</i>
      </div>
    );
  };
  const tilt = [26, -26, 22, -22];
  return (
    <div ref={ref} className="sv-hm-wall sv-hm-s" data-hmsec
      onMouseMove={(e) => { const el = ref.current; if (el === null || prefersStill()) return; const r = el.getBoundingClientRect(); el.style.setProperty('--sv-mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3)); }}>
      {/* The wall is art: its tilted rows run past the window on purpose. Its words are said once, plainly, for a
          screen reader, and the art itself is hidden from one. */}
      <span className="visually-hidden">{rows.flat().filter((x): x is string => x !== null).join(' ')}</span>
      <div className="sv-hm-wl" aria-hidden="true">
        {rows.map((row, k) => (
          <div key={k} className="sv-hm-wr" style={{ '--sv-k': tilt[k] ?? 0 } as React.CSSProperties}>
            {row.map((x, j) => (x === null ? tile() : <span key={`w${k}-${j}`} className="sv-hm-w"><W s="home.wall">{x}</W></span>))}
          </div>
        ))}
      </div>
      <a className="sv-hm-menu sv-a" href="#hm-moves"><i>=</i> <W s="home.wall">Next: the idea in three moves</W></a>
    </div>
  );
}
const WALL_ROLE = (i: number): string => WALL_ROLES[i % WALL_ROLES.length] ?? '';
const WALL_TINT = (i: number): string => WALL_TINTS[i % WALL_TINTS.length] ?? ABOUT_COLOUR.cream;

/** A reply to one of his open questions, sent to the care team as a message. */
export function QuestionReply({ no, question, signedIn }: { no: string; question: string; signedIn: boolean }): React.ReactElement {
  /* The question as the page shows it: when sir has reworded it, the team reads his words with the reply. */
  const word = useWordOf();
  const [phone, setPhone] = useState('');
  const [reply, setReply] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'sending' } | { kind: 'sent' } | { kind: 'refused'; text: string }>({ kind: 'idle' });
  if (!signedIn) {
    return (
      <div className="sv-pf-f" data-testid="about-question-reply" data-question={no}>
        <b><W s="home.q.reply">What do you think?</W></b>
        <Link href="/sign-in" className="sv-l" data-testid="about-question-sign-in"><W s="home.q.reply">Sign in to send us your reply</W></Link>
      </div>
    );
  }
  const send = async (): Promise<void> => {
    if (reply.trim() === '') { setState({ kind: 'refused', text: 'Write your reply first.' }); return; }
    setState({ kind: 'sending' });
    try {
      const r = await fetch('/api/care/messages', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ subject: `Open question ${no}: ${word('home.q', question)}`, body: reply.trim(), contact: phone.trim(), name: '', page: '/about' }),
      });
      if (r.ok) { setState({ kind: 'sent' }); setReply(''); return; }
      const b = (await r.json().catch(() => ({}))) as { error?: unknown };
      setState({ kind: 'refused', text: typeof b.error === 'string' ? b.error : `The team's inbox answered ${r.status}.` });
    } catch {
      setState({ kind: 'refused', text: 'The reply could not be sent just now.' });
    }
  };
  return (
    <div className="sv-pf-f" data-testid="about-question-reply" data-question={no}>
      <b><W s="home.q.reply">What do you think?</W></b>
      <input type="tel" placeholder="Your phone number" aria-label="Your phone number" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="about-question-phone" />
      <textarea rows={2} placeholder="Your reply" aria-label="Your reply" value={reply} onChange={(e) => setReply(e.target.value)} data-testid="about-question-text" />
      <button type="button" onClick={() => { void send(); }} disabled={state.kind === 'sending'} data-testid="about-question-send"><W s="home.q.reply">Send our way</W></button>
      <em role="status" data-testid="about-question-note">
        {state.kind === 'sent' ? 'Sent to the team. They reply by email or phone.' : state.kind === 'refused' ? state.text : ''}
      </em>
    </div>
  );
}
