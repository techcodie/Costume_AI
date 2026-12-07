'use client';
/**
 * THE TEACHER'S ABOUT US · HOME, ITS LIVING PARTS (his `__HOME.wire`): the
 * hook's night globe and its ten flags, the industries globe with a card per
 * film hub, the dots model of designers (Today · Organised · Growing), the
 * rail between his two pages (01 Vision, 02 Ideation), the three moves, and
 * a reply to an open question.
 *
 * What is his and what is changed:
 *   - the globes, the flags, the hub cards and the dots are his, typed;
 *   - the dots model is his illustration and says so ("Illustrative model");
 *     his hover count ("about N (sample)") is not drawn — it is not a count;
 *   - "Find designers in …" opens the designer directory, "Open a discussion
 *     room" the Discussion room;
 *   - a reply to an open question is sent to the care team as a message
 *     (POST /api/care/messages, the same as Customer care's form), and says
 *     so; signed out, the card asks you to sign in rather than show a form
 *     that cannot send.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { FLAGS, WALL_GLYPHS } from '../../lib/about-globe';
import { ABOUT_COLOUR, DOT_CAPTIONS, DOT_CLUSTERS, FILM_HUBS, HOOK_COUNTRIES, HUB_ARCS, MOVES, WALL_ROLES, WALL_TINTS, type FilmHub } from '../../lib/about';
import { createGlobe, prefersStill, runFrames, type GlobeHandle } from './globe';
import { PillLink } from './PillLink';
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
  return (
    <>
      {/* His 7 December sky: stars, and four clouds drifting (still under less motion, about.css). */}
      <div className="sv-hm-sky" aria-hidden="true"><i className="sv-st" /><i className="sv-cl sv-c1" /><i className="sv-cl sv-c2" /><i className="sv-cl sv-c3" /><i className="sv-cl sv-c4" /></div>
      <div className="sv-hm-hk-l">
        <div className="sv-hm-eyb">CostumeAI Studio</div>
        <h1 className="sv-hm-h1">
          <span className="sv-l1"><b data-testid="about-countries">{n}</b> Countries,</span>
          <span className="sv-fls">
            {HOOK_COUNTRIES.map((f, i) => (
              <button key={f.code} type="button" className="sv-hm-f" style={{ '--sv-i': i } as React.CSSProperties} aria-label={f.name}
                onMouseEnter={() => handle.current?.focus(f.lon, f.lat)} onFocus={() => handle.current?.focus(f.lon, f.lat)}
                onClick={() => handle.current?.focus(f.lon, f.lat)} data-testid="about-flag" data-country={f.code}>
                <Flag code={f.code} width={44} /><i><b>{f.name}</b>{f.what}</i>
              </button>
            ))}
          </span>
          <em>One Global<br />Movie Industry.</em>
        </h1>
        <p className="sv-hm-sub">One Global Platform for<br />Costume Designers.</p>
        <div className="sv-hm-cta">
          <PillLink href="#hm-globe" testId="about-see-map">See the global map</PillLink>
          <PillLink href="/care" gold testId="about-consult">Consult us</PillLink>
        </div>
        <div className="sv-hm-hint">Hover a flag. Drag the globe.</div>
      </div>
      <div ref={box} className="sv-hm-gl sv-hm-gl-d" aria-label="Interactive globe"><canvas ref={canvas} /></div>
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
        <Link className="sv-btn sv-dk sv-a" href="/graphic-designers" data-testid="about-hub-find">Find designers in {hub.city}</Link>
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
            <button key={x.id} type="button" className={sel === x.id ? 'sv-on' : undefined} style={{ '--sv-c': x.colour } as React.CSSProperties}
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

interface Dot { x: number; y: number; vx: number; vy: number; c: number; k: number; g: boolean; a: number }

/** His dots model (`Dots`): 260 designers, scattered today, grouped by industry, then linked. An illustration, labelled as one. */
export function DotsModel(): React.ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState(0);
  const modeRef = useRef(0);
  const touched = useRef(false);
  const choose = (m: number, byHand: boolean): void => { if (byHand) touched.current = true; modeRef.current = m; setMode(m); };
  useEffect(() => {
    const b = box.current, cv = canvas.current;
    if (b === null || cv === null) return;
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    const still = prefersStill();
    const S = { vis: false, W: 0, H: 0, mx: -999, my: -999, t: 0, hov: -1 };
    const P: Dot[] = [];
    for (let i = 0; i < 260; i++) {
      const c = i % DOT_CLUSTERS.length;
      P.push({ x: Math.random() * 400, y: Math.random() * 300, vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20, c, k: Math.floor(i / DOT_CLUSTERS.length), g: i >= 170, a: i >= 170 ? 0 : 1 });
    }
    const resize = (): void => {
      const w = b.clientWidth, h = b.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (w !== S.W || h !== S.H) {
        const fx = S.W !== 0 ? w / S.W : 1, fy = S.H !== 0 ? h / S.H : 1;
        P.forEach((p) => { p.x *= fx; p.y *= fy; });
        S.W = w; S.H = h; cv.width = w * dpr; cv.height = h * dpr; cv.style.width = `${w}px`; cv.style.height = `${h}px`; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    const frame = (dtIn: number): void => {
      if (!S.vis) return;
      resize();
      const W = S.W, H = S.H;
      if (W === 0) return;
      const m = modeRef.current;
      /* Still: every dot goes straight to where the mode puts it, and nothing drifts. */
      const dt = still ? 1 : dtIn;
      S.t += still ? 0 : dtIn;
      ctx.clearRect(0, 0, W, H);
      const scale = m === 2 ? 1.25 : 1;
      S.hov = -1;
      if (m > 0) DOT_CLUSTERS.forEach((c, i) => { if (Math.hypot(S.mx - c.x * W, S.my - c.y * H) < 64) S.hov = i; });
      if (m === 2) {
        ctx.strokeStyle = ABOUT_COLOUR.dotLink; ctx.lineWidth = 1;
        DOT_CLUSTERS.forEach((a, i) => DOT_CLUSTERS.forEach((bb, j) => {
          if (j > i && ((i + j) % 2 === 0 || j === i + 1)) { ctx.beginPath(); ctx.moveTo(a.x * W, a.y * H); ctx.lineTo(bb.x * W, bb.y * H); ctx.stroke(); }
        }));
      }
      P.forEach((p) => {
        const target = p.g && m < 2 ? 0 : 1;
        p.a += (target - p.a) * Math.min(1, dt * 4);
        if (p.a < 0.02) return;
        const c = DOT_CLUSTERS[p.c];
        if (c === undefined) return;
        if (m === 0) {
          if (!still) {
            p.x += p.vx * dt; p.y += p.vy * dt;
            if (p.x < 8 || p.x > W - 8) p.vx *= -1;
            if (p.y < 8 || p.y > H - 8) p.vy *= -1;
            p.x = Math.max(4, Math.min(W - 4, p.x)); p.y = Math.max(4, Math.min(H - 4, p.y));
            if (Math.random() < 0.01) { p.vx = (Math.random() - 0.5) * 24; p.vy = (Math.random() - 0.5) * 24; }
          }
        } else {
          const r = 6.4 * scale * Math.sqrt(p.k + 1), an = p.k * 2.399 + S.t * 0.15;
          const tx = c.x * W + Math.cos(an) * r, ty = c.y * H + Math.sin(an) * r;
          p.x += (tx - p.x) * Math.min(1, dt * 3.2); p.y += (ty - p.y) * Math.min(1, dt * 3.2);
        }
        const dx = p.x - S.mx, dy = p.y - S.my, d = Math.hypot(dx, dy);
        if (d < 46 && d > 0) { p.x += (dx / d) * (46 - d) * 0.12; p.y += (dy / d) * (46 - d) * 0.12; }
        const dim = S.hov >= 0 && S.hov !== p.c;
        ctx.globalAlpha = p.a * (dim ? 0.25 : 1);
        if ((m > 0 && !p.g) || m === 2) {
          ctx.strokeStyle = c.colour; ctx.globalAlpha = p.a * (dim ? 0.05 : 0.12);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(c.x * W, c.y * H); ctx.stroke();
          ctx.globalAlpha = p.a * (dim ? 0.25 : 1);
        }
        ctx.fillStyle = m === 0 ? ABOUT_COLOUR.dotIdle : c.colour;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.g ? 2.6 : 3.2, 0, 7); ctx.fill();
      });
      ctx.globalAlpha = 1;
      /* The cluster's name only: his "about N (sample)" beside it is not a count, so it is not drawn. */
      if (m > 0) DOT_CLUSTERS.forEach((c, i) => {
        const x = c.x * W, y = c.y * H + (m === 2 ? 64 : 54), h = S.hov === i;
        ctx.font = `${h ? 700 : 600} ${h ? 13 : 11.5}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = ABOUT_COLOUR.dotLabel;
        ctx.fillText(c.name, Math.min(W - 60, Math.max(60, x)), Math.min(H - 6, y));
      });
    };
    const move = (e: MouseEvent): void => { const r = b.getBoundingClientRect(); S.mx = e.clientX - r.left; S.my = e.clientY - r.top; };
    const leave = (): void => { S.mx = -999; S.my = -999; };
    b.addEventListener('mousemove', move);
    b.addEventListener('mouseleave', leave);
    const timers: number[] = [];
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      S.vis = e.isIntersecting;
      /* His own walk through the three, once, unless somebody chose one first. */
      if (e.isIntersecting && !still && timers.length === 0) {
        timers.push(window.setTimeout(() => { if (!touched.current) choose(1, false); }, 2400));
        timers.push(window.setTimeout(() => { if (!touched.current) choose(2, false); }, 6500));
      }
    }), { threshold: 0.05 });
    io.observe(b);
    const stop = runFrames([frame]);
    return () => { stop(); io.disconnect(); timers.forEach((t) => window.clearTimeout(t)); b.removeEventListener('mousemove', move); b.removeEventListener('mouseleave', leave); };
  }, []);
  return (
    <div className="sv-hm-dw">
      <div className="sv-hm-dsw" role="tablist" aria-label="Designers: today, organised, growing">
        {['Today', 'Organised', 'Growing'].map((t, i) => (
          <button key={t} type="button" role="tab" aria-selected={mode === i} className={mode === i ? 'sv-on' : undefined}
            onClick={() => choose(i, true)} data-testid="about-dots-mode" data-mode={i}>{t}</button>
        ))}
      </div>
      <div ref={box} className="sv-hm-dcv"><canvas ref={canvas} /></div>
      <p className="sv-hm-dcap" data-testid="about-dots-caption">{DOT_CAPTIONS[mode]}</p>
      <small>Illustrative model. Each dot stands for a designer.</small>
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
  const [down, setDown] = useState(false);
  useEffect(() => {
    const on = (): void => {
      const two = document.getElementById('hm-ideation');
      setSecond(two !== null && two.getBoundingClientRect().top < window.innerHeight * 0.55);
      setDown(window.scrollY > 500);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <>
      <div className="sv-hm-rail">
        <div>
          <button type="button" className={second ? undefined : 'sv-on'} onClick={() => jump('ab-home')} aria-current={second ? undefined : 'location'} data-testid="about-rail" data-page="1"><b>01</b><span>Vision</span></button>
          <i />
          <button type="button" className={second ? 'sv-on' : undefined} onClick={() => jump('hm-ideation')} aria-current={second ? 'location' : undefined} data-testid="about-rail" data-page="2"><b>02</b><span>Ideation</span></button>
        </div>
      </div>
      <a href="#ab-home" className={`sv-hm-top sv-a${down ? ' sv-show' : ''}`} aria-label="Back to the start" data-testid="about-top">↑ Back to start</a>
    </>
  );
}

/** "Three moves to organise a global craft": the one pointed at or focused opens. */
export function Moves(): React.ReactElement {
  const [on, setOn] = useState(0);
  return (
    <div className="sv-hm-mv">
      {MOVES.map((m, i) => (
        <div key={m.no} className={`sv-hm-mp${on === i ? ' sv-on' : ''}`} style={{ '--sv-c': m.colour } as React.CSSProperties} tabIndex={0}
          onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onClick={() => setOn(i)} data-testid="about-move" data-open={on === i}>
          <div className="sv-hm-mn">{m.no}</div>
          <div className="sv-hm-mg"><Glyph i={m.glyph} colour={ABOUT_COLOUR.white} width={2.2} /></div>
          <h3>{m.name}</h3>
          <div className="sv-hm-mb"><b>{m.head}</b><ul>{m.points.map((p) => <li key={p}>{p}</li>)}</ul></div>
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
      <div key={`t${i}`} className="sv-hm-t" style={{ '--sv-a': WALL_TINT(i) } as React.CSSProperties}>
        <Glyph i={i} colour={ABOUT_COLOUR.wallInk} width={2.2} /><i>{WALL_ROLE(i)}</i>
      </div>
    );
  };
  const tilt = [26, -26, 22, -22];
  return (
    <div ref={ref} className="sv-hm-wall sv-hm-s" data-hmsec
      onMouseMove={(e) => { const el = ref.current; if (el === null || prefersStill()) return; const r = el.getBoundingClientRect(); el.style.setProperty('--sv-mx', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3)); }}>
      <div className="sv-hm-wl">
        {rows.map((row, k) => (
          <div key={k} className="sv-hm-wr" style={{ '--sv-k': tilt[k] ?? 0 } as React.CSSProperties}>
            {row.map((x, j) => (x === null ? tile() : <span key={`w${k}-${j}`} className="sv-hm-w">{x}</span>))}
          </div>
        ))}
      </div>
      <a className="sv-hm-menu sv-a" href="#hm-moves"><i>=</i> Next: the idea in three moves</a>
    </div>
  );
}
const WALL_ROLE = (i: number): string => WALL_ROLES[i % WALL_ROLES.length] ?? '';
const WALL_TINT = (i: number): string => WALL_TINTS[i % WALL_TINTS.length] ?? ABOUT_COLOUR.cream;

/** A reply to one of his open questions, sent to the care team as a message. */
export function QuestionReply({ no, question, signedIn }: { no: string; question: string; signedIn: boolean }): React.ReactElement {
  const [phone, setPhone] = useState('');
  const [reply, setReply] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'sending' } | { kind: 'sent' } | { kind: 'refused'; text: string }>({ kind: 'idle' });
  if (!signedIn) {
    return (
      <div className="sv-pf-f" data-testid="about-question-reply" data-question={no}>
        <b>What do you think?</b>
        <Link href="/sign-in" className="sv-l" data-testid="about-question-sign-in">Sign in to send us your reply</Link>
      </div>
    );
  }
  const send = async (): Promise<void> => {
    if (reply.trim() === '') { setState({ kind: 'refused', text: 'Write your reply first.' }); return; }
    setState({ kind: 'sending' });
    try {
      const r = await fetch('/api/care/messages', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ subject: `Open question ${no}: ${question}`, body: reply.trim(), contact: phone.trim(), name: '', page: '/about' }),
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
      <b>What do you think?</b>
      <input type="tel" placeholder="Your phone number" aria-label="Your phone number" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="about-question-phone" />
      <textarea rows={2} placeholder="Your reply" aria-label="Your reply" value={reply} onChange={(e) => setReply(e.target.value)} data-testid="about-question-text" />
      <button type="button" onClick={() => { void send(); }} disabled={state.kind === 'sending'} data-testid="about-question-send">Send our way</button>
      <em role="status" data-testid="about-question-note">
        {state.kind === 'sent' ? 'Sent to the team. They reply by email or phone.' : state.kind === 'refused' ? state.text : ''}
      </em>
    </div>
  );
}
