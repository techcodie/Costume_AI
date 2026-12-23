'use client';

/**
 * THE CHAT CORNER ON ANOTHER WEBSITE (0242; sir's RAG blueprint §11): which website it answers for, when it is drawn
 * in that website's page by public/embed.js, inside /embed/<siteId>.
 *
 * Absent (null) everywhere in this app: the corner then reads this app's own assistant, as it always has. Present,
 * the same corner (components/studio/StudioChat.tsx, lib/useAssistant.ts) asks the website's published version
 * through /api/sites/<siteId>/… instead, opens on the page of the website the visitor is on, and hands a link it
 * draws to that page to follow, since the corner lives in a frame and the visitor's page is outside it.
 */
import { createContext, useContext } from 'react';

import type { ChatSize, HostLook } from './assistant-chats';

export interface AssistantSite {
  /** The website's public id, `site_` and 32 hex digits. */
  publicId: string;
  /** The path of the website's page the visitor is on: the corner's page opening is chosen by it. */
  hostPath: string;
  /** A link the corner drew was clicked: the website's page goes there (embed.js follows only its own address). */
  follow: (href: string) => void;
  /** The corner's close button: the website's page hides the frame. */
  close: () => void;
  /* 0244, from the /embed window (EmbedCorner.tsx); absent where nobody keeps chats. */
  /** The visitor's random id, which the website's page keeps; null until the page has said it. */
  visitor?: string | null;
  /** The website's own look, as its page read it: its first button's colour and roundness, and its font. */
  hostLook?: HostLook | null;
  /** The words of the website's page the visitor is on, asked of that page for each question; null when it says none. */
  readPage?: () => Promise<{ text: string; title: string } | null>;
  /** The chat's size and side, for the website's page to draw its frame and button so. */
  layout?: (size: ChatSize, side: 'right' | 'left', accent: string | null) => void;
  /** 0248: the address of the website's page the visitor is on, for a shared answer's {link}; null when not known. */
  hostPage?: string | null;
}

const SiteContext = createContext<AssistantSite | null>(null);

export const AssistantSiteProvider = SiteContext.Provider;

/** The website the corner answers for, or null for this app's own corner. */
export function useAssistantSite(): AssistantSite | null {
  return useContext(SiteContext);
}

/**
 * Where the corner reads its config and asks its questions: this app's own routes, or the website's. `config` ends
 * in `?path=`, for the page's path, encoded. Strings, so a hook can depend on them by value.
 */
export function assistantRoutes(site: AssistantSite | null): { config: string; chat: string } {
  if (site === null) return { config: '/api/assistant/config?path=', chat: '/api/assistant/chat' };
  const base = `/api/sites/${encodeURIComponent(site.publicId)}`;
  return { config: `${base}/settings?path=`, chat: `${base}/messages` };
}

/**
 * What passes between the embed window and embed.js, both ways. Each side checks the other's window and origin
 * before it reads a message; these say what a message may be, and nothing else is acted on.
 */
export type ToHost =
  | { type: 'costumeai:close' } | { type: 'costumeai:navigate'; href: string } | { type: 'costumeai:ready' }
  /** 0244: the page's words, please, for the question `id`. */
  | { type: 'costumeai:read'; id: string }
  /** 0244: draw the frame at this size, on this side, and the button in this colour (null: its own). */
  | { type: 'costumeai:layout'; size: ChatSize; side: 'right' | 'left'; accent: string | null };
export type FromHost =
  /** `visitor` and `look` (0244) come from an embed.js that keeps a visitor id and reads the page's look. */
  | { type: 'costumeai:open'; path: string; visitor?: string; look?: HostLook }
  | { type: 'costumeai:page'; id: string; text: string; title: string };

const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined);

/** A message from embed.js, or null for anything else. The path is a pathname of the website, as location.pathname is. */
export function fromHost(data: unknown): FromHost | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (d['type'] === 'costumeai:page') {
    const id = str(d['id'], 100), text = str(d['text'], 40_000), title = str(d['title'], 500);
    return id === undefined || text === undefined ? null : { type: 'costumeai:page', id, text, title: title ?? '' };
  }
  if (d['type'] !== 'costumeai:open' || typeof d['path'] !== 'string') return null;
  const path = d['path'];
  if (!path.startsWith('/') || path.length > 2000) return null;
  const out: FromHost = { type: 'costumeai:open', path };
  const visitor = str(d['visitor'], 100);
  if (visitor !== undefined && /^[A-Za-z0-9_-]{16,100}$/.test(visitor)) out.visitor = visitor;
  const l = typeof d['look'] === 'object' && d['look'] !== null ? d['look'] as Record<string, unknown> : null;
  if (l !== null) {
    const look: HostLook = {};
    const accent = str(l['accent'], 60), font = str(l['font'], 300), radius = str(l['radius'], 60);
    if (accent !== undefined) look.accent = accent;
    if (font !== undefined) look.font = font;
    if (radius !== undefined) look.radius = radius;
    out.look = look;
  }
  return out;
}

/** The origin the embed window may talk to: the `host` its address names, when it is an http(s) origin; else none. */
export function hostOrigin(raw: string | null): string | null {
  if (raw === null || raw === '') return null;
  try {
    const u = new URL(raw);
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.origin !== raw) return null;
    return u.origin;
  } catch {
    return null;
  }
}
