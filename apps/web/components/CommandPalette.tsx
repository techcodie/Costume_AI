/**
 * SEARCH OR JUMP TO — the command palette. ⌘K / Ctrl+K, or the button at the
 * top of the sidebar.
 *
 * ── WHAT IT SEARCHES, AND FROM WHERE ──
 *
 * Pages from `lib/nav.ts`; scenes, characters and costumes from the same API
 * routes the pages themselves read, fetched when the palette opens. Nothing is
 * cached between openings: a palette that remembered last hour's scenes would
 * offer a scene a re-parse has since merged away.
 *
 * ── IT NAVIGATES BY IDENTITY, NEVER BY POSITION ──
 *
 * Every result carries the href it opens, built from the thing's own id at the
 * moment the result was made — a scene id, a character id, a costume id. The
 * highlighted row is tracked by that result's `id`, not by its index, so a
 * list that re-filters under the cursor cannot make Enter open a different row
 * from the one highlighted.
 *
 * ── KEYBOARD ──
 *
 * The ARIA 1.2 combobox pattern: the input is `role="combobox"` with
 * `aria-expanded`, `aria-controls` and `aria-activedescendant`; the results are
 * a `listbox` of `option`s. Up/Down move, Enter opens, Escape closes and
 * returns focus to whatever opened it.
 *
 * Which draft: the `?script=` in the URL if there is one, otherwise the most
 * recently uploaded — chosen by its upload time, not by where it sits in the
 * response.
 */
'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import type { Draft } from './DraftPicker';
import type { Scene } from '../lib/api';
import { fetchAllScenes } from '../lib/scene-listing';
import { NAV_ITEMS } from '../lib/nav';
import { PALETTE_SOURCES } from '../lib/palette-sources';
import { NavIcon } from './NavIcon';

interface Result {
  /** Unique across kinds: `page:…`, `scene:<id>`, `character:<id>`, `costume:<id>`. */
  id: string;
  /** Page, Scene, Character, Costume — and every kind lib/palette-sources.ts adds. */
  kind: string;
  label: string;
  detail: string;
  href: string;
  /** Lower-cased text the query is matched against. */
  haystack: string;
  /** Scenes only: the number a person would type — the printed one, or `#N`
   *  on a script that prints none. Never both, so typing 4 on a numbered
   *  script cannot land on whatever scene happens to sit fourth. */
  token?: string;
}

type LoadState = 'idle' | 'loading' | 'loaded' | 'failed';

export const OPEN_PALETTE_EVENT = 'cmdk:open';

function newestDraft(drafts: Draft[]): Draft | undefined {
  let best: Draft | undefined;
  for (const d of drafts) {
    if (best === undefined || Date.parse(d.uploadedAt) > Date.parse(best.uploadedAt)) best = d;
  }
  return best;
}

/** The scene's own printed number, or its position marked as such (`#4`). */
function sceneLabel(scene: Scene): string {
  return scene.displayNumber ?? `#${scene.index + 1}`;
}

export function CommandPalette(): React.ReactElement | null {
  const router = useRouter();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [data, setData] = useState<Result[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [activeId, setActiveId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const listId = useId();

  const pages = useMemo<Result[]>(() => NAV_ITEMS
    .filter((i) => i.href !== undefined)
    .map((i) => ({
      id: `page:${i.key}`, kind: 'Page', label: i.name, detail: i.href as string,
      href: i.href as string, haystack: i.name.toLowerCase(),
    })), []);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const [draftsBody, rosterBody] = await Promise.all([
        fetch('/api/drafts').then((r) => (r.ok ? r.json() : Promise.reject(new Error('drafts')))),
        fetch('/api/characters').then((r) => (r.ok ? r.json() : Promise.reject(new Error('characters')))),
      ]);
      const drafts: Draft[] = draftsBody.scripts ?? [];
      const wanted = params.get('script');
      const draft = drafts.find((d) => d.id === wanted) ?? newestDraft(drafts);
      const out: Result[] = [];

      const characters: { id: string; canonicalName: string }[] = rosterBody.characters ?? [];
      for (const c of characters) {
        out.push({
          id: `character:${c.id}`, kind: 'Character', label: c.canonicalName, detail: 'Character',
          href: `/characters/${encodeURIComponent(c.id)}`, haystack: c.canonicalName.toLowerCase(),
        });
      }

      if (draft !== undefined) {
        const scenes = await fetchAllScenes(draft.id);
        const byId = new Map(scenes.map((s) => [s.id, s]));
        for (const s of scenes) {
          const number = sceneLabel(s);
          out.push({
            id: `scene:${s.id}`, kind: 'Scene', label: `${number}  ${s.slug}`,
            detail: s.displayNumber === null ? 'Scene · number is its position' : 'Scene',
            href: `/scene?script=${encodeURIComponent(draft.id)}&scene=${encodeURIComponent(s.id)}`,
            haystack: `${number.toLowerCase()} ${s.slug.toLowerCase()}`,
            token: number.toLowerCase(),
          });
        }
        // Costumes come from the same budget read the costume page makes.
        const budget = await fetch(`/api/scripts/${draft.id}/budget`)
          .then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const costumes: { id: string; character: string; sceneRowIds: string[] }[] = budget?.costumes ?? [];
        for (const c of costumes) {
          const first = c.sceneRowIds.map((id) => byId.get(id)).find((s) => s !== undefined);
          const from = first === undefined ? '' : ` · from ${sceneLabel(first)}`;
          out.push({
            id: `costume:${c.id}`, kind: 'Costume', label: c.character,
            detail: `Costume · ${c.sceneRowIds.length} scene${c.sceneRowIds.length === 1 ? '' : 's'}${from}`,
            href: `/costume?script=${encodeURIComponent(draft.id)}&costume=${encodeURIComponent(c.id)}`,
            haystack: `${c.character.toLowerCase()} costume`,
          });
        }
      }
      // The prototype parity build's records: workshops, orders, and later kinds.
      const extra = await Promise.all(PALETTE_SOURCES.map((src) => fetch(src.url)
        .then((r) => (r.ok ? r.json() : null)).then((b) => (b === null ? [] : src.rows(b))).catch(() => [])));
      for (const rows of extra) out.push(...rows);
      setData(out);
      setState('loaded');
    } catch {
      setState('failed');
    }
  }, [params]);

  const show = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setQuery('');
    setActiveId(null);
    setOpen(true);
    void load();
  }, [load]);

  const hide = useCallback(() => {
    setOpen(false);
    returnFocus.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) hide(); else show();
      }
    };
    const onOpen = (): void => show();
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, [open, show, hide]);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = [...pages, ...data];
    if (q === '') return pages;
    // A bare number (or "#4") matches scene numbers exactly first, then anything containing it.
    const number = q.replace(/^#/, '');
    const exact = all.filter((r) => r.token !== undefined
      && (r.token === number || r.token === `#${number}`));
    const rest = all.filter((r) => !exact.includes(r) && r.haystack.includes(q));
    return [...exact, ...rest].slice(0, 50);
  }, [query, pages, data]);

  // Keep the highlight on the same RESULT when the list changes; fall back to the first.
  const active = results.find((r) => r.id === activeId) ?? results[0];

  const go = (r: Result | undefined): void => {
    if (r === undefined) return;
    setOpen(false);
    router.push(r.href);
  };

  const onInputKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); hide(); return; }
    if (e.key === 'Enter') { e.preventDefault(); go(active); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (results.length === 0) return;
    const at = active === undefined ? -1 : results.findIndex((r) => r.id === active.id);
    const next = e.key === 'ArrowDown'
      ? results[(at + 1) % results.length]
      : results[(at - 1 + results.length) % results.length];
    setActiveId(next?.id ?? null);
  };

  useEffect(() => {
    if (active === undefined) return;
    document.getElementById(`${listId}-${active.id}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);

  if (!open) return null;

  return (
    <div className="cmdk" data-testid="cmdk">
      <div className="cmdk__scrim" onClick={hide} aria-hidden="true" />
      <div className="cmdk__dialog" role="dialog" aria-modal="true" aria-label="Search or jump to">
        <div className="cmdk__field">
          <NavIcon name="search" />
          <input
            ref={inputRef}
            className="cmdk__input"
            data-testid="cmdk-input"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active === undefined ? undefined : `${listId}-${active.id}`}
            aria-label="Search pages, scenes, characters and costumes"
            placeholder="Search pages, scenes by number or heading, characters, costumes…"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveId(null); }}
            onKeyDown={onInputKey}
          />
          <kbd className="cmdk__kbd">esc</kbd>
        </div>
        <ul className="cmdk__list" id={listId} role="listbox" aria-label="Results">
          {results.map((r) => (
            <li
              key={r.id}
              id={`${listId}-${r.id}`}
              role="option"
              aria-selected={active?.id === r.id}
              className={`cmdk__option${active?.id === r.id ? ' is-active' : ''}`}
              data-testid="cmdk-option"
              data-result={r.id}
              onMouseMove={() => setActiveId(r.id)}
              onClick={() => go(r)}
            >
              <span className="cmdk__kind">{r.kind}</span>
              <span className="cmdk__label">{r.label}</span>
              <span className="cmdk__detail">{r.detail}</span>
            </li>
          ))}
        </ul>
        <div className="cmdk__status" role="status" data-testid="cmdk-status">
          {state === 'loading' ? 'Loading scenes, characters and costumes…' : null}
          {state === 'failed'
            ? 'Scenes, characters and costumes could not be loaded — only pages are listed. Close and reopen to try again.'
            : null}
          {state === 'loaded' && results.length === 0 ? `Nothing matches “${query}”.` : null}
        </div>
      </div>
    </div>
  );
}
