'use client';

/**
 * OPERATIONS, HOUSES, PEOPLE, THE CART, BRIEFS AND TRANSCRIPTS, FROM THE
 * SERVER — Update 5, Prompt 5, over `/v1/kept/<collection>[/<ownerId>]`.
 *
 * `useKeptCollection(collection, ownerId, empty)` has `usePreviewDoc`'s
 * contract in the screens' own shapes. As for the knowledge (`use-knowledge`),
 * a document is split into the parts the server holds and joined back, and a
 * save sends only the rows that changed, with the ids removed.
 *
 * A record that is one per owner (a design's production details, a house's
 * profile, a person's notes) travels as one row whose id is the owner's id.
 */
import type { BankStatement, PaperBill } from './billing-preview';
import type { ImageBrief, Marker } from './image-briefs';
import type { ShopKept } from './shop';
import { DEFAULT_FOLDER, type Transcript, type TranscriptLine, type TranscriptionDoc, type TranscriptVideo } from './transcripts';
import { changedRows } from './use-knowledge';
import { useKept } from './use-record';

type Row = { id: string } & Record<string, unknown>;
type Parts = Record<string, Row[]>;
interface Codec<T> { toParts: (doc: T, owner: string) => Parts; fromParts: (parts: Parts, owner: string) => T }

const rows = <R>(list: R[]): Row[] => list as unknown as Row[];
/** A time as the player shows it (0:42, 1:02:09): the shape `transcript_lines.at_text` keeps. */
const TIME = /^[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$/;
const strip = (r: Row): Record<string, unknown> => {
  const { id: _id, createdBy: _by, ...rest } = r;
  return rest;
};

/** One record per owner, as one row under the owner's id. Null fields of an absent record come from `empty`. */
function single<T extends object>(part: string, keepIf: (doc: T) => boolean = () => true): Codec<T | null> {
  return {
    toParts: (doc, owner) => ({ [part]: doc === null || !keepIf(doc) ? [] : [{ ...(doc as Record<string, unknown>), id: owner }] }),
    fromParts: (p) => {
      const r = p[part]?.[0];
      return r === undefined ? null : strip(r) as T;
    },
  };
}

export interface TalentKept { notes: string; docs: { id: string; fileId: string; name: string; type: string; size: number; addedAt: string }[]; charges: { id: string; service: string; unit: string; charge: string }[] }

const CODECS: Record<string, Codec<unknown>> = {
  'paper-bills': { toParts: (d) => ({ items: rows(d as PaperBill[]) }), fromParts: (p) => p['items'] ?? [] },
  'bank-statements': { toParts: (d) => ({ items: rows(d as BankStatement[]) }), fromParts: (p) => p['items'] ?? [] },
  'merch-design': single('details') as Codec<unknown>,
  house: single('profile') as Codec<unknown>,
  talent: {
    toParts: (d, owner) => {
      const t = d as TalentKept;
      // A charge row just added has no service yet: it is the screen's until one is typed.
      return { docs: rows(t.docs), notes: t.notes.trim() === '' ? [] : [{ id: owner, body: t.notes }], charges: rows(t.charges.filter((c) => c.service.trim() !== '')) };
    },
    fromParts: (p) => ({ notes: String(p['notes']?.[0]?.['body'] ?? ''), docs: p['docs'] ?? [], charges: p['charges'] ?? [] }),
  },
  shop: {
    toParts: (d) => {
      const s = d as ShopKept;
      return {
        saved: s.saved.map((id) => ({ id, itemId: id })),
        cart: s.cart.map((c) => ({ id: c.pieceId, itemId: c.pieceId, quantity: c.quantity })),
      };
    },
    fromParts: (p) => ({
      saved: (p['saved'] ?? []).map((r) => String(r['itemId'])),
      cart: (p['cart'] ?? []).map((r) => ({ pieceId: String(r['itemId']), quantity: Number(r['quantity']) })),
    } satisfies ShopKept),
  },
  'image-briefs': {
    toParts: (d) => {
      const briefs = d as ImageBrief[];
      return {
        briefs: briefs.map(({ markers: _m, ...b }) => b as unknown as Row),
        markers: briefs.flatMap((b) => b.markers.map((m) => ({ ...m, briefId: b.id }) as unknown as Row)),
      };
    },
    fromParts: (p) => (p['briefs'] ?? []).map((b) => ({
      ...b,
      markers: (p['markers'] ?? []).filter((m) => m['briefId'] === b.id).map(({ briefId: _b, createdBy: _c, ...m }) => m as unknown as Marker),
    }) as unknown as ImageBrief),
  },
  transcription: {
    toParts: (d) => {
      const doc = d as TranscriptionDoc;
      const videos = new Set(doc.videos.map((v) => v.id));
      return {
        videos: rows(doc.videos),
        // A transcript whose video was removed is kept, naming no video (the server's SET NULL, said the same way here).
        // A title or folder being retyped is briefly empty: the server keeps a usable one meanwhile.
        transcripts: doc.transcripts.map(({ lines: _l, ...t }) => ({
          ...t, videoId: videos.has(t.videoId) ? t.videoId : '',
          title: t.title.trim() === '' ? 'Untitled transcript' : t.title, folder: t.folder.trim() === '' ? DEFAULT_FOLDER : t.folder,
        }) as unknown as Row),
        // A line just added has no words yet: it is the screen's until some are typed. A time half typed ("0:0") is kept as no time until it is whole.
        lines: doc.transcripts.flatMap((t) => t.lines.filter((l) => l.text.trim() !== '').map((l) => ({
          ...l, at: TIME.test(l.at.trim()) ? l.at.trim() : '', transcriptId: t.id,
        }) as unknown as Row)),
      };
    },
    fromParts: (p) => ({
      videos: (p['videos'] ?? []) as unknown as TranscriptVideo[],
      transcripts: (p['transcripts'] ?? []).map((t) => ({
        ...t,
        lines: (p['lines'] ?? []).filter((l) => l['transcriptId'] === t.id).map(({ transcriptId: _t, createdBy: _c, ...l }) => l as unknown as TranscriptLine),
      }) as unknown as Transcript),
    } satisfies TranscriptionDoc),
  },
};

export const keptUrl = (collection: string, ownerId: string | null): string =>
  `/api/kept/${encodeURIComponent(collection)}${ownerId === null ? '' : `/${encodeURIComponent(ownerId)}`}`;

/**
 * `ownerId` is the design, house or person a record belongs to, or null for
 * an organisation's list and the signed-in person's own (the shop). `null`
 * as the URL owner of an owned collection means "nothing to read yet".
 */
export function useKeptCollection<T>(collection: string, ownerId: string | null, empty: T, owned = false): ReturnType<typeof useKept<T>> {
  const codec = CODECS[collection] as Codec<T> | undefined;
  if (codec === undefined) throw new Error(`no kept collection called ${collection}`);
  const owner = ownerId ?? '';
  return useKept<T>({
    url: owned && ownerId === null ? null : keptUrl(collection, ownerId),
    decode: (body) => codec.fromParts((body ?? {}) as Parts, owner),
    encode: (next, last) => {
      const n = codec.toParts(next, owner);
      const l = codec.toParts(last, owner);
      return Object.fromEntries(Object.keys(n).map((part) => [part, changedRows(n[part] ?? [], l[part] ?? [])]));
    },
  }, empty);
}
