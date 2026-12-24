'use client';

/**
 * WHOSE VOICE THE SERVER READS IN, as the server names it (apps/api/src/speech/provider.ts: OpenAI's, ElevenLabs'
 * under SPEECH_PROVIDER=elevenlabs, or the fake in tests), read once a page from GET /api/speech/voice for a signed-in
 * member while the natural-voice switch is on. Every page that reads aloud says whose voice it is from this
 * (lib/voice.ts voiceByLine), so the line never names a service the server does not use, and the Speaker cuts its
 * pieces to what one request takes.
 *
 * Until it is read (and wherever it cannot be), no service is named — the line says the server's speech service
 * (lib/voice.ts UNREAD_VOICE_SERVICE), since the server may use either — and the pieces are the Speaker's own.
 */
import { useEffect, useState } from 'react';

import { UNREAD_VOICE_SERVICE } from './voice';

export interface ServerVoice {
  /** "OpenAI", "ElevenLabs", or "the fake voice" in tests; UNREAD_VOICE_SERVICE until the server has said. */
  service: string;
  /** The most characters one request takes; null for the Speaker's own pieces. */
  pieceChars: number | null;
}

export const UNREAD_VOICE: ServerVoice = { service: UNREAD_VOICE_SERVICE, pieceChars: null };

export function useServerVoice(enabled: boolean): ServerVoice {
  const [voice, setVoice] = useState<ServerVoice>(UNREAD_VOICE);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    void (async () => {
      try {
        const r = await fetch('/api/speech/voice', { cache: 'no-store' });
        const body: unknown = await r.json().catch(() => null);
        if (!live || !r.ok || typeof body !== 'object' || body === null) return;
        const o = body as Record<string, unknown>;
        const service = typeof o['service'] === 'string' && o['service'].trim() !== '' ? o['service'] : UNREAD_VOICE_SERVICE;
        const piece = typeof o['pieceChars'] === 'number' && Number.isInteger(o['pieceChars']) && o['pieceChars'] >= 40 ? o['pieceChars'] : null;
        setVoice({ service, pieceChars: piece });
      } catch {
        /* the unnamed service's words stand */
      }
    })();
    return () => { live = false; };
  }, [enabled]);
  return voice;
}
