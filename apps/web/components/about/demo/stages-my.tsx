'use client';
/**
 * My Space's demo stages (his `D('my', …)`), drawn with sample content. Each
 * draws only what the page it demonstrates has: no progress figure on a
 * project, no tailor among a look's reviewers, no "Add character" (the
 * roster is the parser's), no speakers or scenes found in a video.
 */
import { Av, Bar, Btn, Count, Head, Ik, Lb, S, SAMPLE_SCENES, Tg, Tick, Tile, Typed, css } from './stage';

const PROJECTS = [
  { name: 'The Long Winter', kind: 'Feature film · 14 scenes', status: 'Pre-production', colour: '#7a3cff' },
  { name: 'Raat Ke Baad', kind: 'Web series · 8 scenes', status: 'Shooting', colour: '#c2410c' },
  { name: 'Monsoon Ad Film', kind: 'TV commercial · 3 scenes', status: 'Development', colour: '#0f8f57' },
] as const;

export function MyProjects(): React.ReactElement {
  return (
    <>
      <Head l="MY SPACE" t="Projects" r={<Btn s="0"><Ik n="plus" /> New project</Btn>} />
      <S className="sv-g3" v="0-1">
        {PROJECTS.map((p, i) => (
          <S key={p.name} className="sv-c sv-t" s="0" c={i === 0 ? '1' : undefined} h={i === 0 ? '1' : undefined}
            style={css({ '--sv-c': p.colour, transitionDelay: `${i * 0.12}s` })}>
            <Tile colour={p.colour} icon="film" height={150} />
            <div className="sv-h" style={{ marginTop: 8 }}>{p.name}</div>
            <div className="sv-sm">{p.kind}</div>
            <div style={{ marginTop: 8 }}><Tg col={p.colour}>{p.status}</Tg></div>
          </S>
        ))}
      </S>
      <S v="2-">
        <div className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}>
          <div className="sv-row">
            <div><Lb>FEATURE FILM · PRE-PRODUCTION</Lb><div className="sv-tt">The Long Winter</div></div>
            <span className="sv-sp sv-tabs"><span className="sv-on">Scenes</span><span>Cast</span><span>Look reviews</span><span>Budget</span></span>
          </div>
        </div>
        <S className="sv-c" s="2" style={{ marginTop: 10 }}>
          <table>
            <thead><tr><th>Scene</th><th>Heading</th><th>Speaking</th></tr></thead>
            <tbody>
              {SAMPLE_SCENES.slice(0, 4).map((sc) => (
                <tr key={sc.n}><td>{sc.n}</td><td>{sc.ie}. {sc.place.toUpperCase()} – {sc.time.toUpperCase()}</td><td>{sc.cast.length}</td></tr>
              ))}
            </tbody>
          </table>
        </S>
        <div className="sv-g2" style={{ marginTop: 10 }}>
          <S className="sv-c" s="3">
            <Lb>LOOK REVIEW · VIKTORIA, COSTUME 2</Lb>
            <div className="sv-row" style={{ marginTop: 8 }}>
              <Av l="D" colour="#7a3cff" /><Av l="Di" colour="#c2410c" /><Av l="P" colour="#0b7285" />
              <span className="sv-sm sv-fx">Designer · Director · Producer</span>
              <Tg col="#0f8f57">Approved</Tg>
            </div>
          </S>
          <S className="sv-c sv-t" s="4" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>BUDGET · PLANNED</Lb>
            <div className="sv-row"><Count at={4} to={1840000} pre="₹" /><span className="sv-sm sv-sp">of ₹21,00,000 wardrobe target</span></div>
            <Bar w={88} colour="#0f8f57" s="4" />
          </S>
        </div>
      </S>
    </>
  );
}

const TYPES = ['Feature film', 'Web series', 'TV commercial', 'Theatre', 'Live concert', 'Wedding'] as const;
const LOOKS = [
  { who: 'Captain Viktoria', looks: '3 looks', status: 'Ready', colour: '#7a3cff' },
  { who: 'Anya', looks: '2 looks', status: 'Idea', colour: '#c2410c' },
  { who: 'Dr. Orlov', looks: '2 looks', status: 'Ready', colour: '#0f8f57' },
  { who: 'Gala guest', looks: '1 look', status: 'Idea', colour: '#b3123f' },
  { who: 'The officer', looks: '2 looks', status: 'Idea', colour: '#0b7285' },
  { who: 'Singer', looks: '2 looks', status: 'Ready', colour: '#b45309' },
] as const;

export function MyPlan(): React.ReactElement {
  return (
    <>
      <Head l="MY SPACE" t="Plan a collection for movie" />
      <div className="sv-g2" style={{ gridTemplateColumns: '300px 1fr' }}>
        <div className="sv-col">
          <div className="sv-c">
            <Lb>NEW PROJECT · TITLE</Lb>
            <div className="sv-in" style={{ marginTop: 6 }}><Typed at={0} text="The Long Winter" /></div>
            <Lb style={{ marginTop: 12 }}>CONTENT TYPE</Lb>
            <S className="sv-row" s="1" style={{ flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {TYPES.map((x, i) => <Tg key={x} col={i === 0 ? '#7a3cff' : '#8a8576'} h={i === 0 ? '1' : undefined} c={i === 0 ? '1' : undefined}>{x}</Tg>)}
            </S>
          </div>
          <S className="sv-g3" s="2">
            <div className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}><Count at={2} to={24} /><div className="sv-sm">scenes</div></div>
            <div className="sv-c sv-t" style={css({ '--sv-c': '#c2410c' })}><Count at={2} to={6} /><div className="sv-sm">characters</div></div>
            <div className="sv-c sv-t" style={css({ '--sv-c': '#0f8f57' })}><Count at={3} to={12} /><div className="sv-sm">looks planned</div></div>
          </S>
          <S className="sv-c sv-t" s="4" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>PLANNED COST</Lb><Count at={4} to={1840000} pre="₹" />
            <Bar w={88} colour="#0f8f57" s="4" />
            <div className="sv-sm" style={{ marginTop: 4 }}>Budget ₹21,00,000 · left ₹2,60,000</div>
          </S>
        </div>
        <S className="sv-c" s="3">
          <Lb>LOOKS PER CHARACTER</Lb>
          <div className="sv-g3" style={{ marginTop: 8 }}>
            {LOOKS.map((x, i) => (
              <div key={x.who} style={{ transitionDelay: `${i * 0.1}s` }}>
                <Tile colour={x.colour} icon="user" height={110} />
                <div className="sv-h" style={{ marginTop: 5, fontSize: 11.5 }}>{x.who}</div>
                <div className="sv-row" style={{ gap: 6 }}><span className="sv-sm">{x.looks}</span><Tg col={x.status === 'Ready' ? '#0f8f57' : '#8a8576'}>{x.status}</Tg></div>
              </div>
            ))}
          </div>
        </S>
      </div>
    </>
  );
}

const LINES = [
  { t: '00:02', text: 'Maps cover the table. The candle is low.' },
  { t: '00:14', text: 'The river will freeze before the order arrives.' },
  { t: '00:31', text: 'Then we move at first light.' },
  { t: '00:47', text: 'Boots on ice. A long column of men.' },
] as const;

export function MyVideo(): React.ReactElement {
  return (
    <>
      <Head l="MY SPACE" t="Video transcription" />
      <div className="sv-c">
        <div className="sv-row">
          <Av l={<Ik n="play" />} colour="#e0364f" />
          <div className="sv-in sv-fx"><Typed at={0} text="rehearsal-war-room.mp4" /></div>
          <Btn c="1">Transcribe</Btn>
        </div>
        <div style={{ marginTop: 10 }}><Bar w={100} colour="#7a3cff" s="1" /></div>
      </div>
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 250px', marginTop: 10 }}>
        <div className="sv-c sv-stack">
          {LINES.map((l) => (
            <S key={l.t} className="sv-row" s="1">
              <span className="sv-mono" style={{ color: '#8a8576', width: 38 }}>{l.t}</span>
              <span className="sv-fx">{l.text}</span>
            </S>
          ))}
          <S className="sv-row" s="2" h="2" c="2">
            <span className="sv-mono" style={{ color: '#8a8576', width: 38 }}>01:05</span>
            <span className="sv-in sv-fx" style={{ minHeight: 28 }}><Typed at={2} text="Hold the line. Nobody crosses." /></span>
          </S>
        </div>
        <div className="sv-col">
          <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#7a3cff' })}>
            <Lb>EDIT A LINE</Lb>
            <div className="sv-sm" style={{ marginTop: 6 }}>Correct a line, or add one at the player’s time.</div>
          </S>
          <S className="sv-c" s="3">
            <Lb>FOLDER · REHEARSALS</Lb>
            <div className="sv-row" style={{ marginTop: 8, flexWrap: 'wrap' }}><Btn tone="l" c="3" h="3">Print</Btn><Btn tone="l">Save as PDF</Btn></div>
            <div className="sv-row" style={{ marginTop: 8 }}><Tick /><span className="sv-sm">Kept in Rehearsals.</span></div>
          </S>
        </div>
      </div>
    </>
  );
}

const CHARACTERS = [
  { name: 'Captain Viktoria', colour: '#7a3cff', role: 'Lead', scenes: 14 },
  { name: 'Anya', colour: '#c2410c', role: 'Supporting', scenes: 9 },
  { name: 'Dr. Orlov', colour: '#0f8f57', role: 'Supporting', scenes: 6 },
] as const;
const COSTUMES = [
  { n: 'Costume 1', scenes: 'Sc 1, 4', colour: '#7a3cff' },
  { n: 'Costume 2', scenes: 'Sc 9, 12', colour: '#1c2b4a' },
  { n: 'Costume 3', scenes: 'Sc 21', colour: '#8a1c2b' },
] as const;

export function MyCharacters(): React.ReactElement {
  return (
    <>
      <Head l="MY SPACE" t="Characters" r={<Tg col="#8a8576" s="0">From the script</Tg>} />
      <div className="sv-g2" style={{ gridTemplateColumns: '230px 1fr' }}>
        <div className="sv-col">
          {CHARACTERS.map((c, i) => (
            <S key={c.name} className="sv-c sv-t sv-row" h={i === 0 ? '0,1' : undefined} c={i === 0 ? '0' : undefined} style={css({ '--sv-c': c.colour })}>
              <Tile colour={c.colour} icon="user" height={54} width={44} />
              <div><div className="sv-h">{c.name}</div><div className="sv-sm">{c.role} · {c.scenes} scenes</div></div>
            </S>
          ))}
        </div>
        <div className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}>
          <div className="sv-tt" style={{ fontSize: 22 }}>Captain Viktoria</div>
          <S className="sv-row" s="1" style={{ margin: '10px 0', flexWrap: 'wrap', gap: 6 }}>
            <Tg col="#7a3cff">Age 42</Tg><Tg col="#c2410c">Female</Tg><Tg col="#b3123f">Casting: tall, forties</Tg><Tg col="#0b7285">Officer</Tg>
          </S>
          <S as="span" className="sv-lb" s="2">COSTUMES</S>
          <S className="sv-g3" s="2" style={{ marginTop: 6 }}>
            {COSTUMES.map((x) => (
              <div key={x.n}><Tile colour={x.colour} height={86} /><div className="sv-sm" style={{ textAlign: 'center' }}>{x.n} · {x.scenes}</div></div>
            ))}
          </S>
          <S className="sv-c" s="3" c="3" style={{ marginTop: 10, background: '#fff6e5', boxShadow: 'inset 0 0 0 1.5px #f1c36b' }}>
            <div className="sv-row"><Tg col="#b45309">Continuity</Tg><span className="sv-sm sv-fx">Costume 2 runs from day 3 into day 4. Should it change?</span></div>
          </S>
        </div>
      </div>
    </>
  );
}

const POINTS = [[36, 68], [60, 92], [60, 118], [60, 146], [60, 230]] as const;
const CHART = [['S', '36', '36', 'S', '46', '92'], ['M', '38', '38', 'M', '48', '98'], ['L', '40', '40', 'L', '50', '104'], ['XL', '42', '42', 'XL', '52', '110']] as const;
const MEASURES = [['Chest', 104], ['Waist', 92], ['Hip', 100], ['Sleeve', 64]] as const;

export function MySizes(): React.ReactElement {
  return (
    <>
      <Head l="DESIGN STUDIO" t="Measurements library" />
      <div className="sv-g2" style={{ gridTemplateColumns: '210px 1fr' }}>
        <div className="sv-c sv-t sv-row" style={css({ '--sv-c': '#7a3cff', justifyContent: 'center', height: 410, position: 'relative' })}>
          <svg viewBox="0 0 120 300" width="150" height="360" aria-hidden="true">
            <g fill="#e8e1f5" stroke="#7a3cff" strokeWidth="2"><circle cx="60" cy="28" r="18" /><path d="M36 56c10-6 38-6 48 0l10 80-14 6-4 70h-12l-4-60-4 60H48l-4-70-14-6z" /></g>
            {POINTS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill="#c2410c" />)}
          </svg>
        </div>
        <div className="sv-col">
          <S className="sv-c" s="1">
            <div className="sv-row"><Lb>THE STUDIO’S CHART</Lb><Tg col="#8a8576" className="sv-sp">Editable</Tg></div>
            <table>
              <thead><tr><th>Size</th><th>India</th><th>UK</th><th>US</th><th>EU</th><th>Chest cm</th></tr></thead>
              <tbody>
                {CHART.map((r) => <S as="tr" key={r[0]} h={r[0] === 'L' ? '1' : undefined}>{r.map((x, j) => <td key={j}>{x}</td>)}</S>)}
              </tbody>
            </table>
          </S>
          <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#c2410c' })}>
            <div className="sv-row"><span className="sv-lb sv-fx">CHARACTER</span><Tg col="#c2410c" c="2">Captain Viktoria</Tg></div>
            <div className="sv-g4" style={{ marginTop: 8 }}>
              {MEASURES.map(([m, v]) => (
                <div key={m}><div className="sv-sm">{m}</div><Count at={2} to={v} style={{ fontSize: 26 }} /><span className="sv-sm"> cm</span></div>
              ))}
            </div>
          </S>
          <S className="sv-c" s="3">
            <div className="sv-row">
              <Av l={<Ik n="doc" />} colour="#0f8f57" />
              <div className="sv-fx"><div className="sv-h">Measurement sheet · Captain Viktoria</div><div className="sv-sm">Every measurement on one page</div></div>
              <Btn tone="l">Export PDF</Btn><Btn c="3">Share with tailor</Btn>
            </div>
          </S>
        </div>
      </div>
    </>
  );
}
