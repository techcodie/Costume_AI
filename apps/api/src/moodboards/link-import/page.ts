/**
 * READING A PIN PAGE — pure, bounded string scanning, no HTML library.
 *
 * The caller has already capped the page (4 MB). Measured 2026-10-24: a real
 * pin page is ~1.44 MB and its `og:image` sits at byte ~1.32 MB, so the cap is
 * there to bound memory, not to cut the page short.
 *
 * Every address found here is accepted only if `classifyUrl` recognises it as
 * an `i.pinimg.com` image address; anything else on the page is ignored. Title
 * and creator are plain text, trimmed and capped, and never rendered as HTML.
 */
import { classifyUrl } from './recognise.js';

const MAX_TITLE = 300;
const MAX_AUTHOR = 200;

export interface PageFacts {
  imageUrl: string | null;
  title: string | null;
  author: string | null;
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", '#x27': "'", '#x2F': '/', '#47': '/',
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name: string) => {
    const known = ENTITIES[name] ?? ENTITIES[name.toLowerCase()];
    if (known !== undefined) return known;
    if (name.startsWith('#x') || name.startsWith('#X')) {
      const code = Number.parseInt(name.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    if (name.startsWith('#')) {
      const code = Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    return whole;
  });
}

function attributes(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of tag.matchAll(/([a-zA-Z_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const name = m[1];
    if (name !== undefined) out.set(name.toLowerCase(), decodeEntities(m[2] ?? m[3] ?? ''));
  }
  return out;
}

function metaContent(html: string, attr: 'property' | 'name', key: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(m[0]);
    if (attrs.get(attr)?.toLowerCase() === key) {
      const content = attrs.get('content');
      if (content !== undefined) return content;
    }
  }
  return null;
}

/** Every parsed `application/ld+json` object, flattened through arrays and `@graph`. */
function ldJsonObjects(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (typeof value !== 'object' || value === null) return;
    const obj = value as Record<string, unknown>;
    out.push(obj);
    if (obj['@graph'] !== undefined) visit(obj['@graph']);
  };
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    try {
      visit(JSON.parse(m[1] ?? ''));
    } catch {
      // A malformed block is one source fewer, not a failed import.
    }
  }
  return out;
}

function ldImage(objects: Record<string, unknown>[]): string | null {
  for (const obj of objects) {
    const image = obj['image'];
    const candidates = Array.isArray(image) ? image : [image];
    for (const c of candidates) {
      const url = typeof c === 'string' ? c
        : typeof c === 'object' && c !== null && typeof (c as Record<string, unknown>)['url'] === 'string'
          ? (c as Record<string, string>)['url'] : undefined;
      if (url !== undefined && classifyUrl(url).kind === 'image') return url;
    }
  }
  return null;
}

/** The `author.name` of the `SocialMediaPosting` block — where Pinterest states the pin's author. */
function ldAuthor(objects: Record<string, unknown>[]): string | null {
  for (const obj of objects) {
    const type = obj['@type'];
    const isPosting = type === 'SocialMediaPosting'
      || (Array.isArray(type) && type.includes('SocialMediaPosting'));
    if (!isPosting) continue;
    const author = obj['author'];
    const first = Array.isArray(author) ? author[0] : author;
    if (typeof first === 'object' && first !== null) {
      const name = (first as Record<string, unknown>)['name'];
      if (typeof name === 'string') return name;
    }
  }
  return null;
}

/** The biggest `i.pinimg.com` address in the page: `originals`, else the widest `NNNx`. */
function largestPinimg(html: string): string | null {
  let best: { url: string; rank: number } | null = null;
  for (const m of html.matchAll(/https:\/\/i\.pinimg\.com\/[A-Za-z0-9_]+\/[A-Za-z0-9/_.-]+\.(?:jpg|jpeg|png|webp|gif)/g)) {
    const url = m[0];
    if (classifyUrl(url).kind !== 'image') continue;
    const size = url.split('/')[3] ?? '';
    const rank = size === 'originals' ? Number.MAX_SAFE_INTEGER : Number.parseInt(size, 10) || 0;
    if (best === null || rank > best.rank) best = { url, rank };
  }
  return best?.url ?? null;
}

function cleanText(value: string | null, max: number): string | null {
  if (value === null) return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed === '' ? null : trimmed.slice(0, max).trim();
}

export function readPinPage(html: string): PageFacts {
  const objects = ldJsonObjects(html);
  const ordered = [
    metaContent(html, 'property', 'og:image'),
    metaContent(html, 'name', 'twitter:image'),
    ldImage(objects),
    largestPinimg(html),
  ];
  const imageUrl = ordered.find((u): u is string => u !== null && classifyUrl(u).kind === 'image') ?? null;
  return {
    imageUrl,
    title: cleanText(metaContent(html, 'property', 'og:title'), MAX_TITLE),
    author: cleanText(ldAuthor(objects), MAX_AUTHOR),
  };
}

/** PNG, JPEG, WEBP or GIF by the first bytes. The content-type header is never trusted. */
export function sniffImage(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | null {
  const b = (i: number): number => bytes[i] ?? -1;
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47
    && b(4) === 0x0d && b(5) === 0x0a && b(6) === 0x1a && b(7) === 0x0a) return 'image/png';
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return 'image/jpeg';
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46
    && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return 'image/webp';
  if (b(0) === 0x47 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x38
    && (b(4) === 0x37 || b(4) === 0x39) && b(5) === 0x61) return 'image/gif';
  return null;
}
