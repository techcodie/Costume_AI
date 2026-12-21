'use client';
/**
 * HOW THE SIXTEEN IDEAS CONNECT (his idea map, `IMAP`): the ideas round a
 * circle, an edge for every idea that feeds another, and a card saying what
 * the chosen idea feeds and what feeds it. Pointing at, tapping or focusing
 * an idea chooses it; left alone, the choice walks round the circle.
 *
 * His map has two more slides, "Time saved" and "Network growth"; both are
 * figures he labels sample and illustrative, so only "Connections" is drawn.
 * His card's "time saved" figure is not drawn either. The feeds and fed-by
 * counts are the map's own edges.
 *
 * On his 7 December file the map's heading moves up into the banner above it
 * ("One script in, one connected studio out", components/about/BuiltToChange)
 * and the map keeps one line of caption (his `imx-cap`): his, without the
 * sentence about the slides and figures that are not drawn.
 */
import { useEffect, useMemo, useState } from 'react';

import { IDEA_MAP } from '../../lib/about';
import { W } from '../site/Words';

const CX = 280, CY = 240, R = 160;

export function IdeaMap(): React.ReactElement {
  const pos = useMemo(() => IDEA_MAP.map((_, i) => { const a = (i / IDEA_MAP.length) * 2 * Math.PI - Math.PI / 2; return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a), a }; }), []);
  const edges = useMemo(() => {
    const e: [number, number][] = [];
    IDEA_MAP.forEach((n, i) => n.feeds.forEach((k) => { const j = IDEA_MAP.findIndex((x) => x.id === k); if (j >= 0 && !e.some(([a, b]) => a === i && b === j)) e.push([i, j]); }));
    return e;
  }, []);
  const [sel, setSel] = useState(0);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (touched || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setSel((x) => (x + 1) % IDEA_MAP.length), 2400);
    return () => window.clearInterval(t);
  }, [touched]);
  const choose = (i: number): void => { setTouched(true); setSel(i); };
  const near = new Set([sel, ...edges.filter(([a, b]) => a === sel || b === sel).flat()]);
  const n = IDEA_MAP[sel] ?? IDEA_MAP[0];
  const feeds = edges.filter(([a]) => a === sel).map(([, b]) => b);
  const fedBy = edges.filter(([, b]) => b === sel).map(([a]) => a);
  const ctl = (a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number } => ({ x: CX + ((a.x + b.x) / 2 - CX) * 0.28, y: CY + ((a.y + b.y) / 2 - CY) * 0.28 });
  const chip = (j: number): React.ReactElement => {
    const x = IDEA_MAP[j];
    return x === undefined ? <span key={j} /> : <button data-w-view key={x.id} type="button" style={{ '--sv-c': x.colour } as React.CSSProperties} onClick={() => choose(j)} data-testid="about-idea-chip" data-idea={x.id}>{x.icon} {x.title}</button>;
  };
  if (n === undefined) return <section className="sv-imx" />;
  return (
    <section className="sv-imx sv-rv" id="in-map" data-testid="about-idea-map">
      <p className="sv-imx-cap"><W s="inn.map">Hover or tap an idea to see what feeds it and what it feeds.</W></p>
      <div className="sv-imx-b">
        <div className="sv-imx-l">
          <svg viewBox="-50 0 660 480" role="group" aria-label={`The ${IDEA_MAP.length} ideas and how each feeds the next`}>
            <circle cx={CX} cy={CY} r={R} className="sv-imx-o" />
            <circle cx={CX} cy={CY} r={R * 0.55} className="sv-imx-o sv-b" />
            {edges.map(([i, j], k) => {
              const a = pos[i], b = pos[j], from = IDEA_MAP[i];
              if (a === undefined || b === undefined || from === undefined) return null;
              const c = ctl(a, b);
              return <path key={k} d={`M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`}
                className={`sv-imx-e${i === sel || j === sel ? ' sv-on' : ''}`} style={{ '--sv-c': from.colour } as React.CSSProperties} />;
            })}
            <g className="sv-imx-core"><circle cx={CX} cy={CY} r="52" /><text x={CX} y={CY - 4} textAnchor="middle">Costume</text><text x={CX} y={CY + 14} textAnchor="middle">AI Studio</text></g>
            {IDEA_MAP.map((x, i) => {
              const p = pos[i];
              if (p === undefined) return null;
              const c = Math.cos(p.a), lx = CX + (R + 36) * c, ly = CY + (R + 36) * Math.sin(p.a) + 4;
              const anchor = Math.abs(c) < 0.2 ? 'middle' : c > 0 ? 'start' : 'end';
              const cls = i === sel ? ' sv-on' : near.has(i) ? ' sv-lk' : ' sv-dm';
              return (
                <g data-w-view key={x.id} className={`sv-imx-n${cls}`} style={{ '--sv-c': x.colour } as React.CSSProperties} tabIndex={0} role="button" aria-label={x.title}
                  onMouseEnter={() => setSel(i)} onClick={() => choose(i)} onFocus={() => choose(i)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(i); } }} data-testid="about-idea" data-idea={x.id}>
                  <circle cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="23" />
                  <text x={p.x.toFixed(1)} y={(p.y + 6).toFixed(1)} textAnchor="middle" className="sv-em">{x.icon}</text>
                  <text x={lx.toFixed(1)} y={ly.toFixed(1)} textAnchor={anchor} className="sv-lb"><tspan className="sv-nn">{String(i + 1).padStart(2, '0')}</tspan> {x.title}</text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="sv-imx-r">
          <div className="sv-imx-sl">
            <div className="sv-imx-s sv-on">
              <div className="sv-imx-c" style={{ '--sv-c': n.colour } as React.CSSProperties} data-testid="about-idea-card" data-idea={n.id}>
                <div className="sv-imx-ch"><span>{n.icon}</span><div><small>Idea {String(sel + 1).padStart(2, '0')} of {IDEA_MAP.length}</small><b>{n.title}</b></div></div>
                <p><W s="inn.map">{n.text}</W></p>
                <div className="sv-imx-kp"><div><b>{feeds.length}</b><small>feeds</small></div><div><b>{fedBy.length}</b><small>fed by</small></div></div>
                <h5>Feeds</h5>
                <div className="sv-imx-ch2">{feeds.length > 0 ? feeds.map(chip) : <em>It is the last step in the chain.</em>}</div>
                <h5>Fed by</h5>
                <div className="sv-imx-ch2">{fedBy.length > 0 ? fedBy.map(chip) : <em>It is where the chain starts.</em>}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
