'use client';
/**
 * Design Studio's demo stages (his `D('ds', …)`), with sample content. Drawn
 * without what the app lacks: no size or fabric rate on a costume, no named
 * colour presets, no "Push to Pinterest", no several pictures pushed at once
 * and no product ideas, no patch or quantity price breaks, no "Send to
 * vendor", and no written "why this look" on the map.
 */
import { Btn, Count, Head, Lb, S, Sw, Tg, Tick, Tile, Typed, css } from './stage';

const SWATCHES = ['#fffdf8', '#1c2b4a', '#6b7a5e', '#8a5a1a', '#d8c4a4', '#8a1c2b', '#1f4274', '#e8b84a'] as const;
const TABS = [['Colour', '1'], ['Fabric', '2'], ['Garments', '2'], ['Embroidery', '3'], ['Tailor', '4']] as const;

export function DsStyling(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 300px', height: 490 }}>
      <div className="sv-c sv-t" style={css({ '--sv-c': '#c2410c', position: 'relative', overflow: 'hidden' })}>
        <Lb>CAPTAIN VIKTORIA · COSTUME 2</Lb>
        <div className="sv-row" style={{ marginTop: 6 }}><span className="sv-tabs">{TABS.map(([t, at]) => <S as="span" key={t} h={at}>{t}</S>)}</span></div>
        <div className="sv-abs sv-float" style={{ left: 70, right: 70, top: 60, bottom: 10 }}>
          <Tile colour="#8a8576" height={400} label="Officer coat" />
          <S className="sv-abs sv-dmx-wash" s="1" style={css({ inset: 0, '--sv-c': '#1c2b4a' })} />
          <S as="span" className="sv-abs sv-dmx-pin" s="3" style={{ left: '30%', top: '72%' }}>✦</S>
        </div>
      </div>
      <div className="sv-c" style={{ position: 'relative' }}>
        <S v="0-1">
          <Lb>COLOUR</Lb>
          <div className="sv-row" style={{ flexWrap: 'wrap', gap: 8, margin: '10px 0' }}>
            {SWATCHES.map((c, i) => <Sw key={c} colour={c} c={i === 1 ? '1' : undefined} style={i === 1 ? { outline: '2px solid #7a3cff', outlineOffset: 2 } : undefined} />)}
          </div>
          <div className="sv-sm">The preview takes the colour at once.</div>
        </S>
        <S v="2-2">
          <Lb>FABRIC</Lb>
          {['Wool', 'Cotton', 'Silk'].map((f, i) => (
            <S key={f} className="sv-row sv-c" c={i === 0 ? '2' : undefined} h={i === 0 ? '2' : undefined} style={{ margin: '8px 0', padding: 9 }}><span className="sv-h sv-fx">{f}</span></S>
          ))}
          <Lb>GARMENTS</Lb>
          {[['Outerwear', 'Officer coat'], ['Top', 'High-collar shirt'], ['Footwear', 'Riding boots']].map(([part, g]) => (
            <div key={part} className="sv-row" style={{ marginTop: 7 }}><span className="sv-sm" style={{ width: 70 }}>{part}</span><span className="sv-h">{g}</span></div>
          ))}
        </S>
        <S v="3-3">
          <Lb>EMBROIDERY STUDIO</Lb>
          <div className="sv-row sv-c" style={{ margin: '8px 0', padding: 9 }}><Sw colour="#e8b84a" /><span className="sv-h sv-fx">Gold thread motif on the cuffs</span></div>
          <S className="sv-row" s="3" c="3"><Tick /><span className="sv-sm">Saved to this costume</span></S>
        </S>
        <S v="4-4">
          <Lb>TAILOR REQUEST · YOUR NOTE</Lb>
          <div className="sv-in" style={{ minHeight: 110, alignItems: 'flex-start', marginTop: 8 }}><Typed at={4} text="Break the line of the shoulder with a gold edge. Keep it military, not ceremonial." /></div>
          <div className="sv-row" style={{ marginTop: 10, flexWrap: 'wrap' }}><Btn tone="l">Print costume sheet</Btn><Btn tone="c1" colour="#c2410c" c="4">Send request</Btn></div>
        </S>
      </div>
    </div>
  );
}

const BOARD = [
  { h: 120, kind: 'Costume', colour: '#7a3cff' }, { h: 150, kind: 'Fabric', colour: '#c2410c' }, { h: 100, kind: 'Print', colour: '#0f8f57' },
  { h: 138, kind: 'Costume', colour: '#b3123f' }, { h: 110, kind: 'Colour', colour: '#0b7285' }, { h: 128, kind: 'Embroidery', colour: '#b45309' },
  { h: 96, kind: 'Silhouette', colour: '#1f4274' }, { h: 146, kind: 'Fabric', colour: '#8a1c2b' },
] as const;

export function DsPinterest(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '220px 1fr', height: 490 }}>
      <div className="sv-c sv-t sv-col" style={css({ '--sv-c': '#c2410c', alignItems: 'stretch' })}>
        <Lb>NEW BOARD</Lb>
        <div className="sv-in"><Typed at={0} text="Winter 1941" /></div>
        <Tg col="#7a3cff" s="0">Project · The Long Winter</Tg>
        <S className="sv-col" s="1" style={{ marginTop: 10 }}>
          <Btn tone="c1" colour="#b3123f" c="1" h="1">Upload pictures</Btn>
          <div className="sv-in" style={{ fontSize: 10.5 }}>pinterest.com/pin/…</div>
          <div className="sv-row"><Tick /><span className="sv-sm">Pin link kept with its picture</span></div>
        </S>
      </div>
      <div className="sv-c">
        <div className="sv-row"><div className="sv-tt sv-fx" style={{ fontSize: 22 }}>Winter 1941</div><Tg col="#7a3cff" s="3" c="3">Scene 4 · Night market</Tg></div>
        <div className="sv-g4" style={{ marginTop: 10, alignItems: 'start' }}>
          {BOARD.map((b, i) => (
            <S key={i} s="2" style={{ transitionDelay: `${i * 0.12}s` }}>
              <Tile colour={b.colour} icon="image" height={b.h} />
              <Tg col={b.colour} style={{ marginTop: 4 }}>{b.kind}</Tg>
            </S>
          ))}
        </div>
      </div>
    </div>
  );
}

const MOOD = ['#7a3cff', '#c2410c', '#0f8f57', '#b3123f', '#0b7285', '#b45309'] as const;
const PRODUCTS = ['T-shirt', 'Hoodie', 'Tote bag', 'Cap', 'Mug', 'Poster'] as const;

export function DsMoodMerch(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 1fr', height: 490 }}>
      <div className="sv-c">
        <Lb>MOOD BOARD · WINTER 1941</Lb>
        <div className="sv-g3" style={{ marginTop: 8 }}>
          {MOOD.map((c, i) => (
            <S key={c} style={{ position: 'relative' }} h={i === 0 ? '1' : undefined}>
              <Tile colour={c} icon="image" height={104} />
              {i === 0 ? <Tick s="1" style={{ position: 'absolute', right: 6, top: 6, background: '#7a3cff' }} /> : null}
            </S>
          ))}
        </div>
        <S className="sv-row" s="1" style={{ marginTop: 12 }}><Btn tone="c1" colour="#c2410c" c="1,2" h="2">Use as print on Movie Merch</Btn></S>
      </div>
      <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#c2410c' })}>
        <Lb>MOVIE MERCHANDISE · PRINT</Lb>
        <div className="sv-row" style={{ marginTop: 8 }}><Tile colour="#7a3cff" icon="image" height={70} width={70} /><span className="sv-h sv-fx">Print · labelled Winter 1941</span></div>
        <S className="sv-row" s="3" style={{ flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
          {PRODUCTS.map((p, i) => <Tg key={p} col={i === 0 ? '#c2410c' : '#8a8576'} h={i === 0 ? '3' : undefined} c={i === 0 ? '3' : undefined}>{p}</Tg>)}
        </S>
        <S className="sv-c" s="3" style={{ marginTop: 10 }}><Tile colour="#1f3fae" icon="shirt" height={120} label="T-shirt · front · print placed" /></S>
        <S className="sv-c" s="4" style={{ marginTop: 10 }}>
          <div className="sv-row"><span className="sv-sm sv-fx">₹482 a piece × 200 pieces</span><Count at={4} to={96400} pre="₹" style={{ fontSize: 26 }} /></div>
        </S>
      </S>
    </div>
  );
}

export function DsMerch(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 290px', height: 490 }}>
      <div className="sv-c" style={{ display: 'grid', placeItems: 'center' }}>
        <div style={{ position: 'relative', width: 340, height: 400 }}>
          <Tile colour="#b3123f" icon="shirt" height={400} />
          <S className="sv-abs sv-dmx-wash" s="1" style={css({ inset: 0, '--sv-c': '#1f3fae' })} />
          <S as="span" className="sv-abs sv-dmx-print" s="2" style={{ left: '50%', top: '38%' }}>1941</S>
        </div>
      </div>
      <div className="sv-col">
        <div className="sv-c"><Lb>PRODUCT</Lb>
          <div className="sv-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            {['T-shirt', 'Hoodie', 'Sweatshirt', 'Tote bag', 'Cap', 'Mug', 'Poster'].map((x, i) => <Tg key={x} col={i === 0 ? '#7a3cff' : '#8a8576'} h={i === 0 ? '0' : undefined}>{x}</Tg>)}
          </div>
        </div>
        <S className="sv-c" s="1"><Lb>COLOURS</Lb>
          {([['Body', '#b3123f'], ['Collar', '#ffffff'], ['Cuffs', '#e8b84a']] as const).map(([part, c]) => (
            <div key={part} className="sv-row" style={{ marginTop: 7 }}><Sw colour={c} /><span className="sv-h sv-fx">{part}</span></div>
          ))}
          <S className="sv-row" s="1" style={{ marginTop: 7 }}><Sw colour="#1f3fae" /><S as="span" className="sv-h sv-fx" c="1">Body → navy</S></S>
          <S className="sv-row" s="2" style={{ marginTop: 7 }}><Tg col="#0b7285" c="2">Print · front</Tg><Tg col="#b45309">Embroidery · back</Tg></S>
        </S>
        <S className="sv-c sv-t" s="3" style={css({ '--sv-c': '#0f8f57' })}>
          <Lb>COST</Lb>
          <table><tbody>
            <tr><td>Cost a piece</td><td><b>₹482</b></td></tr>
            <tr><td>Pieces</td><td><b>200</b></td></tr>
            <tr><td>Total</td><td><Count at={3} to={96400} pre="₹" className="" /></td></tr>
          </tbody></table>
        </S>
        <S className="sv-row" s="4" style={{ flexWrap: 'wrap' }}><Btn tone="c1" colour="#7a3cff" c="4">Save</Btn><Btn tone="l">Add to planner</Btn></S>
      </div>
    </div>
  );
}

const NODES = [
  { k: 'Scene 9', v: 'War room, night', colour: '#c2410c', s: '0', x: 10, y: 70 },
  { k: 'Intent', v: 'Betrayal is revealed', colour: '#7a3cff', s: '1', x: 190, y: 70 },
  { k: 'Focal character', v: 'Captain Viktoria', colour: '#b3123f', s: '1', x: 370, y: 70 },
  { k: 'Emotion and light', v: 'Betrayal, low light', colour: '#0b7285', s: '2', x: 550, y: 70 },
  { k: 'Colour', v: 'Charcoal against the set', colour: '#0f8f57', s: '2', x: 550, y: 200 },
  { k: 'Silhouette', v: 'Structured, tall', colour: '#b45309', s: '3', x: 370, y: 200 },
  { k: 'Fabric', v: 'Heavy wool', colour: '#7a3cff', s: '3', x: 190, y: 200 },
] as const;

export function DsMapping(): React.ReactElement {
  return (
    <div className="sv-c" style={{ height: 490, position: 'relative', overflow: 'hidden' }}>
      <Lb>CONCEPT MAP · SCENE 9</Lb>
      <svg className="sv-abs" viewBox="0 0 720 470" style={{ left: 0, top: 0, width: '100%', height: '100%' }} aria-hidden="true">
        <g fill="none" stroke="#9d96ad" strokeWidth="2" strokeDasharray="5 6">
          <path d="M138 100H190" /><path d="M318 100H370" /><path d="M498 100H550" /><path d="M614 130V200" /><path d="M550 230H498" /><path d="M370 230H318" />
        </g>
      </svg>
      {NODES.map((n) => (
        <S key={n.k} className="sv-abs sv-c sv-t" s={n.s} h={n.k === 'Silhouette' ? '4' : undefined} c={n.k === 'Silhouette' ? '4' : undefined}
          style={css({ '--sv-c': n.colour, left: n.x, top: n.y, width: 128, padding: 10 })}>
          <Lb>{n.k}</Lb><div className="sv-h" style={{ marginTop: 3 }}>{n.v}</div>
        </S>
      ))}
      <S className="sv-abs sv-c" s="4" style={{ left: 16, right: 16, bottom: 62, background: 'linear-gradient(135deg,#f6f0ff,#fff)', boxShadow: 'inset 0 0 0 1.5px #cfc6f2' }}>
        <div className="sv-row"><span className="sv-h sv-fx">Silhouette connects to</span><Tg col="#b3123f">Focal character</Tg><Tg col="#7a3cff">Fabric</Tg><Tg col="#0b7285">Light</Tg></div>
      </S>
    </div>
  );
}
