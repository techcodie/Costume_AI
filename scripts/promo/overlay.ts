/**
 * THE WORDS ON SCREEN: title cards, captions, a highlight ring and the end card,
 * as HTML for Playwright's `page.screencast.showOverlay`.
 *
 * Playwright puts an overlay in its own layer above the page (a closed shadow
 * root, pointer-events none), strips <script> and on* attributes, and re-adds
 * it after every navigation, so a caption survives a page change. A <style>
 * block stays inside that shadow root, so these class names cannot touch the
 * app; they are prefixed `cai-` so they cannot touch Playwright's own either.
 *
 * Colours come ONLY from apps/web/lib/tokens.ts (promo-overlay.test.ts checks
 * every colour in the output is a token), and the type is the app's own:
 * Fraunces for titles, Inter for the rest, read from the page's CSS variables
 * with a fallback. Motion is opacity and transform only, as in the app.
 *
 * Every string is escaped. A caption is data typed into a tour file, and an
 * overlay is HTML.
 */
import { BRAND, COLOR } from '../../apps/web/lib/tokens';

import type { VideoFormat } from './formats';

const SERIF = "var(--font-serif, 'Fraunces', Georgia, serif)";
const SANS = "var(--font-sans, 'Inter', system-ui, sans-serif)";

/** Every colour an overlay may use. The test reads this too. */
export const OVERLAY_COLORS = {
  ground: BRAND.navyDeep,
  panel: BRAND.navy,
  gold: BRAND.gold,
  ivory: BRAND.ivory,
  soft: BRAND.chipInk,
  paper: COLOR.surface,
} as const;

const C = OVERLAY_COLORS;

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const pct = (n: number): string => `${Math.round(n * 1000) / 10}%`;

/** A translucent token colour, mixed rather than written as a new literal. */
const veil = (hex: string, percent: number): string => `color-mix(in srgb, ${hex} ${percent}%, transparent)`;

const FADE = '@keyframes cai-fade{from{opacity:0}to{opacity:1}}';
const RISE = '@keyframes cai-rise{from{opacity:0;transform:translateY(.6em)}to{opacity:1;transform:none}}';
const PULSE = '@keyframes cai-pulse{0%{opacity:0;transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}';
const CALM = '@media (prefers-reduced-motion: reduce){.cai-card,.cai-cap,.cai-ring,.cai-end{animation:none}}';

/** A full-frame title card: the gold rule, the title in the serif, a line under it. */
export function titleCardHtml(format: VideoFormat, title: string, subtitle?: string): string {
  const t = format.type;
  const css = [
    `.cai-card{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(t.cardSubtitle * 0.8)}px;padding:0 ${pct(format.safe.left + 0.02)};background:${C.ground};text-align:center;animation:cai-fade .45s ease-out both}`,
    `.cai-card__rule{width:${Math.round(t.cardTitle * 1.4)}px;height:3px;border-radius:2px;background:${C.gold}}`,
    `.cai-card__title{margin:0;font:700 ${t.cardTitle}px/1.08 ${SERIF};letter-spacing:-.01em;color:${C.ivory}}`,
    `.cai-card__sub{margin:0;max-width:30em;font:500 ${t.cardSubtitle}px/1.4 ${SANS};color:${C.soft}}`,
    FADE, CALM,
  ].join('');
  const sub = subtitle === undefined || subtitle === '' ? '' : `<p class="cai-card__sub">${escapeHtml(subtitle)}</p>`;
  return `<style>${css}</style><div class="cai-card" data-promo="card"><span class="cai-card__rule"></span><h1 class="cai-card__title">${escapeHtml(title)}</h1>${sub}</div>`;
}

/** A caption, held inside the safe area above the platform's own controls. */
export function captionHtml(format: VideoFormat, text: string): string {
  const t = format.type;
  const s = format.safe;
  const css = [
    `.cai-cap{position:absolute;left:${pct(s.left)};right:${pct(s.right)};bottom:${pct(s.bottom)};display:flex;justify-content:center;animation:cai-rise .35s ease-out both}`,
    `.cai-cap__text{margin:0;padding:.55em .95em;border-radius:.75em;background:${veil(C.ground, 90)};border-bottom:3px solid ${C.gold};color:${C.ivory};font:600 ${t.caption}px/1.32 ${SANS};text-align:center;box-shadow:0 .4em 1.4em ${veil(C.ground, 30)}}`,
    RISE, CALM,
  ].join('');
  return `<style>${css}</style><div class="cai-cap" data-promo="caption"><p class="cai-cap__text">${escapeHtml(text)}</p></div>`;
}

export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** A gold ring round one element, the rest of the frame dimmed, with an optional label under it. */
export function highlightHtml(format: VideoFormat, box: Box, text?: string): string {
  const pad = 6;
  const x = Math.round(box.x - pad);
  const y = Math.round(box.y - pad);
  const w = Math.round(box.width + pad * 2);
  const h = Math.round(box.height + pad * 2);
  const css = [
    `.cai-ring{position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border:3px solid ${C.gold};border-radius:12px;box-shadow:0 0 0 9999px ${veil(C.ground, 32)};animation:cai-pulse .4s ease-out both}`,
    `.cai-ring__label{position:absolute;left:${x}px;top:${y + h + 8}px;max-width:${Math.max(w, 160)}px;padding:.3em .7em;border-radius:.6em;background:${C.ground};color:${C.gold};font:700 ${format.type.label}px/1.3 ${SANS};animation:cai-fade .4s ease-out both}`,
    PULSE, FADE, CALM,
  ].join('');
  const lab = text === undefined || text === '' ? '' : `<div class="cai-ring__label">${escapeHtml(text)}</div>`;
  return `<style>${css}</style><div class="cai-ring" data-promo="highlight"></div>${lab}`;
}

/** The last frame: the brand, the line under it, and the site if one was given. */
export function endCardHtml(format: VideoFormat, title: string, tagline: string, site?: string): string {
  const t = format.type;
  const css = [
    `.cai-end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${t.cardSubtitle}px;padding:0 ${pct(format.safe.left + 0.02)};background:${C.ground};text-align:center;animation:cai-fade .5s ease-out both}`,
    `.cai-end__title{margin:0;font:800 ${Math.round(t.cardTitle * 1.1)}px/1.05 ${SERIF};color:${C.gold}}`,
    `.cai-end__tag{margin:0;max-width:28em;font:500 ${t.cardSubtitle}px/1.4 ${SANS};color:${C.ivory}}`,
    `.cai-end__site{margin:0;padding:.35em .9em;border:1.5px solid ${C.gold};border-radius:999px;font:600 ${t.caption}px/1.2 ${SANS};color:${C.paper}}`,
    FADE, CALM,
  ].join('');
  const siteHtml = site === undefined || site === '' ? '' : `<p class="cai-end__site">${escapeHtml(site)}</p>`;
  return `<style>${css}</style><div class="cai-end" data-promo="end"><h1 class="cai-end__title">${escapeHtml(title)}</h1><p class="cai-end__tag">${escapeHtml(tagline)}</p>${siteHtml}</div>`;
}
