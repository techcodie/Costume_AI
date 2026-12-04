'use client';

/**
 * THE TEACHER'S CHARACTERS TAB (his `chars()`): "Find a character", a pill per
 * production, the count, and a card per character.
 *
 * His count line reads "N characters · M in more than one project". A
 * character here is one production's (the same name in two productions is two
 * characters, never merged by its spelling), so the second figure would always
 * be 0; the line says how many productions the shown characters come from.
 */
import { useEffect, useMemo, useState } from 'react';

import { CastPhotos } from './CastPhotos';
import { CharacterCard, type PcCharacter, type PcPlan } from './CharacterCard';

export function CharactersList({ characters, plans, measureTotal, currentProjectId, initialQ = '', initialProduction = '' }: {
  characters: PcCharacter[];
  /** production id → character name (upper-cased) → the budget plan's figures; null when the budgets could not be read. */
  plans: Record<string, Record<string, PcPlan>> | null;
  measureTotal: number;
  currentProjectId: string;
  /** `?q=` and `?production=` from the address: the place a person was in, kept through opening a character and Back. */
  initialQ?: string;
  initialProduction?: string;
}): React.ReactElement {
  const productions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of characters) if (!seen.has(c.projectId)) seen.set(c.projectId, c.projectTitle);
    return [...seen.entries()];
  }, [characters]);
  const [q, setQ] = useState(initialQ);
  const [photosOpen, setPhotosOpen] = useState(false);
  /* A production filter from the address counts only if it is one of the productions listed; anything else is All. */
  const [pf, setPf] = useState<string>(productions.some(([id]) => id === initialProduction) ? initialProduction : 'ALL');
  useEffect(() => {
    const url = new URL(window.location.href);
    if (q === '') url.searchParams.delete('q'); else url.searchParams.set('q', q);
    if (pf === 'ALL') url.searchParams.delete('production'); else url.searchParams.set('production', pf);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.href);
  }, [q, pf]);
  const planOf = (c: PcCharacter): PcPlan | null => {
    if (plans === null) return null;
    const mine = plans[c.projectId];
    if (mine === undefined) return null;
    return mine[c.normalized.toUpperCase()] ?? mine[c.name.toUpperCase()] ?? { plannedMinor: 0, costumes: 0, unpriced: 0, standing: '' };
  };
  const maxPlanned = Math.max(0, ...characters.map((c) => planOf(c)?.plannedMinor ?? 0));
  const needle = q.trim().toUpperCase();
  const shown = characters.filter((c) => (pf === 'ALL' || c.projectId === pf) && (needle === '' || c.name.toUpperCase().includes(needle) || c.actors.some((a) => a.toUpperCase().includes(needle))));
  const across = new Set(shown.map((c) => c.projectId)).size;
  return (
    <div data-testid="pc-characters">
      <div className="pc-row" style={{ marginBottom: 16 }}>
        <input className="pc-s" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a character" aria-label="Find a character"
          style={{ maxWidth: 260, padding: '8px 12px', border: 0, background: 'var(--pc-card)', borderRadius: 8 }} data-testid="pc-characters-search" />
        <div className="pc-pills" role="group" aria-label="Production">
          <button type="button" className={`pc-pill${pf === 'ALL' ? ' pc-on' : ''}`} aria-pressed={pf === 'ALL'} onClick={() => setPf('ALL')} data-testid="pc-characters-all">All projects</button>
          {productions.map(([id, title]) => (
            <button key={id} type="button" className={`pc-pill${pf === id ? ' pc-on' : ''}`} aria-pressed={pf === id} onClick={() => setPf(id)} data-testid="pc-characters-production" data-project={id}>{title}</button>
          ))}
        </div>
        <span className="pc-sp" />
        <span className="pc-mono pc-mut" style={{ fontSize: 12 }} data-testid="pc-characters-count">
          {shown.length} character{shown.length === 1 ? '' : 's'} · {across} production{across === 1 ? '' : 's'}
        </span>
        {characters.length === 0 ? null : (
          <button type="button" className="pc-btn" onClick={() => setPhotosOpen((o) => !o)} aria-expanded={photosOpen} data-testid="pc-cast-photos-open">
            Add cast photos
          </button>
        )}
      </div>
      {photosOpen && characters.length > 0 ? (
        <div style={{ marginBottom: 16 }}>
          {/* The production in view when one is picked; else the one the session is in, when it has characters. */}
          <CastPhotos characters={characters} productions={productions} onClose={() => setPhotosOpen(false)}
            defaultProjectId={pf !== 'ALL' ? pf : productions.some(([id]) => id === currentProjectId) ? currentProjectId : productions[0]?.[0] ?? currentProjectId} />
        </div>
      ) : null}
      {characters.length === 0 ? (
        <div className="pc-card" data-testid="empty-roster">
          <div className="pc-lab">No characters yet</div>
          <p style={{ margin: '8px 0 0', fontSize: 14 }}>Characters come from the script: every character who speaks, as the parser reads them. Upload a script in <a href="/scene" className="pc-a" style={{ textDecoration: 'underline' }}>Scene Studio</a> and they appear here.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="pc-mut" data-testid="pc-characters-none">No character matches “{q}”.</p>
      ) : (
        <div className="pc-cgrid" id="cg">
          {shown.map((c) => <CharacterCard key={c.id} c={c} plan={planOf(c)} maxPlanned={maxPlanned} measureTotal={measureTotal} currentProjectId={currentProjectId} />)}
        </div>
      )}
    </div>
  );
}
