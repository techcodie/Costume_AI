'use client';
/**
 * Notepad and proposals demo stages (his `D('pp', …)`), with sample content.
 * A note is tagged to a production and a character (no scene), its checklist
 * boxes are drawn, not ticked, and nothing says "synced". A proposal is
 * assembled from the production's records, with no "Draft with AI", and it
 * goes to the production house. His template library is the app's twelve.
 * His MOU (0187) is drafted from the studio's templates, not by a model: the
 * agreement is picked, the terms typed, five clauses drawn with a term left
 * out marked to be agreed, one clause edited and marked so, and shared.
 */
import { TEMPLATES } from '../../../lib/proposal-editor';

import { Btn, Head, Lb, S, Tg, Typed, css } from './stage';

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

/* A sample proposal: his A4 pages on the left, the clause check on the right. Nine of the fourteen clauses are
   present, Add puts a tenth in as starting text, and the score is the share present (lib/proposal-editor.ts CLAUSES). */
const CHECK = [['Scope & deliverables', true], ['Payment schedule', true], ['Revisions & approvals', true], ['Cancellation & kill fee', false]] as const;
const STATUS = [['Draft', '#8a8576', '0'], ['Saved', '#0e7490', '3'], ['Sent to Northlight Films', '#0f8f57', '4']] as const;

/** The compliance ring as the editor's panel draws it (components/proposal/ProposalSide.tsx `Ring`, his three levels). */
function Ring({ score, size }: { score: number; size: number }): React.ReactElement {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const col = score >= 80 ? '#0f8f57' : score >= 50 ? '#d98a00' : '#d6336c';
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef2f5" strokeWidth={6} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${((c * score) / 100).toFixed(1)} ${c.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="53%" textAnchor="middle" dominantBaseline="middle" fontSize={size / 3.2} fontWeight={700} fill="#1f1b2e" fontFamily="inherit">{score}</text>
    </svg>
  );
}

export function PpProposal(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 250px', height: 490 }}>
      <div className="sv-col" style={{ background: '#eef2f5', padding: 14, gap: 12, overflow: 'hidden' }}>
        <S className="sv-row" s="0" style={{ gap: 8 }}><Tg col="#0e7490" c="0" h="0">Production: The Long Winter</Tg><span className="sv-sm">started from its records</span></S>
        <div className="sv-c" style={{ background: '#fff', padding: '18px 22px', font: '400 12px/1.65 var(--sv-fb)', }}>
          <div className="sv-tt" style={{ fontSize: 20 }}>Feature film proposal</div>
          <div className="sv-sm">The Long Winter · prepared for Northlight Films</div>
          <Lb style={{ marginTop: 10 }}>OVERVIEW</Lb>
          <div style={{ minHeight: 40 }}><Typed at={1} text="Research, design, sourcing, stitching and fittings, in three stages from approval." /></div>
          <Lb style={{ marginTop: 6 }}>SCOPE OF WORK</Lb>
          <div>• Character looks and continuity · • Fabric and trim sourcing · • Fittings</div>
          <S s="2" style={{ marginTop: 8 }}><Lb>CANCELLATION &amp; KILL FEE</Lb><div className="sv-sm">If the production is cancelled after work begins, ___% of the fee is due…</div></S>
        </div>
        <S className="sv-c" s="1" style={{ background: '#fff', padding: '10px 22px', font: '400 12px/1.6 var(--sv-fb)' }}>
          <span className="sv-sm">Page 2 · the timeline moved here when page 1 ran over</span>
        </S>
      </div>
      <div className="sv-col">
        <div className="sv-c sv-t" style={css({ '--sv-c': '#0e7490' })}>
          <Lb>COMPLIANCE</Lb>
          <div className="sv-row" style={{ marginTop: 8, gap: 10 }}>
            <S as="span" v="0-1"><Ring score={64} size={54} /></S>
            <S as="span" v="2-"><Ring score={71} size={54} /></S>
            <span className="sv-sm">the share of the 14 clauses found by their headings</span>
          </div>
          {CHECK.map(([label, present]) => (
            <div key={label} className="sv-row" style={{ marginTop: 7, justifyContent: 'space-between' }}>
              <span className="sv-sm" style={{ color: '#1f1b2e' }}>{label}</span>
              {present ? <Tg col="#0f8f57">✓</Tg> : <span className="sv-row" style={{ gap: 6 }}><S as="span" v="0-2"><Btn c="2" h="2" colour="#0e7490">Add</Btn></S><S as="span" s="2"><Tg col="#0f8f57">✓</Tg></S></span>}
            </div>
          ))}
        </div>
        <S className="sv-c" s="3"><Btn tone="c1" colour="#0e7490" c="3" h="3" style={{ width: '100%' }}>Save draft</Btn><div className="sv-sm" style={{ marginTop: 6 }}>The printed proposal is this document</div></S>
        <S className="sv-c sv-t" s="4" style={css({ '--sv-c': '#0f8f57' })}>
          <Btn tone="c1" colour="#0f8f57" c="4" h="4" style={{ width: '100%' }}>Send to Northlight Films</Btn>
          <div className="sv-sm" style={{ marginTop: 6 }}>Emailed with a link; read-only from now on</div>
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

/* His template library: the app's twelve (lib/proposal-editor.ts TEMPLATES), their names, kinds and swatches. */
export function PpTemplates(): React.ReactElement {
  const pick = 'period';
  return (
    <div className="sv-col" style={{ height: 490, gap: 12 }}>
      <Head l="SEND PROPOSAL" t="Templates" r={<span className="sv-sm">Filled from the production’s records</span>} />
      <S className="sv-g3" s="0" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
        {TEMPLATES.map((t) => (
          <S key={t.key} className={t.key === pick ? 'sv-c sv-t' : 'sv-c'} h={t.key === pick ? '1' : undefined} c={t.key === pick ? '1' : undefined} style={css({ '--sv-c': '#0e7490', padding: 8 })}>
            <span style={{ display: 'block', height: 34, borderRadius: 6, background: t.colour }} />
            <div className="sv-h" style={{ fontSize: 12, marginTop: 6 }}>{t.name}</div>
            <div className="sv-sm">{t.kind}</div>
          </S>
        ))}
      </S>
      <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#0e7490', font: '400 12px/1.6 var(--sv-fb)' })}>
        <div className="sv-tt" style={{ fontSize: 18 }}>Period drama proposal</div>
        <div className="sv-sm">The Long Winter · prepared for Northlight Films</div>
        <div style={{ marginTop: 4 }}>Period research and reference dossier · Fabric and trim authentication · Cast: 6 characters</div>
      </S>
      <S className="sv-row" s="3" style={{ gap: 8 }}><Btn colour="#0e7490" c="3" h="3">Save draft</Btn><span className="sv-sm">Nothing is stored until you save</span></S>
    </div>
  );
}

/* A sample MOU: his three agreements, his five clauses, and the words the templates draw from the sample terms. */
const MOU_KINDS = ['Designer ↔ Production house', 'Tailor ↔ Designer', 'Vendor supply'] as const;
const MOU_TERMS = [['Fee', '₹4,50,000'], ['Advance', '30%'], ['Delivered by', '12 March'], ['If it slips', '1% a day, up to 10%']] as const;
const MOU_CLAUSES = [
  ['PARTIES', 'Saffron Lane Studio (“Designer”) and Northlight Films (“Production House”), for the production The Long Winter.'],
  ['SCOPE OF WORK', 'The Designer will design the costumes and see them made: forty period costumes for the lead cast.'],
  ['FEE AND PAYMENT', '30% of the fee (₹1,35,000) is paid as an advance before work starts, and the balance (₹3,15,000) within [to be agreed] days of delivery.'],
  ['TIMELINE AND DELIVERY', 'Work starts on 4 January and is delivered by 12 March. After a grace period of 3 days, the fee is reduced by 1% for each day of delay, up to 10%.'],
  ['CONFIDENTIALITY', 'Both parties keep the script and the designs confidential, and use them only for this work.'],
] as const;

export function PpMou(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '230px 1fr', height: 490 }}>
      <div className="sv-col" style={{ gap: 10 }}>
        <div className="sv-c">
          <Lb>THE AGREEMENT</Lb>
          {MOU_KINDS.map((k, i) => (
            <S key={k} className="sv-in" h={i === 0 ? '0' : undefined} c={i === 0 ? '0' : undefined}
              style={css({ minHeight: 28, marginTop: 6, ...(i === 0 ? { background: '#0e7490', color: '#fff' } : {}) })}><span className="sv-sm" style={i === 0 ? { color: '#fff' } : undefined}>{k}</span></S>
          ))}
        </div>
        <S className="sv-c" s="1" h="1">
          <Lb>THE TERMS</Lb>
          <div className="sv-in" style={{ minHeight: 44, alignItems: 'flex-start', marginTop: 6 }}><Typed at={1} text="Forty period costumes for the lead cast, fitted, one spare set each." /></div>
          {MOU_TERMS.map(([k, v]) => <div key={k} className="sv-row" style={{ justifyContent: 'space-between', marginTop: 6 }}><span className="sv-sm">{k}</span><b className="sv-sm" style={{ color: '#1f1b2e' }}>{v}</b></div>)}
        </S>
        <S className="sv-c sv-t" s="4" style={css({ '--sv-c': '#0f8f57' })}>
          <Lb>SHARE WITHIN THE TEAM</Lb>
          <div className="sv-row" style={{ gap: 6, marginTop: 6 }}><Tg col="#7a3cff">Asha</Tg><Tg col="#c2410c">Ravi</Tg></div>
          <Btn tone="c1" colour="#0f8f57" c="4" h="4" style={{ width: '100%', marginTop: 8 }}>Share for review</Btn>
        </S>
      </div>
      <div className="sv-col" style={{ background: '#eef2f5', padding: 14, gap: 8, overflow: 'hidden' }}>
        <S className="sv-c" s="2" style={{ background: '#fff', padding: '14px 20px', font: '400 11.5px/1.55 var(--sv-fb)' }}>
          <div className="sv-tt" style={{ fontSize: 18 }}>Saffron Lane Studio and Northlight Films · MOU</div>
          <div className="sv-sm" style={{ color: '#d98a00' }}>One term is still to be agreed</div>
          {MOU_CLAUSES.map(([heading, body], i) => (
            <S key={heading} s="2" style={css({ marginTop: 8, transitionDelay: `${i * 0.15}s` })}>
              <div className="sv-row" style={{ gap: 8 }}>
                <Lb>{heading}</Lb>
                {heading === 'CONFIDENTIALITY' ? <Tg col="#d98a00" s="3">Edited</Tg> : null}
              </div>
              {heading === 'CONFIDENTIALITY' ? (
                <>
                  <S as="span" v="2" style={css({ color: '#1f1b2e' })}>{body}</S>
                  <S as="span" v="3-" h="3" c="3" style={css({ color: '#1f1b2e' })}>Both parties keep the script and the designs confidential for two years; the Designer may show them in a portfolio after release.</S>
                </>
              ) : <div style={{ color: '#1f1b2e' }}>{body}</div>}
            </S>
          ))}
        </S>
        <div className="sv-sm" style={{ color: '#8a8576' }}>Drafts are for review. Have a lawyer check any agreement before it is signed.</div>
      </div>
    </div>
  );
}
