'use client';

/**
 * His Overview: the film's figures, the story arc against the garment arc, the score by scene, and the
 * scenes to review — on the production's scenes. A scene whose tension or colours are not set leaves a
 * gap in a line rather than a point at zero.
 */
import { headingLabel } from '../../lib/heading-correction';
import { barLabel, type ShapeKey, type SrScene } from '../../lib/scene-research';
import { SR_COLOUR, SR_PIXAR } from '../../lib/scene-research-content';
import { useSr } from './SrContext';
import { Figure, Needs, dialogueOf, placeOf } from './SrParts';

/** Consecutive points with a value, as polyline strings: a missing value breaks the line. */
function runs(pts: readonly ([number, number] | null)[]): string[] {
  const out: string[] = []; let cur: string[] = [];
  for (const p of pts) {
    if (p === null) { if (cur.length > 0) out.push(cur.join(' ')); cur = []; continue; }
    cur.push(`${p[0]},${p[1]}`);
  }
  if (cur.length > 0) out.push(cur.join(' '));
  return out;
}

function ArcChart(): React.ReactElement {
  const { data, scene, go, tab, emotion } = useSr();
  const S = data.scenes; const n = S.length; const film = data.analysis.film;
  const W = 960; const H = 310; const pl = 44; const pr = 44; const pt = 34; const pb = 34;
  const cw = (W - pl - pr) / n;
  const X = (i: number): number => pl + (i + 0.5) * cw;
  const yT = (t: number): number => pt + (1 - t / 10) * (H - pt - pb);
  const yS = (v: number): number => pt + (1 - v / 0.6) * (H - pt - pb);
  const bands: { k: number; a: number; b: number }[] = [];
  S.forEach((s, i) => {
    const k = s.input.pixarStage;
    if (k === null) return;
    const last = bands[bands.length - 1];
    if (last !== undefined && last.k === k && last.b === i) last.b = i + 1; else bands.push({ k, a: i, b: i + 1 });
  });
  const tension = runs(S.map((s, i) => (s.input.tension === null ? null : [X(i), yT(s.input.tension)])));
  const actual = runs(S.map((s, i) => { const v = film.actualSaturation[s.key]; return v === null || v === undefined ? null : [X(i), yS(v)]; }));
  const target = film.targetSaturation === null ? [] : runs(S.map((s, i) => { const v = film.targetSaturation?.[s.key]; return v === undefined ? null : [X(i), yS(v)]; }));
  const idx = (k: string | null): number => (k === null ? -1 : S.findIndex((s) => s.key === k));
  const hi = idx(data.story.hingeKey); const ei = idx(data.story.endingKey);
  /* A scene's label is its printed number, else its slug and page (never a position), so on a spec script a label
     is far wider than its column and every one collided. Labels are printed whole, every `every`-th scene so the
     longest fits (JetBrains Mono at 11px is 6.6 units a character), and always for the chosen scene; each column
     names its scene on hover. */
  const wide = (label: string): number => label.length * 6.6;
  // Half as much again: a label near either edge is anchored inward, so it can reach a whole width toward its neighbour.
  const every = Math.max(1, Math.ceil((Math.max(1, ...S.map((s) => wide(s.label))) * 1.5 + 12) / cw));
  const sel = idx(scene.key);
  const labelled = (i: number): boolean => i === sel || (i % every === 0 && (sel < 0 || Math.abs(i - sel) >= every));
  const anchor = (i: number, label: string): 'start' | 'middle' | 'end' => (X(i) - wide(label) / 2 < 4 ? 'start' : X(i) + wide(label) / 2 > W - 4 ? 'end' : 'middle');
  const shape = data.vocab.shapes.find((x) => x.key === data.story.shape);
  return (
    <svg className="sr-chart" viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }} data-testid="sr-arc">
      {bands.map((b) => (
        <g key={`${b.k}-${b.a}`}>
          <rect x={pl + b.a * cw} y={pt - 20} width={(b.b - b.a) * cw} height={H - pt - pb + 20} fill={b.k % 2 ? SR_COLOUR.white : SR_COLOUR.shade} />
          <text x={pl + ((b.a + b.b) / 2) * cw} y={pt - 8} textAnchor="middle" style={{ fontSize: 10 }}>{(SR_PIXAR[b.k - 1]?.[1] ?? '').toUpperCase()}</text>
        </g>
      ))}
      {[0, 5, 10].map((t) => (
        <g key={t}><line x1={pl} x2={W - pr} y1={yT(t)} y2={yT(t)} stroke={SR_COLOUR.line} /><text x={pl - 8} y={yT(t) + 4} textAnchor="end">{t}</text></g>
      ))}
      {tension.map((p) => <polyline key={`t${p}`} points={p} fill="none" stroke={SR_COLOUR.pri} strokeWidth="2.4" />)}
      {target.map((p) => <polyline key={`g${p}`} points={p} fill="none" stroke={SR_COLOUR.och} strokeWidth="2" strokeDasharray="6 5" />)}
      {actual.map((p) => <polyline key={`a${p}`} points={p} fill="none" stroke={SR_COLOUR.teal} strokeWidth="2.4" />)}
      {S.map((s, i) => {
        const on = scene.key === s.key; const e = emotion(s.input.emotion);
        return (
          <g key={s.key}>
            <rect x={pl + i * cw} y={pt - 20} width={cw} height={H - pt - pb + 20} fill={on ? SR_COLOUR.pri : 'transparent'} opacity={on ? 0.07 : 1}
              style={{ cursor: 'pointer' }} onClick={() => go(tab, s.key)} data-testid="sr-arc-scene" data-scene={s.key}><title>{s.label}</title></rect>
            {s.input.tension === null ? null
              : <circle cx={X(i)} cy={yT(s.input.tension)} r={on ? 7 : 5} fill={e?.colour ?? SR_COLOUR.hollow} stroke={SR_COLOUR.white} strokeWidth="2" style={{ pointerEvents: 'none' }} />}
            {labelled(i) ? <text x={X(i)} y={H - 12} textAnchor={anchor(i, s.label)} style={on ? { fill: SR_COLOUR.pri, fontWeight: 600 } : undefined}>{s.label}</text> : null}
          </g>
        );
      })}
      {hi >= 0 ? <path d={`M${X(hi)} ${pt + 2} l8 -9 l-8 -9 l-8 9z`} fill={SR_COLOUR.och} /> : null}
      {ei >= 0 ? <rect x={X(ei) - 7} y={pt - 16} width="14" height="14" fill={SR_COLOUR.ink} /> : null}
      <text x={W - pr} y="12" textAnchor="end">
        ● tension (0–10) · <tspan fill={SR_COLOUR.teal}>━ actual garment saturation</tspan>
        {shape === undefined ? null : <> · <tspan fill={SR_COLOUR.och}>╍ target for &ldquo;{shape.label}&rdquo;</tspan></>}
      </text>
    </svg>
  );
}

export function Overview(): React.ReactElement {
  const { data, scene, go, saveStory, readOnly } = useSr();
  const S = data.scenes; const A = data.analysis;
  const withTension = S.filter((s) => s.input.tension !== null) as (SrScene & { input: { tension: number } })[];
  const peak = withTension.reduce<(typeof withTension)[number] | null>((a, s) => (a === null || s.input.tension > a.input.tension ? s : a), null);
  const hot = withTension.filter((s) => s.input.tension >= 7).length;
  const heavy = S.filter((s) => dialogueOf(s).level === 'heavy').length;
  const flagged = S.map((s) => ({ s, warn: (A.scenes[s.key]?.checks ?? []).filter((c) => c.status === 'warn') })).filter((x) => x.warn.length > 0);
  const shape = data.vocab.shapes.find((x) => x.key === data.story.shape);
  const arcNeeds = data.story.shape === null ? ['a story shape'] : ['costume colours on the scenes'];
  return (
    <>
      <div className="sr-kpis" data-testid="sr-kpis">
        <div className="sr-kpi"><div className="sr-l">Scenes</div><div className="sr-v" data-testid="sr-kpi-scenes">{S.length}</div><div className="sr-n">{data.characters.length} character{data.characters.length === 1 ? '' : 's'}</div></div>
        <div className="sr-kpi"><div className="sr-l">Peak tension</div><div className="sr-v" data-testid="sr-kpi-peak">{peak === null ? '—' : `${peak.input.tension}/10`}</div>
          <div className="sr-n">{peak === null ? 'tension set on no scene' : `Scene ${peak.label} · set on ${withTension.length} of ${S.length}`}</div></div>
        <div className="sr-kpi"><div className="sr-l">High-stakes scenes</div><div className="sr-v" data-testid="sr-kpi-hot">{withTension.length === 0 ? '—' : hot}</div>
          <div className="sr-n">tension 7 or more{withTension.length === 0 ? '' : `, of ${withTension.length} set`}</div></div>
        <div className="sr-kpi"><div className="sr-l">Dialogue-led</div><div className="sr-v" data-testid="sr-kpi-dialogue">{heavy}</div><div className="sr-n">faces carry the scene</div></div>
        <div className="sr-kpi"><div className="sr-l">Arc match</div><div className="sr-v" data-testid="sr-kpi-arc"><Figure value={A.film.arcMatch} format={(v) => `${Math.round(v)}%`} /></div>
          <div className="sr-n">{A.film.arcMatch === null ? <Needs needs={arcNeeds} /> : `vs "${shape?.label ?? ''}" shape`}</div></div>
        <div className="sr-kpi"><div className="sr-l">Scenes to review</div><div className="sr-v" data-testid="sr-kpi-review" style={{ color: flagged.length > 0 ? 'var(--sr-bad)' : 'var(--sr-ok)' }}>{flagged.length}</div><div className="sr-n">garment rules flagged</div></div>
      </div>
      <div className="sr-card sr-h" style={{ marginBottom: 14 }}>
        <div className="sr-row" style={{ flexWrap: 'wrap' }}>
          <h3>Story arc × garment arc</h3><span className="sr-sp" /><span className="sr-cap">Story shape</span>
          <div className="sr-seg" role="group" aria-label="Story shape">
            {data.vocab.shapes.map((f) => (
              <button key={f.key} type="button" className={data.story.shape === f.key ? 'sr-on' : ''} aria-pressed={data.story.shape === f.key} disabled={readOnly}
                onClick={() => saveStory({ shape: f.key as ShapeKey })} data-testid="sr-shape" data-shape={f.key}>{f.label}</button>
            ))}
          </div>
        </div>
        <div className="sr-sub" style={{ margin: '4px 0 8px' }}>
          {shape === undefined ? 'Choose the story shape to see its target arc. ' : `${shape.description} `}
          Click any scene on the chart. ◆ hinge · ■ ending. Bands are the Pixar beats set on the scenes.
        </div>
        <ArcChart />
      </div>
      <div className="sr-grid sr-g2">
        <div className="sr-card sr-h">
          <h3>Garment-rule score by scene</h3>
          {/* A bar a scene: on a phone more scenes than fit scroll sideways inside the card, rather than off the page. */}
          <div style={{ display: 'flex', gap: 4, marginTop: 12, overflowX: 'auto' }}>
            {S.map((s) => {
              const v = A.scenes[s.key]?.score ?? null;
              const on = scene.key === s.key;
              return (
                <div key={s.key} title={v === null ? `Scene ${s.label}: not scored — no check could run` : `Scene ${s.label}: ${Math.round(v * 100)}%`}
                  style={{ flex: 1, cursor: 'pointer', textAlign: 'center' }} onClick={() => go('overview', s.key)} data-testid="sr-score" data-scene={s.key} data-score={v === null ? '' : String(v)}>
                  {v === null
                    ? <div style={{ height: 10, marginTop: 70, borderRadius: 4, outline: `1px dashed ${SR_COLOUR.dashed}` }} />
                    : <div style={{ height: 30 + v * 50, background: v >= 0.8 ? SR_COLOUR.ok : v >= 0.55 ? SR_COLOUR.och : SR_COLOUR.bad, opacity: on ? 1 : 0.55, borderRadius: 4, marginTop: 80 - (30 + v * 50) }} />}
                  <div className="sr-mono" style={{ fontSize: 10, marginTop: 3, color: 'var(--sr-mut)', minHeight: 12 }}>{barLabel(s)}</div>
                </div>
              );
            })}
          </div>
          <div className="sr-note" style={{ marginTop: 8 }}>Share of the scene&rsquo;s garment checks that pass. A dashed stub: no check could run yet. Click a bar to open the scene.</div>
        </div>
        <div className="sr-card sr-h">
          <h3>Scenes to review</h3>
          <div style={{ marginTop: 8 }} data-testid="sr-review">
            {flagged.slice(0, 6).map((x) => (
              <div key={x.s.key} className="sr-chk sr-hv" role="button" tabIndex={0} style={{ cursor: 'pointer' }} data-testid="sr-review-scene" data-scene={x.s.key}
                onClick={() => go('scene', x.s.key)} onKeyDown={(e) => { if (e.key === 'Enter') go('scene', x.s.key); }}>
                <div className="sr-ic" style={{ background: 'var(--sr-och)' }}>!</div>
                <div><b>Scene {x.s.label}</b> · {placeOf(headingLabel(x.s))}<div className="sr-note">{x.warn.map((c) => c.title).join(' · ')}</div></div>
                <span className="sr-mono" style={{ color: 'var(--sr-pri)' }}>open →</span>
              </div>
            ))}
            {flagged.length === 0 ? <div className="sr-empty">No scene has a garment rule flagged{S.some((s) => (A.scenes[s.key]?.notChecked.length ?? 0) > 0) ? ' — some checks wait for inputs on the Scene analysis tab' : ''}.</div> : null}
          </div>
        </div>
      </div>
    </>
  );
}
