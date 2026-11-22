'use client';

/**
 * ONE CONVERSATION WITH THE COSTUME AI HELPER — Update 5, Prompt 10b. The
 * floating helper and the full `/ask` page both hold their turns here.
 *
 * "Email our team" and "Schedule a call" open Prompt 7's forms without asking
 * anybody (`intentOf`, lib/ask.ts). Everything else goes to `POST /api/ask`
 * with the page the person is on and the last few turns, and comes back with
 * the answer, whether the guides covered it, a page to go to, and the name of
 * the model that wrote it. Nothing asked here is kept.
 */
import { useCallback, useRef, useState } from 'react';

import { intentOf } from './ask';
import { newId } from './preview-store';

export interface AskAnswer {
  answer: string;
  /** False: the app's guides do not cover it, and the reply offers email or a call. */
  covered: boolean;
  goTo: { href: string; name: string } | null;
  /** "Claude Haiku 5.5", or what the server says ran. */
  modelLabel: string;
}

export type AskReply =
  | { kind: 'thinking' }
  | { kind: 'answer'; value: AskAnswer }
  | { kind: 'stopped'; message: string }
  | { kind: 'email' }
  | { kind: 'call' };

export interface AskTurn { id: string; asked: string; reply: AskReply }

/** The API's limits on history (routes/ask.ts): six turns, each up to 1,000 characters. */
const HISTORY_TURNS = 6;
const HISTORY_CHARS = 1_000;

export function useAskTurns(page: string | null, onAnswer?: (text: string) => void): {
  turns: AskTurn[];
  ask: (said: string) => void;
  busy: boolean;
} {
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const history = useRef<{ from: 'person' | 'helper'; text: string }[]>([]);
  const heard = useRef(onAnswer);
  heard.current = onAnswer;

  const ask = useCallback((said: string): void => {
    const asked = said.trim();
    if (asked === '') return;
    const id = newId();
    const intent = intentOf(asked);
    if (intent === 'email' || intent === 'call') {
      setTurns((t) => [...t, { id, asked, reply: { kind: intent } }]);
      return;
    }
    setTurns((t) => [...t, { id, asked, reply: { kind: 'thinking' } }]);
    void (async () => {
      let reply: AskReply;
      try {
        const r = await fetch('/api/ask', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: asked.slice(0, 1_000), ...(page === null ? {} : { page }), history: history.current.slice(-HISTORY_TURNS) }),
        });
        const body = await r.json().catch(() => null) as (AskAnswer & { message?: string; error?: string }) | null;
        if (r.ok && body !== null && typeof body.answer === 'string') {
          reply = { kind: 'answer', value: { answer: body.answer, covered: body.covered, goTo: body.goTo, modelLabel: body.modelLabel } };
          history.current.push(
            { from: 'person', text: asked.slice(0, HISTORY_CHARS) },
            { from: 'helper', text: body.answer.slice(0, HISTORY_CHARS) },
          );
          heard.current?.(body.answer);
        } else {
          reply = { kind: 'stopped', message: body?.message ?? body?.error ?? 'The helper could not answer that. Try again, or email our team.' };
        }
      } catch {
        reply = { kind: 'stopped', message: 'The helper could not be reached. Try again, or email our team.' };
      }
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, reply } : x)));
    })();
  }, [page]);

  return { turns, ask, busy: turns.some((t) => t.reply.kind === 'thinking') };
}
