'use client';
/**
 * Content Studio's demo stages (his `D('cs', …)`), with sample content. No
 * pasted script and no downloaded report in Scene Research; no characters,
 * places or costume needs picked up while a scene is typed; no speakers,
 * action points or in-app recording in a transcript.
 */
import { Bar, Btn, Head, Lb, S, SAMPLE_SCENES, SceneRow, Sw, Tg, Tick, Tile, TIME_SWATCH, Typed, css } from './stage';

const BRAIN = [['Attention · prefrontal', 82, '#b3123f'], ['Memory · hippocampus', 64, '#0b7285'], ['Emotion · amygdala', 76, '#7a3cff']] as const;

export function CsResearch(): React.ReactElement {
  return (
    <>
      <Head l="CONTENT STUDIO" t="Scene Research" r={<Tg col="#8a8576">7 tabs</Tg>} />
      <div className="sv-g2" style={{ gridTemplateColumns: '260px 1fr' }}>
        <div className="sv-c" style={{ height: 405 }}>
          <Lb>SCENES · FROM YOUR SCRIPT</Lb>
          {SAMPLE_SCENES.map((sc, i) => (
            <S key={sc.n} s="0" h={sc.n === '9' ? '2,3' : undefined} style={{ transitionDelay: `${i * 0.12}s` }}>
              <SceneRow n={sc.n} place={sc.place} time={`${sc.ie} · ${sc.time}`} swatch={TIME_SWATCH[sc.time] ?? '#8a8576'} />
            </S>
          ))}
        </div>
        <div className="sv-col">
          <S className="sv-c sv-t" s="1" style={css({ '--sv-c': '#7a3cff' })}>
            <Lb>TENSION ACROSS THE SCRIPT · AS YOU SET IT</Lb>
            <svg viewBox="0 0 440 120" width="100%" height="120" aria-hidden="true">
              <g stroke="#e4e1d6" strokeDasharray="3 5"><path d="M0 30H440M0 60H440M0 90H440" /></g>
              <path d="M10 96L50 84 90 88 130 60 170 66 210 30 250 44 290 18 330 40 370 56 430 26" fill="none" stroke="#7a3cff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </S>
          <div className="sv-g2">
            <S className="sv-c" s="2">
              <Lb>BRAIN MAP · SCENE 9</Lb>
              {BRAIN.map(([name, w, c]) => <div key={name}><div className="sv-sm" style={{ marginTop: 6 }}>{name}</div><Bar w={w} colour={c} s="2" /></div>)}
              <div className="sv-sm" style={{ marginTop: 6 }}>Planning heuristics, not predictions</div>
            </S>
            <S className="sv-c sv-t" s="3" style={css({ '--sv-c': '#0f8f57' })}>
              <Lb>GARMENT STRATEGY</Lb>
              <div className="sv-row" style={{ margin: '8px 0' }}>{['#2a2d33', '#3b4a3a', '#c9a97a', '#8a1c2b'].map((c) => <Sw key={c} colour={c} size={28} />)}</div>
              <div className="sv-sm">Focal vs set 9.3 : 1</div>
              <div className="sv-sm">Silhouette: structured</div>
            </S>
          </div>
          <S className="sv-row" s="4">
            <S as="span" className="sv-in sv-fx" c="4" h="4" style={{ fontSize: 10.5 }}>…/scene-research?tab=garment&amp;scene=9</S>
            <span className="sv-sm">The address opens this tab and scene</span>
          </S>
        </div>
      </div>
    </>
  );
}

export function CsWrite(): React.ReactElement {
  return (
    <>
      <Head l="CONTENT STUDIO" t="Write Your Own Scenes" r={<Tg col="#0f8f57" s="0">Saved</Tg>} />
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 250px' }}>
        <div className="sv-c" style={{ height: 400, font: '500 12px/1.7 var(--sv-fm)' }}>
          <div className="sv-row" style={{ gap: 6 }}><Tg col="#8a8576">INT</Tg><Tg col="#0b7285">Tailor shop</Tg><Tg col="#b45309">Day</Tg></div>
          <div style={{ whiteSpace: 'pre-wrap', marginTop: 8 }}>
            <Typed at={0} text={'Raj holds up a faded sherwani against the window light.\n\nMEERA\nCan it be ready by Friday?\n\nRAJ\nOnly if the zari border is simple.'} />
          </div>
        </div>
        <div className="sv-col">
          <Btn tone="c1" colour="#7a3cff" s="1" c="1" h="1" style={{ alignSelf: 'flex-start' }}>Send to Scene Studio</Btn>
          <S className="sv-c" s="1">
            <Lb>SCENE STUDIO · THE PARSER FOUND</Lb>
            <div className="sv-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}><Tg col="#7a3cff">RAJ</Tg><Tg col="#c2410c">MEERA</Tg></div>
          </S>
          <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>COSTUME BRIEF · FROM A MODEL</Lb>
            <div className="sv-sm" style={{ marginTop: 6, color: '#1f1b2e' }}>Raj in a faded sherwani, worn soft at the cuffs; Meera in a working cotton saree.</div>
          </S>
          <S className="sv-c" s="3">
            <Lb>GARMENTS · RAJ</Lb>
            {['Sherwani', 'Churidar', 'Mojari'].map((g) => <div key={g} className="sv-row" style={{ marginTop: 6 }}><Tick /><span className="sv-sm sv-fx" style={{ color: '#1f1b2e' }}>{g}</span></div>)}
          </S>
        </div>
      </div>
    </>
  );
}

const AUDIO = [['00:04', 'Scene 12 fitting begins.'], ['00:19', 'Add the zari border on the cuffs.'], ['00:33', 'That needs two more days.'], ['00:51', 'Fine. Go ahead.']] as const;

export function CsAudio(): React.ReactElement {
  return (
    <>
      <Head l="CONTENT STUDIO" t="Audio transcriptions" />
      <div className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}>
        <div className="sv-row">
          <Tile colour="#e0364f" icon="wave" height={34} width={34} />
          <span className="sv-h">fitting-scene-12.m4a</span>
          <div className="sv-wv sv-fx" style={css({ '--sv-c': '#7a3cff' })}>{Array.from({ length: 44 }, (_, i) => <i key={i} style={css({ '--sv-i': i })} />)}</div>
          <Btn c="0">Upload</Btn>
        </div>
      </div>
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 250px', marginTop: 10 }}>
        <div className="sv-c sv-stack">
          {AUDIO.map(([t, line]) => (
            <S key={t} className="sv-row" s="1"><span className="sv-mono" style={{ color: '#8a8576', width: 38 }}>{t}</span><span className="sv-fx">{line}</span></S>
          ))}
        </div>
        <div className="sv-col">
          <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>PRINT</Lb>
            <div className="sv-row" style={{ marginTop: 8, flexWrap: 'wrap' }}><Btn tone="l" c="2">Print</Btn><Btn tone="l">Save as PDF</Btn></div>
          </S>
          <S className="sv-c" s="3">
            <div className="sv-row"><Tick /><span className="sv-sm sv-fx" style={{ color: '#1f1b2e' }}>Saved to the folder <b>Fittings</b></span></div>
          </S>
        </div>
      </div>
    </>
  );
}
