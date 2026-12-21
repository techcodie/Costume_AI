'use client';

/**
 * WHAT THE SELECTED SCENE'S WORKSPACE READS, for the script on screen: the
 * breakdown export (each scene's costumes and story day), the budget payload's
 * costumes (each garment's colour as the server resolved it), the budget plan
 * (each costume's planned lines or rate-card figure) and the production's
 * palette. Four reads the product already serves to other pages; nothing new
 * is computed on the server for this screen.
 *
 * THREE STATES EACH, as everywhere else here: a read that failed is not a read
 * that found nothing, and the screen says which. A re-read for the same script
 * keeps what it had until the answer arrives, so an approval does not blank
 * the money for a moment; a different script starts from `loading`, so one
 * script's figures are never drawn under another's name.
 */
import { useEffect, useState } from 'react';

import type { BudgetResponse } from '../../lib/api';
import type { BreakdownExport } from '../../lib/breakdown-export';
import type { PlanView } from '../../lib/budget-plan';

export type Read<T> = { state: 'loading' } | { state: 'failed' } | { state: 'loaded'; body: T };

export interface PaletteRead { name: string; colours: { word: string; hex: string | null; role: string }[] }

export interface WorkspaceData {
  scriptId: string | null;
  exported: Read<BreakdownExport>;
  budget: Read<BudgetResponse>;
  plan: Read<PlanView>;
  palette: Read<PaletteRead | null>;
}

const LOADING = { state: 'loading' } as const;

async function readJson<T>(url: string, accept: (body: unknown) => body is T): Promise<Read<T>> {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) return { state: 'failed' };
    const body: unknown = await r.json();
    return accept(body) ? { state: 'loaded', body } : { state: 'failed' };
  } catch {
    return { state: 'failed' };
  }
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/**
 * @param revision anything that changes when the breakdown may have changed —
 *   the studio passes its scene list, which every write reads back.
 */
export function useWorkspaceData(scriptId: string | null, revision: unknown, bump: number): WorkspaceData {
  const [data, setData] = useState<WorkspaceData>({
    scriptId, exported: LOADING, budget: LOADING, plan: LOADING, palette: LOADING,
  });
  useEffect(() => {
    if (scriptId === null) return undefined;
    let live = true;
    // Another script: nothing of the last one may stay on screen.
    setData((was) => (was.scriptId === scriptId ? was : {
      scriptId, exported: LOADING, budget: LOADING, plan: LOADING, palette: LOADING,
    }));
    const id = encodeURIComponent(scriptId);
    const keep = <K extends 'exported' | 'budget' | 'plan' | 'palette'>(key: K) => (read: WorkspaceData[K]) => {
      if (!live) return;
      setData((was) => (was.scriptId === scriptId ? { ...was, [key]: read } : was));
    };
    void readJson<BreakdownExport>(`/api/scripts/${id}/breakdown-export`,
      (b): b is BreakdownExport => isObject(b) && b['scriptId'] === scriptId && Array.isArray(b['scenes']))
      .then(keep('exported'));
    void readJson<BudgetResponse>(`/api/scripts/${id}/budget`,
      (b): b is BudgetResponse => isObject(b) && Array.isArray(b['costumes']) && isObject(b['budget']))
      .then(keep('budget'));
    void readJson<PlanView>(`/api/scripts/${id}/budget-plan`,
      // By identity: a plan for any other script is not this one's, whatever it says.
      (b): b is PlanView => isObject(b) && b['scriptId'] === scriptId && Array.isArray(b['costumes']))
      .then(keep('plan'));
    void readJson<{ palette: PaletteRead | null }>(`/api/scripts/${id}/palette`,
      (b): b is { palette: PaletteRead | null } => isObject(b) && 'palette' in b)
      .then((read) => keep('palette')(read.state === 'loaded' ? { state: 'loaded', body: read.body.palette } : read));
    return () => { live = false; };
  }, [scriptId, revision, bump]);
  return data;
}
