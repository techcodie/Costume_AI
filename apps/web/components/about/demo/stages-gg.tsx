'use client';
/**
 * Freelance gigs' demo stages (his `D('gg', …)`), with sample content. An
 * application is a name and a message, never a rate or a city; nothing
 * matches gigs to a person; an applicant sees the status on the card, not a
 * notification. His Leads pipeline and Wish list are not built and have no
 * stage (lib/demo-studio.ts).
 */
import { Av, Btn, Count, Lb, S, Tg, Tile, Typed, css } from './stage';

const APPLICANTS = [['Lakshmi Works', 'Done zardozi on period coats before.', '#7a3cff'], ['Hasan Karigar', 'Free from the second week.', '#c2410c'], ['Zari House', 'Two of us can start.', '#0f8f57']] as const;

export function GgHire(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 1fr', height: 490 }}>
      <div className="sv-c sv-t" style={css({ '--sv-c': '#a21caf' })}>
        <Lb>POST A REQUIREMENT</Lb>
        <div className="sv-in" style={{ minHeight: 90, alignItems: 'flex-start', marginTop: 8 }}><Typed at={0} text="Need two experienced embroiderers for zardozi work on 6 coats. 3 weeks, Mumbai." /></div>
        <S className="sv-g2" s="1" style={{ marginTop: 10 }}>
          {[['Pay', '₹60,000'], ['Starts', '12 March'], ['City', 'Mumbai'], ['Role', 'Embroiderer']].map(([k, v]) => <div key={k} className="sv-in" style={{ minHeight: 30 }}><span className="sv-sm">{k}</span><b className="sv-fx">{v}</b></div>)}
        </S>
        <Btn tone="c1" colour="#a21caf" s="1" c="1" style={{ marginTop: 12 }}>Post requirement</Btn>
      </div>
      <div className="sv-col">
        <div className="sv-c"><Lb>APPLICATIONS</Lb><Count at={2} to={12} style={{ marginLeft: 10 }} /></div>
        {APPLICANTS.map(([name, note, col], i) => (
          <S key={name} className="sv-c sv-t sv-row" s="2" c={i === 0 ? '3' : undefined} h={i === 0 ? '3' : undefined} style={css({ '--sv-c': col, transitionDelay: `${i * 0.2}s` })}>
            <Av l={name.charAt(0)} colour={col} />
            <div className="sv-fx"><div className="sv-h">{name}</div><div className="sv-sm">{note}</div></div>
            {i === 0 ? <Tg col="#0f8f57" s="3">Hired</Tg> : i === 1 ? <Tg col="#7a3cff" s="3">Shortlisted</Tg> : null}
          </S>
        ))}
      </div>
    </div>
  );
}

const GIGS = [['Stitch 10 officer coats', 'The Long Winter · Tailor · Mumbai', '#7a3cff'], ['Alterations on set', 'Monsoon Films · Tailor · Pune', '#0f8f57']] as const;

export function GgFind(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 1fr', height: 490 }}>
      <div className="sv-c sv-t" style={css({ '--sv-c': '#a21caf' })}>
        <Lb>OFFER YOUR SERVICES</Lb>
        <div className="sv-row" style={{ marginTop: 8 }}><Av l="R" colour="#a21caf" /><div><div className="sv-h">Raj · Tailor</div><div className="sv-sm">Mumbai · 14 years · available</div></div></div>
        <S className="sv-row" s="0" style={{ flexWrap: 'wrap', gap: 6, marginTop: 10 }}><Tg col="#7a3cff">Uniforms</Tg><Tg col="#c2410c">Greatcoats</Tg><Tg col="#0f8f57">Alterations</Tg></S>
        <div className="sv-g3" style={{ marginTop: 10 }}>{['#8a5a1a', '#1c2b4a', '#6b7a5e'].map((c) => <Tile key={c} colour={c} height={84} />)}</div>
        <div className="sv-row" style={{ marginTop: 10 }}><span className="sv-mono">₹1,200 / day</span></div>
      </div>
      <div className="sv-col">
        <Lb style={{ '--sv-c': '#a21caf' }}>HIRING · TAILOR · MUMBAI</Lb>
        {GIGS.map(([title, line, col], i) => (
          <S key={title} className="sv-c sv-t" s="1" style={css({ '--sv-c': col, transitionDelay: `${i * 0.25}s` })}>
            <div className="sv-h">{title}</div><div className="sv-sm">{line}</div>
            <div className="sv-row" style={{ marginTop: 8 }}>
              <Btn tone="c1" colour={col} c={i === 0 ? '2' : undefined} h={i === 0 ? '2' : undefined}>Send to dashboard</Btn>
              {i === 0 ? <Tg col="#0f8f57" s="2">Applied · New</Tg> : null}
            </div>
          </S>
        ))}
        <S className="sv-c" s="3" style={{ background: '#e8f7ee', boxShadow: 'inset 0 0 0 1.5px #7fcba1' }}>
          <div className="sv-row"><span className="sv-h sv-fx">Your applications · Stitch 10 officer coats</span><Tg col="#0f8f57">Hired</Tg></div>
        </S>
      </div>
    </div>
  );
}
