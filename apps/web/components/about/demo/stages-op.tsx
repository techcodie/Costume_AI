'use client';
/**
 * Operations' demo stages (his `D('op', …)`), with sample content. The tax
 * on a line is drawn at the rate the user typed, as the app computes it; no
 * category fills itself; there are no project books, no "issue to scene"
 * and no ready-made purchase order; only houses carry a star rating.
 */
import { Av, Bar, Btn, Count, Head, Lb, S, Tg, Tick, Typed, css } from './stage';

const CATEGORIES = [['Fabric', 72, '#7a3cff', '₹6.4L'], ['Tailoring', 54, '#c2410c', '₹4.1L'], ['Embroidery', 38, '#0f8f57', '₹2.7L'], ['Travel', 14, '#0b7285', '₹0.9L']] as const;

export function OpBilling(): React.ReactElement {
  return (
    <>
      <Head l="OPERATIONS" t="Billing and expenses" />
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 280px' }}>
        <div className="sv-col">
          <div className="sv-c">
            <Lb>THIS MONTH BY CATEGORY</Lb>
            {CATEGORIES.map(([name, w, c, v]) => (
              <div key={name} className="sv-row" style={{ marginTop: 9 }}>
                <span className="sv-sm" style={{ width: 130 }}>{name}</span><div className="sv-fx"><Bar w={w} colour={c} s="0" /></div>
                <span className="sv-mono" style={{ width: 44, textAlign: 'right' }}>{v}</span>
              </div>
            ))}
          </div>
          <S className="sv-c sv-t" s="1" style={css({ '--sv-c': '#0b7285' })}>
            <Lb>ADD EXPENSE</Lb>
            <div className="sv-g3" style={{ marginTop: 8 }}>
              <div className="sv-in"><span className="sv-sm">Amount</span><b className="sv-fx"><Typed at={1} text="₹4,200" /></b></div>
              <div className="sv-in"><span className="sv-sm">Paid to</span><b className="sv-fx">Zari House</b></div>
              <S className="sv-in" c="1"><span className="sv-sm">Category</span><b className="sv-fx">Embroidery ▾</b></S>
            </div>
            <S className="sv-row" s="2" style={{ marginTop: 8 }}><Tg col="#7a3cff">The Long Winter</Tg><Tg col="#c2410c">Scene 9</Tg><Tg col="#b3123f">Viktoria</Tg></S>
          </S>
        </div>
        <div className="sv-col">
          <S className="sv-c sv-t" s="3" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>THE LONG WINTER · PAID SO FAR</Lb>
            <div className="sv-row"><Count at={3} to={1840000} pre="₹" /></div>
            <Bar w={88} colour="#0f8f57" s="3" />
            <div className="sv-sm" style={{ marginTop: 4 }}>of ₹21,00,000 allocated · from paid invoices</div>
          </S>
          <S className="sv-c" s="3"><div className="sv-row"><Tg col="#0f8f57">Within budget</Tg><span className="sv-sm sv-fx">Marked Over budget once paid or planned passes the allocation.</span></div></S>
        </div>
      </div>
    </>
  );
}

const PURCHASE = [['Charcoal wool', '24 m', '₹380', '₹9,120'], ['Brass buttons', '60 pc', '₹9', '₹540'], ['Lining', '20 m', '₹120', '₹2,400']] as const;
const SALES = [['Winter 1941 tee', '200', '₹482', '₹96,400'], ['Winter 1941 tote', '100', '₹210', '₹21,000']] as const;

export function OpVouchers(): React.ReactElement {
  return (
    <>
      <div className="sv-row" style={{ marginBottom: 10 }}>
        <span className="sv-tabs"><S as="span" h="0">Voucher</S><S as="span" h="1">Purchase invoice</S><S as="span" h="2">Tax invoice</S><S as="span" h="3">Overview</S></span>
      </div>
      <S v="0-0" className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}>
        <Lb>PAYMENT VOUCHER</Lb>
        <div className="sv-g2" style={{ marginTop: 8 }}>
          {[['Paid to', 'Imran Tailors'], ['Production', 'The Long Winter'], ['Mode', 'Bank transfer'], ['Amount', '₹85,000']].map(([k, v]) => (
            <div key={k} className="sv-in"><span className="sv-sm">{k}</span><b className="sv-fx">{v}</b></div>
          ))}
        </div>
        <div className="sv-row" style={{ marginTop: 10 }}><Btn tone="c1" colour="#7a3cff" c="0">Save voucher</Btn><Tg col="#0f8f57">Purpose: tailoring, Costume 2</Tg></div>
      </S>
      <S v="1-1" className="sv-c sv-t" style={css({ '--sv-c': '#c2410c' })}>
        <Lb>PURCHASE INVOICE · LAKSHMI FABRICS</Lb>
        <table style={{ marginTop: 6 }}>
          <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>GST %</th><th>Amount</th></tr></thead>
          <tbody>{PURCHASE.map((r) => <S as="tr" key={r[0]} s="1"><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td>5</td><td>{r[3]}</td></S>)}</tbody>
        </table>
        <div className="sv-row" style={{ marginTop: 8 }}><span className="sv-sm sv-fx">GST at the 5% you typed · CGST + SGST</span><span className="sv-mono">₹603</span><S as="b" className="sv-big" c="1" style={{ fontSize: 24 }}>₹12,663</S></div>
      </S>
      <S v="2-2" className="sv-c sv-t" style={css({ '--sv-c': '#0f8f57' })}>
        <Lb>TAX INVOICE · NORTHLIGHT FILMS</Lb>
        <table style={{ marginTop: 6 }}>
          <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>GST %</th><th>Amount</th></tr></thead>
          <tbody>{SALES.map((r) => <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td>12</td><td>{r[3]}</td></tr>)}</tbody>
        </table>
        <div className="sv-row" style={{ marginTop: 8 }}><span className="sv-sm sv-fx">GST at the 12% you typed</span><span className="sv-mono">₹14,088</span><S as="b" className="sv-big" c="2" style={{ fontSize: 24 }}>₹1,31,488</S></div>
      </S>
      <S v="3" className="sv-c">
        <Lb>BILLING OVERVIEW · THIS MONTH</Lb>
        {[['Sales', 'Tax invoices', '₹1,31,488', '#0f8f57'], ['Purchases', 'Purchase invoices', '₹12,663', '#c2410c'], ['Expenses', 'Recorded expenses', '₹4,200', '#b3123f']].map(([k, v, amount, col], i) => (
          <S key={k} className="sv-row sv-c" s="3" style={{ marginTop: 8, padding: 9, transitionDelay: `${i * 0.2}s` }}>
            <span className="sv-mono" style={{ width: 80 }}>{k}</span><span className="sv-h sv-fx">{v}</span><b style={{ color: col }}>{amount}</b>
          </S>
        ))}
        <div className="sv-row" style={{ marginTop: 12 }}><span className="sv-lb sv-fx">SALES THIS MONTH</span><Count at={3} to={131488} pre="₹" /></div>
      </S>
    </>
  );
}

const STOCK = [['Charcoal wool', 'Fabric', 'm', '24', '10'], ['Brass buttons', 'Trim', 'pc', '60', '40'], ['Navy twill', 'Fabric', 'm', '38', '20'], ['Gold zari thread', 'Trim', 'reels', '4', '10']] as const;

export function OpInventory(): React.ReactElement {
  return (
    <>
      <Head l="OPERATIONS" t="Inventory" r={<Btn s="1" c="1">Send to a workshop</Btn>} />
      <div className="sv-c">
        <table>
          <thead><tr><th>Product</th><th>Category</th><th>Quantity</th><th>Minimum</th><th /></tr></thead>
          <tbody>
            {STOCK.map((r, i) => (
              <S as="tr" key={r[0]} h={i === 0 ? '1' : undefined}>
                <td><b>{r[0]}</b></td><td>{r[1]}</td>
                <td>{i === 0 ? <Count at={1} from={24} to={12} className="" style={{ color: '#b3123f' }} /> : <b>{r[3]}</b>} {r[2]}</td>
                <td>{r[4]}</td>
                <td>{i === 3 ? <Tg col="#b3123f" s="2">Below MOQ</Tg> : null}</td>
              </S>
            ))}
          </tbody>
        </table>
      </div>
      <div className="sv-g2" style={{ marginTop: 12 }}>
        <S className="sv-c sv-t" s="1" style={css({ '--sv-c': '#7a3cff' })}>
          <Lb>SENT TO A WORKSHOP</Lb>
          <div className="sv-h" style={{ marginTop: 6 }}>12 m charcoal wool → Imran Tailors</div>
          <div className="sv-sm">Earmarked from your stock</div>
        </S>
        <S className="sv-c sv-t" s="3" style={css({ '--sv-c': '#0f8f57' })}>
          <Lb>RESTOCK NEEDED</Lb>
          <div className="sv-h" style={{ marginTop: 6 }}>Gold zari thread is below its minimum</div>
          <div className="sv-row" style={{ marginTop: 8 }}><Btn tone="l">Vendors →</Btn><Btn tone="c1" colour="#0f8f57" c="3">+ Create PO</Btn></div>
        </S>
      </div>
    </>
  );
}

const HOUSES = [['Northlight Films', 'Mumbai · Feature films', '4.6', '#0b7285'], ['Studio Kranti', 'Pune · Web series', '4.4', '#c2410c'], ['Monsoon Films', 'Mumbai · Ad films', '4.8', '#0f8f57'], ['Meher Pictures', 'Kolkata · Period drama', '4.5', '#b3123f'], ['Sagar Talkies', 'Hyderabad · Feature films', '4.2', '#7a3cff'], ['Coastline Studio', 'Kochi · OTT originals', '4.7', '#b45309']] as const;

export function OpDirectory(): React.ReactElement {
  return (
    <>
      <div className="sv-row" style={{ marginBottom: 10 }}>
        <span className="sv-tabs"><S as="span" className="sv-on" h="0">Production houses</S><S as="span" h="0">Clients</S><S as="span" h="0">Tailors</S><S as="span" h="0">Vendors</S></span>
        <div className="sv-in sv-fx"><Typed at={1} text="Mumbai" /></div>
      </div>
      <div className="sv-g3">
        {HOUSES.map(([name, line, rating, col], i) => (
          <S key={name} className="sv-c sv-t" x={i === 1 || i === 3 || i === 4 || i === 5 ? '1-' : undefined} c={i === 0 ? '2' : undefined} h={i === 0 ? '2' : undefined} style={css({ '--sv-c': col })}>
            <div className="sv-row"><Av l={name.charAt(0)} colour={col} /><div><div className="sv-h">{name}</div><div className="sv-sm">{line}</div></div></div>
            <div className="sv-row" style={{ marginTop: 8 }}><Tg col="#b45309">★ {rating} · your rating</Tg></div>
          </S>
        ))}
      </div>
      <S className="sv-c" v="2-" style={{ marginTop: 12 }}>
        <div className="sv-row">
          <div className="sv-fx">
            <Lb>PRODUCTION HOUSE</Lb><div className="sv-tt" style={{ margin: '2px 0' }}>Northlight Films</div>
            <div className="sv-sm">About · Projects · People · Costume stats · Payments</div>
          </div>
          <Btn tone="c1" colour="#0f8f57" s="3" c="3">Add project</Btn>
        </div>
      </S>
      <S className="sv-row" s="3" style={{ marginTop: 8 }}><Tick /><span className="sv-sm">A new project, with Northlight Films filled in</span></S>
    </>
  );
}
