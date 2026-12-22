'use client';

/**
 * WHOSE VOICE THE SERVER READS IN — OpenAI's, or another service's such as Groq's (apps/api/src/speech/provider.ts),
 * read once a page from GET /api/speech/voice for a signed-in member while the natural-voice switch is on. Every
 * page that reads aloud says whose voice it is from this (lib/voice.ts voiceByLine), and the Speaker cuts its pieces
 * to what that service takes in one request.
 *
 * Until it is read (and wherever it cannot be), the service is OpenAI's and the pieces are the Speaker's own: what
 * every page said before there was another service.
 */
import { useEffect, useState } from 'react';

export interface ServerVoice {
  /** "OpenAI", "Groq", or the service's host. */
  service: string;
  /** The most characters one request takes; null for the Speaker's own pieces. */
  pieceChars: number | null;
}

export const OPENAI_VOICE: ServerVoice = { service: 'OpenAI', pieceChars: null };

export function useServerVoice(enabled: boolean): ServerVoice {
  const [voice, setVoice] = useState<ServerVoice>(OPENAI_VOICE);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    void (async () => {
      try {
        const r = await fetch('/api/speech/voice', { cache: 'no-store' });
        const body: unknown = await r.json().catch(() => null);
        if (!live || !r.ok || typeof body !== 'object' || body === null) return;
        const o = body as Record<string, unknown>;
        const service = typeof o['service'] === 'string' && o['service'].trim() !== '' ? o['service'] : 'OpenAI';
        const piece = typeof o['pieceChars'] === 'number' && Number.isInteger(o['pieceChars']) && o['pieceChars'] >= 40 ? o['pieceChars'] : null;
        setVoice({ service, pieceChars: piece });
      } catch {
        /* OpenAI's words stand */
      }
    })();
    return () => { live = false; };
  }, [enabled]);
  return voice;
}
