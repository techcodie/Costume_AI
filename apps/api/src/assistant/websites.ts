/**
 * ONE ASSISTANT, MANY WEBSITES (0242) — the rules the public API (routes/assistant-sites.ts) applies before it
 * answers a website's visitor, written once and kept pure so each is tested without a server.
 *
 *   - the secret key: made here, shown once, kept only as its sha256 (a long random string, so a fast hash is safe);
 *   - which browser may call: the website's own origins, or this app itself (the /embed/<site> window);
 *   - the published version as the engine reads it, with every link on the website's own address;
 *   - a visitor's questions a minute, in this process.
 *
 * The same rules our earlier embeddable chatbot used (a publishable id locked to allowed origins, a secret key for
 * servers), with exact origins in place of its wildcard domains: a website lists every origin it is shown on.
 */
import { createHash, randomBytes } from 'node:crypto';

import type { AssistantLane, AssistantMenu, AssistantMessages, AssistantPage, AssistantPublishedConfig, AssistantSettings } from './contract.js';

/** The embed line's `data-site`: 'site_' and 32 hex digits (0242's CHECK says the same). */
export const PUBLIC_ID = /^site_[0-9a-f]{32}$/;

/** A secret key: 'site_key_' and 43 characters of base64url (32 random bytes). */
const KEY_SHAPE = /^site_key_[A-Za-z0-9_-]{43}$/;

export function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

/** A new key, its sha256 for the database, and its last four characters for the admin to recognise it by. */
export function newSiteKey(): { key: string; hash: string; hint: string } {
  const key = `site_key_${randomBytes(32).toString('base64url')}`;
  return { key, hash: hashKey(key), hint: key.slice(-4) };
}

/**
 * The key a server sent: `Authorization: Bearer site_key_…`. `absent` when there is no Authorization header,
 * `malformed` for one that is not a key (never compared, and never echoed).
 */
export function bearerKey(header: string | string[] | undefined): { kind: 'absent' } | { kind: 'malformed' } | { kind: 'key'; hash: string } {
  if (header === undefined) return { kind: 'absent' };
  const raw = Array.isArray(header) ? header.join(',') : header;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(raw.trim());
  const key = m?.[1];
  if (key === undefined || !KEY_SHAPE.test(key)) return { kind: 'malformed' };
  return { kind: 'key', hash: hashKey(key) };
}

/** The origin of an address, lowercased; null when it is not an http(s) address. */
export function originOfUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * The browser origin a request came from. Browsers send Origin on every cross-origin call, so a website's page is
 * always named by it. A same-origin GET carries none: the embed window's own reads are this app's, which the
 * browser marks `Sec-Fetch-Site: same-origin`, or, in a browser without that header, a Referer on this app. A
 * Referer is believed only when it names this app, so it can never widen the list. Null: not a browser call that
 * can be placed (a server, or a browser that sent nothing).
 */
export function requestOrigin(headers: Record<string, string | string[] | undefined>, own: string): string | null {
  const one = (k: string): string | undefined => { const v = headers[k]; return Array.isArray(v) ? v[0] : v; };
  const origin = one('origin');
  if (origin !== undefined && origin !== '' && origin !== 'null') return originOfUrl(origin);
  if (one('sec-fetch-site') === 'same-origin') return own;
  const referer = one('referer');
  if (referer !== undefined && originOfUrl(referer) === own) return own;
  return null;
}

/** This app itself, or one of the website's origins. */
export function originAllowed(origin: string | null, own: string, origins: readonly string[]): boolean {
  return origin !== null && (origin === own || origins.includes(origin));
}

/** A link of the website, as a visitor's browser follows it: a path is put on the website's address. */
export function onWebsite(address: string, href: string): string {
  return href.startsWith('/') && !href.startsWith('//') ? `${address}${href}` : href;
}

/** A published version, read back. Anything else is a version 0242's CHECK would have refused: thrown on. */
export function publishedOf(v: unknown): AssistantPublishedConfig {
  const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : null;
  if (o === null || typeof o['settings'] !== 'object' || typeof o['messages'] !== 'object'
    || !Array.isArray(o['menus']) || !Array.isArray(o['lanes']) || !Array.isArray(o['pages']) || o['lanes'].length === 0) {
    throw new Error('impossible: a published version without its settings, messages, menus, lanes and pages (0242 refuses one)');
  }
  return {
    settings: o['settings'] as AssistantSettings,
    messages: o['messages'] as AssistantMessages,
    menus: o['menus'] as AssistantMenu[],
    lanes: o['lanes'] as AssistantLane[],
    pages: o['pages'] as AssistantPage[],
  };
}

/** A library item as the engine reads it. */
export interface SiteItem { id: string; projectId: string; title: string; places: string[]; passages: string[]; pages: number[] | null }

/**
 * The live library against a published version: an item's places are kept only where they are menus OF THAT
 * VERSION. A menu added since is not there yet, so an item placed only under it is in no place, and only a lane
 * that reads everything reads it, as 0232 has it for an item whose menus were all removed. Counted, not thrown:
 * the answer is true, about the version the visitor is shown.
 */
export function itemsForVersion(items: readonly SiteItem[], menus: readonly AssistantMenu[]): { items: SiteItem[]; unplaced: number } {
  const known = new Set(menus.map((m) => m.id));
  let unplaced = 0;
  const out = items.map((i) => {
    if (i.places.length === 1 && i.places[0] === 'all') return i;
    const places = i.places.filter((p) => known.has(p));
    if (places.length !== i.places.length) unplaced += 1;
    return { ...i, places };
  });
  return { items: out, unplaced };
}

/**
 * A visitor's questions in one minute, per website and visitor, in this process (as every limit of the public
 * chat is: auth/throttle.ts says why). A sliding window; idle visitors are forgotten, and the map is capped so a
 * flood of addresses cannot grow it without bound (the oldest are forgotten first).
 */
export class VisitorWindow {
  private readonly seen = new Map<string, number[]>();

  constructor(private readonly perMinute: number, private readonly maxKeys = 20_000) {}

  take(key: string, now: number): { ok: true } | { ok: false; retryAfterSeconds: number } {
    const recent = (this.seen.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= this.perMinute) {
      this.seen.set(key, recent);
      const oldest = recent[0] ?? now;
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000)) };
    }
    recent.push(now);
    this.seen.delete(key);
    this.seen.set(key, recent);
    this.trim(now);
    return { ok: true };
  }

  get size(): number {
    return this.seen.size;
  }

  private trim(now: number): void {
    if (this.seen.size <= this.maxKeys) return;
    for (const [k, times] of this.seen) {
      if (times.every((t) => now - t >= 60_000)) this.seen.delete(k);
    }
    for (const k of this.seen.keys()) {
      if (this.seen.size <= this.maxKeys) break;
      this.seen.delete(k);
    }
  }
}
