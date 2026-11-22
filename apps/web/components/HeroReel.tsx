'use client';

/**
 * THE CANVAS REEL (Update 5, Prompt 18.3; D28) — the sign-in's navy panel
 * when no video is configured or the video will not load, and the blurred
 * still behind the glass panel when there is no poster.
 *
 * Drawn from the pack's own design (`mockups/reel.js`, the source of the
 * placeholder video): a navy gradient base, three soft light cones sweeping on
 * an 18 s period, 60 gold dust motes drifting upward with parallax, and two
 * flowing "fabric" ribbons — sine paths with a gold edge — on a 12 s period.
 * Seeded, so every frame is reproducible.
 *
 * It moves only when it may: capped at 30 frames a second, sized for the
 * device's pixel ratio (to 2), paused off-screen (IntersectionObserver), while
 * the tab is hidden, and by the motion control; and under
 * `prefers-reduced-motion` it draws ONE frame, a still, and never animates.
 * `data-frames` counts the frames drawn and `data-state` says which of those
 * it is doing, so a test can tell a still from a paused reel.
 */
import { useEffect, useRef } from 'react';

const TAU = Math.PI * 2;

interface Mote { x: number; y: number; r: number; a: number; v: number; ph: number; depth: number }

function seeded(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

export function HeroReel({ paused = false, still = null, seed = 7, className }: {
  /** The motion control's state: true holds the reel on its current frame. */
  paused?: boolean;
  /** Draw this moment (seconds) once and never move: the backdrop behind the glass. */
  still?: number | null;
  seed?: number;
  className?: string;
}): React.ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d') ?? null;
    if (el === null || ctx === null) return undefined;
    const rand = seeded(seed);
    const motes: Mote[] = Array.from({ length: 60 }, () => ({
      x: rand(), y: rand(), r: 0.6 + rand() * 1.8, a: 0.25 + rand() * 0.55,
      v: 6 + rand() * 14, ph: rand() * TAU, depth: 0.4 + rand() * 0.6,
    }));
    const cones = [{ x: 0.18, sway: 0.16, ph: 0 }, { x: 0.52, sway: 0.12, ph: 2.1 }, { x: 0.84, sway: 0.18, ph: 4 }];
    let w = 1; let h = 1; let frames = 0; let t = 0;

    const size = (): void => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = el.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height));
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const ribbon = (at: number, base: number, amp: number, k: number, speed: number, thick: number, phase: number): { top: [number, number][]; bot: [number, number][] } => {
      const top: [number, number][] = []; const bot: [number, number][] = [];
      for (let i = 0; i <= 48; i += 1) {
        const x = (i / 48) * w;
        const y = base + amp * Math.sin((k * x / w) * TAU + speed * at + phase) + amp * 0.35 * Math.sin((k * 1.7 * x / w) * TAU - speed * 0.6 * at);
        top.push([x, y]);
        bot.push([x, y + thick + thick * 0.4 * Math.sin((x / w) * TAU + at * speed * 0.5)]);
      }
      return { top, bot };
    };

    const draw = (at: number): void => {
      const g = ctx.createRadialGradient(w * 0.3, h * 0.18, 0, w * 0.4, h * 0.5, Math.max(w, h) * 0.95);
      g.addColorStop(0, '#24406a'); g.addColorStop(0.45, '#15294a'); g.addColorStop(1, '#0b1626');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // Light cones from above, sweeping on an 18 s period.
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const c of cones) {
        const ang = Math.sin((at / 18) * TAU + c.ph) * c.sway;
        const len = h * 1.15; const spread = w * 0.32;
        ctx.save(); ctx.translate(c.x * w, -h * 0.05); ctx.rotate(ang);
        const lg = ctx.createLinearGradient(0, 0, 0, len);
        lg.addColorStop(0, 'rgba(240,200,120,0.20)'); lg.addColorStop(0.55, 'rgba(226,180,92,0.07)'); lg.addColorStop(1, 'rgba(226,180,92,0)');
        ctx.fillStyle = lg; ctx.beginPath();
        ctx.moveTo(-spread * 0.06, 0); ctx.lineTo(spread * 0.06, 0); ctx.lineTo(spread * 0.6, len); ctx.lineTo(-spread * 0.6, len);
        ctx.closePath(); ctx.fill(); ctx.restore();
      }
      ctx.restore();
      // Two fabric ribbons, 12 s period, with a gold edge.
      const bands = [
        { base: h * 0.7, amp: h * 0.035, k: 1.1, thick: h * 0.07, phase: 0, fill: ['rgba(53,38,82,0.55)', 'rgba(27,58,92,0.25)'] },
        { base: h * 0.8, amp: h * 0.045, k: 0.8, thick: h * 0.09, phase: 1.8, fill: ['rgba(92,26,95,0.38)', 'rgba(14,26,43,0.15)'] },
      ] as const;
      for (const b of bands) {
        const r = ribbon(at, b.base, b.amp, b.k, TAU / 12, b.thick, b.phase);
        const fg = ctx.createLinearGradient(0, b.base - b.amp, 0, b.base + b.thick + b.amp);
        fg.addColorStop(0, b.fill[0]); fg.addColorStop(1, b.fill[1]);
        ctx.beginPath(); ctx.moveTo(r.top[0]?.[0] ?? 0, r.top[0]?.[1] ?? 0);
        for (const [x, y] of r.top) ctx.lineTo(x, y);
        for (let i = r.bot.length - 1; i >= 0; i -= 1) ctx.lineTo(r.bot[i]?.[0] ?? 0, r.bot[i]?.[1] ?? 0);
        ctx.closePath(); ctx.fillStyle = fg; ctx.fill();
        ctx.beginPath(); ctx.moveTo(r.top[0]?.[0] ?? 0, r.top[0]?.[1] ?? 0);
        for (const [x, y] of r.top) ctx.lineTo(x, y);
        ctx.strokeStyle = 'rgba(226,180,92,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
      }
      // Gold dust, rising with parallax.
      for (const m of motes) {
        const y = (((m.y * h - m.v * m.depth * at) % h) + h) % h;
        const x = (m.x * w + Math.sin(at * 0.4 + m.ph) * 14 * m.depth + w) % w;
        const tw = 0.65 + 0.35 * Math.sin(at * 1.3 + m.ph);
        ctx.beginPath(); ctx.arc(x, y, m.r * m.depth + 0.3, 0, TAU);
        ctx.fillStyle = `rgba(242,205,130,${(m.a * tw).toFixed(3)})`; ctx.fill();
      }
      // Vignette.
      const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(5,10,18,0.55)');
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
      frames += 1;
      el.dataset.frames = String(frames);
    };

    size();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still !== null || reduced) {
      // One frame, and nothing that moves: a still is a still under reduced motion.
      draw(still ?? 6.5);
      el.dataset.state = 'still';
      const redraw = (): void => { size(); draw(still ?? 6.5); };
      window.addEventListener('resize', redraw);
      return () => window.removeEventListener('resize', redraw);
    }

    let visible = true;
    const io = new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); });
    io.observe(el);
    let raf = 0; let last = 0;
    const step = (now: number): void => {
      raf = requestAnimationFrame(step);
      const moving = !pausedRef.current && visible && document.visibilityState === 'visible';
      el.dataset.state = moving ? 'playing' : 'paused';
      if (!moving) { last = now; return; }
      if (now - last < 1000 / 30) return;
      t += Math.min(now - last, 100) / 1000;
      last = now;
      draw(t);
    };
    draw(0);
    raf = requestAnimationFrame(step);
    window.addEventListener('resize', size);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', size);
    };
  }, [seed, still]);

  return <canvas ref={canvas} className={className === undefined ? 'hero' : `hero ${className}`} aria-hidden="true" data-testid="hero-reel" />;
}
