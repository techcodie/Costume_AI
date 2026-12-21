'use client';
/**
 * THE "16 IDEAS" BANNER (his "CostumeAI Studio — 16 Ideas Hero Banner", 7
 * December, which his file shows on Innovations under the idea map and on
 * Home under the icons model): "16 ideas that change how a costume department
 * will work", a tag per idea, and a stage that plays each idea in turn.
 *
 * His controls, all working: a tag chooses its idea (pointed at, clicked or
 * focused); ‹ and › and the arrow keys step; ❚❚ pauses and ▶ plays; pointing
 * at the stage or the tags holds it; Spotlight and Impact switch the view,
 * and so does the cue beside them; "Open …" goes to that part of the studio.
 * The stage plays only while it is on screen and the tab is in front, and
 * under less motion it does not play until ▶ is pressed.
 *
 * What is his and what is changed is in lib/about.ts (BANNER_IDEAS): every
 * figure is the app's own count or words; his Impact figures, all
 * illustrative, are replaced by saying nothing is measured yet; his
 * photographs are drawn tiles, the idea's colour and icon.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { GARMENT_SHAPES, type GarmentShape } from '../../lib/about-globe';
import {
  BANNER_COLOUR, BANNER_HINT, BANNER_IDEAS, BANNER_LEAD, BANNER_NOTE, IDEA_MAP, IMPACT_EMPTY, IMPACT_MODES, INNOVATIONS,
  type BannerIdea, type BannerVisual,
} from '../../lib/about';
import { SvgNodes } from './SvgNodes';
import { W } from '../site/Words';

const still = (): boolean => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = (vars: Record<string, string | number>): React.CSSProperties => vars as React.CSSProperties;
const two = (n: number): string => String(n).padStart(2, '0');

/** An idea's name and icon, from the one list each is spelt in. */
const titleOf = (id: string): string => INNOVATIONS.find((x) => x.id === id)?.title ?? '';
const iconOf = (id: string): string => IDEA_MAP.find((x) => x.id === id)?.icon ?? '';
const colourOf = (id: string): string => INNOVATIONS.find((x) => x.id === id)?.colour ?? BANNER_COLOUR.spot;

/** His drawn garment, in a colour. */
function Garment({ shape, fill, className }: { shape: GarmentShape; fill: string; className?: string }): React.ReactElement {
  const g = GARMENT_SHAPES[shape];
  return (
    <svg className={className} viewBox="0 0 120 150" aria-hidden="true">
      <path d={g.d} fill={fill} stroke="rgba(0,0,0,.18)" strokeWidth="1.5" strokeLinejoin="round" style={{ transition: 'fill .6s' }} />
      <SvgNodes nodes={g.detail} />
    </svg>
  );
}

/** Steps through `n` states every `ms`; still, it rests on the first. */
function useCycle(n: number, ms: number): number {
  const [k, setK] = useState(0);
  useEffect(() => {
    if (still() || n < 2) return;
    const t = window.setInterval(() => setK((x) => (x + 1) % n), ms);
    return () => window.clearInterval(t);
  }, [n, ms]);
  return k;
}

/** A figure that counts up to the value it was given, and ends on it; still, it is the value from the start. */
function Count({ to }: { to: number }): React.ReactElement {
  const [n, setN] = useState(to);
  useEffect(() => {
    if (still()) { setN(to); return; }
    const t0 = performance.now();
    let id = 0;
    const step = (t: number): void => {
      const p = Math.min(1, (t - t0) / 1000);
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [to]);
  return <>{n}</>;
}

function GarmentVisual({ v }: { v: Extract<BannerVisual, { kind: 'garment' }> }): React.ReactElement {
  const k = useCycle(Math.max(v.colours.length, v.list.length, v.spots.length, 1), 1350);
  return (
    <div className="ibx-gm">
      <div className="ibx-gsvg">
        <Garment shape={v.shape} fill={v.colours[k % v.colours.length] ?? BANNER_COLOUR.spot} />
        {v.print === undefined ? null : <div className="ibx-gpr"><b>{v.print}</b></div>}
        {v.spots.map((h, j) => <i key={`${h[0]}-${h[1]}`} className={`ibx-hs${j === k % v.spots.length ? ' ibx-on' : ''}`} style={{ left: `${(h[0] / 120) * 100}%`, top: `${(h[1] / 150) * 100}%` }} />)}
      </div>
      <div className="ibx-gside">
        <div className="ibx-gl">{v.list.map((t, j) => <div key={t} className={`ibx-gi${j === k % v.list.length ? ' ibx-on' : ''}`} style={css({ '--i': j + 1 })}><i />{t}</div>)}</div>
        <div className="ibx-dots">{v.colours.map((c, j) => <b key={c} className={j === k % v.colours.length ? 'ibx-on' : undefined} style={{ background: c }} />)}</div>
      </div>
    </div>
  );
}

function Wave(): React.ReactElement {
  return <div className="ibx-wave">{Array.from({ length: 44 }, (_, k) => <i key={k} style={css({ '--i': k, '--h': `${28 + Math.round(64 * Math.abs(Math.sin(k * 1.7 + 1)))}%` })} />)}</div>;
}

/** The small moving picture beside an idea (his archetypes: lines, search, board, garment, transcript, tree, swatches, cast, stamp). */
function Visual({ v }: { v: BannerVisual }): React.ReactElement {
  switch (v.kind) {
    case 'lines':
      return (
        <div className="ibx-lines">
          {v.query === undefined ? null : <div className="ibx-qb"><span>⌕</span><span className="ibx-typed" style={css({ '--n': v.query.length })}>{v.query}</span></div>}
          {v.rows.map((r, k) => <div key={r.text} className="ibx-row" style={css({ '--i': k + (v.query === undefined ? 1 : 4) })}><span title={r.text}>{r.text}</span><em className={r.tone === undefined ? undefined : `ibx-${r.tone}`}>{r.tag}</em></div>)}
        </div>
      );
    case 'search':
      return (
        <div className="ibx-lines ibx-ai">
          <div className="ibx-qb"><span>✦</span><span className="ibx-typed" style={css({ '--n': v.query.length })}>{v.query}</span></div>
          <div className="ibx-scan">{v.sources.map((s, k) => <span key={s} className="ibx-sc" style={css({ '--d': `${(1.5 + k * 0.4).toFixed(2)}s` })}><b>{s}</b></span>)}</div>
          <div className="ibx-pg"><i /></div>
          {v.results.map((r, k) => (
            <div key={r.text} className="ibx-row ibx-rs" style={css({ '--d': `${(3.3 + k * 0.25).toFixed(2)}s` })}><i className="ibx-dot" style={{ background: r.colour }} /><span title={r.text}>{r.text}</span><em className={`ibx-${r.tone}`}>{r.tag}</em></div>
          ))}
        </div>
      );
    case 'board':
      return (
        <div className="ibx-brd">
          {v.items.map((it, k) => (
            <div key={it.label} className="ibx-gt" style={css({ '--i': k })}>
              <Garment shape={it.shape} fill={it.colour} className="ibx-gtv" />
              <small>{it.label}</small>
              {it.pin === undefined ? null : <><span className="ibx-pin" /><span className="ibx-note-b">{it.pin}</span></>}
            </div>
          ))}
        </div>
      );
    case 'garment':
      return <GarmentVisual v={v} />;
    case 'transcript':
      return (
        <div className="ibx-lines">
          <div className="ibx-steps">{v.steps.map((s, k) => <span key={s} className="ibx-step-w">{k > 0 ? <span className="ibx-ar">›</span> : null}<span className="ibx-sc" style={css({ '--d': `${(0.3 + k * 0.75).toFixed(2)}s` })}><b>{s}</b></span></span>)}</div>
          <Wave />
          {v.rows.map((r, k) => <div key={r.at} className="ibx-tl" style={css({ '--d': `${(1.2 + k * 0.8).toFixed(2)}s` })}><b className="ibx-spk">{r.at}</b><span>{r.text}</span></div>)}
          <div className="ibx-tl" style={css({ '--d': '2.9s' })}><span>{v.last}</span><em className="ibx-ok">{v.lastTag}</em></div>
        </div>
      );
    case 'tree': {
      const n = v.kids.length;
      return (
        <svg className="ibx-tree" viewBox="0 0 400 160" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          {v.kids.map((kid, j) => { const cx = (400 * (j + 0.5)) / n; return <path key={kid} className="ibx-ln" pathLength={1} d={`M200 44 C200 80 ${cx} 76 ${cx} 112`} style={css({ '--i': j })} />; })}
          <g className="ibx-nd ibx-root"><rect x="125" y="10" width="150" height="34" rx="10" /><text x="200" y="27">{v.root}</text></g>
          {v.kids.map((kid, j) => { const cx = (400 * (j + 0.5)) / n; return <g key={kid} className="ibx-nd" style={css({ '--i': j + 1 })}><rect x={cx - 46} y="112" width="92" height="34" rx="10" /><text x={cx} y="129">{kid}</text></g>; })}
        </svg>
      );
    }
    case 'swatches':
      return (
        <div className="ibx-sws">
          {v.tiles.map((t, k) => <div key={t.tag} className="ibx-sw" style={{ ...css({ '--i': k }), background: `linear-gradient(160deg,color-mix(in srgb,${t.colour} 55%,#fff),${t.colour})` }}><small>{t.tag}</small></div>)}
        </div>
      );
    case 'cast':
      return (
        <div className="ibx-cast">
          {v.people.map((p, k) => <div key={p.initials} className="ibx-pc" style={css({ '--i': k + 1 })}><i className="ibx-avt" style={{ background: p.colour }}>{p.initials}</i><b>{p.name}</b><em>{p.billing}</em><small>{p.line}</small></div>)}
        </div>
      );
    case 'stamp':
      return (
        <div className="ibx-st">
          <div className="ibx-lk"><Garment shape="kurta" fill={BANNER_COLOUR.impact} /><span>{v.look}</span><div className="ibx-stamp">APPROVED</div></div>
          <div className="ibx-chain">
            {v.chain.map((a, k) => (
              <div key={a.role} className="ibx-ap" style={css({ '--i': k + 1 })}>
                <i className="ibx-av">{a.initial}</i><span>{a.role}</span>
                <div className="ibx-cs"><em className="ibx-wait" style={css({ '--d': `${0.9 + k * 0.6}s` })}>Waiting</em><em className="ibx-sig" style={css({ '--d': `${0.9 + k * 0.6}s` })}>{a.done}</em></div>
              </div>
            ))}
          </div>
        </div>
      );
  }
}

/** His image box, drawn: a colour, an icon and a caption where his photograph was. */
function Tile({ colour, icon, caption }: { colour: string; icon: string; caption: string }): React.ReactElement {
  return (
    <div className="ibx-slot" style={{ background: `linear-gradient(160deg,color-mix(in srgb,${colour} 22%,#fff),color-mix(in srgb,${colour} 62%,#fff))` }} aria-hidden="true">
      <span className="ibx-tico">{icon}</span>
      <span className="ibx-cap">{caption}</span>
    </div>
  );
}

function Spotlight({ idea }: { idea: BannerIdea }): React.ReactElement {
  const s = idea.stat;
  return (
    <>
      <div className="ibx-vis"><div className="ibx-vmain"><Visual v={idea.visual} /></div><Tile colour={colourOf(idea.id)} icon={iconOf(idea.id)} caption={titleOf(idea.id)} /></div>
      <div className="ibx-copy"><h2>{titleOf(idea.id)}</h2><p><W s="ideas.stage">{idea.text}</W></p></div>
      <div className="ibx-meta">
        <div className={`ibx-stat${'count' in s ? '' : ' ibx-tx'}`} data-testid="about-banner-stat">{'count' in s ? <Count to={s.count} /> : s.words}</div>
        <div className="ibx-sb"><span className="ibx-statl">{s.label}</span><div className="ibx-chips">{idea.chips.map((c, k) => <i key={c} className="ibx-chip" style={css({ '--h': BANNER_COLOUR.chips[k % BANNER_COLOUR.chips.length] ?? BANNER_COLOUR.spot })}>{c}</i>)}</div></div>
      </div>
    </>
  );
}

function Impact({ mode, setMode }: { mode: 'film' | 'designer'; setMode: (m: 'film' | 'designer') => void }): React.ReactElement {
  const m = IMPACT_MODES.find((x) => x.key === mode) ?? IMPACT_MODES[0];
  if (m === undefined) return <div className="ibx-imp" />;
  return (
    <div className="ibx-imp">
      <div className="ibx-imain">
        <div className="ibx-seg" role="group" aria-label="Impact for">
          {IMPACT_MODES.map((x) => <button data-w-view key={x.key} type="button" aria-pressed={x.key === mode} onClick={() => setMode(x.key)} data-testid="about-banner-impact-mode" data-mode={x.key}>{x.label}</button>)}
        </div>
        <div className="ibx-ibigrow"><div className="ibx-ibig"><b className="ibx-none">Not measured</b><span>{m.title}</span></div></div>
        <div className="ibx-ibars">{m.rows.map((r) => <div key={r} className="ibx-br"><span>{r}</span><div className="ibx-trk" /><em>not measured</em></div>)}</div>
        <p className="ibx-ifoot" data-testid="about-banner-impact-empty">{IMPACT_EMPTY}</p>
      </div>
      <Tile colour={BANNER_COLOUR.impact} icon="⏱️" caption={m.label} />
    </div>
  );
}

export function IdeasBanner({ heading = 'h2' }: { heading?: 'h1' | 'h2' }): React.ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const [cur, setCur] = useState(0);
  const [view, setView] = useState<'idea' | 'impact'>('idea');
  const [impactMode, setImpactMode] = useState<'film' | 'designer'>('film');
  const [paused, setPaused] = useState(false);
  /* What holds the stage: a pointer on it or on the tags, off screen, or the tab behind. Read each frame, so kept in a ref. */
  const holdRef = useRef({ stage: false, tags: false, seen: true });
  const elapsed = useRef(0);
  const curRef = useRef(0);
  const viewRef = useRef<'idea' | 'impact'>('idea');
  const pausedRef = useRef(false);
  /* A tag pointed at chooses its idea after a moment (his 130 ms), so sweeping across the tags does not flicker the stage. */
  const pickSoon = useRef<number | undefined>(undefined);
  const total = BANNER_IDEAS.length;

  const go = useCallback((i: number): void => {
    const k = ((i % total) + total) % total;
    curRef.current = k; viewRef.current = 'idea'; elapsed.current = 0;
    setCur(k); setView('idea');
  }, [total]);
  const showImpact = (): void => { viewRef.current = 'impact'; elapsed.current = 0; setView('impact'); };
  const togglePlay = (): void => { pausedRef.current = !pausedRef.current; setPaused(pausedRef.current); };

  /* Less motion: the stage waits for ▶ (his `reduce` starts it paused). */
  useEffect(() => { if (still()) { pausedRef.current = true; setPaused(true); } }, []);

  useEffect(() => {
    const el = stage.current;
    if (el === null) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { holdRef.current.seen = e.isIntersecting; }), { threshold: 0.15 });
    io.observe(el);
    let last = performance.now();
    let id = 0;
    const tick = (now: number): void => {
      const dt = Math.min(now - last, 100);
      last = now;
      const h = holdRef.current;
      const idea = BANNER_IDEAS[curRef.current];
      /* The stage plays the ideas; Impact, which has no figures to play, holds until it is left. */
      const playing = viewRef.current === 'idea' && !pausedRef.current && !h.stage && !h.tags && h.seen && !document.hidden;
      if (playing && idea !== undefined) {
        elapsed.current += dt;
        if (elapsed.current >= idea.ms) go(curRef.current + 1);
      }
      const p = viewRef.current === 'idea' && idea !== undefined ? Math.min(elapsed.current / idea.ms, 1) : 1;
      root.current?.style.setProperty('--p', p.toFixed(4));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); io.disconnect(); };
  }, [go]);

  const idea = BANNER_IDEAS[cur] ?? BANNER_IDEAS[0];
  if (idea === undefined) return <div />;
  const name = titleOf(idea.id);
  const H = heading;
  return (
    <section className="sv-ibn" data-testid="about-ideas-banner">
      <div ref={root} className="ibx">
        <div className="ibx-hero">
          <div>
            <H className="ibx-h1"><span className="ibx-n" data-testid="about-idea-count">{total}</span><W s="ideas.top">Ideas that change how a costume department will work</W></H>
            <p className="ibx-lead"><W s="ideas.top">{BANNER_LEAD}</W></p>
            <div className="ibx-tcap"><span><W s="ideas.top">Click these tags to see the ideation</W></span><b>↓</b></div>
            <div className="ibx-tags" role="group" aria-label={`The ${total} ideas`}
              onPointerEnter={() => { holdRef.current.tags = true; }} onPointerLeave={() => { holdRef.current.tags = false; window.clearTimeout(pickSoon.current); }}>
              {BANNER_IDEAS.map((x, k) => (
                <button data-w-view key={x.id} type="button" className="ibx-tag" style={css({ '--c': BANNER_COLOUR.tags[k % BANNER_COLOUR.tags.length] ?? BANNER_COLOUR.spot })}
                  aria-pressed={view === 'idea' && cur === k} data-testid="about-banner-tag" data-idea={x.id}
                  onPointerEnter={() => { window.clearTimeout(pickSoon.current); pickSoon.current = window.setTimeout(() => go(k), 130); }}
                  onClick={() => go(k)} onFocus={() => { if (!(view === 'idea' && cur === k)) go(k); }}>
                  <b>{INNOVATIONS.find((i) => i.id === x.id)?.no ?? two(k + 1)}</b>{titleOf(x.id)}
                </button>
              ))}
            </div>
            <p className="ibx-hint"><i>◂</i> <W s="ideas.top">{BANNER_HINT}</W></p>
          </div>

          <section ref={stage} className="ibx-stage" tabIndex={0} aria-label="Idea spotlight. Use the left and right arrow keys to change ideas."
            style={css({ '--acc': view === 'idea' ? BANNER_COLOUR.spot : BANNER_COLOUR.impact })}
            data-testid="about-banner-stage" data-idea={view === 'idea' ? idea.id : ''} data-view={view}
            onPointerEnter={() => { holdRef.current.stage = true; }} onPointerLeave={() => { holdRef.current.stage = false; }}
            onKeyDown={(e) => { if (e.key === 'ArrowRight') go(view === 'idea' ? cur + 1 : cur); if (e.key === 'ArrowLeft') go(view === 'idea' ? cur - 1 : cur); }}>
            <div className="ibx-top">
              <span className="ibx-cnt" data-testid="about-banner-count">
                {view === 'idea' ? <>IDEA <b>{INNOVATIONS.find((i) => i.id === idea.id)?.no ?? two(cur + 1)}</b> / {total}</> : <>IMPACT · <b>{impactMode === 'film' ? 'PER MOVIE' : 'ONE DESIGNER'}</b></>}
              </span>
              <button data-w-view type="button" className="ibx-cue" onClick={() => (view === 'idea' ? showImpact() : go(cur))} data-testid="about-banner-cue">
                <i /><span>{view === 'idea' ? 'Click to see impact' : `See the ${total} ideas`}</span><b>→</b>
              </button>
              <div className="ibx-tabs" role="tablist">
                <button data-w-view type="button" role="tab" aria-selected={view === 'idea'} onClick={() => go(cur)} data-testid="about-banner-view" data-view="idea">Spotlight</button>
                <button data-w-view type="button" role="tab" aria-selected={view === 'impact'} onClick={showImpact} data-testid="about-banner-view" data-view="impact">Impact</button>
              </div>
              <button data-w-view type="button" className="ibx-ic" aria-label="Previous" onClick={() => go(view === 'idea' ? cur - 1 : cur)} data-testid="about-banner-prev">‹</button>
              <button data-w-view type="button" className="ibx-ic" aria-label={paused ? 'Start autoplay' : 'Pause autoplay'} onClick={togglePlay} data-testid="about-banner-play">{paused ? '▶' : '❚❚'}</button>
              <button data-w-view type="button" className="ibx-ic" aria-label="Next" onClick={() => go(view === 'idea' ? cur + 1 : cur)} data-testid="about-banner-next">›</button>
            </div>
            <div className="ibx-bar"><i /></div>
            <div className="ibx-body" aria-live="polite">
              {view === 'idea' ? <Spotlight key={idea.id} idea={idea} /> : <Impact key={impactMode} mode={impactMode} setMode={setImpactMode} />}
            </div>
            <div className="ibx-foot">
              <span className="ibx-note">{view === 'idea' ? <W s="ideas.stage">{BANNER_NOTE}</W> : 'No figure until one is measured.'}</span>
              {view === 'idea'
                ? <Link className="ibx-btn sv-a" href={idea.href} data-testid="about-banner-open">Open {name.length > 20 ? 'in studio' : name} →</Link>
                : <Link className="ibx-btn sv-a" href="/care?call=1#call" data-testid="about-banner-open">Book a walkthrough →</Link>}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
