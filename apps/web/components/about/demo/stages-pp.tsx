'use client';
/**
 * Notepad and proposals demo stages (his `D('pp', …)`), with sample content.
 * A note is tagged to a production and a character (no scene), its checklist
 * boxes are drawn, not ticked, and nothing says "synced". A proposal is
 * assembled from the production's records, with no "Draft with AI", and it
 * goes to the production house, whose answer is the status. His proposal
 * templates and MOU are not built and have no stage (lib/demo-studio.ts).
 */
import { Av, Btn, Head, Lb, S, Tg, Typed, css } from './stage';

const NOTES = [['Day 3 · Market scene', 'Today'], ['Fitting · Viktoria', 'Yesterday'], ['Props to buy', 'Mon']] as const;

export function PpNotepad(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '220px 1fr', height: 490 }}>
      <div className="sv-col">
        <Head l="NOTEPAD" t="My notes" />
        <Btn s="0" c="0" h="0" style={{ alignSelf: 'flex-start' }}>+ New note</Btn>
        {NOTES.map(([title, when], i) => (
          <div key={title} className={i === 0 ? 'sv-c sv-t' : 'sv-c'} style={css({ '--sv-c': '#0e7490' })}><div className="sv-h">{title}</div><div className="sv-sm">{when}</div></div>
        ))}
      </div>
      <div className="sv-c" style={{ background: 'repeating-linear-gradient(#fff 0 27px,#eef2f5 27px 28px)', padding: '16px 20px', font: '500 13px/28px var(--sv-fb)' }}>
        <div className="sv-row">
          <span className="sv-tt" style={{ fontSize: 22 }}>Day 3 · Market scene</span>
          <S as="span" className="sv-sp" s="3"><Tg col="#7a3cff">The Long Winter</Tg> <Tg col="#c2410c">Viktoria</Tg></S>
        </div>
        <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>
          <Typed at={1} text={'• Coat needs a lint roll before every take\n• Anya’s scarf is too bright, swap to grey\n• Extra buttons in the left pocket'} />
        </div>
        <S s="2" style={{ marginTop: 8 }}>
          <Lb>AS A CHECKLIST</Lb>
          {['Steam the officer coats', 'Bring spare boots', 'Photograph continuity'].map((x) => (
            <div key={x} className="sv-row"><i className="sv-sw1" style={{ width: 16, height: 16, borderRadius: 5, background: '#fff' }} /><span>{x}</span></div>
          ))}
        </S>
        <S className="sv-row" s="4" style={{ marginTop: 12 }}><Tg col="#0f8f57">Saved</Tg><span className="sv-sm">In your studio, in any browser you sign in from</span></S>
      </div>
    </div>
  );
}

const FIGURES = [['Looks', '38'], ['Scenes', '14'], ['Budget', '₹18.4 lakh']] as const;
const STATUS = [['Draft', '#8a8576', '0'], ['Sent', '#0f8f57', '3'], ['Accepted by Northlight Films', '#c2410c', '4']] as const;

export function PpProposal(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 240px', height: 490 }}>
      <div className="sv-c" style={{ padding: '16px 20px' }}>
        <div className="sv-row"><span className="sv-lb sv-fx">PROPOSAL</span><Tg col="#0e7490" c="0" h="0">Production: The Long Winter</Tg></div>
        <div style={{ marginTop: 12, font: '400 12.5px/1.7 var(--sv-fb)' }}>
          <div className="sv-tt">Costume proposal · The Long Winter</div>
          <S className="sv-g3" s="1" style={{ margin: '6px 0 10px' }}>
            {FIGURES.map(([k, v]) => <div key={k} className="sv-c sv-t" style={css({ '--sv-c': '#0e7490' })}><Lb>{k}</Lb><b className="sv-big" style={{ fontSize: 24 }}>{v}</b><div className="sv-sm">from its records</div></div>)}
          </S>
          <S s="2">
            <Lb>YOUR NOTE</Lb>
            <div className="sv-in" style={{ minHeight: 60, alignItems: 'flex-start', marginTop: 6 }}><Typed at={2} text="Research, design, sourcing, stitching and fittings, in three stages from approval." /></div>
            <div className="sv-row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 6 }}><Tg col="#0f8f57">Characters ✓</Tg><Tg col="#0f8f57">References ✓</Tg><Tg col="#8a8576">Tailors off</Tg><Tg col="#0f8f57">Timeline ✓</Tg></div>
          </S>
        </div>
      </div>
      <div className="sv-col">
        <S className="sv-c sv-t" s="3" style={css({ '--sv-c': '#0f8f57' })}>
          <Lb>SEND TO</Lb>
          <div className="sv-row" style={{ marginTop: 8 }}><Av l="N" colour="#7a3cff" /><span className="sv-sm sv-fx" style={{ color: '#1f1b2e' }}>Northlight Films · production house</span></div>
          <Btn tone="c1" colour="#0e7490" c="3" style={{ marginTop: 12, width: '100%' }}>Send to Northlight Films</Btn>
          <div className="sv-sm" style={{ marginTop: 6 }}>Emailed with a link to the printed proposal</div>
        </S>
        <div className="sv-c">
          <Lb>STATUS</Lb>
          {STATUS.map(([label, col, at]) => (
            <S key={label} className="sv-row" s={at} style={{ marginTop: 8 }}><span className="sv-dot" style={css({ '--sv-c': col })} /><span className="sv-sm" style={{ color: '#1f1b2e' }}>{label}</span></S>
          ))}
        </div>
      </div>
    </div>
  );
}
