'use client';

/**
 * "RECORD A VOICE NOTE" (0246) — beside the chat's Attach button, where the website lets this person send voice
 * notes. One press asks for the microphone and starts; while it records, the question box shows how long it has run
 * and the most it may run, with "Stop and send" and "Cancel". It stops by itself at the website's longest. The
 * recording is attached as a voice note (lib/voice-notes.ts), with the length the recorder timed, because a browser's
 * own recording carries none a player can read.
 */
import '../../app/studio-voice-notes.css';

import { useEffect, useRef, useState } from 'react';

import { recordedName, recordedSeconds, recorderType, voiceLength } from '../../lib/voice-notes';
import { StudioIcon } from './StudioIcon';

const NO_MIC = 'The microphone could not be used. Allow it for this page, attach a voice note instead, or type the question.';
const NO_RECORDER = 'This browser cannot record a voice note. You can attach one, or type the question instead.';

/** Whether this browser can record at all: a recorder and a microphone to ask for. */
export function canRecord(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function'
    && typeof navigator.mediaDevices?.getUserMedia === 'function';
}

export function VoiceNoteButton({ maxMinutes, onFile, onProblem }: {
  maxMinutes: number;
  onFile: (file: File) => void;
  onProblem: (line: string | null) => void;
}): React.ReactElement | null {
  const [able, setAble] = useState(false);
  const [started, setStarted] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const keep = useRef(true);

  /* Read once in the browser: the server draws no button, so the first paint matches. */
  useEffect(() => { setAble(canRecord()); }, []);
  /* Leaving mid-recording keeps nothing and lets the microphone go. */
  useEffect(() => () => { keep.current = false; rec.current?.stop(); }, []);

  const limitMs = maxMinutes * 60_000;
  useEffect(() => {
    if (started === null) return undefined;
    const t = setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (at - started >= limitMs) rec.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [started, limitMs]);

  if (!able) return null;

  const start = async (): Promise<void> => {
    onProblem(null);
    const kind = recorderType((t) => MediaRecorder.isTypeSupported(t));
    if (kind === null) { onProblem(NO_RECORDER); return; }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onProblem(NO_MIC);
      return;
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, { mimeType: kind.type });
    const from = Date.now();
    r.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    r.onstop = () => {
      for (const track of stream.getTracks()) track.stop();
      rec.current = null;
      setStarted(null);
      if (!keep.current || chunks.length === 0) return;
      const type = kind.type.split(';')[0] ?? kind.type;
      const file = new File(chunks, recordedName(new Date(from), kind.extension), { type });
      recordedSeconds.set(file, Math.min((Date.now() - from) / 1000, maxMinutes * 60));
      onFile(file);
    };
    keep.current = true;
    rec.current = r;
    r.start(1000);
    setNow(from);
    setStarted(from);
  };
  const stop = (send: boolean): void => {
    keep.current = send;
    rec.current?.stop();
  };

  if (started === null) {
    return (
      <button type="button" className="sv-ca" title="Record a voice note" aria-label="Record a voice note" onClick={() => void start()} data-testid="assistant-record">
        <StudioIcon n="wave" s={17} sw={2} />
      </button>
    );
  }
  return (
    <div className="sv-vrec" role="status" data-testid="assistant-recording">
      <span className="sv-vrec-dot" aria-hidden="true" />
      <span className="sv-vrec-time">Recording {voiceLength((now - started) / 1000)} <small>of {voiceLength(maxMinutes * 60)}</small></span>
      <button type="button" className="sv-vrec-cancel" onClick={() => stop(false)} data-testid="assistant-record-cancel">Cancel</button>
      <button type="button" className="sv-vrec-send" onClick={() => stop(true)} data-testid="assistant-record-stop">Stop and send</button>
    </div>
  );
}
