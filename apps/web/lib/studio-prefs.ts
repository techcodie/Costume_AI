/**
 * SIR'S TWO LOOK PREFERENCES, shared by his frame and his Settings page.
 *
 *   The colour tone: his three dots in the top bar (Cream, White, Light grey),
 *   which his Settings › General › Colour theme sets as well.
 *   Reduce motion: his Settings › General switch, which puts `.reduce-motion`
 *   on his stage so his rule `.reduce-motion *` stops every animation.
 *
 * Both are per-viewer and live in this browser's storage, as the dots always
 * have. A change made in one place is announced with one event, so the frame
 * (components/studio/StudioShell.tsx) and the Settings page stay in step
 * without either reaching into the other. No React here.
 */
export type StudioTone = 'A' | 'B' | 'C';

export const TONE_KEY = 'studio.tone';
export const MOTION_KEY = 'studio.motion';
export const STUDIO_PREFS_EVENT = 'studio:prefs';
/** The frame's tone before anybody chooses (his white option). */
export const DEFAULT_TONE: StudioTone = 'B';
/** His names for the three, in his order. */
export const TONES: readonly { key: StudioTone; name: string }[] = [
  { key: 'A', name: 'Cream' },
  { key: 'B', name: 'White' },
  { key: 'C', name: 'Light grey' },
];

export interface StudioPrefs { tone: StudioTone; reduceMotion: boolean }

export const isTone = (v: unknown): v is StudioTone => v === 'A' || v === 'B' || v === 'C';

function get(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function put(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value);
  } catch { /* a private window keeps nothing; the choice holds for this page view */ }
}

/** What this browser has stored, or the defaults. */
export function readStudioPrefs(): StudioPrefs {
  const t = get(TONE_KEY);
  return { tone: isTone(t) ? t : DEFAULT_TONE, reduceMotion: get(MOTION_KEY) === 'reduce' };
}

function announce(): void {
  window.dispatchEvent(new CustomEvent<StudioPrefs>(STUDIO_PREFS_EVENT, { detail: readStudioPrefs() }));
}

/** Chooses a tone, remembers it, and tells the frame. */
export function chooseStudioTone(tone: StudioTone): void {
  put(TONE_KEY, tone);
  announce();
}

/** Turns his Reduce motion on or off, remembers it, and tells the frame. */
export function chooseReducedMotion(on: boolean): void {
  put(MOTION_KEY, on ? 'reduce' : null);
  announce();
}

/** Calls back whenever either preference changes, here or in another tab; returns the unsubscribe. */
export function onStudioPrefs(callback: (prefs: StudioPrefs) => void): () => void {
  const local = (): void => callback(readStudioPrefs());
  const other = (e: StorageEvent): void => { if (e.key === TONE_KEY || e.key === MOTION_KEY) callback(readStudioPrefs()); };
  window.addEventListener(STUDIO_PREFS_EVENT, local);
  window.addEventListener('storage', other);
  return () => { window.removeEventListener(STUDIO_PREFS_EVENT, local); window.removeEventListener('storage', other); };
}
