'use client';

/**
 * His Brain map: his drawing of the eight regions with the engine's 0–100 planning heuristic for the scene,
 * the region's words and its formula, where the eye goes (his saliency), and each region across the film.
 * A region whose figure needs an input nobody has set shows "—" and names the input.
 */
import { useState } from 'react';

import type { RegionKey } from '../../lib/scene-research';
import { SR_BRAIN_POS, SR_COLOUR, SR_FORMULA, SR_REGIONS, SR_REGION_ORDER, heatColour } from '../../lib/scene-research-content';
import { useSr } from './SrContext';
import { Needs, SceneFrame } from './SrParts';

export const evidenceChip = (e: string): string => (/^Strong/.test(e) ? 'sr-ok' : /Moderate/.test(e) ? 'sr-och' : /Debated|Weak/.test(e) ? 'sr-bad' : 'sr-pri');

function BrainSvg({ region, setRegion }: { region: RegionKey; setRegion: (r: RegionKey) => void }): React.ReactElement {
  const { analysis, data } = useSr();
  return (
    <svg viewBox="0 0 540 340" style={{ width: '100%' }} data-testid="sr-brain">
      <path d="M70 190 C50 120 110 50 200 48 C250 30 330 36 380 60 C470 80 500 150 480 215 C470 270 420 292 370 286 C340 310 280 312 260 288 C210 296 150 282 120 250 C90 240 76 220 70 190Z" fill={SR_COLOUR.brainFill} stroke={SR_COLOUR.brainEdge} strokeWidth="2" />
      <path d="M250 290 C255 318 285 330 300 312" fill="none" stroke={SR_COLOUR.brainEdge} strokeWidth="10" strokeLinecap="round" />
      <path d="M190 100 C230 140 250 150 300 140 M330 70 C310 110 330 150 380 170" stroke={SR_COLOUR.brainFold} fill="none" strokeWidth="2" />
      {SR_REGION_ORDER.map((k) => {
        const [x, y, r] = SR_BRAIN_POS[k];
        const v = analysis?.brain[k] ?? null;
        const on = region === k;
        const ring = data.vocab.regions.find((g) => g.key === k)?.colour ?? SR_COLOUR.pri;
        return (
          <g key={k} className="sr-node" onClick={() => setRegion(k)} role="button" tabIndex={0} aria-label={SR_REGIONS[k].name}
            onKeyDown={(e) => { if (e.key === 'Enter') setRegion(k); }} data-testid="sr-brain-region" data-region={k} data-value={v === null ? '' : String(Math.round(v))}>
            <circle cx={x} cy={y} r={r + (on ? 5 : 0)} fill={v === null ? SR_COLOUR.white : heatColour(v)} opacity={v === null ? 1 : 0.25 + v / 140}
              stroke={on ? SR_COLOUR.ink : ring} strokeWidth={on ? 3 : 1.5} strokeDasharray={v === null ? '4 3' : undefined} />
            <text x={x} y={y - 2} textAnchor="middle" style={{ font: "600 13px 'JetBrains Mono'", fill: SR_COLOUR.ink }}>{v === null ? '—' : Math.round(v)}</text>
            <text x={x} y={y + 12} textAnchor="middle" style={{ font: '500 9px Inter', fill: SR_COLOUR.ink }}>{SR_REGIONS[k].name.split(' ')[0]}</text>
          </g>
        );
      })}
      <text x="14" y="330" style={{ font: "500 10px 'JetBrains Mono'", fill: SR_COLOUR.mut }}>FRONT ←</text>
      <text x="526" y="330" textAnchor="end" style={{ font: "500 10px 'JetBrains Mono'", fill: SR_COLOUR.mut }}>→ BACK</text>
    </svg>
  );
}

export function Brain(): React.ReactElement {
  const { data, scene, analysis, region: r0, setRegion: setR, go, tab, emotion } = useSr();
  const region = (SR_REGION_ORDER.includes(r0 as RegionKey) ? r0 : 'pfc') as RegionKey;
  const setRegion = (r: RegionKey): void => setR(r);
  const [heat, setHeat] = useState(true);
  const R = SR_REGIONS[region];
  const colour = data.vocab.regions.find((g) => g.key === region)?.colour ?? SR_COLOUR.pri;
  const v = analysis?.brain[region] ?? null;
  const ranked = SR_REGION_ORDER.filter((k) => (analysis?.brain[k] ?? null) !== null)
    .sort((a, b) => (analysis?.brain[b] ?? 0) - (analysis?.brain[a] ?? 0)).slice(0, 3);
  const e = emotion(scene.input.emotion);
  return (
    <>
      <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1.15fr) minmax(0,1fr)', gap: 16 }}>
        <div className="sr-card sr-h">
          <div className="sr-row"><h3>Brain map · Scene {scene.label}</h3><span className="sr-sp" />
            <span className="sr-chip">{e?.label ?? 'emotion not set'} · tension {scene.input.tension ?? '—'}</span></div>
          <div className="sr-sub" style={{ margin: '2px 0 6px' }}>Click a region. Numbers are 0–100 relative load for this scene, from the rules shown on the right.</div>
          <BrainSvg region={region} setRegion={setRegion} />
          <div className="sr-note">
            {ranked.length === 0 ? 'No region can be worked out yet — each one names the inputs it needs.'
              : <>Busiest systems here: {ranked.map((t, i) => <span key={t}>{i > 0 ? ' · ' : ''}<b>{SR_REGIONS[t].name}</b> {Math.round(analysis?.brain[t] ?? 0)}</span>)}</>}
          </div>
        </div>
        <div className="sr-card" data-testid="sr-region" data-region={region}>
          <div className="sr-row"><h3 style={{ color: colour }}>{R.name}</h3><span className="sr-sp" /><span className={`sr-chip ${evidenceChip(R.evidence)}`}>{R.evidence}</span></div>
          <div className="sr-sub">{R.sub}</div>
          <div className="sr-kpis" style={{ gridTemplateColumns: 'repeat(2,1fr)', margin: '10px 0' }}>
            <div className="sr-kpi"><div className="sr-l">Load in this scene</div>
              <div className="sr-v" style={{ color: v === null ? 'var(--sr-mut)' : heatColour(v) }} data-testid="sr-region-load" data-value={v === null ? '' : String(Math.round(v))}>{v === null ? '—' : Math.round(v)}</div>
              {v === null ? <Needs needs={analysis?.needs[region] ?? []} testid="sr-region-needs" /> : null}</div>
            <div className="sr-kpi"><div className="sr-l">Costume lever</div><div className="sr-n" style={{ fontSize: 12.5, color: 'var(--sr-ink)' }}>{R.lever}</div></div>
          </div>
          <p style={{ fontSize: 13.5, margin: '6px 0' }}><b>What it does.</b> {R.what}</p>
          <p style={{ fontSize: 13.5, margin: '6px 0' }}><b>For the garment.</b> {R.garment}</p>
          <p style={{ fontSize: 13.5, margin: '6px 0' }}><b>In this kind of scene.</b> {R.scene}</p>
          <div className="sr-cap" style={{ margin: '12px 0 4px' }}>How the number is calculated</div>
          <div className="sr-note sr-mono" style={{ fontSize: 11 }}>{SR_FORMULA[region]}</div>
          <div className="sr-note" style={{ marginTop: 6 }}>A transparent heuristic for planning, not a brain scan or a prediction of any viewer.</div>
        </div>
      </div>
      <div className="sr-grid sr-g2" style={{ marginTop: 14 }}>
        <div className="sr-card sr-h">
          <div className="sr-row"><h3>Where the eye goes</h3><span className="sr-sp" />
            <button type="button" className="sr-btn sr-s" onClick={() => setHeat(!heat)} data-testid="sr-heat">{heat ? 'Hide' : 'Show'} heat</button></div>
          <div style={{ marginTop: 8 }}><SceneFrame scene={scene} analysis={analysis} heat={heat} /></div>
          <div className="sr-note" style={{ marginTop: 6 }}>
            {(analysis?.saliency.length ?? 0) === 0 ? 'No reading order yet: it needs the costumes’ colours and the set colour.'
              : 'Modelled saliency: contrast with the set, saturation, accent colour, plus a bonus for the focal character. Numbered in reading order.'}
          </div>
        </div>
        <div className="sr-card">
          <h3>Regional load across the film</h3>
          <div style={{ marginTop: 10 }}>
            {SR_REGION_ORDER.map((k) => {
              const vals = data.scenes.map((s) => data.analysis.scenes[s.key]?.brain[k] ?? null);
              const known = vals.filter((x): x is number => x !== null);
              return (
                <div key={k} className="sr-row sr-hv" role="button" tabIndex={0} style={{ cursor: 'pointer', padding: '3px 4px', borderRadius: 6, ...(region === k ? { background: 'var(--sr-shade)' } : {}) }}
                  onClick={() => setRegion(k)} onKeyDown={(ev) => { if (ev.key === 'Enter') setRegion(k); }} data-testid="sr-region-film" data-region={k}>
                  <span style={{ width: 112, fontSize: 11.5 }}>{SR_REGIONS[k].name.split(' (')[0]}</span>
                  <svg viewBox={`0 0 ${Math.max(1, data.scenes.length) * 10} 22`} style={{ flex: 1, height: 22 }}>
                    {vals.map((x, i) => (x === null ? null
                      : <rect key={data.scenes[i]?.key ?? i} x={i * 10} y={22 - x * 0.22} width="8" height={x * 0.22} fill={data.scenes[i]?.key === scene.key ? SR_COLOUR.ink : heatColour(x)} opacity={data.scenes[i]?.key === scene.key ? 1 : 0.75} />))}
                  </svg>
                  <span className="sr-mono" style={{ width: 54, fontSize: 11, textAlign: 'right' }} title={`average of the ${known.length} scenes it could be worked out for`}>
                    {known.length === 0 ? '—' : `${Math.round(known.reduce((a, b) => a + b, 0) / known.length)} (${known.length})`}</span>
                </div>
              );
            })}
          </div>
          <div className="sr-note" style={{ marginTop: 6 }}>Dark bar = current scene. Number = film average over the scenes it could be worked out for (how many, in brackets). A missing bar: an input is not set.</div>
          <button type="button" className="sr-btn sr-s" style={{ marginTop: 8 }} onClick={() => go(tab === 'brain' ? 'scene' : 'brain')}>Set this scene&rsquo;s inputs →</button>
        </div>
      </div>
    </>
  );
}
