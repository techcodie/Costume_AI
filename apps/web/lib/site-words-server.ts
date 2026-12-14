/**
 * A DESIGNED PAGE'S WORDS, read on the server (0228; lib/site-words.ts).
 *
 * A visitor gets the published words, with no session. Live editing opens the
 * page in a frame with `?words=edit`: then the admin's own session reads the
 * draft (or the published words when there is none), and the page becomes
 * places to type — only when the API says this person may edit it.
 *
 * A read that fails is said, not hidden: a visitor is shown the design's own
 * words (the page as it was built), and an admin is told the editor is off
 * rather than handed an empty page to save over the published words.
 */
import { cache } from 'react';

import { API_BASE } from './api';
import { apiFetch, readSession } from './proxy';
import { asWords, type Words } from './site-words';

export type PageWords =
  | { mode: 'show'; words: Words }
  | { mode: 'edit'; words: Words }
  | { mode: 'refused'; words: Words; reason: string };

/** The published words; null when they could not be read. Read once per request. */
export const readPublishedWords = cache(async (page: string): Promise<Words | null> => {
  try {
    const r = await fetch(`${API_BASE}/v1/site/words/${encodeURIComponent(page)}`, { cache: 'no-store' });
    if (!r.ok) return null;
    return asWords(((await r.json()) as { words?: unknown }).words);
  } catch {
    return null;
  }
});

export async function readPageWords(page: string, editAsked: boolean): Promise<PageWords> {
  const published = (await readPublishedWords(page)) ?? {};
  if (!editAsked) return { mode: 'show', words: published };
  const session = await readSession();
  if (session === null) return { mode: 'refused', words: published, reason: 'Sign in as an admin to edit this page.' };
  try {
    const r = await apiFetch<{ words?: unknown; draft?: unknown; error?: string }>(session, `/v1/admin/cms/live/words/${encodeURIComponent(page)}`);
    if (!r.ok) return { mode: 'refused', words: published, reason: r.body?.error ?? 'This page’s saved words could not be read, so editing is off.' };
    const draft = r.body.draft;
    return { mode: 'edit', words: asWords(draft === null || draft === undefined ? r.body.words : draft) };
  } catch {
    return { mode: 'refused', words: published, reason: 'This page’s saved words could not be read, so editing is off.' };
  }
}
