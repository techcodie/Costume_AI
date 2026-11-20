'use client';

/**
 * The offer to move the Discussion room this browser kept (Update 4,
 * `project:<id>:rooms`) to the team — groups first, then messages with their
 * pictures uploaded on the way (Update 5, Prompt 7; the bridge is
 * `lib/import-bridge.ts`). A member the server cannot reach, and a decision
 * made under a name, are said on the way in rather than dropped.
 */
import { useMemo } from 'react';

import { ROOMS_COLLECTION, type RoomsDoc } from '../lib/discussion';
import type { BridgeSpec } from '../lib/import-bridge';
import { projectKey } from '../lib/preview-store';
import { ImportBanner } from './ImportBanner';

export function KeptRoomsImport({ projectId, onMoved }: { projectId: string; onMoved?: () => void | Promise<void> }): React.ReactElement {
  const spec = useMemo((): BridgeSpec<unknown> => {
    const storeKey = projectKey(projectId, ROOMS_COLLECTION);
    const rooms = (d: unknown): RoomsDoc => ({ groups: [], messages: [], ...(d !== null && typeof d === 'object' ? d as RoomsDoc : {}) });
    return {
      storeKey, collection: 'discussion-groups', markKey: `${storeKey}#groups`, projectId,
      itemsOf: (d) => rooms(d).groups as unknown as Record<string, unknown>[],
      next: {
        storeKey, collection: 'discussion-messages', markKey: `${storeKey}#messages`, projectId,
        itemsOf: (d) => rooms(d).messages as unknown as Record<string, unknown>[],
        fileFields: [{ field: 'imageFileId', kind: 'picture' }],
      },
    };
  }, [projectId]);
  return <ImportBanner spec={spec} onMoved={() => { void onMoved?.(); }} />;
}
