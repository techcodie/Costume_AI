'use client';
/**
 * DEMO STUDIO — his `shell()` and `init()`: the banner, the rail of modules,
 * the row of demos in a module, and the player: a drawn screen (the stage)
 * beside the demo's words, its steps, "Open" and the controls.
 *
 * It plays as his did: a step every 3.3 seconds, then on to the next demo
 * when "Play next demo automatically" is on; it waits while the tab is
 * hidden. Under `prefers-reduced-motion` nothing plays on its own: every
 * step's line is listed at once, the stage shows the demo's last step, and
 * the visitor moves with the arrows, a step, a module or a demo, all of them
 * buttons a keyboard reaches.
 *
 * The stage is a picture of a screen with sample content, and says so on its
 * face ("Demo · sample project"); the words beside it are the app's
 * (lib/demo-studio.ts), and "Open" goes to the real page.
 */
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState } from 'react';

import {
  DEMO_BANNER, DEMO_COUNTS, DEMO_END_MS, DEMO_GROUPS, DEMO_SOON_MS, DEMO_STEP_MS, DEMOS, demosOf, hitsStep, isStaged,
  type Demo, type DemoGroup,
} from '../../../lib/demo-studio';
import { StudioIcon } from '../../studio/StudioIcon';
import { Ik, StepContext } from './stage';
import { STAGES } from './stages';

/** Every demo in the order the player walks them: module by module, as his rail is ordered. */
const ORDER: readonly Demo[] = DEMO_GROUPS.flatMap((g) => demosOf(g.key));
const STAGE_BY_ID: ReadonlyMap<string, () => React.ReactElement> = new Map(Object.entries(STAGES));
const GROUP_BY_KEY: ReadonlyMap<string, DemoGroup> = new Map(DEMO_GROUPS.map((g) => [g.key, g]));
function unplaced(): never { throw new Error('Demo Studio: every demo must sit in one of the modules'); }
const FIRST: Demo = ORDER[0] ?? unplaced();
if (ORDER.length !== DEMOS.length) unplaced();

const lastStep = (d: Demo): number => (isStaged(d) ? d.steps.length - 1 : 0);
const css = (o: React.CSSProperties & Record<`--${string}`, string | number>): React.CSSProperties => o;

/** His paper-plane mark on the banner's pill buttons. */
function PlaneMark(): React.ReactElement {
  return (
    <i className="sv-pb-c"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 3.5l-16.5 7 7 2.5 2.5 7z" fill="currentColor" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" /></svg></i>
  );
}

export function DemoStudio(): React.ReactElement {
  const [at, setAt] = useState(0);
  const [k, setK] = useState(0);
  const [play, setPlay] = useState(true);
  const [auto, setAuto] = useState(true);
  const [calm, setCalm] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [scale, setScale] = useState(1);
  const [cursor, setCursor] = useState<{ x: number; y: number; show: boolean; click: boolean }>({ x: 500, y: 300, show: false, click: false });
  const sw = useRef<HTMLDivElement>(null);
  const app = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);

  const demo = ORDER[at] ?? FIRST;
  const group = GROUP_BY_KEY.get(demo.group) ?? DEMO_GROUPS[0];
  const staged = isStaged(demo) ? demo : null;
  const soon = isStaged(demo) ? null : demo;
  const Stage = staged === null ? undefined : STAGE_BY_ID.get(staged.id);

  const go = (i: number, still = calm): void => {
    const n = ((i % ORDER.length) + ORDER.length) % ORDER.length;
    const d = ORDER[n] ?? FIRST;
    setAt(n);
    setK(still ? lastStep(d) : 0);
    setCursor((c) => ({ ...c, show: false, click: false }));
  };

  /* Less motion asked for: nothing plays on its own, and the stage stands at the demo's last step. */
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = (): void => {
      setCalm(mq.matches);
      if (mq.matches) { setPlay(false); setK((x) => Math.max(x, lastStep(ORDER[0] ?? FIRST))); }
    };
    apply();
    mq.addEventListener('change', apply);
    const vis = (): void => setHidden(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => { mq.removeEventListener('change', apply); document.removeEventListener('visibilitychange', vis); };
  }, []);

  /* His stage is drawn at 960 × 580 and scaled to the box it sits in. */
  useEffect(() => {
    const el = sw.current;
    if (el === null) return;
    const fit = (): void => setScale(el.clientWidth / 960 || 1);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* The clock: the next step, or after the last one the next demo (or this one again). */
  useEffect(() => {
    if (!play || hidden) return;
    const next = (): void => { if (auto) go(at + 1); else setK(0); };
    const wait = staged === null ? DEMO_SOON_MS : k + 1 < staged.steps.length ? DEMO_STEP_MS : DEMO_STEP_MS + DEMO_END_MS;
    const t = window.setTimeout(() => {
      if (staged !== null && k + 1 < staged.steps.length) setK(k + 1);
      else next();
    }, wait);
    return () => window.clearTimeout(t);
    /* `go` is read fresh on every run; a change of `calm` also pauses, which re-runs this. */
  }, [play, hidden, at, k, auto, staged]);

  /* His drawn cursor: it moves to what this step points at, and clicks. Not under less motion. */
  useEffect(() => {
    if (calm || staged === null) return;
    let click: number | undefined;
    const move = window.setTimeout(() => {
      const root = app.current;
      if (root === null) return;
      const target = [...root.querySelectorAll<HTMLElement>('[data-c]')].find((el) => hitsStep(el.dataset['c'] ?? '', k));
      if (target === undefined) return;
      const r = target.getBoundingClientRect();
      const a = root.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const s = a.width / 960 || 1;
      setCursor({ x: (r.left - a.left + r.width * 0.5) / s, y: (r.top - a.top + r.height * 0.6) / s, show: true, click: false });
      click = window.setTimeout(() => setCursor((c) => ({ ...c, click: true })), 720);
    }, 520);
    return () => { window.clearTimeout(move); if (click !== undefined) window.clearTimeout(click); };
  }, [calm, staged, k, at]);

  const start = (): void => {
    rail.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    if (!calm) setPlay(true);
  };
  const pickStep = (j: number): void => { setK(j); setPlay(false); };
  const firstOf = (key: string): number => ORDER.findIndex((d) => d.group === key);
  const caption = staged?.steps[k];

  return (
    <div className={`sv-dm sv-dmx${calm ? ' sv-dmx-still' : ''}${play ? '' : ' sv-paused'}`} data-testid="demo-studio"
      data-still={calm ? 'true' : 'false'} data-demo={demo.id} data-step={k} data-playing={play ? 'true' : 'false'}>
      <section className="sv-dm-ban">
        <div className="sv-dm-bl">
          <div className="sv-ab-ey">{DEMO_BANNER.eyebrow}</div>
          <h1>Watch the whole studio <em>work</em>, without clicking anything.</h1>
          <p className="sv-dm-bp">{DEMO_BANNER.lead}</p>
          {calm ? <p className="sv-dm-bp" data-testid="demo-still-note">{DEMO_BANNER.still}</p> : null}
          <div className="sv-dm-bf">
            {DEMO_BANNER.flow.map((x, i) => <Fragment key={x}>{i > 0 ? <i>→</i> : null}<span>{x}</span></Fragment>)}
          </div>
          <div className="sv-dm-bs">
            <div data-testid="demo-stat" data-stat="staged"><b>{DEMO_COUNTS.staged}</b><small>{DEMO_BANNER.stats.staged}</small></div>
            <div data-testid="demo-stat" data-stat="groups"><b>{DEMO_COUNTS.groups}</b><small>{DEMO_BANNER.stats.groups}</small></div>
            <div data-testid="demo-stat" data-stat="soon"><b>{DEMO_COUNTS.soon}</b><small>{DEMO_BANNER.stats.soon}</small></div>
          </div>
          <div className="sv-dm-bb">
            <button type="button" className="sv-pbt" onClick={start} data-testid="demo-start"><span>Start watching</span><PlaneMark /></button>
            <Link href="/consult" className="sv-pbt sv-gd" data-testid="demo-consult"><span>Consult us</span><PlaneMark /></Link>
          </div>
        </div>
        <div className="sv-dm-br" aria-hidden="true">
          {(['#0f8f57', '#c2410c', '#e8a33a', '#1c2b4a', '#b45309'] as const).map((c, i) => (
            <i key={c} className={`sv-g${i + 1} sv-dmx-art`} style={css({ '--sv-c': c })}><StudioIcon n="shirt" s={40} sw={1.4} /></i>
          ))}
          <span className="sv-k sv-k1">{DEMO_BANNER.sample}</span>
          <span className="sv-k sv-k2"><u /><u /><u /><u /></span>
          <span className="sv-k sv-k4">Approved ✓</span>
        </div>
      </section>

      <nav className="sv-dm-g" aria-label="Demo modules" ref={rail} data-testid="demo-groups">
        {DEMO_GROUPS.map((g) => {
          const on = g.key === group.key;
          return (
            <button key={g.key} type="button" className={on ? 'sv-on' : undefined} style={css({ '--sv-c': g.colour })} aria-pressed={on}
              onClick={() => go(firstOf(g.key))} data-testid="demo-group" data-group={g.key}>
              <b>{g.name}</b><em>{demosOf(g.key).length}</em>
            </button>
          );
        })}
      </nav>
      <nav className="sv-dm-t" aria-label={`${group.name} demos`} data-testid="demo-tabs">
        {demosOf(group.key).map((d) => {
          const on = d.id === demo.id;
          return (
            <button key={d.id} type="button" className={on ? 'sv-on' : undefined} style={css({ '--sv-c': group.colour })} aria-pressed={on}
              onClick={() => go(ORDER.findIndex((x) => x.id === d.id))} data-testid="demo-tab" data-demo={d.id} data-status={d.status}>
              {d.tab}{d.status === 'soon' ? <small className="sv-dmx-soontag"> · Coming soon</small> : null}
            </button>
          );
        })}
      </nav>

      <div className="sv-dm-pl">
        <div className="sv-dm-sw" ref={sw}>
          {staged !== null && Stage !== undefined ? (
            <div className="sv-dmx-stage" role="img" aria-label={`${DEMO_BANNER.sample}: a drawn sample of ${staged.title}, step ${k + 1} of ${staged.steps.length}, ${caption?.title ?? ''}`}
              data-testid="demo-stage" data-demo={staged.id}>
              <div className="sv-dm-app" ref={app} style={css({ '--sv-k': scale })}>
                <div className="sv-dm-bar"><span className="sv-dm-lg">C</span><b>CostumeAI Studio</b><span className="sv-dm-pa">{group.name} › {staged.side}</span><i className="sv-dm-av" /></div>
                <div className="sv-dm-main">
                  <div className="sv-dm-sb" style={css({ '--sv-c': group.colour })}>
                    <small>{group.name.toUpperCase()}</small>
                    {group.side.map((x) => <div key={x} className={x === staged.side ? 'sv-on' : undefined}>{x}</div>)}
                  </div>
                  <div className="sv-dm-body">
                    <StepContext.Provider value={{ k, still: calm }}><Stage /></StepContext.Provider>
                  </div>
                </div>
                {caption === undefined ? null : <div key={`${staged.id}-${k}`} className="sv-dm-cap sv-cin"><i>{k + 1}</i>{caption.title}</div>}
                <i className={`sv-dm-cur${cursor.show ? ' sv-show' : ''}${cursor.click ? ' sv-ck' : ''}`} style={{ transform: `translate(${cursor.x}px,${cursor.y}px)` }} />
                <div className="sv-dm-live sv-dmx-sample" data-testid="demo-sample">{DEMO_BANNER.sample}</div>
              </div>
            </div>
          ) : (
            <div className="sv-dmx-soon" data-testid="demo-soon" data-demo={demo.id} style={css({ '--sv-c': group.colour })}>
              <span className="sv-dmx-soonicon"><StudioIcon n={group.icon} s={30} sw={1.6} /></span>
              <span className="sv-dmx-soonbadge">Coming soon</span>
              <h3>{demo.title}</h3>
              <p>{demo.text}</p>
            </div>
          )}
        </div>

        <aside className="sv-dm-ia" style={css({ '--sv-ac': group.colour })} data-testid="demo-aside" data-demo={demo.id} data-status={demo.status}>
          <small className="sv-dm-wh">{demo.where}</small>
          <h3 data-testid="demo-title">{demo.title}</h3>
          <p data-testid="demo-text">{demo.text}</p>
          {staged === null ? (
            <p><span className="sv-dmx-soonbadge" data-testid="demo-soon-badge">Coming soon</span></p>
          ) : (
            <ol className="sv-dm-cp" aria-label="Steps">
              {staged.steps.map((s, j) => (
                <li key={s.title} className={`sv-dmx-li${j === k ? ' sv-on' : ''}${j < k ? ' sv-dn' : ''}`} data-testid="demo-step" data-step={j} data-on={j === k ? 'true' : 'false'}>
                  <button type="button" onClick={() => pickStep(j)} aria-current={j === k ? 'step' : undefined}>
                    <i>{j + 1}</i><div><b>{s.title}</b><span>{s.line}</span></div>
                  </button>
                  <em>
                    {j === k && play && !calm
                      ? <u key={`${staged.id}-${k}`} style={{ animation: `sv-dmfill ${DEMO_STEP_MS}ms linear forwards` }} />
                      : <u style={{ width: j < k || (j === k && calm) ? '100%' : 0 }} />}
                  </em>
                </li>
              ))}
            </ol>
          )}
          {staged !== null
            ? <Link href={staged.open.href} className="sv-dmx-open" data-testid="demo-open">Open {staged.open.label} →</Link>
            : soon !== null && soon.near !== null ? <Link href={soon.near.href} className="sv-dmx-open" data-testid="demo-near">Today: open {soon.near.label} →</Link> : null}
          <div className="sv-dm-ct">
            <button type="button" aria-label="Previous demo" onClick={() => go(at - 1)} data-testid="demo-prev"><Ik n="prev" /></button>
            <button type="button" aria-label={play ? 'Pause' : 'Play'} onClick={() => setPlay((p) => !p)} data-testid="demo-play"><Ik n={play ? 'pause' : 'play'} /></button>
            <button type="button" aria-label="Next demo" onClick={() => go(at + 1)} data-testid="demo-next"><Ik n="next" /></button>
            <span data-testid="demo-count">{String(at + 1).padStart(2, '0')} / {ORDER.length}</span>
            <label><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} data-testid="demo-auto" /> Play next demo automatically</label>
          </div>
        </aside>
      </div>
    </div>
  );
}
