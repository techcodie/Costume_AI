'use client';

/**
 * CO-STARS' STYLE PAIRING (preview36 `cp-costars`, design 11319–11326) —
 * preview36 completion. DECIDED: no model, and never called AI.
 *
 * Pick a co-star who shares scenes with this character, and see what the two
 * characters' saved palettes already say: both palettes side by side, the
 * colours they share, whether their main colours separate on screen (a
 * contrast figure computed from the two hex values, lib/style-pairing.ts), and
 * the scenes they share by the parser's cast lists. Every figure is computed
 * from saved colours and the breakdown; nothing is recommended.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { hrefFor } from '../lib/entities';
import { SEPARATES_AT, contrastRatio, mainColour, ratioText, sharedColours, type PairPalette } from '../lib/style-pairing';

export interface PairCoStar { id: string; name: string; shared: { key: string; label: string }[] }
type Read = PairPalette[] | 'unread' | null;

async function palettesOf(characterId: string): Promise<PairPalette[] | 'unread'> {
  try {
    const r = await fetch(`/api/character-profile/${encodeURIComponent(characterId)}/palettes`, { cache: 'no-store' });
    if (!r.ok) return 'unread';
    return ((await r.json()) as { palettes?: PairPalette[] }).palettes ?? [];
  } catch {
    return 'unread';
  }
}

function PaletteColumn({ who, id, read, testid }: { who: string; id: string; read: Read; testid: string }): React.ReactElement {
  return (
    <div className="pair__col" data-testid={testid}>
      <b className="pair__who">{who}</b>
      {read === null ? <p className="tprof__muted" aria-live="polite">Reading the palettes…</p>
        : read === 'unread' ? <p className="tlib__error" role="alert">The palettes could not be read.</p>
          : read.length === 0 ? (
            <p className="tprof__muted" data-testid="pairing-no-palette">No palette yet. <Link href={hrefFor('character', id, { view: 'palettes' })}>Add one</Link></p>
          ) : (
            <ul className="pair__palettes">
              {read.map((p) => (
                <li key={p.id} data-testid="pairing-palette" data-palette={p.id}>
                  <small>{p.name}</small>
                  <span className="tlib__chips">{p.swatches.map((s) => <span key={s.id} className="dcreate__swatch" style={{ background: s.hex }} title={s.hex} />)}</span>
                </li>
              ))}
            </ul>
          )}
    </div>
  );
}

export function StylePairing({ character, coStars }: { character: { id: string; name: string }; coStars: readonly PairCoStar[] }): React.ReactElement {
  const [chosen, setChosen] = useState<string | null>(coStars[0]?.id ?? null);
  const [mine, setMine] = useState<Read>(null);
  const [theirs, setTheirs] = useState<{ id: string; read: Read } | null>(null);
  useEffect(() => {
    let live = true;
    void palettesOf(character.id).then((p) => { if (live) setMine(p); });
    return () => { live = false; };
  }, [character.id]);
  useEffect(() => {
    if (chosen === null) return undefined;
    let live = true;
    setTheirs({ id: chosen, read: null });
    void palettesOf(chosen).then((p) => { if (live) setTheirs({ id: chosen, read: p }); });
    return () => { live = false; };
  }, [chosen]);

  const co = coStars.find((c) => c.id === chosen);
  const theirRead: Read = theirs !== null && theirs.id === chosen ? theirs.read : null;
  const both = Array.isArray(mine) && Array.isArray(theirRead) ? { a: mine, b: theirRead } : null;
  const shared = both === null ? null : sharedColours(both.a, both.b);
  const mains = both === null ? null : { a: mainColour(both.a), b: mainColour(both.b) };
  const ratio = mains?.a != null && mains.b != null ? contrastRatio(mains.a.hex, mains.b.hex) : null;

  return (
    <section className="tprof__panel" data-testid="style-pairing">
      <h3 className="tprof__panel-title">Style pairing</h3>
      <p className="tprof__muted">Two characters who share scenes: their palettes side by side, the colours they share, and whether their main colours separate on screen.</p>
      {co === undefined ? (
        <p className="tlib__empty" data-testid="pairing-none">No co-star in the parser&rsquo;s cast lists shares a scene with {character.name} yet.</p>
      ) : (
        <>
          <label className="pair__pick"><span>Pair with</span>
            <select className="pid__select" value={co.id} data-testid="pairing-costar" onChange={(e) => setChosen(e.target.value)}>
              {coStars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <h4 className="pair__title" data-testid="pairing-title">{character.name} × {co.name} — {co.shared.length} shared scene{co.shared.length === 1 ? '' : 's'}</h4>
          <div className="pair__cols">
            <PaletteColumn who={character.name} id={character.id} read={mine} testid="pairing-mine" />
            <PaletteColumn who={co.name} id={co.id} read={theirRead} testid="pairing-theirs" />
          </div>
          {both === null ? null : (
            <dl className="pair__facts">
              <div data-testid="pairing-shared" data-count={shared?.length ?? 0}>
                <dt>Colours they share</dt>
                <dd>{shared === null || shared.length === 0 ? 'None — no colour is in both palettes.' : (
                  <span className="tlib__chips">{shared.map((h) => <span key={h} className="pair__chip" data-testid="pairing-shared-colour" data-hex={h}><span className="dcreate__swatch" style={{ background: h }} />{h}</span>)}</span>
                )}</dd>
              </div>
              <div data-testid="pairing-contrast" data-ratio={ratio === null ? '' : ratio.toFixed(2)} data-separates={ratio === null ? '' : String(ratio >= SEPARATES_AT)}>
                <dt>Main colours on screen</dt>
                <dd>{mains === null || mains.a === null || mains.b === null || ratio === null
                  ? `${mains?.a === null ? character.name : co.name} has no colour saved yet, so there is nothing to compare.`
                  : <>
                    <span className="dcreate__swatch" style={{ background: mains.a.hex }} title={`${character.name}: ${mains.a.hex}, first colour of ${mains.a.palette}`} />
                    <span className="dcreate__swatch" style={{ background: mains.b.hex }} title={`${co.name}: ${mains.b.hex}, first colour of ${mains.b.palette}`} />
                    {' '}{ratioText(ratio)} — {ratio >= SEPARATES_AT ? 'they separate on screen' : 'close in lightness, so they may merge on screen'}
                  </>}
                </dd>
              </div>
            </dl>
          )}
          <div className="pair__scenes" data-testid="pairing-scenes">
            <span className="dhome__label">Scenes they share</span>
            <ul>{co.shared.map((s) => <li key={s.key} data-testid="pairing-scene" data-scene={s.key}>{s.label}</li>)}</ul>
          </div>
        </>
      )}
    </section>
  );
}
