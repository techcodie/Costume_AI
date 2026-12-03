'use client';

/**
 * His Library: the psychology laws (and in how many of this film's scenes each was checked), the intent ×
 * lever matrix (and which of this film's scenes have each intent), colour meaning with the culture layer,
 * and his story formats by shape — "Compare in Overview" sets the film's story shape.
 *
 * His tab said "50 story formats"; his list holds a different number, and the label counts the list.
 */
import { useState } from 'react';

import type { IntentKey, RegionKey, ShapeKey } from '../../lib/scene-research';
import {
  SR_COLOUR, SR_COLOUR_MEANING, SR_FORMATS, SR_FORMAT_STRATEGY, SR_LAWS, SR_LEVERS, SR_MATRIX, SR_REGIONS, SR_SHAPE_CURVE,
} from '../../lib/scene-research-content';
import { evidenceChip } from './SrBrain';
import { useSr } from './SrContext';

type Lib = 'laws' | 'matrix' | 'colour' | 'formats';
const FORMATS = (Object.entries(SR_FORMATS) as [ShapeKey, readonly string[]][]).flatMap(([f, list]) => list.map((n) => ({ n, f })));

export function Library(): React.ReactElement {
  const { data, go, setRegion, saveStory, readOnly } = useSr();
  const [lib, setLib] = useState<Lib>('laws');
  const [lawId, setLawId] = useState(SR_LAWS[0]?.id ?? 'hick');
  const [cell, setCell] = useState<{ intent: IntentKey; lever: number }>({ intent: 'reveal', lever: 0 });
  const [fam, setFam] = useState<ShapeKey | 'all'>('all');
  const [q, setQ] = useState('');
  const [fmt, setFmt] = useState<string | null>(null);
  const S = data.scenes; const A = data.analysis.scenes;
  const tabs: readonly [Lib, string][] = [['laws', 'Psychology laws'], ['matrix', 'Intent × lever'], ['colour', 'Colour meaning'], ['formats', `${FORMATS.length} story formats`]];
  let body: React.ReactElement;
  if (lib === 'laws') {
    const L = SR_LAWS.find((x) => x.id === lawId) ?? SR_LAWS[0];
    const checked = L === undefined ? 0 : S.filter((s) => (A[s.key]?.checks ?? []).some((c) => c.law === L.id)).length;
    body = (
      <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,.9fr) minmax(0,1.2fr)', gap: 16 }}>
        <div>
          {SR_LAWS.map((x) => (
            <div key={x.id} className="sr-chk sr-hv" role="button" tabIndex={0} style={{ cursor: 'pointer', gridTemplateColumns: '1fr auto', ...(x.id === L?.id ? { background: 'var(--sr-hov)', boxShadow: 'inset 3px 0 0 var(--sr-pri)' } : {}) }}
              onClick={() => setLawId(x.id)} onKeyDown={(e) => { if (e.key === 'Enter') setLawId(x.id); }} data-testid="sr-law" data-law={x.id}>
              <div><b>{x.name}</b><div className="sr-note">{x.line}</div></div><span className={`sr-chip ${evidenceChip(x.evidence)}`}>{x.evidence}</span>
            </div>
          ))}
        </div>
        {L === undefined ? <div /> : (
          <div className="sr-card" data-testid="sr-law-detail" data-law={L.id}>
            <div className="sr-row"><h3>{L.name}</h3><span className="sr-sp" /><span className={`sr-chip ${evidenceChip(L.evidence)}`}>{L.evidence}</span></div>
            <p style={{ font: '500 16px Inter', margin: '8px 0' }}>{L.line}</p>
            <p style={{ fontSize: 13.5 }}>{L.body}</p>
            <div className="sr-grid sr-g2" style={{ margin: '10px 0' }}>
              <div className="sr-chk"><div className="sr-ic" style={{ background: 'var(--sr-ok)' }}>✓</div><div><b>Do</b><div className="sr-note">{L.doIt}</div></div><span /></div>
              <div className="sr-chk"><div className="sr-ic" style={{ background: 'var(--sr-bad)' }}>✕</div><div><b>Avoid</b><div className="sr-note">{L.avoid}</div></div><span /></div>
            </div>
            <div className="sr-row" style={{ flexWrap: 'wrap' }}>
              <span className="sr-chip sr-pri">Brain: {SR_REGIONS[L.region].name}</span>
              <span className="sr-chip" data-testid="sr-law-checked">Checked in {checked} of {S.length} scenes</span>
              <button type="button" className="sr-btn sr-s" onClick={() => { setRegion(L.region); go('brain'); }} data-testid="sr-law-brain">Open in brain map</button>
            </div>
          </div>
        )}
      </div>
    );
  } else if (lib === 'matrix') {
    const advice = SR_MATRIX[cell.intent][cell.lever] ?? '';
    const lever = SR_LEVERS[cell.lever];
    const label = data.vocab.intents.find((x) => x.key === cell.intent)?.label ?? cell.intent;
    const scenes = S.filter((s) => s.input.intent === cell.intent);
    body = (
      <div className="sr-card">
        <table className="sr-tbl" data-testid="sr-matrix">
          <thead><tr><th>Scene intent</th>{SR_LEVERS.map((x) => <th key={x.lever}>{x.lever}</th>)}</tr></thead>
          <tbody>
            {data.vocab.intents.map((it) => (
              <tr key={it.key}><td><b>{it.label}</b></td>
                {SR_LEVERS.map((x, i) => (
                  <td key={x.lever} className={`sr-cell${cell.intent === it.key && cell.lever === i ? ' sr-on' : ''}`} role="button" tabIndex={0} style={{ cursor: 'pointer' }}
                    onClick={() => setCell({ intent: it.key, lever: i })} onKeyDown={(e) => { if (e.key === 'Enter') setCell({ intent: it.key, lever: i }); }}>{SR_MATRIX[it.key][i]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="sr-card" style={{ marginTop: 12, background: 'var(--sr-shade)' }}>
          <div className="sr-cap">{label} × {lever?.lever ?? ''}</div>
          <p style={{ font: '500 16px Inter', margin: '6px 0' }}>{advice}</p>
          <div className="sr-note">Scenes in this film with this intent: {scenes.length === 0 ? 'none set'
            : scenes.map((s) => <span key={s.key} className="sr-chip sr-pri" role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => go('scene', s.key)}>{s.label}</span>)}
            . The lever is aimed at {lever === undefined ? '' : SR_REGIONS[lever.region as RegionKey].name}.</div>
        </div>
      </div>
    );
  } else if (lib === 'colour') {
    body = (
      <div className="sr-card">
        <div className="sr-row"><h3>Colour meaning</h3><span className="sr-sp" />
          <div className="sr-seg" role="group" aria-label="Culture">
            {([['global', 'Global'], ['india', 'India']] as const).map(([k, l]) => (
              <button key={k} type="button" className={data.story.culture === k ? 'sr-on' : ''} aria-pressed={data.story.culture === k} disabled={readOnly} onClick={() => saveStory({ culture: k })}>{l}</button>
            ))}
          </div>
        </div>
        <div className="sr-note" style={{ margin: '6px 0 10px' }}>Specific colour effects on the brain are weak and cultural. Treat these as conventions to design with, not facts about perception.</div>
        <table className="sr-tbl">
          <thead><tr><th>Colour</th><th>Common Western read</th><th>In India</th><th>Designer&rsquo;s note</th></tr></thead>
          <tbody>{SR_COLOUR_MEANING.map((r) => (
            <tr key={r[0]}><td><b>{r[0]}</b></td><td style={data.story.culture === 'global' ? undefined : { opacity: 0.45 }}>{r[1]}</td>
              <td style={data.story.culture === 'india' ? undefined : { opacity: 0.45 }}>{r[2]}</td><td className="sr-note">{r[3]}</td></tr>
          ))}</tbody>
        </table>
      </div>
    );
  } else {
    const list = FORMATS.filter((x) => (fam === 'all' || x.f === fam) && (q === '' || x.n.toLowerCase().includes(q.toLowerCase())));
    const sel = (fmt === null ? undefined : FORMATS.find((x) => x.n === fmt)) ?? list[0];
    const famLabel = (k: ShapeKey): string => data.vocab.shapes.find((s) => s.key === k)?.label ?? k;
    body = (
      <>
        <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          <div className="sr-seg" role="group" aria-label="Story shape" style={{ flexWrap: 'wrap' }}>
            <button type="button" className={fam === 'all' ? 'sr-on' : ''} onClick={() => { setFam('all'); setFmt(null); }}>All ({FORMATS.length})</button>
            {data.vocab.shapes.map((s) => <button key={s.key} type="button" className={fam === s.key ? 'sr-on' : ''} onClick={() => { setFam(s.key); setFmt(null); }}>{s.label}</button>)}
          </div>
          <span className="sr-sp" />
          <input className="sr-in" style={{ width: 200 }} placeholder="Search formats" aria-label="Search formats" value={q} onChange={(e) => setQ(e.target.value)} data-testid="sr-format-search" />
        </div>
        <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr)', gap: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignContent: 'start' }}>
            {list.map((x) => <button key={x.n} type="button" className={`sr-chip sr-chipb${sel?.n === x.n ? ' sr-on' : ''}`} onClick={() => setFmt(x.n)} data-testid="sr-format">{x.n}</button>)}
            {list.length === 0 ? <div className="sr-empty">No match.</div> : null}
          </div>
          {sel === undefined ? <div /> : (
            <div className="sr-card" data-testid="sr-format-detail">
              <div className="sr-row"><h3>{sel.n}</h3><span className="sr-sp" /><span className="sr-chip sr-och">{famLabel(sel.f)}</span></div>
              <p style={{ fontSize: 13.5, margin: '8px 0' }}>{SR_FORMAT_STRATEGY[sel.f]}</p>
              <svg viewBox="0 0 300 70" style={{ width: '100%' }}>
                <polyline fill="none" stroke={SR_COLOUR.och} strokeWidth="2.4" points={Array.from({ length: 30 }, (_, i) => `${i * 10 + 5},${64 - SR_SHAPE_CURVE[sel.f](i / 29) * 56}`).join(' ')} />
              </svg>
              <div className="sr-note">The shape&rsquo;s typical colour-intensity arc — a drawing of the family, not a figure about this film.</div>
              <button type="button" className="sr-btn sr-p sr-s" style={{ marginTop: 8 }} disabled={readOnly}
                onClick={() => { saveStory({ shape: sel.f }); go('overview'); }} data-testid="sr-format-compare">Compare in Overview</button>
            </div>
          )}
        </div>
      </>
    );
  }
  return (
    <>
      <div className="sr-row" style={{ marginBottom: 12 }}>
        <div className="sr-seg" role="group" aria-label="Library">
          {tabs.map(([k, l]) => <button key={k} type="button" className={lib === k ? 'sr-on' : ''} aria-pressed={lib === k} onClick={() => setLib(k)} data-testid={`sr-lib-${k}`}>{l}</button>)}
        </div>
      </div>
      {body}
    </>
  );
}
