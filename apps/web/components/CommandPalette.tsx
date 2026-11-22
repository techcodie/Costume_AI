/**
 * SEARCH OR JUMP TO — the command palette. ⌘K / Ctrl+K, or the button at the
 * top of the sidebar. Made whole in Update 5, Prompt 15c (D54).
 *
 * ── WHAT IT SEARCHES, AND FROM WHERE ──
 *
 * Pages from `lib/nav.ts`; every kind of record from the server
 * (`GET /v1/search`: one query per kind, trigram or prefix, inside your
 * organisation by row-level security); the verbs of `lib/actions.ts`, each
 * shown only to the roles that may use it; and, before anything is typed,
 * your Recent items and the Actions. Kinds the server does not search yet come
 * from `lib/palette-sources.ts`, one GET each, as before. Nothing is cached
 * between openings: a palette that remembered last hour's scenes would offer
 * a scene a re-parse has since merged away.
 *
 * ── IT NAVIGATES BY IDENTITY, NEVER BY POSITION ──
 *
 * Every result carries the href it opens, built by the registry from the
 * record's own identity at the moment the result was made — a scene by its
 * key, never its row id. The highlighted row is tracked by that result's `id`,
 * not by its index, so a list that re-filters under the cursor cannot make
 * Enter open a different row from the one highlighted.
 *
 * ── SCENES BY NUMBER ──
 *
 * By the number the script prints, or `#N` on a script that prints none —
 * never both, so typing 4 on a numbered script cannot land on whatever scene
 * happens to sit fourth. A query that looks like a number puts scenes first.
 *
 * ── KEYBOARD ──
 *
 * The ARIA 1.2 combobox pattern: the input is `role="combobox"` with
 * `aria-expanded`, `aria-controls` and `aria-activedescendant`; the results are
 * a `listbox` of `option`s. Up/Down move, Enter opens, Escape closes and
 * returns focus to whatever opened it.
 */
'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { HELPER_ASK_EVENT, actionsFor, characterActions, nextTheme, type PaletteAction } from '../lib/actions';
import { ENTITY_KINDS, hrefFor, isEntityKey, nounFor, type EntityKey } from '../lib/entities';
import { NAV_ITEMS } from '../lib/nav';
import { PALETTE_SOURCES, type PaletteRow } from '../lib/palette-sources';
import { NavIcon } from './NavIcon';

interface Result {
  /** Unique across kinds: `page:…`, `action:…`, `<kind>:<identity>`, `recent:<kind>:<identity>`. */
  id: string;
  kind: string;
  label: string;
  detail: string;
  /** Where Enter goes; an action may run instead. */
  href: string | null;
  action?: PaletteAction;
  /** Lower-cased text a client-side match reads (pages, actions, browser-side sources). */
  haystack: string;
}

interface SearchItem { kind: string; id: string; label: string; parent: string | null; detail: string | null }
interface SearchBody {
  groups?: { kind: string; items: SearchItem[] }[];
  failed?: string[];
  recent?: { kind: string; id: string; at: string; label: string | null; parent: string | null; removed: boolean }[];
}

type LoadState = 'idle' | 'loading' | 'loaded' | 'failed';

export const OPEN_PALETTE_EVENT = 'cmdk:open';

/** Typing this many characters asks the server; fewer shows Recent and Actions. */
const MIN_QUERY = 2;
const NUMBER_LIKE = /^#?\d+[a-z]?$/i;

/** One server result as a palette row, its link built by the registry. Null when the registry refuses it. */
function rowOf(item: SearchItem, prefix = ''): Result | null {
  if (!isEntityKey(item.kind)) return null;
  const kind = item.kind as EntityKey;
  try {
    const href = hrefFor(kind, item.id, item.parent === null || ENTITY_KINDS[kind].parent === undefined ? {} : { parent: item.parent });
    return {
      id: `${prefix}${kind}:${item.id}`, kind: nounFor(kind), label: item.label,
      detail: item.detail ?? '', href, haystack: item.label.toLowerCase(),
    };
  } catch {
    return null;
  }
}

function actionRow(a: PaletteAction): Result {
  return {
    id: `action:${a.key}`, kind: 'Action', label: a.label, detail: '', action: a,
    href: a.run.kind === 'go' ? a.run.href : null, haystack: `${a.label} ${a.words}`.toLowerCase(),
  };
}

export function CommandPalette({ persona = null }: { persona?: string | null }): React.ReactElement | null {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Result[]>([]);
  const [recent, setRecent] = useState<Result[]>([]);
  const [browserRows, setBrowserRows] = useState<PaletteRow[]>([]);
  const [failedKinds, setFailedKinds] = useState<string[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [activeId, setActiveId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const asked = useRef(0);
  const listId = useId();

  const actions = useMemo(() => actionsFor(persona), [persona]);

  const pages = useMemo<Result[]>(() => NAV_ITEMS
    .filter((i) => i.href !== undefined)
    .map((i) => ({
      id: `page:${i.key}`, kind: 'Page', label: i.name, detail: i.href as string,
      href: i.href as string, haystack: i.name.toLowerCase(),
    })), []);

  /** On opening: Recent from the server, and the kinds the server does not search yet. */
  const loadOpening = useCallback(async () => {
    setState('loading');
    try {
      const [recentBody, extra] = await Promise.all([
        fetch('/api/search?q=').then((r) => (r.ok ? r.json() as Promise<SearchBody> : Promise.reject(new Error('recent')))),
        Promise.all(PALETTE_SOURCES.map((src) => fetch(src.url)
          .then((r) => (r.ok ? r.json() : null)).then((b) => (b === null ? [] : src.rows(b))).catch(() => []))),
      ]);
      setRecent((recentBody.recent ?? []).flatMap((r) => {
        if (r.removed || r.label === null) return [];
        const row = rowOf({ kind: r.kind, id: r.id, label: r.label, parent: r.parent, detail: 'Recent' }, 'recent:');
        return row === null ? [] : [row];
      }));
      setBrowserRows(extra.flat());
      setState('loaded');
    } catch {
      setState('failed');
    }
  }, []);

  /** On typing: the server's answer, every kind at once; a stale answer is dropped by its ticket. */
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < MIN_QUERY) { setFound([]); setFailedKinds([]); return; }
    const ticket = asked.current + 1;
    asked.current = ticket;
    const timer = window.setTimeout(() => {
      setState('loading');
      fetch(`/api/search?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() as Promise<SearchBody> : Promise.reject(new Error('search'))))
        .then((body) => {
          if (asked.current !== ticket) return;
          const groups = body.groups ?? [];
          // A number-like query puts scenes first; otherwise the server's kind order stands.
          const ordered = NUMBER_LIKE.test(q)
            ? [...groups.filter((g) => g.kind === 'scene'), ...groups.filter((g) => g.kind !== 'scene')]
            : groups;
          const rows: Result[] = [];
          for (const g of ordered) {
            for (const item of g.items) {
              const row = rowOf(item);
              if (row !== null) rows.push(row);
              if (item.kind === 'character') {
                for (const a of actionsFor(persona, characterActions({ id: item.id, label: item.label }))) rows.push(actionRow(a));
              }
            }
          }
          setFound(rows);
          setFailedKinds((body.failed ?? []).filter(isEntityKey).map((k) => nounFor(k as EntityKey, 2)));
          setState('loaded');
        })
        .catch(() => { if (asked.current === ticket) setState('failed'); });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query, open, persona]);

  const show = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setQuery('');
    setFound([]);
    setRecent([]);
    setBrowserRows([]);
    setFailedKinds([]);
    setActiveId(null);
    setOpen(true);
    void loadOpening();
  }, [loadOpening]);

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
    const actionRows = actions.map(actionRow);
    if (q === '') return [...recent, ...actionRows];
    const local = (rows: Result[]): Result[] => rows.filter((r) => r.haystack.includes(q));
    const browser = browserRows
      .filter((r) => r.haystack.includes(q))
      .map((r) => ({ id: r.id, kind: r.kind, label: r.label, detail: r.detail, href: r.href, haystack: r.haystack }));
    return [...found, ...local(actionRows), ...local(pages), ...browser].slice(0, 60);
  }, [query, recent, found, actions, pages, browserRows]);

  // Keep the highlight on the same RESULT when the list changes; fall back to the first.
  const active = results.find((r) => r.id === activeId) ?? results[0];

  const go = (r: Result | undefined): void => {
    if (r === undefined) return;
    setOpen(false);
    const run = r.action?.run;
    if (run?.kind === 'theme') { nextTheme(); return; }
    if (run?.kind === 'helper') { window.dispatchEvent(new CustomEvent(HELPER_ASK_EVENT, { detail: { question: run.question } })); return; }
    if (r.href !== null) router.push(r.href);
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
  const typed = query.trim().length >= MIN_QUERY;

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
            aria-label="Search everything: productions, characters, actors, scenes, costumes and more"
            placeholder="Search everything, or type a scene number…"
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
          {state === 'loading' ? 'Searching…' : null}
          {state === 'failed' ? 'The search could not be reached — only pages and actions are listed. Close and reopen to try again.' : null}
          {state === 'loaded' && failedKinds.length > 0 ? `${failedKinds.join(', ')} could not be searched just now.` : null}
          {state === 'loaded' && typed && results.length === 0 ? `Nothing matches “${query}”.` : null}
        </div>
      </div>
    </div>
  );
}
