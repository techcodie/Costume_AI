'use client';

/**
 * The offer to move what this browser kept of the organisation's knowledge
 * (Update 5, Prompt 4; the bridge is `lib/import-bridge.ts`). One kept
 * document moves as the parts the server holds, parents first: folders before
 * the articles and videos that name them, own terms before the notes and
 * pictures on them.
 */
import { useMemo } from 'react';

import type { BridgeSpec } from '../lib/import-bridge';
import { KNOWLEDGE_COLLECTIONS, type GlossaryDoc, type KnowledgeBaseDoc, type VideosDoc } from '../lib/knowledge';
import { orgKey } from '../lib/preview-store';
import { ImportBanner } from './ImportBanner';

type Items = Record<string, unknown>[];
const list = (x: unknown): Items => (Array.isArray(x) ? x as Items : []);

function chain(orgId: string, collection: string): BridgeSpec<unknown> | null {
  const storeKey = orgKey(orgId, collection);
  const part = (name: string, itemsOf: (doc: unknown) => Items, more: Partial<BridgeSpec<unknown>> = {}): BridgeSpec<unknown> => (
    { storeKey, collection: name, markKey: `${storeKey}#${name}`, itemsOf, ...more }
  );
  switch (collection) {
    case KNOWLEDGE_COLLECTIONS.base:
      return part('kb-folders', (d) => list((d as KnowledgeBaseDoc).folders), {
        next: part('kb-articles', (d) => list((d as KnowledgeBaseDoc).articles)),
      });
    case KNOWLEDGE_COLLECTIONS.videos:
      return part('video-folders', (d) => list((d as VideosDoc).folders), {
        next: part('saved-videos', (d) => list((d as VideosDoc).videos), { fileFields: [{ field: 'fileId', kind: 'video' }] }),
      });
    case KNOWLEDGE_COLLECTIONS.glossary:
      return part('glossary-terms', (d) => list((d as GlossaryDoc).own), {
        next: part('glossary-notes', (d) => Object.entries((d as GlossaryDoc).notes ?? {})
          .filter(([, note]) => note.trim() !== '').map(([termKey, note]) => ({ id: termKey, termKey, note })), {
          next: part('glossary-pictures', (d) => Object.entries((d as GlossaryDoc).pictures ?? {})
            .flatMap(([termKey, ids]) => ids.map((fileId) => ({ id: fileId, termKey, fileId }))), { fileFields: [{ field: 'fileId', kind: 'picture' }] }),
        }),
      });
    case KNOWLEDGE_COLLECTIONS.references:
      return part('references', list, { fileFields: [{ field: 'fileId', kind: 'picture' }] });
    case KNOWLEDGE_COLLECTIONS.inspiration:
      return part('inspiration', list, { fileFields: [{ field: 'fileId', kind: 'video' }] });
    default:
      return null;
  }
}

export function KnowledgeImports({ orgId, collection, onMoved }: { orgId: string; collection: string; onMoved?: () => void | Promise<void> }): React.ReactElement | null {
  const spec = useMemo(() => chain(orgId, collection), [orgId, collection]);
  if (spec === null) return null;
  return <ImportBanner spec={spec} onMoved={() => { void onMoved?.(); }} />;
}
