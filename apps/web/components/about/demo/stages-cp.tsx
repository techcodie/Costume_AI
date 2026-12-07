'use client';
/**
 * Components' demo stages (his `COMP`): one catalogue drawn three times. The
 * type names are the app's own (apps/api/src/component-taxonomy.ts). There
 * is no hours, cost or era on a type and no "Use in a design": a type or a
 * picture is saved for a production, and a saved picture is pinned to a
 * mood board. His prints and embroideries are CSS drawings and are kept.
 */
import { Btn, Head, Lb, Pattern, S, Tg, Tick, Tile } from './stage';

interface Item { name: string; art: React.ReactNode }

function Catalogue({ title, items, kind, detail, caption }: { title: string; items: readonly Item[]; kind: string; detail: string; caption: string }): React.ReactElement {
  return (
    <>
      <Head l="COMPONENTS" t={title} />
      <div className="sv-g4">
        {items.map((x, i) => (
          <S key={x.name} className="sv-c" c={i === 1 ? '1' : undefined} h={i === 1 ? '1' : undefined} style={{ padding: 8, transitionDelay: `${i * 0.05}s` }}>
            {x.art}<div className="sv-h" style={{ marginTop: 6, fontSize: 11.5 }}>{x.name}</div>
          </S>
        ))}
      </div>
      <S className="sv-c sv-t" v="1-" style={{ marginTop: 12, '--sv-c': '#b3123f' }}>
        <div className="sv-row">
          <div className="sv-fx">
            <Lb>{kind} · YOUR STUDIO’S PICTURES</Lb><div className="sv-tt" style={{ margin: '2px 0' }}>{detail}</div>
            <div className="sv-sm">{caption}</div>
          </div>
          <S className="sv-row" s="2" style={{ gap: 8 }}><Tg col="#b3123f">Saved for The Long Winter</Tg><Tg col="#7a3cff">Viktoria</Tg></S>
          <Btn tone="c1" colour="#b3123f" s="3" c="3">Pin to mood board</Btn>
        </div>
        <S className="sv-row" s="3" style={{ marginTop: 8 }}><Tick /><span className="sv-sm">Pinned to the Winter 1941 board</span></S>
      </S>
    </>
  );
}

const garment = (name: string, colour: string): Item => ({ name, art: <Tile colour={colour} height={104} /> });
const pattern = (name: string, bg: string, size?: string): Item => ({ name, art: <Pattern bg={bg} size={size} /> });

export function CpGarments(): React.ReactElement {
  return (
    <Catalogue title="Types of garments" kind="GARMENT" detail="Bandhgala" caption="Your caption: a closed-neck jacket, here in charcoal wool."
      items={[garment('Sherwani', '#b45309'), garment('Bandhgala', '#1c2b4a'), garment('Anarkali', '#b3123f'), garment('Achkan', '#7a3cff'),
        garment('Gowns', '#0f8f57'), garment('Blazers', '#2a2d33'), garment('Lehenga choli', '#c2410c'), garment('Nehru jacket', '#0b7285')]} />
  );
}

export function CpEmbroideries(): React.ReactElement {
  return (
    <Catalogue title="Types of embroideries" kind="EMBROIDERY" detail="Aari" caption="Your caption: a hooked needle, fine chain stitch on the cuffs."
      items={[
        pattern('Zardozi', 'radial-gradient(circle,#e8b84a 2px,transparent 3px) 0 0/12px 12px,#7a1d2e'),
        pattern('Aari', 'repeating-linear-gradient(45deg,#1f4274 0 3px,#d8c4a4 3px 6px)'),
        pattern('Mirror work', 'radial-gradient(circle,#fff 3px,#c9a97a 4px,transparent 5px) 0 0/16px 16px,#3a2d1e'),
        pattern('Phulkari', 'linear-gradient(45deg,#c2410c 25%,transparent 25% 75%,#c2410c 75%) 0 0/10px 10px,#fbd0ad'),
        pattern('Sequins', 'radial-gradient(circle,#fff 1.5px,transparent 2.5px) 0 0/8px 8px,#7a3cff'),
        pattern('Kashmiri', 'conic-gradient(from 0deg,#0f8f57,#bfe6d8,#0f8f57) 0 0/20px 20px'),
        pattern('Kantha', 'repeating-radial-gradient(circle,#e8b84a 0 2px,#1c2b4a 2px 6px)'),
        pattern('Chikankari', 'radial-gradient(circle,#b3123f 2px,transparent 3px) 0 0/9px 9px,#fff'),
      ]} />
  );
}

export function CpPrints(): React.ReactElement {
  return (
    <Catalogue title="Types of prints" kind="PRINT" detail="Ikat" caption="Your caption: blurred edges from thread dyed before weaving."
      items={[
        pattern('Bagru', 'radial-gradient(circle,#1c2b4a 4px,transparent 5px) 0 0/18px 18px,#f4f0e6'),
        pattern('Ikat', 'linear-gradient(120deg,#8a1c2b 20%,#fff 20% 40%,#8a1c2b 40% 60%,#fff 60% 80%,#8a1c2b 80%)', '24px 24px'),
        pattern('Polka dot', 'radial-gradient(circle,#fff 5px,transparent 6px) 0 0/22px 22px,#c2255c'),
        pattern('Stripes', 'repeating-linear-gradient(90deg,#1f4274 0 6px,#fff 6px 12px)'),
        pattern('Floral', 'radial-gradient(circle at 30% 30%,#e8b84a 6px,transparent 7px),radial-gradient(circle at 70% 70%,#c2410c 6px,transparent 7px)', '26px 26px'),
        pattern('Shibori', 'radial-gradient(circle at 30% 40%,#7a3cff,transparent 40%),radial-gradient(circle at 70% 60%,#0b7285,transparent 40%),#fff'),
        pattern('Houndstooth', 'repeating-linear-gradient(45deg,#2a2d33 0 4px,#d9d3c0 4px 8px)'),
        pattern('Checks', 'conic-gradient(#0f8f57 25%,#fff 0 50%,#0f8f57 0 75%,#fff 0) 0 0/20px 20px'),
      ]} />
  );
}
