'use client';

/**
 * THE 43 STARTER GLOSSARY TERMS, FROM THE SERVER — Update 5, Prompt 10.
 *
 * They moved to `apps/api/src/knowledge/starter-terms.ts`, so research can
 * search them on the server beside the team's own records; this reads them
 * from `GET /v1/knowledge/starter-terms`. One read per page load, shared by
 * every component that asks. A failed read is `unavailable` and says so —
 * never an empty glossary, which would read as "there are no starter terms".
 */
import { useEffect, useState } from 'react';

export interface StarterTerm {
  /** Stable handle, from the term: never the position in the list. */
  key: string;
  term: string;
  category: string;
  definition: string;
  /** What it means on screen and on set. */
  onSet: string;
  /** More detail, where the design gives it; '' where it does not. */
  detail: string;
}

export interface StarterGlossary { terms: StarterTerm[]; categories: string[] }
export type StarterState = 'loading' | 'ready' | 'unavailable';

let pending: Promise<StarterGlossary | null> | null = null;

function load(): Promise<StarterGlossary | null> {
  pending ??= fetch('/api/knowledge/starter-terms')
    .then(async (r) => (r.ok ? await r.json() as StarterGlossary : null))
    .catch(() => null);
  // A failure is not kept: the next component to ask tries again.
  return pending.then((v) => { if (v === null) pending = null; return v; });
}

export function useStarterTerms(): { state: StarterState } & StarterGlossary {
  const [value, setValue] = useState<StarterGlossary | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void load().then((v) => { if (live) setValue(v); });
    return () => { live = false; };
  }, []);
  if (value === undefined) return { state: 'loading', terms: [], categories: [] };
  if (value === null) return { state: 'unavailable', terms: [], categories: [] };
  return { state: 'ready', ...value };
}
