/**
 * OPENING A RECORD'S PAGE PUTS IT IN YOUR RECENT ITEMS (Update 5, Prompt 15c).
 *
 * `POST /v1/me/recent` keeps the newest twenty in `user_preferences`, one per
 * identity — per person, not per browser, so ⌘K's Recent agrees on every
 * device. A failed write costs a convenience and is never shown as an error.
 */
'use client';

import { useEffect } from 'react';

import type { EntityKey } from '../lib/entities';

export function RecordVisit({ kind, id }: { kind: EntityKey; id: string }): null {
  useEffect(() => {
    void fetch('/api/me/recent', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, id }),
    }).catch(() => { /* a convenience: nothing to report */ });
  }, [kind, id]);
  return null;
}
