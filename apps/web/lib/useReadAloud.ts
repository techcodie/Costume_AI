'use client';

/**
 * "READ ANSWERS ALOUD" ON THE FLOATING HELPER AND THE ASK PAGE (components/CostumeAiHelper.tsx, components/AskDesk.tsx):
 * the same Speaker as the chat corner's Talk (lib/speaker.ts), so all three read with the same voice rules — the
 * server's voice while the platform has it on, else the most natural voice the browser lists, cleaned of markdown and
 * cut into pieces a browser says whole. What each place reads, and when, is its own.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { Speaker } from './speaker';

export interface ReadAloud {
  /** Reads `text`, stopping whatever was being read. */
  speak: (text: string) => void;
  stop: () => void;
  /** Inside the tap that turns reading on: iPhone lets the page speak from then on. */
  unlock: () => void;
  /** The server's voice fell back to the browser's, or the browser's failed: one line, until the next answer. */
  note: string | null;
}

/**
 * `serverVoice`: the platform's switch is on and the person is signed in. `pieceChars`: the most the server's voice
 * takes a request (lib/useServerVoice.ts), or null.
 */
export function useReadAloud(serverVoice: boolean, pieceChars: number | null = null): ReadAloud {
  const [note, setNote] = useState<string | null>(null);
  const serverNow = useRef(serverVoice);
  serverNow.current = serverVoice;
  const piecesNow = useRef(pieceChars);
  piecesNow.current = pieceChars;
  const speaker = useRef<Speaker | null>(null);
  if (speaker.current === null) {
    speaker.current = new Speaker({ onNote: setNote, serverVoice: () => serverNow.current, pieceChars: () => piecesNow.current });
  }

  useEffect(() => () => speaker.current?.stop(), []);

  const speak = useCallback((text: string): void => {
    setNote(null);
    speaker.current?.say(text, { onDone: () => undefined });
  }, []);
  const stop = useCallback((): void => speaker.current?.stop(), []);
  const unlock = useCallback((): void => speaker.current?.unlock(), []);
  return { speak, stop, unlock, note };
}
