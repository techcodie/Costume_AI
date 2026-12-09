'use client';
/**
 * Freelance gigs' demo stages (his `D('gg', …)`), with sample content. An
 * application is a name and a message, never a rate or a city; nothing
 * matches gigs to a person; an applicant sees the status on the card, not a
 * notification. His Leads is a studio's own pipeline (0185): four columns,
 * a card moved by its lead, each column's total and Won this month added up
 * from the leads; a lead with no value says so. His Wish list (0186) gathers
 * what was hearted in the shop, the marketplace and gigs: a gig's pay is words
 * and is counted as no price, a rental's day rate is shown and never added, and
 * the move into a production's budget says how many items it added.
 */
import { Av, Btn, Count, Head, Ik, Lb, S, Tg, Tile, Typed, css } from './stage';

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

/* His Leads board: New, Contacted, Quoted and Won, a card that moves along them, and Won this month adding up. */
const LEAD_COLS = [['New', '#7a3cff'], ['Contacted', '#c2410c'], ['Quoted', '#1c2b4a'], ['Won', '#0f8f57']] as const;
const STANDING: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  New: [['Ad film', 'Kesar Foods', '₹1,20,000']],
  Contacted: [['Web series', 'Monsoon Originals', 'No value yet']],
  Quoted: [],
  Won: [['Music video', 'Raag Records', '₹4,50,000']],
};
/** The lead the demo follows: in New when it arrives, then Quoted, then Won. */
const ARRIVES: Readonly<Record<string, string>> = { New: '1', Quoted: '2', Won: '3-' };

export function GgLeads(): React.ReactElement {
  return (
    <div className="sv-col" style={{ height: 490, gap: 12 }}>
      <Head l="FREELANCE GIGS" t="Leads" r={(
        <S as="span" className="sv-row" s="3" style={{ gap: 8 }}><Lb>WON THIS MONTH</Lb><Count at={3} from={450000} to={650000} pre="₹" /></S>
      )} />
      <div className="sv-g3" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, flex: 1 }}>
        {LEAD_COLS.map(([col, colour], i) => (
          <S key={col} className="sv-c sv-col" s="0" style={css({ gap: 8, transitionDelay: `${i * 0.12}s` })}>
            <div className="sv-row" style={{ justifyContent: 'space-between' }}><Lb style={{ '--sv-c': colour }}>{col.toUpperCase()}</Lb><Tg col={colour}>{col}</Tg></div>
            {(STANDING[col] ?? []).map(([title, client, value]) => (
              <div key={title} className="sv-c sv-t" style={css({ '--sv-c': colour })}>
                <div className="sv-h" style={{ fontSize: 12 }}>{title} · {client}</div>
                <div className={value.startsWith('₹') ? 'sv-mono' : 'sv-sm'}>{value}</div>
              </div>
            ))}
            {ARRIVES[col] === undefined ? null : (
              <S className="sv-c sv-t" v={ARRIVES[col]} h={col === 'Quoted' ? '2' : undefined} c={col === 'Quoted' ? '2' : col === 'New' ? '1' : undefined}
                style={css({ '--sv-c': '#a21caf' })}>
                <div className="sv-h" style={{ fontSize: 12 }}>{col === 'New' ? <Typed at={1} text="Feature film · Northlight Films" /> : 'Feature film · Northlight Films'}</div>
                <div className="sv-mono">₹2,00,000</div>
              </S>
            )}
          </S>
        ))}
      </div>
      <S className="sv-row" s="2" style={{ gap: 8 }}>
        <Btn tone="l" c="2">Quoted →</Btn><span className="sv-sm">Drag a card to the next column, or use its buttons</span>
      </S>
    </div>
  );
}

/* Sample hearted things: title, where it was hearted, the price as the list says it, and whether it is added up. */
const WISHED = [
  ['Banarasi silk, six metres', 'Marketplace', '₹12,500', true, '#7a3cff'],
  ['Silk stole', 'Shop', '₹2,200', true, '#c2410c'],
  ['Zardozi lehenga', 'Marketplace', '₹9,000', true, '#7a3cff'],
  ['Period sherwani', 'Marketplace', '₹800 a day', false, '#7a3cff'],
  ['Embroidery artist · Wedding sequence', 'Freelance gigs', 'No price · pay ₹2,500 a day', false, '#a21caf'],
] as const;

export function GgWishlist(): React.ReactElement {
  return (
    <div className="sv-col" style={{ height: 490, gap: 12 }}>
      <Head l="FREELANCE GIGS" t="Wish list" r={(
        <S as="span" className="sv-row" s="0" style={{ gap: 8 }}>
          {['Shop', 'Marketplace', 'Gigs'].map((w, i) => (
            <S key={w} as="span" className="sv-row" h="0" c={i === 1 ? '0' : undefined} style={css({ gap: 4, color: '#a21caf' })}><Ik n="heart" /><span className="sv-sm">{w}</span></S>
          ))}
        </S>
      )} />
      <div className="sv-g2" style={{ gridTemplateColumns: '1.6fr 1fr', gap: 12, flex: 1 }}>
        <div className="sv-col" style={{ gap: 8 }}>
          {WISHED.map(([title, from, price, counted, colour], i) => (
            <S key={title} className="sv-c sv-t sv-row" s="1" style={css({ '--sv-c': colour, gap: 10, transitionDelay: `${i * 0.12}s`, opacity: counted ? 1 : 0.75 })}>
              <span style={{ color: '#a21caf' }}><Ik n="heart" /></span>
              <div className="sv-fx">
                <div className="sv-h" style={{ fontSize: 12.5 }}>{title}</div>
                <div className="sv-row" style={{ gap: 6 }}>
                  <span className="sv-sm">{from}</span>
                  {counted ? <Tg col="#0f8f57" s="3">In Monsoon Letters budget</Tg> : null}
                </div>
              </div>
              <div className={counted ? 'sv-mono' : 'sv-sm'}>{price}</div>
            </S>
          ))}
        </div>
        <S className="sv-c sv-col" s="2" h="2" style={css({ gap: 8 })}>
          <Lb>RUNNING TOTAL</Lb>
          <Count at={2} to={23700} pre="₹" />
          <div className="sv-sm">Five items, three added up</div>
          <div className="sv-sm">One has no price, not added</div>
          <div className="sv-sm">One rental priced by the day, not added</div>
          <S className="sv-col" s="3" style={{ gap: 8, marginTop: 'auto' }}>
            <div className="sv-in" style={{ minHeight: 30 }}><span className="sv-sm">Production</span><b className="sv-fx">Monsoon Letters</b></div>
            <Btn tone="c1" colour="#a21caf" c="3" h="3">Move three items to the budget</Btn>
            <div className="sv-sm" style={{ color: '#0f8f57' }}>Three items added to Monsoon Letters budget.</div>
          </S>
        </S>
      </div>
    </div>
  );
}
