/**
 * What every character profile tab reads, once, on the server: the character
 * (the parser's facts), the team's profile, linked actors, and the breakdown
 * its appearances came from.
 *
 * THE BREAKDOWN IS CHOSEN BY IDENTITY. The script is the one this character's
 * own appearances name. If they name more than one, no script is guessed —
 * the tabs that need it say so.
 */
import type { BreakdownExport } from './breakdown-export';
import type { CharacterDetail } from './api';
import { apiFetch, readSession } from './proxy';
import type { Session } from './api';

import type { Actor, Profile } from './character-types';

export { GENDER_LABEL, type Actor, type Profile } from './character-types';

export type CharacterPage =
  | { state: 'no-session' }
  | { state: 'not-found' }
  | { state: 'unreachable' }
  | {
    state: 'ready'; session: Session; character: CharacterDetail; profile: Profile | null; actors: Actor[];
    breakdown: { kind: 'ready'; value: BreakdownExport } | { kind: 'none' | 'ambiguous' | 'failed' };
  };

export async function loadCharacterPage(id: string, withBreakdown = false): Promise<CharacterPage> {
  const session = await readSession();
  if (session === null) return { state: 'no-session' };
  try {
    const [c, p] = await Promise.all([
      apiFetch<CharacterDetail>(session, `/v1/characters/${encodeURIComponent(id)}?projectId=${session.projectId}`),
      apiFetch<{ profile: Profile | null; actors: Actor[] }>(session, `/v1/characters/${encodeURIComponent(id)}/profile`),
    ]);
    if (c.status === 404 || c.status === 400) return { state: 'not-found' };
    if (!c.ok || !p.ok) return { state: 'unreachable' };
    let breakdown: Extract<CharacterPage, { state: 'ready' }>['breakdown'] = { kind: 'none' };
    if (withBreakdown) {
      const scripts = [...new Set(c.body.appearances.map((a) => a.scriptId))];
      if (scripts.length > 1) breakdown = { kind: 'ambiguous' };
      else if (scripts.length === 1) {
        const b = await apiFetch<BreakdownExport>(session, `/v1/scripts/${scripts[0] ?? ''}/breakdown-export?projectId=${session.projectId}`);
        breakdown = b.ok ? { kind: 'ready', value: b.body } : { kind: 'failed' };
      }
    }
    return { state: 'ready', session, character: c.body, profile: p.body.profile, actors: p.body.actors, breakdown };
  } catch {
    return { state: 'unreachable' };
  }
}
