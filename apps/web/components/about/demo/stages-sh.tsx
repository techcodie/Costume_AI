'use client';
/**
 * Shop and Marketplace demo stages (his `D('sh', …)`), with sample content.
 * The shop's note says what the app says: an order through CostumeAI is
 * cash on delivery. The marketplace has costumes and props, no fabric by the
 * metre and no price filter; a booking is one listing, and no payment is
 * taken: the quote is what is due to the owner.
 */
import { Av, Btn, Count, Head, Ik, Lb, S, Tg, Tick, Tile, Typed, css } from './stage';

const PRODUCTS = [
  { name: 'Orange belted trench', price: '₹4,800', isNew: true, colour: '#c2410c' }, { name: 'Green sequin gown', price: '₹6,200', isNew: true, colour: '#0f8f57' },
  { name: 'Beaded mini dress', price: '₹3,900', isNew: false, colour: '#b3123f' }, { name: 'Gold sequin blazer', price: '₹5,400', isNew: true, colour: '#b45309' },
  { name: 'Metallic gown', price: '₹7,600', isNew: false, colour: '#7a3cff' }, { name: 'Satin ball gown', price: '₹8,900', isNew: false, colour: '#1f4274' },
  { name: 'Piped blazer', price: '₹4,200', isNew: false, colour: '#2a2d33' }, { name: 'Check wool coat', price: '₹6,800', isNew: false, colour: '#8a5a1a' },
] as const;

export function ShShop(): React.ReactElement {
  return (
    <>
      <Head l="SHOP" t="Shop" r={<span className="sv-tabs"><S as="span" className="sv-on" h="0">Instagram sellers</S><S as="span" h="0">Brands</S></span>} />
      <div className="sv-row" style={{ marginBottom: 8 }}><Tg col="#0f8f57" s="1" h="1">Sort · Newest</Tg></div>
      <div className="sv-g4">
        {PRODUCTS.map((p, i) => (
          <S key={p.name} className="sv-c" c={i === 1 ? '2' : undefined} h={i === 1 ? '2' : undefined} style={{ padding: 8, transitionDelay: `${i * 0.05}s` }}>
            <Tile colour={p.colour} height={84} />
            <div className="sv-h" style={{ marginTop: 6, fontSize: 11.5 }}>{p.name}</div>
            <div className="sv-row"><span className="sv-mono">{p.price}</span>{p.isNew ? <Tg col="#0f8f57" s="1" className="sv-sp">New</Tg> : <Tg col="#a21caf" className="sv-sp">seller</Tg>}</div>
          </S>
        ))}
      </div>
      <S className="sv-c sv-t" v="2-" style={css({ '--sv-c': '#0f8f57', marginTop: 10 })}>
        <div className="sv-row">
          <Tile colour="#0f8f57" height={88} width={70} />
          <div className="sv-fx">
            <div className="sv-tt" style={{ margin: 0 }}>Green sequin gown</div>
            <div className="sv-sm">Sold by an Instagram seller. Order through CostumeAI with cash on delivery, or reach the seller on Instagram.</div>
          </div>
          <S as="span" className="sv-c" s="3" c="3" style={{ padding: 9, borderRadius: '50%' }}><Ik n="bookmark" /></S>
        </div>
        <S className="sv-row" s="3" style={{ marginTop: 8 }}><Tick /><span className="sv-sm">Saved to My Library · Wishlist</span></S>
      </S>
    </>
  );
}

const LISTINGS = [
  { name: 'Long wool coat · Size L', seller: 'Northlight Films', price: '₹400 / day', colour: '#0f8f57' },
  { name: 'Military blazer · Size L', seller: 'Studio Kranti', price: '₹2,900 to buy', colour: '#7a3cff' },
  { name: 'Tailored blazer · Size M', seller: 'Raat Ke Baad', price: '₹300 / day', colour: '#c2410c' },
  { name: 'Trench coat · Size L', seller: 'Monsoon Films', price: '₹4,100 to buy', colour: '#0b7285' },
  { name: 'Sequin blazer · Size M', seller: 'Gala Costumes', price: '₹250 / day', colour: '#b3123f' },
  { name: 'Brass epaulettes · prop', seller: 'Private seller', price: '₹900 to buy', colour: '#b45309' },
] as const;

export function ShBrowse(): React.ReactElement {
  return (
    <>
      <Head l="MARKETPLACE" t="Browse" />
      <div className="sv-row" style={{ marginBottom: 10 }}>
        <div className="sv-in sv-fx"><Ik n="search" /><Typed at={1} text="1940s uniform" /></div>
        <Tg col="#0f8f57" s="1">Mumbai</Tg><Tg col="#7a3cff" s="1">Rent and buy</Tg><Tg col="#8a8576" s="1">Price ↑</Tg>
      </div>
      <div className="sv-g3">
        {LISTINGS.map((p, i) => (
          <S key={p.name} className="sv-c sv-t" c={i === 0 ? '2' : undefined} h={i === 0 ? '2' : undefined} style={css({ '--sv-c': p.colour, padding: 8 })}>
            <Tile colour={p.colour} height={96} />
            <div className="sv-h" style={{ marginTop: 6 }}>{p.name}</div>
            <div className="sv-row"><span className="sv-sm">{p.seller}</span><b className="sv-sp sv-mono">{p.price}</b></div>
          </S>
        ))}
      </div>
      <S className="sv-c" v="2-" style={{ marginTop: 10 }}>
        <div className="sv-row">
          <div className="sv-fx"><div className="sv-h">Long wool coat · Northlight Films</div><div className="sv-sm">Good condition · Size L · Used in: The Long Winter · Mumbai</div></div>
          <Btn tone="c1" colour="#0f8f57" s="3" c="3">Message owner</Btn>
        </div>
      </S>
    </>
  );
}

export function ShSell(): React.ReactElement {
  return (
    <>
      <Head l="MARKETPLACE" t="List an item" />
      <div className="sv-g2" style={{ gridTemplateColumns: '230px 1fr' }}>
        <div className="sv-c sv-t" style={css({ '--sv-c': '#0f8f57', display: 'grid', placeItems: 'center', minHeight: 300 })}>
          <S v="0-0" className="sv-col" c="0" style={{ alignItems: 'center' }}><Av l={<Ik n="plus" />} colour="#0f8f57" style={{ width: 40, height: 40 }} /><span className="sv-sm">Add photos</span></S>
          <S v="1-" style={{ width: '100%' }}><Tile colour="#8a5a1a" height={280} /></S>
        </div>
        <div className="sv-col">
          <div className="sv-c">
            <Lb>TITLE</Lb>
            <div className="sv-in" style={{ marginTop: 6 }}><Typed at={1} text="Long wool coat, size L, worn twice" /></div>
            <S className="sv-g3" s="1" style={{ marginTop: 10 }}>
              {[['Size', 'L'], ['Condition', 'Good'], ['Price', '₹3,800']].map(([k, v]) => <div key={k} className="sv-in" style={{ minHeight: 30 }}><span className="sv-sm">{k}</span><b className="sv-fx">{v}</b></div>)}
            </S>
          </div>
          <Btn tone="c1" colour="#0f8f57" s="1" c="2" h="2" style={{ alignSelf: 'flex-start' }}>List it</Btn>
          <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#0f8f57' })}><div className="sv-row"><Tick /><span className="sv-h">Listed</span></div></S>
          <S className="sv-c" s="3"><div className="sv-row"><Av l="A" colour="#7a3cff" /><span className="sv-sm sv-fx" style={{ color: '#1f1b2e' }}><b>Aarav</b> asks: Is the lining intact?</span></div></S>
        </div>
      </div>
    </>
  );
}

const RENT = [['Long wool coat', '₹400/day', '#8a5a1a'], ['Military blazer', '₹300/day', '#1c2b4a'], ['Trench coat', '₹450/day', '#c2410c']] as const;
const BOOKED = new Set([2, 3]);
const CHOSEN = new Set([5, 6, 7, 8]);

export function ShRent(): React.ReactElement {
  return (
    <>
      <Head l="MARKETPLACE" t="Rent" />
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 250px' }}>
        <div className="sv-col">
          <div className="sv-g3">
            {RENT.map(([name, rate, col], i) => (
              <S key={name} className="sv-c sv-t" h={i === 0 ? '0' : undefined} style={css({ '--sv-c': '#0f8f57', padding: 8, position: 'relative' })}>
                <Tile colour={col} height={96} />
                <div className="sv-h" style={{ marginTop: 6 }}>{name}</div><div className="sv-mono">{rate}</div>
                {i === 0 ? <S as="span" className="sv-abs sv-tick" s="0" c="0" style={{ right: 8, top: 8, background: '#7a3cff' }}><Ik n="ck" /></S> : null}
              </S>
            ))}
          </div>
          <S className="sv-c" s="1">
            <Lb>LONG WOOL COAT · MARCH · BOOKED DAYS STRUCK THROUGH</Lb>
            <div className="sv-g5" style={{ gridTemplateColumns: 'repeat(7,1fr)', marginTop: 8 }}>
              {Array.from({ length: 14 }, (_, i) => (
                <S as="span" key={i} className="sv-in" c={i === 5 ? '1' : undefined}
                  style={{ minHeight: 26, justifyContent: 'center', ...(CHOSEN.has(i) ? { background: '#7a3cff', color: '#fff', boxShadow: 'none' } : {}), ...(BOOKED.has(i) ? { textDecoration: 'line-through', color: '#b3a9a0' } : {}) }}>{i + 10}</S>
              ))}
            </div>
          </S>
        </div>
        <div className="sv-col">
          <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#0f8f57' })}>
            <Lb>QUOTE</Lb>
            {[['4 days × ₹400', '₹1,600'], ['Damage cover (optional)', '₹96'], ['Refundable deposit', '₹3,000']].map(([k, v]) => (
              <div key={k} className="sv-row" style={{ marginTop: 8 }}><span className="sv-sm sv-fx">{k}</span><b className="sv-mono">{v}</b></div>
            ))}
            <div className="sv-row" style={{ marginTop: 12 }}><span className="sv-lb sv-fx">DUE TO THE OWNER</span><Count at={2} to={4696} pre="₹" style={{ fontSize: 26 }} /></div>
            <div className="sv-sm" style={{ marginTop: 4 }}>No payment is taken here.</div>
          </S>
          <Btn tone="c1" colour="#0f8f57" s="2" c="2">Request to book</Btn>
          <S className="sv-c" s="3"><div className="sv-row"><Tick /><span className="sv-sm" style={{ color: '#1f1b2e' }}>Request sent to Northlight Films, to accept or decline.</span></div></S>
        </div>
      </div>
    </>
  );
}
