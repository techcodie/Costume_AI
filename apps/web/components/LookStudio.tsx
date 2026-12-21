'use client';
/**
 * SIR'S 10 DECEMBER LOOK STUDIO — "Scene intelligence & Look studio", Scene Studio's fifth view, in his four steps:
 *
 *   1 Scenes              the breakdown, one card a scene: the parser's scenes, numbers, time of day and cast, with
 *                         what the designer wrote in Scene research and each character's look
 *   2 Costumes by scene   a card per character on screen: the brief by category, the scene to read, and a prompt
 *                         per look — built, reviewed, edited, locked (the locked ones are the Prompt library)
 *   3 Looks generated     a look per locked prompt, drawn by the image service; Virtual try-on lays it over the actor
 *                         photo and makes the Look BOX
 *   4 Mood board & share  the folder of looks by scene, shared into the production's discussion room
 *
 * His sample said "AI has split the script into N scenes". It did not here and does not anywhere: the parser did,
 * and this page says so. His messages panel answered itself with canned replies; this one sends real messages to the
 * production's real conversations, and shows only what people actually wrote back.
 *
 * Every row is addressed by identity — a scene by its key, a character by its id, a look by its prompt or render id —
 * and "Look 2" is the number the API gave the prompt once, never a position in a list.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { hrefFor } from '../lib/entities';
import { isOff, useFeatures } from '../lib/features';
import { FeatureOff } from './FeatureOff';
import { FactWithMark, HeadingWithMark } from './CorrectedMark';
import { LookShare, type ShareItem } from './LookStudioShare';
import { PromptPoints } from './PromptPoints';
import { garmentPointNotes, readGarmentPoints, type GarmentPointsPreview } from '../lib/garment-points';
import { anyPointProblem, changedPointsLine, pointEdits } from '../lib/prompt-points';
import {
  CATEGORIES, OUR_COUNT, STEPS, chipLine, drawGarment, garmentAction, garmentCaption, lookCall, photoSrc, placeShown, promptsOf, renderSrc,
  sceneMark, sceneMarkIsOurs, sceneName, timeShown, tryonSrc,
  type LookStep, type LookStudioData, type LsCast, type LsPrompt, type LsRender, type LsScene,
} from '../lib/look-studio';

const MAX_LOOKS = 6;
const cardKey = (sceneKey: string, characterId: string): string => `${sceneKey}|${characterId}`;
const initials = (name: string): string => name.split(/\s+/).filter((w) => w !== '').slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase();
/** A garment, by its costume and the thing drawn: one key, built here only (a unit separator, as names have spaces). */
const garmentKey = (costumeKey: string, item: string): string => `${costumeKey}\u001f${item}`;
/** An element id for a garment's name, from the garment itself rather than its place in the list. */
const garmentNameId = (costumeKey: string, name: string): string => {
  let h = 0x811c9dc5;
  for (const ch of `${costumeKey}\u001f${name}`) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return `ls-garment-${h.toString(36)}`;
};

type Modal = null | { kind: 'library' } | { kind: 'share'; items: ShareItem[] };

export function LookStudio({ initial, initialStep, initialScene, projectId }: {
  initial: LookStudioData;
  initialStep: LookStep;
  initialScene: string | null;
  projectId: string;
}): React.ReactElement {
  const [data, setData] = useState<LookStudioData>(initial);
  /* The script's own fact, from the API over its whole breakdown — never read from the scenes listed. */
  const numbered = data.numbersScenes;
  const scriptId = data.script?.id ?? null;
  const [step, setStep] = useState<LookStep>(initialStep);
  const [sceneKey, setSceneKey] = useState<string | null>(
    initialScene !== null && initial.scenes.some((s) => s.key === initialScene) ? initialScene : initial.scenes[0]?.key ?? null,
  );
  const [tab, setTab] = useState<'brief' | 'read'>('brief');
  const [readTab, setReadTab] = useState<'scene' | 'analysis'>('scene');
  /** Which prompt each card shows, by prompt id. */
  const [active, setActive] = useState<Record<string, string>>({});
  /** Words being edited, by prompt id. A prompt in here is in edit mode. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** Which look each card on step 3 shows, by render id. */
  const [current, setCurrent] = useState<Record<string, string>>({});
  const [boxOpen, setBoxOpen] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [fresh, setFresh] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [hydrated, setHydrated] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  /** The garment being drawn, by garmentKey; one at a time. */
  const [garmentBusy, setGarmentBusy] = useState<string | null>(null);
  /** Why the last garment drawn from a card was not drawn, by card. */
  const [garmentNote, setGarmentNote] = useState<Record<string, string>>({});
  /*
   * A GARMENT'S PROMPT, POINT BY POINT (sir, 20 December; 0239). The points are read from the costume page's route
   * when a person opens them; what they type is kept by garment and point key, and Draw uses the points as they
   * stand — from the panel or from the garment's own button. Which panel is open is the card and the garment.
   */
  const [pointsOpen, setPointsOpen] = useState<string | null>(null);
  const [garmentPoints, setGarmentPoints] = useState<Record<string, { kind: 'loading' } | { kind: 'read'; preview: GarmentPointsPreview } | { kind: 'error'; message: string }>>({});
  const [garmentDrafts, setGarmentDrafts] = useState<Record<string, Record<string, string>>>({});
  const [garmentRefused, setGarmentRefused] = useState<Record<string, { key: string; message: string }>>({});
  const pointsIdBase = useId();
  const features = useFeatures();
  const imagesOff = isOff(features, 'aiImages');

  useEffect(() => { setHydrated(true); }, []);

  const say = useCallback((text: string, error = false): void => {
    setToast({ text, error });
    if (toastTimer.current !== null) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), error ? 5200 : 2600);
  }, []);

  /** Read one garment's points from the costume page's route. Drafts for points it no longer has are let go. */
  const loadPoints = useCallback(async (costumeKey: string, item: string): Promise<void> => {
    if (scriptId === null) return;
    const gk = garmentKey(costumeKey, item);
    setGarmentPoints((now) => ({ ...now, [gk]: { kind: 'loading' } }));
    const read = await readGarmentPoints(scriptId, costumeKey, item);
    setGarmentPoints((now) => ({ ...now, [gk]: read.ok ? { kind: 'read', preview: read.preview } : { kind: 'error', message: read.error } }));
    if (read.ok) {
      const keys = new Set<string>(read.preview.points.map((p) => p.key));
      setGarmentDrafts((now) => ({ ...now, [gk]: Object.fromEntries(Object.entries(now[gk] ?? {}).filter(([k]) => keys.has(k))) }));
    }
  }, [scriptId]);

  const togglePoints = useCallback((card: string, costumeKey: string, item: string): void => {
    const open = `${card}\u001f${garmentKey(costumeKey, item)}`;
    if (pointsOpen === open) { setPointsOpen(null); return; }
    setPointsOpen(open);
    if (garmentPoints[garmentKey(costumeKey, item)]?.kind !== 'read') void loadPoints(costumeKey, item);
  }, [pointsOpen, garmentPoints, loadPoints]);

  const setGarmentDraft = useCallback((gk: string, key: string, text: string | null): void => {
    setGarmentRefused((now) => { if (now[gk]?.key !== key) return now; const { [gk]: _gone, ...rest } = now; return rest; });
    setGarmentDrafts((now) => {
      const mine = { ...(now[gk] ?? {}) };
      if (text === null) delete mine[key]; else mine[key] = text;
      return { ...now, [gk]: mine };
    });
  }, []);

  /** A garment's changed points as they stand, and whether one of them cannot be sent. None until its points are read. */
  const pointsOf = useCallback((gk: string): { edits: { key: string; text: string }[]; blocked: boolean } => {
    const state = garmentPoints[gk];
    if (state?.kind !== 'read') return { edits: [], blocked: false };
    const drafts = garmentDrafts[gk] ?? {};
    return { edits: pointEdits(state.preview.points, drafts), blocked: anyPointProblem(state.preview.points, drafts, state.preview.pointMax) };
  }, [garmentPoints, garmentDrafts]);

  /** One garment from a costume's look, drawn through the costume page's route; the studio read again to show it. */
  const drawOne = useCallback(async (card: string, costumeKey: string, item: string): Promise<void> => {
    if (scriptId === null) return;
    const gk = garmentKey(costumeKey, item);
    setGarmentBusy(gk);
    setGarmentNote((n) => { const { [card]: _gone, ...rest } = n; return rest; });
    setGarmentRefused((now) => { const { [gk]: _gone, ...rest } = now; return rest; });
    const drawn = await drawGarment(scriptId, costumeKey, item, pointsOf(gk).edits);
    if (!drawn.ok) {
      setGarmentNote((n) => ({ ...n, [card]: drawn.error }));
      const refused = drawn.point;
      if (refused !== null) setGarmentRefused((now) => ({ ...now, [gk]: refused }));
      if (drawn.stale) void loadPoints(costumeKey, item);
    } else if (garmentPoints[gk]?.kind === 'read') {
      // A first draw may have proposed a choice, which is now one more point.
      void loadPoints(costumeKey, item);
    }
    // Read again after a failure too: a picture kept before its answer was lost shows, rather than being missed.
    const fresh = await lookCall('GET', '', scriptId);
    if (fresh.ok && fresh.data !== null) setData(fresh.data);
    else if (drawn.ok) setGarmentNote((n) => ({ ...n, [card]: 'The picture was made, but the studio could not be read again. Reload the page to see it.' }));
    setGarmentBusy(null);
  }, [scriptId, pointsOf, loadPoints, garmentPoints]);

  /* The step and the scene travel in the URL, so a link opens the same place. */
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('step', step);
    if (sceneKey !== null) url.searchParams.set('scene', sceneKey); else url.searchParams.delete('scene');
    window.history.replaceState(null, '', `${url.pathname}?${url.searchParams.toString()}`);
  }, [step, sceneKey]);

  /* His glow follows the pointer across a card. Not under reduced motion. */
  useEffect(() => {
    const el = root.current;
    if (el === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const move = (e: PointerEvent): void => {
      const b = (e.target as Element | null)?.closest?.('.s10l-bx') as HTMLElement | null | undefined;
      if (b === null || b === undefined) return;
      const r = b.getBoundingClientRect();
      b.style.setProperty('--mx', `${e.clientX - r.left}px`);
      b.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    el.addEventListener('pointermove', move);
    return () => el.removeEventListener('pointermove', move);
  }, []);

  /* Escape closes a dialog wherever the focus is. */
  useEffect(() => {
    if (modal === null) return undefined;
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') setModal(null); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [modal]);

  const scene = useMemo(() => data.scenes.find((s) => s.key === sceneKey) ?? null, [data.scenes, sceneKey]);
  const photo = useMemo(() => new Map(data.characters.map((c) => [c.id, c.photo])), [data.characters]);
  const sceneOf = useMemo(() => new Map(data.scenes.map((s) => [s.key, s])), [data.scenes]);
  const lockedCount = data.prompts.filter((p) => p.locked).length;
  const anyRender = data.prompts.some((p) => p.render !== null);
  const characterLooks = data.scenes.reduce((n, s) => n + s.cast.length, 0);
  const ro = data.archived;

  /** One write: the busy flag on, the call, the fresh studio in, a sentence on failure. */
  const run = useCallback(async (key: string, method: 'POST' | 'PATCH', path: string, body?: unknown): Promise<LookStudioData | null> => {
    setBusy((b) => ({ ...b, [key]: true }));
    const r = await lookCall(method, path, scriptId, body);
    setBusy((b) => { const { [key]: _gone, ...rest } = b; return rest; });
    if (!r.ok || r.data === null) { say(r.error ?? 'Nothing was changed.', true); return null; }
    setData(r.data);
    return r.data;
  }, [scriptId, say]);

  const go = (next: LookStep): void => { setStep(next); window.scrollTo({ top: root.current?.offsetTop ?? 0 }); };
  const openScene = (key: string, next: LookStep = 'costumes'): void => { setSceneKey(key); setTab('brief'); go(next); };

  /* ── prompts ── */
  const newest = (d: LookStudioData, sk: string, cid: string): LsPrompt | undefined => promptsOf(d, sk, cid).at(-1);
  const createPrompt = async (sk: string, cid: string): Promise<LsPrompt | undefined> => {
    const d = await run(`mk:${cardKey(sk, cid)}`, 'POST', '/prompts', { sceneKey: sk, characterId: cid });
    if (d === null) return undefined;
    const made = newest(d, sk, cid);
    if (made !== undefined) setActive((a) => ({ ...a, [cardKey(sk, cid)]: made.id }));
    return made;
  };
  const createAll = async (s: LsScene): Promise<void> => {
    for (const c of s.cast) if (promptsOf(data, s.key, c.characterId).length === 0) await createPrompt(s.key, c.characterId);
  };
  const lock = async (p: LsPrompt): Promise<void> => {
    const draft = drafts[p.id];
    const d = await run(`lk:${p.id}`, 'PATCH', `/prompts/${p.id}`, draft === undefined ? { locked: true } : { body: draft, locked: true });
    if (d === null) return;
    setDrafts((x) => { const { [p.id]: _done, ...rest } = x; return rest; });
    say('Prompt locked and saved to the library');
  };
  const lockAll = async (s: LsScene): Promise<void> => {
    for (const c of s.cast) for (const p of promptsOf(data, s.key, c.characterId)) if (!p.locked) await lock(p);
  };
  const unlock = async (p: LsPrompt): Promise<void> => { await run(`ul:${p.id}`, 'PATCH', `/prompts/${p.id}`, { locked: false }); };
  const generate = async (p: LsPrompt, quiet = false): Promise<boolean> => {
    const d = await run(`gen:${p.id}`, 'POST', `/prompts/${p.id}/generate`);
    if (d === null) return false;
    const r = d.prompts.find((x) => x.id === p.id)?.render;
    if (r !== undefined && r !== null) setCurrent((c) => ({ ...c, [cardKey(p.sceneKey, p.characterId)]: r.id }));
    if (!quiet) say(`Look ${p.lookNumber} generated · ${data.scenes.find((x) => x.key === p.sceneKey)?.cast.find((c) => c.characterId === p.characterId)?.name ?? ''}`);
    return true;
  };
  const generateAll = async (s: LsScene): Promise<void> => {
    const jobs = s.cast.flatMap((c) => promptsOf(data, s.key, c.characterId).filter((p) => p.locked && p.render === null));
    let made = 0;
    for (const p of jobs) if (await generate(p, true)) made += 1;
    if (made > 0) say(made === 1 ? '1 look generated' : `${made} looks generated`);
  };
  const addLook = async (s: LsScene, c: LsCast): Promise<void> => {
    setSceneKey(s.key); setTab('brief'); setStep('costumes');
    const made = await createPrompt(s.key, c.characterId);
    if (made === undefined) return;
    setDrafts((x) => ({ ...x, [made.id]: made.body }));
    say(`New prompt added · Look ${made.lookNumber}`);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`[data-prompt="${made.id}"]`)?.scrollIntoView({ block: 'center' }));
  };

  /* ── looks ── */
  const tryOn = async (s: LsScene, c: LsCast, r: LsRender): Promise<void> => {
    const d = await run(`try:${r.id}`, 'POST', `/renders/${r.id}/tryon`);
    if (d === null) return;
    const k = cardKey(s.key, c.characterId);
    setFresh(r.id);
    setCurrent((x) => ({ ...x, [k]: r.id }));
    setBoxOpen((x) => ({ ...x, [k]: true }));
    say(`Look BOX created · ${sceneName(s, numbered)} · ${c.name}`);
  };
  const push = async (s: LsScene): Promise<void> => {
    const items = s.cast.flatMap((c) => {
      const k = cardKey(s.key, c.characterId);
      if (selected[k] !== true) return [];
      const r = currentRender(s, c);
      return r === null ? [] : [{ renderId: r.id, variant: r.triedOn ? 'box' : 'look' }];
    });
    if (items.length === 0) return;
    const before = data.board.length;
    const d = await run('push', 'POST', '/board', { items });
    if (d === null) return;
    setSelected({});
    const added = d.board.length - before;
    go('board');
    say(added === 0 ? 'Those looks are already in the folder' : `${added} item${added === 1 ? '' : 's'} added to the folder ${data.title}`);
  };

  const renders = (s: LsScene, c: LsCast): { prompt: LsPrompt; render: LsRender }[] =>
    promptsOf(data, s.key, c.characterId).flatMap((p) => (p.render === null ? [] : [{ prompt: p, render: p.render }]));
  const currentRender = (s: LsScene, c: LsCast): LsRender | null => {
    const list = renders(s, c);
    const want = current[cardKey(s.key, c.characterId)];
    return list.find((x) => x.render.id === want)?.render ?? list[0]?.render ?? null;
  };
  const shareOf = (s: LsScene | undefined, characterId: string, p: { lookNumber: number }, r: LsRender): ShareItem => {
    const name = s?.cast.find((c) => c.characterId === characterId)?.name ?? data.characters.find((c) => c.id === characterId)?.name ?? '';
    return { renderId: r.id, fileId: r.fileId, triedOn: r.triedOn, caption: `${name} · ${s === undefined ? 'a scene no longer in this draft' : sceneName(s, numbered)} · Look ${p.lookNumber}` };
  };

  /* ── pieces ── */
  const face = (c: { characterId: string; name: string }): React.ReactElement => (
    photo.get(c.characterId) === true
      // eslint-disable-next-line @next/next/no-img-element -- our own picture route, not an optimisable asset
      ? <img alt={c.name} src={photoSrc(c.characterId)} />
      : <div className="s10l-mono" role="img" aria-label={`${c.name} — no actor photo yet`}>{initials(c.name)}</div>
  );
  const dots = (colours: string[]): React.ReactElement | null => (
    colours.length === 0 ? null : (
      /* One dot per colour: a palette that repeats a hex has one colour there, and a repeated key would collide. */
      <span className="s10l-dots" aria-hidden="true">{[...new Set(colours)].map((h) => <i key={h} style={{ background: h }} />)}</span>
    )
  );
  const mark = (s: LsScene): React.ReactElement => (
    sceneMarkIsOurs(s, numbered)
      ? <span title={OUR_COUNT} data-from="position">{sceneName(s, numbered)}</span>
      : <>{sceneName(s, numbered)}</>
  );
  const sceneChips = (marked: (s: LsScene) => boolean): React.ReactElement => (
    <div className="s10l-scn" role="tablist" aria-label="Scenes" data-testid="ls-scene-chips">
      {data.scenes.map((s) => (
        <button key={s.key} type="button" role="tab" aria-selected={s.key === sceneKey} className={s.key === sceneKey ? 'is-on' : ''}
          data-testid="ls-scene-chip" data-scene={s.key} onClick={() => { setSceneKey(s.key); }}
          title={s.number === null ? OUR_COUNT : undefined}>
          {sceneName(s, numbered)}{marked(s) ? <span className="s10l-dt" aria-label="has a look" /> : null}
          <small>{chipLine(s)}</small>
        </button>
      ))}
    </div>
  );

  /* ── step 1 ── */
  const scenesView = (): React.ReactElement => (
    <>
      <div className="s10l-film">
        <h2>Script breakdown</h2>
        <span className="s10l-sub" data-testid="ls-breakdown-said">
          {/* Said per script: a spec script prints no numbers, and its # marks are our count (sceneMark). The parser knows
              who SPEAKS, not who is on screen (docs/parser-design.md §7), so that is what is claimed. */}
          The parser read {data.scenes.length} {data.scenes.length === 1 ? 'scene' : 'scenes'} from {data.script?.filename ?? 'the script'} — {numbered
            ? <>scene numbers, time of day and who speaks are the script&rsquo;s own</>
            : <>time of day and who speaks are the script&rsquo;s own; it prints no scene numbers, so each # is our count</>}
        </span>
      </div>
      {data.scenes.map((s) => {
        const moodWord = s.story.emotion ?? (s.mood !== null && !s.mood.declined ? s.mood.label : null);
        const said = [moodWord, s.story.light].filter((x): x is string => x !== null && x !== '');
        const why = s.story.matters ?? s.story.intent;
        return (
          <div key={s.key} className="s10l-bx s10l-sc" data-testid="ls-scene" data-scene={s.key}>
            <div className={`s10l-no${s.number === null ? ' is-ours' : ''}`} title={s.number === null ? OUR_COUNT : undefined}
              data-testid="ls-scene-number" aria-label={sceneName(s, numbered)}>{sceneMark(s, numbered)}</div>
            <div>
              <div className="s10l-eyebrow"><HeadingWithMark scene={s} empty="" /></div>
              {s.story.happens !== null ? <h3>{s.story.happens}</h3> : null}
            </div>
            <div>
              <div className="s10l-eyebrow">Mood and light</div>
              {said.length === 0 && why === null
                ? <p className="s10l-hint">Not described yet</p>
                : <p>{said.join(' · ')}{said.length > 0 && why !== null ? '. ' : ''}{why}</p>}
            </div>
            <div>
              <div className="s10l-eyebrow">Costume brief</div>
              <div className="s10l-br2">
                {s.cast.length === 0 ? <span>Nobody on screen</span> : s.cast.map((c) => (
                  <span key={c.characterId}><b>{c.name}</b> · {c.look.label}</span>
                ))}
              </div>
            </div>
          </div>
        );
      })}
      {data.scenes.length > 0 ? (
        <div className="s10l-cta">
          <div><b>See every costume, scene by scene</b><small>Each character gets a profile card with the brief for every garment category.</small></div>
          <span className="s10l-sp" />
          <button type="button" className="s10l-btn is-big" data-testid="ls-explore" onClick={() => openScene(sceneKey ?? data.scenes[0]?.key ?? '')}>
            Explore all costumes, scene by scene →
          </button>
        </div>
      ) : null}
    </>
  );

  /* ── step 2: the prompt panel ── */
  /**
   * THE GARMENTS THE COSTUME'S LOOK LISTS, each drawn on its own: the costume page's garments and pictures, reached
   * from the scene. Nothing here when the costume has no look yet; a garment entry naming several things is listed
   * but drawn on the costume page, one at a time.
   */
  const wardrobe = (s: LsScene, c: LsCast): React.ReactElement | null => {
    // The span's id, not the change key: the look and its pictures are stored under the span, and the route draws by it.
    const costumeKey = c.costumeKey;
    if (costumeKey === null || c.look.wardrobe.length === 0) return null;
    const card = cardKey(s.key, c.characterId);
    const note = garmentNote[card];
    return (
      <div className="s10l-wd" data-testid="ls-wardrobe" data-costume={costumeKey}>
        <div className="s10l-eyebrow">Garments in this costume&rsquo;s look</div>
        {imagesOff ? <FeatureOff feature="aiImages" /> : null}
        <ul className="s10l-wd-list">
          {c.look.wardrobe.map((g) => {
            const item = g.item;
            const name = item ?? g.label;
            const nameId = garmentNameId(costumeKey, name);
            const drawing = item !== null && garmentBusy === garmentKey(costumeKey, item);
            const caption = g.picture === null ? null : garmentCaption(g.label, g.picture);
            const changedHere = item === null ? 0 : pointsOf(garmentKey(costumeKey, item)).edits.length;
            const open = item !== null && pointsOpen === `${card}\u001f${garmentKey(costumeKey, item)}`;
            return (
              <li key={name} className="s10l-wd-item" data-testid="ls-garment" data-item={item ?? ''}>
                {g.picture === null || caption === null ? null : (
                  <figure className="s10l-wd-fig" data-testid="ls-garment-picture" data-image={g.picture.id} data-model={g.picture.model}>
                    <img src={`/api/images/${encodeURIComponent(g.picture.id)}`} alt={caption} loading="lazy" />
                    <figcaption data-testid="ls-garment-caption">{caption}</figcaption>
                  </figure>
                )}
                <span className="s10l-wd-name" id={nameId}>{g.label}</span>
                {item === null ? (
                  <small className="s10l-wd-why">Names more than one garment, so it is drawn one at a time on the costume page.</small>
                ) : imagesOff || ro ? null : (
                  <>
                    <button type="button" className="s10l-btn is-w" data-testid="ls-garment-draw" aria-describedby={nameId}
                      disabled={garmentBusy !== null || pointsOf(garmentKey(costumeKey, item)).blocked} onClick={() => { void drawOne(card, costumeKey, item); }}>
                      {drawing ? <><span className="s10l-spin" aria-hidden="true" /> {garmentAction(g.picture !== null, true)}</> : garmentAction(g.picture !== null, false)}
                    </button>
                    <button type="button" className="s10l-wd-pts" data-testid="ls-garment-points-open" aria-expanded={open}
                      aria-describedby={nameId} onClick={() => togglePoints(card, costumeKey, item)}>
                      {open ? 'Hide the points' : 'See and change the points'}
                    </button>
                    {changedHere > 0 ? <small className="s10l-wd-changed" data-testid="ls-garment-changed">{changedPointsLine(changedHere)}</small> : null}
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {note === undefined ? null : <p className="s10l-note s10l-wd-err" role="alert" data-testid="ls-garment-error">{note}</p>}
        {c.look.wardrobe.map((g) => {
          const item = g.item;
          if (item === null || pointsOpen !== `${card}\u001f${garmentKey(costumeKey, item)}` || imagesOff || ro) return null;
          const gk = garmentKey(costumeKey, item);
          const state = garmentPoints[gk];
          const { edits, blocked } = pointsOf(gk);
          return (
            <div key={gk} className="s10l-wd-points" data-testid="ls-garment-points" data-item={item}>
              <div className="s10l-eyebrow">The prompt for {g.label}, point by point</div>
              <p className="s10l-note">Built from the costume record — no model wrote these points. Change any point, then draw.</p>
              {state === undefined || state.kind === 'loading' ? <p className="s10l-note" role="status">Reading the points…</p> : null}
              {state?.kind === 'error' ? <p className="s10l-note s10l-wd-err" role="alert">{state.message}</p> : null}
              {state?.kind === 'read' ? (
                <>
                  <PromptPoints
                    points={state.preview.points}
                    drafts={garmentDrafts[gk] ?? {}}
                    pointMax={state.preview.pointMax}
                    onChange={(key, text) => setGarmentDraft(gk, key, text)}
                    disabled={garmentBusy !== null}
                    refused={garmentRefused[gk] ?? null}
                    idBase={`${pointsIdBase}-${garmentNameId(costumeKey, g.label)}`}
                    label={`The prompt’s points for ${g.label}`}
                    className="s10l-wd-pointlist"
                  />
                  {garmentPointNotes(state.preview).map((line) => <p key={line} className="s10l-note">{line}</p>)}
                  <div className="s10l-wd-points-go">
                    <button type="button" className="s10l-btn" data-testid="ls-garment-points-draw"
                      disabled={garmentBusy !== null || blocked} onClick={() => { void drawOne(card, costumeKey, item); }}>
                      {garmentBusy === gk ? <><span className="s10l-spin" aria-hidden="true" /> {garmentAction(g.picture !== null, true)}</> : garmentAction(g.picture !== null, false)}
                    </button>
                    <span className="s10l-note" data-testid="ls-garment-points-uses">
                      {blocked ? 'A point above needs fixing before you draw.' : edits.length > 0 ? changedPointsLine(edits.length) : 'Uses the suggested points.'}
                    </span>
                  </div>
                </>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  const promptPanel = (s: LsScene, c: LsCast): React.ReactElement => {
    const list = promptsOf(data, s.key, c.characterId);
    const k = cardKey(s.key, c.characterId);
    if (list.length === 0) {
      return (
        <div className="s10l-pp" data-testid="ls-prompt-panel" data-character={c.characterId}>
          <div className="s10l-eyebrow">Prompt</div>
          <p>Build a prompt from this scene, this character and the garment reference.</p>
          <div className="s10l-refrow">
            <span className="s10l-sw" aria-hidden="true">{[...new Set(c.look.colours)].slice(0, 4).map((h) => <i key={h} style={{ background: h }} />)}</span>
            <span>Garment reference<br /><b>{c.look.label}</b></span>
          </div>
          <button type="button" className="s10l-btn" data-testid="ls-create-prompt" disabled={ro || busy[`mk:${k}`] === true} onClick={() => { void createPrompt(s.key, c.characterId); }}>
            ✦ Create prompt
          </button>
        </div>
      );
    }
    const p = list.find((x) => x.id === active[k]) ?? list[list.length - 1];
    if (p === undefined) return <></>;
    const draft = drafts[p.id];
    const editing = draft !== undefined;
    const state = p.locked ? 'locked' : editing ? 'edit' : 'review';
    return (
      <div className="s10l-pp" data-testid="ls-prompt-panel" data-character={c.characterId} data-prompt-state={state}>
        <div className="s10l-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          Prompt for Look {p.lookNumber}
          {state === 'locked' ? <span className="s10l-lk">🔒 locked · saved to library</span>
            : state === 'edit' ? <span className="s10l-lk is-red">editing</span> : <span className="s10l-lk is-mut">review</span>}
          {p.edited ? <span className="s10l-lk is-mut">✎ edited</span> : null}
        </div>
        <div className="s10l-ptabs" role="tablist" aria-label={`${c.name}'s looks in ${sceneName(s, numbered)}`}>
          {list.map((q) => (
            <button key={q.id} type="button" role="tab" aria-selected={q.id === p.id} className={q.id === p.id ? 'is-on' : ''}
              data-testid="ls-look-tab" data-look={q.lookNumber} onClick={() => setActive((a) => ({ ...a, [k]: q.id }))}>
              Look {q.lookNumber}{q.render !== null ? <b aria-label="drawn">✓</b> : q.locked ? ' 🔒' : ''}
            </button>
          ))}
          {list.length < MAX_LOOKS ? (
            <button type="button" className="is-add" data-testid="ls-add-prompt" disabled={ro || busy[`mk:${k}`] === true}
              onClick={() => { void createPrompt(s.key, c.characterId); }}>+ Add prompt</button>
          ) : null}
        </div>
        <textarea className="s10l-pt" data-prompt={p.id} data-testid="ls-prompt-text" readOnly={!editing}
          aria-label={`Prompt for ${c.name}, Look ${p.lookNumber}`} value={editing ? draft : p.body}
          onChange={(e) => { const v = e.target.value; setDrafts((x) => ({ ...x, [p.id]: v })); }} />
        <div className="s10l-pbt">
          {state === 'review' ? (
            <>
              <button type="button" className="s10l-btn is-w" data-testid="ls-edit" disabled={ro} onClick={() => {
                setDrafts((x) => ({ ...x, [p.id]: p.body }));
                requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`[data-prompt="${p.id}"]`)?.focus());
              }}>✎ Edit</button>
              <button type="button" className="s10l-btn" data-testid="ls-lock" disabled={ro || busy[`lk:${p.id}`] === true} onClick={() => { void lock(p); }}>🔒 Lock prompt</button>
              <span className="s10l-hint">Like it? Lock it. Or edit first.</span>
            </>
          ) : state === 'edit' ? (
            <>
              <button type="button" className="s10l-btn is-w" data-testid="ls-reset" onClick={() => setDrafts((x) => { const { [p.id]: _gone, ...rest } = x; return rest; })}>Reset</button>
              <button type="button" className="s10l-btn" data-testid="ls-save-lock" disabled={ro || busy[`lk:${p.id}`] === true || (draft ?? '').trim() === ''}
                onClick={() => { void lock(p); }}>🔒 Save &amp; lock</button>
            </>
          ) : busy[`gen:${p.id}`] === true ? (
            <button type="button" className="s10l-btn" disabled><span className="s10l-spin" aria-hidden="true" /> Generating Look {p.lookNumber}…</button>
          ) : p.render !== null ? (
            <>
              <span className="s10l-lk" data-testid="ls-look-ready">✓ Look {p.lookNumber} ready</span>
              <button type="button" className="s10l-btn is-w" onClick={() => { setCurrent((x) => ({ ...x, [k]: p.render?.id ?? '' })); go('looks'); }}>View the look</button>
            </>
          ) : (
            <>
              <button type="button" className="s10l-btn is-w" data-testid="ls-unlock" disabled={ro || busy[`ul:${p.id}`] === true} onClick={() => { void unlock(p); }}>Unlock</button>
              <button type="button" className="s10l-btn is-red" data-testid="ls-generate" disabled={ro} onClick={() => { void generate(p); }}>▶ Generate Look {p.lookNumber}</button>
            </>
          )}
        </div>
        {p.render !== null ? <p className="s10l-note">Drawn from these exact words, so they stay as they are. Another look is another prompt.</p> : null}
      </div>
    );
  };

  /* ── step 2 ── */
  const readScene = (s: LsScene): React.ReactElement => (
    <div className="s10l-bx s10l-rdbox" data-testid="ls-read">
      <div className="s10l-rdh">
        <h3>{mark(s)} · <FactWithMark shown={placeShown(s)} empty="" testId="ls-place-corrected" /></h3>
        <span className="s10l-sub">
          {timeShown(s).value === null ? null : <><FactWithMark shown={timeShown(s)} empty="" testId="ls-time-corrected" /> · </>}
          {`${s.cast.length} ${s.cast.length === 1 ? 'character' : 'characters'} on screen`}
        </span>
      </div>
      <div className="s10l-cstrip">
        {s.cast.map((c) => (
          <div key={c.characterId} className="s10l-cth">{face(c)}<span>{c.name}<small>{c.lines > 0 ? `${c.lines} lines` : 'no lines'}</small></span></div>
        ))}
      </div>
      <div className="s10l-itabs" role="tablist" aria-label="Read the scene">
        <button type="button" role="tab" aria-selected={readTab === 'scene'} className={readTab === 'scene' ? 'is-on' : ''} onClick={() => setReadTab('scene')}>Scene</button>
        <button type="button" role="tab" aria-selected={readTab === 'analysis'} className={readTab === 'analysis' ? 'is-on' : ''} data-testid="ls-read-analysis" onClick={() => setReadTab('analysis')}>Scene analysis</button>
      </div>
      {readTab === 'scene' ? (
        <div className="s10l-scr" data-testid="ls-excerpt">
          {/* The script's own page, heading as printed: this block is the script's text (its foot says so), so a
              heading a person corrected is not written into it — the title above draws the correction. */}
          <div className="s10l-sl">{sceneMark(s, numbered)}&nbsp;&nbsp;{s.slug}</div>
          {s.excerpt.length === 0 ? <div className="s10l-ac">This scene has no body text.</div> : s.excerpt.map((e, i) => (
            // The script repeats itself by design, so a line is keyed by where it sits in this fixed excerpt.
            <div key={`${i}-${e.type}`} className={e.type === 'character' ? 's10l-cue' : e.type === 'dialogue' ? 's10l-dl' : e.type === 'parenthetical' ? 's10l-pa' : 's10l-ac'}>{e.text}</div>
          ))}
          <div className="s10l-foot">{s.excerptMore > 0 ? `The first ${s.excerpt.length} lines of the scene · the whole scene is on the contact sheet` : 'The whole scene, from the script'}</div>
        </div>
      ) : (
        <div className="s10l-an" data-testid="ls-analysis">
          <div><small>What happens</small>{s.story.happens ?? <span className="s10l-hint">Not written yet — add it in <a href={`/scene-research${scriptId === null ? '' : `?script=${scriptId}`}`}>Scene research</a></span>}</div>
          <div><small>Why it matters</small>{s.story.matters ?? s.story.intent ?? <span className="s10l-hint">Not written yet</span>}</div>
          <div><small>Mood and light</small>{[s.story.emotion ?? (s.mood !== null && !s.mood.declined ? s.mood.label : null), s.story.light].filter((x) => x !== null).join(' · ') || <span className="s10l-hint">{s.mood === null ? 'Not analysed yet' : s.mood.declined ? 'The analysis found no mood to name' : 'Not described yet'}</span>}</div>
          <div><small>Time of day</small>{timeShown(s).value === null ? null : <><FactWithMark shown={timeShown(s)} empty="" /> · </>}<FactWithMark shown={placeShown(s)} empty="" /></div>
          <div><small>Characters</small>{s.cast.map((c) => c.name).join(', ') || 'Nobody on screen'}</div>
          <div><small>Looks in this scene</small>{s.cast.map((c) => <div key={c.characterId}>{c.name} · {c.look.label}</div>)}</div>
          <div style={{ gridColumn: '1 / -1' }}>
            <small>The scene&rsquo;s costume brief</small>
            {s.brief === null ? <span className="s10l-hint">Not analysed yet</span> : (
              <>
                {s.brief.text ?? <span className="s10l-hint">The analysis returned no brief</span>}
                <div className="s10l-note">{s.brief.fake ? 'FAKE provider — not written by a model' : `Written by ${s.brief.model} from the script`}</div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const costumesView = (): React.ReactElement => {
    if (scene === null) return <div className="s10l-bx s10l-empty">This draft has no scenes.</div>;
    const s = scene;
    const lists = s.cast.map((c) => promptsOf(data, s.key, c.characterId));
    const made = lists.filter((l) => l.length > 0).length;
    const withLook = lists.filter((l) => l.some((p) => p.render !== null)).length;
    const pending = lists.reduce((n, l) => n + l.filter((p) => p.locked && p.render === null).length, 0);
    const generating = Object.keys(busy).some((k) => k.startsWith('gen:'));
    return (
      <>
        {sceneChips((x) => x.cast.some((c) => promptsOf(data, x.key, c.characterId).some((p) => p.render !== null)))}
        <div className="s10l-sh">
          <h2 data-testid="ls-scene-title">{mark(s)} · <FactWithMark shown={placeShown(s)} empty="" /></h2>
          <p>{s.story.happens ?? <HeadingWithMark scene={s} empty="" />}</p>
        </div>
        <div className="s10l-tabs2" role="tablist" aria-label="Costume brief or the scene">
          <button type="button" role="tab" aria-selected={tab === 'brief'} className={tab === 'brief' ? 'is-on' : ''} onClick={() => setTab('brief')}>Costume brief</button>
          <button type="button" role="tab" aria-selected={tab === 'read'} className={tab === 'read' ? 'is-on' : ''} data-testid="ls-tab-read" onClick={() => setTab('read')}>Read the scene</button>
        </div>
        {tab === 'read' ? readScene(s) : (
          <>
            {s.cast.length === 0 ? <div className="s10l-bx s10l-empty">Nobody is on screen in this scene, so there is no costume to design.</div> : null}
            <div className="s10l-stack">
              {s.cast.map((c) => (
                <div key={c.characterId} className="s10l-bx s10l-pf" data-testid="ls-profile" data-character={c.characterId}>
                  <div className="s10l-who">
                    {face(c)}
                    <h3>{c.name}</h3>
                    <div className="s10l-rl">{c.lines > 0 ? `${c.lines} ${c.lines === 1 ? 'line' : 'lines'} in this scene` : 'On screen, no lines'}</div>
                    <div className="s10l-lkn">{dots(c.look.colours)}{c.look.label}</div>
                  </div>
                  <div>
                    <div className="s10l-eyebrow" style={{ marginBottom: 8 }}>Costume brief · {sceneName(s, numbered)}</div>
                    {CATEGORIES.map(([key, word]) => (
                      <div key={key} className="s10l-bl" data-testid="ls-brief-row" data-category={key}>
                        <span className="s10l-ct2"><i className="s10l-d" />{word}</span>
                        <p className={c.look.rows[key] === null ? 'is-none' : ''}>
                          {key === 'colour' ? dots(c.look.colours) : null}
                          {c.look.rows[key] ?? '—'}
                        </p>
                      </div>
                    ))}
                    {c.look.fabric !== null ? <p className="s10l-note">Fabric: {c.look.fabric}</p> : null}
                    {c.look.garments.length > 0 ? (
                      <p className="s10l-note" data-testid="ls-analysis-garments">The scene&rsquo;s analysis names: {c.look.garments.join(', ')}</p>
                    ) : null}
                    {wardrobe(s, c)}
                    {c.look.costumeId === null ? (
                      <p className="s10l-note">No costume brief for this look yet — <a href={hrefFor('character', c.characterId)}>write it on {c.name}&rsquo;s page</a>.</p>
                    ) : null}
                  </div>
                  {promptPanel(s, c)}
                </div>
              ))}
            </div>
            {s.cast.length > 0 ? (
              <div className="s10l-bar2" data-testid="ls-bar">
                {pending > 0 ? (
                  <>
                    <span>{pending} locked prompt{pending === 1 ? '' : 's'} ready</span><span className="s10l-sp" />
                    {withLook > 0 ? <button type="button" className="s10l-btn is-w" onClick={() => go('looks')}>View looks generated</button> : null}
                    <button type="button" className="s10l-btn" data-testid="ls-generate-all" disabled={ro || generating} onClick={() => { void generateAll(s); }}>
                      {generating ? <><span className="s10l-spin" aria-hidden="true" /> Generating…</> : `▶ Generate ${pending} look${pending === 1 ? '' : 's'}`}
                    </button>
                  </>
                ) : withLook === s.cast.length ? (
                  <>
                    <span>{withLook} character{withLook === 1 ? ' has a look' : 's have looks'}</span><span className="s10l-sp" />
                    <button type="button" className="s10l-btn" data-testid="ls-view-looks" onClick={() => go('looks')}>View looks generated →</button>
                  </>
                ) : made < s.cast.length ? (
                  <>
                    <span>{made} of {s.cast.length} prompts created</span><span className="s10l-sp" />
                    <button type="button" className="s10l-btn" data-testid="ls-create-all" disabled={ro} onClick={() => { void createAll(s); }}>✦ Create all prompts</button>
                  </>
                ) : (
                  <>
                    <span>Lock the prompts to continue</span><span className="s10l-sp" />
                    <button type="button" className="s10l-btn" data-testid="ls-lock-all" disabled={ro} onClick={() => { void lockAll(s); }}>🔒 Lock all prompts</button>
                  </>
                )}
              </div>
            ) : null}
          </>
        )}
      </>
    );
  };

  /* ── step 3 ── */
  const visual = (r: LsRender, alt: string): React.ReactElement => (
    r.triedOn ? (
      <div className="s10l-cb">
        {/* eslint-disable-next-line @next/next/no-img-element -- our own picture route */}
        <img className="s10l-ph" alt={alt} src={tryonSrc(r.id)} />
        {/* eslint-disable-next-line @next/next/no-img-element -- our own picture route */}
        <img className="s10l-gt" alt="" src={renderSrc(r.id)} />
      </div>
    ) : (
      // eslint-disable-next-line @next/next/no-img-element -- our own picture route
      <div className="s10l-cb"><img className="s10l-lkimg" alt={alt} src={renderSrc(r.id)} /></div>
    )
  );
  const drawnBy = (r: LsRender): string => (r.source === 'sample_art'
    ? 'Sample drawing for the demo — not drawn by the image service'
    : `Drawn by ${r.modelLabel ?? 'the image service'}`);

  const lookCard = (s: LsScene, c: LsCast): React.ReactElement | null => {
    const list = renders(s, c);
    const cur = currentRender(s, c);
    if (cur === null) return null;
    const k = cardKey(s.key, c.characterId);
    const curPrompt = list.find((x) => x.render.id === cur.id)?.prompt;
    const boxes = list.filter((x) => x.render.triedOn);
    const open = boxOpen[k] === true && boxes.length > 0;
    const hasPhoto = photo.get(c.characterId) === true;
    const n = curPrompt?.lookNumber ?? 0;
    const count = promptsOf(data, s.key, c.characterId).length;
    return (
      <div key={c.characterId} className="s10l-bx s10l-look" data-testid="ls-look-card" data-character={c.characterId} data-render={cur.id} data-tried={cur.triedOn ? 'true' : 'false'}>
        <div className="s10l-imw">
          <div className="s10l-im">
            <span className="s10l-tag" data-testid="ls-look-tag">
              {cur.triedOn ? <span className="s10l-lbx">{sceneMark(s, numbered)} · {c.name} · LOOK<em>BOX</em></span> : `${c.name} · Look ${n}`}
            </span>
            <button type="button" className={`s10l-lbt${open ? ' is-on' : ''}`} data-testid="ls-box-toggle" disabled={boxes.length === 0}
              title={boxes.length === 0 ? 'Make a Virtual try-on first' : undefined} aria-expanded={open}
              aria-label={`Look BOX: ${boxes.length} tried on`} onClick={() => setBoxOpen((x) => ({ ...x, [k]: !open }))}>
              LOOK<em>BOX</em> {boxes.length} {open ? '‹' : '›'}
            </button>
            {cur.triedOn ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- our own picture route */}
                <img className="s10l-m" alt={cur.onCurrentPhoto === true ? `${c.name}'s actor photo` : `The picture ${c.name}'s Look ${n} was tried on`} src={tryonSrc(cur.id)} />
                {/* eslint-disable-next-line @next/next/no-img-element -- our own picture route */}
                <img className={`s10l-tryon${fresh === cur.id ? ' is-new' : ''}`} alt={`Look ${n} laid over it`} src={renderSrc(cur.id)} data-testid="ls-tryon-layer" />
              </>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- our own picture route
              <img className="s10l-g" alt={`${c.name}, Look ${n}`} src={renderSrc(cur.id)} data-testid="ls-look-image" />
            )}
          </div>
          {open ? (
            <div className="s10l-lbp" data-testid="ls-box-panel">
              <div className="s10l-in">
                <div className="s10l-hd2"><span>LOOK<em>BOX</em></span><button type="button" aria-label="Close the Look BOX" onClick={() => setBoxOpen((x) => ({ ...x, [k]: false }))}>›</button></div>
                {boxes.map((x) => (
                  <button key={x.render.id} type="button" className={`s10l-lbi${x.render.id === cur.id ? ' is-on' : ''}`} onClick={() => setCurrent((v) => ({ ...v, [k]: x.render.id }))}>
                    <div className="s10l-tb">{visual(x.render, `${c.name}, Look ${x.prompt.lookNumber}, tried on`)}</div>Look {x.prompt.lookNumber}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className="s10l-row">
          <div><b>{c.name}</b><small>{sceneName(s, numbered)} · {c.look.label} · Look {n}</small></div>
          <button type="button" className={`s10l-ck${selected[k] === true ? ' is-on' : ''}`} data-testid="ls-select" aria-pressed={selected[k] === true}
            aria-label={`Select ${c.name}'s Look ${n} for the mood board`} onClick={() => setSelected((x) => ({ ...x, [k]: x[k] !== true }))}>✓</button>
        </div>
        <div className="s10l-car">
          <button type="button" className="s10l-cn" aria-label="Previous looks" onClick={(e) => e.currentTarget.parentElement?.querySelector('.s10l-strip')?.scrollBy({ left: -140 })}>‹</button>
          <div className="s10l-strip">
            {list.map((x) => (
              <button key={x.render.id} type="button" className={`s10l-th${x.render.id === cur.id ? ' is-on' : ''}`} data-testid="ls-look-thumb" data-look={x.prompt.lookNumber}
                aria-label={`Look ${x.prompt.lookNumber}`} aria-pressed={x.render.id === cur.id} onClick={() => setCurrent((v) => ({ ...v, [k]: x.render.id }))}>
                {/* eslint-disable-next-line @next/next/no-img-element -- our own picture route */}
                <img alt="" src={renderSrc(x.render.id)} /><small>Look {x.prompt.lookNumber}</small>
              </button>
            ))}
            {count < MAX_LOOKS ? (
              <button type="button" className="s10l-th is-add" title="Create another look with a new prompt" aria-label="Create another look with a new prompt"
                disabled={ro} onClick={() => { void addLook(s, c); }}>+</button>
            ) : null}
          </div>
          <button type="button" className="s10l-cn" aria-label="More looks" onClick={(e) => e.currentTarget.parentElement?.querySelector('.s10l-strip')?.scrollBy({ left: 140 })}>›</button>
        </div>
        <div className="s10l-acts">
          <button type="button" className={`s10l-btn is-w${cur.triedOn ? ' is-on' : ''}`} data-testid="ls-tryon" disabled={ro || !hasPhoto || busy[`try:${cur.id}`] === true}
            title={hasPhoto ? undefined : `${c.name} has no actor photo yet — add one on the character's page`}
            onClick={() => { void tryOn(s, c, cur); }}>
            👕 {busy[`try:${cur.id}`] === true ? 'Fitting…' : cur.triedOn ? 'Redo try-on' : 'Virtual try-on'}
          </button>
          {count < MAX_LOOKS ? <button type="button" className="s10l-btn is-w" data-testid="ls-add-look" disabled={ro} onClick={() => { void addLook(s, c); }}>+ Look {count + 1}</button> : null}
          <span className="s10l-sp" />
          <button type="button" className="s10l-btn is-w" data-testid="ls-share-one" onClick={() => setModal({ kind: 'share', items: [shareOf(s, c.characterId, { lookNumber: n }, cur)] })}>↗ Share</button>
        </div>
        <p className="s10l-note">{drawnBy(cur)}{!cur.triedOn ? '' : cur.onCurrentPhoto === true
          ? ' · tried on as a flat overlay on the actor photo'
          : ' · tried on as a flat overlay on a picture that is not the actor’s current photo'}</p>
      </div>
    );
  };

  const looksView = (): React.ReactElement => {
    if (scene === null) return <div className="s10l-bx s10l-empty">This draft has no scenes.</div>;
    const s = scene;
    const cards = s.cast.filter((c) => renders(s, c).length > 0);
    const n = cards.filter((c) => selected[cardKey(s.key, c.characterId)] === true).length;
    return (
      <>
        {sceneChips((x) => x.cast.some((c) => promptsOf(data, x.key, c.characterId).some((p) => p.render !== null)))}
        {cards.length === 0 ? (
          <div className="s10l-bx s10l-empty" data-testid="ls-no-looks">No looks generated for this scene yet.<br /><br />
            <button type="button" className="s10l-btn" onClick={() => setStep('costumes')}>← Back to costumes</button></div>
        ) : (
          <>
            <div className="s10l-sh">
              <h2>Looks generated · {mark(s)}</h2>
              <p>Each prompt draws one look. Pick a look in the carousel, then Virtual try-on lays it over the actor photo and makes the Look BOX.</p>
            </div>
            <div className="s10l-lg">{cards.map((c) => lookCard(s, c))}</div>
            <div className="s10l-bar2" data-testid="ls-looks-bar">
              <span>{n} of {cards.length} selected</span><span className="s10l-sp" />
              <button type="button" className="s10l-btn is-w" data-testid="ls-select-all" onClick={() => setSelected((x) => ({ ...x, ...Object.fromEntries(cards.map((c) => [cardKey(s.key, c.characterId), true])) }))}>Select all</button>
              <button type="button" className="s10l-btn is-w" onClick={() => go('costumes')}>← Back to costumes</button>
              <button type="button" className="s10l-btn" data-testid="ls-push" disabled={ro || n === 0 || busy['push'] === true} onClick={() => { void push(s); }}>Push {n} to mood board</button>
            </div>
          </>
        )}
      </>
    );
  };

  /* ── step 4 ── */
  const boardView = (): React.ReactElement => {
    const groups = new Map<string, typeof data.board>();
    for (const item of data.board) groups.set(item.sceneKey, [...(groups.get(item.sceneKey) ?? []), item]);
    const order = [...data.scenes.map((s) => s.key).filter((k) => groups.has(k)), ...[...groups.keys()].filter((k) => !sceneOf.has(k))];
    const renderOf = new Map(data.prompts.flatMap((p) => (p.render === null ? [] : [[p.render.id, { prompt: p, render: p.render }] as const])));
    const folder = data.board.flatMap((item) => {
      const x = renderOf.get(item.renderId);
      return x === undefined ? [] : [shareOf(sceneOf.get(item.sceneKey), item.characterId, x.prompt, { ...x.render, triedOn: item.variant === 'box' })];
    });
    return (
      <>
        <div className="s10l-fold">
          <span className="s10l-fi" aria-hidden="true">▤</span>
          <div>
            <h2>Generated looks · {data.title}</h2>
            <div className="s10l-sub" data-testid="ls-folder-count">Mood board folder · {data.board.length} item{data.board.length === 1 ? '' : 's'} from {order.length} scene{order.length === 1 ? '' : 's'}</div>
          </div>
          <span className="s10l-sp" />
          <button type="button" className="s10l-btn" data-testid="ls-share-folder" disabled={folder.length === 0} onClick={() => setModal({ kind: 'share', items: folder })}>↗ Share folder</button>
        </div>
        {order.length === 0 ? <div className="s10l-bx s10l-empty">Nothing here yet. Push selected looks from Looks generated.</div> : order.map((key) => {
          const s = sceneOf.get(key);
          return (
            <div key={key} className="s10l-grp" data-testid="ls-folder-group" data-scene={key}>
              <h4>{s === undefined ? 'A scene no longer in this draft' : mark(s)} {s === undefined ? null : <span className="s10l-sub"><FactWithMark shown={placeShown(s)} empty="" /></span>}</h4>
              <div className="s10l-lg">
                {(groups.get(key) ?? []).map((item) => {
                  const x = renderOf.get(item.renderId);
                  if (x === undefined) return null;
                  const name = s?.cast.find((c) => c.characterId === item.characterId)?.name ?? data.characters.find((c) => c.id === item.characterId)?.name ?? '';
                  const r = { ...x.render, triedOn: item.variant === 'box' };
                  return (
                    <div key={item.id} className="s10l-bx s10l-look" data-testid="ls-folder-item" data-variant={item.variant}>
                      <div className="s10l-im">
                        <span className="s10l-tag">{item.variant === 'box' ? <span className="s10l-lbx">{s === undefined ? '' : `${sceneMark(s, numbered)} · `}{name} · LOOK<em>BOX</em></span> : `Look ${item.lookNumber}`}</span>
                        <div style={{ position: 'absolute', inset: 0 }}>{visual(r, `${name}, Look ${item.lookNumber}`)}</div>
                      </div>
                      <div className="s10l-row"><div><b>{name}</b><small>{s === undefined ? 'Not in this draft' : sceneName(s, numbered)} · Look {item.lookNumber}</small></div></div>
                      <div className="s10l-acts"><span className="s10l-sp" />
                        <button type="button" className="s10l-btn is-w" onClick={() => setModal({ kind: 'share', items: [shareOf(s, item.characterId, x.prompt, r)] })}>↗ Share</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </>
    );
  };

  /* ── the Prompt library ── */
  const libraryView = (): React.ReactElement => {
    const pos = new Map(data.scenes.map((s, i) => [s.key, i]));
    const rows = data.prompts.filter((p) => p.locked).sort((a, b) =>
      (pos.get(a.sceneKey) ?? 1e9) - (pos.get(b.sceneKey) ?? 1e9) || a.characterId.localeCompare(b.characterId) || a.lookNumber - b.lookNumber);
    return (
      <div className="s10l-plw" role="dialog" aria-modal="true" aria-label="Prompt library" data-testid="ls-library">
        <h4>Prompt library</h4>
        <div className="s10l-sub" style={{ marginBottom: 12 }}>Every locked prompt is saved here, with the scene, the character and the look it made.</div>
        {rows.length === 0 ? <div className="s10l-empty">No saved prompts yet. Lock a prompt on a costume card and it appears here.</div> : rows.map((p) => {
          const s = sceneOf.get(p.sceneKey);
          const name = s?.cast.find((c) => c.characterId === p.characterId)?.name ?? data.characters.find((c) => c.id === p.characterId)?.name ?? '';
          return (
            <div key={p.id} className="s10l-pl" data-testid="ls-library-row" data-prompt={p.id}>
              <b>{s === undefined ? 'A scene no longer in this draft' : sceneName(s, numbered)} · {name} · Look {p.lookNumber}</b>
              <small>{s === undefined ? '' : <><FactWithMark shown={placeShown(s)} empty="" /> · </>}{p.render === null ? 'not generated yet' : 'look generated'}</small>
              <p>{p.body}</p>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="s10l-btn is-w" style={{ padding: '4px 12px' }} onClick={() => {
                  void navigator.clipboard?.writeText(p.body).then(() => say('Prompt copied'), () => say('This browser would not copy it', true));
                }}>Copy</button>
                {s === undefined ? null : <button type="button" className="s10l-btn is-w" style={{ padding: '4px 12px' }} onClick={() => { setModal(null); openScene(s.key); }}>Open scene</button>}
              </div>
            </div>
          );
        })}
        <div style={{ marginTop: 10 }}><button type="button" className="s10l-btn is-w" onClick={() => setModal(null)}>Close</button></div>
      </div>
    );
  };

  const can: Record<LookStep, boolean> = { scenes: true, costumes: data.scenes.length > 0, looks: anyRender, board: data.board.length > 0 };
  const done: Record<LookStep, boolean> = { scenes: false, costumes: data.prompts.length > 0, looks: anyRender, board: data.board.length > 0 };

  return (
    <div className="s10l" ref={root} data-testid="look-studio" data-hydrated={hydrated ? 'true' : 'false'} data-step={step}>
      <div className="s10l-inner">
        <div className="s10l-hd">
          {/* His head said "Scene Studio" under the page's own head line, which says it already (sir, 20 December: a page
              names itself once, at its top). His facts line and Prompt library keep the row. */}
          <small data-testid="ls-head">{data.title} · {data.scenes.length} {data.scenes.length === 1 ? 'scene' : 'scenes'} · {characterLooks} character {characterLooks === 1 ? 'look' : 'looks'}</small>
          <span className="s10l-sp" />
          <button type="button" className="s10l-btn is-w" data-testid="ls-library-open" onClick={() => setModal({ kind: 'library' })}>▤ Prompt library · {lockedCount}</button>
        </div>
        <nav className="s10l-steps" aria-label="Look studio steps">
          {STEPS.map((x, i) => {
            const on = step === x.key;
            const ok = !on && done[x.key];
            return (
              <button key={x.key} type="button" className={`s10l-st${on ? ' is-on' : ''}${ok ? ' is-done' : ''}`} data-testid="ls-step" data-step={x.key}
                aria-current={on ? 'step' : undefined} disabled={!can[x.key]} onClick={() => go(x.key)}>
                <i aria-hidden="true">{ok ? '✓' : i + 1}</i>{x.label}
              </button>
            );
          })}
        </nav>
        {ro ? <p className="s10l-note" data-testid="ls-archived">This production is archived — restore it to change it. Everything here can still be read.</p> : null}
        {step === 'scenes' ? scenesView() : step === 'costumes' ? costumesView() : step === 'looks' ? looksView() : boardView()}
      </div>
      {modal !== null ? (
        <div className="s10l-mo" onClick={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          {modal.kind === 'library' ? libraryView() : (
            <div className="s10l-dmw"><LookShare projectId={projectId} items={modal.items} onClose={() => setModal(null)} say={say} /></div>
          )}
        </div>
      ) : null}
      {toast !== null ? <div className={`s10l-toast${toast.error ? ' is-error' : ''}`} role="status" data-testid="ls-toast">{toast.text}</div> : null}
    </div>
  );
}
