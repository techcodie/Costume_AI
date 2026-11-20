'use client';

/**
 * The offer to move what this browser kept of operations, houses, people,
 * the shop, image briefs and transcripts (Update 5, Prompt 5; the bridge is
 * `lib/import-bridge.ts`). One kept document moves as the parts the server
 * holds, parents first (a brief before its markers, a transcript before its
 * lines), uploading kept files on the way. A record that belongs to a design,
 * a house or a person carries that owner's id, which the server checks.
 */
import { useMemo } from 'react';

import type { BridgeSpec } from '../lib/import-bridge';
import type { ImageBrief } from '../lib/image-briefs';
import { orgKey } from '../lib/preview-store';
import type { ShopKept } from '../lib/shop';
import type { TranscriptionDoc } from '../lib/transcripts';
import type { TalentKept } from '../lib/use-kept-collection';
import { ImportBanner } from './ImportBanner';

type Items = Record<string, unknown>[];
const list = (x: unknown): Items => (Array.isArray(x) ? x as Items : []);
const obj = (x: unknown): Record<string, unknown> | null => (x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : null);

function chain(orgId: string, collection: string, ownerId: string | null): BridgeSpec<unknown> | null {
  const at = (storeKey: string) => (name: string, itemsOf: (doc: unknown) => Items, more: Partial<BridgeSpec<unknown>> = {}): BridgeSpec<unknown> => (
    { storeKey, collection: name, markKey: `${storeKey}#${name}`, itemsOf, ...more }
  );
  const owner = ownerId ?? '';
  switch (collection) {
    case 'paper-bills':
    case 'bank-statements':
      return at(orgKey(orgId, collection))(collection, list, { fileFields: [{ field: 'fileId', kind: 'document' }] });
    case 'merch-design': {
      if (ownerId === null) return null;
      const doc = obj;
      return at(`merch-design:${owner}`)('merch-design-production', (d) => (doc(d) === null ? [] : [{ ...doc(d), id: owner, designId: owner }]));
    }
    case 'house':
      if (ownerId === null) return null;
      return at(orgKey(orgId, `house:${owner}`))('house-profile', (d) => (obj(d) === null ? [] : [{ ...obj(d), id: owner, houseId: owner }]));
    case 'talent': {
      if (ownerId === null) return null;
      const part = at(orgKey(orgId, `talent:${owner}`));
      const t = (d: unknown): Partial<TalentKept> => (obj(d) ?? {}) as Partial<TalentKept>;
      return part('talent-documents', (d) => list(t(d).docs).map((x) => ({ ...x, talentId: owner })), {
        fileFields: [{ field: 'fileId', kind: 'document' }],
        next: part('talent-notes', (d) => ((t(d).notes ?? '').trim() === '' ? [] : [{ id: owner, talentId: owner, body: t(d).notes }]), {
          next: part('talent-charges', (d) => list(t(d).charges).map((x) => ({ ...x, talentId: owner }))),
        }),
      });
    }
    case 'talent-messages':
      // Messages kept in a browser before they could be sent (Update 5, Prompt 7): history, with no mail behind them.
      if (ownerId === null) return null;
      return at(orgKey(orgId, `talent:${owner}`))('talent-messages', (d) => list((obj(d) ?? {})['messages']).map((m) => ({ ...m, talentId: owner })));
    case 'shop': {
      const part = at(orgKey(orgId, 'shop'));
      const s = (d: unknown): Partial<ShopKept> => (obj(d) ?? {}) as Partial<ShopKept>;
      return part('shop-saves', (d) => (s(d).saved ?? []).map((id) => ({ id, itemId: id })), {
        next: part('shop-cart', (d) => (s(d).cart ?? []).map((c) => ({ id: c.pieceId, itemId: c.pieceId, quantity: c.quantity }))),
      });
    }
    case 'image-briefs': {
      const part = at(orgKey(orgId, 'image-briefs'));
      return part('image-briefs', (d) => list(d).map(({ markers: _m, ...b }) => b), {
        fileFields: [{ field: 'referenceFileId', kind: 'picture' }],
        next: part('image-brief-markers', (d) => (list(d) as unknown as ImageBrief[]).flatMap((b) => b.markers.map((m) => ({ ...m, briefId: b.id })))),
      });
    }
    case 'transcription': {
      const part = at(orgKey(orgId, 'transcription'));
      const doc = (d: unknown): TranscriptionDoc => ({ videos: [], transcripts: [], ...(obj(d) ?? {}) }) as TranscriptionDoc;
      return part('transcript-videos', (d) => list(doc(d).videos), {
        fileFields: [{ field: 'fileId', kind: 'video' }],
        next: part('transcripts', (d) => doc(d).transcripts.map(({ lines: _l, ...x }) => x), {
          next: part('transcript-lines', (d) => doc(d).transcripts.flatMap((x) => x.lines.map((l) => ({ ...l, transcriptId: x.id })))),
        }),
      });
    }
    default:
      return null;
  }
}

export function KeptImports({ orgId, collection, ownerId = null, onMoved }: {
  orgId: string; collection: string; ownerId?: string | null; onMoved?: () => void | Promise<void>;
}): React.ReactElement | null {
  const spec = useMemo(() => chain(orgId, collection, ownerId), [orgId, collection, ownerId]);
  if (spec === null) return null;
  return <ImportBanner spec={spec} onMoved={() => { void onMoved?.(); }} />;
}
