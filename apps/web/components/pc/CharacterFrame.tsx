/**
 * THE TEACHER'S CHARACTER PROFILE, ITS FRAME (his `prof()`): "← Characters",
 * the head card (photo, name, who plays them and their standing, four
 * figures, the ID card), Share · Copy spec · PDF, his eight tabs, and his
 * "Connected" rail beside every tab he draws narrow.
 *
 * The figures are the rows': scenes from the parser's roster, costumes
 * counted, measurements filled out of his twenty-one, and the one production
 * a character is in (a character here is one production's — the same name in
 * another production is another character).
 */
import Link from 'next/link';

import { PC_PROFILE_TABS } from '../../lib/pc';
import { hrefFor } from '../../lib/entities';
import type { PcCharacterPage } from '../../lib/pc-character';
import { standingLabel } from './CharacterCard';
import { ConnectedPanel } from '../ConnectedPanel';
import { NextStep } from '../NextStep';
import { RecordVisit } from '../RecordVisit';
import { AvatarEdit, CopySpec, IdCard, PdfButton, ShareLink } from './CharacterActions';
import { plural } from '../../lib/sizes';

type Ready = Extract<PcCharacterPage, { state: 'ready' }>;

/** His six sections of a complete profile (his `compl`), each from the rows. */
export function completeness(p: Ready): { label: string; done: boolean; tab: string; note?: string }[] {
  const qa = p.identity === null ? false : ['qSkin', 'qLayers', 'qAction', 'qColours', 'qOwnPieces', 'qHand'].some((k) => (p.identity?.[k] ?? null) !== null);
  const contact = p.identity === null ? false : ['fullName', 'phone', 'whatsapp', 'email', 'agent', 'city', 'emergencyContact', 'shippingAddress'].some((k) => (p.identity?.[k] ?? null) !== null);
  return [
    { label: 'Actor linked', done: p.actors.length > 0, tab: 'overview' },
    { label: 'Identity and contact', done: contact || qa || (p.profile?.ageText ?? null) !== null, tab: 'identity' },
    { label: 'Measurements', done: p.card.measured > 5, tab: 'measurements', note: `${p.card.measured} of ${p.measureTotal}` },
    { label: 'Moodboard', done: (p.references?.length ?? 0) > 0, tab: 'moodboard' },
    { label: 'Hair and makeup', done: (p.looks?.length ?? 0) > 0, tab: 'hair-makeup' },
    { label: 'Colour palette', done: (p.colours?.suit.length ?? 0) > 0, tab: 'palettes' },
  ];
}

const WIDE = new Set(['measurements', 'identity', 'hair-makeup', 'moodboard']);

export function CharacterFrame({ page, tab, children }: { page: Ready; tab: string; children: React.ReactNode }): React.ReactElement {
  const c = page.card;
  const standing = standingLabel(page.plan);
  const who = `${page.actors.length > 0 ? page.actors.map((a) => a.name).join(', ') : 'no actor linked'} · ${standing ?? 'standing not priced yet'}`;
  const done = completeness(page).filter((x) => x.done).length;
  const base = hrefFor('character', c.id);
  return (
    <div className="pc-root pc-own" data-testid="pc-character-profile" data-character={c.id} data-tab={tab}>
      <div className="pc-wrap">
        <div className="pc-row" style={{ marginBottom: 14 }}>
          <Link className="pc-btn pc-a" href="/characters" data-testid="pc-back-characters">← Characters</Link>
          {c.archived ? <span className="pc-tg" data-testid="pc-archived">This production is archived — read-only</span> : null}
        </div>
        <div className="pc-card">
          <div className="pc-row" style={{ gap: 20, alignItems: 'flex-start' }}>
            <AvatarEdit characterId={c.id} name={c.name} photoUrl={page.profile?.photoUrl ?? null} disabled={c.archived} />
            <div>
              <h1 style={{ fontSize: 38 }} data-testid="character-name">{c.name}</h1>
              <div className="pc-mut pc-mono" style={{ fontSize: 12 }} data-testid="pc-character-who">{who}</div>
              <div className="pc-stats">
                <div><b data-testid="pc-character-scenes">{c.sceneCount}</b><span>scenes</span></div>
                <div><b data-testid="pc-character-costumes">{c.costumeCount}</b><span>costumes</span></div>
                <div><b data-testid="pc-character-measured">{c.measured > 0 ? `${c.measured}/${page.measureTotal}` : '—'}</b><span>measured</span></div>
                <div><b>1</b><span>project</span></div>
              </div>
            </div>
            <span className="pc-sp" />
            <IdCard
              characterId={c.id} name={c.name} actor={page.actors[0]?.name ?? null} photoUrl={page.profile?.photoUrl ?? null}
              standing={standing} production={page.production}
              phone={page.identity?.['phone'] ?? null} email={page.identity?.['email'] ?? page.actors[0]?.email ?? null} />
          </div>
          <div className="pc-row" style={{ marginTop: 14 }}>
            <ShareLink path={base} />
            <CopySpec name={c.name} actor={page.actors[0]?.name ?? ''} measurements={page.detail.measurements} />
            <PdfButton characterId={c.id} done={done} total={6} />
          </div>
        </div>
        <nav className="pc-tabs pc-sm" aria-label={`${c.name}: profile`} style={{ overflowX: 'auto' }}>
          {PC_PROFILE_TABS.map((t) => (
            <Link key={t.key} href={`${base}${t.path}`} className="pc-a" aria-current={t.key === tab ? 'page' : undefined} data-testid={`pc-profile-tab-${t.key}`}
              style={{ padding: '9px 13px', fontSize: 13, whiteSpace: 'nowrap', position: 'relative', top: 2,
                color: t.key === tab ? 'var(--pc-ac)' : 'var(--pc-mut)', borderBottom: `2px solid ${t.key === tab ? 'var(--pc-ac)' : 'transparent'}` }}>
              {t.label}
            </Link>
          ))}
        </nav>
        {/* The guided path's next step for this character (Update 5): measure them, then plan their costumes. */}
        <div style={{ margin: '12px 0' }}><NextStep kind="character" id={c.id} /></div>
        <RecordVisit kind="character" id={c.id} />
        {/* minmax(0, 1fr), not 1fr: a bare 1fr grows to its widest child, and this inline style outranks the phone rule
            that keeps .pc-two inside the window, so on a phone the pass card's buttons ran 44px past the edge (the UI
            sweep, 9 December 2026). */}
        <div className="pc-two" style={WIDE.has(tab) ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined}>
          <div>
            {children}
            {/* His wide tabs draw no rail; what this character is connected to (scenes, co-stars, tailor requests) moves under the tab rather than going. */}
            {WIDE.has(tab) ? <div style={{ marginTop: 14 }}><ConnectedPanel kind="character" id={c.id} /></div> : null}
          </div>
          {WIDE.has(tab) ? null : (<div>
            <div className="pc-card pc-rail" data-testid="pc-rail">
              <div className="pc-lab" style={{ fontSize: 12, marginBottom: 10 }}>Connected</div>
              <section><div className="pc-lab">Productions <span className="pc-tg">1</span></div>
                <div style={{ marginBottom: 8 }}><Link href={hrefFor('production', page.production.id)} className="pc-a"><b style={{ fontWeight: 500 }}>{page.production.title}</b></Link>
                  <div className="pc-mono pc-mut" style={{ fontSize: 11.5 }}>{plural(c.sceneCount, 'scene')} · {plural(c.costumeCount, 'costume')}</div></div></section>
              <section><div className="pc-lab">Actor</div>{page.actors.length > 0 ? page.actors.map((a) => a.name).join(', ') : <span className="pc-mut">None yet</span>}</section>
              <section><div className="pc-lab">Moodboard <span className="pc-tg">{page.references?.length ?? 0}</span></div>
                {(page.references ?? []).length === 0 ? <span className="pc-mut">None yet</span>
                  : (page.references ?? []).map((m) => <span key={m.id} className="pc-tg" style={{ margin: '0 4px 4px 0' }}>{m.caption ?? 'Untitled'}</span>)}</section>
              <section><div className="pc-lab">Looks <span className="pc-tg">{page.looks?.length ?? 0}</span></div>
                {(page.looks ?? []).length === 0 ? <span className="pc-mut">None yet</span>
                  : (page.looks ?? []).map((l) => <span key={l.id} className="pc-tg" style={{ margin: '0 4px 4px 0' }}>{(l['name'] as string | null) ?? 'Unnamed look'}</span>)}</section>
            </div>
            {/* Everything else this character is connected to — scenes, co-stars, costumes (Update 5, Prompt 15b). Under
                his card called "Connected", a second "Connected" read as the same card drawn twice (the picture tour,
                21 December 2026), so this one says what it holds. */}
            <div style={{ marginTop: 14 }}><ConnectedPanel kind="character" id={c.id} heading="Linked to this character" /></div>
          </div>)}
        </div>
      </div>
    </div>
  );
}
