'use client';
/**
 * Scene Studio's demo stages (his `D('ss', …)`), with sample content. The
 * parser's work is drawn as the parser's: no "AI reads the scene" over the
 * place and the cast, no locations count on Scene Studio (it is on the
 * Production summary), no "% match" on garments, no scene flagged over its
 * share, no "Send to Billing".
 */
import { Bar, Btn, Count, Head, Lb, S, SAMPLE_SCENES, SceneRow, Sw, Tg, Tick, Tile, TIME_SWATCH, css } from './stage';

const swatch = (time: string): string => TIME_SWATCH[time] ?? '#8a8576';
const castLine = (cast: readonly string[]): React.ReactElement => <span className="sv-mono" style={{ color: '#6b6659' }}>{cast.join(' · ')}</span>;

export function SsScript(): React.ReactElement {
  return (
    <>
      <Head l="SCENE STUDIO" t="Upload script" r={<Tg col="#0f8f57" s="1">Saved as a draft</Tg>} />
      <div className="sv-g2" style={{ gridTemplateColumns: '290px 1fr' }}>
        <div className="sv-col">
          <div className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}>
            <Lb>SCRIPT</Lb>
            <div className="sv-row" style={{ marginTop: 8, padding: 10, border: '1.5px dashed #cfc9ff', borderRadius: 12, background: '#f7f5ff' }}>
              <Tile colour="#7a3cff" icon="file" height={34} width={28} />
              <span className="sv-h sv-fx">the_long_winter.pdf<span className="sv-sm" style={{ display: 'block' }}>118 pages</span></span>
            </div>
            <S s="1" style={{ marginTop: 10, width: '100%' }}><div className="sv-sm">Read by the parser</div><Bar w={100} colour="#7a3cff" s="1" /></S>
          </div>
          <S className="sv-g3" s="3">
            <div className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}><Count at={3} to={24} /><div className="sv-sm">scenes</div></div>
            <div className="sv-c sv-t" style={css({ '--sv-c': '#c2410c' })}><Count at={3} to={6} /><div className="sv-sm">speaking characters</div></div>
            <div className="sv-c sv-t" style={css({ '--sv-c': '#0f8f57' })}><Count at={3} to={7} /><div className="sv-sm">story days</div></div>
          </S>
          <S className="sv-c" s="3">
            <Lb>SPEAKING CAST</Lb>
            <div className="sv-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {['VIKTORIA', 'ANYA', 'ORLOV', 'GALA', 'DOCTOR', 'OFFICER'].map((x) => <Tg key={x} col="#0b7285">{x}</Tg>)}
            </div>
          </S>
        </div>
        <S className="sv-c" s="2">
          <Lb>SCENES</Lb>
          {SAMPLE_SCENES.map((sc, i) => (
            <S key={sc.n} s="2" style={{ transitionDelay: `${i * 0.18}s` }}>
              <SceneRow n={sc.n} place={sc.place} time={`${sc.ie} · ${sc.time}`} swatch={swatch(sc.time)} right={castLine(sc.cast)} />
            </S>
          ))}
          <S className="sv-row" s="4" style={{ marginTop: 10 }}><Btn tone="c1" colour="#7a3cff" c="4" h="4">Open scene 9 →</Btn></S>
        </S>
      </div>
    </>
  );
}

const PALETTE = [['Base', '#2a2d33'], ['Support', '#3b4a3a'], ['Neutral', '#c9a97a'], ['Accent', '#8a1c2b']] as const;

export function SsReference(): React.ReactElement {
  return (
    <>
      <Head l="SCENE RESEARCH" t="Scene 9 · Ballroom · Night" r={<Tg col="#b3123f">Tension 8 / 10, set by you</Tg>} />
      <div className="sv-g2" style={{ gridTemplateColumns: '250px 1fr' }}>
        <div className="sv-col">
          <div className="sv-c">
            {SAMPLE_SCENES.slice(0, 4).map((sc, i) => (
              <S key={sc.n} h={i === 2 ? '0' : undefined} c={i === 2 ? '0' : undefined}>
                <SceneRow n={sc.n} place={sc.place} time={`${sc.ie} · ${sc.time}`} swatch={swatch(sc.time)}
                  style={i === 2 ? { borderColor: '#b3123f', background: '#fff5f6' } : undefined} />
              </S>
            ))}
          </div>
          <S className="sv-c sv-t" s="1" style={css({ '--sv-c': '#7a3cff' })}>
            <Lb>A MODEL READS THE SCENE</Lb>
            <div className="sv-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>{['Formal', 'Candlelight', 'Hidden danger'].map((x) => <Tg key={x} col="#7a3cff">{x}</Tg>)}</div>
            <Lb style={{ marginTop: 10 }}>FROM THE PARSER</Lb>
            <div className="sv-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{['INT · Night', 'VIKTORIA · ANYA · GALA'].map((x) => <Tg key={x} col="#0b7285">{x}</Tg>)}</div>
          </S>
        </div>
        <div className="sv-col">
          <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>SUGGESTED PALETTE FOR THE SCENE</Lb>
            <div className="sv-row" style={{ marginTop: 8, gap: 12 }}>
              {PALETTE.map(([name, c], i) => (
                <S key={name} s="2" style={{ transitionDelay: `${i * 0.15}s`, textAlign: 'center' }}>
                  <Sw colour={c} size={44} style={{ borderRadius: 12 }} /><div className="sv-sm">{name}</div>
                </S>
              ))}
            </div>
            <div className="sv-sm" style={{ marginTop: 8 }}>Focal vs set 9.3 : 1</div>
          </S>
          <S className="sv-c" s="3">
            <Lb>GARMENTS · VIKTORIA, COSTUME 2</Lb>
            {[['Velvet gown', 'Outerwear'], ['Silk gloves', 'Accessory'], ['Jet necklace', 'Jewellery']].map(([g, kind], i) => (
              <S key={g} className="sv-row" s="3" style={{ marginTop: 8, transitionDelay: `${i * 0.2}s` }}>
                <Tile colour="#8a1c2b" height={34} width={34} /><span className="sv-h sv-fx">{g}</span><span className="sv-sm">{kind}</span>
              </S>
            ))}
            <S className="sv-row" s="4" style={{ marginTop: 10 }}>
              <Btn tone="c1" colour="#0f8f57" c="4" h="4">Apply</Btn><Tg col="#7a3cff" s="4">Base colour applied to Costume 2</Tg>
            </S>
          </S>
        </div>
      </div>
    </>
  );
}

const FLOW = [['1', '1'], ['4', '1'], ['9', '2'], ['12', '2'], ['15', '3'], ['21', '3']] as const;

export function SsDesign(): React.ReactElement {
  return (
    <>
      <Head l="DESIGN REQUEST" t="From a mood-board picture" />
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 280px', height: 300 }}>
        <div className="sv-c" style={{ position: 'relative', display: 'grid', placeItems: 'center', height: 300 }}>
          <div style={{ position: 'relative', width: 220, height: 270 }}>
            <Tile colour="#0f8f57" icon="image" height={270} label="Green sequin gown" />
            <S as="span" className="sv-dmx-pin" s="1" style={{ left: '46%', top: '38%' }}>1</S>
            <S as="span" className="sv-dmx-pin" s="2" style={{ left: '30%', top: '62%' }}>2</S>
            <S as="span" className="sv-dmx-pin" s="2" style={{ left: '64%', top: '70%' }}>3</S>
          </div>
          <Tg col="#b3123f" s="3" className="sv-abs" style={{ left: 12, top: 12 }}>For Viktoria · Costume 2</Tg>
        </div>
        <div className="sv-col">
          <S className="sv-c" s="0">
            <Lb>REFERENCE · YOUR MOOD BOARD</Lb>
            <div className="sv-row" style={{ marginTop: 8 }}><Tile colour="#0f8f57" icon="image" height={62} width={48} /><S as="span" className="sv-h sv-fx" c="0">Green sequin gown</S></div>
          </S>
          <S className="sv-c" s="1">
            <Lb>PIN 1 · COLOUR</Lb>
            <div className="sv-row" style={{ marginTop: 8 }}><Sw colour="#8a1c2b" size={28} h="1" c="1" /><span className="sv-sm">Deep red, not green</span></div>
          </S>
          <S className="sv-c" s="2">
            <Lb>PINS 2–3 · FABRIC AND DETAILS</Lb>
            <div className="sv-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}><Tg col="#b3123f">Fabric: velvet</Tg><Tg col="#c2410c">Embroidery: jet beading</Tg><Tg col="#8a8576">Detail: silk lining</Tg></div>
          </S>
          <Btn tone="c1" colour="#7a3cff" s="3" c="3" h="3" style={{ alignSelf: 'flex-start' }}>Target this costume</Btn>
        </div>
      </div>
      <S className="sv-c" s="4" style={{ marginTop: 10 }}>
        <Lb>COSTUME FLOW · VIKTORIA</Lb>
        <div className="sv-row" style={{ gap: 8, marginTop: 8 }}>
          {FLOW.map(([sc, costume], i) => (
            <S key={sc} s="4" className="sv-dmx-flow" style={{ transitionDelay: `${i * 0.12}s` }}><b>{costume}</b><small>Sc {sc}</small></S>
          ))}
        </div>
      </S>
    </>
  );
}

export function SsBy(): React.ReactElement {
  return (
    <>
      <Head l="SCENE STUDIO" t="By scene, by character, by place" />
      <div className="sv-row" style={{ marginBottom: 10, gap: 8 }}>
        <Tg col="#7a3cff" v="0-0">Contact sheet</Tg><Tg col="#7a3cff" v="1-2">Character scripts</Tg><Tg col="#7a3cff" v="3-4">Locations tab</Tg>
        <Tg col="#8a8576" h="1" c="1">Character</Tg><Tg col="#8a8576" h="3" c="3">Place</Tg>
      </div>
      <S v="0-0" className="sv-c">
        {SAMPLE_SCENES.map((sc) => <SceneRow key={sc.n} n={sc.n} place={sc.place} time={`${sc.ie} · ${sc.time}`} swatch={swatch(sc.time)} right={castLine(sc.cast)} />)}
      </S>
      <S v="1-2" className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}>
        <div className="sv-row"><span className="sv-h sv-fx">VIKTORIA · speaks in 11 scenes</span><Tg col="#b45309" s="2">Costume 2 spans day 3 and day 4: should it change?</Tg></div>
        <div className="sv-row" style={{ gap: 8, marginTop: 10 }}>
          {FLOW.map(([sc, costume]) => <div key={sc} className="sv-dmx-flow" style={{ flex: 1 }}><b>{costume}</b><small>Sc {sc}</small></div>)}
        </div>
      </S>
      <S v="3-4" className="sv-c sv-t" style={css({ '--sv-c': '#0b7285' })}>
        <div className="sv-row"><Sw colour="#9fb4c8" /><span className="sv-h sv-fx">Frozen river · 5 scenes · dawn and day</span></div>
        <div className="sv-row" style={{ gap: 8, marginTop: 10 }}>
          {['4', '6', '7', '11', '13'].map((sc) => <div key={sc} style={{ flex: 1 }}><Tile colour="#9fb4c8" icon="film" height={120} label={`Sc ${sc}`} /></div>)}
        </div>
        <S className="sv-c" s="4" c="4" h="4" style={{ marginTop: 12 }}>
          <div className="sv-row"><Lb>COSTUME 2 · VIKTORIA</Lb><span className="sv-sm sv-fx">Charcoal wool coat</span><Tg col="#0f8f57">Holds for every scene it is worn in</Tg></div>
        </S>
      </S>
    </>
  );
}

const BY_SCENE = [['Sc 1 · War room', 120000, 28], ['Sc 4 · Frozen river', 310000, 60], ['Sc 9 · Ballroom', 420000, 100], ['Sc 12 · Railway yard', 180000, 40], ['Sc 15 · Hospital', 90000, 22], ['Sc 21 · Village square', 260000, 55]] as const;
const BY_TYPE = [['Materials', 34, '#7a3cff'], ['Tailoring', 30, '#c2410c'], ['Sourcing & rental', 22, '#0b7285'], ['Overhead', 14, '#b45309']] as const;

export function SsBudget(): React.ReactElement {
  return (
    <>
      <Head l="BUDGETING" t="Budget" r={<Tg col="#0f8f57">Projected ₹18,40,000</Tg>} />
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 300px' }}>
        <div className="sv-c">
          <Lb>BY SCENE · SHARE OF THE COSTUMES WORN IN IT</Lb>
          <table style={{ marginTop: 6 }}>
            <tbody>
              {BY_SCENE.map(([name, v, w]) => (
                <tr key={name}><td>{name}</td><td style={{ width: '44%' }}><Bar w={w} colour="#0f8f57" s="0" /></td><td><b>₹{v.toLocaleString('en-IN')}</b></td></tr>
              ))}
            </tbody>
          </table>
          <Tg col="#b3123f" s="2" style={{ marginTop: 10 }}>Over target by ₹40,000 · target ₹18,00,000</Tg>
        </div>
        <div className="sv-col">
          <S className="sv-c" s="1">
            <Lb>BY TYPE</Lb>
            {BY_TYPE.map(([name, pc, col]) => (
              <div key={name}><div className="sv-sm" style={{ marginTop: 7 }}>{name} · {pc}%</div><Bar w={pc * 2} colour={col} s="1" /></div>
            ))}
          </S>
          <S className="sv-c sv-t" s="3" style={css({ '--sv-c': '#0b7285' })}>
            <div className="sv-row"><S as="span" className="sv-h sv-fx" c="3" h="3">Rent instead of stitching for the top tailoring costumes</S><Tg col="#0b7285">Advice</Tg></div>
          </S>
          <S className="sv-c sv-t" s="4" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>PROJECTED TOTAL</Lb>
            <Count at={4} from={1840000} to={1730000} pre="₹" />
            <div className="sv-row" style={{ marginTop: 8 }}><Tick /><span className="sv-sm">Updated as you edit a line</span></div>
          </S>
        </div>
      </div>
    </>
  );
}
