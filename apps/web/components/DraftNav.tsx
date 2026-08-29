/**
 * THE DRAFT PICKER, ON A SERVER-RENDERED PAGE.
 *
 * ── ONE PICKER, NOT TWO ──
 *
 * This renders `DraftPicker` — the same component Scene Studio uses, with the
 * same markup, the same `data-testid`s and the same behaviour. It only supplies
 * a different `onPick`: Scene Studio loads the script into its own client
 * state, and a server-rendered page navigates instead.
 *
 * A second picker would be a second answer to "which script am I looking at",
 * and that question having two answers is precisely how the header once said
 * 1 scene while the contact sheet showed 85.
 *
 * ── WHY THE CHOICE LIVES IN THE URL ──
 *
 * `?script=<id>`. Five pages defaulted to the newest draft independently —
 * summary, history, cast, costume and scene — so picking a script on one and
 * moving to another silently reverted to newest. A URL parameter survives the
 * move, can be linked to a colleague, and needs no session change.
 *
 * It is not a cookie: a producer sending "look at this" wants the link to mean
 * the same thing at the other end, and a cookie makes the same URL show two
 * people different scripts.
 */
'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

import { DraftPicker, type Draft } from './DraftPicker';

export function DraftNav({ drafts, currentId }: {
  drafts: Draft[];
  currentId: string | null;
}): React.ReactElement | null {
  const router = useRouter();
  const params = useSearchParams();

  const pick = useCallback((id: string) => {
    const next = new URLSearchParams(params.toString());
    next.set('script', id);
    // The server component re-reads searchParams and re-fetches. No client
    // cache of the breakdown — it is `parse + operations` computed on read, and
    // a cache would be a second source of truth for a thing designed to have
    // exactly one.
    router.push(`?${next.toString()}`);
  }, [params, router]);

  return <DraftPicker drafts={drafts} currentId={currentId} onPick={pick} />;
}
