'use client';

/**
 * His Garment strategy, for one character in one scene: the look on screen against the set, his look
 * editor (colour, accent, silhouette, texture, planted detail, fabric — saved on the costume the team
 * made, and the character's skin tone), his suggested palette with Apply, the scene's rule checks, what
 * the garment does to the viewer, and the character across the film.
 *
 * The look is the costume the team made for that character in that scene. Where none is made yet, the
 * page says so and links to the character — it never invents a look.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { hrefFor } from '../../lib/entities';
import type { Silhouette, SrSuggestion } from '../../lib/scene-research';
import { SR_COLOUR, SR_LAWS, heatColour } from '../../lib/scene-research-content';
import { useSr } from './SrContext';
import { ColourField, Figure, Needs, SceneFrame, SelectField, Swatch, TextField, Unset } from './SrParts';

const TEN = Array.from({ length: 11 }, (_, i) => [i, String(i)] as const);

function Suggestions({ characterId, costumeId }: { characterId: string; costumeId: string | null }): React.ReactElement {
  const { data, scene, saveCostume, readOnly } = useSr();
  const [read, setRead] = useState<{ state: 'loading' } | { state: 'failed' } | { state: 'ok'; suggestions: SrSuggestion[] | null; needs: string[] }>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ scene: scene.key, character: characterId });
    if (data.script !== null) q.set('script', data.script.id);
    fetch(`/api/scene-research/suggest?${q.toString()}`, { cache: 'no-store' })
      .then(async (r) => {
        const b = await r.json().catch(() => null) as { suggestions?: SrSuggestion[] | null; needs?: string[] } | null;
        if (!live) return;
        setRead(r.ok && b !== null ? { state: 'ok', suggestions: b.suggestions ?? null, needs: b.needs ?? [] } : { state: 'failed' });
      })
      .catch(() => { if (live) setRead({ state: 'failed' }); });
    return () => { live = false; };
  }, [data, scene.key, characterId]);
  return (
    <div className="sr-card" data-testid="sr-suggestions">
      <h3>Suggested palette</h3>
      <div className="sr-sub" style={{ margin: '2px 0 8px' }}>Built from the scene&rsquo;s mood, the set colour and the character&rsquo;s skin tone.</div>
      {read.state === 'loading' ? <div className="sr-empty" role="status">Working it out…</div> : null}
      {read.state === 'failed' ? <div className="sr-empty" role="alert">The suggestion could not be read just now.</div> : null}
      {read.state === 'ok' && read.suggestions === null ? <div className="sr-empty" data-testid="sr-suggest-needs">No palette yet: <Needs needs={read.needs} /></div> : null}
      {read.state === 'ok' && read.suggestions !== null ? read.suggestions.map((p) => (
        <div key={p.role} className="sr-chk sr-hv" style={{ gridTemplateColumns: '40px 1fr auto' }} data-testid="sr-suggestion" data-role={p.role} data-hex={p.hex}>
          <Swatch hex={p.hex} size={36} />
          <div><b>{p.role}</b> <span className="sr-mono" style={{ fontSize: 11, color: 'var(--sr-mut)' }}>{p.hex}</span><div className="sr-note">{p.why}</div></div>
          {costumeId === null ? <span />
            : p.role === 'Base' ? <button type="button" className="sr-btn sr-s sr-p" disabled={readOnly} onClick={() => saveCostume(costumeId, { colour: p.hex })} data-testid="sr-apply-base">Apply</button>
              : p.role === 'Collar' || p.role === 'Neutral' ? <button type="button" className="sr-btn sr-s" disabled={readOnly} onClick={() => saveCostume(costumeId, { accent: p.hex })} data-testid="sr-apply-accent">Use as accent</button>
                : <span />}
        </div>
      )) : null}
    </div>
  );
}

export function Garment(): React.ReactElement {
  const { data, scene, analysis, character, costumeIn, saveCostume, saveSkin, go, readOnly } = useSr();
  const focal = scene.input.focalCharacterId;
  const [picked, setPicked] = useState<string | null>(null);
  const ch = scene.characters.some((c) => c.id === picked) ? picked : focal ?? scene.characters[0]?.id ?? null;
  if (ch === null) return <div className="sr-card sr-empty">Nobody the parser could name is in this scene.</div>;
  const who = character(ch);
  const costume = costumeIn(scene, ch);
  const tone = who?.skinTone ?? null;
  const a = analysis;
  return (
    <>
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
        <span className="sr-cap">Character</span>
        <div className="sr-seg" role="group" aria-label="Character">
          {scene.characters.map((c) => (
            <button key={c.id} type="button" className={ch === c.id ? 'sr-on' : ''} aria-pressed={ch === c.id} onClick={() => setPicked(c.id)} data-testid="sr-garment-character" data-character={c.id}>{c.name}</button>
          ))}
        </div>
        <span className="sr-sp" />{focal === ch ? <span className="sr-chip sr-pri">focal</span> : null}
      </div>
      <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.1fr)', gap: 16 }}>
        <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <div className="sr-card sr-h">
            <h3>Look on screen vs location</h3>
            <div style={{ marginTop: 8 }}><SceneFrame scene={scene} analysis={a} heat /></div>
            <div className="sr-grid sr-g3" style={{ marginTop: 10 }}>
              <div className="sr-kpi"><div className="sr-l">Focal vs set</div><div className="sr-v" data-testid="sr-kpi-contrast-set"><Figure value={a?.focalContrastToSet} format={(v) => `${v.toFixed(1)}:1`} /></div></div>
              <div className="sr-kpi"><div className="sr-l">Focal vs skin</div><div className="sr-v" data-testid="sr-kpi-contrast-skin"><Figure value={a?.focalContrastToSkin} format={(v) => `${v.toFixed(1)}:1`} /></div></div>
              <div className="sr-kpi"><div className="sr-l">Saturation</div><div className="sr-v"><Figure value={a?.saturation} format={(v) => `${Math.round(v * 100)}%`} /></div></div>
            </div>
            <div className="sr-note" style={{ marginTop: 6 }}>
              {focal === null ? 'Contrast is measured for the focal character: set one on the Scene analysis tab.'
                : `Measured for the focal character, ${character(focal)?.name ?? ''}${focal === ch ? '' : ' — make another character focal to measure them'}.`}
            </div>
          </div>
          <div className="sr-card" data-testid="sr-look-editor" data-costume={costume?.id ?? ''}>
            <h3>Look editor</h3>
            {costume === undefined ? (
              <p className="sr-note" data-testid="sr-no-costume">
                No costume is made for {who?.name ?? 'this character'} in this scene yet. {' '}
                <Link className="sr-a" style={{ textDecoration: 'underline' }} href={hrefFor('character', ch)}>Make one on {who?.name ?? 'the character'}&rsquo;s page</Link>; it appears here.
              </p>
            ) : (
              <>
                <div className="sr-fld"><label>Look in this scene</label><div data-testid="sr-look-name"><b>{costume.name}</b> <span className="sr-note">the team&rsquo;s costume</span></div></div>
                <div className="sr-grid sr-g3">
                  <ColourField key={`${costume.id}-c`} label="Garment colour" value={costume.attrs.colour} testid="sr-costume-colour" onSave={(v) => saveCostume(costume.id, { colour: v })} />
                  <div>
                    <ColourField key={`${costume.id}-a`} label="Accent" value={costume.attrs.accent} testid="sr-costume-accent" onSave={(v) => saveCostume(costume.id, { accent: v })} />
                    {costume.attrs.accent === null ? null
                      : <button type="button" className="sr-btn sr-s" disabled={readOnly} onClick={() => saveCostume(costume.id, { accent: null })} data-testid="sr-accent-remove">Remove accent</button>}
                  </div>
                  <SelectField label="Skin tone" value={tone} testid="sr-skin" options={data.vocab.skinTones.map((_, i) => [i + 1, `Tone ${i + 1}`] as const)} onSave={(v) => saveSkin(ch, v)} />
                </div>
                <div className="sr-grid sr-g3">
                  <SelectField label="Silhouette" value={costume.attrs.silhouette} testid="sr-costume-silhouette" options={data.vocab.silhouettes.map((s) => [s, s] as const)} onSave={(v) => saveCostume(costume.id, { silhouette: v as Silhouette | null })} />
                  <SelectField label="Texture (0–10)" value={costume.attrs.texture} testid="sr-costume-texture" options={TEN} onSave={(v) => saveCostume(costume.id, { texture: v })} />
                  <TextField key={`${costume.id}-m`} label="Planted detail (motif)" value={costume.attrs.motif} testid="sr-costume-motif" placeholder="e.g. brass button" onSave={(v) => saveCostume(costume.id, { motif: v })} />
                </div>
                <TextField key={`${costume.id}-f`} label="Fabric" value={costume.attrs.fabric} testid="sr-costume-fabric" placeholder="e.g. wool gabardine" onSave={(v) => saveCostume(costume.id, { fabric: v })} />
              </>
            )}
            <div className="sr-cap" style={{ margin: '4px 0 6px' }}>Skin tone range</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {data.vocab.skinTones.map((s, i) => (
                <button key={s} type="button" className="sr-sw sr-swb" aria-label={`Tone ${i + 1}`} aria-pressed={tone === i + 1} disabled={readOnly}
                  style={{ background: s, width: '100%', height: 26, ...(tone === i + 1 ? { outline: '2px solid var(--sr-pri)' } : {}) }}
                  onClick={() => saveSkin(ch, i + 1)} data-testid="sr-skin-swatch" data-tone={i + 1} />
              ))}
            </div>
            {tone === null ? <div className="sr-note" style={{ marginTop: 4 }}><Unset what={`${who?.name ?? 'This character'}'s skin tone is not set`} /></div> : null}
          </div>
        </div>
        <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <Suggestions characterId={ch} costumeId={costume?.id ?? null} />
          <div className="sr-card" data-testid="sr-checks">
            <h3>Rule checks · Scene {scene.label}</h3>
            <div style={{ marginTop: 6 }}>
              {(a?.checks ?? []).map((c) => (
                <div key={c.id} className="sr-chk sr-hv" role="button" tabIndex={0} style={{ cursor: 'pointer' }} data-testid="sr-check" data-check={c.id} data-status={c.status}
                  onClick={() => go('library')} onKeyDown={(e) => { if (e.key === 'Enter') go('library'); }}>
                  <div className="sr-ic" style={{ background: c.status === 'ok' ? 'var(--sr-ok)' : c.status === 'warn' ? 'var(--sr-bad)' : 'var(--sr-pri)' }}>{c.status === 'ok' ? '✓' : c.status === 'warn' ? '!' : 'i'}</div>
                  <div><b>{c.title}</b><div className="sr-note">{c.detail}</div>
                    {c.status === 'warn' && c.fix !== null ? <div className="sr-note" style={{ color: 'var(--sr-bad)' }}>Fix: {c.fix}</div> : null}</div>
                  <span className="sr-chip">{SR_LAWS.find((x) => x.id === c.law)?.name ?? c.law}</span>
                </div>
              ))}
              {(a?.notChecked ?? []).map((c) => (
                <div key={c.id} className="sr-chk" data-testid="sr-not-checked" data-check={c.id}>
                  <div className="sr-ic" style={{ background: SR_COLOUR.hollow }}>–</div>
                  <div><b>{c.title}</b><div className="sr-note">Not checked: <Needs needs={c.needs} /></div></div><span />
                </div>
              ))}
              {(a?.checks.length ?? 0) + (a?.notChecked.length ?? 0) === 0 ? <div className="sr-empty">No rules apply to this scene.</div> : null}
            </div>
          </div>
          <div className="sr-card">
            <h3>What the garment does to the viewer</h3>
            <div style={{ marginTop: 8 }}>
              {([['Face network', 'face'], ['Visual cortex', 'visual'], ['Amygdala', 'amyg'], ['Reward', 'reward']] as const).map(([n, r]) => {
                const v = a?.brain[r] ?? null;
                return (
                  <div key={r} className="sr-row" style={{ margin: '5px 0' }}>
                    <span style={{ width: 104, fontSize: 12 }}>{n}</span>
                    <div style={{ flex: 1, height: 8, background: 'var(--sr-shade2)', borderRadius: 4 }}>{v === null ? null : <div style={{ width: `${v}%`, height: 8, background: heatColour(v), borderRadius: 4 }} />}</div>
                    <span className="sr-mono" style={{ width: 28, textAlign: 'right' }}>{v === null ? '—' : Math.round(v)}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="sr-card">
            <h3>{who?.name ?? ''} across the film</h3>
            <div style={{ display: 'flex', gap: 3, marginTop: 10 }}>
              {data.scenes.map((s) => {
                const inIt = s.characters.some((c) => c.id === ch);
                const c = inIt ? costumeIn(s, ch) : undefined;
                const col = c?.attrs.colour ?? null;
                return (
                  <div key={s.key} role="button" tabIndex={0} title={`Scene ${s.label}${!inIt ? ': not in it' : c === undefined ? ': no costume made' : `: ${c.name}`}`}
                    style={{ flex: 1, textAlign: 'center', cursor: 'pointer' }} onClick={() => go('garment', s.key)} onKeyDown={(e) => { if (e.key === 'Enter') go('garment', s.key); }}>
                    <div style={{ height: 34, borderRadius: 4, background: col ?? SR_COLOUR.white, border: col === null ? `1px dashed ${SR_COLOUR.dashed}` : '1px solid transparent',
                      boxShadow: c?.attrs.accent ? `inset 0 -6px 0 ${c.attrs.accent}` : undefined, opacity: s.key === scene.key ? 1 : 0.6 }} />
                    <div className="sr-mono" style={{ fontSize: 10, color: 'var(--sr-mut)', marginTop: 2 }}>{s.label}</div>
                  </div>
                );
              })}
            </div>
            <div className="sr-note" style={{ marginTop: 6 }}>Each change of colour is a story beat. Stripe at the bottom = accent colour. Dashed: not in the scene, no costume made, or no colour set.</div>
          </div>
        </div>
      </div>
    </>
  );
}
