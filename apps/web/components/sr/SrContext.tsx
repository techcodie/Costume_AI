'use client';

/**
 * Scene Research's shared state: the API's answer, the scene and tab on screen, and the writes.
 *
 * Every write goes to the API and the page takes the API's whole answer back (SceneResearch), so every
 * figure on the page is the engine's, recomputed from what was just stored — never a figure the page
 * worked out for itself. Writes are numbered: an answer that arrives after a newer one is dropped, so a
 * slow save can never paint over a later one.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

import type {
  MapCentre, MapRay, SceneAnalysis, SceneInput, SceneKey, SceneResearch, SrCharacter, SrCostume, SrScene, SrStory,
} from '../../lib/scene-research';

import type { SrTab } from '../../lib/scene-research-content';

export type { SrTab };

export interface SrApi {
  data: SceneResearch;
  scene: SrScene;
  analysis: SceneAnalysis | undefined;
  tab: SrTab;
  readOnly: boolean;
  /** The region the brain map has open; the Library's "Open in brain map" sets it. */
  region: string;
  setRegion: (r: string) => void;
  go: (tab: SrTab, sceneKey?: SceneKey) => void;
  saveScene: (key: SceneKey, patch: Partial<SceneInput>) => void;
  saveStory: (patch: Partial<SrStory>) => void;
  saveCostume: (id: string, patch: Partial<SrCostume['attrs']>) => void;
  saveSkin: (characterId: string, skinTone: number | null) => void;
  /** His Design Mapping: one answer (null clears it), his draft of the empty ones, an activity, a genre segment's words. */
  saveAnswer: (key: SceneKey, question: string, answer: string | null) => void;
  draftAnswers: (key: SceneKey) => void;
  saveActivity: (activity: string, done: boolean) => void;
  saveSegment: (genre: string, segment: number, patch: { name?: string | null; note?: string | null; weight?: number | null; colour?: string | null }) => void;
  /** His design map: one centre's rays, whole and in order (an empty list clears the centre). */
  saveMap: (centre: MapCentre, rays: MapRay[]) => void;
  saving: boolean;
  error: string | null;
  /** Lookups by identity. */
  character: (id: string | null) => SrCharacter | undefined;
  costume: (id: string | null) => SrCostume | undefined;
  /** The costume a character wears in a scene, by the team's costumes (null: none made). */
  costumeIn: (s: SrScene, characterId: string) => SrCostume | undefined;
  emotion: (key: string | null) => { label: string; colour: string } | undefined;
  intent: (key: string | null) => string | undefined;
}

const Ctx = createContext<SrApi | null>(null);

export function useSr(): SrApi {
  const v = useContext(Ctx);
  if (v === null) throw new Error('useSr outside SceneResearch');
  return v;
}

async function put(path: string, body: unknown, method: 'PUT' | 'POST' = 'PUT'): Promise<SceneResearch> {
  const r = await fetch(`/api/scene-research/${path}`, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const b = await r.json().catch(() => null) as (SceneResearch & { error?: string }) | null;
  if (!r.ok || b === null || !Array.isArray(b.scenes)) {
    throw new Error(b?.error ?? `The studio answered ${r.status}.`);
  }
  return b;
}

export function SrProvider({ initial, tab, sceneKey, onPlace, children }: {
  initial: SceneResearch;
  tab: SrTab;
  sceneKey: SceneKey;
  onPlace: (tab: SrTab, sceneKey: SceneKey) => void;
  children: React.ReactNode;
}): React.ReactElement {
  const [data, setData] = useState(initial);
  const [region, setRegion] = useState('pfc');
  const [error, setError] = useState<string | null>(null);
  const [inFlight, setInFlight] = useState(0);
  const sent = useRef(0);
  const applied = useRef(0);
  const scriptQ = initial.script === null ? '' : `?script=${encodeURIComponent(initial.script.id)}`;

  const write = useCallback((path: string, body: unknown, method: 'PUT' | 'POST' = 'PUT'): void => {
    const n = ++sent.current;
    setInFlight((x) => x + 1);
    put(`${path}${scriptQ}`, body, method)
      .then((next) => {
        if (n < applied.current) return;
        applied.current = n;
        setData(next);
        setError(null);
      })
      .catch((e: unknown) => { setError(`Not saved: ${e instanceof Error ? e.message : 'the studio could not be reached.'}`); })
      .finally(() => { setInFlight((x) => x - 1); });
  }, [scriptQ]);

  const scene = data.scenes.find((s) => s.key === sceneKey) ?? data.scenes[0];
  const api = useMemo<SrApi | null>(() => {
    if (scene === undefined) return null;
    const costumes = new Map(data.costumes.map((c) => [c.id, c]));
    const characters = new Map(data.characters.map((c) => [c.id, c]));
    return {
      data, scene, analysis: data.analysis.scenes[scene.key], tab, readOnly: data.archived, region, setRegion,
      go: (t, k) => { onPlace(t, k ?? scene.key); },
      saveScene: (key, patch) => { write(`scenes/${encodeURIComponent(key)}`, patch); },
      saveStory: (patch) => { write('story', patch); },
      saveCostume: (id, patch) => { write(`costumes/${encodeURIComponent(id)}`, patch); },
      saveSkin: (id, skinTone) => { write(`characters/${encodeURIComponent(id)}`, { skinTone }); },
      saveAnswer: (key, question, answer) => { write(`design/answers/${encodeURIComponent(key)}`, { question, answer }); },
      draftAnswers: (key) => { write(`design/answers/${encodeURIComponent(key)}/draft`, {}, 'POST'); },
      saveActivity: (activity, done) => { write('design/process', { activity, done }); },
      saveSegment: (genre, segment, patch) => { write('design/anatomy', { genre, segment, ...patch }); },
      saveMap: (centre, rays) => { write('design/map', { centre, rays }); },
      saving: inFlight > 0,
      error,
      character: (id) => (id === null ? undefined : characters.get(id)),
      costume: (id) => (id === null ? undefined : costumes.get(id)),
      costumeIn: (s, characterId) => {
        const id = s.looks.find((l) => l.characterId === characterId)?.costumeId ?? null;
        return id === null ? undefined : costumes.get(id);
      },
      emotion: (key) => {
        const e = data.vocab.emotions.find((x) => x.key === key);
        return e === undefined ? undefined : { label: e.label, colour: e.colour };
      },
      intent: (key) => data.vocab.intents.find((x) => x.key === key)?.label,
    };
  }, [data, scene, tab, region, onPlace, write, inFlight, error]);

  if (api === null) return <>{children}</>;
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
