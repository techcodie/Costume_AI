/**
 * WHAT THE SITE READS FROM SIR'S CMS (0169), on the server, with no session:
 * the menus' arrangement, a published page, the Consult us banners.
 *
 * A read that fails is not an empty answer: the menus fall back to the code
 * (lib/site-menus.ts), a page to the coded page where there is one, and the
 * banners to none — each says which it was.
 */
import { cache } from 'react';

import { API_BASE } from './api';
import { asBlocks, asKind, asTheme, type SitePage } from './site-blocks';
import { asSiteMenus, type SiteMenus } from './site-menus';

/** The arrangement, or null when it could not be read (the code is drawn then). */
export async function readSiteMenus(): Promise<SiteMenus | null> {
  try {
    const r = await fetch(`${API_BASE}/v1/site/menus`, { cache: 'no-store' });
    return r.ok ? asSiteMenus(await r.json()) : null;
  } catch {
    return null;
  }
}

export type PageRead = { state: 'ok'; page: SitePage } | { state: 'none' } | { state: 'unread' };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * A published page by its address. Each read counts one view on the server,
 * so it is read ONCE per request (React's cache: the page and its metadata
 * share it).
 */
export const readSitePage = cache(async (slug: string): Promise<PageRead> => {
  if (!SLUG.test(slug) || slug.length > 80) return { state: 'none' };
  try {
    const r = await fetch(`${API_BASE}/v1/site/pages/${encodeURIComponent(slug)}`, { cache: 'no-store' });
    if (r.status === 404) return { state: 'none' };
    if (!r.ok) return { state: 'unread' };
    const body = await r.json() as { page?: Record<string, unknown> };
    const p = body.page;
    if (p === undefined || typeof p['id'] !== 'string' || typeof p['title'] !== 'string' || typeof p['slug'] !== 'string') return { state: 'unread' };
    return {
      state: 'ok',
      page: {
        id: p['id'], title: p['title'], slug: p['slug'], seo: typeof p['seo'] === 'string' ? p['seo'] : null,
        blocks: asBlocks(p['blocks']), updatedAt: typeof p['updatedAt'] === 'string' ? p['updatedAt'] : '',
        kind: asKind(p['kind']), theme: asTheme(p['theme']), description: typeof p['description'] === 'string' ? p['description'] : null,
      },
    };
  } catch {
    return { state: 'unread' };
  }
});

export interface SiteBanner { id: string; title: string; text: string; tint: string }

/** The Consult us banners that are switched on, in his order; null when they could not be read. */
export async function readSiteBanners(): Promise<SiteBanner[] | null> {
  try {
    const r = await fetch(`${API_BASE}/v1/site/banners`, { cache: 'no-store' });
    if (!r.ok) return null;
    const body = await r.json() as { banners?: unknown };
    if (!Array.isArray(body.banners)) return null;
    return body.banners.flatMap((b): SiteBanner[] => {
      if (typeof b !== 'object' || b === null) return [];
      const o = b as Record<string, unknown>;
      return typeof o['id'] === 'string' && typeof o['title'] === 'string' && typeof o['text'] === 'string' && typeof o['tint'] === 'string'
        ? [{ id: o['id'], title: o['title'], text: o['text'], tint: o['tint'] }] : [];
    });
  } catch {
    return null;
  }
}
