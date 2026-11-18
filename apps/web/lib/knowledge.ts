/**
 * ARTICLES & KNOWLEDGE, AND THE INSPIRATION BOARD (preview36 layers 29 and
 * 36): their shapes. Saved for the team since Update 5, Prompt 4 (tables in
 * 0121, `lib/use-knowledge.ts`); Update 4 kept them in each browser under
 * `org:<orgId>:<collection>`, which the import banners still read. Saved links,
 * e-commerce bookmarks and favourite brands already have tables and are not
 * here.
 *
 * Every row has an id minted when it is made, and a reference between rows is
 * by that id: an article names its folder's id, a video its folder's id, a
 * note or a picture its term's key. A picture or a video file is an uploaded
 * file (`lib/files.ts`), named by its id.
 *
 * No React here.
 */

export const KNOWLEDGE_COLLECTIONS = {
  base: 'knowledge-base',
  glossary: 'glossary',
  videos: 'videos',
  references: 'references',
  inspiration: 'inspiration',
} as const;

/* ── Knowledge base: folders of articles the designer writes ── */

export interface KnowledgeFolder { id: string; name: string; category: string; updatedAt: string }
export interface KnowledgeArticle { id: string; folderId: string; title: string; tags: string; body: string; updatedAt: string }
export interface KnowledgeBaseDoc { folders: KnowledgeFolder[]; articles: KnowledgeArticle[] }
export const EMPTY_BASE: KnowledgeBaseDoc = { folders: [], articles: [] };

/* ── Glossary: the designer's own terms, and notes and pictures on any term ── */

export interface OwnTerm { id: string; term: string; category: string; definition: string; onSet: string }
export interface GlossaryDoc {
  own: OwnTerm[];
  /** By term key: `s:<starter key>` or `o:<own term id>`. */
  notes: Record<string, string>;
  /** By term key: the file ids of its pictures. */
  pictures: Record<string, string[]>;
  /** The id the server knows each picture by, by file id (an imported picture kept its browser id). */
  pictureIds?: Record<string, string>;
}
export const EMPTY_GLOSSARY: GlossaryDoc = { own: [], notes: {}, pictures: {} };

/* ── Videos, in folders: a link, or an uploaded video ── */

export interface VideoFolder { id: string; name: string }
export interface SavedVideo { id: string; folderId: string; title: string; url: string; fileId: string; fileName: string; note: string }
export interface VideosDoc { folders: VideoFolder[]; videos: SavedVideo[] }
export const EMPTY_VIDEOS: VideosDoc = { folders: [], videos: [] };

/* ── References: pictures with a title and a note ── */

export interface Reference { id: string; title: string; note: string; fileId: string }

/* ── The Inspiration board: links and videos by category ── */

export const INSPIRATION_CATEGORIES = [
  'Period research', 'Draping & construction', 'Embroidery & craft', 'Styling', 'Fabric & sourcing', 'Interviews & talks', 'Other',
] as const;

export type Platform = 'YouTube' | 'Instagram' | 'LinkedIn' | 'Facebook' | 'Other' | 'Upload';
export const PLATFORMS: readonly Platform[] = ['YouTube', 'Instagram', 'LinkedIn', 'Facebook', 'Other', 'Upload'];

export interface InspirationItem {
  id: string;
  /** '' for an uploaded video. */
  url: string;
  caption: string;
  category: string;
  platform: Platform;
  /** An uploaded video's file id, or ''. */
  fileId: string;
  addedAt: string;
}

/**
 * The 11-character id of a YouTube video in a link, or null. The forms a
 * person pastes: youtu.be/<id>, watch?v=<id>, shorts/<id>, embed/<id>.
 */
export function youTubeId(url: string): string | null {
  const m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/)([\w-]{11})(?![\w-])/.exec(url);
  return m === null ? null : m[1] ?? null;
}

/** Which site a link is on, by its host; anything else is Other. */
export function platformOf(url: string): Platform {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return 'Other';
  }
  const on = (domain: string): boolean => host === domain || host.endsWith(`.${domain}`);
  if (on('youtube.com') || on('youtu.be') || on('youtube-nocookie.com')) return 'YouTube';
  if (on('instagram.com')) return 'Instagram';
  if (on('linkedin.com')) return 'LinkedIn';
  if (on('facebook.com') || on('fb.watch')) return 'Facebook';
  return 'Other';
}

/** A link as typed, made absolute: "example.com/x" becomes "https://example.com/x". Null when it is not a web link. */
export function asLink(typed: string): string | null {
  const t = typed.trim();
  if (t === '') return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The first letter a list can be filtered by, A to Z; anything else is '#'. */
export function letterOf(word: string): string {
  const c = word.trim().charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
}
