/**
 * THE CHARACTERS TAB'S CARD GRID — sir's 10 December Characters tab.
 *
 * One card per speaking character: their standing, scenes, costumes, the
 * money planned for them, and a dot for every scene they have a cue in, laid
 * along a line that is the WHOLE script. Every fact is decided in
 * lib/character-grid.ts; this file only draws it. A card is a button that
 * opens that character's script below the grid.
 *
 * ── WHAT THE GRID SAYS ABOUT ITSELF ──
 *
 * The note under the cards is not decoration. A dot is a CUE, so a scene where
 * somebody appears without a line has no dot; a costume number is ours; a
 * standing is the budget's tier, set partly by a number on the rate card; and a
 * money figure is the plan's lines, a floor when some costumes have none. Each
 * of those is said once, where the figures are.
 *
 * ── THE CARD'S NAME IS ITS TEXT ──
 *
 * No `aria-label`: the accessible name is the card's own visible words, so the
 * two cannot carry different claims. The dots are drawn for the eye and hidden
 * from the accessibility tree; the script the card opens lists the same scenes
 * in words.
 */
'use client';

import { useMemo, useState } from 'react';

import {
  costumeTone, dotSize, moneyWords, sortCards,
  type CharacterGridModel, type GridCard, type GridSort,
} from '../lib/character-grid';
import { hue } from '../lib/pc';
import { STANDING_WORD } from '../lib/pc-card';

const SORTS: { key: GridSort; label: string }[] = [
  { key: 'scenes', label: 'Most scenes' },
  { key: 'first', label: 'Script order' },
  { key: 'name', label: 'Name' },
];

function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`;
}

function Card({ card, model, selected, onPick }: {
  card: GridCard; model: CharacterGridModel; selected: boolean; onPick: (key: string) => void;
}): React.ReactElement {
  const money = moneyWords(card.money);
  const standing = card.standing === null ? null : STANDING_WORD[card.standing] ?? null;
  const n = Math.max(model.sceneCount, 1);
  const meta = [
    standing,
    plural(card.scenes, 'scene'),
    card.heardOnly ? 'heard only' : card.costumes === null ? 'costumes not read' : plural(card.costumes, 'costume'),
  ].filter((x): x is string => x !== null).join(' · ');
  return (
    <li className="sides-grid__item">
      <button
        type="button"
        className={`sides-grid__card${selected ? ' is-on' : ''}`}
        data-testid="char-card"
        data-key={card.key}
        data-scenes={card.scenes}
        data-lines={card.lines}
        data-costumes={card.costumes ?? ''}
        data-standing={card.standing ?? ''}
        data-money={card.money.state}
        data-heard-only={card.heardOnly ? 'true' : 'false'}
        aria-pressed={selected}
        onClick={() => onPick(card.key)}
      >
        <span className="sides-grid__top">
          <span className="sides-grid__avatar" aria-hidden="true" style={{ background: hue(card.name) }}>
            {card.name.slice(0, 1)}
          </span>
          <span className="sides-grid__who">
            <span className="sides-grid__name" data-testid="char-card-name">{card.name}</span>
            <span className="sides-grid__meta" data-testid="char-card-meta">{meta}</span>
            <span
              className={`sides-grid__money is-${card.money.state}`}
              data-testid="char-card-money"
              title={money.title}
            >
              {money.text}
            </span>
          </span>
        </span>
        <span
          className="sides-grid__line"
          aria-hidden="true"
          data-testid="char-timeline"
          data-length={model.sceneCount}
          style={{ '--dot': `${dotSize(model.sceneCount)}px` } as React.CSSProperties}
        >
          {card.dots.map((dot) => (
            <span
              key={dot.sceneId}
              className={`sides-grid__dot${dot.starts ? ' is-new' : ''}${dot.voice ? ' is-voice' : ''}`}
              data-testid="char-dot"
              data-scene={dot.sceneId}
              data-scene-key={dot.sceneKey}
              data-costume={dot.costumeKey ?? ''}
              data-ordinal={dot.ordinal ?? ''}
              data-tone={dot.ordinal === null ? undefined : costumeTone(dot.ordinal)}
              title={
                `${dot.label.text} ${dot.slug}`
                + (dot.voice ? ' · heard, not seen' : dot.ordinal === null ? '' : ` · costume ${dot.ordinal}, our numbering`)
                + (dot.starts ? ' · a new costume starts here' : '')
              }
              style={{ left: `${((dot.at + 0.5) / n) * 100}%` }}
            />
          ))}
        </span>
        {model.ends !== null ? (
          <span className="sides-grid__ends" aria-hidden="true">
            <span className={model.ends.first.ours ? 'is-ours' : undefined}>{model.ends.first.text}</span>
            <span className={model.ends.last.ours ? 'is-ours' : undefined}>{model.ends.last.text}</span>
          </span>
        ) : null}
      </button>
    </li>
  );
}

export function CharacterGrid({ model, selectedKey, onPick }: {
  model: CharacterGridModel;
  /** The character whose script is open below, or null. */
  selectedKey: string | null;
  onPick: (key: string) => void;
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<GridSort>('scenes');

  const shown = useMemo(() => {
    const q = query.trim().toUpperCase();
    const found = q === '' ? model.cards
      : model.cards.filter((c) => c.name.toUpperCase().includes(q) || c.key.includes(q));
    return sortCards(found, sort);
  }, [model.cards, query, sort]);

  const anyStanding = model.cards.some((c) => c.standing !== null);
  const anyMoney = model.cards.some((c) => c.money.state === 'planned' || c.money.state === 'partial');
  // An unread plan is UNKNOWN, not a plan with no lines.
  const planUnread = model.cards.some((c) => c.money.state === 'unread');
  const numbersOurs = model.ends?.first.ours === true;

  return (
    <section
      className="sides-grid no-print"
      aria-label="Characters"
      data-testid="char-grid"
      data-scenes={model.sceneCount}
    >
      <div className="sides-grid__bar">
        <p className="sides-grid__count" data-testid="sides-roster-count">
          {plural(model.cards.length, 'character')} with a cue in this draft
        </p>
        <label className="sides-grid__field">
          <span className="sides-grid__label">Find</span>
          <input
            type="search"
            className="sides-grid__input"
            data-testid="sides-search"
            value={query}
            placeholder="Name"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="sides-grid__field">
          <span className="sides-grid__label">Order</span>
          <select
            className="sides-grid__input"
            data-testid="char-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as GridSort)}
          >
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {shown.length === 0 ? (
        <p className="sides-grid__empty" data-testid="sides-search-empty">No name matches “{query}”.</p>
      ) : (
        <ul className="sides-grid__cards" data-testid="char-cards">
          {shown.map((card) => (
            <Card key={card.key} card={card} model={model} selected={card.key === selectedKey} onPick={onPick} />
          ))}
        </ul>
      )}

      {/*
        WHAT THE FIGURES ARE, ONCE, WHERE THEY ARE. Each clause names a source
        or a limit a reader would otherwise have to guess.
      */}
      <p className="sides-grid__note" data-testid="char-grid-note">
        Each line is the whole script, {numbersOurs ? 'our count of ' : ''}{plural(model.sceneCount, 'scene')} from
        {' '}{model.ends?.first.text ?? '—'} to {model.ends?.last.text ?? '—'}. A dot is a scene where they have a
        cue, coloured by their costume in our numbering; a ringed dot is where a new one starts and a hollow one is
        heard, not seen. Someone in a scene without a line is not detected, so has no dot.
        {anyStanding
          ? ` Standing is the budget's tier: one scene is incidental, the most-seen are lead (as many as ${
            model.rateCardSource === 'seed' ? 'the example rate card' : 'the rate card'} counts), the rest supporting.`
          : ''}
        {planUnread
          ? ' The budget plan could not be read, so no money is shown — that is unknown, not nothing planned.'
          : <>
            {' '}Money is the budget plan&rsquo;s lines for their costumes, before wastage, contingency and tax
            {anyMoney ? '; “≥” means some costumes have no lines yet.' : ' — none has lines yet.'}
          </>}
      </p>
    </section>
  );
}
