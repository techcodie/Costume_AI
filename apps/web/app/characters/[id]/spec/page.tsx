/**
 * A CHARACTER'S COSTUME SPEC, FOR PAPER — what the teacher's "Download PDF"
 * on a profile gives: the character, the actor and how to reach them, the
 * costume answers, every measurement (an empty one stays empty), the hair and
 * makeup looks, the colours, and the moodboard with its prices and markers.
 * His file builds the PDF in the page; here the browser's "Save as PDF" makes
 * it from this sheet. `?draft=1` is the draft he offers before every section
 * is done, and says so at the top.
 */
import { notFound } from 'next/navigation';

import { PrintButton } from '../../../../components/hb/PrintButton';
import { NoSessionPrint } from '../../../../components/StatePanels';
import { PC_MEASURE_GROUPS, PC_OTHER, inrMinor } from '../../../../lib/pc';
import { loadPcCharacter } from '../../../../lib/pc-character';
import { plural } from '../../../../lib/sizes';

export const dynamic = 'force-dynamic';

const QS: readonly [string, string][] = [
  ['qSkin', 'Any fabric or finish that irritates the skin?'], ['qLayers', 'Comfortable in a corset, wig or heavy period layers?'],
  ['qAction', 'Will they dance, fight or run in costume?'], ['qColours', 'Colours they love or refuse'],
  ['qOwnPieces', 'Do they bring their own pieces?'], ['qHand', 'Dominant hand'],
];

export default async function Spec({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ draft?: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const { draft } = await searchParams;
  const page = await loadPcCharacter(id);
  if (page.state === 'no-session') return <NoSessionPrint what="this costume spec" />;
  if (page.state === 'not-found') notFound();
  if (page.state !== 'ready') {
    return <main className="pc-root pc-own" style={{ padding: 28 }}><p className="pc-mut">The spec could not be read just now{page.state === 'elsewhere' ? `: ${page.card.name} is in ${page.card.projectTitle}, and the studio is working in another production` : ''}.</p></main>;
  }
  const c = page.card;
  const m = (page.detail.measurements ?? {}) as unknown as Record<string, number | string | null>;
  const idn = page.identity ?? {};
  const v = (x: number | string | null | undefined): string => (x === null || x === undefined || x === '' ? '—' : String(x));
  return (
    <main className="pc-root pc-own" data-testid="pc-spec" data-draft={draft === '1' ? 'true' : 'false'} style={{ background: '#fff' }}>
      <div className="pc-wrap" style={{ maxWidth: 900 }}>
        <div className="pc-row hb-noprint" style={{ marginBottom: 12 }}><span className="pc-sp" /><PrintButton /></div>
        {draft === '1' ? <p className="pc-lab" data-testid="pc-spec-draft">Draft — not every section of this profile is filled in yet</p> : null}
        <div className="pc-row"><div>
          <div className="pc-lab">{page.production.title} · costume spec</div>
          <h1 style={{ fontSize: 40 }}>{c.name}</h1>
          <div className="pc-mono pc-mut">{page.actors.length > 0 ? page.actors.map((a) => a.name).join(', ') : 'No actor linked'} · {plural(c.sceneCount, 'scene')} · {plural(c.costumeCount, 'costume')} · {c.measured}/{page.measureTotal} measured</div>
        </div></div>

        <h3 style={{ fontSize: 22, marginTop: 22 }}>Contact</h3>
        <table className="pc-mt"><tbody>
          {([['Full name', idn['fullName']], ['Age or range', page.profile?.ageText ?? null], ['Phone', idn['phone']], ['WhatsApp', idn['whatsapp']], ['Email', idn['email']],
            ['Agent or manager', idn['agent']], ['City', idn['city']], ['Emergency contact', idn['emergencyContact']], ['Shipping address', idn['shippingAddress']]] as const)
            .map(([label, x]) => <tr key={label}><td>{label}</td><td>{v(x)}</td></tr>)}
        </tbody></table>

        <h3 style={{ fontSize: 22, marginTop: 22 }}>Costume questions</h3>
        <table className="pc-mt"><tbody>{QS.map(([k, q]) => <tr key={k}><td>{q}</td><td>{v(idn[k])}</td></tr>)}</tbody></table>

        <h3 style={{ fontSize: 22, marginTop: 22 }}>Measurements</h3>
        <table className="pc-mt" data-testid="pc-spec-measurements"><tbody>
          {PC_MEASURE_GROUPS.flatMap((g) => g.items).map((x) => <tr key={x.field}><td>{x.label}</td><td>{m[x.field] === null || m[x.field] === undefined ? '—' : `${m[x.field]} ${x.unit}`}</td></tr>)}
          {PC_OTHER.map((x) => <tr key={x.field}><td>{x.label}</td><td>{v(m[x.field])}</td></tr>)}
        </tbody></table>

        <h3 style={{ fontSize: 22, marginTop: 22 }}>Hair and makeup</h3>
        {(page.looks ?? []).length === 0 ? <p className="pc-mut">No looks yet.</p> : (page.looks ?? []).map((l) => (
          <p key={l.id} style={{ fontSize: 13 }}><b>{(l['name'] as string | null) ?? 'Unnamed look'}</b> — {[
            ['Scenes', l['scenes']], ['Hair', l['hairStyle']], ['Colour', l['hairColour']], ['Wig', l['wig']], ['Base', l['makeupBase']], ['Continuity', l['continuity']],
          ].filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => `${String(k)}: ${String(x)}`).join(' · ') || 'no notes yet'}</p>
        ))}

        <h3 style={{ fontSize: 22, marginTop: 22 }}>Colours</h3>
        {(['suit', 'avoid'] as const).map((list) => (
          <div key={list} className="pc-row" style={{ gap: 6, marginBottom: 6 }}>
            <span className="pc-lab" style={{ width: 130 }}>{list === 'suit' ? 'Colours that suit' : 'Colours to avoid'}</span>
            {(page.colours?.[list] ?? []).length === 0 ? <span className="pc-mut">None yet</span>
              : (page.colours?.[list] ?? []).map((h) => <span key={h} className="pc-tg"><span style={{ color: h }}>●</span> {h.toUpperCase()}</span>)}
          </div>
        ))}

        <h3 style={{ fontSize: 22, marginTop: 22 }}>Moodboard</h3>
        {(page.references ?? []).length === 0 ? <p className="pc-mut">No references yet.</p> : (page.references ?? []).map((r) => (
          <div key={r.id} style={{ marginBottom: 10, fontSize: 13 }}>
            <b>{r.caption ?? 'Untitled'}</b>{r.priceMinor === null ? '' : ` · ~ ${inrMinor(r.priceMinor)}`}{r.sceneLabel === null ? '' : ` · scenes ${r.sceneLabel}`}
            {r.changeNote === null ? null : <div className="pc-mut">Change: {r.changeNote}</div>}
            {r.markers.map((k, j) => <div key={k.id} className="pc-mono pc-mut" style={{ fontSize: 11.5 }}>{j + 1}. {k.note}{k.sceneLabel === null ? '' : ` · scene ${k.sceneLabel}`}{k.location === null ? '' : ` · ${k.location}`}{k.costMinor === null ? '' : ` · ${inrMinor(k.costMinor)}`}</div>)}
          </div>
        ))}
        <p className="pc-mono pc-mut" style={{ fontSize: 10.5, marginTop: 24 }}>Prepared with CostumeAI · {page.production.houseName ?? page.production.title}</p>
      </div>
    </main>
  );
}
