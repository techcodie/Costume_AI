'use client';

/**
 * THE ORGANISATION'S KNOWLEDGE, FROM THE SERVER — Update 5, Prompt 4.
 *
 * `useKnowledge(collection, empty)` has `usePreviewDoc`'s contract, in the
 * same shapes `lib/knowledge.ts` describes, over `/v1/knowledge/<collection>`.
 * The server holds each document as the parts it is made of (a knowledge
 * base is folders and articles); the codecs below split a document into
 * parts and join it back.
 *
 * A SAVE SENDS ONLY WHAT CHANGED. Each part carries the rows that differ from
 * what this page last read (with their place in the whole list) and the ids
 * that went. Never "the list is now this": a teammate's row added meanwhile
 * survives the save.
 */
import {
  KNOWLEDGE_COLLECTIONS, type GlossaryDoc, type InspirationItem, type KnowledgeBaseDoc, type Reference, type VideosDoc,
} from './knowledge';
import { useKept } from './use-record';

type Row = { id: string } & Record<string, unknown>;
type Parts = Record<string, Row[]>;

export const knowledgeUrl = (collection: string): string => `/api/knowledge/${encodeURIComponent(collection)}`;

/** What one part's save carries: changed or moved rows, with their position, and the ids removed. */
export function changedRows(next: Row[], last: Row[]): { items: Row[]; removed: string[] } {
  const before = new Map(last.map((r, i) => [r.id, { text: JSON.stringify(r), i }]));
  const items = next.flatMap((r, position) => {
    const was = before.get(r.id);
    return was !== undefined && was.i === position && was.text === JSON.stringify(r) ? [] : [{ ...r, position }];
  });
  const keep = new Set(next.map((r) => r.id));
  return { items, removed: last.map((r) => r.id).filter((id) => !keep.has(id)) };
}

interface Codec<T> { toParts: (doc: T) => Parts; fromParts: (parts: Parts) => T }

const rows = <R>(list: R[]): Row[] => list as unknown as Row[];

const CODECS: Record<string, Codec<unknown>> = {
  [KNOWLEDGE_COLLECTIONS.base]: {
    toParts: (d) => ({ folders: rows((d as KnowledgeBaseDoc).folders), articles: rows((d as KnowledgeBaseDoc).articles) }),
    fromParts: (p) => ({ folders: p['folders'] ?? [], articles: p['articles'] ?? [] }),
  },
  [KNOWLEDGE_COLLECTIONS.videos]: {
    toParts: (d) => ({ folders: rows((d as VideosDoc).folders), videos: rows((d as VideosDoc).videos) }),
    fromParts: (p) => ({ folders: p['folders'] ?? [], videos: p['videos'] ?? [] }),
  },
  [KNOWLEDGE_COLLECTIONS.references]: { toParts: (d) => ({ items: rows(d as Reference[]) }), fromParts: (p) => p['items'] ?? [] },
  [KNOWLEDGE_COLLECTIONS.inspiration]: { toParts: (d) => ({ items: rows(d as InspirationItem[]) }), fromParts: (p) => p['items'] ?? [] },
  [KNOWLEDGE_COLLECTIONS.glossary]: {
    toParts: (d) => {
      const g = d as GlossaryDoc;
      return {
        own: rows(g.own),
        // A term has at most one note, so the note's id is its term key.
        notes: Object.entries(g.notes).filter(([, note]) => note.trim() !== '').map(([termKey, note]) => ({ id: termKey, termKey, note })),
        // A picture's id is the one the server knows it by (an imported one kept its browser id); a new one's is its file id.
        pictures: Object.entries(g.pictures).flatMap(([termKey, ids]) => ids.map((fileId) => ({ id: g.pictureIds?.[fileId] ?? fileId, termKey, fileId }))),
      };
    },
    fromParts: (p) => {
      const notes: Record<string, string> = {};
      for (const n of p['notes'] ?? []) notes[String(n['termKey'])] = String(n['note']);
      const pictures: Record<string, string[]> = {};
      const pictureIds: Record<string, string> = {};
      for (const pic of p['pictures'] ?? []) {
        const key = String(pic['termKey']);
        const fileId = String(pic['fileId']);
        pictures[key] = [...(pictures[key] ?? []), fileId];
        pictureIds[fileId] = pic.id;
      }
      return { own: (p['own'] ?? []) as unknown as GlossaryDoc['own'], notes, pictures, pictureIds } satisfies GlossaryDoc;
    },
  },
};

export function useKnowledge<T>(collection: string, empty: T): ReturnType<typeof useKept<T>> {
  const codec = CODECS[collection] as Codec<T> | undefined;
  if (codec === undefined) throw new Error(`no knowledge called ${collection}`);
  return useKept<T>({
    url: knowledgeUrl(collection),
    decode: (body) => codec.fromParts((body ?? {}) as Parts),
    encode: (next, last) => {
      const n = codec.toParts(next);
      const l = codec.toParts(last);
      return Object.fromEntries(Object.keys(n).map((part) => [part, changedRows(n[part] ?? [], l[part] ?? [])]));
    },
  }, empty);
}

/** The signed-in person's own setting, by key (`research.folder`). */
export function usePreference<T>(key: string, empty: T): ReturnType<typeof useKept<T>> {
  return useKept<T>({
    url: `/api/me/preferences/${encodeURIComponent(key)}`,
    decode: (body) => ((body as { value?: T | null } | null)?.value ?? null),
    encode: (next) => ({ value: next }),
  }, empty);
}
