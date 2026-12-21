'use client';

/**
 * The teacher's group page (`hubHTML`, the "mix" cards he chose): his heading
 * with the group's number, and a card for every subject in the group.
 *
 * His cards also carry a status chip, a week's progress chart, three stats
 * and the members assigned. Every one of those is a prototype's example
 * ("2 overdue", "+6%", "4 members assigned"), so none is drawn: a card shows
 * the one real figure the app keeps for it, or none. A page not built yet
 * says "Coming soon" in his own status chip.
 *
 * On Design Studio, whose page wraps it in WordsProvider (0228), the group's
 * line, the cards' captions and their "Open" are texts typed over in Live
 * editing; on every other group there is no provider and they are the design's
 * own words. The group's and cards' names are renamed in sir's CMS (Site ▸ Menus
 * and pages, lib/site-menus.ts), so they are not texts here too: one name, one
 * place to change it. Tags are the search's, and "Coming soon" is a state.
 */
import Link from 'next/link';
import { useRef, useState } from 'react';

import type { NavCounts } from '../../lib/nav';
import { STUDIO_TAGS, type StudioGroup, type StudioTypeCard } from '../../lib/studio';
import { W, useWordOf } from '../site/Words';
import { Arr } from './StudioMenuPanel';
import { StudioIcon } from './StudioIcon';

const COUNT_WORD: Readonly<Record<keyof NavCounts, string>> = {
  projects: 'projects', scripts: 'scripts', characters: 'characters', charactersCurrent: 'characters', houses: 'houses',
  vendors: 'tailors', moodboards: 'boards', members: 'members', tailorRequestsOpen: 'open',
};

/** His "What are you working on today?" strip, which drags sideways as his does. */
function TypeStrip({ cards }: { cards: readonly StudioTypeCard[] }): React.ReactElement {
  const view = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  return (
    <section className="sv-ct" data-ct="" data-testid="studio-content-types">
      <div className="sv-cth">
        <div>
          <h3>What are you working on today?</h3>
          {/* His line said the analysis is tuned to the format and adjusts by itself. It is not and does not, so, as on
              /content (app/content/page.tsx), the line says what the strip holds. */}
          <p>The formats a production can be set to, and the productions using each.</p>
        </div>
      </div>
      <div ref={view} className="sv-ctv" data-ctv=""
        onMouseDown={(e) => { const v = view.current; if (v !== null) { drag.current = { x: e.clientX, left: v.scrollLeft, moved: false }; v.classList.add('sv-drag'); } }}
        onMouseMove={(e) => { const d = drag.current; const v = view.current; if (d === null || v === null) return; const dx = e.clientX - d.x; if (Math.abs(dx) > 4) d.moved = true; v.scrollLeft = d.left - dx; }}
        onMouseUp={() => { view.current?.classList.remove('sv-drag'); setTimeout(() => { drag.current = null; }, 0); }}
        onMouseLeave={() => { view.current?.classList.remove('sv-drag'); drag.current = null; }}
        onClickCapture={(e) => { if (drag.current?.moved === true) { e.preventDefault(); e.stopPropagation(); } }}>
        <div className="sv-ctt">
          {cards.map((c) => (
            <Link key={c.label} href="/content" className="sv-ctc sv-a" data-ctype={c.label}
              data-testid="studio-content-type" data-soon={c.key === null ? 'yes' : 'no'} data-key={c.key ?? undefined}>
              <span className="sv-cti">{c.emoji}</span>
              <span className="sv-ctk">{c.key === null ? 'Coming soon' : `${c.projects ?? '—'} ${c.projects === 1 ? 'project' : 'projects'}`}</span>
              <b>{c.label}</b>
              <small>{c.text}</small>
              <span className="sv-ctar"><Arr s={11} /></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function StudioHub({ group, number, counts, types }: { group: StudioGroup; number: number; counts: NavCounts | null; types: readonly StudioTypeCard[] | null }): React.ReactElement {
  const [q, setQ] = useState('');
  const word = useWordOf();
  const tint = { '--sv-c': group.c, '--sv-bgc': group.bg } as React.CSSProperties;
  return (
    <div data-hubw="" className="sv-own" data-testid={`studio-hub-${group.slug}`}>
      <div className="sv-hh" style={tint}>
        <span className="sv-hn">{String(number).padStart(2, '0')}</span>
        <div>
          <h1 className="sv-hh-t">{group.n}<span className="sv-chosen" data-ch="" /></h1>
          <p>{group.cap === '' ? null : <W s="design-studio.head">{group.cap}</W>}</p>
        </div>
        <div className="sv-hr">
          <label className="sv-hsr">
            <StudioIcon n="search" s={15} />
            <input data-hsr="" placeholder={`Search in ${group.n}…`} value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search in ${group.n}`} />
          </label>
        </div>
      </div>
      {types === null ? null : <TypeStrip cards={types} />}
      <div className="sv-hubgrid " data-hg="">
        {group.items.filter((i) => q === '' || `${i.label} ${word('design-studio.card', i.caption)} ${(STUDIO_TAGS[i.label] ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase())).map((i) => {
          const soon = i.href.startsWith('/soon/');
          const real = i.count === undefined || counts === null ? undefined : counts[i.count];
          return (
            <Link key={i.key} href={i.href} className="sv-hc sv-f-mix sv-a" style={tint} data-side={`${group.n}|${i.label}`} data-testid={`studio-card-${i.key}`}>
              <span className="sv-gt">
                <span className="sv-tile"><StudioIcon n={i.icon} s={20} /></span>
                {soon ? <span className="sv-stt sv-s-new" data-testid="studio-card-soon"><StudioIcon n="clock" s={12} sw={2} />Coming soon</span> : null}
              </span>
              <h4>{i.label}</h4>
              <p>{i.caption === '' ? null : <W s="design-studio.card">{i.caption}</W>}</p>
              <span className="sv-htg">{(STUDIO_TAGS[i.label] ?? []).map((t) => <em key={t}>{t}</em>)}</span>
              {real === undefined || i.count === undefined ? null : (
                <span className="sv-gs"><b data-testid={`studio-count-${i.key}`}>{real}<small>{COUNT_WORD[i.count]}</small></b></span>
              )}
              <span className="sv-gb"><span className="sv-cta"><W s="design-studio.card">Open</W></span><span className="sv-rd"><StudioIcon n="arrowr" s={15} sw={2} /></span></span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
