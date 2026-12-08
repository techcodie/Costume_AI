'use client';
/**
 * Community's demo stages (his `D('co', …)`), with sample content. The
 * Global forum counts discussions and who is online, never members; there
 * is no pinning and no picture in the forum (pictures are in a studio's own
 * rooms); a freelancer gets a hire request, not an invitation to a project.
 */
import { Av, Btn, Head, Ik, Lb, S, Tg, Tile, Typed, css } from './stage';

const COUNTRIES = [['IN', 'India', '#c2410c', 42, 6], ['GB', 'United Kingdom', '#2563eb', 18, 2], ['US', 'United States', '#b3123f', 23, 3], ['JP', 'Japan', '#0f8f57', 9, 1], ['AE', 'UAE', '#7a3cff', 7, 1]] as const;

export function CoRooms(): React.ReactElement {
  return (
    <div className="sv-g2" style={{ gridTemplateColumns: '200px 1fr', height: 490 }}>
      <div className="sv-c sv-col">
        <Lb>GLOBAL FORUM</Lb>
        {COUNTRIES.map(([code, name, col, talks, online], i) => (
          <S key={code} className="sv-row" c={i === 0 ? '0' : undefined} h={i === 0 ? '0' : undefined} style={{ padding: 7, borderRadius: 10, ...(i === 0 ? { background: '#f4efff' } : {}) }}>
            <Av l={code} colour={col} style={{ fontSize: 9, width: 26, height: 26 }} />
            <div><div className="sv-h" style={{ fontSize: 11.5 }}>{name}</div><div className="sv-sm">{talks} discussions · {online} online</div></div>
          </S>
        ))}
      </div>
      <div className="sv-c" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <S v="0-1" className="sv-col">
          <div className="sv-row"><span className="sv-tt" style={{ fontSize: 22, margin: 0 }}>India</span><span className="sv-sm sv-sp">open to every studio</span></div>
          <S className="sv-row" s="0" style={{ alignItems: 'flex-start' }}>
            <Av l="N" colour="#7a3cff" />
            <div className="sv-c" style={{ padding: '9px 12px', borderRadius: 14, background: '#faf8f3' }}><b>Neha</b><div className="sv-sm" style={{ color: '#1f1b2e' }}>Where do you source real zari for a period shoot?</div></div>
          </S>
          <S className="sv-row" s="1" style={{ alignItems: 'flex-start' }}>
            <Av l="I" colour="#0f8f57" />
            <div className="sv-c" style={{ padding: '9px 12px', borderRadius: 14, background: '#faf8f3' }}><b>Imran · another studio</b><div className="sv-sm" style={{ color: '#1f1b2e' }}>Surat for thread, Varanasi for brocade.</div></div>
          </S>
          <S className="sv-row" s="1"><div className="sv-in sv-fx"><Typed at={1} text="Thank you, that helps." /></div><Btn>Reply</Btn></S>
        </S>
        <S v="2-" className="sv-col">
          <div className="sv-row"><span className="sv-tt" style={{ fontSize: 22, margin: 0 }}>Team room · The Long Winter</span><Tg col="#8a8576" className="sv-sp">your studio only</Tg></div>
          <S className="sv-row" s="2" c="2">
            <Av l="R" colour="#c2410c" />
            <Tile colour="#b45309" icon="image" height={76} width={110} />
            <span className="sv-sm">Sample brocade for Costume 2</span>
          </S>
          <S className="sv-row" s="3" style={{ alignItems: 'flex-start' }}>
            <Av l="A" colour="#7a3cff" />
            <div className="sv-c" style={{ padding: '9px 12px', borderRadius: 14, background: '#faf8f3' }}><b>Query</b><div className="sv-sm" style={{ color: '#1f1b2e' }}>Do we dye the lining to match?</div></div>
            <Tg col="#b3123f" c="3" h="3">Important</Tg>
          </S>
        </S>
      </div>
    </div>
  );
}

const PEOPLE = [['Ananya Rao', 'Mumbai · Embroidery', '#7a3cff'], ['Kabir Shah', 'Delhi · Tailoring', '#c2410c'], ['Meher Dastur', 'Kolkata · Styling', '#0f8f57'], ['Ishaan Verma', 'Pune · Illustration', '#0b7285'], ['Zoya Khan', 'Hyderabad · Textile', '#b3123f'], ['Tara Nair', 'Kochi · Accessories', '#b45309']] as const;

export function CoDirectory(): React.ReactElement {
  return (
    <>
      <Head l="COMMUNITY" t="Designer directory" />
      <div className="sv-row" style={{ marginBottom: 10 }}>
        <div className="sv-in sv-fx"><Ik n="search" /><Typed at={1} text="embroidery, Mumbai" /></div>
        <Tg col="#2563eb" s="1">Embroidery</Tg><Tg col="#0f8f57" s="1">Available now</Tg>
      </div>
      <div className="sv-g3">
        {PEOPLE.map(([name, line, col], i) => (
          <S key={name} className="sv-c sv-t" x={i === 0 ? undefined : '1-'} c={i === 0 ? '2' : undefined} h={i === 0 ? '2' : undefined} style={css({ '--sv-c': col, padding: 10 })}>
            <Tile colour={col} icon="user" height={70} />
            <div className="sv-h" style={{ marginTop: 6 }}>{name}</div><div className="sv-sm">{line}</div>
          </S>
        ))}
      </div>
      <S className="sv-c" v="2-" style={{ marginTop: 10 }}>
        <div className="sv-row">
          <Av l="A" colour="#7a3cff" />
          <div className="sv-fx"><div className="sv-h">Ananya Rao · Open to new projects</div><div className="sv-sm">Work · Jobs: period drama, theatre · Next free slot: April</div></div>
          <Btn tone="c1" colour="#2563eb" s="3" c="3">Hire Ananya</Btn>
        </div>
      </S>
      <S className="sv-sm" s="3" style={{ marginTop: 8 }}>Sent by email and to her requests, to accept or decline.</S>
    </>
  );
}
