'use client';

/**
 * WEBSITE FONTS — sir's 7 December page (his `html()`, `availHTML()`): the
 * house faces, then his catalogue of alternatives, each card with "Replace"
 * buttons for the four faces. A replacement shows on the whole site at once,
 * in this browser (lib/site-fonts.ts says why it is a browser preference).
 */
import { useEffect, useState } from 'react';

import {
  FONT_CATEGORIES, FONT_COUNT, HOUSE_FACES, applyReplacements, familyOf, fontHref, readReplacements, saveReplacements, toggleReplacement,
  type FontReplacements,
} from '../../lib/site-fonts';

function useFontLinks(fonts: readonly string[]): void {
  useEffect(() => {
    for (const font of fonts) {
      const id = `font-${font.replace(/\W/g, '')}`;
      if (document.getElementById(id) !== null) continue;
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = fontHref(font);
      document.head.appendChild(link);
    }
  }, [fonts]);
}

export function WebsiteFonts(): React.ReactElement {
  const [tab, setTab] = useState<'used' | 'avail'>('used');
  const [cat, setCat] = useState(-1);
  const [rep, setRep] = useState<FontReplacements>({});
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setRep(readReplacements()); setHydrated(true); }, []);

  const shown = FONT_CATEGORIES.filter((_, i) => cat < 0 || cat === i);
  const toLoad = tab === 'avail' ? shown.flatMap((c) => c.fonts.map(([f]) => f)) : Object.values(rep);
  useFontLinks(toLoad);

  const change = (next: FontReplacements): void => {
    setRep(next);
    saveReplacements(next);
    applyReplacements(next);
  };
  const active = Object.entries(rep);

  return (
    <div className="sv-fn-wrap" data-testid="fonts" data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="sv-fn-hero">
        <div>
          <small>WEBSITE FONTS</small>
          {/* The page head already says "Website fonts" in his h1; this is the hero's line under it, so one h1 a page. */}
          <h2>Every font on the site, category by category</h2>
          <p>See what is used today, or pick a replacement and watch the whole site change.</p>
        </div>
      </div>
      <div className="sv-fn-tabs" role="tablist" aria-label="Website fonts">
        <button type="button" role="tab" aria-selected={tab === 'used'} className={tab === 'used' ? 'sv-on' : ''} onClick={() => setTab('used')} data-testid="fonts-tab-used">
          Used fonts<em>{HOUSE_FACES.length}</em>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'avail'} className={tab === 'avail' ? 'sv-on' : ''} onClick={() => setTab('avail')} data-testid="fonts-tab-avail">
          Available fonts<em>{FONT_COUNT}</em>
        </button>
      </div>
      {active.length > 0 ? (
        <div className="sv-fn-rb" data-testid="fonts-active">
          <b>Active on the whole site, in this browser</b>
          <span>{active.map(([face, font]) => <i key={face} data-face={face}>{face} <u>→</u> <em style={{ fontFamily: familyOf(font) }}>{font}</em></i>)}</span>
          <button type="button" onClick={() => change({})} data-testid="fonts-reset">Reset all</button>
        </div>
      ) : null}

      {tab === 'used' ? (
        <section className="sv-fn-av" data-testid="fonts-used">
          <h3>House fonts<small>What the site is set in. Each one can be replaced from Available fonts; a replacement changes every page for you.</small></h3>
          <div className="sv-fn-cards">
            {HOUSE_FACES.map((h) => {
              const now = rep[h.face];
              const family = now === undefined ? `'${h.face}',${h.generic}` : familyOf(now);
              return (
                <article key={h.face} className="sv-fn-fc" data-testid="fonts-face" data-face={h.face}>
                  <div className="sv-fn-sp" style={{ fontFamily: family }}>Aa</div>
                  <b style={{ fontFamily: family }}>{h.face}</b>
                  <small>{h.where}</small>
                  <div className="sv-fn-ln" style={{ fontFamily: family }}>{h.note}</div>
                  {now === undefined ? null : (
                    <div className="sv-fn-rp">
                      <span>Replaced with {now}</span>
                      <button type="button" onClick={() => change(toggleReplacement(rep, h.face, now))} data-testid="fonts-put-back">Put back</button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        <>
          <div className="sv-fn-gs" data-testid="fonts-categories">
            <button type="button" className={cat < 0 ? 'sv-on' : ''} onClick={() => setCat(-1)}>All categories<em>{FONT_COUNT}</em></button>
            {FONT_CATEGORIES.map((c, i) => (
              <button key={c.name} type="button" className={cat === i ? 'sv-on' : ''} onClick={() => setCat(i)} data-category={c.name}>
                {c.name.split(',')[0]}<em>{c.fonts.length}</em>
              </button>
            ))}
          </div>
          {shown.map((c) => (
            <section key={c.name} className="sv-fn-av" data-testid="fonts-category" data-category={c.name}>
              <h3>{c.name}<small>{c.text}</small></h3>
              <div className="sv-fn-cards">
                {c.fonts.map(([font, line]) => (
                  <article key={font} className="sv-fn-fc" data-card="" data-testid="fonts-card" data-font={font}>
                    <div className="sv-fn-sp" style={{ fontFamily: familyOf(font) }}>Aa</div>
                    <b style={{ fontFamily: familyOf(font) }}>{font}</b>
                    <small>{line}</small>
                    <div className="sv-fn-ln" style={{ fontFamily: familyOf(font) }}>Costume designers, one platform</div>
                    <div className="sv-fn-rp">
                      <span>Replace</span>
                      {HOUSE_FACES.map((h) => (
                        <button key={h.face} type="button" disabled={!hydrated} className={rep[h.face] === font ? 'sv-on' : ''}
                          title={`Use ${font} for ${h.where}`} aria-pressed={rep[h.face] === font}
                          onClick={() => change(toggleReplacement(rep, h.face, font))} data-testid="fonts-replace" data-face={h.face}>
                          {h.face}
                        </button>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
