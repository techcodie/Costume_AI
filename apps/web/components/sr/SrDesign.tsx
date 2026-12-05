'use client';

/**
 * THE TEACHER'S DESIGN MAPPING (his 4 December Scene Research, its second module: "Design thinking, idea maps and
 * psychology") — his process loop, seven questions, film anatomy, psychology and match table, drawn with his own
 * markup and classes on the production's own scenes.
 *
 * What a designer writes is stored (0163) and every write takes the API's whole answer back, as the rest of Scene
 * Research does: an answer per scene, an activity ticked, a genre segment rewritten. His framework's words are his
 * (lib/design-mapping-content.ts). The design map, his editor of rays, pictures and notes per character and scene,
 * is not built yet and says so.
 */
import { useEffect, useRef, useState } from 'react';

import {
  DESIGN_COLOUR, DESIGN_GENRES, DESIGN_LOOPS, DESIGN_PSYCHOLOGY, DESIGN_QUESTIONS, DESIGN_RAY_COLOURS, DESIGN_STAGES,
  type DesignSub, type Evidence, type StageKey,
} from '../../lib/design-mapping-content';
import { BEST_NEEDS, bestTestScene, segmentsOf } from '../../lib/design-mapping';
import { barLabel, type SceneKey } from '../../lib/scene-research';
import { SR_REGIONS, type SrTab } from '../../lib/scene-research-content';
import { useSr } from './SrContext';

const stageOf = (k: StageKey) => DESIGN_STAGES.find((s) => s.k === k);

/** Leaves his Design Mapping for a tab of his Scene Research, as his buttons do. */
type Leave = (tab: SrTab, sceneKey?: SceneKey) => void;

function EvidenceChip({ ev }: { ev: Evidence }): React.ReactElement {
  const tone = ev === 'Strong' ? ' sr-ok' : ev === 'Moderate' ? ' sr-och' : ev === 'Debated' ? ' sr-bad' : ' sr-pri';
  return <span className={`sr-chip${tone}`}>{ev}</span>;
}

/**
 * A field that saves when it is left. What was typed shows until the server answers the save — with the same words,
 * or with his back when it was cleared — and stays if the save fails, so nothing typed is lost to a refusal.
 */
function useDraft(stored: string, key: string): [string, (v: string) => void, () => string | null, () => void] {
  const [local, setLocal] = useState<{ key: string; value: string; sentFrom: string | null } | null>(null);
  useEffect(() => {
    setLocal((l) => {
      if (l === null || l.key !== key) return l;
      if (l.value === stored) return null;
      return l.sentFrom !== null && stored !== l.sentFrom ? null : l;
    });
  }, [stored, key]);
  const value = local !== null && local.key === key ? local.value : stored;
  const changed = (): string | null => (local !== null && local.key === key && local.value !== stored ? local.value : null);
  const sent = (): void => { setLocal((l) => (l === null ? l : { ...l, sentFrom: stored })); };
  return [value, (v) => setLocal({ key, value: v, sentFrom: null }), changed, sent];
}

/* ── 01 · design map ─────────────────────────────────────────────────────── */

function DesignMap({ onLeave }: { onLeave: Leave }): React.ReactElement {
  return (
    <div className="sr-card sr-h" data-testid="dm-map">
      <div className="sr-row"><h3>Design map</h3><span className="sr-sp" /><span className="sr-chip sr-och">Coming soon</span></div>
      <p style={{ margin: '8px 0' }}>
        His design map, a map of rays for each character and scene (colour story, silhouette, fabric, planted detail,
        era) with palettes, pictures and notes, is not built yet.
      </p>
      <p className="sr-note" style={{ margin: 0 }}>
        Meanwhile the costume colours, silhouettes and fabrics a scene uses are set on its sheet in Scene Research.
      </p>
      <div className="sr-row" style={{ marginTop: 10 }}>
        <button type="button" className="sr-btn sr-s" onClick={() => onLeave('garment')} data-testid="dm-map-garment">Open Garment strategy</button>
      </div>
    </div>
  );
}

/* ── 02 · process loop ───────────────────────────────────────────────────── */

const P = (i: number): number => 115 + 185 * i;
const Y0 = 200;
/** His loop arcs: path, label x, label y. */
const ARCS: Readonly<Record<string, readonly [string, number, number]>> = {
  'tes>emp': [`M${P(4)} ${Y0} C${P(4)} -40 ${P(0)} -40 ${P(0)} ${Y0}`, P(2), 32],
  'emp>def': [`M${P(0) + 30} ${Y0} Q${(P(0) + P(1)) / 2} ${Y0 - 70} ${P(1) - 30} ${Y0}`, (P(0) + P(1)) / 2, Y0 - 48],
  'tes>ide': [`M${P(4) - 20} ${Y0} Q${(P(2) + P(4)) / 2} ${Y0 - 130} ${P(2) + 10} ${Y0}`, (P(2) + P(4)) / 2 + 10, Y0 - 98],
  'pro>ide': [`M${P(3)} ${Y0 + 70} Q${(P(2) + P(3)) / 2} ${Y0 + 135} ${P(2)} ${Y0 + 70}`, (P(2) + P(3)) / 2, Y0 + 128],
  'tes>def': [`M${P(4)} ${Y0 + 70} C${P(4)} ${Y0 + 215} ${P(1)} ${Y0 + 215} ${P(1)} ${Y0 + 70}`, (P(1) + P(4)) / 2, Y0 + 196],
};

function ProcessLoop({ onSub }: { onSub: (s: DesignSub) => void }): React.ReactElement {
  const { data, readOnly, saveActivity } = useSr();
  const [stage, setStage] = useState(0);
  const st = DESIGN_STAGES[stage] ?? DESIGN_STAGES[0];
  const done = new Set(data.design.process);
  if (st === undefined) return <></>;
  return (
    <>
      <div className="sr-card sr-h" data-testid="dm-process">
        <div className="sr-row"><h3>Design thinking loop · for costume</h3><span className="sr-sp" /><span className="sr-note">Click a stage. Dashed lines are the loops back.</span></div>
        <svg viewBox="0 0 960 440" style={{ width: '100%' }} role="img" aria-label="His design thinking loop: five stages and the loops back">
          <defs><marker id="dm-ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M1 1 L9 5 L1 9" fill="none" stroke={DESIGN_COLOUR.arrow} strokeWidth="1.6" /></marker></defs>
          {DESIGN_LOOPS.map(([label, from, to]) => {
            const a = ARCS[`${from}>${to}`];
            if (a === undefined) return null;
            const hi = from === st.k || to === st.k;
            return (
              <g key={`${from}>${to}`}>
                <path d={a[0]} fill="none" stroke={hi ? DESIGN_COLOUR.pri : DESIGN_COLOUR.loopOff} strokeWidth={hi ? 2.4 : 1.6} strokeDasharray="7 6" markerEnd="url(#dm-ah)" />
                <text x={a[1]} y={a[2]} textAnchor="middle" style={{ font: '500 13px Inter', fill: hi ? DESIGN_COLOUR.pri : DESIGN_COLOUR.loopTextOff }}>{label}</text>
              </g>
            );
          })}
          <line x1="0" y1={Y0 + 35} x2="960" y2={Y0 + 35} stroke={DESIGN_COLOUR.ground} strokeDasharray="5 6" />
          {DESIGN_STAGES.map((s, i) => {
            const n = s.acts.filter((_, j) => done.has(`${s.k}${j}`)).length;
            return (
              <g key={s.k} className="sr-node" onClick={() => setStage(i)} style={{ cursor: 'pointer' }} data-testid="dm-stage" data-stage={s.k} data-done={n}>
                <rect x={P(i) - 70} y={Y0} width="140" height="70" rx="14" fill={s.c} stroke={stage === i ? DESIGN_COLOUR.ink : DESIGN_COLOUR.nodeEdge} strokeWidth={stage === i ? 3.4 : 2} />
                <text x={P(i)} y={Y0 + 34} textAnchor="middle" style={{ font: '600 18px Inter', fill: DESIGN_COLOUR.ink }}>{s.n}</text>
                <text x={P(i)} y={Y0 + 54} textAnchor="middle" style={{ font: "500 12px 'JetBrains Mono'", fill: DESIGN_COLOUR.count }}>{n}/{s.acts.length}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="sr-grid sr-g2" style={{ marginTop: 14 }}>
        <div className="sr-card" data-testid="dm-stage-card" data-stage={st.k}>
          <div className="sr-row"><h3>{st.n}</h3><span className="sr-chip sr-och">stage {stage + 1} of 5</span></div>
          <p style={{ font: '500 15px Inter', margin: '8px 0' }}>{st.d}</p>
          <p style={{ fontSize: 13.5, margin: 0 }}><b>In costume.</b> {st.cos}</p>
          <div className="sr-cap" style={{ margin: '12px 0 4px' }}>Checklist</div>
          {st.acts.map((a, j) => {
            const k = `${st.k}${j}`;
            const on = done.has(k);
            return (
              <button key={k} type="button" className="sr-chk sr-hv" disabled={readOnly} onClick={() => saveActivity(k, !on)}
                aria-pressed={on} data-testid="dm-activity" data-activity={k}
                style={{ cursor: readOnly ? 'default' : 'pointer', width: '100%', textAlign: 'left', background: 'none', border: 0, font: 'inherit', color: 'inherit' }}>
                <div className="sr-ic" style={{ background: on ? 'var(--sr-ok)' : DESIGN_COLOUR.tickOff }}>{on ? '✓' : ''}</div><div>{a}</div><span />
              </button>
            );
          })}
        </div>
        <div className="sr-card">
          <h3>Loops that touch this stage</h3>
          <div style={{ marginTop: 8 }}>
            {DESIGN_LOOPS.filter(([, a, b]) => a === st.k || b === st.k).map(([label, a, b]) => (
              <div key={label} className="sr-chk"><div className="sr-ic" style={{ background: 'var(--sr-pri)' }}>↺</div>
                <div><b>{label}</b><div className="sr-note">{stageOf(a)?.n} → {stageOf(b)?.n}</div></div><span /></div>
            ))}
          </div>
          <div className="sr-note" style={{ marginTop: 8 }}>Design thinking is not a straight line. Every test is a chance to go back and learn something new about the people you are designing for.</div>
          <div className="sr-row" style={{ marginTop: 10 }}>
            <button type="button" className="sr-btn sr-s" onClick={() => onSub('map')}>Go to the design map</button>
            <button type="button" className="sr-btn sr-s" onClick={() => onSub('questions')}>Go to the seven questions</button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ── 03 · seven questions ────────────────────────────────────────────────── */

function Answer({ sceneKey, q, i, stored, placeholder }: { sceneKey: string; q: string; i: number; stored: string; placeholder: string }): React.ReactElement {
  const { readOnly, saveAnswer } = useSr();
  const [value, setValue, changed, sent] = useDraft(stored, `${sceneKey}:${q}`);
  return (
    <textarea className="sr-in" rows={2} placeholder={placeholder} value={value} disabled={readOnly}
      aria-label={`Answer ${i + 1}`} data-testid="dm-answer" data-question={q}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => { const v = changed(); if (v !== null) { saveAnswer(sceneKey, q, v.trim() === '' ? null : v); sent(); } }} />
  );
}

function SevenQuestions(): React.ReactElement {
  const { data, scene, go, tab, readOnly, draftAnswers } = useSr();
  const answers = data.design.answers;
  const got = (key: string): number => DESIGN_QUESTIONS.filter(([k]) => (answers[key]?.[k] ?? '').trim() !== '').length;
  const n = got(scene.key);
  return (
    <div data-testid="dm-questions">
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Seven questions before you design · {scene.label}</h3>
          <div className="sr-sub">Answers are kept per scene. Change the scene in the left rail.</div></div>
        <span className="sr-sp" />
        <span className={`sr-chip ${n === 7 ? 'sr-ok' : 'sr-och'}`} data-testid="dm-answered">{n}/7 answered</span>
        <button type="button" className="sr-btn sr-s" disabled={readOnly} onClick={() => draftAnswers(scene.key)} data-testid="dm-draft">Draft empty answers from the scene</button>
      </div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }} data-testid="dm-question-strip">
        {data.scenes.map((s) => {
          const g = got(s.key);
          return (
            <button key={s.key} type="button" onClick={() => go(tab, s.key)} title={`${s.label}: ${g} of 7 answered`}
              style={{ flex: 1, cursor: 'pointer', textAlign: 'center', background: 'none', border: 0, padding: 0, minWidth: 0 }}
              data-testid="dm-question-scene" data-scene={s.key} data-answered={g}>
              <div style={{ height: 8, borderRadius: 4, background: g === 7 ? DESIGN_COLOUR.answered : g > 0 ? DESIGN_COLOUR.started : DESIGN_COLOUR.none, opacity: s.key === scene.key ? 1 : 0.6 }} />
              <div className="sr-mono" style={{ fontSize: 10, color: 'var(--sr-mut)', minHeight: 12 }}>{barLabel(s)}</div>
            </button>
          );
        })}
      </div>
      <div className="sr-qhead"><span /><span>Question</span><span>What it means for the costume</span><span>Your answer for this scene</span></div>
      {DESIGN_QUESTIONS.map(([k, name, motto, ask, means, example], i) => {
        const stored = answers[scene.key]?.[k] ?? '';
        const answered = stored.trim() !== '';
        return (
          <div key={k} className={`sr-qrow${answered ? ' sr-done' : ''}`} style={{ '--sr-qc': DESIGN_RAY_COLOURS[i] } as React.CSSProperties}>
            <div className="sr-qn">{answered ? '✓' : i + 1}</div>
            <div className="sr-qh"><b>{name}</b><span>{motto}</span></div>
            <div className="sr-qm"><div className="sr-qa">{ask}</div><div className="sr-note">{means}</div></div>
            <Answer sceneKey={scene.key} q={k} i={i} stored={stored} placeholder={example} />
          </div>
        );
      })}
    </div>
  );
}

/* ── 04 · film anatomy ───────────────────────────────────────────────────── */

function SegmentField({ genre, segment, field, stored, label, rows }: {
  genre: string; segment: number; field: 'name' | 'note'; stored: string; label: string; rows?: number;
}): React.ReactElement {
  const { readOnly, saveSegment } = useSr();
  const [value, setValue, changed, sent] = useDraft(stored, `${genre}:${segment}:${field}`);
  const save = (): void => { const v = changed(); if (v !== null) { saveSegment(genre, segment, { [field]: v.trim() === '' ? null : v }); sent(); } };
  return (
    <div className="sr-fld"><label>{label}</label>
      {rows === undefined
        ? <input className="sr-in" value={value} disabled={readOnly} onChange={(e) => setValue(e.target.value)} onBlur={save} data-testid={`dm-segment-${field}`} />
        : <textarea className="sr-in" rows={rows} value={value} disabled={readOnly} onChange={(e) => setValue(e.target.value)} onBlur={save} data-testid={`dm-segment-${field}`} />}
    </div>
  );
}

/** His colour field: a picker sends a value at every step of a drag, so the last one is saved once it stops. */
function SegmentColour({ genre, segment, stored }: { genre: string; segment: number; stored: string }): React.ReactElement {
  const { readOnly, saveSegment } = useSr();
  const [value, setValue, , sent] = useDraft(stored, `${genre}:${segment}:colour`);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);
  return (
    <div className="sr-fld"><label>Colour</label>
      <input type="color" className="sr-in" style={{ padding: 2, height: 34 }} value={value} disabled={readOnly} data-testid="dm-segment-colour"
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          if (timer.current !== null) clearTimeout(timer.current);
          timer.current = setTimeout(() => { saveSegment(genre, segment, { colour: v }); sent(); }, 400);
        }} />
    </div>
  );
}

function FilmAnatomy(): React.ReactElement {
  const { data, scene, go, tab, readOnly, saveSegment, costumeIn } = useSr();
  const [gen, setGen] = useState(0);
  const [seg, setSeg] = useState(0);
  const g = DESIGN_GENRES[gen] ?? DESIGN_GENRES[0];
  if (g === undefined) return <></>;
  const segs = segmentsOf(g, data.design.anatomy);
  const cur = Math.min(seg, segs.length - 1);
  const sg = segs[cur];
  const tot = segs.reduce((n, s) => n + s.w, 0);
  if (sg === undefined) return <></>;
  return (
    <div data-testid="dm-anatomy" data-genre={g.n}>
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Costume anatomy of a film</h3>
          <div className="sr-sub">Each genre has a rhythm. Pick one, click a segment, and edit the costume note to match your film.</div></div>
        <span className="sr-sp" />
        <div className="sr-seg" style={{ flexWrap: 'wrap' }} role="group" aria-label="Genre">
          {DESIGN_GENRES.map((x, i) => (
            <button key={x.n} type="button" className={gen === i ? 'sr-on' : ''} aria-pressed={gen === i}
              onClick={() => { setGen(i); setSeg(0); }} data-testid="dm-genre" data-genre={x.n}>{x.n}</button>
          ))}
        </div>
      </div>
      <div className="sr-card sr-h">
        <div className="sr-row"><h3>{g.n}</h3><span className="sr-sp" /><span className="sr-mono">0:00 → {g.m}m</span></div>
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', border: `2px solid ${DESIGN_COLOUR.ink}`, borderRadius: 6, overflow: 'hidden' }}>
            {segs.map((s, i) => (
              <button key={i} type="button" aria-label={s.n} onClick={() => setSeg(i)} data-testid="dm-segment" data-segment={i}
                style={{ flex: s.w, height: 40, backgroundColor: s.c, backgroundImage: DESIGN_COLOUR.holes, backgroundSize: '14px 14px', backgroundPosition: '4px 3px', backgroundRepeat: 'repeat-x',
                  cursor: 'pointer', border: 0, padding: 0, outline: i === cur ? `3px solid ${DESIGN_COLOUR.ink}` : 'none', outlineOffset: -3 }} />
            ))}
          </div>
          <div style={{ display: 'flex' }}>
            {segs.map((s, i) => (
              <button key={i} type="button" onClick={() => setSeg(i)}
                style={{ flex: s.w, textAlign: 'center', cursor: 'pointer', padding: '4px 2px', fontSize: 12, lineHeight: 1.25, background: 'none', border: 0, minWidth: 0,
                  fontWeight: i === cur ? 700 : 400, color: i === cur ? 'var(--sr-pri)' : 'inherit' }}>
                <div style={{ fontSize: 16 }}>↑</div>{s.n}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="sr-grid sr-g2" style={{ marginTop: 14 }}>
        <div className="sr-card" data-testid="dm-segment-card" data-segment={cur}>
          <div className="sr-row"><h3>{sg.n}</h3><span className="sr-chip">{Math.round((sg.w / tot) * 100)}% · about {Math.round((sg.w / tot) * g.m)} min</span></div>
          <SegmentField genre={g.n} segment={cur} field="name" stored={sg.n} label="Segment name" />
          <SegmentField genre={g.n} segment={cur} field="note" stored={sg.note} label="Costume note" rows={3} />
          <div className="sr-grid sr-g2">
            <div className="sr-fld"><label>Share of film (relative)</label>
              <select className="sr-in" value={sg.w} disabled={readOnly} onChange={(e) => saveSegment(g.n, cur, { weight: Number(e.target.value) })} data-testid="dm-segment-weight">
                {Array.from({ length: 40 }, (_, i) => i + 2).map((w) => <option key={w} value={w}>{w}</option>)}
              </select></div>
            <SegmentColour genre={g.n} segment={cur} stored={sg.c} />
          </div>
        </div>
        <div className="sr-card sr-h">
          <h3>Your film, scene by scene</h3>
          <div className="sr-sub" style={{ margin: '2px 0 8px' }}>Focal garment colour per scene. ◆ hinge, ■ ending, stripe = accent.</div>
          <div style={{ display: 'flex', gap: 3 }} data-testid="dm-film-strip">
            {data.scenes.map((s) => {
              const focal = s.input.focalCharacterId;
              const c = focal === null ? undefined : costumeIn(s, focal);
              const col = c?.attrs.colour ?? null;
              const acc = c?.attrs.accent ?? null;
              return (
                <button key={s.key} type="button" onClick={() => go(tab, s.key)} title={col === null ? `${s.label}: no focal garment colour set` : s.label}
                  style={{ flex: 1, cursor: 'pointer', textAlign: 'center', background: 'none', border: 0, padding: 0, minWidth: 0 }} data-testid="dm-film-scene" data-scene={s.key}>
                  <div style={{ height: 16, fontSize: 11, color: 'var(--sr-och)' }}>{s.key === data.story.hingeKey ? '◆' : s.key === data.story.endingKey ? '■' : ''}</div>
                  <div style={{ height: 40, background: col ?? DESIGN_COLOUR.unset, boxShadow: acc === null ? undefined : `inset 0 -8px 0 ${acc}`, opacity: s.key === scene.key ? 1 : 0.7,
                    outline: s.key === scene.key ? `3px solid ${DESIGN_COLOUR.ink}` : 'none', outlineOffset: -3 }} />
                  <div className="sr-mono" style={{ fontSize: 10, color: 'var(--sr-mut)', minHeight: 12 }}>{barLabel(s)}</div>
                </button>
              );
            })}
          </div>
          <div className="sr-note" style={{ marginTop: 8 }}>Compare this strip with the genre rhythm above. Where does your film change look, and does the genre expect it there?</div>
        </div>
      </div>
    </div>
  );
}

/* ── 05 · psychology ─────────────────────────────────────────────────────── */

function Psychology({ reading, onRead, onLeave }: { reading: string; onRead: (id: string) => void; onLeave: Leave }): React.ReactElement {
  const { setRegion } = useSr();
  const [filter, setFilter] = useState('All');
  const P0 = DESIGN_PSYCHOLOGY.find((x) => x.id === reading) ?? DESIGN_PSYCHOLOGY[0];
  const list = DESIGN_PSYCHOLOGY.filter((x) => filter === 'All' || stageOf(x.st)?.n === filter);
  if (P0 === undefined) return <></>;
  return (
    <div data-testid="dm-psych">
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Design psychology · read and apply</h3>
          <div className="sr-sub">Filter by design-thinking stage. Evidence tags show how well established each idea is.</div></div>
        <span className="sr-sp" />
        <div className="sr-seg" style={{ flexWrap: 'wrap' }} role="group" aria-label="Stage">
          {['All', ...DESIGN_STAGES.map((s) => s.n)].map((f) => (
            <button key={f} type="button" className={filter === f ? 'sr-on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)} data-testid="dm-psych-filter">{f}</button>
          ))}
        </div>
      </div>
      <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,.9fr) minmax(0,1.3fr)', gap: 16 }}>
        <div>
          {list.length === 0 ? <div className="sr-empty">Nothing at this stage yet.</div> : list.map((x) => (
            <button key={x.id} type="button" className="sr-chk sr-hv" onClick={() => onRead(x.id)} data-testid="dm-principle" data-principle={x.id}
              style={{ cursor: 'pointer', gridTemplateColumns: '1fr auto', width: '100%', textAlign: 'left', border: 0, font: 'inherit', color: 'inherit',
                ...(x.id === P0.id ? { background: 'var(--sr-hov)', boxShadow: 'inset 3px 0 0 var(--sr-pri)' } : { background: 'none' }) }}>
              <div><b>{x.n}</b><div className="sr-note">{x.t}</div></div><EvidenceChip ev={x.ev} />
            </button>
          ))}
        </div>
        <div className="sr-card" data-testid="dm-reading" data-principle={P0.id}>
          <div className="sr-row"><h3>{P0.n}</h3><span className="sr-sp" /><EvidenceChip ev={P0.ev} /></div>
          <p style={{ font: '500 16px Inter', margin: '8px 0' }}>{P0.t}</p>
          {P0.p.map((t) => <p key={t} style={{ fontSize: 14, lineHeight: 1.6, margin: '8px 0' }}>{t}</p>)}
          <div className="sr-chk" style={{ background: 'var(--sr-shade)', marginTop: 6 }}><div className="sr-ic" style={{ background: 'var(--sr-och)' }}>✎</div>
            <div><b>For the costume</b><div className="sr-note">{P0.cos}</div></div><span /></div>
          <div className="sr-row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <span className="sr-chip sr-pri">Stage: {stageOf(P0.st)?.n}</span>
            <span className="sr-chip">Brain: {SR_REGIONS[P0.reg].name}</span>
            <button type="button" className="sr-btn sr-s" onClick={() => { setRegion(P0.reg); onLeave('brain'); }} data-testid="dm-open-region">Open brain region</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 06 · match table ────────────────────────────────────────────────────── */

function MatchTable({ onRead, onLeave }: { onRead: (id: string) => void; onLeave: Leave }): React.ReactElement {
  const { data, setRegion } = useSr();
  return (
    <div data-testid="dm-match">
      <div className="sr-row" style={{ marginBottom: 10 }}>
        <div><h3 className="sr-dup" style={{ margin: 0 }}>Match table</h3>
          <div className="sr-sub">Each principle matched to a design-thinking stage, a brain system, a costume action, and the scene in this film where it matters most.</div></div>
      </div>
      <div className="sr-card" style={{ overflowX: 'auto' }}>
        <table className="sr-tbl">
          <thead><tr><th>Principle</th><th>Stage</th><th>Brain system</th><th>Costume action</th><th>Best test scene</th><th>Evidence</th></tr></thead>
          <tbody>
            {DESIGN_PSYCHOLOGY.map((p) => {
              const st = stageOf(p.st);
              const best = bestTestScene(p.id, data);
              return (
                <tr key={p.id} data-testid="dm-match-row" data-principle={p.id}>
                  <td><button type="button" className="sr-hv" onClick={() => onRead(p.id)} data-testid="dm-match-principle" style={{ cursor: 'pointer', color: 'var(--sr-pri)', fontWeight: 700, background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left' }}>{p.n}</button></td>
                  <td><span className="sr-chip" style={{ background: st?.c }}>{st?.n}</span></td>
                  <td><button type="button" className="sr-chip sr-pri" onClick={() => { setRegion(p.reg); onLeave('brain'); }} style={{ cursor: 'pointer', border: 0 }}>{SR_REGIONS[p.reg].name.split(' (')[0]}</button></td>
                  <td className="sr-note">{p.cos}</td>
                  <td>{best === null
                    ? <span className="sr-note" title={`Needs ${BEST_NEEDS[p.id] ?? 'more set on the scenes'}`} data-testid="dm-best" data-scene="">— needs {BEST_NEEDS[p.id] ?? 'more set on the scenes'}</span>
                    : <button type="button" className="sr-chip sr-och" onClick={() => onLeave('scene', best.key)} style={{ cursor: 'pointer', border: 0 }} data-testid="dm-best" data-scene={best.key}>{best.label}</button>}</td>
                  <td><EvidenceChip ev={p.ev} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="sr-note" style={{ marginTop: 8 }}>The test scene is chosen by a simple rule per principle, for example the scene with the most people for grouping or the lowest contrast for figure and ground. It is a place to start looking.</div>
    </div>
  );
}

/* ── the module ──────────────────────────────────────────────────────────── */

export function DesignModule({ sub, onSub, onLeave }: { sub: DesignSub; onSub: (s: DesignSub) => void; onLeave: Leave }): React.ReactElement {
  const [reading, setReading] = useState(DESIGN_PSYCHOLOGY[0]?.id ?? '');
  const read = (id: string): void => { setReading(id); onSub('psych'); };
  return (
    <div data-testid="dm-module" data-sub={sub}>
      <div className="sr-note sr-dtnote" style={{ marginBottom: 12 }}>Design mapping is its own framework, separate from the scene analysis. Scene-specific parts use the scene chosen on the left.</div>
      {sub === 'map' ? <DesignMap onLeave={onLeave} />
        : sub === 'process' ? <ProcessLoop onSub={onSub} />
          : sub === 'questions' ? <SevenQuestions />
            : sub === 'anatomy' ? <FilmAnatomy />
              : sub === 'psych' ? <Psychology reading={reading} onRead={read} onLeave={onLeave} />
                : <MatchTable onRead={read} onLeave={onLeave} />}
    </div>
  );
}
