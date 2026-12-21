'use client';

/**
 * His Concept map: the scene at the centre, what decides the garment (intent, story beat, dialogue),
 * what decides what colour can do (location, light), the focal character and the garment they wear, and
 * the brain where the viewer receives it — each node's words from this scene, "not set" where nothing is.
 */
import { useState } from 'react';

import { SR_COLOUR, SR_PIXAR, SR_REGIONS, SR_REGION_ORDER, SR_SILHOUETTE_READ, luminance } from '../../lib/scene-research-content';
import { scriptTimeWords, shownHeading, shownTime, withCorrectedText } from '../../lib/heading-correction';
import { useSr } from './SrContext';
import { dialogueOf, dialogueWords } from './SrParts';

type NodeKey = 'scene' | 'intent' | 'beat' | 'dlg' | 'loc' | 'light' | 'chr' | 'gar' | 'col' | 'sil' | 'brain';
interface MapNode { x: number; y: number; r: number; t: string; c: string; d: string }

export function ConceptMap(): React.ReactElement {
  const { scene, analysis, character, costumeIn, intent } = useSr();
  const [node, setNode] = useState<NodeKey>('scene');
  const focal = scene.input.focalCharacterId;
  const ch = character(focal);
  const costume = focal === null ? undefined : costumeIn(scene, focal);
  const at = costume?.attrs;
  const dl = dialogueOf(scene);
  const beat = scene.input.pixarStage === null ? undefined : SR_PIXAR[scene.input.pixarStage - 1];
  const top = SR_REGION_ORDER.filter((r) => (analysis?.brain[r] ?? null) !== null).sort((a, b) => (analysis?.brain[b] ?? 0) - (analysis?.brain[a] ?? 0)).slice(0, 3);
  const colour = at?.colour ?? null;
  // Plain text, so a corrected heading or time carries its mark in words (`withCorrectedText`).
  const heading = withCorrectedText(shownHeading(scene));
  const time = withCorrectedText({ ...shownTime(scene), script: scriptTimeWords(scene) });
  const N: Record<NodeKey, MapNode> = {
    scene: { x: 480, y: 210, r: 46, t: `SCENE ${scene.label}`, c: SR_COLOUR.ink, d: `${heading}. ${scene.input.drama ?? 'What happens: not set.'}` },
    intent: { x: 480, y: 60, r: 34, t: 'Intent', c: SR_COLOUR.pri, d: scene.input.intent === null ? 'Scene intent: not set.' : `${intent(scene.input.intent) ?? ''}: ${scene.input.takeaway ?? 'the takeaway is not set.'}` },
    beat: { x: 300, y: 80, r: 30, t: 'Story beat', c: SR_COLOUR.och, d: beat === undefined ? 'Pixar beat: not set.' : `Pixar stage ${scene.input.pixarStage ?? ''} · ${beat[0]}. ${beat[3]}` },
    dlg: { x: 660, y: 80, r: 30, t: 'Dialogue', c: SR_COLOUR.heatMid, d: dl.level === null ? `${dialogueWords(dl)}.` : `${dialogueWords(dl)}, so ${dl.level === 'heavy' || dl.level === 'medium' ? 'faces carry the scene and the collar must stay quiet' : 'the whole frame carries meaning'}.` },
    loc: { x: 140, y: 210, r: 32, t: 'Location', c: SR_COLOUR.heatLow, d: `${heading}${time === '' ? '' : ` · ${time}`}${scene.input.light === null ? '' : ` · ${scene.input.light}`}. Set colour decides how much contrast the garment needs${scene.input.setColour === null ? ' — not set yet' : ''}.` },
    light: { x: 200, y: 340, r: 28, t: 'Light', c: SR_COLOUR.och, d: scene.input.light === null ? 'Light: not set.' : `${scene.input.light}. In low light separate by value, not hue.` },
    chr: { x: 340, y: 350, r: 32, t: 'Character', c: SR_COLOUR.teal, d: ch === undefined ? `Focal character: not set. ${scene.characters.length} on screen.` : `${ch.name} (focal), skin tone ${ch.skinTone === null ? 'not set' : `${ch.skinTone} of 6`}. ${scene.characters.length} on screen.` },
    gar: { x: 620, y: 350, r: 36, t: 'Garment', c: SR_COLOUR.bad, d: costume === undefined ? (ch === undefined ? 'Set the focal character to see their garment.' : `No costume made for ${ch.name} in this scene yet.`) : `${costume.name}${at?.silhouette ? `; ${at.silhouette}` : ''}${at?.fabric ? `, ${at.fabric}` : ''}.` },
    col: { x: 820, y: 290, r: 28, t: 'Colour', c: colour ?? SR_COLOUR.hollow, d: analysis?.focalContrastToSet === null || analysis?.focalContrastToSet === undefined ? 'Contrast against the set: needs the garment colour and the set colour.' : `Contrast ${analysis.focalContrastToSet.toFixed(1)}:1 vs set${analysis.hues === null ? '' : `; ${analysis.hues} distinct hue${analysis.hues === 1 ? '' : 's'}`}${analysis.saturation === null ? '' : `; saturation ${Math.round(analysis.saturation * 100)}%`}.` },
    sil: { x: 850, y: 150, r: 28, t: 'Silhouette', c: SR_COLOUR.pri, d: at?.silhouette ? `${at.silhouette} reads as ${SR_SILHOUETTE_READ[at.silhouette] ?? ''}.` : 'Silhouette: not set.' },
    brain: { x: 480, y: 340, r: 34, t: 'Brain', c: SR_COLOUR.bad, d: top.length === 0 ? 'No region can be worked out yet.' : `Busiest: ${top.map((r) => `${SR_REGIONS[r].name} ${Math.round(analysis?.brain[r] ?? 0)}`).join(' · ')}.` },
  };
  const E: readonly [NodeKey, NodeKey, string][] = [
    ['scene', 'intent', 'decides'], ['scene', 'beat', 'sits in'], ['scene', 'dlg', 'has'], ['scene', 'loc', 'happens in'], ['loc', 'light', 'lit by'],
    ['scene', 'chr', 'centres on'], ['chr', 'gar', 'wears'], ['intent', 'gar', 'shapes'], ['gar', 'col', 'has'], ['gar', 'sil', 'has'],
    ['col', 'brain', 'hits'], ['sil', 'brain', 'hits'], ['dlg', 'brain', 'loads'], ['light', 'col', 'changes'], ['beat', 'intent', 'frames'], ['loc', 'col', 'sets contrast for'],
  ];
  const cur = N[node];
  const rel = E.filter((e) => e[0] === node || e[1] === node);
  return (
    <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,.9fr)', gap: 16 }}>
      <div className="sr-card sr-h">
        <div className="sr-row"><h3>Concept map · Scene {scene.label}</h3><span className="sr-sp" /><span className="sr-note">Click any node. Values update with the scene.</span></div>
        <svg viewBox="0 0 960 420" style={{ width: '100%' }} data-testid="sr-map">
          {E.map((e) => {
            const a = N[e[0]]; const b = N[e[1]]; const hi = e[0] === node || e[1] === node;
            return (
              <g key={`${e[0]}-${e[1]}`}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hi ? SR_COLOUR.pri : SR_COLOUR.dashed} strokeWidth={hi ? 2.4 : 1.4} />
                <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 3} textAnchor="middle" style={{ font: '500 12.5px Inter', fill: hi ? SR_COLOUR.pri : SR_COLOUR.faint }}>{e[2]}</text>
              </g>
            );
          })}
          {(Object.entries(N) as [NodeKey, MapNode][]).map(([k, n]) => (
            <g key={k} className="sr-node" role="button" tabIndex={0} onClick={() => setNode(k)} onKeyDown={(ev) => { if (ev.key === 'Enter') setNode(k); }} data-testid="sr-map-node" data-node={k}>
              <circle cx={n.x} cy={n.y} r={n.r} fill={n.c} opacity={node === k ? 1 : 0.88} stroke={node === k ? SR_COLOUR.och : SR_COLOUR.white} strokeWidth={node === k ? 4 : 2} />
              <text x={n.x} y={n.y + 4} textAnchor="middle" style={{ font: `600 ${n.r > 40 ? 15 : 13}px Inter`, fill: k === 'col' && colour !== null && luminance(colour) > 0.5 ? SR_COLOUR.ink : SR_COLOUR.white }}>{n.t}</text>
            </g>
          ))}
        </svg>
      </div>
      <div className="sr-card" data-testid="sr-map-detail" data-node={node}>
        <h3>{cur.t}</h3>
        <p style={{ fontSize: 13.5, margin: '8px 0' }}>{cur.d}</p>
        <div className="sr-cap" style={{ margin: '10px 0 4px' }}>Connected to</div>
        {rel.map((e) => {
          const o = e[0] === node ? e[1] : e[0];
          return (
            <div key={`${e[0]}-${e[1]}`} className="sr-chk sr-hv" role="button" tabIndex={0} style={{ cursor: 'pointer', gridTemplateColumns: '14px 1fr auto' }}
              onClick={() => setNode(o)} onKeyDown={(ev) => { if (ev.key === 'Enter') setNode(o); }}>
              <span className="sr-dot" style={{ background: N[o].c, marginTop: 5 }} />
              <div><b>{N[o].t}</b> <span className="sr-note">{e[0] === node ? `${e[2]} →` : `← ${e[2]}`}</span></div>
              <span className="sr-mono" style={{ color: 'var(--sr-pri)' }}>→</span>
            </div>
          );
        })}
        <div className="sr-note" style={{ marginTop: 10 }}>Read the map outward: intent and beat decide what the garment must do, location and light decide what colour can do, the brain is where the viewer receives it.</div>
      </div>
    </div>
  );
}
