'use client';

/**
 * EVERY PAGE THE ASSISTANT OPENS, IT OPENS HERE — "take me to mood boards", "talk to your team", "book a demo", and
 * any link it draws. One module, so where the assistant may send somebody, and how, is decided in one place:
 *
 *   - an address in this app goes through the router (the corner sets it with `setAssistantNavigator`), so the page
 *     changes without a reload and the voice can carry on;
 *   - an address on another site opens in a new tab, never in this one;
 *   - in a website's frame (0242, lib/assistant-site.tsx), every address is handed to the website's own page
 *     (`away`), which follows only its own addresses: the frame never navigates itself;
 *   - anything that is not a safe address (lib/assistant-chat.ts safeHref) goes nowhere.
 *
 * THE VOICE CARRIES ON ACROSS THE PAGE IT OPENS. A new page is a new conversation (lib/useAssistant.ts), and the corner
 * may be drawn afresh there, so before going, the corner leaves a note in this tab (`markResume`); the corner on the new
 * page reads it once (`takeResume`) and opens listening, without greeting again. The note is kept a short while only:
 * a person who comes back to the site tomorrow is asked afresh.
 */
import { safeHref } from './assistant-chat';

/** The corner's hands for leaving: the router's push, and what to note before the page changes. */
export interface AssistantNavigator {
  push: (href: string) => void;
  /** Called just before an address in this app is opened: the corner notes that its voice should carry on. */
  leaving?: () => void;
  /** In a website's frame: the website's page goes to the address (lib/assistant-site.tsx `follow`). */
  away?: (href: string) => void;
}

let current: AssistantNavigator | null = null;

/** Set while the corner is drawn; null after. */
export function setAssistantNavigator(next: AssistantNavigator | null): void {
  current = next;
}

/** Opens `href` as the assistant opens anything: true when it went somewhere, false for an address it refuses. */
export function openFromAssistant(href: string): boolean {
  const safe = safeHref(href);
  if (safe === null) return false;
  if (current?.away !== undefined) {
    current.away(safe);
    return true;
  }
  if (!safe.startsWith('/')) {
    window.open(safe, '_blank', 'noopener,noreferrer');
    return true;
  }
  current?.leaving?.();
  if (current !== null) current.push(safe);
  else window.location.assign(safe);
  return true;
}

const RESUME_KEY = 'costumeai.assistant.resume';
/** How long the note lasts: long enough for a page to load on a slow phone, not long enough to surprise anybody. */
export const RESUME_WINDOW_MS = 30_000;

export interface Resume { at: number; voice: boolean }

/** Before the assistant opens a page: the corner on the next page opens, with the voice listening if it was on. */
export function markResume(voice: boolean): void {
  try {
    window.sessionStorage.setItem(RESUME_KEY, JSON.stringify({ at: Date.now(), voice }));
  } catch {
    /* the next page's corner starts closed, as it always has */
  }
}

/** The note, once: read and removed. Null when there is none, or it is too old to act on. */
export function takeResume(now = Date.now()): Resume | null {
  try {
    const raw = window.sessionStorage.getItem(RESUME_KEY);
    window.sessionStorage.removeItem(RESUME_KEY);
    if (raw === null) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const at = (v as Record<string, unknown>)['at'];
    const voice = (v as Record<string, unknown>)['voice'];
    if (typeof at !== 'number' || typeof voice !== 'boolean' || now - at > RESUME_WINDOW_MS || now < at) return null;
    return { at, voice };
  } catch {
    return null;
  }
}
