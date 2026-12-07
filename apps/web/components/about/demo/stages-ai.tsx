'use client';
/**
 * Costume AI research's demo stages (his `D('ai', …)`), with sample content.
 * Research returns sources and a cited answer, not silhouette, fabric and
 * palette cards, and prices nothing per image; the Image workspace takes one
 * reference and makes one picture per Generate; the Library matches words,
 * cites a page (never a chapter) and highlights nothing; the Closet composes
 * no looks; a saved link is tagged to a production, never a look.
 */
import { Av, Btn, Count, Head, Ik, Lb, S, Tg, Tick, Tile, Typed, css } from './stage';

const SOURCES = [['Book · Costume history', 'p. 62 · the angarkha and the court', '#7a3cff'], ['Glossary', 'Sherwani · a long coat, buttoned', '#c2410c'], ['Saved link', 'Mughal court dress, a museum note', '#0f8f57']] as const;

export function AiResearch(): React.ReactElement {
  return (
    <>
      <Head l="COSTUME AI" t="Research" />
      <div className="sv-c sv-t" style={css({ '--sv-c': '#b3123f' })}>
        <div className="sv-row">
          <Av l={<Ik n="mic" />} colour="#b3123f" style={{ width: 32, height: 32 }} />
          <div className="sv-in sv-fx" style={{ minHeight: 42 }}><Typed at={0} text="Mughal-era wedding sherwani, ivory and gold, for the groom’s family" /></div>
          <Btn tone="c1" colour="#b3123f" c="1">Research</Btn>
        </div>
        <S className="sv-row" s="1" style={{ marginTop: 10 }}>
          {['PDF', 'Word', 'Image'].map((x, i) => <Tg key={x} col={i === 0 ? '#b3123f' : '#8a8576'} h={i === 0 ? '1' : undefined}>{x}</Tg>)}
          <span className="sv-sm sv-sp">An image is made in the Image workspace</span>
        </S>
      </div>
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 10 }}>
        <div className="sv-col">
          {SOURCES.map(([kind, line, col], i) => (
            <S key={kind} className="sv-c sv-t sv-row" s="2" style={css({ '--sv-c': col, transitionDelay: `${i * 0.25}s` })}>
              <Av l={<Ik n="doc" />} colour={col} style={{ borderRadius: 7 }} />
              <div className="sv-fx"><div className="sv-h">{kind}</div><div className="sv-sm">{line}</div></div>
            </S>
          ))}
        </div>
        <S className="sv-c" s="2">
          <Lb>ANSWER · WRITTEN BY A MODEL, CITING THE SOURCES</Lb>
          <div className="sv-sm" style={{ marginTop: 6, color: '#1f1b2e' }}>An ivory silk sherwani with a gold zari border suits the court style [1]; the long buttoned cut is the sherwani’s own [2].</div>
        </S>
      </div>
      <S className="sv-c" s="3" style={{ marginTop: 10 }}>
        <div className="sv-row">
          <Av l={<Ik n="doc" />} colour="#b3123f" style={{ borderRadius: 6 }} />
          <div className="sv-fx"><div className="sv-h">Mughal wedding sherwani · research.pdf</div><div className="sv-sm">The question, the answer with its citations, and the sources</div></div>
          <Btn c="3">Open</Btn>
        </div>
      </S>
    </>
  );
}

export function AiImage(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '1fr 1fr', height: 480 }}>
      <div className="sv-col">
        <div className="sv-c">
          <Lb>1 · YOUR WORDS</Lb>
          <div className="sv-in" style={{ minHeight: 50, alignItems: 'flex-start', marginTop: 8 }}><Typed at={0} text="An ivory silk sherwani for a 1920s wedding, front view" /></div>
        </div>
        <S className="sv-c" s="1">
          <Lb>2 · REFERENCE PICTURE</Lb>
          <div style={{ position: 'relative', width: 150, marginTop: 8 }}>
            <Tile colour="#b45309" icon="image" height={120} width={150} />
            <span className="sv-abs sv-dmx-pin" style={{ left: '40%', top: '30%' }}>1</span>
            <span className="sv-abs sv-dmx-pin" style={{ left: '60%', top: '70%' }}>2</span>
          </div>
          <div className="sv-sm" style={{ marginTop: 6 }}>1 · gold zari on the collar · 2 · longer hem</div>
        </S>
        <S className="sv-c sv-t" s="2" style={css({ '--sv-c': '#b3123f' })}>
          <Lb>3 · WHOLE PROMPT</Lb>
          <div className="sv-in" style={{ minHeight: 70, alignItems: 'flex-start', marginTop: 8 }}><Typed at={2} text="Ivory silk sherwani, 1920s wedding, front view. Marker 1: gold zari on the collar. Marker 2: longer hem." /></div>
          <div className="sv-row" style={{ marginTop: 6 }}><Btn tone="l">Copy the prompt</Btn></div>
        </S>
      </div>
      <div className="sv-c sv-t" style={css({ '--sv-c': '#7a3cff' })}>
        <div className="sv-row"><Lb>GENERATED</Lb><span className="sv-sm sv-sp">Your plan · <Count at={4} from={20} to={19} className="" /> generations left</span></div>
        <S s="3" style={{ marginTop: 8 }}><Tile colour="#e8b84a" icon="image" height={300} label="One picture · kept in your Library" /></S>
        <S className="sv-row" s="3" c="3" style={{ marginTop: 10 }}><Btn tone="c1" colour="#7a3cff">Generate</Btn><span className="sv-sm">With an image service connected</span></S>
      </div>
    </div>
  );
}

const MATCHES = [['Costume history · p. 62', 'Angarkha and the Mughal court', '4 words match', '#0f8f57'], ['Textile traditions · p. 18', 'Cotton, muslin and the drape', '3 words match', '#7a3cff'], ['Glossary · Angarkha', 'A crossover coat tied at the side', '2 words match', '#c2410c']] as const;

export function AiLibrary(): React.ReactElement {
  return (
    <>
      <Head l="LIBRARY" t="Your books and references" />
      <div className="sv-in" style={{ marginBottom: 10 }}><Ik n="search" /><Typed at={0} text="how was an angarkha constructed" /></div>
      <div className="sv-g2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="sv-col">
          {MATCHES.map(([src, line, hits, col], i) => (
            <S key={src} className="sv-c sv-t sv-row" s="1" c={i === 0 ? '2' : undefined} h={i === 0 ? '2' : undefined} style={css({ '--sv-c': col, transitionDelay: `${i * 0.2}s` })}>
              <Av l={<Ik n="doc" />} colour={col} style={{ borderRadius: 7 }} />
              <div className="sv-fx"><div className="sv-h">{src}</div><div className="sv-sm">{line}</div></div>
              <span className="sv-mono">{hits}</span>
            </S>
          ))}
        </div>
        <S className="sv-c" s="2" style={{ font: '400 12px/1.7 var(--sv-fb)' }}>
          <Lb>COSTUME HISTORY · PAGE 62</Lb>
          <p style={{ margin: '8px 0' }}>The angarkha is cut as a crossover garment, tied at the side with two pairs of cloth ties. The skirt flares from the waist in panels.</p>
          <S className="sv-row" s="3"><Btn tone="c1" colour="#0f8f57" c="3">Save &amp; tag</Btn><Tick /><span className="sv-sm">Tagged to The Long Winter</span></S>
        </S>
      </div>
    </>
  );
}

const CLOSET = [['Wool trench', 'Burberry · 1998', 'Outerwear', '#8a5a1a'], ['Silk blouse', 'Unbranded · 1970s', 'Tops', '#b3123f'], ['Linen trousers', 'Fabindia · 2019', 'Bottoms', '#6b7a5e'], ['Beaded clutch', 'Vintage', 'Accessories', '#b45309'],
  ['Check coat', 'Raymond · 1985', 'Outerwear', '#1c2b4a'], ['Cotton kurta', 'Handloom', 'Tops', '#0f8f57'], ['Pleated skirt', 'Unbranded', 'Bottoms', '#7a3cff'], ['Leather belt', 'Vintage', 'Accessories', '#2a2d33']] as const;

export function AiCloset(): React.ReactElement {
  return (
    <>
      <Head l="CLOSET" t="Your reference pieces" r={<Btn tone="l" s="2" c="2" h="2">Export CSV</Btn>} />
      <S className="sv-row" s="1" style={{ marginBottom: 10 }}>
        <div className="sv-in sv-fx"><Ik n="search" /><Typed at={1} text="coat" /></div><Tg col="#7a3cff">Outerwear</Tg>
      </S>
      <div className="sv-c">
        <div className="sv-g4">
          {CLOSET.map(([name, line, cat, col], i) => (
            <S key={name} x={cat === 'Outerwear' ? undefined : '1-'} style={{ position: 'relative', transitionDelay: `${i * 0.05}s` }}>
              <Tile colour={col} height={100} />
              <div className="sv-h" style={{ marginTop: 5, fontSize: 11.5 }}>{name}</div><div className="sv-sm">{line}</div>
            </S>
          ))}
        </div>
      </div>
      <S className="sv-row" s="2" style={{ marginTop: 10 }}><Tick /><span className="sv-sm">closet.csv · every piece, with brand, year and category</span></S>
    </>
  );
}

const ARTICLES = [['Fabrics', 'How silk behaves under stage light', '#7a3cff'], ['Saved link', 'The crossover bodice, step by step', '#c2410c'], ['Period wear', 'What soldiers wore in 1941', '#0b7285']] as const;

export function AiArticles(): React.ReactElement {
  return (
    <>
      <Head l="KNOWLEDGE" t="Articles and knowledge" />
      <div className="sv-g3">
        {ARTICLES.map(([cat, title, col], i) => (
          <S key={title} className="sv-c sv-t" c={i === 1 ? '1' : undefined} h={i === 1 ? '1' : undefined} style={css({ '--sv-c': col })}>
            <Lb>{cat}</Lb><div className="sv-h" style={{ marginTop: 6, fontSize: 14 }}>{title}</div><div className="sv-sm" style={{ marginTop: 4 }}>4 min read</div>
          </S>
        ))}
      </div>
      <S className="sv-c" v="1-" style={{ marginTop: 12, font: '400 12.5px/1.7 var(--sv-fb)' }}>
        <Lb>SAVED LINK · 4 MIN READ</Lb>
        <div className="sv-tt" style={{ margin: '4px 0 8px' }}>The crossover bodice, step by step</div>
        A crossover bodice relies on a straight grain at the centre front, so the drape falls clean even when the actor moves.
        <S className="sv-row" s="2" style={{ marginTop: 10 }}><Lb>YOUR NOTE</Lb><div className="sv-in sv-fx"><Typed at={2} text="Use this for Anya’s second costume" /></div></S>
        <S className="sv-row" s="3" style={{ marginTop: 10 }}><Tick /><span className="sv-sm">Tagged to <b>The Long Winter</b></span></S>
      </S>
    </>
  );
}
